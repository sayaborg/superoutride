import assert from 'node:assert/strict';
import test from 'node:test';
import { createStageRunner } from '../../tools/authoring/compile-stages.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';

const bytes = (text) => new TextEncoder().encode(text);
const text = (value) => new TextDecoder().decode(value);

/** A store of `files` by path. */
function memoryStore(files) {
  return {
    async read(path) {
      if (!files.has(path)) throw new Error(`Absent: ${path}`);
      return files.get(path);
    },
    async list(directory) {
      return [...files.keys()]
        .filter((path) => path.startsWith(`${directory}/`) && !path.slice(directory.length + 1).includes('/'))
        .map((path) => path.slice(directory.length + 1))
        .sort();
    },
    async write() {
      throw new Error('read only');
    },
  };
}

/**
 * Two stages over `store`: `a` reads `a.json` and the files it names; `b` uses `a` and reads every file of `b/`.
 * Each returns what it read and counts its runs in `runs`.
 */
async function compile(store, previous, runs) {
  const { run, stages } = createStageRunner(previous, store);
  try {
    const a = await run('a', [], async (from) => {
      runs.a = (runs.a ?? 0) + 1;
      const names = JSON.parse(text(await from.read('a.json')));
      const parts = [];
      for (const name of names) parts.push(text(await from.read(`images/${name}`)));
      return parts.join(',');
    });
    const b = await run('b', [a], async (from) => {
      runs.b = (runs.b ?? 0) + 1;
      const parts = [a.value];
      for (const name of await from.list('b')) parts.push(text(await from.read(`b/${name}`)));
      return parts.join('|');
    });
    return { ok: true, value: b.value, stages: stages() };
  } catch (error) {
    return { ok: false, message: error.message, stages: stages() };
  }
}

const base = memoryStore(
  new Map([
    ['a.json', bytes('["x", "y"]')],
    ['images/x', bytes('X')],
    ['images/y', bytes('Y')],
    ['images/z', bytes('Z')],
    ['b/1', bytes('one')],
  ]),
);

test('a stage runs again exactly when something it read changed, and its result equals a full compile', async () => {
  const first = await compile(base, undefined, {});
  assert.equal(first.value, 'X,Y|one');
  // Each change: what runs again, given the first compile's stages.
  for (const [changes, again] of [
    [[], []],
    // A file nothing read.
    [[['images/z', bytes('Z2')]], []],
    // A file a reads by a name in its document: a runs, and b, which uses it.
    [[['images/y', bytes('Y2')]], ['a', 'b']],
    // The same file broken, and gone.
    [[['images/y', null]], ['a']],
    [[['a.json', bytes('["x", "y"')]], ['a']],
    // A file added to, changed in and deleted from a directory b lists.
    [[['b/2', bytes('two')]], ['b']],
    [[['b/1', bytes('uno')]], ['b']],
    [[['b/1', null]], ['b']],
  ]) {
    const store = createLayeredStore(base, new Map(changes));
    const runs = {};
    const incremental = await compile(store, first.stages, runs);
    const full = await compile(store, undefined, {});
    assert.deepEqual(Object.keys(runs).sort(), again, JSON.stringify(changes.map(([path]) => path)));
    assert.equal(incremental.ok, full.ok);
    assert.equal(incremental.value, full.value);
    assert.equal(incremental.message, full.message);
    // Mended, the content compiles as it did, whichever compile came before.
    const mended = await compile(base, incremental.stages, {});
    assert.equal(mended.value, first.value);
  }
});

test('a stage only reads', async () => {
  const { run } = createStageRunner(undefined, base);
  await assert.rejects(
    run('w', [], (from) => from.write('a.json', bytes('[]'))),
    /only reads/,
  );
});
