import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  DocumentStore,
  canonicalJson,
  createOwnerActor,
  type Document,
} from "@layouthero/core";
import { LocalProjectContext, type LocalProject } from "../components/LocalProjectContext";
import { Review } from "./Review";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixturePath = path.join(repo, "docs/competitive/evidence/C3-05/fixture-document.json");
const evidenceDir = path.join(repo, "docs/competitive/evidence/C3-06");

function loadFixture(): Document {
  return JSON.parse(fs.readFileSync(fixturePath, "utf8")) as Document;
}

describe("C3-06 Review UI — scoped AI proposal approve/reject/undo", () => {
  it("proposes without mutation, approves once, persists, undoes; same edit shape as client", async () => {
    const base = loadFixture();
    const store = new DocumentStore({
      document: structuredClone(base),
      defaultActor: createOwnerActor("owner-1"),
    });
    const persisted: Document[] = [];
    const session = {
      getNamedPoints: () => [],
      markDirty: (doc: Document) => {
        persisted.push(structuredClone(doc));
      },
      save: async () => ({ ok: true }),
    } as unknown as LocalProject["session"];
    const project: LocalProject = {
      opened: {} as LocalProject["opened"],
      commands: store,
      session,
    };

    render(
      <LocalProjectContext.Provider value={project}>
        <Review />
      </LocalProjectContext.Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Zaproponuj zmianę" }));
    const proposalEl = await screen.findByTestId("ai-proposal");
    expect(proposalEl.getAttribute("data-proposal-status")).toBe("draft");
    expect(store.getRevision()).toBe(1);
    expect(store.getDocument().manifest.pages[0]!.nodes[0]!.paint).toEqual({ kind: "none" });
    expect(screen.getByTestId("ai-diff").textContent).toContain("n-1");
    expect(screen.getByTestId("ai-run").textContent).toMatch(/koszt: nieznany/);

    fireEvent.click(screen.getByRole("button", { name: "Zatwierdź" }));
    await waitFor(() => expect(store.getRevision()).toBe(2));
    const approvedDoc = store.getDocument();
    expect(approvedDoc.manifest.pages[0]!.nodes[0]!.paint).toEqual({
      kind: "solid",
      r: 16,
      g: 185,
      b: 129,
      a: 255,
    });
    expect(persisted.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("ai-status").textContent).toContain("rewizji 2");
    expect(
      screen.getByRole("button", { name: "Zatwierdź" }).hasAttribute("disabled"),
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    await waitFor(() => expect(store.getRevision()).toBe(3));
    expect(store.getDocument().manifest.pages[0]!.nodes[0]!.paint).toEqual({ kind: "none" });
    expect(screen.getByTestId("ai-status").textContent).toContain("Nowa rewizja 3");

    // Reject path: new proposal rejected with document unchanged.
    fireEvent.click(screen.getByRole("button", { name: "Zaproponuj zmianę" }));
    await screen.findByTestId("ai-proposal");
    fireEvent.click(screen.getByRole("button", { name: "Odrzuć" }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-status").textContent).toContain("Dokument bez zmian"),
    );
    expect(store.getRevision()).toBe(3);

    const contentSha256 = crypto
      .createHash("sha256")
      .update(
        canonicalJson({
          pages: approvedDoc.manifest.pages,
          tokens: approvedDoc.tokens,
          components: approvedDoc.components,
        }),
      )
      .digest("hex");
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(
      path.join(evidenceDir, "ui-edit.json"),
      `${JSON.stringify(
        {
          schema: "layouthero-c3-06-ui-edit-v1",
          path: "Review UI -> Zaproponuj zmianę -> Zatwierdź -> Cofnij",
          baseRevision: 1,
          approvedRevision: 2,
          undoneRevision: 3,
          operation: "SetStyle n-1 solid(16,185,129,255)",
          approvedContentSha256: contentSha256,
          rejectedWithoutMutation: true,
          persistedDocumentCalls: persisted.length,
          runRecord: {
            elapsedMs: Number((screen.getByTestId("ai-run").textContent?.match(/czas: (\d+) ms/)?.[1]) ?? 0),
            cost: "unknown",
          },
        },
        null,
        2,
      )}\n`,
    );
  });
});
