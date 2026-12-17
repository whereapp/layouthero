import * as React from "react";
import {
  componentUsage,
  effectiveArtworkTheme,
  resolveInstance,
  type ApplyResult,
  type CommandResult,
  type Document,
  type Node,
  type PreviewResult,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";
import {
  detachInstanceCommand,
  resetInstanceOverrideCommand,
  setInstanceOverrideCommand,
  setInstanceVariantCommand,
  type ComponentCommandResult,
} from "./componentCommand.ts";

export interface ComponentInstanceInspectorProps {
  document: Document;
  pageId: string;
  node: Node;
  disabled: boolean;
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onError: (msg: string) => void;
  onInfo: (msg: string) => void;
}

function readPaintHex(raw: unknown): string {
  if (typeof raw !== "object" || raw === null) return "#3b82f6";
  const obj = raw as Record<string, unknown>;
  const src =
    typeof obj.solid === "object" && obj.solid !== null
      ? (obj.solid as Record<string, unknown>)
      : obj;
  if (
    typeof src.r === "number" &&
    typeof src.g === "number" &&
    typeof src.b === "number"
  ) {
    return (
      "#" +
      [src.r, src.g, src.b]
        .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0"))
        .join("")
    );
  }
  return "#3b82f6";
}

function hexToRustPaint(hex: string): { solid: { r: number; g: number; b: number; a: number } } | null {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex.trim());
  if (!m) return null;
  return {
    solid: {
      r: Number.parseInt(m[1]!, 16),
      g: Number.parseInt(m[2]!, 16),
      b: Number.parseInt(m[3]!, 16),
      a: 255,
    },
  };
}

export const ComponentInstanceInspector: React.FC<ComponentInstanceInspectorProps> = ({
  document,
  pageId,
  node,
  disabled,
  onCommand,
  onPreview,
  onError,
  onInfo,
}) => {
  const idPrefix = React.useId();
  const artworkTheme = effectiveArtworkTheme(document);
  const resolved = React.useMemo(
    () => resolveInstance(document, node, artworkTheme),
    [document, node, artworkTheme],
  );
  const sourceComp = node.component_ref
    ? document.components.find((c) => c.id.value === node.component_ref!.value) ?? null
    : null;
  const usage = sourceComp ? componentUsage(document, sourceComp.id) : null;

  const runCmd = React.useCallback(
    (built: ComponentCommandResult, okMsg: string): boolean => {
      if (!built.ok) {
        onError(built.message);
        return false;
      }
      if (onPreview) {
        const prev = onPreview(built.batch);
        if (!prev.ok) {
          onError(prev.error.message);
          return false;
        }
      }
      const res = onCommand(built.batch);
      if (!res.ok) {
        onError(res.error.message);
        return false;
      }
      onInfo(okMsg);
      return true;
    },
    [onCommand, onPreview, onError, onInfo],
  );

  const colorTokens = React.useMemo(
    () => document.tokens.filter((t) => t.kind.kind === "color"),
    [document.tokens],
  );

  const handleVariantChange = (axisName: string, value: string) => {
    runCmd(
      setInstanceVariantCommand({
        document,
        pageId,
        instanceId: node.id.value,
        variant: { [axisName]: value },
      }),
      `Zmieniono wariant ${axisName} → ${value}.`,
    );
  };

  const handleSetOverride = (key: string, value: unknown) => {
    runCmd(
      setInstanceOverrideCommand({
        document,
        pageId,
        instanceId: node.id.value,
        key,
        value,
      }),
      `Zapisano nadpisanie '${key}'.`,
    );
  };

  const handleResetOverride = (key?: string) => {
    runCmd(
      resetInstanceOverrideCommand({
        document,
        instanceId: node.id.value,
        key: key ?? null,
      }),
      key ? `Zresetowano nadpisanie '${key}'.` : "Zresetowano wszystkie nadpisania instancji.",
    );
  };

  const handleDetach = () => {
    runCmd(
      detachInstanceCommand({
        document,
        instanceId: node.id.value,
      }),
      "Odłączono instancję od komponentu źródłowego.",
    );
  };

  const activeOverrideCount = Object.keys(node.overrides).length;

  return (
    <div className="lh-instance-inspector" data-testid="instance-inspector">
      <div className="lh-inspector-field">
        <span className="lh-inspector-group-label">Instancja komponentu</span>
        {sourceComp ? (
          <p className="lh-inspector-hint" data-testid="instance-source-info">
            Źródło: <strong>{sourceComp.name}</strong>
            {sourceComp.group ? ` (${sourceComp.group})` : ""} · ID: {sourceComp.id.value} ·{" "}
            {usage ? `${usage.instance_ids.length} instancji` : ""}
          </p>
        ) : (
          <p className="lh-inspector-status lh-inspector-status--error" role="alert">
            [missing_source] Brak komponentu źródłowego ({node.component_ref?.value ?? "brak"}).
          </p>
        )}
      </div>

      {resolved.diagnostics.length > 0 && (
        <div className="lh-inspector-field" data-testid="instance-diagnostics">
          {resolved.diagnostics.map((d, idx) => (
            <p
              key={`${d.code}-${idx}`}
              className="lh-inspector-status lh-inspector-status--error"
              role="alert"
            >
              [{d.code}] {d.message}
            </p>
          ))}
        </div>
      )}

      {sourceComp && (sourceComp.variant_axes?.length ?? 0) > 0 && (
        <div className="lh-inspector-field" data-testid="instance-variant-controls">
          <span className="lh-inspector-group-label">Warianty instancji</span>
          {sourceComp.variant_axes!.map((axis) => (
            <div key={axis.name} className="lh-inspector-field">
              <label htmlFor={`${idPrefix}-var-${axis.name}`}>{axis.name}</label>
              <select
                id={`${idPrefix}-var-${axis.name}`}
                className="lh-inspector-input"
                value={resolved.variant[axis.name] ?? axis.default_value ?? axis.values[0] ?? ""}
                disabled={disabled}
                onChange={(e) => handleVariantChange(axis.name, e.currentTarget.value)}
              >
                {axis.values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {sourceComp && (
        <div className="lh-inspector-field" data-testid="instance-overrides-controls">
          <div className="lh-inspector-token-row">
            <span className="lh-inspector-group-label">
              Dozwolone nadpisania ({activeOverrideCount}/{sourceComp.overrides_whitelist.length})
            </span>
            {activeOverrideCount > 0 && (
              <button
                type="button"
                className="lh-inspector-button"
                disabled={disabled}
                onClick={() => handleResetOverride()}
              >
                Resetuj wszystkie
              </button>
            )}
          </div>
          {sourceComp.overrides_whitelist.length === 0 ? (
            <p className="lh-inspector-hint">Ten komponent nie zezwala na żadne nadpisania.</p>
          ) : (
            sourceComp.overrides_whitelist.map((key) => {
              const isOverridden = Object.prototype.hasOwnProperty.call(node.overrides, key);
              const currentVal = node.overrides[key];
              const isTextChars = key === "text.characters" || key.endsWith(".text.characters");
              const isPaint = key === "paint" || key.endsWith(".paint");
              const isFillToken =
                key === "token_bindings.fill" || key.endsWith(".token_bindings.fill");
              const isVisible = key === "visible" || key.endsWith(".visible");
              const isRadius = key === "radius" || key.endsWith(".radius");

              return (
                <div key={key} className="lh-override-row" data-override-key={key}>
                  <div className="lh-inspector-token-row">
                    <label htmlFor={`${idPrefix}-ov-${key}`}>
                      {key} {isOverridden ? "(nadpisano)" : "(dziedziczone)"}
                    </label>
                    {isOverridden && (
                      <button
                        type="button"
                        className="lh-inspector-button"
                        disabled={disabled}
                        onClick={() => handleResetOverride(key)}
                      >
                        Resetuj {key}
                      </button>
                    )}
                  </div>
                  {isTextChars && (
                    <input
                      id={`${idPrefix}-ov-${key}`}
                      className="lh-inspector-input"
                      value={typeof currentVal === "string" ? currentVal : ""}
                      placeholder="Dziedziczony tekst..."
                      disabled={disabled}
                      onChange={(e) => handleSetOverride(key, e.currentTarget.value)}
                    />
                  )}
                  {isPaint && (
                    <input
                      id={`${idPrefix}-ov-${key}`}
                      type="color"
                      className="lh-inspector-color"
                      value={readPaintHex(currentVal)}
                      disabled={disabled}
                      onChange={(e) => {
                        const paint = hexToRustPaint(e.currentTarget.value);
                        if (paint) handleSetOverride(key, paint);
                      }}
                    />
                  )}
                  {isFillToken && (
                    <select
                      id={`${idPrefix}-ov-${key}`}
                      className="lh-inspector-input"
                      value={
                        typeof (currentVal as { token_id?: unknown } | undefined)?.token_id === "string"
                          ? (currentVal as { token_id: string }).token_id
                          : ""
                      }
                      disabled={disabled}
                      onChange={(e) => {
                        const tid = e.currentTarget.value;
                        if (!tid) {
                          handleResetOverride(key);
                        } else {
                          handleSetOverride(key, { token_id: tid });
                        }
                      }}
                    >
                      <option value="">Dziedziczony z definicji</option>
                      {colorTokens.map((t) => (
                        <option key={t.id.value} value={t.id.value}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {isVisible && (
                    <input
                      id={`${idPrefix}-ov-${key}`}
                      type="checkbox"
                      checked={typeof currentVal === "boolean" ? currentVal : true}
                      disabled={disabled}
                      onChange={(e) => handleSetOverride(key, e.currentTarget.checked)}
                    />
                  )}
                  {isRadius && (
                    <input
                      id={`${idPrefix}-ov-${key}`}
                      type="number"
                      className="lh-inspector-input"
                      value={typeof currentVal === "number" ? currentVal : 0}
                      disabled={disabled}
                      onChange={(e) => {
                        const n = Number.parseFloat(e.currentTarget.value);
                        if (Number.isFinite(n) && n >= 0) handleSetOverride(key, n);
                      }}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {sourceComp && (
        <div className="lh-inspector-actions">
          <button
            type="button"
            className="lh-inspector-button"
            disabled={disabled}
            onClick={handleDetach}
          >
            Odłącz instancję
          </button>
        </div>
      )}
    </div>
  );
};
