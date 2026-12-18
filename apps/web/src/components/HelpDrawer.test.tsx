import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { HelpDrawer } from "./HelpDrawer";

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

  it("does not render when closed", () => {
    const { container } = render(
      <HelpDrawer isOpen={false} onClose={vi.fn()} />,
      { wrapper: ({ children }) => <div style={{ position: "relative" }}>{children}</div> },
    );
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});
