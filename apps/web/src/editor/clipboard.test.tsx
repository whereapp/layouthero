import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import {
  DocumentStore,
  FORMAT_VERSION,
  PINNED_FONT_ID,
  parseId,
  sha256Hex,
  type Component,
  type Document,
  type Node,
  type Page,
  type Token,
} from "@layouthero/core";
import { LocalProjectContext } from "../components/LocalProjectContext.ts";
import { ProjectDesign } from "../routes/ProjectDesign.tsx";
import {
  createCheckpointRepository,
  createProjectSession,
  type IndexedDbCheckpointRepository,
  type ProjectStorageSession,
} from "../storage/index.ts";
import {
  MockIndexedDbEnvironment,
  createMockBroadcastChannelBus,
} from "../storage/__tests__/mockIndexedDb.ts";
import { resetSessionClipboardForTests } from "./clipboardSession.ts";

function makeNode(idValue: string, overrides: Partial<Node> = {}): Node {
  return {
    id: parseId(idValue),
    kind: overrides.kind ?? "rect",
    name: overrides.name ?? `rect-${idValue}`,
    parent_id: overrides.parent_id ?? null,
    children: overrides.children ?? [],
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    geometry: overrides.geometry ?? { x: 0, y: 0, width: 10, height: 10, rotation: 0 },
    layout: overrides.layout ?? { kind: "none" },
    size_mode: overrides.size_mode ?? ["fixed", "fixed"],
    min: overrides.min ?? [0, 0],
    max: overrides.max ?? [1000, 1000],
    paint: overrides.paint ?? { kind: "none" },
    asset_ref: overrides.asset_ref ?? null,
    component_ref: overrides.component_ref ?? null,
    overrides: overrides.overrides ?? {},
    semantic_role: overrides.semantic_role ?? null,
    ...(overrides.text !== undefined ? { text: overrides.text } : {}),
    ...(overrides.token_bindings !== undefined ? { token_bindings: overrides.token_bindings } : {}),
  };
}

function makePage(idValue: string, nodes: Node[], orderedRootIds: string[]): Page {
  return {
    id: parseId(idValue),
    name: `page-${idValue}`,
    nodes,
    ordered_root_ids: orderedRootIds.map((value) => parseId(value)),
  };
}

function makeDocument(
  pages: Page[],
  options: {
    docId?: string;
    projectId?: string;
    title?: string;
    tokens?: Token[];
    components?: Component[];
  } = {},
): Document {
  return {
    manifest: {
      format_version: FORMAT_VERSION,
      document_id: parseId(options.docId ?? "doc-clip"),
      project_id: parseId(options.projectId ?? "proj-clip"),
      title: options.title ?? "Clipboard test",
      created_at: "2026-12-19T00:00:00Z",
      updated_at: "2026-12-19T00:00:00Z",
      pages,
      active_branch: null,
      revision: 1,
    },
    tokens: options.tokens ?? [],
    components: options.components ?? [],
  };
}

const repos: IndexedDbCheckpointRepository[] = [];
const sessions: ProjectStorageSession[] = [];

let dbCounter = 0;
function makeRepo(): IndexedDbCheckpointRepository {
  dbCounter += 1;
  const env = new MockIndexedDbEnvironment();
  const bus = createMockBroadcastChannelBus();
  let tick = 0;
  const repo = createCheckpointRepository({
    dbName: `layouthero-ed-clipboard-${dbCounter}`,
    tabId: `tab-ed-clipboard-${dbCounter}`,
    indexedDB: env.factory,
    broadcastChannelFactory: bus,
    now: () => new Date(Date.UTC(2026, 11, 19, 12, 0, tick++)),
  });
  repos.push(repo);
  return repo;
}

interface MountedProject {
  view: ReturnType<typeof render>;
  commands: DocumentStore;
  session: ProjectStorageSession;
  document: Document;
}

async function mountProject(
  repo: IndexedDbCheckpointRepository,
  projectId: string,
): Promise<MountedProject> {
  const opened = await repo.open(projectId);
  if (!opened.ok) throw new Error(opened.error.message);
  const commands = new DocumentStore({
    document: opened.value.document,
    ...(opened.value.history ? { history: opened.value.history } : {}),
  });
  const session = createProjectSession({
    repository: repo,
    projectId,
    initialProject: opened.value,
    autosaveDebounceMs: 0,
  });
  sessions.push(session);
  const pageId = opened.value.document.manifest.pages[0]!.id.value;
  const view = render(
    <LocalProjectContext.Provider value={{ opened: opened.value, commands, session }}>
      <MemoryRouter initialEntries={[`/p/${projectId}/design/${pageId}`]}>
        <Routes>
          <Route path="/p/:projectId/design/:pageId" element={<ProjectDesign />} />
        </Routes>
      </MemoryRouter>
    </LocalProjectContext.Provider>,
  );
  await screen.findByRole("application", { name: "Design canvas" });
  return { view, commands, session, document: commands.getDocument() };
}

function unmountProject(mounted: MountedProject): void {
  mounted.view.unmount();
  mounted.session.dispose();
}

function denySystemClipboard(): void {
  const denied = () => Promise.reject(new Error("clipboard denied in test"));
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: vi.fn(denied),
      readText: vi.fn(denied),
      read: vi.fn(denied),
    },
    configurable: true,
  });
}

function allowTextSystemClipboard(text = ""): void {
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: vi.fn(() => Promise.resolve()),
      readText: vi.fn(() => Promise.resolve(text)),
    },
    configurable: true,
  });
}

function selectLayer(name: RegExp): HTMLElement {
  const row = screen.getByRole("treeitem", { name });
  fireEvent.click(row);
  return row;
}

async function runPaletteCommand(label: string): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "Polecenia" }));
  const options = await screen.findAllByRole("option");
  const target = options.find((option) => option.querySelector("span")?.textContent === label);
  if (!target) throw new Error(`Palette command not found: ${label}`);
  fireEvent.click(target);
}

interface ClipboardItemSpec {
  kind: "string" | "file";
  type: string;
  text?: string;
  file?: { name: string; type: string; bytes: Uint8Array };
}

function makeClipboardData(specs: readonly ClipboardItemSpec[]): DataTransfer {
  const getData = (mime: string) => {
    const found = specs.find(
      (spec) =>
        spec.kind === "string" &&
        (spec.type === mime || (mime === "text/plain" && spec.type === "text")),
    );
    return found?.text ?? "";
  };
  const items = specs.map((spec) => ({
    kind: spec.kind,
    type: spec.type,
    getData: (mime: string) =>
      spec.kind === "string" &&
      (spec.type === mime || (mime === "text/plain" && spec.type === "text"))
        ? (spec.text ?? "")
        : "",
    getAsFile: () =>
      spec.kind === "file" && spec.file
        ? {
            name: spec.file.name,
            type: spec.file.type,
            arrayBuffer: async () => spec.file!.bytes.slice().buffer,
          }
        : null,
  }));
  return { items, files: [], getData } as unknown as DataTransfer;
}

function dispatchPasteEvent(data: DataTransfer): void {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: data });
  window.dispatchEvent(event);
}

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makePng(width: number, height: number): Uint8Array {
  const ihdr = new Uint8Array([
    0, 0, 0, 13,
    0x49, 0x48, 0x44, 0x52,
    width >>> 24, (width >>> 16) & 0xff, (width >>> 8) & 0xff, width & 0xff,
    height >>> 24, (height >>> 16) & 0xff, (height >>> 8) & 0xff, height & 0xff,
    8, 6, 0, 0, 0,
  ]);
  return new Uint8Array([...PNG_SIGNATURE, ...ihdr, 0, 0, 0, 0]);
}

function treeShape(nodes: Node[], id: string): unknown {
  const node = nodes.find((item) => item.id.value === id)!;
  return {
    kind: node.kind,
    name: node.name,
    geometry: node.geometry,
    paint: node.paint,
    text: node.text ?? null,
    children: node.children.map((child) => treeShape(nodes, child.value)),
  };
}

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("wasm unavailable in test")));
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(async () => {
  try {
    delete (navigator as unknown as { clipboard?: unknown }).clipboard;
  } catch {
    // ignore
  }
  vi.unstubAllGlobals();
  resetSessionClipboardForTests();
  for (const session of sessions.splice(0)) session.dispose();
  for (const repo of repos.splice(0)) await repo.close();
});

describe("editor clipboard wiring (ED01–ED05)", () => {
  it("ED01: copies a group with three children and pastes it with new ids after system clipboard denial", async () => {
    const children = [
      makeNode("child-1", {
        parent_id: parseId("group-1"),
        name: "Child 1",
        geometry: { x: 12, y: 24, width: 40, height: 20, rotation: 0 },
      }),
      makeNode("child-2", {
        parent_id: parseId("group-1"),
        name: "Child 2",
        kind: "ellipse",
        geometry: { x: 60, y: 24, width: 30, height: 30, rotation: 0 },
        paint: { kind: "solid", r: 10, g: 20, b: 30, a: 255 },
      }),
      makeNode("child-3", {
        parent_id: parseId("group-1"),
        name: "Child 3",
        kind: "text",
        geometry: { x: 12, y: 60, width: 120, height: 24, rotation: 0 },
        text: { characters: "Hello", font_size: 18, font_id: PINNED_FONT_ID },
      }),
    ];
    const group = makeNode("group-1", {
      kind: "group",
      name: "Group 1",
      children: [parseId("child-1"), parseId("child-2"), parseId("child-3")],
      geometry: { x: 10, y: 10, width: 160, height: 80, rotation: 0 },
    });
    const doc = makeDocument([makePage("page-1", [group, ...children], ["group-1"])], {
      docId: "doc-ed01",
      projectId: "proj-ed01",
    });
    const repo = makeRepo();
    const created = await repo.createProject({
      title: "ED01",
      projectId: "proj-ed01",
      documentId: "doc-ed01",
      initialDocument: doc,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    denySystemClipboard();
    const mounted = await mountProject(repo, "proj-ed01");
    try {
      await selectLayer(/Group 1, group/i);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true });
      expect(
        await screen.findByText("Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji."),
      ).toBeInTheDocument();
      expect(mounted.commands.getRevision()).toBe(1);

      await runPaletteCommand("Wklej");
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(2));
      const after = mounted.commands.getDocument();
      const nodes = after.manifest.pages[0]!.nodes;
      expect(nodes).toHaveLength(8);
      const groups = nodes.filter((node) => node.name === "Group 1");
      expect(groups).toHaveLength(2);
      const pasted = groups.find((node) => node.id.value !== "group-1")!;
      const original = nodes.find((node) => node.id.value === "group-1")!;
      expect(pasted).toBeTruthy();
      expect(pasted.geometry).toEqual(original.geometry);
      expect(pasted.children).toHaveLength(3);
      expect(pasted.children.map((id) => nodes.find((node) => node.id.value === id.value)!.name)).toEqual([
        "Child 1",
        "Child 2",
        "Child 3",
      ]);
      expect(treeShape(nodes, pasted.id.value)).toEqual(treeShape(nodes, "group-1"));
      const originalIds = new Set(["group-1", "child-1", "child-2", "child-3"]);
      expect(nodes.slice(4).every((node) => !originalIds.has(node.id.value))).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
      await waitFor(() => expect(mounted.commands.getDocument().manifest.pages[0]!.nodes).toHaveLength(4));
    } finally {
      unmountProject(mounted);
    }
  }, 30_000);

  it("ED05: asks for a parent choice when the target frame is locked and pastes into the chosen root", async () => {
    const pointInFrame = makeNode("point-in-frame", {
      parent_id: parseId("frame-a"),
      name: "Point",
      geometry: { x: 112, y: 74, width: 20, height: 20, rotation: 0 },
    });
    const frameA = makeNode("frame-a", {
      kind: "frame",
      name: "Frame A",
      children: [parseId("point-in-frame")],
      geometry: { x: 100, y: 50, width: 200, height: 150, rotation: 0 },
    });
    const frameTarget = makeNode("frame-target", {
      kind: "frame",
      name: "Target Frame",
      geometry: { x: 300, y: 200, width: 200, height: 150, rotation: 0 },
    });
    const doc = makeDocument(
      [makePage("page-1", [frameA, pointInFrame, frameTarget], ["frame-a", "frame-target"])],
      { docId: "doc-ed05", projectId: "proj-ed05" },
    );
    const repo = makeRepo();
    const created = await repo.createProject({
      title: "ED05",
      projectId: "proj-ed05",
      documentId: "doc-ed05",
      initialDocument: doc,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    denySystemClipboard();
    const mounted = await mountProject(repo, "proj-ed05");
    try {
      await selectLayer(/Point, rect/i);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true });
      expect(
        await screen.findByText("Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji."),
      ).toBeInTheDocument();

      await selectLayer(/Target Frame, frame/i);
      fireEvent.click(screen.getByLabelText("Zablokowana"));
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(2));

      fireEvent.keyDown(window, { key: "v", ctrlKey: true, shiftKey: true });
      const dialog = await screen.findByRole("dialog", { name: "Wybierz rodzica" });
      expect(dialog).toHaveTextContent(/Cel jest zablokowany/);
      const rootChoice = screen.getByRole("button", { name: "Strona (root)" });
      expect(rootChoice).toBeInTheDocument();
      fireEvent.click(rootChoice);
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(3));
      const after = mounted.commands.getDocument();
      const pasted = after.manifest.pages[0]!.nodes.find((node) => node.name === "Point" && node.id.value !== "point-in-frame")!;
      expect(pasted.parent_id).toBeNull();
      expect(pasted.geometry).toMatchObject({ x: 12, y: 24 });
      expect(screen.queryByRole("dialog", { name: "Wybierz rodzica" })).not.toBeInTheDocument();
    } finally {
      unmountProject(mounted);
    }
  }, 30_000);

  it("ED03: pastes external PNG and SVG in order with dimensions and rejects disallowed SVG with no network request", async () => {
    const doc = makeDocument([makePage("page-1", [], [])], {
      docId: "doc-ed03",
      projectId: "proj-ed03",
    });
    const repo = makeRepo();
    const created = await repo.createProject({
      title: "ED03",
      projectId: "proj-ed03",
      documentId: "doc-ed03",
      initialDocument: doc,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    denySystemClipboard();
    const mounted = await mountProject(repo, "proj-ed03");
    try {
      const png = makePng(64, 32);
      const sha = await sha256Hex(png);
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24" viewBox="0 0 48 24"><rect width="48" height="24" fill="#336699"/></svg>';
      dispatchPasteEvent(
        makeClipboardData([
          { kind: "file", type: "image/png", file: { name: "shot.png", type: "image/png", bytes: png } },
          { kind: "string", type: "text/plain", text: svg },
        ]),
      );
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(2));
      expect(await screen.findByText("Wklejono z systemowego schowka: bitmapa, SVG.")).toBeInTheDocument();
      const nodes = mounted.commands.getDocument().manifest.pages[0]!.nodes;
      expect(nodes).toHaveLength(2);
      expect(nodes.map((node) => node.name)).toEqual(["shot.png", "SVG"]);
      expect(nodes.map((node) => [node.geometry.width, node.geometry.height])).toEqual([
        [64, 32],
        [48, 24],
      ]);
      expect(nodes[0]!.asset_ref).toBe(sha);
      expect(nodes[1]!.asset_ref).toMatch(/^[0-9a-f]{64}$/);
      expect(nodes[1]!.asset_ref).not.toBe(sha);
      await waitFor(async () => {
        const assets = await repo.listProjectAssets("proj-ed03");
        expect(assets.ok).toBe(true);
        if (assets.ok) expect(assets.value.assets).toHaveLength(2);
      });

      const callsBefore = fetchSpy.mock.calls.length;
      const scriptSvg =
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10"/></svg>';
      const externalSvg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><image href="https://evil.example/tracker.png" width="10" height="10"/></svg>';
      dispatchPasteEvent(
        makeClipboardData([
          { kind: "string", type: "text/plain", text: scriptSvg },
          { kind: "string", type: "image/svg+xml", text: externalSvg },
        ]),
      );
      expect(await screen.findByText(/Odrzucono dane ze schowka:/)).toBeInTheDocument();
      expect(mounted.commands.getRevision()).toBe(2);
      expect(mounted.commands.getDocument().manifest.pages[0]!.nodes).toHaveLength(2);
      expect(fetchSpy.mock.calls.length).toBe(callsBefore);
      expect(document.querySelector('img[src^="http"]')).toBeNull();
    } finally {
      unmountProject(mounted);
    }
  }, 30_000);

  it("ED04: copies text style to two other texts without changing words or positions and lists skipped fields on a rect", async () => {
    const colorToken: Token = {
      id: parseId("tok-color"),
      name: "Color/Primary",
      kind: { kind: "color" },
      value: { r: 10, g: 20, b: 30, a: 255 },
      alias: null,
    };
    const source = makeNode("text-source", {
      kind: "text",
      name: "Source",
      geometry: { x: 10, y: 20, width: 100, height: 30, rotation: 0 },
      paint: { kind: "solid", r: 200, g: 10, b: 10, a: 255 },
      layout: {
        kind: "column",
        gap: 4,
        padding: { top: 1, right: 1, bottom: 1, left: 1 },
        align: "start",
      },
      text: { characters: "Source words", font_size: 28, font_id: "inter-bold-4.0" },
      token_bindings: { fill: parseId("tok-color") },
    });
    const targetA = makeNode("text-a", {
      kind: "text",
      name: "Target A",
      geometry: { x: 110, y: 220, width: 140, height: 40, rotation: 15 },
      paint: { kind: "solid", r: 0, g: 0, b: 0, a: 255 },
      text: { characters: "Pierwszy napis", font_size: 12, font_id: PINNED_FONT_ID },
    });
    const targetB = makeNode("text-b", {
      kind: "text",
      name: "Target B",
      geometry: { x: 400, y: 500, width: 160, height: 44, rotation: 0 },
      paint: { kind: "none" },
      text: { characters: "Drugi napis", font_size: 12, font_id: PINNED_FONT_ID },
    });
    const rect = makeNode("rect-target", {
      kind: "rect",
      name: "Rect target",
      geometry: { x: 20, y: 30, width: 50, height: 60, rotation: 0 },
      paint: { kind: "none" },
    });
    const doc = makeDocument(
      [makePage("page-1", [source, targetA, targetB, rect], ["text-source", "text-a", "text-b", "rect-target"])],
      { docId: "doc-ed04", projectId: "proj-ed04", tokens: [colorToken] },
    );
    const repo = makeRepo();
    const created = await repo.createProject({
      title: "ED04",
      projectId: "proj-ed04",
      documentId: "doc-ed04",
      initialDocument: doc,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    allowTextSystemClipboard();
    const mounted = await mountProject(repo, "proj-ed04");
    try {
      await selectLayer(/Source, text/i);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true, altKey: true });
      expect(await screen.findByText("Skopiowano styl.")).toBeInTheDocument();

      await selectLayer(/Target A, text/i);
      fireEvent.keyDown(window, { key: "v", ctrlKey: true, altKey: true });
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(2));
      let nodes = mounted.commands.getDocument().manifest.pages[0]!.nodes;
      let a = nodes.find((node) => node.id.value === "text-a")!;
      expect(a.text?.characters).toBe("Pierwszy napis");
      expect(a.geometry).toEqual({ x: 110, y: 220, width: 140, height: 40, rotation: 15 });
      expect(a.name).toBe("Target A");
      expect(a.paint).toEqual(source.paint);
      expect(a.layout).toEqual(source.layout);
      expect(a.text?.font_size).toBe(28);
      expect(a.text?.font_id).toBe("inter-bold-4.0");
      expect(a.token_bindings).toEqual({ fill: parseId("tok-color") });

      await selectLayer(/Target B, text/i);
      fireEvent.keyDown(window, { key: "v", ctrlKey: true, altKey: true });
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(3));
      nodes = mounted.commands.getDocument().manifest.pages[0]!.nodes;
      const b = nodes.find((node) => node.id.value === "text-b")!;
      expect(b.text?.characters).toBe("Drugi napis");
      expect(b.geometry).toEqual({ x: 400, y: 500, width: 160, height: 44, rotation: 0 });
      expect(b.paint).toEqual(source.paint);
      expect(b.text?.font_size).toBe(28);

      await selectLayer(/Rect target, rect/i);
      fireEvent.keyDown(window, { key: "v", ctrlKey: true, altKey: true });
      expect(
        await screen.findByText("Wklejono styl. Pominięto pola: text.font_size, text.font_id."),
      ).toBeInTheDocument();
      await waitFor(() => expect(mounted.commands.getRevision()).toBe(4));
      const rectAfter = mounted.commands
        .getDocument()
        .manifest.pages[0]!.nodes.find((node) => node.id.value === "rect-target")!;
      expect(rectAfter.geometry).toEqual({ x: 20, y: 30, width: 50, height: 60, rotation: 0 });
      expect(rectAfter.text ?? null).toBeNull();
      expect(rectAfter.paint).toEqual(source.paint);
    } finally {
      unmountProject(mounted);
    }
  }, 30_000);

  it("ED02: pastes two image layers from another document, adds one asset file, and leaves the source unchanged", async () => {
    const png = makePng(80, 60);
    const sha = await sha256Hex(png);
    const sourceDoc = makeDocument(
      [
        makePage(
          "page-src",
          [
            makeNode("layer-a", {
              kind: "image",
              name: "Photo A",
              asset_ref: sha,
              geometry: { x: 0, y: 0, width: 80, height: 60, rotation: 0 },
            }),
            makeNode("layer-b", {
              kind: "image",
              name: "Photo B",
              asset_ref: sha,
              geometry: { x: 100, y: 0, width: 40, height: 30, rotation: 0 },
            }),
          ],
          ["layer-a", "layer-b"],
        ),
      ],
      { docId: "doc-src", projectId: "proj-src", title: "Source" },
    );
    const targetDoc = makeDocument([makePage("page-dst", [], [])], {
      docId: "doc-dst",
      projectId: "proj-dst",
      title: "Target",
    });
    const repo = makeRepo();
    const sourceCreated = await repo.createProject({
      title: "Source",
      projectId: "proj-src",
      documentId: "doc-src",
      initialDocument: sourceDoc,
      initialAssets: [{ bytes: png, sha256: sha, mimeType: "image/png" }],
    });
    const targetCreated = await repo.createProject({
      title: "Target",
      projectId: "proj-dst",
      documentId: "doc-dst",
      initialDocument: targetDoc,
    });
    expect(sourceCreated.ok).toBe(true);
    expect(targetCreated.ok).toBe(true);
    if (!sourceCreated.ok || !targetCreated.ok) return;
    denySystemClipboard();

    // Copy layer A from the source project.
    let sourceMount = await mountProject(repo, "proj-src");
    try {
      await selectLayer(/Photo A, image/i);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true });
      expect(
        await screen.findByText("Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji."),
      ).toBeInTheDocument();
    } finally {
      unmountProject(sourceMount);
    }

    // Paste it into the target project; one asset file is added.
    let targetMount = await mountProject(repo, "proj-dst");
    try {
      await runPaletteCommand("Wklej");
      await waitFor(() => expect(targetMount.commands.getRevision()).toBe(2));
      await waitFor(async () => {
        const saved = await repo.open("proj-dst");
        expect(saved.ok).toBe(true);
        if (saved.ok) expect(saved.value.document.manifest.pages[0]!.nodes).toHaveLength(1);
      });
    } finally {
      unmountProject(targetMount);
    }
    const targetAssetsOnce = await repo.listProjectAssets("proj-dst");
    expect(targetAssetsOnce.ok).toBe(true);
    if (targetAssetsOnce.ok) expect(targetAssetsOnce.value.assets).toHaveLength(1);

    // Copy layer B (same image) instead of layer A.
    sourceMount = await mountProject(repo, "proj-src");
    try {
      await selectLayer(/Photo B, image/i);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true });
      expect(
        await screen.findByText("Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji."),
      ).toBeInTheDocument();
    } finally {
      unmountProject(sourceMount);
    }

    targetMount = await mountProject(repo, "proj-dst");
    try {
      await runPaletteCommand("Wklej");
      await waitFor(() => expect(targetMount.commands.getRevision()).toBe(3));
      await waitFor(async () => {
        const saved = await repo.open("proj-dst");
        expect(saved.ok).toBe(true);
        if (saved.ok) expect(saved.value.document.manifest.pages[0]!.nodes).toHaveLength(2);
      });
    } finally {
      unmountProject(targetMount);
    }

    const targetOpened = await repo.open("proj-dst");
    expect(targetOpened.ok).toBe(true);
    if (targetOpened.ok) {
      const nodes = targetOpened.value.document.manifest.pages[0]!.nodes;
      expect(nodes.map((node) => node.name)).toEqual(["Photo A", "Photo B"]);
      expect(nodes.map((node) => node.asset_ref)).toEqual([sha, sha]);
    }
    const targetAssets = await repo.listProjectAssets("proj-dst");
    expect(targetAssets.ok).toBe(true);
    if (targetAssets.ok) expect(targetAssets.value.assets).toHaveLength(1);
    const sourceAssets = await repo.listProjectAssets("proj-src");
    expect(sourceAssets.ok).toBe(true);
    if (sourceAssets.ok) expect(sourceAssets.value.assets).toHaveLength(1);
    const sourceOpened = await repo.open("proj-src");
    expect(sourceOpened.ok).toBe(true);
    if (sourceOpened.ok) {
      expect(sourceOpened.value.document.manifest.pages[0]!.nodes.map((node) => node.name)).toEqual([
        "Photo A",
        "Photo B",
      ]);
      expect(sourceOpened.value.document.manifest.pages[0]!.nodes.every((node) => node.asset_ref === sha)).toBe(true);
    }
  }, 30_000);

  it("ED02: shows a component name collision choice and never replaces the foreign component", async () => {
    const makeComponent = (idValue: string, color: number): Component => ({
      id: parseId(idValue),
      name: "Card",
      root_node_id: parseId(`${idValue}-root`),
      nodes: [
        makeNode(`${idValue}-root`, {
          kind: "rect",
          name: "Card",
          paint: { kind: "solid", r: color, g: 0, b: 0, a: 255 },
          geometry: { x: 0, y: 0, width: 120, height: 60, rotation: 0 },
        }),
      ],
      overrides_whitelist: [],
    });
    const sourceComponent = makeComponent("comp-src", 1);
    const foreignComponent = makeComponent("comp-foreign", 200);
    const sourceDoc = makeDocument(
      [
        makePage(
          "page-src",
          [
            makeNode("inst-src", {
              kind: "instance",
              name: "Card instance",
              component_ref: parseId("comp-src"),
              geometry: { x: 40, y: 40, width: 120, height: 60, rotation: 0 },
            }),
          ],
          ["inst-src"],
        ),
      ],
      { docId: "doc-comp-src", projectId: "proj-comp-src", components: [sourceComponent] },
    );
    const targetDoc = makeDocument([makePage("page-dst", [], [])], {
      docId: "doc-comp-dst",
      projectId: "proj-comp-dst",
      components: [foreignComponent],
    });
    const repo = makeRepo();
    const sourceCreated = await repo.createProject({
      title: "Source",
      projectId: "proj-comp-src",
      documentId: "doc-comp-src",
      initialDocument: sourceDoc,
    });
    const targetCreated = await repo.createProject({
      title: "Target",
      projectId: "proj-comp-dst",
      documentId: "doc-comp-dst",
      initialDocument: targetDoc,
    });
    expect(sourceCreated.ok).toBe(true);
    expect(targetCreated.ok).toBe(true);
    if (!sourceCreated.ok || !targetCreated.ok) return;
    denySystemClipboard();

    const sourceMount = await mountProject(repo, "proj-comp-src");
    try {
      await selectLayer(/Card instance, instance/i);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true });
      expect(
        await screen.findByText("Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji."),
      ).toBeInTheDocument();
    } finally {
      unmountProject(sourceMount);
    }

    const targetMount = await mountProject(repo, "proj-comp-dst");
    try {
      await runPaletteCommand("Wklej");
      const dialog = await screen.findByRole("dialog", { name: "Kolizja komponentów" });
      expect(dialog).toHaveTextContent(/Nie zostanie nadpisany/);
      expect(dialog).toHaveTextContent(/„Card”/);
      const foreignBefore = structuredClone(mountedForeignComponent(targetMount));
      fireEvent.click(screen.getByRole("button", { name: "Zachowaj obie kopie: Card" }));
      await waitFor(() => expect(targetMount.commands.getRevision()).toBe(2));
      const after = targetMount.commands.getDocument();
      expect(after.components).toHaveLength(2);
      const foreign = after.components.find((component) => component.id.value === "comp-foreign");
      expect(foreign).toEqual(foreignBefore);
      const copy = after.components.find((component) => component.id.value !== "comp-foreign")!;
      expect(copy.name).toBe("Card (kopia)");
      const instance = after.manifest.pages[0]!.nodes[0]!;
      expect(instance.kind).toBe("instance");
      expect(instance.component_ref?.value).toBe(copy.id.value);
      expect(instance.component_ref?.value).not.toBe("comp-foreign");
    } finally {
      unmountProject(targetMount);
    }
  }, 30_000);
});

function mountedForeignComponent(mounted: MountedProject): Component {
  return mounted.commands.getDocument().components.find((component) => component.id.value === "comp-foreign")!;
}
