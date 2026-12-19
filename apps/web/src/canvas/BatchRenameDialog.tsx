import * as React from "react";
import type { ApplyResult, CommandResult, Document, PreviewResult } from "@layouthero/core";
import { EditorDialog } from "../editor/EditorDialog.tsx";
import { planRename, renameLayersCommand, type RenameScope } from "./rename.ts";
import { describeSelectionBlock } from "./selection.ts";
import type { CanvasBatch } from "./types.ts";

export interface BatchRenameDialogProps {
  open: boolean;
  document: Document;
  pageId: string;
  selection: readonly string[];
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onClose: () => void;
  onStatus?: (message: string) => void;
}

export const BatchRenameDialog: React.FC<BatchRenameDialogProps> = ({
  open,
  document,
  pageId,
  selection,
  onCommand,
  onPreview,
  onClose,
  onStatus,
}) => {
  const baseId = React.useId();
  const [pattern, setPattern] = React.useState("Card-{n}");
  const [startIndexText, setStartIndexText] = React.useState("1");
  const [paddingText, setPaddingText] = React.useState("2");
  const [scope, setScope] = React.useState<RenameScope>("selection");
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setStatus("");
    setScope(selection.length > 0 ? "selection" : "page");
  }, [open, selection]);

  const startIndex = Number(startIndexText);
  const padding = Number(paddingText);
  const options = { pattern, startIndex, padding };
  const plan = React.useMemo(
    () =>
      planRename({
        document,
        pageId,
        scope,
        selection,
        options,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [document, pageId, scope, selection, pattern, startIndexText, paddingText],
  );
  const page = document.manifest.pages.find((item) => item.id.value === pageId) ?? null;

  const apply = () => {
    const built = renameLayersCommand({
      document,
      pageId,
      scope,
      selection,
      options,
    });
    if (!built.ok) {
      setError(built.message);
      setStatus(built.message);
      onStatus?.(built.message);
      return;
    }
    if (onPreview) {
      const preview = onPreview(built.batch);
      if (!preview.ok) {
        setError(preview.error.message);
        return;
      }
    }
    const result = onCommand(built.batch);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    const message = `Renamed ${built.changedCount} layer(s) at revision ${result.value.revision}.`;
    setError(null);
    setStatus(message);
    onStatus?.(message);
    onClose();
  };

  return (
    <EditorDialog open={open} title="Batch rename" onClose={onClose}>
      <div className="lh-command-palette">
        <h2>Batch rename</h2>
        <label htmlFor={`${baseId}-pattern`}>
          Pattern (<code>{"{n}"}</code> index, <code>{"{name}"}</code> current name)
          <input
            id={`${baseId}-pattern`}
            data-autofocus
            value={pattern}
            onChange={(event) => setPattern(event.target.value)}
          />
        </label>
        <label htmlFor={`${baseId}-start`}>
          Start index
          <input
            id={`${baseId}-start`}
            type="number"
            min={0}
            step={1}
            value={startIndexText}
            onChange={(event) => setStartIndexText(event.target.value)}
          />
        </label>
        <label htmlFor={`${baseId}-padding`}>
          Zero padding
          <input
            id={`${baseId}-padding`}
            type="number"
            min={0}
            max={12}
            step={1}
            value={paddingText}
            onChange={(event) => setPaddingText(event.target.value)}
          />
        </label>
        <label htmlFor={`${baseId}-scope`}>
          Scope
          <select
            id={`${baseId}-scope`}
            value={scope}
            onChange={(event) => setScope(event.target.value as RenameScope)}
          >
            <option value="selection">Selection</option>
            <option value="page">Page in tree order</option>
          </select>
        </label>
        {plan.ok ? (
          <>
            <p role="status">
              Preview: {plan.changedCount} name(s) change, {plan.blockedCount} blocked.
            </p>
            <ul className="lh-command-list" aria-label="Name preview">
              {plan.entries.map((entry) => (
                <li key={entry.id}>
                  {entry.after === null
                    ? `${entry.before} → blocked (${entry.blockedReason ? (page ? describeSelectionBlock(page, entry.id, entry.blockedReason) : entry.blockedReason) : "blocked"})`
                    : `${entry.before} → ${entry.after}`}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p role="status">{plan.message}</p>
        )}
        {error ? <p role="alert">{error}</p> : null}
        {status && !error ? <p role="status">{status}</p> : null}
        <div className="lh-project-actions">
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            disabled={!plan.ok || plan.changedCount === 0}
            onClick={apply}
          >
            Apply rename
          </button>
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </EditorDialog>
  );
};
