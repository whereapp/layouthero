import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DocumentStore,
  type Document,
} from "@layouthero/core";
import type { RendererScene, RustRenderer } from "@layouthero/renderer";
import {
  createCheckpointRepository,
  createBlankDocument,
  type IndexedDbCheckpointRepository,
  type LoadedProject,
  type ProjectSummary,
  type StorageResult,
} from "../storage/index.ts";
import {
  MockIndexedDbEnvironment,
  createMockBroadcastChannelBus,
} from "../storage/__tests__/mockIndexedDb.ts";
import { applyCanvasCommand } from "../canvas/connectCanvas.ts";
import { createEllipseCommand } from "../canvas/frameCommand.ts";
import { createPageCommand } from "../canvas/pageCommand.ts";
import {
  matchesDurableSummary,
  projectThumbnailKey,
  useProjectThumbnails,
  type ThumbnailRepository,
} from "./useProjectThumbnails.ts";

const SAMPLE_PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 42]);

function createTestRepository(): IndexedDbCheckpointRepository {
  const idbEnv = new MockIndexedDbEnvironment();
  const bus = createMockBroadcastChannelBus();
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 11, 18, 12, 0, tick++));
  return createCheckpointRepository({
    dbName: "layouthero-thumbnail-test",
    tabId: "tab-thumbnails",
    indexedDB: idbEnv.factory,
    broadcastChannelFactory: bus,
    now,
  });
}

function documentWithFirstPage(): Document {
  const blank = createBlankDocument({ title: "Miniatura" });
  if (!blank.ok) throw new Error(blank.error.message);
  const store = new DocumentStore({ document: blank.value });
  const firstPage = store.getDocument().manifest.pages[0]!;
  const ellipse = createEllipseCommand({
    document: store.getDocument(),
    pageId: firstPage.id.value,
    name: "Elipsa 1",
    geometry: { x: 24, y: 24, width: 96, height: 96 },
  });
  if (!ellipse.ok) throw new Error(ellipse.message);
  const firstApplied = applyCanvasCommand(store, ellipse.batch);
  if (!firstApplied.ok) throw new Error(firstApplied.error.message);
  const secondPage = createPageCommand({ document: store.getDocument() });
  if (!secondPage.ok) throw new Error(secondPage.message);
  const pageApplied = applyCanvasCommand(store, secondPage.batch);
  if (!pageApplied.ok) throw new Error(pageApplied.error.message);
  const secondEllipse = createEllipseCommand({
    document: store.getDocument(),
    pageId: secondPage.pageId,
    name: "Elipsa 2",
    geometry: { x: 0, y: 0, width: 300, height: 200 },
  });
  if (!secondEllipse.ok) throw new Error(secondEllipse.message);
  const secondApplied = applyCanvasCommand(store, secondEllipse.batch);
  if (!secondApplied.ok) throw new Error(secondApplied.error.message);
  return store.getDocument();
}

function blankDocument(): Document {
  const blank = createBlankDocument({ title: "Pusta" });
  if (!blank.ok) throw new Error(blank.error.message);
  return blank.value;
}

function makeScene(width: number, height: number, png = SAMPLE_PNG): RendererScene {
  return {
    revision: 1,
    width,
    height,
    layoutContentHash: "hash-thumbnail",
    nodes: [],
    diagnostics: [],
    png,
    rgba: new Uint8Array(width * height * 4),
  };
}

function makeRenderer(projectShapesImpl?: RustRenderer["projectShapes"]) {
  const projectShapes = vi.fn(
    projectShapesImpl ??
      ((_document: Document, width: number, height: number) => makeScene(width, height)),
  );
  const dispose = vi.fn();
  const renderer = {
    project: vi.fn(),
    projectWire: vi.fn(),
    projectShapes,
    projectShapesWire: vi.fn(),
    hitTest: vi.fn(() => null),
    dispose,
  } as unknown as RustRenderer;
  return { renderer, projectShapes, dispose };
}

async function seed(
  repository: IndexedDbCheckpointRepository,
  title: string,
  initialDocument?: Document,
) {
  const created = await repository.createProject({ title, initialDocument });
  if (!created.ok) throw new Error(created.error.message);
  const listed = await repository.listProjects();
  if (!listed.ok) throw new Error(listed.error.message);
  const opened = await repository.open(created.value.projectId);
  if (!opened.ok) throw new Error(opened.error.message);
  const summary = listed.value.find((item) => item.projectId === created.value.projectId);
  if (!summary) throw new Error("summary missing");
  return { summary, opened: opened.value };
}

describe("projectListThumbnail helpers", () => {
  it("keys thumbnails by project, document and both revisions", () => {
    const base = {
      projectId: "project-1",
      documentId: "document-1",
      revision: 3,
      documentRevision: 4,
    };
    expect(projectThumbnailKey(base)).toBe("project-1:document-1:3:4");
    expect(projectThumbnailKey({ ...base, revision: 4 })).not.toBe(projectThumbnailKey(base));
    expect(projectThumbnailKey({ ...base, documentRevision: 5 })).not.toBe(projectThumbnailKey(base));
    expect(projectThumbnailKey({ ...base, documentId: "document-2" })).not.toBe(projectThumbnailKey(base));
  });

  it("rejects an opened record that does not match the listed revision", async () => {
    const repository = createTestRepository();
    const { summary, opened } = await seed(repository, "Zgodny", documentWithFirstPage());
    expect(matchesDurableSummary(summary, opened)).toBe(true);
    expect(
      matchesDurableSummary(
        { ...summary, revision: summary.revision + 1 },
        opened,
      ),
    ).toBe(false);
    expect(
      matchesDurableSummary(
        { ...summary, documentRevision: summary.documentRevision + 1 },
        opened,
      ),
    ).toBe(false);
    expect(
      matchesDurableSummary({ ...summary, documentId: "other-document" }, opened),
    ).toBe(false);
  });
});

describe("useProjectThumbnails", () => {
  it("renders only the first page with the real inline loader contract and disposes on unmount", async () => {
    const repository = createTestRepository();
    const { summary, opened } = await seed(repository, "Pierwsza strona", documentWithFirstPage());
    const { renderer, projectShapes, dispose } = makeRenderer();
    const loadRenderer = vi.fn(async () => renderer);

    const { result, unmount } = renderHook(() =>
      useProjectThumbnails({
        repository,
        summaries: [summary],
        loadRenderer,
      }),
    );

    await waitFor(() => {
      expect(result.current[projectThumbnailKey(summary)]?.status).toBe("ready");
    });
    const state = result.current[projectThumbnailKey(summary)];
    expect(state?.status).toBe("ready");
    if (state?.status !== "ready") return;
    expect(state).toMatchObject({ width: 120, height: 120 });
    expect(state.src.startsWith("data:image/png;base64,")).toBe(true);
    expect(projectShapes).toHaveBeenCalledTimes(1);
    const [renderDocument, width, height] = projectShapes.mock.calls[0]!;
    expect(renderDocument.manifest.pages).toHaveLength(1);
    expect(renderDocument.manifest.pages[0]!.id.value).toBe(
      opened.document.manifest.pages[0]!.id.value,
    );
    expect(renderDocument.manifest.pages[0]!.nodes).toHaveLength(1);
    expect(width).toBe(120);
    expect(height).toBe(120);
    expect(loadRenderer).toHaveBeenCalledTimes(1);

    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("ignores a stale async open result after the summary revision changes", async () => {
    const realRepository = createTestRepository();
    const original = await seed(realRepository, "Przed zmianą", documentWithFirstPage());
    const renamed = await realRepository.renameProject({
      projectId: original.summary.projectId,
      expectedRevision: original.summary.revision,
      title: "Po zmianie",
    });
    if (!renamed.ok) throw new Error(renamed.error.message);
    const freshOpen = await realRepository.open(original.summary.projectId);
    if (!freshOpen.ok) throw new Error(freshOpen.error.message);
    const freshList = await realRepository.listProjects();
    if (!freshList.ok) throw new Error(freshList.error.message);
    const freshSummary = freshList.value[0]!;

    let resolveOld!: (value: StorageResult<LoadedProject>) => void;
    const oldOpenPromise = new Promise<StorageResult<LoadedProject>>((resolve) => {
      resolveOld = resolve;
    });
    const open = vi
      .fn<ThumbnailRepository["open"]>()
      .mockImplementationOnce(() => oldOpenPromise)
      .mockResolvedValueOnce({ ok: true, value: freshOpen.value });
    const staleRepository: ThumbnailRepository = { open };
    const { renderer, projectShapes } = makeRenderer();
    const loadRenderer = vi.fn(async () => renderer);

    const { result, rerender } = renderHook(
      ({ summaries }: { summaries: ProjectSummary[] }) =>
        useProjectThumbnails({ repository: staleRepository, summaries, loadRenderer }),
      { initialProps: { summaries: [original.summary] } },
    );
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));

    rerender({ summaries: [freshSummary] });
    const freshKey = projectThumbnailKey(freshSummary);
    await waitFor(() => {
      expect(result.current[freshKey]?.status).toBe("ready");
    });
    expect(projectShapes).toHaveBeenCalledTimes(1);
    expect(projectShapes.mock.calls[0]![0].manifest.title).toBe("Po zmianie");

    await act(async () => {
      resolveOld({ ok: true, value: original.opened });
      await oldOpenPromise;
      await Promise.resolve();
    });
    expect(result.current[freshKey]?.status).toBe("ready");
    expect(result.current[projectThumbnailKey(original.summary)]).toBeUndefined();
    expect(projectShapes).toHaveBeenCalledTimes(1);
  });

  it("drops an in-flight renderer load when the target changes and renders only the current project", async () => {
    const repository = createTestRepository();
    const first = await seed(repository, "Pierwszy cel", documentWithFirstPage());
    const second = await seed(repository, "Drugi cel", documentWithFirstPage());

    let resolveRenderer!: (renderer: RustRenderer) => void;
    const rendererPromise = new Promise<RustRenderer>((resolve) => {
      resolveRenderer = resolve;
    });
    const { renderer, projectShapes, dispose } = makeRenderer();
    const loadRenderer = vi.fn(() => rendererPromise);

    const { result, rerender, unmount } = renderHook(
      ({ summaries }: { summaries: ProjectSummary[] }) =>
        useProjectThumbnails({
          repository,
          summaries,
          loadRenderer,
        }),
      { initialProps: { summaries: [first.summary] } },
    );
    await waitFor(() => expect(loadRenderer).toHaveBeenCalledTimes(1));

    rerender({ summaries: [second.summary] });
    await act(async () => {
      resolveRenderer(renderer);
      await rendererPromise;
    });

    const secondKey = projectThumbnailKey(second.summary);
    await waitFor(() => {
      expect(result.current[secondKey]?.status).toBe("ready");
    });
    expect(projectShapes).toHaveBeenCalledTimes(1);
    const renderDocument = projectShapes.mock.calls[0]![0];
    expect(renderDocument.manifest.title).toBe("Drugi cel");
    expect(renderDocument.manifest.revision).toBe(second.summary.documentRevision);
    expect(result.current[projectThumbnailKey(first.summary)]).toBeUndefined();
    expect(loadRenderer).toHaveBeenCalledTimes(1);

    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("shows an honest unavailable state when the WASM renderer fails", async () => {
    const repository = createTestRepository();
    const { summary } = await seed(repository, "Bez WASM", documentWithFirstPage());
    const loadRenderer = vi.fn(async () => {
      throw new Error("HTTP 500 while loading /lh_adapter.wasm");
    });

    const { result } = renderHook(() =>
      useProjectThumbnails({ repository, summaries: [summary], loadRenderer }),
    );
    const key = projectThumbnailKey(summary);
    await waitFor(() => {
      expect(result.current[key]?.status).toBe("unavailable");
    });
    const state = result.current[key];
    expect(state).toMatchObject({
      status: "unavailable",
      reason: "renderer-unavailable",
    });
    if (state?.status === "unavailable") {
      expect(state.message).toContain("Renderer WASM");
    }
    expect(loadRenderer).toHaveBeenCalledTimes(1);
  });

  it("keeps empty and oversized first pages out of the renderer", async () => {
    const repository = createTestRepository();
    const empty = await seed(repository, "Pusta", blankDocument());
    const blank = createBlankDocument({ title: "Duża" });
    if (!blank.ok) throw new Error(blank.error.message);
    const store = new DocumentStore({ document: blank.value });
    const huge = createEllipseCommand({
      document: store.getDocument(),
      pageId: store.getDocument().manifest.pages[0]!.id.value,
      name: "Ogromna",
      geometry: { x: 0, y: 0, width: 3000, height: 3000 },
    });
    if (!huge.ok) throw new Error(huge.message);
    const applied = applyCanvasCommand(store, huge.batch);
    if (!applied.ok) throw new Error(applied.error.message);
    const oversized = await seed(repository, "Duża", store.getDocument());
    const loadRenderer = vi.fn();

    const { result } = renderHook(() =>
      useProjectThumbnails({
        repository,
        summaries: [empty.summary, oversized.summary],
        loadRenderer,
      }),
    );
    const emptyKey = projectThumbnailKey(empty.summary);
    const oversizedKey = projectThumbnailKey(oversized.summary);
    await waitFor(() => {
      expect(result.current[emptyKey]).toMatchObject({ status: "unavailable", reason: "empty" });
      expect(result.current[oversizedKey]).toMatchObject({ status: "unavailable", reason: "too-large" });
    });
    expect(loadRenderer).not.toHaveBeenCalled();
  });

  it("marks a mismatched durable record as stale instead of showing old pixels", async () => {
    const repository = createTestRepository();
    const { summary, opened } = await seed(repository, "Zmieniony w tle", documentWithFirstPage());
    const loadRenderer = vi.fn();
    const staleRepository: ThumbnailRepository = {
      open: vi.fn(async () => ({
        ok: true,
        value: { ...opened, documentRevision: opened.documentRevision + 1 },
      })),
    };
    const { result } = renderHook(() =>
      useProjectThumbnails({
        repository: staleRepository,
        summaries: [summary],
        loadRenderer,
      }),
    );
    const key = projectThumbnailKey(summary);
    await waitFor(() => {
      expect(result.current[key]).toMatchObject({ status: "unavailable", reason: "stale" });
    });
    expect(loadRenderer).not.toHaveBeenCalled();
  });
});
