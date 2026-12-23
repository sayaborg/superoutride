import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { deepFreeze, readonlyMap } from '../../src/core/admission.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadContactExplosion } from '../../src/content/contact-explosion-pictures.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

/**
 * Where under `value` something can be changed from outside: an unfrozen object or array, a Map or a Set. A pattern is
 * what it was written as.
 */
function writable(value, at = '', seen = new WeakSet()) {
  if (
    value === null ||
    typeof value !== 'object' ||
    seen.has(value) ||
    ArrayBuffer.isView(value) ||
    value instanceof RegExp
  )
    return [];
  seen.add(value);
  if (value instanceof Map || value instanceof Set) return [at];
  return [
    ...(Object.isFrozen(value) ? [] : [at]),
    ...Object.entries(value).flatMap(([key, child]) => writable(child, `${at}/${key}`, seen)),
    // A read-only Map's values are published as they are.
    ...(typeof value.get === 'function' && typeof value.entries === 'function'
      ? [...value.entries()].flatMap(([key, child]) => writable(child, `${at}<${key}>`, seen))
      : []),
  ];
}

// What the game admits from its delivery cannot be changed by its readers (A03).
test('the delivered catalogs and a compiled course are read-only throughout', async () => {
  const content = await readDeliveredContent();
  const sounds = await loadEngineSounds(content);
  const { vehicles } = await loadVehicleDefinitions(content, sounds);
  const pictures = await loadScreenPictures(content);
  const music = await loadMusic(content, TEXT_COLUMNS);
  const materials = await loadSurfaceMaterials(content);
  const published = Object.freeze({
    sounds,
    vehicles,
    pictures,
    music,
    series: await loadSeriesCatalog(content, vehicles, pictures, music),
    materials,
    explosion: await loadContactExplosion(content),
    // A circuit, and a road with objects that break and objects started whole.
    circuit: await loadDeliveredCourse(content, 'tsukuba', materials),
    road: await loadDeliveredCourse(content, 'turbo-outrun-section-1', materials),
  });
  const pieces = new Set(
    published.road.sections.flatMap((s) =>
      s.objects.flatMap(({ movable }) => (movable ? [movable.pieces.length] : [])),
    ),
  );
  assert.ok(pieces.has(1) && pieces.size > 1);
  assert.deepEqual(writable(published), []);
});

test('a read-only Map is its own copy with reads alone, and deepFreeze refuses what it cannot freeze', () => {
  const source = new Map([['a', 1]]);
  const view = readonlyMap(source);
  source.set('b', 2);
  assert.deepEqual([...view], [['a', 1]]);
  assert.equal(view.size, 1);
  assert.equal(view.set, undefined);
  assert.ok(Object.isFrozen(view));
  assert.throws(() => deepFreeze({ map: new Map() }), TypeError);
  assert.throws(() => deepFreeze({ bytes: new Uint8Array(1) }), TypeError);
});

test('deepFreeze refuses a value whole, each time it is asked, and ends a cycle where it began', () => {
  const refused = { nested: { map: new Map() }, untouched: { x: 0 } };
  for (let i = 0; i < 2; i++) assert.throws(() => deepFreeze(refused), TypeError);
  assert.ok(![refused, refused.nested, refused.untouched].some(Object.isFrozen));
  const cycle = { child: {} };
  cycle.child.parent = cycle;
  assert.deepEqual(writable(deepFreeze(cycle)), []);
});

// The modules that begin something as they are read: the page, and the audio worklets' processors.
const STARTING = /(?:\/main-course|-processor)\.ts$/;

test('every table a module publishes is read-only throughout', async () => {
  const root = new URL('../../src/', import.meta.url);
  const files = (await readdir(root, { recursive: true })).filter(
    (file) => file.endsWith('.ts') && !STARTING.test(file),
  );
  const open = [];
  for (const file of files)
    for (const [name, value] of Object.entries(await import(new URL(file, root).href)))
      open.push(...writable(value, `${file}: ${name}`));
  assert.deepEqual(open, []);
});
