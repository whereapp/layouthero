// SE02 — visible source link: label, keyboard focus, deployment override.
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SourceLink, sourceOfferUrl } from "./SourceLink";

describe("SourceLink (SE02)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders a labeled, focusable link to the public repository by default", () => {
    render(<SourceLink />);
    const link = screen.getByRole("link", { name: /Kod źródłowy \(AGPL-3.0-only\)/i });
    expect(link).toHaveAttribute("href", "https://github.com/whereapp/layouthero");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    link.focus();
    expect(document.activeElement).toBe(link);
  });

  it("uses the deployment's exact source offer URL when configured", () => {
    vi.stubEnv("VITE_SOURCE_OFFER_URL", "https://github.com/whereapp/layouthero/tree/65236f3");
    expect(sourceOfferUrl()).toBe("https://github.com/whereapp/layouthero/tree/65236f3");
    render(<SourceLink />);
    expect(screen.getByRole("link", { name: /Kod źródłowy/i })).toHaveAttribute(
      "href",
      "https://github.com/whereapp/layouthero/tree/65236f3",
    );
  });

  it("ignores non-https override values", () => {
    vi.stubEnv("VITE_SOURCE_OFFER_URL", "javascript:alert(1)");
    expect(sourceOfferUrl()).toBe("https://github.com/whereapp/layouthero");
  });
});
