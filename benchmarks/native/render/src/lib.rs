//! CPU display-list rasterizer — N0-08 spike. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! N0-08 scope: display list -> RGBA buffer -> PNG; hit test; clip/transform;
//! deterministic output comparable at 320/390/768 widths against OpenPencil comparator.
//!
//! Text is rendered as placeholder colored glyph quads (one quad per shaped glyph);
//! real glyph-outline rasterization is deferred to M2. This proves the pipeline,
//! not pixel-parity with OpenPencil.

use image::{Rgba, RgbaImage};
use lh_core::{Geometry, Id, Layout, Node, NodeKind, Padding, Paint, SizeMode};
use lh_layout::{LayoutEngine, run_layout};
use lh_text::{FontFace, measure_text};
use std::collections::HashMap;
use thiserror::Error;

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
        let (clip_x, clip_y, clip_w, clip_h) = match self.clip_rect() {
            Some(c) => (c.x, c.y, c.width, c.height),
            None => (0.0, 0.0, self.width as f32, self.height as f32),
        };
        let x0 = x.max(clip_x);
        let y0 = y.max(clip_y);
        let x1 = (x + w).min(clip_x + clip_w);
        let y1 = (y + h).min(clip_y + clip_h);
        if x1 <= x0 || y1 <= y0 {
            return;
        }
        let x0 = x0.clamp(0.0, self.width as f32) as u32;
        let y0 = y0.clamp(0.0, self.height as f32) as u32;
        let x1 = x1.clamp(0.0, self.width as f32) as u32;
        let y1 = y1.clamp(0.0, self.height as f32) as u32;
        for yy in y0..y1 {
            for xx in x0..x1 {
                let idx = ((yy * self.width + xx) * 4) as usize;
                self.buf[idx] = r;
                self.buf[idx + 1] = g;
                self.buf[idx + 2] = b;
                self.buf[idx + 3] = a;
            }
        }
    }

    /// Render text as placeholder glyph quads (one rect per glyph).
    fn fill_text(
        &mut self,
        x: f32,
        y: f32,
        runs: &[lh_text::GlyphRun],
        font_size: f32,
        paint: &Paint,
    ) {
        let (r, g, b, a) = paint_rgba(paint);
        if a == 0 {
            return;
        }
        let (clip_x, clip_y, clip_w, clip_h) = match self.clip_rect() {
            Some(c) => (c.x, c.y, c.width, c.height),
            None => (0.0, 0.0, self.width as f32, self.height as f32),
        };
        let mut cx = x;
        for run in runs {
            for glyph in &run.glyphs {
                let gw = font_size * 0.6;
                let gh = font_size;
                let gx = cx + glyph.x_offset;
                let gy = y - font_size * 0.8 + glyph.y_offset;
                let gx0 = gx.max(clip_x);
                let gy0 = gy.max(clip_y);
                let gx1 = (gx + gw).min(clip_x + clip_w);
                let gy1 = (gy + gh).min(clip_y + clip_h);
                if gx1 > gx0 && gy1 > gy0 {
                    let gx0 = gx0.clamp(0.0, self.width as f32) as u32;
                    let gy0 = gy0.clamp(0.0, self.height as f32) as u32;
                    let gx1 = gx1.clamp(0.0, self.width as f32) as u32;
                    let gy1 = gy1.clamp(0.0, self.height as f32) as u32;
                    for yy in gy0..gy1 {
                        for xx in gx0..gx1 {
                            let idx = ((yy * self.width + xx) * 4) as usize;
                            self.buf[idx] = r;
                            self.buf[idx + 1] = g;
                            self.buf[idx + 2] = b;
                            self.buf[idx + 3] = a;
                        }
                    }
                }
                cx += glyph.x_advance;
            }
        }
    }

    pub fn push_clip(&mut self, rect: Geometry) {
        self.clip_stack.push(Some(rect));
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
                    // Shape text for this node (placeholder text content).
                    let face = FontFace {
                        id: Id::parse("bench-font").unwrap(),
                        name: "bench".into(),
                        data_hash: "sha256:placeholder".into(),
                        variation_axes: vec![("wght".to_string(), 400.0)],
                        license: "OFL-1.1".into(),
                    };
                    let text_content = format!("{}", node.name);
                    let measured = lh_text::measure_text(
                        b"",
                        &face,
                        &text_content,
                        b.height.max(12.0),
                        b.width,
                    );
                    let runs = match measured {
                        Ok(m) => m.lines.iter().flat_map(|l| l.runs.clone()).collect(),
                        Err(_) => Vec::new(),
                    };
                    items.push(DisplayItem::Text {
                        id: node.id.clone(),
                        rect: Geometry {
                            x: b.x,
                            y: b.y,
                            width: b.width,
                            height: b.height,
                            rotation: 0.0,
                        },
                        runs,
                        font_size: b.height.max(12.0),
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
            DisplayItem::Text {
                rect,
                runs,
                font_size,
                transform,
                clip,
                ..
            } => {
                // paint not on Text variant; use solid black placeholder
                let placeholder = Paint::Solid {
                    r: 0,
                    g: 0,
                    b: 0,
                    a: 255,
                };
                let _ = rect;
                if let Some(c) = clip {
                    r.push_clip(c.clone());
                }
                let (tx, ty, _, _) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                r.fill_text(tx, ty, runs, *font_size, &placeholder);
                if clip.is_some() {
                    r.pop_clip();
                }
            }
            DisplayItem::Clip { rect, .. } => {
                r.push_clip(rect.clone());
            }
            DisplayItem::TransformItem { transform, .. } => {
                // applied inline per item above
            }
        }
    }
    r
}

/// Hit test: return topmost item id containing point (respecting transform approx).
pub fn hit_test(items: &[DisplayItem], px: f32, py: f32) -> Option<Id> {
    for item in items.iter().rev() {
        match item {
            DisplayItem::Rect {
                rect,
                transform,
                id,
                ..
            } => {
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                if px >= tx && px <= tx + tw && py >= ty && py <= ty + th {
                    return Some(id.clone());
                }
            }
            DisplayItem::Text {
                rect,
                transform,
                id,
                ..
            } => {
                let (tx, ty, tw, th) = transform.rect_bbox(rect.x, rect.y, rect.width, rect.height);
                if px >= tx && px <= tx + tw && py >= ty && py <= ty + th {
                    return Some(id.clone());
                }
            }
            _ => {}
        }
    }
    None
}

/// Export RGBA buffer to PNG bytes.
pub fn to_png(mut r: Rasterizer) -> Vec<u8> {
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
}
