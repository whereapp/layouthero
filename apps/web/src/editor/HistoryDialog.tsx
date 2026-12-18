import * as React from "react";
import { countNodes } from "./history.ts";
import type { EditorSession } from "./useEditorSession.ts";
import { EditorDialog } from "./EditorDialog.tsx";

export interface HistoryDialogProps {
  open: boolean;
  editor: EditorSession;
  onClose: () => void;
  onOpenCopyProject?: (projectId: string, pageId: string) => void;
}

export const HistoryDialog: React.FC<HistoryDialogProps> = ({
  open,
  editor,
  onClose,
  onOpenCopyProject,
}) => {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [copyPointId, setCopyPointId] = React.useState("");
  const [copyError, setCopyError] = React.useState<string | null>(null);
  const [copying, setCopying] = React.useState(false);
  const selected = editor.history.find((entry) => entry.id === selectedId) ?? null;
  const comparison = selected ? editor.compareRevision(selected.revision) : null;
  const copyTargetId = editor.namedPoints.some((point) => point.id === copyPointId)
    ? copyPointId
    : editor.namedPoints[0]?.id ?? "";

  React.useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setName("");
      setNameError(null);
      setCopyPointId("");
      setCopyError(null);
      setCopying(false);
    }
  }, [open]);

  const submitName = () => {
    const message = editor.nameCheckpoint(name);
    setNameError(message);
    if (!message) setName("");
  };

  const copySelectedPoint = async () => {
    if (!copyTargetId || copying) return;
    setCopying(true);
    setCopyError(null);
    const result = await editor.copyNamedPoint(copyTargetId);
    setCopying(false);
    if (!result.ok) {
      setCopyError(result.message);
      return;
    }
    onClose();
    onOpenCopyProject?.(result.projectId, result.pageId);
  };

  return (
    <EditorDialog open={open} title="Historia" onClose={onClose}>
      <div className="lh-history-dialog">
        <h2>Historia</h2>
        {editor.conflict ? <p role="alert">{editor.conflict}</p> : null}
        {editor.notice ? <p role="status">{editor.notice}</p> : null}
        {editor.historyUnavailable ? (
          <p role="status">
            Historia sprzed ponownego otwarcia jest niedostępna. Zostaje bieżąca rewizja.
          </p>
        ) : editor.canUndo || editor.canRedo ? null : (
          <p>Stos cofania jest pusty. Przywracanie pojawi się po zmianie dokumentu.</p>
        )}
        <p>
          {editor.undoTarget === null
            ? "Bezpośredni cel cofania: brak."
            : `Bezpośredni cel cofania: rewizja ${editor.undoTarget}.`}
        </p>
        <ul className="lh-command-list" aria-label="Rewizje">
          {editor.history.map((entry) => {
            const title = entry.name ? `${entry.name} — ${entry.label}` : entry.label;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className="lh-button lh-button--ghost lh-button--compact lh-history-entry"
                  aria-pressed={entry.id === selectedId}
                  onClick={() => setSelectedId(entry.id)}
                >
                  Rewizja {entry.revision}: {title} ({entry.nodeCount} węzłów)
                </button>
              </li>
            );
          })}
        </ul>
        <p role="status" aria-label="Porównanie rewizji">
          {selected
            ? comparison
              ? comparison.summary
              : `Podgląd niedostępny: migawka rewizji ${selected.revision} nie jest już w historii.`
            : "Wybierz rewizję, aby porównać ją z bieżącą."}
        </p>
        <label>
          Nazwa punktu
          <input
            data-autofocus
            aria-label="Nazwa punktu"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                submitName();
              }
            }}
          />
        </label>
        {nameError ? <p role="alert">{nameError}</p> : null}
        <div className="lh-project-actions">
          <button type="button" className="lh-button lh-button--ghost lh-button--compact" onClick={submitName}>
            Nazwij bieżący punkt
          </button>
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            onClick={() => editor.restore(selectedId ?? "")}
          >
            Przywróć zaznaczony punkt
          </button>
          <button type="button" className="lh-button lh-button--ghost lh-button--compact" onClick={onClose}>
            Zamknij historię
          </button>
        </div>
        <section aria-label="Nazwane punkty">
          <h3>Nazwane punkty</h3>
          {editor.namedPoints.length === 0 ? (
            <p>Brak nazwanych punktów. Nazwij bieżący punkt, aby zapisać jego kopię.</p>
          ) : (
            <>
              <label>
                Nazwany punkt
                <select
                  aria-label="Nazwany punkt"
                  value={copyTargetId}
                  onChange={(event) => {
                    setCopyPointId(event.target.value);
                    setCopyError(null);
                  }}
                >
                  {editor.namedPoints.map((point) => (
                    <option key={point.id} value={point.id}>
                      {point.name} — rewizja {point.revision} ({countNodes(point.document)} węzłów)
                    </option>
                  ))}
                </select>
              </label>
              <div className="lh-project-actions">
                <button
                  type="button"
                  className="lh-button lh-button--ghost lh-button--compact"
                  disabled={copying}
                  onClick={() => void copySelectedPoint()}
                >
                  Otwórz jako kopię projektu
                </button>
              </div>
            </>
          )}
          {copyError ? <p role="alert">{copyError}</p> : null}
        </section>
      </div>
    </EditorDialog>
  );
};
