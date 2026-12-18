import { describe, it, expect } from "vitest";
import { parseId, type Document, type Node, type Page } from "@layouthero/core";
import { exportHtml, exportReact, isSupportedKind, isSupportedLayout } from "./index";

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

function makeDocument(pages: Page[], tokens: any[] = []): Document {
  return {
    manifest: {
      format_version: 1,
      document_id: parseId("doc-1"),
      project_id: parseId("proj-1"),
      title: "Test Document",
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z",
      pages,
      active_branch: null,
      revision: 1,
    },
    tokens,
    components: [],
  };
}

const ROW_LAYOUT = { kind: "row" as const, gap: 8, align: "start" as const, padding: { top: 0, right: 0, bottom: 0, left: 0 } };

describe("M4-02 export", () => {
  describe("isSupportedKind", () => {
    it("supports basic node kinds", () => {
      expect(isSupportedKind("frame")).toBe(true);
      expect(isSupportedKind("rect")).toBe(true);
      expect(isSupportedKind("text")).toBe(true);
      expect(isSupportedKind("image")).toBe(true);
    });
    it("rejects unsupported kinds", () => {
      expect(isSupportedKind("path")).toBe(false);
      expect(isSupportedKind("component")).toBe(false);
    });
  });

  describe("isSupportedLayout", () => {
    it("supports row and column", () => {
      expect(isSupportedLayout("row")).toBe(true);
      expect(isSupportedLayout("column")).toBe(true);
      expect(isSupportedLayout("none")).toBe(true);
    });
    it("rejects wrap/grid in alpha", () => {
      expect(isSupportedLayout("wrap")).toBe(false);
      expect(isSupportedLayout("grid")).toBe(false);
    });
  });

  describe("exportHtml", () => {
    it("produces valid HTML document", () => {
      const root = makeRect("root", {
        kind: "frame",
        geometry: { x: 0, y: 0, width: 1440, height: 900, rotation: 0 },
        layout: ROW_LAYOUT,
        size_mode: ["fixed", "fixed"],
        children: [parseId("child")],
      });
      const child = makeRect("child", {
        parent_id: parseId("root"),
        geometry: { x: 0, y: 0, width: 200, height: 100, rotation: 0 },
        size_mode: ["fixed", "fixed"],
        paint: { kind: "solid", r: 255, g: 0, b: 0, a: 255 },
      });
      const doc = makeDocument([makePage("p1", [root, child], ["root"])]);
      const result = exportHtml(doc, { format: "html", width: 1440 });
      expect(result.format).toBe("html");
      expect(result.revision).toBe(1);
      expect(result.supported).toBe(true);
      expect(result.files.length).toBeGreaterThan(0);
      const htmlFile = result.files.find((f) => f.path.endsWith(".html"));
      expect(htmlFile).toBeDefined();
      expect(htmlFile!.content).toContain("<!DOCTYPE html>");
      expect(htmlFile!.content).toContain("Test Document");
      expect(htmlFile!.content).toContain("lh-node");
      expect(htmlFile!.content).toContain("lh-id-root");
      expect(htmlFile!.content).toContain("lh-id-child");
    });
    it("includes CSS for nodes", () => {
      const root = makeRect("root", {
        kind: "frame",
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0 },
        layout: ROW_LAYOUT,
        size_mode: ["fixed", "fixed"],
      });
      const doc = makeDocument([makePage("p1", [root], ["root"])]);
      const result = exportHtml(doc, { format: "html" });
      const cssFile = result.files.find((f) => f.path.endsWith(".css"));
      expect(cssFile).toBeDefined();
      expect(cssFile!.content).toContain(".lh-root");
      expect(cssFile!.content).toContain("left: 0px");
      expect(cssFile!.content).toContain("top: 0px");
    });
    it("handles empty document", () => {
      const doc = makeDocument([makePage("p1", [], [])]);
      const result = exportHtml(doc, { format: "html" });
      expect(result.supported).toBe(true);
      expect(result.files.length).toBeGreaterThan(0);
    });
  });

  describe("exportReact", () => {
    it("produces valid React TSX", () => {
      const root = makeRect("root", {
        kind: "frame",
        geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0 },
        layout: ROW_LAYOUT,
        size_mode: ["fixed", "fixed"],
      });
      const doc = makeDocument([makePage("p1", [root], ["root"])]);
      const result = exportReact(doc, { format: "react" });
      expect(result.format).toBe("react");
      expect(result.supported).toBe(true);
      const tsxFile = result.files.find((f) => f.path.endsWith(".tsx"));
      expect(tsxFile).toBeDefined();
      expect(tsxFile!.content).toContain("export const LHroot");
      expect(tsxFile!.content).toContain("React");
      expect(tsxFile!.content).toContain("TokenContext");
    });
  });
});
