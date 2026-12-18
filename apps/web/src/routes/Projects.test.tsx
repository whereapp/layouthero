import { describe, expect, it, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { DocumentStore } from "@layouthero/core";
import type { RendererScene, RustRenderer } from "@layouthero/renderer";
import {
  createCheckpointRepository,
  createBlankDocument,
  type IndexedDbCheckpointRepository,
} from "../storage/index.ts";
import { applyCanvasCommand } from "../canvas/connectCanvas.ts";
import { createEllipseCommand } from "../canvas/frameCommand.ts";
import { projectThumbnailKey } from "../projects/useProjectThumbnails.ts";
import {
  MockIndexedDbEnvironment,
  createMockBroadcastChannelBus,
} from "../storage/__tests__/mockIndexedDb.ts";
import { PREFERENCES_STORAGE_KEY } from "../preferences";
import { Projects, NewProject } from "./Projects";
import { Plan } from "./Plan";

function createTestRepository(): IndexedDbCheckpointRepository {
  const idbEnv = new MockIndexedDbEnvironment();
  const bus = createMockBroadcastChannelBus();
  let tick = 0;
  const now = () => new Date(Date.UTC(2026, 11, 17, 12, 0, tick++));
  return createCheckpointRepository({
    dbName: "layouthero-components-test",
    tabId: "tab-components",
    indexedDB: idbEnv.factory,
    broadcastChannelFactory: bus,
    now,
  });
}

function renderApp(
  repository: IndexedDbCheckpointRepository,
  loadRenderer?: (signal?: AbortSignal) => Promise<RustRenderer>,
) {
  const router = createMemoryRouter(
    [
      {
        path: "/projects",
        element: <Projects repository={repository} loadRenderer={loadRenderer} />,
      },
      { path: "/projects/new", element: <NewProject repository={repository} /> },
      { path: "/p/:projectId/plan", element: <Plan /> },
    ],
    { initialEntries: ["/projects"] },
  );
  return { ...render(<RouterProvider router={router} />), router };
}

async function seedProject(repository: IndexedDbCheckpointRepository, title: string) {
  const created = await repository.createProject({ title });
  if (!created.ok) throw new Error(created.error.message);
  return created.value;
}

function documentWithEllipse(): ReturnType<typeof createBlankDocument> & { ok: true } {
  const blank = createBlankDocument({ title: "Miniatura" });
  if (!blank.ok) throw new Error(blank.error.message);
  const store = new DocumentStore({ document: blank.value });
  const ellipse = createEllipseCommand({
    document: store.getDocument(),
    pageId: store.getDocument().manifest.pages[0]!.id.value,
    name: "Elipsa 1",
    geometry: { x: 24, y: 24, width: 96, height: 96 },
  });
  if (!ellipse.ok) throw new Error(ellipse.message);
  const applied = applyCanvasCommand(store, ellipse.batch);
  if (!applied.ok) throw new Error(applied.error.message);
  return { ok: true, value: store.getDocument() };
}

const SAMPLE_PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7]);

function fakeThumbnailRenderer() {
  const projectShapes = vi.fn((_document: unknown, width: number, height: number): RendererScene => ({
    revision: 1,
    width,
    height,
    layoutContentHash: "hash-thumbnail",
    nodes: [],
    diagnostics: [],
    png: SAMPLE_PNG,
    rgba: new Uint8Array(width * height * 4),
  }));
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

describe("Projects route (M1-07)", () => {
  it("shows an empty state without fake sample projects", async () => {
    renderApp(createTestRepository());
    expect(screen.getByRole("heading", { name: /^Projekty$/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/Nie masz jeszcze lokalnych projektów/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Sample projects/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Forma/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Atlas/i)).not.toBeInTheDocument();
  });

  it("creates a real project and navigates to it", async () => {
    const repository = createTestRepository();
    renderApp(repository);

    fireEvent.click(screen.getByRole("link", { name: /Utwórz projekt/i }));
    const input = screen.getByLabelText(/Nazwa projektu/i);
    fireEvent.change(input, { target: { value: "Projekt alfa" } });
    expect(screen.getByRole("button", { name: /Utwórz projekt/i })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Utwórz projekt/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Plan/i })).toBeInTheDocument();
    });
    const summaries = await act(async () => {
      return await repository.listProjects();
    });
    expect(summaries.value).toHaveLength(1);
    expect(summaries.value[0].title).toBe("Projekt alfa");
    expect(typeof summaries.value[0].projectId).toBe("string");
    expect(summaries.value[0].projectId).not.toBe("Projekt alfa");
  });

  it("disables create when the title is empty", () => {
    const repository = createTestRepository();
    renderApp(repository);
    fireEvent.click(screen.getByRole("link", { name: /Utwórz projekt/i }));
    const button = screen.getByRole("button", { name: /Utwórz projekt/i });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(screen.queryByTestId("project-card")).not.toBeInTheDocument();
  });

  it("lists seeded projects after reload (new repository, same database)", async () => {
    const idbEnv = new MockIndexedDbEnvironment();
    const bus = createMockBroadcastChannelBus();
    const now = () => new Date("2026-12-17T12:00:00.000Z");
    const repoA = createCheckpointRepository({
      dbName: "layouthero-reload-ui",
      tabId: "tab-a",
      indexedDB: idbEnv.factory,
      broadcastChannelFactory: bus,
      now,
    });
    await seedProject(repoA, "Przed przeładowaniem");

    renderApp(
      createCheckpointRepository({
        dbName: "layouthero-reload-ui",
        tabId: "tab-b",
        indexedDB: idbEnv.factory,
        broadcastChannelFactory: bus,
        now,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Przed przeładowaniem");
    });
    expect(screen.getByText(/rewizja dokumentu 1/)).toBeInTheDocument();
  });

  it("opens a project by id after reload", async () => {
    const idbEnv = new MockIndexedDbEnvironment();
    const bus = createMockBroadcastChannelBus();
    const now = () => new Date("2026-12-17T12:00:00.000Z");
    const repoA = createCheckpointRepository({
      dbName: "layouthero-open-reload",
      tabId: "tab-a",
      indexedDB: idbEnv.factory,
      broadcastChannelFactory: bus,
      now,
    });
    const created = await seedProject(repoA, "Do otwarcia");

    renderApp(
      createCheckpointRepository({
        dbName: "layouthero-open-reload",
        tabId: "tab-b",
        indexedDB: idbEnv.factory,
        broadcastChannelFactory: bus,
        now,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Do otwarcia");
    });
    const link = screen.getByRole("link", { name: /Otwórz projekt/i });
    expect(link).toHaveAttribute("href", `/p/${encodeURIComponent(created.projectId)}/plan`);
  });

  it("renames a project through the dialog; Escape cancels", async () => {
    const repository = createTestRepository();
    await seedProject(repository, "Do zmiany");
    renderApp(repository);
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Do zmiany");
    });

    fireEvent.click(screen.getByRole("button", { name: /Zmień nazwę/i }));
    const dialogInput = screen.getByTestId("rename-dialog-input");
    expect(dialogInput).toHaveFocus();
    fireEvent.change(dialogInput, { target: { value: "Zmieniona nazwa" } });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Zmień nazwę projektu/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("project-title")).toHaveTextContent("Do zmiany");

    fireEvent.click(screen.getByRole("button", { name: /Zmień nazwę/i }));
    fireEvent.change(screen.getByTestId("rename-dialog-input"), {
      target: { value: "Ostateczna nazwa" },
    });
    const dialog = screen.getByRole("dialog", { name: /Zmień nazwę projektu/i });
    fireEvent.click(within(dialog).getByTestId("rename-dialog-save"));
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Ostateczna nazwa");
    });
  });

  it("deletes a project only after explicit confirmation", async () => {
    const repository = createTestRepository();
    await seedProject(repository, "Do usunięcia");
    renderApp(repository);
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Do usunięcia");
    });

    fireEvent.click(screen.getByRole("button", { name: /Usuń projekt/i }));
    fireEvent.click(screen.getByRole("button", { name: /Anuluj/ }));
    expect(screen.getByTestId("project-title")).toHaveTextContent("Do usunięcia");

    fireEvent.click(screen.getByRole("button", { name: /Usuń projekt/i }));
    const dialog = screen.getByRole("dialog", { name: /Usuń projekt/ });
    fireEvent.click(within(dialog).getByTestId("delete-confirm"));
    await waitFor(() => {
      expect(screen.queryByTestId("project-card")).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Nie masz jeszcze lokalnych projektów/i)).toBeInTheDocument();
  });

  it("duplicates from the Projects UI, restores a trashed copy under an occupied name, and leaves original settings alone", async () => {
    const repository = createTestRepository();
    const sourceDoc = documentWithEllipse();
    const source = await repository.createProject({
      title: "Projekt źródłowy",
      initialDocument: sourceDoc.value,
    });
    if (!source.ok) throw new Error(source.error.message);
    const prefKey = PREFERENCES_STORAGE_KEY;
    const prefsBefore = window.localStorage.getItem(prefKey);
    window.localStorage.setItem(
      prefKey,
      JSON.stringify({ theme: "dark", density: "compact", custom: "keep" }),
    );
    const prefsRaw = window.localStorage.getItem(prefKey);

    try {
      const { router } = renderApp(repository);
      await waitFor(() => {
        expect(screen.getAllByTestId("project-card")).toHaveLength(1);
      });
      const sourceCardBefore = screen.getByTestId("project-card");
      const originalAttrs = { ...sourceCardBefore.dataset };
      expect(sourceCardBefore).toHaveAttribute("data-project-id", source.value.projectId);
      expect(sourceCardBefore).toHaveAttribute("data-document-id", source.value.documentId);
      expect(sourceCardBefore).toHaveAttribute("data-storage-revision", "1");
      expect(within(sourceCardBefore).getByTestId("project-title")).toHaveTextContent(
        "Projekt źródłowy",
      );

      fireEvent.click(within(sourceCardBefore).getByTestId("duplicate-project-button"));
      const duplicateDialog = screen.getByRole("dialog", { name: /Duplikuj projekt/i });
      const duplicateInput = screen.getByTestId("duplicate-dialog-input");
      expect(duplicateInput).toHaveFocus();
      expect(duplicateInput).toHaveValue("Projekt źródłowy (kopia)");
      fireEvent.click(within(duplicateDialog).getByTestId("duplicate-dialog-save"));
      await waitFor(() => {
        expect(screen.getAllByTestId("project-card")).toHaveLength(2);
      });
      expect(screen.getByTestId("projects-notice")).toHaveTextContent(/Utworzono kopię/);

      const copyCard = screen
        .getAllByTestId("project-card")
        .find((card) => card.getAttribute("data-project-id") !== source.value.projectId);
      expect(copyCard).toBeDefined();
      const copyId = copyCard!.getAttribute("data-project-id")!;
      expect(copyId).not.toBe(source.value.projectId);
      expect(copyCard).toHaveAttribute("data-document-revision", "1");
      expect(within(copyCard!).getByTestId("project-title")).toHaveTextContent(
        "Projekt źródłowy (kopia)",
      );
      const originalAfterDuplicate = screen
        .getAllByTestId("project-card")
        .find((card) => card.getAttribute("data-project-id") === source.value.projectId)!;
      expect({ ...originalAfterDuplicate.dataset }).toEqual(originalAttrs);
      expect(window.localStorage.getItem(prefKey)).toBe(prefsRaw);

      fireEvent.click(within(copyCard!).getByTestId("delete-project-button"));
      const deleteDialog = screen.getByRole("dialog", { name: /Usuń projekt/i });
      fireEvent.click(within(deleteDialog).getByTestId("delete-confirm"));
      await waitFor(() => {
        expect(screen.getAllByTestId("project-card")).toHaveLength(1);
        expect(screen.getAllByTestId("trash-item")).toHaveLength(1);
      });
      const trashItem = screen.getByTestId("trash-item");
      expect(trashItem).toHaveAttribute("data-project-id", copyId);
      expect(within(trashItem).getByTestId("trash-title")).toHaveTextContent(
        "Projekt źródłowy (kopia)",
      );

      fireEvent.click(screen.getByRole("link", { name: /Utwórz projekt/i }));
      fireEvent.change(screen.getByLabelText(/Nazwa projektu/i), {
        target: { value: "Projekt źródłowy (kopia)" },
      });
      fireEvent.click(screen.getByRole("button", { name: /Utwórz projekt/i }));
      await waitFor(() => {
        expect(screen.getByRole("heading", { name: /Plan/i })).toBeInTheDocument();
      });
      await act(async () => {
        await router.navigate("/projects");
      });
      await waitFor(() => {
        expect(screen.getAllByTestId("project-card")).toHaveLength(2);
        expect(screen.getAllByTestId("trash-item")).toHaveLength(1);
      });
      const occupierCard = screen
        .getAllByTestId("project-card")
        .find(
          (card) =>
            within(card).getByTestId("project-title").textContent ===
            "Projekt źródłowy (kopia)",
        )!;
      const occupierId = occupierCard.getAttribute("data-project-id")!;
      const occupierAttrs = { ...occupierCard.dataset };

      fireEvent.click(
        within(screen.getByTestId("trash-item")).getByTestId("restore-trash-button"),
      );
      await waitFor(() => {
        expect(screen.getAllByTestId("project-card")).toHaveLength(3);
        expect(screen.queryByTestId("trash-item")).not.toBeInTheDocument();
      });
      const restoredCard = screen
        .getAllByTestId("project-card")
        .find((card) => card.getAttribute("data-project-id") === copyId)!;
      expect(within(restoredCard).getByTestId("project-title")).toHaveTextContent(
        "Projekt źródłowy (kopia) (przywrócony)",
      );
      expect(screen.getByTestId("projects-notice")).toHaveTextContent(
        /Nazwa „Projekt źródłowy \(kopia\)” była zajęta/,
      );
      const occupierAfter = screen
        .getAllByTestId("project-card")
        .find((card) => card.getAttribute("data-project-id") === occupierId)!;
      expect({ ...occupierAfter.dataset }).toEqual(occupierAttrs);
      const originalAfterAll = screen
        .getAllByTestId("project-card")
        .find((card) => card.getAttribute("data-project-id") === source.value.projectId)!;
      expect({ ...originalAfterAll.dataset }).toEqual(originalAttrs);
      expect(window.localStorage.getItem(prefKey)).toBe(prefsRaw);

      const restoredLoaded = await repository.open(copyId);
      expect(restoredLoaded.ok).toBe(true);
      if (restoredLoaded.ok) {
        expect(restoredLoaded.value.title).toBe("Projekt źródłowy (kopia) (przywrócony)");
        expect(restoredLoaded.value.documentRevision).toBe(2);
        expect(restoredLoaded.value.document.manifest.pages[0]!.nodes.map((node) => node.name)).toEqual([
          "Elipsa 1",
        ]);
      }

      // Permanent removal from trash is still behind an explicit confirmation.
      fireEvent.click(within(restoredCard).getByTestId("delete-project-button"));
      const secondDeleteDialog = screen.getByRole("dialog", { name: /Usuń projekt/i });
      fireEvent.click(within(secondDeleteDialog).getByTestId("delete-confirm"));
      await waitFor(() => {
        expect(screen.getAllByTestId("trash-item")).toHaveLength(1);
      });
      fireEvent.click(within(screen.getByTestId("trash-item")).getByTestId("delete-trash-button"));
      const permanentDialog = screen.getByRole("dialog", {
        name: /Usuń bezpowrotnie z kosza/i,
      });
      fireEvent.click(within(permanentDialog).getByTestId("trash-delete-confirm"));
      await waitFor(() => {
        expect(screen.queryByTestId("trash-item")).not.toBeInTheDocument();
      });
      expect(screen.getByTestId("projects-trash-empty")).toBeInTheDocument();
      expect(screen.getAllByTestId("project-card")).toHaveLength(2);
      expect(await repository.open(copyId).then((res) => (res.ok ? "found" : res.error.code))).toBe(
        "NOT_FOUND",
      );
    } finally {
      if (prefsBefore === null) window.localStorage.removeItem(prefKey);
      else window.localStorage.setItem(prefKey, prefsBefore);
    }
  });

  it("filters projects by title and sorts the local list", async () => {
    const repository = createTestRepository();
    await seedProject(repository, "Alfa");
    await seedProject(repository, "Żółty żółw");
    await seedProject(repository, "Beta");
    renderApp(repository);
    await waitFor(() => {
      expect(screen.getAllByTestId("project-title")).toHaveLength(3);
    });
    const titles = () => screen.getAllByTestId("project-title").map((node) => node.textContent);
    expect(titles()).toEqual(["Beta", "Żółty żółw", "Alfa"]);
    expect(screen.getByTestId("projects-result-count")).toHaveTextContent("Liczba projektów: 3.");

    const search = screen.getByRole("searchbox", { name: "Szukaj projektów" });
    fireEvent.change(search, { target: { value: "zolw" } });
    expect(titles()).toEqual(["Żółty żółw"]);
    expect(screen.getByTestId("projects-result-count")).toHaveTextContent("1 z 3");

    fireEvent.change(search, { target: { value: "nie-ma-takiego" } });
    expect(screen.getByTestId("projects-no-results")).toHaveTextContent(/Brak projektów pasujących/);
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search).toHaveValue("");
    expect(titles()).toHaveLength(3);

    const sort = screen.getByRole("combobox", { name: "Sortowanie projektów" });
    fireEvent.change(sort, { target: { value: "title-asc" } });
    expect(titles()).toEqual(["Alfa", "Beta", "Żółty żółw"]);
    fireEvent.change(sort, { target: { value: "title-desc" } });
    expect(titles()).toEqual(["Żółty żółw", "Beta", "Alfa"]);

    fireEvent.change(search, { target: { value: "alfa" } });
    fireEvent.click(screen.getByTestId("projects-search-clear"));
    expect(search).toHaveValue("");
    expect(titles()).toHaveLength(3);
  });

  it("renders a first-page thumbnail and refreshes it after rename", async () => {
    const repository = createTestRepository();
    const doc = documentWithEllipse().value;
    const created = await repository.createProject({
      title: "Projekt z miniaturą",
      initialDocument: doc,
    });
    if (!created.ok) throw new Error(created.error.message);
    const { renderer, projectShapes } = fakeThumbnailRenderer();
    const loadRenderer = vi.fn(async () => renderer);
    renderApp(repository, loadRenderer);

    const card = await screen.findByTestId("project-card");
    expect(card).toHaveAttribute("data-document-revision", String(doc.manifest.revision));
    expect(card).toHaveAttribute("data-storage-revision", "1");
    const firstKey = card.getAttribute("data-thumbnail-key");
    await waitFor(() => {
      expect(within(card).getByTestId("project-thumbnail"))
        .toHaveAttribute("data-thumbnail-status", "ready");
    });
    const firstImage = within(card).getByTestId("project-thumbnail-image");
    expect(firstImage.getAttribute("alt")).toMatch(
      new RegExp(`Projekt z miniaturą.*rewizja dokumentu ${doc.manifest.revision}`),
    );
    expect(firstImage.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    expect(projectShapes).toHaveBeenCalledTimes(1);
    expect(projectShapes.mock.calls[0]![0].manifest.pages).toHaveLength(1);

    fireEvent.click(within(card).getByTestId("rename-project-button"));
    const input = screen.getByTestId("rename-dialog-input");
    fireEvent.change(input, { target: { value: "Nowa nazwa miniatury" } });
    fireEvent.click(screen.getByTestId("rename-dialog-save"));
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Nowa nazwa miniatury");
      expect(screen.getByTestId("project-card")).toHaveAttribute(
        "data-document-revision",
        String(doc.manifest.revision + 1),
      );
    });
    const renamedCard = screen.getByTestId("project-card");
    expect(renamedCard).toHaveAttribute("data-storage-revision", "2");
    expect(renamedCard.getAttribute("data-thumbnail-key")).not.toBe(firstKey);
    const renamedSummary = (await repository.listProjects()).value[0]!;
    expect(renamedCard).toHaveAttribute("data-thumbnail-key", projectThumbnailKey(renamedSummary));
    await waitFor(() => {
      expect(within(renamedCard).getByTestId("project-thumbnail"))
        .toHaveAttribute("data-thumbnail-status", "ready");
    });
    expect(projectShapes).toHaveBeenCalledTimes(2);
  });

  it("shows an honest unavailable preview when WASM fails and keeps project actions", async () => {
    const repository = createTestRepository();
    await repository.createProject({
      title: "Awaria miniatur",
      initialDocument: documentWithEllipse().value,
    });
    const loadRenderer = vi.fn(async () => {
      throw new Error("HTTP 500 /lh_adapter.wasm");
    });
    renderApp(repository, loadRenderer);

    const card = await screen.findByTestId("project-card");
    await waitFor(() => {
      const preview = within(card).getByTestId("project-thumbnail");
      expect(preview).toHaveAttribute("data-thumbnail-status", "unavailable");
      expect(preview).toHaveAttribute("data-thumbnail-reason", "renderer-unavailable");
    });
    expect(within(card).getByTestId("project-thumbnail-unavailable")).toHaveTextContent("Podgląd niedostępny");
    expect(within(card).queryByTestId("project-thumbnail-image")).not.toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Otwórz projekt/i })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /Zmień nazwę/i })).toBeInTheDocument();
  });

  it("shows an honest empty preview without loading WASM for a blank first page", async () => {
    const repository = createTestRepository();
    await seedProject(repository, "Pusty projekt");
    const loadRenderer = vi.fn(async () => fakeThumbnailRenderer().renderer);
    renderApp(repository, loadRenderer);

    const card = await screen.findByTestId("project-card");
    await waitFor(() => {
      expect(within(card).getByTestId("project-thumbnail"))
        .toHaveAttribute("data-thumbnail-status", "unavailable");
      expect(within(card).getByTestId("project-thumbnail"))
        .toHaveAttribute("data-thumbnail-reason", "empty");
    });
    expect(within(card).getByTestId("project-thumbnail-unavailable")).toHaveTextContent("Pusta strona");
    expect(loadRenderer).not.toHaveBeenCalled();
  });

  it("exports recovery json as a download", async () => {
    const repository = createTestRepository();
    await seedProject(repository, "Eksport");
    renderApp(repository);
    await waitFor(() => {
      expect(screen.getByTestId("project-title")).toHaveTextContent("Eksport");
    });

    const clicks: HTMLAnchorElement[] = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
      clicks.push(this as HTMLAnchorElement);
    });

    fireEvent.click(screen.getByRole("button", { name: /Eksport odzyskiwania/i }));
    await waitFor(() => {
      expect(clicks.length).toBeGreaterThan(0);
    });
    const anchor = clicks[clicks.length - 1];
    expect(anchor.download).toContain("layouthero-recovery");
    expect(anchor.download).toMatch(/\.json$/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    spy.mockRestore();
  });
});

describe("NewProject route (M1-07)", () => {
  it("renders an enabled form and creates a project on submit", async () => {
    const repository = createTestRepository();
    render(
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: "/projects/new", element: <NewProject repository={repository} /> },
            { path: "/p/:projectId/plan", element: <Plan /> },
          ],
          { initialEntries: ["/projects/new"] },
        )}
      />,
    );
    expect(screen.getByRole("heading", { name: /Nowy projekt/i })).toBeInTheDocument();
    expect(screen.getByText(/Nie wymaga konta ani AI/i)).toBeInTheDocument();

    const button = screen.getByRole("button", { name: /Utwórz projekt/i });
    expect(button).toBeDisabled();

    const input = screen.getByLabelText(/Nazwa projektu/i);
    fireEvent.change(input, { target: { value: "Nowy pusty projekt" } });
    expect(button).not.toBeDisabled();

    fireEvent.click(button);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Plan/i })).toBeInTheDocument();
    });
    const summaries = await act(async () => {
      return await repository.listProjects();
    });
    expect(summaries.value).toHaveLength(1);
    expect(summaries.value[0].title).toBe("Nowy pusty projekt");
  });

  it("creates a project from SaaS starter kit and preserves document structure", async () => {
    const idbEnv = new MockIndexedDbEnvironment();
    const bus = createMockBroadcastChannelBus();
    let tick = 0;
    const now = () => new Date(Date.UTC(2026, 11, 17, 12, 0, tick++));
    const repository = createCheckpointRepository({
      dbName: "layouthero-components-test",
      tabId: "tab-components",
      indexedDB: idbEnv.factory,
      broadcastChannelFactory: bus,
      now,
    });
    render(
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: "/projects/new", element: <NewProject repository={repository} /> },
            { path: "/p/:projectId/plan", element: <Plan /> },
          ],
          { initialEntries: ["/projects/new"] },
        )}
      />,
    );

    const input = screen.getByLabelText(/Nazwa projektu/i);
    fireEvent.change(input, { target: { value: "Mój SaaS" } });

    // Select SaaS starter kit
    fireEvent.click(screen.getByTestId("starter-option-kit-saas"));

    fireEvent.click(screen.getByRole("button", { name: /Utwórz projekt/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Plan/i })).toBeInTheDocument();
    });

    const summaries = await act(async () => {
      return await repository.listProjects();
    });
    expect(summaries.value).toHaveLength(1);
    expect(summaries.value[0].title).toBe("Mój SaaS");

    // Reopen with new repository instance (simulate reload)
    const repoB = createCheckpointRepository({
      dbName: "layouthero-components-test",
      tabId: "tab-reload",
      indexedDB: idbEnv.factory,
      broadcastChannelFactory: bus,
      now,
    });

    const reopened = await act(async () => {
      return await repoB.open(summaries.value[0].projectId);
    });
    expect(reopened.ok).toBe(true);
    if (reopened.ok) {
      const doc = reopened.value.document;
      expect(doc.manifest.title).toBe("Mój SaaS");
      expect(doc.manifest.pages).toHaveLength(1);
      const page = doc.manifest.pages[0]!;
      expect(page.name).toBe("Overview Dashboard");
      expect(page.nodes.length).toBeGreaterThan(0);
      // Verify asset references are preserved
      const assetRefs = page.nodes.filter((n) => n.asset_ref).map((n) => n.asset_ref);
      expect(assetRefs.length).toBeGreaterThan(0);
      const stored = await repoB.listProjectAssets(reopened.value.projectId);
      expect(stored.ok).toBe(true);
      if (stored.ok) {
        expect(stored.value.rejected).toEqual([]);
        expect(new Set(stored.value.assets.map((asset) => asset.sha256))).toEqual(
          new Set(assetRefs.filter((ref): ref is string => typeof ref === "string")),
        );
        expect(new TextDecoder().decode(stored.value.assets[0]!.bytes)).toContain("<svg");
        expect(stored.value.assets[0]!.license).toBe("CC0-1.0");
      }
    }
  });

  it("creates a project from Commerce starter kit and preserves component instances", async () => {
    const repository = createTestRepository();
    render(
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: "/projects/new", element: <NewProject repository={repository} /> },
            { path: "/p/:projectId/plan", element: <Plan /> },
          ],
          { initialEntries: ["/projects/new"] },
        )}
      />,
    );

    const input = screen.getByLabelText(/Nazwa projektu/i);
    fireEvent.change(input, { target: { value: "Mój Sklep" } });

    fireEvent.click(screen.getByTestId("starter-option-kit-commerce"));
    fireEvent.click(screen.getByRole("button", { name: /Utwórz projekt/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Plan/i })).toBeInTheDocument();
    });

    const summaries = await act(async () => {
      return await repository.listProjects();
    });
    expect(summaries.value[0].title).toBe("Mój Sklep");

    const reopened = await act(async () => {
      return await repository.open(summaries.value[0].projectId);
    });
    expect(reopened.ok).toBe(true);
    if (reopened.ok) {
      const doc = reopened.value.document;
      expect(doc.manifest.pages[0]!.name).toBe("Product Catalog");
      // Verify component instances exist
      const instances = doc.manifest.pages[0]!.nodes.filter((n) => n.kind === "instance");
      expect(instances.length).toBeGreaterThan(0);
      expect(doc.components).toHaveLength(1);
      expect(doc.components[0]!.name).toBe("StoreButton");
    }
  });

  it("creates a project from Mobile starter kit with mobile breakpoint", async () => {
    const repository = createTestRepository();
    render(
      <RouterProvider
        router={createMemoryRouter(
          [
            { path: "/projects/new", element: <NewProject repository={repository} /> },
            { path: "/p/:projectId/plan", element: <Plan /> },
          ],
          { initialEntries: ["/projects/new"] },
        )}
      />,
    );

    const input = screen.getByLabelText(/Nazwa projektu/i);
    fireEvent.change(input, { target: { value: "Moja Apka" } });

    fireEvent.click(screen.getByTestId("starter-option-kit-mobile"));
    fireEvent.click(screen.getByRole("button", { name: /Utwórz projekt/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Plan/i })).toBeInTheDocument();
    });

    const summaries = await act(async () => {
      return await repository.listProjects();
    });
    expect(summaries.value[0].title).toBe("Moja Apka");

    const reopened = await act(async () => {
      return await repository.open(summaries.value[0].projectId);
    });
    expect(reopened.ok).toBe(true);
    if (reopened.ok) {
      const doc = reopened.value.document;
      expect(doc.manifest.pages[0]!.name).toBe("Onboarding Screen");
      const rootFrame = doc.manifest.pages[0]!.nodes.find((n) => n.id.value === doc.manifest.pages[0]!.ordered_root_ids[0]!.value);
      expect(rootFrame).toBeDefined();
      expect(rootFrame!.geometry.width).toBe(390); // Mobile breakpoint width
    }
  });
});
