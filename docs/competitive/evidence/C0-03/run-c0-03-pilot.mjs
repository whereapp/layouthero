// C0-03: wspólna ścieżka root→text na zamrożonych scenach C0-02 (390px, 6 briefów).
// Oba silniki filtrują tę samą ścieżkę: children obcięte do następcy, parent_id bez zmian.
// Przed mutacją snapshot idzie z DocumentStore i ze SceneGraph.getNode.
// Wspólna asercja: id, kind, name, parent_id, kolejność children, geometria.
// Pole text jest wyłączone — lh_core::Node go nie ma.
// Hash i rozmiar fixture są twardym warunkiem przy każdym odczycie pliku i przy rename.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const C002_GEN = join(REPO, 'docs/competitive/evidence/C0-02/fixtures/generated');
const MANIFEST_PATH = join(REPO, 'docs/competitive/evidence/C0-02/fixtures/fixtures-manifest.json');
const OUT = join(REPO, 'docs/competitive/evidence/C0-03');
const RUN_NATIVE = join(OUT, 'run-rename-native.sh');
const WIDTH = 390;
const WARMUP = 25;
const ITERS = 200;
const ALTERNATE_NAME = 'zaktualizowana nazwa';
const RESULT_PREFIX = 'equal-input-path';

const SHARED_ASSERTION_FIELDS = ['id', 'kind', 'name', 'parent_id', 'children', 'x', 'y', 'width', 'height', 'rotation'];
const EXCLUDED_FROM_SHARED_ASSERTION = ['text'];

mkdirSync(OUT, { recursive: true });

const requireFromBenchmark = createRequire(
  new URL('../../../../benchmarks/m0/openpencil/package.json', import.meta.url),
);
const { SceneGraph } = await import(requireFromBenchmark.resolve('@open-pencil/scene-graph'));

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const manifestByFile = new Map(manifest.fixtures.map((f) => [f.filename, f]));

const SCENES = [
  { brief: 'F01-1', state: 'invite:pending' },
  { brief: 'F02-1', state: 'catalog:default' },
  { brief: 'F03-1', state: 'today:empty' },
  { brief: 'F04-1', state: 'inventory:default' },
  { brief: 'F05-1', state: 'courses:default' },
  { brief: 'F06-1', state: 'home:default' },
];

const filenameFor = (brief, state, width) =>
  `${brief}_${state.replace(':', '-')}_${width}px.json`;

const percentile = (samples, fraction) => {
  const s = [...samples].sort((a, b) => a - b);
  const idx = Math.ceil(s.length * fraction) - 1;
  return s[Math.max(0, Math.min(idx, s.length - 1))];
};

const summaryStats = (samples) => ({
  samples: samples.length,
  p50_ms: Number(percentile(samples, 0.5).toFixed(3)),
  p95_ms: Number(percentile(samples, 0.95).toFixed(3)),
});

const SUPPORTED_SUBSET_BASE = {
  nodes: [
    { kind: 'frame', role: 'root scene frame', props: ['name', 'x', 'y', 'width', 'height', 'rotation'] },
    { kind: 'text', role: 'text node on path from root', props: ['name', 'x', 'y', 'width', 'height', 'rotation'] },
  ],
  property: 'name',
  shared_assertion_fields: SHARED_ASSERTION_FIELDS,
  excluded_from_shared_assertion: EXCLUDED_FROM_SHARED_ASSERTION,
  exclusion_reason: 'lh_core::Node nie ma pola treści tekstowej text; wspólna asercja go nie porównuje.',
  operations: {
    layoutHero: ['DocumentStore::apply_batch (Operation::UpdateNode, NodePatch.name)', 'find node by Id'],
    openPencil: ['SceneGraph::updateNode(id, {name})', 'SceneGraph::getNode(id)'],
  },
};

const TRANSACTION_COST = {
  layoutHero: 'apply_batch sprawdza expected_revision, klonuje dokument, nakłada UpdateNode na name, waliduje dokument, odkłada poprzedni dokument na stos undo i podnosi rewizję.',
  openPencil: 'updateNode zapisuje name w węźle grafu. Ta powierzchnia API nie ma rewizji, klonu dokumentu, walidacji drzewa ani stosu undo.',
  note: 'Wejście ścieżki i efekt na name są te same. Koszt transakcyjny wywołania jest inny. Percentyle opisują te wywołania w tym środowisku, bez mnożnika i bez rankingu produktowego.',
};

const UNSUPPORTED_FIELDS = {
  layoutHero: [
    'Node i NodePatch nie mają pola treści tekstowej text — wspólna asercja wyłącza text',
    'UpdateNode nie tworzy, nie usuwa i nie przenosi węzłów (osobne operacje: CreateNode, MoveNode, DeleteNode)',
    'Partia to Batch z expected_revision; nieaktualna rewizja jest odrzucana',
  ],
  openPencil: [
    'Brak modelu rewizji, wykrycia konfliktu, kolejki undo/redo i kluczy idempotencji w tej powierzchni API',
    'Pola visible/locked nie wchodzą do wspólnej asercji',
    'Węzeł rozdziela name (etykieta) od text (treść); text jest zapisane w grafie i wyłączone ze wspólnej asercji',
    'Brak partii transakcyjnej — mutacja natychmiastowa',
  ],
};

const SEMANTIC_DIFFERENCES = [
  'LayoutHero: Id to nieprzezroczysty typ (niepusty, max 128 znaków); OpenPencil: ID jako string, pinowane przez createNodeWithId.',
  'LayoutHero: name to nazwa węzła i jedyne pole tekstopochodne w modelu węzła; OpenPencil: name to etykieta, a treść tekstowa to osobne pole text, wyłączone ze wspólnej asercji.',
  'LayoutHero: apply_batch waliduje dokument (unikalne ID, głębokość ≤ 64) i odrzuca nieaktualną rewizję; OpenPencil: brak modelu konkurencyjnej rewizji w SceneGraph.',
  'LayoutHero: mutacja atomowa z historią undo/redo; OpenPencil: mutacja natychmiastowa w grafie sceny.',
];

const selectTextNode = (page) => {
  const nodes = page.nodes || [];
  const texts = nodes.filter((n) => n.kind === 'text');
  if (texts.length === 0) return null;
  const titled = texts.find((n) => String(n.id).includes('title'));
  return (titled || texts[0]).id;
};

const validateSceneTree = (page, rootId) => {
  const nodes = page.nodes || [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const problems = [];
  if (!byId.has(rootId)) problems.push(`root ${rootId} nie występuje w page.nodes`);
  const seen = new Set();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) { problems.push(`cykl w węźle ${id}`); continue; }
    seen.add(id);
    const node = byId.get(id);
    if (!node) { problems.push(`brakujący węzeł ${id}`); continue; }
    if (node.parent_id != null && node.parent_id !== undefined && !byId.has(node.parent_id)) {
      problems.push(`węzeł ${id}: zwisający parent_id ${node.parent_id}`);
    }
    for (const cid of (node.children || [])) {
      if (!byId.has(cid)) problems.push(`węzeł ${id}: zwisający child ${cid}`);
      else stack.push(cid);
    }
  }
  const lost = nodes.filter((n) => !seen.has(n.id)).map((n) => n.id);
  if (lost.length) problems.push(`węzły nieosiągalne z root: ${lost.slice(0, 5).join(', ')}`);
  return { ok: problems.length === 0, problems, nodeCount: nodes.length, reached: seen.size };
};

// Ta sama reguła co project_shared_path w rust-slice: wejście od parent_id, children = następca albo [].
const projectSharedPath = (page, rootId, textId) => {
  const nodes = page.nodes || [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const chain = [];
  let current = textId;
  const guard = new Set();
  while (current) {
    if (guard.has(current)) throw new Error(`cykl przy ${current}`);
    guard.add(current);
    const node = byId.get(current);
    if (!node) throw new Error(`brak węzła ${current}`);
    chain.push(node);
    if (current === rootId) break;
    if (node.parent_id == null) throw new Error(`węzeł ${current} nie ma parent_id przed rootem`);
    const parent = byId.get(node.parent_id);
    if (!parent) throw new Error(`zwisający parent_id ${node.parent_id}`);
    if (!(parent.children || []).includes(current)) {
      throw new Error(`rodzic ${parent.id} nie wymienia dziecka ${current}`);
    }
    current = node.parent_id;
    if (chain.length > 64) throw new Error('ścieżka głębsza niż 64');
  }
  if (chain.length === 0 || chain[chain.length - 1].id !== rootId) {
    throw new Error('ścieżka nie doszła do roota');
  }
  chain.reverse();
  if (chain[0].id !== rootId || chain[chain.length - 1].id !== textId) {
    throw new Error('ścieżka nie łączy roota z tekstem');
  }
  return chain.map((node, index) => {
    const next = chain[index + 1];
    if (next && !(node.children || []).includes(next.id)) {
      throw new Error(`children ${node.id} nie zawiera ${next.id}`);
    }
    const geometry = node.geometry;
    if (!geometry) throw new Error(`brak geometrii ${node.id}`);
    for (const key of ['x', 'y', 'width', 'height', 'rotation']) {
      if (typeof geometry[key] !== 'number') throw new Error(`geometria ${node.id}.${key}`);
    }
    return {
      id: node.id,
      kind: node.kind,
      name: node.name,
      parent_id: node.parent_id ?? null,
      children: next ? [next.id] : [],
      geometry,
      text: node.kind === 'text' ? (node.text ?? '') : undefined,
    };
  });
};

const expectedSnapshot = (projected) => projected.map((node) => ({
  id: node.id,
  kind: node.kind,
  name: node.name,
  parent_id: node.parent_id ?? null,
  children: [...(node.children || [])],
  x: node.geometry.x,
  y: node.geometry.y,
  width: node.geometry.width,
  height: node.geometry.height,
  rotation: node.geometry.rotation,
}));

const compareSnapshots = (labelA, a, labelB, b) => {
  if (SHARED_ASSERTION_FIELDS.some((field) => EXCLUDED_FROM_SHARED_ASSERTION.includes(field))) {
    throw new Error('wspólna asercja zawiera wyłączone pole');
  }
  const problems = [];
  if (!Array.isArray(a) || !Array.isArray(b)) {
    return { ok: false, problems: ['snapshot nie jest listą'], fields: SHARED_ASSERTION_FIELDS, excluded: EXCLUDED_FROM_SHARED_ASSERTION };
  }
  if (a.length !== b.length) {
    problems.push(`długość ścieżki: ${labelA}=${a.length} ${labelB}=${b.length}`);
  }
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    for (const field of EXCLUDED_FROM_SHARED_ASSERTION) {
      if (Object.prototype.hasOwnProperty.call(a[i], field) || Object.prototype.hasOwnProperty.call(b[i], field)) {
        problems.push(`[${i}] pole ${field} weszło do snapshota mimo wyłączenia`);
      }
    }
    for (const field of SHARED_ASSERTION_FIELDS) {
      const av = field === 'children' ? JSON.stringify(a[i][field] ?? []) : (a[i][field] ?? null);
      const bv = field === 'children' ? JSON.stringify(b[i][field] ?? []) : (b[i][field] ?? null);
      if (av !== bv) {
        problems.push(`[${i}] ${field}: ${labelA}=${JSON.stringify(a[i][field] ?? null)} ${labelB}=${JSON.stringify(b[i][field] ?? null)}`);
      }
    }
  }
  return { ok: problems.length === 0, problems, fields: SHARED_ASSERTION_FIELDS, excluded: EXCLUDED_FROM_SHARED_ASSERTION };
};

const proveParentAndGeometryDetected = (expected) => {
  if (!Array.isArray(expected) || expected.length === 0) {
    throw new Error('negatywna walidacja dostała pusty snapshot');
  }
  const index = expected.length > 1 ? 1 : 0;
  const badParent = JSON.parse(JSON.stringify(expected));
  badParent[index].parent_id = 'celowo-zly-rodzic';
  const parentResult = compareSnapshots('oczekiwane', expected, 'zly-rodzic', badParent);

  const badGeo = JSON.parse(JSON.stringify(expected));
  badGeo[0].x = Number(badGeo[0].x) + 13;
  badGeo[0].width = Number(badGeo[0].width) + 5;
  const geoResult = compareSnapshots('oczekiwane', expected, 'zla-geometria', badGeo);

  const parentDetected = !parentResult.ok && parentResult.problems.some((p) => p.includes('] parent_id:'));
  const geometryDetected = !geoResult.ok
    && geoResult.problems.some((p) => p.includes('] x:') || p.includes('] width:'));
  if (!parentDetected || !geometryDetected) {
    throw new Error(
      `negatywna walidacja nie wykryła błędu rodzica albo geometrii: parent=${parentDetected} geo=${geometryDetected}; ${parentResult.problems.join(' | ')}; ${geoResult.problems.join(' | ')}`,
    );
  }
  const intact = compareSnapshots('oczekiwane', expected, 'oczekiwane', expected);
  if (!intact.ok) throw new Error(`identyczny snapshot nie przeszedł asercji: ${intact.problems.join(' | ')}`);
  return {
    detected: true,
    parent_case: {
      node_index: index,
      injected_parent_id: 'celowo-zly-rodzic',
      ok: parentResult.ok,
      problems: parentResult.problems,
    },
    geometry_case: {
      node_index: 0,
      injected: 'x+=13, width+=5',
      ok: geoResult.ok,
      problems: geoResult.problems,
    },
  };
};

proveParentAndGeometryDetected([
  { id: 'root', kind: 'frame', name: 'root', parent_id: null, children: ['title'], x: 0, y: 0, width: 10, height: 20, rotation: 0 },
  { id: 'title', kind: 'text', name: 'title', parent_id: 'root', children: [], x: 1, y: 2, width: 3, height: 4, rotation: 0 },
]);

const kindFromOpenPencil = (type) => {
  if (type === 'FRAME') return 'frame';
  if (type === 'TEXT') return 'text';
  return String(type).toLowerCase();
};

const snapshotFromSceneGraph = (graph, ids) => ids.map((id) => {
  const node = graph.getNode(id);
  if (!node) throw new Error(`OpenPencil getNode(${id}) nie zwrócił węzła`);
  return {
    id: node.id,
    kind: kindFromOpenPencil(node.type),
    name: node.name,
    parent_id: node.parentId ?? null,
    children: [...node.childIds],
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
    rotation: node.rotation,
  };
});

const assertReadMatchesSnapshot = (node, pre) => {
  if (!node) throw new Error(`brak odczytu węzła ${pre.id}`);
  if (node.id !== pre.id) throw new Error(`id przy odczycie: ${node.id} != ${pre.id}`);
  if ((node.parentId ?? null) !== pre.parent_id) {
    throw new Error(`parent_id przy odczycie ${pre.id}: ${node.parentId} != ${pre.parent_id}`);
  }
  if (JSON.stringify(node.childIds) !== JSON.stringify(pre.children)) {
    throw new Error(`children przy odczycie ${pre.id}: ${JSON.stringify(node.childIds)} != ${JSON.stringify(pre.children)}`);
  }
  for (const key of ['x', 'y', 'width', 'height', 'rotation']) {
    if (node[key] !== pre[key]) throw new Error(`geometria ${key} przy odczycie ${pre.id}: ${node[key]} != ${pre[key]}`);
  }
};

const runNative = (fixturePath, pageId, rootId, textId, newName, expectSha, expectBytes) => {
  const env = {
    ...process.env,
    C003_FIXTURE: fixturePath,
    C003_PAGE_ID: pageId,
    C003_ROOT_ID: rootId,
    C003_TEXT_ID: textId,
    C003_NEW_NAME: newName,
    C003_EXPECT_SHA256: expectSha,
    C003_EXPECT_BYTES: String(expectBytes),
  };
  const out = execFileSync('bash', [RUN_NATIVE], { encoding: 'utf8', env, maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(out.trim());
};

const runOpenPencil = (pageId, rootId, textId, pageName, newName, projected, initialTextName) => {
  const graph = new SceneGraph();
  graph.addPage(pageName);

  for (const node of projected) {
    const kind = node.kind === 'frame' ? 'FRAME' : node.kind === 'text' ? 'TEXT' : null;
    if (!kind) throw new Error(`kind ${node.kind} nie jest na wspólnej ścieżce frame/text`);
    const props = {
      name: node.name,
      x: node.geometry.x,
      y: node.geometry.y,
      width: node.geometry.width,
      height: node.geometry.height,
      rotation: node.geometry.rotation,
    };
    if (node.kind === 'text') props.text = node.text ?? '';
    graph.createNodeWithId(node.id, kind, node.parent_id ?? null, props);
  }

  const ids = projected.map((node) => node.id);
  const preMutationSnapshot = snapshotFromSceneGraph(graph, ids);
  const preById = new Map(preMutationSnapshot.map((node) => [node.id, node]));
  const textPre = preById.get(textId);
  const rootPre = preById.get(rootId);
  if (!textPre || !rootPre) throw new Error('snapshot OpenPencil nie zawiera roota albo tekstu');

  const samplesMs = [];
  const nameA = initialTextName;
  const nameB = ALTERNATE_NAME;

  for (let step = 0; step < WARMUP + ITERS; step += 1) {
    const name = step % 2 === 0 ? nameB : nameA;
    const start = performance.now();
    graph.updateNode(textId, { name });
    const updated = graph.getNode(textId);
    const elapsedMs = performance.now() - start;
    if (!updated) throw new Error(`OpenPencil: pusty odczyt po rename (krok ${step})`);
    if (updated.id !== textId) throw new Error(`OpenPencil: id zmienione po rename (krok ${step})`);
    if (updated.name !== name) throw new Error(`OpenPencil: name nie zaktualizowane (krok ${step})`);
    assertReadMatchesSnapshot(updated, textPre);
    for (const id of ids) {
      assertReadMatchesSnapshot(graph.getNode(id), preById.get(id));
    }
    if (step >= WARMUP) samplesMs.push(elapsedMs);
  }

  graph.updateNode(textId, { name: newName });
  const finalNode = graph.getNode(textId);
  if (!finalNode) throw new Error('OpenPencil: pusty odczyt końcowy');
  if (finalNode.id !== textId) throw new Error('OpenPencil: końcowe id');
  if (finalNode.name !== newName) throw new Error(`OpenPencil: końcowe name ${finalNode.name}`);
  for (const id of ids) {
    assertReadMatchesSnapshot(graph.getNode(id), preById.get(id));
  }

  const textObserved = projected
    .filter((node) => node.kind === 'text')
    .map((node) => ({
      id: node.id,
      fixture_text_not_asserted: node.text ?? null,
      openPencil_text_not_asserted: graph.getNode(node.id)?.text ?? null,
      rust_has_text_field: false,
    }));

  return {
    engine: 'OpenPencil',
    operation: 'rename text node and read it by stable ID',
    input: 'shared_path_truncated_children_stable_parent_id',
    snapshot_origin: 'SceneGraph.getNode before updateNode',
    text_excluded_from_shared_assertion: true,
    scene: { pageId, rootId, textId, pageName },
    node_id: finalNode.id,
    frame_id: graph.getNode(rootId)?.id,
    page_id: graph.getNode(pageId)?.id ?? null,
    path_node_ids: preMutationSnapshot.map((node) => node.id),
    pre_mutation_snapshot: preMutationSnapshot,
    text_observed_not_asserted: textObserved,
    name_from: initialTextName,
    name_to: newName,
    warmup: WARMUP,
    iters: ITERS,
    samples_ms: samplesMs,
    reads_and_renames_hard_asserted: true,
    all_names_and_ids_verified: true,
    final_name_verified: newName,
    absolute_position_text: graph.getAbsolutePosition(textId),
  };
};

const requireThreeWay = (brief, state, expected, rustSnapshot, opSnapshot) => {
  const expectedVsRust = compareSnapshots('oczekiwane', expected, 'rust', rustSnapshot);
  const expectedVsOpenPencil = compareSnapshots('oczekiwane', expected, 'openpencil', opSnapshot);
  const rustVsOpenPencil = compareSnapshots('rust', rustSnapshot, 'openpencil', opSnapshot);
  const ok = expectedVsRust.ok && expectedVsOpenPencil.ok && rustVsOpenPencil.ok;
  if (!ok) {
    const details = [expectedVsRust, expectedVsOpenPencil, rustVsOpenPencil]
      .flatMap((item) => item.problems)
      .join(' | ');
    throw new Error(`wspólna asercja ścieżki ${brief}/${state}: ${details}`);
  }
  return { ok, expectedVsRust, expectedVsOpenPencil, rustVsOpenPencil };
};

const results = {
  task: 'C0-03',
  run: RESULT_PREFIX,
  host: { platform: process.platform, arch: process.arch, node: process.version },
  method: 'Zamrożone sceny C0-02 (390px). Oba silniki dostają ścieżkę root→text: children obcięte do następcy, parent_id bez zmian. Przed mutacją snapshot z DocumentStore i SceneGraph.getNode jest porównywany z oczekiwaną strukturą. Pomiar: rename i odczyt name.',
  scope_note: 'Wspólna asercja obejmuje id, kind, name, parent_id, kolejność children i geometrię (x, y, width, height, rotation). Pole text jest wyłączone, bo lh_core::Node go nie przechowuje. Hash SHA-256 i rozmiar fixture są twardym warunkiem przy każdym odczycie pliku i przy rename. Poprzednie pliki pilot-raw-*, equitable-projection-*, rename-*, harness-* i native_* zostają jako pomiary historyczne.',
  shared_assertion_fields: SHARED_ASSERTION_FIELDS,
  excluded_from_shared_assertion: EXCLUDED_FROM_SHARED_ASSERTION,
  transaction_cost: TRANSACTION_COST,
  supported_subset_base: SUPPORTED_SUBSET_BASE,
  unsupported_fields: UNSUPPORTED_FIELDS,
  semantic_differences: SEMANTIC_DIFFERENCES,
  limitations: [
    'Pomiar obejmuje zmianę name i odczyt po stabilnym ID na wspólnej ścieżce root→text.',
    'Pełne drzewo fixture zostaje w pliku; do obu silników wchodzi obcięta ścieżka.',
    'Treść text jest poza wspólną asercją.',
    'Pilot obejmuje jedną szerokość (390px) i jeden stan na brief.',
    'Percentyle nie są mnożnikiem ani rankingiem silników.',
  ],
  scenes: [],
};

for (const scene of SCENES) {
  const { brief, state } = scene;
  const fileName = filenameFor(brief, state, WIDTH);
  const fixturePath = join(C002_GEN, fileName);
  const manifestEntry = manifestByFile.get(fileName);
  if (!manifestEntry) throw new Error(`brak wpisu manifestu: ${fileName}`);

  let jsFrozenChecks = 0;
  const assertFrozen = () => {
    jsFrozenChecks += 1;
    const fixtureRaw = readFileSync(fixturePath);
    const sha = createHash('sha256').update(fixtureRaw).digest('hex');
    if (sha !== manifestEntry.sha256) {
      throw new Error(`hash fixture ${fileName}: ${sha} != ${manifestEntry.sha256}`);
    }
    if (fixtureRaw.length !== manifestEntry.bytes) {
      throw new Error(`rozmiar fixture ${fileName}: ${fixtureRaw.length} != ${manifestEntry.bytes}`);
    }
    return fixtureRaw;
  };

  const fixtureRaw = assertFrozen();
  const fixture = JSON.parse(fixtureRaw.toString('utf8'));
  if (!fixture.metadata || fixture.metadata.briefId !== brief) throw new Error(`Fixture ${fileName}: briefId`);
  if (fixture.metadata.stateId !== state) throw new Error(`Fixture ${fileName}: stateId`);
  if (fixture.metadata.width !== WIDTH) throw new Error(`Fixture ${fileName}: width`);
  if (fixture.metadata.isStandin !== false) throw new Error(`Fixture ${fileName}: to nie jest scena pilotowa`);

  const page = fixture.pages[0];
  const pageId = page.id;
  const rootId = page.root;
  const pageName = page.name;
  const textId = selectTextNode(page);
  if (!textId) throw new Error(`Fixture ${fileName}: brak węzła tekstowego`);
  const tree = validateSceneTree(page, rootId);
  if (!tree.ok) throw new Error(`Fixture ${fileName}: drzewo ${tree.problems.join('; ')}`);

  const projected = projectSharedPath(page, rootId, textId);
  const expected = expectedSnapshot(projected);
  if (projected.length >= page.nodes.length) {
    throw new Error(`Fixture ${fileName}: ścieżka nie jest mniejsza od pełnego drzewa`);
  }
  const negativeValidation = proveParentAndGeometryDetected(expected);
  const initialTextName = projected[projected.length - 1].name;
  const newName = `pilot:${brief}:${state} zaktualizowana`;

  console.log(`=== ${brief} / ${state} @ ${WIDTH}px (root=${rootId}, text=${textId}) ===`);
  console.log(`  Ścieżka: ${projected.map((n) => `${n.kind}:${n.id} parent=${n.parent_id} children=${JSON.stringify(n.children)}`).join(' → ')}`);

  assertFrozen();
  const native = runNative(fixturePath, pageId, rootId, textId, newName, manifestEntry.sha256, manifestEntry.bytes);
  assertFrozen();
  const openpencil = runOpenPencil(pageId, rootId, textId, pageName, newName, projected, initialTextName);
  assertFrozen();

  if (native.input !== 'shared_path_truncated_children_stable_parent_id') {
    throw new Error('Rust nie zgłosił wspólnej ścieżki');
  }
  if (native.snapshot_origin !== 'DocumentStore::current before apply_batch') {
    throw new Error('snapshot Rust nie pochodzi z DocumentStore przed mutacją');
  }
  if (native.text_excluded_from_shared_assertion !== true || native.text_field_in_node_model !== false) {
    throw new Error('Rust nie wyłączył pola text ze wspólnej asercji');
  }
  if (native.loaded_node_count !== expected.length) {
    throw new Error(`Rust załadował ${native.loaded_node_count} węzłów, ścieżka ma ${expected.length}`);
  }
  if (native.fixture_node_count !== page.nodes.length) {
    throw new Error(`Rust widział ${native.fixture_node_count} węzłów fixture, plik ma ${page.nodes.length}`);
  }
  if (!(native.loaded_node_count < native.fixture_node_count)) {
    throw new Error('DocumentStore dostał pełne page.nodes');
  }
  if (native.frozen_fixture_checks < 3) {
    throw new Error(`Rust sprawdził hash/rozmiar ${native.frozen_fixture_checks} razy`);
  }
  if (native.reads_and_renames_hard_asserted !== true || openpencil.reads_and_renames_hard_asserted !== true) {
    throw new Error('odczyt albo rename nie był twardym warunkiem');
  }
  if (native.node_id !== textId || openpencil.node_id !== textId || openpencil.frame_id !== rootId) {
    throw new Error('id węzła albo roota rozjechało się po rename');
  }
  if (native.final_name_verified !== newName || openpencil.final_name_verified !== newName) {
    throw new Error('końcowe name nie przeszło twardego odczytu');
  }
  if (native.name_from !== initialTextName) {
    throw new Error(`nazwa początkowa Rust ${native.name_from} != fixture ${initialTextName}`);
  }

  const structureValidation = requireThreeWay(brief, state, expected, native.pre_mutation_snapshot, openpencil.pre_mutation_snapshot);

  const sceneResult = {
    brief,
    state,
    width: WIDTH,
    fixture: {
      file: fileName,
      bytes: fixtureRaw.length,
      sha256: manifestEntry.sha256,
      sha256_match: true,
      bytes_match: fixtureRaw.length === manifestEntry.bytes,
      manifest_entry: manifestEntry,
      js_frozen_checks: jsFrozenChecks,
      rust_frozen_checks: native.frozen_fixture_checks,
    },
    scene: { briefId: fixture.metadata.briefId, stateId: fixture.metadata.stateId, pageId, rootId, pageName },
    supported_subset_applied: {
      nodes: projected.map((node) => ({
        id: node.id,
        kind: node.kind,
        role: node.kind === 'frame'
          ? (node.parent_id === null ? 'root scene frame' : 'intermediate frame')
          : 'text node on path from root',
        parent_id: node.parent_id,
        children: node.children,
        props: ['name', 'x', 'y', 'width', 'height', 'rotation'],
      })),
      property: 'name',
      shared_assertion_fields: SHARED_ASSERTION_FIELDS,
      excluded_from_shared_assertion: EXCLUDED_FROM_SHARED_ASSERTION,
      operations: SUPPORTED_SUBSET_BASE.operations,
    },
    textNodeSelected: textId,
    pathLength: expected.length,
    fixtureNodeCount: page.nodes.length,
    loadedNodeCount: native.loaded_node_count,
    pathNodeIds: expected.map((node) => node.id),
    pathNodeKinds: expected.map((node) => node.kind),
    treeIntegrity: { ok: tree.ok, problems: tree.problems, nodeCount: tree.nodeCount, reached: tree.reached },
    expected_snapshot: expected,
    structureValidation,
    negative_validation: negativeValidation,
    transaction_cost: TRANSACTION_COST,
    native,
    openPencil: openpencil,
    id_behavior: {
      layoutHero: native.all_names_and_ids_verified === true && native.node_id === textId,
      openPencil: openpencil.all_names_and_ids_verified === true && openpencil.node_id === textId && openpencil.frame_id === rootId,
    },
    property_read_modify: {
      property: 'name',
      from: initialTextName,
      to: newName,
      checked: {
        layoutHero: native.final_name_verified === newName,
        openPencil: openpencil.final_name_verified === newName,
      },
    },
    unsupported_fields: UNSUPPORTED_FIELDS,
    semantic_differences: SEMANTIC_DIFFERENCES,
  };

  const outFile = join(OUT, `${RESULT_PREFIX}-${brief}_${state.replace(':', '-')}_${WIDTH}px.json`);
  writeFileSync(outFile, JSON.stringify(sceneResult, null, 2));
  results.scenes.push(sceneResult);

  const n = summaryStats(native.samples_ms);
  const o = summaryStats(openpencil.samples_ms);
  console.log(
    `  native p50=${n.p50_ms} ms p95=${n.p95_ms} ms | openPencil p50=${o.p50_ms} ms p95=${o.p95_ms} ms | ` +
    `struktura=${structureValidation.ok} | negatyw=${negativeValidation.detected} | ` +
    `węzły ${native.loaded_node_count}/${native.fixture_node_count} | hash=true | jsChecks=${jsFrozenChecks} rustChecks=${native.frozen_fixture_checks}`,
  );
}

writeFileSync(join(OUT, `${RESULT_PREFIX}-results.json`), JSON.stringify(results, null, 2));

console.log('\n### Podsumowanie C0-03 (wspólna ścieżka, snapshot przed mutacją)');
console.log('brief | state | width | native p50/p95 (ms) | openPencil p50/p95 (ms) | ścieżka/pełne | struktura | rodzic+geometria wykryte | hash');
for (const s of results.scenes) {
  const n = summaryStats(s.native.samples_ms);
  const o = summaryStats(s.openPencil.samples_ms);
  console.log(
    `${s.brief} | ${s.state} | ${s.width} | ${n.p50_ms}/${n.p95_ms} | ${o.p50_ms}/${o.p95_ms} | ` +
    `${s.loadedNodeCount}/${s.fixtureNodeCount} | ${s.structureValidation.ok} | ${s.negative_validation.detected} | ${s.fixture.sha256_match}`,
  );
}
console.log(`Wyniki: ${OUT}/${RESULT_PREFIX}-*.json`);
console.log('Pomiary historyczne zostają w pilot-raw-*, equitable-projection-*, rename-*, harness-* i native_*.');
