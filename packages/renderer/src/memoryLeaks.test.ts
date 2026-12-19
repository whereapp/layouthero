import { describe, expect, test } from "vitest";
import { analyzeResourceTrend, type ResourceSnapshot } from "./memoryLeaks.ts";

describe("PF16 resource leak detector", () => {
  test("passes when active handles and heap remain flat across 30 open/close cycles", () => {
    const snapshots: ResourceSnapshot[] = Array.from({ length: 30 }, (_, index) => ({
      cycle: index + 1,
      rssBytes: 210 * 1024 * 1024 + (index % 3) * 256 * 1024,
      heapUsedBytes: 28 * 1024 * 1024 + (index % 2) * 128 * 1024,
      handles: {
        "assetLayers.imageCache": 0,
        "renderer.wasmSession": 0,
        "storage.projectSession": 0,
        "documentStore.listeners": 0,
      },
    }));

    const analysis = analyzeResourceTrend(snapshots);
    expect(analysis.cycles).toBe(30);
    expect(analysis.leaked).toBe(false);
    expect(analysis.leakingOwners).toEqual([]);
  });

  test("negative test: attributes rising trend directly to the retained object owner", () => {
    const snapshots: ResourceSnapshot[] = Array.from({ length: 30 }, (_, index) => ({
      cycle: index + 1,
      rssBytes: 210 * 1024 * 1024 + index * 1024 * 1024,
      heapUsedBytes: 30 * 1024 * 1024 + index * 512 * 1024,
      handles: {
        "assetLayers.imageCache": index + 1,
        "renderer.wasmSession": 0,
        "storage.projectSession": 0,
      },
    }));

    const analysis = analyzeResourceTrend(snapshots);
    expect(analysis.leaked).toBe(true);
    expect(analysis.leakingOwners.length).toBe(1);
    expect(analysis.leakingOwners[0]).toMatchObject({
      owner: "assetLayers.imageCache",
      monotonicNonDecreasing: true,
    });
    expect(analysis.leakingOwners[0].deltaPerCycle).toBeCloseTo(1, 5);
  });
});
