import * as React from "react";
import {
  componentUsage,
  documentDependencyGraph,
  missingVariantCombinations,
  type ApplyResult,
  type CommandResult,
  type Component,
  type ComponentVariant,
  type Document,
  type Node,
  type PreviewResult,
  type VariantAxis,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";
import {
  createComponentFromNodeCommand,
  createInstanceCommand,
  updateComponentCommand,
  type ComponentCommandResult,
} from "./componentCommand.ts";
import { buildLongLabelOverride } from "./componentMatrix.ts";
import { ComponentMatrixSection } from "./ComponentMatrixSection.tsx";

export interface ComponentLibrarySectionProps {
  document: Document;
  pageId: string;
  selectedNode: Node | null;
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onSelectionChange?: (ids: string[]) => void;
  report: (message: string, isError: boolean) => void;
}

export const ComponentLibrarySection: React.FC<ComponentLibrarySectionProps> = ({
  document,
  pageId,
  selectedNode,
  onCommand,
  onPreview,
  onSelectionChange,
  report,
}) => {
  const idPrefix = React.useId();
  const [search, setSearch] = React.useState("");
  const [groupFilter, setGroupFilter] = React.useState("all");
  const [selectedCompId, setSelectedCompId] = React.useState<string | null>(
    document.components[0]?.id.value ?? null,
  );
  const [newCompName, setNewCompName] = React.useState("");
  const [newCompGroup, setNewCompGroup] = React.useState("Actions");

  // Variant axis editor state (Screen 48)
  const [axisName, setAxisName] = React.useState("state");
  const [axisValues, setAxisValues] = React.useState("default, hover, disabled");
  const [axisDefault, setAxisDefault] = React.useState("default");

  // Variant rule editor state (Screen 48)
  const [comboDraft, setComboDraft] = React.useState<Record<string, string>>({});
  const [rulePropKey, setRulePropKey] = React.useState("paint");
  const [rulePropValue, setRulePropValue] = React.useState('{"solid":{"r":59,"g":130,"b":246,"a":255}}');

  // Master edit state
  const [masterName, setMasterName] = React.useState("");
  const [masterGroup, setMasterGroup] = React.useState("");
  const [masterFillHex, setMasterFillHex] = React.useState("#3b82f6");
  const [lastPreviewDiff, setLastPreviewDiff] = React.useState<string | null>(null);

  const selectedComp =
    (selectedCompId
      ? document.components.find((c) => c.id.value === selectedCompId)
      : undefined) ??
    document.components[0] ??
    null;

  React.useEffect(() => {
    if (!selectedComp) return;
    setMasterName(selectedComp.name);
    setMasterGroup(selectedComp.group ?? "");
    const defaults: Record<string, string> = {};
    for (const ax of selectedComp.variant_axes ?? []) {
      defaults[ax.name] = ax.default_value ?? ax.values[0] ?? "";
    }
    setComboDraft(defaults);
    if (selectedComp.overrides_whitelist.length > 0) {
      setRulePropKey(selectedComp.overrides_whitelist[0]!);
    }
  }, [selectedComp?.id.value, selectedComp?.name, selectedComp?.group, selectedComp?.variant_axes]);

  const groups = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of document.components) {
      if (c.group) set.add(c.group);
    }
    return [...set].sort();
  }, [document.components]);

  const filteredComponents = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return document.components.filter((c) => {
      if (groupFilter !== "all" && (c.group ?? "") !== groupFilter) return false;
      if (q.length === 0) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.group ?? "").toLowerCase().includes(q) ||
        c.id.value.toLowerCase().includes(q)
      );
    });
  }, [document.components, groupFilter, search]);

  const depGraph = React.useMemo(() => documentDependencyGraph(document), [document]);

  const runCompCommand = React.useCallback(
    (built: ComponentCommandResult, successMsg: string): boolean => {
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
        const affected = preview.value.diff.affected_instance_ids?.length ?? 0;
        if (affected > 0) {
          setLastPreviewDiff(`Podgląd propagacji: zaktualizowano ${affected} instancji.`);
        } else {
          setLastPreviewDiff(null);
        }
      }
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        report(applied.error.message, true);
        return false;
      }
      report(successMsg, false);
      return true;
    },
    [onCommand, onPreview, report],
  );

  const handleCreateComponent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode) {
      report("Zaznacz warstwę lub ramkę na płótnie, aby utworzyć komponent.", true);
      return;
    }
    const built = createComponentFromNodeCommand({
      document,
      pageId,
      sourceNodeId: selectedNode.id.value,
      name: newCompName || selectedNode.name,
      group: newCompGroup || null,
    });
    if (runCompCommand(built, `Utworzono komponent '${newCompName || selectedNode.name}'.`) && built.ok && built.componentId) {
      setSelectedCompId(built.componentId);
      setNewCompName("");
    }
  };

  const handleInsertInstance = (comp: Component) => {
    const built = createInstanceCommand({
      document,
      pageId,
      componentId: comp.id.value,
    });
    if (runCompCommand(built, `Wstawiono instancję komponentu '${comp.name}'.`) && built.ok && built.instanceId) {
      onSelectionChange?.([built.instanceId]);
    }
  };

  const handleInsertMatrixExample = React.useCallback(
    (comp: Component, combination: Record<string, string>, longLabel: boolean): boolean => {
      const overrides = longLabel ? buildLongLabelOverride(comp) : null;
      const built = createInstanceCommand({
        document,
        pageId,
        componentId: comp.id.value,
        variant: combination,
        ...(longLabel ? { name: `${comp.name} — długa etykieta` } : {}),
        ...(overrides ? { overrides } : {}),
      });
      const ok = runCompCommand(
        built,
        longLabel
          ? `Wstawiono długą etykietę dla '${comp.name}'.`
          : `Wstawiono przykład '${comp.name}'.`,
      );
      if (ok && built.ok && built.instanceId) {
        onSelectionChange?.([built.instanceId]);
      }
      return ok;
    },
    [document, pageId, onSelectionChange, runCompCommand],
  );

  const handleAddAxis = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComp) return;
    const name = axisName.trim();
    const values = axisValues
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (!name || values.length === 0) {
      report("Podaj nazwę osi wariantów oraz co najmniej jedną wartość.", true);
      return;
    }
    const nextAxes: VariantAxis[] = [
      ...(selectedComp.variant_axes ?? []),
      {
        name,
        values,
        default_value: values.includes(axisDefault.trim()) ? axisDefault.trim() : values[0]!,
      },
    ];
    runCompCommand(
      updateComponentCommand({
        document,
        id: selectedComp.id.value,
        patch: { variant_axes: nextAxes },
      }),
      `Dodano oś wariantów '${name}'.`,
    );
  };

  const handleRemoveAxis = (axisToRemove: string) => {
    if (!selectedComp) return;
    const nextAxes = (selectedComp.variant_axes ?? []).filter((a) => a.name !== axisToRemove);
    const nextVariants = (selectedComp.variants ?? []).map((v) => {
      const nextCombo = { ...v.combination };
      delete nextCombo[axisToRemove];
      return { combination: nextCombo, properties: v.properties };
    });
    runCompCommand(
      updateComponentCommand({
        document,
        id: selectedComp.id.value,
        patch: {
          variant_axes: nextAxes.length > 0 ? nextAxes : null,
          variants: nextAxes.length > 0 && nextVariants.length > 0 ? nextVariants : null,
        },
      }),
      `Usunięto oś wariantów '${axisToRemove}'.`,
    );
  };

  const handleAddMissingCombinations = () => {
    if (!selectedComp) return;
    const missing = missingVariantCombinations(selectedComp);
    if (missing.length === 0) return;
    const nextVariants: ComponentVariant[] = [
      ...(selectedComp.variants ?? []),
      ...missing.map((combination) => ({ combination, properties: {} })),
    ];
    runCompCommand(
      updateComponentCommand({
        document,
        id: selectedComp.id.value,
        patch: { variants: nextVariants },
      }),
      `Uzupełniono ${missing.length} brakujących kombinacji wariantów.`,
    );
  };

  const handleAddOrUpdateVariantRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComp) return;
    let parsedVal: unknown;
    try {
      parsedVal = JSON.parse(rulePropValue);
    } catch {
      parsedVal = rulePropValue;
    }
    const comboKey = JSON.stringify(
      Object.keys(comboDraft)
        .sort()
        .map((k) => [k, comboDraft[k]]),
    );
    const existing = selectedComp.variants ?? [];
    const idx = existing.findIndex(
      (v) =>
        JSON.stringify(
          Object.keys(v.combination)
            .sort()
            .map((k) => [k, v.combination[k]]),
        ) === comboKey,
    );
    const nextVariants: ComponentVariant[] = JSON.parse(JSON.stringify(existing)) as ComponentVariant[];
    if (idx >= 0) {
      nextVariants[idx]!.properties[rulePropKey] = parsedVal;
    } else {
      nextVariants.push({
        combination: { ...comboDraft },
        properties: { [rulePropKey]: parsedVal },
      });
    }
    runCompCommand(
      updateComponentCommand({
        document,
        id: selectedComp.id.value,
        patch: { variants: nextVariants },
      }),
      "Zapisano regułę kombinacji wariantu.",
    );
  };

  const handleUpdateMasterMeta = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComp) return;
    const match = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(masterFillHex.trim());
    const nodePatches = match
      ? [
          {
            id: selectedComp.root_node_id,
            patch: {
              paint: {
                kind: "solid" as const,
                r: Number.parseInt(match[1]!, 16),
                g: Number.parseInt(match[2]!, 16),
                b: Number.parseInt(match[3]!, 16),
                a: 255,
              },
            },
          },
        ]
      : undefined;
    runCompCommand(
      updateComponentCommand({
        document,
        id: selectedComp.id.value,
        patch: {
          name: masterName.trim() || selectedComp.name,
          group: masterGroup.trim() || null,
          ...(nodePatches ? { node_patches: nodePatches } : {}),
        },
      }),
      `Zaktualizowano definicję komponentu '${masterName.trim() || selectedComp.name}'.`,
    );
  };

  const missingCombos = selectedComp ? missingVariantCombinations(selectedComp) : [];
  const selectedUsage = selectedComp ? componentUsage(document, selectedComp.id) : null;

  return (
    <div className="lh-library-section" role="tabpanel" aria-label="Component library" data-testid="component-library-section">
      <h3>Component library</h3>

      <div className="lh-component-filter-row">
        <label className="lh-sr-only" htmlFor={`${idPrefix}-comp-search`}>
          Szukaj komponentów
        </label>
        <input
          id={`${idPrefix}-comp-search`}
          type="search"
          className="lh-inspector-input"
          aria-label="Szukaj komponentów"
          placeholder="Szukaj komponentu lub grupy..."
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
        <label className="lh-sr-only" htmlFor={`${idPrefix}-comp-group`}>
          Filtruj grupę komponentów
        </label>
        <select
          id={`${idPrefix}-comp-group`}
          aria-label="Filtruj grupę komponentów"
          className="lh-inspector-input"
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.currentTarget.value)}
        >
          <option value="all">Wszystkie grupy ({document.components.length})</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </div>

      {filteredComponents.length === 0 ? (
        <p className="lh-inspector-hint" data-testid="component-library-empty">
          {document.components.length === 0
            ? "Brak komponentów w bibliotece. Zaznacz warstwę na płótnie i utwórz komponent."
            : "Brak komponentów spełniających kryteria wyszukiwania."}
        </p>
      ) : (
        <ul className="lh-library-list" data-testid="component-library-list">
          {filteredComponents.map((comp) => {
            const usage = componentUsage(document, comp.id);
            const axesCount = comp.variant_axes?.length ?? 0;
            return (
              <li key={comp.id.value} className="lh-library-token-item">
                <button
                  type="button"
                  className={`lh-library-row ${selectedComp?.id.value === comp.id.value ? "lh-library-row--active" : ""}`}
                  onClick={() => setSelectedCompId(comp.id.value)}
                >
                  <span>
                    {comp.name}
                    {comp.group ? <em className="lh-component-group-badge">{comp.group}</em> : null}
                  </span>
                  <span className="lh-library-meta">
                    {axesCount} osi · {usage.instance_ids.length} inst.
                  </span>
                </button>
                <button
                  type="button"
                  className="lh-inspector-button"
                  onClick={() => handleInsertInstance(comp)}
                >
                  Wstaw instancję
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selectedNode && selectedNode.kind !== "instance" && (
        <form className="lh-library-form" onSubmit={handleCreateComponent}>
          <span className="lh-inspector-group-label">Utwórz komponent z zaznaczenia ({selectedNode.name})</span>
          <div className="lh-inspector-grid">
            <div className="lh-inspector-field">
              <label htmlFor={`${idPrefix}-new-comp-name`}>Nazwa komponentu</label>
              <input
                id={`${idPrefix}-new-comp-name`}
                className="lh-inspector-input"
                placeholder={selectedNode.name}
                value={newCompName}
                onChange={(e) => setNewCompName(e.currentTarget.value)}
              />
            </div>
            <div className="lh-inspector-field">
              <label htmlFor={`${idPrefix}-new-comp-group`}>Grupa</label>
              <input
                id={`${idPrefix}-new-comp-group`}
                className="lh-inspector-input"
                value={newCompGroup}
                onChange={(e) => setNewCompGroup(e.currentTarget.value)}
              />
            </div>
          </div>
          <button type="submit" className="lh-inspector-button">
            Utwórz komponent
          </button>
        </form>
      )}

      {selectedComp && selectedUsage && (
        <div className="lh-library-usage-card" data-testid="component-detail-panel">
          <strong>
            {selectedComp.name} ({selectedComp.id.value})
          </strong>
          <p className="lh-inspector-hint">
            Grupa: {selectedComp.group ?? "Brak"} · Użycie: {selectedUsage.instance_ids.length} instancji ·
            Whitelist: {selectedComp.overrides_whitelist.join(", ") || "brak"}
          </p>
          {Object.keys(selectedUsage.count_by_page).length > 0 && (
            <p className="lh-inspector-hint">
              Strony:{" "}
              {Object.entries(selectedUsage.count_by_page)
                .map(([pg, cnt]) => `${pg}: ${cnt}`)
                .join(", ")}
            </p>
          )}
          <p className="lh-inspector-hint">
            Zależności tokenów w dokumencie:{" "}
            {Object.entries(depGraph.tokens_to_components)
              .filter(([, comps]) => comps.includes(selectedComp.id.value))
              .map(([tid]) => tid)
              .join(", ") || "brak"}
          </p>
          {lastPreviewDiff && <p className="lh-inspector-hint">{lastPreviewDiff}</p>}

          <form className="lh-library-form" onSubmit={handleUpdateMasterMeta}>
            <span className="lh-inspector-group-label">Edycja definicji master (propagacja)</span>
            <div className="lh-inspector-grid">
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-master-name`}>Nazwa mastera</label>
                <input
                  id={`${idPrefix}-master-name`}
                  className="lh-inspector-input"
                  value={masterName}
                  onChange={(e) => setMasterName(e.currentTarget.value)}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-master-group`}>Grupa</label>
                <input
                  id={`${idPrefix}-master-group`}
                  className="lh-inspector-input"
                  value={masterGroup}
                  onChange={(e) => setMasterGroup(e.currentTarget.value)}
                />
              </div>
              <div className="lh-inspector-field">
                <label htmlFor={`${idPrefix}-master-fill`}>Kolor bazowy root (hex)</label>
                <input
                  id={`${idPrefix}-master-fill`}
                  className="lh-inspector-input"
                  value={masterFillHex}
                  onChange={(e) => setMasterFillHex(e.currentTarget.value)}
                />
              </div>
            </div>
            <button type="submit" className="lh-inspector-button">
              Zapisz master i propaguj ({selectedUsage.instance_ids.length})
            </button>
          </form>

          <div className="lh-component-variants-editor" data-testid="component-variants-editor">
            <span className="lh-inspector-group-label">Warianty i osie (Screen 48)</span>
            {(selectedComp.variant_axes ?? []).map((ax) => (
              <div key={ax.name} className="lh-library-token-item">
                <span className="lh-inspector-hint">
                  <strong>{ax.name}</strong>: {ax.values.join(", ")} (domyślnie: {ax.default_value ?? ax.values[0]})
                </span>
                <button
                  type="button"
                  className="lh-inspector-button lh-inspector-button--danger"
                  onClick={() => handleRemoveAxis(ax.name)}
                >
                  Usuń oś
                </button>
              </div>
            ))}

            {missingCombos.length > 0 && (
              <div className="lh-library-warning" role="status" data-testid="missing-combinations-alert">
                Brakujące kombinacje wariantów ({missingCombos.length}):{" "}
                {missingCombos.slice(0, 3).map((c) => JSON.stringify(c)).join(", ")}
                <button
                  type="button"
                  className="lh-inspector-button"
                  onClick={handleAddMissingCombinations}
                >
                  Dodaj brakujące kombinacje
                </button>
              </div>
            )}

            <form className="lh-library-form" onSubmit={handleAddAxis}>
              <div className="lh-inspector-grid">
                <div className="lh-inspector-field">
                  <label htmlFor={`${idPrefix}-axis-name`}>Nowa oś</label>
                  <input
                    id={`${idPrefix}-axis-name`}
                    className="lh-inspector-input"
                    value={axisName}
                    onChange={(e) => setAxisName(e.currentTarget.value)}
                  />
                </div>
                <div className="lh-inspector-field">
                  <label htmlFor={`${idPrefix}-axis-values`}>Wartości (po przecinku)</label>
                  <input
                    id={`${idPrefix}-axis-values`}
                    className="lh-inspector-input"
                    value={axisValues}
                    onChange={(e) => setAxisValues(e.currentTarget.value)}
                  />
                </div>
                <div className="lh-inspector-field">
                  <label htmlFor={`${idPrefix}-axis-default`}>Domyślna</label>
                  <input
                    id={`${idPrefix}-axis-default`}
                    className="lh-inspector-input"
                    value={axisDefault}
                    onChange={(e) => setAxisDefault(e.currentTarget.value)}
                  />
                </div>
              </div>
              <button type="submit" className="lh-inspector-button">
                Dodaj oś wariantów
              </button>
            </form>

            {(selectedComp.variant_axes ?? []).length > 0 && (
              <form className="lh-library-form" onSubmit={handleAddOrUpdateVariantRule}>
                <span className="lh-inspector-group-label">Właściwości kombinacji wariantu</span>
                <div className="lh-inspector-grid">
                  {(selectedComp.variant_axes ?? []).map((ax) => (
                    <div key={ax.name} className="lh-inspector-field">
                      <label htmlFor={`${idPrefix}-combo-${ax.name}`}>{ax.name}</label>
                      <select
                        id={`${idPrefix}-combo-${ax.name}`}
                        className="lh-inspector-input"
                        value={comboDraft[ax.name] ?? ax.values[0] ?? ""}
                        onChange={(e) => {
                          const value = e.currentTarget.value;
                          setComboDraft((cur) => ({ ...cur, [ax.name]: value }));
                        }}
                      >
                        {ax.values.map((val) => (
                          <option key={val} value={val}>
                            {val}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                <div className="lh-inspector-grid">
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-rule-key`}>Właściwość</label>
                    <input
                      id={`${idPrefix}-rule-key`}
                      className="lh-inspector-input"
                      value={rulePropKey}
                      onChange={(e) => setRulePropKey(e.currentTarget.value)}
                    />
                  </div>
                  <div className="lh-inspector-field">
                    <label htmlFor={`${idPrefix}-rule-val`}>Wartość (JSON)</label>
                    <input
                      id={`${idPrefix}-rule-val`}
                      className="lh-inspector-input"
                      value={rulePropValue}
                      onChange={(e) => setRulePropValue(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <button type="submit" className="lh-inspector-button">
                  Zapisz regułę wariantu
                </button>
              </form>
            )}
          </div>

          <ComponentMatrixSection
            document={document}
            component={selectedComp}
            onInsertExample={handleInsertMatrixExample}
          />
        </div>
      )}
    </div>
  );
};
