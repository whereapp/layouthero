// C4-05 end-to-end delivery gate:
// generated React/TSX builds with rolldown, screenshots of exported HTML are
// deterministic and differ across kits, issues have no error/critical findings,
// bundle output hashes verify, and manual review is explicitly tracked.
// Run after C4-03 CLI test and C4-02 web export test created their artifacts:
//   node docs/competitive/evidence/C4-05/playwright.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const bundleDir = path.join(repoDir, "docs/competitive/evidence/C4-03/bundle");
const kitDir = path.join(repoDir, "docs/competitive/evidence/C4-02");
const screenshotsDir = path.join(here, "screenshots");

function findPlaywright() {
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  throw new Error("playwright package not found");
}
function findChrome() {
  const root = path.join(os.homedir(), ".cache/ms-playwright");
  const dirs = fs
    .readdirSync(root)
    .filter((entry) => /^chromium-\d+$/.test(entry))
    .sort((a, b) => Number(a.slice("chromium-".length)) - Number(b.slice("chromium-".length)));
  const latest = dirs.at(-1);
  if (!latest) throw new Error(`no Playwright Chromium under ${root}`);
  return path.join(root, latest, "chrome-linux64/chrome");
}
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

function startStatic(dir) {
  const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const file = path.join(dir, rel);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

const report = {
  gate: "C4-05",
  ok: false,
  generatedCodeBuild: {},
  screenshots: {},
  issues: {},
  cleanFixture: {},
  humanReview: "pending (checklist in human-review.md; not signed by a human yet)",
  limitations: ["Screenshot comparison verifies deterministic export rendering and kit differences, not pixel parity with an editor canvas."],
};

fs.mkdirSync(screenshotsDir, { recursive: true });

// 1. Generated React/TSX builds with rolldown (external react).
const tsx = path.join(bundleDir, "source", "Document-doc-c305.tsx");
const outFile = path.join(os.tmpdir(), `c405-export-${Date.now()}.mjs`);
const rolldown = path.join(repoDir, "apps/web/node_modules/.bin/rolldown");
execFileSync(rolldown, [tsx, "--external", "react", "--format", "esm", "--file", outFile], {
  stdio: "pipe",
  cwd: repoDir,
});
const builtBytes = fs.readFileSync(outFile);
assert.equal(builtBytes.byteLength > 200, true);
report.generatedCodeBuild = {
  input: path.relative(repoDir, tsx),
  bundler: "rolldown",
  external: ["react"],
  outputBytes: builtBytes.byteLength,
  outputSha256: sha256(builtBytes),
  ok: true,
};
fs.rmSync(outFile, { force: true });

// 2. Clean fixture/issues check from the C4-03 bundle.
const manifest = JSON.parse(fs.readFileSync(path.join(bundleDir, "manifest.json"), "utf8"));
const issues = JSON.parse(fs.readFileSync(path.join(bundleDir, "issues.json"), "utf8"));
const highOrCritical = issues.issues.filter((i) => i.severity === "error" || i.severity === "critical");
report.issues = {
  total: issues.issues.length,
  highOrCritical: highOrCritical.length,
  status: issues.status,
  ok: highOrCritical.length === 0 && issues.status === "complete",
};
assert.equal(report.issues.ok, true);

for (const entry of manifest.files) {
  const bytes = fs.readFileSync(path.join(bundleDir, entry.path));
  assert.equal(sha256(bytes), entry.sha256, `hash mismatch for ${entry.path}`);
}
report.cleanFixture = {
  input: "docs/competitive/evidence/C3-05/fixture-document.json",
  outputBundle: "docs/competitive/evidence/C4-03/bundle",
  manifestStatus: manifest.status,
  verifiedFiles: manifest.files.length,
  requirementMapped: manifest.requirementMapping.every((m) => m.status === "mapped"),
  screenshotPresent: fs.existsSync(path.join(bundleDir, "screenshots", "n-1.png")),
  ok: manifest.status === "complete" && manifest.requirementMapping.every((m) => m.status === "mapped"),
};
assert.equal(report.cleanFixture.ok, true);

// 3. Screenshot comparison of exported HTML (deterministic across runs, kits differ).
const { server, url } = await startStatic(kitDir);
const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
const { chromium } = playwrightMod.default ?? playwrightMod;
const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const capture = async (kitId) => {
    const dir = path.join(kitDir, kitId);
    const htmlName = fs.readdirSync(dir).find((name) => name.endsWith(".html"));
    assert.ok(htmlName, `missing exported HTML for ${kitId}`);
    const html = path.join(dir, htmlName);
    const rel = path.relative(kitDir, html);
    await page.goto(`${url}/${rel}`, { waitUntil: "load" });
    return page.screenshot({ fullPage: true });
  };
  const saas1 = await capture("kit-saas");
  const saas2 = await capture("kit-saas");
  const commerce = await capture("kit-commerce");
  const mobile = await capture("kit-mobile");
  fs.writeFileSync(path.join(screenshotsDir, "kit-saas.png"), saas1);
  fs.writeFileSync(path.join(screenshotsDir, "kit-commerce.png"), commerce);
  fs.writeFileSync(path.join(screenshotsDir, "kit-mobile.png"), mobile);
  const hashes = {
    "kit-saas": sha256(saas1),
    "kit-commerce": sha256(commerce),
    "kit-mobile": sha256(mobile),
  };
  assert.equal(sha256(saas1), sha256(saas2), "export screenshot is not deterministic");
  assert.notEqual(hashes["kit-saas"], hashes["kit-commerce"], "kits must render differently");
  assert.notEqual(hashes["kit-commerce"], hashes["kit-mobile"], "kits must render differently");
  report.screenshots = {
    viewport: { width: 1440, height: 900 },
    deterministic: true,
    kitsDiffer: true,
    hashes,
    bytes: { "kit-saas": saas1.byteLength, "kit-commerce": commerce.byteLength, "kit-mobile": mobile.byteLength },
    file: "screenshots/kit-*.png",
    ok: true,
  };
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

report.ok = report.generatedCodeBuild.ok && report.screenshots.ok && report.issues.ok && report.cleanFixture.ok;
fs.writeFileSync(path.join(here, "c4-05-gate-report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
assert.equal(report.ok, true);
