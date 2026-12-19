import * as React from "react";
import type { ApplyResult, CommandResult, Document, PreviewResult } from "@layouthero/core";
import { EditorDialog } from "../editor/EditorDialog.tsx";
import {
  findReplaceCommand,
  planFindReplace,
  type FindField,
  type FindScope,
} from "./findReplace.ts";
import type { CanvasBatch } from "./types.ts";

export interface FindReplaceDialogProps {
  open: boolean;
  document: Document;
  pageId: string;
  selection: readonly string[];
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onClose: () => void;
  onStatus?: (message: string) => void;
}

export const FindReplaceDialog: React.FC<FindReplaceDialogProps> = ({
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
  const [query, setQuery] = React.useState("");
  const [replacement, setReplacement] = React.useState("");
  const [scope, setScope] = React.useState<FindScope>("page");
  const [includeNames, setIncludeNames] = React.useState(true);
  const [includeText, setIncludeText] = React.useState(true);
  const [caseSensitive, setCaseSensitive] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setStatus("");
  }, [open]);

  const fields: FindField[] = [];
  if (includeNames) fields.push("name");
  if (includeText) fields.push("text");

  const plan = React.useMemo(
    () =>
      planFindReplace({
        document,
        pageId,
        query,
        replacement,
        scope,
        selection,
        fields,
        caseSensitive,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [document, pageId, query, replacement, scope, selection, includeNames, includeText, caseSensitive],
  );

  const apply = () => {
    const built = findReplaceCommand({
      document,
      pageId,
      query,
      replacement,
      scope,
      selection,
      fields,
      caseSensitive,
      expectedRevision: plan.revision,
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
    const message = built.recalculated
      ? `Recalculated hits for revision ${built.plan.revision}. Replaced ${built.replacedCount} match(es) at revision ${result.value.revision}.`
      : `Replaced ${built.replacedCount} match(es) at revision ${result.value.revision}.`;
    setError(null);
    setStatus(message);
    onStatus?.(message);
    onClose();
  };

  return (
    <EditorDialog open={open} title="Find and replace" onClose={onClose}>
      <div className="lh-command-palette">
        <h2>Find and replace</h2>
        <label htmlFor={`${baseId}-query`}>
          Search
          <input
            id={`${baseId}-query`}
            data-autofocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label htmlFor={`${baseId}-replacement`}>
          Replace with
          <input
            id={`${baseId}-replacement`}
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
          />
        </label>
        <label htmlFor={`${baseId}-scope`}>
          Scope
          <select
            id={`${baseId}-scope`}
            value={scope}
            onChange={(event) => setScope(event.target.value as FindScope)}
          >
            <option value="page">Page</option>
            <option value="selection">Selection</option>
            <option value="project">Project</option>
          </select>
        </label>
        <div className="lh-project-actions">
          <label>
            <input
              type="checkbox"
              checked={includeNames}
              onChange={(event) => setIncludeNames(event.target.checked)}
            />
            Layer names
          </label>
          <label>
            <input
              type="checkbox"
              checked={includeText}
              onChange={(event) => setIncludeText(event.target.checked)}
            />
            Text content
          </label>
          <label>
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(event) => setCaseSensitive(event.target.checked)}
            />
            Match case
          </label>
        </div>
        <p role="status">
          Matches: {plan.totalOccurrences}; replaceable: {plan.replaceableOccurrences}; blocked:{" "}
          {plan.blockedOccurrences}
        </p>
        {plan.matches.length > 0 ? (
          <ul className="lh-command-list" aria-label="Replaceable matches">
            {plan.matches.map((match) => (
              <li key={`${match.pageId}-${match.nodeId}-${match.field}`}>
                {match.nodeName} ({match.field === "name" ? "layer name" : "text"}): {match.occurrences} →{" "}
                {match.after}
              </li>
            ))}
          </ul>
        ) : null}
        {plan.blocked.length > 0 ? (
          <ul className="lh-command-list" aria-label="Blocked matches">
            {plan.blocked.map((match) => (
              <li key={`${match.pageId}-${match.nodeId}-${match.field}`}>
                {match.nodeName} ({match.field === "name" ? "layer name" : "text"}):{" "}
                {match.occurrences} blocked ({match.reason})
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        {status && !error ? <p role="status">{status}</p> : null}
        <div className="lh-project-actions">
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            disabled={query.length === 0 || plan.replaceableOccurrences === 0}
            onClick={apply}
          >
            Replace all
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
