//! Renderer/layout adapter — M1-04 & M2-01/C2-01. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! Combines lh-layout (deterministic semantic layout) and lh-render (CPU
//! rasterizer) into a single headless rendering pipeline:
//! document → layout → display list → RGBA buffer → PNG.
//! Also provides the M2-01/C2-01 responsive layout oracle across 320/390/768/1440 widths
//! with overflow diagnostics and differential full vs incremental recompute counts.

mod projection;

#[cfg(target_arch = "wasm32")]
mod wasm_host;

pub use projection::{
    Diagnostic, GEOMETRY_TOLERANCE_CSS_PX, ProjectionProfile, ProjectionSession, Scene, SceneNode,
};

use lh_core::{Document, Id, effective_artwork_theme, resolve_node_layout};
use lh_layout::{LayoutEngine, LayoutResult, Overflow, run_layout};
use lh_render::{DisplayItem, Rasterizer, build_display_list, hit_test, rasterize, to_png};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use thiserror::Error;

/// Errors from the adapter layer.
#[derive(Debug, Error)]
pub enum AdapterError {
    #[error("layout: {0}")]
    Layout(String),
    #[error("no root nodes found in document")]
    NoRootNodes,
    #[error("io: {0}")]
    Io(String),
    #[error("session disposed")]
    Disposed,
    #[error("invalid viewport: {0}")]
    InvalidViewport(String),
    #[error("document: {0}")]
    Document(String),
}

/// Overflow summary for a document at a specific viewport.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OverflowSummary {
    /// Nodes with horizontal overflow.
    pub horizontal: Vec<Id>,
    /// Nodes with vertical overflow.
    pub vertical: Vec<Id>,
    /// Nodes with both horizontal and vertical overflow.
    pub both: Vec<Id>,
    /// Total nodes with any overflow.
    pub total_overflow_count: usize,
}

impl OverflowSummary {
    /// Create from a layout result.
    pub fn from_layout_result(result: &LayoutResult) -> Self {
        let mut horizontal = Vec::new();
        let mut vertical = Vec::new();
        let mut both = Vec::new();

        for (id, node) in &result.nodes {
            match node.overflow {
                Overflow::Horizontal => horizontal.push(id.clone()),
                Overflow::Vertical => vertical.push(id.clone()),
                Overflow::Both => both.push(id.clone()),
                Overflow::None => {}
            }
        }

        let total_overflow_count = horizontal.len() + vertical.len() + both.len();
        Self {
            horizontal,
            vertical,
            both,
            total_overflow_count,
        }
    }
}

/// Result of rendering a document: layout result + rasterizer + display items + overflow summary.
pub struct RenderResult {
    pub layout: lh_layout::LayoutResult,
    pub rasterizer: Rasterizer,
    pub items: Vec<DisplayItem>,
    pub overflow_summary: OverflowSummary,
}

/// Responsive layout oracle output across standard widths (320, 390, 768, 1440).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResponsiveOracleResult {
    /// Layout results at each viewport width.
    pub widths: BTreeMap<u32, LayoutResult>,
    /// Overflow summaries at each width.
    pub overflow_summaries: BTreeMap<u32, OverflowSummary>,
    /// Content hashes verifying deterministic results across full and incremental runs.
    pub content_hashes: BTreeMap<u32, u64>,
    /// Full recompute node counts per width.
    pub full_counts: BTreeMap<u32, usize>,
    /// Clean incremental recompute counts (empty dirty set) per width.
    pub dirty_counts: BTreeMap<u32, usize>,
}

/// Run the responsive layout oracle at standard widths (320, 390, 768, 1440).
pub fn run_responsive_oracle(doc: &Document) -> Result<ResponsiveOracleResult, AdapterError> {
    const WIDTHS: [u32; 4] = [320, 390, 768, 1440];
    let mut widths = BTreeMap::new();
    let mut overflow_summaries = BTreeMap::new();
    let mut content_hashes = BTreeMap::new();
    let mut full_counts = BTreeMap::new();
    let mut dirty_counts = BTreeMap::new();

    let roots: Vec<Id> = doc
        .manifest
        .pages
        .iter()
        .flat_map(|p| p.ordered_root_ids.clone())
        .collect();
    if roots.is_empty() {
        return Err(AdapterError::NoRootNodes);
    }

    let artwork_theme = effective_artwork_theme(doc);
    for &width in &WIDTHS {
        let mut engine = LayoutEngine::new(width as f32, 1000.0);
        for page in &doc.manifest.pages {
            for node in &page.nodes {
                let mut resolved_node = node.clone();
                resolved_node.layout = resolve_node_layout(doc, node, artwork_theme);
                engine.add_node(&resolved_node, node.parent_id.clone());
            }
        }

        let full_layout = run_layout(&mut engine, &roots, None);
        let content_hash = full_layout.content_hash;
        let full_count = full_layout.affected_count;

        let incremental_layout = run_layout(&mut engine, &roots, Some(&HashSet::new()));
        assert_eq!(
            full_layout.content_hash, incremental_layout.content_hash,
            "Full and incremental recompute must produce identical content hashes at width {width}"
        );

        let overflow_summary = OverflowSummary::from_layout_result(&full_layout);

        widths.insert(width, full_layout);
        overflow_summaries.insert(width, overflow_summary);
        content_hashes.insert(width, content_hash);
        full_counts.insert(width, full_count);
        dirty_counts.insert(width, incremental_layout.affected_count);
    }

    Ok(ResponsiveOracleResult {
        widths,
        overflow_summaries,
        content_hashes,
        full_counts,
        dirty_counts,
    })
}

/// Render a document to a headless RGBA buffer.
pub fn render_document(
    doc: &Document,
    width: f32,
    height: f32,
) -> Result<RenderResult, AdapterError> {
    let roots: Vec<Id> = doc
        .manifest
        .pages
        .iter()
        .flat_map(|p| p.ordered_root_ids.clone())
        .collect();
    if roots.is_empty() {
        return Err(AdapterError::NoRootNodes);
    }

    let mut engine = LayoutEngine::new(width, height);
    for page in &doc.manifest.pages {
        for node in &page.nodes {
            engine.add_node(node, node.parent_id.clone());
        }
    }

    let layout = run_layout(&mut engine, &roots, None);
    let overflow_summary = OverflowSummary::from_layout_result(&layout);
    let items = build_display_list(doc, &layout);
    let rasterizer = rasterize(&items, width as u32, height as u32);

    Ok(RenderResult {
        layout,
        rasterizer,
        items,
        overflow_summary,
    })
}

/// Render a document to PNG bytes.
pub fn render_document_to_png(
    doc: &Document,
    width: f32,
    height: f32,
) -> Result<Vec<u8>, AdapterError> {
    let result = render_document(doc, width, height)?;
    Ok(to_png(result.rasterizer))
}

/// Hit test a rendered document: return topmost item id at (px, py).
pub fn hit_test_document(
    doc: &Document,
    width: f32,
    height: f32,
    px: f32,
    py: f32,
) -> Result<Option<Id>, AdapterError> {
    let result = render_document(doc, width, height)?;
    Ok(hit_test(&result.items, px, py))
}

/// Convenience: render the first page's roots at a given width with auto height.
pub fn render_first_page(doc: &Document, width: f32) -> Result<RenderResult, AdapterError> {
    let page = doc
        .manifest
        .pages
        .first()
        .ok_or(AdapterError::NoRootNodes)?;
    if page.ordered_root_ids.is_empty() {
        return Err(AdapterError::NoRootNodes);
    }
    let roots = page.ordered_root_ids.clone();
    let mut engine = LayoutEngine::new(width, 1000.0);
    for node in &page.nodes {
        engine.add_node(node, node.parent_id.clone());
    }
    let layout = run_layout(&mut engine, &roots, None);
    let overflow_summary = OverflowSummary::from_layout_result(&layout);
    let items = build_display_list(doc, &layout);
    let rasterizer = rasterize(&items, width as u32, 1000u32);
    Ok(RenderResult {
        layout,
        rasterizer,
        items,
        overflow_summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use lh_core::fixtures;
    use lh_core::{
        Alignment, Geometry, Layout, Manifest, Node, NodeKind, Padding, Page, Paint, SizeMode,
    };

    #[test]
    fn render_minimal_fixture() {
        let doc = fixtures::minimal();
        let result = render_document(&doc, 800.0, 600.0).unwrap();
        assert_eq!(result.layout.nodes.len(), 1);
        let root = result
            .layout
            .nodes
            .get(&Id::parse("root").unwrap())
            .unwrap();
        assert!((root.box_.width - 800.0).abs() < 0.01);
        assert!((root.box_.height - 600.0).abs() < 0.01);
        assert_eq!(result.overflow_summary.total_overflow_count, 0);
    }

    #[test]
    fn render_standard_fixture() {
        let doc = fixtures::standard();
        let result = render_document(&doc, 390.0, 800.0).unwrap();
        assert_eq!(result.layout.nodes.len(), 6);
        let root = result
            .layout
            .nodes
            .get(&Id::parse("root").unwrap())
            .unwrap();
        assert!((root.box_.width - 374.0).abs() < 0.01);
        assert!((root.box_.height - 784.0).abs() < 0.01);
        assert_eq!(result.overflow_summary.total_overflow_count, 0);
    }

    #[test]
    fn render_complex_fixture_two_pages() {
        let doc = fixtures::complex();
        let result = render_document(&doc, 1200.0, 800.0).unwrap();
        assert_eq!(result.layout.nodes.len(), 8);
        assert_eq!(result.overflow_summary.total_overflow_count, 0);
    }

    #[test]
    fn render_to_png_produces_valid_png() {
        let doc = fixtures::minimal();
        let png = render_document_to_png(&doc, 100.0, 100.0).unwrap();
        assert!(png.len() > 8);
        assert_eq!(&png[0..8], &[137, 80, 78, 71, 13, 10, 26, 10]);
    }

    #[test]
    fn hit_test_on_rendered_document() {
        let doc = fixtures::standard();
        let result = render_document(&doc, 390.0, 800.0).unwrap();
        let hit = hit_test(&result.items, 10.0, 200.0);
        assert_eq!(hit, Some(Id::parse("root").unwrap()));
    }

    #[test]
    fn hit_test_document_convenience() {
        let doc = fixtures::minimal();
        let hit = hit_test_document(&doc, 100.0, 100.0, 50.0, 50.0).unwrap();
        assert_eq!(hit, Some(Id::parse("root").unwrap()));
    }

    #[test]
    fn no_root_nodes_returns_error() {
        let doc = Document {
            manifest: Manifest {
                format_version: lh_core::FORMAT_VERSION,
                document_id: Id::new(),
                project_id: Id::new(),
                title: "Empty".to_string(),
                created_at: "0".to_string(),
                updated_at: "0".to_string(),
                pages: vec![Page {
                    id: Id::new(),
                    name: "Empty".to_string(),
                    nodes: vec![],
                    ordered_root_ids: vec![],
                }],
                active_branch: None,
                revision: 1,
                artwork_theme: None,
            },
            tokens: vec![],
            components: vec![],
        };
        let err = match render_document(&doc, 100.0, 100.0) {
            Err(e) => e,
            Ok(_) => panic!("expected AdapterError::NoRootNodes"),
        };
        assert!(matches!(err, AdapterError::NoRootNodes));
    }

    #[test]
    fn overflow_summary_detects_horizontal() {
        let mut doc = fixtures::minimal();
        let page = &mut doc.manifest.pages[0];
        let root_id = Id::parse("root").unwrap();

        let mut root_node = page.nodes[0].clone();
        root_node.layout = Layout::Row {
            gap: 0.0,
            padding: Padding::default(),
            align: Alignment::Start,
        };
        root_node.size_mode = (SizeMode::Fixed, SizeMode::Fixed);
        root_node.geometry.width = 100.0;
        root_node.geometry.height = 50.0;
        root_node.children = vec![Id::parse("c1").unwrap(), Id::parse("c2").unwrap()];
        page.nodes[0] = root_node;

        for cid in ["c1", "c2"] {
            page.nodes.push(Node {
                id: Id::parse(cid).unwrap(),
                kind: NodeKind::Rect,
                name: cid.to_string(),
                parent_id: Some(root_id.clone()),
                children: vec![],
                visible: true,
                locked: false,
                geometry: Geometry {
                    x: 0.0,
                    y: 0.0,
                    width: 80.0,
                    height: 30.0,
                    rotation: 0.0,
                },
                layout: Layout::None,
                size_mode: (SizeMode::Fixed, SizeMode::Fixed),
                min: (0.0, 0.0),
                max: (10000.0, 10000.0),
                paint: Paint::None,
                asset_ref: None,
                component_ref: None,
                overrides: Default::default(),
                semantic_role: None,
                text: None,
                token_bindings: None,
                variant: None,
            });
        }

        let result = render_document(&doc, 200.0, 100.0).unwrap();
        assert_eq!(result.overflow_summary.horizontal, vec![root_id]);
        assert_eq!(result.overflow_summary.total_overflow_count, 1);
    }

    #[test]
    fn responsive_oracle_runs_at_standard_widths() {
        let doc = fixtures::standard();
        let oracle = run_responsive_oracle(&doc).unwrap();
        assert_eq!(oracle.widths.len(), 4);
        assert!(oracle.widths.contains_key(&320));
        assert!(oracle.widths.contains_key(&390));
        assert!(oracle.widths.contains_key(&768));
        assert!(oracle.widths.contains_key(&1440));
        for (&w, &full_count) in &oracle.full_counts {
            assert!(full_count >= 6);
            assert_eq!(oracle.dirty_counts[&w], 0);
        }
    }

    #[test]
    fn responsive_oracle_differential_single_leaf_dirty_count() {
        let doc = fixtures::complex();
        let roots: Vec<Id> = doc
            .manifest
            .pages
            .iter()
            .flat_map(|p| p.ordered_root_ids.clone())
            .collect();

        for &width in &[320.0, 390.0, 768.0, 1440.0] {
            let mut engine = LayoutEngine::new(width, 1000.0);
            for page in &doc.manifest.pages {
                for node in &page.nodes {
                    engine.add_node(node, node.parent_id.clone());
                }
            }
            let full = run_layout(&mut engine, &roots, None);
            assert_eq!(full.affected_count, 8);

            // Edit a single leaf on page 2 and verify incremental layout skips page 1!
            let mut leaf = doc.manifest.pages[1].nodes[1].clone();
            leaf.geometry.width += 25.0;
            engine.update_node(&leaf, leaf.parent_id.clone());
            let mut dirty = HashSet::new();
            dirty.insert(leaf.id.clone());
            let incremental = run_layout(&mut engine, &roots, Some(&dirty));

            let mut fresh = LayoutEngine::new(width, 1000.0);
            for page in &doc.manifest.pages {
                for node in &page.nodes {
                    if node.id == leaf.id {
                        fresh.add_node(&leaf, node.parent_id.clone());
                    } else {
                        fresh.add_node(node, node.parent_id.clone());
                    }
                }
            }
            let fresh_full = run_layout(&mut fresh, &roots, None);

            assert_eq!(incremental.content_hash, fresh_full.content_hash);
            assert!(incremental.affected_count < fresh_full.affected_count);
        }
    }
}
