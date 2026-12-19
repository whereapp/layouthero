import { describe, expect, test } from "vitest";
import { K07_THRESHOLDS, evaluateK07Interaction } from "./k07Budget.ts";

describe("PF12 K07 interaction budget evaluator", () => {
  test("passes when visibleFrame, draw, and command p95 meet K07 thresholds", () => {
    const result = evaluateK07Interaction({
      interaction: "pan",
      elementCount: 500,
      viewport: { width: 1440, height: 900 },
      visibleFrameMs: Array.from({ length: 40 }, (_, i) => 6 + (i % 5) * 1.2),
      drawMs: Array.from({ length: 40 }, (_, i) => 4 + (i % 5) * 1.0),
      commandMs: Array.from({ length: 40 }, (_, i) => 0.4 + (i % 4) * 0.2),
    });

    expect(result.status).toBe("PASS");
    expect(result.visibleFrame.status).toBe("PASS");
    expect(result.draw.status).toBe("PASS");
    expect(result.command.status).toBe("PASS");
    expect(result.visibleFrame.summary.p95).toBeLessThanOrEqual(
      K07_THRESHOLDS.visibleFrameP95Ms,
    );
    expect(result.openReasons).toEqual([]);
  });

  test("negative test: unmet p95 keeps status OPEN even when mean and p50 are well within budget", () => {
    // 18 fast samples (~5ms) + 2 tail spikes (42ms) => p50=5ms, mean=8.7ms (<16.7ms),
    // but p95=42ms (>16.7ms) MUST keep gate OPEN.
    const visibleFrameMs = [...Array.from({ length: 18 }, () => 5.0), 42.0, 44.0];
    const drawMs = [...Array.from({ length: 18 }, () => 3.5), 18.0, 21.0];
    const commandMs = Array.from({ length: 20 }, () => 2.0);

    const result = evaluateK07Interaction({
      interaction: "drag",
      elementCount: 500,
      viewport: { width: 1440, height: 900 },
      visibleFrameMs,
      drawMs,
      commandMs,
    });

    expect(result.visibleFrame.summary.p50).toBeLessThan(10);
    expect(result.visibleFrame.summary.mean).toBeLessThan(
      K07_THRESHOLDS.visibleFrameP95Ms,
    );
    expect(result.visibleFrame.summary.p95).toBeGreaterThan(
      K07_THRESHOLDS.visibleFrameP95Ms,
    );
    expect(result.visibleFrame.status).toBe("OPEN");
    expect(result.draw.status).toBe("OPEN");
    expect(result.command.status).toBe("PASS");
    expect(result.status).toBe("OPEN");
    expect(result.openReasons.length).toBe(2);
  });
});
