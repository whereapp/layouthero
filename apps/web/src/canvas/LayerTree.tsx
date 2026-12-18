import * as React from "react";
import type { ApplyResult, CommandResult, Document, PreviewResult } from "@layouthero/core";
import { Button } from "../components/Button.tsx";
import "./canvas.css";
import { moveNodeOrderCommand } from "./nodeCommand.ts";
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
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [query, setQuery] = React.useState("");
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState("");

  React.useEffect(() => {
    setQuery("");
    setStatus("");
    setActiveId(null);
  }, [pageId]);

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
    const walk = (id: string, level: number) => {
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
      });
      if (
        includableChildren.length > 0 &&
        (filterActive || expanded[id] !== false)
      ) {
        for (const child of includableChildren) walk(child.value, level + 1);
      }
    };
    for (const root of page.ordered_root_ids) walk(root.value, 1);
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
  if (page.nodes.length === 0) {
    return <p>No layers on this page.</p>;
  }

  const active = rows.length > 0 ? rows[activeIndex]! : null;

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
        setExpanded((prev) => ({ ...prev, [row.id]: true }));
      } else {
        setActiveId(rows[Math.min(rows.length - 1, activeIndex + 1)]!.id);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (row.expandable && !filterActive && expanded[row.id] !== false) {
        setExpanded((prev) => ({ ...prev, [row.id]: false }));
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
          className="lh-layer-tree"
          role="tree"
          aria-label="Layers"
          aria-describedby={`${baseId}-hint`}
          data-autofocus="true"
          tabIndex={0}
          aria-activedescendant={`${baseId}-${active!.id}`}
          onKeyDown={onKeyDown}
        >
          {rows.map((row, index) => {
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
                <span>{row.name}</span>
                {flags ? <span className="lh-layer-flag">{flags}</span> : null}
              </div>
            );
          })}
        </div>
      )}
      <p id={`${baseId}-hint`} className="lh-layer-hint">
        Alt+↑/Alt+↓ zmienia kolejność wśród rodzeństwa.
      </p>
      <p className="lh-layer-status" role="status">{status}</p>
    </div>
  );
};
