//! CPU display-list rasterizer — N0-08 spike. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! N0-08 scope: display list -> RGBA buffer -> PNG; hit test; clip/transform;
//! deterministic output comparable at 320/390/768 widths against OpenPencil comparator.
//!
//! Rectangles use a half-open pixel coverage. Ellipses use the same coverage
//! restricted to the ellipse interior (pixel center inside the ellipse, no
//! antialiasing). Text ink is real glyph outlines supplied as contours;
//! this rasterizer does not draw a rectangle per glyph.

use image::RgbaImage;
use lh_core::{Geometry, Id, NodeKind, Paint};

pub mod cache;
pub use cache::{
    contours_hit_test, tessellate_local_shape, transform_contours, GeometryCache, GeometryCacheKey,
    GeometryCacheStats, LocalVectorShape, PathCommand, TessellatedGeometry,
    DEFAULT_GEOMETRY_CACHE_CAPACITY,
};

/// A 4x4 column-major transform matrix (simplified: only translate + scale used).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Transform {
    pub m: [f32; 16],
}

impl Transform {
    pub fn identity() -> Self {
        Self {
            m: [
                1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0,
            ],
        }
    }
    pub fn translate(x: f32, y: f32) -> Self {
        let mut t = Self::identity();
        t.m[12] = x;
        t.m[13] = y;
        t
    }
    pub fn scale(sx: f32, sy: f32) -> Self {
        let mut s = Self::identity();
        s.m[0] = sx;
        s.m[5] = sy;
        s
    }
    /// Transform a point (returns x, y).
    pub fn point(&self, x: f32, y: f32) -> (f32, f32) {
        (
            self.m[0] * x + self.m[4] * y + self.m[12],
            self.m[1] * x + self.m[5] * y + self.m[13],
        )
    }
    /// Axis-aligned bounding box of a rect after transform (approx: corners).
    pub fn rect_bbox(&self, x: f32, y: f32, w: f32, h: f32) -> (f32, f32, f32, f32) {
        let pts = [
            self.point(x, y),
            self.point(x + w, y),
            self.point(x, y + h),
            self.point(x + w, y + h),
        ];
        let min_x = pts.iter().map(|p| p.0).fold(f32::INFINITY, f32::min);
        let max_x = pts.iter().map(|p| p.0).fold(f32::NEG_INFINITY, f32::max);
        let min_y = pts.iter().map(|p| p.1).fold(f32::INFINITY, f32::min);
        let max_y = pts.iter().map(|p| p.1).fold(f32::NEG_INFINITY, f32::max);
        (min_x, min_y, max_x - min_x, max_y - min_y)
    }
}

/// A display-list item.
#[derive(Debug, Clone)]
pub enum DisplayItem {
    Rect {
        id: Id,
        rect: Geometry,
        paint: Paint,
        transform: Transform,
        clip: Option<Geometry>,
    },
    Ellipse {
        id: Id,
        rect: Geometry,
        paint: Paint,
        transform: Transform,
        clip: Option<Geometry>,
    },
    /// Positioned glyph outlines in CSS px (y down). Not one quad per glyph.
    GlyphInk {
        id: Id,
        rect: Geometry,
        paint: Paint,
        contours: Vec<Vec<(f32, f32)>>,
        transform: Transform,
        clip: Option<Geometry>,
    },
    Text {
        id: Id,
        rect: Geometry,
        runs: Vec<lh_text::GlyphRun>,
        font_size: f32,
        transform: Transform,
        clip: Option<Geometry>,
    },
    /// Vector path with local shape separated from transform so transforms reuse cached tessellation (PF10).
    Path {
        id: Id,
        rect: Geometry,
        shape: LocalVectorShape,
        paint: Paint,
        transform: Transform,
        clip: Option<Geometry>,
    },
    Clip {
        id: Id,
        rect: Geometry,
    },
    TransformItem {
        id: Id,
        transform: Transform,
    },
}

/// Intersect two axis-aligned rectangles. Returns a zero-area rectangle if disjoint.
#[must_use]
pub fn intersect_geometry(a: Geometry, b: Geometry) -> Geometry {
    let x0 = a.x.max(b.x);
    let y0 = a.y.max(b.y);
    let x1 = (a.x + a.width).min(b.x + b.width);
    let y1 = (a.y + a.height).min(b.y + b.height);
    Geometry {
        x: x0,
        y: y0,
        width: (x1 - x0).max(0.0),
        height: (y1 - y0).max(0.0),
        rotation: 0.0,
    }
}

fn clip_contains(clip: Option<Geometry>, px: f32, py: f32) -> bool {
    let Some(c) = clip else {
        return true;
    };
    if c.width <= 0.0 || c.height <= 0.0 {
        return false;
    }
    px >= c.x && px < c.x + c.width && py >= c.y && py < c.y + c.height
}

/// Rasterizer state: RGBA buffer + clip stack.
pub struct Rasterizer {
    width: u32,
    height: u32,
    buf: Vec<u8>,
    clip_stack: Vec<Option<Geometry>>,
}

impl Rasterizer {
    pub fn new(width: u32, height: u32) -> Self {
        Self {
            width,
            height,
            buf: vec![0u8; (width * height * 4) as usize],
            clip_stack: vec![None],
        }
    }

    fn clip_rect(&self) -> Option<Geometry> {
        self.clip_stack.last().cloned().flatten()
    }

    /// Fill an axis-aligned rect with paint color, respecting current clip.
    fn fill_rect(&mut self, x: f32, y: f32, w: f32, h: f32, paint: &Paint) {
        let (r, g, b, a) = paint_rgba(paint);
        if a == 0 {
            return;
        }
        let (x0, y0, x1, y1) = self.pixel_bounds(x, y, w, h);
        for yy in y0..y1 {
            for xx in x0..x1 {
                self.put(xx, yy, r, g, b, a);
            }
        }
    }

    /// Fill the ellipse inscribed in `x,y,w,h`. A pixel is covered when its
    /// center lies inside the ellipse. There is no antialiasing.
    fn fill_ellipse(&mut self, x: f32, y: f32, w: f32, h: f32, paint: &Paint) {
        let (r, g, b, a) = paint_rgba(paint);
        if a == 0 || w <= 0.0 || h <= 0.0 {
            return;
        }
        let (x0, y0, x1, y1) = self.pixel_bounds(x, y, w, h);
        for yy in y0..y1 {
            for xx in x0..x1 {
                if ellipse_contains(x, y, w, h, xx as f32 + 0.5, yy as f32 + 0.5) {
                    self.put(xx, yy, r, g, b, a);
                }
            }
        }
    }

    /// Fill closed contours with the nonzero winding rule at pixel centers,
    /// strictly respecting the half-open clip rectangle `[trunc(x0), trunc(x1))`.
    fn fill_contours(&mut self, contours: &[Vec<(f32, f32)>], paint: &Paint) {
        let (r, g, b, a) = paint_rgba(paint);
        if a == 0 || contours.is_empty() {
            return;
        }
        let mut min_x = f32::INFINITY;
        let mut min_y = f32::INFINITY;
        let mut max_x = f32::NEG_INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        for contour in contours {
            for (x, y) in contour {
                min_x = min_x.min(*x);
                min_y = min_y.min(*y);
                max_x = max_x.max(*x);
                max_y = max_y.max(*y);
            }
        }
        if !min_x.is_finite() || max_x < min_x || max_y < min_y {
            return;
        }
        let (x0, y0, x1, y1) = self.contour_pixel_bounds(min_x, min_y, max_x, max_y);
        for yy in y0..y1 {
            let cy = yy as f32 + 0.5;
            for xx in x0..x1 {
                let cx = xx as f32 + 0.5;
                let mut wind = 0;
                for contour in contours {
                    wind += winding(contour, cx, cy);
                }
                if wind != 0 {
                    self.put(xx, yy, r, g, b, a);
                }
            }
        }
    }

    fn put(&mut self, x: u32, y: u32, r: u8, g: u8, b: u8, a: u8) {
        let idx = ((y * self.width + x) * 4) as usize;
        self.buf[idx] = r;
        self.buf[idx + 1] = g;
        self.buf[idx + 2] = b;
        self.buf[idx + 3] = a;
    }

    fn clip_pixel_bounds(&self) -> Option<(u32, u32, u32, u32)> {
        let (clip_x, clip_y, clip_w, clip_h) = match self.clip_rect() {
            Some(c) => (c.x, c.y, c.width, c.height),
            None => (0.0, 0.0, self.width as f32, self.height as f32),
        };
        if clip_w <= 0.0 || clip_h <= 0.0 {
            return None;
        }
        let x0 = clip_x.clamp(0.0, self.width as f32) as u32;
        let y0 = clip_y.clamp(0.0, self.height as f32) as u32;
        let x1 = (clip_x + clip_w).clamp(0.0, self.width as f32) as u32;
        let y1 = (clip_y + clip_h).clamp(0.0, self.height as f32) as u32;
        if x1 <= x0 || y1 <= y0 {
            return None;
        }
        Some((x0, y0, x1, y1))
    }

    fn pixel_bounds(&self, x: f32, y: f32, w: f32, h: f32) -> (u32, u32, u32, u32) {
        let Some((clip_x0, clip_y0, clip_x1, clip_y1)) = self.clip_pixel_bounds() else {
            return (0, 0, 0, 0);
        };
        if w <= 0.0 || h <= 0.0 {
            return (0, 0, 0, 0);
        }
        let x0 = x.clamp(0.0, self.width as f32) as u32;
        let y0 = y.clamp(0.0, self.height as f32) as u32;
        let x1 = (x + w).clamp(0.0, self.width as f32) as u32;
        let y1 = (y + h).clamp(0.0, self.height as f32) as u32;
        let x0 = x0.max(clip_x0);
        let y0 = y0.max(clip_y0);
        let x1 = x1.min(clip_x1);
        let y1 = y1.min(clip_y1);
        if x1 <= x0 || y1 <= y0 {
            return (0, 0, 0, 0);
        }
        (x0, y0, x1, y1)
    }

    fn contour_pixel_bounds(
        &self,
        min_x: f32,
        min_y: f32,
        max_x: f32,
        max_y: f32,
    ) -> (u32, u32, u32, u32) {
        let Some((clip_x0, clip_y0, clip_x1, clip_y1)) = self.clip_pixel_bounds() else {
            return (0, 0, 0, 0);
        };
        let x0 = min_x.floor().clamp(0.0, self.width as f32) as u32;
        let y0 = min_y.floor().clamp(0.0, self.height as f32) as u32;
        let x1 = max_x.ceil().clamp(0.0, self.width as f32) as u32;
        let y1 = max_y.ceil().clamp(0.0, self.height as f32) as u32;
        let x0 = x0.max(clip_x0);
        let y0 = y0.max(clip_y0);
        let x1 = x1.min(clip_x1);
        let y1 = y1.min(clip_y1);
        if x1 <= x0 || y1 <= y0 {
            return (0, 0, 0, 0);
        }
        (x0, y0, x1, y1)
    }

    pub fn push_clip(&mut self, rect: Geometry) {
        let next = match self.clip_rect() {
            Some(cur) => intersect_geometry(cur, rect),
            None => rect,
        };
        self.clip_stack.push(Some(next));
    }
    pub fn pop_clip(&mut self) {
        if self.clip_stack.len() > 1 {
            self.clip_stack.pop();
        }
    }

    pub fn into_image(self) -> RgbaImage {
        RgbaImage::from_raw(self.width, self.height, self.buf).expect("buffer size mismatch")
    }

    /// Wrap an existing RGBA buffer (length `width * height * 4`) so a retained
    /// frame can be updated in place by [`Self::redraw_regions`] (PF07).
    #[must_use]
    pub fn from_raw(width: u32, height: u32, buf: Vec<u8>) -> Self {
        assert_eq!(
            buf.len(),
            (width * height * 4) as usize,
            "buffer size mismatch"
        );
        Self {
            width,
            height,
            buf,
            clip_stack: vec![None],
        }
    }
}

fn ellipse_contains(x: f32, y: f32, w: f32, h: f32, px: f32, py: f32) -> bool {
    if w <= 0.0 || h <= 0.0 {
        return false;
    }
    let rx = w * 0.5;
    let ry = h * 0.5;
    let nx = (px - (x + rx)) / rx;
    let ny = (py - (y + ry)) / ry;
    nx * nx + ny * ny <= 1.0
}

fn winding(contour: &[(f32, f32)], x: f32, y: f32) -> i32 {
    let n = contour.len();
    if n < 3 {
        return 0;
    }
    let mut wind = 0;
    for index in 0..n {
        let (x0, y0) = contour[index];
        let (x1, y1) = contour[(index + 1) % n];
        let cross = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
        if y0 <= y {
            if y1 > y && cross > 0.0 {
                wind += 1;
            }
        } else if y1 <= y && cross < 0.0 {
            wind -= 1;
        }
    }
    wind
}

fn paint_rgba(p: &Paint) -> (u8, u8, u8, u8) {
    match p {
        Paint::Solid { r, g, b, a } => (*r, *g, *b, *a),
        Paint::None => (0, 0, 0, 0),
    }
}

/// Build a display list from a laid-out document: one Rect per node + Text for Text-kind nodes.
pub fn build_display_list(
    doc: &lh_core::Document,
    result: &lh_layout::LayoutResult,
) -> Vec<DisplayItem> {
    let mut items: Vec<DisplayItem> = Vec::new();
    for page in &doc.manifest.pages {
        for node in &page.nodes {
            let resolved = match result.nodes.get(&node.id) {
                Some(r) => r,
                None => continue,
            };
            let b = resolved.box_;
            let t = Transform::translate(b.x, b.y);
            match node.kind {
                NodeKind::Text => {
                    // Record the box for hit testing and read canonical font_size
                    // when a text body is present. Outlines arrive as GlyphInk.
                    let font_size = node
                        .text
                        .as_ref()
                        .map_or_else(|| b.height.max(12.0), |body| body.font_size);
                    items.push(DisplayItem::Text {
                        id: node.id.clone(),
                        rect: Geometry {
                            x: b.x,
                            y: b.y,
                            width: b.width,
                            height: b.height,
                            rotation: 0.0,
                        },
                        runs: Vec::new(),
                        font_size,
                        transform: t,
                        clip: None,
                    });
                }
                NodeKind::Ellipse => {
                    items.push(DisplayItem::Ellipse {
                        id: node.id.clone(),
                        rect: Geometry {
                            x: b.x,
                            y: b.y,
                            width: b.width,
                            height: b.height,
                            rotation: 0.0,
                        },
                        paint: node.paint.clone(),
                        transform: t,
                        clip: None,
                    });
                }
                _ => {
                    items.push(DisplayItem::Rect {
                        id: node.id.clone(),
                        rect: Geometry {
                            x: b.x,
                            y: b.y,
                            width: b.width,
                            height: b.height,
                            rotation: 0.0,
                        },
                        paint: node.paint.clone(),
                        transform: t,
                        clip: None,
                    });
                }
            }
        }
    }
    items
}

/// Rasterize a display list to an RGBA buffer.
pub fn rasterize(items: &[DisplayItem], width: u32, height: u32) -> Rasterizer {
    let mut r = Rasterizer::new(width, height);
    r.draw_items(items);
    r
}

/// Rasterize a display list using a persistent [`GeometryCache`] for `DisplayItem::Path` items (PF10).
pub fn rasterize_cached(
    items: &[DisplayItem],
    width: u32,
    height: u32,
    cache: &mut GeometryCache,
) -> Rasterizer {
    let mut r = Rasterizer::new(width, height);
    r.draw_items_cached(items, cache);
    r
}

/// How far an item's ink may extend beyond its geometric bounds (PF07/PF08).
///
/// Solid fills have margin 0. Effects such as a shadow blur expand the bounds
/// by a known margin. [`EffectExtent::Unknown`] means the extent cannot be
/// bounded: the item is never culled and a change to it forces a full redraw.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum EffectExtent {
    Margin(f32),
    Unknown,
}

/// Axis-aligned ink bounds of an item after its transform, ignoring clip.
/// Returns `None` for items that paint no ink (clip/transform markers).
#[must_use]
pub fn item_bounds(item: &DisplayItem) -> Option<Geometry> {
    let (local_rect, transform) = match item {
        DisplayItem::Rect {
            rect, transform, ..
        }
        | DisplayItem::Ellipse {
            rect, transform, ..
        }
        | DisplayItem::Text {
            rect, transform, ..
        }
        | DisplayItem::GlyphInk {
            rect, transform, ..
        } => (*rect, transform),
        DisplayItem::Path {
            rect,
            shape,
            transform,
            ..
        } => {
            let local = if rect.width > 0.0 && rect.height > 0.0 {
                *rect
            } else {
                shape.local_bounds()
            };
            (local, transform)
        }
        DisplayItem::Clip { .. } | DisplayItem::TransformItem { .. } => return None,
    };
    let (x, y, w, h) =
        transform.rect_bbox(local_rect.x, local_rect.y, local_rect.width, local_rect.height);
    Some(Geometry {
        x,
        y,
        width: w,
        height: h,
        rotation: 0.0,
    })
}

fn expand(bounds: Geometry, margin: f32) -> Geometry {
    Geometry {
        x: bounds.x - margin,
        y: bounds.y - margin,
        width: bounds.width + 2.0 * margin,
        height: bounds.height + 2.0 * margin,
        rotation: 0.0,
    }
}

fn intersects(a: Geometry, b: Geometry) -> bool {
    a.width > 0.0
        && a.height > 0.0
        && b.width > 0.0
        && b.height > 0.0
        && a.x < b.x + b.width
        && b.x < a.x + a.width
        && a.y < b.y + b.height
        && b.y < a.y + a.height
}

/// Off-view culling (PF08). Keep items whose effect-expanded bounds intersect
/// the surface; items with an unknown extent are always kept so a visible
/// effect (e.g. a shadow cast into view) is never dropped. Returns the kept
/// items and the number culled.
#[must_use]
pub fn cull_items(
    items: &[DisplayItem],
    extents: &[EffectExtent],
    surface: Geometry,
) -> (Vec<DisplayItem>, usize) {
    let mut kept = Vec::new();
    let mut culled = 0usize;
    for (index, item) in items.iter().enumerate() {
        let extent = extents
            .get(index)
            .copied()
            .unwrap_or(EffectExtent::Margin(0.0));
        let Some(bounds) = item_bounds(item) else {
            // Non-painting markers do not affect pixels; keep clip state intact.
            kept.push(item.clone());
            continue;
        };
        let visible = match extent {
            EffectExtent::Unknown => true,
            EffectExtent::Margin(margin) => intersects(expand(bounds, margin.max(0.0)), surface),
        };
        if visible {
            kept.push(item.clone());
        } else {
            culled += 1;
        }
    }
    (kept, culled)
}

impl Rasterizer {
    fn draw_single_item(
        &mut self,
        item: &DisplayItem,
        cache: Option<&mut GeometryCache>,
    ) {
        match item {
            DisplayItem::Rect {
                rect,
                paint,
                transform,
                clip,
                ..
            } => {
                if let Some(c) = clip {
                    self.push_clip(*c);
                }
                let (tx, ty, tw, th) =
                    transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                self.fill_rect(tx, ty, tw, th, paint);
                if clip.is_some() {
                    self.pop_clip();
                }
            }
            DisplayItem::Ellipse {
                rect,
                paint,
                transform,
                clip,
                ..
            } => {
                if let Some(c) = clip {
                    self.push_clip(*c);
                }
                let (tx, ty, tw, th) =
                    transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                self.fill_ellipse(tx, ty, tw, th, paint);
                if clip.is_some() {
                    self.pop_clip();
                }
            }
            DisplayItem::GlyphInk {
                paint,
                contours,
                clip,
                ..
            } => {
                if let Some(c) = clip {
                    self.push_clip(*c);
                }
                self.fill_contours(contours, paint);
                if clip.is_some() {
                    self.pop_clip();
                }
            }
            DisplayItem::Path {
                shape,
                paint,
                transform,
                clip,
                ..
            } => {
                let local_tess = match cache {
                    Some(c) => c.get_or_tessellate(shape),
                    None => std::sync::Arc::new(tessellate_local_shape(shape)),
                };
                let transformed = transform_contours(&local_tess.contours, transform);
                if let Some(c) = clip {
                    self.push_clip(*c);
                }
                self.fill_contours(&transformed, paint);
                if clip.is_some() {
                    self.pop_clip();
                }
            }
            DisplayItem::Text { .. } => {
                // No placeholder quads. Outlines arrive as GlyphInk.
            }
            DisplayItem::Clip { rect, .. } => {
                self.push_clip(*rect);
            }
            DisplayItem::TransformItem { .. } => {
                // applied inline per item above
            }
        }
    }

    /// Draw a display list into this buffer using the current clip stack.
    pub fn draw_items(&mut self, items: &[DisplayItem]) {
        for item in items {
            self.draw_single_item(item, None);
        }
    }

    /// Draw a display list reusing tessellated path geometry from `cache` (PF10).
    pub fn draw_items_cached(&mut self, items: &[DisplayItem], cache: &mut GeometryCache) {
        for item in items {
            self.draw_single_item(item, Some(cache));
        }
    }

    /// Zero the pixels inside a surface region (clamped to the buffer).
    pub fn clear_region(&mut self, region: Geometry) {
        let x0 = region.x.clamp(0.0, self.width as f32) as u32;
        let y0 = region.y.clamp(0.0, self.height as f32) as u32;
        let x1 = (region.x + region.width).clamp(0.0, self.width as f32) as u32;
        let y1 = (region.y + region.height).clamp(0.0, self.height as f32) as u32;
        for yy in y0..y1 {
            for xx in x0..x1 {
                let idx = ((yy * self.width + xx) * 4) as usize;
                self.buf[idx] = 0;
                self.buf[idx + 1] = 0;
                self.buf[idx + 2] = 0;
                self.buf[idx + 3] = 0;
            }
        }
    }

    /// Redraw only the given surface regions (PF07). Each region is cleared and
    /// the full display list is replayed clipped to that region, so the result
    /// is pixel-identical to a full redraw inside the regions and untouched
    /// outside. Returns the number of pixels cleared/redrawn.
    pub fn redraw_regions(&mut self, items: &[DisplayItem], regions: &[Geometry]) -> u64 {
        self.redraw_regions_inner(items, regions, None)
    }

    pub fn redraw_regions_with_cache(
        &mut self,
        items: &[DisplayItem],
        regions: &[Geometry],
        cache: &mut GeometryCache,
    ) -> u64 {
        self.redraw_regions_inner(items, regions, Some(cache))
    }

    fn redraw_regions_inner(
        &mut self,
        items: &[DisplayItem],
        regions: &[Geometry],
        mut cache: Option<&mut GeometryCache>,
    ) -> u64 {
        let mut pixels = 0u64;
        for region in regions {
            let x0 = region.x.clamp(0.0, self.width as f32) as u32;
            let y0 = region.y.clamp(0.0, self.height as f32) as u32;
            let x1 = (region.x + region.width).clamp(0.0, self.width as f32) as u32;
            let y1 = (region.y + region.height).clamp(0.0, self.height as f32) as u32;
            if x1 <= x0 || y1 <= y0 {
                continue;
            }
            let clamped = Geometry {
                x: x0 as f32,
                y: y0 as f32,
                width: (x1 - x0) as f32,
                height: (y1 - y0) as f32,
                rotation: 0.0,
            };
            self.clear_region(clamped);
            self.push_clip(clamped);
            match cache.as_deref_mut() {
                Some(c) => self.draw_items_cached(items, c),
                None => self.draw_items(items),
            }
            self.pop_clip();
            pixels += (x1 - x0) as u64 * (y1 - y0) as u64;
        }
        pixels
    }

    /// Borrow the raw RGBA buffer.
    #[must_use]
    pub fn as_raw(&self) -> &[u8] {
        &self.buf
    }
}

/// Hit test: return topmost item id containing point (respecting transform approx and clip).
pub fn hit_test(items: &[DisplayItem], px: f32, py: f32) -> Option<Id> {
    for item in items.iter().rev() {
        match item {
            DisplayItem::Rect {
                rect,
                transform,
                id,
                clip,
                ..
            } => {
                if !clip_contains(*clip, px, py) {
                    continue;
                }
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                if tw > 0.0 && th > 0.0 && px >= tx && px < tx + tw && py >= ty && py < ty + th {
                    return Some(id.clone());
                }
            }
            DisplayItem::Ellipse {
                rect,
                transform,
                id,
                clip,
                ..
            } => {
                if !clip_contains(*clip, px, py) {
                    continue;
                }
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                if ellipse_contains(tx, ty, tw, th, px, py) {
                    return Some(id.clone());
                }
            }
            DisplayItem::Text {
                rect,
                transform,
                id,
                clip,
                ..
            }
            | DisplayItem::GlyphInk {
                rect,
                transform,
                id,
                clip,
                ..
            } => {
                if !clip_contains(*clip, px, py) {
                    continue;
                }
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                if tw > 0.0 && th > 0.0 && px >= tx && px < tx + tw && py >= ty && py < ty + th {
                    return Some(id.clone());
                }
            }
            DisplayItem::Path {
                shape,
                transform,
                id,
                clip,
                ..
            } => {
                if !clip_contains(*clip, px, py) {
                    continue;
                }
                let tess = tessellate_local_shape(shape);
                let transformed = transform_contours(&tess.contours, transform);
                if contours_hit_test(&transformed, px, py) {
                    return Some(id.clone());
                }
            }
            _ => {}
        }
    }
    None
}

/// Export RGBA buffer to PNG bytes.
pub fn to_png(r: Rasterizer) -> Vec<u8> {
    let img = r.into_image();
    let mut buf = Vec::new();
    let mut cursor = std::io::Cursor::new(&mut buf);
    img.write_to(&mut cursor, image::ImageFormat::Png).unwrap();
    buf
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rect_fill_respects_clip() {
        let mut r = Rasterizer::new(100, 100);
        r.fill_rect(
            10.0,
            10.0,
            80.0,
            80.0,
            &Paint::Solid {
                r: 255,
                g: 0,
                b: 0,
                a: 255,
            },
        );
        r.push_clip(Geometry {
            x: 30.0,
            y: 30.0,
            width: 40.0,
            height: 40.0,
            rotation: 0.0,
        });
        r.fill_rect(
            10.0,
            10.0,
            80.0,
            80.0,
            &Paint::Solid {
                r: 0,
                g: 255,
                b: 0,
                a: 255,
            },
        );
        r.pop_clip();
        // outside clip should still be red
        let idx = ((20 * 100 + 20) * 4) as usize;
        assert_eq!((r.buf[idx], r.buf[idx + 1], r.buf[idx + 2]), (255, 0, 0));
        // inside clip should be green
        let idx = ((50 * 100 + 50) * 4) as usize;
        assert_eq!((r.buf[idx], r.buf[idx + 1], r.buf[idx + 2]), (0, 255, 0));
    }

    #[test]
    fn hit_test_returns_topmost() {
        let items = vec![
            DisplayItem::Rect {
                id: Id::parse("a").unwrap(),
                rect: Geometry {
                    x: 0.0,
                    y: 0.0,
                    width: 100.0,
                    height: 100.0,
                    rotation: 0.0,
                },
                paint: Paint::None,
                transform: Transform::identity(),
                clip: None,
            },
            DisplayItem::Rect {
                id: Id::parse("b").unwrap(),
                rect: Geometry {
                    x: 50.0,
                    y: 50.0,
                    width: 100.0,
                    height: 100.0,
                    rotation: 0.0,
                },
                paint: Paint::None,
                transform: Transform::identity(),
                clip: None,
            },
        ];
        assert_eq!(hit_test(&items, 25.0, 25.0), Some(Id::parse("a").unwrap()));
        assert_eq!(hit_test(&items, 75.0, 75.0), Some(Id::parse("b").unwrap()));
        assert_eq!(hit_test(&items, 200.0, 200.0), None);
    }

    #[test]
    fn png_export_roundtrip() {
        let mut r = Rasterizer::new(10, 10);
        r.fill_rect(
            0.0,
            0.0,
            10.0,
            10.0,
            &Paint::Solid {
                r: 12,
                g: 34,
                b: 56,
                a: 255,
            },
        );
        let bytes = to_png(r);
        assert!(bytes.len() > 8);
        assert_eq!(&bytes[0..8], &[137, 80, 78, 71, 13, 10, 26, 10]); // PNG signature
    }

    #[test]
    fn ellipse_covers_center_and_misses_box_corner() {
        let mut raster = Rasterizer::new(40, 40);
        raster.fill_ellipse(
            0.0,
            0.0,
            40.0,
            40.0,
            &Paint::Solid {
                r: 10,
                g: 20,
                b: 30,
                a: 255,
            },
        );
        let center = ((20 * 40 + 20) * 4) as usize;
        assert_eq!(&raster.buf[center..center + 4], &[10, 20, 30, 255]);
        assert_eq!(&raster.buf[0..4], &[0, 0, 0, 0]);
        let items = vec![DisplayItem::Ellipse {
            id: Id::parse("disk").unwrap(),
            rect: Geometry {
                x: 0.0,
                y: 0.0,
                width: 40.0,
                height: 40.0,
                rotation: 0.0,
            },
            paint: Paint::None,
            transform: Transform::identity(),
            clip: None,
        }];
        assert_eq!(
            hit_test(&items, 20.0, 20.0),
            Some(Id::parse("disk").unwrap())
        );
        assert_eq!(hit_test(&items, 0.0, 0.0), None);
        assert_eq!(
            hit_test(&items, 20.0, 0.0),
            Some(Id::parse("disk").unwrap())
        );
    }

    #[test]
    fn glyph_outline_is_not_a_solid_quad() {
        let face = lh_text::pinned_font_face();
        let contours =
            lh_text::ink_contours(lh_text::PINNED_FONT_BYTES, &face, "O", 36.0, 48.0, 8.0, 8.0)
                .expect("shape O");
        assert!(contours.len() >= 2, "O needs an outer contour and a hole");
        let mut raster = Rasterizer::new(64, 64);
        raster.fill_contours(
            &contours,
            &Paint::Solid {
                r: 0,
                g: 0,
                b: 0,
                a: 255,
            },
        );
        let mut min_x = 64u32;
        let mut min_y = 64u32;
        let mut max_x = 0u32;
        let mut max_y = 0u32;
        let mut ink = 0u32;
        for y in 0..64 {
            for x in 0..64 {
                let idx = ((y * 64 + x) * 4) as usize;
                if raster.buf[idx + 3] == 255 {
                    ink += 1;
                    min_x = min_x.min(x);
                    min_y = min_y.min(y);
                    max_x = max_x.max(x);
                    max_y = max_y.max(y);
                }
            }
        }
        assert!(ink > 20, "expected real outline coverage, got {ink}");
        let mid_x = (min_x + max_x) / 2;
        let mid_y = (min_y + max_y) / 2;
        let mid = ((mid_y * 64 + mid_x) * 4) as usize;
        assert_eq!(
            raster.buf[mid + 3],
            0,
            "counter of O at {mid_x},{mid_y} was filled; ink bbox {min_x},{min_y}-{max_x},{max_y}"
        );
    }

    #[test]
    fn fill_contours_half_open_clip_has_no_1px_bleed() {
        // Box [12, 36) x [152, 170) with a solid contour spanning [10, 42] x [150, 176]
        let contours = vec![vec![
            (10.0, 150.0),
            (42.0, 150.0),
            (42.0, 176.0),
            (10.0, 176.0),
        ]];
        let items = vec![DisplayItem::GlyphInk {
            id: Id::parse("clipped_text").unwrap(),
            rect: Geometry {
                x: 12.0,
                y: 152.0,
                width: 24.0,
                height: 18.0,
                rotation: 0.0,
            },
            paint: Paint::Solid {
                r: 15,
                g: 23,
                b: 42,
                a: 255,
            },
            contours,
            transform: Transform::identity(),
            clip: Some(Geometry {
                x: 12.0,
                y: 152.0,
                width: 24.0,
                height: 18.0,
                rotation: 0.0,
            }),
        }];
        let raster = rasterize(&items, 48, 180);
        for y in 148..178 {
            for x in 8..45 {
                let idx = ((y * 48 + x) * 4) as usize;
                let inside = (12..36).contains(&x) && (152..170).contains(&y);
                let expected = if inside {
                    [15, 23, 42, 255]
                } else {
                    [0, 0, 0, 0]
                };
                assert_eq!(
                    &raster.buf[idx..idx + 4],
                    &expected,
                    "pixel ({x}, {y}) mismatch"
                );
            }
        }
    }

    #[test]
    fn hit_test_respects_clip_and_half_open_boundary() {
        let clip = Geometry {
            x: 20.0,
            y: 20.0,
            width: 30.0,
            height: 20.0,
            rotation: 0.0,
        };
        let items = vec![
            DisplayItem::Rect {
                id: Id::parse("bg").unwrap(),
                rect: Geometry {
                    x: 0.0,
                    y: 0.0,
                    width: 100.0,
                    height: 100.0,
                    rotation: 0.0,
                },
                paint: Paint::None,
                transform: Transform::identity(),
                clip: None,
            },
            DisplayItem::Rect {
                id: Id::parse("child").unwrap(),
                rect: Geometry {
                    x: 30.0,
                    y: 25.0,
                    width: 40.0,
                    height: 30.0,
                    rotation: 0.0,
                },
                paint: Paint::None,
                transform: Transform::identity(),
                clip: Some(clip),
            },
        ];
        // Inside both clip and child -> hits child
        assert_eq!(
            hit_test(&items, 40.0, 30.0),
            Some(Id::parse("child").unwrap())
        );
        // Right at half-open right/bottom clip edge -> misses child, falls through to bg
        assert_eq!(hit_test(&items, 50.0, 30.0), Some(Id::parse("bg").unwrap()));
        assert_eq!(hit_test(&items, 40.0, 40.0), Some(Id::parse("bg").unwrap()));
        // Well outside clip -> misses child, hits bg
        assert_eq!(hit_test(&items, 60.0, 45.0), Some(Id::parse("bg").unwrap()));
    }

    #[test]
    fn nested_push_clip_intersects() {
        let mut r = Rasterizer::new(50, 50);
        r.push_clip(Geometry {
            x: 10.0,
            y: 10.0,
            width: 20.0,
            height: 20.0,
            rotation: 0.0,
        });
        r.push_clip(Geometry {
            x: 20.0,
            y: 20.0,
            width: 20.0,
            height: 20.0,
            rotation: 0.0,
        });
        r.fill_rect(
            0.0,
            0.0,
            50.0,
            50.0,
            &Paint::Solid {
                r: 1,
                g: 2,
                b: 3,
                a: 255,
            },
        );
        r.pop_clip();
        r.pop_clip();
        // Intersection is [20, 30) x [20, 30)
        let inside = ((25 * 50 + 25) * 4) as usize;
        assert_eq!(&r.buf[inside..inside + 4], &[1, 2, 3, 255]);
        let outer_only = ((15 * 50 + 15) * 4) as usize;
        assert_eq!(&r.buf[outer_only..outer_only + 4], &[0, 0, 0, 0]);
        let inner_only = ((35 * 50 + 35) * 4) as usize;
        assert_eq!(&r.buf[inner_only..inner_only + 4], &[0, 0, 0, 0]);
    }
}

#[cfg(test)]
mod pf07_pf08_tests {
    use super::*;

    fn rect(id: &str, x: f32, y: f32, w: f32, h: f32, r: u8, g: u8, b: u8) -> DisplayItem {
        DisplayItem::Rect {
            id: Id::parse(id).unwrap(),
            rect: Geometry {
                x,
                y,
                width: w,
                height: h,
                rotation: 0.0,
            },
            paint: Paint::Solid { r, g, b, a: 255 },
            transform: Transform::identity(),
            clip: None,
        }
    }

    fn surface(w: f32, h: f32) -> Geometry {
        Geometry {
            x: 0.0,
            y: 0.0,
            width: w,
            height: h,
            rotation: 0.0,
        }
    }

    /// A patterned (checkerboard) background plus a movable card.
    fn patterned_scene(card_x: f32, card_y: f32) -> Vec<DisplayItem> {
        let mut items = Vec::new();
        for row in 0..8 {
            for col in 0..8 {
                let dark = (row + col) % 2 == 0;
                let (r, g, b) = if dark { (40, 40, 40) } else { (200, 200, 200) };
                items.push(rect(
                    &format!("bg-{row}-{col}"),
                    col as f32 * 20.0,
                    row as f32 * 20.0,
                    20.0,
                    20.0,
                    r,
                    g,
                    b,
                ));
            }
        }
        items.push(rect("card", card_x, card_y, 40.0, 30.0, 220, 30, 30));
        items
    }

    #[test]
    fn pf07_dirty_redraw_equals_full_render_on_patterned_background() {
        let (w, h) = (160u32, 160u32);
        let before = patterned_scene(20.0, 20.0);
        let after = patterned_scene(90.0, 70.0);

        // Previous frame buffer, then refresh only the card's old+new bounds.
        let previous = rasterize(&before, w, h).into_image().into_raw();
        let mut raster = Rasterizer::from_raw(w, h, previous);
        let regions = vec![
            Geometry {
                x: 20.0,
                y: 20.0,
                width: 40.0,
                height: 30.0,
                rotation: 0.0,
            },
            Geometry {
                x: 90.0,
                y: 70.0,
                width: 40.0,
                height: 30.0,
                rotation: 0.0,
            },
        ];
        let pixels = raster.redraw_regions(&after, &regions);
        let dirty = raster.into_image().into_raw();

        let full = rasterize(&after, w, h).into_image().into_raw();
        assert_eq!(
            dirty, full,
            "dirty-rect render must equal full render pixel-for-pixel"
        );
        assert!(
            pixels > 0 && pixels < (w as u64 * h as u64),
            "redraw only part of the surface"
        );
    }

    #[test]
    fn pf07_dirty_redraw_with_effect_margin_equals_full_render() {
        let (w, h) = (120u32, 120u32);
        // A card with a shadow offset +8,+8 (margin expands the dirty region).
        let before = vec![
            rect("bg", 0.0, 0.0, 120.0, 120.0, 250, 250, 250),
            rect("shadow", 28.0, 28.0, 40.0, 30.0, 0, 0, 0),
            rect("card", 20.0, 20.0, 40.0, 30.0, 30, 90, 200),
        ];
        let after = vec![
            rect("bg", 0.0, 0.0, 120.0, 120.0, 250, 250, 250),
            rect("shadow", 68.0, 58.0, 40.0, 30.0, 0, 0, 0),
            rect("card", 60.0, 50.0, 40.0, 30.0, 30, 90, 200),
        ];
        let previous = rasterize(&before, w, h).into_image().into_raw();
        let mut raster = Rasterizer::from_raw(w, h, previous);
        // Old+new card bounds expanded by the 8px shadow margin.
        let regions = vec![
            Geometry {
                x: 12.0,
                y: 12.0,
                width: 56.0,
                height: 46.0,
                rotation: 0.0,
            },
            Geometry {
                x: 52.0,
                y: 42.0,
                width: 56.0,
                height: 46.0,
                rotation: 0.0,
            },
        ];
        raster.redraw_regions(&after, &regions);
        let dirty = raster.into_image().into_raw();
        let full = rasterize(&after, w, h).into_image().into_raw();
        assert_eq!(
            dirty, full,
            "shadow margin must be covered by the dirty region"
        );
    }

    #[test]
    fn pf08_culling_drops_offview_and_pixels_match_full_render() {
        let (w, h) = (100u32, 100u32);
        let mut items = vec![rect("visible", 10.0, 10.0, 30.0, 30.0, 200, 0, 0)];
        // 200 fully off-view nodes to the right and below.
        for i in 0..200 {
            items.push(rect(
                &format!("off-{i}"),
                500.0 + i as f32,
                500.0,
                10.0,
                10.0,
                0,
                200,
                0,
            ));
        }
        let extents = vec![EffectExtent::Margin(0.0); items.len()];
        let (kept, culled) = cull_items(&items, &extents, surface(w as f32, h as f32));
        assert_eq!(culled, 200);
        assert_eq!(kept.len(), 1);
        let culled_render = rasterize(&kept, w, h).into_image().into_raw();
        let full_render = rasterize(&items, w, h).into_image().into_raw();
        assert_eq!(
            culled_render, full_render,
            "culling must not change visible pixels"
        );
    }

    #[test]
    fn pf08_offview_shadow_caster_is_retained() {
        let (w, h) = (100u32, 100u32);
        // Caster box is off-view to the left, but its shadow reaches into view.
        let caster = rect("caster", -80.0, 20.0, 40.0, 40.0, 10, 10, 10);
        let shadow = rect("shadow", -10.0, 25.0, 60.0, 40.0, 0, 0, 0);
        let items = vec![caster, shadow];
        // Caster has a known 60px effect margin; shadow has its own bounds.
        let extents = vec![EffectExtent::Margin(60.0), EffectExtent::Margin(0.0)];
        let (kept, culled) = cull_items(&items, &extents, surface(w as f32, h as f32));
        assert_eq!(
            culled, 0,
            "off-view caster with a visible shadow must remain"
        );
        assert_eq!(kept.len(), 2);
        let rendered = rasterize(&kept, w, h).into_image().into_raw();
        // Shadow pixel inside the view is painted.
        let idx = ((30 * w + 20) * 4) as usize;
        assert_eq!(&rendered[idx..idx + 4], &[0, 0, 0, 255]);
    }

    #[test]
    fn pf08_unknown_extent_is_never_culled() {
        let (w, h) = (100u32, 100u32);
        let offview = rect("mystery", 5000.0, 5000.0, 10.0, 10.0, 1, 2, 3);
        let extents = vec![EffectExtent::Unknown];
        let (kept, culled) = cull_items(&[offview], &extents, surface(w as f32, h as f32));
        assert_eq!(culled, 0, "unknown effect extent must disable culling");
        assert_eq!(kept.len(), 1);
    }

    #[test]
    fn pf08_partially_visible_node_is_kept() {
        let (w, h) = (100u32, 100u32);
        let edge = rect("edge", 90.0, 90.0, 40.0, 40.0, 5, 5, 5);
        let extents = vec![EffectExtent::Margin(0.0)];
        let (kept, culled) = cull_items(&[edge], &extents, surface(w as f32, h as f32));
        assert_eq!(culled, 0);
        assert_eq!(kept.len(), 1);
    }

    fn curved_badge_shape(ctrl_x: f32) -> LocalVectorShape {
        LocalVectorShape::with_flatten_steps(
            vec![
                PathCommand::MoveTo { x: 4.0, y: 4.0 },
                PathCommand::QuadTo {
                    cx: ctrl_x,
                    cy: 2.0,
                    x: 36.0,
                    y: 4.0,
                },
                PathCommand::CubicTo {
                    c1x: 40.0,
                    c1y: 12.0,
                    c2x: 40.0,
                    c2y: 28.0,
                    x: 36.0,
                    y: 36.0,
                },
                PathCommand::LineTo { x: 4.0, y: 36.0 },
                PathCommand::Close,
            ],
            12,
        )
    }

    #[test]
    fn pf10_hundred_translations_reuse_tessellation_and_control_point_edit_rebuilds_once() {
        let shape = curved_badge_shape(20.0);
        let mut cache = GeometryCache::new(16);
        let paint = Paint::Solid {
            r: 40,
            g: 120,
            b: 220,
            a: 255,
        };

        for step in 0..100 {
            let item = DisplayItem::Path {
                id: Id::parse("badge").unwrap(),
                rect: shape.local_bounds(),
                shape: shape.clone(),
                paint: paint.clone(),
                transform: Transform::translate(step as f32 * 0.5, step as f32 * 0.25),
                clip: None,
            };
            let _raster = rasterize_cached(&[item], 128, 128, &mut cache);
        }

        let after_translations = cache.stats();
        assert_eq!(
            after_translations.tessellations, 1,
            "100 translations must build local curve once"
        );
        assert_eq!(after_translations.misses, 1);
        assert_eq!(after_translations.hits, 99);

        // Changing a single curve control point must trigger exactly one rebuild.
        let edited = curved_badge_shape(28.0);
        let edited_item = DisplayItem::Path {
            id: Id::parse("badge").unwrap(),
            rect: edited.local_bounds(),
            shape: edited,
            paint: paint.clone(),
            transform: Transform::translate(10.0, 10.0),
            clip: None,
        };
        let cached_out = rasterize_cached(std::slice::from_ref(&edited_item), 128, 128, &mut cache);
        let uncached_out = rasterize(&[edited_item], 128, 128);
        assert_eq!(cached_out.as_raw(), uncached_out.as_raw());

        let after_edit = cache.stats();
        assert_eq!(after_edit.tessellations, 2);
        assert_eq!(after_edit.misses, 2);
        assert_eq!(after_edit.hits, 99);
    }

    #[test]
    fn pf10_lru_eviction_negative_test_reproduces_byte_identical_raster() {
        let shape_a = curved_badge_shape(18.0);
        let shape_b = curved_badge_shape(24.0);
        let shape_c = curved_badge_shape(30.0);
        let paint = Paint::Solid {
            r: 220,
            g: 80,
            b: 40,
            a: 255,
        };
        let mut cache = GeometryCache::new(2);

        let item_a = DisplayItem::Path {
            id: Id::parse("a").unwrap(),
            rect: shape_a.local_bounds(),
            shape: shape_a.clone(),
            paint: paint.clone(),
            transform: Transform::translate(4.0, 6.0),
            clip: None,
        };
        let item_b = DisplayItem::Path {
            id: Id::parse("b").unwrap(),
            rect: shape_b.local_bounds(),
            shape: shape_b,
            paint: paint.clone(),
            transform: Transform::translate(20.0, 6.0),
            clip: None,
        };
        let item_c = DisplayItem::Path {
            id: Id::parse("c").unwrap(),
            rect: shape_c.local_bounds(),
            shape: shape_c,
            paint: paint.clone(),
            transform: Transform::translate(36.0, 6.0),
            clip: None,
        };

        let _ = rasterize_cached(std::slice::from_ref(&item_a), 96, 64, &mut cache);
        let _ = rasterize_cached(std::slice::from_ref(&item_b), 96, 64, &mut cache);
        // Touch item_c so item_a (LRU) is evicted.
        let _ = rasterize_cached(std::slice::from_ref(&item_c), 96, 64, &mut cache);
        let mid_stats = cache.stats();
        assert_eq!(mid_stats.evictions, 1);
        assert_eq!(mid_stats.entries, 2);

        // Re-drawing evicted shape A at a different translation must rebuild and match uncached byte-for-byte.
        let item_a_moved = DisplayItem::Path {
            id: Id::parse("a").unwrap(),
            rect: shape_a.local_bounds(),
            shape: shape_a,
            paint,
            transform: Transform::translate(14.0, 12.0),
            clip: None,
        };
        let cached_after_eviction =
            rasterize_cached(std::slice::from_ref(&item_a_moved), 96, 64, &mut cache);
        let uncached_baseline = rasterize(&[item_a_moved], 96, 64);

        assert_eq!(
            cached_after_eviction.as_raw(),
            uncached_baseline.as_raw(),
            "post-eviction rasterized RGBA must be byte-identical to uncached"
        );
        let final_stats = cache.stats();
        assert_eq!(final_stats.evictions, 2);
        assert_eq!(final_stats.tessellations, 4);
    }
}
