import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadAudioSettings } from '../../src/content/audio-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { createRunVehicle, runVehicleSha256 } from '../../src/content/run-vehicle.js';
import { engineLoudnessSources, readEngineLoudness } from '../../src/content/engine-loudness.js';
import { racingLinesSha256 } from '../../src/content/racing-line.js';
import { dataDigest } from '../../src/core/data-digest.js';
import { readSavedRacingLines, readSavedReferenceTimes } from '../../tools/authoring/measured-products.ts';
import { procedureSha256 } from '../../tools/authoring/procedure.ts';
import { RACING_LINE_PROCEDURE } from '../../tools/authoring/racing-line.ts';
import { REFERENCE_RUN } from '../../tools/authoring/reference-run.ts';
import { engineLoudnessProcedureSha256 } from '../../tools/authoring/engine-loudness.ts';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const saved = async (path) => JSON.parse(await readFile(new URL(`../../content/${path}`, import.meta.url), 'utf8'));
const lines = await saved('measured/racing-lines/tsukuba.json');
const times = await saved('measured/reference-times/tsukuba.json');
const loudness = await saved('measured/engine-loudness/default.json');
const procedures = {
  lines: await procedureSha256(RACING_LINE_PROCEDURE),
  reference: await procedureSha256(REFERENCE_RUN),
  loudness: await engineLoudnessProcedureSha256(),
};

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
 * What TSUKUBA's measured products, saved as they are, would measure again with the delivered documents of each kind
 * edited by `edit`, the course's among them, and the procedures `current`, each with its reason: the readers the measurement plan and delivery
 * read them by, each product's first stale field.
 */
async function staleFor(edit = (kind, id, value) => value, current = procedures) {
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
  const { vehicles, driving } = await loadVehicleDefinitions(delivery, await loadEngineSounds(delivery));
  const audio = await loadAudioSettings(delivery);
  const course = await loadDeliveredCourse(delivery, 'tsukuba', materials);
  const identity = async (vehicleId) => ({
    vehicleId,
    vehicleSha256: await runVehicleSha256(
      createRunVehicle(
        vehicles.find((v) => v.compiledVehicle.id === vehicleId),
        driving,
      ),
    ),
  });
  const timing = await Promise.all(lines.vehicles.map(({ vehicleId }) => identity(vehicleId)));
  const candidates = await Promise.all(times.vehicles.map(({ vehicleId }) => identity(vehicleId)));
  const reasons = [];
  const note = (product, result) => {
    if (!result.ok) reasons.push([product, result.diagnostics[0].path, result.diagnostics[0].message]);
  };
  note('racing-lines', readSavedRacingLines(course, current.lines, timing, lines));
  const read = readSavedReferenceTimes(
    course,
    current.reference,
    await racingLinesSha256(lines),
    [],
    candidates,
    times,
  );
  note('reference-times', read.whole);
  const sources = await engineLoudnessSources(vehicles, audio.control);
  note('engine-loudness', readEngineLoudness(loudness, sources, '', { procedureSha256: current.loudness }).whole);
  return reasons;
}

test('what is measured again, and why: a color, a value, the course, a procedure and the same data written otherwise', async () => {
  const golf = (kind, edit) => (k, id, value) => (k === kind && id === 'GOLF_GTI_16V' ? edit(value) : value);
  // As saved: nothing.
  assert.deepEqual(await staleFor(), []);
  // A vehicle in another color: nothing a measurement reads.
  assert.deepEqual(
    await staleFor(golf('vehicle-listing', (value) => ({ ...value, visuals: { ...value.visuals, palette: 'white' } }))),
    [],
  );
  // A vehicle 10 kg heavier: the racing lines it times and its reference times, not its engine's loudness.
  assert.deepEqual(await staleFor(golf('vehicle', (value) => ({ ...value, mass: value.mass + 10 }))), [
    [
      'racing-lines',
      '/vehicles',
      'The vehicles that time the racing lines, or their definitions, changed since they were solved; run `npm run measure -- generate`',
    ],
    [
      'reference-times',
      '/vehicles/1/vehicleSha256',
      'The vehicle changed since it was measured; run `npm run measure -- generate`',
    ],
  ]);
  // Its engine's idle, where its torque curve begins: its loudness too.
  const idle = await staleFor(
    golf('vehicle', (value) => {
      const { powertrain } = value,
        idleRpm = powertrain.idleRpm + 50;
      const torqueCurve = powertrain.torqueCurve.with(0, { ...powertrain.torqueCurve[0], rpm: idleRpm });
      return { ...value, powertrain: { ...powertrain, idleRpm, torqueCurve } };
    }),
  );
  assert.deepEqual(
    idle.map(([product, path]) => [product, path]),
    [
      ['racing-lines', '/vehicles'],
      ['reference-times', '/vehicles/1/vehicleSha256'],
      [
        'engine-loudness',
        `/vehicles/${loudness.vehicles.findIndex((v) => v.vehicleId === 'GOLF_GTI_16V')}/inputsSha256`,
      ],
    ],
  );
  // The course's ground of another material: its racing lines and its reference times, no vehicle's loudness. Of another
  // color: nothing.
  const course = (edit) => (kind, id, value) => {
    if (kind === 'course') for (const { strips } of value.sections) for (const strip of strips) edit(strip);
    return value;
  };
  const sand = await staleFor(course((strip) => strip.material === 'GRASS' && (strip.material = 'SAND')));
  assert.deepEqual(
    sand.map(([product, path]) => [product, path]),
    [
      ['racing-lines', '/courseBuildSha256'],
      ['reference-times', '/courseBuildSha256'],
    ],
  );
  assert.deepEqual(await staleFor(course((strip) => 'color' in strip && (strip.color ^= 1))), []);
  // The racing line procedure changed: the lines are solved again; the reference times hold the lines they drove, not
  // the procedure that solved them, so lines of the same shape leave them current.
  assert.deepEqual(await staleFor(undefined, { ...procedures, lines: '0'.repeat(64) }), [
    [
      'racing-lines',
      '/procedureSha256',
      'The racing line procedure changed since they were solved; run `npm run measure -- generate`',
    ],
  ]);
  // Every document of the vehicles, the course and the audio with its keys written in another order: nothing.
  assert.deepEqual(
    await staleFor((kind, id, value) =>
      ['vehicle', 'driving', 'engine-sound', 'audio', 'course'].includes(kind) ? reversed(value) : value,
    ),
    [],
  );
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
  // A value holding itself names what it refers to.
  const section = { id: 'A', next: null };
  section.next = section;
  assert.throws(() => dataDigest(section), /holds itself/);
  const names = new Map([[section, 'A']]);
  assert.equal(await dataDigest({ ...section }, { names }), await dataDigest({ next: section, id: 'A' }, { names }));
});
