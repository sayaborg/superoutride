import assert from 'node:assert/strict';
import test from 'node:test';
import { createStageRunner, storeAsRecorded, storeRecord } from '../../tools/authoring/compile-stages.ts';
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
    holds: async (path) => files.has(path),
    async write() {
      throw new Error('read only');
    },
  };
}

/**
 * Three stages over `store`: `a` reads `a.json` and the files it names; `b` reads `a`'s value, named in no list, and
 * every file of `b/`; `c` reads `optional.json`, or says none when it does not read. Each returns what it read and
 * counts its runs in `runs`.
 */
async function compile(store, previous, runs) {
  const { run, stages } = createStageRunner(previous, store);
  try {
    const a = await run('a', async (from) => {
      runs.a = (runs.a ?? 0) + 1;
      const names = JSON.parse(text(await from.read('a.json')));
      const parts = [];
      for (const name of names) parts.push(text(await from.read(`images/${name}`)));
      return parts.join(',');
    });
    const b = await run('b', async (from) => {
      runs.b = (runs.b ?? 0) + 1;
      const parts = [a.value];
      for (const name of await from.list('b')) parts.push(text(await from.read(`b/${name}`)));
      return parts.join('|');
    });
    const c = await run('c', async (from) => {
      runs.c = (runs.c ?? 0) + 1;
      return from.read('optional.json').then(text, () => 'none');
    });
    return { ok: true, value: `${b.value}#${c.value}`, stages: stages() };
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
  assert.equal(first.value, 'X,Y|one#none');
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
    // A file c failed to read, now there: c, which caught the failure, runs again.
    [[['optional.json', bytes('here')]], ['c']],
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

test('a file asked after alone is recorded alone, and answered again only as it was', async () => {
  // As a stage finds a picture: `x`, else `y`. Nothing else in the directory is its concern.
  const find = (from) => from.holds('images/x').then((held) => from.read(held ? 'images/x' : 'images/y').then(text));
  const seen = (changes) => createLayeredStore(base, new Map(changes));
  const without = [['images/x', null]];
  for (const [first, found, record] of [
    [[], 'X', 'held'],
    [without, 'Y', 'absent'],
  ]) {
    const { run, stages } = createStageRunner(undefined, seen(first));
    const stage = await run('find', find);
    assert.equal(stage.value, found);
    assert.deepEqual([stage.holds, stage.lists, stage.trees], [[['images/x', record]], [], []]);
    const again = async (changes) => {
      const runner = createStageRunner(stages(), seen([...first, ...changes]));
      let ran = false;
      await runner.run('find', (from) => ((ran = true), find(from)));
      return ran;
    };
    assert.equal(await again([['images/other', bytes('Other')]]), false);
    // As a measurement's worker reads it: the same content, with a file it never asked after added; and the file added
    // or gone since the plan read it.
    const recorded = storeRecord(stages());
    const worker = (changes) => find(storeAsRecorded(seen([...first, ...changes]), recorded));
    assert.equal(await worker([['images/other', bytes('Other')]]), found);
    const turned = [['images/x', record === 'held' ? null : bytes('X')]];
    assert.equal(await again(turned), true);
    await assert.rejects(worker(turned), /images\/x is not what it was/);
    await assert.rejects(storeAsRecorded(seen(first), recorded).holds('images/z'), /images\/z is not what it was/);
  }
});

test('stages run one at a time, and a value read outside every stage is no use', async () => {
  const { run, stages } = createStageRunner(undefined, base);
  await assert.rejects(
    run('outer', () => run('inner', () => 1)),
    /one at a time/,
  );
  const a = await run('a', () => 1);
  const outside = a.value;
  await run('b', () => outside + 1);
  await run('c', () => a.value + 1);
  assert.deepEqual(stages().get('b').uses, []);
  assert.deepEqual(stages().get('c').uses, [['a', a.key]]);
});

test('a stage holds the run while it decides whether it is reused, and a failed stage releases it', async () => {
  const first = await compile(base, undefined, {});
  // Every stage of the first compile is reused when nothing changed: none may start while one decides it.
  const { run } = createStageRunner(first.stages, base);
  const a = run('a', () => assert.fail('a is reused'));
  await assert.rejects(
    run('b', () => assert.fail('b waits for a')),
    /while a runs; stages run one at a time/,
  );
  assert.equal((await a).value, 'X,Y');
  // A stage that fails ends its run: the next one starts.
  await assert.rejects(
    run('broken', () => {
      throw new Error('broken');
    }),
    /broken/,
  );
  assert.equal((await run('d', () => 4)).value, 4);
});
