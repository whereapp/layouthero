import {
  parseId,
  resolveInstance,
  validateVariantSelection,
  type ArtworkTheme,
  type Component,
  type Document,
  type Node,
  type Paint,
} from "@layouthero/core";

export const LONG_LABEL_TEXT = "Potwierdź i wyślij formularz do zespołu";

export const MATRIX_SIZES = [
  { id: "sm", label: "S", scale: 0.8 },
  { id: "md", label: "M", scale: 1 },
  { id: "lg", label: "L", scale: 1.25 },
] as const;

export const MATRIX_MODES = [
  { id: "light", label: "Light", theme: "light" as ArtworkTheme },
  { id: "dark", label: "Dark", theme: "dark" as ArtworkTheme },
] as const;

export interface ComponentMatrixCell {
  combination: Record<string, string>;
  label: string;
  supported: boolean;
  error: string | null;
  standardLabel: string;
  longLabel: string;
  lightPaint: Paint;
  darkPaint: Paint;
  hasLongLabelOverride: boolean;
}

function cartesian(values: readonly string[][]): string[][] {
  let combos: string[][] = [[]];
  for (const list of values) {
    const next: string[][] = [];
    for (const current of combos) {
      for (const value of list) {
        next.push([...current, value]);
        if (next.length > 256) break;
      }
      if (next.length > 256) break;
    }
    combos = next;
  }
  return combos;
}

function combinationsFor(component: Component): Array<Record<string, string>> {
  const axes = component.variant_axes ?? [];
  if (axes.length === 0) return [{}];
  return cartesian(axes.map((axis) => axis.values)).map((values) => {
    const combo: Record<string, string> = {};
    axes.forEach((axis, index) => {
      const value = values[index];
      if (value !== undefined) combo[axis.name] = value;
    });
    return combo;
  });
}

export function combinationLabel(combination: Record<string, string>): string {
  const entries = Object.entries(combination).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return "default";
  return entries.map(([key, value]) => `${key}=${value}`).join(", ");
}

function makePreviewInstance(component: Component, combination: Record<string, string>): Node {
  return {
    id: parseId("matrix-preview-instance"),
    kind: "instance",
    name: `${component.name} preview`,
    parent_id: null,
    children: [],
    visible: true,
    locked: false,
    geometry: { x: 0, y: 0, width: 160, height: 40, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: { kind: "none" },
    asset_ref: null,
    component_ref: component.id,
    overrides: {},
    semantic_role: null,
    variant: { ...combination },
  };
}

function rootPaint(
  document: Document,
  component: Component,
  node: Node,
  theme: ArtworkTheme,
): Paint {
  const resolved = resolveInstance(document, node, theme);
  const root = resolved.resolved_nodes.find(
    (entry) => entry.template_node_id.value === component.root_node_id.value,
  );
  if (root) return root.effective_paint;
  const fallback = resolved.resolved_nodes[0];
  return fallback?.effective_paint ?? { kind: "solid", r: 88, g: 73, b: 213, a: 255 };
}

/** Find an override key that can carry a long label without detaching the instance. */
export function longLabelOverrideKey(component: Component): string | null {
  const whitelist = component.overrides_whitelist;
  const direct = whitelist.find(
    (key) => key === "text.characters" || key.endsWith(".text.characters"),
  );
  if (direct) return direct;
  if (whitelist.includes("text")) return "text";
  return null;
}

export function buildLongLabelOverride(
  component: Component,
  longLabel: string = LONG_LABEL_TEXT,
): Record<string, unknown> | null {
  const key = longLabelOverrideKey(component);
  if (!key) return null;
  if (key === "text") {
    const textNode = component.nodes.find((node) => node.kind === "text" && node.text);
    const base = textNode?.text;
    return {
      text: {
        font_id: base?.font_id ?? "inter-regular-4.0",
        characters: longLabel,
        font_size: base?.font_size ?? 14,
        line_height: base?.line_height ?? 20,
        align: base?.align ?? "center",
      },
    };
  }
  return { [key]: longLabel };
}

export function buildComponentMatrix(
  document: Document,
  component: Component,
): ComponentMatrixCell[] {
  return combinationsFor(component).map((combination) => {
    const validation = validateVariantSelection(component, combination);
    const previewNode = makePreviewInstance(component, combination);
    const standardLabel =
      component.nodes.find((node) => node.kind === "text" && node.text?.characters)?.text
        ?.characters ?? component.name;
    const supported = validation.ok;
    const lightPaint = supported
      ? rootPaint(document, component, previewNode, "light")
      : ({ kind: "none" } as Paint);
    const darkPaint = supported
      ? rootPaint(document, component, previewNode, "dark")
      : ({ kind: "none" } as Paint);
    return {
      combination,
      label: combinationLabel(combination),
      supported,
      error: validation.ok ? null : validation.error,
      standardLabel,
      longLabel: LONG_LABEL_TEXT,
      lightPaint,
      darkPaint,
      hasLongLabelOverride: longLabelOverrideKey(component) !== null,
    };
  });
}

export function paintToCss(paint: Paint, fallback = "#5849d5"): string {
  if (paint.kind !== "solid") return fallback;
  return `rgb(${paint.r}, ${paint.g}, ${paint.b})`;
}
