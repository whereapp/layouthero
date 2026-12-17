import { describe, it, expect } from "vitest";
import {
  DocumentStore,
  ERROR_CODES,
  type Document,
  type Node,
  type Page,
  parseId,
  FORMAT_VERSION,
} from "./index";

function makeRect(idValue: string, overrides: Partial<Node> = {}): Node {
  return {
    id: parseId(idValue),
    kind: "rect",
    name: overrides.name ?? `rect-${idValue}`,
    parent_id: overrides.parent_id ?? null,
    children: overrides.children ?? [],
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    geometry: overrides.geometry ?? { x: 0, y: 0, width: 10, height: 10, rotation: 0 },
    layout: overrides.layout ?? { kind: "none" },
    size_mode: overrides.size_mode ?? ["fixed", "fixed"],
    min: overrides.min ?? [0, 0],
    max: overrides.max ?? [100, 100],
    paint: overrides.paint ?? { kind: "none" },
    asset_ref: overrides.asset_ref ?? null,
    component_ref: overrides.component_ref ?? null,
    overrides: overrides.overrides ?? {},
    semantic_role: overrides.semantic_role ?? null,
  };
}

function makePage(idValue: string, nodes: Node[], orderedRootIds: string[]): Page {
  return {
    id: parseId(idValue),
    name: `page-${idValue}`,
    nodes,
    ordered_root_ids: orderedRootIds.map((v) => parseId(v)),
  };
}

function makeDocument(pages: Page[]): Document {
  return {
    manifest: {
      format_version: FORMAT_VERSION,
      document_id: parseId("doc-1"),
      project_id: parseId("proj-1"),
      title: "Test",
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z",
      pages,
      active_branch: null,
      revision: 1,
    },
    tokens: [],
    components: [],
  };
}

function makeStore(pages: Page[]): DocumentStore {
  return new DocumentStore({ document: makeDocument(pages) });
}

describe("DocumentStore commands (M1-03)", () => {
  it("applyBatch increments revision", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    const result = store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "SetStyle",
          id: root.id,
          paint: { kind: "solid", r: 1, g: 2, b: 3, a: 4 },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.revision).toBe(rev + 1);
      expect(store.getRevision()).toBe(rev + 1);
    }
  });

  it("stale expected_revision conflicts", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "SetStyle",
          id: root.id,
          paint: { kind: "solid", r: 1, g: 2, b: 3, a: 4 },
        },
      ],
    });
    const err = store
      .applyBatch({
        expected_revision: rev,
        operations: [
          {
            kind: "SetStyle",
            id: root.id,
            paint: { kind: "solid", r: 9, g: 9, b: 9, a: 9 },
          },
        ],
      })
      .ok;
    expect(err).toBe(false);
  });

  it("idempotent replay returns cached result", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    const key = "key-1";
    const first = store
      .applyBatch({
        expected_revision: rev,
        idempotency_key: key,
        operations: [
          {
            kind: "SetStyle",
            id: root.id,
            paint: { kind: "solid", r: 1, g: 2, b: 3, a: 4 },
          },
        ],
      });
    expect(first.ok).toBe(true);
    const firstRev = first.ok ? first.value.revision : -1;
    const replayed = store
      .applyBatch({
        expected_revision: rev,
        idempotency_key: key,
        operations: [
          {
            kind: "SetStyle",
            id: root.id,
            paint: { kind: "solid", r: 1, g: 2, b: 3, a: 4 },
          },
        ],
      });
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.value.revision).toBe(firstRev);
      expect(store.getRevision()).toBe(firstRev);
    }
  });

  it("undo restores prior revision", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "SetStyle",
          id: root.id,
          paint: { kind: "solid", r: 1, g: 2, b: 3, a: 4 },
        },
      ],
    });
    expect(store.getRevision()).toBe(rev + 1);
    const undone = store.undo();
    expect(undone.ok).toBe(true);
    if (undone.ok) {
      expect(undone.value.revision).toBe(rev);
      expect(store.getRevision()).toBe(rev);
    }
  });

  it("redo re-applies undone batch", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "SetStyle",
          id: root.id,
          paint: { kind: "solid", r: 1, g: 2, b: 3, a: 4 },
        },
      ],
    });
    store.undo();
    expect(store.getRevision()).toBe(rev);
    const redone = store.redo();
    expect(redone.ok).toBe(true);
    if (redone.ok) {
      expect(redone.value.revision).toBe(rev + 1);
      expect(store.getRevision()).toBe(rev + 1);
    }
  });

  it("nothing to undo on empty store", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const err = store.undo();
    expect(err.ok).toBe(false);
    if (!err.ok) expect(err.error.code).toBe(ERROR_CODES.NOTHING_TO_UNDO);
  });

  it("nothing to redo on empty store", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const err = store.redo();
    expect(err.ok).toBe(false);
    if (!err.ok) expect(err.error.code).toBe(ERROR_CODES.NOTHING_TO_REDO);
  });

  it("updateNode changes node fields", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    const result = store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "UpdateNode",
          id: root.id,
          patch: { name: "renamed", visible: false },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const node = store.getDocument().manifest.pages[0].nodes[0];
      expect(node.name).toBe("renamed");
      expect(node.visible).toBe(false);
    }
  });

  it("setLayout changes node layout", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    const result = store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "SetLayout",
          id: root.id,
          layout: { kind: "row", gap: 8, padding: { top: 4, right: 4, bottom: 4, left: 4 }, align: "start" },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const node = store.getDocument().manifest.pages[0].nodes[0];
      expect(node.layout.kind).toBe("row");
    }
  });

  it("moveNode changes parent_id", () => {
    const root = makeRect("root");
    const child = makeRect("child", { parent_id: root.id });
    const page = makePage("page-1", [root, child], ["root"]);
    root.children = [child.id];
    const store = makeStore([page]);
    const rev = store.getRevision();
    const newParent = makeRect("new-parent");
    // Need to add newParent to the document first via direct mutation for test setup
    const doc = store.getDocument();
    doc.manifest.pages[0].nodes.push(newParent);
    const result = store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "MoveNode",
          id: child.id,
          parent_id: newParent.id,
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const node = store.getDocument().manifest.pages[0].nodes.find((n) => n.id.value === child.id.value);
      expect(node?.parent_id?.value).toBe(newParent.id.value);
    }
  });

  it("deleteNode removes references", () => {
    const root = makeRect("root");
    const child = makeRect("child", { parent_id: root.id });
    root.children = [child.id];
    const page = makePage("page-1", [root, child], ["root", child.id.value]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    const result = store.applyBatch({
      expected_revision: rev,
      operations: [{ kind: "DeleteNode", id: child.id }],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const doc = store.getDocument();
      const pageNodes = doc.manifest.pages[0].nodes;
      // Node is dereferenced but remains in array (references cleaned up)
      expect(pageNodes.some((n) => n.id.value === child.id.value)).toBe(true);
      // Removed from ordered_root_ids
      expect(doc.manifest.pages[0].ordered_root_ids.some((r) => r.value === child.id.value)).toBe(false);
      // Removed from parent's children
      const rootNode = pageNodes.find((n) => n.id.value === root.id.value);
      expect(rootNode?.children.some((c) => c.value === child.id.value)).toBe(false);
      // Child's parent_id was set to null? No - child is deleted, its parent_id stays.
      // But any node referencing child as parent would have parent_id nulled.
      // Add another node that references child as parent, then delete child:
      const sibling = makeRect("sibling", { parent_id: child.id });
      doc.manifest.pages[0].nodes.push(sibling);
      const result2 = store.applyBatch({
        expected_revision: store.getRevision(),
        operations: [{ kind: "DeleteNode", id: child.id }],
      });
      expect(result2.ok).toBe(true);
      if (result2.ok) {
        const doc2 = store.getDocument();
        const siblingAfter = doc2.manifest.pages[0].nodes.find((n) => n.id.value === sibling.id.value);
        expect(siblingAfter?.parent_id).toBeNull();
      }
    }
  });

  it("previewBatch does not mutate document", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    const preview = store.previewBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "SetStyle",
          id: root.id,
          paint: { kind: "solid", r: 9, g: 9, b: 9, a: 9 },
        },
      ],
    });
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.value.revision).toBe(rev + 1);
      // Document unchanged
      expect(store.getRevision()).toBe(rev);
    }
  });

  it("rejects invalid batch via validation", () => {
    const root = makeRect("root");
    const page = makePage("page-1", [root], ["root"]);
    const store = makeStore([page]);
    const rev = store.getRevision();
    // Try to set negative width - validation should reject
    const result = store.applyBatch({
      expected_revision: rev,
      operations: [
        {
          kind: "UpdateNode",
          id: root.id,
          patch: { geometry: { x: 0, y: 0, width: -5, height: 10, rotation: 0 } },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(ERROR_CODES.VALIDATION);
    // Revision unchanged
    expect(store.getRevision()).toBe(rev);
  });
});
