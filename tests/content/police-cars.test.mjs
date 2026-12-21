import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';

const vehicles = new URL('../../content/vehicles/', import.meta.url);
const definition = async (id) => JSON.parse(await readFile(new URL(`${id}.json`, vehicles), 'utf8'));

// A police car differs from its car in its looks alone: the Nova of 1975 (K, 2026-11-26), the 300ZX Turbo of 1984 and
// the Sedan deVille of 1980 (K, 2026-11-30). Its definition is its car's, so the two change together.
test('every police car has its car’s mechanics, the car named by its ID without POLICE', async () => {
  const police = (await readdir(vehicles))
    .filter((file) => /_POLICE_\d{4}\.json$/.test(file))
    .map((file) => file.slice(0, -5));
  assert.ok(police.length);
  for (const id of police) assert.deepEqual(await definition(id), await definition(id.replace('_POLICE_', '_')), id);
});
