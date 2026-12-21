import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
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

/** Where under `value` something can be changed from outside: an unfrozen object or array, a Map or a Set. */
function writable(value, at = '', seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value) || ArrayBuffer.isView(value)) return [];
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
    course: await loadDeliveredCourse(content, 'tsukuba', materials),
  });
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
