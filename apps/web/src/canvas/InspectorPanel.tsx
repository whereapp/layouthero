import * as React from "react";
import {
  PINNED_FONT_ID,
  effectiveArtworkTheme,
  resolveNodeLayout,
  resolveNodePaint,
  resolveNodeRadius,
  resolveNodeTypography,
  resolveToken,
  type ApplyResult,
  type CommandResult,
  type Document,
  type Geometry,
  type Paint,
  type PreviewResult,
  type TextBody,
  type TokenBindingProperty,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";
import { DEFAULT_TEXT_FONT_SIZE } from "./frameCommand.ts";
import {
  deleteNodeCommand,
  moveNodeOrderCommand,
  setStyleCommand,
  updateNodeCommand,
  type NodeCommandResult,
} from "./nodeCommand.ts";
import { bindNodeTokenCommand } from "./tokenCommand.ts";
import { ComponentInstanceInspector } from "./ComponentInstanceInspector.tsx";
import { selectionBlock } from "./selection.ts";

export interface InspectorPanelProps {
  document: Document;
  pageId: string;
  selection: readonly string[];
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onSelectionChange: (ids: string[]) => void;
  onStatus?: (message: string) => void;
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
  if (selection.length === 0) return <p>Brak zaznaczenia.</p>;
  if (selection.length > 1) return <p>{selection.length} warstw zaznaczonych.</p>;
  if (!node || !nodeId) return <p>Zaznaczona warstwa nie istnieje na tej stronie.</p>;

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

  return (
    <div className="lh-inspector">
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
                        Efektywny layout: gap {resolvedLayout.gap}px · padding {resolvedLayout.padding.top}px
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
