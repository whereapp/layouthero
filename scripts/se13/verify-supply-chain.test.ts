// SE13 — supply-chain verification protocol (real data).
// Checks: lockfile pins, release tool pins, release artifact checksums,
// inventory drift vs the approved baseline, and clean-build inventory
// reproduction (regenerates the SE01 register and compares component sets).
// Writes docs/production-plan/evidence/SE13/verification-protocol.json.
//
// Run: node scripts/se13/verify-supply-chain.mjs   (after pnpm run build)
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  verifyLockfilePins,
  verifyArtifactChecksums,
  verifyReleaseToolPins,
  diffInventory,
  annotateDrift,
  evaluateSupplyChainGate,
} from "../../packages/quality/src/supplyChain";
import { parsePnpmLock, parseCargoLock } from "../../packages/quality/src/provenance";

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const EVIDENCE_DIR = join(ROOT, "docs/production-plan/evidence/SE13");
const SECURITY_DIR = join(ROOT, "docs/security");
const DIST = join(ROOT, "apps/web/dist");
const TEXT_EXTENSIONS = new Set([".html", ".js", ".mjs", ".css", ".json", ".map", ".svg", ".txt", ".xml", ".webmanifest"]);

function sha256(content: string | Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

function collectDistChecksums(): Array<{ path: string; sha256: string }> {
  const out: Array<{ path: string; sha256: string }> = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      const dot = entry.name.lastIndexOf(".");
      if (dot === -1 || !TEXT_EXTENSIONS.has(entry.name.slice(dot).toLowerCase())) continue;
      out.push({ path: relative(ROOT, full), sha256: sha256(readFileSync(full)) });
    }
  };
  walk(DIST);
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

// SHA-256 over the paths and on-disk contents of tracked build inputs.
function buildInputFingerprint(): string {
  const listed = spawnSync("git", ["ls-files", "-z", "--", "apps/web", "packages", "package.json", "pnpm-lock.yaml"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.stderr}`);
  const hash = createHash("sha256");
  for (const path of listed.stdout.split("\0").filter(Boolean).sort()) {
    const full = join(ROOT, path);
    if (!existsSync(full)) continue;
    hash.update(path).update("\0").update(readFileSync(full)).update("\0");
  }
  return hash.digest("hex");
}

function currentInventory() {
  const pnpmLock = parsePnpmLock(readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8"));
  const cargoLock = parseCargoLock(readFileSync(join(ROOT, "Cargo.lock"), "utf8"));
  const items = [
    ...pnpmLock.packages.map((pkg) => ({ id: `pkg:npm/${pkg.name}@${pkg.version}`, version: pkg.version })),
    ...cargoLock.map((pkg) => ({ id: `pkg:cargo/${pkg.name}@${pkg.version}`, version: pkg.version })),
  ];
  items.sort((a, b) => a.id.localeCompare(b.id));
  return { pnpmLock, cargoLock, items };
}

describe("SE13 supply-chain verification protocol", () => {
  it("verifies pins, tools, checksums, drift and clean-build reproduction", () => {
    const { pnpmLock, cargoLock, items } = currentInventory();
    const pins = verifyLockfilePins(pnpmLock, cargoLock);

    // Release tool pins from the actual configuration.
    const rootManifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const ciYml = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    const pnpmPin = String(rootManifest.packageManager ?? "").split("@")[1];
    const nodePin = /NODE_VERSION:\s*"(\d+)"/.exec(ciYml)?.[1];
    const auditPin = /cargo install cargo-audit --version ([0-9.]+)/.exec(ciYml)?.[1];
    const tools = verifyReleaseToolPins({ pnpm: pnpmPin, node: nodePin, cargoAudit: auditPin });

    // Artifact checksums vs the recorded manifest. The manifest is bound to a
    // fingerprint of the tracked build inputs: same inputs must give the same
    // artifacts (a mismatch blocks the gate); changed inputs re-record the
    // baseline and say so in the protocol instead of failing every commit.
    if (!existsSync(DIST)) throw new Error("apps/web/dist missing — run pnpm run build first");
    const actual = collectDistChecksums();
    const sourceFingerprint = buildInputFingerprint();
    const checksumFile = join(SECURITY_DIR, "artifact-checksums.json");
    let checksumBaselineCreated = false;
    let expected = actual;
    const recorded = existsSync(checksumFile) ? JSON.parse(readFileSync(checksumFile, "utf8")) : null;
    if (recorded && recorded.sourceFingerprint === sourceFingerprint) {
      expected = recorded.artifacts;
    } else {
      writeFileSync(
        checksumFile,
        JSON.stringify({ schema: "layouthero-artifact-checksums/2", sourceFingerprint, artifacts: actual }, null, 2) + "\n",
      );
      checksumBaselineCreated = true;
    }
    const checksums = verifyArtifactChecksums(expected, actual);

    // Inventory drift vs the approved baseline (created on first run).
    const baselineFile = join(SECURITY_DIR, "approved-dependency-set.json");
    let driftBaselineCreated = false;
    let baseline = items;
    if (existsSync(baselineFile)) {
      baseline = JSON.parse(readFileSync(baselineFile, "utf8")).items;
    } else {
      writeFileSync(
        baselineFile,
        JSON.stringify(
          {
            schema: "layouthero-approved-dependency-set/1",
            note: "Engineering baseline recorded by SE13; maintainer approval of the set is OPEN.",
            owner: "whereapp",
            reason: "initial SE13 baseline from pnpm-lock.yaml + Cargo.lock",
            items,
          },
          null,
          2,
        ) + "\n",
      );
      driftBaselineCreated = true;
    }
    const annotationsFile = join(SECURITY_DIR, "drift-annotations.json");
    const annotations = existsSync(annotationsFile)
      ? JSON.parse(readFileSync(annotationsFile, "utf8")).annotations ?? {}
      : {};
    const drift = annotateDrift(diffInventory(baseline, items), annotations);

    // Clean-build reproduction: regenerate the SE01 register and compare the
    // component set with the committed register (timestamps excluded).
    const registerPath = join(SECURITY_DIR, "provenance-register.json");
    const committedRaw = readFileSync(registerPath, "utf8");
    const committedRegister = JSON.parse(committedRaw);
    const regen = spawnSync("node", ["scripts/se01/build-provenance.mts"], { cwd: ROOT, encoding: "utf8" });
    expect(regen.status).toBe(0);
    const regeneratedRegister = JSON.parse(readFileSync(registerPath, "utf8"));
    const committedIds = committedRegister.entries.map((e: { id: string }) => e.id).sort();
    const regeneratedIds = regeneratedRegister.entries.map((e: { id: string }) => e.id).sort();
    const inventoryReproduced = JSON.stringify(committedIds) === JSON.stringify(regeneratedIds);
    // Restore the committed register; regeneration was a verification step.
    writeFileSync(registerPath, committedRaw);

    const gate = evaluateSupplyChainGate({
      pinsOk: pins.ok,
      checksumsOk: checksums.ok,
      toolsPinned: tools.ok,
      drift,
    });

    mkdirSync(EVIDENCE_DIR, { recursive: true });
    const protocol = {
      schema: "layouthero-se13-verification-protocol/1",
      generatedAt: new Date().toISOString(),
      pins: { ok: pins.ok, issues: pins.issues, npmPackages: pnpmLock.packages.length, crates: cargoLock.length },
      tools: { ok: tools.ok, issues: tools.issues, actual: { pnpm: pnpmPin, node: nodePin, cargoAudit: auditPin } },
      checksums: { ok: checksums.ok, baselineCreated: checksumBaselineCreated, sourceFingerprint, artifacts: actual.length, mismatches: checksums.mismatches, missing: checksums.missing, unexpected: checksums.unexpected },
      drift: { baselineCreated: driftBaselineCreated, entries: drift },
      inventoryReproduced,
      gate,
    };
    writeFileSync(join(EVIDENCE_DIR, "verification-protocol.json"), JSON.stringify(protocol, null, 2) + "\n");
    console.log(`[se13] pins=${pins.ok} tools=${tools.ok} checksums=${checksums.ok} drift=${drift.length} reproduced=${inventoryReproduced} gate=${gate.gate}`);

    expect(pins.ok).toBe(true);
    expect(tools.ok).toBe(true);
    expect(checksums.ok).toBe(true);
    expect(inventoryReproduced).toBe(true);
    expect(gate.gate).toBe("OPEN");
  });
});
