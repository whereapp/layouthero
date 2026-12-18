import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OnboardingHints } from "./OnboardingHints";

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
  });

  it("dismisses all hints and stores in localStorage", () => {
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} />);
    expect(screen.getByText(/Witaj w LayoutHero/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Nie pokazuj ponownie/i }));
    expect(localStorage.getItem("layouthero:onboarding-dismissed-v1")).toBe("1");
  });

  it("renders nothing when already dismissed", () => {
    localStorage.setItem("layouthero:onboarding-dismissed-v1", "1");
    render(<OnboardingHints modifierLabel="Ctrl" onDismiss={vi.fn()} />);
    expect(screen.queryByText(/Witaj w LayoutHero/i)).toBeNull();
  });

  it("shows modifier label in shortcut hint", () => {
    render(<OnboardingHints modifierLabel="⌘" onDismiss={vi.fn()} />);
    expect(screen.getByText(/⌘\+K/i)).toBeInTheDocument();
    expect(screen.getByText(/⌘\+Z/i)).toBeInTheDocument();
  });
});
