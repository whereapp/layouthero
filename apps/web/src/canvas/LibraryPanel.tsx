import * as React from "react";
import {
  PINNED_FONT_ID,
  colorValueToHex,
  createId,
  effectiveArtworkTheme,
  exportTokensToDtcg,
  importTokensFromDtcg,
  parseColorValue,
  resolveToken,
  tokenUsage,
  wouldCreateAliasCycle,
  type ApplyResult,
  type ArtworkTheme,
  type ColorValue,
  type CommandResult,
  type Document,
  type PreviewResult,
  type Token,
  type TokenBindingProperty,
  type TokenKind,
  type TypographyValue,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";
import {
  bindNodeTokenCommand,
  createTokenCommand,
  deleteTokenCommand,
  evaluateColorContrast,
  setArtworkThemeCommand,
  updateTokenCommand,
  type TokenCommandResult,
} from "./tokenCommand.ts";
import { ComponentLibrarySection } from "./ComponentLibrarySection.tsx";

export type LibrarySection = "overview" | "colors" | "typography" | "spacing" | "components";

export interface LibraryPanelProps {
  document: Document;
  pageId: string;
  selection: readonly string[];
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onSelectionChange?: (ids: string[]) => void;
  onStatus?: (message: string) => void;
}

const DEFAULT_BG_LIGHT: ColorValue = { r: 248, g: 249, b: 252, a: 255 };
const DEFAULT_BG_DARK: ColorValue = { r: 24, g: 27, b: 37, a: 255 };

export const LibraryPanel: React.FC<LibraryPanelProps> = ({
  document,
  pageId,
  selection,
  onCommand,
  onPreview,
  onSelectionChange,
  onStatus,
}) => {
  const idPrefix = React.useId();
  const [section, setSection] = React.useState<LibrarySection>("overview");
  const [status, setStatus] = React.useState<{ text: string; isError: boolean } | null>(null);
  const [selectedTokenId, setSelectedTokenId] = React.useState<string | null>(null);

  // DTCG export / import UI state
  const [dtcgExportJson, setDtcgExportJson] = React.useState<string | null>(null);
  const [dtcgExportWarnings, setDtcgExportWarnings] = React.useState<string[]>([]);
  const [dtcgImportText, setDtcgImportText] = React.useState("");
  const [dtcgImportDiag, setDtcgImportDiag] = React.useState<string[]>([]);

  // Color token draft state (Screen 44)
  const [colorEditId, setColorEditId] = React.useState<string | null>(null);
  const [colorName, setColorName] = React.useState("brand.primary");
  const [colorLightHex, setColorLightHex] = React.useState("#5849d5");
  const [colorDarkHex, setColorDarkHex] = React.useState("#b2a9ff");
  const [colorHasDarkMode, setColorHasDarkMode] = React.useState(true);
  const [colorAliasId, setColorAliasId] = React.useState<string>("");
  const [contrastRefTokenId, setContrastRefTokenId] = React.useState<string>("");

  // Typography token draft state (Screen 45)
  const [typoEditId, setTypoEditId] = React.useState<string | null>(null);
  const [typoName, setTypoName] = React.useState("type.body");
  const [typoFamily, setTypoFamily] = React.useState("Inter");
  const [typoSize, setTypoSize] = React.useState("14");
  const [typoLineHeight, setTypoLineHeight] = React.useState("21");
  const [typoWeight, setTypoWeight] = React.useState("400");
  const [typoLetterSpacing, setTypoLetterSpacing] = React.useState("0");
  const [typoAliasId, setTypoAliasId] = React.useState<string>("");

  // Spacing & radius token draft state (Screen 46)
  const [metricEditId, setMetricEditId] = React.useState<string | null>(null);
  const [metricKind, setMetricKind] = React.useState<"spacing" | "radius">("spacing");
  const [metricName, setMetricName] = React.useState("space.4");
  const [metricValue, setMetricValue] = React.useState("16");
  const [metricAliasId, setMetricAliasId] = React.useState<string>("");

  const artworkTheme = effectiveArtworkTheme(document);
  const page = document.manifest.pages.find((p) => p.id.value === pageId) ?? null;
  const selectedNode =
    selection.length === 1 && page ? page.nodes.find((n) => n.id.value === selection[0]) ?? null : null;

  const report = React.useCallback(
    (text: string, isError: boolean) => {
      setStatus({ text, isError });
      onStatus?.(text);
    },
    [onStatus],
  );

  const runTokenCommand = React.useCallback(
    (built: TokenCommandResult, successMessage?: string): boolean => {
      if (!built.ok) {
        report(built.message, true);
        return false;
      }
      if (onPreview) {
        const preview = onPreview(built.batch);
        if (!preview.ok) {
          report(preview.error.message, true);
          return false;
        }
      }
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        report(applied.error.message, true);
        return false;
      }
      if (successMessage) {
        report(successMessage, false);
      } else {
        setStatus(null);
      }
      return true;
    },
    [onCommand, onPreview, report],
  );

  const colorTokens = React.useMemo(
    () => document.tokens.filter((t) => t.kind.kind === "color"),
    [document.tokens],
  );
  const typoTokens = React.useMemo(
    () => document.tokens.filter((t) => t.kind.kind === "typography"),
    [document.tokens],
  );
  const spacingTokens = React.useMemo(
    () => document.tokens.filter((t) => t.kind.kind === "spacing"),
    [document.tokens],
  );
  const radiusTokens = React.useMemo(
    () => document.tokens.filter((t) => t.kind.kind === "radius"),
    [document.tokens],
  );
  const metricTokens = React.useMemo(
    () => document.tokens.filter((t) => t.kind.kind === "spacing" || t.kind.kind === "radius"),
    [document.tokens],
  );

  // Real unlinked / local override count derived from document nodes
  const unlinkedStyleCount = React.useMemo(() => {
    let count = 0;
    for (const p of document.manifest.pages) {
      for (const n of p.nodes) {
        const hasPaintOverride = Boolean(n.overrides.paint);
        const hasUnboundSolidPaint =
          n.paint.kind === "solid" && !n.token_bindings?.fill && !n.overrides["token_bindings.fill"];
        if (hasPaintOverride || hasUnboundSolidPaint) count += 1;
      }
    }
    return count;
  }, [document.manifest.pages]);

  const missingThemeTokens = React.useMemo(() => {
    return document.tokens.filter((t) => {
      if (!t.modes) return false;
      const hasLight = t.modes.light !== undefined && t.modes.light !== null;
      const hasDark = t.modes.dark !== undefined && t.modes.dark !== null;
      return hasLight !== hasDark;
    });
  }, [document.tokens]);

  const switchArtworkTheme = (theme: ArtworkTheme) => {
    if (theme === artworkTheme) return;
    runTokenCommand(
      setArtworkThemeCommand({ document, theme }),
      `Motyw płótna zmieniony na ${theme === "dark" ? "ciemny (Dark)" : "jasny (Light)"}.`,
    );
  };

  const seedStarterLibrary = () => {
    const idPaletteBrand = createId();
    const idPaletteBgLight = createId();
    const idPaletteBgDark = createId();
    const idSurfaceBg = createId();
    const idBrandAccent = createId();
    const idBodyType = createId();
    const idSpaceMd = createId();
    const idRadiusCard = createId();
    const ops = [
      {
        kind: "CreateToken" as const,
        token: {
          id: idPaletteBrand,
          name: "palette.indigo",
          kind: { kind: "color" as const },
          value: { r: 88, g: 73, b: 213, a: 255 },
          alias: null,
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idPaletteBgLight,
          name: "palette.snow",
          kind: { kind: "color" as const },
          value: { r: 248, g: 249, b: 252, a: 255 },
          alias: null,
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idPaletteBgDark,
          name: "palette.ink",
          kind: { kind: "color" as const },
          value: { r: 24, g: 27, b: 37, a: 255 },
          alias: null,
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idSurfaceBg,
          name: "surface.canvas",
          kind: { kind: "color" as const },
          value: { r: 248, g: 249, b: 252, a: 255 },
          alias: null,
          modes: {
            light: { alias: idPaletteBgLight.value },
            dark: { alias: idPaletteBgDark.value },
          },
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idBrandAccent,
          name: "semantic.accent",
          kind: { kind: "color" as const },
          value: { r: 88, g: 73, b: 213, a: 255 },
          alias: idPaletteBrand,
          modes: {
            light: { r: 88, g: 73, b: 213, a: 255 },
            dark: { r: 178, g: 169, b: 255, a: 255 },
          },
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idBodyType,
          name: "type.body",
          kind: { kind: "typography" as const },
          value: { font_family: "Inter", font_size: 14, line_height: 21, font_weight: 400 },
          alias: null,
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idSpaceMd,
          name: "space.md",
          kind: { kind: "spacing" as const },
          value: 16,
          alias: null,
        },
      },
      {
        kind: "CreateToken" as const,
        token: {
          id: idRadiusCard,
          name: "radius.card",
          kind: { kind: "radius" as const },
          value: 12,
          alias: null,
        },
      },
    ];
    runTokenCommand(
      { ok: true, batch: { expected_revision: document.manifest.revision, operations: ops } },
      "Dodano zestaw startowy tokenów (kolor, typografia, odstęp, zaokrąglenie).",
    );
  };

  // Screen 44 helpers
  const loadColorForEdit = (token: Token) => {
    setColorEditId(token.id.value);
    setColorName(token.name);
    setColorAliasId(token.alias?.value ?? "");
    const lightRes = resolveToken(document.tokens, token.id, "light");
    const darkRes = resolveToken(document.tokens, token.id, "dark");
    setColorLightHex(
      lightRes.ok && lightRes.value.typed.kind === "color"
        ? colorValueToHex(lightRes.value.typed.value)
        : "#5849d5",
    );
    const hasDark = token.modes?.dark !== undefined && token.modes?.dark !== null;
    setColorHasDarkMode(hasDark || Boolean(token.alias));
    setColorDarkHex(
      darkRes.ok && darkRes.value.typed.kind === "color"
        ? colorValueToHex(darkRes.value.typed.value)
        : "#b2a9ff",
    );
    setSelectedTokenId(token.id.value);
    setStatus(null);
  };

  const resetColorForm = () => {
    setColorEditId(null);
    setColorName("");
    setColorLightHex("#5849d5");
    setColorDarkHex("#b2a9ff");
    setColorHasDarkMode(true);
    setColorAliasId("");
  };

  const parsedLightColor = parseColorValue(colorLightHex);
  const parsedDarkColor = parseColorValue(colorDarkHex);

  const colorContrastPreview = React.useMemo(() => {
    let fgLight = parsedLightColor.ok ? parsedLightColor.value : null;
    let fgDark = colorHasDarkMode && parsedDarkColor.ok ? parsedDarkColor.value : fgLight;
    if (colorAliasId) {
      const target = colorTokens.find((t) => t.id.value === colorAliasId);
      if (target) {
        const l = resolveToken(document.tokens, target.id, "light");
        const d = resolveToken(document.tokens, target.id, "dark");
        if (l.ok && l.value.typed.kind === "color") fgLight = l.value.typed.value;
        if (d.ok && d.value.typed.kind === "color") fgDark = d.value.typed.value;
      }
    }
    let bgLight = DEFAULT_BG_LIGHT;
    let bgDark = DEFAULT_BG_DARK;
    if (contrastRefTokenId) {
      const refTok = colorTokens.find((t) => t.id.value === contrastRefTokenId);
      if (refTok) {
        const l = resolveToken(document.tokens, refTok.id, "light");
        const d = resolveToken(document.tokens, refTok.id, "dark");
        if (l.ok && l.value.typed.kind === "color") bgLight = l.value.typed.value;
        if (d.ok && d.value.typed.kind === "color") bgDark = d.value.typed.value;
      }
    }
    return {
      light: fgLight ? evaluateColorContrast(fgLight, bgLight) : null,
      dark: fgDark ? evaluateColorContrast(fgDark, bgDark) : null,
    };
  }, [
    colorAliasId,
    colorHasDarkMode,
    colorTokens,
    contrastRefTokenId,
    document.tokens,
    parsedDarkColor,
    parsedLightColor,
  ]);

  const submitColorToken = (event: React.FormEvent) => {
    event.preventDefault();
    const alias = colorAliasId ? { value: colorAliasId } : null;
    if (!alias && !parsedLightColor.ok) {
      report(`Nieprawidłowy kolor Light: ${parsedLightColor.error}`, true);
      return;
    }
    if (!alias && colorHasDarkMode && !parsedDarkColor.ok) {
      report(`Nieprawidłowy kolor Dark: ${parsedDarkColor.error}`, true);
      return;
    }
    const baseValue = parsedLightColor.ok
      ? parsedLightColor.value
      : { r: 0, g: 0, b: 0, a: 255 };
    const modes = alias
      ? null
      : colorHasDarkMode && parsedDarkColor.ok
        ? { light: baseValue, dark: parsedDarkColor.value }
        : { light: baseValue };

    if (colorEditId) {
      const ok = runTokenCommand(
        updateTokenCommand({
          document,
          id: colorEditId,
          patch: {
            name: colorName,
            value: baseValue,
            alias,
            modes,
          },
        }),
        `Zapisano token koloru '${colorName}'.`,
      );
      if (ok) setSelectedTokenId(colorEditId);
    } else {
      const built = createTokenCommand({
        document,
        name: colorName,
        kind: "color",
        value: baseValue,
        alias,
        modes,
      });
      if (runTokenCommand(built, `Utworzono token koloru '${colorName}'.`) && built.ok && built.tokenId) {
        setColorEditId(built.tokenId);
        setSelectedTokenId(built.tokenId);
      }
    }
  };

  // Screen 45 helpers
  const loadTypoForEdit = (token: Token) => {
    setTypoEditId(token.id.value);
    setTypoName(token.name);
    setTypoAliasId(token.alias?.value ?? "");
    const res = resolveToken(document.tokens, token.id, artworkTheme);
    if (res.ok && res.value.typed.kind === "typography") {
      const v = res.value.typed.value;
      setTypoFamily(v.font_family);
      setTypoSize(String(v.font_size));
      setTypoLineHeight(String(v.line_height));
      setTypoWeight(String(v.font_weight));
      setTypoLetterSpacing(String(v.letter_spacing ?? 0));
    }
    setSelectedTokenId(token.id.value);
    setStatus(null);
  };

  const resetTypoForm = () => {
    setTypoEditId(null);
    setTypoName("");
    setTypoFamily("Inter");
    setTypoSize("16");
    setTypoLineHeight("24");
    setTypoWeight("500");
    setTypoLetterSpacing("0");
    setTypoAliasId("");
  };

  const submitTypoToken = (event: React.FormEvent) => {
    event.preventDefault();
    const alias = typoAliasId ? { value: typoAliasId } : null;
    const size = Number.parseFloat(typoSize);
    const lh = Number.parseFloat(typoLineHeight);
    const weight = Number.parseInt(typoWeight, 10);
    const ls = Number.parseFloat(typoLetterSpacing);
    const value: TypographyValue = {
      font_family: typoFamily.trim(),
      font_size: size,
      line_height: lh,
      font_weight: weight,
      ...(Number.isFinite(ls) && ls !== 0 ? { letter_spacing: ls } : {}),
    };
    if (typoEditId) {
      runTokenCommand(
        updateTokenCommand({
          document,
          id: typoEditId,
          patch: { name: typoName, value, alias },
        }),
        `Zapisano token typografii '${typoName}'.`,
      );
    } else {
      const built = createTokenCommand({
        document,
        name: typoName,
        kind: "typography",
        value,
        alias,
      });
      if (runTokenCommand(built, `Utworzono token typografii '${typoName}'.`) && built.ok && built.tokenId) {
        setTypoEditId(built.tokenId);
        setSelectedTokenId(built.tokenId);
      }
    }
  };

  // Screen 46 helpers
  const loadMetricForEdit = (token: Token) => {
    setMetricEditId(token.id.value);
    setMetricKind(token.kind.kind === "radius" ? "radius" : "spacing");
    setMetricName(token.name);
    setMetricAliasId(token.alias?.value ?? "");
    const res = resolveToken(document.tokens, token.id, artworkTheme);
    if (res.ok && (res.value.typed.kind === "spacing" || res.value.typed.kind === "radius")) {
      setMetricValue(String(res.value.typed.value));
    }
    setSelectedTokenId(token.id.value);
    setStatus(null);
  };

  const resetMetricForm = () => {
    setMetricEditId(null);
    setMetricName("");
    setMetricValue("16");
    setMetricAliasId("");
  };

  const submitMetricToken = (event: React.FormEvent) => {
    event.preventDefault();
    const alias = metricAliasId ? { value: metricAliasId } : null;
    const numeric = Number.parseFloat(metricValue);
    if (!alias && (!Number.isFinite(numeric) || numeric < 0)) {
      report("Wartość spacing/radius nie może być ujemna ani pusta.", true);
      return;
    }
    if (metricEditId) {
      runTokenCommand(
        updateTokenCommand({
          document,
          id: metricEditId,
          patch: { name: metricName, value: alias ? 0 : numeric, alias },
        }),
        `Zapisano token '${metricName}'.`,
      );
    } else {
      const built = createTokenCommand({
        document,
        name: metricName,
        kind: metricKind,
        value: alias ? 0 : numeric,
        alias,
      });
      if (runTokenCommand(built, `Utworzono token '${metricName}'.`) && built.ok && built.tokenId) {
        setMetricEditId(built.tokenId);
        setSelectedTokenId(built.tokenId);
      }
    }
  };

  const handleDeleteToken = (tokenId: string, detach = false) => {
    const ok = runTokenCommand(
      deleteTokenCommand({ document, id: tokenId, detach }),
      detach ? "Odpięto referencje i usunięto token." : "Usunięto token.",
    );
    if (ok) {
      if (selectedTokenId === tokenId) setSelectedTokenId(null);
      if (colorEditId === tokenId) resetColorForm();
      if (typoEditId === tokenId) resetTypoForm();
      if (metricEditId === tokenId) resetMetricForm();
    }
  };

  const bindSelectedNode = (property: TokenBindingProperty, tokenId: string) => {
    if (!selectedNode) {
      report("Zaznacz pojedynczą warstwę na płótnie, aby powiązać token.", true);
      return;
    }
    runTokenCommand(
      bindNodeTokenCommand({
        document,
        pageId,
        nodeId: selectedNode.id.value,
        property,
        tokenId,
      }),
      `Powiązano ${property} warstwy ${selectedNode.name}.`,
    );
  };

  const handleExportDtcg = () => {
    const exported = exportTokensToDtcg(document, {
      theme: artworkTheme,
      include_extensions: true,
    });
    setDtcgExportJson(JSON.stringify(exported.dtcg, null, 2));
    setDtcgExportWarnings(exported.warnings.map((w) => `[${w.code}] ${w.message}`));
  };

  const handleImportDtcg = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(dtcgImportText);
    } catch (cause) {
      setDtcgImportDiag([
        `[INVALID_JSON] ${cause instanceof Error ? cause.message : String(cause)}`,
      ]);
      return;
    }
    const res = importTokensFromDtcg(parsed);
    const msgs = [
      ...res.errors.map((e) => `Błąd [${e.code}]: ${e.message}`),
      ...res.warnings.map((w) => `Ostrzeżenie [${w.code}]: ${w.message}`),
    ];
    setDtcgImportDiag(msgs);
    if (res.errors.length > 0 || res.tokens.length === 0) {
      report("Import DTCG zatrzymany przez błędy lub brak poprawnych tokenów.", true);
      return;
    }
    const existingIds = new Set(document.tokens.map((t) => t.id.value));
    const ops = res.tokens
      .filter((t) => !existingIds.has(t.id.value))
      .map((token) => ({ kind: "CreateToken" as const, token }));
    if (ops.length === 0) {
      report("Wszystkie tokeny z importu DTCG już istnieją w dokumencie.", false);
      return;
    }
    runTokenCommand(
      { ok: true, batch: { expected_revision: document.manifest.revision, operations: ops } },
      `Zaimportowano ${ops.length} token(ów) z DTCG.`,
    );
  };

  const inspectedToken = selectedTokenId
    ? document.tokens.find((t) => t.id.value === selectedTokenId) ?? null
    : null;
  const inspectedUsage = inspectedToken ? tokenUsage(document, inspectedToken.id) : null;

  const isPinnedFamily =
    typoFamily.trim().toLowerCase() === "inter" || typoFamily.trim() === PINNED_FONT_ID;

  const renderAliasOptions = (kind: TokenKind["kind"], selfId: string | null) => {
    return document.tokens
      .filter((t) => t.kind.kind === kind && t.id.value !== selfId)
      .map((t) => {
        const wouldCycle = selfId ? wouldCreateAliasCycle(document.tokens, { value: selfId }, t.id) : false;
        return (
          <option key={t.id.value} value={t.id.value} disabled={wouldCycle}>
            {t.name}
            {wouldCycle ? " (cykl — zablokowane)" : ""}
          </option>
        );
      });
  };

  return (
    <div className="lh-library" data-testid="library-panel">
      <div className="lh-library-theme-bar" data-testid="artwork-theme-switcher">
        <span className="lh-library-label">Artwork theme (canvas):</span>
        <div className="lh-library-segmented" role="group" aria-label="Artwork theme">
          <button
            type="button"
            className={`lh-library-seg ${artworkTheme === "light" ? "lh-library-seg--active" : ""}`}
            aria-pressed={artworkTheme === "light"}
            onClick={() => switchArtworkTheme("light")}
          >
            Artwork Light
          </button>
          <button
            type="button"
            className={`lh-library-seg ${artworkTheme === "dark" ? "lh-library-seg--active" : ""}`}
            aria-pressed={artworkTheme === "dark"}
            onClick={() => switchArtworkTheme("dark")}
          >
            Artwork Dark
          </button>
        </div>
      </div>

      <div className="lh-library-tabs" role="tablist" aria-label="Sekcje biblioteki">
        {(
          [
            ["overview", "Overview"],
            ["colors", "Colors"],
            ["typography", "Type"],
            ["spacing", "Spacing & Radius"],
            ["components", "Components"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={section === key}
            className={`lh-library-tab ${section === key ? "lh-library-tab--active" : ""}`}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "overview" && (
        <div className="lh-library-section" role="tabpanel" aria-label="Library overview">
          <h3>Library overview</h3>
          <div className="lh-library-stats" data-testid="library-overview-counts">
            <div className="lh-library-stat">
              <span>Color tokens</span>
              <strong>{colorTokens.length}</strong>
            </div>
            <div className="lh-library-stat">
              <span>Typography tokens</span>
              <strong>{typoTokens.length}</strong>
            </div>
            <div className="lh-library-stat">
              <span>Spacing tokens</span>
              <strong>{spacingTokens.length}</strong>
            </div>
            <div className="lh-library-stat">
              <span>Radius tokens</span>
              <strong>{radiusTokens.length}</strong>
            </div>
            <div className="lh-library-stat">
              <span>Components</span>
              <strong>{document.components.length}</strong>
            </div>
            <div className="lh-library-stat">
              <span>Unlinked styles</span>
              <strong>{unlinkedStyleCount}</strong>
            </div>
          </div>

          {document.tokens.length === 0 ? (
            <div className="lh-library-empty">
              <p className="lh-inspector-hint">
                Biblioteka tokenów jest pusta. Dodaj tokeny startowe lub utwórz własne w zakładkach Colors, Type i Spacing.
              </p>
              <button
                type="button"
                className="lh-inspector-button"
                onClick={seedStarterLibrary}
              >
                Dodaj tokeny startowe
              </button>
            </div>
          ) : (
            <div className="lh-library-catalog">
              <span className="lh-inspector-group-label">Inspektor użycia tokenów</span>
              <ul className="lh-library-list">
                {document.tokens.map((tok) => {
                  const usage = tokenUsage(document, tok.id);
                  const total = usage.aliased_by.length + usage.node_bindings.length;
                  return (
                    <li key={tok.id.value}>
                      <button
                        type="button"
                        className={`lh-library-row ${selectedTokenId === tok.id.value ? "lh-library-row--active" : ""}`}
                        onClick={() => setSelectedTokenId(tok.id.value)}
                      >
                        <span>{tok.name}</span>
                        <span className="lh-library-meta">
                          {tok.kind.kind} · {total} ref
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {missingThemeTokens.length > 0 && (
            <p className="lh-library-warning" role="status">
              Brakująca wartość trybu (Light/Dark) dla {missingThemeTokens.length} token(ów):{" "}
              {missingThemeTokens.map((t) => t.name).join(", ")}.
            </p>
          )}

          {inspectedToken && inspectedUsage && (
            <div className="lh-library-usage-card">
              <strong>Użycie: {inspectedToken.name}</strong>
              <p className="lh-inspector-hint">
                Aliasy zależne: {inspectedUsage.aliased_by.length} · Powiązane warstwy:{" "}
                {inspectedUsage.node_bindings.length}
              </p>
              {inspectedUsage.node_bindings.map((ref) => (
                <p key={`${ref.node_id.value}-${ref.property}`} className="lh-inspector-hint">
                  • {ref.node_id.value} ({ref.property})
                </p>
              ))}
            </div>
          )}

          <div className="lh-library-dtcg">
            <span className="lh-inspector-group-label">DTCG JSON (eksport / import podzbioru)</span>
            <div className="lh-inspector-actions">
              <button type="button" className="lh-inspector-button" onClick={handleExportDtcg}>
                Eksportuj DTCG ({artworkTheme})
              </button>
            </div>
            {dtcgExportWarnings.length > 0 && (
              <ul className="lh-library-warnings" aria-label="Ostrzeżenia eksportu DTCG">
                {dtcgExportWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
            {dtcgExportJson && (
              <textarea
                aria-label="Wyeksportowany JSON DTCG"
                className="lh-inspector-textarea"
                rows={6}
                readOnly
                value={dtcgExportJson}
              />
            )}
            <label htmlFor={`${idPrefix}-dtcg-import`}>Importuj DTCG JSON</label>
            <textarea
              id={`${idPrefix}-dtcg-import`}
              className="lh-inspector-textarea"
              rows={3}
              placeholder='{"color":{"brand":{"$type":"color","$value":"#5849d5"}}}'
              value={dtcgImportText}
              onChange={(e) => setDtcgImportText(e.currentTarget.value)}
            />
            <button
              type="button"
              className="lh-inspector-button"
              disabled={dtcgImportText.trim().length === 0}
              onClick={handleImportDtcg}
            >
              Importuj tokeny DTCG
            </button>
            {dtcgImportDiag.length > 0 && (
              <ul className="lh-library-warnings">
                {dtcgImportDiag.map((d, idx) => (
                  <li key={idx}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {section === "colors" && (
        <div className="lh-library-section" role="tabpanel" aria-label="Color tokens">
          <h3>Color tokens</h3>
          <ul className="lh-library-list">
            {colorTokens.map((token) => {
              const lRes = resolveToken(document.tokens, token.id, "light");
              const dRes = resolveToken(document.tokens, token.id, "dark");
              const lHex =
                lRes.ok && lRes.value.typed.kind === "color"
                  ? colorValueToHex(lRes.value.typed.value)
                  : null;
              const dHex =
                dRes.ok && dRes.value.typed.kind === "color"
                  ? colorValueToHex(dRes.value.typed.value)
                  : lHex;
              const usage = tokenUsage(document, token.id);
              return (
                <li key={token.id.value} className="lh-library-token-item">
                  <button
                    type="button"
                    className={`lh-library-row ${colorEditId === token.id.value ? "lh-library-row--active" : ""}`}
                    onClick={() => loadColorForEdit(token)}
                  >
                    <span className="lh-library-swatches">
                      <span
                        className="lh-library-swatch"
                        style={lHex ? { backgroundColor: lHex } : undefined}
                        title={`Light: ${lHex ?? "brak wartości (błąd rozwiązania)"}`}
                      />
                      <span
                        className="lh-library-swatch"
                        style={dHex ? { backgroundColor: dHex } : undefined}
                        title={`Dark: ${dHex ?? "brak wartości (błąd rozwiązania)"}`}
                      />
                    </span>
                    <span>{token.name}</span>
                    <span className="lh-library-meta">
                      {artworkTheme === "dark"
                        ? (dHex ?? "brak wartości")
                        : (lHex ?? "brak wartości")}
                      {token.alias ? " · alias" : ""}
                      {` · ${usage.node_bindings.length} bound`}
                    </span>
                  </button>
                  {selectedNode && (
                    <button
                      type="button"
                      className="lh-inspector-button"
                      onClick={() => bindSelectedNode("fill", token.id.value)}
                    >
                      Bind fill
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <form className="lh-library-form" onSubmit={submitColorToken}>
            <span className="lh-inspector-group-label">
              {colorEditId ? "Edytuj token koloru" : "Nowy token koloru"}
            </span>
            <label htmlFor={`${idPrefix}-color-name`}>Nazwa tokenu koloru</label>
            <input
              id={`${idPrefix}-color-name`}
              className="lh-inspector-input"
              value={colorName}
              onChange={(e) => setColorName(e.currentTarget.value)}
              placeholder="np. semantic.brand"
            />
            <label htmlFor={`${idPrefix}-color-alias`}>Alias do tokenu koloru (opcjonalnie)</label>
            <select
              id={`${idPrefix}-color-alias`}
              className="lh-inspector-input"
              value={colorAliasId}
              onChange={(e) => setColorAliasId(e.currentTarget.value)}
            >
              <option value="">Brak (wartość bezpośrednia)</option>
              {renderAliasOptions("color", colorEditId)}
            </select>
            {!colorAliasId && (
              <>
                <div className="lh-inspector-grid">
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-color-light`}>Light hex</label>
                    <input
                      id={`${idPrefix}-color-light`}
                      className="lh-inspector-input"
                      value={colorLightHex}
                      onChange={(e) => setColorLightHex(e.currentTarget.value)}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-color-dark`}>Dark hex</label>
                    <input
                      id={`${idPrefix}-color-dark`}
                      className="lh-inspector-input"
                      disabled={!colorHasDarkMode}
                      value={colorDarkHex}
                      onChange={(e) => setColorDarkHex(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <label className="lh-library-check">
                  <input
                    type="checkbox"
                    checked={colorHasDarkMode}
                    onChange={(e) => setColorHasDarkMode(e.currentTarget.checked)}
                  />
                  Osobna wartość dla Artwork Dark
                </label>
                {!colorHasDarkMode && (
                  <p className="lh-library-warning">
                    Brak trybu Dark — w trybie Dark zostanie użyta wartość Light jako fallback.
                  </p>
                )}
              </>
            )}

            <div className="lh-library-contrast" data-testid="color-contrast-preview">
              <label htmlFor={`${idPrefix}-contrast-bg`}>Sprawdź kontrast na tle</label>
              <select
                id={`${idPrefix}-contrast-bg`}
                className="lh-inspector-input"
                value={contrastRefTokenId}
                onChange={(e) => setContrastRefTokenId(e.currentTarget.value)}
              >
                <option value="">Domyślne tło płótna (Light / Dark)</option>
                {colorTokens.map((t) => (
                  <option key={t.id.value} value={t.id.value}>
                    {t.name}
                  </option>
                ))}
              </select>
              {colorContrastPreview.light && (
                <p className="lh-inspector-hint">
                  Kontrast Light: {colorContrastPreview.light.ratio.toFixed(2)}:1 (
                  {colorContrastPreview.light.level})
                  {colorContrastPreview.dark
                    ? ` · Dark: ${colorContrastPreview.dark.ratio.toFixed(2)}:1 (${colorContrastPreview.dark.level})`
                    : ""}
                </p>
              )}
              {((colorContrastPreview.light && colorContrastPreview.light.ratio < 4.5) ||
                (colorContrastPreview.dark && colorContrastPreview.dark.ratio < 4.5)) && (
                <p className="lh-library-warning" role="status">
                  Uwaga kontrastowa: w jednym z motywów stosunek kontrastu jest poniżej 4.5:1 (AA).
                </p>
              )}
            </div>

            <div className="lh-inspector-actions">
              <button type="submit" className="lh-inspector-button">
                {colorEditId ? "Zapisz kolor" : "Utwórz kolor"}
              </button>
              {colorEditId && (
                <>
                  <button type="button" className="lh-inspector-button" onClick={resetColorForm}>
                    Nowy
                  </button>
                  <button
                    type="button"
                    className="lh-inspector-button lh-inspector-button--danger"
                    onClick={() => handleDeleteToken(colorEditId, false)}
                  >
                    Usuń
                  </button>
                  {tokenUsage(document, { value: colorEditId }).node_bindings.length +
                    tokenUsage(document, { value: colorEditId }).aliased_by.length >
                    0 && (
                    <button
                      type="button"
                      className="lh-inspector-button lh-inspector-button--danger"
                      onClick={() => handleDeleteToken(colorEditId, true)}
                    >
                      Odepnij i usuń
                    </button>
                  )}
                </>
              )}
            </div>
          </form>
        </div>
      )}

      {section === "typography" && (
        <div className="lh-library-section" role="tabpanel" aria-label="Typography tokens">
          <h3>Typography tokens</h3>
          <ul className="lh-library-list">
            {typoTokens.map((token) => {
              const res = resolveToken(document.tokens, token.id, artworkTheme);
              const label =
                res.ok && res.value.typed.kind === "typography"
                  ? `${res.value.typed.value.font_size} / ${res.value.typed.value.line_height} (${res.value.typed.value.font_weight})`
                  : "invalid";
              const usage = tokenUsage(document, token.id);
              return (
                <li key={token.id.value} className="lh-library-token-item">
                  <button
                    type="button"
                    className={`lh-library-row ${typoEditId === token.id.value ? "lh-library-row--active" : ""}`}
                    onClick={() => loadTypoForEdit(token)}
                  >
                    <span>{token.name}</span>
                    <span className="lh-library-meta">
                      {label} · {usage.node_bindings.length} bound
                    </span>
                  </button>
                  {selectedNode?.kind === "text" && (
                    <button
                      type="button"
                      className="lh-inspector-button"
                      onClick={() => bindSelectedNode("typography", token.id.value)}
                    >
                      Bind text
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <form className="lh-library-form" onSubmit={submitTypoToken}>
            <span className="lh-inspector-group-label">
              {typoEditId ? "Edytuj token typografii" : "Nowy token typografii"}
            </span>
            <label htmlFor={`${idPrefix}-typo-name`}>Nazwa tokenu typografii</label>
            <input
              id={`${idPrefix}-typo-name`}
              className="lh-inspector-input"
              value={typoName}
              onChange={(e) => setTypoName(e.currentTarget.value)}
            />
            <label htmlFor={`${idPrefix}-typo-alias`}>Alias typografii (opcjonalnie)</label>
            <select
              id={`${idPrefix}-typo-alias`}
              className="lh-inspector-input"
              value={typoAliasId}
              onChange={(e) => setTypoAliasId(e.currentTarget.value)}
            >
              <option value="">Brak (wartość bezpośrednia)</option>
              {renderAliasOptions("typography", typoEditId)}
            </select>
            {!typoAliasId && (
              <>
                <label htmlFor={`${idPrefix}-typo-family`}>Rodzina czcionek (Font family)</label>
                <input
                  id={`${idPrefix}-typo-family`}
                  className="lh-inspector-input"
                  value={typoFamily}
                  onChange={(e) => setTypoFamily(e.currentTarget.value)}
                />
                {!isPinnedFamily && typoFamily.trim().length > 0 && (
                  <p className="lh-library-warning" role="status">
                    Brakująca czcionka w silniku CPU ({typoFamily}): rasterizer obsługuje wyłącznie Inter ({PINNED_FONT_ID}).
                  </p>
                )}
                <div className="lh-inspector-grid">
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-typo-size`}>Font size (px)</label>
                    <input
                      id={`${idPrefix}-typo-size`}
                      type="number"
                      className="lh-inspector-input"
                      value={typoSize}
                      onChange={(e) => setTypoSize(e.currentTarget.value)}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-typo-lh`}>Line height (px)</label>
                    <input
                      id={`${idPrefix}-typo-lh`}
                      type="number"
                      className="lh-inspector-input"
                      value={typoLineHeight}
                      onChange={(e) => setTypoLineHeight(e.currentTarget.value)}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-typo-weight`}>Weight</label>
                    <input
                      id={`${idPrefix}-typo-weight`}
                      type="number"
                      className="lh-inspector-input"
                      value={typoWeight}
                      onChange={(e) => setTypoWeight(e.currentTarget.value)}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-typo-ls`}>Letter spacing (px)</label>
                    <input
                      id={`${idPrefix}-typo-ls`}
                      type="number"
                      className="lh-inspector-input"
                      value={typoLetterSpacing}
                      onChange={(e) => setTypoLetterSpacing(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <div
                  className="lh-library-type-preview"
                  style={{
                    fontFamily: typoFamily || "Inter",
                    fontSize: `${Math.max(10, Math.min(40, Number.parseFloat(typoSize) || 14))}px`,
                    lineHeight: `${Math.max(12, Math.min(56, Number.parseFloat(typoLineHeight) || 21))}px`,
                    fontWeight: Number.parseInt(typoWeight, 10) || 400,
                    letterSpacing: `${Number.parseFloat(typoLetterSpacing) || 0}px`,
                  }}
                >
                  Aa Bb Cc — Podgląd tekstu próbnego
                </div>
              </>
            )}
            <div className="lh-inspector-actions">
              <button type="submit" className="lh-inspector-button">
                {typoEditId ? "Zapisz typografię" : "Utwórz typografię"}
              </button>
              {typoEditId && (
                <>
                  <button type="button" className="lh-inspector-button" onClick={resetTypoForm}>
                    Nowy
                  </button>
                  <button
                    type="button"
                    className="lh-inspector-button lh-inspector-button--danger"
                    onClick={() => handleDeleteToken(typoEditId, false)}
                  >
                    Usuń
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}

      {section === "spacing" && (
        <div className="lh-library-section" role="tabpanel" aria-label="Spacing and radius">
          <h3>Spacing & radius</h3>
          <ul className="lh-library-list">
            {metricTokens.map((token) => {
              const res = resolveToken(document.tokens, token.id, artworkTheme);
              const px =
                res.ok &&
                (res.value.typed.kind === "spacing" || res.value.typed.kind === "radius")
                  ? `${res.value.typed.value}px`
                  : "?";
              const usage = tokenUsage(document, token.id);
              return (
                <li key={token.id.value} className="lh-library-token-item">
                  <button
                    type="button"
                    className={`lh-library-row ${metricEditId === token.id.value ? "lh-library-row--active" : ""}`}
                    onClick={() => loadMetricForEdit(token)}
                  >
                    <span>{token.name}</span>
                    <span className="lh-library-meta">
                      {token.kind.kind} · {px} · {usage.node_bindings.length} ref
                    </span>
                  </button>
                  {selectedNode && token.kind.kind === "spacing" && (
                    <button
                      type="button"
                      className="lh-inspector-button"
                      onClick={() => bindSelectedNode("gap", token.id.value)}
                    >
                      Bind gap
                    </button>
                  )}
                  {selectedNode && token.kind.kind === "radius" && (
                    <button
                      type="button"
                      className="lh-inspector-button"
                      onClick={() => bindSelectedNode("radius", token.id.value)}
                    >
                      Bind radius
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <form className="lh-library-form" onSubmit={submitMetricToken}>
            <span className="lh-inspector-group-label">
              {metricEditId ? "Edytuj token spacing/radius" : "Nowy token spacing/radius"}
            </span>
            <label htmlFor={`${idPrefix}-metric-kind`}>Kategoria</label>
            <select
              id={`${idPrefix}-metric-kind`}
              className="lh-inspector-input"
              disabled={Boolean(metricEditId)}
              value={metricKind}
              onChange={(e) => {
                setMetricKind(e.currentTarget.value as "spacing" | "radius");
                setMetricAliasId("");
              }}
            >
              <option value="spacing">spacing</option>
              <option value="radius">radius</option>
            </select>
            <label htmlFor={`${idPrefix}-metric-name`}>Nazwa tokenu</label>
            <input
              id={`${idPrefix}-metric-name`}
              className="lh-inspector-input"
              value={metricName}
              onChange={(e) => setMetricName(e.currentTarget.value)}
            />
            <label htmlFor={`${idPrefix}-metric-alias`}>Alias (opcjonalnie)</label>
            <select
              id={`${idPrefix}-metric-alias`}
              className="lh-inspector-input"
              value={metricAliasId}
              onChange={(e) => setMetricAliasId(e.currentTarget.value)}
            >
              <option value="">Brak (wartość bezpośrednia)</option>
              {renderAliasOptions(metricKind, metricEditId)}
            </select>
            {!metricAliasId && (
              <>
                <label htmlFor={`${idPrefix}-metric-value`}>Wartość (px, ≥ 0)</label>
                <input
                  id={`${idPrefix}-metric-value`}
                  type="number"
                  className="lh-inspector-input"
                  value={metricValue}
                  onChange={(e) => setMetricValue(e.currentTarget.value)}
                />
              </>
            )}
            <div className="lh-inspector-actions">
              <button type="submit" className="lh-inspector-button">
                {metricEditId ? "Zapisz token" : "Utwórz token"}
              </button>
              {metricEditId && (
                <>
                  <button type="button" className="lh-inspector-button" onClick={resetMetricForm}>
                    Nowy
                  </button>
                  <button
                    type="button"
                    className="lh-inspector-button lh-inspector-button--danger"
                    onClick={() => handleDeleteToken(metricEditId, false)}
                  >
                    Usuń
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}

      {section === "components" && (
        <ComponentLibrarySection
          document={document}
          pageId={pageId}
          selectedNode={selectedNode}
          onCommand={onCommand}
          onPreview={onPreview}
          onSelectionChange={onSelectionChange}
          report={report}
        />
      )}

      {status && (
        <p
          className={
            status.isError ? "lh-inspector-status lh-inspector-status--error" : "lh-inspector-status"
          }
          role={status.isError ? "alert" : "status"}
        >
          {status.text}
        </p>
      )}
    </div>
  );
};
