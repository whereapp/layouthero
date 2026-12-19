import * as React from "react";
import type { ApplyResult, CommandResult, Document, PreviewResult } from "@layouthero/core";
import { Button } from "../components/Button.tsx";
import "./canvas.css";
import { moveNodeOrderCommand } from "./nodeCommand.ts";
import {
  MAX_PAGE_NAME_LENGTH,
  createSectionCommand,
  deleteSectionCommand,
  renameSectionCommand,
  setSectionFramesCommand,
  validateSectionName,
} from "./pageCommand.ts";
import {
  describeSelectionBlock,
  selectionBlock,
  type SelectBlockReason,
} from "./selection.ts";
import type { CanvasBatch } from "./types.ts";

export interface LayerTreeProps {
  document: Document;
  pageId: string;
  selection: readonly string[];
  onSelectionChange: (ids: string[]) => void;
  onCommand?: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onStatus?: (message: string) => void;
}

interface Row {
  id: string;
  name: string;
  kind: string;
  level: number;
  expandable: boolean;
  locked: boolean;
  hidden: boolean;
  context: boolean;
  selectable: boolean;
  reason: SelectBlockReason | null;
  /** 1-based position among the row's visible siblings. */
  siblingPos: number;
  siblingCount: number;
}

/** Rows above this count are windowed. Smaller trees stay fully mounted for existing keyboard tests. */
const LAYER_VIRTUALIZE_MIN_ROWS = 41;
const LAYER_WINDOW_ROWS = 24;
const LAYER_ROW_ESTIMATE_PX = 32;

function isDescendantOf(
  nodes: ReadonlyArray<{ id: { value: string }; parent_id: { value: string } | null }>,
  ancestorId: string,
  nodeId: string,
): boolean {
  const byId = new Map(nodes.map((node) => [node.id.value, node]));
  const seen = new Set<string>();
  let current = byId.get(nodeId);
  while (current?.parent_id) {
    if (seen.has(current.id.value)) return false;
    seen.add(current.id.value);
    if (current.parent_id.value === ancestorId) return true;
    current = byId.get(current.parent_id.value);
  }
  return false;
}

function normalizeLayerName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export const LayerTree: React.FC<LayerTreeProps> = ({
  document,
  pageId,
  selection,
  onSelectionChange,
  onCommand,
  onPreview,
  onStatus,
}) => {
  const page = document.manifest.pages.find((item) => item.id.value === pageId) ?? null;
  const baseId = React.useId();
  const filterInputRef = React.useRef<HTMLInputElement>(null);
  const treeRef = React.useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [query, setQuery] = React.useState("");
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState("");
  const [renamingSectionId, setRenamingSectionId] = React.useState<string | null>(null);
  const [sectionDraftName, setSectionDraftName] = React.useState("");
  const sectionRenameInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setQuery("");
    setStatus("");
    setActiveId(null);
    setRenamingSectionId(null);
    setSectionDraftName("");
  }, [pageId]);

  React.useEffect(() => {
    if (!renamingSectionId) return;
    sectionRenameInputRef.current?.focus();
    sectionRenameInputRef.current?.select();
  }, [renamingSectionId]);

  React.useEffect(() => {
    if (!page) return;
    setExpanded((prev) => {
      const next = { ...prev };
      for (const node of page.nodes) {
        if (node.children.length > 0 && next[node.id.value] === undefined) {
          next[node.id.value] = true;
        }
      }
      return next;
    });
  }, [page]);

  const filterText = query.trim();
  const filterActive = filterText.length > 0;

  const rows = React.useMemo<Row[]>(() => {
    if (!page) return [];
    const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
    let included: Set<string> | null = null;
    let matched: Set<string> | null = null;
    if (filterActive) {
      const needle = normalizeLayerName(filterText);
      included = new Set<string>();
      matched = new Set<string>();
      for (const node of page.nodes) {
        if (!normalizeLayerName(node.name).includes(needle)) continue;
        matched.add(node.id.value);
        const seen = new Set<string>();
        let current: typeof node | undefined = node;
        while (current && !seen.has(current.id.value)) {
          seen.add(current.id.value);
          included.add(current.id.value);
          current = current.parent_id ? byId.get(current.parent_id.value) : undefined;
        }
      }
    }

    const list: Row[] = [];
    const walk = (id: string, level: number, siblingPos: number, siblingCount: number) => {
      if (included && !included.has(id)) return;
      const node = byId.get(id);
      if (!node) return;
      const includableChildren = included
        ? node.children.filter((child) => included.has(child.value))
        : node.children;
      const block = selectionBlock(page, id);
      list.push({
        id,
        name: node.name,
        kind: node.kind,
        level,
        expandable: includableChildren.length > 0,
        locked: node.locked,
        hidden: !node.visible,
        context: Boolean(matched && !matched.has(id)),
        selectable: block.ok,
        reason: block.ok ? null : block.reason,
        siblingPos,
        siblingCount,
      });
      if (
        includableChildren.length > 0 &&
        (filterActive || expanded[id] !== false)
      ) {
        includableChildren.forEach((child, index) =>
          walk(child.value, level + 1, index + 1, includableChildren.length),
        );
      }
    };
    page.ordered_root_ids.forEach((root, index) =>
      walk(root.value, 1, index + 1, page.ordered_root_ids.length),
    );
    return list;
  }, [page, expanded, filterActive, filterText]);

  const foundActiveIndex = activeId ? rows.findIndex((row) => row.id === activeId) : -1;
  const activeIndex = foundActiveIndex >= 0 ? foundActiveIndex : 0;

  React.useEffect(() => {
    if (selection.length !== 1) return;
    const selectedId = selection[0]!;
    if (rows.some((row) => row.id === selectedId)) {
      setActiveId(selectedId);
    }
  }, [selection, rows]);

  const report = React.useCallback(
    (message: string) => {
      setStatus(message);
      onStatus?.(message);
    },
    [onStatus],
  );

  const activate = React.useCallback(
    (row: Row) => {
      if (!page) return;
      if (!row.selectable && row.reason) {
        report(describeSelectionBlock(page, row.id, row.reason));
        return;
      }
      if (!row.selectable) return;
      onSelectionChange([row.id]);
      report(`Selected ${row.name}.`);
    },
    [onSelectionChange, page, report],
  );

  const setRowExpanded = React.useCallback(
    (rowId: string, open: boolean) => {
      setExpanded((prev) => ({ ...prev, [rowId]: open }));
      if (!open && page && activeId && activeId !== rowId && isDescendantOf(page.nodes, rowId, activeId)) {
        setActiveId(rowId);
      }
      treeRef.current?.focus();
    },
    [activeId, page],
  );

  const reorder = React.useCallback(
    (row: Row, delta: -1 | 1) => {
      if (!page) return;
      if (!row.selectable && row.reason) {
        report(describeSelectionBlock(page, row.id, row.reason));
        return;
      }
      if (!onCommand) {
        report("Layer reordering is not connected.");
        return;
      }
      const node = page.nodes.find((item) => item.id.value === row.id);
      if (!node) return;
      const container = node.parent_id
        ? page.nodes.find((item) => item.id.value === node.parent_id!.value)?.children ?? []
        : page.ordered_root_ids;
      const currentIndex = container.findIndex((item) => item.value === row.id);
      const nextIndex = currentIndex + delta;
      if (currentIndex < 0 || nextIndex < 0 || nextIndex >= container.length) {
        report(`${row.name} is already at the ${delta < 0 ? "back" : "front"} of its siblings.`);
        return;
      }
      const built = moveNodeOrderCommand({
        document,
        pageId,
        id: row.id,
        newIndex: nextIndex,
      });
      if (!built.ok) {
        report(built.message);
        return;
      }
      if (onPreview) {
        const preview = onPreview(built.batch);
        if (!preview.ok) {
          report(preview.error.message);
          return;
        }
      }
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        report(applied.error.message);
        return;
      }
      onSelectionChange([row.id]);
      report(`Moved ${row.name} ${delta < 0 ? "backward" : "forward"}.`);
    },
    [document, onCommand, onPreview, onSelectionChange, page, pageId, report],
  );

  if (!page) {
    return <p role="alert">Page {pageId} is not in this document.</p>;
  }

  const sections = page.sections ?? [];
  const selectedFrameIds = selection.filter((id) => {
    const node = page.nodes.find((item) => item.id.value === id);
    return node?.kind === "frame";
  });
  const sectionByFrameId = new Map<string, string>();
  for (const sec of sections) {
    for (const fid of sec.frame_ids) {
      sectionByFrameId.set(fid.value, sec.name);
    }
  }

  const runSectionBatch = (
    built: { ok: true; sectionId: string; batch: CanvasBatch } | { ok: false; message: string },
    successMessage: string,
  ): boolean => {
    if (!built.ok) {
      report(built.message);
      return false;
    }
    if (!onCommand) {
      report("Section editing is not connected.");
      return false;
    }
    if (onPreview) {
      const preview = onPreview(built.batch);
      if (!preview.ok) {
        report(preview.error.message);
        return false;
      }
    }
    const applied = onCommand(built.batch);
    if (!applied.ok) {
      report(applied.error.message);
      return false;
    }
    report(successMessage);
    return true;
  };

  const handleCreateSection = () => {
    const built = createSectionCommand({
      document,
      pageId,
      frameIds: selectedFrameIds,
    });
    runSectionBatch(
      built,
      selectedFrameIds.length > 0
        ? `Utworzono sekcję dla ${selectedFrameIds.length} ramek.`
        : "Utworzono nową sekcję.",
    );
  };

  const handleSubmitSectionRename = (event: React.FormEvent, sectionId: string) => {
    event.preventDefault();
    const validated = validateSectionName(sectionDraftName);
    if (!validated.ok) {
      report(validated.message);
      return;
    }
    const built = renameSectionCommand({
      document,
      pageId,
      sectionId,
      name: validated.name,
    });
    if (runSectionBatch(built, `Zmieniono nazwę sekcji na ${validated.name}.`)) {
      setRenamingSectionId(null);
    }
  };

  const renderSections = () =>
    onCommand || sections.length > 0 ? (
      <section className="lh-page-sections" aria-label="Sekcje strony">
        <div className="lh-page-sections-head">
          <span className="lh-page-sections-title">Sekcje ({sections.length})</span>
          {onCommand ? (
            <Button
              type="button"
              variant="ghost"
              size="compact"
              onClick={handleCreateSection}
              aria-label="Nowa sekcja"
            >
              Nowa sekcja
            </Button>
          ) : null}
        </div>
        {sections.length === 0 ? (
          <p className="lh-layer-hint">Brak sekcji. Zaznacz ramki i utwórz sekcję.</p>
        ) : (
          <ul className="lh-page-sections-list">
            {sections.map((section) => {
              const frames = section.frame_ids
                .map((fid) => page.nodes.find((n) => n.id.value === fid.value))
                .filter((n): n is NonNullable<typeof n> => Boolean(n));
              const isRenaming = renamingSectionId === section.id.value;
              return (
                <li
                  key={section.id.value}
                  className="lh-page-section-card"
                  data-section-id={section.id.value}
                >
                  {isRenaming ? (
                    <form
                      className="lh-page-section-rename"
                      onSubmit={(event) => handleSubmitSectionRename(event, section.id.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          setRenamingSectionId(null);
                        }
                      }}
                    >
                      <label className="lh-sr-only" htmlFor={`${baseId}-sec-${section.id.value}`}>
                        Nazwa sekcji
                      </label>
                      <input
                        ref={sectionRenameInputRef}
                        id={`${baseId}-sec-${section.id.value}`}
                        className="lh-layer-filter-input"
                        value={sectionDraftName}
                        maxLength={MAX_PAGE_NAME_LENGTH}
                        onChange={(event) => setSectionDraftName(event.currentTarget.value)}
                      />
                      <Button type="submit" variant="primary" size="compact">
                        Zapisz sekcję
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="compact"
                        onClick={() => setRenamingSectionId(null)}
                      >
                        Anuluj
                      </Button>
                    </form>
                  ) : (
                    <div className="lh-page-section-row">
                      <button
                        type="button"
                        className="lh-button lh-button--ghost lh-button--compact"
                        aria-label={`Wybierz ramki sekcji ${section.name}`}
                        disabled={frames.length === 0}
                        onClick={() => onSelectionChange(frames.map((frame) => frame.id.value))}
                      >
                        {section.name} ({frames.length})
                      </button>
                      {onCommand ? (
                        <div className="lh-page-section-actions">
                          <Button
                            type="button"
                            variant="ghost"
                            size="compact"
                            aria-label={`Zmień nazwę sekcji ${section.name}`}
                            onClick={() => {
                              setRenamingSectionId(section.id.value);
                              setSectionDraftName(section.name);
                            }}
                          >
                            Zmień nazwę
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="compact"
                            disabled={selectedFrameIds.length === 0}
                            aria-label={`Dodaj zaznaczone ramki do sekcji ${section.name}`}
                            onClick={() => {
                              const merged = [
                                ...new Set([
                                  ...section.frame_ids.map((id) => id.value),
                                  ...selectedFrameIds,
                                ]),
                              ];
                              runSectionBatch(
                                setSectionFramesCommand({
                                  document,
                                  pageId,
                                  sectionId: section.id.value,
                                  frameIds: merged,
                                }),
                                `Przypisano ramki do sekcji ${section.name}.`,
                              );
                            }}
                          >
                            + Ramki
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="compact"
                            aria-label={`Usuń sekcję ${section.name}`}
                            onClick={() =>
                              runSectionBatch(
                                deleteSectionCommand({
                                  document,
                                  pageId,
                                  sectionId: section.id.value,
                                }),
                                `Usunięto sekcję ${section.name}.`,
                              )
                            }
                          >
                            Usuń
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}
                  {frames.length > 0 ? (
                    <div className="lh-page-section-frames">
                      {frames.map((frame) => (
                        <span key={frame.id.value} className="lh-page-section-chip">
                          <button
                            type="button"
                            className="lh-button lh-button--ghost lh-button--compact"
                            onClick={() => onSelectionChange([frame.id.value])}
                          >
                            {frame.name}
                          </button>
                          {onCommand ? (
                            <button
                              type="button"
                              className="lh-button lh-button--ghost lh-button--compact"
                              aria-label={`Odepnij ${frame.name} z sekcji ${section.name}`}
                              onClick={() =>
                                runSectionBatch(
                                  setSectionFramesCommand({
                                    document,
                                    pageId,
                                    sectionId: section.id.value,
                                    frameIds: section.frame_ids
                                      .map((id) => id.value)
                                      .filter((id) => id !== frame.id.value),
                                  }),
                                  `Odpięto ramkę ${frame.name} od sekcji ${section.name}.`,
                                )
                              }
                            >
                              ×
                            </button>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    ) : null;

  if (page.nodes.length === 0) {
    return (
      <div className="lh-layer-tree-wrap">
        <p>No layers on this page.</p>
        {renderSections()}
        {status ? <p className="lh-layer-status" role="status">{status}</p> : null}
      </div>
    );
  }

  const active = rows.length > 0 ? rows[activeIndex]! : null;
  const virtualized = rows.length >= LAYER_VIRTUALIZE_MIN_ROWS;
  let windowStart = 0;
  let windowEnd = rows.length;
  if (virtualized) {
    windowStart = Math.max(0, activeIndex - Math.floor(LAYER_WINDOW_ROWS / 2));
    windowEnd = Math.min(rows.length, windowStart + LAYER_WINDOW_ROWS);
    windowStart = Math.max(0, windowEnd - LAYER_WINDOW_ROWS);
  }
  const visibleRows = rows.slice(windowStart, windowEnd);

  const clearFilter = () => {
    setQuery("");
    filterInputRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const row = active;
    if (!row) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      event.stopPropagation();
      reorder(row, event.key === "ArrowUp" ? -1 : 1);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveId(rows[Math.min(rows.length - 1, activeIndex + 1)]!.id);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveId(rows[Math.max(0, activeIndex - 1)]!.id);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveId(rows[0]!.id);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveId(rows[rows.length - 1]!.id);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      if (row.expandable && !filterActive && expanded[row.id] === false) {
        setRowExpanded(row.id, true);
      } else {
        setActiveId(rows[Math.min(rows.length - 1, activeIndex + 1)]!.id);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (row.expandable && !filterActive && expanded[row.id] !== false) {
        setRowExpanded(row.id, false);
      } else {
        const node = page.nodes.find((candidate) => candidate.id.value === row.id);
        const parentIndex = rows.findIndex((item) => item.id === node?.parent_id?.value);
        if (parentIndex >= 0) setActiveId(rows[parentIndex]!.id);
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate(row);
    }
  };

  return (
    <div className="lh-layer-tree-wrap">
      <div className="lh-layer-filter">
        <label className="lh-sr-only" htmlFor={`${baseId}-filter`}>
          Filtruj warstwy
        </label>
        <input
          ref={filterInputRef}
          id={`${baseId}-filter`}
          className="lh-layer-filter-input"
          type="search"
          placeholder="Filtruj warstwy…"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query.length > 0) {
              event.preventDefault();
              event.stopPropagation();
              setQuery("");
            }
          }}
        />
        {query.length > 0 ? (
          <Button variant="ghost" size="compact" type="button" onClick={clearFilter}>
            Wyczyść filtr
          </Button>
        ) : null}
      </div>
      <p className="lh-layer-filter-count" aria-live="polite">
        {filterActive
          ? `Pokazano ${rows.length} z ${page.nodes.length} warstw`
          : `Warstwy: ${page.nodes.length}`}
      </p>
      {rows.length === 0 ? (
        <p className="lh-layer-empty">Brak warstw pasujących do filtra.</p>
      ) : (
        <div
          ref={treeRef}
          className="lh-layer-tree"
          role="tree"
          aria-label="Layers"
          aria-describedby={`${baseId}-hint`}
          data-autofocus="true"
          data-virtualized={virtualized ? "true" : "false"}
          data-rendered-rows={visibleRows.length}
          tabIndex={0}
          aria-activedescendant={`${baseId}-${active!.id}`}
          onKeyDown={onKeyDown}
          style={
            virtualized
              ? {
                  paddingTop: windowStart * LAYER_ROW_ESTIMATE_PX,
                  paddingBottom: (rows.length - windowEnd) * LAYER_ROW_ESTIMATE_PX,
                }
              : undefined
          }
        >
          {visibleRows.map((row, offset) => {
            const index = windowStart + offset;
            const flags = [
              row.context ? "context" : null,
              row.locked ? "locked" : null,
              row.hidden ? "hidden" : null,
            ]
              .filter(Boolean)
              .join(", ");
            const rowExpanded = filterActive ? true : expanded[row.id] !== false;
            return (
              <div
                key={row.id}
                id={`${baseId}-${row.id}`}
                role="treeitem"
                data-node-id={row.id}
                data-filter-context={row.context ? "true" : undefined}
                aria-level={row.level}
                aria-posinset={row.siblingPos}
                aria-setsize={row.siblingCount}
                aria-selected={selection.includes(row.id)}
                aria-expanded={row.expandable ? rowExpanded : undefined}
                aria-disabled={row.selectable ? undefined : true}
                aria-label={flags ? `${row.name}, ${row.kind}, ${flags}` : `${row.name}, ${row.kind}`}
                className={
                  index === activeIndex
                    ? `lh-layer-row lh-layer-row--active${row.selectable ? "" : " lh-layer-row--blocked"}${row.context ? " lh-layer-row--context" : ""}`
                    : `lh-layer-row${row.selectable ? "" : " lh-layer-row--blocked"}${row.context ? " lh-layer-row--context" : ""}`
                }
                style={{ paddingLeft: 8 + (row.level - 1) * 16 }}
                onClick={() => {
                  setActiveId(row.id);
                  activate(row);
                }}
              >
                {row.expandable ? (
                  <button
                    type="button"
                    className="lh-layer-toggle"
                    data-testid={`layer-toggle-${row.id}`}
                    tabIndex={-1}
                    aria-label={rowExpanded ? `Zwiń ${row.name}` : `Rozwiń ${row.name}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      event.stopPropagation();
                      setRowExpanded(row.id, !rowExpanded);
                    }}
                  >
                    {rowExpanded ? "▾" : "▸"}
                  </button>
                ) : (
                  <span className="lh-layer-toggle lh-layer-toggle--spacer" aria-hidden="true" />
                )}
                <span>{row.name}</span>
                {sectionByFrameId.has(row.id) ? (
                  <span className="lh-component-group-badge">{sectionByFrameId.get(row.id)}</span>
                ) : null}
                {flags ? <span className="lh-layer-flag">{flags}</span> : null}
              </div>
            );
          })}
        </div>
      )}
      <p id={`${baseId}-hint`} className="lh-layer-hint">
        Alt+↑/Alt+↓ zmienia kolejność wśród rodzeństwa.
      </p>
      {renderSections()}
      <p className="lh-layer-status" role="status">{status}</p>
    </div>
  );
};
