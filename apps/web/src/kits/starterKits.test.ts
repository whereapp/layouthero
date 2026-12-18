import { describe, expect, it } from "vitest";
import { sha256Hex, validateStrict } from "@layouthero/core";
import {
  STARTER_KITS,
  buildStarterKitArchiveEntries,
  instantiateStarterKit,
  inspectKitAssetsAndRecovery,
} from "./starterKits";

describe("M2-05 / C2-04: 3 curated editable starting kits", () => {
  it("provides 3 distinct kits (SaaS, Commerce, Mobile) with strict schema validity and SHA-256 SVG assets", async () => {
    expect(STARTER_KITS).toHaveLength(3);
    expect(STARTER_KITS.map((k) => k.category)).toEqual(["SaaS", "Commerce", "Mobile"]);

    for (const kit of STARTER_KITS) {
      expect(kit.attribution.length).toBeGreaterThan(0);
      expect(kit.license).toBe("CC0-1.0");
      expect(kit.breakpoints).toEqual([320, 390, 768, 1440]);

      const valid = validateStrict(kit.document);
      expect(valid.ok, `${kit.id}: ${valid.ok ? "" : valid.error.message}`).toBe(true);

      for (const asset of kit.assets) {
        const digest = await sha256Hex(asset.svg);
        expect(digest).toBe(asset.sha256);
      }

      const archive = await buildStarterKitArchiveEntries(kit.id);
      expect(archive.roundtripOk, `${kit.id} .lhproj roundtrip failed: ${archive.errors.join(", ")}`).toBe(true);
    }
  });

  it("instantiates fresh IDs on copy while leaving source starter kit immutable", () => {
    const saas = STARTER_KITS[0]!;
    const sourceDocId = saas.document.manifest.document_id.value;
    const sourcePageId = saas.document.manifest.pages[0]!.id.value;
    const sourceNodeIds = saas.document.manifest.pages[0]!.nodes.map((n) => n.id.value);

    const copy = instantiateStarterKit("kit-saas", "My SaaS App");
    expect(copy.manifest.title).toBe("My SaaS App");
    expect(copy.manifest.document_id.value).not.toBe(sourceDocId);
    expect(copy.manifest.pages[0]!.id.value).not.toBe(sourcePageId);
    const copyNodeIds = copy.manifest.pages[0]!.nodes.map((n) => n.id.value);
    for (const id of copyNodeIds) {
      expect(sourceNodeIds).not.toContain(id);
    }
    expect(validateStrict(copy).ok).toBe(true);
    expect(saas.document.manifest.title).toBe("SaaS Analytics Studio");
  });

  it("diagnoses missing assets and recovers editable fallback nodes, and rejects incompatible version", () => {
    const commerce = STARTER_KITS.find((k) => k.id === "kit-commerce")!;
    const emptyAssetSet = new Set<string>();
    const missingResult = inspectKitAssetsAndRecovery(commerce.document, emptyAssetSet);
    expect(missingResult.ok).toBe(false);
    expect(missingResult.diagnostics.some((d) => d.code === "MISSING_ASSET" && d.recoverable)).toBe(true);
    expect(missingResult.recoveredDocument).toBeDefined();
    expect(validateStrict(missingResult.recoveredDocument!).ok).toBe(true);

    const badVersionDoc = structuredClone(commerce.document);
    (badVersionDoc.manifest as { format_version: number }).format_version = 999;
    const versionResult = inspectKitAssetsAndRecovery(badVersionDoc, emptyAssetSet);
    expect(versionResult.ok).toBe(false);
    expect(versionResult.diagnostics[0]?.code).toBe("INCOMPATIBLE_VERSION");
  });
});
