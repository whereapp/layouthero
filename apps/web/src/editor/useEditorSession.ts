import * as React from "react";
import type { ApplyResult, CommandResult, Document, DocumentStore } from "@layouthero/core";
import { applyCanvasCommand } from "../canvas/connectCanvas.ts";
import type { CanvasBatch } from "../canvas/types.ts";
import type { ProjectSessionState, ProjectStorageSession } from "../storage/index.ts";
import {
  appendHistory,
  countNodes,
  labelForOperations,
  nameRevision,
  openHistory,
  planRestore,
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
  conflict: string | null;
  notice: string | null;
  apply: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  undo: (undoRef?: number, mode?: "undo" | "restore") => void;
  redo: () => void;
  save: () => void;
  notify: (message: string) => void;
  nameCheckpoint: (name: string) => string | null;
  restore: (entryId: string) => void;
}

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
  const [history, setHistory] = React.useState<SessionHistoryEntry[]>(() => openHistory(store.getDocument()));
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

  React.useEffect(() => session.subscribe(setStorage), [session]);

  const publishStacks = React.useCallback(() => {
    setStacks({
      undo: undoTargets.current.length,
      redo: redoTargets.current.length,
      undoTarget: undoTargets.current.at(-1) ?? null,
    });
  }, []);

  const persist = React.useCallback(
    (document: Document) => {
      session.markDirty(document, store.exportHistory());
      void session.save();
    },
    [session, store],
  );

  const publishDocument = React.useCallback(
    (document: Document) => {
      setDocument(document);
      setRevision(document.manifest.revision);
      persist(document);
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
      undoTargets.current.pop();
      redoTargets.current.push(before);
      publishStacks();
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
    redoTargets.current.pop();
    undoTargets.current.push(before);
    publishStacks();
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
      if (typeof result.value.undo_ref === "number") {
        undoTargets.current.push(result.value.undo_ref);
      }
      redoTargets.current = [];
      publishStacks();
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
      publishDocument(document);
      return result;
    },
    [publishDocument, publishStacks, store],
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
      const result = nameRevision(historyRef.current, store.getRevision(), rawName);
      if (!result.ok) return result.message;
      setHistory(result.log);
      setNotice(`Nazwano punkt „${result.name}” przy rewizji ${store.getRevision()}.`);
      return null;
    },
    [store],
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
          "Ten punkt nie jest w dostępnej historii sesji. Po ponownym otwarciu zostaje tylko bieżąca rewizja.";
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
      undoTargets.current.push(before);
      redoTargets.current = [];
      publishStacks();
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
    [publishDocument, publishStacks, session, store],
  );

  return {
    storage,
    revision,
    canUndo: stacks.undo > 0,
    canRedo: stacks.redo > 0,
    undoTarget: stacks.undoTarget,
    historyUnavailable,
    history,
    conflict,
    notice,
    apply,
    undo,
    redo,
    save,
    notify,
    nameCheckpoint,
    restore,
  };
}
