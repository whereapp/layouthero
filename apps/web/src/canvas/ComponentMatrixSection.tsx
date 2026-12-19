import * as React from "react";
import type { Component, Document } from "@layouthero/core";
import {
  MATRIX_MODES,
  MATRIX_SIZES,
  buildComponentMatrix,
  paintToCss,
  type ComponentMatrixCell,
} from "./componentMatrix.ts";

export interface ComponentMatrixSectionProps {
  document: Document;
  component: Component;
  onInsertExample: (
    component: Component,
    combination: Record<string, string>,
    longLabel: boolean,
  ) => boolean;
}

interface LastInserted {
  label: string;
  longLabel: boolean;
  via: "keyboard" | "pointer";
  ok: boolean;
}

export const ComponentMatrixSection: React.FC<ComponentMatrixSectionProps> = ({
  document,
  component,
  onInsertExample,
}) => {
  const cells = React.useMemo(
    () => buildComponentMatrix(document, component),
    [document, component],
  );
  const [lastInserted, setLastInserted] = React.useState<LastInserted | null>(null);

  React.useEffect(() => {
    setLastInserted(null);
  }, [component.id.value]);

  const activate = React.useCallback(
    (
      cell: ComponentMatrixCell,
      longLabel: boolean,
      via: "keyboard" | "pointer",
    ) => {
      const ok = onInsertExample(component, cell.combination, longLabel);
      setLastInserted({ label: cell.label, longLabel, via, ok });
    },
    [component, onInsertExample],
  );

  const supportedCount = cells.filter((cell) => cell.supported).length;
  const disallowedCount = cells.length - supportedCount;

  return (
    <section
      className="lh-component-matrix"
      data-testid="component-matrix"
      aria-label="Macierz komponentu"
    >
      <div className="lh-component-matrix-head">
        <strong>Macierz komponentu — galeria stanów</strong>
        <p className="lh-inspector-hint" data-testid="component-matrix-summary">
          {component.name}: {supportedCount} wspieranych kombinacji
          {disallowedCount > 0 ? `, ${disallowedCount} niedozwolonych` : ""}. Rozmiary S/M/L,
          tryby Light/Dark, długa etykieta i obsługa z klawiatury (Enter/Spacja).
        </p>
      </div>

      <div className="lh-component-matrix-grid">
        {cells.map((cell) => {
          if (!cell.supported) {
            return (
              <div
                key={cell.label}
                className="lh-component-matrix-cell lh-component-matrix-cell--disallowed"
                data-testid="component-matrix-cell"
                data-supported="false"
                data-combination={cell.label}
                role="note"
              >
                <strong>Niedozwolona kombinacja: {cell.label}</strong>
                <p className="lh-inspector-hint" data-testid="component-matrix-reason">
                  {cell.error ?? "Brak reguły wariantu dla tej kombinacji."}
                </p>
              </div>
            );
          }
          return (
            <article
              key={cell.label}
              className="lh-component-matrix-cell"
              data-testid="component-matrix-cell"
              data-supported="true"
              data-combination={cell.label}
            >
              <header className="lh-component-matrix-cell-head">
                <strong>{cell.label}</strong>
                <span className="lh-component-matrix-badge">wspierana</span>
              </header>

              <div
                className="lh-component-matrix-sizes"
                data-testid="component-matrix-sizes"
                aria-label={`Rozmiary dla ${cell.label}`}
              >
                {MATRIX_SIZES.map((size) => (
                  <span
                    key={size.id}
                    className="lh-component-matrix-size"
                    data-size={size.id}
                    style={{
                      background: paintToCss(cell.lightPaint),
                      fontSize: `${Math.round(11 * size.scale)}px`,
                      padding: `${Math.round(4 * size.scale)}px ${Math.round(8 * size.scale)}px`,
                    }}
                  >
                    {size.label}: {cell.standardLabel}
                  </span>
                ))}
              </div>

              <div
                className="lh-component-matrix-modes"
                data-testid="component-matrix-modes"
                aria-label={`Tryby dla ${cell.label}`}
              >
                {MATRIX_MODES.map((mode) => (
                  <span
                    key={mode.id}
                    className={`lh-component-matrix-mode lh-component-matrix-mode--${mode.id}`}
                    data-mode={mode.id}
                    style={{
                      background: paintToCss(mode.id === "light" ? cell.lightPaint : cell.darkPaint),
                    }}
                  >
                    {mode.label}: {cell.standardLabel}
                  </span>
                ))}
              </div>

              <p className="lh-component-matrix-long" data-testid="component-matrix-long-label">
                <span>Długa etykieta:</span> {cell.longLabel}
              </p>

              <div className="lh-component-matrix-actions">
                <button
                  type="button"
                  className="lh-inspector-button lh-component-matrix-insert"
                  data-testid="matrix-insert-standard"
                  aria-label={`Wstaw standard dla ${cell.label}`}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      activate(cell, false, "keyboard");
                    }
                  }}
                  onClick={() => activate(cell, false, "pointer")}
                >
                  Wstaw standard
                </button>
                <button
                  type="button"
                  className="lh-inspector-button lh-component-matrix-insert"
                  data-testid="matrix-insert-long"
                  aria-label={`Wstaw długą etykietę dla ${cell.label}`}
                  title={
                    cell.hasLongLabelOverride
                      ? cell.longLabel
                      : "Komponent nie pozwala nadpisać tekstu; instancja zachowa etykietę z szablonu."
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      activate(cell, true, "keyboard");
                    }
                  }}
                  onClick={() => activate(cell, true, "pointer")}
                >
                  Wstaw długą etykietę
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {lastInserted ? (
        <p
          className={
            lastInserted.ok
              ? "lh-inspector-hint"
              : "lh-inspector-status lh-inspector-status--error"
          }
          role={lastInserted.ok ? "status" : "alert"}
          data-testid="component-matrix-status"
          data-via={lastInserted.via}
        >
          {lastInserted.ok ? "Wstawiono przykład" : "Nie udało się wstawić przykładu"}:{" "}
          {lastInserted.label}
          {lastInserted.longLabel ? " (długa etykieta)" : " (standard)"} · klawiatura:{" "}
          {lastInserted.via === "keyboard" ? "tak" : "nie"}
        </p>
      ) : null}
    </section>
  );
};
