//! Real binary tests: `lh-cli render` through the native `lh_adapter` headless
//! adapter, producing valid PNG/RGBA/scene output. M1-11.

use std::fs;
use std::process::Command;

const BIN: &str = env!("CARGO_BIN_EXE_lh-cli");

fn run(args: &[&str]) -> std::process::Output {
    Command::new(BIN).args(args).output().unwrap()
}

fn temp_dir() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("lh-m11-render-{}", uuid::Uuid::new_v4()))
}

#[test]
fn render_produces_valid_png() {
    let root = temp_dir();
    fs::create_dir(&root).unwrap();
    let doc = root.join("document.json");
    run(&[
        "--root",
        root.to_str().unwrap(),
        "init",
        doc.to_str().unwrap(),
    ]);

    let png = root.join("out.png");
    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--json",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "160",
        "--height",
        "120",
        "--png",
        png.to_str().unwrap(),
    ]);
    assert!(
        out.status.success(),
        "render failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let body: serde_json::Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(body["ok"], true);
    assert_eq!(body["render"]["width"], 160);
    assert_eq!(body["render"]["height"], 120);
    assert!(body["render"]["revision"].as_u64().unwrap() >= 1);
    assert_eq!(body["render"]["png"], png.to_str().unwrap());

    let bytes = fs::read(&png).unwrap();
    assert!(bytes.len() > 8);
    assert_eq!(&bytes[0..8], &[137, 80, 78, 71, 13, 10, 26, 10]); // PNG signature
}

#[test]
fn render_writes_rgba_and_scene() {
    let root = temp_dir();
    fs::create_dir(&root).unwrap();
    let doc = root.join("document.json");
    run(&[
        "--root",
        root.to_str().unwrap(),
        "init",
        doc.to_str().unwrap(),
    ]);

    let rgba = root.join("out.rgba");
    let scene = root.join("out.scene.json");
    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--json",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "80",
        "--height",
        "60",
        "--rgba",
        rgba.to_str().unwrap(),
        "--scene",
        scene.to_str().unwrap(),
    ]);
    assert!(
        out.status.success(),
        "render failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let rgba_bytes = fs::read(&rgba).unwrap();
    assert_eq!(rgba_bytes.len(), 80 * 60 * 4);
    let scene_text = fs::read_to_string(&scene).unwrap();
    let scene_value: serde_json::Value = serde_json::from_str(&scene_text).unwrap();
    assert_eq!(scene_value["ok"], true);
    assert_eq!(scene_value["width"], 80);
    assert_eq!(scene_value["height"], 60);
    assert!(!scene_value["nodes"].as_array().unwrap().is_empty());
}

#[test]
fn render_refuses_fractional_and_oversized_viewport() {
    let root = temp_dir();
    fs::create_dir(&root).unwrap();
    let doc = root.join("document.json");
    run(&[
        "--root",
        root.to_str().unwrap(),
        "init",
        doc.to_str().unwrap(),
    ]);

    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--json",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "160.5",
        "--height",
        "120",
    ]);
    assert!(!out.status.success());
    let body: serde_json::Value = serde_json::from_slice(&out.stderr).unwrap();
    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");

    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--json",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "5000",
        "--height",
        "120",
    ]);
    assert!(!out.status.success());
    let body: serde_json::Value = serde_json::from_slice(&out.stderr).unwrap();
    assert_eq!(body["ok"], false);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
}

#[test]
fn render_refuses_to_overwrite_without_force() {
    let root = temp_dir();
    fs::create_dir(&root).unwrap();
    let doc = root.join("document.json");
    let png = root.join("out.png");
    run(&[
        "--root",
        root.to_str().unwrap(),
        "init",
        doc.to_str().unwrap(),
    ]);
    run(&[
        "--root",
        root.to_str().unwrap(),
        "render",
        doc.to_str().unwrap(),
        "--width",
        "10",
        "--height",
        "10",
        "--png",
        png.to_str().unwrap(),
    ]);
    assert!(png.exists());

    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "render",
        doc.to_str().unwrap(),
        "--width",
        "10",
        "--height",
        "10",
        "--png",
        png.to_str().unwrap(),
    ]);
    assert!(!out.status.success());

    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--overwrite",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "10",
        "--height",
        "10",
        "--png",
        png.to_str().unwrap(),
    ]);
    assert!(
        out.status.success(),
        "overwrite render failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn render_preflight_and_staging_leave_no_partial_outputs() {
    let root = temp_dir();
    fs::create_dir(&root).unwrap();
    let doc = root.join("document.json");
    let init = run(&[
        "--root",
        root.to_str().unwrap(),
        "init",
        doc.to_str().unwrap(),
    ]);
    assert!(init.status.success());

    // 1. Preflight failure on a later output (existing scene without --overwrite)
    let first_png = root.join("first.png");
    let existing_scene = root.join("existing.scene.json");
    fs::write(&existing_scene, b"keep-me").unwrap();
    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--json",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "20",
        "--height",
        "20",
        "--png",
        first_png.to_str().unwrap(),
        "--scene",
        existing_scene.to_str().unwrap(),
    ]);
    assert!(!out.status.success());
    let body: serde_json::Value = serde_json::from_slice(&out.stderr).unwrap();
    assert_eq!(body["error"]["code"], "IO_FAILURE");
    assert!(
        !first_png.exists(),
        "first output must not be published on preflight failure"
    );
    assert_eq!(fs::read(&existing_scene).unwrap(), b"keep-me");

    // 2. Staging failure on a later output (parent is a regular file, not a directory)
    let bad_scene = doc.join("scene.json");
    let out = run(&[
        "--root",
        root.to_str().unwrap(),
        "--json",
        "render",
        doc.to_str().unwrap(),
        "--width",
        "20",
        "--height",
        "20",
        "--png",
        first_png.to_str().unwrap(),
        "--scene",
        bad_scene.to_str().unwrap(),
    ]);
    assert!(!out.status.success());
    let body: serde_json::Value = serde_json::from_slice(&out.stderr).unwrap();
    assert_eq!(body["error"]["code"], "IO_FAILURE");
    assert!(
        !first_png.exists(),
        "first output must not be published on staging failure"
    );

    for entry in fs::read_dir(&root).unwrap() {
        let name = entry.unwrap().file_name().to_string_lossy().into_owned();
        assert!(
            !name.starts_with(".lh-output-"),
            "unexpected leftover staging file: {name}"
        );
    }

    fs::remove_dir_all(&root).unwrap();
}
