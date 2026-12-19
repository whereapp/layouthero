export type K07InteractionKind = "pan" | "zoom" | "drag";

export type K07GateStatus = "PASS" | "OPEN";

export const K07_THRESHOLDS = {
  visibleFrameP95Ms: 16.7,
  drawP95Ms: 12.0,
  commandP95Ms: 100.0,
} as const;

export interface LatencySummary {
  n: number;
  min: number;
  mean: number;
  p50: number;
  p95: number;
  max: number;
}

export interface K07MetricCheck {
  metric: "visibleFrameMs" | "drawMs" | "commandMs";
  comparator: "<=" | "<";
  thresholdMs: number;
  summary: LatencySummary;
  status: K07GateStatus;
}

export interface K07InteractionEvaluation {
  interaction: K07InteractionKind;
  elementCount: number;
  viewport: { width: number; height: number };
  visibleFrame: K07MetricCheck;
  draw: K07MetricCheck;
  command: K07MetricCheck;
  status: K07GateStatus;
  openReasons: string[];
}

export function percentileSorted(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  );
  return sorted[index];
}

export function summarizeLatencySamples(samples: readonly number[]): LatencySummary {
  if (samples.length === 0) {
    return { n: 0, min: 0, mean: 0, p50: 0, p95: 0, max: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  return {
    n: sorted.length,
    min: sorted[0],
    mean: sum / sorted.length,
    p50: percentileSorted(sorted, 0.5),
    p95: percentileSorted(sorted, 0.95),
    max: sorted[sorted.length - 1],
  };
}

export function evaluateK07Metric(
  metric: K07MetricCheck["metric"],
  samples: readonly number[],
  thresholdMs: number,
  comparator: "<=" | "<" = "<=",
): K07MetricCheck {
  const summary = summarizeLatencySamples(samples);
  const passes =
    summary.n > 0 &&
    (comparator === "<" ? summary.p95 < thresholdMs : summary.p95 <= thresholdMs);
  return {
    metric,
    comparator,
    thresholdMs,
    summary,
    status: passes ? "PASS" : "OPEN",
  };
}

export function evaluateK07Interaction(input: {
  interaction: K07InteractionKind;
  elementCount: number;
  viewport: { width: number; height: number };
  visibleFrameMs: readonly number[];
  drawMs: readonly number[];
  commandMs: readonly number[];
}): K07InteractionEvaluation {
  const visibleFrame = evaluateK07Metric(
    "visibleFrameMs",
    input.visibleFrameMs,
    K07_THRESHOLDS.visibleFrameP95Ms,
    "<=",
  );
  const draw = evaluateK07Metric(
    "drawMs",
    input.drawMs,
    K07_THRESHOLDS.drawP95Ms,
    "<=",
  );
  const command = evaluateK07Metric(
    "commandMs",
    input.commandMs,
    K07_THRESHOLDS.commandP95Ms,
    "<",
  );

  const checks = [visibleFrame, draw, command];
  const openReasons = checks
    .filter((check) => check.status === "OPEN")
    .map(
      (check) =>
        `${check.metric} p95=${check.summary.p95.toFixed(2)}ms (mean=${check.summary.mean.toFixed(2)}ms, p50=${check.summary.p50.toFixed(2)}ms) fails ${check.comparator} ${check.thresholdMs}ms`,
    );

  return {
    interaction: input.interaction,
    elementCount: input.elementCount,
    viewport: input.viewport,
    visibleFrame,
    draw,
    command,
    status: openReasons.length === 0 ? "PASS" : "OPEN",
    openReasons,
  };
}
