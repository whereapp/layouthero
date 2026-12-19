// SE06 — privacy data flows: acceptance (every category names recipient,
// verifiable basis and deletion path) and negative probe (unknown flows are
// disabled before sharing; disabled flows never share).
import { describe, expect, it } from "vitest";
import {
  createDataFlowGate,
  defaultDataFlowRegister,
  validateFlowRecord,
  type DataFlowRecord,
} from "./dataFlows";

describe("SE06 data-flow register", () => {
  it("Odbiór: every category has recipient, verifiable basis and deletion path", () => {
    const gate = createDataFlowGate();
    const report = gate.reviewReport();
    const categories = report.map((row) => row.category).sort();
    expect(categories).toEqual([
      "backups",
      "diagnostics",
      "local-project",
      "local-secrets",
      "logs",
      "provider-request",
      "telemetry",
    ]);
    for (const row of report) {
      expect(row.recipient.trim().length).toBeGreaterThan(0);
      expect(row.legalBasisVerification.trim().length).toBeGreaterThan(0);
      expect(row.deletion.trim().length).toBeGreaterThan(0);
    }
    for (const record of gate.flows()) {
      expect(validateFlowRecord(record).ok).toBe(true);
    }
  });

  it("Odbiór: local flows stay local; provider requests and diagnostics are opt-in", () => {
    const gate = createDataFlowGate();
    expect(gate.canShare("local-project")).toBe(true);
    expect(gate.canShare("provider-request")).toBe(false);
    expect(gate.canShare("diagnostics")).toBe(false);
    expect(gate.canShare("telemetry")).toBe(false);
    const provider = gate.flows().find((flow) => flow.id === "provider-request")!;
    expect(provider.enabledByDefault).toBe(false);
    expect(provider.optional).toBe(true);
    expect(provider.recipient).toContain("User-configured");
  });

  it("Próba negatywna: unknown flow is disabled before sharing", () => {
    const gate = createDataFlowGate();
    expect(gate.canShare("unknown-exfiltration")).toBe(false);
    const decision = gate.share("unknown-exfiltration");
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toContain("unknown data flow");
    expect(gate.setEnabled("unknown-exfiltration", true).ok).toBe(false);
  });

  it("Próba negatywna: disabling a flow blocks sharing; re-enabling restores it", () => {
    const gate = createDataFlowGate();
    expect(gate.share("local-project").allowed).toBe(true);
    expect(gate.setEnabled("local-project", false).ok).toBe(true);
    expect(gate.canShare("local-project")).toBe(false);
    expect(gate.share("local-project").allowed).toBe(false);
    expect(gate.setEnabled("local-project", true).ok).toBe(true);
    expect(gate.share("local-project").allowed).toBe(true);
  });

  it("Próba negatywna: incomplete record (no deletion path) cannot be registered", () => {
    const gate = createDataFlowGate();
    const incomplete: DataFlowRecord = {
      id: "new-flow",
      category: "logs",
      description: "some new flow",
      recipient: "third party",
      purpose: "unknown",
      legalBasisVerification: "",
      retention: "forever",
      deletion: "",
      enabledByDefault: true,
      optional: false,
    };
    const result = gate.registerFlow(incomplete);
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(expect.arrayContaining(["legalBasisVerification", "deletion"]));
    expect(gate.canShare("new-flow")).toBe(false);
  });

  it("opt-in provider flow shares only after explicit enable", () => {
    const gate = createDataFlowGate();
    expect(gate.share("provider-request").allowed).toBe(false);
    gate.setEnabled("provider-request", true);
    expect(gate.share("provider-request").allowed).toBe(true);
  });

  it("default register is valid and telemetry is absent by default", () => {
    const records = defaultDataFlowRegister();
    expect(records.length).toBe(7);
    const telemetry = records.find((record) => record.category === "telemetry")!;
    expect(telemetry.enabledByDefault).toBe(false);
    expect(telemetry.recipient).toContain("none");
  });
});
