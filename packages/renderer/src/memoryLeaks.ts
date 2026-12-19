export interface ResourceSnapshot {
  cycle: number;
  rssBytes: number;
  heapUsedBytes: number;
  handles: Record<string, number>;
}

export interface HandleGrowthAttribution {
  owner: string;
  startCount: number;
  endCount: number;
  deltaPerCycle: number;
  monotonicNonDecreasing: boolean;
}

export interface LeakAnalysisResult {
  cycles: number;
  steadyHeapBytes: number;
  peakHeapBytes: number;
  steadyRssBytes: number;
  peakRssBytes: number;
  heapGrowthBytes: number;
  rssGrowthBytes: number;
  leakingOwners: HandleGrowthAttribution[];
  leaked: boolean;
}

/**
 * Summarize open/close cycle snapshots, check tail steady-state vs start,
 * and attribute monotonic resource retention to the offending handle owner(s).
 */
export function analyzeResourceTrend(
  snapshots: readonly ResourceSnapshot[],
  options: { maxHeapGrowthBytes?: number; minWarmupCycles?: number } = {},
): LeakAnalysisResult {
  if (snapshots.length === 0) {
    return {
      cycles: 0,
      steadyHeapBytes: 0,
      peakHeapBytes: 0,
      steadyRssBytes: 0,
      peakRssBytes: 0,
      heapGrowthBytes: 0,
      rssGrowthBytes: 0,
      leakingOwners: [],
      leaked: false,
    };
  }

  const maxHeapGrowthBytes = options.maxHeapGrowthBytes ?? 8 * 1024 * 1024;
  const warmupCount = Math.min(
    snapshots.length - 1,
    Math.max(1, options.minWarmupCycles ?? Math.floor(snapshots.length / 5)),
  );
  const steadySlice = snapshots.slice(warmupCount);
  const tailSlice = snapshots.slice(Math.max(0, snapshots.length - 5));

  const steadyHeapBytes =
    tailSlice.reduce((acc, snap) => acc + snap.heapUsedBytes, 0) / tailSlice.length;
  const steadyRssBytes =
    tailSlice.reduce((acc, snap) => acc + snap.rssBytes, 0) / tailSlice.length;
  const peakHeapBytes = Math.max(...snapshots.map((snap) => snap.heapUsedBytes));
  const peakRssBytes = Math.max(...snapshots.map((snap) => snap.rssBytes));

  const baseline = steadySlice[0];
  const last = snapshots[snapshots.length - 1];
  const heapGrowthBytes = steadyHeapBytes - baseline.heapUsedBytes;
  const rssGrowthBytes = steadyRssBytes - baseline.rssBytes;

  const ownerNames = new Set<string>();
  for (const snap of snapshots) {
    for (const key of Object.keys(snap.handles)) {
      ownerNames.add(key);
    }
  }

  const leakingOwners: HandleGrowthAttribution[] = [];
  const spanCycles = Math.max(1, last.cycle - baseline.cycle);

  for (const owner of [...ownerNames].sort()) {
    const startCount = baseline.handles[owner] ?? 0;
    const endCount = last.handles[owner] ?? 0;
    if (endCount <= startCount) {
      continue;
    }

    let monotonicNonDecreasing = true;
    for (let i = warmupCount + 1; i < snapshots.length; i += 1) {
      const prev = snapshots[i - 1].handles[owner] ?? 0;
      const curr = snapshots[i].handles[owner] ?? 0;
      if (curr < prev) {
        monotonicNonDecreasing = false;
        break;
      }
    }

    if (monotonicNonDecreasing || endCount - startCount >= 3) {
      leakingOwners.push({
        owner,
        startCount,
        endCount,
        deltaPerCycle: (endCount - startCount) / spanCycles,
        monotonicNonDecreasing,
      });
    }
  }

  const leaked =
    leakingOwners.length > 0 || heapGrowthBytes > maxHeapGrowthBytes;

  return {
    cycles: snapshots.length,
    steadyHeapBytes,
    peakHeapBytes,
    steadyRssBytes,
    peakRssBytes,
    heapGrowthBytes,
    rssGrowthBytes,
    leakingOwners,
    leaked,
  };
}
