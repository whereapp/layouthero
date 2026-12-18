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
    for item in items {
        match item {
            DisplayItem::Rect {
                rect,
                paint,
                transform,
                clip,
                ..
            } => {
                if let Some(c) = clip {
                    r.push_clip(c.clone());
                }
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                r.fill_rect(tx, ty, tw, th, paint);
                if clip.is_some() {
                    r.pop_clip();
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
                    r.push_clip(*c);
                }
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                r.fill_ellipse(tx, ty, tw, th, paint);
                if clip.is_some() {
                    r.pop_clip();
                }
            }
            DisplayItem::GlyphInk {
                paint,
                contours,
                clip,
                ..
            } => {
                if let Some(c) = clip {
                    r.push_clip(*c);
                }
                r.fill_contours(contours, paint);
                if clip.is_some() {
                    r.pop_clip();
                }
            }
            DisplayItem::Text { .. } => {
                // No placeholder quads. Outlines arrive as GlyphInk.
            }
            DisplayItem::Clip { rect, .. } => {
                r.push_clip(rect.clone());
            }
            DisplayItem::TransformItem { transform: _, .. } => {
                // applied inline per item above
            }
        }
    }
    r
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
