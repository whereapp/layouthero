//! Renderer/layout adapter — M1-04. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! Combines lh-layout (deterministic semantic layout) and lh-render (CPU
//! rasterizer) into a single headless rendering pipeline:
//! document → layout → display list → RGBA buffer → PNG.
//! No window, no GPU, no surface — pure headless rendering.

mod projection;

#[cfg(target_arch = "wasm32")]
mod wasm_host;

pub use projection::{
    Diagnostic, GEOMETRY_TOLERANCE_CSS_PX, ProjectionProfile, ProjectionSession, Scene, SceneNode,
};

use lh_core::{Document, Id};
use lh_layout::{LayoutEngine, run_layout};
use lh_render::{DisplayItem, Rasterizer, build_display_list, hit_test, rasterize, to_png};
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

/// Result of rendering a document: layout result + rasterizer + display items.
pub struct RenderResult {
    pub layout: lh_layout::LayoutResult,
    pub rasterizer: Rasterizer,
    pub items: Vec<DisplayItem>,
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
    let items = build_display_list(doc, &layout);
    let rasterizer = rasterize(&items, width as u32, height as u32);

    Ok(RenderResult {
        layout,
        rasterizer,
        items,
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
    let items = build_display_list(doc, &layout);
    let rasterizer = rasterize(&items, width as u32, 1000u32);
    Ok(RenderResult {
        layout,
        rasterizer,
        items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use lh_core::fixtures;
    use lh_core::{Manifest, Page};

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
    }

    #[test]
    fn render_standard_fixture() {
        let doc = fixtures::standard();
        let result = render_document(&doc, 390.0, 800.0).unwrap();
        assert_eq!(result.layout.nodes.len(), 6);
        // Root is column with padding 8 on all sides, size_mode fill/fill:
        // width = 390 - 16 = 374, height = 800 - 16 = 784
        let root = result
            .layout
            .nodes
            .get(&Id::parse("root").unwrap())
            .unwrap();
        assert!((root.box_.width - 374.0).abs() < 0.01);
        assert!((root.box_.height - 784.0).abs() < 0.01);
    }

    #[test]
    fn render_complex_fixture_two_pages() {
        let doc = fixtures::complex();
        let result = render_document(&doc, 1200.0, 800.0).unwrap();
        // 6 nodes on page 1 + 2 nodes on page 2 = 8 resolved nodes
        assert_eq!(result.layout.nodes.len(), 8);
    }

    #[test]
    fn render_to_png_produces_valid_png() {
        let doc = fixtures::minimal();
        let png = render_document_to_png(&doc, 100.0, 100.0).unwrap();
        assert!(png.len() > 8);
        assert_eq!(&png[0..8], &[137, 80, 78, 71, 13, 10, 26, 10]); // PNG signature
    }

    #[test]
    fn hit_test_on_rendered_document() {
        let doc = fixtures::standard();
        let result = render_document(&doc, 390.0, 800.0).unwrap();
        // (10, 200) is inside root (0,0,374,784) but outside all children
        // (frame-1 at y 8-48, frame-2 at y 56-104), so root is topmost hit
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
}
