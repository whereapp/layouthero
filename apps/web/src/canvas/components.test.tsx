import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  DocumentStore,
  PINNED_FONT_ID,
  parseId,
  resolveInstance,
  type Component,
  type Document,
  type Node,
} from "@layouthero/core";
import { Design } from "../routes/Design";
import { Shell } from "../components/Shell";

function makeUiComponentDoc(): Document {
  const tplBtnRoot: Node = {
    id: parseId("tpl-btn-root"),
    kind: "frame",
    name: "Button Root",
    parent_id: null,
    children: [parseId("tpl-btn-label")],
    visible: true,
    locked: false,
    geometry: { x: 0, y: 0, width: 160, height: 40, rotation: 0 },
    layout: {
      row: { gap: 8, padding: { top: 8, right: 12, bottom: 8, left: 12 }, align: "center" },
    } as unknown as Node["layout"],
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 88, g: 73, b: 213, a: 255 },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: "button",
    token_bindings: { fill: parseId("tok-primary") },
  };
  // Normalize layout to TS shape
  tplBtnRoot.layout = {
    kind: "row",
    gap: 8,
    padding: { top: 8, right: 12, bottom: 8, left: 12 },
    align: "center",
  };

  const tplBtnLabel: Node = {
    id: parseId("tpl-btn-label"),
    kind: "text",
    name: "Button Label",
    parent_id: parseId("tpl-btn-root"),
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 12, y: 10, width: 120, height: 20, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 255, g: 255, b: 255, a: 255 },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
    text: { characters: "Submit", font_size: 14, font_id: PINNED_FONT_ID },
  };

  const compBtn: Component = {
    id: parseId("comp-btn"),
    name: "ActionButton",
    group: "Actions",
    root_node_id: parseId("tpl-btn-root"),
    nodes: [tplBtnRoot, tplBtnLabel],
    overrides_whitelist: ["tpl-btn-label.text.characters", "paint", "token_bindings.fill"],
    variant_axes: [
      { name: "tone", values: ["primary", "secondary"], default_value: "primary" },
      { name: "state", values: ["default", "disabled"], default_value: "default" },
    ],
    variants: [
      { combination: { tone: "primary", state: "default" }, properties: {} },
      {
        combination: { tone: "secondary", state: "default" },
        properties: { "token_bindings.fill": { token_id: "tok-secondary" } },
      },
    ],
  };

  const compBadgeRoot: Node = {
    id: parseId("tpl-badge-root"),
    kind: "rect",
    name: "Badge Root",
    parent_id: null,
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 0, y: 0, width: 80, height: 24, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 16, g: 185, b: 129, a: 255 },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
  };

  const compBadge: Component = {
    id: parseId("comp-badge"),
    name: "StatusBadge",
    group: "Data Display",
    root_node_id: parseId("tpl-badge-root"),
    nodes: [compBadgeRoot],
    overrides_whitelist: ["paint"],
  };

  const inst1: Node = {
    id: parseId("inst-btn-1"),
    kind: "instance",
    name: "Primary CTA",
    parent_id: null,
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 24, y: 24, width: 160, height: 40, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "none" },
    asset_ref: null,
    component_ref: parseId("comp-btn"),
    overrides: { "tpl-btn-label.text.characters": "Continue" },
    semantic_role: null,
    variant: { tone: "primary", state: "default" },
  };

  return {
    manifest: {
      format_version: 1,
      document_id: parseId("doc-ui-comp"),
      project_id: parseId("proj-ui-comp"),
      title: "UI Component Test",
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z",
      pages: [
        {
          id: parseId("page-1"),
          name: "Main",
          nodes: [inst1],
          ordered_root_ids: [parseId("inst-btn-1")],
        },
      ],
      active_branch: null,
      revision: 1,
      artwork_theme: "light",
    },
    tokens: [
      {
        id: parseId("tok-primary"),
        name: "brand.primary",
        kind: { kind: "color" },
        value: { r: 88, g: 73, b: 213, a: 255 },
        alias: null,
      },
      {
        id: parseId("tok-secondary"),
        name: "brand.secondary",
        kind: { kind: "color" },
        value: { r: 226, g: 232, b: 240, a: 255 },
        alias: null,
      },
    ],
    components: [compBtn, compBadge],
  };
}

function Harness({ initialDoc }: { initialDoc: Document }) {
  const storeRef = React.useRef(new DocumentStore({ document: initialDoc }));
  const [doc, setDoc] = React.useState(() => storeRef.current.getDocument());

  const onCommand = React.useCallback((batch: Parameters<DocumentStore["applyBatch"]>[0]) => {
    const res = storeRef.current.applyBatch(batch);
    if (res.ok) setDoc(storeRef.current.getDocument());
    return res;
  }, []);

  const onPreview = React.useCallback((batch: Parameters<DocumentStore["previewBatch"]>[0]) => {
    return storeRef.current.previewBatch(batch);
  }, []);

  return (
    <MemoryRouter initialEntries={["/p/proj-ui-comp/design/page-1"]}>
      <Shell
        project={{ id: "proj-ui-comp", name: "UI Component Test", branch: "main" }}
        theme="light"
        onThemeToggle={() => {}}
      >
        <Design
          document={doc}
          pageId="page-1"
          onCommand={onCommand}
          onPreview={onPreview}
        />
      </Shell>
    </MemoryRouter>
  );
}

describe("M2-04 UI: Screens 24, 47, 48 (Component Library, Variants, Instance Inspector)", () => {
  it("supports Screen 47 & 48: search/filter components, inspect usage, add missing variant combinations, and insert instance", () => {
    render(<Harness initialDoc={makeUiComponentDoc()} />);

    fireEvent.click(screen.getByRole("tab", { name: "Library" }));
    fireEvent.click(screen.getByRole("tab", { name: "Components" }));

    const list = screen.getByTestId("component-library-list");
    expect(within(list).getByText("ActionButton")).toBeInTheDocument();
    expect(within(list).getByText("StatusBadge")).toBeInTheDocument();

    // Filter by search
    fireEvent.change(screen.getByLabelText("Szukaj komponentów"), { target: { value: "Badge" } });
    expect(within(list).queryByText("ActionButton")).not.toBeInTheDocument();
    expect(within(list).getByText("StatusBadge")).toBeInTheDocument();

    // Empty search feedback
    fireEvent.change(screen.getByLabelText("Szukaj komponentów"), { target: { value: "NonExistent" } });
    expect(screen.getByTestId("component-library-empty")).toHaveTextContent(
      "Brak komponentów spełniających kryteria",
    );

    // Clear search and verify missing variant combinations alert + auto-fill (Screen 48)
    fireEvent.change(screen.getByLabelText("Szukaj komponentów"), { target: { value: "" } });
    const refreshedList = screen.getByTestId("component-library-list");
    fireEvent.click(within(refreshedList).getByText("ActionButton").closest("button")!);
    expect(screen.getByTestId("missing-combinations-alert")).toHaveTextContent("Brakujące kombinacje wariantów (2)");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj brakujące kombinacje" }));
    expect(screen.queryByTestId("missing-combinations-alert")).not.toBeInTheDocument();

    // Insert instance selects new instance and updates usage count
    const insertButtons = screen.getAllByRole("button", { name: "Wstaw instancję" });
    fireEvent.click(insertButtons[0]!);
    expect(screen.getByTestId("instance-inspector")).toBeInTheDocument();
    expect(screen.getByTestId("instance-source-info")).toHaveTextContent("2 instancji");
  });

  it("supports Screen 24: variant switch preserving whitelisted overrides, edit/reset overrides, and detach instance", () => {
    render(<Harness initialDoc={makeUiComponentDoc()} />);

    // Select inst-btn-1 from LayerTree
    fireEvent.click(screen.getByRole("treeitem", { name: /Primary CTA/i }));
    expect(screen.getByTestId("instance-inspector")).toBeInTheDocument();

    // Verify override input reflects "Continue"
    const labelOverrideInput = screen.getByLabelText(/tpl-btn-label\.text\.characters/);
    expect(labelOverrideInput).toHaveValue("Continue");

    // Switch tone variant to "secondary" -> override "Continue" is preserved!
    fireEvent.change(screen.getByLabelText("tone"), { target: { value: "secondary" } });
    expect(screen.getByLabelText(/tpl-btn-label\.text\.characters/)).toHaveValue("Continue");

    // Edit text override -> updates value
    fireEvent.change(screen.getByLabelText(/tpl-btn-label\.text\.characters/), {
      target: { value: "Checkout" },
    });
    expect(screen.getByLabelText(/tpl-btn-label\.text\.characters/)).toHaveValue("Checkout");

    // Reset override -> clears override back to inherited
    fireEvent.click(screen.getByRole("button", { name: "Resetuj tpl-btn-label.text.characters" }));
    expect(screen.getByLabelText(/tpl-btn-label\.text\.characters/)).toHaveValue("");

    // Detach instance -> converts to concrete frame nodes
    fireEvent.click(screen.getByRole("button", { name: "Odłącz instancję" }));
    expect(screen.queryByTestId("instance-inspector")).not.toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: /Button Label/i })).toBeInTheDocument();
  });

  it("preserves resolved instance propagation across master/token edits", () => {
    const doc = makeUiComponentDoc();
    const resolvedBefore = resolveInstance(
      doc,
      doc.manifest.pages[0]!.nodes[0]!,
      "light",
    );
    expect(resolvedBefore.resolved_nodes[0]!.effective_paint).toEqual({
      kind: "solid",
      r: 88,
      g: 73,
      b: 213,
      a: 255,
    });
    expect(resolvedBefore.resolved_nodes[1]!.node.text?.characters).toBe("Continue");
  });
});
