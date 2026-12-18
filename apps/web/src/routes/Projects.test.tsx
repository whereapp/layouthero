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
import {
  createCheckpointRepository,
  type IndexedDbCheckpointRepository,
} from "../storage/index.ts";
import {
  MockIndexedDbEnvironment,
  createMockBroadcastChannelBus,
} from "../storage/__tests__/mockIndexedDb.ts";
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

function renderApp(repository: IndexedDbCheckpointRepository) {
  const router = createMemoryRouter(
    [
      { path: "/projects", element: <Projects repository={repository} /> },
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
