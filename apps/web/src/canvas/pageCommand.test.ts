import { describe, expect, it } from "vitest";
import { DocumentStore, parseId, type Document } from "@layouthero/core";
import { createBlankDocument } from "../storage/serialization.ts";
import { applyCanvasCommand } from "./connectCanvas.ts";
import {
  MAX_PAGE_NAME_LENGTH,
  createPageCommand,
  nextPageName,
  renamePageCommand,
  validatePageName,
} from "./pageCommand.ts";

function blankDocument(): Document {
  const created = createBlankDocument({ title: "Pages" });
  if (!created.ok) throw new Error(created.error.message);
  return created.value;
}

describe("page commands", () => {
  it("generates names and validates page names", () => {
    const doc = blankDocument();
    expect(nextPageName(doc)).toBe("Page 2");
    expect(validatePageName("  Landing  ")).toEqual({ ok: true, name: "Landing" });
    expect(validatePageName("   ").ok).toBe(false);
    expect(validatePageName("x".repeat(MAX_PAGE_NAME_LENGTH + 1)).ok).toBe(false);
  });

  it("creates a page with a stable id on the current revision and applies it", () => {
    const doc = blankDocument();
    const store = new DocumentStore({ document: doc });
    const built = createPageCommand({ document: store.getDocument() });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.batch.expected_revision).toBe(store.getRevision());
    expect(built.batch.operations).toEqual([
      { kind: "CreatePage", id: { value: built.pageId }, name: "Page 2" },
    ]);

    const applied = applyCanvasCommand(store, built.batch);
    expect(applied.ok).toBe(true);
    const next = store.getDocument();
    expect(next.manifest.pages).toHaveLength(2);
    expect(next.manifest.pages[1]).toMatchObject({
      id: { value: built.pageId },
      name: "Page 2",
      nodes: [],
      ordered_root_ids: [],
    });
  });

  it("renames an existing page and rejects a missing page or invalid name", () => {
    const doc = blankDocument();
    const pageId = doc.manifest.pages[0]!.id.value;
    const built = renamePageCommand({ document: doc, pageId, name: "  Home  " });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.batch.operations).toEqual([
      { kind: "RenamePage", id: parseId(pageId), name: "Home" },
    ]);
    expect(renamePageCommand({ document: doc, pageId: "page-missing", name: "Home" }).ok).toBe(
      false,
    );
    expect(renamePageCommand({ document: doc, pageId, name: "  " }).ok).toBe(false);
  });

  it("keeps rename targeting the page id across a round-trip through the store", () => {
    const doc = blankDocument();
    const store = new DocumentStore({ document: doc });
    const pageId = doc.manifest.pages[0]!.id.value;
    const renamed = renamePageCommand({
      document: store.getDocument(),
      pageId,
      name: "Start",
    });
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    expect(applyCanvasCommand(store, renamed.batch).ok).toBe(true);
    expect(store.getDocument().manifest.pages[0]!.name).toBe("Start");
    expect(store.getDocument().manifest.pages[0]!.id.value).toBe(pageId);
  });
});
