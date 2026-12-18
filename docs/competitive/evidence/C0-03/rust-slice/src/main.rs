// C0-03 slice: wspólna ścieżka root→text z zamrożonej sceny C0-02, potem rename + odczyt.
// Wejście dokumentu to ta ścieżka po obu stronach: children obcięte do następcy na ścieżce,
// parent_id zostaje taki jak w fixture. Pełne page.nodes nie wchodzą do DocumentStore.
// Parametry (kolejność): <scena.json> <page_id> <root_id> <text_id> <nowa_nazwa>
// Zmienne: C003_FIXTURE, C003_PAGE_ID, C003_ROOT_ID, C003_TEXT_ID, C003_NEW_NAME,
// oraz przy fixture: C003_EXPECT_SHA256, C003_EXPECT_BYTES (twardy warunek przy każdym odczycie pliku i przy rename).
// Używa lh-commands/lh-core (zależności ścieżkowe) w tymczasowej przestrzeni run-rename-native.sh.
use lh_commands::{Batch, DocumentStore, NodePatch, Operation};
use lh_core::{Geometry, Id, Layout, Node, NodeKind, Paint, SizeMode};
use serde_json::Value;
use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::process::Command;
use std::time::Instant;

const WARMUP: usize = 25;
const ITERS: usize = 200;
const UPDATED: &str = "zaktualizowana nazwa";

fn env_or_default(names: &[&str], default: &str) -> String {
    for name in names {
        if let Ok(v) = env::var(name) {
            if !v.is_empty() {
                return v;
            }
        }
    }
    default.to_string()
}

struct FrozenFixture {
    checks: u32,
}

impl FrozenFixture {
    fn new() -> Self {
        Self { checks: 0 }
    }

    /// Hash i rozmiar pliku muszą zgadzać się z manifestem. Wołane przy odczycie treści i przy rename.
    fn assert_matches_manifest(&mut self, path: &str) {
        let expect_sha = env::var("C003_EXPECT_SHA256").expect("C003_EXPECT_SHA256");
        let expect_bytes: u64 = env::var("C003_EXPECT_BYTES")
            .expect("C003_EXPECT_BYTES")
            .parse()
            .expect("C003_EXPECT_BYTES liczba");
        let meta = fs::metadata(path).expect("metadane fixture");
        assert_eq!(
            meta.len(),
            expect_bytes,
            "rozmiar fixture {path} = {} B, manifest = {expect_bytes} B",
            meta.len()
        );
        let output = Command::new("sha256sum")
            .arg("--")
            .arg(path)
            .output()
            .expect("sha256sum");
        assert!(
            output.status.success(),
            "sha256sum nie powiódł się: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        let stdout = String::from_utf8(output.stdout).expect("sha256sum utf8");
        let got = stdout.split_whitespace().next().expect("skrót sha256");
        assert_eq!(got, expect_sha, "hash fixture rozjechał się z manifestem");
        self.checks += 1;
    }

    fn read(&mut self, path: &str) -> String {
        self.assert_matches_manifest(path);
        fs::read_to_string(path).expect("odczyt fixture")
    }
}

fn build_doc(page_id: &Id, root_id: &Id, text_id: &Id, width: f32, initial_name: &str) -> lh_core::Document {
    let frame = Node {
        id: root_id.clone(),
        kind: NodeKind::Frame,
        name: root_id.as_str().into(),
        parent_id: None,
        children: vec![text_id.clone()],
        visible: true,
        locked: false,
        geometry: Geometry { x: 0.0, y: 0.0, width, height: 640.0, rotation: 0.0 },
        layout: Layout::None,
        size_mode: (SizeMode::Fixed, SizeMode::Fixed),
        min: (0.0, 0.0),
        max: (100000.0, 100000.0),
        paint: Paint::None,
        asset_ref: None,
        component_ref: None,
        overrides: BTreeMap::new(),
        semantic_role: None,
    };
    let text = Node {
        id: text_id.clone(),
        kind: NodeKind::Text,
        name: initial_name.into(),
        parent_id: Some(root_id.clone()),
        children: vec![],
        visible: true,
        locked: false,
        geometry: Geometry { x: 24.0, y: 24.0, width: 300.0, height: 22.0, rotation: 0.0 },
        layout: Layout::None,
        size_mode: (SizeMode::Fixed, SizeMode::Fixed),
        min: (0.0, 0.0),
        max: (100000.0, 100000.0),
        paint: Paint::None,
        asset_ref: None,
        component_ref: None,
        overrides: BTreeMap::new(),
        semantic_role: None,
    };
    lh_core::Document {
        manifest: lh_core::Manifest {
            format_version: lh_core::FORMAT_VERSION,
            document_id: Id::new(),
            project_id: Id::new(),
            title: "c0-03-pilot-scene".into(),
            created_at: "0".into(),
            updated_at: "0".into(),
            pages: vec![lh_core::Page {
                id: page_id.clone(),
                name: "pilot-scene".into(),
                nodes: vec![frame, text],
                ordered_root_ids: vec![root_id.clone()],
            }],
            active_branch: None,
            revision: 1,
        },
        tokens: vec![],
        components: vec![],
    }
}

fn parent_str(node: &Value) -> Option<&str> {
    node.get("parent_id").and_then(|v| v.as_str())
}

/// Ścieżka root→text. `parent_id` bez zmian. `children` zostaje następcą na ścieżce albo pustą listą.
fn project_shared_path(nodes: &[Value], root_id: &str, text_id: &str) -> Vec<Value> {
    let mut by_id: BTreeMap<&str, &Value> = BTreeMap::new();
    for node in nodes {
        let id = node.get("id").and_then(|v| v.as_str()).expect("id węzła");
        by_id.insert(id, node);
    }

    let mut chain: Vec<&Value> = Vec::new();
    let mut current = text_id.to_string();
    let mut guard = 0usize;
    loop {
        guard += 1;
        assert!(guard <= 64, "ścieżka głębsza niż 64");
        let node = *by_id.get(current.as_str()).unwrap_or_else(|| panic!("brak węzła {current}"));
        chain.push(node);
        if current == root_id {
            break;
        }
        let parent = parent_str(node)
            .unwrap_or_else(|| panic!("węzeł {current} nie ma stabilnego parent_id przed rootem"))
            .to_string();
        let parent_node = *by_id.get(parent.as_str()).unwrap_or_else(|| panic!("brak rodzica {parent}"));
        let children = parent_node.get("children").and_then(|v| v.as_array()).expect("children rodzica");
        assert!(
            children.iter().any(|child| child.as_str() == Some(current.as_str())),
            "rodzic {parent} nie wymienia dziecka {current}"
        );
        current = parent;
    }
    chain.reverse();
    assert_eq!(chain.first().and_then(|n| n["id"].as_str()), Some(root_id));
    assert_eq!(chain.last().and_then(|n| n["id"].as_str()), Some(text_id));

    let mut projected = Vec::with_capacity(chain.len());
    for (index, node) in chain.iter().enumerate() {
        let mut copy = (*node).clone();
        let children = if index + 1 < chain.len() {
            let next_id = chain[index + 1]["id"].as_str().expect("id następcy");
            let original = node["children"].as_array().expect("children");
            assert!(
                original.iter().any(|child| child.as_str() == Some(next_id)),
                "children nie zawiera następcy {next_id}"
            );
            vec![Value::String(next_id.to_string())]
        } else {
            Vec::new()
        };
        copy["children"] = Value::Array(children);
        projected.push(copy);
    }
    projected
}

struct LoadedPath {
    document: lh_core::Document,
    fixture_node_count: usize,
    initial_name: String,
}

fn build_doc_from_fixture(value: &Value, page_id: &Id, root_id: &Id, text_id: &Id) -> LoadedPath {
    let pages = value["pages"].as_array().expect("fixture pages");
    let page_value = pages
        .iter()
        .find(|p| p.get("id").and_then(|v| v.as_str()) == Some(page_id.as_str()))
        .expect("brak strony fixture");
    let fixture_nodes = page_value["nodes"].as_array().expect("page.nodes");
    let fixture_node_count = fixture_nodes.len();
    let projected = project_shared_path(fixture_nodes, root_id.as_str(), text_id.as_str());
    let nodes: Vec<Node> = projected
        .iter()
        .map(|node| serde_json::from_value(node.clone()).expect("deserializacja węzła ścieżki"))
        .collect();
    assert!(
        nodes.len() < fixture_node_count,
        "projekcja ścieżki ma być mniejsza niż pełne page.nodes ({} >= {fixture_node_count})",
        nodes.len()
    );
    assert_eq!(nodes[0].id, *root_id);
    assert_eq!(nodes.last().expect("ścieżka").id, *text_id);
    assert!(nodes[0].parent_id.is_none(), "root zachowuje parent_id null");
    assert_eq!(nodes[0].kind, NodeKind::Frame);
    for index in 0..nodes.len() {
        if index + 1 == nodes.len() {
            assert!(nodes[index].children.is_empty(), "liść ścieżki ma puste children");
            assert_eq!(nodes[index].kind, NodeKind::Text);
        } else {
            assert_eq!(nodes[index].children, vec![nodes[index + 1].id.clone()]);
            assert_eq!(nodes[index + 1].parent_id.as_ref(), Some(&nodes[index].id));
        }
    }
    let initial_name = nodes.last().expect("węzeł tekstowy").name.clone();
    let page = lh_core::Page {
        id: page_id.clone(),
        name: page_value["name"].as_str().unwrap_or("pilot-scene").to_string(),
        nodes,
        ordered_root_ids: vec![root_id.clone()],
    };
    let document = lh_core::Document {
        manifest: lh_core::Manifest {
            format_version: lh_core::FORMAT_VERSION,
            document_id: Id::new(),
            project_id: Id::new(),
            title: "c0-03-pilot-scene".into(),
            created_at: "0".into(),
            updated_at: "0".into(),
            pages: vec![page],
            active_branch: None,
            revision: 1,
        },
        tokens: vec![],
        components: vec![],
    };
    LoadedPath { document, fixture_node_count, initial_name }
}

fn find_node<'a>(doc: &'a lh_core::Document, id: &Id) -> Option<&'a Node> {
    doc.manifest.pages.iter().find_map(|p| p.nodes.iter().find(|n| &n.id == id))
}

fn snapshot_node(node: &Node) -> Value {
    let children: Vec<&str> = node.children.iter().map(|id| id.as_str()).collect();
    serde_json::json!({
        "id": node.id.as_str(),
        "kind": node.kind,
        "name": node.name,
        "parent_id": node.parent_id.as_ref().map(|id| id.as_str()),
        "children": children,
        "x": node.geometry.x,
        "y": node.geometry.y,
        "width": node.geometry.width,
        "height": node.geometry.height,
        "rotation": node.geometry.rotation,
    })
}

fn snapshot_store(doc: &lh_core::Document) -> Vec<Value> {
    let mut out = Vec::new();
    for page in &doc.manifest.pages {
        for node in &page.nodes {
            out.push(snapshot_node(node));
        }
    }
    out
}

struct PreNode {
    id: Id,
    kind: NodeKind,
    parent_id: Option<Id>,
    children: Vec<Id>,
    geometry: Geometry,
}

fn pre_nodes(doc: &lh_core::Document) -> Vec<PreNode> {
    let mut out = Vec::new();
    for page in &doc.manifest.pages {
        for node in &page.nodes {
            out.push(PreNode {
                id: node.id.clone(),
                kind: node.kind,
                parent_id: node.parent_id.clone(),
                children: node.children.clone(),
                geometry: node.geometry,
            });
        }
    }
    out
}

fn assert_path_unchanged(doc: &lh_core::Document, pre: &[PreNode]) {
    assert_eq!(
        doc.manifest.pages.iter().map(|p| p.nodes.len()).sum::<usize>(),
        pre.len(),
        "liczba węzłów w DocumentStore zmieniła się przy odczycie"
    );
    for item in pre {
        let node = find_node(doc, &item.id).expect("odczyt węzła ścieżki");
        assert_eq!(node.id, item.id, "id zmienione przy odczycie");
        assert_eq!(node.kind, item.kind, "kind zmieniony przy odczycie");
        assert_eq!(node.parent_id, item.parent_id, "parent_id zmieniony przy odczycie");
        assert_eq!(node.children, item.children, "kolejność children zmieniona przy odczycie");
        assert_eq!(node.geometry, item.geometry, "geometria zmieniona przy odczycie");
    }
}

fn update_batch(store: &DocumentStore, id: &Id, name: &str) -> Batch {
    Batch {
        expected_revision: store.revision(),
        idempotency_key: None,
        operations: vec![Operation::UpdateNode {
            id: id.clone(),
            patch: NodePatch {
                name: Some(name.into()),
                visible: None,
                locked: None,
                geometry: None,
                layout: None,
                size_mode: None,
                min: None,
                max: None,
                paint: None,
                asset_ref: None,
                component_ref: None,
                semantic_role: None,
            },
        }],
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut page_id = env_or_default(&["C003_PAGE_ID"], "F01-1-invite-pending-page");
    let mut root_id = env_or_default(&["C003_ROOT_ID"], "F01-1-invite-pending-root");
    let mut text_id = env_or_default(&["C003_TEXT_ID"], "F01-1-invite-pending-root-text-1");
    let mut new_name = env_or_default(&["C003_NEW_NAME"], "zaktualizowana nazwa");
    let mut fixture: Option<String> = None;
    let mut width: f32 = 390.0;
    let mut brief_id: Option<String> = None;
    let mut state_id: Option<String> = None;

    if args.len() == 6 {
        fixture = Some(args[1].clone());
        page_id = args[2].clone();
        root_id = args[3].clone();
        text_id = args[4].clone();
        new_name = args[5].clone();
    } else if let Ok(v) = env::var("C003_FIXTURE") {
        if !v.is_empty() {
            fixture = Some(v);
        }
    }

    let mut frozen = FrozenFixture::new();
    let mut initial_name = "original".to_string();
    let mut fixture_node_count: Option<usize> = None;

    let pid = Id::parse(&page_id).expect("parse page id");
    let rid = Id::parse(&root_id).expect("parse root id");
    let tid = Id::parse(&text_id).expect("parse text id");

    let mut store = if let Some(path) = &fixture {
        let content = frozen.read(path);
        let value: Value = serde_json::from_str(&content).expect("parse fixture JSON");
        let metadata = value["metadata"].as_object().expect("fixture metadata");
        width = metadata["width"].as_f64().expect("metadata.width") as f32;
        brief_id = metadata["briefId"].as_str().map(|s| s.to_string());
        state_id = metadata["stateId"].as_str().map(|s| s.to_string());
        let loaded = build_doc_from_fixture(&value, &pid, &rid, &tid);
        initial_name = loaded.initial_name;
        fixture_node_count = Some(loaded.fixture_node_count);
        DocumentStore::new(loaded.document).expect("DocumentStore ze ścieżki")
    } else {
        DocumentStore::new(build_doc(&pid, &rid, &tid, width, &initial_name)).unwrap()
    };

    let pre_mutation_snapshot = snapshot_store(&store.current);
    let loaded_node_count = pre_mutation_snapshot.len();
    let pre = pre_nodes(&store.current);
    assert_path_unchanged(&store.current, &pre);
    let initial_node = find_node(&store.current, &tid).expect("odczyt węzła tekstowego przed mutacją");
    assert_eq!(initial_node.name, initial_name, "nazwa początkowa z DocumentStore");

    if fixture.is_some() {
        frozen.assert_matches_manifest(fixture.as_deref().expect("fixture"));
    }

    let mut samples_ms = Vec::with_capacity(ITERS);
    for step in 0..WARMUP + ITERS {
        let name = if step % 2 == 0 { UPDATED } else { &initial_name };
        let batch = update_batch(&store, &tid, name);
        let start = Instant::now();
        store.apply_batch(&batch).expect("apply valid batch");
        let node = find_node(&store.current, &tid).expect("odczyt po rename");
        let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(node.id, tid, "id zmienione po rename");
        assert_eq!(node.name, name, "name nie zaktualizowane po rename");
        assert_path_unchanged(&store.current, &pre);
        if step >= WARMUP {
            samples_ms.push(elapsed_ms);
        }
    }

    let final_batch = update_batch(&store, &tid, &new_name);
    store.apply_batch(&final_batch).expect("końcowy rename");
    let final_node = find_node(&store.current, &tid).expect("odczyt końcowy");
    assert_eq!(final_node.id, tid, "końcowe id");
    assert_eq!(final_node.name, new_name, "końcowe name");
    assert_path_unchanged(&store.current, &pre);

    if let Some(path) = &fixture {
        frozen.assert_matches_manifest(path);
    }

    let revision = store.revision();
    println!(
        "{}",
        serde_json::json!({
            "engine": "LayoutHero",
            "operation": "rename text node and read it by stable ID",
            "input": "shared_path_truncated_children_stable_parent_id",
            "snapshot_origin": "DocumentStore::current before apply_batch",
            "text_field_in_node_model": false,
            "text_excluded_from_shared_assertion": true,
            "scene": {
                "fixture": fixture,
                "briefId": brief_id,
                "stateId": state_id,
                "width": width,
                "pageId": page_id,
                "rootId": root_id,
                "textId": text_id,
            },
            "node_id": text_id,
            "name_from": initial_name,
            "name_to": new_name,
            "fixture_node_count": fixture_node_count,
            "loaded_node_count": loaded_node_count,
            "frozen_fixture_checks": frozen.checks,
            "pre_mutation_snapshot": pre_mutation_snapshot,
            "reads_and_renames_hard_asserted": true,
            "warmup": WARMUP,
            "iters": ITERS,
            "samples_ms": samples_ms,
            "revision_after_final_apply": revision,
            "all_names_and_ids_verified": true,
            "final_name_verified": new_name
        })
    );
}
