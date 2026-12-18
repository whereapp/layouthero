import type { Document, Operation } from "@layouthero/core";
import {
  DEFAULT_MAX_NAMED_POINTS,
  MAX_NAMED_POINT_NAME_LENGTH,
  type NamedPointSnapshot,
} from "../storage/index.ts";

export interface SessionHistoryEntry {
  id: string;
  revision: number;
  kind: "open" | "edit" | "undo" | "redo" | "restore";
  label: string;
  name: string | null;
  nodeCount: number;
}

const OPERATION_LABELS: Record<Operation["kind"], string> = {
  CreatePage: "Nowa strona",
  RenamePage: "Zmiana nazwy strony",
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

export function openHistory(document: Document): SessionHistoryEntry[] {
  const revision = document.manifest.revision;
  return [
    {
      id: `rev-${revision}`,
      revision,
      kind: "open",
      label: "Otwarcie dokumentu",
      name: null,
      nodeCount: countNodes(document),
    },
  ];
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

export function compareRevisions(current: SessionHistoryEntry, selected: SessionHistoryEntry): string {
  if (current.revision === selected.revision) {
    return `Porównanie: rewizja ${current.revision} jest bieżąca (${current.nodeCount} węzłów).`;
  }
  const delta = selected.nodeCount - current.nodeCount;
  const signed = delta > 0 ? `+${delta}` : String(delta);
  return `Porównanie: bieżąca rewizja ${current.revision} (${current.nodeCount} węzłów) i rewizja ${selected.revision} (${selected.nodeCount} węzłów). Różnica węzłów: ${signed}.`;
}
