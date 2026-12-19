import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import {
  packArchive,
  sha256Hex,
  type AssetManifest,
} from "@layouthero/core";
import {
  createCheckpointRepository,
  type IndexedDbCheckpointRepository,
} from "../storage/index.ts";
import {
  MockIndexedDbEnvironment,
  createMockBroadcastChannelBus,
} from "../storage/__tests__/mockIndexedDb.ts";
import { instantiateStarterKit, starterKitAssetDrafts } from "../kits/starterKits.ts";
import { Projects } from "./Projects";

function createRepo(env: MockIndexedDbEnvironment): IndexedDbCheckpointRepository {
  let tick = 0;
  return createCheckpointRepository({
    dbName: "layouthero-rs07-projects-ui",
    tabId: "tab-rs07-ui",
    indexedDB: env.factory,
    broadcastChannelFactory: createMockBroadcastChannelBus(),
    now: () => new Date(Date.UTC(2026, 11, 19, 12, 0, tick++)),
  });
}

function renderProjects(repository: IndexedDbCheckpointRepository) {
  const router = createMemoryRouter(
    [{ path: "/projects", element: <Projects repository={repository} /> }],
    { initialEntries: ["/projects"] },
  );
  return render(<RouterProvider router={router} />);
}

async function buildArchive(repo: IndexedDbCheckpointRepository): Promise<{
  bytes: Uint8Array;
  assetBytes: Record<string, Uint8Array>;
}> {
  const created = await repo.createProject({
    projectId: "proj-rs07-ui-source",
    documentId: "doc-rs07-ui-source",
    title: "RS07 Roundtrip",
    initialDocument: instantiateStarterKit("kit-saas", "RS07 Roundtrip"),
    initialAssets: starterKitAssetDrafts("kit-saas"),
  });
  if (!created.ok) throw new Error(created.error.message);
  const listed = await repo.listProjectAssets(created.value.projectId);
  if (!listed.ok) throw new Error(listed.error.message);
  const assetBytes: Record<string, Uint8Array> = {};
  const manifest: AssetManifest = { assets: {} };
  for (const asset of listed.value.assets) {
    assetBytes[asset.sha256] = asset.bytes;
    manifest.assets[asset.sha256] = {
      sha256: asset.sha256,
      mime_type: asset.mimeType,
      byte_size: asset.byteSize,
      dimensions: { width: asset.width ?? 0, height: asset.height ?? 0 },
      license: asset.license ?? undefined,
      source: asset.source ?? undefined,
    };
  }
  const packed = await packArchive({
    document: created.value.document,
    assets: assetBytes,
    manifest,
  });
  if (!packed.ok || !packed.bytes) throw new Error(packed.errors.join("; "));
  const deleted = await repo.deleteProject({
    projectId: created.value.projectId,
    expectedRevision: created.value.revision,
  });
  if (!deleted.ok) throw new Error(deleted.error.message);
  return { bytes: packed.bytes, assetBytes };
}

describe("Projects route RS07 .lhproj import", () => {
  it("imports an archive after local data was cleared, keeps the project and asset hashes", async () => {
    const env = new MockIndexedDbEnvironment();
    const repo = createRepo(env);
    const archive = await buildArchive(repo);
    const view = renderProjects(repo);
    await waitFor(() => {
      expect(screen.getByText(/Nie masz jeszcze lokalnych projektów/i)).toBeInTheDocument();
    });

    const input = screen.getByLabelText("Plik archiwum .lhproj", { selector: "input" });
    const file = new File([archive.bytes], "rs07.lhproj", {
      type: "application/octet-stream",
    });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("RS07 Roundtrip");
    });
    expect(screen.getByTestId("projects-notice")).toHaveTextContent(
      /Zaimportowano projekt „RS07 Roundtrip” z archiwum \.lhproj/,
    );

    const projects = await repo.listProjects();
    expect(projects.ok).toBe(true);
    if (!projects.ok) return;
    expect(projects.value).toHaveLength(1);
    const importedId = projects.value[0]!.projectId;
    const opened = await repo.open(importedId);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.value.document.manifest.title).toBe("RS07 Roundtrip");
    expect(opened.value.document.manifest.pages[0]!.nodes.length).toBeGreaterThan(0);
    expect(opened.value.document.components.length).toBeGreaterThan(0);

    const assets = await repo.listProjectAssets(importedId);
    expect(assets.ok).toBe(true);
    if (!assets.ok) return;
    expect(assets.value.assets).toHaveLength(Object.keys(archive.assetBytes).length);
    for (const asset of assets.value.assets) {
      expect(asset.bytes).toEqual(archive.assetBytes[asset.sha256]);
      expect(await sha256Hex(asset.bytes)).toBe(asset.sha256);
    }
    view.unmount();
  });

  it("shows an error and creates no project for an invalid archive", async () => {
    const env = new MockIndexedDbEnvironment();
    const repo = createRepo(env);
    const view = renderProjects(repo);
    await waitFor(() => {
      expect(screen.getByText(/Nie masz jeszcze lokalnych projektów/i)).toBeInTheDocument();
    });
    const input = screen.getByLabelText("Plik archiwum .lhproj", { selector: "input" });
    const broken = new File([new Uint8Array([1, 2, 3, 4])], "broken.lhproj", {
      type: "application/octet-stream",
    });
    fireEvent.change(input, { target: { files: [broken] } });
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Nieprawidłowe dane projektu/);
    });
    expect(screen.queryByTestId("project-card")).not.toBeInTheDocument();
    const projects = await repo.listProjects();
    expect(projects.ok).toBe(true);
    if (projects.ok) expect(projects.value).toEqual([]);
    view.unmount();
  });
});
