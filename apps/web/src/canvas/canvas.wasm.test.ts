/**
 * @vitest-environment node
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DocumentStore, fromJson, PINNED_FONT_ID } from "@layouthero/core";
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
});
