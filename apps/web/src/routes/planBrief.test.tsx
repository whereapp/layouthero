import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createStarterBrief } from "@layouthero/core";
import { Plan } from "./Plan";

function renderPlan(projectId = "proj-c601") {
  return render(
    <MemoryRouter initialEntries={[`/p/${projectId}/plan`]}>
      <Routes>
        <Route path="/p/:projectId/plan" element={<Plan />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Plan structured brief (C6-01)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("keeps stable requirement IDs while renaming and editing acceptance", () => {
    renderPlan();
    expect(screen.getByRole("heading", { level: 3, name: "Product brief" })).toBeInTheDocument();
    expect(screen.getByTestId("requirement-id-req-1")).toHaveTextContent("req-1");
    expect(screen.getByTestId("brief-version")).toHaveTextContent("Wersja briefu: 1");

    const title = screen.getByTestId("requirement-title-req-1");
    fireEvent.change(title, { target: { value: "Zmieniona nazwa wymagania" } });
    expect(screen.getByTestId("requirement-id-req-1")).toHaveTextContent("req-1");
    expect(title).toHaveValue("Zmieniona nazwa wymagania");
    expect(screen.getByTestId("brief-version")).toHaveTextContent("Wersja briefu: 2");

    const acceptance = screen.getByTestId("requirement-acceptance-req-1");
    fireEvent.change(acceptance, { target: { value: "" } });
    expect(screen.getByTestId("requirement-acceptance-error-req-1")).toHaveTextContent("Puste kryteria akceptacji");
    expect(screen.getByTestId("brief-issues")).toHaveAttribute("data-ok", "false");
    expect(screen.getByTestId("brief-issue-list")).toHaveTextContent("EMPTY_ACCEPTANCE");

    fireEvent.change(acceptance, { target: { value: "Nowe kryterium akceptacji." } });
    expect(screen.queryByTestId("requirement-acceptance-error-req-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("brief-issues")).toHaveAttribute("data-ok", "true");
  });

  it("supersedes decisions with history and review marker, then resolves review", () => {
    renderPlan();
    fireEvent.change(screen.getByTestId("decision-decision"), { target: { value: "Eksport tylko po zatwierdzeniu." } });
    fireEvent.change(screen.getByTestId("decision-rationale"), { target: { value: "Wymaganie audytu zmian." } });
    fireEvent.click(screen.getByTestId("decision-submit"));

    expect(screen.getByTestId("decision-dec-1")).toHaveAttribute("data-decision-status", "superseded");
    const newDecision = screen.getByTestId("decision-dec-2");
    expect(newDecision).toHaveAttribute("data-decision-status", "accepted");
    expect(newDecision).toHaveTextContent("Eksport tylko po zatwierdzeniu.");
    expect(screen.getByTestId("review-needed-req-1")).toBeInTheDocument();
    expect(screen.getByTestId("review-needed-req-2")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("resolve-review-req-1"));
    expect(screen.queryByTestId("review-needed-req-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("review-needed-req-2")).toBeInTheDocument();
  });

  it("flags missing frames and repairs the screen link", () => {
    const broken = createStarterBrief("Demo", []);
    broken.version = 3;
    broken.screens[0]!.frameId = "deleted-frame";
    window.localStorage.setItem("layouthero.brief.proj-repair", JSON.stringify(broken));
    renderPlan("proj-repair");

    expect(screen.getByTestId("missing-frame-screen-1")).toHaveTextContent("deleted-frame");
    expect(screen.getByTestId("brief-issue-list")).toHaveTextContent("MISSING_FRAME");
    fireEvent.click(screen.getByTestId("repair-frame-screen-1"));
    expect(screen.queryByTestId("missing-frame-screen-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("screen-frame-screen-1")).toHaveValue("");
  });

  it("adds a transition through the UI and reports an action cycle", () => {
    renderPlan();
    fireEvent.change(screen.getByTestId("action-name"), { target: { value: "Pętla" } });
    // Default from/to is the first state, so the new edge is a self-loop.
    fireEvent.click(screen.getByTestId("action-add"));
    const issues = screen.getByTestId("brief-issue-list");
    expect(within(issues).getByText(/ACTION_CYCLE/)).toBeInTheDocument();
    expect(screen.getByTestId("brief-issues")).toHaveAttribute("data-ok", "false");
  });

  it("persists edits in local storage for the project", () => {
    const first = renderPlan("proj-persist");
    fireEvent.change(screen.getByTestId("requirement-title-req-1"), {
      target: { value: "Zapisany tytuł" },
    });
    expect(screen.getByTestId("brief-version")).toHaveTextContent("Wersja briefu: 2");
    first.unmount();

    renderPlan("proj-persist");
    expect(screen.getByTestId("requirement-title-req-1")).toHaveValue("Zapisany tytuł");
    expect(screen.getByTestId("brief-version")).toHaveTextContent("Wersja briefu: 2");
  });
});
