import { describe, it, expect } from "vitest";
import type { Document, Geometry, Id, Layout, SizeMode } from "@layouthero/core";
import { LayoutEngine, runLayoutOnDocument } from "./layout";

const idCache = new Map<string, Id>();
function id(value: string): Id {
  let cached = idCache.get(value);
  if (!cached) {
    cached = { value };
    idCache.set(value, cached);
  }
  return cached;
}

function node(
  idValue: string,
  geometry: Geometry,
  layout: Layout,
  sizeMode: SizeMode[] = ["fixed", "fixed"],
  min: [number, number] = [0, 0],
  max: [number, number] = [10000, 10000],
  children: string[] = [],
) {
  return {
    id: id(idValue),
    kind: "frame" as const,
    name: idValue,
    parent_id: null as { value: string } | null,
    children: children.map((c) => id(c)),
    visible: true,
    locked: false,
    geometry,
    layout,
    size_mode: sizeMode as [SizeMode, SizeMode],
    min,
    max,
    paint: { kind: "solid" as const, r: 0, g: 0, b: 0, a: 1 },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
  };
}

function page(idValue: string, nodes: ReturnType<typeof node>[], orderedRootIds: string[]) {
  return {
    id: id(idValue),
    name: idValue,
    nodes,
    ordered_root_ids: orderedRootIds.map((r) => id(r)),
  };
}

function doc(pages: ReturnType<typeof page>[]): Document {
  return {
    manifest: {
      format_version: 1,
      document_id: id("doc-1"),
      project_id: id("proj-1"),
      title: "test",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      pages,
      active_branch: null,
      revision: 1,
    },
    tokens: [],
    components: [],
  };
}

describe("LayoutEngine", () => {
  it("positions a single root node with viewport fill", () => {
    const root = node(
      "root",
      { x: 0, y: 0, width: 800, height: 600, rotation: 0 },
      { kind: "none" },
      ["fill", "fill"],
      [0, 0],
      [10000, 10000],
    );
    const engine = new LayoutEngine(1920, 1080);
    engine.addNode(root, null);
    const result = engine.runLayout([id("root")]);
    const box = result.nodes.get(id("root"));
    expect(box).toBeDefined();
    expect(box!.box.width).toBe(1920);
    expect(box!.box.height).toBe(1080);
    expect(result.affectedCount).toBeGreaterThan(0);
  });

  it("layouts a row of two fixed children", () => {
    const child1 = node("c1", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    const child2 = node("c2", { x: 0, y: 0, width: 200, height: 50, rotation: 0 }, { kind: "none" });
    const root = node(
      "root",
      { x: 0, y: 0, width: 500, height: 100, rotation: 0 },
      { kind: "row", gap: 10, padding: { top: 0, right: 0, bottom: 0, left: 0 }, align: "start" },
      ["hug", "fixed"],
      [0, 0],
      [10000, 10000],
      ["c1", "c2"],
    );
    child1.parent_id = id("root");
    child2.parent_id = id("root");

    const engine = new LayoutEngine(800, 600);
    engine.addNode(root, null);
    engine.addNode(child1, id("root"));
    engine.addNode(child2, id("root"));
    const result = engine.runLayout([id("root")]);

    const b1 = result.nodes.get(id("c1"));
    const b2 = result.nodes.get(id("c2"));
    expect(b1!.box.x).toBe(0);
    expect(b2!.box.x).toBe(110);
    expect(b2!.box.y).toBe(0);
  });

  it("layouts a column of two fixed children", () => {
    const child1 = node("c1", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    const child2 = node("c2", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    const root = node(
      "root",
      { x: 0, y: 0, width: 100, height: 200, rotation: 0 },
      { kind: "column", gap: 10, padding: { top: 0, right: 0, bottom: 0, left: 0 }, align: "start" },
      ["fixed", "hug"],
      [0, 0],
      [10000, 10000],
      ["c1", "c2"],
    );
    child1.parent_id = id("root");
    child2.parent_id = id("root");

    const engine = new LayoutEngine(800, 600);
    engine.addNode(root, null);
    engine.addNode(child1, id("root"));
    engine.addNode(child2, id("root"));
    const result = engine.runLayout([id("root")]);

    const b1 = result.nodes.get(id("c1"));
    const b2 = result.nodes.get(id("c2"));
    expect(b1!.box.y).toBe(0);
    expect(b2!.box.y).toBe(60);
    expect(b1!.box.x).toBe(0);
    expect(b2!.box.x).toBe(0);
  });

  it("runLayoutOnDocument builds a document correctly", () => {
    const child = node("child", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    child.parent_id = id("root");
    const root = node(
      "root",
      { x: 0, y: 0, width: 300, height: 200, rotation: 0 },
      { kind: "none" },
      ["fixed", "fixed"],
      [0, 0],
      [10000, 10000],
      ["child"],
    );
    const p = page("p1", [root, child], ["root"]);
    const result = runLayoutOnDocument(doc([p]), 800, 600);

    expect(result.nodes.size).toBe(2);
    const rootBox = result.nodes.get(id("root"));
    expect(rootBox!.box.width).toBe(300);
    expect(rootBox!.box.height).toBe(200);
    const childBox = result.nodes.get(id("child"));
    expect(childBox!.box.width).toBe(100);
    expect(childBox!.box.height).toBe(50);
    expect(result.contentHash).toBeDefined();
    expect(typeof result.contentHash).toBe("string");
  });

  it("content hash is deterministic", () => {
    const child = node("child", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    child.parent_id = id("root");
    const root = node(
      "root",
      { x: 0, y: 0, width: 300, height: 200, rotation: 0 },
      { kind: "none" },
      ["fixed", "fixed"],
      [0, 0],
      [10000, 10000],
      ["child"],
    );
    const p = page("p1", [root, child], ["root"]);
    const r1 = runLayoutOnDocument(doc([p]), 800, 600);
    const r2 = runLayoutOnDocument(doc([p]), 800, 600);
    expect(r1.contentHash).toBe(r2.contentHash);
  });

  it("content hash changes when geometry changes", () => {
    const child = node("child", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    child.parent_id = id("root");
    const root = node(
      "root",
      { x: 0, y: 0, width: 300, height: 200, rotation: 0 },
      { kind: "none" },
      ["fixed", "fixed"],
      [0, 0],
      [10000, 10000],
      ["child"],
    );
    const p = page("p1", [root, child], ["root"]);
    const r1 = runLayoutOnDocument(doc([p]), 800, 600);

    const rootBigger = node(
      "root",
      { x: 0, y: 0, width: 400, height: 200, rotation: 0 },
      { kind: "none" },
      ["fixed", "fixed"],
      [0, 0],
      [10000, 10000],
      ["child"],
    );
    const childBigger = node("child", { x: 0, y: 0, width: 100, height: 50, rotation: 0 }, { kind: "none" });
    childBigger.parent_id = id("root");
    const p2 = page("p1", [rootBigger, childBigger], ["root"]);
    const r2 = runLayoutOnDocument(doc([p2]), 800, 600);

    expect(r1.contentHash).not.toBe(r2.contentHash);
  });
});
