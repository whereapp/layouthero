import { describe, it, expect } from "vitest";
import { parseId, type Document, type Node, type Page, type Layout } from "./index";
import { analyzeNodeLayoutDiagnostics } from "./layout";

function makeRect(idValue: string, overrides: Partial<Node> = {}): Node {
  return {
    id: parseId(idValue),
    kind: overrides.kind ?? "rect",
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
    text: overrides.text ?? null,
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
      format_version: 1,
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

const ROW_LAYOUT: Layout = { kind: "row", gap: 8, align: "start", padding: { top: 0, right: 0, bottom: 0, left: 0 } };

describe("Layout engine bug reproduction — M2-01/C2-01", () => {
  describe("Nested Fill", () => {
    it("detects fill inside fill inside hug parent (chain of 3)", () => {
      const grandparent = makeRect("gp", {
        size_mode: ["hug", "fixed"],
        layout: ROW_LAYOUT,
        children: [parseId("parent")],
      });
      const parent = makeRect("parent", {
        parent_id: parseId("gp"),
        size_mode: ["fill", "fixed"],
        layout: ROW_LAYOUT,
        children: [parseId("child")],
        geometry: { x: 0, y: 0, width: 200, height: 40, rotation: 0 },
      });
      const child = makeRect("child", {
        parent_id: parseId("parent"),
        size_mode: ["fill", "fixed"],
        min: [0, 0],
        max: [100, 100],
      });
      const doc = makeDocument([makePage("p1", [grandparent, parent, child], ["gp"])]);
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "child");
      // Fill inside Fill inside Hug should be flagged as FILL_IN_HUG_PARENT transitively
      const hasFillInHug = diags.some((d) => d.code === "FILL_IN_HUG_PARENT");
      expect(hasFillInHug).toBe(true);
    });
    it("detects direct fill inside hug parent", () => {
      const parent = makeRect("parent", {
        size_mode: ["hug", "fixed"],
        layout: ROW_LAYOUT,
        children: [parseId("child")],
      });
      const child = makeRect("child", {
        parent_id: parseId("parent"),
        size_mode: ["fill", "fixed"],
        min: [0, 0],
        max: [100, 100],
      });
      const doc = makeDocument([makePage("p1", [parent, child], ["parent"])]);
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "child");
      expect(diags.some((d) => d.code === "FILL_IN_HUG_PARENT")).toBe(true);
    });
    it("does NOT flag fill inside fixed parent", () => {
      const parent = makeRect("parent", {
        size_mode: ["fixed", "fixed"],
        layout: ROW_LAYOUT,
        children: [parseId("child")],
        geometry: { x: 0, y: 0, width: 200, height: 40, rotation: 0 },
      });
      const child = makeRect("child", {
        parent_id: parseId("parent"),
        size_mode: ["fill", "fixed"],
        min: [0, 0],
        max: [100, 100],
      });
      const doc = makeDocument([makePage("p1", [parent, child], ["parent"])]);
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "child");
      expect(diags.some((d) => d.code === "FILL_IN_HUG_PARENT")).toBe(false);
    });
  });

  describe("Padding overflow detection", () => {
    it("detects padding exceeding container size", () => {
      const padded = makeRect("n1", {
        layout: {
          kind: "row",
          gap: 0,
          align: "start",
          padding: { top: 60, right: 60, bottom: 60, left: 60 },
        },
        size_mode: ["fixed", "fixed"],
        geometry: { x: 0, y: 0, width: 100, height: 50, rotation: 0 },
        min: [0, 0],
        max: [200, 100],
      });
      const doc = makeDocument([makePage("p1", [padded], ["n1"])]);
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "n1");
      expect(diags.some((d) => d.code === "PADDING_EXCEEDS_SIZE")).toBe(true);
    });
    it("does not flag padding within container size", () => {
      const node = makeRect("n1", {
        layout: {
          kind: "row",
          gap: 0,
          align: "start",
          padding: { top: 10, right: 10, bottom: 10, left: 10 },
        },
        size_mode: ["fixed", "fixed"],
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0 },
        min: [0, 0],
        max: [200, 200],
      });
      const doc = makeDocument([makePage("p1", [node], ["n1"])]);
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "n1");
      expect(diags.some((d) => d.code === "PADDING_EXCEEDS_SIZE")).toBe(false);
    });
  });

  describe("Child min exceeds container max", () => {
    it("detects child min width exceeding container max width in row", () => {
      const parent = makeRect("parent", {
        layout: ROW_LAYOUT,
        size_mode: ["fixed", "fixed"],
        geometry: { x: 0, y: 0, width: 100, height: 50, rotation: 0 },
        min: [0, 0],
        max: [100, 100],
        children: [parseId("child")],
      });
      const child = makeRect("child", {
        parent_id: parseId("parent"),
        size_mode: ["fixed", "fixed"],
        geometry: { x: 0, y: 0, width: 150, height: 30, rotation: 0 },
        min: [150, 0],
        max: [200, 100],
      });
      const doc = makeDocument([makePage("p1", [parent, child], ["parent"])]);
      // CHILD_MIN_EXCEEDS_CONTAINER is reported for the PARENT node
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "parent");
      expect(diags.some((d) => d.code === "CHILD_MIN_EXCEEDS_CONTAINER")).toBe(true);
    });
  });

  describe("Overflow detection", () => {
    it("detects horizontal overflow in row layout", () => {
      const parent = makeRect("parent", {
        layout: ROW_LAYOUT,
        size_mode: ["fixed", "fixed"],
        geometry: { x: 0, y: 0, width: 100, height: 50, rotation: 0 },
        min: [0, 0],
        max: [200, 100],
        children: [parseId("c1"), parseId("c2")],
      });
      const c1 = makeRect("c1", {
        parent_id: parseId("parent"),
        size_mode: ["fixed", "fixed"],
        geometry: { x: 0, y: 0, width: 80, height: 30, rotation: 0 },
        min: [0, 0],
        max: [100, 100],
      });
      const c2 = makeRect("c2", {
        parent_id: parseId("parent"),
        size_mode: ["fixed", "fixed"],
        geometry: { x: 80, y: 0, width: 40, height: 30, rotation: 0 },
        min: [0, 0],
        max: [100, 100],
      });
      const doc = makeDocument([makePage("p1", [parent, c1, c2], ["parent"])]);
      // Overflow diagnostics are reported for the PARENT node
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "parent");
      const hasOverflow = diags.some((d) => d.code === "OVERFLOW_HORIZONTAL" || d.code === "OVERFLOW_BOTH");
      expect(hasOverflow).toBe(true);
    });
  });

  describe("Invalid constraints", () => {
    it("detects min exceeding max", () => {
      const node = makeRect("n1", { min: [100, 100], max: [10, 10] });
      const doc = makeDocument([makePage("p1", [node], ["n1"])]);
      const diags = analyzeNodeLayoutDiagnostics(doc, "p1", "n1");
      expect(diags.some((d) => d.code === "INVALID_CONSTRAINT")).toBe(true);
    });
  });
});
