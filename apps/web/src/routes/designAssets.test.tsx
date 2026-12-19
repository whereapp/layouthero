import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DocumentStore, type ApplyResult, type CommandResult } from "@layouthero/core";
import { Design } from "./Design";
import { instantiateStarterKit, starterKitAssetDrafts } from "../kits/starterKits";
import {
  createCheckpointRepository,
  createProjectSession,
  type IndexedDbCheckpointRepository,
} from "../storage/index.ts";
import {
  MockIndexedDbEnvironment,
  createMockBroadcastChannelBus,
} from "../storage/__tests__/mockIndexedDb.ts";
import { packArchive, unpackArchive } from "@layouthero/core";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><rect width="12" height="12" fill="#336699"/></svg>`;

function createRepo(env: MockIndexedDbEnvironment, tabId: string): IndexedDbCheckpointRepository {
  let tick = 0;
  return createCheckpointRepository({
    dbName: "layouthero-design-assets",
    tabId,
    indexedDB: env.factory,
    broadcastChannelFactory: createMockBroadcastChannelBus(),
    now: () => new Date(Date.UTC(2026, 11, 17, 12, 0, tick++)),
  });
}

function renderDesign(repository: IndexedDbCheckpointRepository, projectId: string, document: ReturnType<DocumentStore["getDocument"]>, pageId: string) {
  const session = createProjectSession({
    repository,
    projectId,
    initialProject: {
      projectId,
      documentId: document.manifest.document_id.value,
      title: document.manifest.title,
      document,
      revision: 1,
      documentRevision: document.manifest.revision,
      writerTabId: repository.getTabId(),
      createdAt: document.manifest.created_at,
      updatedAt: document.manifest.updated_at,
      migrated: false,
      migrationBackup: null,
      history: null,
      namedPoints: [],
    },
    autosaveDebounceMs: null,
  });
  const view = render(
    <Design
      document={document}
      pageId={pageId}
      onCommand={() => ({ ok: true, value: { revision: 1, changed_ids: [], undo_ref: 0 } }) as CommandResult<ApplyResult>}
      loadRenderer={() => new Promise(() => undefined)}
      assetPersistence={{
        load: () => session.listAssets(),
        save: (draft) => session.putAsset(draft),
        remove: (sha256) => session.deleteAsset(sha256),
      }}
    />,
  );
  return { ...view, session };
}

describe("Design asset persistence", () => {
  it("shows starter SVG bytes in Assets after a repository reload", async () => {
    const env = new MockIndexedDbEnvironment();
    const repo = createRepo(env, "tab-design");
    const initialDocument = instantiateStarterKit("kit-saas", "Trwały SaaS");
    const created = await repo.createProject({
      title: "Trwały SaaS",
      initialDocument,
      initialAssets: starterKitAssetDrafts("kit-saas"),
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const pageId = created.value.document.manifest.pages[0]!.id.value;

    const first = renderDesign(repo, created.value.projectId, created.value.document, pageId);
    fireEvent.click(screen.getByRole("button", { name: "Assets" }));
    await waitFor(() => {
      expect(screen.getByText("CC0-1.0")).toBeInTheDocument();
      expect(screen.getByText("96×32")).toBeInTheDocument();
    });
    first.session.dispose();
    first.unmount();

    const reloaded = createRepo(env, "tab-design-reload");
    const opened = await reloaded.open(created.value.projectId);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const second = renderDesign(
      reloaded,
      opened.value.projectId,
      opened.value.document,
      opened.value.document.manifest.pages[0]!.id.value,
    );
    fireEvent.click(screen.getByRole("button", { name: "Assets" }));
    await waitFor(() => {
      expect(screen.getByText("CC0-1.0")).toBeInTheDocument();
      expect(screen.getByText("96×32")).toBeInTheDocument();
    });
    const img = second.container.querySelector("img");
    expect(img?.getAttribute("src") ?? "").toContain("data:image/svg+xml;base64,");
    second.session.dispose();
    second.unmount();
  });

  it("keeps an imported SVG available after the design screen is opened again", async () => {
    const env = new MockIndexedDbEnvironment();
    const repo = createRepo(env, "tab-import");
    const created = await repo.createProject({
      projectId: "proj-import",
      documentId: "doc-import",
      title: "Import",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const pageId = created.value.document.manifest.pages[0]!.id.value;
    const first = renderDesign(repo, created.value.projectId, created.value.document, pageId);

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    const input = screen.getByLabelText(/choose an svg/i);
    const file = new File([SVG], "mark.svg", { type: "image/svg+xml" });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /confirm import/i })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm import/i }));

    fireEvent.click(screen.getByRole("button", { name: "Assets" }));
    await waitFor(() => {
      expect(screen.getByText(/image\/svg\+xml/)).toBeInTheDocument();
    });
    first.session.dispose();
    first.unmount();

    const reloaded = createRepo(env, "tab-import-reload");
    const opened = await reloaded.open(created.value.projectId);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const second = renderDesign(reloaded, opened.value.projectId, opened.value.document, pageId);
    fireEvent.click(screen.getByRole("button", { name: "Assets" }));
    await waitFor(() => {
      expect(screen.getByText(/image\/svg\+xml/)).toBeInTheDocument();
    });
    const listed = await reloaded.listProjectAssets(created.value.projectId);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value.rejected).toEqual([]);
      expect(new TextDecoder().decode(listed.value.assets[0]!.bytes)).toContain("<svg");
      expect(listed.value.assets[0]!.bytes).not.toEqual(new Uint8Array());
    }
    second.session.dispose();
    second.unmount();
  });

  it(".lhproj pack/unpack roundtrip preserves starter kit document and assets", async () => {
    const kit = instantiateStarterKit("kit-saas", "Roundtrip Test");
    const drafts = starterKitAssetDrafts("kit-saas");

    const assetBytesMap: Record<string, Uint8Array> = {};
    const manifest = { assets: {} as Record<string, { sha256: string; mime_type: string; byte_size: number; dimensions: { width: number; height: number } }> };
    for (const draft of drafts) {
      assetBytesMap[draft.sha256] = draft.bytes;
      manifest.assets[draft.sha256] = {
        sha256: draft.sha256,
        mime_type: draft.mimeType,
        byte_size: draft.bytes.byteLength,
        dimensions: { width: draft.width, height: draft.height },
      };
    }

    const packed = packArchive({ document: kit, assets: assetBytesMap, manifest });
    expect(packed.ok).toBe(true);
    if (!packed.ok || !packed.archive) return;

    const encoder = new TextEncoder();
    const entries = [
      { name: "manifest.json", data: encoder.encode(JSON.stringify(manifest, null, 2)) },
      { name: "document.json", data: encoder.encode(JSON.stringify(kit)) },
      ...Object.entries(assetBytesMap).map(([sha, data]) => ({
        name: `assets/${sha}`,
        data,
      })),
    ];

    const unpacked = await unpackArchive(entries);
    expect(unpacked.ok).toBe(true);
    if (!unpacked.ok || !unpacked.archive) return;

    expect(unpacked.archive.document).toEqual(kit);
    expect(Object.keys(unpacked.archive.assets).sort()).toEqual(
      Object.keys(assetBytesMap).sort()
    );
    for (const [sha, bytes] of Object.entries(assetBytesMap)) {
      expect(unpacked.archive.assets[sha]).toEqual(bytes);
    }

    // Verify recovered document is valid
    const recoveredDoc = unpacked.archive.document as { manifest: { title: string; document_id: { value: string }; project_id: { value: string }; pages: unknown[]; revision: number; }; tokens: unknown[]; components: unknown[]; };
    expect(recoveredDoc.manifest.title).toBe("Roundtrip Test");
    expect(recoveredDoc.components.length).toBeGreaterThan(0);
    expect(recoveredDoc.tokens.length).toBeGreaterThan(0);
  });
});
