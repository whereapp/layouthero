//! Pure projection from a canonical document into the owned Rust layout and
//! CPU rasterizer. Hosts do not keep a second mutable scene. Node ids in the
//! scene are the document ids.

use crate::AdapterError;
use lh_core::{
    ComponentDiagnosticCode, Document, Geometry, Id, Node, NodeKind, Paint, ResolvedInstance,
    ValidationError, effective_artwork_theme, from_json, resolve_instance, resolve_node_layout,
    resolve_node_paint, resolve_node_radius, resolve_node_typography, text_body_value_issues,
    validate_strict,
};
use lh_layout::{LayoutEngine, run_layout_cached};
use lh_render::{
    DisplayItem, EffectExtent, GeometryCache, GeometryCacheStats, LocalVectorShape, Rasterizer,
    Transform, cull_items, hit_test, intersect_geometry, rasterize_cached, to_png,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

/// Geometry comparison limit for this slice, in CSS px.
pub const GEOMETRY_TOLERANCE_CSS_PX: f32 = 0.5;

/// Which node kinds the projection may paint.
///
/// [`ProjectionProfile::Rectangles`] is the M1-04 path: ellipses stay
/// unpainted. [`ProjectionProfile::Shapes`] adds ellipses and text whose
/// characters come from the unpublished text body, not from the node name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectionProfile {
    /// Frame, rectangle and group fills.
    Rectangles,
    /// M1-04 kinds plus axis-aligned ellipses and pinned-font text.
    Shapes,
}

const NODE_KEYS_SHAPES: &[&str] = &[
    "id",
    "kind",
    "name",
    "parent_id",
    "children",
    "visible",
    "locked",
    "geometry",
    "layout",
    "size_mode",
    "min",
    "max",
    "paint",
    "asset_ref",
    "component_ref",
    "overrides",
    "semantic_role",
    "text",
    "token_bindings",
    "variant",
];

const MAX_SURFACE: f32 = 4096.0;
const ROTATION_EPSILON: f32 = 1.0e-6;

const NODE_KEYS: &[&str] = &[
    "id",
    "kind",
    "name",
    "parent_id",
    "children",
    "visible",
    "locked",
    "geometry",
    "layout",
    "size_mode",
    "min",
    "max",
    "paint",
    "asset_ref",
    "component_ref",
    "overrides",
    "semantic_role",
];

const GEOMETRY_KEYS: &[&str] = &["x", "y", "width", "height", "rotation"];
const LAYOUT_BODY_KEYS: &[&str] = &["gap", "padding", "align"];
const WRAP_BODY_KEYS: &[&str] = &["gap", "row_gap", "padding", "align"];
const GRID_BODY_KEYS: &[&str] = &["columns", "gap", "row_gap", "padding", "align"];
const PADDING_KEYS: &[&str] = &["top", "right", "bottom", "left"];
const SOLID_KEYS: &[&str] = &["r", "g", "b", "a"];

/// One canonical node after layout. `id` is the document id.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneNode {
    pub id: String,
    pub kind: String,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub painted: bool,
}

/// Explicit reason a feature was not painted or not resolved.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostic {
    pub code: String,
    pub node_id: Option<String>,
    pub message: String,
}

/// Derived scene. The document revision is echoed, not advanced.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scene {
    pub revision: u64,
    pub width: u32,
    pub height: u32,
    pub layout_content_hash: String,
    pub nodes: Vec<SceneNode>,
    pub diagnostics: Vec<Diagnostic>,
}

struct FieldScan {
    node_extra: BTreeMap<String, Vec<String>>,
    document_extra: Vec<String>,
}

/// Render-work counters for one projection or patch (PF04/PF07/PF08).
///
/// `drawn`/`culled` count display items rasterized vs skipped as off-surface.
/// `pixels_redrawn` counts pixels touched by a dirty-rect update; `full_redraw`
/// is true when the whole surface was refreshed (unknown effect extent or a
/// full sync). `dirty_rects` are the surface regions refreshed by a patch.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameStats {
    pub mode: String,
    pub drawn: usize,
    pub culled: usize,
    pub pixels_redrawn: u64,
    pub full_redraw: bool,
    pub dirty_rects: Vec<DirtyRect>,
}

/// A surface region refreshed by a dirty-rect update, in CSS px (PF07).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirtyRect {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

/// One node field diff applied by the incremental patch path (PF06).
#[derive(Debug, Clone, Deserialize)]
pub struct NodeChange {
    pub id: String,
    pub fields: Map<String, Value>,
}

/// Node fields the patch path may apply in place. Anything else forces a full
/// synchronization on the host side.
const PATCHABLE_NODE_FIELDS: &[&str] = &[
    "geometry",
    "paint",
    "visible",
    "locked",
    "name",
    "text",
    "size_mode",
    "min",
    "max",
    "layout",
];

/// Apply field diffs to a cloned document. Rejects unsupported fields and
/// missing nodes so the caller keeps the last correct content.
fn apply_node_changes(document: &mut Document, changes: &[NodeChange]) -> Result<(), AdapterError> {
    for change in changes {
        let mut found = false;
        for page in &mut document.manifest.pages {
            for node in &mut page.nodes {
                if node.id.as_str() != change.id {
                    continue;
                }
                found = true;
                let mut node_value = serde_json::to_value(&*node)
                    .map_err(|err| AdapterError::Document(err.to_string()))?;
                for (field, value) in &change.fields {
                    if !PATCHABLE_NODE_FIELDS.contains(&field.as_str()) {
                        return Err(AdapterError::Document(format!(
                            "UNSUPPORTED_PATCH_FIELD: {field} on node {}",
                            change.id
                        )));
                    }
                    node_value[field] = value.clone();
                }
                *node = serde_json::from_value(node_value)
                    .map_err(|err| AdapterError::Document(err.to_string()))?;
            }
        }
        if !found {
            return Err(AdapterError::Document(format!(
                "PATCH_MISSING_NODE: {} is not in the retained document",
                change.id
            )));
        }
    }
    Ok(())
}

fn union_geom(a: Geometry, b: Geometry) -> Geometry {
    let x0 = a.x.min(b.x);
    let y0 = a.y.min(b.y);
    let x1 = (a.x + a.width).max(b.x + b.width);
    let y1 = (a.y + a.height).max(b.y + b.height);
    Geometry {
        x: x0,
        y: y0,
        width: x1 - x0,
        height: y1 - y0,
        rotation: 0.0,
    }
}

fn overlaps(a: Geometry, b: Geometry) -> bool {
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/// Merge overlapping rectangles so a dirty region is counted and redrawn once.
fn merge_regions(regions: Vec<Geometry>) -> Vec<Geometry> {
    let mut merged: Vec<Geometry> = Vec::new();
    for region in regions {
        let mut current = region;
        let mut index = 0;
        while index < merged.len() {
            if overlaps(current, merged[index]) {
                current = union_geom(current, merged[index]);
                merged.swap_remove(index);
            } else {
                index += 1;
            }
        }
        merged.push(current);
    }
    merged
}

/// Dirty regions for a patch (PF07): the old and new bounds of every changed
/// node, expanded by the effect margin (0 for the current solid paints),
/// clamped to the surface and merged. Unknown effect extents are handled by the
/// caller forcing a full redraw instead of calling this.
fn dirty_regions(
    old_bounds: &BTreeMap<String, Geometry>,
    new_scene: &Scene,
    changes: &[NodeChange],
    width: u32,
    height: u32,
) -> Vec<Geometry> {
    let new_bounds: BTreeMap<String, Geometry> = new_scene
        .nodes
        .iter()
        .map(|node| {
            (
                node.id.clone(),
                Geometry {
                    x: node.x,
                    y: node.y,
                    width: node.width,
                    height: node.height,
                    rotation: 0.0,
                },
            )
        })
        .collect();
    let surface = Geometry {
        x: 0.0,
        y: 0.0,
        width: width as f32,
        height: height as f32,
        rotation: 0.0,
    };
    let mut regions = Vec::new();
    for change in changes {
        for bounds in [old_bounds.get(&change.id), new_bounds.get(&change.id)] {
            let Some(bounds) = bounds else {
                continue;
            };
            let clamped = intersect_geometry(*bounds, surface);
            if clamped.width > 0.0 && clamped.height > 0.0 {
                regions.push(clamped);
            }
        }
    }
    merge_regions(regions)
}

/// Owned raster and hit-test resources for one projection.
#[derive(Debug)]
pub struct ProjectionSession {
    disposed: bool,
    scene: Option<Scene>,
    items: Vec<DisplayItem>,
    png: Vec<u8>,
    rgba: Vec<u8>,
    document: Option<Document>,
    profile: ProjectionProfile,
    rasterized: bool,
    /// True when the document carries fields the projection cannot bound
    /// (unsupported node/document fields). Effects of unknown extent force a
    /// full redraw and disable culling (PF07/PF08 negative paths).
    unknown_effect: bool,
    font_dirty: bool,
    stats: FrameStats,
    font_catalog: lh_text::FontCatalog,
    text_cache: lh_text::TextCache,
    geom_cache: GeometryCache,
}

/// Cull off-surface items unless an unknown effect extent forbids it (PF08).
fn cull_for_frame(
    items: &[DisplayItem],
    unknown_effect: bool,
    width: u32,
    height: u32,
) -> (Vec<DisplayItem>, usize) {
    if unknown_effect {
        return (items.to_vec(), 0);
    }
    let surface = Geometry {
        x: 0.0,
        y: 0.0,
        width: width as f32,
        height: height as f32,
        rotation: 0.0,
    };
    let extents = vec![EffectExtent::Margin(0.0); items.len()];
    cull_items(items, &extents, surface)
}

/// Rasterize a display list twice: owned RGBA buffer and PNG bytes (legacy path).
fn rasterize_full(items: &[DisplayItem], width: u32, height: u32) -> (Vec<u8>, Vec<u8>) {
    let mut cache = GeometryCache::default();
    let rgba = rasterize_cached(items, width, height, &mut cache)
        .into_image()
        .into_raw();
    let png = to_png(rasterize_cached(items, width, height, &mut cache));
    (rgba, png)
}

impl Drop for ProjectionSession {
    fn drop(&mut self) {
        self.dispose();
    }
}

impl ProjectionSession {
    /// Project `document` at an integer CSS-px viewport and rasterize supported rectangles.
    ///
    /// # Errors
    /// Returns [`AdapterError::InvalidViewport`], [`AdapterError::Document`], or
    /// [`AdapterError::NoRootNodes`] when the input cannot be projected.
    pub fn open(document: &Document, width: f32, height: f32) -> Result<Self, AdapterError> {
        let document_json =
            lh_core::to_json(document).map_err(|err| AdapterError::Document(err.to_string()))?;
        Self::open_profile(&document_json, width, height, ProjectionProfile::Rectangles)
    }

    /// Project canonical Rust wire JSON.
    ///
    /// # Errors
    /// Returns [`AdapterError::InvalidViewport`], [`AdapterError::Document`], or
    /// [`AdapterError::NoRootNodes`].
    pub fn open_wire(document_json: &str, width: f32, height: f32) -> Result<Self, AdapterError> {
        Self::open_profile(document_json, width, height, ProjectionProfile::Rectangles)
    }

    /// Project with an explicit paint profile. Rectangle behavior matches
    /// [`Self::open_wire`].
    ///
    /// # Errors
    /// Returns [`AdapterError::InvalidViewport`], [`AdapterError::Document`], or
    /// [`AdapterError::NoRootNodes`].
    pub fn open_profile(
        document_json: &str,
        width: f32,
        height: f32,
        profile: ProjectionProfile,
    ) -> Result<Self, AdapterError> {
        let font_catalog = lh_text::FontCatalog::new();
        let mut text_cache = lh_text::TextCache::default();
        let (document, scene, items, unknown_effect) = Self::build_projection_with_cache(
            document_json,
            width,
            height,
            profile,
            &font_catalog,
            &mut text_cache,
        )?;
        let (rgba, png) = rasterize_full(&items, scene.width, scene.height);
        let mut session =
            Self::from_parts(document, profile, scene, items, rgba, png, unknown_effect);
        session.font_catalog = font_catalog;
        session.text_cache = text_cache;
        Ok(session)
    }

    /// Project for the interaction path: retain the canonical document and skip
    /// PNG encoding. When `raster` is false the display list is built but the
    /// RGBA buffer is left empty until [`Self::rasterize_pending`] runs, so a
    /// host can time layout and raster separately (PF04).
    ///
    /// # Errors
    /// Returns [`AdapterError::InvalidViewport`], [`AdapterError::Document`], or
    /// [`AdapterError::NoRootNodes`].
    pub fn open_frame(
        document_json: &str,
        width: f32,
        height: f32,
        profile: ProjectionProfile,
        raster: bool,
    ) -> Result<Self, AdapterError> {
        let font_catalog = lh_text::FontCatalog::new();
        let mut text_cache = lh_text::TextCache::default();
        let (document, scene, items, unknown_effect) = Self::build_projection_with_cache(
            document_json,
            width,
            height,
            profile,
            &font_catalog,
            &mut text_cache,
        )?;
        let mut session = Self::from_parts(
            document,
            profile,
            scene,
            items,
            Vec::new(),
            Vec::new(),
            unknown_effect,
        );
        session.font_catalog = font_catalog;
        session.text_cache = text_cache;
        if raster {
            session.rasterize_pending();
        }
        Ok(session)
    }

    /// Build the canonical document, derived scene and display list without
    /// rasterizing. Shared by the legacy and interaction constructors.
    fn build_projection_with_cache(
        document_json: &str,
        width: f32,
        height: f32,
        profile: ProjectionProfile,
        font_catalog: &lh_text::FontCatalog,
        text_cache: &mut lh_text::TextCache,
    ) -> Result<(Document, Scene, Vec<DisplayItem>, bool), AdapterError> {
        let (surface_w, surface_h) = check_viewport(width, height)?;
        let value: Value = serde_json::from_str(document_json)
            .map_err(|err| AdapterError::Document(err.to_string()))?;
        let scan = scan_fields(&value, profile);
        let document = from_json(document_json).map_err(document_error)?;
        validate_strict(&document).map_err(document_error)?;

        let mut roots = Vec::new();
        for page in &document.manifest.pages {
            roots.extend(page.ordered_root_ids.iter().cloned());
        }
        if roots.is_empty() {
            return Err(AdapterError::NoRootNodes);
        }

        let artwork_theme = effective_artwork_theme(&document);
        let mut instance_expansions: BTreeMap<String, InstanceExpansion> = BTreeMap::new();
        let mut engine = LayoutEngine::new(width, height);
        for page in &document.manifest.pages {
            for node in &page.nodes {
                if profile == ProjectionProfile::Shapes && node.kind == NodeKind::Instance {
                    let resolved = resolve_instance(&document, node, artwork_theme);
                    if let Some(expansion) = prepare_instance_expansion(&document, node, resolved) {
                        for (synth_node, parent_override) in &expansion.layout_nodes {
                            engine.add_node(synth_node, parent_override.clone());
                        }
                        instance_expansions.insert(node.id.as_str().to_string(), expansion);
                    } else {
                        engine.add_node(node, node.parent_id.clone());
                    }
                } else if profile == ProjectionProfile::Shapes {
                    let mut node_for_layout = node.clone();
                    node_for_layout.layout = resolve_node_layout(&document, node, artwork_theme);
                    if let Some(typography) =
                        resolve_node_typography(&document, node, artwork_theme)
                        && let Some(body) = node_for_layout.text.as_mut()
                    {
                        body.font_size = typography.font_size;
                        body.font_id =
                            map_typography_font_id(&typography.font_family, &body.font_id)
                                .to_string();
                    }
                    engine.add_node(&node_for_layout, node.parent_id.clone());
                } else {
                    engine.add_node(node, node.parent_id.clone());
                }
            }
        }
        let layout = run_layout_cached(&mut engine, &roots, None, font_catalog, text_cache);

        let mut diagnostics = Vec::new();
        if !scan.document_extra.is_empty() {
            diagnostics.push(Diagnostic {
                code: "UNSUPPORTED_FIELD".to_string(),
                node_id: None,
                message: format!(
                    "unsupported document field(s) blocked painting: {}",
                    scan.document_extra.join(", ")
                ),
            });
        }
        if profile == ProjectionProfile::Rectangles && !document.tokens.is_empty() {
            diagnostics.push(Diagnostic {
                code: "UNSUPPORTED_TOKENS".to_string(),
                node_id: None,
                message: "token resolution is unsupported in the rectangle subset; literal paints were used".to_string(),
            });
        }
        if profile == ProjectionProfile::Rectangles && !document.components.is_empty() {
            diagnostics.push(Diagnostic {
                code: "UNSUPPORTED_COMPONENTS".to_string(),
                node_id: None,
                message: "component definitions are not instantiated in the rectangle subset"
                    .to_string(),
            });
        }

        let block_paint = !scan.document_extra.is_empty();
        let mut ink: BTreeMap<String, Vec<Vec<(f32, f32)>>> = BTreeMap::new();
        let mut resolved_paints: BTreeMap<String, Paint> = BTreeMap::new();
        let mut instance_items: BTreeMap<String, Vec<DisplayItem>> = BTreeMap::new();
        let mut painted = BTreeSet::new();
        let mut nodes = Vec::new();
        for page in &document.manifest.pages {
            for node in &page.nodes {
                let resolved = layout
                    .nodes
                    .get(&node.id)
                    .ok_or_else(|| AdapterError::Document(format!("layout missed {}", node.id)))?;
                let mut paint_node = !block_paint;
                push_node_diagnostics(node, &scan, profile, &mut diagnostics, &mut paint_node);

                if profile == ProjectionProfile::Shapes && node.kind == NodeKind::Instance {
                    if let Some(expansion) = instance_expansions.get(node.id.as_str()) {
                        for diag in &expansion.resolved.diagnostics {
                            diagnostics.push(Diagnostic {
                                code: component_diagnostic_code(diag.code).to_string(),
                                node_id: Some(node.id.as_str().to_string()),
                                message: diag.message.clone(),
                            });
                        }
                        let mut built_items = Vec::new();
                        if paint_node && !expansion.resolved.resolved_nodes.is_empty() {
                            build_instance_display_items(
                                node,
                                expansion,
                                &layout.nodes,
                                font_catalog,
                                text_cache,
                                &mut diagnostics,
                                &mut built_items,
                            );
                        }
                        let any_painted = !built_items.is_empty();
                        if any_painted {
                            painted.insert(node.id.as_str().to_string());
                            instance_items.insert(node.id.as_str().to_string(), built_items);
                        }
                        nodes.push(SceneNode {
                            id: node.id.as_str().to_string(),
                            kind: kind_name(node.kind).to_string(),
                            x: resolved.box_.x,
                            y: resolved.box_.y,
                            width: resolved.box_.width,
                            height: resolved.box_.height,
                            painted: any_painted,
                        });
                    } else {
                        let resolved_missing = resolve_instance(&document, node, artwork_theme);
                        for diag in &resolved_missing.diagnostics {
                            diagnostics.push(Diagnostic {
                                code: component_diagnostic_code(diag.code).to_string(),
                                node_id: Some(node.id.as_str().to_string()),
                                message: diag.message.clone(),
                            });
                        }
                        nodes.push(SceneNode {
                            id: node.id.as_str().to_string(),
                            kind: kind_name(node.kind).to_string(),
                            x: resolved.box_.x,
                            y: resolved.box_.y,
                            width: resolved.box_.width,
                            height: resolved.box_.height,
                            painted: false,
                        });
                    }
                    continue;
                }

                let effective_paint = if profile == ProjectionProfile::Shapes {
                    resolve_node_paint(&document, node, artwork_theme)
                } else {
                    node.paint.clone()
                };
                if !matches!(effective_paint, Paint::Solid { a, .. } if a > 0) {
                    paint_node = false;
                }
                if profile == ProjectionProfile::Shapes {
                    if let Some(radius) = resolve_node_radius(&document, node, artwork_theme)
                        && radius > 0.0
                    {
                        diagnostics.push(Diagnostic {
                            code: "UNSUPPORTED_CORNER_RADIUS".to_string(),
                            node_id: Some(node.id.as_str().to_string()),
                            message: format!(
                                "node {} radius token ({radius}px) is not rasterized in CPU shape subset; rendered with square corners",
                                node.id
                            ),
                        });
                    }
                    if node.kind == NodeKind::Text {
                        let resolved_typo = resolve_node_typography(&document, node, artwork_theme);
                        attach_text(
                            node,
                            resolved_typo.as_ref(),
                            (resolved.box_.x, resolved.box_.y, resolved.box_.width),
                            font_catalog,
                            text_cache,
                            &mut diagnostics,
                            &mut paint_node,
                            &mut ink,
                        );
                    }
                }
                if paint_node {
                    painted.insert(node.id.as_str().to_string());
                    resolved_paints.insert(node.id.as_str().to_string(), effective_paint);
                }
                nodes.push(SceneNode {
                    id: node.id.as_str().to_string(),
                    kind: kind_name(node.kind).to_string(),
                    x: resolved.box_.x,
                    y: resolved.box_.y,
                    width: resolved.box_.width,
                    height: resolved.box_.height,
                    painted: paint_node,
                });
            }
        }

        let mut items = Vec::new();
        let scene_by_id: BTreeMap<&str, &SceneNode> = nodes
            .iter()
            .map(|entry| (entry.id.as_str(), entry))
            .collect();
        for page in &document.manifest.pages {
            let by_id: BTreeMap<&str, &Node> = page
                .nodes
                .iter()
                .map(|node| (node.id.as_str(), node))
                .collect();
            for root in &page.ordered_root_ids {
                push_paint(
                    &by_id,
                    &scene_by_id,
                    &resolved_paints,
                    &instance_items,
                    &painted,
                    &ink,
                    root.as_str(),
                    None,
                    &mut items,
                );
            }
        }

        let scene = Scene {
            revision: document.manifest.revision,
            width: surface_w,
            height: surface_h,
            layout_content_hash: layout.content_hash.to_string(),
            nodes,
            diagnostics,
        };
        let unknown_effect = !scan.node_extra.is_empty() || !scan.document_extra.is_empty();
        Ok((document, scene, items, unknown_effect))
    }

    fn from_parts(
        document: Document,
        profile: ProjectionProfile,
        scene: Scene,
        items: Vec<DisplayItem>,
        rgba: Vec<u8>,
        png: Vec<u8>,
        unknown_effect: bool,
    ) -> Self {
        let rasterized = !rgba.is_empty();
        let stats = FrameStats {
            mode: "full".to_string(),
            drawn: if rasterized { items.len() } else { 0 },
            full_redraw: rasterized,
            ..FrameStats::default()
        };
        Self {
            disposed: false,
            scene: Some(scene),
            items,
            png,
            rgba,
            document: Some(document),
            profile,
            rasterized,
            unknown_effect,
            font_dirty: false,
            stats,
            font_catalog: lh_text::FontCatalog::new(),
            text_cache: lh_text::TextCache::default(),
            geom_cache: GeometryCache::default(),
        }
    }

    /// Apply a revision + field diff to the retained document and re-project
    /// (PF06). The change is applied to a clone and validated before it replaces
    /// the live session, so a rejected patch keeps the last correct content.
    ///
    /// `base_revision` must equal the retained document revision; a mismatch is
    /// rejected with `REVISION_MISMATCH` so the host falls back to a full sync.
    ///
    /// # Errors
    /// Returns [`AdapterError::Disposed`], [`AdapterError::Document`] (including
    /// `REVISION_MISMATCH` and unsupported patch fields), or projection errors.
    pub fn patch(
        &mut self,
        base_revision: u64,
        revision: u64,
        width: f32,
        height: f32,
        profile: ProjectionProfile,
        changes: &[NodeChange],
    ) -> Result<(), AdapterError> {
        self.ensure_live()?;
        let current = self.document.as_ref().ok_or(AdapterError::Disposed)?;
        if current.manifest.revision != base_revision {
            return Err(AdapterError::Document(format!(
                "REVISION_MISMATCH: session at revision {} but patch base is {base_revision}",
                current.manifest.revision
            )));
        }
        // Capture the previous bounds so a patch can refresh only the union of
        // old and new boxes for each changed node (PF07).
        let old_bounds: BTreeMap<String, Geometry> = self
            .scene
            .as_ref()
            .map(|scene| {
                scene
                    .nodes
                    .iter()
                    .map(|node| {
                        (
                            node.id.clone(),
                            Geometry {
                                x: node.x,
                                y: node.y,
                                width: node.width,
                                height: node.height,
                                rotation: 0.0,
                            },
                        )
                    })
                    .collect()
            })
            .unwrap_or_default();
        let was_unknown = self.unknown_effect;
        let old_surface = self
            .scene
            .as_ref()
            .map(|scene| (scene.width, scene.height))
            .unwrap_or((0, 0));

        let mut next = current.clone();
        apply_node_changes(&mut next, changes)?;
        next.manifest.revision = revision;
        let json =
            lh_core::to_json(&next).map_err(|err| AdapterError::Document(err.to_string()))?;
        let (document, scene, items, unknown_effect) = Self::build_projection_with_cache(
            &json,
            width,
            height,
            profile,
            &self.font_catalog,
            &mut self.text_cache,
        )?;
        let (surface_w, surface_h) = (scene.width, scene.height);
        let (kept, culled) = cull_for_frame(&items, unknown_effect, surface_w, surface_h);

        // A surface-size change invalidates the retained buffer, so it forces a
        // full redraw just like an unknown effect extent.
        let full_redraw = was_unknown
            || unknown_effect
            || self.font_dirty
            || old_surface != (surface_w, surface_h);
        let regions = if full_redraw {
            Vec::new()
        } else {
            dirty_regions(&old_bounds, &scene, changes, surface_w, surface_h)
        };

        let (rgba, pixels_redrawn) = if full_redraw || regions.is_empty() {
            let raster = rasterize_cached(&kept, surface_w, surface_h, &mut self.geom_cache);
            (
                raster.into_image().into_raw(),
                (surface_w as u64) * (surface_h as u64),
            )
        } else {
            let previous = std::mem::take(&mut self.rgba);
            let mut raster = Rasterizer::from_raw(surface_w, surface_h, previous);
            let pixels = raster.redraw_regions_with_cache(&kept, &regions, &mut self.geom_cache);
            (raster.into_image().into_raw(), pixels)
        };

        let dirty_rects = regions
            .iter()
            .map(|r| DirtyRect {
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
            })
            .collect();
        self.document = Some(document);
        self.scene = Some(scene);
        self.items = items;
        self.rgba = rgba;
        self.png.clear();
        self.profile = profile;
        self.unknown_effect = unknown_effect;
        self.font_dirty = false;
        self.rasterized = true;
        self.stats = FrameStats {
            mode: "patch".to_string(),
            drawn: kept.len(),
            culled,
            pixels_redrawn,
            full_redraw: full_redraw || regions.is_empty(),
            dirty_rects,
        };
        Ok(())
    }

    /// Rasterize the retained display list into the owned RGBA buffer (PF05).
    /// The buffer is owned by the session and stays valid until the next
    /// projection, patch or dispose. No PNG is produced on this path.
    pub fn rasterize_pending(&mut self) {
        let Some(scene) = self.scene.as_ref() else {
            return;
        };
        let (width, height) = (scene.width, scene.height);
        let (kept, culled) = cull_for_frame(&self.items, self.unknown_effect, width, height);
        let raster = rasterize_cached(&kept, width, height, &mut self.geom_cache);
        self.rgba = raster.into_image().into_raw();
        self.rasterized = true;
        self.stats.drawn = kept.len();
        self.stats.culled = culled;
        self.stats.full_redraw = true;
        self.stats.pixels_redrawn = (width as u64) * (height as u64);
    }

    /// # Errors
    /// Returns [`AdapterError::Disposed`] after [`Self::dispose`].
    pub fn scene(&self) -> Result<&Scene, AdapterError> {
        self.ensure_live()?;
        self.scene.as_ref().ok_or(AdapterError::Disposed)
    }

    /// # Errors
    /// Returns [`AdapterError::Disposed`] after [`Self::dispose`].
    pub fn png(&self) -> Result<&[u8], AdapterError> {
        self.ensure_live()?;
        Ok(&self.png)
    }

    /// Straight sRGB RGBA8, length `width * height * 4`.
    ///
    /// # Errors
    /// Returns [`AdapterError::Disposed`] after [`Self::dispose`].
    pub fn rgba(&self) -> Result<&[u8], AdapterError> {
        self.ensure_live()?;
        Ok(&self.rgba)
    }

    /// Topmost painted canonical id at a CSS-px point.
    ///
    /// # Errors
    /// Returns [`AdapterError::Disposed`] after [`Self::dispose`].
    pub fn hit_test(&self, x: f32, y: f32) -> Result<Option<Id>, AdapterError> {
        self.ensure_live()?;
        Ok(hit_test(&self.items, x, y))
    }

    /// JSON scene plus base64 PNG and RGBA. `ok` is true.
    ///
    /// # Errors
    /// Returns [`AdapterError::Disposed`] after [`Self::dispose`].
    pub fn scene_json(&self) -> Result<String, AdapterError> {
        let scene = self.scene()?;
        let wire = SceneWire {
            ok: true,
            error: None,
            revision: scene.revision,
            width: scene.width,
            height: scene.height,
            layout_content_hash: &scene.layout_content_hash,
            nodes: &scene.nodes,
            diagnostics: &scene.diagnostics,
            png_base64: &base64_encode(&self.png),
            rgba_base64: &base64_encode(&self.rgba),
        };
        serde_json::to_string(&wire).map_err(|err| AdapterError::Document(err.to_string()))
    }

    /// Drop derived buffers. Further calls fail with [`AdapterError::Disposed`].
    /// A second call is a no-op.
    pub fn dispose(&mut self) {
        self.scene = None;
        self.items.clear();
        self.items.shrink_to_fit();
        self.png.clear();
        self.png.shrink_to_fit();
        self.rgba.clear();
        self.rgba.shrink_to_fit();
        self.text_cache.clear();
        self.geom_cache.clear();
        self.document = None;
        self.rasterized = false;
        self.disposed = true;
    }

    #[must_use]
    pub fn text_cache_stats(&self) -> lh_text::TextCacheStats {
        self.text_cache.stats()
    }

    #[must_use]
    pub fn geometry_cache_stats(&self) -> GeometryCacheStats {
        self.geom_cache.stats()
    }

    pub fn invalidate_geometry_shape(&mut self, shape: &LocalVectorShape) -> bool {
        self.geom_cache.invalidate(shape)
    }

    /// Register or replace a font face in this session and invalidate stale cache entries.
    pub fn load_font(&mut self, font_id: &str, face: lh_text::FontFace, bytes: Vec<u8>) {
        self.font_catalog.load_font(font_id, face, bytes);
        self.text_cache.invalidate_font(font_id);
        self.font_dirty = true;
    }

    /// The retained canonical document (interaction path). `None` after dispose.
    #[must_use]
    pub fn document(&self) -> Option<&Document> {
        self.document.as_ref()
    }

    /// Render-work counters for the last projection or patch.
    #[must_use]
    pub fn stats(&self) -> &FrameStats {
        &self.stats
    }

    /// Whether the owned RGBA buffer has been rasterized.
    #[must_use]
    pub fn is_rasterized(&self) -> bool {
        self.rasterized
    }

    /// Interaction-path metadata JSON without base64 payloads. The host appends
    /// `rgbaPtr`/`rgbaLen` pointing at the session-owned buffer (PF05).
    ///
    /// # Errors
    /// Returns [`AdapterError::Disposed`] after [`Self::dispose`].
    pub fn frame_json(&self) -> Result<String, AdapterError> {
        let scene = self.scene()?;
        let wire = FrameWire {
            ok: true,
            error: None,
            revision: scene.revision,
            width: scene.width,
            height: scene.height,
            layout_content_hash: &scene.layout_content_hash,
            nodes: &scene.nodes,
            diagnostics: &scene.diagnostics,
            stats: &self.stats,
        };
        serde_json::to_string(&wire).map_err(|err| AdapterError::Document(err.to_string()))
    }

    #[must_use]
    pub fn is_disposed(&self) -> bool {
        self.disposed
    }

    fn ensure_live(&self) -> Result<(), AdapterError> {
        if self.disposed {
            Err(AdapterError::Disposed)
        } else {
            Ok(())
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SceneWire<'a> {
    ok: bool,
    error: Option<&'a str>,
    revision: u64,
    width: u32,
    height: u32,
    layout_content_hash: &'a str,
    nodes: &'a [SceneNode],
    diagnostics: &'a [Diagnostic],
    png_base64: &'a str,
    rgba_base64: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FrameWire<'a> {
    ok: bool,
    error: Option<&'a str>,
    revision: u64,
    width: u32,
    height: u32,
    layout_content_hash: &'a str,
    nodes: &'a [SceneNode],
    diagnostics: &'a [Diagnostic],
    stats: &'a FrameStats,
}

fn check_viewport(width: f32, height: f32) -> Result<(u32, u32), AdapterError> {
    if !width.is_finite() || !height.is_finite() {
        return Err(AdapterError::InvalidViewport("non-finite size".to_string()));
    }
    if !(1.0..=MAX_SURFACE).contains(&width) || !(1.0..=MAX_SURFACE).contains(&height) {
        return Err(AdapterError::InvalidViewport(
            "size must be within 1..=4096 CSS px".to_string(),
        ));
    }
    if width.fract() != 0.0 || height.fract() != 0.0 {
        return Err(AdapterError::InvalidViewport(
            "fractional CSS px is unsupported in the rectangle subset".to_string(),
        ));
    }
    Ok((width as u32, height as u32))
}

fn document_error(err: ValidationError) -> AdapterError {
    AdapterError::Document(err.to_string())
}

fn component_diagnostic_code(code: ComponentDiagnosticCode) -> &'static str {
    match code {
        ComponentDiagnosticCode::MissingSource => "MISSING_SOURCE",
        ComponentDiagnosticCode::InvalidVariant => "INVALID_VARIANT",
        ComponentDiagnosticCode::InvalidOverride => "INVALID_OVERRIDE",
        ComponentDiagnosticCode::DuplicateVariantCombination => "DUPLICATE_VARIANT_COMBINATION",
        ComponentDiagnosticCode::MissingVariantCombination => "MISSING_VARIANT_COMBINATION",
        ComponentDiagnosticCode::InvalidSlotFill => "INVALID_SLOT_FILL",
        ComponentDiagnosticCode::OrphanedOverride => "ORPHANED_OVERRIDE",
        ComponentDiagnosticCode::ComponentCycle => "COMPONENT_CYCLE",
    }
}

fn kind_name(kind: NodeKind) -> &'static str {
    match kind {
        NodeKind::Frame => "frame",
        NodeKind::Group => "group",
        NodeKind::Rect => "rect",
        NodeKind::Ellipse => "ellipse",
        NodeKind::Text => "text",
        NodeKind::Image => "image",
        NodeKind::Instance => "instance",
    }
}

fn supported_kind(kind: NodeKind, profile: ProjectionProfile) -> bool {
    match profile {
        ProjectionProfile::Rectangles => {
            matches!(kind, NodeKind::Frame | NodeKind::Rect | NodeKind::Group)
        }
        ProjectionProfile::Shapes => matches!(
            kind,
            NodeKind::Frame
                | NodeKind::Rect
                | NodeKind::Group
                | NodeKind::Ellipse
                | NodeKind::Text
                | NodeKind::Instance
        ),
    }
}

fn push_node_diagnostics(
    node: &Node,
    scan: &FieldScan,
    profile: ProjectionProfile,
    diagnostics: &mut Vec<Diagnostic>,
    paint_node: &mut bool,
) {
    let id = node.id.as_str();
    if !supported_kind(node.kind, profile) {
        *paint_node = false;
        let message = match profile {
            ProjectionProfile::Rectangles => format!(
                "node {id} kind {} is outside the M1-04 rectangle subset (frame, rect, group)",
                kind_name(node.kind)
            ),
            ProjectionProfile::Shapes => format!(
                "node {id} kind {} is outside the M1-09 shape subset (frame, rect, group, ellipse, text)",
                kind_name(node.kind)
            ),
        };
        diagnostics.push(Diagnostic {
            code: "UNSUPPORTED_NODE_KIND".to_string(),
            node_id: Some(id.to_string()),
            message,
        });
    }
    if node.geometry.rotation.abs() > ROTATION_EPSILON {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "UNSUPPORTED_ROTATION".to_string(),
            node_id: Some(id.to_string()),
            message: format!(
                "node {id} rotation {} is unsupported; axis-aligned rectangles only",
                node.geometry.rotation
            ),
        });
    }
    if !node.visible {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "NOT_PAINTED_HIDDEN".to_string(),
            node_id: Some(id.to_string()),
            message: format!("node {id} is hidden and was not painted"),
        });
    }
    if node.asset_ref.is_some() {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "UNSUPPORTED_ASSET".to_string(),
            node_id: Some(id.to_string()),
            message: format!("node {id} asset_ref is unsupported in the rectangle subset"),
        });
    }
    if node.component_ref.is_some()
        && !(profile == ProjectionProfile::Shapes && node.kind == NodeKind::Instance)
    {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "UNSUPPORTED_COMPONENT_REF".to_string(),
            node_id: Some(id.to_string()),
            message: format!("node {id} component_ref is unsupported in the rectangle subset"),
        });
    }
    if !node.overrides.is_empty()
        && !(profile == ProjectionProfile::Shapes && node.kind == NodeKind::Instance)
    {
        let only_token_overrides = profile == ProjectionProfile::Shapes
            && node.overrides.keys().all(|k| {
                matches!(
                    k.as_str(),
                    "paint"
                        | "typography"
                        | "radius"
                        | "token_bindings.fill"
                        | "token_bindings.typography"
                        | "token_bindings.gap"
                        | "token_bindings.padding"
                        | "token_bindings.radius"
                )
            });
        if !only_token_overrides {
            *paint_node = false;
            diagnostics.push(Diagnostic {
                code: "UNSUPPORTED_OVERRIDES".to_string(),
                node_id: Some(id.to_string()),
                message: format!("node {id} overrides are unsupported in the rectangle subset"),
            });
        }
    }
    if let Some(fields) = scan.node_extra.get(id) {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "UNSUPPORTED_FIELD".to_string(),
            node_id: Some(id.to_string()),
            message: format!("node {id} has unsupported field(s): {}", fields.join(", ")),
        });
    }
}

fn intersect_optional_clip(a: Option<Geometry>, b: Option<Geometry>) -> Option<Geometry> {
    match (a, b) {
        (Some(lhs), Some(rhs)) => Some(intersect_geometry(lhs, rhs)),
        (Some(only), None) | (None, Some(only)) => Some(only),
        (None, None) => None,
    }
}

#[allow(clippy::too_many_arguments)]
fn push_paint(
    by_id: &BTreeMap<&str, &Node>,
    scene_by_id: &BTreeMap<&str, &SceneNode>,
    resolved_paints: &BTreeMap<String, Paint>,
    instance_items: &BTreeMap<String, Vec<DisplayItem>>,
    painted: &BTreeSet<String>,
    ink: &BTreeMap<String, Vec<Vec<(f32, f32)>>>,
    id: &str,
    inherited_clip: Option<Geometry>,
    items: &mut Vec<DisplayItem>,
) {
    let Some(node) = by_id.get(id) else {
        return;
    };
    let node_rect = scene_by_id.get(id).map(|placed| Geometry {
        x: placed.x,
        y: placed.y,
        width: placed.width,
        height: placed.height,
        rotation: 0.0,
    });
    if let Some(expanded) = instance_items.get(id) {
        for item in expanded {
            items.push(with_inherited_clip(item, inherited_clip));
        }
    } else {
        let effective_paint = resolved_paints
            .get(id)
            .cloned()
            .unwrap_or_else(|| node.paint.clone());
        if painted.contains(id)
            && let (Some(rect), Paint::Solid { r, g, b, a }) = (node_rect, effective_paint)
        {
            // Identity transform: the rect already holds the laid-out box.
            let paint = Paint::Solid { r, g, b, a };
            match node.kind {
                NodeKind::Ellipse => items.push(DisplayItem::Ellipse {
                    id: node.id.clone(),
                    rect,
                    paint,
                    transform: Transform::identity(),
                    clip: inherited_clip,
                }),
                NodeKind::Text => items.push(DisplayItem::GlyphInk {
                    id: node.id.clone(),
                    rect,
                    paint,
                    contours: ink.get(id).cloned().unwrap_or_default(),
                    transform: Transform::identity(),
                    clip: intersect_optional_clip(inherited_clip, Some(rect)),
                }),
                _ => items.push(DisplayItem::Rect {
                    id: node.id.clone(),
                    rect,
                    paint,
                    transform: Transform::identity(),
                    clip: inherited_clip,
                }),
            }
        }
    }
    let child_clip = if node.kind == NodeKind::Frame {
        intersect_optional_clip(inherited_clip, node_rect)
    } else {
        inherited_clip
    };
    for child in &node.children {
        push_paint(
            by_id,
            scene_by_id,
            resolved_paints,
            instance_items,
            painted,
            ink,
            child.as_str(),
            child_clip,
            items,
        );
    }
}

struct InstanceExpansion {
    resolved: ResolvedInstance,
    root_tpl_id: Id,
    synth_id_by_tpl: BTreeMap<String, Id>,
    layout_nodes: Vec<(Node, Option<Id>)>,
}

fn make_synth_id(inst_id: &Id, tpl_id: &Id, used: &mut BTreeSet<String>) -> Option<Id> {
    let base = format!("{}__{}", inst_id, tpl_id);
    let mut candidate: String = base.chars().take(128).collect();
    let mut suffix = 1usize;
    while used.contains(&candidate) {
        let tag = format!("_{suffix}");
        let max_len = 128usize.saturating_sub(tag.len());
        let prefix: String = base.chars().take(max_len).collect();
        candidate = format!("{prefix}{tag}");
        suffix += 1;
    }
    used.insert(candidate.clone());
    Id::parse(&candidate).ok()
}

fn prepare_instance_expansion(
    document: &Document,
    inst_node: &Node,
    resolved: ResolvedInstance,
) -> Option<InstanceExpansion> {
    let comp_id = resolved.component_id.as_ref()?;
    let comp = document.components.iter().find(|c| &c.id == comp_id)?;
    if resolved.resolved_nodes.is_empty() {
        return None;
    }
    let root_tpl_id = comp.root_node_id.clone();
    // DS06: when an instance has slot fill children, hide the template fallback subtree of the
    // slot host so only the filled content is laid out and painted.
    let mut slot_fallback_ids: BTreeSet<String> = BTreeSet::new();
    if !inst_node.children.is_empty()
        && let Some(slot) = comp.slots.as_ref().and_then(|slots| slots.first())
        && let Some(host) = comp.nodes.iter().find(|n| n.id == slot.node_id)
    {
        let mut stack: Vec<&Id> = host.children.iter().collect();
        while let Some(id) = stack.pop() {
            if slot_fallback_ids.insert(id.as_str().to_string())
                && let Some(node) = comp.nodes.iter().find(|n| &n.id == id)
            {
                for child in &node.children {
                    stack.push(child);
                }
            }
        }
    }
    let mut used = BTreeSet::new();
    used.insert(inst_node.id.as_str().to_string());
    let mut synth_id_by_tpl = BTreeMap::new();
    synth_id_by_tpl.insert(root_tpl_id.as_str().to_string(), inst_node.id.clone());

    for item in &resolved.resolved_nodes {
        if item.template_node_id == root_tpl_id {
            continue;
        }
        let synth = make_synth_id(&inst_node.id, &item.template_node_id, &mut used)?;
        synth_id_by_tpl.insert(item.template_node_id.as_str().to_string(), synth);
    }

    let mut layout_nodes = Vec::with_capacity(resolved.resolved_nodes.len());
    for item in &resolved.resolved_nodes {
        if slot_fallback_ids.contains(item.template_node_id.as_str()) {
            continue;
        }
        let mut lnode = item.node.clone();
        lnode.layout = item.effective_layout.clone();
        let synth_id = synth_id_by_tpl.get(item.template_node_id.as_str())?.clone();
        lnode.id = synth_id;
        lnode.children = item
            .node
            .children
            .iter()
            .filter(|cid| !slot_fallback_ids.contains(cid.as_str()))
            .filter_map(|cid| synth_id_by_tpl.get(cid.as_str()).cloned())
            .collect();
        if item.template_node_id == root_tpl_id {
            // Preserve any page-level children placed inside an instance too.
            for page_child in &inst_node.children {
                if !lnode.children.contains(page_child) {
                    lnode.children.push(page_child.clone());
                }
            }
            lnode.parent_id = inst_node.parent_id.clone();
            lnode.visible = inst_node.visible;
            lnode.geometry.x = inst_node.geometry.x;
            lnode.geometry.y = inst_node.geometry.y;
            if inst_node.geometry.width > 0.0 {
                lnode.geometry.width = inst_node.geometry.width;
            }
            if inst_node.geometry.height > 0.0 {
                lnode.geometry.height = inst_node.geometry.height;
            }
            lnode.geometry.rotation = inst_node.geometry.rotation;
            layout_nodes.push((lnode, inst_node.parent_id.clone()));
        } else {
            let mapped_parent = item
                .node
                .parent_id
                .as_ref()
                .and_then(|pid| synth_id_by_tpl.get(pid.as_str()).cloned());
            lnode.parent_id = mapped_parent.clone();
            layout_nodes.push((lnode, mapped_parent));
        }
    }

    Some(InstanceExpansion {
        resolved,
        root_tpl_id,
        synth_id_by_tpl,
        layout_nodes,
    })
}

fn with_inherited_clip(item: &DisplayItem, inherited_clip: Option<Geometry>) -> DisplayItem {
    match item {
        DisplayItem::Rect {
            id,
            rect,
            paint,
            transform,
            clip,
        } => DisplayItem::Rect {
            id: id.clone(),
            rect: *rect,
            paint: paint.clone(),
            transform: *transform,
            clip: intersect_optional_clip(inherited_clip, *clip),
        },
        DisplayItem::Ellipse {
            id,
            rect,
            paint,
            transform,
            clip,
        } => DisplayItem::Ellipse {
            id: id.clone(),
            rect: *rect,
            paint: paint.clone(),
            transform: *transform,
            clip: intersect_optional_clip(inherited_clip, *clip),
        },
        DisplayItem::GlyphInk {
            id,
            rect,
            paint,
            contours,
            transform,
            clip,
        } => DisplayItem::GlyphInk {
            id: id.clone(),
            rect: *rect,
            paint: paint.clone(),
            contours: contours.clone(),
            transform: *transform,
            clip: intersect_optional_clip(inherited_clip, *clip),
        },
        DisplayItem::Path {
            id,
            rect,
            shape,
            paint,
            transform,
            clip,
        } => DisplayItem::Path {
            id: id.clone(),
            rect: *rect,
            shape: shape.clone(),
            paint: paint.clone(),
            transform: *transform,
            clip: intersect_optional_clip(inherited_clip, *clip),
        },
        other => other.clone(),
    }
}

fn build_instance_display_items(
    inst_node: &Node,
    expansion: &InstanceExpansion,
    layout_nodes: &BTreeMap<Id, lh_layout::ResolvedNode>,
    font_catalog: &lh_text::FontCatalog,
    text_cache: &mut lh_text::TextCache,
    diagnostics: &mut Vec<Diagnostic>,
    out: &mut Vec<DisplayItem>,
) {
    let by_tpl: BTreeMap<&str, &lh_core::ResolvedInstanceNode> = expansion
        .resolved
        .resolved_nodes
        .iter()
        .map(|rn| (rn.template_node_id.as_str(), rn))
        .collect();

    #[allow(clippy::too_many_arguments)]
    fn walk_tpl(
        inst_node: &Node,
        expansion: &InstanceExpansion,
        by_tpl: &BTreeMap<&str, &lh_core::ResolvedInstanceNode>,
        layout_nodes: &BTreeMap<Id, lh_layout::ResolvedNode>,
        tpl_id: &str,
        inherited_clip: Option<Geometry>,
        font_catalog: &lh_text::FontCatalog,
        text_cache: &mut lh_text::TextCache,
        diagnostics: &mut Vec<Diagnostic>,
        out: &mut Vec<DisplayItem>,
    ) {
        let Some(item) = by_tpl.get(tpl_id) else {
            return;
        };
        if !item.node.visible {
            return;
        }
        let Some(synth_id) = expansion.synth_id_by_tpl.get(tpl_id) else {
            return;
        };
        let Some(placed) = layout_nodes.get(synth_id) else {
            return;
        };
        let rect = Geometry {
            x: placed.box_.x,
            y: placed.box_.y,
            width: placed.box_.width,
            height: placed.box_.height,
            rotation: 0.0,
        };
        if let Some(radius) = item.effective_radius
            && radius > 0.0
        {
            diagnostics.push(Diagnostic {
                code: "UNSUPPORTED_CORNER_RADIUS".to_string(),
                node_id: Some(inst_node.id.as_str().to_string()),
                message: format!(
                    "instance {} slot {} radius token ({radius}px) is not rasterized in CPU shape subset; rendered with square corners",
                    inst_node.id, tpl_id
                ),
            });
        }
        if let Paint::Solid { r, g, b, a } = item.effective_paint
            && a > 0
        {
            let paint = Paint::Solid { r, g, b, a };
            match item.node.kind {
                NodeKind::Ellipse => out.push(DisplayItem::Ellipse {
                    id: inst_node.id.clone(),
                    rect,
                    paint,
                    transform: Transform::identity(),
                    clip: inherited_clip,
                }),
                NodeKind::Text => {
                    let mut paint_text = true;
                    let mut local_ink = BTreeMap::new();
                    attach_text(
                        &item.node,
                        item.effective_typography.as_ref(),
                        (rect.x, rect.y, rect.width),
                        font_catalog,
                        text_cache,
                        diagnostics,
                        &mut paint_text,
                        &mut local_ink,
                    );
                    if paint_text {
                        out.push(DisplayItem::GlyphInk {
                            id: inst_node.id.clone(),
                            rect,
                            paint,
                            contours: local_ink
                                .get(item.node.id.as_str())
                                .cloned()
                                .unwrap_or_default(),
                            transform: Transform::identity(),
                            clip: intersect_optional_clip(inherited_clip, Some(rect)),
                        });
                    }
                }
                _ => out.push(DisplayItem::Rect {
                    id: inst_node.id.clone(),
                    rect,
                    paint,
                    transform: Transform::identity(),
                    clip: inherited_clip,
                }),
            }
        }
        let next_clip = if item.node.kind == NodeKind::Frame {
            intersect_optional_clip(inherited_clip, Some(rect))
        } else {
            inherited_clip
        };
        for child in &item.node.children {
            walk_tpl(
                inst_node,
                expansion,
                by_tpl,
                layout_nodes,
                child.as_str(),
                next_clip,
                font_catalog,
                text_cache,
                diagnostics,
                out,
            );
        }
    }

    walk_tpl(
        inst_node,
        expansion,
        &by_tpl,
        layout_nodes,
        expansion.root_tpl_id.as_str(),
        None,
        font_catalog,
        text_cache,
        diagnostics,
        out,
    );
}

fn map_typography_font_id<'a>(font_family: &'a str, fallback_font_id: &'a str) -> &'a str {
    let lower = font_family.trim().to_ascii_lowercase();
    if lower == "inter" || lower == lh_text::PINNED_FONT_ID {
        lh_text::PINNED_FONT_ID
    } else if !font_family.trim().is_empty() || lh_text::pinned_font_chain(font_family).is_some() {
        font_family
    } else {
        fallback_font_id
    }
}

#[allow(clippy::too_many_arguments)]
fn attach_text(
    node: &Node,
    resolved_typography: Option<&lh_core::TypographyValue>,
    origin: (f32, f32, f32),
    font_catalog: &lh_text::FontCatalog,
    text_cache: &mut lh_text::TextCache,
    diagnostics: &mut Vec<Diagnostic>,
    paint_node: &mut bool,
    ink: &mut BTreeMap<String, Vec<Vec<(f32, f32)>>>,
) {
    let (x, y, width) = origin;
    let id = node.id.as_str();
    let Some(body) = node.text.as_ref() else {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "MISSING_TEXT_CONTENT".to_string(),
            node_id: Some(id.to_string()),
            message: format!("node {id} has no text body; the node name is not used as characters"),
        });
        return;
    };
    let effective_font_size = resolved_typography.map_or(body.font_size, |t| t.font_size);
    let effective_font_id = resolved_typography.map_or(body.font_id.as_str(), |t| {
        map_typography_font_id(&t.font_family, &body.font_id)
    });
    if font_catalog.resolve(effective_font_id).is_none() {
        *paint_node = false;
        diagnostics.push(Diagnostic {
            code: "UNSUPPORTED_FONT".to_string(),
            node_id: Some(id.to_string()),
            message: format!(
                "node {id} font {} is not a registered pinned face ({})",
                effective_font_id,
                lh_text::PINNED_FONT_ID
            ),
        });
        return;
    }
    if !*paint_node {
        return;
    }
    match text_cache.shape_ink(
        font_catalog,
        effective_font_id,
        &body.characters,
        effective_font_size,
        width,
        x,
        y,
        &lh_text::TextStyleOptions::default(),
    ) {
        Ok(report) => {
            for fb in report.fallbacks {
                diagnostics.push(Diagnostic {
                    code: "FONT_FALLBACK".to_string(),
                    node_id: Some(id.to_string()),
                    message: format!(
                        "node {id} used pinned {} fallback {} ({}) for script(s) {}",
                        fb.license,
                        fb.font_id,
                        fb.font_name,
                        fb.scripts.join(", ")
                    ),
                });
            }
            if let Some(missing) = report.missing_glyphs {
                diagnostics.push(Diagnostic {
                    code: "MISSING_GLYPH".to_string(),
                    node_id: Some(id.to_string()),
                    message: format!(
                        "node {id} has {} missing glyph(s) ({}; script(s) {}) in pinned font chain starting at {}; rendered .notdef",
                        missing.count,
                        missing.codepoints.join(", "),
                        missing.scripts.join(", "),
                        body.font_id
                    ),
                });
            }
            ink.insert(id.to_string(), report.contours);
        }
        Err(err) => {
            *paint_node = false;
            diagnostics.push(Diagnostic {
                code: "TEXT_SHAPE_FAILED".to_string(),
                node_id: Some(id.to_string()),
                message: err.to_string(),
            });
        }
    }
}

fn scan_fields(value: &Value, profile: ProjectionProfile) -> FieldScan {
    let mut scan = FieldScan {
        node_extra: BTreeMap::new(),
        document_extra: Vec::new(),
    };
    let Some(root) = value.as_object() else {
        scan.document_extra.push("<root>".to_string());
        return scan;
    };
    extra_keys(
        root,
        &["manifest", "tokens", "components"],
        "",
        &mut scan.document_extra,
    );
    if let Some(manifest) = root.get("manifest").and_then(Value::as_object) {
        extra_keys(
            manifest,
            &[
                "format_version",
                "document_id",
                "project_id",
                "title",
                "created_at",
                "updated_at",
                "pages",
                "active_branch",
                "revision",
                "artwork_theme",
            ],
            "manifest",
            &mut scan.document_extra,
        );
        if let Some(pages) = manifest.get("pages").and_then(Value::as_array) {
            for (index, page) in pages.iter().enumerate() {
                scan_page(page, index, profile, &mut scan);
            }
        }
    }
    if let Some(tokens) = root.get("tokens").and_then(Value::as_array) {
        for (index, token) in tokens.iter().enumerate() {
            if let Some(obj) = token.as_object() {
                extra_keys(
                    obj,
                    &["id", "name", "kind", "value", "alias", "modes"],
                    &format!("tokens[{index}]"),
                    &mut scan.document_extra,
                );
                if let Some(modes) = obj.get("modes").and_then(Value::as_object) {
                    extra_keys(
                        modes,
                        &["light", "dark"],
                        &format!("tokens[{index}].modes"),
                        &mut scan.document_extra,
                    );
                }
            }
        }
    }
    if let Some(components) = root.get("components").and_then(Value::as_array) {
        for (index, component) in components.iter().enumerate() {
            scan_component(component, index, profile, &mut scan);
        }
    }
    scan
}

fn scan_page(page: &Value, index: usize, profile: ProjectionProfile, scan: &mut FieldScan) {
    let Some(obj) = page.as_object() else {
        return;
    };
    let prefix = format!("manifest.pages[{index}]");
    extra_keys(
        obj,
        &["id", "name", "nodes", "ordered_root_ids"],
        &prefix,
        &mut scan.document_extra,
    );
    if let Some(nodes) = obj.get("nodes").and_then(Value::as_array) {
        for node in nodes {
            scan_node(node, profile, scan);
        }
    }
}

fn scan_component(
    component: &Value,
    index: usize,
    profile: ProjectionProfile,
    scan: &mut FieldScan,
) {
    let Some(obj) = component.as_object() else {
        return;
    };
    let allowed: &[&str] = match profile {
        ProjectionProfile::Rectangles => {
            &["id", "name", "root_node_id", "nodes", "overrides_whitelist"]
        }
        ProjectionProfile::Shapes => &[
            "id",
            "name",
            "root_node_id",
            "nodes",
            "overrides_whitelist",
            "group",
            "variant_axes",
            "variants",
        ],
    };
    extra_keys(
        obj,
        allowed,
        &format!("components[{index}]"),
        &mut scan.document_extra,
    );
    if let Some(nodes) = obj.get("nodes").and_then(Value::as_array) {
        for node in nodes {
            scan_node(node, profile, scan);
        }
    }
}

fn scan_node(node: &Value, profile: ProjectionProfile, scan: &mut FieldScan) {
    let Some(obj) = node.as_object() else {
        return;
    };
    let id = obj.get("id").and_then(Value::as_str).unwrap_or("");
    let mut fields = Vec::new();
    extra_keys(obj, node_keys(profile), id, &mut fields);
    if profile == ProjectionProfile::Shapes {
        scan_text_record(obj, id, &mut fields);
        if let Some(tb) = obj.get("token_bindings").and_then(Value::as_object) {
            extra_keys(
                tb,
                &["fill", "typography", "gap", "padding", "radius"],
                &format!("{id}.token_bindings"),
                &mut fields,
            );
        }
    }
    if let Some(geometry) = obj.get("geometry").and_then(Value::as_object) {
        extra_keys(
            geometry,
            GEOMETRY_KEYS,
            &format!("{id}.geometry"),
            &mut fields,
        );
    }
    scan_layout(obj.get("layout"), id, &mut fields);
    scan_paint(obj.get("paint"), id, &mut fields);
    if !fields.is_empty() && !id.is_empty() {
        scan.node_extra.insert(id.to_string(), fields);
    }
}

fn node_keys(profile: ProjectionProfile) -> &'static [&'static str] {
    match profile {
        ProjectionProfile::Rectangles => NODE_KEYS,
        ProjectionProfile::Shapes => NODE_KEYS_SHAPES,
    }
}

fn scan_text_record(obj: &Map<String, Value>, id: &str, fields: &mut Vec<String>) {
    let Some(text) = obj.get("text") else {
        return;
    };
    let kind = obj.get("kind").and_then(Value::as_str);
    if kind != Some("text") || !text.is_object() {
        fields.push(format!("{id}.text"));
        return;
    }
    for suffix in text_body_value_issues(text) {
        fields.push(format!("{id}.text{suffix}"));
    }
}

fn scan_layout(layout: Option<&Value>, id: &str, fields: &mut Vec<String>) {
    let Some(layout) = layout else {
        return;
    };
    if layout.as_str() == Some("none") {
        return;
    }
    let Some(obj) = layout.as_object() else {
        fields.push(format!("{id}.layout"));
        return;
    };
    for key in obj.keys() {
        if key != "row" && key != "column" && key != "wrap" && key != "grid" {
            fields.push(format!("{id}.layout.{key}"));
        }
    }
    for (key, allowed_keys) in [
        ("row", LAYOUT_BODY_KEYS),
        ("column", LAYOUT_BODY_KEYS),
        ("wrap", WRAP_BODY_KEYS),
        ("grid", GRID_BODY_KEYS),
    ] {
        if let Some(body) = obj.get(key).and_then(Value::as_object) {
            extra_keys(body, allowed_keys, &format!("{id}.layout.{key}"), fields);
            if let Some(padding) = body.get("padding").and_then(Value::as_object) {
                extra_keys(
                    padding,
                    PADDING_KEYS,
                    &format!("{id}.layout.{key}.padding"),
                    fields,
                );
            }
        }
    }
}

fn scan_paint(paint: Option<&Value>, id: &str, fields: &mut Vec<String>) {
    let Some(paint) = paint else {
        return;
    };
    if paint.as_str() == Some("none") {
        return;
    }
    let Some(obj) = paint.as_object() else {
        fields.push(format!("{id}.paint"));
        return;
    };
    for key in obj.keys() {
        if key != "solid" {
            fields.push(format!("{id}.paint.{key}"));
        }
    }
    if let Some(solid) = obj.get("solid").and_then(Value::as_object) {
        extra_keys(solid, SOLID_KEYS, &format!("{id}.paint.solid"), fields);
    }
}

fn extra_keys(obj: &Map<String, Value>, allowed: &[&str], prefix: &str, out: &mut Vec<String>) {
    for key in obj.keys() {
        if !allowed.contains(&key.as_str()) {
            if prefix.is_empty() {
                out.push(key.clone());
            } else {
                out.push(format!("{prefix}.{key}"));
            }
        }
    }
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    let mut index = 0;
    while index + 3 <= data.len() {
        let n = (u32::from(data[index]) << 16)
            | (u32::from(data[index + 1]) << 8)
            | u32::from(data[index + 2]);
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(TABLE[((n >> 6) & 63) as usize] as char);
        out.push(TABLE[(n & 63) as usize] as char);
        index += 3;
    }
    if index < data.len() {
        let remain = data.len() - index;
        let mut n = u32::from(data[index]) << 16;
        if remain == 2 {
            n |= u32::from(data[index + 1]) << 8;
        }
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if remain == 2 {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
            out.push('=');
        } else {
            out.push('=');
            out.push('=');
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &str = include_str!("../fixtures/m1-04-rects.json");
    const EXPECTED: &str = include_str!("../fixtures/m1-04-rects.expected.json");

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Expected {
        geometry_tolerance_css_px: f32,
        width: u32,
        height: u32,
        revision: u64,
        nodes: Vec<ExpectedNode>,
        diagnostics: Vec<ExpectedDiag>,
        hit: Vec<ExpectedHit>,
        samples: Vec<ExpectedSample>,
    }

    #[derive(serde::Deserialize)]
    struct ExpectedNode {
        id: String,
        kind: String,
        x: f32,
        y: f32,
        width: f32,
        height: f32,
        painted: bool,
    }

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct ExpectedDiag {
        code: String,
        node_id: Option<String>,
    }

    #[derive(serde::Deserialize)]
    struct ExpectedHit {
        x: f32,
        y: f32,
        id: Option<String>,
    }

    #[derive(serde::Deserialize)]
    struct ExpectedSample {
        x: u32,
        y: u32,
        rgba: [u8; 4],
    }

    fn open_fixture() -> ProjectionSession {
        ProjectionSession::open_wire(FIXTURE, 160.0, 120.0).expect("fixture projects")
    }

    #[test]
    fn rectangle_fixture_matches_hand_geometry_and_pixels() {
        let expected: Expected = serde_json::from_str(EXPECTED).unwrap();
        assert!(
            (expected.geometry_tolerance_css_px - GEOMETRY_TOLERANCE_CSS_PX).abs() < f32::EPSILON
        );
        let before = from_json(FIXTURE).unwrap();
        validate_strict(&before).unwrap();
        let mut session = open_fixture();
        let after = from_json(FIXTURE).unwrap();
        assert_eq!(before, after);

        let scene = session.scene().unwrap();
        assert_eq!(scene.revision, expected.revision);
        assert_eq!(scene.width, expected.width);
        assert_eq!(scene.height, expected.height);
        assert_eq!(scene.nodes.len(), expected.nodes.len());
        let document_ids: Vec<&str> = before.manifest.pages[0]
            .nodes
            .iter()
            .map(|node| node.id.as_str())
            .collect();
        let scene_ids: Vec<&str> = scene.nodes.iter().map(|node| node.id.as_str()).collect();
        assert_eq!(scene_ids, document_ids);

        for (got, want) in scene.nodes.iter().zip(&expected.nodes) {
            assert_eq!(got.id, want.id);
            assert_eq!(got.kind, want.kind);
            assert!(
                (got.x - want.x).abs() <= expected.geometry_tolerance_css_px
                    && (got.y - want.y).abs() <= expected.geometry_tolerance_css_px
                    && (got.width - want.width).abs() <= expected.geometry_tolerance_css_px
                    && (got.height - want.height).abs() <= expected.geometry_tolerance_css_px,
                "{} geometry {:?} vs {:?}",
                got.id,
                (got.x, got.y, got.width, got.height),
                (want.x, want.y, want.width, want.height)
            );
            assert_eq!(got.painted, want.painted, "{}", got.id);
        }

        assert_eq!(scene.diagnostics.len(), expected.diagnostics.len());
        for (got, want) in scene.diagnostics.iter().zip(&expected.diagnostics) {
            assert_eq!(got.code, want.code);
            assert_eq!(got.node_id, want.node_id);
            assert!(!got.message.is_empty());
        }

        for hit in &expected.hit {
            let got = session.hit_test(hit.x, hit.y).unwrap();
            assert_eq!(
                got.as_ref().map(Id::as_str),
                hit.id.as_deref(),
                "hit {:?}",
                (hit.x, hit.y)
            );
        }

        let rgba = session.rgba().unwrap();
        assert_eq!(rgba.len(), (expected.width * expected.height * 4) as usize);
        for sample in &expected.samples {
            let index = ((sample.y * expected.width + sample.x) * 4) as usize;
            assert_eq!(
                &rgba[index..index + 4],
                &sample.rgba,
                "pixel {},{}",
                sample.x,
                sample.y
            );
        }
        assert_eq!(
            &session.png().unwrap()[..8],
            &[137, 80, 78, 71, 13, 10, 26, 10]
        );

        let first_png = session.png().unwrap().to_vec();
        let second = open_fixture();
        assert_eq!(first_png, second.png().unwrap());
        assert_eq!(
            scene.layout_content_hash,
            second.scene().unwrap().layout_content_hash
        );

        session.dispose();
        assert!(session.is_disposed());
        assert!(session.scene().is_err());
        assert!(session.png().is_err());
        assert!(session.rgba().is_err());
        assert!(session.hit_test(1.0, 1.0).is_err());
        session.dispose();
    }

    #[test]
    fn unknown_field_is_not_painted() {
        let mut value: Value = serde_json::from_str(FIXTURE).unwrap();
        value["manifest"]["pages"][0]["nodes"][1]["cornerRadius"] = Value::from(8);
        let json = value.to_string();
        let session = ProjectionSession::open_wire(&json, 160.0, 120.0).unwrap();
        let card = session
            .scene()
            .unwrap()
            .nodes
            .iter()
            .find(|node| node.id == "card")
            .unwrap();
        assert!(!card.painted);
        assert!(
            session
                .scene()
                .unwrap()
                .diagnostics
                .iter()
                .any(|d| { d.code == "UNSUPPORTED_FIELD" && d.node_id.as_deref() == Some("card") })
        );
        let rgba = session.rgba().unwrap();
        let index = ((30 * 160 + 50) * 4) as usize;
        assert_eq!(&rgba[index..index + 4], &[240, 240, 240, 255]);
    }

    #[test]
    fn tokens_are_diagnosed_without_a_second_paint_model() {
        let mut value: Value = serde_json::from_str(FIXTURE).unwrap();
        value["tokens"] = serde_json::json!([{
            "id": "tok-ink",
            "name": "ink",
            "kind": "color",
            "value": {"r": 1, "g": 2, "b": 3, "a": 255},
            "alias": null
        }]);
        let session = ProjectionSession::open_wire(&value.to_string(), 160.0, 120.0).unwrap();
        assert!(
            session
                .scene()
                .unwrap()
                .diagnostics
                .iter()
                .any(|d| d.code == "UNSUPPORTED_TOKENS")
        );
        let card = session
            .scene()
            .unwrap()
            .nodes
            .iter()
            .find(|n| n.id == "card")
            .unwrap();
        assert!(card.painted);
    }

    #[test]
    fn fractional_viewport_is_rejected() {
        let err = ProjectionSession::open_wire(FIXTURE, 160.5, 120.0).unwrap_err();
        assert!(matches!(err, AdapterError::InvalidViewport(_)));
    }

    #[test]
    fn empty_roots_are_rejected() {
        let json = r#"{
          "manifest": {
            "format_version": 1,
            "document_id": "doc-empty",
            "project_id": "proj-empty",
            "title": "Empty",
            "created_at": "0",
            "updated_at": "0",
            "pages": [{ "id": "page-empty", "name": "Empty", "nodes": [], "ordered_root_ids": [] }],
            "active_branch": null,
            "revision": 1
          },
          "tokens": [],
          "components": []
        }"#;
        let err = ProjectionSession::open_wire(json, 32.0, 32.0).unwrap_err();
        assert!(matches!(err, AdapterError::NoRootNodes));
    }

    const ELLIPSE_FIXTURE: &str = include_str!("../fixtures/m1-09-ellipse.json");
    const ELLIPSE_EXPECTED: &str = include_str!("../fixtures/m1-09-ellipse.expected.json");
    const TEXT_FIXTURE: &str = include_str!("../fixtures/m1-09-text.json");

    #[test]
    fn shape_profile_paints_ellipse_interior_only() {
        let expected: Expected = serde_json::from_str(ELLIPSE_EXPECTED).unwrap();
        let session = ProjectionSession::open_profile(
            ELLIPSE_FIXTURE,
            160.0,
            120.0,
            ProjectionProfile::Shapes,
        )
        .unwrap();
        let scene = session.scene().unwrap();
        assert_eq!(scene.revision, expected.revision);
        for (got, want) in scene.nodes.iter().zip(&expected.nodes) {
            assert_eq!(got.id, want.id);
            assert_eq!(got.kind, want.kind);
            assert_eq!(got.painted, want.painted, "{}", got.id);
            assert!((got.x - want.x).abs() <= 0.5 && (got.y - want.y).abs() <= 0.5);
        }
        assert_eq!(
            scene
                .diagnostics
                .iter()
                .map(|d| (d.code.as_str(), d.node_id.as_deref()))
                .collect::<Vec<_>>(),
            expected
                .diagnostics
                .iter()
                .map(|d| (d.code.as_str(), d.node_id.as_deref()))
                .collect::<Vec<_>>()
        );
        for hit in &expected.hit {
            let got = session.hit_test(hit.x, hit.y).unwrap();
            assert_eq!(
                got.as_ref().map(Id::as_str),
                hit.id.as_deref(),
                "hit {},{}",
                hit.x,
                hit.y
            );
        }
        let rgba = session.rgba().unwrap();
        for sample in &expected.samples {
            let index = ((sample.y * expected.width + sample.x) * 4) as usize;
            assert_eq!(
                &rgba[index..index + 4],
                &sample.rgba,
                "{},{}",
                sample.x,
                sample.y
            );
        }

        let historical = ProjectionSession::open_wire(ELLIPSE_FIXTURE, 160.0, 120.0).unwrap();
        let disk = historical
            .scene()
            .unwrap()
            .nodes
            .iter()
            .find(|node| node.id == "disk")
            .unwrap();
        assert!(!disk.painted);
        assert!(historical.scene().unwrap().diagnostics.iter().any(|d| {
            d.code == "UNSUPPORTED_NODE_KIND" && d.node_id.as_deref() == Some("disk")
        }));
        let rgba = historical.rgba().unwrap();
        let index = ((50 * 160 + 60) * 4) as usize;
        assert_eq!(&rgba[index..index + 4], &[240, 240, 240, 255]);
    }

    #[test]
    fn shape_profile_renders_pinned_text_without_using_the_name() {
        let session =
            ProjectionSession::open_profile(TEXT_FIXTURE, 96.0, 64.0, ProjectionProfile::Shapes)
                .unwrap();
        let scene = session.scene().unwrap();
        let painted = |id: &str| {
            scene
                .nodes
                .iter()
                .find(|node| node.id == id)
                .unwrap()
                .painted
        };
        assert!(!painted("decoy"));
        assert!(painted("letter"));
        assert!(!painted("tracked"));
        assert!(!painted("foreign"));
        let codes = |id: &str| -> Vec<&str> {
            scene
                .diagnostics
                .iter()
                .filter(|d| d.node_id.as_deref() == Some(id))
                .map(|d| d.code.as_str())
                .collect()
        };
        assert_eq!(codes("decoy"), ["MISSING_TEXT_CONTENT"]);
        assert!(codes("tracked").contains(&"UNSUPPORTED_FIELD"));
        assert_eq!(codes("foreign"), ["UNSUPPORTED_FONT"]);
        assert!(codes("letter").is_empty());

        let rgba = session.rgba().unwrap();
        let decoy = ((6 * 96 + 6) * 4) as usize;
        assert_eq!(&rgba[decoy..decoy + 4], &[240, 240, 240, 255]);

        let mut min_x = 96u32;
        let mut min_y = 64u32;
        let mut max_x = 0u32;
        let mut max_y = 0u32;
        let mut ink = 0u32;
        for y in 8..56 {
            for x in 16..64 {
                let index = ((y * 96 + x) * 4) as usize;
                if rgba[index] == 0 && rgba[index + 3] == 255 {
                    ink += 1;
                    min_x = min_x.min(x);
                    min_y = min_y.min(y);
                    max_x = max_x.max(x);
                    max_y = max_y.max(y);
                }
            }
        }
        assert!(ink > 20, "letter O produced {ink} ink pixels");
        let mut hole = 0u32;
        for y in min_y..=max_y {
            for x in min_x..=max_x {
                let index = ((y * 96 + x) * 4) as usize;
                if rgba[index] != 0 {
                    hole += 1;
                }
            }
        }
        assert!(
            hole > 10,
            "glyph bbox {min_x},{min_y}-{max_x},{max_y} has no counter; ink={ink} hole={hole}"
        );

        // Roundtripping a canonical document without unsupported extra keys preserves
        // node.text and renders identically.
        let mut clean_value: Value = serde_json::from_str(TEXT_FIXTURE).unwrap();
        clean_value["manifest"]["pages"][0]["nodes"][3]
            .as_object_mut()
            .unwrap()
            .get_mut("text")
            .unwrap()
            .as_object_mut()
            .unwrap()
            .remove("tracking");
        let clean_json = clean_value.to_string();
        let clean_session =
            ProjectionSession::open_profile(&clean_json, 96.0, 64.0, ProjectionProfile::Shapes)
                .unwrap();
        let doc = from_json(&clean_json).unwrap();
        let canonical_json = lh_core::to_json(&doc).unwrap();
        let roundtrip_session =
            ProjectionSession::open_profile(&canonical_json, 96.0, 64.0, ProjectionProfile::Shapes)
                .unwrap();
        assert_eq!(
            roundtrip_session.rgba().unwrap(),
            clean_session.rgba().unwrap()
        );
        assert_eq!(
            roundtrip_session.scene().unwrap().diagnostics,
            clean_session.scene().unwrap().diagnostics
        );
    }

    #[test]
    fn frame_clipping_inherits_across_groups_and_matches_hit_test() {
        let json = serde_json::json!({
            "manifest": {
                "format_version": 1,
                "document_id": "doc-clip",
                "project_id": "proj-clip",
                "title": "Clip",
                "created_at": "0",
                "updated_at": "0",
                "pages": [{
                    "id": "p1",
                    "name": "P1",
                    "nodes": [
                        {
                            "id": "canvas",
                            "kind": "frame",
                            "name": "Canvas",
                            "parent_id": null,
                            "children": ["outer", "free_group"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 0.0, "y": 0.0, "width": 120.0, "height": 120.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 240, "g": 240, "b": 240, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        },
                        {
                            "id": "outer",
                            "kind": "frame",
                            "name": "Outer",
                            "parent_id": "canvas",
                            "children": ["inner_group"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 10.0, "y": 10.0, "width": 40.0, "height": 40.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": "none",
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        },
                        {
                            "id": "inner_group",
                            "kind": "group",
                            "name": "InnerGroup",
                            "parent_id": "outer",
                            "children": ["clipped_rect"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 0.0, "y": 0.0, "width": 10.0, "height": 10.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": "none",
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        },
                        {
                            "id": "clipped_rect",
                            "kind": "rect",
                            "name": "ClippedRect",
                            "parent_id": "inner_group",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 20.0, "y": 20.0, "width": 40.0, "height": 40.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 210, "g": 50, "b": 50, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        },
                        {
                            "id": "free_group",
                            "kind": "group",
                            "name": "FreeGroup",
                            "parent_id": "canvas",
                            "children": ["unclipped_child"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 70.0, "y": 10.0, "width": 10.0, "height": 10.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": "none",
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        },
                        {
                            "id": "unclipped_child",
                            "kind": "rect",
                            "name": "UnclippedChild",
                            "parent_id": "free_group",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 0.0, "y": 0.0, "width": 30.0, "height": 30.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 20, "g": 120, "b": 60, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        }
                    ],
                    "ordered_root_ids": ["canvas"]
                }],
                "active_branch": null,
                "revision": 1
            },
            "tokens": [],
            "components": []
        })
        .to_string();

        let session =
            ProjectionSession::open_profile(&json, 120.0, 120.0, ProjectionProfile::Shapes)
                .unwrap();
        let rgba = session.rgba().unwrap();
        // Inside outer [10,50) x [10,50) AND clipped_rect [30,70) x [30,70) -> (40,40) is red
        let inside = ((40 * 120 + 40) * 4) as usize;
        assert_eq!(&rgba[inside..inside + 4], &[210, 50, 50, 255]);
        assert_eq!(
            session
                .hit_test(40.0, 40.0)
                .unwrap()
                .as_ref()
                .map(Id::as_str),
            Some("clipped_rect")
        );
        // Outside outer frame at (55, 55) -> canvas background and hitTest returns canvas
        let outside = ((55 * 120 + 55) * 4) as usize;
        assert_eq!(&rgba[outside..outside + 4], &[240, 240, 240, 255]);
        assert_eq!(
            session
                .hit_test(55.0, 55.0)
                .unwrap()
                .as_ref()
                .map(Id::as_str),
            Some("canvas")
        );
        // Group does NOT clip its own children: unclipped_child (70..100, 10..40) extends past 10x10 group
        let group_child = ((30 * 120 + 90) * 4) as usize;
        assert_eq!(&rgba[group_child..group_child + 4], &[20, 120, 60, 255]);
        assert_eq!(
            session
                .hit_test(90.0, 30.0)
                .unwrap()
                .as_ref()
                .map(Id::as_str),
            Some("unclipped_child")
        );
    }

    #[test]
    fn shape_profile_reports_fallback_and_missing_glyph_diagnostics() {
        let json = serde_json::json!({
            "manifest": {
                "format_version": 1,
                "document_id": "doc-diag",
                "project_id": "proj-diag",
                "title": "Diag",
                "created_at": "0",
                "updated_at": "0",
                "pages": [{
                    "id": "p1",
                    "name": "P1",
                    "nodes": [
                        {
                            "id": "canvas",
                            "kind": "frame",
                            "name": "Canvas",
                            "parent_id": null,
                            "children": ["heb", "arb", "missing"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 0.0, "y": 0.0, "width": 200.0, "height": 120.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 255, "g": 255, "b": 255, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        },
                        {
                            "id": "heb",
                            "kind": "text",
                            "name": "heb",
                            "parent_id": "canvas",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 10.0, "y": 10.0, "width": 100.0, "height": 30.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 0, "g": 0, "b": 0, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null,
                            "text": { "characters": "שלום", "font_size": 20.0, "font_id": "inter-regular-4.0" }
                        },
                        {
                            "id": "arb",
                            "kind": "text",
                            "name": "arb",
                            "parent_id": "canvas",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 10.0, "y": 45.0, "width": 120.0, "height": 30.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 0, "g": 0, "b": 0, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null,
                            "text": { "characters": "مرحبا", "font_size": 20.0, "font_id": "inter-regular-4.0" }
                        },
                        {
                            "id": "missing",
                            "kind": "text",
                            "name": "missing",
                            "parent_id": "canvas",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 10.0, "y": 80.0, "width": 120.0, "height": 30.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 0, "g": 0, "b": 0, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null,
                            "text": { "characters": "Hi \u{2603}", "font_size": 18.0, "font_id": "inter-regular-4.0" }
                        }
                    ],
                    "ordered_root_ids": ["canvas"]
                }],
                "active_branch": null,
                "revision": 1
            },
            "tokens": [],
            "components": []
        })
        .to_string();

        let session =
            ProjectionSession::open_profile(&json, 200.0, 120.0, ProjectionProfile::Shapes)
                .unwrap();
        let scene = session.scene().unwrap();
        assert!(scene.nodes.iter().all(|n| n.painted));
        assert!(scene.diagnostics.iter().any(|d| {
            d.code == "FONT_FALLBACK"
                && d.node_id.as_deref() == Some("heb")
                && d.message.contains("noto-sans-hebrew-3.001")
        }));
        assert!(scene.diagnostics.iter().any(|d| {
            d.code == "FONT_FALLBACK"
                && d.node_id.as_deref() == Some("arb")
                && d.message.contains("amiri-regular-1.001")
        }));
        assert!(scene.diagnostics.iter().any(|d| {
            d.code == "MISSING_GLYPH"
                && d.node_id.as_deref() == Some("missing")
                && d.message.contains("U+2603")
        }));
        assert!(
            !scene
                .diagnostics
                .iter()
                .any(|d| d.code == "MISSING_GLYPH" && d.node_id.as_deref() != Some("missing"))
        );
    }

    #[test]
    fn shape_profile_resolves_bound_tokens_for_active_artwork_theme() {
        let mut doc = serde_json::json!({
            "manifest": {
                "format_version": 1,
                "document_id": "doc-tok",
                "project_id": "proj-tok",
                "title": "Token Render",
                "created_at": "0",
                "updated_at": "0",
                "artwork_theme": "light",
                "pages": [{
                    "id": "page-1",
                    "name": "Page 1",
                    "nodes": [
                        {
                            "id": "card",
                            "kind": "frame",
                            "name": "Card",
                            "parent_id": null,
                            "children": ["label"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 0.0, "y": 0.0, "width": 120.0, "height": 80.0, "rotation": 0.0 },
                            "layout": { "column": { "gap": 4.0, "padding": { "top": 4.0, "right": 4.0, "bottom": 4.0, "left": 4.0 }, "align": "start" } },
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 250, "g": 250, "b": 250, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null,
                            "token_bindings": {
                                "fill": "tok-surface",
                                "gap": "tok-gap",
                                "radius": "tok-rad"
                            }
                        },
                        {
                            "id": "label",
                            "kind": "text",
                            "name": "Label",
                            "parent_id": "card",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 4.0, "y": 4.0, "width": 100.0, "height": 30.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 10, "g": 10, "b": 10, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null,
                            "text": { "characters": "Hi", "font_size": 12.0, "font_id": "inter-regular-4.0" },
                            "token_bindings": {
                                "typography": "tok-type"
                            }
                        }
                    ],
                    "ordered_root_ids": ["card"]
                }],
                "active_branch": null,
                "revision": 1
            },
            "tokens": [
                {
                    "id": "tok-surface",
                    "name": "surface.bg",
                    "kind": "color",
                    "value": { "r": 240, "g": 240, "b": 245, "a": 255 },
                    "alias": null,
                    "modes": {
                        "light": { "r": 240, "g": 240, "b": 245, "a": 255 },
                        "dark": { "r": 24, "g": 27, "b": 37, "a": 255 }
                    }
                },
                {
                    "id": "tok-gap",
                    "name": "space.gap",
                    "kind": "spacing",
                    "value": 16,
                    "alias": null
                },
                {
                    "id": "tok-rad",
                    "name": "radius.card",
                    "kind": "radius",
                    "value": 8,
                    "alias": null
                },
                {
                    "id": "tok-type",
                    "name": "type.title",
                    "kind": "typography",
                    "value": { "font_family": "Inter", "font_size": 20, "line_height": 28, "font_weight": 600 },
                    "alias": null
                }
            ],
            "components": []
        });

        let light_session = ProjectionSession::open_profile(
            &doc.to_string(),
            120.0,
            80.0,
            ProjectionProfile::Shapes,
        )
        .unwrap();
        let light_rgba = light_session.rgba().unwrap();
        // Corner pixel (1, 1) gets light surface color (240, 240, 245, 255)
        let idx = (120 + 1) * 4;
        assert_eq!(&light_rgba[idx..idx + 4], &[240, 240, 245, 255]);
        assert!(
            light_session
                .scene()
                .unwrap()
                .diagnostics
                .iter()
                .any(|d| d.code == "UNSUPPORTED_CORNER_RADIUS"
                    && d.node_id.as_deref() == Some("card"))
        );

        doc["manifest"]["artwork_theme"] = serde_json::json!("dark");
        let dark_session = ProjectionSession::open_profile(
            &doc.to_string(),
            120.0,
            80.0,
            ProjectionProfile::Shapes,
        )
        .unwrap();
        let dark_rgba = dark_session.rgba().unwrap();
        assert_eq!(&dark_rgba[idx..idx + 4], &[24, 27, 37, 255]);
    }

    #[test]
    fn shape_profile_projects_component_instances_variants_overrides_and_hit_testing() {
        let mut doc = serde_json::json!({
            "manifest": {
                "format_version": 1,
                "document_id": "doc-inst-render",
                "project_id": "proj-inst-render",
                "title": "Instance Render",
                "created_at": "0",
                "updated_at": "0",
                "artwork_theme": "light",
                "pages": [{
                    "id": "page-1",
                    "name": "Page 1",
                    "nodes": [
                        {
                            "id": "inst-primary",
                            "kind": "instance",
                            "name": "Primary Button",
                            "parent_id": null,
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 10.0, "y": 10.0, "width": 100.0, "height": 40.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": "none",
                            "asset_ref": null,
                            "component_ref": "comp-btn",
                            "overrides": {},
                            "semantic_role": null,
                            "variant": { "tone": "primary" }
                        },
                        {
                            "id": "inst-override",
                            "kind": "instance",
                            "name": "Overridden Button",
                            "parent_id": null,
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 10.0, "y": 60.0, "width": 100.0, "height": 40.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": "none",
                            "asset_ref": null,
                            "component_ref": "comp-btn",
                            "overrides": {
                                "paint": { "solid": { "r": 220, "g": 38, "b": 38, "a": 255 } }
                            },
                            "semantic_role": null,
                            "variant": { "tone": "secondary" }
                        }
                    ],
                    "ordered_root_ids": ["inst-primary", "inst-override"]
                }],
                "active_branch": null,
                "revision": 1
            },
            "tokens": [
                {
                    "id": "tok-btn",
                    "name": "btn.bg",
                    "kind": "color",
                    "value": { "r": 88, "g": 73, "b": 213, "a": 255 },
                    "alias": null,
                    "modes": {
                        "light": { "r": 88, "g": 73, "b": 213, "a": 255 },
                        "dark": { "r": 30, "g": 41, "b": 59, "a": 255 }
                    }
                }
            ],
            "components": [
                {
                    "id": "comp-btn",
                    "name": "Button",
                    "group": "Actions",
                    "root_node_id": "btn-root",
                    "nodes": [
                        {
                            "id": "btn-root",
                            "kind": "frame",
                            "name": "Button Root",
                            "parent_id": null,
                            "children": ["btn-dot"],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 0.0, "y": 0.0, "width": 100.0, "height": 40.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 88, "g": 73, "b": 213, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null,
                            "token_bindings": { "fill": "tok-btn" }
                        },
                        {
                            "id": "btn-dot",
                            "kind": "rect",
                            "name": "Dot",
                            "parent_id": "btn-root",
                            "children": [],
                            "visible": true,
                            "locked": false,
                            "geometry": { "x": 4.0, "y": 4.0, "width": 8.0, "height": 8.0, "rotation": 0.0 },
                            "layout": "none",
                            "size_mode": ["fixed", "fixed"],
                            "min": [0.0, 0.0],
                            "max": [10000.0, 10000.0],
                            "paint": { "solid": { "r": 255, "g": 255, "b": 255, "a": 255 } },
                            "asset_ref": null,
                            "component_ref": null,
                            "overrides": {},
                            "semantic_role": null
                        }
                    ],
                    "overrides_whitelist": ["paint"],
                    "variant_axes": [
                        { "name": "tone", "values": ["primary", "secondary"], "default_value": "primary" }
                    ],
                    "variants": [
                        { "combination": { "tone": "primary" }, "properties": {} },
                        {
                            "combination": { "tone": "secondary" },
                            "properties": { "paint": { "solid": { "r": 100, "g": 116, "b": 139, "a": 255 } } }
                        }
                    ]
                }
            ]
        });

        let session = ProjectionSession::open_profile(
            &doc.to_string(),
            160.0,
            120.0,
            ProjectionProfile::Shapes,
        )
        .unwrap();
        let scene = session.scene().unwrap();
        assert!(scene.diagnostics.is_empty(), "{:?}", scene.diagnostics);
        assert_eq!(
            session
                .hit_test(50.0, 25.0)
                .unwrap()
                .as_ref()
                .map(Id::as_str),
            Some("inst-primary")
        );
        assert_eq!(
            session
                .hit_test(50.0, 75.0)
                .unwrap()
                .as_ref()
                .map(Id::as_str),
            Some("inst-override")
        );

        let rgba = session.rgba().unwrap();
        // Pixel (50, 25) inside inst-primary gets light token (88, 73, 213, 255)
        let p_idx = (25 * 160 + 50) * 4;
        assert_eq!(&rgba[p_idx..p_idx + 4], &[88, 73, 213, 255]);
        // Pixel (50, 75) inside inst-override keeps overridden paint (220, 38, 38, 255)
        let o_idx = (75 * 160 + 50) * 4;
        assert_eq!(&rgba[o_idx..o_idx + 4], &[220, 38, 38, 255]);

        // Switching to dark artwork theme updates inst-primary while inst-override stays red
        doc["manifest"]["artwork_theme"] = serde_json::json!("dark");
        let dark_session = ProjectionSession::open_profile(
            &doc.to_string(),
            160.0,
            120.0,
            ProjectionProfile::Shapes,
        )
        .unwrap();
        let dark_rgba = dark_session.rgba().unwrap();
        assert_eq!(&dark_rgba[p_idx..p_idx + 4], &[30, 41, 59, 255]);
        assert_eq!(&dark_rgba[o_idx..o_idx + 4], &[220, 38, 38, 255]);
    }

    #[test]
    fn projection_supports_wrap_and_grid_across_four_widths_with_tokens_and_hittest() {
        let rect_json = |id: &str, parent: &str, w: f32, h: f32, r: u8, g: u8, b: u8| {
            serde_json::json!({
                "id": id,
                "kind": "rect",
                "name": id,
                "parent_id": parent,
                "children": [],
                "visible": true,
                "locked": false,
                "geometry": { "x": 0.0, "y": 0.0, "width": w, "height": h, "rotation": 0.0 },
                "layout": "none",
                "size_mode": ["fixed", "fixed"],
                "min": [0.0, 0.0],
                "max": [10000.0, 10000.0],
                "paint": { "solid": { "r": r, "g": g, "b": b, "a": 255 } },
                "asset_ref": null,
                "component_ref": null,
                "overrides": {},
                "semantic_role": null
            })
        };
        let nodes = vec![
            serde_json::json!({
                "id": "root",
                "kind": "frame",
                "name": "Root",
                "parent_id": null,
                "children": ["wrap-box", "grid-box"],
                "visible": true,
                "locked": false,
                "geometry": { "x": 0.0, "y": 0.0, "width": 320.0, "height": 400.0, "rotation": 0.0 },
                "layout": { "column": { "gap": 12.0, "padding": { "top": 0.0, "right": 0.0, "bottom": 0.0, "left": 0.0 }, "align": "start" } },
                "size_mode": ["fill", "hug"],
                "min": [0.0, 0.0],
                "max": [10000.0, 10000.0],
                "paint": { "solid": { "r": 255, "g": 255, "b": 255, "a": 255 } },
                "asset_ref": null,
                "component_ref": null,
                "overrides": {},
                "semantic_role": null
            }),
            serde_json::json!({
                "id": "wrap-box",
                "kind": "frame",
                "name": "WrapBox",
                "parent_id": "root",
                "children": ["w1", "w2", "w3"],
                "visible": true,
                "locked": false,
                "geometry": { "x": 0.0, "y": 0.0, "width": 320.0, "height": 40.0, "rotation": 0.0 },
                "layout": { "wrap": { "gap": 4.0, "row_gap": 10.0, "padding": { "top": 0.0, "right": 0.0, "bottom": 0.0, "left": 0.0 }, "align": "start" } },
                "size_mode": ["fill", "hug"],
                "min": [0.0, 0.0],
                "max": [10000.0, 10000.0],
                "paint": { "solid": { "r": 240, "g": 240, "b": 245, "a": 255 } },
                "asset_ref": null,
                "component_ref": null,
                "overrides": {},
                "semantic_role": null,
                "token_bindings": { "gap": "tok-gap" }
            }),
            rect_json("w1", "wrap-box", 180.0, 20.0, 37, 99, 235),
            rect_json("w2", "wrap-box", 180.0, 20.0, 16, 185, 129),
            rect_json("w3", "wrap-box", 180.0, 20.0, 245, 158, 11),
            serde_json::json!({
                "id": "grid-box",
                "kind": "frame",
                "name": "GridBox",
                "parent_id": "root",
                "children": ["g1", "g2", "g3"],
                "visible": true,
                "locked": false,
                "geometry": { "x": 0.0, "y": 0.0, "width": 320.0, "height": 80.0, "rotation": 0.0 },
                "layout": { "grid": { "columns": 2, "gap": 16.0, "row_gap": 8.0, "padding": { "top": 0.0, "right": 0.0, "bottom": 0.0, "left": 0.0 }, "align": "justify" } },
                "size_mode": ["fill", "hug"],
                "min": [0.0, 0.0],
                "max": [10000.0, 10000.0],
                "paint": { "solid": { "r": 235, "g": 240, "b": 250, "a": 255 } },
                "asset_ref": null,
                "component_ref": null,
                "overrides": {},
                "semantic_role": null
            }),
            rect_json("g1", "grid-box", 40.0, 24.0, 99, 102, 241),
            rect_json("g2", "grid-box", 40.0, 24.0, 236, 72, 153),
            rect_json("g3", "grid-box", 40.0, 24.0, 20, 184, 166),
        ];
        let doc = serde_json::json!({
            "manifest": {
                "format_version": 1,
                "document_id": "wrap-grid-doc",
                "project_id": "wrap-grid-proj",
                "title": "Wrap Grid Projection",
                "created_at": "2026-12-18T00:00:00Z",
                "updated_at": "2026-12-18T00:00:00Z",
                "active_branch": null,
                "revision": 1,
                "pages": [
                    {
                        "id": "p1",
                        "name": "Main",
                        "ordered_root_ids": ["root"],
                        "nodes": nodes
                    }
                ]
            },
            "tokens": [
                {
                    "id": "tok-gap",
                    "name": "Wrap Gap",
                    "kind": "spacing",
                    "value": 20.0,
                    "alias": null
                }
            ],
            "components": []
        });

        let json_str = doc.to_string();
        let mut rect_doc_val = doc.clone();
        rect_doc_val["tokens"] = serde_json::json!([]);
        rect_doc_val["manifest"]["pages"][0]["nodes"][1]
            .as_object_mut()
            .unwrap()
            .remove("token_bindings");
        let parsed_rect_doc = from_json(&rect_doc_val.to_string()).unwrap();
        let rect_session = ProjectionSession::open(&parsed_rect_doc, 390.0, 400.0).unwrap();
        let rect_scene = rect_session.scene().unwrap();
        assert!(
            rect_scene.diagnostics.is_empty(),
            "rect diagnostics: {:?}",
            rect_scene.diagnostics
        );
        assert!(rect_scene.nodes.iter().all(|n| n.painted));

        let mut wrap_heights = Vec::new();
        for width in [320.0_f32, 390.0, 768.0, 1440.0] {
            let session =
                ProjectionSession::open_profile(&json_str, width, 400.0, ProjectionProfile::Shapes)
                    .unwrap();
            let scene = session.scene().unwrap();
            assert!(scene.diagnostics.is_empty(), "{:?}", scene.diagnostics);
            assert!(scene.nodes.iter().all(|n| n.painted));
            let wrap_node = scene.nodes.iter().find(|n| n.id == "wrap-box").unwrap();
            wrap_heights.push(wrap_node.height.round() as i32);

            let g2 = scene.nodes.iter().find(|n| n.id == "g2").unwrap();
            let expected_track = (width - 16.0) / 2.0;
            assert!((g2.width - expected_track).abs() < 0.01);
            assert_eq!(
                session
                    .hit_test(g2.x + 10.0, g2.y + 10.0)
                    .unwrap()
                    .as_ref()
                    .map(Id::as_str),
                Some("g2")
            );
        }
        // tok-gap resolves to 20px: at 320 (3 lines = 80), at 390 (180+20+180=380 <= 390 -> 2 lines = 50), at 768 & 1440 (1 line = 20)
        assert_eq!(wrap_heights, vec![80, 50, 20, 20]);
    }

    #[test]
    fn pf09_session_patch_reuses_text_cache_and_load_font_invalidates() {
        let mut fixture_val: Value = serde_json::from_str(TEXT_FIXTURE).unwrap();
        let nodes = fixture_val["manifest"]["pages"][0]["nodes"]
            .as_array_mut()
            .unwrap();
        for node in nodes.iter_mut() {
            if node["id"] == "letter" {
                node["size_mode"] = serde_json::json!(["hug", "hug"]);
            }
        }
        let mut session = ProjectionSession::open_frame(
            &fixture_val.to_string(),
            96.0,
            64.0,
            ProjectionProfile::Shapes,
            true,
        )
        .unwrap();
        let rev = session.scene().unwrap().revision;
        let initial_stats = session.text_cache_stats();
        assert_eq!(initial_stats.shape_misses, 1);
        assert!(initial_stats.measure_misses >= 1);

        // Patching an unrelated rect node reuses the cached text measure + shaping entry.
        session
            .patch(
                rev,
                rev + 1,
                96.0,
                64.0,
                ProjectionProfile::Shapes,
                &[NodeChange {
                    id: "decoy".to_string(),
                    fields: serde_json::json!({ "visible": false })
                        .as_object()
                        .unwrap()
                        .clone(),
                }],
            )
            .unwrap();
        let after_patch = session.text_cache_stats();
        assert!(after_patch.measure_hits >= 1);
        assert!(after_patch.shape_hits >= 1);

        let before_rgba = session.rgba().unwrap().to_vec();
        let misses_before_reload = after_patch.measure_misses;
        // Loading a new font face for PINNED_FONT_ID invalidates cached text metrics/contours.
        session.load_font(
            lh_text::PINNED_FONT_ID,
            lh_text::pinned_arabic_font_face(),
            lh_text::PINNED_ARABIC_FONT_BYTES.to_vec(),
        );
        session
            .patch(
                rev + 1,
                rev + 2,
                96.0,
                64.0,
                ProjectionProfile::Shapes,
                &[NodeChange {
                    id: "decoy".to_string(),
                    fields: serde_json::json!({ "visible": true })
                        .as_object()
                        .unwrap()
                        .clone(),
                }],
            )
            .unwrap();
        let after_font_load = session.text_cache_stats();
        assert!(after_font_load.invalidations >= 2);
        assert!(after_font_load.measure_misses > misses_before_reload);
        assert!(after_font_load.shape_misses >= 2);
        assert_ne!(session.rgba().unwrap(), before_rgba.as_slice());
    }

    #[test]
    fn pf10_session_exposes_geometry_cache_and_clip_inheritance_preserves_paths() {
        let mut session = ProjectionSession::open_frame(
            TEXT_FIXTURE,
            96.0,
            64.0,
            ProjectionProfile::Shapes,
            true,
        )
        .unwrap();
        let initial = session.geometry_cache_stats();
        assert_eq!(
            initial.max_entries,
            lh_render::DEFAULT_GEOMETRY_CACHE_CAPACITY
        );

        let shape = LocalVectorShape::with_flatten_steps(
            vec![
                lh_render::PathCommand::MoveTo { x: 0.0, y: 0.0 },
                lh_render::PathCommand::LineTo { x: 20.0, y: 0.0 },
                lh_render::PathCommand::LineTo { x: 20.0, y: 20.0 },
                lh_render::PathCommand::Close,
            ],
            4,
        );
        let item = DisplayItem::Path {
            id: Id::parse("vec").unwrap(),
            rect: shape.local_bounds(),
            shape: shape.clone(),
            paint: Paint::Solid {
                r: 10,
                g: 20,
                b: 30,
                a: 255,
            },
            transform: Transform::translate(5.0, 5.0),
            clip: None,
        };
        let clipped = with_inherited_clip(
            &item,
            Some(Geometry {
                x: 2.0,
                y: 2.0,
                width: 30.0,
                height: 30.0,
                rotation: 0.0,
            }),
        );
        match clipped {
            DisplayItem::Path { clip, .. } => assert!(clip.is_some()),
            _ => panic!("expected Path item"),
        }

        session.dispose();
        assert_eq!(session.geometry_cache_stats().entries, 0);
    }
}
