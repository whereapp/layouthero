import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { ThemeToggle } from "./components/ThemeToggle";
import { Button } from "./components/Button";
import { Shell } from "./components/Shell";
import { Projects } from "./routes/Projects";
import { Plan } from "./routes/Plan";
import { Explore } from "./routes/Explore";
import { Design } from "./routes/Design";
import { Review } from "./routes/Review";
import { Deliver } from "./routes/Deliver";
import { SettingsPreferences } from "./routes/Review";

const DEFAULT_PROJECT = { name: "Forma", branch: "main" };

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
});

describe("Route components", () => {
  it("renders Projects route content", () => {
    render(
      <BrowserRouter>
        <Projects />
      </BrowserRouter>,
    );
    expect(screen.getByText(/Create project/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent projects/i)).toBeInTheDocument();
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
