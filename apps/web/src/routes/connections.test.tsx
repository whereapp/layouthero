import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SettingsConnections } from "./Review";

function fillLocalForm(values: {
  name?: string;
  endpoint: string;
  model?: string;
  allowlist?: string;
}) {
  if (values.name !== undefined) {
    fireEvent.change(screen.getByLabelText("Nazwa profilu"), { target: { value: values.name } });
  }
  fireEvent.change(screen.getByLabelText("Adres endpointu (loopback)"), {
    target: { value: values.endpoint },
  });
  fireEvent.change(screen.getByLabelText("Model"), {
    target: { value: values.model ?? "qwen2.5-coder" },
  });
  fireEvent.change(screen.getByLabelText("Allowlista adresów (przecinki)"), {
    target: { value: values.allowlist ?? "" },
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Connections local model profile and cloud denial (AI01)", () => {
  it("denies non-loopback endpoints and loopback addresses outside the allowlist before any fetch", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsConnections />);

    expect(
      screen.getByRole("button", { name: "Configure" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Configure" })).toHaveAccessibleDescription(
      /Niedostępne/,
    );
    expect(screen.getByRole("button", { name: "Manage" })).toBeDisabled();
    expect(screen.getByText("Custom provider (cloud — wyłączony)")).toBeInTheDocument();
    expect(screen.queryByText("Custom provider", { selector: "h3", exact: true })).toBeNull();

    fillLocalForm({ name: "Cloud", endpoint: "https://api.example.com/v1", allowlist: "api.example.com" });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj profil i wykryj możliwości" }));
    expect(screen.getByTestId("local-model-error").textContent).toContain(
      "LOCAL_ENDPOINT_NOT_LOOPBACK",
    );
    expect(screen.getByTestId("local-model-error").textContent).toContain(
      "not a loopback address",
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("local-profile")).not.toBeInTheDocument();
    expect(screen.getByTestId("connection-log-empty")).toBeInTheDocument();

    fillLocalForm({
      name: "Local Qwen",
      endpoint: "http://127.0.0.1:11434/v1",
      allowlist: "127.0.0.1:9999",
    });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj profil i wykryj możliwości" }));
    expect(screen.getByTestId("local-model-error").textContent).toContain(
      "LOCAL_ENDPOINT_NOT_ALLOWED",
    );
    expect(screen.getByTestId("local-model-error").textContent).toContain(
      "is not in the explicit allowlist",
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("local-profile")).not.toBeInTheDocument();

    fillLocalForm({
      name: "Missing model",
      endpoint: "http://127.0.0.1:11434/v1",
      model: "",
      allowlist: "127.0.0.1:11434",
    });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj profil i wykryj możliwości" }));
    expect(screen.getByTestId("local-model-error").textContent).toBe(
      "Podaj nazwę modelu lokalnego.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("detects local capabilities, shows them with the connection log and clears the log", async () => {
    let resolveFetch: ((response: Response) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsConnections />);

    fillLocalForm({
      name: "Local Qwen",
      endpoint: "http://127.0.0.1:11434/v1",
      model: "qwen2.5-coder",
      allowlist: "127.0.0.1:11434",
    });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj profil i wykryj możliwości" }));
    expect(screen.getByTestId("local-model-loading").textContent).toContain(
      "Wykrywam możliwości lokalnego modelu",
    );
    expect(screen.getByTestId("local-profile").textContent).toContain(
      "Profil: Local Qwen (local-qwen) · endpoint http://127.0.0.1:11434/v1 · model qwen2.5-coder",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("http://127.0.0.1:11434/v1/capabilities");
    expect((fetchMock.mock.calls[0]![1] as RequestInit).method).toBe("GET");

    resolveFetch!(
      jsonResponse({
        model: "qwen2.5-coder",
        supports_text: true,
        supports_images: false,
        tools: ["read", "propose"],
        streaming: true,
        max_context_tokens: 8192,
      }),
    );
    await screen.findByTestId("local-capabilities");
    const caps = screen.getByTestId("local-capabilities").textContent ?? "";
    expect(caps).toContain("Wykryte możliwości (probe)");
    expect(caps).toContain("qwen2.5-coder");
    expect(caps).toContain("Tekstobsługiwany");
    expect(caps).toContain("zablokowane przed wysłaniem (brak obsługi obrazów)");
    expect(caps).toContain("Wejściatext");
    expect(caps).toContain("Kontekst8192 tokenów");
    expect(caps).toContain("Narzędziaread, propose");
    expect(caps).toContain("Strumień / anulowanietak / tak");
    expect(screen.queryByTestId("local-model-loading")).not.toBeInTheDocument();
    expect(screen.queryByTestId("local-model-error")).not.toBeInTheDocument();

    const log = screen.getByTestId("connection-log");
    expect(log.textContent).toContain("capability_probe · ok · local");
    expect(log.textContent).toContain("supports_images=false");
    const entry = screen.getByTestId("log-entry-1");
    expect(entry).toHaveAttribute("data-outcome", "ok");

    fireEvent.click(screen.getByRole("button", { name: "Wyczyść rejestr" }));
    expect(screen.getByTestId("connection-log-empty").textContent).toContain(
      "Brak wpisów rejestru połączeń.",
    );
    expect(screen.queryByTestId("connection-log")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wyczyść rejestr" })).toBeDisabled();
  });

  it("reports a failed capability probe and records the error in the connection log", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "down" }, 500));
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsConnections />);

    fillLocalForm({
      name: "Local Qwen",
      endpoint: "http://127.0.0.1:11434/v1",
      allowlist: "127.0.0.1:11434",
    });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj profil i wykryj możliwości" }));
    await waitFor(() => expect(screen.getByTestId("local-model-error")).toBeInTheDocument());
    expect(screen.getByTestId("local-model-error").textContent).toContain("ENDPOINT_UNREACHABLE");
    expect(screen.getByTestId("local-model-error").textContent).toContain(
      "Local capability probe failed with status 500.",
    );
    expect(screen.queryByTestId("local-capabilities")).not.toBeInTheDocument();
    expect(screen.getByTestId("local-profile")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const log = screen.getByTestId("connection-log");
    expect(log.textContent).toContain("capability_probe · error · local");
    expect(log.textContent).toContain("status_500");
    expect(screen.getByTestId("log-entry-1")).toHaveAttribute("data-outcome", "error");
    expect(screen.queryByTestId("local-model-loading")).not.toBeInTheDocument();
  });
});
