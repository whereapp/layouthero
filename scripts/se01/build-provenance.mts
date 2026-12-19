#!/usr/bin/env node
// SE01 — build the provenance register from pnpm-lock.yaml and Cargo.lock.
// Licenses are read from real installed package manifests and cached crate
// sources (never invented); missing rights stay NOASSERTION and are excluded
// from the distribution manifest. Exits non-zero when a shipping component
// has unresolved rights, so CI fails on unknown licenses.
//
// Run: node scripts/se01/build-provenance.ts [--out-dir docs/security]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDistributionManifest,
  buildProvenanceRegister,
  evaluateProvenance,
  parseCargoLock,
  parsePnpmLock,
} from "../../packages/quality/src/provenance.ts";
import type { ComponentMeta, MaterialRecord } from "../../packages/quality/src/provenance.ts";

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

function fail(message: string): never {
  console.error(`[se01] FAIL: ${message}`);
  process.exit(1);
}

function readLicenseFromManifest(manifest: Record<string, unknown>): string | null {
  if (typeof manifest["license"] === "string") return manifest["license"] as string;
  const license = manifest["license"];
  if (license && typeof license === "object" && typeof (license as Record<string, unknown>)["type"] === "string") {
    return (license as Record<string, unknown>)["type"] as string;
  }
  if (Array.isArray(manifest["licenses"]) && manifest["licenses"].length > 0) {
    const parts = (manifest["licenses"] as Array<Record<string, unknown> | string>)
      .map((entry) => (typeof entry === "string" ? entry : entry["type"]))
      .filter((entry): entry is string => typeof entry === "string");
    if (parts.length > 0) return parts.join(" OR ");
  }
  return null;
}

function readAuthor(manifest: Record<string, unknown>): string | null {
  const author = manifest["author"];
  if (typeof author === "string") return author;
  if (author && typeof author === "object" && typeof (author as Record<string, unknown>)["name"] === "string") {
    return (author as Record<string, unknown>)["name"] as string;
  }
  return null;
}

// --- npm metadata from the installed tree (matches the frozen lockfile) ----
const npmMeta: Record<string, ComponentMeta> = {};
const pnpmDir = join(ROOT, "node_modules/.pnpm");
if (!existsSync(pnpmDir)) fail("node_modules/.pnpm missing — run pnpm install --frozen-lockfile first");
for (const entry of readdirSync(pnpmDir)) {
  const nm = join(pnpmDir, entry, "node_modules");
  if (!existsSync(nm)) continue;
  for (const scope of readdirSync(nm)) {
    const names = scope.startsWith("@")
      ? readdirSync(join(nm, scope)).map((name) => `${scope}/${name}`)
      : [scope];
    for (const name of names) {
      const manifestPath = join(nm, name, "package.json");
      if (!existsSync(manifestPath)) continue;
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
        const version = typeof manifest["version"] === "string" ? (manifest["version"] as string) : null;
        const realName = typeof manifest["name"] === "string" ? (manifest["name"] as string) : name;
        if (!version) continue;
        npmMeta[`${realName}@${version}`] = {
          license: readLicenseFromManifest(manifest),
          author: readAuthor(manifest),
          distribution: "npm registry (version pinned in pnpm-lock.yaml)",
        };
      } catch {
        // Unreadable manifest: leave the component without metadata (NOASSERTION).
      }
    }
  }
}

// --- workspace packages -----------------------------------------------------
const workspaceMeta: Record<string, ComponentMeta & { version: string }> = {};
const workspaceNames = new Set<string>();
const workspaceDirs = ["apps/web", ...readdirSync(join(ROOT, "packages")).map((name) => `packages/${name}`)];
for (const dir of workspaceDirs) {
  const manifestPath = join(ROOT, dir, "package.json");
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  const name = manifest["name"] as string;
  const version = (manifest["version"] as string) ?? "0.0.0";
  workspaceNames.add(name);
  workspaceMeta[name] = {
    version,
    license: readLicenseFromManifest(manifest),
    author: "whereapp",
    distribution: `this repository (${dir})`,
  };
}

// --- crate metadata from workspace manifests + cargo registry cache --------
const cargoLockText = readFileSync(join(ROOT, "Cargo.lock"), "utf8");
const cargoLock = parseCargoLock(cargoLockText);
const crateMeta: Record<string, ComponentMeta> = {};
const registrySrc = join(homedir(), ".cargo/registry/src");
const registryDirs = existsSync(registrySrc)
  ? readdirSync(registrySrc).map((name) => join(registrySrc, name))
  : [];
const workspaceCargoDirs = readdirSync(join(ROOT, "benchmarks/native")).map((name) =>
  join(ROOT, "benchmarks/native", name),
);
for (const pkg of cargoLock) {
  const key = `${pkg.name}@${pkg.version}`;
  if (pkg.source === null) {
    for (const dir of workspaceCargoDirs) {
      const manifestPath = join(dir, "Cargo.toml");
      if (!existsSync(manifestPath)) continue;
      const text = readFileSync(manifestPath, "utf8");
      const nameMatch = /^\s*name\s*=\s*"([^"]+)"/m.exec(text);
      if (nameMatch?.[1] !== pkg.name) continue;
      const license = /^\s*license\s*=\s*"([^"]+)"/m.exec(text)?.[1] ?? null;
      crateMeta[key] = {
        license,
        author: "whereapp",
        distribution: `this repository (${relative(ROOT, dir)})`,
      };
      break;
    }
    continue;
  }
  for (const dir of registryDirs) {
    const manifestPath = join(dir, `${pkg.name}-${pkg.version}`, "Cargo.toml");
    if (!existsSync(manifestPath)) continue;
    const text = readFileSync(manifestPath, "utf8");
    const license = /^\s*license\s*=\s*"([^"]+)"/m.exec(text)?.[1] ?? null;
    const authorsBlock = /^\s*authors\s*=\s*\[([^\]]*)\]/m.exec(text)?.[1];
    const author = authorsBlock
      ? authorsBlock
          .split(",")
          .map((part) => part.trim().replace(/^"|"$/g, ""))
          .filter((part) => part.length > 0)
          .join(", ") || null
      : null;
    crateMeta[key] = {
      license,
      author,
      distribution: "crates.io (version pinned in Cargo.lock)",
    };
    break;
  }
}

// --- shipping crate graph (normal deps only, per release target) -----------
const shippingCrates = new Set<string>();
function collectCargoTree(args: string[]): void {
  const result = spawnSync("cargo", ["tree", "--locked", "-e", "normal", "--prefix", "none", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    fail(`cargo tree ${args.join(" ")} failed: ${result.stderr?.slice(0, 1000)}`);
  }
  for (const line of result.stdout.split("\n")) {
    const match = /^([A-Za-z0-9_-]+) v([0-9][^\s]*)/.exec(line.trim());
    if (match) shippingCrates.add(`${match[1]}@${match[2]}`);
  }
}
collectCargoTree(["--target", "wasm32-unknown-unknown", "-p", "lh-adapter"]);
collectCargoTree(["-p", "lh-cli"]);

// --- materials: fonts, graphics, templates ---------------------------------
const materials: MaterialRecord[] = [
  {
    path: "benchmarks/native/text/fonts/Inter-Regular.ttf",
    name: "Inter Regular (bundled text-engine font)",
    author: "The Inter Project Authors (https://github.com/rsms/inter)",
    license: "OFL-1.1",
    distribution: "this repository; notice: benchmarks/native/text/fonts/OFL.txt",
    version: null,
  },
  {
    path: "benchmarks/native/text/fonts/NotoSansHebrew-Regular.ttf",
    name: "Noto Sans Hebrew Regular (bundled text-engine font)",
    author: "The Noto Project Authors (https://github.com/notofonts/hebrew)",
    license: "OFL-1.1",
    distribution: "this repository; notice: benchmarks/native/text/fonts/NotoSansHebrew-OFL.txt",
    version: null,
  },
  {
    path: "benchmarks/native/text/fonts/Amiri-Regular.ttf",
    name: "Amiri Regular (bundled text-engine font)",
    author: "The Amiri Project Authors (https://github.com/aliftype/amiri)",
    license: "OFL-1.1",
    distribution: "this repository; notice: benchmarks/native/text/fonts/Amiri-OFL.txt",
    version: null,
  },
  {
    path: "apps/web/src/kits",
    name: "Starter kit templates (original code)",
    author: "whereapp",
    license: "AGPL-3.0-only",
    distribution: "this repository (apps/web/src/kits)",
    version: null,
  },
  {
    path: "design",
    name: "Design references and graphics (original)",
    author: "whereapp",
    license: "AGPL-3.0-only",
    distribution: "this repository (design/)",
    version: null,
  },
  {
    path: "docs/production-plan/evidence",
    name: "Production evidence screenshots (original)",
    author: "whereapp",
    license: "AGPL-3.0-only",
    distribution: "this repository (docs/production-plan/evidence)",
    version: null,
  },
  {
    path: "docs/competitive/evidence",
    name: "Competitive evidence screenshots (original)",
    author: "whereapp",
    license: "AGPL-3.0-only",
    distribution: "this repository (docs/competitive/evidence)",
    version: null,
  },
  {
    path: "LICENSES/MIT-legacy.txt",
    name: "Legacy MIT notice for pre-AGPL revisions",
    author: "whereapp",
    license: "MIT",
    distribution: "this repository (LICENSES/)",
    version: null,
  },
  {
    path: "benchmarks/m0/openpencil/evidence",
    name: "OpenPencil benchmark evidence artifacts (not shipped; origin unasserted)",
    author: "unknown",
    license: "NOASSERTION",
    distribution: "benchmark evidence only — excluded from distribution until clarified",
    version: null,
    shipping: false,
  },
];

// --- repo asset scan ---------------------------------------------------------
const ASSET_EXTENSIONS = new Set([".woff", ".woff2", ".ttf", ".otf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "target", "dist", ".t3"]);
const assetFiles: string[] = [];
function scan(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) scan(join(dir, entry.name));
      continue;
    }
    const dot = entry.name.lastIndexOf(".");
    if (dot === -1) continue;
    if (ASSET_EXTENSIONS.has(entry.name.slice(dot).toLowerCase())) {
      assetFiles.push(relative(ROOT, join(dir, entry.name)));
    }
  }
}
scan(ROOT);

// --- build register + gate ---------------------------------------------------
const pnpmLock = parsePnpmLock(readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8"));
const entries = buildProvenanceRegister({
  pnpmLock,
  cargoLock,
  npmMeta,
  crateMeta,
  workspaceMeta,
  shippingCrates,
  workspaceNames,
  materials,
  assetFiles,
});
const gate = evaluateProvenance(entries);
const manifest = buildDistributionManifest(entries);

const outDir = join(ROOT, "docs/security");
mkdirSync(outDir, { recursive: true });
const baseCommit = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
const register = {
  schema: "layouthero-provenance-register/1",
  generatedAt: new Date().toISOString(),
  baseCommit,
  method:
    "pnpm-lock.yaml + Cargo.lock pins; licenses from installed package.json manifests and cached crate Cargo.toml; shipping crate graph from cargo tree -e normal (wasm32 lh-adapter + host lh-cli); materials from repo asset scan",
  counts: {
    entries: entries.length,
    shipping: entries.filter((entry) => entry.shipping).length,
    approvedShipping: manifest.components.length,
    excluded: manifest.excluded.length,
    unresolvedShipping: gate.unresolvedShipping.length,
    assetFilesScanned: assetFiles.length,
  },
  gate: { ok: gate.ok, unresolvedShipping: gate.unresolvedShipping.map((entry) => entry.id) },
  entries,
};
writeFileSync(join(outDir, "provenance-register.json"), JSON.stringify(register, null, 2) + "\n");
writeFileSync(
  join(outDir, "distribution-manifest.json"),
  JSON.stringify(
    {
      schema: "layouthero-distribution-manifest/1",
      generatedAt: register.generatedAt,
      baseCommit,
      components: manifest.components,
      excluded: manifest.excluded,
    },
    null,
    2,
  ) + "\n",
);

console.log(
  `[se01] entries=${entries.length} shipping=${register.counts.shipping} approvedShipping=${manifest.components.length} excluded=${manifest.excluded.length} assets=${assetFiles.length}`,
);
if (!gate.ok) {
  for (const entry of gate.unresolvedShipping) {
    console.error(`[se01] unresolved shipping component: ${entry.id} — ${entry.licenseReason ?? "unknown rights"}`);
  }
  fail("shipping components with unresolved rights are excluded from distribution; clarify before release");
}
console.log("[se01] OK: docs/security/provenance-register.json + distribution-manifest.json");
