import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openRustRenderer } from "@layouthero/renderer";
import { expect, it } from "vitest";
import { parseRecoveryBundle } from "../storage/serialization.ts";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const evidence = join(repo, "docs/production-plan/evidence/M1-12");

it("renders the actual browser recovery export identically in native CLI and WASM", async () => {
  const bundle = parseRecoveryBundle(readFileSync(join(evidence, "recovery-export.json"), "utf8"));
  if (!bundle.ok) throw bundle.error;
  const { activeSnapshot: snapshot } = bundle.value.bundle;

  const scratch = mkdtempSync(join(tmpdir(), "layouthero-m1-12-"));
  const wasm = readFileSync(join(repo, "apps/web/dist/lh_adapter.wasm"));
  const renderer = await openRustRenderer(wasm);
  try {
    const width = 1280;
    const height = 720;
    const scene = renderer.project(bundle.value.activeDocument, width, height);
    expect(scene.revision).toBe(snapshot.documentRevision);
    expect(scene.nodes.some((node) => node.painted)).toBe(true);
    writeFileSync(join(scratch, "recovered.json"), snapshot.documentJson);
    execFileSync(join(repo, "target/release/lh-cli"), [
      "--root", scratch, "--json", "render", "recovered.json",
      "--width", String(width), "--height", String(height), "--png", "native.png",
    ], { cwd: scratch });
    const nativePng = readFileSync(join(scratch, "native.png"));
    const wasmPng = Buffer.from(scene.png);
    expect(nativePng.equals(wasmPng)).toBe(true);

    writeFileSync(join(evidence, "headless-render.png"), nativePng);
    writeFileSync(join(evidence, "headless-render-recovery.png"), wasmPng);
    writeFileSync(join(evidence, "headless-render-report.json"), JSON.stringify({
      ok: true,
      source: "Playwright recovery export",
      revision: scene.revision,
      nodes: scene.nodes.length,
      viewport: [width, height],
      pngBytes: nativePng.length,
      nativeAndWasmPngByteIdentical: true,
    }, null, 2) + "\n");
  } finally {
    renderer.dispose();
    rmSync(scratch, { recursive: true, force: true });
  }
});
