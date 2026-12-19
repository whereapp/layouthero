import * as React from "react";
import {
  MAX_COORDINATE,
  MAX_GRID_COLUMNS,
  PINNED_FONT_ID,
  analyzeNodeLayoutDiagnostics,
  computeColumnGridMetrics,
  effectiveArtworkTheme,
  parseId,
  resolveNodeLayout,
  resolveNodePaint,
  resolveNodeRadius,
  resolveNodeTypography,
  resolveToken,
  type Alignment,
  type ApplyResult,
  type BaselineGrid,
  type CommandResult,
  type Document,
  type FrameLayoutGrid,
  type Geometry,
  type Layout,
  type Padding,
  type Paint,
  type PreviewResult,
  type SizeMode,
  type TextBody,
  type TokenBindingProperty,
} from "@layouthero/core";
import type { CanvasBatch, SceneBox } from "./types.ts";
import { DEFAULT_TEXT_FONT_SIZE } from "./frameCommand.ts";
import {
  deleteNodeCommand,
  moveNodeOrderCommand,
  setLayoutCommand,
  setStyleCommand,
  updateNodeCommand,
  type NodeCommandResult,
} from "./nodeCommand.ts";
import { bindNodeTokenCommand } from "./tokenCommand.ts";
import { ComponentInstanceInspector } from "./ComponentInstanceInspector.tsx";
import { MultiSelectionInspector } from "./MultiSelectionInspector.tsx";
import { selectionBlock } from "./selection.ts";
import { nextLayoutGridId, validateLayoutGridForFrame } from "./layoutGrid.ts";
import {
  computeFrameBaselinePositions,
  evaluateBaselineFontStatus,
  validateBaselineGridForFrame,
} from "./baselineGrid.ts";

export interface InspectorPanelProps {
  document: Document;
  pageId: string;
  selection: readonly string[];
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onSelectionChange: (ids: string[]) => void;
  onStatus?: (message: string) => void;
  projectedNodes?: readonly SceneBox[] | null;
}

interface InspectorStatus {
  text: string;
  isError: boolean;
}

function toHex(paint: Paint): string | null {
  if (paint.kind !== "solid") return null;
  return (
    "#" +
    [paint.r, paint.g, paint.b]
      .map((value) => value.toString(16).padStart(2, "0"))
      .join("")
  );
}

function fromHex(hex: string): Paint | null {
  const match = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex.trim());
  if (!match) return null;
  return {
    kind: "solid",
    r: parseInt(match[1]!, 16),
    g: parseInt(match[2]!, 16),
    b: parseInt(match[3]!, 16),
    a: 255,
  };
}

function isImeComposingEvent(
  event: React.KeyboardEvent<HTMLElement>,
  composingRef: React.RefObject<boolean>,
): boolean {
  return composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  document,
  pageId,
  selection,
  onCommand,
  onPreview,
  onSelectionChange,
  onStatus,
  projectedNodes,
}) => {
  const page = document.manifest.pages.find((item) => item.id.value === pageId) ?? null;
  const idPrefix = React.useId();
  const [nodeId, setNodeId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setNodeId(selection.length === 1 ? selection[0] : null);
  }, [selection]);

  const [status, setStatus] = React.useState<InspectorStatus | null>(null);
  const reportError = React.useCallback(
    (message: string) => {
      setStatus({ text: message, isError: true });
      onStatus?.(message);
    },
    [onStatus],
  );
  const reportInfo = React.useCallback(
    (message: string) => {
      setStatus({ text: message, isError: false });
      onStatus?.(message);
    },
    [onStatus],
  );

  const node = nodeId && page ? page.nodes.find((item) => item.id.value === nodeId) ?? null : null;
  const block = node && nodeId && page ? selectionBlock(page, nodeId) : null;
  const editable = Boolean(block?.ok);
  const isShapely = node
    ? node.kind === "frame" || node.kind === "rect" || node.kind === "ellipse" || node.kind === "text"
    : false;
  const isText = node?.kind === "text";

  const committedName = node?.name ?? "";
  const committedCharacters = isText ? (node.text?.characters ?? "") : "";
  const committedFontSize = isText ? (node.text?.font_size ?? DEFAULT_TEXT_FONT_SIZE) : DEFAULT_TEXT_FONT_SIZE;
  const committedFontId =
    isText && node.text?.font_id && node.text.font_id.length > 0 ? node.text.font_id : PINNED_FONT_ID;

  const [draftName, setDraftName] = React.useState(committedName);
  const nameComposingRef = React.useRef(false);
  const lastCommittedNameRef = React.useRef(committedName);

  const [draftText, setDraftText] = React.useState(committedCharacters);
  const [textComposing, setTextComposing] = React.useState(false);
  const textComposingRef = React.useRef(false);
  const lastCommittedTextRef = React.useRef(committedCharacters);

  const [draftFontSize, setDraftFontSize] = React.useState(String(committedFontSize));
  const lastCommittedFontSizeRef = React.useRef(committedFontSize);

  const [gridDraft, setGridDraft] = React.useState<{
    count: string;
    margin: string;
    gutter: string;
    error: string | null;
  }>({ count: "12", margin: "60", gutter: "12", error: null });

  const [baselineDraft, setBaselineDraft] = React.useState<{
    offset: string;
    step: string;
    visible: boolean;
    tokenId: string;
    error: string | null;
  }>({
    offset: String(node?.baseline_grid?.offset ?? 4),
    step: String(node?.baseline_grid?.step ?? 8),
    visible: node?.baseline_grid?.visible ?? true,
    tokenId: node?.baseline_grid?.typography_token_id?.value ?? "",
    error: null,
  });

  React.useEffect(() => {
    setGridDraft((prev) => ({ ...prev, error: null }));
  }, [nodeId, node?.geometry.width]);

  React.useEffect(() => {
    setBaselineDraft({
      offset: String(node?.baseline_grid?.offset ?? 4),
      step: String(node?.baseline_grid?.step ?? 8),
      visible: node?.baseline_grid?.visible ?? true,
      tokenId: node?.baseline_grid?.typography_token_id?.value ?? "",
      error: null,
    });
  }, [
    nodeId,
    node?.baseline_grid?.offset,
    node?.baseline_grid?.step,
    node?.baseline_grid?.visible,
    node?.baseline_grid?.typography_token_id?.value,
  ]);

  React.useEffect(() => {
    setStatus(null);
    nameComposingRef.current = false;
    textComposingRef.current = false;
    setTextComposing(false);
  }, [nodeId]);

  React.useEffect(() => {
    setDraftName(committedName);
    lastCommittedNameRef.current = committedName;
  }, [nodeId, committedName]);

  React.useEffect(() => {
    setDraftText(committedCharacters);
    lastCommittedTextRef.current = committedCharacters;
    textComposingRef.current = false;
    setTextComposing(false);
  }, [nodeId, committedCharacters]);

  React.useEffect(() => {
    setDraftFontSize(String(committedFontSize));
    lastCommittedFontSizeRef.current = committedFontSize;
  }, [nodeId, committedFontSize]);

  const parent = node
    ? node.parent_id === null
      ? null
      : page?.nodes.find((item) => item.id.value === node.parent_id!.value) ?? null
    : null;
  const container = parent ? parent.children : page ? page.ordered_root_ids : [];
  const currentIndex = nodeId ? container.findIndex((item) => item.value === nodeId) : -1;
  const lastIndex = container.length - 1;

  const apply = React.useCallback(
    (built: NodeCommandResult): boolean => {
      if (!built.ok) {
        reportError(built.message);
        return false;
      }
      if (built.batch.operations.length === 0) return true;
      if (onPreview) {
        const preview = onPreview(built.batch);
        if (!preview.ok) {
          reportError(preview.error.message);
          return false;
        }
      }
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        reportError(applied.error.message);
        return false;
      }
      setStatus(null);
      return true;
    },
    [onCommand, onPreview, reportError],
  );

  const commitName = React.useCallback(
    (nextName: string) => {
      if (!nodeId || !editable || nameComposingRef.current) return;
      if (nextName === lastCommittedNameRef.current) return;
      const ok = apply(updateNodeCommand({ document, pageId, id: nodeId, patch: { name: nextName } }));
      if (ok) {
        lastCommittedNameRef.current = nextName;
      }
    },
    [apply, document, editable, nodeId, pageId],
  );

  const buildTextBody = React.useCallback(
    (characters: string, fontSize: number, fontId = committedFontId): TextBody => ({
      ...(node?.text ?? {}),
      characters,
      font_size: fontSize,
      font_id: fontId,
    }),
    [committedFontId, node],
  );

  const commitTextCharacters = React.useCallback(
    (nextChars: string) => {
      if (!node || node.kind !== "text" || !nodeId || !editable) return;
      if (textComposingRef.current) return;
      if (nextChars === lastCommittedTextRef.current) return;
      const parsedSize = Number.parseFloat(draftFontSize);
      const sizeToUse =
        Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : lastCommittedFontSizeRef.current;
      const ok = apply(
        updateNodeCommand({
          document,
          pageId,
          id: nodeId,
          patch: { text: buildTextBody(nextChars, sizeToUse) },
        }),
      );
      if (ok) {
        lastCommittedTextRef.current = nextChars;
        lastCommittedFontSizeRef.current = sizeToUse;
      }
    },
    [apply, buildTextBody, document, draftFontSize, editable, node, nodeId, pageId],
  );

  const commitFontSize = React.useCallback(
    (rawValue: string) => {
      if (!node || node.kind !== "text" || !nodeId || !editable) return;
      const parsed = Number.parseFloat(rawValue);
      if (rawValue.trim() === "" || !Number.isFinite(parsed) || parsed <= 0) {
        reportError("Rozmiar tekstu musi być liczbą dodatnią.");
        return;
      }
      if (parsed === lastCommittedFontSizeRef.current) {
        setStatus(null);
        return;
      }
      const charsToUse = textComposingRef.current ? lastCommittedTextRef.current : draftText;
      const ok = apply(
        updateNodeCommand({
          document,
          pageId,
          id: nodeId,
          patch: { text: buildTextBody(charsToUse, parsed) },
        }),
      );
      if (ok) {
        lastCommittedFontSizeRef.current = parsed;
        if (!textComposingRef.current) {
          lastCommittedTextRef.current = charsToUse;
        }
      }
    },
    [apply, buildTextBody, document, draftText, editable, node, nodeId, pageId, reportError],
  );

  const setGeometryField = React.useCallback(
    (field: keyof Geometry, value: string) => {
      const parsed = Number.parseFloat(value);
      if (!Number.isFinite(parsed)) {
        reportError("Wartość geometrii musi być liczbą.");
        return;
      }
      apply(
        updateNodeCommand({
          document,
          pageId,
          id: nodeId!,
          patch: { geometry: { ...node!.geometry, [field]: parsed } },
        }),
      );
    },
    [apply, document, node, nodeId, pageId, reportError],
  );

  const commitLayout = React.useCallback(
    (nextLayout: Layout) => {
      if (!nodeId || !editable) return;
      apply(
        setLayoutCommand({
          document,
          pageId,
          id: nodeId,
          layout: nextLayout,
        }),
      );
    },
    [apply, document, editable, nodeId, pageId],
  );

  const setLayoutKind = React.useCallback(
    (kind: Layout["kind"]) => {
      if (!node) return;
      if (kind === "none") {
        commitLayout({ kind: "none" });
        return;
      }
      const baseGap = node.layout.kind === "none" ? 8 : node.layout.gap;
      const basePadding =
        node.layout.kind === "none"
          ? { top: 8, right: 8, bottom: 8, left: 8 }
          : { ...node.layout.padding };
      const baseAlign = node.layout.kind === "none" ? "start" : node.layout.align;
      const baseRowGap =
        node.layout.kind === "wrap" || node.layout.kind === "grid"
          ? node.layout.row_gap
          : baseGap;
      const baseColumns = node.layout.kind === "grid" ? node.layout.columns : 2;

      if (kind === "wrap") {
        commitLayout({
          kind: "wrap",
          gap: baseGap,
          row_gap: baseRowGap,
          padding: basePadding,
          align: baseAlign,
        });
        return;
      }
      if (kind === "grid") {
        commitLayout({
          kind: "grid",
          columns: baseColumns,
          gap: baseGap,
          row_gap: baseRowGap,
          padding: basePadding,
          align: baseAlign,
        });
        return;
      }
      commitLayout({
        kind,
        gap: baseGap,
        padding: basePadding,
        align: baseAlign,
      });
    },
    [commitLayout, node],
  );

  const setLayoutGap = React.useCallback(
    (rawValue: string) => {
      if (!node || node.layout.kind === "none") return;
      const parsed = Number.parseFloat(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_COORDINATE) {
        reportError("Odstęp (gap) musi być liczbą nieujemną.");
        return;
      }
      commitLayout({ ...node.layout, gap: parsed });
    },
    [commitLayout, node, reportError],
  );

  const setLayoutRowGap = React.useCallback(
    (rawValue: string) => {
      if (!node || (node.layout.kind !== "wrap" && node.layout.kind !== "grid")) return;
      const parsed = Number.parseFloat(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_COORDINATE) {
        reportError("Odstęp wierszy (row_gap) musi być liczbą nieujemną.");
        return;
      }
      commitLayout({ ...node.layout, row_gap: parsed });
    },
    [commitLayout, node, reportError],
  );

  const setLayoutColumns = React.useCallback(
    (rawValue: string) => {
      if (!node || node.layout.kind !== "grid") return;
      const parsed = Number(rawValue);
      if (
        !Number.isFinite(parsed) ||
        !Number.isInteger(parsed) ||
        parsed < 1 ||
        parsed > MAX_GRID_COLUMNS
      ) {
        reportError(`Liczba kolumn musi być liczbą całkowitą od 1 do ${MAX_GRID_COLUMNS}.`);
        return;
      }
      commitLayout({ ...node.layout, columns: parsed });
    },
    [commitLayout, node, reportError],
  );

  const setLayoutPadding = React.useCallback(
    (side: keyof Padding, rawValue: string) => {
      if (!node || node.layout.kind === "none") return;
      const parsed = Number.parseFloat(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0) {
        reportError("Padding musi być liczbą nieujemną.");
        return;
      }
      commitLayout({
        ...node.layout,
        padding: { ...node.layout.padding, [side]: parsed },
      });
    },
    [commitLayout, node, reportError],
  );

  const setLayoutAlign = React.useCallback(
    (align: Alignment) => {
      if (!node || node.layout.kind === "none") return;
      commitLayout({ ...node.layout, align });
    },
    [commitLayout, node],
  );

  const setSizeModeAxis = React.useCallback(
    (axis: 0 | 1, mode: SizeMode) => {
      if (!node || !nodeId || !editable) return;
      const next: [SizeMode, SizeMode] =
        axis === 0 ? [mode, node.size_mode[1]] : [node.size_mode[0], mode];
      apply(
        updateNodeCommand({
          document,
          pageId,
          id: nodeId,
          patch: { size_mode: next },
        }),
      );
    },
    [apply, document, editable, node, nodeId, pageId],
  );

  const setBoundValue = React.useCallback(
    (kind: "min" | "max", axis: 0 | 1, rawValue: string) => {
      if (!node || !nodeId || !editable) return;
      const parsed = Number.parseFloat(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0) {
        reportError("Ograniczenie min/max musi być liczbą nieujemną.");
        return;
      }
      const next: [number, number] =
        axis === 0 ? [parsed, node[kind][1]] : [node[kind][0], parsed];
      apply(
        updateNodeCommand({
          document,
          pageId,
          id: nodeId,
          patch: kind === "min" ? { min: next } : { max: next },
        }),
      );
    },
    [apply, document, editable, node, nodeId, pageId, reportError],
  );

  const setColor = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const paint = fromHex(event.currentTarget.value);
      if (!paint) return;
      if (node?.token_bindings?.fill) {
        const detachBatch: CanvasBatch = {
          expected_revision: document.manifest.revision,
          operations: [
            { kind: "BindToken", node_id: { value: nodeId! }, property: "fill", token_id: null },
            { kind: "SetStyle", id: { value: nodeId! }, paint },
          ],
        };
        apply({ ok: true, batch: detachBatch });
        reportInfo("Odpięto token koloru i zastosowano lokalną wartość.");
        return;
      }
      apply(setStyleCommand({ document, id: nodeId!, paint }));
    },
    [apply, document, node, nodeId, reportInfo],
  );

  const bindPropertyToken = React.useCallback(
    (property: TokenBindingProperty, tokenId: string | null, overrideKey?: string | null) => {
      if (!nodeId) return;
      const built = bindNodeTokenCommand({
        document,
        pageId,
        nodeId,
        property,
        tokenId: tokenId && tokenId.length > 0 ? tokenId : null,
        overrideKey,
      });
      if (!built.ok) {
        reportError(built.message);
        return;
      }
      apply({ ok: true, batch: built.batch });
    },
    [apply, document, nodeId, pageId, reportError],
  );

  const setBoolean = React.useCallback(
    (patch: { locked?: boolean; visible?: boolean }) => {
      apply(updateNodeCommand({ document, pageId, id: nodeId!, patch }));
    },
    [apply, document, pageId, nodeId],
  );

  const reorder = React.useCallback(
    (nextIndex: number) => {
      apply(moveNodeOrderCommand({ document, pageId, id: nodeId!, newIndex: nextIndex }));
    },
    [apply, document, pageId, nodeId],
  );

  const remove = React.useCallback(() => {
    const built = deleteNodeCommand({ document, pageId, id: nodeId! });
    if (!built.ok) {
      reportError(built.message);
      return;
    }
    const applied = onCommand(built.batch);
    if (!applied.ok) {
      reportError(applied.error.message);
      return;
    }
    onSelectionChange([]);
    reportInfo(`Usunięto warstwę ${node!.name}.`);
  }, [document, pageId, nodeId, onCommand, onSelectionChange, reportError, reportInfo, node]);

  if (!page) return <p role="alert">Strona nie należy do tego dokumentu.</p>;
  if (selection.length === 0) return <p data-selection-ids="">Brak zaznaczenia.</p>;
  if (selection.length > 1) {
    return (
      <MultiSelectionInspector
        document={document}
        pageId={pageId}
        selection={selection}
        onCommand={onCommand}
        onPreview={onPreview}
        onStatus={onStatus}
      />
    );
  }
  if (!node || !nodeId) {
    return (
      <p data-selection-ids={selection.join(" ")}>Zaznaczona warstwa nie istnieje na tej stronie.</p>
    );
  }

  const artworkTheme = effectiveArtworkTheme(document);
  const resolvedPaint = node ? resolveNodePaint(document, node, artworkTheme) : { kind: "none" as const };
  const resolvedTypo = node ? resolveNodeTypography(document, node, artworkTheme) : null;
  const resolvedLayout = node ? resolveNodeLayout(document, node, artworkTheme) : null;
  const resolvedRadius = node ? resolveNodeRadius(document, node, artworkTheme) : null;
  const hex = toHex(resolvedPaint);
  const disabled = !editable;
  const textDirty = draftText !== lastCommittedTextRef.current;

  const colorTokens = document.tokens.filter((t) => t.kind.kind === "color");
  const typoTokens = document.tokens.filter((t) => t.kind.kind === "typography");
  const spacingTokens = document.tokens.filter((t) => t.kind.kind === "spacing");
  const radiusTokens = document.tokens.filter((t) => t.kind.kind === "radius");
  const fillBindingId = node.token_bindings?.fill?.value ?? "";
  const fillTokenResolution = fillBindingId
    ? resolveToken(document.tokens, { value: fillBindingId }, artworkTheme)
    : null;
  const layoutDiagnostics = analyzeNodeLayoutDiagnostics(
    document,
    pageId,
    nodeId,
    projectedNodes,
  );

  return (
    <div className="lh-inspector" data-selection-id={node.id.value} data-selection-ids={node.id.value}>
      <p className="lh-inspector-selection">Selected {node.name} ({node.kind}).</p>
      <div className="lh-inspector-field">
        <label htmlFor={`${idPrefix}-name`}>Nazwa</label>
        <input
          id={`${idPrefix}-name`}
          className="lh-inspector-input"
          value={draftName}
          onCompositionStart={() => {
            nameComposingRef.current = true;
          }}
          onCompositionUpdate={() => {
            nameComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            nameComposingRef.current = false;
            const next = event.currentTarget.value;
            setDraftName(next);
            commitName(next);
          }}
          onChange={(event) => {
            const next = event.currentTarget.value;
            setDraftName(next);
            if (!nameComposingRef.current && !(event.nativeEvent as InputEvent)?.isComposing) {
              commitName(next);
            }
          }}
          onKeyDown={(event) => {
            if (isImeComposingEvent(event, nameComposingRef)) {
              if (event.key === "Escape") event.stopPropagation();
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              commitName(event.currentTarget.value);
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setDraftName(committedName);
              lastCommittedNameRef.current = committedName;
              setStatus(null);
            }
          }}
          onBlur={(event) => {
            if (!nameComposingRef.current) {
              commitName(event.currentTarget.value);
            }
          }}
          disabled={disabled}
          aria-disabled={disabled || undefined}
        />
      </div>
      {isText ? (
        <div className="lh-inspector-text-section">
          <div className="lh-inspector-field">
            <label htmlFor={`${idPrefix}-text-content`}>Treść tekstu</label>
            <textarea
              id={`${idPrefix}-text-content`}
              className="lh-inspector-textarea"
              rows={3}
              value={draftText}
              placeholder="Wpisz treść…"
              onCompositionStart={() => {
                textComposingRef.current = true;
                setTextComposing(true);
              }}
              onCompositionUpdate={() => {
                textComposingRef.current = true;
              }}
              onCompositionEnd={(event) => {
                textComposingRef.current = false;
                setTextComposing(false);
                const next = event.currentTarget.value;
                setDraftText(next);
                if (globalThis.document?.activeElement !== event.currentTarget) {
                  commitTextCharacters(next);
                }
              }}
              onChange={(event) => {
                setDraftText(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (isImeComposingEvent(event, textComposingRef)) {
                  if (event.key === "Escape") event.stopPropagation();
                  return;
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  commitTextCharacters(event.currentTarget.value);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setDraftText(committedCharacters);
                  lastCommittedTextRef.current = committedCharacters;
                  setStatus(null);
                }
              }}
              onBlur={(event) => {
                if (!textComposingRef.current) {
                  commitTextCharacters(event.currentTarget.value);
                }
              }}
              disabled={disabled}
              aria-disabled={disabled || undefined}
            />
            <div className="lh-inspector-text-actions">
              <button
                type="button"
                className="lh-inspector-button"
                disabled={disabled || textComposing || !textDirty}
                onClick={() => commitTextCharacters(draftText)}
              >
                Zastosuj tekst
              </button>
              <button
                type="button"
                className="lh-inspector-button"
                disabled={disabled || textComposing || draftText === committedCharacters}
                onClick={() => {
                  setDraftText(committedCharacters);
                  lastCommittedTextRef.current = committedCharacters;
                  setStatus(null);
                }}
              >
                Cofnij
              </button>
            </div>
          </div>
          <div className="lh-inspector-field">
            <label htmlFor={`${idPrefix}-text-size`}>Rozmiar tekstu</label>
            <input
              id={`${idPrefix}-text-size`}
              className="lh-inspector-input"
              type="number"
              min={1}
              step={1}
              value={draftFontSize}
              onChange={(event) => {
                const raw = event.currentTarget.value;
                setDraftFontSize(raw);
                if (raw.trim() !== "") {
                  commitFontSize(raw);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitFontSize(event.currentTarget.value);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setDraftFontSize(String(committedFontSize));
                  setStatus(null);
                }
              }}
              onBlur={(event) => commitFontSize(event.currentTarget.value)}
              disabled={disabled}
              aria-disabled={disabled || undefined}
            />
          </div>
          <p className="lh-inspector-hint">
            Czcionka: {committedFontId === PINNED_FONT_ID ? `Inter Regular (${PINNED_FONT_ID})` : committedFontId}
          </p>
          {node.text == null ? (
            <p className="lh-inspector-hint">
              Warstwa nie ma jeszcze treści tekstowej — wpisz tekst i zatwierdź Enterem lub przyciskiem Zastosuj tekst.
            </p>
          ) : null}
          {committedFontId !== PINNED_FONT_ID ? (
            <div className="lh-inspector-text-actions">
              <p className="lh-inspector-status lh-inspector-status--error" role="alert">
                Nieobsługiwana czcionka ({committedFontId}). Silnik renderuje wyłącznie {PINNED_FONT_ID}.
              </p>
              <button
                type="button"
                className="lh-inspector-button"
                disabled={disabled}
                onClick={() => {
                  const ok = apply(
                    updateNodeCommand({
                      document,
                      pageId,
                      id: nodeId,
                      patch: { text: buildTextBody(committedCharacters, committedFontSize, PINNED_FONT_ID) },
                    }),
                  );
                  if (ok) setStatus(null);
                }}
              >
                Użyj {PINNED_FONT_ID}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {isShapely ? (
        <>
          <div className="lh-inspector-field">
            <span className="lh-inspector-group-label">Współrzędne i rozmiar</span>
            <div className="lh-inspector-grid">
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-x`}>X</label>
                <input
                  id={`${idPrefix}-x`}
                  className="lh-inspector-input"
                  type="number"
                  value={node.geometry.x}
                  onChange={(event) => setGeometryField("x", event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-y`}>Y</label>
                <input
                  id={`${idPrefix}-y`}
                  className="lh-inspector-input"
                  type="number"
                  value={node.geometry.y}
                  onChange={(event) => setGeometryField("y", event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-width`}>Szerokość</label>
                <input
                  id={`${idPrefix}-width`}
                  className="lh-inspector-input"
                  type="number"
                  value={node.geometry.width}
                  onChange={(event) => setGeometryField("width", event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-height`}>Wysokość</label>
                <input
                  id={`${idPrefix}-height`}
                  className="lh-inspector-input"
                  type="number"
                  value={node.geometry.height}
                  onChange={(event) => setGeometryField("height", event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
            </div>
          </div>
          <div className="lh-inspector-field">
            <span className="lh-inspector-group-label">Rozmiarowanie (Fixed / Fill / Hug)</span>
            <div className="lh-inspector-grid">
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-size-mode-x`}>Tryb W</label>
                <select
                  id={`${idPrefix}-size-mode-x`}
                  className="lh-inspector-input"
                  value={node.size_mode[0]}
                  onChange={(event) => setSizeModeAxis(0, event.currentTarget.value as SizeMode)}
                  disabled={disabled}
                >
                  <option value="fixed">Fixed</option>
                  <option value="fill">Fill</option>
                  <option value="hug">Hug</option>
                </select>
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-size-mode-y`}>Tryb H</label>
                <select
                  id={`${idPrefix}-size-mode-y`}
                  className="lh-inspector-input"
                  value={node.size_mode[1]}
                  onChange={(event) => setSizeModeAxis(1, event.currentTarget.value as SizeMode)}
                  disabled={disabled}
                >
                  <option value="fixed">Fixed</option>
                  <option value="fill">Fill</option>
                  <option value="hug">Hug</option>
                </select>
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-min-w`}>Min W</label>
                <input
                  id={`${idPrefix}-min-w`}
                  className="lh-inspector-input"
                  type="number"
                  min={0}
                  value={node.min[0]}
                  onChange={(event) => setBoundValue("min", 0, event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-max-w`}>Max W</label>
                <input
                  id={`${idPrefix}-max-w`}
                  className="lh-inspector-input"
                  type="number"
                  min={0}
                  value={node.max[0]}
                  onChange={(event) => setBoundValue("max", 0, event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-min-h`}>Min H</label>
                <input
                  id={`${idPrefix}-min-h`}
                  className="lh-inspector-input"
                  type="number"
                  min={0}
                  value={node.min[1]}
                  onChange={(event) => setBoundValue("min", 1, event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-max-h`}>Max H</label>
                <input
                  id={`${idPrefix}-max-h`}
                  className="lh-inspector-input"
                  type="number"
                  min={0}
                  value={node.max[1]}
                  onChange={(event) => setBoundValue("max", 1, event.currentTarget.value)}
                  disabled={disabled}
                />
              </div>
            </div>
          </div>
          {(node.kind === "frame" || node.kind === "group" || node.layout.kind !== "none") && (
            <div className="lh-inspector-field">
              <span className="lh-inspector-group-label">Auto layout</span>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-layout-kind`}>Układ</label>
                <select
                  id={`${idPrefix}-layout-kind`}
                  className="lh-inspector-input"
                  value={node.layout.kind}
                  onChange={(event) => setLayoutKind(event.currentTarget.value as Layout["kind"])}
                  disabled={disabled}
                >
                  <option value="none">Brak (none)</option>
                  <option value="row">Wiersz (row)</option>
                  <option value="column">Kolumna (column)</option>
                  <option value="wrap">Zawijanie (wrap)</option>
                  <option value="grid">Siatka (grid)</option>
                </select>
              </div>
              {node.layout.kind !== "none" && (
                <div className="lh-inspector-grid">
                  {node.layout.kind === "grid" && (
                    <div className="lh-inspector-field">
                      <label htmlFor={`${idPrefix}-layout-columns`}>Kolumny</label>
                      <input
                        id={`${idPrefix}-layout-columns`}
                        className="lh-inspector-input"
                        type="number"
                        min={1}
                        max={MAX_GRID_COLUMNS}
                        step={1}
                        value={node.layout.columns}
                        onChange={(event) => setLayoutColumns(event.currentTarget.value)}
                        disabled={disabled}
                      />
                    </div>
                  )}
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-layout-gap`}>Odstęp (gap)</label>
                    <input
                      id={`${idPrefix}-layout-gap`}
                      className="lh-inspector-input"
                      type="number"
                      min={0}
                      value={node.layout.gap}
                      onChange={(event) => setLayoutGap(event.currentTarget.value)}
                      disabled={disabled}
                    />
                  </div>
                  {(node.layout.kind === "wrap" || node.layout.kind === "grid") && (
                    <div className="lh-inspector-field">
                      <label htmlFor={`${idPrefix}-layout-row-gap`}>Odstęp wierszy (row_gap)</label>
                      <input
                        id={`${idPrefix}-layout-row-gap`}
                        className="lh-inspector-input"
                        type="number"
                        min={0}
                        value={node.layout.row_gap}
                        onChange={(event) => setLayoutRowGap(event.currentTarget.value)}
                        disabled={disabled}
                      />
                    </div>
                  )}
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-layout-align`}>Wyrównanie</label>
                    <select
                      id={`${idPrefix}-layout-align`}
                      className="lh-inspector-input"
                      value={node.layout.align}
                      onChange={(event) => setLayoutAlign(event.currentTarget.value as Alignment)}
                      disabled={disabled}
                    >
                      <option value="start">Start</option>
                      <option value="center">Center</option>
                      <option value="end">End</option>
                      <option value="justify">Justify</option>
                    </select>
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-pad-top`}>Padding góra</label>
                    <input
                      id={`${idPrefix}-pad-top`}
                      className="lh-inspector-input"
                      type="number"
                      min={0}
                      value={node.layout.padding.top}
                      onChange={(event) => setLayoutPadding("top", event.currentTarget.value)}
                      disabled={disabled}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-pad-right`}>Padding prawo</label>
                    <input
                      id={`${idPrefix}-pad-right`}
                      className="lh-inspector-input"
                      type="number"
                      min={0}
                      value={node.layout.padding.right}
                      onChange={(event) => setLayoutPadding("right", event.currentTarget.value)}
                      disabled={disabled}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-pad-bottom`}>Padding dół</label>
                    <input
                      id={`${idPrefix}-pad-bottom`}
                      className="lh-inspector-input"
                      type="number"
                      min={0}
                      value={node.layout.padding.bottom}
                      onChange={(event) => setLayoutPadding("bottom", event.currentTarget.value)}
                      disabled={disabled}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-pad-left`}>Padding lewo</label>
                    <input
                      id={`${idPrefix}-pad-left`}
                      className="lh-inspector-input"
                      type="number"
                      min={0}
                      value={node.layout.padding.left}
                      onChange={(event) => setLayoutPadding("left", event.currentTarget.value)}
                      disabled={disabled}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          {layoutDiagnostics.length > 0 && (
            <ul className="lh-inspector-diagnostics" aria-label="Diagnostyka układu">
              {layoutDiagnostics.map((diag, idx) => (
                <li
                  key={`${diag.code}-${idx}`}
                  className="lh-inspector-status lh-inspector-status--error"
                  role="status"
                >
                  [{diag.code}] {diag.message}
                </li>
              ))}
            </ul>
          )}
          {node.kind === "frame" && (
            <section className="lh-inspector-grids" aria-label="Siatki układu">
              <span className="lh-inspector-group-label">Siatki układu (poza eksportem)</span>
              {(node.layout_grids ?? []).map((grid, idx) => {
                const metrics = computeColumnGridMetrics(node.geometry.width, grid);
                return (
                  <div key={grid.id.value} className="lh-inspector-grid-card" data-grid-id={grid.id.value}>
                    <div className="lh-inspector-grid-card-head">
                      <span>
                        Siatka #{idx + 1}: {grid.count} kol. · m {grid.margin} · g {grid.gutter}
                      </span>
                      <span>
                        {metrics.ok
                          ? `Kolumna: ${Math.round(metrics.columnWidth * 100) / 100} px`
                          : `Szerokość: ${Math.round(metrics.columnWidth * 100) / 100} px (nieprawidłowa)`}
                      </span>
                    </div>
                    <div className="lh-inspector-actions">
                      <button
                        type="button"
                        className="lh-inspector-button"
                        disabled={disabled}
                        onClick={() => {
                          const nextGrids = (node.layout_grids ?? []).map((item) =>
                            item.id.value === grid.id.value
                              ? { ...item, visible: !item.visible }
                              : item,
                          );
                          apply(
                            updateNodeCommand({
                              document,
                              pageId,
                              id: nodeId!,
                              patch: { layout_grids: nextGrids },
                            }),
                          );
                        }}
                      >
                        {grid.visible ? "Ukryj siatkę" : "Pokaż siatkę"}
                      </button>
                      <button
                        type="button"
                        className="lh-inspector-button lh-inspector-button--danger"
                        aria-label={`Usuń siatkę ${grid.id.value}`}
                        disabled={disabled}
                        onClick={() => {
                          const nextGrids = (node.layout_grids ?? []).filter(
                            (item) => item.id.value !== grid.id.value,
                          );
                          apply(
                            updateNodeCommand({
                              document,
                              pageId,
                              id: nodeId!,
                              patch: { layout_grids: nextGrids },
                            }),
                          );
                        }}
                      >
                        Usuń siatkę
                      </button>
                    </div>
                  </div>
                );
              })}
              <div className="lh-inspector-grid">
                <div className="lh-inspector-field">
                  <label htmlFor={`${idPrefix}-grid-cols`}>Liczba kolumn siatki</label>
                  <input
                    id={`${idPrefix}-grid-cols`}
                    className="lh-inspector-input"
                    type="number"
                    min={1}
                    max={64}
                    value={gridDraft.count}
                    onChange={(event) => {
                      const val = event.currentTarget.value;
                      setGridDraft((prev) => ({ ...prev, count: val, error: null }));
                    }}
                    disabled={disabled}
                  />
                </div>
                <div className="lh-inspector-field">
                  <label htmlFor={`${idPrefix}-grid-margin`}>Marginesy (px)</label>
                  <input
                    id={`${idPrefix}-grid-margin`}
                    className="lh-inspector-input"
                    type="number"
                    min={0}
                    value={gridDraft.margin}
                    onChange={(event) => {
                      const val = event.currentTarget.value;
                      setGridDraft((prev) => ({ ...prev, margin: val, error: null }));
                    }}
                    disabled={disabled}
                  />
                </div>
                <div className="lh-inspector-field">
                  <label htmlFor={`${idPrefix}-grid-gutter`}>Odstęp / gutter (px)</label>
                  <input
                    id={`${idPrefix}-grid-gutter`}
                    className="lh-inspector-input"
                    type="number"
                    min={0}
                    value={gridDraft.gutter}
                    onChange={(event) => {
                      const val = event.currentTarget.value;
                      setGridDraft((prev) => ({ ...prev, gutter: val, error: null }));
                    }}
                    disabled={disabled}
                  />
                </div>
                <div className="lh-inspector-field">
                  <span className="lh-inspector-group-label">Podgląd szerokości</span>
                  <p className="lh-inspector-hint" data-testid="layout-grid-column-preview">
                    {(() => {
                      const count = Number.parseInt(gridDraft.count, 10);
                      const margin = Number.parseFloat(gridDraft.margin);
                      const gutter = Number.parseFloat(gridDraft.gutter);
                      const preview = validateLayoutGridForFrame(node.geometry.width, {
                        count,
                        margin,
                        gutter,
                      });
                      return preview.ok
                        ? `${Math.round(preview.columnWidth * 100) / 100} px / kol.`
                        : `Błąd: ${Math.round(preview.columnWidth * 100) / 100} px`;
                    })()}
                  </p>
                </div>
              </div>
              {gridDraft.error ? (
                <p className="lh-inspector-status lh-inspector-status--error" role="alert">
                  {gridDraft.error}
                </p>
              ) : null}
              <div className="lh-inspector-actions">
                <button
                  type="button"
                  className="lh-inspector-button"
                  disabled={disabled}
                  onClick={() => {
                    const count = Number.parseInt(gridDraft.count, 10);
                    const margin = Number.parseFloat(gridDraft.margin);
                    const gutter = Number.parseFloat(gridDraft.gutter);
                    const checked = validateLayoutGridForFrame(node.geometry.width, {
                      count,
                      margin,
                      gutter,
                    });
                    if (!checked.ok) {
                      setGridDraft((prev) => ({ ...prev, error: checked.message }));
                      return;
                    }
                    const nextGrid: FrameLayoutGrid = {
                      id: parseId(nextLayoutGridId(node.layout_grids)),
                      kind: "columns",
                      count,
                      margin,
                      gutter,
                      visible: true,
                    };
                    const ok = apply(
                      updateNodeCommand({
                        document,
                        pageId,
                        id: nodeId!,
                        patch: { layout_grids: [...(node.layout_grids ?? []), nextGrid] },
                      }),
                    );
                    if (ok) {
                      setGridDraft((prev) => ({ ...prev, error: null }));
                    }
                  }}
                >
                  Zapisz siatkę układu
                </button>
              </div>
            </section>
          )}
          {node.kind === "frame" && (
            <section className="lh-inspector-baseline" aria-label="Siatka linii bazowych">
              <span className="lh-inspector-group-label">Siatka linii bazowych (poza eksportem)</span>
              {(() => {
                const parsedOffset = Number.parseFloat(baselineDraft.offset);
                const parsedStep = Number.parseFloat(baselineDraft.step);
                const draftCheck = validateBaselineGridForFrame({
                  offset: parsedOffset,
                  step: parsedStep,
                });
                const previewPositions = draftCheck.ok
                  ? computeFrameBaselinePositions(node.geometry.height, {
                      offset: parsedOffset,
                      step: parsedStep,
                    })
                  : [];
                const activeFontStatus = evaluateBaselineFontStatus(document, {
                  typography_token_id:
                    baselineDraft.tokenId.length > 0
                      ? parseId(baselineDraft.tokenId)
                      : node.baseline_grid?.typography_token_id ?? null,
                });
                const committedFontStatus = node.baseline_grid
                  ? evaluateBaselineFontStatus(document, node.baseline_grid)
                  : null;
                const fallbackNotice = committedFontStatus?.isFallbackMeasurement
                  ? committedFontStatus
                  : activeFontStatus.isFallbackMeasurement
                    ? activeFontStatus
                    : null;
                return (
                  <>
                    <div className="lh-inspector-grid">
                      <div className="lh-inspector-field">
                        <label htmlFor={`${idPrefix}-baseline-offset`}>Punkt początkowy (px)</label>
                        <input
                          id={`${idPrefix}-baseline-offset`}
                          className="lh-inspector-input"
                          type="number"
                          min={0}
                          value={baselineDraft.offset}
                          onChange={(event) => {
                            const val = event.currentTarget.value;
                            setBaselineDraft((prev) => ({ ...prev, offset: val, error: null }));
                          }}
                          disabled={disabled}
                        />
                      </div>
                      <div className="lh-inspector-field">
                        <label htmlFor={`${idPrefix}-baseline-step`}>Krok linii bazowych (px)</label>
                        <input
                          id={`${idPrefix}-baseline-step`}
                          className="lh-inspector-input"
                          type="number"
                          min={1}
                          value={baselineDraft.step}
                          onChange={(event) => {
                            const val = event.currentTarget.value;
                            setBaselineDraft((prev) => ({ ...prev, step: val, error: null }));
                          }}
                          disabled={disabled}
                        />
                      </div>
                      <div className="lh-inspector-field">
                        <label htmlFor={`${idPrefix}-baseline-token`}>Styl tekstu dla linii bazowych</label>
                        <select
                          id={`${idPrefix}-baseline-token`}
                          className="lh-inspector-input"
                          value={baselineDraft.tokenId}
                          disabled={disabled}
                          onChange={(event) => {
                            const val = event.currentTarget.value;
                            setBaselineDraft((prev) => ({ ...prev, tokenId: val, error: null }));
                          }}
                        >
                          <option value="">Brak powiązania ze stylem</option>
                          {typoTokens.map((t) => (
                            <option key={t.id.value} value={t.id.value}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="lh-inspector-field lh-inspector-toggle">
                        <label>
                          <input
                            type="checkbox"
                            checked={baselineDraft.visible}
                            disabled={disabled}
                            onChange={(event) => {
                              const checked = event.currentTarget.checked;
                              setBaselineDraft((prev) => ({ ...prev, visible: checked }));
                            }}
                          />
                          Pokaż linie bazowe
                        </label>
                      </div>
                    </div>
                    <p className="lh-inspector-hint" data-testid="baseline-grid-preview">
                      {previewPositions.length > 0
                        ? `Prowadnice: ${previewPositions.slice(0, 6).join(", ")} px`
                        : "Brak prowadnic w zakresie wysokości ramki."}
                    </p>
                    {fallbackNotice && (
                      <p
                        className="lh-inspector-status lh-inspector-status--error"
                        role="alert"
                        data-testid="baseline-fallback-indicator"
                      >
                        Pomiar zastępczy: {fallbackNotice.reason}
                      </p>
                    )}
                    {baselineDraft.error ? (
                      <p className="lh-inspector-status lh-inspector-status--error" role="alert">
                        {baselineDraft.error}
                      </p>
                    ) : null}
                    <div className="lh-inspector-actions">
                      <button
                        type="button"
                        className="lh-inspector-button"
                        disabled={disabled}
                        onClick={() => {
                          if (!draftCheck.ok) {
                            setBaselineDraft((prev) => ({ ...prev, error: draftCheck.message }));
                            return;
                          }
                          const nextBaseline: BaselineGrid = {
                            offset: parsedOffset,
                            step: parsedStep,
                            visible: baselineDraft.visible,
                            ...(baselineDraft.tokenId.length > 0
                              ? { typography_token_id: parseId(baselineDraft.tokenId) }
                              : {}),
                          };
                          const ok = apply(
                            updateNodeCommand({
                              document,
                              pageId,
                              id: nodeId!,
                              patch: { baseline_grid: nextBaseline },
                            }),
                          );
                          if (ok) {
                            setBaselineDraft((prev) => ({ ...prev, error: null }));
                          }
                        }}
                      >
                        Zastosuj linie bazowe
                      </button>
                      {node.baseline_grid && (
                        <button
                          type="button"
                          className="lh-inspector-button lh-inspector-button--danger"
                          disabled={disabled}
                          onClick={() => {
                            apply(
                              updateNodeCommand({
                                document,
                                pageId,
                                id: nodeId!,
                                patch: { baseline_grid: null },
                              }),
                            );
                          }}
                        >
                          Usuń linie bazowe
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </section>
          )}
          <div className="lh-inspector-field">
            <label htmlFor={`${idPrefix}-color`}>Wypełnienie</label>
            <input
              id={`${idPrefix}-color`}
              className="lh-inspector-color"
              type="color"
              value={hex ?? "#000000"}
              onChange={setColor}
              disabled={disabled}
              aria-disabled={disabled || undefined}
            />
            {hex === null && <p className="lh-inspector-hint">Nieobsługiwane wypełnienie.</p>}
            {colorTokens.length > 0 && (
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-fill-token`}>Token koloru ({artworkTheme})</label>
                <div className="lh-inspector-token-row">
                  <select
                    id={`${idPrefix}-fill-token`}
                    className="lh-inspector-input"
                    value={fillBindingId}
                    disabled={disabled}
                    onChange={(e) => bindPropertyToken("fill", e.currentTarget.value || null)}
                  >
                    <option value="">Wartość lokalna (brak tokenu)</option>
                    {colorTokens.map((t) => (
                      <option key={t.id.value} value={t.id.value}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {fillBindingId && (
                    <button
                      type="button"
                      className="lh-inspector-button"
                      disabled={disabled}
                      onClick={() => bindPropertyToken("fill", null)}
                    >
                      Odepnij
                    </button>
                  )}
                </div>
                {fillTokenResolution?.ok && (
                  <p className="lh-inspector-hint">
                    Rozwiązano ({artworkTheme}): {hex}
                    {fillTokenResolution.value.alias_trail.length > 1
                      ? ` · alias: ${fillTokenResolution.value.alias_trail.map((a) => a.value).join(" → ")}`
                      : ""}
                  </p>
                )}
              </div>
            )}
            {isText && typoTokens.length > 0 && (
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-typo-token`}>Token typografii</label>
                <select
                  id={`${idPrefix}-typo-token`}
                  className="lh-inspector-input"
                  value={node.token_bindings?.typography?.value ?? ""}
                  disabled={disabled}
                  onChange={(e) => bindPropertyToken("typography", e.currentTarget.value || null)}
                >
                  <option value="">Własny styl tekstu</option>
                  {typoTokens.map((t) => (
                    <option key={t.id.value} value={t.id.value}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {resolvedTypo && (
                  <p className="lh-inspector-hint">
                    Styl z tokenu: {resolvedTypo.font_family} {resolvedTypo.font_size}/
                    {resolvedTypo.line_height} · waga {resolvedTypo.font_weight}
                  </p>
                )}
              </div>
            )}
            {(spacingTokens.length > 0 || radiusTokens.length > 0) && (
              <div className="lh-inspector-field">
                {node.layout.kind !== "none" && spacingTokens.length > 0 && (
                  <>
                    <label htmlFor={`${idPrefix}-gap-token`}>Token odstępu (gap)</label>
                    <select
                      id={`${idPrefix}-gap-token`}
                      className="lh-inspector-input"
                      value={node.token_bindings?.gap?.value ?? ""}
                      disabled={disabled}
                      onChange={(e) => bindPropertyToken("gap", e.currentTarget.value || null)}
                    >
                      <option value="">Lokalny gap ({node.layout.gap}px)</option>
                      {spacingTokens.map((t) => (
                        <option key={t.id.value} value={t.id.value}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <label htmlFor={`${idPrefix}-pad-token`}>Token paddingu</label>
                    <select
                      id={`${idPrefix}-pad-token`}
                      className="lh-inspector-input"
                      value={node.token_bindings?.padding?.value ?? ""}
                      disabled={disabled}
                      onChange={(e) => bindPropertyToken("padding", e.currentTarget.value || null)}
                    >
                      <option value="">Lokalny padding</option>
                      {spacingTokens.map((t) => (
                        <option key={t.id.value} value={t.id.value}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    {resolvedLayout && resolvedLayout.kind !== "none" && (
                      <p className="lh-inspector-hint">
                        Efektywny layout: gap {resolvedLayout.gap}px
                        {resolvedLayout.kind === "wrap" || resolvedLayout.kind === "grid"
                          ? ` · row_gap ${resolvedLayout.row_gap}px`
                          : ""}
                        {resolvedLayout.kind === "grid" ? ` · ${resolvedLayout.columns} kol.` : ""}
                        {` · padding ${resolvedLayout.padding.top}px`}
                      </p>
                    )}
                  </>
                )}
                {(node.kind === "frame" || node.kind === "rect") && radiusTokens.length > 0 && (
                  <>
                    <label htmlFor={`${idPrefix}-radius-token`}>Token zaokrąglenia (radius)</label>
                    <select
                      id={`${idPrefix}-radius-token`}
                      className="lh-inspector-input"
                      value={node.token_bindings?.radius?.value ?? ""}
                      disabled={disabled}
                      onChange={(e) => bindPropertyToken("radius", e.currentTarget.value || null)}
                    >
                      <option value="">Brak zaokrąglenia (0px)</option>
                      {radiusTokens.map((t) => (
                        <option key={t.id.value} value={t.id.value}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    {resolvedRadius !== null && (
                      <p className="lh-inspector-hint">Efektywny radius: {resolvedRadius}px</p>
                    )}
                  </>
                )}
              </div>
            )}
            {node.kind === "instance" && colorTokens.length > 0 && (
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-override-fill-token`}>Nadpisanie instancji (fill override)</label>
                <select
                  id={`${idPrefix}-override-fill-token`}
                  className="lh-inspector-input"
                  value={
                    typeof (node.overrides["token_bindings.fill"] as { token_id?: unknown } | undefined)
                      ?.token_id === "string"
                      ? ((node.overrides["token_bindings.fill"] as { token_id: string }).token_id)
                      : ""
                  }
                  disabled={disabled}
                  onChange={(e) =>
                    bindPropertyToken("fill", e.currentTarget.value || null, "token_bindings.fill")
                  }
                >
                  <option value="">Dziedziczony z definicji</option>
                  {colorTokens.map((t) => (
                    <option key={t.id.value} value={t.id.value}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </>
      ) : node.kind === "instance" ? (
        <ComponentInstanceInspector
          document={document}
          pageId={pageId}
          node={node}
          disabled={disabled}
          onCommand={onCommand}
          onPreview={onPreview}
          onError={reportError}
          onInfo={reportInfo}
        />
      ) : (
        <p className="lh-inspector-hint">Edycja geometrii i koloru tego typu warstwy czeka na obsługę silnika.</p>
      )}
      <div className="lh-inspector-field lh-inspector-toggle">
        <label>
          <input
            type="checkbox"
            checked={node.locked}
            onChange={() => setBoolean({ locked: !node.locked })}
            disabled={disabled}
          />
          Zablokowana
        </label>
        <label>
          <input
            type="checkbox"
            checked={!node.visible}
            onChange={() => setBoolean({ visible: node.visible })}
            disabled={disabled}
          />
          Ukryta
        </label>
      </div>
      <div className="lh-inspector-actions">
        <button
          type="button"
          className="lh-inspector-button"
          disabled={disabled || currentIndex <= 0}
          onClick={() => reorder(Math.max(0, currentIndex - 1))}
        >
          Do tyłu
        </button>
        <button
          type="button"
          className="lh-inspector-button"
          disabled={disabled || currentIndex >= lastIndex}
          onClick={() => reorder(Math.min(lastIndex, currentIndex + 1))}
        >
          Do przodu
        </button>
        <button
          type="button"
          className="lh-inspector-button"
          disabled={disabled || currentIndex <= 0}
          onClick={() => reorder(0)}
        >
          Na spód
        </button>
        <button
          type="button"
          className="lh-inspector-button"
          disabled={disabled || currentIndex >= lastIndex}
          onClick={() => reorder(lastIndex)}
        >
          Na wierzch
        </button>
        <button
          type="button"
          className="lh-inspector-button lh-inspector-button--danger"
          disabled={disabled}
          onClick={remove}
        >
          Usuń warstwę
        </button>
      </div>
      {status ? (
        <p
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
