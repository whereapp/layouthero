import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { BrowserRouter, MemoryRouter, Routes, Route } from "react-router-dom";
import { ThemeToggle } from "./components/ThemeToggle";
import { Button } from "./components/Button";
import { Shell } from "./components/Shell";
import { StageNavigation } from "./components/StageNavigation";
import { Projects, NewProject } from "./routes/Projects";
import { Plan } from "./routes/Plan";
import { Explore } from "./routes/Explore";
import { Design } from "./routes/Design";
import { Deliver } from "./routes/Deliver";
import { Review, SettingsConnections, SettingsPreferences } from "./routes/Review";
import { Drawer } from "./components/Drawer";
import { PREFERENCES_STORAGE_KEY, resetPreferencesCacheForTests } from "./preferences";
import * as React from "react";

const DEFAULT_PROJECT = { name: "Forma", branch: "main" };

// Test wrapper component for Drawer with controlled open state
const DrawerTestWrapper: React.FC<{ initialOpen?: boolean }> = ({ initialOpen = true }) => {
  const [isOpen, setIsOpen] = React.useState(initialOpen);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button ref={triggerRef} data-testid="trigger-btn">
        Open Drawer
      </button>
      <Drawer
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Test Drawer"
        triggerRef={triggerRef}
      >
        <button data-testid="drawer-content-btn">Content Button</button>
      </Drawer>
    </div>
  );
};

const DrawerWithMultipleButtons: React.FC = () => {
  const [isOpen, setIsOpen] = React.useState(true);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button ref={triggerRef} data-testid="trigger-btn">
        Open Drawer
      </button>
      <Drawer
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Test Drawer"
        triggerRef={triggerRef}
      >
        <button data-testid="btn1">Button 1</button>
        <button data-testid="btn2">Button 2</button>
        <button data-testid="btn3">Button 3</button>
      </Drawer>
    </div>
  );
};

describe("ThemeToggle", () => {
  it("renders light theme button", () => {
    const onToggle = vi.fn();
    render(<ThemeToggle theme="light" onToggle={onToggle} />);
    const btn = screen.getAllByRole("button")[0];
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("renders dark theme button", () => {
    const onToggle = vi.fn();
    render(<ThemeToggle theme="dark" onToggle={onToggle} />);
    const btn = screen.getAllByRole("button")[0];
    expect(btn).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Button", () => {
  it("renders primary variant with correct text", () => {
    render(<Button variant="primary">Create project</Button>);
    const btn = screen.getByRole("button", { name: "Create project" });
    expect(btn).toHaveClass("lh-button--primary");
  });

  it("calls onClick handler", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Click me</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Click me" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("disables when disabled prop is set", () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByRole("button", { name: "Disabled" })).toBeDisabled();
  });
});

describe("Shell", () => {
  it("renders header with brand link", () => {
    render(
      <BrowserRouter>
        <Shell project={DEFAULT_PROJECT} theme="light" onThemeToggle={vi.fn()}>
          <Projects />
        </Shell>
      </BrowserRouter>,
    );
    expect(screen.getByRole("link", { name: /LayoutHero/ })).toBeInTheDocument();
  });

  it("renders shell layout structure", () => {
    render(
      <BrowserRouter>
        <Shell project={DEFAULT_PROJECT} theme="light" onThemeToggle={vi.fn()}>
          <Projects />
        </Shell>
      </BrowserRouter>,
    );
    expect(screen.getByRole("link", { name: /LayoutHero/ })).toBeInTheDocument();
    expect(screen.getByTestId("shell-main")).toBeInTheDocument();
  });

  it("does not render Agent workspace button", () => {
    render(
      <BrowserRouter>
        <Shell project={DEFAULT_PROJECT} theme="light" onThemeToggle={vi.fn()}>
          <Plan />
        </Shell>
      </BrowserRouter>,
    );
    expect(screen.queryByLabelText("Agent workspace")).not.toBeInTheDocument();
  });
});

describe("Drawer", () => {
  beforeEach(() => {
    document.body.style.overflow = "";
  });

  it("does not render when closed", () => {
    render(<DrawerTestWrapper initialOpen={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("drawer-content-btn")).not.toBeInTheDocument();
  });

  it("renders dialog with correct semantics when open", () => {
    render(<DrawerTestWrapper initialOpen={true} />);
    const dialog = screen.getByRole("dialog", { name: "Test Drawer" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("Test Drawer")).toBeInTheDocument();
  });

  it("closes on Escape key", () => {
    render(<DrawerTestWrapper initialOpen={true} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Test Drawer" })).not.toBeInTheDocument();
  });

  it("closes on backdrop click", () => {
    render(<DrawerTestWrapper initialOpen={true} />);
    const backdrop = document.querySelector(".lh-drawer-backdrop");
    expect(backdrop).toBeInTheDocument();
    fireEvent.click(backdrop!);
    expect(screen.queryByRole("dialog", { name: "Test Drawer" })).not.toBeInTheDocument();
  });

  it("closes on close button click", () => {
    render(<DrawerTestWrapper initialOpen={true} />);
    const closeButton = screen.getByRole("button", { name: "Close Test Drawer" });
    fireEvent.click(closeButton);
    expect(screen.queryByRole("dialog", { name: "Test Drawer" })).not.toBeInTheDocument();
  });

  it("focuses first focusable element in content on open", async () => {
    render(<DrawerTestWrapper initialOpen={true} />);
    const contentButton = screen.getByTestId("drawer-content-btn");
    await waitFor(() => {
      expect(contentButton).toHaveFocus();
    });
  });

  it("returns focus to trigger on close", async () => {
    render(<DrawerTestWrapper initialOpen={true} />);
    const contentButton = screen.getByTestId("drawer-content-btn");
    const triggerButton = screen.getByTestId("trigger-btn");

    await waitFor(() => {
      expect(contentButton).toHaveFocus();
    });

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => {
      expect(triggerButton).toHaveFocus();
    });
  });

  it("traps focus with Tab key", async () => {
    render(<DrawerWithMultipleButtons />);

    const btn1 = screen.getByTestId("btn1");
    const btn3 = screen.getByTestId("btn3");

    await waitFor(() => {
      expect(btn1).toHaveFocus();
    });

    const close = screen.getByRole("button", { name: "Close Test Drawer" });
    act(() => close.focus());
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(btn3).toHaveFocus();

    fireEvent.keyDown(btn3, { key: "Tab" });
    expect(close).toHaveFocus();
  });

  it("prevents body scroll when open and restores on close", () => {
    const originalOverflow = "auto";
    document.body.style.overflow = originalOverflow;
    render(<DrawerTestWrapper initialOpen={true} />);
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.body.style.overflow).toBe(originalOverflow);
  });
});

describe("Mobile navigation integration", () => {
  it("opens drawer when mobile menu button clicked", () => {
    render(
      <BrowserRouter>
        <Shell project={DEFAULT_PROJECT} theme="light" onThemeToggle={vi.fn()}>
          <Plan />
        </Shell>
      </BrowserRouter>,
    );

    const mobileMenuButton = screen.getByLabelText("Open menu");
    expect(mobileMenuButton).toBeInTheDocument();
    expect(mobileMenuButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(mobileMenuButton);

    const drawer = screen.getByRole("dialog", { name: "Projects" });
    expect(drawer.querySelector('a[href="/projects"]')).toBeInTheDocument();
    expect(drawer.querySelector('a[href="/settings/preferences"]')).toBeInTheDocument();
    expect(mobileMenuButton).toHaveAttribute("aria-expanded", "true");
  });

  it("closes drawer when Escape pressed", () => {
    render(
      <BrowserRouter>
        <Shell project={DEFAULT_PROJECT} theme="light" onThemeToggle={vi.fn()}>
          <Plan />
        </Shell>
      </BrowserRouter>,
    );

    const mobileMenuButton = screen.getByLabelText("Open menu");
    fireEvent.click(mobileMenuButton);
    expect(screen.getByRole("dialog", { name: "Projects" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Projects" })).not.toBeInTheDocument();
    expect(mobileMenuButton).toHaveFocus();
  });

  it("mobile menu button has aria-controls pointing to drawer", () => {
    render(
      <BrowserRouter>
        <Shell project={DEFAULT_PROJECT} theme="light" onThemeToggle={vi.fn()}>
          <Plan />
        </Shell>
      </BrowserRouter>,
    );

    const mobileMenuButton = screen.getByLabelText("Open menu");
    expect(mobileMenuButton).toHaveAttribute("aria-controls", "mobile-drawer");
  });
});

describe("Route components", () => {
  it("renders Projects route content", () => {
    render(
      <BrowserRouter>
        <Projects />
      </BrowserRouter>,
    );
    expect(screen.getByRole("heading", { name: "Projekty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Utwórz projekt/i })).toHaveAttribute(
      "href",
      "/projects/new",
    );
    expect(screen.queryByText(/Sample projects/i)).not.toBeInTheDocument();
  });

  it("renders Plan route content", () => {
    render(
      <BrowserRouter>
        <Plan />
      </BrowserRouter>,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Product brief" })).toBeInTheDocument();
  });

  it("renders Explore route content", () => {
    render(
      <BrowserRouter>
        <Explore />
      </BrowserRouter>,
    );
    expect(screen.getByText(/Editorial/i)).toBeInTheDocument();
  });

  it("renders Design route content", () => {
    render(
      <BrowserRouter>
        <Design />
      </BrowserRouter>,
    );
    expect(screen.getByText(/Empty canvas/i)).toBeInTheDocument();
  });

  it("renders Review route content", () => {
    render(
      <BrowserRouter>
        <Review />
      </BrowserRouter>,
    );
    expect(screen.getByText(/Quality audit/i)).toBeInTheDocument();
  });

  it("renders Deliver route content", () => {
    render(
      <BrowserRouter>
        <Deliver />
      </BrowserRouter>,
    );
    expect(screen.getByText(/Inspect & code/i)).toBeInTheDocument();
  });

  it("renders Settings Preferences route content", () => {
    render(
      <BrowserRouter>
        <SettingsPreferences />
      </BrowserRouter>,
    );
    expect(screen.getByText(/Light, dark, or system preference/i)).toBeInTheDocument();
  });
});

describe("No fake navigation in route cards (M1-05)", () => {
  it("Plan renders sections without same-screen links", () => {
    render(<BrowserRouter><Plan /></BrowserRouter>);
    expect(screen.getByRole("heading", { level: 3, name: "Product brief" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Edit brief/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View inventory/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open matrix/i })).not.toBeInTheDocument();
  });

  it("Explore renders directions without same-screen links", () => {
    render(<BrowserRouter><Explore /></BrowserRouter>);
    expect(screen.getByText(/Editorial/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Select direction/i })).not.toBeInTheDocument();
  });

  it("Review renders sections without same-screen links", () => {
    render(<BrowserRouter><Review /></BrowserRouter>);
    expect(screen.getByText(/Quality audit/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Run audit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View findings/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Review proposals/i })).not.toBeInTheDocument();
  });

  it("Deliver renders sections without same-screen links", () => {
    render(<BrowserRouter><Deliver /></BrowserRouter>);
    expect(screen.getByText(/Inspect & code/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Inspect node/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Export artifact/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View diagnostics/i })).not.toBeInTheDocument();
  });
});

describe("Design toolbar unavailable (M1-05)", () => {
  it("toolbar buttons are disabled and there is no create-frame link", () => {
    render(<BrowserRouter><Design /></BrowserRouter>);
    for (const name of ["Select (V)", "Frame (F)", "Shape", "Text (T)", "Hand (H)"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.queryByRole("link", { name: /Create frame/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Empty canvas/i)).toBeInTheDocument();
  });
});

describe("Design panel states", () => {
  it.each([
    ["Layers", "No layers on this page."],
    ["Inspector", "No selection."],
  ])("opens %s and restores keyboard focus after Escape", async (label, emptyState) => {
    render(<Design />);
    const trigger = screen.getByRole("button", { name: label });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: label });
    const close = within(dialog).getByRole("button", { name: `Close ${label}` });
    expect(within(dialog).getByText(emptyState)).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(close).toHaveFocus());

    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

describe("Settings actions unavailable (M1-05)", () => {
  it("connections buttons are disabled with explicit reasons", () => {
    render(<BrowserRouter><SettingsConnections /></BrowserRouter>);
    const configure = screen.getByRole("button", { name: "Configure" });
    const manage = screen.getByRole("button", { name: "Manage" });
    expect(configure).toBeDisabled();
    expect(manage).toBeDisabled();
    expect(configure).toHaveAccessibleDescription(/Niedostępne/i);
    expect(manage).toHaveAccessibleDescription(/Niedostępne/i);
  });
});

describe("Settings preferences (M1-07.02)", () => {
  beforeEach(() => {
    localStorage.removeItem(PREFERENCES_STORAGE_KEY);
    resetPreferencesCacheForTests();
  });

  afterEach(() => {
    localStorage.removeItem(PREFERENCES_STORAGE_KEY);
    resetPreferencesCacheForTests();
  });

  it("persists theme and density changes and resets preferences", () => {
    render(<BrowserRouter><SettingsPreferences /></BrowserRouter>);
    expect(screen.getByTestId("preferences-status")).toHaveTextContent("Motyw: light. Gęstość: comfortable.");
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}")).toMatchObject({
      theme: "light",
      density: "comfortable",
    });

    fireEvent.click(screen.getByRole("button", { name: "Change theme" }));
    expect(screen.getByTestId("preferences-status")).toHaveTextContent("Motyw: dark. Gęstość: comfortable.");
    fireEvent.click(screen.getByRole("button", { name: "Change theme" }));
    expect(screen.getByTestId("preferences-status")).toHaveTextContent("Motyw: system. Gęstość: comfortable.");
    fireEvent.click(screen.getByRole("button", { name: "Change theme" }));
    expect(screen.getByTestId("preferences-status")).toHaveTextContent("Motyw: light. Gęstość: comfortable.");
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}")).toMatchObject({
      theme: "light",
      density: "comfortable",
    });

    fireEvent.click(screen.getByRole("button", { name: "Change density" }));
    expect(screen.getByTestId("preferences-status")).toHaveTextContent("Motyw: light. Gęstość: compact.");
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}")).toMatchObject({
      theme: "light",
      density: "compact",
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset preferences" }));
    expect(screen.getByTestId("preferences-status")).toHaveTextContent("Motyw: system. Gęstość: comfortable.");
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? "{}")).toMatchObject({
      theme: "system",
      density: "comfortable",
    });
  });
});

describe("Projects real navigation (M1-05)", () => {
  it("create project links to the new project route", () => {
    render(<BrowserRouter><Projects /></BrowserRouter>);
    expect(screen.getByRole("link", { name: /Utwórz projekt/i })).toHaveAttribute(
      "href",
      "/projects/new",
    );
  });

  it("has no sample open-project links in the empty state", () => {
    render(<BrowserRouter><Projects /></BrowserRouter>);
    expect(screen.queryAllByRole("link", { name: /Open project/i })).toHaveLength(0);
    expect(screen.queryAllByRole("link", { name: /Otwórz projekt/i })).toHaveLength(0);
  });

  it("has no dummy import-a-design link", () => {
    render(<BrowserRouter><Projects /></BrowserRouter>);
    expect(screen.queryByRole("link", { name: /Import a design/i })).not.toBeInTheDocument();
  });
});

describe("New project form (M1-07)", () => {
  it("create project submit is disabled when empty and enabled with a title", () => {
    render(<BrowserRouter><NewProject /></BrowserRouter>);
    const button = screen.getByRole("button", { name: /Utwórz projekt/i });
    expect(button).toBeDisabled();
    const input = screen.getByLabelText(/Nazwa projektu/i);
    fireEvent.change(input, { target: { value: "Projekt testowy" } });
    expect(button).not.toBeDisabled();
  });

  it("cancel links back to projects", () => {
    render(<BrowserRouter><NewProject /></BrowserRouter>);
    expect(screen.getByRole("link", { name: "Anuluj" })).toHaveAttribute("href", "/projects");
  });
});

describe("Stage navigation keyboard (M1-05)", () => {
  it("renders five focusable stage links", () => {
    render(
      <MemoryRouter initialEntries={["/p/Forma/plan"]}>
        <StageNavigation projectId="Forma" />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole("link", {
      name: /^(Plan|Explore|Design|Review|Deliver)$/,
    });
    expect(links).toHaveLength(5);
    links.forEach((link) => {
      expect(link).toHaveAttribute("href");
    });
    expect(screen.getByRole("link", { name: "Plan" })).toHaveAttribute("aria-current", "page");
  });

  it("active stage changes with the route", () => {
    render(
      <MemoryRouter initialEntries={["/p/Forma/deliver"]}>
        <StageNavigation projectId="Forma" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Deliver" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});