import { describe, it, expect } from "vitest";
import type { Document, Geometry, Id, Layout, SizeMode } from "@layouthero/core";
import {
  LayoutEngine,
  runLayoutOnDocument,
  buildDisplayList,
  hitTest,
  encodePNG,
} from "./index";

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

describe("DisplayList", () => {
  it("builds ops from resolved nodes", () => {
    const child = node("child", { x: 10, y: 20, width: 100, height: 50, rotation: 0 }, { kind: "none" });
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

    const list = buildDisplayList(result.nodes, 800, 600);
    expect(list.width).toBe(800);
    expect(list.height).toBe(600);
    expect(list.ops.length).toBe(2);
    const rootOp = list.ops.find((o) => o.kind === "rect" && o.nodeId.value === "root");
    expect(rootOp).toBeDefined();
    if (!rootOp || rootOp.kind !== "rect") throw new Error("unexpected");
    expect(rootOp.x).toBe(0);
    expect(rootOp.y).toBe(0);
    expect(rootOp.width).toBe(300);
    expect(rootOp.height).toBe(200);
  });
});

describe("HitTest", () => {
  it("returns null for point outside all nodes", () => {
    const root = node("root", { x: 0, y: 0, width: 100, height: 100, rotation: 0 }, { kind: "none" });
    const engine = new LayoutEngine(800, 600);
    engine.addNode(root, null);
    const result = engine.runLayout([id("root")]);

    const hit = hitTest(result.nodes, 999, 999);
    expect(hit.nodeId).toBeNull();
    expect(hit.box).toBeNull();
  });

  it("hits a node containing the point", () => {
    const root = node("root", { x: 0, y: 0, width: 100, height: 100, rotation: 0 }, { kind: "none" });
    const engine = new LayoutEngine(800, 600);
    engine.addNode(root, null);
    const result = engine.runLayout([id("root")]);

    const hit = hitTest(result.nodes, 50, 50);
    expect(hit.nodeId).not.toBeNull();
    expect(hit.nodeId!.value).toBe("root");
    expect(hit.box).not.toBeNull();
  });

  it("returns topmost node for overlapping boxes", () => {
    const bottom = node("bottom", { x: 0, y: 0, width: 100, height: 100, rotation: 0 }, { kind: "none" });
    const top = node("top", { x: 25, y: 25, width: 50, height: 50, rotation: 0 }, { kind: "none" });
    top.parent_id = id("root");
    bottom.parent_id = id("root");
    const root = node(
      "root",
      { x: 0, y: 0, width: 100, height: 100, rotation: 0 },
      { kind: "none" },
      ["fixed", "fixed"],
      [0, 0],
      [10000, 10000],
      ["bottom", "top"],
    );
    const engine = new LayoutEngine(800, 600);
    engine.addNode(root, null);
    engine.addNode(bottom, id("root"));
    engine.addNode(top, id("root"));
    const result = engine.runLayout([id("root")]);

    const hit = hitTest(result.nodes, 40, 40);
    expect(hit.nodeId!.value).toBe("top");
  });
});

describe("PNG export", () => {
  it("encodes a valid PNG from a display list", () => {
    const root = node("root", { x: 0, y: 0, width: 50, height: 50, rotation: 0 }, { kind: "none" });
    const engine = new LayoutEngine(100, 100);
    engine.addNode(root, null);
    const result = engine.runLayout([id("root")]);

    const list = buildDisplayList(result.nodes, 100, 100);
    const png = encodePNG(list);

    // PNG signature
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    // IHDR chunk present
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    // IEND chunk present at end (type field is last 12-4=8 bytes from end)
    expect(png.toString("ascii", png.length - 8, png.length - 4)).toBe("IEND");
    expect(png.length).toBeGreaterThan(100);
  });
});
