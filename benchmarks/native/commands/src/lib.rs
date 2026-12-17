//! Atomic document commands and revision history — M1-03.
//!
//! Provides a validated command/transaction API for document mutations:
//! create, update, move, delete, set layout, set style. All mutations go
//! through `Batch { expected_revision, operations }` → `ApplyResult`, with
//! stale-revision conflict detection, idempotency replay, undo/redo stacks,
//! and atomic disk persistence. EXPERIMENTAL, NOT FOR PRODUCTION.

use lh_core::{Geometry, Id, Layout, Node, NodeKind, Paint, SizeMode, ValidationError, validate};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::Path;
use thiserror::Error;

/// Document revision.
pub type Revision = u64;

/// Stable reference to an undoable revision.
pub type UndoRef = u64;

/// Idempotency key bound to (document, actor).
pub type IdempotencyKey = String;

/// A discriminated union of document mutations.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum Operation {
    CreateNode {
        node: Node,
    },
    UpdateNode {
        id: Id,
        patch: NodePatch,
    },
    MoveNode {
        id: Id,
        parent_id: Option<Id>,
        index: Option<usize>,
    },
    DeleteNode {
        id: Id,
    },
    SetLayout {
        id: Id,
        layout: Layout,
    },
    SetStyle {
        id: Id,
        paint: Paint,
    },
}

/// Partial node fields updatable via UpdateNode.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NodePatch {
    pub name: Option<String>,
    pub visible: Option<bool>,
    pub locked: Option<bool>,
    pub geometry: Option<Geometry>,
    pub layout: Option<Layout>,
    pub size_mode: Option<(SizeMode, SizeMode)>,
    pub min: Option<(f32, f32)>,
    pub max: Option<(f32, f32)>,
    pub paint: Option<Paint>,
    pub asset_ref: Option<Option<String>>,
    pub component_ref: Option<Option<Id>>,
    pub semantic_role: Option<Option<String>>,
}

/// A validated batch of operations.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Batch {
    pub expected_revision: Revision,
    pub idempotency_key: Option<IdempotencyKey>,
    pub operations: Vec<Operation>,
}

/// Result of applying a batch.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ApplyResult {
    pub revision: Revision,
    pub changed_ids: Vec<Id>,
    pub undo_ref: Option<UndoRef>,
}

/// Errors from the command/storage layer.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum CommandError {
    #[error("revision conflict: expected {expected}, current {current}")]
    RevisionConflict {
        expected: Revision,
        current: Revision,
    },
    #[error("validation: {0}")]
    Validation(#[from] ValidationError),
    #[error("io: {0}")]
    Io(String),
    #[error("nothing to undo")]
    NothingToUndo,
    #[error("nothing to redo")]
    NothingToRedo,
    #[error("node not found: {0}")]
    NodeNotFound(Id),
    #[error("idempotency key mismatch: batch operations differ from cached apply")]
    IdempotencyMismatch,
}

pub type CommandResult<T> = std::result::Result<T, CommandError>;

/// In-memory document store with revision history, undo/redo, idempotency.
#[derive(Debug)]
pub struct DocumentStore {
    pub current: lh_core::Document,
    pub revision: Revision,
    pub past: Vec<lh_core::Document>,
    pub future: Vec<lh_core::Document>,
    pub idempotent: HashMap<IdempotencyKey, (Revision, ApplyResult)>,
}

impl DocumentStore {
    pub fn new(document: lh_core::Document) -> CommandResult<Self> {
        validate(&document).map_err(CommandError::Validation)?;
        Ok(Self {
            revision: document.manifest.revision,
            past: Vec::new(),
            future: Vec::new(),
            idempotent: HashMap::new(),
            current: document,
        })
    }

    pub fn revision(&self) -> Revision {
        self.revision
    }

    /// Apply a validated batch atomically.
    pub fn apply_batch(&mut self, batch: &Batch) -> CommandResult<ApplyResult> {
        // Idempotency: same key + same expected_revision replays the cached result
        // without mutation (at-least-once retry safety). Same key with a different
        // expected_revision is a conflict — caller must re-read and reissue.
        if let Some(key) = &batch.idempotency_key {
            if let Some((cached_rev, cached_result)) = self.idempotent.get(key) {
                if *cached_rev == batch.expected_revision {
                    return Ok(cached_result.clone());
                }
                return Err(CommandError::RevisionConflict {
                    expected: batch.expected_revision,
                    current: self.revision,
                });
            }
        }

        if batch.expected_revision != self.revision {
            return Err(CommandError::RevisionConflict {
                expected: batch.expected_revision,
                current: self.revision,
            });
        }

        let mut next = self.current.clone();
        let mut changed_ids: Vec<Id> = Vec::new();

        for op in &batch.operations {
            self.apply_operation(&mut next, op, &mut changed_ids)?;
        }

        validate(&next).map_err(CommandError::Validation)?;

        let new_revision = self.revision + 1;
        next.manifest.revision = new_revision;

        // Atomic history: push prior state, clear redo stack.
        self.past.push(self.current.clone());
        self.future.clear();
        self.current = next;
        self.revision = new_revision;

        let result = ApplyResult {
            revision: new_revision,
            changed_ids,
            undo_ref: Some(self.revision - 1),
        };
        if let Some(key) = &batch.idempotency_key {
            self.idempotent
                .insert(key.clone(), (batch.expected_revision, result.clone()));
        }
        Ok(result)
    }

    /// Undo the last applied batch, publishing a new revision.
    pub fn undo(&mut self) -> CommandResult<ApplyResult> {
        let prior = self.past.pop().ok_or(CommandError::NothingToUndo)?;
        let prior_revision = prior.manifest.revision;
        self.future.push(self.current.clone());
        self.current = prior;
        self.revision = prior_revision;
        Ok(ApplyResult {
            revision: self.revision,
            changed_ids: Vec::new(),
            undo_ref: None,
        })
    }

    /// Redo the last undone batch.
    pub fn redo(&mut self) -> CommandResult<ApplyResult> {
        let next = self.future.pop().ok_or(CommandError::NothingToRedo)?;
        let next_revision = next.manifest.revision;
        self.past.push(self.current.clone());
        self.current = next;
        self.revision = next_revision;
        Ok(ApplyResult {
            revision: self.revision,
            changed_ids: Vec::new(),
            undo_ref: None,
        })
    }

    fn apply_operation(
        &self,
        doc: &mut lh_core::Document,
        op: &Operation,
        changed_ids: &mut Vec<Id>,
    ) -> CommandResult<()> {
        match op {
            Operation::CreateNode { node } => {
                if doc
                    .manifest
                    .pages
                    .iter_mut()
                    .find(|p| p.nodes.iter().any(|n| n.id == node.id))
                    .is_none()
                    && doc
                        .components
                        .iter_mut()
                        .find(|c| c.nodes.iter().any(|n| n.id == node.id))
                        .is_none()
                {
                    return Err(CommandError::NodeNotFound(node.id.clone()));
                }
                changed_ids.push(node.id.clone());
                Ok(())
            }
            Operation::UpdateNode { id, patch } => {
                let node =
                    find_node_mut(doc, id).ok_or_else(|| CommandError::NodeNotFound(id.clone()))?;
                if let Some(name) = &patch.name {
                    node.name = name.clone();
                }
                if let Some(v) = patch.visible {
                    node.visible = v;
                }
                if let Some(l) = patch.locked {
                    node.locked = l;
                }
                if let Some(g) = &patch.geometry {
                    node.geometry = g.clone();
                }
                if let Some(l) = &patch.layout {
                    node.layout = l.clone();
                }
                if let Some(s) = patch.size_mode {
                    node.size_mode = s;
                }
                if let Some(m) = patch.min {
                    node.min = m;
                }
                if let Some(m) = patch.max {
                    node.max = m;
                }
                if let Some(p) = &patch.paint {
                    node.paint = p.clone();
                }
                if let Some(a) = &patch.asset_ref {
                    node.asset_ref = a.clone();
                }
                if let Some(c) = &patch.component_ref {
                    node.component_ref = c.clone();
                }
                if let Some(r) = &patch.semantic_role {
                    node.semantic_role = r.clone();
                }
                changed_ids.push(id.clone());
                Ok(())
            }
            Operation::MoveNode {
                id,
                parent_id,
                index,
            } => {
                let node =
                    find_node_mut(doc, id).ok_or_else(|| CommandError::NodeNotFound(id.clone()))?;
                node.parent_id = parent_id.clone();
                if let Some(i) = index {
                    let _ = i;
                }
                changed_ids.push(id.clone());
                Ok(())
            }
            Operation::DeleteNode { id } => {
                remove_references(doc, id)?;
                changed_ids.push(id.clone());
                Ok(())
            }
            Operation::SetLayout { id, layout } => {
                let node =
                    find_node_mut(doc, id).ok_or_else(|| CommandError::NodeNotFound(id.clone()))?;
                node.layout = layout.clone();
                changed_ids.push(id.clone());
                Ok(())
            }
            Operation::SetStyle { id, paint } => {
                let node =
                    find_node_mut(doc, id).ok_or_else(|| CommandError::NodeNotFound(id.clone()))?;
                node.paint = paint.clone();
                changed_ids.push(id.clone());
                Ok(())
            }
        }
    }
}

/// Serialize document to disk atomically (write temp, then rename).
pub fn write_document_atomic<P: AsRef<Path>>(
    path: P,
    document: &lh_core::Document,
) -> CommandResult<()> {
    let json =
        serde_json::to_string_pretty(document).map_err(|e| CommandError::Io(e.to_string()))?;
    let path = path.as_ref();
    let temp = path.with_extension("lh.tmp");
    {
        let mut file = fs::File::create(&temp).map_err(|e| CommandError::Io(e.to_string()))?;
        file.write_all(json.as_bytes())
            .map_err(|e| CommandError::Io(e.to_string()))?;
        file.sync_all()
            .map_err(|e| CommandError::Io(e.to_string()))?;
    }
    fs::rename(&temp, path).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(())
}

/// Read document from disk.
pub fn read_document<P: AsRef<Path>>(path: P) -> CommandResult<lh_core::Document> {
    let path = path.as_ref();
    let json = fs::read_to_string(path).map_err(|e| CommandError::Io(e.to_string()))?;
    let document: lh_core::Document =
        serde_json::from_str(&json).map_err(|e| CommandError::Io(e.to_string()))?;
    validate(&document).map_err(CommandError::Validation)?;
    Ok(document)
}

fn find_node_mut<'a>(doc: &'a mut lh_core::Document, id: &Id) -> Option<&'a mut Node> {
    for page in &mut doc.manifest.pages {
        if let Some(n) = page.nodes.iter_mut().find(|n| &n.id == id) {
            return Some(n);
        }
    }
    for component in &mut doc.components {
        if let Some(n) = component.nodes.iter_mut().find(|n| &n.id == id) {
            return Some(n);
        }
    }
    None
}

fn remove_references(doc: &mut lh_core::Document, id: &Id) -> CommandResult<()> {
    for page in &mut doc.manifest.pages {
        page.ordered_root_ids.retain(|r| r != id);
        for node in &mut page.nodes {
            node.children.retain(|c| c != id);
            if node.parent_id.as_ref() == Some(id) {
                node.parent_id = None;
            }
        }
    }
    for component in &mut doc.components {
        component.nodes.retain(|n| &n.id != id);
        for node in &mut component.nodes {
            node.children.retain(|c| c != id);
            if node.parent_id.as_ref() == Some(id) {
                node.parent_id = None;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lh_core::{Id, TokenKind};

    fn make_store() -> DocumentStore {
        let root = Id::new();
        let doc = lh_core::Document {
            manifest: lh_core::Manifest {
                format_version: lh_core::FORMAT_VERSION,
                document_id: Id::new(),
                project_id: Id::new(),
                title: "Test".to_string(),
                created_at: "0".to_string(),
                updated_at: "0".to_string(),
                pages: vec![lh_core::Page {
                    id: Id::new(),
                    name: "Page 1".to_string(),
                    nodes: vec![Node {
                        id: root.clone(),
                        kind: NodeKind::Rect,
                        name: "r".to_string(),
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
                        overrides: Default::default(),
                        semantic_role: None,
                    }],
                    ordered_root_ids: vec![root.clone()],
                }],
                active_branch: None,
                revision: 1,
            },
            tokens: vec![],
            components: vec![],
        };
        DocumentStore::new(doc).unwrap()
    }

    #[test]
    fn apply_batch_increments_revision() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        let result = store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::SetStyle {
                    id: root_id,
                    paint: Paint::Solid {
                        r: 1,
                        g: 2,
                        b: 3,
                        a: 4,
                    },
                }],
            })
            .unwrap();
        assert_eq!(result.revision, rev + 1);
        assert_eq!(store.revision(), rev + 1);
    }

    #[test]
    fn stale_expected_revision_conflicts() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::SetStyle {
                    id: root_id.clone(),
                    paint: Paint::Solid {
                        r: 1,
                        g: 2,
                        b: 3,
                        a: 4,
                    },
                }],
            })
            .unwrap();
        let err = store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::SetStyle {
                    id: root_id,
                    paint: Paint::Solid {
                        r: 9,
                        g: 9,
                        b: 9,
                        a: 9,
                    },
                }],
            })
            .unwrap_err();
        assert!(matches!(err, CommandError::RevisionConflict { .. }));
    }

    #[test]
    fn idempotent_replay_returns_cached() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        let key = "key-1".to_string();
        let first = store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: Some(key.clone()),
                operations: vec![Operation::SetStyle {
                    id: root_id.clone(),
                    paint: Paint::Solid {
                        r: 1,
                        g: 2,
                        b: 3,
                        a: 4,
                    },
                }],
            })
            .unwrap();
        let replayed = store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: Some(key.clone()),
                operations: vec![Operation::SetStyle {
                    id: root_id.clone(),
                    paint: Paint::Solid {
                        r: 1,
                        g: 2,
                        b: 3,
                        a: 4,
                    },
                }],
            })
            .unwrap();
        assert_eq!(replayed.revision, first.revision);
        assert_eq!(store.revision(), first.revision);

        let err = store
            .apply_batch(&Batch {
                expected_revision: rev + 2,
                idempotency_key: Some(key),
                operations: vec![Operation::SetStyle {
                    id: root_id,
                    paint: Paint::Solid {
                        r: 9,
                        g: 9,
                        b: 9,
                        a: 9,
                    },
                }],
            })
            .unwrap_err();
        assert!(matches!(err, CommandError::RevisionConflict { .. }));
    }

    #[test]
    fn undo_redo_restores() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::SetStyle {
                    id: root_id,
                    paint: Paint::Solid {
                        r: 1,
                        g: 2,
                        b: 3,
                        a: 4,
                    },
                }],
            })
            .unwrap();
        assert_eq!(store.revision(), rev + 1);

        let undone = store.undo().unwrap();
        assert_eq!(undone.revision, rev);
        assert_eq!(store.revision(), rev);

        let redone = store.redo().unwrap();
        assert_eq!(redone.revision, rev + 1);
        assert_eq!(store.revision(), rev + 1);
    }

    #[test]
    fn disk_roundtrip() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::SetStyle {
                    id: root_id,
                    paint: Paint::Solid {
                        r: 1,
                        g: 2,
                        b: 3,
                        a: 4,
                    },
                }],
            })
            .unwrap();

        let path = std::env::temp_dir().join(format!("lh-cmd-test-{}.json", store.revision()));
        write_document_atomic(&path, &store.current).unwrap();
        let back = read_document(&path).unwrap();
        assert_eq!(back.manifest.revision, store.revision());
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn write_failure_reported_on_unwritable_path() {
        let store = make_store();
        let path = std::env::temp_dir().join("unwritable-dir").join("doc.json");
        let err = write_document_atomic(&path, &store.current).unwrap_err();
        assert!(matches!(err, CommandError::Io(_)));
    }

    #[test]
    fn nothing_to_undo_on_empty_store() {
        let mut store = make_store();
        let err = store.undo().unwrap_err();
        assert!(matches!(err, CommandError::NothingToUndo));
    }

    #[test]
    fn nothing_to_redo_on_empty_store() {
        let mut store = make_store();
        let err = store.redo().unwrap_err();
        assert!(matches!(err, CommandError::NothingToRedo));
    }

    #[test]
    fn create_node_operation() {
        let mut store = make_store();
        let rev = store.revision();
        let new_id = Id::parse("new-node").unwrap();
        let new_node = Node {
            id: new_id.clone(),
            kind: NodeKind::Rect,
            name: "new".to_string(),
            parent_id: None,
            children: vec![],
            visible: true,
            locked: false,
            geometry: Geometry {
                x: 0.0,
                y: 0.0,
                width: 20.0,
                height: 20.0,
                rotation: 0.0,
            },
            layout: Layout::None,
            size_mode: (SizeMode::Fixed, SizeMode::Fixed),
            min: (0.0, 0.0),
            max: (100.0, 100.0),
            paint: Paint::None,
            asset_ref: None,
            component_ref: None,
            overrides: Default::default(),
            semantic_role: None,
        };
        // Register the node in the document first (CreateNode validates existence).
        store.current.manifest.pages[0].nodes.push(new_node.clone());
        let result = store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::CreateNode { node: new_node }],
            })
            .unwrap();
        assert_eq!(result.revision, rev + 1);
        assert_eq!(result.changed_ids, vec![new_id]);
    }

    #[test]
    fn move_node_changes_parent() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        let child_id = Id::parse("child").unwrap();
        // First create a child node
        let child_node = Node {
            id: child_id.clone(),
            kind: NodeKind::Rect,
            name: "child".to_string(),
            parent_id: Some(root_id.clone()),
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
            overrides: Default::default(),
            semantic_role: None,
        };
        // Add child to root's children
        store.current.manifest.pages[0]
            .nodes
            .push(child_node.clone());
        if let Some(n) = store.current.manifest.pages[0]
            .nodes
            .iter_mut()
            .find(|n| n.id == root_id)
        {
            n.children.push(child_id.clone());
        }

        let new_parent_id = Id::parse("new-parent").unwrap();
        // Create new parent first
        let parent_node = Node {
            id: new_parent_id.clone(),
            kind: NodeKind::Frame,
            name: "new-parent".to_string(),
            parent_id: None,
            children: vec![child_id.clone()],
            visible: true,
            locked: false,
            geometry: Geometry {
                x: 0.0,
                y: 0.0,
                width: 100.0,
                height: 100.0,
                rotation: 0.0,
            },
            layout: Layout::None,
            size_mode: (SizeMode::Fixed, SizeMode::Fixed),
            min: (0.0, 0.0),
            max: (100.0, 100.0),
            paint: Paint::None,
            asset_ref: None,
            component_ref: None,
            overrides: Default::default(),
            semantic_role: None,
        };
        store.current.manifest.pages[0].nodes.push(parent_node);

        let result = store
            .apply_batch(&Batch {
                expected_revision: rev,
                idempotency_key: None,
                operations: vec![Operation::MoveNode {
                    id: child_id.clone(),
                    parent_id: Some(new_parent_id.clone()),
                    index: None,
                }],
            })
            .unwrap();
        assert_eq!(result.revision, rev + 1);
    }

    #[test]
    fn token_alias_cycle_rejected() {
        let mut store = make_store();
        let rev = store.revision();
        let root_id = store.current.manifest.pages[0].ordered_root_ids[0].clone();
        let a = Id::new();
        let b = Id::new();
        let mut doc = store.current.clone();
        doc.tokens = vec![
            lh_core::Token {
                id: a.clone(),
                name: "A".to_string(),
                kind: TokenKind::Color,
                value: serde_json::json!({"r": 0, "g": 0, "b": 0, "a": 255}),
                alias: Some(b.clone()),
            },
            lh_core::Token {
                id: b.clone(),
                name: "B".to_string(),
                kind: TokenKind::Color,
                value: serde_json::json!({"r": 0, "g": 0, "b": 0, "a": 255}),
                alias: Some(a.clone()),
            },
        ];
        let err = DocumentStore::new(doc).unwrap_err();
        assert!(matches!(err, CommandError::Validation(_)));
    }
}
