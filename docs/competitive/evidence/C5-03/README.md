# C5-03 — Comparable alpha performance gate

Measured on this machine with the existing `lh-bench` fixture. Numbers below come from this run. They are not copied from C1-06.

## Command

```sh
node scripts/perf/c5-03-benchmark.mjs
```

Optional: `C5_WARM` (default 100), `C5_COLD` (default 10), `C5_SIZES` (default `500,5000,50000`), `C5_SKIP_GPU=1`, `C5_SKIP_BROWSER=1`.

## Host

- OS: Ubuntu 26.04.1 LTS
- Kernel: Linux hermes 7.0.0-48-generic #48-Ubuntu SMP PREEMPT_DYNAMIC Wed Dec  2 13:12:37 UTC 2026 x86_64 GNU/Linux
- Node: v22.23.5
- CPU: Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz (4 threads)
- Memory: 23964884 KiB total, 15664344 KiB available at start
- GPU PCI: 00:02.0 VGA compatible controller [0300]: Intel Corporation Kaby Lake-S GT2 [HD Graphics 630] [8086:5912] (rev 04)
- lh-bench: `43b8e804f0f69ffe8fc9d5b74ba1ca31f6f566e320844ffb33bf489905c87288` (811256 bytes, mtime 2026-12-19T00:49:06.364Z)
- lh-gpu: `d5fb9daf3d5a2d708e140cca330abd4aa1038567f679c9ba4ac4b7d9ca459214` (7872248 bytes, mtime 2026-12-19T00:49:18.774Z)

## Method

- Same operation at every size: `lh-bench <nodes> 390 <samples>` from `benchmarks/native/bench`. The builder makes 20 row frames under one column root. Integer division means the constructed tree is smaller than the requested count (500 → 481, 5000 → 4981, 50000 → 49981). `affected_count` must equal that constructed count.
- Warm: 100 samples in one process. The binary's p95 includes the early samples; they are not discarded.
- Cold: 10 fresh processes per size, declared in this script. Each process runs one timed layout sample. This is not 100 cold samples.
- `lh-bench` times `run_layout` only. Process wall clock and RSS are recorded separately. The binary's own `peak_rss_mib()` returns 0 and is not used.
- The bench mutates the last node's width. On requested sizes 500, 5000, 50000, full_hash stayed equal to changed_hash while hash_match stayed true, so that check does not prove a visible edit. It only shows the dirty-seeded run matched a full recompute.
- Incremental timing is the existing dirty-seeded full recompute, not a sparse incremental layout.

## Native layout

| Requested | Constructed | Warm full p50 / p95 ms | Warm incremental p50 / p95 ms | Cold full p95 ms | Cold wall p95 ms | Warm peak RSS KiB | Steady RSS KiB | Processed |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 500 | 481 | 0.791 / 0.9237 | 0.77 / 0.8413 | 0.8745 | 7.898 | 3744 | 3944 | 481 |
| 5000 | 4981 | 8.5281 / 10.1467 | 10.7219 / 19.3728 | 10.9597 | 52.243 | 14864 | 15012 | 4981 |
| 50000 | 49981 | 122.5889 / 143.1465 | 132.8043 / 221.1951 | 155.6814 | 737.103 | 113096 | 113488 | 49981 |

Validation requires 100 warm samples, `hash_match: true`, and `affected_count` equal to the constructed node count.

## K07 on this host

K07 thresholds from docs/competitive/BENCHMARKS.md, compared on this host only. Not a cross-machine claim and not a statement that this CPU is the reference machine.

| Metric | Actual ms | Published threshold ms | Comparison |
|---|---:|---:|---|
| 500 full layout p95 | 0.9237 | 2.5 | within-published-threshold |
| 5000 full layout p95 | 10.1467 | 30 | within-published-threshold |
| 5000 incremental p95 | 19.3728 | 8 | above-published-threshold |
| 50000 full layout p95 | 143.1465 | — | stress-report-only |
| visible frame p95 <= 16.7 and draw <= 12 | — | 16.7 | not-measured-on-matched-fixture |

## GPU

Status: **measured-unmatched-workload**. lh-gpu times a ~61-node CPU raster plus a 4x4 wgpu clear. It does not run the 500/5k/50k lh-bench fixture, so CPU and GPU workloads are not matched.

```
GpuEvaluation {
    status: Available {
        adapter_name: "llvmpipe (LLVM 22.1.2, 256 bits)",
        backend: "Vulkan",
    },
    cpu_ms: 0.19476500000000002,
    gpu_ms: Some(
        1.543049,
    ),
    gpu_available: true,
}
GPU p95: 1.543 ms | CPU p95: 0.195 ms
```

## Browser and interaction

Interaction was measured on a blank new project at 1440×900. It is not the 500/5k/50k fixture.

| Browser | Status | Projects visible ms | Create→plan ms | Design canvas ms | Wheel pan ms | Hand drag ms | Text caret ms |
|---|---|---:|---:|---:|---:|---:|---:|
| chromium | measured | 160.88 | 131.208 | 106.792 | 53.892 | 149.193 | 174.042 |
| firefox | measured | 385.057 | 453.726 | 112.704 | 40.662 | 159.913 | 227.163 |
| webkit | inconclusive | — | — | — | — | — | — |
| webkit note | browserContext.newPage: Protocol error (Emulation.setAuthCredentials): Some arguments of method 'Emulation.setAuthCredentials' can't be processed | | | | | | |

## Matrix

| Lane | Size | Status | Detail |
|---|---|---|---|
| native-lh-bench-cpu-layout | 500 | measured | 100 warm samples, 10 declared cold processes, width 390 |
| browser-matched-fixture | 500 | inconclusive | The shipping web UI was not given the lh-bench 500/5k/50k document. Injecting that fixture would require source or storage changes outside this evidence script. |
| native-ui-shell | 500 | inconclusive | This host is Linux x86_64. No macOS, iOS, or Android native shell was available, and lh-bench is a headless layout binary rather than a native UI. |
| native-lh-bench-cpu-layout | 5000 | measured | 100 warm samples, 10 declared cold processes, width 390 |
| browser-matched-fixture | 5000 | inconclusive | The shipping web UI was not given the lh-bench 500/5k/50k document. Injecting that fixture would require source or storage changes outside this evidence script. |
| native-ui-shell | 5000 | inconclusive | This host is Linux x86_64. No macOS, iOS, or Android native shell was available, and lh-bench is a headless layout binary rather than a native UI. |
| native-lh-bench-cpu-layout | 50000 | measured | 100 warm samples, 10 declared cold processes, width 390 |
| browser-matched-fixture | 50000 | inconclusive | The shipping web UI was not given the lh-bench 500/5k/50k document. Injecting that fixture would require source or storage changes outside this evidence script. |
| native-ui-shell | 50000 | inconclusive | This host is Linux x86_64. No macOS, iOS, or Android native shell was available, and lh-bench is a headless layout binary rather than a native UI. |
| native-lh-gpu | unmatched | measured-unmatched-workload | lh-gpu times a ~61-node CPU raster plus a 4x4 wgpu clear. It does not run the 500/5k/50k lh-bench fixture, so CPU and GPU workloads are not matched. |
| browser-interaction-chromium | blank-document | measured | 1440x900 blank project. Not a matched 500/5k/50k fixture. |
| browser-interaction-firefox | blank-document | measured | 1440x900 blank project. Not a matched 500/5k/50k fixture. |
| browser-interaction-webkit | blank-document | inconclusive | browserContext.newPage: Protocol error (Emulation.setAuthCredentials): Some arguments of method 'Emulation.setAuthCredentials' can't be processed |
| browser-viewport-matrix | n/a | partial | This run measured interaction at 1440x900 only. 768 and 390 performance were not re-measured. M5-04 recorded brand/onboarding visibility, not these timings. |

## Gaps

- Cold sample count is 10 fresh processes per size, not 100. Warm sample count is 100.
- Requested node counts are not the constructed counts. The existing fixture uses 20 frames and integer division: 500→481, 5000→4981, 50000→49981. affected_count is checked against the constructed count.
- lh-bench mutates the last node, which is a frame in this builder. If full_hash equals changed_hash, hash_match does not prove a visible edit.
- Incremental samples are the existing dirty-seeded full recompute. affected_count covers the whole constructed tree.
- RSS is external /proc VmHWM and VmRSS. lh-bench peak_rss_mib() is stubbed to 0.
- GPU identity was recorded on the same host, but lh-gpu does not execute the 500/5k/50k fixture. Frame time and draw time for those sizes were not measured.
- Browser interaction, when measured, uses a blank project at 1440×900. 500/5k/50k were not loaded in Chromium, Firefox, or WebKit.
- Viewports 768 and 390 were not timed in this run. WebKit is attempted and recorded even when it fails.
- No native macOS, iOS, or Android UI target was available on this Linux host.
- Widths other than 390 were not repeated. K07 frame-budget targets (16.7 ms visible, 12 ms draw) were not measured on the matched fixture.

## Files

- `raw.json` — warm sample arrays, cold runs, memory summaries, GPU and browser payloads
- `report.json` — this summary
- `memory-log.jsonl` — RSS samples while `lh-bench` and `lh-gpu` ran
- `interaction-log.json` — browser events

