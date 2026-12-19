import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { HelpDrawer } from "./HelpDrawer";
import { ONBOARDING_CHANGED_EVENT, ONBOARDING_STORAGE_KEY } from "./OnboardingHints";

describe("HelpDrawer (M5-01)", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders help drawer with shortcut groups", () => {
    render(
      <HelpDrawer isOpen={true} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(screen.getByRole("dialog", { name: /Pomoc i skróty klawiaturowe/i })).toBeInTheDocument();
    expect(screen.getByText(/Narzędzia/i)).toBeInTheDocument();
    expect(screen.getByText(/Edycja/i)).toBeInTheDocument();
    expect(screen.getByText(/Widok/i)).toBeInTheDocument();
  });

  it("lists keyboard shortcuts with labels and keys", () => {
    render(
      <HelpDrawer isOpen={true} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(screen.getByText(/Wybierz narzędzie/i)).toBeInTheDocument();
    expect(screen.getByText(/Cofnij/i)).toBeInTheDocument();
    expect(screen.getByText(/Polecenia/i)).toBeInTheDocument();
    expect(screen.getByText(/Zamknij pomoc/i)).toBeInTheDocument();
  });

  it("displays kbd elements for each shortcut", () => {
    render(
      <HelpDrawer isOpen={true} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    const kbds = document.querySelectorAll("kbd");
    expect(kbds.length).toBeGreaterThan(0);
  });

  it("shows onboarding hint section with restore button", () => {
    render(
      <HelpDrawer isOpen={true} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(screen.getByText(/Onboarding/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pokaż podpowiedzi startowe ponownie/i })).toBeInTheDocument();
  });

  it("shows about section", () => {
    render(
      <HelpDrawer isOpen={true} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(screen.getByText(/O aplikacji/i)).toBeInTheDocument();
    expect(screen.getByText(/LayoutHero/i)).toBeInTheDocument();
  });

  it("shows a visible source link in the about section (SE02)", () => {
    render(
      <HelpDrawer isOpen={true} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    const link = screen.getByRole("link", { name: /Kod źródłowy \(AGPL-3.0-only\)/i });
    expect(link).toHaveAttribute("href", expect.stringContaining("https://"));
    link.focus();
    expect(document.activeElement).toBe(link);
  });

  it("does not render when closed", () => {
    const { container } = render(
      <HelpDrawer isOpen={false} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("restores dismissed onboarding hints when restore button is clicked", () => {
    const onClose = vi.fn();
    const onReset = vi.fn();
    localStorage.setItem(ONBOARDING_STORAGE_KEY, "1");
    window.addEventListener(ONBOARDING_CHANGED_EVENT, onReset);
    try {
      render(
        <HelpDrawer isOpen={true} onClose={onClose} />,
        { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
      );
      fireEvent.click(screen.getByRole("button", { name: /Pokaż podpowiedzi startowe ponownie/i }));
      expect(localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBeNull();
      expect(onReset).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(ONBOARDING_CHANGED_EVENT, onReset);
      localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    }
  });

  it("resumes a paused tutorial from Help at its saved step", () => {
    const onResume = vi.fn();
    render(
      <HelpDrawer
        isOpen={true}
        onClose={vi.fn()}
        tutorial={{ status: "paused", step: 1, totalSteps: 3, onResume }}
      />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(screen.getByTestId("help-tutorial-status")).toHaveTextContent(
      "Samouczek wstrzymany na kroku 2 z 3.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Wznów samouczek" }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("offers restart for a completed tutorial and start for an unseen project", () => {
    const onResume = vi.fn();
    const { rerender } = render(
      <HelpDrawer
        isOpen={true}
        onClose={vi.fn()}
        tutorial={{ status: "completed", step: 2, totalSteps: 3, onResume }}
      />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(screen.getByRole("button", { name: "Uruchom samouczek ponownie" })).toBeInTheDocument();
    rerender(
      <HelpDrawer
        isOpen={true}
        onClose={vi.fn()}
        tutorial={{ status: "not-started", step: 0, totalSteps: 3, onResume }}
      />,
    );
    expect(screen.getByRole("button", { name: "Rozpocznij samouczek" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rozpocznij samouczek" }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });
});
