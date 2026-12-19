import { canonicalJson, type Document, type DocumentHistorySnapshot, type Node, type Operation } from "@layouthero/core";
import {
  DEFAULT_MAX_NAMED_POINTS,
  MAX_NAMED_POINT_NAME_LENGTH,
  type NamedPointSnapshot,
} from "../storage/index.ts";

export interface SessionHistoryEntry {
  id: string;
  revision: number;
  kind: "open" | "edit" | "undo" | "redo" | "restore" | "stored";
  label: string;
  name: string | null;
  nodeCount: number;
}

const OPERATION_LABELS: Record<Operation["kind"], string> = {
  CreatePage: "Nowa strona",
  RenamePage: "Zmiana nazwy strony",
  ReorderPage: "Zmiana kolejności stron",
  DeletePage: "Usunięcie strony",
  CreateSection: "Nowa sekcja",
  RenameSection: "Zmiana nazwy sekcji",
  DeleteSection: "Usunięcie sekcji",
  SetSectionFrames: "Przypisanie ramek do sekcji",
  CreateNode: "Nowa warstwa",
  UpdateNode: "Zmiana warstwy",
  MoveNode: "Zmiana kolejności",
  DeleteNode: "Usunięcie warstwy",
  SetLayout: "Zmiana układu",
  SetStyle: "Zmiana stylu",
  CreateToken: "Nowy token",
  UpdateToken: "Zmiana tokenu",
  DeleteToken: "Usunięcie tokenu",
  SetArtworkTheme: "Motyw płótna",
  BindToken: "Powiązanie tokenu",
  CreateComponent: "Nowy komponent",
  UpdateComponent: "Edycja komponentu",
  DeleteComponent: "Usunięcie komponentu",
  CreateInstance: "Wstawienie instancji",
  SetOverride: "Nadpisanie instancji",
  ResetOverride: "Reset nadpisania",
  SetInstanceVariant: "Zmiana wariantu",
  DetachInstance: "Odłączenie instancji",
  SwapInstance: "Zamiana instancji",
};

export function countNodes(document: Document): number {
  const pages = document.manifest.pages.reduce((sum, page) => sum + page.nodes.length, 0);
  const components = document.components.reduce((sum, component) => sum + component.nodes.length, 0);
  return pages + components;
}

export function labelForOperations(operations: readonly { kind: Operation["kind"] }[]): string {
  const first = operations[0];
  if (!first) return "Pusta zmiana";
  const label = OPERATION_LABELS[first.kind];
  return operations.length > 1 ? `${label} (+${operations.length - 1})` : label;
}

/**
 * Build the visible history list from the current document and the durable
 * undo/redo snapshots already loaded into DocumentStore. Stored past/future
 * revisions stay reachable after reopen without copying documents into UI state.
 */
export function openHistory(
  document: Document,
  historySnapshot?: DocumentHistorySnapshot | null,
): SessionHistoryEntry[] {
  const revision = document.manifest.revision;
  const byRevision = new Map<number, SessionHistoryEntry>();
  const addStored = (entries: readonly { target_revision: number; document: Document }[] | undefined) => {
    for (const entry of entries ?? []) {
      const storedRevision = entry.target_revision;
      if (storedRevision === revision || byRevision.has(storedRevision)) continue;
      byRevision.set(storedRevision, {
        id: `rev-${storedRevision}`,
        revision: storedRevision,
        kind: "stored",
        label: "Zapisana rewizja",
        name: null,
        nodeCount: countNodes(entry.document),
      });
    }
  };
  addStored(historySnapshot?.past);
  addStored(historySnapshot?.future);
  byRevision.set(revision, {
    id: `rev-${revision}`,
    revision,
    kind: "open",
    label: "Otwarcie dokumentu",
    name: null,
    nodeCount: countNodes(document),
  });
  return [...byRevision.values()].sort((a, b) => a.revision - b.revision);
}

export function appendHistory(
  log: readonly SessionHistoryEntry[],
  entry: Omit<SessionHistoryEntry, "id">,
): SessionHistoryEntry[] {
  return [...log, { ...entry, id: `rev-${entry.revision}` }];
}

export function nameRevision(
  log: readonly SessionHistoryEntry[],
  revision: number,
  rawName: string,
): { ok: true; log: SessionHistoryEntry[]; name: string } | { ok: false; message: string } {
  const name = rawName.trim();
  if (name.length === 0) return { ok: false, message: "Nazwa punktu nie może być pusta." };
  if (name.length > 80) return { ok: false, message: "Nazwa punktu może mieć najwyżej 80 znaków." };
  let index = -1;
  for (let i = log.length - 1; i >= 0; i -= 1) {
    if (log[i]?.revision === revision) {
      index = i;
      break;
    }
  }
  if (index < 0) return { ok: false, message: "Historia nie zawiera bieżącej rewizji." };
  const next = log.slice();
  const current = next[index];
  if (!current) return { ok: false, message: "Historia nie zawiera bieżącej rewizji." };
  next[index] = { ...current, name };
  return { ok: true, log: next, name };
}

export function upsertNamedPoint(
  points: readonly NamedPointSnapshot[],
  input: {
    name: string;
    document: Document;
    revision: number;
    createdAt: string;
    maxPoints?: number;
  },
):
  | { ok: true; points: NamedPointSnapshot[]; point: NamedPointSnapshot }
  | { ok: false; message: string } {
  const name = input.name.trim();
  if (name.length === 0) return { ok: false, message: "Nazwa punktu nie może być pusta." };
  if (name.length > MAX_NAMED_POINT_NAME_LENGTH) {
    return {
      ok: false,
      message: `Nazwa punktu może mieć najwyżej ${MAX_NAMED_POINT_NAME_LENGTH} znaków.`,
    };
  }
  if (input.document.manifest.revision !== input.revision) {
    return { ok: false, message: "Rewizja punktu nie odpowiada dokumentowi." };
  }
  const maxPoints = input.maxPoints ?? DEFAULT_MAX_NAMED_POINTS;
  const existingIndex = points.findIndex((point) => point.revision === input.revision);
  const existing = existingIndex >= 0 ? points[existingIndex] : undefined;
  if (!existing && points.length >= maxPoints) {
    return {
      ok: false,
      message: `Osiągnięto limit nazwanych punktów (${maxPoints}).`,
    };
  }
  const point: NamedPointSnapshot = {
    id: existing?.id ?? `point-${input.revision}`,
    name,
    revision: input.revision,
    document: structuredClone(input.document),
    createdAt: existing?.createdAt ?? input.createdAt,
  };
  const next = points.slice();
  if (existingIndex >= 0) {
    next[existingIndex] = point;
  } else {
    next.push(point);
  }
  next.sort((a, b) => a.revision - b.revision);
  return { ok: true, points: next, point };
}

export type RestorePlan = { ok: true; targetRevision: number } | { ok: false; message: string };

export function planRestore(input: {
  currentRevision: number;
  selected: SessionHistoryEntry | null;
  availableRevisions: readonly number[];
}): RestorePlan {
  if (!input.selected) {
    return { ok: false, message: "Wybierz punkt historii do przywrócenia." };
  }
  if (input.selected.revision === input.currentRevision) {
    return { ok: false, message: "To już jest bieżąca rewizja." };
  }
  if (!input.availableRevisions.includes(input.selected.revision)) {
    return {
      ok: false,
      message:
        "Ten punkt nie należy do dostępnej historii cofania i ponawiania.",
    };
  }
  return { ok: true, targetRevision: input.selected.revision };
}

export interface RevisionDocumentSnapshot {
  revision: number;
  document: Document;
}

export interface RevisionComparison {
  currentRevision: number;
  selectedRevision: number;
  currentNodeCount: number;
  selectedNodeCount: number;
  onlyCurrent: string[];
  onlySelected: string[];
  changed: string[];
  titleChanged: boolean;
  sameContent: boolean;
  summary: string;
}

interface ComparableItem {
  label: string;
  canonical: string;
}

type ComparableMap = Map<string, ComparableItem>;

function collectNodes(document: Document): ComparableMap {
  const items: ComparableMap = new Map();
  const addNodes = (nodes: readonly Node[]) => {
    for (const node of nodes) {
      if (items.has(node.id.value)) continue;
      items.set(node.id.value, {
        label: node.name || node.id.value,
        canonical: canonicalJson(node),
      });
    }
  };
  for (const page of document.manifest.pages) addNodes(page.nodes);
  for (const component of document.components ?? []) addNodes(component.nodes);
  return items;
}

function collectTokens(document: Document): ComparableMap {
  const items: ComparableMap = new Map();
  for (const token of document.tokens ?? []) {
    items.set(token.id.value, {
      label: `token ${token.name || token.id.value}`,
      canonical: canonicalJson(token),
    });
  }
  return items;
}

function collectComponents(document: Document): ComparableMap {
  const items: ComparableMap = new Map();
  for (const component of document.components ?? []) {
    items.set(component.id.value, {
      label: `komponent ${component.name || component.id.value}`,
      canonical: canonicalJson(component),
    });
  }
  return items;
}

function collectPages(document: Document): ComparableMap {
  const items: ComparableMap = new Map();
  for (const page of document.manifest.pages) {
    items.set(page.id.value, {
      label: `strona ${page.name || page.id.value}`,
      canonical: page.name,
    });
  }
  return items;
}

function diffComparableMaps(
  current: ComparableMap,
  selected: ComparableMap,
  buckets: { onlyCurrent: Set<string>; onlySelected: Set<string>; changed: Set<string> },
): void {
  for (const [id, currentItem] of current) {
    const selectedItem = selected.get(id);
    if (!selectedItem) {
      buckets.onlyCurrent.add(currentItem.label);
    } else if (selectedItem.canonical !== currentItem.canonical) {
      buckets.changed.add(
        currentItem.label === selectedItem.label
          ? currentItem.label
          : `${currentItem.label} → ${selectedItem.label}`,
      );
    }
  }
  for (const [id, selectedItem] of selected) {
    if (!current.has(id)) buckets.onlySelected.add(selectedItem.label);
  }
}

/**
 * Read-only comparison of two concrete document snapshots (current vs stored
 * history revision). It never mutates either document or the history cursor.
 */
export function compareRevisionDocuments(
  current: RevisionDocumentSnapshot,
  selected: RevisionDocumentSnapshot,
): RevisionComparison {
  const onlyCurrent = new Set<string>();
  const onlySelected = new Set<string>();
  const changed = new Set<string>();
  const buckets = { onlyCurrent, onlySelected, changed };
  diffComparableMaps(collectNodes(current.document), collectNodes(selected.document), buckets);
  diffComparableMaps(collectTokens(current.document), collectTokens(selected.document), buckets);
  diffComparableMaps(collectComponents(current.document), collectComponents(selected.document), buckets);
  diffComparableMaps(collectPages(current.document), collectPages(selected.document), buckets);
  const currentTheme = current.document.manifest.artwork_theme ?? "light";
  const selectedTheme = selected.document.manifest.artwork_theme ?? "light";
  if (currentTheme !== selectedTheme) changed.add("motyw płótna");
  const titleChanged = current.document.manifest.title !== selected.document.manifest.title;
  const currentNodeCount = countNodes(current.document);
  const selectedNodeCount = countNodes(selected.document);
  const onlyCurrentList = [...onlyCurrent].sort((a, b) => a.localeCompare(b, "pl"));
  const onlySelectedList = [...onlySelected].sort((a, b) => a.localeCompare(b, "pl"));
  const changedList = [...changed].sort((a, b) => a.localeCompare(b, "pl"));
  const sameContent =
    !titleChanged && onlyCurrentList.length === 0 && onlySelectedList.length === 0 && changedList.length === 0;
  const parts = [
    `Porównanie: bieżąca rewizja ${current.revision} (${currentNodeCount} węzłów) i rewizja ${selected.revision} (${selectedNodeCount} węzłów).`,
  ];
  if (sameContent) {
    parts.push("Zawartość identyczna.");
  } else {
    parts.push(`Tylko w bieżącej: ${onlyCurrentList.join(", ") || "brak"}.`);
    parts.push(`Tylko w wybranej: ${onlySelectedList.join(", ") || "brak"}.`);
    parts.push(`Zmienione w obu: ${changedList.join(", ") || "brak"}.`);
    if (titleChanged) {
      parts.push(
        `Tytuł: bieżąca „${current.document.manifest.title}”, wybrana „${selected.document.manifest.title}”.`,
      );
    }
  }
  return {
    currentRevision: current.revision,
    selectedRevision: selected.revision,
    currentNodeCount,
    selectedNodeCount,
    onlyCurrent: onlyCurrentList,
    onlySelected: onlySelectedList,
    changed: changedList,
    titleChanged,
    sameContent,
    summary: parts.join(" "),
  };
}
