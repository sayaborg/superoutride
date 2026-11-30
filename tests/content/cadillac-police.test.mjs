import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const definition = async (id) =>
  JSON.parse(await readFile(new URL(`../../content/vehicles/${id}.json`, import.meta.url), 'utf8'));

// The police car of 1980 differs from the Sedan deVille of 1980 in its looks alone (K, 2026-11-30).
test('the Sedan deVille of 1980 and its police car have the same mechanics', async () => {
  assert.deepEqual(
    await definition('CADILLAC_SEDAN_DEVILLE_POLICE_1980'),
    await definition('CADILLAC_SEDAN_DEVILLE_1980'),
  );
});
