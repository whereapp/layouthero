import * as React from "react";
import {
  STARTER_KITS,
  inspectKitAssetsAndRecovery,
  type StarterKitId,
} from "../kits/starterKits";

export type StarterSelection = "blank" | StarterKitId;

export interface StarterTemplatePickerProps {
  selected: StarterSelection;
  onSelect: (selection: StarterSelection) => void;
}

export const StarterTemplatePicker: React.FC<StarterTemplatePickerProps> = ({
  selected,
  onSelect,
}) => {
  const selectedKit = selected === "blank" ? null : STARTER_KITS.find((k) => k.id === selected) ?? null;
  const inspection = React.useMemo(() => {
    if (!selectedKit) return null;
    const available = new Set(selectedKit.assets.map((a) => a.sha256));
    return inspectKitAssetsAndRecovery(selectedKit.document, available);
  }, [selectedKit]);

  return (
    <section className="lh-starter-picker" aria-label="Szablony startowe (Screen 09)">
      <div className="lh-starter-header">
        <h2>Punkt startowy projektu</h2>
        <p className="lh-hint">
          Wybierz pusty projekt lub jeden z 3 edytowalnych zestawów startowych. Kopia dostaje nowe identyfikatory, a szablon bazowy pozostaje niezmieniony.
        </p>
      </div>

      <div className="lh-starter-grid" role="radiogroup" aria-label="Wybór szablonu">
        <button
          type="button"
          role="radio"
          aria-checked={selected === "blank"}
          data-testid="starter-option-blank"
          className={`lh-starter-card ${selected === "blank" ? "lh-starter-card--active" : ""}`}
          onClick={() => onSelect("blank")}
        >
          <strong>Pusty projekt</strong>
          <span className="lh-starter-meta">Domyślny · Bez konta i bez AI</span>
          <span className="lh-starter-desc">Czysta strona startowa gotowa do ręcznej edycji.</span>
        </button>

        {STARTER_KITS.map((kit) => (
          <button
            key={kit.id}
            type="button"
            role="radio"
            aria-checked={selected === kit.id}
            data-testid={`starter-option-${kit.id}`}
            className={`lh-starter-card ${selected === kit.id ? "lh-starter-card--active" : ""}`}
            onClick={() => onSelect(kit.id)}
          >
            <strong>{kit.name}</strong>
            <span className="lh-starter-meta">
              {kit.category} · {kit.platform}
            </span>
            <span className="lh-starter-desc">{kit.description}</span>
            <span className="lh-starter-meta">
              Atrybucja: {kit.attribution} ({kit.license})
            </span>
          </button>
        ))}
      </div>

      {selectedKit && inspection ? (
        <div className="lh-starter-preview" data-testid="starter-preview-panel">
          <div className="lh-starter-preview-head">
            <div>
              <h3>Podgląd szablonu: {selectedKit.name}</h3>
              <p className="lh-starter-meta">
                Platforma: {selectedKit.platform} · Atrybucja: {selectedKit.attribution} · Licencja: {selectedKit.license} · Wersja: {selectedKit.version}
              </p>
            </div>
          </div>

          <dl className="lh-starter-stats">
            <div>
              <dt>Ekrany</dt>
              <dd>{selectedKit.screenSummary.join(", ")}</dd>
            </div>
            <div>
              <dt>Zależności</dt>
              <dd>
                {inspection.dependencies.nodeCount} warstw · {inspection.dependencies.tokenCount} tokenów · {inspection.dependencies.componentCount} komponent ({inspection.dependencies.instanceCount} instancja) · {inspection.dependencies.assetCount} zasób SVG
              </dd>
            </div>
            <div>
              <dt>Breakpointy</dt>
              <dd>{selectedKit.breakpoints.map((w) => `${w} px`).join(" / ")}</dd>
            </div>
          </dl>

          {inspection.diagnostics.length > 0 ? (
            <ul className="lh-starter-diagnostics" role="alert">
              {inspection.diagnostics.map((diag, index) => (
                <li key={`${diag.code}-${index}`}>
                  <strong>{diag.code}:</strong> {diag.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="lh-starter-ok" role="status">
              Wszystkie zasoby i zależności szablonu są zweryfikowane.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
};
