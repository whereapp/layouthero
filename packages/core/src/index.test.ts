import { describe, it, expect } from "vitest";
import {
  parseId,
  validate,
  toJson,
  fromJson,
  migrate,
  FORMAT_VERSION,
  type Document,
  type Node,
  type Page,
  type Token,
} from "./index";

function makeRect(idValue: string, overrides: Partial<Node> = {}): Node {
  return {
    id: parseId(idValue),
    kind: "rect",
    name: overrides.name ?? `rect-${idValue}`,
    parent_id: overrides.parent_id ?? null,
    children: overrides.children ?? [],
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    geometry: overrides.geometry ?? { x: 0, y: 0, width: 10, height: 10, rotation: 0 },
    layout: overrides.layout ?? { kind: "none" },
    size_mode: overrides.size_mode ?? ["fixed", "fixed"],
    min: overrides.min ?? [0, 0],
    max: overrides.max ?? [100, 100],
    paint: overrides.paint ?? { kind: "none" },
    asset_ref: overrides.asset_ref ?? null,
    component_ref: overrides.component_ref ?? null,
    overrides: overrides.overrides ?? {},
    semantic_role: overrides.semantic_role ?? null,
  };
}

function makePage(idValue: string, nodes: Node[], orderedRootIds: string[]): Page {
  return {
    id: parseId(idValue),
    name: `page-${idValue}`,
    nodes,
    ordered_root_ids: orderedRootIds.map((v) => parseId(v)),
  };
}

function makeDocument(pages: Page[]): Document {
  return {
    manifest: {
      format_version: FORMAT_VERSION,
      document_id: parseId("doc-1"),
      project_id: parseId("proj-1"),
      title: "Test",
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z",
      pages,
      active_branch: null,
      revision: 1,
    },
    tokens: [],
    components: [],
  };
}

describe("Document v1 schema", () => {
  it("accepts a valid minimal document", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const result = validate(doc);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.manifest.format_version).toBe(FORMAT_VERSION);
  });

  it("rejects empty id", () => {
    expect(() => parseId("")).toThrow();
  });

  it("rejects id longer than 128 chars", () => {
    expect(() => parseId("x".repeat(200))).toThrow();
  });

  it("roundtrips through JSON", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const json = toJson(doc);
    const back = fromJson(json);
    expect(back).toEqual(doc);
  });

  it("rejects dangling root reference", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root", "missing"]);
    const doc = makeDocument([page]);
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("DANGLING_REFERENCE");
  });

  it("rejects non-finite geometry", () => {
    const root = makeRect("root", { geometry: { x: NaN, y: 0, width: 10, height: 10, rotation: 0 } });
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NONFINITE_GEOMETRY");
  });

  it("rejects negative dimension", () => {
    const root = makeRect("root", { geometry: { x: 0, y: 0, width: -5, height: 10, rotation: 0 } });
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_DIMENSION");
  });

  it("rejects duplicate page id", () => {
    const root = makeRect("root");
    const page1 = makePage("page-1", [root], ["root"]);
    const page2 = makePage("page-1", [], []);
    const doc = makeDocument([page1, page2]);
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("DUPLICATE_ID");
  });

  it("rejects hierarchy cycle", () => {
    const a = makeRect("a", { parent_id: parseId("b"), children: [parseId("b")] });
    const b = makeRect("b", { parent_id: parseId("a"), children: [parseId("a")] });
    const page = makePage("page-1", [a, b], ["a"]);
    const doc = makeDocument([page]);
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("HIERARCHY_CYCLE");
  });

  it("rejects dangling child reference", () => {
    const root = makeRect("root", { children: [parseId("missing")] });
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("DANGLING_REFERENCE");
  });

  it("rejects token alias cycle", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const a: Token = {
      id: parseId("token-a"),
      name: "A",
      kind: { kind: "color" },
      value: { r: 0, g: 0, b: 0, a: 255 },
      alias: parseId("token-b"),
    };
    const b: Token = {
      id: parseId("token-b"),
      name: "B",
      kind: { kind: "color" },
      value: { r: 0, g: 0, b: 0, a: 255 },
      alias: parseId("token-a"),
    };
    const doc = { ...makeDocument([page]), tokens: [a, b] };
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ALIAS_CYCLE");
  });

  it("rejects unknown token alias", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const t: Token = {
      id: parseId("token-t"),
      name: "T",
      kind: { kind: "color" },
      value: {},
      alias: parseId("missing-token"),
    };
    const doc = { ...makeDocument([page]), tokens: [t] };
    const result = validate(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("UNKNOWN_ALIAS");
  });

  it("accepts valid token with no alias", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const t: Token = {
      id: parseId("token-t"),
      name: "T",
      kind: { kind: "color" },
      value: { r: 0, g: 0, b: 0, a: 255 },
      alias: null,
    };
    const doc = { ...makeDocument([page]), tokens: [t] };
    const result = validate(doc);
    expect(result.ok).toBe(true);
  });

  it("roundtrip preserves format version", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const json = toJson(doc);
    const back = fromJson(json);
    expect(back.manifest.format_version).toBe(FORMAT_VERSION);
  });

  it("migrate keeps current version unchanged", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const doc = makeDocument([page]);
    const migrated = migrate(doc);
    expect(migrated.manifest.format_version).toBe(FORMAT_VERSION);
    expect(migrated.manifest.revision).toBe(doc.manifest.revision);
  });

  it("migrate bumps older format version", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const base = makeDocument([page]);
    const doc: Document = {
      ...base,
      manifest: { ...base.manifest, format_version: 0 as unknown as 1 },
    };
    const migrated = migrate(doc);
    expect(migrated.manifest.format_version).toBe(FORMAT_VERSION);
    expect(migrated.manifest.revision).toBe(2);
  });
});
