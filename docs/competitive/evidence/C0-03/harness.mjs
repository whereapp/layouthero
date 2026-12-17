// C0-03: diagnostyka osobnych syntetycznych scen na tym samym hoście.
// Test zgodności geometrii dotyczy OpenPencil i niezależnej referencji JavaScript.
// Nie zmienia kodu produkcyjnego. Używa istniejących publicznych adapterow (lh-bench binary, OpenPencil fixture.mjs/candidate.mjs).
import {execFileSync} from 'node:child_process';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fixture, geometry, flatten, verifyCommands} from '../../../../benchmarks/m0/openpencil/fixture.mjs';
import {project, layout, boxes} from '../../../../benchmarks/m0/openpencil/candidate.mjs';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const NATIVE_BIN = join(REPO, 'target/release/lh-bench');
const OUT = join(REPO, 'docs/competitive/evidence/C0-03');
mkdirSync(OUT, {recursive: true});

const WIDTHS = [320, 390, 768];
const NATIVE_SAMPLES = 200;
const OP_WARM = 200;
const OP_SKIP = 10;
const REPS = 3;

const percentile = (samples, fraction) => {
  const s = [...samples].sort((a, b) => a - b);
  const idx = Math.ceil(s.length * fraction) - 1;
  return s[Math.max(0, Math.min(idx, s.length - 1))];
};

// ---------- Native side (lh-bench, niezmieniony adapter publiczny) ----------
const runNative = (width, samples) => {
  const out = execFileSync(NATIVE_BIN, [String(500), String(width), String(samples)], {encoding: 'utf8'});
  return JSON.parse(out);
};

// ---------- OpenPencil side (public adapter, geometry = niecache'owany reference) ----------
const opTiming = (width) => {
  const doc = fixture(width);
  const read = JSON.parse(JSON.stringify(doc)); // disk roundtrip equivalent
  const nodes = flatten(read).length;

  // Niecache'owany solve geometrii + materializacja boxow (warstwa porównywalna z Native run_layout).
  let ts = [];
  for (let i = 0; i < OP_SKIP + OP_WARM; i++) {
    const start = performance.now();
    geometry(read);
    if (i >= OP_SKIP) ts.push(performance.now() - start);
  }
  const baseline = {samples: ts.length, p50_ms: Number(percentile(ts, 0.5).toFixed(3)), p95_ms: Number(percentile(ts, 0.95).toFixed(3))};

  // Cached layout + projekcja (referencja, inna warstwa niz Native).
  const p = project(read);
  layout(p, read);
  let cts = [];
  for (let i = 0; i < OP_SKIP + OP_WARM; i++) {
    const start = performance.now();
    layout(p, read);
    boxes(p, read);
    if (i >= OP_SKIP) cts.push(performance.now() - start);
  }
  const cached = {samples: cts.length, p50_ms: Number(percentile(cts, 0.5).toFixed(3)), p95_ms: Number(percentile(cts, 0.95).toFixed(3))};

  // Semantic result: zachowanie ID + spójność cached vs non-cached (maxGeometryDelta).
  const reference = geometry(read);
  const actual = boxes(p, read);
  const byId = new Map(actual.map((b) => [b.id, b]));
  let maxDelta = 0;
  let idMismatch = 0;
  let missingIds = 0;
  for (const b of reference) {
    const a = byId.get(b.id);
    if (!a) { missingIds++; continue; }
    if (a.kind !== b.kind) idMismatch++;
    for (const key of ['x', 'y', 'w', 'h']) maxDelta = Math.max(maxDelta, Math.abs((a[key] ?? 0) - (b[key] ?? 0)));
  }
  // verifyCommands: edit/inverse/redo semantic stability + stale rejection (OpenPencil public API).
  verifyCommands(read);

  return {nodes, baseline, cached, maxDelta, idMismatch, missingIds, checks: 'fixture disk roundtrip; text edit/inverse/redo; stale and failed batch; candidate projection; exact hit mapping'};
};

const results = {host: {platform: process.platform, arch: process.arch, node: process.version, cpu: 'shared cloud host'}, widths: []};

for (const width of WIDTHS) {
  const widthResult = {width, nodes: 500, native: [], op: null};
  for (let rep = 0; rep < REPS; rep++) {
    const n = runNative(width, NATIVE_SAMPLES);
    const repFile = join(OUT, `harness-raw-native-${width}-rep${rep}.json`);
    writeFileSync(repFile, JSON.stringify({rep, width, native: n}, null, 2));
    widthResult.native.push({rep, full_warm_p95_ms: n.full_warm_p95_ms, incremental_p95_ms: n.incremental_p95_ms, affected_count: n.affected_count, hash_match: n.hash_match, samples: NATIVE_SAMPLES, file: repFile});
  }
  const op = opTiming(width);
  const opFile = join(OUT, `harness-raw-op-${width}.json`);
  writeFileSync(opFile, JSON.stringify({width, op}, null, 2));
  widthResult.op = {...op, file: opFile};
  results.widths.push(widthResult);
}

const summary = {
  ...results,
  comparison: results.widths.map((w) => {
    const nat = w.native;
    const avgFull = nat.reduce((a, r) => a + r.full_warm_p95_ms, 0) / nat.length;
    const avgInc = nat.reduce((a, r) => a + r.incremental_p95_ms, 0) / nat.length;
    return {
      width: w.width,
      nodes: w.nodes,
      native_full_warm_p95_ms: Number(avgFull.toFixed(3)),
      native_incremental_p95_ms: Number(avgInc.toFixed(3)),
      native_hash_match: nat.every((r) => r.hash_match),
      native_affected_count: nat[0].affected_count,
      op_baselineGeometry_p95_ms: w.op.baseline.p95_ms,
      op_cachedLayoutGeometry_p95_ms: w.op.cached.p95_ms,
      op_maxGeometryDelta_cached_vs_reference: w.op.maxDelta,
      op_id_mismatch: w.op.idMismatch,
      op_missing_ids: w.op.missing_ids,
      semantic_id_preserved: w.op.idMismatch === 0 && w.op.missingIds === 0,
      semantic_cached_matches_reference: w.op.maxDelta <= 0.5,
      note: "Stosunek cached+projekcja/czysty-layout to roznica warstw, nierownowaznosc. BaselineGeometry mierzy niezależną referencję JavaScript, bez uruchamiania silnika OpenPencil."
    };
  })
};
writeFileSync(join(OUT, 'harness-results.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary.comparison, null, 2));
