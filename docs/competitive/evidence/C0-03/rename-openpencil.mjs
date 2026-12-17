import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const requireFromBenchmark = createRequire(
  new URL('../../../../benchmarks/m0/openpencil/package.json', import.meta.url),
);
const { SceneGraph } = await import(requireFromBenchmark.resolve('@open-pencil/scene-graph'));
const graph = new SceneGraph();
const page = graph.addPage('p1');
const root = graph.createNode('FRAME', page.id, { name: 'root', width: 100, height: 100 });
const text = graph.createNode('TEXT', root.id, { name: 'original', width: 100, height: 22 });
const id = text.id;
const warmup = 25;
const samples = 200;
const samplesMs = [];

for (let step = 0; step < warmup + samples; step += 1) {
  const name = step % 2 === 0 ? 'zaktualizowana nazwa' : 'original';
  const changes = { name };
  const start = performance.now();
  graph.updateNode(id, changes);
  const updated = graph.getNode(id);
  const elapsedMs = performance.now() - start;

  assert.equal(updated?.id, id);
  assert.equal(updated.name, name);
  if (step >= warmup) samplesMs.push(elapsedMs);
}

console.log(JSON.stringify({
  engine: 'OpenPencil',
  operation: 'rename text node and read it by stable ID',
  node_id: id,
  warmup,
  samples_ms: samplesMs,
  all_names_and_ids_verified: true,
}));
