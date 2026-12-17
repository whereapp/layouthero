// Canonical test fixtures for the document v1 schema.
//
// Fixture JSON files are embedded at compile time via `include_str!`,
// making them available on both native and WASM targets without
// filesystem access.

use crate::{Document, SchemaVersion};

/// Load and parse the minimal fixture document.
#[allow(missing_docs)]
pub fn minimal() -> Document {
    let json = include_str!("../fixtures/minimal.json");
    serde_json::from_str(json).expect("minimal fixture must parse")
}

/// Load and parse the standard fixture document.
#[allow(missing_docs)]
pub fn standard() -> Document {
    let json = include_str!("../fixtures/standard.json");
    serde_json::from_str(json).expect("standard fixture must parse")
}

/// Load and parse the complex fixture document.
#[allow(missing_docs)]
pub fn complex() -> Document {
    let json = include_str!("../fixtures/complex.json");
    serde_json::from_str(json).expect("complex fixture must parse")
}

/// All available fixtures keyed by name.
#[allow(missing_docs)]
pub fn all() -> Vec<(&'static str, Document)> {
    vec![
        ("minimal", minimal()),
        ("standard", standard()),
        ("complex", complex()),
    ]
}

/// Assert that a fixture parses and validates correctly.
#[allow(missing_docs)]
pub fn assert_valid(name: &'static str, doc: &Document) {
    assert_eq!(
        doc.manifest.format_version,
        SchemaVersion::V1.0,
        "fixture '{name}' must use schema version 1"
    );
    assert!(
        crate::validate(doc).is_ok(),
        "fixture '{name}' must pass validation"
    );
    assert!(
        doc.manifest.pages.len() >= 1,
        "fixture '{name}' must have at least one page"
    );
    assert!(
        doc.manifest.document_id.as_str().len() > 0,
        "fixture '{name}' must have a document id"
    );
}
