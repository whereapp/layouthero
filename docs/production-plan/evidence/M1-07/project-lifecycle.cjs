// Local genuine-Chromium product proof for V4 M1-07 local project lifecycle.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-07/project-lifecycle.cjs
//
// Scope: local static apps/web/dist on 127.0.0.1, real WASM canvas, real
// IndexedDB (v5 trash store) and a fresh ephemeral Chromium context. No account,
// no external network, no forced clicks, no short custom timeouts. All project
// data is synthetic E2E data created by this run.

const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { createServer } = require("node:http");
const { readFile, writeFile, readdir, stat } = require("node:fs/promises");
const { existsSync } = require("node:fs");
const { resolve, extname, join, dirname } = require("node:path");
const { homedir } = require("node:os");

const dist = resolve("apps/web/dist");
const evidenceDir = dirname(__filename);
const reportPath = join(evidenceDir, "report.json");
const DB_NAME = "layouthero-checkpoints";

const mime = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".html": "text/html", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = (pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm") ? resolve(dist, "." + pathname) : resolve(dist, "index.html");
  if (!file.startsWith(dist + "/")) {
    res.writeHead(404).end();
    return;
  }
  try {
    res.setHeader("Content-Type", mime[extname(file)] ?? "application/octet-stream");
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});

async function findChromium() {
  if (process.env.CHROMIUM_PATH && existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  const root = join(homedir(), ".cache/ms-playwright");
  if (!existsSync(root)) return undefined;
  const dirs = (await readdir(root))
    .filter((entry) => /^chromium-\d+$/.test(entry))
    .sort((a, b) => Number(a.slice("chromium-".length)) - Number(b.slice("chromium-".length)));
  const latest = dirs.at(-1);
  if (!latest) return undefined;
  const exe = join(root, latest, "chrome-linux64/chrome");
  if (!existsSync(exe)) return undefined;
  try {
    return (await stat(exe)).isFile() ? exe : undefined;
  } catch {
    return undefined;
  }
}

async function readLifecycleState(page, projectId) {
  return page.evaluate(
    async ({ dbName, projectId }) => {
      const requestToPromise = (request) =>
        new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
        });
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(request.error ?? new Error("open database failed"));
        request.onsuccess = () => resolve(request.result);
      });
      const version = db.version;
      const stores = Array.from(db.objectStoreNames);
      const tx = db.transaction(stores, "readonly");
      const done = new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("read transaction failed"));
        tx.onabort = () => reject(tx.error ?? new Error("read transaction aborted"));
      });
      const [project, trash, projectKeys, trashKeys] = await Promise.all([
        requestToPromise(tx.objectStore("projects").get(projectId)),
        requestToPromise(tx.objectStore("trash").get(projectId)),
        requestToPromise(tx.objectStore("projects").getAllKeys()),
        requestToPromise(tx.objectStore("trash").getAllKeys()),
      ]);
      await done;
      db.close();

      const nodeNamesFromDocumentJson = (documentJson) => {
        if (typeof documentJson !== "string") return null;
        const document = JSON.parse(documentJson);
        const names = [];
        for (const page of document.manifest?.pages ?? []) {
          for (const node of page.nodes ?? []) names.push(node.name);
        }
        for (const component of document.components ?? []) {
          for (const node of component.nodes ?? []) names.push(node.name);
        }
        return names;
      };

      return {
        dbVersion: version,
        stores,
        projectKeys: projectKeys.map(String).sort(),
        trashKeys: trashKeys.map(String).sort(),
        project: project
          ? {
              projectId: project.projectId,
              documentId: project.documentId,
              title: project.title,
              storageRevision: project.storageRevision,
              documentRevision: project.documentRevision,
              nodeNames: nodeNamesFromDocumentJson(project.documentJson),
            }
          : null,
        trash: trash
          ? {
              projectId: trash.projectId,
              title: trash.title,
              trashRevision: trash.trashRevision,
              storageRevision: trash.storageRevision,
              documentRevision: trash.documentRevision,
              snapshotProjectId: trash.project?.projectId ?? null,
              snapshotTitle: trash.project?.title ?? null,
              snapshotNodeNames: nodeNamesFromDocumentJson(trash.project?.documentJson),
              hasCheckpoints: Array.isArray(trash.checkpoints),
              hasAssets: Array.isArray(trash.assets),
            }
          : null,
      };
    },
    { dbName: DB_NAME, projectId },
  );
}

async function run() {
  const report = {
    task: "M1-07 local project lifecycle (create, reload, rename, frame save/reopen, recovery export, trash, restore, permanent delete)",
    startedAt: new Date().toISOString(),
    node: process.version,
    commit: process.env.EVIDENCE_COMMIT ?? null,
    steps: [],
    ok: false,
  };
  const step = (name, detail) => {
    report.steps.push({ name, ...detail });
  };
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    const chromiumPath = await findChromium();
    browser = await chromium.launch({ executablePath: chromiumPath });
    report.chromium = browser.version();
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(base + "/projects");
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill("Projekt testowy");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const workspacePath = new URL(page.url()).pathname;
    assert.match(workspacePath, /^\/p\/[^/]+\/plan$/);
    const projectId = decodeURIComponent(workspacePath.split("/")[2]);
    assert.match(await page.locator(".lh-header-project").textContent(), /Projekt testowy/);
    await page.reload();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    assert.match(await page.locator(".lh-header-project").textContent(), /Projekt testowy/);
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: "Projekt testowy" }).waitFor();
    step("create-reload-reopen", { projectId, workspacePath });

    await page.getByRole("button", { name: "Zmień nazwę" }).click();
    const rename = page.getByRole("dialog", { name: "Zmień nazwę projektu" });
    await rename.getByLabel("Nazwa projektu").fill("Projekt po zmianie");
    await rename.getByRole("button", { name: "Zapisz" }).click();
    await page.getByRole("heading", { name: "Projekt po zmianie" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Otwórz projekt" }).getAttribute("href"), workspacePath);
    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    assert.match(await page.locator(".lh-header-project").textContent(), /Projekt po zmianie/);
    await page.getByRole("link", { name: "All projects" }).click();
    step("rename-keeps-id", { title: "Projekt po zmianie", workspacePath });

    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("navigation", { name: "Workspace stages" }).getByRole("link", { name: "Design", exact: true }).click();
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await page.reload();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    const savedState = await readLifecycleState(page, projectId);
    assert.equal(savedState.dbVersion, 5);
    assert.ok(savedState.project, "active project record must exist after save");
    assert.equal(savedState.project.title, "Projekt po zmianie");
    assert.ok(savedState.project.nodeNames.includes("Frame 1"), "saved document must contain the frame node");
    await page.getByRole("link", { name: "All projects" }).click();
    const afterSaveState = await readLifecycleState(page, projectId);
    assert.equal(afterSaveState.project.documentRevision, savedState.project.documentRevision);
    assert.equal(afterSaveState.project.storageRevision, savedState.project.storageRevision);
    step("frame-save-reopen", {
      documentRevision: afterSaveState.project.documentRevision,
      storageRevision: afterSaveState.project.storageRevision,
      nodeNames: afterSaveState.project.nodeNames,
    });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Eksport odzyskiwania" }).click(),
    ]);
    const backup = await readFile(await download.path(), "utf8");
    assert.ok(backup.includes("Projekt po zmianie"));
    assert.match(download.suggestedFilename(), /\.json$/);
    step("recovery-export", { suggestedFilename: download.suggestedFilename() });

    // Cancel the move-to-trash dialog: project stays active and out of trash.
    await page.getByRole("button", { name: "Usuń projekt" }).click();
    await page.getByRole("dialog", { name: "Usuń projekt" }).getByRole("button", { name: "Anuluj" }).click();
    await page.getByRole("heading", { name: "Projekt po zmianie" }).waitFor();
    const afterCancel = await readLifecycleState(page, projectId);
    assert.ok(afterCancel.project, "cancelled move must keep the active project");
    assert.equal(afterCancel.trash, null, "cancelled move must not create a trash entry");
    assert.deepEqual(afterCancel.trashKeys, []);
    step("trash-cancel", { activeProjectStillPresent: true, trashEmpty: true });

    // Confirm move to trash through the real dialog and verify persisted trash.
    await page.getByRole("button", { name: "Usuń projekt" }).click();
    const moveDialog = page.getByRole("dialog", { name: "Usuń projekt" });
    await moveDialog.getByRole("button", { name: "Przenieś do kosza", exact: true }).click();
    await moveDialog.waitFor({ state: "detached" });
    await page.getByRole("status").filter({ hasText: /przeniesiono do kosza/i }).waitFor();
    await page.getByTestId("project-card").waitFor({ state: "detached" });
    await page.getByTestId("trash-item").waitFor();
    assert.equal(await page.getByTestId("trash-title").textContent(), "Projekt po zmianie");
    const trashedState = await readLifecycleState(page, projectId);
    assert.equal(trashedState.project, null, "trashed project must leave active projects store");
    assert.equal(trashedState.projectKeys.includes(projectId), false);
    assert.ok(trashedState.trash, "trash entry must persist in IndexedDB trash store");
    assert.equal(trashedState.trash.projectId, projectId);
    assert.equal(trashedState.trash.title, "Projekt po zmianie");
    assert.equal(trashedState.trash.trashRevision, 1);
    assert.equal(trashedState.trash.snapshotProjectId, projectId);
    assert.equal(trashedState.trash.snapshotTitle, "Projekt po zmianie");
    assert.ok(trashedState.trash.snapshotNodeNames.includes("Frame 1"));
    assert.equal(trashedState.trash.storageRevision, afterCancel.project.storageRevision);
    assert.equal(trashedState.trash.documentRevision, afterCancel.project.documentRevision);
    assert.deepEqual(trashedState.trashKeys, [projectId]);
    step("trash-persisted", {
      trashRevision: trashedState.trash.trashRevision,
      snapshotNodeNames: trashedState.trash.snapshotNodeNames,
      documentRevision: trashedState.trash.documentRevision,
    });

    // Restore from trash through the UI; persisted project and document return.
    await page.getByRole("button", { name: "Przywróć", exact: true }).click();
    await page.getByRole("status").filter({ hasText: /Przywrócono projekt/i }).waitFor();
    const restoredCard = page.locator(`article[data-testid="project-card"][data-project-id="${projectId}"]`);
    await restoredCard.waitFor();
    assert.equal(await restoredCard.getByTestId("project-title").textContent(), "Projekt po zmianie");
    assert.equal(await restoredCard.getByRole("link", { name: "Otwórz projekt" }).getAttribute("href"), workspacePath);
    await page.getByTestId("projects-trash-empty").waitFor();
    const restoredState = await readLifecycleState(page, projectId);
    assert.equal(restoredState.trash, null, "restored project must leave the trash store");
    assert.deepEqual(restoredState.trashKeys, []);
    assert.ok(restoredState.project, "restored project must exist in active projects store");
    assert.equal(restoredState.project.title, "Projekt po zmianie");
    assert.equal(restoredState.project.documentRevision, afterCancel.project.documentRevision);
    assert.ok(restoredState.project.nodeNames.includes("Frame 1"));
    await restoredCard.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page.getByRole("navigation", { name: "Workspace stages" }).getByRole("link", { name: "Design", exact: true }).click();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByRole("link", { name: "All projects" }).click();
    step("trash-restore", {
      restoredTitle: restoredState.project.title,
      documentRevision: restoredState.project.documentRevision,
      nodeNames: restoredState.project.nodeNames,
      openedRestoredProjectRoute: true,
    });

    // Move to trash again, then verify cancel and confirm of permanent deletion.
    await page.getByRole("button", { name: "Usuń projekt" }).click();
    const secondMoveDialog = page.getByRole("dialog", { name: "Usuń projekt" });
    await secondMoveDialog.getByRole("button", { name: "Przenieś do kosza", exact: true }).click();
    await secondMoveDialog.waitFor({ state: "detached" });
    await page.getByTestId("trash-item").waitFor();
    const secondTrash = await readLifecycleState(page, projectId);
    assert.ok(secondTrash.trash, "second move to trash must persist a trash entry");
    assert.ok(Number.isInteger(secondTrash.trash.trashRevision) && secondTrash.trash.trashRevision >= 1);
    assert.equal(secondTrash.trash.title, "Projekt po zmianie");
    assert.equal(secondTrash.project, null);

    await page.getByRole("button", { name: "Usuń bezpowrotnie", exact: true }).click();
    const permanentDialog = page.getByRole("dialog", { name: "Usuń bezpowrotnie z kosza" });
    await permanentDialog.getByRole("button", { name: "Anuluj" }).click();
    await permanentDialog.waitFor({ state: "detached" });
    await page.getByTestId("trash-item").waitFor();
    const afterPermanentCancel = await readLifecycleState(page, projectId);
    assert.ok(afterPermanentCancel.trash, "cancelled permanent delete must keep the trash entry");
    assert.equal(afterPermanentCancel.trash.trashRevision, secondTrash.trash.trashRevision);
    step("permanent-delete-cancel", {
      trashStillPresent: true,
      trashRevision: afterPermanentCancel.trash.trashRevision,
    });

    await page.getByRole("button", { name: "Usuń bezpowrotnie", exact: true }).click();
    await permanentDialog.getByRole("button", { name: "Usuń bezpowrotnie", exact: true }).click();
    await permanentDialog.waitFor({ state: "detached" });
    await page.getByRole("status").filter({ hasText: /Bezpowrotnie usunięto projekt/i }).waitFor();
    await page.getByTestId("trash-item").waitFor({ state: "detached" });
    await page.getByTestId("projects-trash-empty").waitFor();
    const deletedState = await readLifecycleState(page, projectId);
    assert.equal(deletedState.project, null, "permanently deleted project must not exist in active store");
    assert.equal(deletedState.trash, null, "permanently deleted project must not exist in trash store");
    assert.equal(deletedState.projectKeys.includes(projectId), false);
    assert.equal(deletedState.trashKeys.includes(projectId), false);
    await page.goto(base + workspacePath);
    await page.getByRole("alert").getByText("Projekt nie został znaleziony.").waitFor();
    assert.deepEqual(errors, []);
    step("permanent-delete-confirmed", {
      activeProjectRemoved: true,
      trashEntryRemoved: true,
      oldRouteReportsMissing: true,
    });
    report.ok = true;
    report.finishedAt = new Date().toISOString();
    console.log("PASS Chromium: create, reload, rename, create frame through WASM canvas, save/reopen, recovery export, cancel, move to trash, persisted trash, restore, cancel permanent delete and permanent delete only on synthetic E2E data");
  } catch (error) {
    report.error = error instanceof Error ? error.stack ?? error.message : String(error);
    throw error;
  } finally {
    await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
