import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { OnboardingHints, resetOnboardingHints, type TutorialPanelProps } from "./OnboardingHints";

describe("OnboardingHints (M5-01)", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    localStorage.removeItem("layouthero:onboarding-dismissed-v1");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem("layouthero:onboarding-dismissed-v1");
  });

  it("shows three onboarding hints when not dismissed", () => {
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} />);
    expect(screen.getByText(/Witaj w LayoutHero/i)).toBeInTheDocument();
    expect(screen.getByText(/Skróty klawiaturowe/i)).toBeInTheDocument();
    expect(screen.getByText(/Motyw i gęstość/i)).toBeInTheDocument();
    expect(screen.getByText(/\/settings\/preferences/i)).toBeInTheDocument();
  });

  it("dismisses all hints and stores in localStorage", () => {
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} />);
    expect(screen.getByText(/Witaj w LayoutHero/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Nie pokazuj ponownie/i }));
    expect(localStorage.getItem("layouthero:onboarding-dismissed-v1")).toBe("1");
  });

  it("renders nothing when already dismissed and reappears after reset", () => {
    localStorage.setItem("layouthero:onboarding-dismissed-v1", "1");
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} />);
    expect(screen.queryByText(/Witaj w LayoutHero/i)).toBeNull();

    act(() => {
      resetOnboardingHints();
    });
    expect(localStorage.getItem("layouthero:onboarding-dismissed-v1")).toBeNull();
    expect(screen.getByText(/Witaj w LayoutHero/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Przywróć podpowiedzi/i })).not.toBeInTheDocument();
  });

  it("shows modifier label in shortcut hint", () => {
    render(<OnboardingHints modifierLabel="⌘" onDismiss={vi.fn()} />);
    expect(screen.getByText(/⌘\+K/i)).toBeInTheDocument();
    expect(screen.getByText(/⌘\+Z/i)).toBeInTheDocument();
  });

  it("does not crash or show hints when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage full");
    });
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} />);
    expect(screen.getByText(/Witaj w LayoutHero/i)).toBeInTheDocument();
    expect(() => fireEvent.click(screen.getByRole("button", { name: /Nie pokazuj ponownie/i }))).not.toThrow();
    vi.restoreAllMocks();
  });

  it("renders optional tutorial steps with next, pause and skip actions", () => {
    const tutorial: TutorialPanelProps = {
      step: 0,
      totalSteps: 3,
      title: "Etapy projektu",
      body: "Opis pierwszego kroku.",
      onNext: vi.fn(),
      onPause: vi.fn(),
      onSkip: vi.fn(),
    };
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} tutorial={tutorial} />);
    expect(screen.getByRole("region", { name: "Samouczek projektu" })).toBeInTheDocument();
    expect(screen.getByText("Krok 1 z 3")).toBeInTheDocument();
    expect(screen.getByText("Etapy projektu")).toBeInTheDocument();
    expect(screen.queryByText(/Witaj w LayoutHero/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dalej" }));
    fireEvent.click(screen.getByRole("button", { name: "Przerwij" }));
    fireEvent.click(screen.getByRole("button", { name: "Pomiń samouczek" }));
    expect(tutorial.onNext).toHaveBeenCalledTimes(1);
    expect(tutorial.onPause).toHaveBeenCalledTimes(1);
    expect(tutorial.onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows finish on the last tutorial step instead of next and pause", () => {
    const tutorial: TutorialPanelProps = {
      step: 2,
      totalSteps: 3,
      title: "Zapis i pomoc",
      body: "Opis ostatniego kroku.",
      onNext: vi.fn(),
      onPause: vi.fn(),
      onSkip: vi.fn(),
    };
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} tutorial={tutorial} />);
    expect(screen.getByText("Krok 3 z 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dalej" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Przerwij" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    expect(tutorial.onNext).toHaveBeenCalledTimes(1);
  });
});
