/**
 * @vitest-environment node
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeNodeLayoutDiagnostics,
  DocumentStore,
  fromJson,
  PINNED_FONT_ID,
  setLayoutBatch,
} from "@layouthero/core";
import { applyCanvasCommand } from "./connectCanvas.ts";
import { createEllipseCommand, createRectCommand, createTextCommand } from "./frameCommand.ts";
import { updateNodeCommand } from "./nodeCommand.ts";
import { topmostSelectable } from "./selection.ts";
import {
  assertWasmBytes,
  loadCanvasRenderer,
  openCanvasRenderer,
  wasmMissingDiagnostic,
} from "./wasmArtifact.ts";

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixturePath = path.join(repoDir, "benchmarks/native/adapter/fixtures/m1-04-rects.json");
const wasmPath = path.join(repoDir, "target/wasm32-unknown-unknown/release/lh_adapter.wasm");
const wasmReady = fs.existsSync(wasmPath);

describe("wasm artifact diagnostics", () => {
  it("rejects an empty or non-wasm payload before instantiation", async () => {
    expect(wasmMissingDiagnostic(404)).toMatch(/HTTP 404/);
    expect(wasmMissingDiagnostic(404)).toMatch(/copy-wasm\.mjs/);
    await expect(openCanvasRenderer(new Uint8Array())).rejects.toThrow(/empty or truncated/);
    await expect(openCanvasRenderer(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).rejects.toThrow(
      /not a WebAssembly/,
    );
    assertWasmBytes(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
  });

  it("reports a failed fetch without pretending the renderer opened", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => new Response("missing", { status: 404 });
    try {
      await expect(loadCanvasRenderer()).rejects.toThrow(/HTTP 404/);
    } finally {
      globalThis.fetch = original;
    }
  });
});

const withWasm = wasmReady ? describe : describe.skip;

withWasm("real lh_adapter.wasm hit testing", () => {
  it("matches the renderer at the edges of a clipping frame", async () => {
    const fixture = path.join(repoDir, "benchmarks/native/adapter/fixtures/c1-04-text-shapes.json");
    const document = fromJson(fs.readFileSync(fixture, "utf8"));
    const page = document.manifest.pages[0]!;
    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    try {
      const scene = renderer.projectShapes(document, 360, 240);
      for (const [x, y] of [[259, 183], [260, 183], [259, 184], [265, 185]] as const) {
        expect(topmostSelectable(page, scene.nodes, x, y).id).toBe(renderer.hitTest(x, y));
      }
      expect(topmostSelectable(page, scene.nodes, 259, 183).id).toBe("clip_child_rect");
      expect(topmostSelectable(page, scene.nodes, 265, 185).id).not.toBe("clip_child_rect");
    } finally {
      renderer.dispose();
    }
  });

  it("matches the renderer hit and skips locked or hidden nodes", async () => {
    expect(fs.existsSync(wasmPath), `missing wasm ${wasmPath}`).toBe(true);
    const document = fromJson(fs.readFileSync(fixturePath, "utf8"));
    const page = document.manifest.pages[0]!;
    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    try {
      const scene = renderer.project(document, 160, 120);
      expect(renderer.hitTest(50, 30)).toBe("card");
      expect(topmostSelectable(page, scene.nodes, 50, 30).id).toBe("card");

      expect(renderer.hitTest(22, 66)).toBe("badge");
      const locked = topmostSelectable(page, scene.nodes, 22, 66);
      expect(locked.id).toBe("canvas");
      expect(locked.blockedId).toBe("badge");
      expect(locked.reason).toBe("locked");

      expect(renderer.hitTest(144, 8)).toBe("canvas");
      expect(topmostSelectable(page, scene.nodes, 144, 8).id).toBe("canvas");
      expect(scene.nodes.find((node) => node.id === "ghost")?.painted).toBe(false);
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("projects ellipses and created text via projectShapes without mixing layer name and characters", async () => {
    const ellipseFixture = path.join(repoDir, "benchmarks/native/adapter/fixtures/m1-09-ellipse.json");
    const document = fromJson(fs.readFileSync(ellipseFixture, "utf8"));
    const store = new DocumentStore({ document });
    const pageId = store.getDocument().manifest.pages[0]!.id.value;

    const ellipseBuilt = createEllipseCommand({
      document: store.getDocument(),
      pageId,
      name: "Elipsa 1",
      geometry: { x: 100, y: 60, width: 40, height: 40 },
    });
    expect(ellipseBuilt.ok).toBe(true);
    if (!ellipseBuilt.ok) return;
    expect(applyCanvasCommand(store, ellipseBuilt.batch).ok).toBe(true);

    const textBuilt = createTextCommand({
      document: store.getDocument(),
      pageId,
      name: "Warstwa-bez-treści",
      geometry: { x: 16, y: 10, width: 80, height: 40 },
    });
    expect(textBuilt.ok).toBe(true);
    if (!textBuilt.ok) return;
    expect(applyCanvasCommand(store, textBuilt.batch).ok).toBe(true);

    const updated = updateNodeCommand({
      document: store.getDocument(),
      pageId,
      id: textBuilt.nodeId,
      patch: { text: { characters: "O", font_size: 28, font_id: PINNED_FONT_ID } },
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(applyCanvasCommand(store, updated.batch).ok).toBe(true);

    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    try {
      const latest = store.getDocument();
      const latestPage = latest.manifest.pages[0]!;
      const scene = renderer.projectShapes(latest, 160, 120);
      expect(scene.diagnostics.filter((d) => d.nodeId === ellipseBuilt.nodeId || d.nodeId === textBuilt.nodeId)).toEqual([]);
      expect(scene.nodes.find((n) => n.id === ellipseBuilt.nodeId)?.painted).toBe(true);
      expect(scene.nodes.find((n) => n.id === textBuilt.nodeId)?.painted).toBe(true);

      // Corner of ellipse bounding box misses the inscribed ellipse in both Rust and JS hit testing
      expect(renderer.hitTest(101, 61)).not.toBe(ellipseBuilt.nodeId);
      expect(topmostSelectable(latestPage, scene.nodes, 101, 61).id).not.toBe(ellipseBuilt.nodeId);
      expect(renderer.hitTest(120, 80)).toBe(ellipseBuilt.nodeId);
      expect(topmostSelectable(latestPage, scene.nodes, 120, 80).id).toBe(ellipseBuilt.nodeId);
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("matches all expected hit points on c1-04-text-shapes and m1-04-rects and updates bounds without stale geometry after drag/resize", async () => {
    const c104Doc = fromJson(
      fs.readFileSync(path.join(repoDir, "benchmarks/native/adapter/fixtures/c1-04-text-shapes.json"), "utf8"),
    );
    const c104Expected = JSON.parse(
      fs.readFileSync(path.join(repoDir, "benchmarks/native/adapter/fixtures/c1-04-text-shapes.expected.json"), "utf8"),
    ) as { hit: Array<{ x: number; y: number; id: string | null }> };

    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    try {
      const c104Scene = renderer.projectShapes(c104Doc, 360, 240);
      const c104Page = c104Doc.manifest.pages[0]!;
      for (const probe of c104Expected.hit) {
        expect(renderer.hitTest(probe.x, probe.y)).toBe(probe.id);
        expect(topmostSelectable(c104Page, c104Scene.nodes, probe.x, probe.y).id).toBe(probe.id);
      }

      // Move and resize a newly created rect, then re-project: old bounds must miss, new bounds must hit (no stale bounds)
      const baseDoc = fromJson(fs.readFileSync(fixturePath, "utf8"));
      const store = new DocumentStore({ document: baseDoc });
      const pageId = store.getDocument().manifest.pages[0]!.id.value;
      const created = createRectCommand({
        document: store.getDocument(),
        pageId,
        name: "Movable",
        geometry: { x: 180, y: 10, width: 40, height: 30 },
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(applyCanvasCommand(store, created.batch).ok).toBe(true);

      const s1 = renderer.projectShapes(store.getDocument(), 320, 200);
      expect(renderer.hitTest(200, 25)).toBe(created.nodeId);
      expect(topmostSelectable(store.getDocument().manifest.pages[0]!, s1.nodes, 200, 25).id).toBe(created.nodeId);

      const moved = updateNodeCommand({
        document: store.getDocument(),
        pageId,
        id: created.nodeId,
        patch: { geometry: { x: 240, y: 70, width: 60, height: 50, rotation: 0 } },
      });
      expect(moved.ok).toBe(true);
      if (!moved.ok) return;
      expect(applyCanvasCommand(store, moved.batch).ok).toBe(true);

      const s2 = renderer.projectShapes(store.getDocument(), 320, 200);
      expect(s2.revision).toBe(s1.revision + 1);
      expect(s2.nodes.find((n) => n.id === created.nodeId)).toMatchObject({ x: 240, y: 70, width: 60, height: 50 });
      // Old center (200, 25) must now miss
      expect(renderer.hitTest(200, 25)).toBeNull();
      expect(topmostSelectable(store.getDocument().manifest.pages[0]!, s2.nodes, 200, 25).id).toBeNull();
      // New center (270, 95) and resized corner (299, 119) must hit; half-open (300, 119) must miss
      expect(renderer.hitTest(270, 95)).toBe(created.nodeId);
      expect(topmostSelectable(store.getDocument().manifest.pages[0]!, s2.nodes, 270, 95).id).toBe(created.nodeId);
      expect(topmostSelectable(store.getDocument().manifest.pages[0]!, s2.nodes, 299, 119).id).toBe(created.nodeId);
      expect(topmostSelectable(store.getDocument().manifest.pages[0]!, s2.nodes, 300, 119).id).toBeNull();
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("projects C2-03 component instances with variants, overrides, and hit testing via lh_adapter.wasm", async () => {
    const c203Path = path.join(repoDir, "docs/competitive/evidence/C2-03/component-fixtures.json");
    const doc = fromJson(fs.readFileSync(c203Path, "utf8"));
    doc.manifest.pages = [doc.manifest.pages[0]!];
    const page = doc.manifest.pages[0]!;
    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    try {
      const scene = renderer.projectShapes(doc, 1280, 720);
      expect(scene.diagnostics.filter((d) => d.code !== "UNSUPPORTED_CORNER_RADIUS")).toEqual([]);
      const btnBox = scene.nodes.find((n) => n.id === "inst-btn-1")!;
      const cardBox = scene.nodes.find((n) => n.id === "inst-card-1")!;
      expect(btnBox.painted).toBe(true);
      expect(cardBox.painted).toBe(true);
      const btnCx = btnBox.x + btnBox.width / 2;
      const btnCy = btnBox.y + btnBox.height / 2;
      const cardCx = cardBox.x + cardBox.width / 2;
      const cardCy = cardBox.y + cardBox.height / 2;
      expect(renderer.hitTest(btnCx, btnCy)).toBe("inst-btn-1");
      expect(topmostSelectable(page, scene.nodes, btnCx, btnCy).id).toBe("inst-btn-1");
      expect(renderer.hitTest(cardCx, cardCy)).toBe("inst-card-1");
      expect(topmostSelectable(page, scene.nodes, cardCx, cardCy).id).toBe("inst-card-1");
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("projects wrap and grid edits via WASM across 4 widths and restores via undo/redo", async () => {
    const baseDoc = fromJson(fs.readFileSync(fixturePath, "utf8"));
    const store = new DocumentStore({ document: baseDoc });
    const pageId = store.getDocument().manifest.pages[0]!.id.value;

    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    try {
      const beforeScene = renderer.projectShapes(store.getDocument(), 390, 240);
      const beforeHash = beforeScene.layoutContentHash;

      // Switch root "canvas" frame to wrap and test 4 widths
      const wrapRes = applyCanvasCommand(
        store,
        setLayoutBatch(store.getDocument(), { value: "canvas" }, {
          kind: "wrap",
          gap: 12,
          row_gap: 10,
          padding: { top: 8, right: 8, bottom: 8, left: 8 },
          align: "start",
        }),
      );
      expect(wrapRes.ok).toBe(true);
      const wrap320 = renderer.projectShapes(store.getDocument(), 320, 240);
      const wrap1440 = renderer.projectShapes(store.getDocument(), 1440, 240);
      expect(wrap320.diagnostics.filter((d) => d.code === "UNSUPPORTED_FIELD" || d.nodeId === "canvas")).toEqual([]);
      expect(wrap1440.diagnostics.filter((d) => d.code === "UNSUPPORTED_FIELD" || d.nodeId === "canvas")).toEqual([]);
      expect(wrap320.layoutContentHash).not.toBe(beforeHash);

      // Switch to 2-col grid and verify diagnostics on narrow fixed height
      const gridRes = applyCanvasCommand(
        store,
        setLayoutBatch(store.getDocument(), { value: "canvas" }, {
          kind: "grid",
          columns: 2,
          gap: 12,
          row_gap: 8,
          padding: { top: 8, right: 8, bottom: 8, left: 8 },
          align: "justify",
        }),
      );
      expect(gridRes.ok).toBe(true);
      for (const width of [320, 390, 768, 1440]) {
        const scene = renderer.projectShapes(store.getDocument(), width, 240);
        expect(scene.diagnostics.filter((d) => d.code === "UNSUPPORTED_FIELD" || d.nodeId === "canvas")).toEqual([]);
        const diags = analyzeNodeLayoutDiagnostics(store.getDocument(), pageId, "canvas", scene.nodes);
        expect(diags.some((d) => d.code === "INVALID_CONSTRAINT")).toBe(false);
      }

      // Undo back to original fixture layout and verify WASM hash matches beforeHash
      expect(store.undo().ok).toBe(true);
      expect(store.undo().ok).toBe(true);
      const undoneScene = renderer.projectShapes(store.getDocument(), 390, 240);
      expect(undoneScene.layoutContentHash).toBe(beforeHash);
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("projects C2-01 wrap/grid oracle fixture against independent expected geometry, overflow, and undo across 4 widths", async () => {
    const c2FixturePath = path.join(repoDir, "docs/competitive/evidence/C2-01/layout-oracle-fixture.json");
    const c2ExpectedPath = path.join(repoDir, "docs/competitive/evidence/C2-01/layout-oracle.expected.json");
    const doc = fromJson(fs.readFileSync(c2FixturePath, "utf8"));
    const expected = JSON.parse(fs.readFileSync(c2ExpectedPath, "utf8")) as {
      toleranceCssPx: number;
      widths: Record<
        string,
        {
          overflowSummary: { horizontal: string[]; vertical: string[]; both: string[]; total_overflow_count: number };
          nodes: Record<string, { x: number; y: number; width: number; height: number; overflow: string }>;
        }
      >;
    };

    const store = new DocumentStore({ document: doc });
    const pageId = store.getDocument().manifest.pages[0]!.id.value;
    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));

    try {
      const baselineHashes = new Map<number, string>();
      for (const width of [320, 390, 768, 1440] as const) {
        const scene = renderer.projectShapes(store.getDocument(), width, 1000);
        baselineHashes.set(width, scene.layoutContentHash);
        const expWidth = expected.widths[String(width)]!;
        const byId = new Map(scene.nodes.map((n) => [n.id, n]));
        expect(byId.size).toBe(Object.keys(expWidth.nodes).length);

        for (const [nodeId, expBox] of Object.entries(expWidth.nodes)) {
          const got = byId.get(nodeId);
          expect(got, `missing node ${nodeId} at ${width}`).toBeDefined();
          expect(Math.abs(got!.x - expBox.x)).toBeLessThanOrEqual(expected.toleranceCssPx);
          expect(Math.abs(got!.y - expBox.y)).toBeLessThanOrEqual(expected.toleranceCssPx);
          expect(Math.abs(got!.width - expBox.width)).toBeLessThanOrEqual(expected.toleranceCssPx);
          expect(Math.abs(got!.height - expBox.height)).toBeLessThanOrEqual(expected.toleranceCssPx);
        }

        const contentColDiags = analyzeNodeLayoutDiagnostics(store.getDocument(), pageId, "content-col", scene.nodes);
        if (width === 320 || width === 390) {
          expect(contentColDiags.some((d) => d.code === "OVERFLOW_HORIZONTAL")).toBe(true);
        } else {
          expect(contentColDiags.some((d) => d.code.startsWith("OVERFLOW_"))).toBe(false);
        }
      }

      // Mutate `tag-a` width 70 -> 100 (triggers wrap break inside grid-card-1 at 390px).
      const tagCmd = updateNodeCommand({
        document: store.getDocument(),
        pageId,
        id: "tag-a",
        patch: { geometry: { x: 0, y: 0, width: 100, height: 20, rotation: 0 } },
      });
      expect(tagCmd.ok).toBe(true);
      if (tagCmd.ok) expect(applyCanvasCommand(store, tagCmd.batch).ok).toBe(true);

      const scene390 = renderer.projectShapes(store.getDocument(), 390, 1000);
      expect(scene390.layoutContentHash).not.toBe(baselineHashes.get(390));
      const tagsBox390 = scene390.nodes.find((n) => n.id === "grid-card-1-tags")!;
      expect(Math.abs(tagsBox390.height - 54)).toBeLessThanOrEqual(0.01);
      const gridCard390 = scene390.nodes.find((n) => n.id === "grid-card-1")!;
      expect(Math.abs(gridCard390.height - 70)).toBeLessThanOrEqual(0.01);
      for (const width of [320, 390, 768, 1440] as const) {
        const editedScene = renderer.projectShapes(store.getDocument(), width, 1000);
        const editExp = (expected as unknown as {
          incrementalEdits: { tagAWidth100: Record<string, Record<string, Partial<{ x: number; y: number; width: number; height: number }>>> };
        }).incrementalEdits.tagAWidth100[String(width)]!;
        for (const [nid, patch] of Object.entries(editExp)) {
          const got = editedScene.nodes.find((n) => n.id === nid)!;
          if (patch.x !== undefined) expect(Math.abs(got.x - patch.x)).toBeLessThanOrEqual(expected.toleranceCssPx);
          if (patch.y !== undefined) expect(Math.abs(got.y - patch.y)).toBeLessThanOrEqual(expected.toleranceCssPx);
          if (patch.width !== undefined) expect(Math.abs(got.width - patch.width)).toBeLessThanOrEqual(expected.toleranceCssPx);
          if (patch.height !== undefined) expect(Math.abs(got.height - patch.height)).toBeLessThanOrEqual(expected.toleranceCssPx);
        }
      }

      // Constrain `grid-section` to fixed height 60 and verify OVERFLOW_VERTICAL diagnostic.
      const gridOverflowCmd = updateNodeCommand({
        document: store.getDocument(),
        pageId,
        id: "grid-section",
        patch: {
          size_mode: ["fill", "fixed"],
          geometry: { x: 0, y: 0, width: 320, height: 60, rotation: 0 },
        },
      });
      expect(gridOverflowCmd.ok).toBe(true);
      if (gridOverflowCmd.ok) expect(applyCanvasCommand(store, gridOverflowCmd.batch).ok).toBe(true);

      const overflowScene390 = renderer.projectShapes(store.getDocument(), 390, 1000);
      const gridDiags = analyzeNodeLayoutDiagnostics(
        store.getDocument(),
        pageId,
        "grid-section",
        overflowScene390.nodes,
      );
      expect(gridDiags.some((d) => d.code === "OVERFLOW_VERTICAL")).toBe(true);

      // Undo both edits and verify exact WASM hash restoration across all 4 widths.
      expect(store.undo().ok).toBe(true);
      expect(store.undo().ok).toBe(true);
      for (const width of [320, 390, 768, 1440] as const) {
        const restored = renderer.projectShapes(store.getDocument(), width, 1000);
        expect(restored.layoutContentHash).toBe(baselineHashes.get(width));
      }

      // Redo restores the tag-a edit.
      expect(store.redo().ok).toBe(true);
      expect(renderer.projectShapes(store.getDocument(), 390, 1000).layoutContentHash).toBe(
        scene390.layoutContentHash,
      );
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("matches PF01 nested Fill boxes in WASM across widths and restores them after axis change undo", async () => {
    const fixture = path.join(repoDir, "docs/production-plan/evidence/M2-01-PF01/nested-fill-fixture.json");
    const document = fromJson(fs.readFileSync(fixture, "utf8"));
    const expectedByWidth = {
      320: { root: 320, child: 288, grandchild: 264 },
      390: { root: 390, child: 358, grandchild: 334 },
      768: { root: 768, child: 736, grandchild: 712 },
      1440: { root: 1440, child: 1408, grandchild: 1384 },
    } as const;
    const viewportHeight = 400;
    const store = new DocumentStore({ document });
    const pageId = store.getDocument().manifest.pages[0]!.id.value;
    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));

    try {
      const baselineHashes = new Map<number, string>();
      for (const width of [320, 390, 768, 1440] as const) {
        const scene = renderer.projectShapes(store.getDocument(), width, viewportHeight);
        baselineHashes.set(width, scene.layoutContentHash);
        const expected = expectedByWidth[width];
        const boxes = new Map(scene.nodes.map((node) => [node.id, node]));
        expect(boxes.get("root")?.width).toBe(expected.root);
        expect(boxes.get("fill-child")?.width).toBe(expected.child);
        expect(boxes.get("grandchild")?.width).toBe(expected.grandchild);
      }

      const changed = applyCanvasCommand(
        store,
        setLayoutBatch(store.getDocument(), { value: "fill-child" }, {
          kind: "column",
          gap: 0,
          padding: { top: 12, right: 12, bottom: 12, left: 12 },
          align: "start",
        }),
      );
      expect(changed.ok).toBe(true);
      for (const width of [320, 390, 768, 1440] as const) {
        renderer.projectShapes(store.getDocument(), width, viewportHeight);
      }
      expect(store.undo().ok).toBe(true);
      for (const width of [320, 390, 768, 1440] as const) {
        const restored = renderer.projectShapes(store.getDocument(), width, viewportHeight);
        expect(restored.layoutContentHash).toBe(baselineHashes.get(width));
      }
    } finally {
      renderer.dispose();
    }
  }, 60_000);

  it("keeps nested Fill padding subtracted once across Row/Column/Wrap/Grid and undo/redo, matching native hash", async () => {
    const pfFixturePath = path.join(
      repoDir,
      "docs/production-plan/evidence/M2-01-PF01/nested-fill-fixture.json",
    );
    const pfExpectedPath = path.join(
      repoDir,
      "docs/production-plan/evidence/M2-01-PF01/nested-fill.expected.json",
    );
    const doc = fromJson(fs.readFileSync(pfFixturePath, "utf8"));
    const expected = JSON.parse(fs.readFileSync(pfExpectedPath, "utf8")) as {
      toleranceCssPx: number;
      widths: Record<
        string,
        {
          layoutContentHash: string;
          nodes: Record<string, { x: number; y: number; width: number; height: number }>;
        }
      >;
    };
    const store = new DocumentStore({ document: doc });
    const renderer = await openCanvasRenderer(new Uint8Array(fs.readFileSync(wasmPath)));
    const layoutFor = (kind: "row" | "column" | "wrap" | "grid", padding: number) => {
      const p = { top: padding, right: padding, bottom: padding, left: padding };
      if (kind === "row") {
        return { kind: "row" as const, gap: 0, padding: p, align: "start" as const };
      }
      if (kind === "column") {
        return { kind: "column" as const, gap: 0, padding: p, align: "start" as const };
      }
      if (kind === "wrap") {
        return {
          kind: "wrap" as const,
          gap: 0,
          row_gap: 0,
          padding: p,
          align: "start" as const,
        };
      }
      return {
        kind: "grid" as const,
        columns: 1,
        gap: 0,
        row_gap: 0,
        padding: p,
        align: "start" as const,
      };
    };
    const assertPf01 = (label: string) => {
      for (const width of [320, 390] as const) {
        const scene = renderer.projectShapes(store.getDocument(), width, 400);
        const expWidth = expected.widths[String(width)]!;
        expect(scene.layoutContentHash, `${label} hash at ${width}`).toBe(
          expWidth.layoutContentHash,
        );
        const byId = new Map(scene.nodes.map((node) => [node.id, node]));
        for (const [nodeId, expBox] of Object.entries(expWidth.nodes)) {
          const got = byId.get(nodeId);
          expect(got, `${label}: missing ${nodeId} at ${width}`).toBeDefined();
          expect(Math.abs(got!.x - expBox.x), `${label} ${nodeId}.x`).toBeLessThanOrEqual(
            expected.toleranceCssPx,
          );
          expect(Math.abs(got!.y - expBox.y), `${label} ${nodeId}.y`).toBeLessThanOrEqual(
            expected.toleranceCssPx,
          );
          expect(
            Math.abs(got!.width - expBox.width),
            `${label} ${nodeId}.width`,
          ).toBeLessThanOrEqual(expected.toleranceCssPx);
          expect(
            Math.abs(got!.height - expBox.height),
            `${label} ${nodeId}.height`,
          ).toBeLessThanOrEqual(expected.toleranceCssPx);
        }
      }
    };

    try {
      assertPf01("baseline");
      const changes: Array<{
        id: string;
        kind: "row" | "column" | "wrap" | "grid";
        padding: number;
      }> = [
        { id: "root", kind: "row", padding: 16 },
        { id: "root", kind: "wrap", padding: 16 },
        { id: "root", kind: "grid", padding: 16 },
        { id: "fill-child", kind: "column", padding: 12 },
        { id: "fill-child", kind: "wrap", padding: 12 },
        { id: "fill-child", kind: "grid", padding: 12 },
      ];
      for (const change of changes) {
        const res = applyCanvasCommand(
          store,
          setLayoutBatch(
            store.getDocument(),
            { value: change.id },
            layoutFor(change.kind, change.padding),
          ),
        );
        expect(res.ok, `${change.id} -> ${change.kind}`).toBe(true);
        assertPf01(`${change.id} ${change.kind}`);
      }

      for (let i = 0; i < changes.length; i += 1) {
        expect(store.undo().ok).toBe(true);
        assertPf01(`undo ${i + 1}`);
      }
      const restoredNodes = store.getDocument().manifest.pages[0]!.nodes;
      expect(restoredNodes.find((node) => node.id.value === "root")!.layout.kind).toBe("column");
      expect(restoredNodes.find((node) => node.id.value === "fill-child")!.layout.kind).toBe(
        "row",
      );

      expect(store.redo().ok).toBe(true);
      assertPf01("redo");
      expect(
        store.getDocument().manifest.pages[0]!.nodes.find((node) => node.id.value === "root")!
          .layout.kind,
      ).toBe("row");
    } finally {
      renderer.dispose();
    }
  }, 60_000);
});
