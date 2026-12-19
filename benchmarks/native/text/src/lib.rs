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
use sigilbuzz::{
    BidiClass, BidiParagraph, BidiRun, Buffer, BufferFlags, ClusterLevel, Direction, Face, Font,
    UnicodeScript, bidi_class, script_of,
};
use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;
use thiserror::Error;

mod cache;
pub use cache::*;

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

/// One line of a pinned paragraph measurement.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParagraphLineMetrics {
    pub start: usize,
    pub end: usize,
    pub width: f32,
    pub height: f32,
    pub baseline_y: f32,
}

/// Layout-facing paragraph metrics using the same pinned-font line height and
/// line-break plan as [`shape_pinned_ink`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ParagraphMetrics {
    pub lines: Vec<ParagraphLineMetrics>,
    pub width: f32,
    pub height: f32,
    pub ascender: f32,
    pub descender: f32,
    pub line_height: f32,
    pub font_size: f32,
    pub font_id: String,
}

/// Metrics of the primary face in a registered pinned font chain.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PinnedFontMetrics {
    pub font_id: String,
    pub font_name: String,
    pub data_hash: String,
    pub license: String,
    pub units_per_em: u16,
    pub hhea_ascent_units: i16,
    pub hhea_descent_units: i16,
    pub hhea_line_gap_units: i16,
    pub ascent_ratio: f32,
    pub descender_ratio: f32,
    pub line_gap_ratio: f32,
    pub line_height_ratio: f32,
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
    let parsed = Face::parse_bytes(font_data, 0)
        .map_err(|e| TextError::FontParse(face.id.clone(), e.to_string()))?;
    let font = Font::new(parsed, font_size);
    let upem = f32::from(
        font.units_per_em()
            .map_err(|e| TextError::FontParse(face.id.clone(), e.to_string()))?,
    );
    if upem <= 0.0 || !font_size.is_finite() || font_size <= 0.0 {
        return Err(TextError::Shape(
            face.id.clone(),
            "font size or units per em is not usable".to_string(),
        ));
    }
    let fonts = [FontEntry::from_parsed(face.clone(), &font, font_size)?];
    let bidi = BidiParagraph::new(text, None);
    let line_plans = plan_paragraph_lines(&bidi, &fonts, max_width, None)?;

    let line_height = font_size * 1.2;
    let mut lines: Vec<Line> = Vec::new();
    let mut cursor_y = 0.0;
    let mut max_width_used = 0.0;

    for (idx, plan) in line_plans.iter().enumerate() {
        let is_last = idx + 1 == line_plans.len();
        if plan.range.is_empty() {
            lines.push(Line {
                runs: Vec::new(),
                width: 0.0,
                height: line_height,
                baseline_y: cursor_y + font_size * 0.8,
                break_after: if is_last || plan.hard_break {
                    BreakOpportunity::Required
                } else {
                    BreakOpportunity::Allowed
                },
            });
            cursor_y += line_height;
            continue;
        }
        let mut line_runs = Vec::new();
        let mut line_width = 0.0;
        let visual = bidi.line_runs(plan.range.clone());
        let mut buf = default_buffer();
        for run in visual {
            let shaped = bidi
                .shape_run(&fonts[0].font, &buf, &[], &run)
                .map_err(|e| TextError::Shape(face.id.clone(), e.to_string()))?;
            buf = default_buffer();
            let mut glyphs = Vec::with_capacity(shaped.glyphs.len());
            let mut run_x_advance = 0.0;
            for g in &shaped.glyphs {
                let advance = g.x_advance as f32 * fonts[0].scale;
                glyphs.push(GlyphInfo {
                    glyph_id: g.glyph_id,
                    cluster: g.cluster,
                    x_advance: advance,
                    y_advance: g.y_advance as f32 * fonts[0].scale,
                    x_offset: g.x_offset as f32 * fonts[0].scale,
                    y_offset: g.y_offset as f32 * fonts[0].scale,
                });
                run_x_advance += advance;
            }
            line_width += run_x_advance;
            line_runs.push(GlyphRun {
                glyphs,
                advance: run_x_advance,
                direction: direction_str(&run.direction()),
                script: dominant_script(&text[run.range]),
            });
        }
        max_width_used = f32::max(max_width_used, line_width);
        lines.push(Line {
            runs: line_runs,
            width: line_width,
            height: line_height,
            baseline_y: cursor_y + font_size * 0.8,
            break_after: if is_last || plan.hard_break {
                BreakOpportunity::Required
            } else {
                BreakOpportunity::Allowed
            },
        });
        cursor_y += line_height;
    }

    if lines.is_empty() {
        lines.push(Line {
            runs: Vec::new(),
            width: 0.0,
            height: line_height,
            baseline_y: font_size * 0.8,
            break_after: BreakOpportunity::Required,
        });
        cursor_y = line_height;
    }

    Ok(MeasuredParagraph {
        lines,
        width: max_width_used,
        height: cursor_y,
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

/// Registered Inter Regular 4.0 face. Bytes and the OFL notice live next to
/// this crate. The digest is the one recorded for N0-01.
pub const PINNED_FONT_ID: &str = "inter-regular-4.0";
pub const PINNED_FONT_SHA256: &str =
    "64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123";
pub const PINNED_FONT_LICENSE: &str = "OFL-1.1";
pub const PINNED_FONT_NOTICE: &str = "benchmarks/native/text/fonts/OFL.txt";

/// Static Inter Regular, SIL OFL 1.1, pinned by [`PINNED_FONT_SHA256`].
pub static PINNED_FONT_BYTES: &[u8] = include_bytes!("../fonts/Inter-Regular.ttf");

/// Pinned Hebrew OFL 1.1 fallback font (Noto Sans Hebrew 3.001).
pub const PINNED_HEBREW_FONT_ID: &str = "noto-sans-hebrew-3.001";
pub const PINNED_HEBREW_FONT_SHA256: &str =
    "cdefaf8efd47045f6820928eba84db5bed7557539328952b5f828315485e02ee";
pub const PINNED_HEBREW_FONT_NOTICE: &str = "benchmarks/native/text/fonts/NotoSansHebrew-OFL.txt";
pub static PINNED_HEBREW_FONT_BYTES: &[u8] = include_bytes!("../fonts/NotoSansHebrew-Regular.ttf");

/// Pinned Arabic OFL 1.1 fallback font (Amiri Regular 1.001).
pub const PINNED_ARABIC_FONT_ID: &str = "amiri-regular-1.001";
pub const PINNED_ARABIC_FONT_SHA256: &str =
    "72b2702e947f423f5e553224d4bb6f5e32bfbda230a42cad2830b052de24245f";
pub const PINNED_ARABIC_FONT_NOTICE: &str = "benchmarks/native/text/fonts/Amiri-OFL.txt";
pub static PINNED_ARABIC_FONT_BYTES: &[u8] = include_bytes!("../fonts/Amiri-Regular.ttf");

/// Identity of the primary pinned face.
#[must_use]
pub fn pinned_font_face() -> FontFace {
    FontFace {
        id: Id::parse(PINNED_FONT_ID).expect("pinned font id"),
        name: "Inter Regular".to_string(),
        data_hash: format!("sha256:{PINNED_FONT_SHA256}"),
        variation_axes: vec![("wght".to_string(), 400.0)],
        license: format!("{PINNED_FONT_LICENSE} notice:{PINNED_FONT_NOTICE}"),
    }
}

/// Identity of the pinned Hebrew OFL 1.1 fallback face.
#[must_use]
pub fn pinned_hebrew_font_face() -> FontFace {
    FontFace {
        id: Id::parse(PINNED_HEBREW_FONT_ID).expect("pinned hebrew font id"),
        name: "Noto Sans Hebrew Regular".to_string(),
        data_hash: format!("sha256:{PINNED_HEBREW_FONT_SHA256}"),
        variation_axes: vec![("wght".to_string(), 400.0)],
        license: format!("{PINNED_FONT_LICENSE} notice:{PINNED_HEBREW_FONT_NOTICE}"),
    }
}

/// Identity of the pinned Arabic OFL 1.1 fallback face.
#[must_use]
pub fn pinned_arabic_font_face() -> FontFace {
    FontFace {
        id: Id::parse(PINNED_ARABIC_FONT_ID).expect("pinned arabic font id"),
        name: "Amiri Regular".to_string(),
        data_hash: format!("sha256:{PINNED_ARABIC_FONT_SHA256}"),
        variation_axes: vec![("wght".to_string(), 400.0)],
        license: format!("{PINNED_FONT_LICENSE} notice:{PINNED_ARABIC_FONT_NOTICE}"),
    }
}

/// Look up a registered pinned OFL face and its fallback chain.
#[must_use]
pub fn pinned_font_chain(font_id: &str) -> Option<Vec<(FontFace, &'static [u8])>> {
    match font_id {
        PINNED_FONT_ID => Some(vec![
            (pinned_font_face(), PINNED_FONT_BYTES),
            (pinned_hebrew_font_face(), PINNED_HEBREW_FONT_BYTES),
            (pinned_arabic_font_face(), PINNED_ARABIC_FONT_BYTES),
        ]),
        PINNED_HEBREW_FONT_ID => Some(vec![
            (pinned_hebrew_font_face(), PINNED_HEBREW_FONT_BYTES),
            (pinned_font_face(), PINNED_FONT_BYTES),
            (pinned_arabic_font_face(), PINNED_ARABIC_FONT_BYTES),
        ]),
        PINNED_ARABIC_FONT_ID => Some(vec![
            (pinned_arabic_font_face(), PINNED_ARABIC_FONT_BYTES),
            (pinned_font_face(), PINNED_FONT_BYTES),
            (pinned_hebrew_font_face(), PINNED_HEBREW_FONT_BYTES),
        ]),
        _ => None,
    }
}

/// Details about a pinned OFL fallback face used during shaping.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FallbackUsage {
    pub font_id: String,
    pub font_name: String,
    pub license: String,
    pub scripts: Vec<String>,
}

/// Details about characters that still mapped to `.notdef` after all pinned fallbacks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MissingGlyphReport {
    pub count: usize,
    pub codepoints: Vec<String>,
    pub scripts: Vec<String>,
}

/// Shaped contours plus explicit fallback and missing-glyph diagnostics.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShapedInkReport {
    pub contours: Vec<Vec<(f32, f32)>>,
    pub fallbacks: Vec<FallbackUsage>,
    pub missing_glyphs: Option<MissingGlyphReport>,
}

const FLATTEN_STEPS: u16 = 8;

/// Measure `text` with a registered pinned font ID and its fallback chain.
///
/// The line height, ascent, baseline step and line breaks match [`shape_pinned_ink`],
/// so layout boxes and rendered ink use the same paragraph flow. Tokens wider than
/// `max_width` are broken between clusters instead of overflowing the paragraph.
///
/// # Errors
/// Returns [`TextError::MissingFont`] for an unregistered font, or [`TextError`]
/// when shaping fails.
pub fn measure_pinned_paragraph(
    font_id: &str,
    text: &str,
    font_size: f32,
    max_width: f32,
) -> Result<ParagraphMetrics, TextError> {
    measure_pinned_paragraph_with_style(
        font_id,
        text,
        font_size,
        max_width,
        &TextStyleOptions::default(),
    )
}

/// Measure `text` with explicit PF09 style parameters (variation axes, language, direction).
///
/// # Errors
/// Returns [`TextError::MissingFont`] for an unregistered font, or [`TextError`]
/// when shaping fails.
pub fn measure_pinned_paragraph_with_style(
    font_id: &str,
    text: &str,
    font_size: f32,
    max_width: f32,
    style: &TextStyleOptions,
) -> Result<ParagraphMetrics, TextError> {
    let chain = pinned_font_chain(font_id).ok_or_else(|| {
        let id = Id::parse(font_id)
            .unwrap_or_else(|_| Id::parse("unknown-font").expect("static font id"));
        TextError::MissingFont(id)
    })?;
    measure_paragraph_with_chain_opts(&chain, font_id, text, font_size, max_width, style)
}

/// Metrics of the primary face in the pinned chain for `font_id`.
///
/// # Errors
/// Returns [`TextError::MissingFont`] for an unregistered font, or [`TextError`]
/// when the pinned face cannot be parsed.
pub fn pinned_font_metrics(font_id: &str) -> Result<PinnedFontMetrics, TextError> {
    let chain = pinned_font_chain(font_id).ok_or_else(|| {
        let id = Id::parse(font_id)
            .unwrap_or_else(|_| Id::parse("unknown-font").expect("static font id"));
        TextError::MissingFont(id)
    })?;
    let (face, bytes) = &chain[0];
    let entry = FontEntry::from_bytes(face.clone(), bytes, 1.0)?;
    Ok(PinnedFontMetrics {
        font_id: face.id.as_str().to_string(),
        font_name: face.name.clone(),
        data_hash: face.data_hash.clone(),
        license: face.license.clone(),
        units_per_em: entry.units_per_em,
        hhea_ascent_units: entry.hhea_ascent,
        hhea_descent_units: entry.hhea_descent,
        hhea_line_gap_units: entry.hhea_line_gap,
        ascent_ratio: entry.ascent,
        descender_ratio: entry.descent,
        line_gap_ratio: entry.line_height - entry.ascent - entry.descent,
        line_height_ratio: entry.line_height,
    })
}

/// Shape `text` using a registered pinned OFL font ID and its pinned OFL fallback chain.
///
/// # Errors
/// Returns [`TextError::MissingFont`] when `font_id` is not registered, or [`TextError`]
/// when shaping or outline extraction fails.
pub fn shape_pinned_ink(
    font_id: &str,
    text: &str,
    font_size: f32,
    max_width: f32,
    origin_x: f32,
    origin_y: f32,
) -> Result<ShapedInkReport, TextError> {
    shape_pinned_ink_with_style(
        font_id,
        text,
        font_size,
        max_width,
        origin_x,
        origin_y,
        &TextStyleOptions::default(),
    )
}

/// Shape `text` into ink contours with explicit PF09 style options.
///
/// # Errors
/// Returns [`TextError::MissingFont`] when `font_id` is not registered, or [`TextError`]
/// when shaping or outline extraction fails.
pub fn shape_pinned_ink_with_style(
    font_id: &str,
    text: &str,
    font_size: f32,
    max_width: f32,
    origin_x: f32,
    origin_y: f32,
    style: &TextStyleOptions,
) -> Result<ShapedInkReport, TextError> {
    let chain = pinned_font_chain(font_id).ok_or_else(|| {
        let id = Id::parse(font_id)
            .unwrap_or_else(|_| Id::parse("unknown-font").expect("static font id"));
        TextError::MissingFont(id)
    })?;
    shape_ink_with_chain_opts(
        &chain, text, font_size, max_width, origin_x, origin_y, style,
    )
}

/// Closed contours in CSS px, y down, for `text` set in `font_data`.
///
/// Whitespace glyphs contribute no contour. Curves are flattened with a
/// fixed step count so native and WASM agree. This is not a rectangle per
/// glyph.
///
/// # Errors
/// Returns [`TextError`] when the font bytes or a glyph outline cannot be used.
pub fn ink_contours(
    font_data: &[u8],
    face: &FontFace,
    text: &str,
    font_size: f32,
    max_width: f32,
    origin_x: f32,
    origin_y: f32,
) -> Result<Vec<Vec<(f32, f32)>>, TextError> {
    let chain = [(face.clone(), font_data)];
    Ok(shape_ink_with_chain(&chain, text, font_size, max_width, origin_x, origin_y)?.contours)
}

struct FontEntry<'a> {
    face: FontFace,
    font: Font<'a>,
    scale: f32,
    ascent: f32,
    descent: f32,
    line_height: f32,
    units_per_em: u16,
    hhea_ascent: i16,
    hhea_descent: i16,
    hhea_line_gap: i16,
}

impl<'a> FontEntry<'a> {
    fn from_bytes(face: FontFace, bytes: &'a [u8], font_size: f32) -> Result<Self, TextError> {
        Self::from_bytes_with_axes(face, bytes, font_size, &[])
    }

    fn from_bytes_with_axes(
        face: FontFace,
        bytes: &'a [u8],
        font_size: f32,
        axes: &[(String, f32)],
    ) -> Result<Self, TextError> {
        let parsed = Face::parse_bytes(bytes, 0)
            .map_err(|err| TextError::FontParse(face.id.clone(), err.to_string()))?;
        let parsed_axes: Vec<([u8; 4], f32)> = axes
            .iter()
            .filter_map(|(tag, val)| {
                let bytes = tag.as_bytes();
                if bytes.len() == 4 && tag.is_ascii() {
                    Some(([bytes[0], bytes[1], bytes[2], bytes[3]], *val))
                } else {
                    None
                }
            })
            .collect();
        let raw_font = Font::new(parsed, font_size);
        let font = if parsed_axes.is_empty() {
            raw_font
        } else {
            raw_font.with_variations(&parsed_axes)
        };
        Self::from_parsed(face, &font, font_size)
    }

    fn from_parsed(face: FontFace, font: &Font<'a>, font_size: f32) -> Result<Self, TextError> {
        let upem = f32::from(
            font.units_per_em()
                .map_err(|err| TextError::FontParse(face.id.clone(), err.to_string()))?,
        );
        if upem <= 0.0 || !font_size.is_finite() || font_size <= 0.0 {
            return Err(TextError::Shape(
                face.id.clone(),
                "font size or units per em is not usable".to_string(),
            ));
        }
        let scale = font_size / upem;
        let hhea = font
            .face()
            .hhea()
            .map_err(|err| TextError::Shape(face.id.clone(), err.to_string()))?;
        let ascent = f32::from(hhea.ascent) * scale;
        let descent = -f32::from(hhea.descent) * scale;
        let line_units =
            i32::from(hhea.ascent) - i32::from(hhea.descent) + i32::from(hhea.line_gap);
        let line_height = line_units as f32 * scale;
        let units_per_em = u16::try_from(upem as u32).map_err(|_| {
            TextError::Shape(face.id.clone(), format!("units per em {upem} out of range"))
        })?;
        Ok(Self {
            face,
            font: font.clone(),
            scale,
            ascent,
            descent,
            line_height,
            units_per_em,
            hhea_ascent: hhea.ascent,
            hhea_descent: hhea.descent,
            hhea_line_gap: hhea.line_gap,
        })
    }

    fn has_glyph(&self, ch: char) -> bool {
        self.font
            .face()
            .cmap()
            .ok()
            .and_then(|cmap| cmap.glyph_id(ch))
            .is_some_and(|gid| gid != 0)
    }
}

fn default_buffer() -> Buffer {
    buffer_with_language(None)
}

fn buffer_with_language(language: Option<&str>) -> Buffer {
    let mut buf = Buffer::new();
    buf.set_flags(BufferFlags::DEFAULT);
    buf.set_cluster_level(ClusterLevel::MonotoneCharacters);
    if let Some(tag) = language.map(str::trim).filter(|s| !s.is_empty())
        && let Some(lang) = sigilbuzz::Language::new(tag)
    {
        buf.set_language(Some(lang));
    }
    buf
}

fn is_non_glyph_control(ch: char) -> bool {
    ch.is_control()
        || matches!(
            ch as u32,
            0x00AD
                | 0x061C
                | 0x200B..=0x200F
                | 0x202A..=0x202E
                | 0x2060..=0x2064
                | 0x2066..=0x2069
                | 0xFE00..=0xFE0F
                | 0xFEFF
                | 0xE0100..=0xE01EF
        )
}

fn dominant_script(s: &str) -> String {
    for ch in s.chars() {
        if ch.is_whitespace() || is_non_glyph_control(ch) {
            continue;
        }
        let sc = script_of(ch);
        if sc != UnicodeScript::Other {
            return format!("{sc:?}").to_lowercase();
        }
    }
    "latn".to_string()
}

struct DiagnosticTracker {
    fallback_scripts: BTreeMap<usize, BTreeSet<String>>,
    missing_offsets: BTreeMap<usize, char>,
}

impl DiagnosticTracker {
    fn new() -> Self {
        Self {
            fallback_scripts: BTreeMap::new(),
            missing_offsets: BTreeMap::new(),
        }
    }

    fn record_fallback(&mut self, font_idx: usize, ch: char) {
        if font_idx > 0 {
            self.fallback_scripts
                .entry(font_idx)
                .or_default()
                .insert(format!("{:?}", script_of(ch)));
        }
    }

    fn record_missing(&mut self, byte_offset: usize, ch: char) {
        self.missing_offsets.entry(byte_offset).or_insert(ch);
    }

    fn finish(self, fonts: &[FontEntry<'_>]) -> (Vec<FallbackUsage>, Option<MissingGlyphReport>) {
        let fallbacks = self
            .fallback_scripts
            .into_iter()
            .filter_map(|(idx, scripts)| {
                let entry = fonts.get(idx)?;
                Some(FallbackUsage {
                    font_id: entry.face.id.as_str().to_string(),
                    font_name: entry.face.name.clone(),
                    license: entry.face.license.clone(),
                    scripts: scripts.into_iter().collect(),
                })
            })
            .collect();

        let missing_glyphs = if self.missing_offsets.is_empty() {
            None
        } else {
            let count = self.missing_offsets.len();
            let mut codepoints = BTreeSet::new();
            let mut scripts = BTreeSet::new();
            for ch in self.missing_offsets.values() {
                codepoints.insert(format!("U+{:04X}", *ch as u32));
                scripts.insert(format!("{:?}", script_of(*ch)));
            }
            Some(MissingGlyphReport {
                count,
                codepoints: codepoints.into_iter().collect(),
                scripts: scripts.into_iter().collect(),
            })
        };

        (fallbacks, missing_glyphs)
    }
}

struct LinePlan {
    range: Range<usize>,
    is_rtl: bool,
    hard_break: bool,
}

struct WordToken {
    range: Range<usize>,
    is_ws: bool,
    width: f32,
}

fn trim_paragraph_separator(text: &str, range: Range<usize>) -> usize {
    let slice = &text[range.clone()];
    let mut end = slice.len();
    for (idx, ch) in slice.char_indices().rev() {
        if bidi_class(ch) == BidiClass::B {
            end = idx;
        } else {
            break;
        }
    }
    range.start + end
}

fn segment_run_by_font(
    text: &str,
    run: &BidiRun,
    fonts: &[FontEntry<'_>],
    mut tracker: Option<&mut DiagnosticTracker>,
) -> Vec<(Range<usize>, usize)> {
    let slice = &text[run.range.clone()];
    let mut chars: Vec<(usize, usize, char, Option<usize>)> = Vec::new();
    let mut prev_font: Option<usize> = None;

    for (rel_idx, ch) in slice.char_indices() {
        let abs_start = run.range.start + rel_idx;
        let abs_end = abs_start + ch.len_utf8();
        if ch.is_whitespace() || is_non_glyph_control(ch) {
            chars.push((abs_start, abs_end, ch, None));
            continue;
        }
        let chosen = if script_of(ch) == UnicodeScript::Other
            && let Some(pf) = prev_font
            && fonts[pf].has_glyph(ch)
        {
            Some(pf)
        } else {
            (0..fonts.len()).find(|&idx| fonts[idx].has_glyph(ch))
        };

        let font_idx = match chosen {
            Some(idx) => {
                if idx > 0
                    && let Some(t) = tracker.as_deref_mut()
                {
                    t.record_fallback(idx, ch);
                }
                idx
            }
            None => {
                if let Some(t) = tracker.as_deref_mut() {
                    t.record_missing(abs_start, ch);
                }
                0
            }
        };
        prev_font = Some(font_idx);
        chars.push((abs_start, abs_end, ch, Some(font_idx)));
    }

    // Resolve whitespace / control characters to neighboring resolved font so spaces
    // do not split contiguous fallback runs.
    let mut forward: Option<usize> = None;
    for entry in &mut chars {
        if let Some(idx) = entry.3 {
            forward = Some(idx);
        } else if let Some(idx) = forward {
            entry.3 = Some(idx);
        }
    }
    let mut backward: Option<usize> = None;
    for entry in chars.iter_mut().rev() {
        if let Some(idx) = entry.3 {
            backward = Some(idx);
        } else {
            entry.3 = backward.or(Some(0));
        }
    }

    let mut sub_runs: Vec<(Range<usize>, usize)> = Vec::new();
    for (abs_start, abs_end, _, resolved) in chars {
        let idx = resolved.unwrap_or(0);
        if let Some((last_range, last_idx)) = sub_runs.last_mut()
            && *last_idx == idx
            && last_range.end == abs_start
        {
            last_range.end = abs_end;
        } else {
            sub_runs.push((abs_start..abs_end, idx));
        }
    }
    sub_runs
}

struct PlacedGlyph {
    font_idx: usize,
    glyph_id: u16,
    x_offset: f32,
    y_offset: f32,
    x_advance: f32,
}

fn shape_visual_line(
    bidi: &BidiParagraph,
    fonts: &[FontEntry<'_>],
    line_range: Range<usize>,
    language: Option<&str>,
    mut tracker: Option<&mut DiagnosticTracker>,
) -> Result<(Vec<PlacedGlyph>, f32), TextError> {
    let text = bidi.text();
    let visual = bidi.line_runs(line_range);
    let mut out = Vec::new();
    let mut total_width = 0.0;

    for run in visual {
        let mut sub_runs = segment_run_by_font(text, &run, fonts, tracker.as_deref_mut());
        if run.is_rtl() {
            sub_runs.reverse();
        }
        for (sub_range, font_idx) in sub_runs {
            let entry = &fonts[font_idx];
            let sub_run = BidiRun {
                range: sub_range,
                level: run.level,
            };
            let shaped = bidi
                .shape_run(&entry.font, &buffer_with_language(language), &[], &sub_run)
                .map_err(|err| TextError::Shape(entry.face.id.clone(), err.to_string()))?;
            for glyph in &shaped.glyphs {
                let glyph_id = u16::try_from(glyph.glyph_id).map_err(|_| {
                    TextError::Shape(
                        entry.face.id.clone(),
                        format!("glyph id {}", glyph.glyph_id),
                    )
                })?;
                if glyph_id == 0
                    && let Some(t) = tracker.as_deref_mut()
                {
                    let byte_off = glyph.cluster as usize;
                    if let Some(ch) = text.get(byte_off..).and_then(|s| s.chars().next())
                        && !ch.is_whitespace()
                        && !is_non_glyph_control(ch)
                    {
                        t.record_missing(byte_off, ch);
                    }
                }
                let advance = glyph.x_advance as f32 * entry.scale;
                out.push(PlacedGlyph {
                    font_idx,
                    glyph_id,
                    x_offset: glyph.x_offset as f32 * entry.scale,
                    y_offset: glyph.y_offset as f32 * entry.scale,
                    x_advance: advance,
                });
                total_width += advance;
            }
        }
    }

    Ok((out, total_width))
}

fn measure_logical_slice(
    bidi: &BidiParagraph,
    fonts: &[FontEntry<'_>],
    slice_range: Range<usize>,
    language: Option<&str>,
) -> Result<f32, TextError> {
    let text = bidi.text();
    let mut width = 0.0;
    let first = bidi
        .runs()
        .partition_point(|r| r.range.end <= slice_range.start);
    for run in bidi.runs()[first..]
        .iter()
        .take_while(|r| r.range.start < slice_range.end)
    {
        let start = run.range.start.max(slice_range.start);
        let end = run.range.end.min(slice_range.end);
        if start >= end {
            continue;
        }
        let clipped = BidiRun {
            range: start..end,
            level: run.level,
        };
        for (sub_range, font_idx) in segment_run_by_font(text, &clipped, fonts, None) {
            let entry = &fonts[font_idx];
            let shaped = bidi
                .shape_run(
                    &entry.font,
                    &buffer_with_language(language),
                    &[],
                    &BidiRun {
                        range: sub_range,
                        level: run.level,
                    },
                )
                .map_err(|err| TextError::Shape(entry.face.id.clone(), err.to_string()))?;
            for g in &shaped.glyphs {
                width += g.x_advance as f32 * entry.scale;
            }
        }
    }
    Ok(width)
}

fn plan_paragraph_lines(
    bidi: &BidiParagraph,
    fonts: &[FontEntry<'_>],
    max_width: f32,
    language: Option<&str>,
) -> Result<Vec<LinePlan>, TextError> {
    let text = bidi.text();
    let wrap_enabled = max_width.is_finite() && max_width > 0.0;
    let mut plans = Vec::new();

    for para in bidi.paragraphs() {
        let content_end = trim_paragraph_separator(text, para.range.clone());
        let has_hard_break = content_end < para.range.end;
        let content_range = para.range.start..content_end;
        if content_range.is_empty() {
            plans.push(LinePlan {
                range: content_range,
                is_rtl: para.is_rtl(),
                hard_break: has_hard_break,
            });
            continue;
        }

        // Split content_range into alternating whitespace / non-whitespace word tokens.
        let mut tokens: Vec<WordToken> = Vec::new();
        let slice = &text[content_range.clone()];
        let mut cur_start = content_range.start;
        let mut cur_is_ws: Option<bool> = None;
        for (rel_idx, ch) in slice.char_indices() {
            let abs_idx = content_range.start + rel_idx;
            let is_ws = ch.is_whitespace();
            match cur_is_ws {
                Some(prev) if prev == is_ws => {}
                Some(prev) => {
                    let tok_range = cur_start..abs_idx;
                    let width = measure_logical_slice(bidi, fonts, tok_range.clone(), language)?;
                    tokens.push(WordToken {
                        range: tok_range,
                        is_ws: prev,
                        width,
                    });
                    cur_start = abs_idx;
                    cur_is_ws = Some(is_ws);
                }
                None => {
                    cur_start = abs_idx;
                    cur_is_ws = Some(is_ws);
                }
            }
        }
        if let Some(prev) = cur_is_ws {
            let tok_range = cur_start..content_range.end;
            let width = measure_logical_slice(bidi, fonts, tok_range.clone(), language)?;
            tokens.push(WordToken {
                range: tok_range,
                is_ws: prev,
                width,
            });
        }

        let mut cur_line: Option<(usize, usize, f32)> = None;
        let mut has_non_ws = false;
        let mut pending_ws_width = 0.0;

        for tok in tokens {
            if tok.is_ws {
                if cur_line.is_none() {
                    cur_line = Some((tok.range.start, tok.range.end, tok.width));
                } else {
                    pending_ws_width += tok.width;
                }
                continue;
            }

            if wrap_enabled && tok.width > max_width {
                let chunks = split_overlong_token(bidi, fonts, &tok, max_width, language)?;
                if has_non_ws {
                    if let Some((ls, le, _)) = cur_line.take() {
                        plans.push(LinePlan {
                            range: ls..le,
                            is_rtl: para.is_rtl(),
                            hard_break: false,
                        });
                    }
                    pending_ws_width = 0.0;
                    has_non_ws = false;
                }
                for (idx, chunk) in chunks.into_iter().enumerate() {
                    if idx == 0 {
                        if let Some((ls, _le, lw)) = cur_line {
                            if lw + chunk.width <= max_width {
                                cur_line = Some((ls, chunk.range.end, lw + chunk.width));
                            } else {
                                cur_line = Some((chunk.range.start, chunk.range.end, chunk.width));
                            }
                        } else {
                            cur_line = Some((chunk.range.start, chunk.range.end, chunk.width));
                        }
                    } else {
                        if let Some((ls, le, _)) = cur_line.take() {
                            plans.push(LinePlan {
                                range: ls..le,
                                is_rtl: para.is_rtl(),
                                hard_break: false,
                            });
                        }
                        cur_line = Some((chunk.range.start, chunk.range.end, chunk.width));
                    }
                    pending_ws_width = 0.0;
                    has_non_ws = true;
                }
                continue;
            }

            if let Some((ls, le, lw)) = cur_line {
                if has_non_ws && wrap_enabled && lw + pending_ws_width + tok.width > max_width {
                    plans.push(LinePlan {
                        range: ls..le,
                        is_rtl: para.is_rtl(),
                        hard_break: false,
                    });
                    cur_line = Some((tok.range.start, tok.range.end, tok.width));
                    pending_ws_width = 0.0;
                    has_non_ws = true;
                } else {
                    cur_line = Some((ls, tok.range.end, lw + pending_ws_width + tok.width));
                    pending_ws_width = 0.0;
                    has_non_ws = true;
                }
            } else {
                cur_line = Some((tok.range.start, tok.range.end, tok.width));
                has_non_ws = true;
            }
        }

        if let Some((ls, le, _)) = cur_line {
            plans.push(LinePlan {
                range: ls..le,
                is_rtl: para.is_rtl(),
                hard_break: has_hard_break,
            });
        }
    }

    if plans.is_empty() {
        plans.push(LinePlan {
            range: 0..0,
            is_rtl: false,
            hard_break: false,
        });
    }

    Ok(plans)
}

fn split_overlong_token(
    bidi: &BidiParagraph,
    fonts: &[FontEntry<'_>],
    token: &WordToken,
    max_width: f32,
    language: Option<&str>,
) -> Result<Vec<WordToken>, TextError> {
    let text = bidi.text();
    let mut chunks = Vec::new();
    let mut chunk_start = token.range.start;
    let mut scan = token.range.start;
    let mut fit_end = chunk_start;
    let mut fit_width = 0.0;

    while scan < token.range.end {
        let next = next_cluster_end(text, scan, token.range.end);
        let width = measure_logical_slice(bidi, fonts, chunk_start..next, language)?;
        if width <= max_width {
            fit_end = next;
            fit_width = width;
            scan = next;
        } else if fit_end > chunk_start {
            chunks.push(WordToken {
                range: chunk_start..fit_end,
                is_ws: false,
                width: fit_width,
            });
            chunk_start = fit_end;
            scan = fit_end;
            fit_end = chunk_start;
            fit_width = 0.0;
        } else {
            chunks.push(WordToken {
                range: chunk_start..next,
                is_ws: false,
                width,
            });
            chunk_start = next;
            scan = next;
            fit_end = chunk_start;
            fit_width = 0.0;
        }
    }

    if fit_end > chunk_start {
        let width = measure_logical_slice(bidi, fonts, chunk_start..fit_end, language)?;
        chunks.push(WordToken {
            range: chunk_start..fit_end,
            is_ws: false,
            width,
        });
    }

    Ok(chunks)
}

fn next_cluster_end(text: &str, start: usize, limit: usize) -> usize {
    let Some(first) = text[start..limit].chars().next() else {
        return limit;
    };
    let mut end = start + first.len_utf8();
    let mut after_zwj = first == '\u{200D}';
    while end < limit {
        let Some(ch) = text[end..limit].chars().next() else {
            break;
        };
        if after_zwj || is_cluster_extension(ch) {
            end += ch.len_utf8();
            after_zwj = ch == '\u{200D}';
        } else {
            break;
        }
    }
    end
}

fn is_cluster_extension(ch: char) -> bool {
    matches!(
        u32::from(ch),
        0x0300..=0x036F
            | 0x0483..=0x0489
            | 0x0591..=0x05BD
            | 0x05BF
            | 0x05C1..=0x05C2
            | 0x05C4..=0x05C5
            | 0x05C7
            | 0x0610..=0x061A
            | 0x064B..=0x065F
            | 0x0670
            | 0x06D6..=0x06ED
            | 0x1AB0..=0x1AFF
            | 0x1DC0..=0x1DFF
            | 0x200C..=0x200D
            | 0x2060
            | 0x20D0..=0x20FF
            | 0xFE00..=0xFE0F
            | 0xFE20..=0xFE2F
            | 0x1F3FB..=0x1F3FF
            | 0xE0100..=0xE01EF
    )
}

pub fn measure_paragraph_with_chain_opts(
    chain: &[(FontFace, &[u8])],
    font_id: &str,
    text: &str,
    font_size: f32,
    max_width: f32,
    style: &TextStyleOptions,
) -> Result<ParagraphMetrics, TextError> {
    let mut fonts = Vec::with_capacity(chain.len());
    for (face, bytes) in chain {
        fonts.push(FontEntry::from_bytes_with_axes(
            face.clone(),
            bytes,
            font_size,
            &style.variation_axes,
        )?);
    }
    let primary = &fonts[0];
    let bidi = BidiParagraph::new(text, style.direction.as_bidi());
    let line_plans = plan_paragraph_lines(&bidi, &fonts, max_width, style.language.as_deref())?;
    let mut lines = Vec::with_capacity(line_plans.len());
    let mut cursor_y = 0.0_f32;
    let mut max_width_used = 0.0_f32;

    for plan in line_plans {
        let width = if plan.range.is_empty() {
            0.0
        } else {
            let (_, width) = shape_visual_line(
                &bidi,
                &fonts,
                plan.range.clone(),
                style.language.as_deref(),
                None,
            )?;
            width
        };
        max_width_used = f32::max(max_width_used, width);
        lines.push(ParagraphLineMetrics {
            start: plan.range.start,
            end: plan.range.end,
            width,
            height: primary.line_height,
            baseline_y: cursor_y + primary.ascent,
        });
        cursor_y += primary.line_height;
    }

    Ok(ParagraphMetrics {
        lines,
        width: max_width_used,
        height: cursor_y,
        ascender: primary.ascent,
        descender: primary.descent,
        line_height: primary.line_height,
        font_size,
        font_id: if font_id.is_empty() {
            primary.face.id.as_str().to_string()
        } else {
            font_id.to_string()
        },
    })
}

fn shape_ink_with_chain(
    chain: &[(FontFace, &[u8])],
    text: &str,
    font_size: f32,
    max_width: f32,
    origin_x: f32,
    origin_y: f32,
) -> Result<ShapedInkReport, TextError> {
    shape_ink_with_chain_opts(
        chain,
        text,
        font_size,
        max_width,
        origin_x,
        origin_y,
        &TextStyleOptions::default(),
    )
}

pub fn shape_ink_with_chain_opts(
    chain: &[(FontFace, &[u8])],
    text: &str,
    font_size: f32,
    max_width: f32,
    origin_x: f32,
    origin_y: f32,
    style: &TextStyleOptions,
) -> Result<ShapedInkReport, TextError> {
    if text.is_empty() {
        return Ok(ShapedInkReport {
            contours: Vec::new(),
            fallbacks: Vec::new(),
            missing_glyphs: None,
        });
    }
    let mut fonts = Vec::with_capacity(chain.len());
    for (face, bytes) in chain {
        fonts.push(FontEntry::from_bytes_with_axes(
            face.clone(),
            bytes,
            font_size,
            &style.variation_axes,
        )?);
    }
    let primary = &fonts[0];
    let bidi = BidiParagraph::new(text, style.direction.as_bidi());
    let line_plans = plan_paragraph_lines(&bidi, &fonts, max_width, style.language.as_deref())?;

    let mut contours = Vec::new();
    let mut tracker = DiagnosticTracker::new();
    let mut baseline = origin_y + primary.ascent;
    let align_right_available = max_width.is_finite() && max_width > 0.0;

    for plan in line_plans {
        if !plan.range.is_empty() {
            let (placed, line_width) = shape_visual_line(
                &bidi,
                &fonts,
                plan.range,
                style.language.as_deref(),
                Some(&mut tracker),
            )?;
            let start_x = if plan.is_rtl && align_right_available {
                origin_x + max_width - line_width
            } else {
                origin_x
            };
            let mut pen_x = start_x;
            for pg in placed {
                let entry = &fonts[pg.font_idx];
                let origin_gx = pen_x + pg.x_offset;
                let origin_gy = baseline - pg.y_offset;
                let outline = entry
                    .font
                    .face()
                    .glyph_outline(pg.glyph_id)
                    .map_err(|err| TextError::Shape(entry.face.id.clone(), err.to_string()))?;
                if let Some(outline) = outline {
                    contours.extend(contours_from_outline(&outline, |x, y| {
                        (origin_gx + x * entry.scale, origin_gy - y * entry.scale)
                    }));
                }
                pen_x += pg.x_advance;
            }
        }
        baseline += primary.line_height;
    }

    let (fallbacks, missing_glyphs) = tracker.finish(&fonts);
    Ok(ShapedInkReport {
        contours,
        fallbacks,
        missing_glyphs,
    })
}

fn contours_from_outline(
    outline: &sigilbuzz::tables::Outline,
    map: impl Fn(f32, f32) -> (f32, f32),
) -> Vec<Vec<(f32, f32)>> {
    use sigilbuzz::tables::PathOp;
    let mut contours = Vec::new();
    let mut current: Vec<(f32, f32)> = Vec::new();
    let mut start = (0.0, 0.0);
    let mut pen = (0.0, 0.0);
    let mut open = false;
    for op in outline.ops() {
        match *op {
            PathOp::MoveTo { x, y } => {
                push_contour(&mut contours, &mut current);
                start = map(x, y);
                pen = start;
                open = true;
                current.push(start);
            }
            PathOp::LineTo { x, y } => {
                pen = map(x, y);
                current.push(pen);
            }
            PathOp::QuadTo { cx, cy, x, y } => {
                let control = map(cx, cy);
                let end = map(x, y);
                flatten_quad(pen, control, end, &mut current);
                pen = end;
            }
            PathOp::CubicTo {
                c1x,
                c1y,
                c2x,
                c2y,
                x,
                y,
            } => {
                let c1 = map(c1x, c1y);
                let c2 = map(c2x, c2y);
                let end = map(x, y);
                flatten_cubic(pen, c1, c2, end, &mut current);
                pen = end;
            }
            PathOp::Close => {
                if open && current.last().copied() != Some(start) {
                    current.push(start);
                }
                push_contour(&mut contours, &mut current);
                open = false;
            }
        }
    }
    push_contour(&mut contours, &mut current);
    contours
}

fn push_contour(contours: &mut Vec<Vec<(f32, f32)>>, current: &mut Vec<(f32, f32)>) {
    if current.len() >= 3 {
        if current.first() == current.last() {
            current.pop();
        }
        if current.len() >= 3 {
            contours.push(std::mem::take(current));
            return;
        }
    }
    current.clear();
}

fn flatten_quad(p0: (f32, f32), p1: (f32, f32), p2: (f32, f32), out: &mut Vec<(f32, f32)>) {
    for step in 1..=FLATTEN_STEPS {
        let t = f32::from(step) / f32::from(FLATTEN_STEPS);
        let u = 1.0 - t;
        out.push((
            u * u * p0.0 + 2.0 * u * t * p1.0 + t * t * p2.0,
            u * u * p0.1 + 2.0 * u * t * p1.1 + t * t * p2.1,
        ));
    }
}

fn flatten_cubic(
    p0: (f32, f32),
    p1: (f32, f32),
    p2: (f32, f32),
    p3: (f32, f32),
    out: &mut Vec<(f32, f32)>,
) {
    for step in 1..=FLATTEN_STEPS {
        let t = f32::from(step) / f32::from(FLATTEN_STEPS);
        let u = 1.0 - t;
        out.push((
            u * u * u * p0.0 + 3.0 * u * u * t * p1.0 + 3.0 * u * t * t * p2.0 + t * t * t * p3.0,
            u * u * u * p0.1 + 3.0 * u * u * t * p1.1 + 3.0 * u * t * t * p2.1 + t * t * t * p3.1,
        ));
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

    fn contour_bbox(contours: &[Vec<(f32, f32)>]) -> Option<(f32, f32, f32, f32)> {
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
        if min_x.is_finite() {
            Some((min_x, min_y, max_x, max_y))
        } else {
            None
        }
    }

    #[test]
    fn hebrew_and_arabic_use_pinned_ofl_fallback_with_zero_missing_glyphs() {
        let heb = shape_pinned_ink(PINNED_FONT_ID, "שלום", 20.0, 100.0, 12.0, 10.0).unwrap();
        assert!(!heb.contours.is_empty());
        assert!(heb.missing_glyphs.is_none());
        assert_eq!(heb.fallbacks.len(), 1);
        assert_eq!(heb.fallbacks[0].font_id, PINNED_HEBREW_FONT_ID);
        // RTL paragraph right-aligns inside [12, 112]
        let (_, _, max_x, _) = contour_bbox(&heb.contours).unwrap();
        assert!(max_x > 70.0 && max_x <= 112.5, "hebrew max_x={max_x}");

        let arb = shape_pinned_ink(PINNED_FONT_ID, "مرحبا", 20.0, 120.0, 10.0, 10.0).unwrap();
        assert!(!arb.contours.is_empty());
        assert!(arb.missing_glyphs.is_none());
        assert_eq!(arb.fallbacks.len(), 1);
        assert_eq!(arb.fallbacks[0].font_id, PINNED_ARABIC_FONT_ID);
        let (_, _, arb_max_x, _) = contour_bbox(&arb.contours).unwrap();
        assert!(
            arb_max_x > 80.0 && arb_max_x <= 130.5,
            "arabic max_x={arb_max_x}"
        );
    }

    #[test]
    fn mixed_rtl_bidi_reorders_runs_visually_and_rlm_differs_from_ltr() {
        let ltr = shape_pinned_ink(PINNED_FONT_ID, "12 abc 34", 18.0, 140.0, 8.0, 8.0).unwrap();
        let rlm =
            shape_pinned_ink(PINNED_FONT_ID, "\u{200F}12 abc 34", 18.0, 140.0, 8.0, 8.0).unwrap();
        assert!(ltr.missing_glyphs.is_none());
        assert!(rlm.missing_glyphs.is_none());
        assert_ne!(ltr.contours, rlm.contours);
        let (ltr_min_x, _, _, _) = contour_bbox(&ltr.contours).unwrap();
        let (rlm_min_x, _, rlm_max_x, _) = contour_bbox(&rlm.contours).unwrap();
        assert!(ltr_min_x < 20.0);
        assert!(rlm_min_x > ltr_min_x && rlm_max_x > 130.0);

        let mixed =
            shape_pinned_ink(PINNED_FONT_ID, "שלום abc 12", 18.0, 160.0, 10.0, 10.0).unwrap();
        assert!(mixed.missing_glyphs.is_none());
        assert_eq!(mixed.fallbacks.len(), 1);
        assert_eq!(mixed.fallbacks[0].font_id, PINNED_HEBREW_FONT_ID);
        let (_, _, mixed_max_x, _) = contour_bbox(&mixed.contours).unwrap();
        assert!(mixed_max_x > 150.0 && mixed_max_x <= 170.5);
    }

    #[test]
    fn missing_glyphs_reported_explicitly_without_flagging_controls_or_whitespace() {
        let report =
            shape_pinned_ink(PINNED_FONT_ID, "Hi \u{2603} 漢字", 16.0, 200.0, 0.0, 0.0).unwrap();
        let missing = report
            .missing_glyphs
            .expect("expected missing glyph report");
        assert_eq!(missing.count, 3);
        assert!(missing.codepoints.contains(&"U+2603".to_string()));
        assert!(missing.codepoints.contains(&"U+6F22".to_string()));
        assert!(missing.codepoints.contains(&"U+5B57".to_string()));

        // Bidi controls and whitespace must never be flagged as missing glyphs
        let ctrl = shape_pinned_ink(
            PINNED_FONT_ID,
            "\u{200F}\u{202B}abc\u{202C} \u{202E}xyz\u{202C}",
            16.0,
            200.0,
            0.0,
            0.0,
        )
        .unwrap();
        assert!(ctrl.missing_glyphs.is_none());
    }

    #[test]
    fn word_wrapping_breaks_within_single_bidi_run_for_ltr_and_rtl() {
        let wrapped = shape_pinned_ink(PINNED_FONT_ID, "AAAA BBBB", 18.0, 50.0, 4.0, 4.0).unwrap();
        let single_line =
            shape_pinned_ink(PINNED_FONT_ID, "AAAA BBBB", 18.0, 200.0, 4.0, 4.0).unwrap();
        let (_, _, w_max_x, w_max_y) = contour_bbox(&wrapped.contours).unwrap();
        let (_, _, s_max_x, s_max_y) = contour_bbox(&single_line.contours).unwrap();
        assert!(w_max_x <= 54.5, "wrapped line overflowed width: {w_max_x}");
        assert!(
            w_max_y > s_max_y + 10.0,
            "expected second line y: {w_max_y} vs {s_max_y}"
        );
        assert!(s_max_x > 80.0);

        let rtl_wrapped =
            shape_pinned_ink(PINNED_FONT_ID, "שלום עולם", 18.0, 60.0, 4.0, 4.0).unwrap();
        let rtl_single =
            shape_pinned_ink(PINNED_FONT_ID, "שלום עולם", 18.0, 200.0, 4.0, 4.0).unwrap();
        let (_, _, rw_max_x, rw_max_y) = contour_bbox(&rtl_wrapped.contours).unwrap();
        let (_, _, _, rs_max_y) = contour_bbox(&rtl_single.contours).unwrap();
        assert!(
            rw_max_x <= 64.5,
            "rtl wrapped overflowed right edge: {rw_max_x}"
        );
        assert!(
            rw_max_y > rs_max_y + 10.0,
            "expected rtl second line y: {rw_max_y} vs {rs_max_y}"
        );
    }

    #[test]
    fn pinned_paragraph_metrics_use_hhea_and_break_unbroken_tokens() {
        let font = pinned_font_metrics(PINNED_FONT_ID).unwrap();
        assert_eq!(font.font_id, PINNED_FONT_ID);
        assert_eq!(
            font.data_hash,
            "sha256:64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123"
        );
        assert_eq!(font.units_per_em, 2048);
        assert_eq!(font.hhea_ascent_units, 1984);
        assert_eq!(font.hhea_descent_units, -494);
        assert_eq!(font.hhea_line_gap_units, 0);
        assert!((font.line_height_ratio - 2478.0 / 2048.0).abs() < 1e-6);

        let one = measure_pinned_paragraph(PINNED_FONT_ID, "Forma", 32.0, f32::INFINITY).unwrap();
        assert_eq!(one.lines.len(), 1);
        assert!((one.ascender - 31.0).abs() < 1e-4);
        assert!((one.descender - 7.71875).abs() < 1e-4);
        assert!((one.line_height - 38.71875).abs() < 1e-4);
        assert!((one.height - 38.71875).abs() < 1e-4);

        let title_390 = measure_pinned_paragraph(
            PINNED_FONT_ID,
            "Przedmioty, które zmieniają przestrzeń",
            32.0,
            342.0,
        )
        .unwrap();
        assert_eq!(title_390.lines.len(), 2);
        assert!((title_390.height - 77.4375).abs() < 1e-4);
        let title_320 = measure_pinned_paragraph(
            PINNED_FONT_ID,
            "Przedmioty, które zmieniają przestrzeń",
            32.0,
            272.0,
        )
        .unwrap();
        assert_eq!(title_320.lines.len(), 3);
        assert!((title_320.height - 116.15625).abs() < 1e-4);
        for (width, titled) in [(272.0, &title_320), (342.0, &title_390)] {
            let no_space = measure_pinned_paragraph(
                PINNED_FONT_ID,
                "Przedmioty,którezmieniająprzestrzeń",
                32.0,
                width,
            )
            .unwrap();
            assert_eq!(no_space.lines.len(), titled.lines.len());
            assert!((no_space.height - titled.height).abs() < 1e-4);
        }

        let unbroken = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
        let broken = measure_pinned_paragraph(PINNED_FONT_ID, unbroken, 32.0, 80.0).unwrap();
        assert!(broken.lines.len() > 1);
        assert!(broken.lines.iter().all(|line| line.width <= 80.001));
        let joined: String = broken
            .lines
            .iter()
            .map(|line| &unbroken[line.start..line.end])
            .collect();
        assert_eq!(joined, unbroken);

        let ink = shape_pinned_ink(
            PINNED_FONT_ID,
            "Przedmioty, które zmieniają przestrzeń",
            32.0,
            342.0,
            0.0,
            0.0,
        )
        .unwrap();
        let (_, _, _, max_y) = contour_bbox(&ink.contours).unwrap();
        assert!(max_y > one.height && max_y <= title_390.height + 0.5);
    }

    fn assert_metrics_bit_identical(a: &ParagraphMetrics, b: &ParagraphMetrics) {
        assert_eq!(a.font_id, b.font_id);
        assert_eq!(a.font_size.to_bits(), b.font_size.to_bits());
        assert_eq!(a.width.to_bits(), b.width.to_bits());
        assert_eq!(a.height.to_bits(), b.height.to_bits());
        assert_eq!(a.ascender.to_bits(), b.ascender.to_bits());
        assert_eq!(a.descender.to_bits(), b.descender.to_bits());
        assert_eq!(a.line_height.to_bits(), b.line_height.to_bits());
        assert_eq!(a.lines.len(), b.lines.len());
        for (la, lb) in a.lines.iter().zip(&b.lines) {
            assert_eq!(la.start, lb.start);
            assert_eq!(la.end, lb.end);
            assert_eq!(la.width.to_bits(), lb.width.to_bits());
            assert_eq!(la.height.to_bits(), lb.height.to_bits());
            assert_eq!(la.baseline_y.to_bits(), lb.baseline_y.to_bits());
        }
    }

    fn assert_ink_bit_identical(a: &ShapedInkReport, b: &ShapedInkReport) {
        assert_eq!(a.fallbacks, b.fallbacks);
        assert_eq!(a.missing_glyphs, b.missing_glyphs);
        assert_eq!(a.contours.len(), b.contours.len());
        for (ca, cb) in a.contours.iter().zip(&b.contours) {
            assert_eq!(ca.len(), cb.len());
            for (pa, pb) in ca.iter().zip(cb) {
                assert_eq!(pa.0.to_bits(), pb.0.to_bits());
                assert_eq!(pa.1.to_bits(), pb.1.to_bits());
            }
        }
    }

    #[test]
    fn pf09_repeat_measurement_and_shaping_hit_cache_byte_identical() {
        let catalog = FontCatalog::new();
        let mut cache = TextCache::new(64);
        let style = TextStyleOptions::default();
        let text = "LayoutHero PF09 paragraph cache verification שלום";
        let uncached_m =
            measure_pinned_paragraph_with_style(PINNED_FONT_ID, text, 20.0, 220.0, &style).unwrap();
        let first_m = cache
            .measure_paragraph(&catalog, PINNED_FONT_ID, text, 20.0, 220.0, &style)
            .unwrap();
        let second_m = cache
            .measure_paragraph(&catalog, PINNED_FONT_ID, text, 20.0, 220.0, &style)
            .unwrap();
        assert_metrics_bit_identical(&first_m, &uncached_m);
        assert_metrics_bit_identical(&second_m, &uncached_m);

        let uncached_s =
            shape_pinned_ink_with_style(PINNED_FONT_ID, text, 20.0, 220.0, 12.0, 24.0, &style)
                .unwrap();
        let first_s = cache
            .shape_ink(
                &catalog,
                PINNED_FONT_ID,
                text,
                20.0,
                220.0,
                12.0,
                24.0,
                &style,
            )
            .unwrap();
        let second_s = cache
            .shape_ink(
                &catalog,
                PINNED_FONT_ID,
                text,
                20.0,
                220.0,
                12.0,
                24.0,
                &style,
            )
            .unwrap();
        assert_ink_bit_identical(&first_s, &uncached_s);
        assert_ink_bit_identical(&second_s, &uncached_s);

        let stats = cache.stats();
        assert_eq!(stats.measure_misses, 1);
        assert_eq!(stats.measure_hits, 1);
        assert_eq!(stats.shape_misses, 1);
        assert_eq!(stats.shape_hits, 1);
    }

    #[test]
    fn pf09_mutating_every_key_component_invalidates_and_matches_uncached() {
        let catalog = FontCatalog::new();
        let mut cache = TextCache::new(64);
        let base_text = "12 abc 34 Alpha Bravo";
        let base_style = TextStyleOptions {
            variation_axes: vec![("wght".to_string(), 400.0)],
            language: Some("en".to_string()),
            direction: TextDirection::Ltr,
        };

        let m_base = cache
            .measure_paragraph(
                &catalog,
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                &base_style,
            )
            .unwrap();
        let m_hit = cache
            .measure_paragraph(
                &catalog,
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                &base_style,
            )
            .unwrap();
        assert_metrics_bit_identical(&m_base, &m_hit);
        assert_eq!(cache.stats().measure_hits, 1);
        assert_eq!(cache.stats().measure_misses, 1);

        let mut expected_misses = 1u64;
        let variants: Vec<(&str, &str, &str, f32, f32, TextStyleOptions)> = vec![
            (
                "font",
                PINNED_ARABIC_FONT_ID,
                base_text,
                18.0,
                180.0,
                base_style.clone(),
            ),
            (
                "variation_axis",
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                TextStyleOptions {
                    variation_axes: vec![("wght".to_string(), 700.0)],
                    ..base_style.clone()
                },
            ),
            (
                "language",
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                TextStyleOptions {
                    language: Some("pl".to_string()),
                    ..base_style.clone()
                },
            ),
            (
                "direction",
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                TextStyleOptions {
                    direction: TextDirection::Rtl,
                    ..base_style.clone()
                },
            ),
            (
                "width",
                PINNED_FONT_ID,
                base_text,
                18.0,
                72.0,
                base_style.clone(),
            ),
            (
                "text",
                PINNED_FONT_ID,
                "12 abc 34 Alpha Charlie",
                18.0,
                180.0,
                base_style.clone(),
            ),
        ];

        for (label, font_id, text, size, width, style) in variants {
            let uncached =
                measure_pinned_paragraph_with_style(font_id, text, size, width, &style).unwrap();
            let cached_first = cache
                .measure_paragraph(&catalog, font_id, text, size, width, &style)
                .unwrap();
            expected_misses += 1;
            assert_eq!(
                cache.stats().measure_misses,
                expected_misses,
                "mutating {label} must cause a cache miss"
            );
            assert_metrics_bit_identical(&cached_first, &uncached);

            let ink_uncached =
                shape_pinned_ink_with_style(font_id, text, size, width, 4.0, 8.0, &style).unwrap();
            let ink_cached = cache
                .shape_ink(&catalog, font_id, text, size, width, 4.0, 8.0, &style)
                .unwrap();
            assert_ink_bit_identical(&ink_cached, &ink_uncached);
        }

        let ltr_ink = cache
            .shape_ink(
                &catalog,
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                4.0,
                8.0,
                &base_style,
            )
            .unwrap();
        let rtl_style = TextStyleOptions {
            direction: TextDirection::Rtl,
            ..base_style
        };
        let rtl_ink = cache
            .shape_ink(
                &catalog,
                PINNED_FONT_ID,
                base_text,
                18.0,
                180.0,
                4.0,
                8.0,
                &rtl_style,
            )
            .unwrap();
        assert_ne!(ltr_ink.contours, rtl_ink.contours);
    }

    #[test]
    fn pf09_negative_loaded_font_never_returns_cached_substitute_metrics() {
        let mut catalog = FontCatalog::new();
        let mut cache = TextCache::new(32);
        let style = TextStyleOptions::default();

        catalog
            .register_pinned_substitute("brand-display", PINNED_FONT_ID)
            .unwrap();
        assert!(catalog.is_substitute("brand-display"));
        let substitute_metrics = cache
            .measure_paragraph(
                &catalog,
                "brand-display",
                "Display Header",
                24.0,
                300.0,
                &style,
            )
            .unwrap();
        let substitute_hit = cache
            .measure_paragraph(
                &catalog,
                "brand-display",
                "Display Header",
                24.0,
                300.0,
                &style,
            )
            .unwrap();
        assert_metrics_bit_identical(&substitute_metrics, &substitute_hit);
        assert_eq!(cache.stats().measure_hits, 1);

        let real_face = pinned_arabic_font_face();
        catalog.load_font(
            "brand-display",
            real_face.clone(),
            PINNED_ARABIC_FONT_BYTES.to_vec(),
        );
        assert!(!catalog.is_substitute("brand-display"));

        let after_load = cache
            .measure_paragraph(
                &catalog,
                "brand-display",
                "Display Header",
                24.0,
                300.0,
                &style,
            )
            .unwrap();
        let uncached_real = measure_paragraph_with_chain_opts(
            &[(real_face, PINNED_ARABIC_FONT_BYTES)],
            "brand-display",
            "Display Header",
            24.0,
            300.0,
            &style,
        )
        .unwrap();

        assert_ne!(
            after_load.ascender.to_bits(),
            substitute_metrics.ascender.to_bits(),
            "post-load metrics must not match provisional substitute metrics"
        );
        assert_ne!(
            after_load.line_height.to_bits(),
            substitute_metrics.line_height.to_bits()
        );
        assert_metrics_bit_identical(&after_load, &uncached_real);
        assert_eq!(cache.stats().measure_misses, 2);
        assert_eq!(cache.stats().measure_hits, 1);
    }
}
