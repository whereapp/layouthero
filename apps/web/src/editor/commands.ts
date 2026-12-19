import type { CanvasTool } from "../canvas/types.ts";

export interface EditorCommand {
  id: string;
  label: string;
  shortcut: string | null;
  keywords: string;
  available: boolean;
  unavailableReason: string | null;
  shortcutConflict: boolean;
  run: () => void;
}

export interface EditorCommandContext {
  canEdit: boolean;
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  saving: boolean;
  selectionCount: number;
  canvasReady: boolean;
  tool: CanvasTool;
}

export interface EditorCommandActions {
  setTool: (tool: CanvasTool) => void;
  undo: () => void;
  redo: () => void;
  save: () => void;
  openHistory: () => void;
  openPalette: () => void;
  deleteSelection: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitPage: () => void;
  fitSelection: () => void;
  focusLayers: () => void;
  focusInspector: () => void;
  copy?: () => void;
  paste?: () => void;
  pasteInPlace?: () => void;
  copyStyle?: () => void;
  pasteStyle?: () => void;
}

interface CommandSeed {
  id: string;
  label: string;
  shortcut: string | null;
  keywords: string;
  unavailable: (ctx: EditorCommandContext) => string | null;
  run: (actions: EditorCommandActions) => void;
}

const EDITING = "Edycja nie jest podłączona do dokumentu.";
const CANVAS = "Płótno nie jest gotowe.";

const SEEDS: readonly CommandSeed[] = [
  {
    id: "select",
    label: "Select (V)",
    shortcut: "V",
    keywords: "wybierz select narzędzie",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.setTool("select"),
  },
  {
    id: "frame",
    label: "Frame (F)",
    shortcut: "F",
    keywords: "ramka frame",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.setTool("frame"),
  },
  {
    id: "rect",
    label: "Prostokąt (R)",
    shortcut: "R",
    keywords: "rectangle prostokat kształt",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.setTool("rect"),
  },
  {
    id: "ellipse",
    label: "Elipsa (O)",
    shortcut: "O",
    keywords: "ellipse owal",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.setTool("ellipse"),
  },
  {
    id: "text",
    label: "Text (T)",
    shortcut: "T",
    keywords: "tekst text",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.setTool("text"),
  },
  {
    id: "hand",
    label: "Hand (H)",
    shortcut: "H",
    keywords: "ręka pan hand",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.setTool("hand"),
  },
  {
    id: "shape",
    label: "Shape",
    shortcut: null,
    keywords: "kształt shape",
    unavailable: () => "Inne narzędzia kształtów nie są częścią tego płótna.",
    run: () => undefined,
  },
  {
    id: "pen",
    label: "Pióro",
    shortcut: null,
    keywords: "pen pióro ścieżka",
    unavailable: () => "Pióro jest poza zakresem tego etapu.",
    run: () => undefined,
  },
  {
    id: "undo",
    label: "Cofnij",
    shortcut: "Mod+Z",
    keywords: "undo cofnij ctrl+z",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (!ctx.canUndo) return "Nie ma nic do cofnięcia.";
      return null;
    },
    run: (actions) => actions.undo(),
  },
  {
    id: "redo",
    label: "Ponów",
    shortcut: "Mod+Shift+Z",
    keywords: "redo ponów ctrl+shift+z ctrl+y",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (!ctx.canRedo) return "Nie ma nic do ponowienia.";
      return null;
    },
    run: (actions) => actions.redo(),
  },
  {
    id: "save",
    label: "Zapisz lokalnie",
    shortcut: "Mod+S",
    keywords: "save zapisz ctrl+s",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (ctx.saving) return "Trwa zapisywanie.";
      if (!ctx.dirty) return "Nie ma niezapisanych zmian.";
      return null;
    },
    run: (actions) => actions.save(),
  },
  {
    id: "palette",
    label: "Polecenia",
    shortcut: "Mod+K",
    keywords: "command palette szukaj ctrl+k",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.openPalette(),
  },
  {
    id: "history",
    label: "Historia",
    shortcut: null,
    keywords: "history rewizja checkpoint punkt",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.openHistory(),
  },
  {
    id: "copy",
    label: "Kopiuj",
    shortcut: "Mod+C",
    keywords: "copy kopiuj schowek",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (ctx.selectionCount === 0) return "Nie zaznaczono warstwy.";
      return null;
    },
    run: (actions) => actions.copy?.(),
  },
  {
    id: "paste",
    label: "Wklej",
    shortcut: "Mod+V",
    keywords: "paste wklej schowek",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.paste?.(),
  },
  {
    id: "paste-in-place",
    label: "Wklej w miejscu",
    shortcut: "Mod+Shift+V",
    keywords: "paste in place wklej w miejscu",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.pasteInPlace?.(),
  },
  {
    id: "copy-style",
    label: "Kopiuj styl",
    shortcut: "Mod+Alt+C",
    keywords: "copy style kopiuj styl",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (ctx.selectionCount === 0) return "Nie zaznaczono warstwy.";
      return null;
    },
    run: (actions) => actions.copyStyle?.(),
  },
  {
    id: "paste-style",
    label: "Wklej styl",
    shortcut: "Mod+Alt+V",
    keywords: "paste style wklej styl",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (ctx.selectionCount === 0) return "Nie zaznaczono warstwy.";
      return null;
    },
    run: (actions) => actions.pasteStyle?.(),
  },
  {
    id: "delete",
    label: "Usuń zaznaczenie",
    shortcut: "Delete",
    keywords: "delete backspace usuń",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (!ctx.canvasReady) return CANVAS;
      if (ctx.selectionCount === 0) return "Nie zaznaczono warstwy.";
      return null;
    },
    run: (actions) => actions.deleteSelection(),
  },
  {
    id: "zoom-in",
    label: "Powiększ",
    shortcut: "+",
    keywords: "zoom in powiększ",
    unavailable: (ctx) => (!ctx.canEdit ? EDITING : !ctx.canvasReady ? CANVAS : null),
    run: (actions) => actions.zoomIn(),
  },
  {
    id: "zoom-out",
    label: "Pomniejsz",
    shortcut: "-",
    keywords: "zoom out pomniejsz",
    unavailable: (ctx) => (!ctx.canEdit ? EDITING : !ctx.canvasReady ? CANVAS : null),
    run: (actions) => actions.zoomOut(),
  },
  {
    id: "fit-page",
    label: "Dopasuj stronę",
    shortcut: null,
    keywords: "fit page dopasuj",
    unavailable: (ctx) => (!ctx.canEdit ? EDITING : !ctx.canvasReady ? CANVAS : null),
    run: (actions) => actions.fitPage(),
  },
  {
    id: "fit-selection",
    label: "Dopasuj zaznaczenie",
    shortcut: null,
    keywords: "fit selection dopasuj zaznaczenie",
    unavailable: (ctx) => {
      if (!ctx.canEdit) return EDITING;
      if (!ctx.canvasReady) return CANVAS;
      if (ctx.selectionCount === 0) return "Nie zaznaczono warstwy.";
      return null;
    },
    run: (actions) => actions.fitSelection(),
  },
  {
    id: "layers",
    label: "Warstwy",
    shortcut: null,
    keywords: "layers warstwy",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.focusLayers(),
  },
  {
    id: "inspector",
    label: "Inspektor",
    shortcut: null,
    keywords: "inspector inspektor",
    unavailable: (ctx) => (ctx.canEdit ? null : EDITING),
    run: (actions) => actions.focusInspector(),
  },
];

export function modifierLabel(platform = typeof navigator !== "undefined" ? navigator.platform : ""): string {
  return /Mac|iPhone|iPad/i.test(platform) ? "⌘" : "Ctrl";
}

export function formatShortcut(shortcut: string | null, platform?: string): string | null {
  if (!shortcut) return null;
  return shortcut.replaceAll("Mod", modifierLabel(platform));
}

export function normalizeQuery(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replaceAll("⌘", "mod")
    .replaceAll("control", "mod")
    .replaceAll("ctrl", "mod")
    .replaceAll("cmd", "mod")
    .replaceAll("meta", "mod");
}

export function annotateShortcutConflicts<T extends { shortcut: string | null; available: boolean }>(
  commands: readonly T[],
): Array<T & { shortcutConflict: boolean }> {
  const groups = new Map<string, T[]>();
  for (const command of commands) {
    if (!command.shortcut || !command.available) continue;
    const list = groups.get(command.shortcut) ?? [];
    list.push(command);
    groups.set(command.shortcut, list);
  }
  const blocked = new Set<T>();
  for (const list of groups.values()) {
    if (list.length > 1) {
      for (const command of list) blocked.add(command);
    }
  }
  return commands.map((command) => ({ ...command, shortcutConflict: blocked.has(command) }));
}

export function buildEditorCommands(ctx: EditorCommandContext, actions: EditorCommandActions): EditorCommand[] {
  const built = SEEDS.map((seed) => {
    const unavailableReason = seed.unavailable(ctx);
    return {
      id: seed.id,
      label: seed.label,
      shortcut: seed.shortcut,
      keywords: seed.keywords,
      available: unavailableReason === null,
      unavailableReason,
      run: () => seed.run(actions),
    };
  });
  return annotateShortcutConflicts(built);
}

export function searchCommands(commands: readonly EditorCommand[], query: string): EditorCommand[] {
  const needle = normalizeQuery(query);
  if (!needle) return [...commands];
  return commands.filter((command) => {
    const shortcut = command.shortcut ? normalizeQuery(command.shortcut) : "";
    return (
      normalizeQuery(command.label).includes(needle) ||
      normalizeQuery(command.keywords).includes(needle) ||
      shortcut.includes(needle)
    );
  });
}

export function matchEditorShortcut(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): string | null {
  if (!(event.ctrlKey || event.metaKey)) return null;
  const key = event.key.toLowerCase();
  if (event.altKey) {
    if (event.shiftKey) return null;
    if (key === "c") return "Mod+Alt+C";
    if (key === "v") return "Mod+Alt+V";
    return null;
  }
  if (event.shiftKey) {
    if (key === "z") return "Mod+Shift+Z";
    if (key === "v") return "Mod+Shift+V";
    return null;
  }
  if (key === "z") return "Mod+Z";
  if (key === "y") return "Mod+Y";
  if (key === "k") return "Mod+K";
  if (key === "s") return "Mod+S";
  if (key === "c") return "Mod+C";
  if (key === "v") return "Mod+V";
  return null;
}

export function commandForShortcut(
  commands: readonly EditorCommand[],
  shortcut: string,
): EditorCommand | "conflict" | null {
  if (shortcut === "Mod+Y") {
    return commands.find((command) => command.id === "redo") ?? null;
  }
  const available = commands.filter(
    (command) => command.shortcut === shortcut && command.available && !command.shortcutConflict,
  );
  if (available.length > 1) return "conflict";
  if (available.length === 1) return available[0] ?? null;
  if (commands.some((command) => command.shortcut === shortcut && command.shortcutConflict)) return "conflict";
  return commands.find((command) => command.shortcut === shortcut) ?? null;
}
