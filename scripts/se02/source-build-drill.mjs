#!/usr/bin/env node
// SE02 — clean-build drill: archive the exact HEAD source, extract to a fresh
// directory, verify required build files, install from the frozen lockfile
// (offline), build the WASM artifact, typecheck and run the workspace tests.
// Records SHA, archive digest, commands, exit codes and durations as evidence.
// No network is required when the pnpm store and cargo cache are populated.
//
// Run: node scripts/se02/source-build-drill.mjs
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const EVIDENCE_DIR = join(ROOT, "docs/production-plan/evidence/SE02");

const REQUIRED_FILES = [
  "package.json",
  "pnpm-lock.yaml",
  "Cargo.lock",
  "LICENSE",
  "LICENSING.md",
  "README.md",
  "scripts/se02/source-build-drill.mjs",
];

function run(command, args, cwd, log) {
  const started = Date.now();
  const result = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const durationMs = Date.now() - started;
  const step = {
    command: [command, ...args].join(" "),
    cwd,
    exitCode: result.status,
    durationMs,
    stdoutTail: (result.stdout ?? "").split("\n").slice(-12).join("\n"),
    stderrTail: (result.stderr ?? "").split("\n").slice(-12).join("\n"),
  };
  log.push(step);
  console.log(`[se02] ${step.command} → exit ${step.exitCode} (${durationMs} ms)`);
  return step;
}

const log = [];
const sourceCommit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
if (!/^[0-9a-f]{40}$/.test(sourceCommit)) {
  console.error("[se02] FAIL: cannot resolve HEAD commit");
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "lh-se02-"));
const archivePath = join(work, `layouthero-source-${sourceCommit.slice(0, 12)}.tar.gz`);
const cleanDir = join(work, "clean-build");
mkdirSync(cleanDir, { recursive: true });

let ok = true;
try {
  const archive = run("git", ["archive", "--format=tar.gz", "-o", archivePath, "HEAD"], ROOT, log);
  ok = ok && archive.exitCode === 0;
  const archiveSha256 = ok ? createHash("sha256").update(readFileSync(archivePath)).digest("hex") : null;

  const extract = run("tar", ["-xzf", archivePath, "-C", cleanDir], ROOT, log);
  ok = ok && extract.exitCode === 0;

  const missing = REQUIRED_FILES.filter((file) => !existsSync(join(cleanDir, file)));
  log.push({ command: "verify-required-files", missing, exitCode: missing.length === 0 ? 0 : 1 });
  ok = ok && missing.length === 0;

  if (ok) {
    let install = run("pnpm", ["install", "--frozen-lockfile", "--offline"], cleanDir, log);
    if (install.exitCode !== 0) {
      // Offline store may lack tarballs; fall back to a networked frozen install.
      install = run("pnpm", ["install", "--frozen-lockfile"], cleanDir, log);
    }
    ok = ok && install.exitCode === 0;
  }
  if (ok) {
    const wasm = run(
      "cargo",
      ["build", "--locked", "--offline", "--target", "wasm32-unknown-unknown", "-p", "lh-adapter", "--release"],
      cleanDir,
      log,
    );
    ok = ok && wasm.exitCode === 0;
  }
  if (ok) {
    const typecheck = run("pnpm", ["run", "typecheck"], cleanDir, log);
    ok = ok && typecheck.exitCode === 0;
  }
  if (ok) {
    const test = run("pnpm", ["test"], cleanDir, log);
    ok = ok && test.exitCode === 0;
  }

  const report = {
    schema: "layouthero-se02-source-build-drill/1",
    generatedAt: new Date().toISOString(),
    sourceCommit,
    archiveSha256,
    publicArchiveUrl: `https://github.com/whereapp/layouthero/archive/${sourceCommit}.tar.gz`,
    note: "Public archive URL becomes live only after a maintainer publishes the revision; hosting/publication is OPEN.",
    requiredFilesMissing: missing,
    ok,
    steps: log,
  };
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(join(EVIDENCE_DIR, "source-build-drill.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`[se02] ${ok ? "OK" : "FAIL"}: source ${sourceCommit} archive sha256=${archiveSha256}`);
  console.log(`[se02] evidence: docs/production-plan/evidence/SE02/source-build-drill.json`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exit(ok ? 0 : 1);
