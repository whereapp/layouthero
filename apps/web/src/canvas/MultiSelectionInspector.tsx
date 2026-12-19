import * as React from "react";
import type {
  ApplyResult,
  CommandResult,
  Document,
  Node,
  Page,
  PreviewResult,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";
import {
  geometryFieldBlockReason,
  MULTI_GEOMETRY_FIELDS,
  supportsInspectorGeometry,
  updateNodesGeometryCommand,
  type MultiGeometryField,
} from "./nodeCommand.ts";
import { describeSelectionBlock, selectionBlock, type SelectBlockReason } from "./selection.ts";

export interface MultiSelectionInspectorProps {
  document: Document;
  pageId: string;
  selection: readonly string[];
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onStatus?: (message: string) => void;
}

interface MultiSelectionStatus {
  text: string;
  isError: boolean;
}

interface MultiSelectionState {
  nodes: Node[];
  missingId: string | null;
  blocked: { id: string; reason: SelectBlockReason; text: string } | null;
}

const FIELD_LABELS: Record<MultiGeometryField, string> = {
  x: "X",
  y: "Y",
  width: "Szerokość",
  height: "Wysokość",
};

function resolveSelection(page: Page | undefined, ids: readonly string[]): MultiSelectionState {
  if (!page) {
    return {
      nodes: [],
      missingId: ids[0] ?? null,
      blocked: null,
    };
  }
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const nodes: Node[] = [];
  for (const id of ids) {
    const node = byId.get(id);
    if (!node) return { nodes: [], missingId: id, blocked: null };
    nodes.push(node);
  }
  for (const id of ids) {
    const block = selectionBlock(page, id);
    if (!block.ok) {
      return {
        nodes,
        missingId: null,
        blocked: {
          id,
          reason: block.reason,
          text: describeSelectionBlock(page, id, block.reason),
        },
      };
    }
  }
  return { nodes, missingId: null, blocked: null };
}

export const MultiSelectionInspector: React.FC<MultiSelectionInspectorProps> = ({
  document,
  pageId,
  selection,
  onCommand,
  onPreview,
  onStatus,
}) => {
  const idPrefix = React.useId();
  const page = document.manifest.pages.find((item) => item.id.value === pageId);
  const uniqueIds = React.useMemo(() => [...new Set(selection)], [selection]);
  const selectionKey = `${pageId}|${uniqueIds.join("|")}`;
  const [drafts, setDrafts] = React.useState<Partial<Record<MultiGeometryField, string>>>({});
  const [status, setStatus] = React.useState<MultiSelectionStatus | null>(null);
  const [errorField, setErrorField] = React.useState<MultiGeometryField | null>(null);

  React.useEffect(() => {
    setDrafts({});
    setStatus(null);
    setErrorField(null);
  }, [selectionKey]);

  const { nodes, missingId, blocked } = React.useMemo(
    () => resolveSelection(page, uniqueIds),
    [page, uniqueIds],
  );
  const supportsGeometry =
    Boolean(page) &&
    !missingId &&
    nodes.length > 1 &&
    nodes.every((node) => supportsInspectorGeometry(node.kind));

  const fieldState = (field: MultiGeometryField) => {
    const values = nodes.map((node) => node.geometry[field]);
    const mixed = values.length > 1 && values.some((value) => value !== values[0]);
    const common = !mixed && values.length > 0 ? values[0]! : null;
    const draft = drafts[field];
    const displayValue = draft !== undefined ? draft : common !== null ? String(common) : "";
    const layoutReason =
      supportsGeometry && page && !missingId && !blocked
        ? (nodes
            .map((node) => geometryFieldBlockReason(page, node, field))
            .find((reason): reason is string => reason !== null) ?? null)
        : null;
    const disabled = !supportsGeometry || Boolean(missingId || blocked) || layoutReason !== null;
    return { mixed, displayValue, layoutReason, disabled };
  };
  const fieldStates = {
    x: fieldState("x"),
    y: fieldState("y"),
    width: fieldState("width"),
    height: fieldState("height"),
  };

  const reportError = (message: string, field: MultiGeometryField | null = null) => {
    setStatus({ text: message, isError: true });
    setErrorField(field);
    onStatus?.(message);
  };
  const reportInfo = (message: string) => {
    setStatus({ text: message, isError: false });
    setErrorField(null);
    onStatus?.(message);
  };
  const clearDraft = (field: MultiGeometryField) => {
    setDrafts((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const commitField = (field: MultiGeometryField, raw: string) => {
    if (fieldStates[field].disabled || !page) return;
    const trimmed = raw.trim();
    const parsed = trimmed.length === 0 ? Number.NaN : Number(trimmed);
    if (!Number.isFinite(parsed)) {
      reportError("Wartość geometrii musi być liczbą.", field);
      return;
    }
    const built = updateNodesGeometryCommand({
      document,
      pageId,
      ids: uniqueIds,
      field,
      value: parsed,
    });
    if (!built.ok) {
      reportError(built.message, field);
      return;
    }
    if (built.batch.operations.length === 0) {
      clearDraft(field);
      setErrorField(null);
      setStatus(null);
      return;
    }
    if (onPreview) {
      const previewed = onPreview(built.batch);
      if (!previewed.ok) {
        reportError(previewed.error.message, field);
        return;
      }
    }
    const applied = onCommand(built.batch);
    if (!applied.ok) {
      reportError(applied.error.message, field);
      return;
    }
    clearDraft(field);
    reportInfo(
      `Zmieniono ${FIELD_LABELS[field]} dla ${built.batch.operations.length} warstw.`,
    );
  };

  const hasLayoutConstraint = supportsGeometry
    ? MULTI_GEOMETRY_FIELDS.some((field) => fieldStates[field].layoutReason !== null)
    : false;
  const statusId = `${idPrefix}-multi-status`;

  return (
    <div
      className="lh-inspector lh-inspector--multi"
      data-selection-ids={selection.join(" ")}
    >
      <p className="lh-inspector-selection">{selection.length} warstw zaznaczonych.</p>
      {missingId ? (
        <p className="lh-inspector-hint" data-selection-missing="true">
          Zaznaczona warstwa nie istnieje na tej stronie.
        </p>
      ) : null}
      {blocked ? (
        <p className="lh-inspector-hint" data-selection-block={blocked.reason}>
          Edycja niedostępna: {blocked.text}
        </p>
      ) : null}
      {!missingId && !blocked && !supportsGeometry ? (
        <p className="lh-inspector-hint">Brak wspólnych pól geometrii dla zaznaczonych typów warstw.</p>
      ) : null}
      {supportsGeometry ? (
        <div className="lh-inspector-field" data-multi-geometry="true">
          <span className="lh-inspector-group-label">Współrzędne i rozmiar</span>
          <div className="lh-inspector-grid">
            {MULTI_GEOMETRY_FIELDS.map((field) => {
            const label = FIELD_LABELS[field];
            const state = fieldStates[field];
            const inputId = `${idPrefix}-${field}`;
            const describedBy = [
              state.mixed ? `${idPrefix}-${field}-mixed` : null,
              state.layoutReason ? `${idPrefix}-${field}-layout` : null,
              status?.isError && errorField === field ? statusId : null,
            ]
              .filter((part): part is string => part !== null)
              .join(" ");
            return (
              <div className="lh-inspector-field" key={field}>
                <label htmlFor={inputId}>{label}</label>
                <input
                  id={inputId}
                  className="lh-inspector-input"
                  data-geometry-field={field}
                  data-mixed={state.mixed ? "true" : "false"}
                  type="text"
                  inputMode="decimal"
                  value={state.displayValue}
                  placeholder={state.mixed ? "Różne" : undefined}
                  readOnly={state.disabled}
                  disabled={state.disabled}
                  aria-disabled={state.disabled || undefined}
                  aria-invalid={status?.isError && errorField === field ? true : undefined}
                  aria-describedby={describedBy.length > 0 ? describedBy : undefined}
                  title={
                    state.mixed
                      ? "Różne wartości"
                      : state.layoutReason ?? undefined
                  }
                  onChange={(event) => {
                    if (state.disabled) return;
                    const raw = event.currentTarget.value;
                    setDrafts((previous) => ({ ...previous, [field]: raw }));
                    commitField(field, raw);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      event.stopPropagation();
                      clearDraft(field);
                      setErrorField(null);
                      setStatus(null);
                    }
                  }}
                />
                {state.mixed ? (
                  <span id={`${idPrefix}-${field}-mixed`} className="lh-sr-only">
                    Różne wartości
                  </span>
                ) : null}
                {state.layoutReason ? (
                  <span id={`${idPrefix}-${field}-layout`} className="lh-sr-only">
                    {state.layoutReason}
                  </span>
                ) : null}
              </div>
              );
            })}
          </div>
          {hasLayoutConstraint ? (
            <p className="lh-inspector-hint" data-layout-constraint="true">
              Auto layout rodzica kontroluje część pól geometrii.
            </p>
          ) : null}
        </div>
      ) : null}
      {status ? (
        <p
          id={statusId}
          className={
            status.isError ? "lh-inspector-status lh-inspector-status--error" : "lh-inspector-status"
          }
          role={status.isError ? "alert" : "status"}
        >
          {status.text}
        </p>
      ) : null}
    </div>
  );
};
