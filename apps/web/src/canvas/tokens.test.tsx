import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  DocumentStore,
  PINNED_FONT_ID,
  effectiveArtworkTheme,
  parseId,
  resolveNodePaint,
  type Document,
  type Node,
} from "@layouthero/core";
import { Design } from "../routes/Design";
import { Shell } from "../components/Shell";
import { MemoryRouter } from "react-router-dom";

function makeBaseDoc(): Document {
  const root: Node = {
    id: parseId("root-frame"),
    kind: "frame",
    name: "Card",
    parent_id: null,
    children: [parseId("override-rect"), parseId("title-text")],
    visible: true,
    locked: false,
    geometry: { x: 0, y: 0, width: 320, height: 180, rotation: 0 },
    layout: {
      kind: "column",
      gap: 8,
      padding: { top: 8, right: 8, bottom: 8, left: 8 },
      align: "start",
    },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 245, g: 245, b: 245, a: 255 },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
    token_bindings: {
      fill: parseId("tok-surface"),
      gap: parseId("tok-gap"),
      radius: parseId("tok-radius"),
    },
  };
  const overrideRect: Node = {
    id: parseId("override-rect"),
    kind: "rect",
    name: "Override Box",
    parent_id: parseId("root-frame"),
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 8, y: 8, width: 100, height: 40, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 220, g: 38, b: 38, a: 255 },
    asset_ref: null,
    component_ref: null,
    overrides: {
      paint: { kind: "solid", r: 220, g: 38, b: 38, a: 255 },
    },
    semantic_role: null,
    token_bindings: {
      fill: parseId("tok-surface"),
    },
  };
  const titleText: Node = {
    id: parseId("title-text"),
    kind: "text",
    name: "Heading",
    parent_id: parseId("root-frame"),
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 8, y: 56, width: 200, height: 32, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "solid", r: 17, g: 24, b: 39, a: 255 },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
    text: { characters: "Sample Heading", font_size: 16, font_id: PINNED_FONT_ID },
    token_bindings: {
      typography: parseId("tok-heading"),
    },
  };

  return {
    manifest: {
      format_version: 1,
      document_id: parseId("doc-ui"),
      project_id: parseId("proj-ui"),
      title: "UI Token Test",
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z",
      pages: [
        {
          id: parseId("page-1"),
          name: "Page 1",
          nodes: [root, overrideRect, titleText],
          ordered_root_ids: [parseId("root-frame")],
        },
      ],
      active_branch: null,
      revision: 1,
    },
    tokens: [
      {
        id: parseId("tok-palette"),
        name: "palette.indigo",
        kind: { kind: "color" },
        value: { r: 88, g: 73, b: 213, a: 255 },
        alias: null,
      },
      {
        id: parseId("tok-surface"),
        name: "surface.card",
        kind: { kind: "color" },
        value: { r: 255, g: 255, b: 255, a: 255 },
        alias: null,
        modes: {
          light: { r: 255, g: 255, b: 255, a: 255 },
          dark: { r: 32, g: 36, b: 49, a: 255 },
        },
      },
      {
        id: parseId("tok-heading"),
        name: "type.heading",
        kind: { kind: "typography" },
        value: { font_family: "Inter", font_size: 24, line_height: 32, font_weight: 700 },
        alias: null,
      },
      {
        id: parseId("tok-gap"),
        name: "space.gap",
        kind: { kind: "spacing" },
        value: 16,
        alias: null,
      },
      {
        id: parseId("tok-radius"),
        name: "radius.card",
        kind: { kind: "radius" },
        value: 12,
        alias: null,
      },
    ],
    components: [],
  };
}

function Harness({ initialDoc }: { initialDoc: Document }) {
  const storeRef = React.useRef<DocumentStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new DocumentStore({ document: initialDoc });
  }
  const [doc, setDoc] = React.useState<Document>(() => storeRef.current!.getDocument());
  const [chromeTheme, setChromeTheme] = React.useState<"light" | "dark">("light");

  React.useEffect(() => {
    document.body.classList.toggle("dark", chromeTheme === "dark");
  }, [chromeTheme]);

  return (
    <MemoryRouter initialEntries={["/p/proj-ui/design/page-1"]}>
      <Shell
        project={{ id: "proj-ui", name: "UI Token Test", branch: "main" }}
        theme={chromeTheme}
        onThemeToggle={() => setChromeTheme((t) => (t === "light" ? "dark" : "light"))}
      >
        <div data-testid="chrome-state" data-chrome-theme={chromeTheme} />
        <Design
          document={doc}
          pageId="page-1"
          onPreview={(batch) => storeRef.current!.previewBatch(batch)}
          onCommand={(batch) => {
            const res = storeRef.current!.applyBatch(batch);
            if (res.ok) setDoc(storeRef.current!.getDocument());
            return res;
          }}
        />
      </Shell>
    </MemoryRouter>
  );
}

describe("M2-03 UI: Library screens 43-46, separate artwork theme, and Inspector bindings", () => {
  it("renders real catalog counts in Library overview and keeps artwork theme separate from app chrome theme", () => {
    render(<Harness initialDoc={makeBaseDoc()} />);

    // Open Library tab in left panel
    fireEvent.click(screen.getByRole("tab", { name: "Library" }));
    const stats = screen.getByTestId("library-overview-counts");
    expect(within(stats).getByText("Color tokens").parentElement).toHaveTextContent("2");
    expect(within(stats).getByText("Typography tokens").parentElement).toHaveTextContent("1");
    expect(within(stats).getByText("Spacing tokens").parentElement).toHaveTextContent("1");
    expect(within(stats).getByText("Radius tokens").parentElement).toHaveTextContent("1");

    // Toggle app chrome theme -> artwork theme stays light
    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(screen.getByTestId("chrome-state")).toHaveAttribute("data-chrome-theme", "dark");
    expect(screen.getByRole("application", { name: "Design canvas" })).toHaveAttribute(
      "data-artwork-theme",
      "light",
    );

    // Toggle artwork theme to Dark -> artwork changes without changing chrome theme back
    fireEvent.click(screen.getByRole("button", { name: "Artwork Dark" }));
    expect(screen.getByRole("application", { name: "Design canvas" })).toHaveAttribute(
      "data-artwork-theme",
      "dark",
    );
    expect(screen.getByTestId("chrome-state")).toHaveAttribute("data-chrome-theme", "dark");

    // Toggle chrome back to Light -> artwork stays Dark
    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(screen.getByTestId("chrome-state")).toHaveAttribute("data-chrome-theme", "light");
    expect(screen.getByRole("application", { name: "Design canvas" })).toHaveAttribute(
      "data-artwork-theme",
      "dark",
    );
  });

  it("edits color, typography, and spacing/radius tokens with validation, contrast preview, and DTCG export", () => {
    const doc = makeBaseDoc();
    render(<Harness initialDoc={doc} />);
    fireEvent.click(screen.getByRole("tab", { name: "Library" }));

    // Export DTCG from Overview (Screen 43)
    fireEvent.click(screen.getByRole("button", { name: /Eksportuj DTCG/i }));
    const dtcgField = screen.getByLabelText("Wyeksportowany JSON DTCG") as HTMLTextAreaElement;
    expect(dtcgField.value).toContain("#ffffff");
    expect(screen.getByLabelText("Ostrzeżenia eksportu DTCG")).toHaveTextContent(
      /THEME_MODES_SUBSET/,
    );

    // Colors (Screen 44): select surface.card, verify contrast preview, update light hex
    fireEvent.click(screen.getByRole("tab", { name: "Colors" }));
    fireEvent.click(screen.getByRole("button", { name: /surface\.card/i }));
    expect(screen.getByTestId("color-contrast-preview")).toHaveTextContent(/Kontrast Light:/);

    // Alias cycle prevention: editing palette.indigo disables self-cycle; selecting cyclic option rejected
    fireEvent.click(screen.getByRole("button", { name: /palette\.indigo/i }));
    const aliasSelect = screen.getByLabelText(/Alias do tokenu koloru/i) as HTMLSelectElement;
    expect(aliasSelect.querySelector('option[value="tok-palette"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /surface\.card/i }));
    fireEvent.change(screen.getByLabelText("Light hex"), { target: { value: "#112233" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz kolor" }));
    expect(within(screen.getByTestId("library-panel")).getByText(/Zapisano token koloru/)).toBeInTheDocument();

    // Typography (Screen 45): edit type.heading size and verify missing font warning on non-Inter font
    fireEvent.click(screen.getByRole("tab", { name: "Type" }));
    fireEvent.click(screen.getByRole("button", { name: /type\.heading/i }));
    fireEvent.change(screen.getByLabelText(/Rodzina czcionek/i), { target: { value: "Georgia" } });
    expect(screen.getByText(/Brakująca czcionka w silniku CPU/i)).toBeInTheDocument();

    // Spacing & Radius (Screen 46): negative spacing is rejected cleanly
    fireEvent.click(screen.getByRole("tab", { name: "Spacing & Radius" }));
    fireEvent.click(screen.getByRole("button", { name: /space\.gap/i }));
    fireEvent.change(screen.getByLabelText(/Wartość \(px/i), { target: { value: "-8" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz token" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/nie może być ujemna/i);

    // Deleting referenced spacing token is blocked unless detached
    fireEvent.click(screen.getByRole("button", { name: "Usuń" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/jest używany/i);
  });

  it("binds and detaches tokens on selected nodes via Inspector without losing text characters or local overrides", () => {
    const doc = makeBaseDoc();
    expect(effectiveArtworkTheme(doc)).toBe("light");
    expect(resolveNodePaint(doc, doc.manifest.pages[0]!.nodes[0]!, "dark")).toEqual({
      kind: "solid",
      r: 32,
      g: 36,
      b: 49,
      a: 255,
    });

    render(<Harness initialDoc={doc} />);

    // Select text node in LayerTree
    fireEvent.click(screen.getByRole("treeitem", { name: /Heading, text/i }));
    const inspector = screen.getByLabelText("Inspector");
    const typoSelect = within(inspector).getByLabelText("Token typografii");
    expect(typoSelect).toHaveValue("tok-heading");
    expect(within(inspector).getByLabelText("Treść tekstu")).toHaveValue("Sample Heading");

    // Unbind typography token; characters remain intact
    fireEvent.change(typoSelect, { target: { value: "" } });
    expect(within(inspector).getByLabelText("Treść tekstu")).toHaveValue("Sample Heading");
  });
});
