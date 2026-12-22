import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { PNG } from 'pngjs';
import { createNodeContentStore, openContent } from '../../tools/node/node-content-store.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { spriteImportChanges } from '../../tools/graphics/sprite-import.ts';

const bytes = (text) => new TextEncoder().encode(text);

/** One command: the files under `root` opened, a change set applied, and closed. */
async function applyOnce(changes, root, files) {
  using content = await openContent('a test', 'author', root, files);
  await content.apply(changes);
}

// A change set is applied all or nothing, whatever step fails or stops it (C08, F1).
const tree = async (directory) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(directory, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.content-writer'))
        .map(async (entry) => {
          const file = path.join(entry.parentPath, entry.name);
          return [path.relative(directory, file), await readFile(file, 'utf8')];
        }),
    ),
  );
async function inDirectory(work) {
  const directory = await mkdtemp(path.join(tmpdir(), 'content-changes-'));
  try {
    await writeFile(path.join(directory, 'a.json'), 'old a');
    await writeFile(path.join(directory, 'gone.json'), 'old gone');
    await mkdir(path.join(directory, 'b'));
    await work(directory, pathToFileURL(`${directory}/`));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
const set = [
  { path: 'a.json', bytes: bytes('new a') },
  { path: 'gone.json', bytes: null },
  { path: 'sub/c.json', bytes: bytes('new c') },
];
const applied = { 'a.json': 'new a', 'sub/c.json': 'new c' };
const before = { 'a.json': 'old a', 'gone.json': 'old gone' };
// The node calls, failing as `fail` says: the nth call of a kind throws, or from then on every call does.
const failing = (kind, nth, always = false) => {
  let count = 0;
  const call =
    (name, real) =>
    async (...args) => {
      if (name === kind && ++count >= nth && (always || count === nth))
        throw Object.assign(new Error(`${name} failed`), { code: 'EIO' });
      if (always && count >= nth) throw Object.assign(new Error('stopped'), { code: 'EIO' });
      return real(...args);
    };
  return {
    lstat: call('lstat', lstat),
    mkdir: call('mkdir', (directory) => mkdir(directory, { recursive: true })),
    writeFile: call('writeFile', writeFile),
    readFile: call('readFile', readFile),
    rename: call('rename', rename),
    rm: call('rm', (file) => rm(file, { force: true })),
  };
};

test('a change set is applied whole, and a path that is not a file to change writes nothing', async () => {
  await inDirectory(async (directory, root) => {
    for (const refused of [
      [{ path: 'b', bytes: bytes('over a directory') }],
      [{ path: 'a.json/inner.json', bytes: bytes('under a file') }],
      [
        { path: 'd.json', bytes: bytes('one') },
        { path: 'd.json', bytes: bytes('two') },
      ],
    ]) {
      await assert.rejects(applyOnce([...set, ...refused], root), (error) => error.diagnostics?.length > 0);
      assert.deepEqual(await tree(directory), before);
    }
    await applyOnce(set, root);
    assert.deepEqual(await tree(directory), applied);
  });
});

test('a failure while writing, replacing or removing leaves the directory as it was', async () => {
  // The record's first call aside: the second new file written; a.json set aside, its new file taking its place,
  // gone.json set aside, sub/c.json taking its place; the record marking the set applied.
  for (const [kind, nth] of [
    ['writeFile', 3],
    ['rename', 2],
    ['rename', 3],
    ['rename', 4],
    ['rename', 5],
    ['rename', 6],
  ])
    await inDirectory(async (directory, root) => {
      await assert.rejects(applyOnce(set, root, failing(kind, nth)), /cannot be/);
      assert.deepEqual(await tree(directory), before, `${kind} ${nth}`);
    });
});

test('a change set stopped part way is undone before the next one applies', async () => {
  for (const nth of [2, 3, 4, 5, 6]) {
    await inDirectory(async (directory, root) => {
      // Every call from the nth rename on fails, the undoing too, as when the process ends there.
      await assert.rejects(applyOnce(set, root, failing('rename', nth, true)));
      assert.notDeepEqual(await tree(directory), before);
      await applyOnce([{ path: 'e.json', bytes: bytes('e') }], root);
      assert.deepEqual(await tree(directory), { ...before, 'e.json': 'e' }, `rename ${nth}`);
    });
  }
  // Stopped once applied, while what was set aside goes (the first removal is of a record left half written, none):
  // the next one finishes it.
  await inDirectory(async (directory, root) => {
    await assert.rejects(applyOnce(set, root, failing('rm', 2, true)));
    await applyOnce([{ path: 'e.json', bytes: bytes('e') }], root);
    assert.deepEqual(await tree(directory), { ...applied, 'e.json': 'e' });
  });
});

// A command stopped part way leaves its record; reading mends nothing, and the next one that writes settles it before it
// reads (F01).
test('a command stopped part way is settled before the next one reads, and a command that only reads says so', async () => {
  await inDirectory(async (directory, root) => {
    await assert.rejects(applyOnce(set, root, failing('rename', 4, true)));
    const stopped = await tree(directory);
    await assert.rejects(createNodeContentStore(root).read('a.json'), /stopped part way/);
    assert.deepEqual(await tree(directory), stopped);
    using content = await openContent('a test', 'author', root);
    assert.equal(new TextDecoder().decode(await content.store.read('a.json')), 'old a');
    assert.equal(new TextDecoder().decode(await createNodeContentStore(root).read('gone.json')), 'old gone');
  });
});

// A change set in the middle of its exchange is not a stopped one: no other command settles it or writes (E28).
test('while one command writes no other does, and one that is killed holds nothing', async () => {
  await inDirectory(async (directory, root) => {
    let reached, go;
    const exchanging = new Promise((resolve) => (reached = resolve)),
      resumed = new Promise((resolve) => (go = resolve));
    const real = failing('none', 0);
    // The first command waits with its files exchanged, its record not yet marked applied.
    let renames = 0;
    const first = applyOnce(set, root, {
      ...real,
      rename: async (...args) => {
        if (++renames === 6) {
          reached();
          await resumed;
        }
        return real.rename(...args);
      },
    });
    await exchanging;
    const second = [{ path: 'b/second.json', bytes: bytes('second') }];
    await assert.rejects(applyOnce(second, root), /a test \(process \d+\) has .* open to write/);
    go();
    await first;
    await applyOnce(second, root);
    assert.deepEqual(await tree(directory), { ...applied, 'b/second.json': 'second' });
  });
  await inDirectory(async (directory, root) => {
    const store = new URL('../../tools/node/node-content-store.ts', import.meta.url).href;
    const holder = spawn(
      process.execPath,
      [
        ...['--import', 'tsx', '--input-type=module', '-e'],
        `const { openContent } = await import(${JSON.stringify(store)});
         await openContent('the holder', 'author', new URL(${JSON.stringify(root.href)}));
         console.log('open');
         setInterval(() => {}, 1000);`,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'], cwd: fileURLToPath(new URL('../../', import.meta.url)) },
    );
    try {
      await once(holder.stdout, 'data');
      await assert.rejects(applyOnce(set, root), /the holder \(process \d+\) has .* open to write/);
    } finally {
      holder.kill('SIGKILL');
      await once(holder, 'exit');
    }
    await applyOnce(set, root);
    assert.deepEqual(await tree(directory), applied);
  });
});

// Every place under content/ has one writer (F06).
test("a command writes its own writer's files alone", async () => {
  await inDirectory(async (directory, root) => {
    const own = { author: 'images/x.json', 'road data': 'originals/images/x.json', measurement: 'measured/x.json' };
    for (const writer of Object.keys(own))
      for (const [owner, file] of Object.entries(own)) {
        using content = await openContent('a test', writer, root);
        const written = content.apply([{ path: file, bytes: bytes(writer) }]);
        if (owner === writer) await written;
        else await assert.rejects(written, new RegExp(`written by the ${owner} alone`));
      }
    using content = await openContent('a test', 'author', root);
    await assert.rejects(content.apply([{ path: 'images/../measured/x.json', bytes: null }]), /not a path under/);
    assert.deepEqual(Object.values(await tree(directory)).sort(), ['old a', 'old gone', ...Object.keys(own)].sort());
  });
});

// The sprite import's one change set, which `--check` names and an import and apply-changes write (C06, C08).
test("a sprite source's changes are the images that differ, those missing and a reflection no longer made", async () => {
  const content = createNodeContentStore();
  const seen = (files) => createLayeredStore(content, new Map(files));
  assert.ok(existsSync(new URL('../../content/sprite-sources/board-blank.png', import.meta.url)));

  assert.deepEqual(await spriteImportChanges(content, 'board-blank', PNG), []);

  const stale = await spriteImportChanges(
    seen([['images/board-blank-mirrored.json', bytes('{}')]]),
    'board-blank',
    PNG,
  );
  assert.deepEqual(stale, [{ path: 'images/board-blank-mirrored.json', bytes: null }]);

  const changed = await spriteImportChanges(seen([['images/board-blank.json', bytes('{}')]]), 'board-blank', PNG);
  assert.deepEqual(
    changed.map((change) => change.path),
    ['images/board-blank.json'],
  );
  assert.deepEqual(changed[0].bytes, await content.read('images/board-blank.json'));

  const recipe = JSON.parse(new TextDecoder().decode(await content.read('sprite-sources/board-blank.json')));
  const mirrored = await spriteImportChanges(
    seen([['sprite-sources/board-blank.json', bytes(JSON.stringify({ ...recipe, mirror: true }))]]),
    'board-blank',
    PNG,
  );
  assert.deepEqual(
    mirrored.map((change) => change.path),
    ['images/board-blank-mirrored.json'],
  );
});
