import * as React from "react";
import type { ApplyResult, CommandResult, Document, DocumentStore } from "@layouthero/core";
import { applyCanvasCommand } from "../canvas/connectCanvas.ts";
import type { CanvasBatch } from "../canvas/types.ts";
import type {
  JournalBatchInput,
  NamedPointSnapshot,
  ProjectSessionState,
  ProjectStorageSession,
} from "../storage/index.ts";
import {
  appendHistory,
  compareRevisionDocuments,
  countNodes,
  labelForOperations,
  nameRevision,
  openHistory,
  planRestore,
  upsertNamedPoint,
  type RevisionComparison,
  type SessionHistoryEntry,
} from "./history.ts";
import { commandConflictMessage, isBlockingCommandCode, storageStatusText } from "./messages.ts";

export interface EditorSession {
  storage: ProjectSessionState | null;
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  undoTarget: number | null;
  historyUnavailable: boolean;
  history: SessionHistoryEntry[];
  namedPoints: NamedPointSnapshot[];
  conflict: string | null;
  notice: string | null;
  apply: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  undo: (undoRef?: number, mode?: "undo" | "restore") => void;
  redo: () => void;
  save: () => void;
  notify: (message: string) => void;
  nameCheckpoint: (name: string) => string | null;
  copyNamedPoint: (pointId: string) => Promise<CopyNamedPointOutcome>;
  restore: (entryId: string) => void;
  /** Read-only compare of the current document with a stored revision snapshot. */
  compareRevision: (revision: number) => RevisionComparison | null;
}

export type CopyNamedPointOutcome =
  | {
      ok: true;
      projectId: string;
      pageId: string;
      title: string;
      copiedAssetHashes: string[];
    }
  | { ok: false; message: string };

interface StackSnapshot {
  undo: number;
  redo: number;
  undoTarget: number | null;
}

export function useEditorSession(
  store: DocumentStore,
  session: ProjectStorageSession,
  setDocument: (document: Document) => void,
): EditorSession {
  const initialHistoryRef = React.useRef<ReturnType<DocumentStore["exportHistory"]> | null>(null);
  if (initialHistoryRef.current === null) {
    initialHistoryRef.current = store.exportHistory();
  }
  const initialHistory = initialHistoryRef.current;

  const [storage, setStorage] = React.useState<ProjectSessionState | null>(() => session.getState());
  const [history, setHistory] = React.useState<SessionHistoryEntry[]>(() =>
    openHistory(store.getDocument(), initialHistory),
  );
  const [namedPoints, setNamedPoints] = React.useState<NamedPointSnapshot[]>(() =>
    session.getNamedPoints(),
  );
  const namedPointsRef = React.useRef(namedPoints);
  namedPointsRef.current = namedPoints;
  const [revision, setRevision] = React.useState(() => store.getRevision());
  const [stacks, setStacks] = React.useState<StackSnapshot>(() => ({
    undo: initialHistory.past.length,
    redo: initialHistory.future.length,
    undoTarget: initialHistory.past.at(-1)?.target_revision ?? null,
  }));
  const [conflict, setConflict] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [historyUnavailable] = React.useState(
    () => store.getRevision() > 1 && initialHistory.past.length + initialHistory.future.length === 0,
  );
  const undoTargets = React.useRef<number[]>(initialHistory.past.map((entry) => entry.target_revision));
  const redoTargets = React.useRef<number[]>(initialHistory.future.map((entry) => entry.target_revision));
  const historyRef = React.useRef(history);
  historyRef.current = history;

  const snapshotDocument = React.useCallback(
    (revision: number): Document | null => {
      const currentDocument = store.getDocument();
      if (currentDocument.manifest.revision === revision) return currentDocument;
      const snapshot = store.exportHistory();
      for (const entry of snapshot.future) {
        if (entry.target_revision === revision) return structuredClone(entry.document);
      }
      for (const entry of snapshot.past) {
        if (entry.target_revision === revision) return structuredClone(entry.document);
      }
      const point = namedPointsRef.current.find((entry) => entry.revision === revision);
      return point ? structuredClone(point.document) : null;
    },
    [store],
  );

  const compareRevision = React.useCallback(
    (revision: number): RevisionComparison | null => {
      const currentDocument = store.getDocument();
      const selectedDocument = snapshotDocument(revision);
      if (!selectedDocument) return null;
      return compareRevisionDocuments(
        { revision: currentDocument.manifest.revision, document: currentDocument },
        { revision, document: selectedDocument },
      );
    },
    [snapshotDocument, store],
  );

  React.useEffect(
    () =>
      session.subscribe((next) => {
        setStorage(next);
        const storedPoints = session.getNamedPoints();
        namedPointsRef.current = storedPoints;
        setNamedPoints(storedPoints);
      }),
    [session],
  );

  const publishStacks = React.useCallback(() => {
    setStacks({
      undo: undoTargets.current.length,
      redo: redoTargets.current.length,
      undoTarget: undoTargets.current.at(-1) ?? null,
    });
  }, []);

  const persist = React.useCallback(
    (
      document: Document,
      points: NamedPointSnapshot[] = namedPointsRef.current,
      immediate = false,
      journalEntry: JournalBatchInput | null = null,
    ) => {
      const snapshot = store.exportHistory();
      undoTargets.current = snapshot.past.map((entry) => entry.target_revision);
      redoTargets.current = snapshot.future.map((entry) => entry.target_revision);
      publishStacks();
      session.markDirty(document, snapshot, points, journalEntry);
      if (immediate) void session.save();
    },
    [publishStacks, session, store],
  );

  const publishDocument = React.useCallback(
    (document: Document, journalEntry: JournalBatchInput | null = null) => {
      setDocument(document);
      setRevision(document.manifest.revision);
      persist(document, namedPointsRef.current, false, journalEntry);
    },
    [persist, setDocument],
  );

  const undo = React.useCallback(
    (undoRef?: number, mode: "undo" | "restore" = "undo") => {
      const before = store.getRevision();
      const result = store.undo({
        expected_revision: before,
        undo_ref: undoRef,
      });
      if (!result.ok) {
        const message = commandConflictMessage(result.error) ?? result.error.message;
        if (result.error.code === "NOTHING_TO_UNDO") {
          undoTargets.current = [];
          publishStacks();
        }
        if (isBlockingCommandCode(result.error.code)) {
          setConflict(message);
          setNotice(null);
        } else {
          setNotice(message);
        }
        return;
      }
      const document = store.getDocument();
      setHistory((current) =>
        appendHistory(current, {
          revision: result.value.revision,
          kind: "undo",
          label: mode === "restore" ? `Przywrócenie rewizji ${undoRef ?? before}` : "Cofnięcie",
          name: null,
          nodeCount: countNodes(document),
        }),
      );
      setConflict(null);
      setNotice(
        mode === "restore"
          ? `Przywrócono rewizję ${undoRef} jako nową rewizję ${result.value.revision}.`
          : `Cofnięto. Nowa rewizja ${result.value.revision}.`,
      );
      publishDocument(document);
    },
    [publishDocument, publishStacks, store],
  );

  const redo = React.useCallback(() => {
    const before = store.getRevision();
    const result = store.redo({ expected_revision: before });
    if (!result.ok) {
      const message = commandConflictMessage(result.error) ?? result.error.message;
      if (result.error.code === "NOTHING_TO_REDO") {
        redoTargets.current = [];
        publishStacks();
      }
      if (isBlockingCommandCode(result.error.code)) {
        setConflict(message);
        setNotice(null);
      } else {
        setNotice(message);
      }
      return;
    }
    const document = store.getDocument();
    setHistory((current) =>
      appendHistory(current, {
        revision: result.value.revision,
        kind: "redo",
        label: "Ponowienie",
        name: null,
        nodeCount: countNodes(document),
      }),
    );
    setConflict(null);
    setNotice(`Ponowiono. Nowa rewizja ${result.value.revision}.`);
    publishDocument(document);
  }, [publishDocument, publishStacks, store]);

  const apply = React.useCallback(
    (batch: CanvasBatch): CommandResult<ApplyResult> => {
      const result = applyCanvasCommand(store, batch);
      if (!result.ok) {
        const message = commandConflictMessage(result.error);
        if (message && isBlockingCommandCode(result.error.code)) {
          setConflict(message);
          setNotice(null);
        }
        return result;
      }
      const document = store.getDocument();
      setHistory((current) =>
        appendHistory(current, {
          revision: result.value.revision,
          kind: "edit",
          label: labelForOperations(batch.operations),
          name: null,
          nodeCount: countNodes(document),
        }),
      );
      setConflict(null);
      setNotice(null);
      publishDocument(document, {
        baseRevision: batch.expected_revision,
        operations: structuredClone(batch.operations),
        idempotencyKey: batch.idempotency_key ?? null,
        updatedAt: document.manifest.updated_at,
      });
      return result;
    },
    [publishDocument, store],
  );

  const save = React.useCallback(() => {
    const state = session.getState();
    if (!state?.dirty) {
      setNotice("Nie ma niezapisanych zmian.");
      return;
    }
    if (state.status === "saving") {
      setNotice("Trwa zapisywanie.");
      return;
    }
    void session.save();
  }, [session]);

  const notify = React.useCallback((message: string) => {
    setNotice(message);
  }, []);

  const nameCheckpoint = React.useCallback(
    (rawName: string): string | null => {
      const revision = store.getRevision();
      const result = nameRevision(historyRef.current, revision, rawName);
      if (!result.ok) return result.message;
      const pointResult = upsertNamedPoint(namedPointsRef.current, {
        name: result.name,
        document: store.getDocument(),
        revision,
        createdAt: new Date().toISOString(),
      });
      if (!pointResult.ok) return pointResult.message;
      historyRef.current = result.log;
      namedPointsRef.current = pointResult.points;
      setHistory(result.log);
      setNamedPoints(pointResult.points);
      setConflict(null);
      setNotice(`Nazwano punkt „${result.name}” przy rewizji ${revision}.`);
      persist(store.getDocument(), pointResult.points, true);
      return null;
    },
    [persist, store],
  );

  const copyNamedPoint = React.useCallback(
    async (pointId: string): Promise<CopyNamedPointOutcome> => {
      const state = session.getState();
      if (state?.status === "conflict") {
        const message = storageStatusText(state).text;
        setConflict(message);
        setNotice(null);
        return { ok: false, message };
      }
      const result = await session.copyNamedPointToNewProject(pointId);
      if (!result.ok) {
        const message = commandConflictMessage(result.error) ?? result.error.message;
        if (isBlockingCommandCode(result.error.code)) {
          setConflict(message);
          setNotice(null);
        } else {
          setNotice(message);
        }
        return { ok: false, message };
      }
      const pageId = result.value.project.document.manifest.pages[0]?.id.value;
      if (!pageId) {
        return { ok: false, message: "Kopia projektu nie zawiera żadnej strony." };
      }
      setConflict(null);
      setNotice(
        `Utworzono kopię projektu „${result.value.project.title}” z punktu „${result.value.pointName}”.`,
      );
      return {
        ok: true,
        projectId: result.value.project.projectId,
        pageId,
        title: result.value.project.title,
        copiedAssetHashes: result.value.copiedAssetHashes,
      };
    },
    [session],
  );

  const restore = React.useCallback(
    (entryId: string) => {
      const state = session.getState();
      if (state?.status === "conflict") {
        setConflict(storageStatusText(state).text);
        setNotice(null);
        return;
      }
      const selected = historyRef.current.find((entry) => entry.id === entryId) ?? null;
      const plan = planRestore({
        currentRevision: store.getRevision(),
        selected,
        availableRevisions: [...undoTargets.current, ...redoTargets.current],
      });
      if (!plan.ok) {
        setConflict(plan.message);
        setNotice(null);
        return;
      }
      const before = store.getRevision();
      const result = store.restore({
        expected_revision: before,
        target_revision: plan.targetRevision,
      });
      if (!result.ok) {
        const unavailable =
          "Ten punkt nie należy do dostępnej historii cofania i ponawiania.";
        const message =
          result.error.code === "NOTHING_TO_UNDO"
            ? unavailable
            : commandConflictMessage(result.error) ?? result.error.message;
        if (isBlockingCommandCode(result.error.code)) {
          setConflict(message);
          setNotice(null);
        } else {
          setNotice(message);
          setConflict(null);
        }
        return;
      }
      const document = store.getDocument();
      setHistory((current) =>
        appendHistory(current, {
          revision: result.value.revision,
          kind: "restore",
          label: `Przywrócenie rewizji ${plan.targetRevision}`,
          name: null,
          nodeCount: countNodes(document),
        }),
      );
      setConflict(null);
      setNotice(`Przywrócono rewizję ${plan.targetRevision} jako nową rewizję ${result.value.revision}.`);
      publishDocument(document);
    },
    [publishDocument, session, store],
  );

  return {
    storage,
    revision,
    canUndo: stacks.undo > 0,
    canRedo: stacks.redo > 0,
    undoTarget: stacks.undoTarget,
    historyUnavailable,
    history,
    namedPoints,
    conflict,
    notice,
    apply,
    undo,
    redo,
    save,
    notify,
    nameCheckpoint,
    copyNamedPoint,
    restore,
    compareRevision,
  };
}
