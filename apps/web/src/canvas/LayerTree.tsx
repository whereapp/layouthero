import * as React from "react";
import type { Document } from "@layouthero/core";
import "./canvas.css";
import {
  describeSelectionBlock,
  selectionBlock,
  type SelectBlockReason,
} from "./selection.ts";

export interface LayerTreeProps {
  document: Document;
  pageId: string;
  selection: readonly string[];
  onSelectionChange: (ids: string[]) => void;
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
  selectable: boolean;
  reason: SelectBlockReason | null;
}

export const LayerTree: React.FC<LayerTreeProps> = ({
  document,
  pageId,
  selection,
  onSelectionChange,
  onStatus,
}) => {
  const page = document.manifest.pages.find((item) => item.id.value === pageId) ?? null;
  const baseId = React.useId();
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [status, setStatus] = React.useState("");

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

  const rows = React.useMemo<Row[]>(() => {
    if (!page) return [];
    const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
    const list: Row[] = [];
    const walk = (id: string, level: number) => {
      const node = byId.get(id);
      if (!node) return;
      const block = selectionBlock(page, id);
      list.push({
        id,
        name: node.name,
        kind: node.kind,
        level,
        expandable: node.children.length > 0,
        locked: node.locked,
        hidden: !node.visible,
        selectable: block.ok,
        reason: block.ok ? null : block.reason,
      });
      if (node.children.length > 0 && expanded[id] !== false) {
        for (const child of node.children) walk(child.value, level + 1);
      }
    };
    for (const root of page.ordered_root_ids) walk(root.value, 1);
    return list;
  }, [page, expanded]);

  React.useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(0, rows.length - 1)));
  }, [rows.length]);

  React.useEffect(() => {
    if (selection.length !== 1) return;
    const selectedIndex = rows.findIndex((row) => row.id === selection[0]);
    if (selectedIndex >= 0) {
      setActiveIndex(selectedIndex);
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

  if (!page) {
    return <p role="alert">Page {pageId} is not in this document.</p>;
  }
  if (rows.length === 0) {
    return <p>No layers on this page.</p>;
  }

  const active = rows[Math.min(activeIndex, rows.length - 1)]!;

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const row = rows[activeIndex];
    if (!row) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(rows.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(rows.length - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      if (row.expandable && expanded[row.id] === false) {
        setExpanded((prev) => ({ ...prev, [row.id]: true }));
      } else {
        setActiveIndex((index) => Math.min(rows.length - 1, index + 1));
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (row.expandable && expanded[row.id] !== false) {
        setExpanded((prev) => ({ ...prev, [row.id]: false }));
      } else {
        const parentIndex = rows.findIndex((item) => {
          const node = page.nodes.find((candidate) => candidate.id.value === row.id);
          return item.id === node?.parent_id?.value;
        });
        if (parentIndex >= 0) setActiveIndex(parentIndex);
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate(row);
    }
  };

  return (
    <div className="lh-layer-tree-wrap">
      <div
        className="lh-layer-tree"
        role="tree"
        aria-label="Layers"
        tabIndex={0}
        aria-activedescendant={`${baseId}-${active.id}`}
        onKeyDown={onKeyDown}
      >
        {rows.map((row, index) => {
          const flags = [row.locked ? "locked" : null, row.hidden ? "hidden" : null]
            .filter(Boolean)
            .join(", ");
          return (
            <div
              key={row.id}
              id={`${baseId}-${row.id}`}
              role="treeitem"
              data-node-id={row.id}
              aria-level={row.level}
              aria-selected={selection.includes(row.id)}
              aria-expanded={row.expandable ? expanded[row.id] !== false : undefined}
              aria-disabled={row.selectable ? undefined : true}
              aria-label={flags ? `${row.name}, ${row.kind}, ${flags}` : `${row.name}, ${row.kind}`}
              className={
                index === activeIndex
                  ? `lh-layer-row lh-layer-row--active${row.selectable ? "" : " lh-layer-row--blocked"}`
                  : `lh-layer-row${row.selectable ? "" : " lh-layer-row--blocked"}`
              }
              style={{ paddingLeft: 8 + (row.level - 1) * 16 }}
              onClick={() => {
                setActiveIndex(index);
                activate(row);
              }}
            >
              <span>{row.name}</span>
              {flags ? <span className="lh-layer-flag">{flags}</span> : null}
            </div>
          );
        })}
      </div>
      <p className="lh-layer-status" role="status">{status}</p>
    </div>
  );
};
