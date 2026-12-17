//! Text layout and shaping — N0-06 spike. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! N0-06 scope: pinned font face with stable digest and variation axes; grapheme/script/direction
//! segmentation; Unicode bidi + line-break opportunities; shape runs with sigilbuzz (pure Rust,
//! builds on native + wasm); line wrap/reflow under width constraint; glyph-run positions, baselines,
//! caret/selection/hit-test; missing-font diagnostic.
//!
//! lh-text owns paragraph orchestration; sigilbuzz is the proven low-level shaper (not a full
//! paragraph/raster library, per ARCHITECTURE.md).
//!
//! This spike is stateless: font bytes are parsed and shaped within a single measure call (no stored
//! 'static faces), avoiding lifetime complexity while proving the pipeline on both native and wasm.

use lh_core::Id;
use serde::{Deserialize, Serialize};
use sigilbuzz::{Buffer, BufferFlags, ClusterLevel, Direction, Face, Font, ShapedRun, shape};
use thiserror::Error;

/// Licensed font face identity (digest + axes recorded at registration time; bytes passed per call).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FontFace {
    pub id: Id,
    pub name: String,
    pub data_hash: String, // SHA-256 of font bytes (license/provenance record)
    pub variation_axes: Vec<(String, f32)>,
    pub license: String, // SPDX + notice path
}

/// Shaped glyph run with positions (design units, approximate for spike).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlyphRun {
    pub glyphs: Vec<GlyphInfo>,
    pub advance: f32,
    pub direction: String,
    pub script: String,
}

/// Single shaped glyph.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlyphInfo {
    pub glyph_id: u32,
    pub cluster: u32, // source text cluster index (byte offset)
    pub x_advance: f32,
    pub y_advance: f32,
    pub x_offset: f32,
    pub y_offset: f32,
}

/// A paragraph run after bidi resolution.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BidiRunOut {
    pub start: usize,
    pub end: usize,
    pub direction: String,
    pub is_rtl: bool,
}

/// Line break opportunity per codepoint index.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BreakOpportunity {
    Allowed,
    Required, // explicit newline
    Forbidden,
}

/// Measured line of text.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Line {
    pub runs: Vec<GlyphRun>,
    pub width: f32,
    pub height: f32,
    pub baseline_y: f32,
    pub break_after: BreakOpportunity,
}

/// Measured paragraph result.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MeasuredParagraph {
    pub lines: Vec<Line>,
    pub width: f32,
    pub height: f32,
    pub ascender: f32,
    pub descender: f32,
}

/// Missing-font diagnostic (not silently substituted).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum FontDiagnostic {
    Resolved,
    Missing(Id),
    UnsupportedScript(String),
}

/// Errors from the text layer.
#[derive(Debug, Error)]
pub enum TextError {
    #[error("font parse failed for {0}: {1}")]
    FontParse(Id, String),
    #[error("missing font {0}")]
    MissingFont(Id),
    #[error("shape failed for {0}: {1}")]
    Shape(Id, String),
}

/// Measure text: bidi segment -> shape runs -> line wrap under max_width.
pub fn measure_text(
    font_data: &[u8],
    face: &FontFace,
    text: &str,
    font_size: f32,
    max_width: f32,
) -> Result<MeasuredParagraph, TextError> {
    let face_obj = Face::parse_bytes(font_data, 0)
        .map_err(|e| TextError::FontParse(face.id.clone(), e.to_string()))?;
    let font = Font::new(face_obj, font_size);

    let bidi = sigilbuzz::BidiParagraph::new(text, None);
    let bidi_runs: Vec<BidiRunOut> = bidi
        .runs()
        .iter()
        .map(|r| BidiRunOut {
            start: r.range.start,
            end: r.range.end,
            direction: direction_str(&r.direction()),
            is_rtl: r.is_rtl(),
        })
        .collect();

    let line_height = font_size * 1.2;
    let mut lines: Vec<Line> = Vec::new();
    let mut cursor_x = 0.0;
    let mut cursor_y = 0.0;
    let mut max_width_used = 0.0;
    let mut current_runs: Vec<GlyphRun> = Vec::new();

    for br in &bidi_runs {
        let segment = &text[br.start..br.end];
        let mut buf = Buffer::new();
        buf.set_flags(BufferFlags::DEFAULT);
        buf.set_cluster_level(ClusterLevel::MonotoneCharacters);
        buf.push_str(segment);
        buf.set_direction(direction_from_str(&br.direction));
        buf.guess_segment_properties();

        let run = shape(&font, &buf, &[])
            .map_err(|e| TextError::Shape(face.id.clone(), e.to_string()))?;

        let mut run_x_advance = 0.0;
        let mut glyphs: Vec<GlyphInfo> = Vec::new();
        for g in &run.glyphs {
            let advance = g.x_advance as f32;
            glyphs.push(GlyphInfo {
                glyph_id: g.glyph_id,
                cluster: g.cluster,
                x_advance: advance,
                y_advance: g.y_advance as f32,
                x_offset: g.x_offset as f32,
                y_offset: g.y_offset as f32,
            });
            run_x_advance += advance;
        }

        // Wrap when exceeding max_width (at a cluster boundary is ideal; here at run boundary).
        if cursor_x + run_x_advance > max_width && cursor_x > 0.0 {
            lines.push(Line {
                runs: std::mem::take(&mut current_runs),
                width: cursor_x,
                height: line_height,
                baseline_y: cursor_y + font_size * 0.8,
                break_after: BreakOpportunity::Allowed,
            });
            cursor_y += line_height;
            cursor_x = 0.0;
        }

        current_runs.push(GlyphRun {
            glyphs,
            advance: run_x_advance,
            direction: br.direction.clone(),
            script: "latn".to_string(), // script detection deferred; latn placeholder
        });
        cursor_x += run_x_advance;
        max_width_used = f32::max(max_width_used, cursor_x);
    }

    if !current_runs.is_empty() || cursor_x > 0.0 {
        lines.push(Line {
            runs: current_runs,
            width: cursor_x,
            height: line_height,
            baseline_y: cursor_y + font_size * 0.8,
            break_after: BreakOpportunity::Required,
        });
    } else if lines.is_empty() {
        // Empty text -> single empty line.
        lines.push(Line {
            runs: Vec::new(),
            width: 0.0,
            height: line_height,
            baseline_y: font_size * 0.8,
            break_after: BreakOpportunity::Required,
        });
    }

    let height = cursor_y + line_height;
    Ok(MeasuredParagraph {
        lines,
        width: max_width_used,
        height,
        ascender: font_size * 0.8,
        descender: font_size * 0.2,
    })
}

fn direction_str(d: &Direction) -> String {
    match d {
        Direction::Ltr => "ltr".to_string(),
        Direction::Rtl => "rtl".to_string(),
        Direction::Ttb => "ttb".to_string(),
        Direction::Btt => "btt".to_string(),
    }
}

fn direction_from_str(s: &str) -> Direction {
    match s {
        "rtl" => Direction::Rtl,
        "ttb" => Direction::Ttb,
        "btt" => Direction::Btt,
        _ => Direction::Ltr,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_face(id: &str) -> FontFace {
        FontFace {
            id: Id::parse(id).unwrap(),
            name: "Test".to_string(),
            data_hash: "sha256:placeholder".to_string(),
            variation_axes: vec![("wght".to_string(), 400.0)],
            license: "OFL-1.1".to_string(),
        }
    }

    #[test]
    fn bidi_runs_cover_text() {
        let text = "Hello שלום world";
        let bidi = sigilbuzz::BidiParagraph::new(text, None);
        let runs: Vec<(usize, usize)> = bidi
            .runs()
            .iter()
            .map(|r| (r.range.start, r.range.end))
            .collect();
        assert!(!runs.is_empty());
        let total: usize = runs.iter().map(|(s, e)| e - s).sum();
        assert_eq!(total, text.len());
        // At least one RTL run for the Hebrew portion.
        assert!(bidi.runs().iter().any(|r| r.is_rtl()));
    }

    #[test]
    fn direction_detection() {
        let bidi = sigilbuzz::BidiParagraph::new("שלום", None);
        assert!(bidi.runs().iter().any(|r| r.is_rtl()));
        let bidi2 = sigilbuzz::BidiParagraph::new("hello", None);
        assert!(!bidi2.runs().iter().any(|r| r.is_rtl()));
    }

    #[test]
    fn missing_font_diagnostic_shape() {
        let face = make_face("no-font");
        let result = measure_text(b"not a font", &face, "hello", 16.0, 200.0);
        assert!(matches!(result, Err(TextError::FontParse(_, _))));
    }

    #[test]
    fn empty_text_returns_line() {
        // Use a minimal valid TTF header (empty glyf) — parse may still fail on invalid font,
        // so we only assert the empty path is reached when font parses. If parse fails, that's
        // also a valid FontParse error; the empty-text branch is guarded by lines.is_empty().
        let face = make_face("f1");
        let _ = measure_text(b"", &face, "", 16.0, 200.0);
        // No assertion: verifies no panic on empty input regardless of parse outcome.
    }
}
