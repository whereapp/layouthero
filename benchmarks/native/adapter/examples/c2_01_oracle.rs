use lh_adapter::{OverflowSummary, run_responsive_oracle};
use lh_core::{
    Alignment, Document, Geometry, Id, Layout, Manifest, Node, NodeKind, Padding, Page, Paint,
    SizeMode, to_json,
};
use lh_layout::{LayoutEngine, run_layout};
use serde_json::json;
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

fn make_node(
    id: &str,
    kind: NodeKind,
    parent_id: Option<&str>,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    layout: Layout,
    size_mode: (SizeMode, SizeMode),
) -> Node {
    Node {
        id: Id::parse(id).unwrap(),
        kind,
        name: id.to_string(),
        parent_id: parent_id.map(|p| Id::parse(p).unwrap()),
        children: vec![],
        visible: true,
        locked: false,
        geometry: Geometry {
            x,
            y,
            width: w,
            height: h,
            rotation: 0.0,
        },
        layout,
        size_mode,
        min: (0.0, 0.0),
        max: (10000.0, 10000.0),
        paint: Paint::Solid {
            r: 240,
            g: 244,
            b: 252,
            a: 255,
        },
        asset_ref: None,
        component_ref: None,
        overrides: Default::default(),
        semantic_role: None,
        text: None,
        token_bindings: None,
        variant: None,
    }
}

fn build_oracle_document() -> Document {
    let mut root = make_node(
        "root",
        NodeKind::Frame,
        None,
        0.0,
        0.0,
        1440.0,
        900.0,
        Layout::Column {
            gap: 16.0,
            padding: Padding {
                top: 16.0,
                right: 16.0,
                bottom: 16.0,
                left: 16.0,
            },
            align: Alignment::Start,
        },
        (SizeMode::Fill, SizeMode::Hug),
    );

    let mut header = make_node(
        "header-row",
        NodeKind::Frame,
        Some("root"),
        0.0,
        0.0,
        300.0,
        56.0,
        Layout::Row {
            gap: 12.0,
            padding: Padding {
                top: 8.0,
                right: 12.0,
                bottom: 8.0,
                left: 12.0,
            },
            align: Alignment::Justify,
        },
        (SizeMode::Fill, SizeMode::Fixed),
    );

    let logo = make_node(
        "logo",
        NodeKind::Rect,
        Some("header-row"),
        0.0,
        0.0,
        80.0,
        32.0,
        Layout::None,
        (SizeMode::Fixed, SizeMode::Fixed),
    );

    let mut nav = make_node(
        "nav-fill",
        NodeKind::Frame,
        Some("header-row"),
        0.0,
        0.0,
        120.0,
        32.0,
        Layout::Row {
            gap: 8.0,
            padding: Padding::default(),
            align: Alignment::End,
        },
        (SizeMode::Fill, SizeMode::Hug),
    );
    nav.min = (60.0, 24.0);
    nav.max = (600.0, 48.0);

    let nav_item = make_node(
        "nav-item",
        NodeKind::Rect,
        Some("nav-fill"),
        0.0,
        0.0,
        48.0,
        24.0,
        Layout::None,
        (SizeMode::Fixed, SizeMode::Fixed),
    );
    nav.children = vec![nav_item.id.clone()];
    header.children = vec![logo.id.clone(), nav.id.clone()];

    let mut body = make_node(
        "body-row",
        NodeKind::Frame,
        Some("root"),
        0.0,
        0.0,
        400.0,
        240.0,
        Layout::Row {
            gap: 16.0,
            padding: Padding {
                top: 8.0,
                right: 8.0,
                bottom: 8.0,
                left: 8.0,
            },
            align: Alignment::Start,
        },
        (SizeMode::Fill, SizeMode::Hug),
    );

    let mut sidebar = make_node(
        "sidebar-col",
        NodeKind::Frame,
        Some("body-row"),
        0.0,
        0.0,
        120.0,
        120.0,
        Layout::Column {
            gap: 8.0,
            padding: Padding {
                top: 8.0,
                right: 8.0,
                bottom: 8.0,
                left: 8.0,
            },
            align: Alignment::Center,
        },
        (SizeMode::Fixed, SizeMode::Hug),
    );
    let side_a = make_node(
        "side-a",
        NodeKind::Rect,
        Some("sidebar-col"),
        0.0,
        0.0,
        80.0,
        32.0,
        Layout::None,
        (SizeMode::Fixed, SizeMode::Fixed),
    );
    let side_b = make_node(
        "side-b",
        NodeKind::Rect,
        Some("sidebar-col"),
        0.0,
        0.0,
        80.0,
        32.0,
        Layout::None,
        (SizeMode::Fixed, SizeMode::Fixed),
    );
    sidebar.children = vec![side_a.id.clone(), side_b.id.clone()];

    let mut content = make_node(
        "content-col",
        NodeKind::Frame,
        Some("body-row"),
        0.0,
        0.0,
        200.0,
        120.0,
        Layout::Column {
            gap: 8.0,
            padding: Padding::default(),
            align: Alignment::Start,
        },
        (SizeMode::Fill, SizeMode::Hug),
    );
    let card_1 = make_node(
        "card-1",
        NodeKind::Rect,
        Some("content-col"),
        0.0,
        0.0,
        140.0,
        44.0,
        Layout::None,
        (SizeMode::Fill, SizeMode::Fixed),
    );
    // Deliberately wider than 320px viewport's remaining column width so 320/390 detect overflow cleanly.
    let overflow_probe = make_node(
        "overflow-probe",
        NodeKind::Rect,
        Some("content-col"),
        0.0,
        0.0,
        340.0,
        44.0,
        Layout::None,
        (SizeMode::Fixed, SizeMode::Fixed),
    );
    content.children = vec![card_1.id.clone(), overflow_probe.id.clone()];
    body.children = vec![sidebar.id.clone(), content.id.clone()];
    root.children = vec![header.id.clone(), body.id.clone()];

    Document {
        manifest: Manifest {
            format_version: lh_core::FORMAT_VERSION,
            document_id: Id::parse("c2-01-oracle-doc").unwrap(),
            project_id: Id::parse("c2-01-oracle-proj").unwrap(),
            title: "C2-01 Responsive Semantic Layout Oracle".to_string(),
            created_at: "2026-12-17T22:00:00Z".to_string(),
            updated_at: "2026-12-17T22:00:00Z".to_string(),
            pages: vec![Page {
                id: Id::parse("page-main").unwrap(),
                name: "Main".to_string(),
                nodes: vec![
                    root,
                    header,
                    logo,
                    nav,
                    nav_item,
                    body,
                    sidebar,
                    side_a,
                    side_b,
                    content,
                    card_1,
                    overflow_probe,
                ],
                ordered_root_ids: vec![Id::parse("root").unwrap()],
            }],
            active_branch: None,
            revision: 1,
            artwork_theme: None,
        },
        tokens: vec![],
        components: vec![],
    }
}

fn main() {
    let doc = build_oracle_document();
    let oracle = run_responsive_oracle(&doc).expect("responsive oracle must succeed");

    let mut dirty_report = serde_json::Map::new();
    let roots = doc.manifest.pages[0].ordered_root_ids.clone();

    for &width in &[320u32, 390, 768, 1440] {
        let mut engine = LayoutEngine::new(width as f32, 1000.0);
        for node in &doc.manifest.pages[0].nodes {
            engine.add_node(node, node.parent_id.clone());
        }
        let full = run_layout(&mut engine, &roots, None);
        let clean_incremental = run_layout(&mut engine, &roots, Some(&HashSet::new()));
        assert_eq!(full.content_hash, clean_incremental.content_hash);

        // Edit only `side-a` inside fixed-width `sidebar-col` (fixed width, hug height).
        let mut edited_side_a = doc.manifest.pages[0]
            .nodes
            .iter()
            .find(|n| n.id.as_str() == "side-a")
            .unwrap()
            .clone();
        edited_side_a.geometry.width = 64.0;
        engine.update_node(&edited_side_a, edited_side_a.parent_id.clone());
        let mut dirty = HashSet::new();
        dirty.insert(edited_side_a.id.clone());
        let single_leaf_inc = run_layout(&mut engine, &roots, Some(&dirty));

        let mut fresh = LayoutEngine::new(width as f32, 1000.0);
        for node in &doc.manifest.pages[0].nodes {
            if node.id == edited_side_a.id {
                fresh.add_node(&edited_side_a, node.parent_id.clone());
            } else {
                fresh.add_node(node, node.parent_id.clone());
            }
        }
        let fresh_full = run_layout(&mut fresh, &roots, None);
        assert_eq!(single_leaf_inc.content_hash, fresh_full.content_hash);

        dirty_report.insert(
            width.to_string(),
            json!({
                "totalNodes": doc.manifest.pages[0].nodes.len(),
                "fullAffectedCount": full.affected_count,
                "cleanIncrementalAffectedCount": clean_incremental.affected_count,
                "singleLeafIncrementalAffectedCount": single_leaf_inc.affected_count,
                "differentialHashMatch": single_leaf_inc.content_hash == fresh_full.content_hash,
                "fullHash": full.content_hash.to_string(),
                "editedHash": fresh_full.content_hash.to_string(),
                "overflowSummary": OverflowSummary::from_layout_result(&full),
            }),
        );
    }

    let out_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../docs/competitive/evidence/C2-01");
    fs::create_dir_all(&out_dir).unwrap();
    fs::write(
        out_dir.join("layout-oracle-fixture.json"),
        format!("{}\n", to_json(&doc).unwrap()),
    )
    .unwrap();
    fs::write(
        out_dir.join("layout-oracle.json"),
        format!("{}\n", serde_json::to_string_pretty(&oracle).unwrap()),
    )
    .unwrap();
    fs::write(
        out_dir.join("dirty-counts.json"),
        format!("{}\n", serde_json::to_string_pretty(&dirty_report).unwrap()),
    )
    .unwrap();

    println!("Wrote C2-01 evidence to {}", out_dir.display());
}
