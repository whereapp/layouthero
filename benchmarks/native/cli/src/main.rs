//! Thin CLI entry for the N0-04 native command/storage spike. EXPERIMENTAL, NOT FOR PRODUCTION.

use lh_cli::{ApplyResult, Batch, DocumentStore, Operation, read_document, write_document_atomic};
use lh_core::{Geometry, Id, Layout, Node, NodeKind, Paint, SizeMode};
use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        eprintln!("usage: lh-cli <init|inspect|apply|undo|redo> <path> [revision]");
        std::process::exit(2);
    }
    let cmd = &args[1];
    let path: PathBuf = args
        .get(2)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("doc.json"));

    match cmd.as_str() {
        "init" => {
            let doc = blank_document();
            if let Err(e) = write_document_atomic(&path, &doc) {
                eprintln!("init failed: {e}");
                std::process::exit(1);
            }
            println!(
                "initialized {} (revision {})",
                path.display(),
                doc.manifest.revision
            );
        }
        "inspect" => match read_document(&path) {
            Ok(doc) => {
                println!(
                    "revision={} title={} pages={}",
                    doc.manifest.revision,
                    doc.manifest.title,
                    doc.manifest.pages.len()
                );
                for page in &doc.manifest.pages {
                    println!(
                        "  page {}: {} nodes, {} roots",
                        page.id,
                        page.nodes.len(),
                        page.ordered_root_ids.len()
                    );
                }
            }
            Err(e) => {
                eprintln!("inspect failed: {e}");
                std::process::exit(1);
            }
        },
        "apply" => {
            let expected: u64 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(0);
            let mut doc = match read_document(&path) {
                Ok(d) => d,
                Err(e) => {
                    eprintln!("read failed: {e}");
                    std::process::exit(1);
                }
            };
            let mut store = match lh_cli::DocumentStore::new(doc) {
                Ok(s) => s,
                Err(e) => {
                    eprintln!("store failed: {e}");
                    std::process::exit(1);
                }
            };
            let root_id = store
                .current
                .manifest
                .pages
                .first()
                .and_then(|p| p.ordered_root_ids.first())
                .cloned()
                .unwrap_or_else(Id::new);
            let result = store.apply_batch(&Batch {
                expected_revision: expected,
                idempotency_key: Some("cli-apply".to_string()),
                operations: vec![Operation::SetStyle {
                    id: root_id,
                    paint: Paint::Solid {
                        r: 10,
                        g: 20,
                        b: 30,
                        a: 255,
                    },
                }],
            });
            match result {
                Ok(r) => {
                    if let Err(e) = write_document_atomic(&path, &store.current) {
                        eprintln!("write failed: {e}");
                        std::process::exit(1);
                    }
                    println!(
                        "applied revision={} changed={} undo_ref={:?}",
                        r.revision,
                        r.changed_ids.len(),
                        r.undo_ref
                    );
                }
                Err(e) => {
                    eprintln!("apply failed: {e}");
                    std::process::exit(1);
                }
            }
        }
        "undo" => {
            let mut doc = match read_document(&path) {
                Ok(d) => d,
                Err(e) => {
                    eprintln!("read failed: {e}");
                    std::process::exit(1);
                }
            };
            let mut store = match lh_cli::DocumentStore::new(doc) {
                Ok(s) => s,
                Err(e) => {
                    eprintln!("store failed: {e}");
                    std::process::exit(1);
                }
            };
            match store.undo() {
                Ok(r) => {
                    if let Err(e) = write_document_atomic(&path, &store.current) {
                        eprintln!("write failed: {e}");
                        std::process::exit(1);
                    }
                    println!("undone revision={}", r.revision);
                }
                Err(e) => {
                    eprintln!("undo failed: {e}");
                    std::process::exit(1);
                }
            }
        }
        "redo" => {
            let mut doc = match read_document(&path) {
                Ok(d) => d,
                Err(e) => {
                    eprintln!("read failed: {e}");
                    std::process::exit(1);
                }
            };
            let mut store = match lh_cli::DocumentStore::new(doc) {
                Ok(s) => s,
                Err(e) => {
                    eprintln!("store failed: {e}");
                    std::process::exit(1);
                }
            };
            match store.redo() {
                Ok(r) => {
                    if let Err(e) = write_document_atomic(&path, &store.current) {
                        eprintln!("write failed: {e}");
                        std::process::exit(1);
                    }
                    println!("redone revision={}", r.revision);
                }
                Err(e) => {
                    eprintln!("redo failed: {e}");
                    std::process::exit(1);
                }
            }
        }
        _ => {
            eprintln!("unknown command: {cmd}");
            std::process::exit(2);
        }
    }
}

fn blank_document() -> lh_core::Document {
    let root = Id::new();
    lh_core::Document {
        manifest: lh_core::Manifest {
            format_version: lh_core::FORMAT_VERSION,
            document_id: Id::new(),
            project_id: Id::new(),
            title: "Untitled".to_string(),
            created_at: "0".to_string(),
            updated_at: "0".to_string(),
            pages: vec![lh_core::Page {
                id: Id::new(),
                name: "Page 1".to_string(),
                nodes: vec![Node {
                    id: root.clone(),
                    kind: NodeKind::Frame,
                    name: "Frame".to_string(),
                    parent_id: None,
                    children: vec![],
                    visible: true,
                    locked: false,
                    geometry: Geometry {
                        x: 0.0,
                        y: 0.0,
                        width: 800.0,
                        height: 600.0,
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
                }],
                ordered_root_ids: vec![root],
            }],
            active_branch: None,
            revision: 1,
        },
        tokens: vec![],
        components: vec![],
    }
}
