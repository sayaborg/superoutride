import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadAudioSettings } from '../../src/content/audio-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { ENGINE_LOUDNESS_FORMAT } from '../../src/content/engine-loudness.js';
import { dataDigest } from '../../src/core/data-digest.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { prepareMeasurement } from '../../tools/authoring/measure.ts';
import { planMeasurement } from '../../tools/authoring/measurement-plan.ts';
import { racingLinePath, referenceTimesPath } from '../../tools/authoring/measured-products.ts';
import { ENGINE_LOUDNESS_PATH } from '../../tools/authoring/engine-loudness.ts';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const LINES = racingLinePath('tsukuba'),
  TIMES = referenceTimesPath('tsukuba'),
  LOUDNESS = ENGINE_LOUDNESS_PATH;
const saved = {};
for (const path of [LINES, TIMES, LOUDNESS])
  saved[path] = await readFile(new URL(`../../content/${path}`, import.meta.url), 'utf8');
const [lines, times, loudness] = [LINES, TIMES, LOUDNESS].map((path) => JSON.parse(saved[path]));

/** Each value of an object with its keys in reverse order, deeply: the same data written otherwise. */
const reversed = (value) =>
  Array.isArray(value)
    ? value.map(reversed)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .reverse()
            .map(([key, item]) => [key, reversed(item)]),
        )
      : value;

/**
 * TSUKUBA, run by the vehicles its saved products hold, with the delivered documents of each kind, the course's
 * among them, edited by `edit`.
 */
async function compiled(edit = (kind, id, value) => value) {
  const delivery = {
    ...content,
    async documents(kind, slices) {
      return (await content.documents(kind, slices)).map((source) => ({
        ...source,
        value: edit(kind, source.id, source.value),
      }));
    },
    async bytes(kind, id) {
      const bytes = await content.bytes(kind, id);
      if (kind !== 'course') return bytes;
      const value = JSON.parse(new TextDecoder().decode(bytes));
      return new TextEncoder().encode(JSON.stringify(edit(kind, id, value)));
    },
  };
  const course = await loadDeliveredCourse(delivery, 'tsukuba', materials);
  const runs = (product, racingLines, timeMargin) => ({
    course,
    settings: { vehicles: product.vehicles.map(({ vehicleId }) => vehicleId), timeMargin, series: { racingLines } },
  });
  return {
    definitions: await loadVehicleDefinitions(delivery, await loadEngineSounds(delivery)),
    audio: await loadAudioSettings(delivery),
    courses: [course],
    seriesClasses: [runs(lines, 'own', null), runs(times, 'borrowed', 1)],
  };
}
const current = await compiled();

/** A store of TSUKUBA's measured products as saved, with the texts of `files` over them (null: absent). */
function store(files = {}) {
  const texts = new Map(Object.entries({ ...saved, ...files }).filter(([, text]) => text !== null));
  return {
    read: async (path) => new TextEncoder().encode(texts.get(path)),
    paths: async () => [...texts.keys()].sort(),
  };
}

/** What the plan does not keep, each product's decision, its first field that is not current and the vehicles measured. */
const planned = async (files, on = current) =>
  (await planMeasurement(store(files), on)).products
    .filter(({ decision }) => decision !== 'keep')
    .map(({ path, decision, at, vehicles }) => [path, decision, at, vehicles]);

test('what is measured again, and why: a color, a value, the course and the same data written otherwise', async () => {
  const golf = (kind, edit) => compiled((k, id, value) => (k === kind && id === 'GOLF_GTI_16V' ? edit(value) : value));
  const row = (product) => product.vehicles.findIndex(({ vehicleId }) => vehicleId === 'GOLF_GTI_16V');
  const all = times.vehicles.map(({ vehicleId }) => vehicleId);
  // As saved: nothing.
  assert.deepEqual(await planned(), []);
  // A vehicle in another color: nothing a measurement reads.
  const white = (value) => ({ ...value, visuals: { ...value.visuals, palette: 'white' } });
  assert.deepEqual(await planned({}, await golf('vehicle-listing', white)), []);
  // A vehicle 10 kg heavier: the racing lines it times, and so the times of every run that drives them, not its
  // engine's loudness.
  const heavier = await golf('vehicle', (value) => ({ ...value, mass: value.mass + 10 }));
  assert.deepEqual(await planned({}, heavier), [
    [LINES, 'measure', '/vehicles', []],
    [TIMES, 'measure', '/racingLinesSha256', all],
  ]);
  // Those lines solved again to the same shape: its reference times alone.
  const reweighed = { ...lines, lengthWeight: lines.lengthWeight + 1 };
  const solved = await planMeasurement(store(), heavier, { solve: () => reweighed });
  assert.deepEqual(solved.times.get('tsukuba').product.vehicles, ['GOLF_GTI_16V']);
  assert.equal(solved.times.get('tsukuba').product.at, `/vehicles/${row(times)}/vehicleSha256`);
  // Solved to another shape: every run that drives them.
  const moved = {
    ...lines,
    lines: lines.lines.map((line) => ({ ...line, laterals: line.laterals.map((l) => l + 0.2) })),
  };
  const other = await planMeasurement(store(), heavier, { solve: () => moved });
  assert.deepEqual(other.times.get('tsukuba').product.vehicles, all);
  // Its engine's idle, where its torque curve begins: its loudness too.
  const idle = await golf('vehicle', (value) => {
    const { powertrain } = value,
      idleRpm = powertrain.idleRpm + 50;
    const torqueCurve = powertrain.torqueCurve.with(0, { ...powertrain.torqueCurve[0], rpm: idleRpm });
    return { ...value, powertrain: { ...powertrain, idleRpm, torqueCurve } };
  });
  assert.deepEqual((await planned({}, idle)).at(-1), [
    LOUDNESS,
    'measure',
    `/vehicles/${row(loudness)}/inputsSha256`,
    ['GOLF_GTI_16V'],
  ]);
  // The course's ground of another material: its racing lines and its reference times, no vehicle's loudness. Of another
  // color: nothing.
  const ground = (edit) =>
    compiled((kind, id, value) => {
      if (kind === 'course') for (const { strips } of value.sections) for (const strip of strips) edit(strip);
      return value;
    });
  const sand = await ground((strip) => strip.material === 'GRASS' && (strip.material = 'SAND'));
  assert.deepEqual(await planned({}, sand), [
    [LINES, 'measure', '/courseBuildSha256', []],
    [TIMES, 'measure', '/courseBuildSha256', all],
  ]);
  assert.deepEqual(await planned({}, await ground((strip) => 'color' in strip && (strip.color ^= 1))), []);
  // Every document of the vehicles, the course and the audio with its keys written in another order: nothing.
  const kinds = ['vehicle', 'driving', 'engine-sound', 'audio', 'course'];
  const rewritten = await compiled((kind, id, value) => (kinds.includes(kind) ? reversed(value) : value));
  assert.deepEqual(await planned({}, rewritten), []);
});

const products = [
  [TIMES, times, 'initialSeconds', 0],
  [LOUDNESS, loudness, 'lufs', -7000],
];

test('an entry that is not current, or is there twice, measures its vehicle alone', async () => {
  for (const [path, product, field, bad] of products) {
    const [first, second, ...rest] = product.vehicles;
    for (const vehicles of [
      // Malformed, or a loudness no engine plays at; twice, in either order, the same or not; absent.
      [first, { ...second, [field]: bad }, ...rest],
      [first, { ...second, [field]: null }, ...rest],
      [first, second, second, ...rest],
      [first, second, ...rest, { ...second, [field]: bad }],
      [{ ...second, [field]: bad }, first, second, ...rest],
      [first, ...rest],
    ]) {
      const [[found, decision, , measured], ...others] = await planned({
        [path]: formatSavedJson({ ...product, vehicles }),
      });
      assert.deepEqual([found, decision, measured, others], [path, 'measure', [second.vehicleId], []]);
    }
  }
});

test("a file whose own identities are not current measures every vehicle's entry", async () => {
  const all = (product) => product.vehicles.map(({ vehicleId }) => vehicleId);
  const other = '0'.repeat(64);
  for (const [path, product, field, value] of [
    [TIMES, times, 'courseBuildSha256', other],
    [TIMES, times, 'procedureSha256', other],
    [TIMES, times, 'racingLinesSha256', other],
    [TIMES, times, 'crossings', [{ vehicleId: 'GOLF_GTI_16V', vehicleSha256: other }]],
    [LOUDNESS, loudness, 'procedureSha256', other],
  ])
    assert.deepEqual(await planned({ [path]: formatSavedJson({ ...product, [field]: value }) }), [
      [path, 'measure', `/${field}`, all(product)],
    ]);
});

test('current values saved otherwise are rebuilt with nothing measured, and then nothing is left to do', async () => {
  const removed = 'measured/racing-lines/removed.json';
  const files = { [removed]: '{}', [LINES]: JSON.stringify(lines) };
  for (const [path, product] of products)
    files[path] = formatSavedJson({
      ...product,
      vehicles: [...product.vehicles, { ...product.vehicles[0], vehicleId: 'REMOVED' }].reverse(),
    });
  const { products: decided, jobs, assemble } = await prepareMeasurement(store(files), current, false);
  assert.deepEqual(jobs, []);
  assert.deepEqual(
    decided.map(({ path, decision }) => [path, decision]),
    [
      [LINES, 'rebuild'],
      [TIMES, 'rebuild'],
      [LOUDNESS, 'rebuild'],
      [removed, 'remove'],
    ],
  );
  const { changes, report } = assemble(new Map());
  assert.deepEqual(report, []);
  assert.deepEqual(Object.fromEntries(changes.map(({ path, text }) => [path, text])), { ...saved, [removed]: null });
  const after = Object.fromEntries(changes.map(({ path, text }) => [path, text]));
  assert.deepEqual(await planned(after), []);
});

test('the same values in other bytes, whichever product holds them, are rebuilt as they are written (T22)', async () => {
  const swapped = ([[first, a], [second, b], ...rest]) => Object.fromEntries([[second, b], [first, a], ...rest]);
  for (const [path, product] of [[LINES, lines], ...products]) {
    assert.deepEqual(JSON.parse(saved[path]), product);
    const inner = { ...product, vehicles: product.vehicles.map((entry) => swapped(Object.entries(entry))) };
    const others = [swapped(Object.entries(product)), inner].map(formatSavedJson);
    for (const text of [...others, `\uFEFF${saved[path]}`]) {
      assert.notEqual(text, saved[path]);
      const { products: decided, jobs, assemble } = await prepareMeasurement(store({ [path]: text }), current, false);
      assert.deepEqual(jobs, []);
      assert.deepEqual(
        decided.filter(({ decision }) => decision !== 'keep').map((product) => [product.path, product.decision]),
        [[path, 'rebuild']],
      );
      assert.deepEqual(assemble(new Map()).changes, [{ path, text: saved[path] }]);
    }
  }
});

test('a measurement reads and parses each saved file once, whatever it measures again (T17)', async (t) => {
  const stale = formatSavedJson({ ...lines, procedureSha256: '0'.repeat(64) });
  for (const files of [{}, { [LINES]: stale }]) {
    const from = store(files);
    const reads = t.mock.method(from, 'read'),
      parses = t.mock.method(JSON, 'parse');
    await planMeasurement(from, current, { solve: () => lines });
    const texts = Object.entries({ ...saved, ...files });
    assert.deepEqual(reads.mock.calls.map((call) => call.arguments[0]).sort(), texts.map(([path]) => path).sort());
    for (const [path, text] of texts)
      assert.equal(parses.mock.calls.filter((call) => call.arguments[0] === text).length, 1, path);
    parses.mock.restore();
  }
});

test('whatever is saved, a measurement is planned and assembled, compared with what reads as an entry alone', async () => {
  const vehicleId = times.vehicles[1].vehicleId;
  const results = new Map(
    current.definitions.vehicles.map(({ compiledVehicle: { id } }) => [
      id,
      {
        vehicleId: id,
        runs: times.vehicles
          .filter((entry) => entry.vehicleId === id)
          .map((entry) => ({ course: 'tsukuba', entry, recoveries: 0 })),
        lufs: loudness.vehicles.find((entry) => entry.vehicleId === id).lufs,
      },
    ]),
  );
  const only = (edit) => {
    const vehicles = times.vehicles.map((entry) => (entry.vehicleId === vehicleId ? edit(entry) : entry));
    return formatSavedJson({ ...times, procedureSha256: '0'.repeat(64), vehicles });
  };
  for (const [text, before] of [
    [null, null],
    ['{', null],
    ['null', null],
    [formatSavedJson({ ...times, vehicles: {} }), null],
    [formatSavedJson({ ...times, vehicles: [null, 1, { vehicleId }, { vehicleId, after: 3 }] }), null],
    [only((entry) => ({ ...entry, initialSeconds: 'long' })), null],
    [only((entry) => ({ ...entry, initialSeconds: 1 })), 1],
  ]) {
    const { assemble } = await prepareMeasurement(store({ [TIMES]: text }), current, false);
    const { changes, report } = assemble(results);
    assert.deepEqual(changes, [{ path: TIMES, text: saved[TIMES] }]);
    const start = report.find(({ vehicle }) => vehicle === vehicleId).changes.find(({ gate }) => gate === 'START');
    assert.equal(start.before, before, text);
  }
  const { assemble } = await prepareMeasurement(
    store({ [LOUDNESS]: formatSavedJson({ ...ENGINE_LOUDNESS_FORMAT, vehicles: null }) }),
    current,
    false,
  );
  assert.deepEqual(assemble(results).changes, [{ path: LOUDNESS, text: saved[LOUDNESS] }]);
});

test('an identity is of the canonical value: shared or copied, in any order of keys or entries', async () => {
  const part = { width: 2, materials: new Map([['ASPHALT', 1]]) };
  const shared = { a: part, b: part };
  const copied = { b: structuredClone(part), a: { materials: new Map([['ASPHALT', 1]]), width: 2 } };
  assert.equal(await dataDigest(shared), await dataDigest(copied));
  assert.equal(
    await dataDigest(
      new Map([
        ['x', 1],
        ['y', 2],
      ]),
    ),
    await dataDigest(
      new Map([
        ['y', 2],
        ['x', 1],
      ]),
    ),
  );
  assert.notEqual(await dataDigest([1, 2]), await dataDigest([2, 1]));
  // Which part is where counts, not only which parts there are.
  assert.notEqual(await dataDigest([[1], [2], [1]]), await dataDigest([[1], [2], [2]]));
  assert.notEqual(await dataDigest([[1], '@0']), await dataDigest([[1], [1]]));
  // A value is written once however often it is held: written at each place, this one would be 2^60 times as long.
  const doubled = (depth, copy) => {
    let value = { rows: [1, 2] };
    for (let i = 0; i < depth; i++) value = [value, copy(value)];
    return value;
  };
  await dataDigest(doubled(60, (value) => value));
  assert.equal(await dataDigest(doubled(8, (value) => value)), await dataDigest(doubled(8, structuredClone)));
  // The order a map was filled in counts for none of the numbers its values are written by.
  const filled = (keys) => new Map(keys.map((key) => [key, [key]]));
  assert.equal(await dataDigest(filled(['a', 'b', 'c'])), await dataDigest(filled(['c', 'a', 'b'])));
  assert.throws(() => dataDigest(new Map([[{}, 1]])), /unnamed object/);
  // A value holding itself names what it refers to.
  const section = { id: 'A', next: null };
  section.next = section;
  assert.throws(() => dataDigest(section), /holds itself/);
  const names = new Map([[section, 'A']]);
  assert.equal(await dataDigest({ ...section }, names), await dataDigest({ next: section, id: 'A' }, names));
});
