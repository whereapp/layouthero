import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import * as React from "react";
import {
  DocumentStore,
  PINNED_FONT_ID,
  type Document,
  type Node,
  type Page,
} from "@layouthero/core";
import type { RendererScene, RustRenderer } from "@layouthero/renderer";
import { Design } from "../routes/Design.tsx";
import { CanvasViewport } from "./CanvasViewport.tsx";
import { applyCanvasCommand, previewCanvasCommand } from "./connectCanvas.ts";
import { minimapModel } from "./minimap.ts";
import type { CanvasBatch, Camera } from "./types.ts";

function makeNode(id: string, parent: string | null, children: string[], extra: Partial<Node> = {}): Node {
  return {
    id: { value: id },
    kind: extra.kind ?? "rect",
    name: extra.name ?? id,
    parent_id: parent ? { value: parent } : null,
    children: children.map((child) => ({ value: child })),
    visible: extra.visible ?? true,
    locked: extra.locked ?? false,
    geometry: extra.geometry ?? { x: 0, y: 0, width: 100, height: 50, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [1_000_000_000, 1_000_000_000],
    paint: { kind: "none" },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
    ...(extra.text !== undefined ? { text: extra.text } : {}),
  };
}

function makePage(id: string, name: string, nodes: Node[], roots?: string[]): Page {
  return {
    id: { value: id },
    name,
    nodes,
    ordered_root_ids: (roots ?? nodes.filter((node) => node.parent_id === null).map((node) => node.id.value)).map(
      (value) => ({ value }),
    ),
  };
}

function makeDocument(pages: Page[], revision = 1): Document {
  return {
    manifest: {
      format_version: 1,
      document_id: { value: "doc-editing-ui" },
      project_id: { value: "proj-editing-ui" },
      title: "Editing UI tests",
      created_at: "2026-12-19T00:00:00Z",
      updated_at: "2026-12-19T00:00:00Z",
      pages,
      active_branch: null,
      revision,
    },
    tokens: [],
    components: [],
  };
}

async function missingWasm(): Promise<never> {
  throw new Error("Rust renderer WASM is unavailable (test)");
}

function fakeRenderer(): RustRenderer {
  const sceneFor = (doc: Document, width: number, height: number): RendererScene => ({
    revision: doc.manifest.revision,
    width,
    height,
    layoutContentHash: `hash-${doc.manifest.revision}`,
    nodes: doc.manifest.pages[0]!.nodes.map((node) => ({
      id: node.id.value,
      kind: node.kind,
      x: node.geometry.x,
      y: node.geometry.y,
      width: node.geometry.width,
      height: node.geometry.height,
      painted: node.visible,
    })),
    diagnostics: [],
    png: new Uint8Array(),
    rgba: new Uint8Array(width * height * 4),
  });
  return {
    project: () => {
      throw new Error("use projectShapes");
    },
    projectWire: () => {
      throw new Error("use projectShapes");
    },
    projectShapes: sceneFor,
    projectShapesWire: () => {
      throw new Error("unused");
    },
    hitTest: () => null,
    dispose: () => {},
  };
}

function mockRect(element: HTMLElement, width: number, height: number) {
  element.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON() {
        return {};
      },
    }) as DOMRect;
}

function DesignHarness({ store, pageId }: { store: DocumentStore; pageId: string }) {
  const [doc, setDoc] = React.useState(() => store.getDocument());
  return (
    <Design
      document={doc}
      pageId={pageId}
      loadRenderer={missingWasm}
      onPreview={(batch) => previewCanvasCommand(store, batch)}
      onCommand={(batch) => {
        const result = applyCanvasCommand(store, batch);
        if (result.ok) setDoc(store.getDocument());
        return result;
      }}
    />
  );
}

function CanvasHarness({
  store,
  pageId,
  initialSelection = [],
  initialCamera = { x: 0, y: 0, zoom: 1 },
  loadRenderer,
}: {
  store: DocumentStore;
  pageId: string;
  initialSelection?: string[];
  initialCamera?: Camera;
  loadRenderer: (signal?: AbortSignal) => Promise<RustRenderer>;
}) {
  const [doc, setDoc] = React.useState(() => store.getDocument());
  const [selection, setSelection] = React.useState<string[]>(initialSelection);
  return (
    <CanvasViewport
      document={doc}
      pageId={pageId}
      tool="select"
      onToolChange={() => {}}
      selection={selection}
      onSelectionChange={setSelection}
      initialCamera={initialCamera}
      loadRenderer={loadRenderer}
      onCommand={(batch: CanvasBatch) => {
        const result = applyCanvasCommand(store, batch);
        if (result.ok) setDoc(store.getDocument());
        return result;
      }}
    />
  );
}

describe("ED06 smart duplicate UI", () => {
  it("duplicates with Ctrl+D three times from X=10 to 34, 58 and 82 as single commands", async () => {
    const page = makePage("page-1", "Page", [
      makeNode("item", null, [], { name: "Item", geometry: { x: 10, y: 5, width: 20, height: 10, rotation: 0 } }),
    ]);
    const store = new DocumentStore({ document: makeDocument([page]) });
    render(
      <CanvasHarness store={store} pageId="page-1" initialSelection={["item"]} loadRenderer={missingWasm} />,
    );
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/WASM is unavailable/));
    const view = screen.getByRole("application", { name: "Design canvas" });
    for (let step = 0; step < 3; step += 1) {
      fireEvent.keyDown(view, { key: "d", ctrlKey: true });
    }
    const nodes = store.getDocument().manifest.pages[0]!.nodes;
    expect(nodes.map((node) => node.geometry.x)).toEqual([10, 34, 58, 82]);
    expect(new Set(nodes.map((node) => node.id.value)).size).toBe(4);
    expect(store.getRevision()).toBe(4);
    expect(screen.getByText(/Duplicated 1 layer\(s\) by 24,0/)).toBeInTheDocument();
    expect(store.undo({ expected_revision: store.getRevision() }).ok).toBe(true);
    expect(store.getDocument().manifest.pages[0]!.nodes.map((node) => node.geometry.x)).toEqual([10, 34, 58]);
  });
});

describe("ED07 batch rename UI", () => {
  it("previews names, applies Card-08..Card-10 in one command and undoes in one step", async () => {
    const page = makePage(
      "page-1",
      "Page",
      ["A", "B", "C"].map((name) =>
        makeNode(name.toLowerCase(), null, [], {
          name,
          geometry: { x: 0, y: 0, width: 20, height: 20, rotation: 0 },
        }),
      ),
    );
    const store = new DocumentStore({ document: makeDocument([page]) });
    render(<DesignHarness store={store} pageId="page-1" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/WASM is unavailable/));

    fireEvent.click(screen.getByRole("button", { name: "Batch rename" }));
    const dialog = screen.getByRole("dialog", { name: "Batch rename" });
    expect(within(dialog).getByLabelText(/Pattern/)).toHaveValue("Card-{n}");
    fireEvent.change(within(dialog).getByLabelText(/Start index/), { target: { value: "8" } });
    fireEvent.change(within(dialog).getByLabelText(/Zero padding/), { target: { value: "2" } });
    const preview = within(dialog).getByRole("list", { name: "Name preview" });
    expect(preview).toHaveTextContent("A → Card-08");
    expect(preview).toHaveTextContent("B → Card-09");
    expect(preview).toHaveTextContent("C → Card-10");

    fireEvent.click(within(dialog).getByRole("button", { name: "Apply rename" }));
    expect(screen.queryByRole("dialog", { name: "Batch rename" })).not.toBeInTheDocument();
    expect(store.getDocument().manifest.pages[0]!.nodes.map((node) => node.name)).toEqual([
      "Card-08",
      "Card-09",
      "Card-10",
    ]);
    expect(store.getRevision()).toBe(2);
    expect(screen.getByText(/Renamed 3 layer\(s\)/)).toBeInTheDocument();

    expect(store.undo({ expected_revision: store.getRevision() }).ok).toBe(true);
    expect(store.getDocument().manifest.pages[0]!.nodes.map((node) => node.name)).toEqual(["A", "B", "C"]);
  });

  it("keeps old names on cancel and on an empty result", async () => {
    const page = makePage(
      "page-1",
      "Page",
      ["A", "B", "C"].map((name) =>
        makeNode(name.toLowerCase(), null, [], {
          name,
          geometry: { x: 0, y: 0, width: 20, height: 20, rotation: 0 },
        }),
      ),
    );
    const store = new DocumentStore({ document: makeDocument([page]) });
    render(<DesignHarness store={store} pageId="page-1" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/WASM is unavailable/));

    fireEvent.click(screen.getByRole("button", { name: "Batch rename" }));
    let dialog = screen.getByRole("dialog", { name: "Batch rename" });
    fireEvent.change(within(dialog).getByLabelText(/Pattern/), { target: { value: "X-{n}" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Batch rename" })).not.toBeInTheDocument();
    expect(store.getDocument().manifest.pages[0]!.nodes.map((node) => node.name)).toEqual(["A", "B", "C"]);
    expect(store.getRevision()).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Batch rename" }));
    dialog = screen.getByRole("dialog", { name: "Batch rename" });
    fireEvent.change(within(dialog).getByLabelText(/Pattern/), { target: { value: "{name}" } });
    expect(within(dialog).getByRole("button", { name: "Apply rename" })).toBeDisabled();
    expect(store.getDocument().manifest.pages[0]!.nodes.map((node) => node.name)).toEqual(["A", "B", "C"]);
    expect(store.getRevision()).toBe(1);
  });
});

describe("ED08 find and replace UI", () => {
  it("reports 4 matches with 1 blocked, replaces 3 and preserves formatting", async () => {
    const textNodes = [
      makeNode("t1", null, [], {
        kind: "text",
        name: "One",
        geometry: { x: 0, y: 0, width: 120, height: 40, rotation: 0 },
        text: { characters: "Hello world", font_size: 22, font_id: PINNED_FONT_ID, font_weight: 700 },
      }),
      makeNode("t2", null, [], {
        kind: "text",
        name: "Two",
        geometry: { x: 0, y: 50, width: 120, height: 40, rotation: 0 },
        text: { characters: "Hello there", font_size: 16, font_id: PINNED_FONT_ID },
      }),
      makeNode("t3", null, [], {
        kind: "text",
        name: "Three",
        geometry: { x: 0, y: 100, width: 120, height: 40, rotation: 0 },
        text: { characters: "Say Hello", font_size: 16, font_id: PINNED_FONT_ID },
      }),
      makeNode("t4", null, [], {
        kind: "text",
        name: "Four",
        locked: true,
        geometry: { x: 0, y: 150, width: 120, height: 40, rotation: 0 },
        text: { characters: "Hello locked", font_size: 16, font_id: PINNED_FONT_ID },
      }),
    ];
    const page = makePage("page-1", "Page", textNodes, ["t1", "t2", "t3", "t4"]);
    const store = new DocumentStore({ document: makeDocument([page]) });
    render(<DesignHarness store={store} pageId="page-1" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/WASM is unavailable/));

    fireEvent.click(screen.getByRole("button", { name: "Find and replace" }));
    const dialog = screen.getByRole("dialog", { name: "Find and replace" });
    fireEvent.change(within(dialog).getByLabelText("Search"), { target: { value: "Hello" } });
    fireEvent.change(within(dialog).getByLabelText("Replace with"), { target: { value: "Cześć" } });
    expect(within(dialog).getByText(/Matches: 4; replaceable: 3; blocked: 1/)).toBeInTheDocument();
    const replaceable = within(dialog).getByRole("list", { name: "Replaceable matches" });
    expect(replaceable).toHaveTextContent("One (text): 1 → Cześć world");
    const blocked = within(dialog).getByRole("list", { name: "Blocked matches" });
    expect(blocked).toHaveTextContent("Four (text): 1 blocked (locked)");

    fireEvent.click(within(dialog).getByRole("button", { name: "Replace all" }));
    expect(screen.queryByRole("dialog", { name: "Find and replace" })).not.toBeInTheDocument();
    const nodes = store.getDocument().manifest.pages[0]!.nodes;
    expect(nodes.find((node) => node.id.value === "t1")?.text).toEqual({
      characters: "Cześć world",
      font_size: 22,
      font_id: PINNED_FONT_ID,
      font_weight: 700,
    });
    expect(nodes.find((node) => node.id.value === "t2")?.text?.characters).toBe("Cześć there");
    expect(nodes.find((node) => node.id.value === "t3")?.text?.characters).toBe("Say Cześć");
    expect(nodes.find((node) => node.id.value === "t4")?.text?.characters).toBe("Hello locked");
    expect(store.getRevision()).toBe(2);
    expect(screen.getByText(/Replaced 3 match\(es\)/)).toBeInTheDocument();
    expect(store.undo({ expected_revision: store.getRevision() }).ok).toBe(true);
    expect(store.getDocument().manifest.pages[0]!.nodes.find((node) => node.id.value === "t1")?.text?.characters).toBe(
      "Hello world",
    );
  });

  it("disables replace when there are no matches", async () => {
    const page = makePage(
      "page-1",
      "Page",
      [
        makeNode("t1", null, [], {
          kind: "text",
          name: "One",
          text: { characters: "Alpha", font_size: 16, font_id: PINNED_FONT_ID },
        }),
      ],
      ["t1"],
    );
    const store = new DocumentStore({ document: makeDocument([page]) });
    render(<DesignHarness store={store} pageId="page-1" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/WASM is unavailable/));
    fireEvent.click(screen.getByRole("button", { name: "Find and replace" }));
    const dialog = screen.getByRole("dialog", { name: "Find and replace" });
    fireEvent.change(within(dialog).getByLabelText("Search"), { target: { value: "zzz" } });
    expect(within(dialog).getByText(/Matches: 0; replaceable: 0; blocked: 0/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Replace all" })).toBeDisabled();
    expect(store.getRevision()).toBe(1);
  });
});

describe("ED11 deep select UI", () => {
  it("lists objects under cursor, skips hidden, marks locked and Esc goes to parent", async () => {
    const page = makePage(
      "page-1",
      "Page",
      [
        makeNode("group-a", null, ["group-b"], {
          kind: "group",
          name: "Group A",
          geometry: { x: 0, y: 0, width: 200, height: 200, rotation: 0 },
        }),
        makeNode("group-b", "group-a", ["group-c"], {
          kind: "group",
          name: "Group B",
          geometry: { x: 0, y: 0, width: 180, height: 180, rotation: 0 },
        }),
        makeNode("group-c", "group-b", ["target", "hidden-child", "locked-child"], {
          kind: "group",
          name: "Group C",
          geometry: { x: 0, y: 0, width: 160, height: 160, rotation: 0 },
        }),
        makeNode("target", "group-c", [], { name: "Target", geometry: { x: 10, y: 10, width: 40, height: 40, rotation: 0 } }),
        makeNode("hidden-child", "group-c", [], {
          name: "Hidden child",
          visible: false,
          geometry: { x: 10, y: 10, width: 30, height: 30, rotation: 0 },
        }),
        makeNode("locked-child", "group-c", [], {
          name: "Locked child",
          locked: true,
          geometry: { x: 10, y: 10, width: 35, height: 35, rotation: 0 },
        }),
      ],
      ["group-a"],
    );
    const store = new DocumentStore({ document: makeDocument([page]) });
    const renderer = fakeRenderer();
    render(
      <CanvasHarness store={store} pageId="page-1" loadRenderer={async () => renderer} />,
    );
    await waitFor(() => expect(screen.getByText("Renderer ready.")).toBeInTheDocument());
    const view = screen.getByRole("application", { name: "Design canvas" });
    mockRect(view, 800, 500);

    fireEvent.pointerDown(view, { button: 0, clientX: 20, clientY: 20, pointerId: 1 });
    fireEvent.pointerUp(view, { clientX: 20, clientY: 20, pointerId: 1 });
    const list = screen.getByRole("group", { name: "Objects under cursor" });
    const buttons = within(list).getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Locked child, rect, locked",
      "Target, rect",
      "Group C, group",
      "Group B, group",
      "Group A, group",
    ]);
    expect(within(list).queryByRole("button", { name: /Hidden child/ })).not.toBeInTheDocument();
    expect(within(list).getByRole("button", { name: "Locked child, rect, locked" })).toBeDisabled();
    expect(view.querySelector('[data-selection-id="target"]')).not.toBeNull();

    // Selection exits one parent per Esc.
    fireEvent.keyDown(view, { key: "Escape" });
    expect(view.querySelector('[data-selection-id="group-c"]')).not.toBeNull();
    fireEvent.keyDown(view, { key: "Escape" });
    expect(view.querySelector('[data-selection-id="group-b"]')).not.toBeNull();
    fireEvent.keyDown(view, { key: "Escape" });
    expect(view.querySelector('[data-selection-id="group-a"]')).not.toBeNull();
    fireEvent.keyDown(view, { key: "Escape" });
    expect(view.querySelector("[data-selection-id]")).toBeNull();

    // Alt+click from the selected target descends to the next object below it.
    fireEvent.click(within(list).getByRole("button", { name: "Target, rect" }));
    expect(view.querySelector('[data-selection-id="target"]')).not.toBeNull();
    fireEvent.pointerDown(view, { button: 0, clientX: 20, clientY: 20, pointerId: 2, altKey: true });
    expect(view.querySelector('[data-selection-id="group-c"]')).not.toBeNull();
    expect(screen.getByText(/Deep selected Group C/)).toBeInTheDocument();

    // Selecting a group and Alt+clicking enters it and picks the child under the cursor.
    fireEvent.click(within(list).getByRole("button", { name: "Group A, group" }));
    expect(view.querySelector('[data-selection-id="group-a"]')).not.toBeNull();
    fireEvent.pointerDown(view, { button: 0, clientX: 20, clientY: 20, pointerId: 3, altKey: true });
    expect(view.querySelector('[data-selection-id="target"]')).not.toBeNull();
    expect(screen.getByText(/Deep selected Target/)).toBeInTheDocument();
  });
});

describe("ED10 minimap UI", () => {
  it("navigates to the extreme frame by click and arrow key, and hides on an empty page", async () => {
    const page = makePage(
      "page-1",
      "Page",
      [
        makeNode("a", null, [], { name: "A", geometry: { x: 0, y: 0, width: 100, height: 100, rotation: 0 } }),
        makeNode("b", null, [], { name: "B", geometry: { x: 3000, y: 2000, width: 200, height: 100, rotation: 0 } }),
      ],
      ["a", "b"],
    );
    const store = new DocumentStore({ document: makeDocument([page]) });
    const { unmount } = render(
      <CanvasHarness store={store} pageId="page-1" loadRenderer={missingWasm} initialCamera={{ x: 0, y: 0, zoom: 1 }} />,
    );
    const view = screen.getByRole("application", { name: "Design canvas" });
    mockRect(view, 640, 400);
    fireEvent(window, new Event("resize"));

    const minimap = screen.getByRole("application", { name: "Minimap navigation" });
    expect(minimap.querySelectorAll("[data-minimap-frame]")).toHaveLength(2);
    mockRect(minimap, 168, 112);
    const model = minimapModel({
      page,
      sceneNodes: null,
      camera: { x: 0, y: 0, zoom: 1 },
      viewSize: { width: 640, height: 400 },
      width: 168,
      height: 112,
    })!;
    const click = model.worldToMap(3100, 2050);
    fireEvent.pointerDown(minimap, { button: 0, clientX: click.x, clientY: click.y, pointerId: 9 });
    const readCamera = () =>
      view
        .getAttribute("data-camera")!
        .split(",")
        .map(Number) as [number, number, number];
    const centered = readCamera();
    expect(centered[0] + 640 / (2 * centered[2])).toBeCloseTo(3100, 0);
    expect(centered[1] + 400 / (2 * centered[2])).toBeCloseTo(2050, 0);

    fireEvent.keyDown(minimap, { key: "ArrowRight" });
    const panned = readCamera();
    expect(panned[0]).toBeGreaterThan(centered[0]);
    expect(panned[0] - centered[0]).toBeCloseTo(3200 * 0.1, 0);

    // Empty page hides the minimap without division by zero.
    unmount();
    const emptyPage = makePage("page-2", "Empty", [], []);
    const emptyStore = new DocumentStore({ document: makeDocument([emptyPage]) });
    const second = render(
      <CanvasHarness store={emptyStore} pageId="page-2" loadRenderer={missingWasm} />,
    );
    expect(screen.queryByRole("application", { name: "Minimap navigation" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("NaN");
    second.unmount();
  });
});

describe("ED12 directional marquee selection UI", () => {
  it("shows the mode, selects half-crossed layer only in intersect mode, and Esc restores IDs", async () => {
    const page = makePage(
      "page-1",
      "Page",
      [
        makeNode("box", null, [], { name: "Box", geometry: { x: 100, y: 100, width: 100, height: 50, rotation: 0 } }),
        makeNode("other", null, [], { name: "Other", geometry: { x: 400, y: 100, width: 40, height: 40, rotation: 0 } }),
      ],
      ["box", "other"],
    );
    const store = new DocumentStore({ document: makeDocument([page]) });
    const renderer = fakeRenderer();
    render(
      <CanvasHarness
        store={store}
        pageId="page-1"
        initialSelection={["other"]}
        loadRenderer={async () => renderer}
      />,
    );
    await waitFor(() => expect(screen.getByText("Renderer ready.")).toBeInTheDocument());
    const view = screen.getByRole("application", { name: "Design canvas" });
    mockRect(view, 800, 500);

    fireEvent.click(screen.getByRole("button", { name: "Marquee: Intersect" }));
    expect(screen.getByRole("button", { name: "Marquee: Contain" })).toHaveAttribute("aria-pressed", "true");

    // Half-cross Box in contain mode -> nothing selected.
    fireEvent.pointerDown(view, { button: 0, clientX: 150, clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(view, { clientX: 220, clientY: 220, pointerId: 1 });
    const marquee = view.querySelector(".lh-canvas-marquee")!;
    expect(marquee.getAttribute("data-marquee-mode")).toBe("contain");
    expect(marquee.textContent).toContain("Contain");
    fireEvent.pointerUp(view, { clientX: 220, clientY: 220, pointerId: 1 });
    expect(view.querySelector("[data-selection-id]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Marquee: Contain" }));
    expect(screen.getByRole("button", { name: "Marquee: Intersect" })).toBeInTheDocument();
    fireEvent.pointerDown(view, { button: 0, clientX: 150, clientY: 80, pointerId: 2 });
    fireEvent.pointerMove(view, { clientX: 220, clientY: 220, pointerId: 2 });
    expect(view.querySelector(".lh-canvas-marquee")?.getAttribute("data-marquee-mode")).toBe("intersect");
    fireEvent.pointerUp(view, { clientX: 220, clientY: 220, pointerId: 2 });
    expect(view.querySelector('[data-selection-id="box"]')).not.toBeNull();
    expect(view.querySelectorAll("[data-selection-id]")).toHaveLength(1);

    // Select Other, then start a marquee that clears selection and cancel it with Esc.
    fireEvent.pointerDown(view, { button: 0, clientX: 420, clientY: 120, pointerId: 3 });
    fireEvent.pointerUp(view, { clientX: 420, clientY: 120, pointerId: 3 });
    expect(view.querySelector('[data-selection-id="other"]')).not.toBeNull();
    fireEvent.pointerDown(view, { button: 0, clientX: 150, clientY: 80, pointerId: 4 });
    fireEvent.pointerMove(view, { clientX: 220, clientY: 220, pointerId: 4 });
    expect(view.querySelector("[data-selection-id]")).toBeNull();
    fireEvent.keyDown(view, { key: "Escape" });
    expect(view.querySelector('[data-selection-id="other"]')).not.toBeNull();
    expect(view.querySelector(".lh-canvas-marquee")).toBeNull();
    expect(screen.getByText(/Selection restored/)).toBeInTheDocument();
    fireEvent.pointerUp(view, { clientX: 220, clientY: 220, pointerId: 4 });
    expect(view.querySelector('[data-selection-id="other"]')).not.toBeNull();
  });
});

describe("ED13 pixel snapping UI", () => {
  function PixelSnapHarness({
    store,
    initialCamera,
  }: {
    store: DocumentStore;
    initialCamera: Camera;
  }) {
    const [doc, setDoc] = React.useState(() => store.getDocument());
    const [selection, setSelection] = React.useState<string[]>(["frac"]);
    const loadTestRenderer = React.useCallback(async () => fakeRenderer(), []);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (store.undo().ok) setDoc(store.getDocument());
          }}
        >
          Cofnij test
        </button>
        <CanvasViewport
          document={doc}
          pageId="page-1"
          tool="select"
          onToolChange={() => {}}
          selection={selection}
          onSelectionChange={setSelection}
          initialCamera={initialCamera}
          loadRenderer={loadTestRenderer}
          onCommand={(batch: CanvasBatch) => {
            const result = applyCanvasCommand(store, batch);
            if (result.ok) setDoc(store.getDocument());
            return result;
          }}
        />
      </>
    );
  }

  it("snaps X=10.4 to nearest pixel across two zoom scales, removes correction when disabled mid-move, and undo restores 10.4", async () => {
    const makeFractionalStore = () =>
      new DocumentStore({
        document: makeDocument([
          makePage(
            "page-1",
            "Page",
            [
              makeNode("frac", null, [], {
                name: "FractionalBox",
                geometry: { x: 10.4, y: 20, width: 40, height: 30, rotation: 0 },
              }),
            ],
            ["frac"],
          ),
        ]),
      });

    // Scale 1: zoom = 1
    const store1 = makeFractionalStore();
    const view1 = render(
      <PixelSnapHarness store={store1} initialCamera={{ x: 0, y: 0, zoom: 1 }} />,
    );
    await waitFor(() => expect(screen.getByText("Renderer ready.")).toBeInTheDocument());
    const canvas1 = screen.getByRole("application", { name: "Design canvas" });
    mockRect(canvas1, 800, 500);

    canvas1.focus();
    fireEvent.keyDown(canvas1, { key: "p" });
    expect(screen.getByRole("button", { name: "Pixel snap: On" })).toHaveAttribute("aria-pressed", "true");

    // Drag +5 world px -> 15.4 snaps to whole pixel 15.
    fireEvent.pointerDown(canvas1, { button: 0, clientX: 25, clientY: 30, pointerId: 21 });
    fireEvent.pointerMove(canvas1, { clientX: 30, clientY: 30, pointerId: 21 });
    expect(canvas1.querySelector('[data-selection-id="frac"]')?.getAttribute("data-selection-bounds")).toBe(
      "15,20,40,30",
    );

    // Negative: disable pixel snap mid-move -> correction drops immediately to 15.4.
    fireEvent.keyDown(canvas1, { key: "p" });
    expect(screen.getByRole("button", { name: "Pixel snap: Off" })).toHaveAttribute("aria-pressed", "false");
    expect(canvas1.querySelector('[data-selection-id="frac"]')?.getAttribute("data-selection-bounds")).toBe(
      "15.4,20,40,30",
    );
    fireEvent.pointerUp(canvas1, { clientX: 30, clientY: 30, pointerId: 21 });
    expect(store1.getDocument().manifest.pages[0]!.nodes[0]!.geometry.x).toBe(15.4);

    // Undo restores exact 10.4.
    fireEvent.click(screen.getByRole("button", { name: "Cofnij test" }));
    expect(store1.getDocument().manifest.pages[0]!.nodes[0]!.geometry.x).toBe(10.4);
    expect(canvas1.querySelector('[data-selection-id="frac"]')?.getAttribute("data-selection-bounds")).toBe(
      "10.4,20,40,30",
    );

    // Re-enable pixel snap and commit snapped move at zoom=1 (+5 world -> 15), undo back to 10.4.
    fireEvent.click(screen.getByRole("button", { name: "Pixel snap: Off" }));
    fireEvent.pointerDown(canvas1, { button: 0, clientX: 25, clientY: 30, pointerId: 22 });
    fireEvent.pointerMove(canvas1, { clientX: 30, clientY: 30, pointerId: 22 });
    fireEvent.pointerUp(canvas1, { clientX: 30, clientY: 30, pointerId: 22 });
    expect(screen.getByRole("status").textContent).toMatch(/Moved/);
    expect(store1.getDocument().manifest.pages[0]!.nodes[0]!.geometry.x).toBe(15);
    fireEvent.click(screen.getByRole("button", { name: "Cofnij test" }));
    expect(store1.getDocument().manifest.pages[0]!.nodes[0]!.geometry.x).toBe(10.4);
    view1.unmount();

    // Scale 2: zoom = 2
    const store2 = makeFractionalStore();
    render(<PixelSnapHarness store={store2} initialCamera={{ x: 0, y: 0, zoom: 2 }} />);
    await waitFor(() => expect(screen.getByText("Renderer ready.")).toBeInTheDocument());
    const canvas2 = screen.getByRole("application", { name: "Design canvas" });
    mockRect(canvas2, 800, 500);
    fireEvent.click(screen.getByRole("button", { name: "Pixel snap: Off" }));
    // At zoom=2, box (10.4,20,40,30) covers client (20.8..100.8, 40..100); dragging +6 screen px = +3 world px -> 13.4 -> snaps to 13!
    fireEvent.pointerDown(canvas2, { button: 0, clientX: 40, clientY: 60, pointerId: 23 });
    fireEvent.pointerMove(canvas2, { clientX: 46, clientY: 60, pointerId: 23 });
    expect(canvas2.querySelector('[data-selection-id="frac"]')?.getAttribute("data-selection-bounds")).toBe(
      "13,20,40,30",
    );
    fireEvent.pointerUp(canvas2, { clientX: 46, clientY: 60, pointerId: 23 });
    expect(store2.getDocument().manifest.pages[0]!.nodes[0]!.geometry.x).toBe(13);
    fireEvent.click(screen.getByRole("button", { name: "Cofnij test" }));
    expect(store2.getDocument().manifest.pages[0]!.nodes[0]!.geometry.x).toBe(10.4);
  });
});

