// Generates deterministic RS08/RS09 .lhproj fixtures under packages/core/src/__fixtures__/.
// These are synthetic local fixtures (no user data, keys or network calls).

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const outDir = path.join(repoDir, "packages/core/src/__fixtures__");
fs.mkdirSync(outDir, { recursive: true });

const encoder = new TextEncoder();
const sha256 = (bytes) =>
  crypto.createHash("sha256").update(Buffer.from(bytes)).digest("hex");
const bytesOf = (text) => encoder.encode(text);

function encodeArchive(entries) {
  let total = 0;
  for (const entry of entries) {
    total += 4 + encoder.encode(entry.name).length + 4 + entry.data.length;
  }
  const out = Buffer.alloc(total);
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    out.writeUInt32LE(name.length, offset);
    offset += 4;
    out.set(name, offset);
    offset += name.length;
    out.writeUInt32LE(entry.data.length, offset);
    offset += 4;
    out.set(entry.data, offset);
    offset += entry.data.length;
  }
  return out;
}

const svg = bytesOf(
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#3366cc"/></svg>',
);
const assetSha = sha256(svg);
const assetEntry = {
  sha256: assetSha,
  mime_type: "image/svg+xml",
  byte_size: svg.length,
  dimensions: { width: 16, height: 16 },
  license: "CC0-1.0",
  source: "RS08 synthetic fixture",
};

function makeNode(id, overrides = {}) {
  return {
    id: { value: id },
    kind: "rect",
    name: `Node ${id}`,
    parent_id: null,
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 0, y: 0, width: 64, height: 64, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 51, g: 102, b: 204, a: 255 },
    asset_ref: assetSha,
    component_ref: null,
    overrides: {},
    semantic_role: null,
    ...overrides,
  };
}

const docV1 = {
  manifest: {
    format_version: 1,
    document_id: { value: "doc-rs08-fixture" },
    project_id: { value: "proj-rs08-fixture" },
    title: "RS08 Fixture",
    created_at: "2026-12-19T10:00:00.000Z",
    updated_at: "2026-12-19T10:00:00.000Z",
    pages: [
      {
        id: { value: "page-rs08" },
        name: "Page 1",
        nodes: [makeNode("node-rs08")],
        ordered_root_ids: [{ value: "node-rs08" }],
      },
    ],
    active_branch: null,
    revision: 2,
  },
  tokens: [],
  components: [],
};

// Legacy format_version 0: omits tokens/components/active_branch and legacy node defaults.
const docV0 = {
  manifest: {
    format_version: 0,
    document_id: { value: "doc-rs08-fixture" },
    project_id: { value: "proj-rs08-fixture" },
    title: "RS08 Fixture",
    created_at: "2026-12-19T10:00:00.000Z",
    updated_at: "2026-12-19T10:00:00.000Z",
    pages: [
      {
        id: { value: "page-rs08" },
        name: "Page 1",
        nodes: [
          {
            id: { value: "node-rs08" },
            kind: "rect",
            name: "Node node-rs08",
            parent_id: null,
            children: [],
            visible: true,
            locked: false,
            geometry: { x: 0, y: 0, width: 64, height: 64, rotation: 0 },
            layout: { kind: "none" },
            size_mode: ["fixed", "fixed"],
            min: [0, 0],
            max: [10000, 10000],
            paint: { kind: "solid", r: 51, g: 102, b: 204, a: 255 },
            asset_ref: assetSha,
          },
        ],
        ordered_root_ids: [{ value: "node-rs08" }],
      },
    ],
    revision: 1,
  },
};

const docV1Bytes = bytesOf(JSON.stringify(docV1));
const docV0Bytes = bytesOf(JSON.stringify(docV0));

function structureOf(doc) {
  const tokens = Array.isArray(doc.tokens) ? doc.tokens : [];
  const deps = { assets: [], components: [], tokens: [] };
  for (const page of doc.manifest.pages ?? []) {
    for (const node of page.nodes ?? []) {
      if (typeof node.asset_ref === "string" && node.asset_ref) deps.assets.push(node.asset_ref);
    }
  }
  return { tokens, deps };
}

function completeManifest(doc, docBytes, extra = {}) {
  const { tokens, deps } = structureOf(doc);
  const sortedDeps = {
    assets: [...new Set(deps.assets)].sort(),
    components: [...new Set(deps.components)].sort(),
    tokens: [...new Set(deps.tokens)].sort(),
  };
  return {
    archive_version: 1,
    format_version: 1,
    required_features: ["document.format.1"],
    document: {
      entry: "document.json",
      sha256: sha256(docBytes),
      byte_size: docBytes.length,
      format_version: doc.manifest.format_version,
      document_id: doc.manifest.document_id.value,
      project_id: doc.manifest.project_id.value,
      title: doc.manifest.title,
      revision: doc.manifest.revision,
    },
    tokens: {
      count: tokens.length,
      sha256: sha256(bytesOf(JSON.stringify(tokens))),
    },
    dependencies: {
      ...sortedDeps,
      sha256: sha256(bytesOf(JSON.stringify(sortedDeps))),
    },
    assets: { [assetSha]: assetEntry },
    ...extra,
  };
}

function writeFixture(name, entries) {
  const bytes = encodeArchive(entries);
  fs.writeFileSync(path.join(outDir, name), bytes);
  console.log(`${name}: ${bytes.length} bytes sha256=${sha256(bytes)}`);
}

const manifestBytes = (obj) => bytesOf(JSON.stringify(obj, null, 2));

// 1. Oldest supported archive: archive_version 0 + document format_version 0.
writeFixture("archive-v0-doc-v0.lhproj", [
  {
    name: "manifest.json",
    data: manifestBytes({ archive_version: 0, assets: { [assetSha]: assetEntry } }),
  },
  { name: "document.json", data: docV0Bytes },
  { name: `assets/${assetSha}`, data: svg },
]);

// 2. Archive v0 with a current v1 document.
writeFixture("archive-v0-doc-v1.lhproj", [
  {
    name: "manifest.json",
    data: manifestBytes({ archive_version: 0, assets: { [assetSha]: assetEntry } }),
  },
  { name: "document.json", data: docV1Bytes },
  { name: `assets/${assetSha}`, data: svg },
]);

// 3. Current archive v1 + current document v1.
writeFixture("archive-v1-doc-v1.lhproj", [
  { name: "manifest.json", data: manifestBytes(completeManifest(docV1, docV1Bytes)) },
  { name: "document.json", data: docV1Bytes },
  { name: `assets/${assetSha}`, data: svg },
]);

// 4. Archive v1 carrying a legacy document v0 (exercises manifest recompute step).
writeFixture("archive-v1-doc-v0.lhproj", [
  { name: "manifest.json", data: manifestBytes(completeManifest(docV0, docV0Bytes)) },
  { name: "document.json", data: docV0Bytes },
  { name: `assets/${assetSha}`, data: svg },
]);

// 5. RS09 future archive_version + future document format.
const docFuture = {
  manifest: {
    format_version: 2,
    document_id: { value: "doc-rs09-future" },
    project_id: { value: "proj-rs09-future" },
    title: "RS09 Future",
    future_layers: [{ id: "layer-future", blend: "mesh" }],
  },
  tokens: [],
  components: [],
};
writeFixture("archive-v2-doc-v2.lhproj", [
  {
    name: "manifest.json",
    data: manifestBytes({
      archive_version: 2,
      format_version: 2,
      required_features: ["document.format.2", "future-layers-v2"],
      assets: {},
    }),
  },
  { name: "document.json", data: bytesOf(JSON.stringify(docFuture)) },
]);

// 6. RS09 current archive declaring an unknown required feature.
writeFixture("archive-v1-required-feature-future.lhproj", [
  {
    name: "manifest.json",
    data: manifestBytes(
      completeManifest(docV1, docV1Bytes, {
        required_features: ["document.format.1", "future-layers-v2"],
      }),
    ),
  },
  { name: "document.json", data: docV1Bytes },
  { name: `assets/${assetSha}`, data: svg },
]);

// 7. RS09 current archive whose document declares a future required feature.
const docFutureFeature = {
  ...structuredClone(docV1),
  manifest: { ...structuredClone(docV1.manifest), required_features: ["doc-future-feature"] },
};
const docFutureFeatureBytes = bytesOf(JSON.stringify(docFutureFeature));
writeFixture("archive-v1-doc-required-feature-future.lhproj", [
  {
    name: "manifest.json",
    data: manifestBytes(completeManifest(docFutureFeature, docFutureFeatureBytes)),
  },
  { name: "document.json", data: docFutureFeatureBytes },
  { name: `assets/${assetSha}`, data: svg },
]);
