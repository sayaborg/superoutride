import assert from 'node:assert/strict';
import test from 'node:test';
import { readIfPresent } from '../../tools/authoring/content-store.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';

/** A store whose files are `files`, of which those in `failing` are listed but fail to read. */
function storeOf(files, failing = new Set()) {
  return {
    async read(path) {
      if (failing.has(path)) throw new Error(`Request failed: ${path}`);
      const bytes = files.get(path);
      if (!bytes) throw new Error(`Absent: ${path}`);
      return bytes;
    },
    async list(directory) {
      return [...files.keys()]
        .filter((path) => path.startsWith(`${directory}/`) && !path.slice(directory.length + 1).includes('/'))
        .map((path) => path.slice(directory.length + 1))
        .sort();
    },
    async write() {
      throw new Error('Reads only');
    },
  };
}

test('a file that fails to read is never taken for an absent one', async () => {
  const bytes = new TextEncoder().encode('{}');
  const store = storeOf(
    new Map([
      ['underlays/a.json', bytes],
      ['underlays/b.json', bytes],
    ]),
    new Set(['underlays/b.json']),
  );
  assert.deepEqual(await readIfPresent(store, 'underlays/a.json'), bytes);
  assert.equal(await readIfPresent(store, 'underlays/c.json'), null);
  assert.equal(await readIfPresent(store, 'elsewhere/a.json'), null);
  await assert.rejects(readIfPresent(store, 'underlays/b.json'), /Request failed/);
  // Through changes: a deleted file is absent, an added one present, a failing base file still fails.
  const layered = createLayeredStore(
    store,
    new Map([
      ['underlays/a.json', null],
      ['underlays/d.json', bytes],
    ]),
  );
  assert.equal(await readIfPresent(layered, 'underlays/a.json'), null);
  assert.deepEqual(await readIfPresent(layered, 'underlays/d.json'), bytes);
  await assert.rejects(readIfPresent(layered, 'underlays/b.json'), /Request failed/);
});
