import { createId, type Document, type Id } from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";

export const MAX_PAGE_NAME_LENGTH = 80;

export type PageCommand =
  | { ok: true; pageId: string; batch: CanvasBatch }
  | { ok: false; message: string };

export function validatePageName(
  raw: string,
): { ok: true; name: string } | { ok: false; message: string } {
  const name = raw.trim();
  if (name.length === 0) {
    return { ok: false, message: "Nazwa strony nie może być pusta." };
  }
  if (name.length > MAX_PAGE_NAME_LENGTH) {
    return {
      ok: false,
      message: `Nazwa strony może mieć najwyżej ${MAX_PAGE_NAME_LENGTH} znaków.`,
    };
  }
  return { ok: true, name };
}

export function nextPageName(document: Document): string {
  const used = new Set(document.manifest.pages.map((page) => page.name));
  let index = 1;
  while (used.has(`Page ${index}`)) index += 1;
  return `Page ${index}`;
}

function idInUse(document: Document, id: Id): boolean {
  if (document.manifest.document_id.value === id.value || document.manifest.project_id.value === id.value) {
    return true;
  }
  if (
    document.manifest.pages.some(
      (page) => page.id.value === id.value || page.nodes.some((node) => node.id.value === id.value),
    )
  ) {
    return true;
  }
  if (document.tokens.some((token) => token.id.value === id.value)) return true;
  return document.components.some(
    (component) =>
      component.id.value === id.value || component.nodes.some((node) => node.id.value === id.value),
  );
}

export function createPageCommand(input: { document: Document; name?: string }): PageCommand {
  const validated = validatePageName(input.name ?? nextPageName(input.document));
  if (!validated.ok) return validated;
  let id = createId();
  while (idInUse(input.document, id)) id = createId();
  return {
    ok: true,
    pageId: id.value,
    batch: {
      expected_revision: input.document.manifest.revision,
      idempotency_key: `create-page:${id.value}`,
      operations: [{ kind: "CreatePage", id, name: validated.name }],
    },
  };
}

export function renamePageCommand(input: {
  document: Document;
  pageId: string;
  name: string;
}): PageCommand {
  const page = input.document.manifest.pages.find((item) => item.id.value === input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  const validated = validatePageName(input.name);
  if (!validated.ok) return validated;
  return {
    ok: true,
    pageId: page.id.value,
    batch: {
      expected_revision: input.document.manifest.revision,
      idempotency_key: `rename-page:${page.id.value}:${input.document.manifest.revision}`,
      operations: [{ kind: "RenamePage", id: page.id, name: validated.name }],
    },
  };
}
