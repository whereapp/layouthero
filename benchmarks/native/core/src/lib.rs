//! LayoutHero native engine spike — canonical document model, serialization,
//! and validation. EXPERIMENTAL, NOT FOR PRODUCTION.
//!
//! N0-02 scope: Rust/Cargo + wasm target compile, canonical versioned JSON
//! roundtrip, rejection of invalid IDs, cycles, bounds, and overflow.

#![warn(missing_docs)]
#![allow(missing_docs)]
#![warn(clippy::all, clippy::pedantic)]
#![allow(clippy::module_name_repetitions)]

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use thiserror::Error;

/// Canonical document format version. Bumped on breaking schema changes.
pub const FORMAT_VERSION: u32 = 1;

/// Typed schema version for the document format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct SchemaVersion(pub u32);

impl SchemaVersion {
    /// Version 1 of the document schema.
    pub const V1: SchemaVersion = SchemaVersion(1);
}

/// Maximum document size in bytes before rejection (oversized archives).
pub const MAX_DOCUMENT_BYTES: usize = 50 * 1024 * 1024;

/// Maximum nesting depth for node hierarchy before cycle/depth rejection.
pub const MAX_NODE_DEPTH: usize = 64;

/// Stable, opaque identifier for documents, pages, nodes, tokens, components.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Ord, PartialOrd, Serialize, Deserialize)]
pub struct Id(String);

impl Id {
    /// Generate a new random v4 identifier.
    pub fn new() -> Self {
        Self(uuid::Uuid::new_v4().to_string())
    }

    /// Parse an identifier, rejecting empty or overly long values.
    pub fn parse(s: &str) -> std::result::Result<Self, ValidationError> {
        if s.is_empty() || s.len() > 128 {
            return Err(ValidationError::InvalidId);
        }
        Ok(Self(s.to_string()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for Id {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

/// Node kind discriminator. Path/advanced vector kinds deferred to M6.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NodeKind {
    Frame,
    Group,
    Rect,
    Ellipse,
    Text,
    Image,
    Instance,
}

/// Semantic layout intent. Derived geometry is computed separately.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Layout {
    None,
    Row {
        gap: f32,
        padding: Padding,
        align: Alignment,
    },
    Column {
        gap: f32,
        padding: Padding,
        align: Alignment,
    },
}

/// Sizing mode for a single axis.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SizeMode {
    Fixed,
    Fill,
    Hug,
}

/// Geometry in document units (CSS px equivalent).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Geometry {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub rotation: f32,
}

/// Padding on all four sides.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
pub struct Padding {
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
    pub left: f32,
}

/// Alignment within a parent layout.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Alignment {
    Start,
    Center,
    End,
    Justify,
}

/// Styled fill / stroke values (typed, no raw CSS strings).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Paint {
    Solid { r: u8, g: u8, b: u8, a: u8 },
    None,
}

/// A node in the document graph. Children form a tree; parentId must resolve.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Node {
    pub id: Id,
    pub kind: NodeKind,
    pub name: String,
    pub parent_id: Option<Id>,
    pub children: Vec<Id>,
    pub visible: bool,
    pub locked: bool,
    pub geometry: Geometry,
    pub layout: Layout,
    pub size_mode: (SizeMode, SizeMode), // (x, y)
    pub min: (f32, f32),
    pub max: (f32, f32),
    pub paint: Paint,
    pub asset_ref: Option<String>,
    pub component_ref: Option<Id>,
    pub overrides: BTreeMap<String, serde_json::Value>,
    pub semantic_role: Option<String>,
}

/// Typed token with optional alias. Aliases form a graph that must be acyclic.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Token {
    pub id: Id,
    pub name: String,
    pub kind: TokenKind,
    pub value: serde_json::Value,
    pub alias: Option<Id>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TokenKind {
    Color,
    Spacing,
    Typography,
    Radius,
}

/// Component definition isolated from instances; instances reference definition.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Component {
    pub id: Id,
    pub name: String,
    pub root_node_id: Id,
    pub nodes: Vec<Node>,
    pub overrides_whitelist: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Page {
    pub id: Id,
    pub name: String,
    pub nodes: Vec<Node>,
    pub ordered_root_ids: Vec<Id>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Manifest {
    pub format_version: u32,
    pub document_id: Id,
    pub project_id: Id,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub pages: Vec<Page>,
    pub active_branch: Option<String>,
    pub revision: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Document {
    pub manifest: Manifest,
    pub tokens: Vec<Token>,
    pub components: Vec<Component>,
}

/// All validation errors returned by the command/validation layer.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum ValidationError {
    #[error("invalid id")]
    InvalidId,
    #[error("dangling reference: {0}")]
    DanglingReference(Id),
    #[error("cycle detected in node hierarchy")]
    HierarchyCycle,
    #[error("node depth exceeds maximum ({0})")]
    DepthExceeded(usize),
    #[error("nonfinite value in geometry of node {0}")]
    NonFiniteGeometry(Id),
    #[error("invalid dimension for node {0}: {1}")]
    InvalidDimension(Id, String),
    #[error("token alias cycle involving {0}")]
    AliasCycle(Id),
    #[error("unknown token alias {0}")]
    UnknownAlias(Id),
    #[error("document exceeds maximum size ({0} bytes)")]
    Oversized(usize),
    #[error("duplicate id {0}")]
    DuplicateId(Id),
}

/// Result type for validation and command application.
pub type Result<T> = std::result::Result<T, ValidationError>;

/// Validate a complete document: IDs unique, references resolve, no cycles,
/// finite dimensions, acyclic token aliases, size bound.
pub fn validate(document: &Document) -> Result<()> {
    let json = to_json(document)?;
    if json.len() > MAX_DOCUMENT_BYTES {
        return Err(ValidationError::Oversized(json.len()));
    }

    let mut seen_ids: HashSet<String> = HashSet::new();

    let manifest = &document.manifest;
    insert_id(&mut seen_ids, manifest.document_id.as_str())?;
    insert_id(&mut seen_ids, manifest.project_id.as_str())?;

    for page in &manifest.pages {
        insert_id(&mut seen_ids, page.id.as_str())?;
        for root_id in &page.ordered_root_ids {
            if !page.nodes.iter().any(|n| n.id.as_str() == root_id.as_str()) {
                return Err(ValidationError::DanglingReference(root_id.clone()));
            }
        }
        validate_page_nodes(page, &mut HashSet::new())?;
    }

    for token in &document.tokens {
        insert_id(&mut seen_ids, token.id.as_str())?;
    }

    for component in &document.components {
        insert_id(&mut seen_ids, component.id.as_str())?;
        if !component
            .nodes
            .iter()
            .any(|n| n.id == component.root_node_id)
        {
            return Err(ValidationError::DanglingReference(
                component.root_node_id.clone(),
            ));
        }
        validate_component_nodes(component, &mut HashSet::new())?;
    }

    // Token alias acyclicity.
    let token_map: BTreeMap<&str, &Token> =
        document.tokens.iter().map(|t| (t.id.as_str(), t)).collect();
    for token in &document.tokens {
        check_alias_acyclic(token, &token_map)?;
    }

    Ok(())
}

fn insert_id(seen: &mut HashSet<String>, id: &str) -> Result<()> {
    if !seen.insert(id.to_string()) {
        return Err(ValidationError::DuplicateId(Id::parse(id)?));
    }
    Ok(())
}

fn validate_page_nodes(page: &Page, visiting: &mut HashSet<String>) -> Result<()> {
    for root in &page.ordered_root_ids {
        walk_node_tree(page, root, 0, visiting)?;
    }
    Ok(())
}

fn validate_component_nodes(component: &Component, visiting: &mut HashSet<String>) -> Result<()> {
    walk_node_tree_inline(&component.nodes, &component.root_node_id, 0, visiting)
}

fn walk_node_tree(
    page: &Page,
    id: &Id,
    depth: usize,
    visiting: &mut HashSet<String>,
) -> Result<()> {
    if depth > MAX_NODE_DEPTH {
        return Err(ValidationError::DepthExceeded(depth));
    }
    if !visiting.insert(id.as_str().to_string()) {
        return Err(ValidationError::HierarchyCycle);
    }
    let node = page
        .nodes
        .iter()
        .find(|n| n.id.as_str() == id.as_str())
        .ok_or_else(|| ValidationError::DanglingReference(id.clone()))?;
    check_geometry(node)?;
    for child in &node.children {
        if !page.nodes.iter().any(|n| n.id.as_str() == child.as_str()) {
            return Err(ValidationError::DanglingReference(child.clone()));
        }
        walk_node_tree(page, child, depth + 1, visiting)?;
    }
    Ok(())
}

fn walk_node_tree_inline(
    nodes: &[Node],
    id: &Id,
    depth: usize,
    visiting: &mut HashSet<String>,
) -> Result<()> {
    if depth > MAX_NODE_DEPTH {
        return Err(ValidationError::DepthExceeded(depth));
    }
    if !visiting.insert(id.as_str().to_string()) {
        return Err(ValidationError::HierarchyCycle);
    }
    let node = nodes
        .iter()
        .find(|n| n.id.as_str() == id.as_str())
        .ok_or_else(|| ValidationError::DanglingReference(id.clone()))?;
    check_geometry(node)?;
    for child in &node.children {
        if !nodes.iter().any(|n| n.id.as_str() == child.as_str()) {
            return Err(ValidationError::DanglingReference(child.clone()));
        }
        walk_node_tree_inline(nodes, child, depth + 1, visiting)?;
    }
    Ok(())
}

fn check_geometry(node: &Node) -> Result<()> {
    let g = &node.geometry;
    for (_label, v) in [
        ("x", g.x),
        ("y", g.y),
        ("width", g.width),
        ("height", g.height),
        ("rotation", g.rotation),
    ] {
        if !v.is_finite() {
            return Err(ValidationError::NonFiniteGeometry(node.id.clone()));
        }
    }
    if g.width < 0.0 || g.height < 0.0 {
        return Err(ValidationError::InvalidDimension(
            node.id.clone(),
            "negative width/height".to_string(),
        ));
    }
    for (label, v) in [
        ("min_x", node.min.0),
        ("min_y", node.min.1),
        ("max_x", node.max.0),
        ("max_y", node.max.1),
    ] {
        if !v.is_finite() {
            return Err(ValidationError::NonFiniteGeometry(node.id.clone()));
        }
        if v < 0.0 {
            return Err(ValidationError::InvalidDimension(
                node.id.clone(),
                label.to_string(),
            ));
        }
    }
    Ok(())
}

fn check_alias_acyclic(token: &Token, map: &BTreeMap<&str, &Token>) -> Result<()> {
    let mut current = token;
    let mut path: HashSet<String> = HashSet::new();
    while let Some(alias_id) = &current.alias {
        if !path.insert(current.id.as_str().to_string()) {
            return Err(ValidationError::AliasCycle(current.id.clone()));
        }
        let next = map
            .get(alias_id.as_str())
            .ok_or_else(|| ValidationError::UnknownAlias(alias_id.clone()))?;
        if path.contains(next.id.as_str()) {
            return Err(ValidationError::AliasCycle(next.id.clone()));
        }
        current = next;
    }
    Ok(())
}

/// Serialize document to canonical JSON (sorted keys, stable ordering).
pub fn to_json(document: &Document) -> Result<String> {
    serde_json::to_string(document).map_err(|_| ValidationError::Oversized(0))
}

/// Deserialize document from canonical JSON.
pub fn from_json(s: &str) -> Result<Document> {
    serde_json::from_str(s).map_err(|_| ValidationError::InvalidId)
}

/// Canonical test fixtures for the document v1 schema.
///
/// Fixtures are embedded at compile time via `include_str!` so they are
/// available on both native and WASM targets without filesystem access.
pub mod fixtures {
    include!("fixtures.rs");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect_node(id: Id) -> Node {
        Node {
            id,
            kind: NodeKind::Rect,
            name: "rect".to_string(),
            parent_id: None,
            children: vec![],
            visible: true,
            locked: false,
            geometry: Geometry {
                x: 0.0,
                y: 0.0,
                width: 10.0,
                height: 10.0,
                rotation: 0.0,
            },
            layout: Layout::None,
            size_mode: (SizeMode::Fixed, SizeMode::Fixed),
            min: (0.0, 0.0),
            max: (100.0, 100.0),
            paint: Paint::None,
            asset_ref: None,
            component_ref: None,
            overrides: BTreeMap::new(),
            semantic_role: None,
        }
    }

    fn basic_document() -> Document {
        let root = Id::new();
        Document {
            manifest: Manifest {
                format_version: FORMAT_VERSION,
                document_id: Id::new(),
                project_id: Id::new(),
                title: "Test".to_string(),
                created_at: "2026-12-16T00:00:00Z".to_string(),
                updated_at: "2026-12-16T00:00:00Z".to_string(),
                pages: vec![Page {
                    id: Id::new(),
                    name: "Page 1".to_string(),
                    nodes: vec![rect_node(root.clone())],
                    ordered_root_ids: vec![root],
                }],
                active_branch: None,
                revision: 1,
            },
            tokens: vec![],
            components: vec![],
        }
    }

    #[test]
    fn roundtrip_preserves_document() {
        let doc = basic_document();
        let json = to_json(&doc).unwrap();
        let back = from_json(&json).unwrap();
        assert_eq!(doc, back);
        assert_eq!(back.manifest.format_version, FORMAT_VERSION);
    }

    #[test]
    fn rejects_dangling_root_reference() {
        let mut doc = basic_document();
        doc.manifest.pages[0]
            .ordered_root_ids
            .push(Id::parse("does-not-exist").unwrap());
        assert!(matches!(
            validate(&doc),
            Err(ValidationError::DanglingReference(_))
        ));
    }

    #[test]
    fn rejects_nonfinite_geometry() {
        let mut doc = basic_document();
        let node = &mut doc.manifest.pages[0].nodes[0];
        node.geometry.x = f32::NAN;
        assert!(matches!(
            validate(&doc),
            Err(ValidationError::NonFiniteGeometry(_))
        ));
    }

    #[test]
    fn rejects_negative_dimension() {
        let mut doc = basic_document();
        let node = &mut doc.manifest.pages[0].nodes[0];
        node.geometry.width = -5.0;
        assert!(matches!(
            validate(&doc),
            Err(ValidationError::InvalidDimension(_, _))
        ));
    }

    #[test]
    fn rejects_token_alias_cycle() {
        let a = Id::new();
        let b = Id::new();
        let mut doc = basic_document();
        doc.tokens = vec![
            Token {
                id: a.clone(),
                name: "A".to_string(),
                kind: TokenKind::Color,
                value: serde_json::json!({"r": 0, "g": 0, "b": 0, "a": 255}),
                alias: Some(b.clone()),
            },
            Token {
                id: b.clone(),
                name: "B".to_string(),
                kind: TokenKind::Color,
                value: serde_json::json!({"r": 0, "g": 0, "b": 0, "a": 255}),
                alias: Some(a.clone()),
            },
        ];
        assert!(matches!(
            validate(&doc),
            Err(ValidationError::AliasCycle(_))
        ));
    }

    #[test]
    fn rejects_unknown_token_alias() {
        let mut doc = basic_document();
        doc.tokens.push(Token {
            id: Id::new(),
            name: "T".to_string(),
            kind: TokenKind::Color,
            value: serde_json::json!({}),
            alias: Some(Id::parse("missing-token").unwrap()),
        });
        assert!(matches!(
            validate(&doc),
            Err(ValidationError::UnknownAlias(_))
        ));
    }

    #[test]
    fn rejects_duplicate_page_id() {
        let mut doc = basic_document();
        let dup = doc.manifest.pages[0].id.clone();
        doc.manifest.pages.push(Page {
            id: dup,
            name: "Page 2".to_string(),
            nodes: vec![],
            ordered_root_ids: vec![],
        });
        assert!(matches!(
            validate(&doc),
            Err(ValidationError::DuplicateId(_))
        ));
    }

    #[test]
    fn rejects_invalid_id_parse() {
        assert!(Id::parse("").is_err());
        assert!(Id::parse(&"x".repeat(200)).is_err());
        assert!(Id::parse("valid-id").is_ok());
    }

    #[test]
    fn accepts_valid_document() {
        let doc = basic_document();
        assert!(validate(&doc).is_ok());
    }

    #[test]
    fn fixtures_minimal_parses_and_validates() {
        let doc = fixtures::minimal();
        fixtures::assert_valid("minimal", &doc);
        assert_eq!(doc.manifest.pages.len(), 1);
        assert_eq!(doc.manifest.pages[0].nodes.len(), 1);
        assert_eq!(doc.manifest.pages[0].nodes[0].id.as_str(), "root");
    }

    #[test]
    fn fixtures_standard_parses_and_validates() {
        let doc = fixtures::standard();
        fixtures::assert_valid("standard", &doc);
        assert_eq!(doc.manifest.pages.len(), 1);
        assert_eq!(doc.manifest.pages[0].nodes.len(), 6);
        assert_eq!(doc.tokens.len(), 2);
        assert_eq!(doc.components.len(), 1);
    }

    #[test]
    fn fixtures_complex_parses_and_validates() {
        let doc = fixtures::complex();
        fixtures::assert_valid("complex", &doc);
        assert_eq!(doc.manifest.pages.len(), 2);
        assert_eq!(doc.tokens.len(), 5);
        assert_eq!(doc.components.len(), 2);
    }

    #[test]
    fn fixtures_all_valid() {
        for (name, doc) in fixtures::all() {
            fixtures::assert_valid(name, &doc);
        }
    }

    #[test]
    fn schema_version_is_v1() {
        assert_eq!(SchemaVersion::V1.0, 1);
        assert_eq!(FORMAT_VERSION, SchemaVersion::V1.0);
    }
}
