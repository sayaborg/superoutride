import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { PNG } from 'pngjs';
import { openContent, openContentToRead } from '../../tools/node/node-content-store.ts';
import { openCourseContent } from '../../tools/node/authoring-io.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { spriteImportChanges } from '../../tools/graphics/sprite-import.ts';
import { within } from '../waits.mjs';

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
        .filter((entry) => entry.isFile() && !/^\.content-(lock|holder)/.test(entry.name))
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
    assert.throws(() => openContentToRead('a reading', root), /stopped part way/);
    assert.deepEqual(await tree(directory), stopped);
    const text = async ({ store }, file) => new TextDecoder().decode(await store.read(file));
    {
      using content = await openContent('a test', 'author', root);
      assert.equal(await text(content, 'a.json'), 'old a');
    }
    using content = openContentToRead('a reading', root);
    assert.equal(await text(content, 'gone.json'), 'old gone');
  });
});

// Only a record as a change set writes it says what may be put back or removed: any other is left with all it is beside.
test('a record of a change set that is not known is refused, and no byte is touched (T55)', async () => {
  await inDirectory(async (directory, root) => {
    await assert.rejects(applyOnce(set, root, failing('rename', 4, true)));
    const journal = path.join(directory, '.content-changes.json');
    const record = JSON.parse(await readFile(journal, 'utf8'));
    const [first, ...rest] = record.entries;
    const unknown = [
      { ...record, state: 'written' },
      { state: 'applying' },
      { ...record, entries: [{ ...first, file: '../a.json' }, ...rest] },
      { ...record, entries: [{ ...first, kept: 'gone.json' }, ...rest] },
      { ...record, entries: [{ file: first.file }, ...rest] },
      { ...record, entries: [first, first] },
      null,
    ].map((value) => JSON.stringify(value));
    for (const text of [...unknown, '{"state":"appl', '']) {
      await writeFile(journal, text);
      await writeFile(`${journal}.new`, 'half');
      const left = await tree(directory);
      await assert.rejects(applyOnce([{ path: 'e.json', bytes: bytes('e') }], root), /not the record of a change/);
      assert.deepEqual(await tree(directory), left, text);
    }
    // The record itself still settles.
    await writeFile(journal, JSON.stringify(record));
    await applyOnce([{ path: 'e.json', bytes: bytes('e') }], root);
    assert.deepEqual(await tree(directory), { ...before, 'e.json': 'e' });
  });
});

test('a change set asked for while another is applied is refused, and changes nothing (T56)', async () => {
  await inDirectory(async (directory, root) => {
    const waits = Promise.withResolvers();
    using content = await openContent('a test', 'author', root, {
      ...failing('none', 0),
      mkdir: async (made) => {
        await waits.promise;
        return mkdir(made, { recursive: true });
      },
    });
    const applying = content.apply(set);
    try {
      await assert.rejects(content.apply([{ path: 'e.json', bytes: bytes('e') }]), /still applying/);
    } finally {
      waits.resolve();
    }
    await applying;
    assert.deepEqual(await tree(directory), applied);
    await content.apply([{ path: 'e.json', bytes: bytes('e') }]);
    assert.deepEqual(await tree(directory), { ...applied, 'e.json': 'e' });
  });
});

// The course command writes a course where that course lies, and no other file, an author's or not.
test('an edited course is written to no place of content/ but its own (T54)', async () => {
  await inDirectory(async (directory, root) => {
    for (const [file, text] of [
      ['courses/mine.course.json', 'mine'],
      ['originals/courses/raised.course.json', 'raised'],
      ['vehicles/CAR/mechanics.json', 'car'],
      ['images/board.json', 'board'],
      ['measured/line.json', 'line'],
    ]) {
      await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
      await writeFile(path.join(directory, file), text);
    }
    const files = await tree(directory);
    const write = async (file) => {
      using content = await openCourseContent(path.join(directory, file), root);
      await content.write({ edited: true });
    };
    for (const refused of [
      ...Object.keys(files),
      ...[
        '',
        'courses/new.json',
        'courses/sub/new.course.json',
        'courses/raised.course.json',
        'courses/a b.course.json',
      ],
    ]) {
      if (refused === 'courses/mine.course.json') continue;
      await assert.rejects(write(refused), (error) => error.diagnostics?.length > 0, refused);
      assert.deepEqual(await tree(directory), files, refused);
    }
    await write('courses/mine.course.json');
    await write('courses/new.course.json');
    const written = await tree(directory);
    assert.equal(written['courses/mine.course.json'], written['courses/new.course.json']);
    assert.deepEqual(JSON.parse(written['courses/new.course.json']), { edited: true });
  });
});

// A change set in the middle of its exchange is not a stopped one: no other command settles it or writes (E28).
test('while one command writes no other does, and one that is killed holds nothing', async () => {
  await inDirectory(async (directory, root) => {
    const second = [{ path: 'b/second.json', bytes: bytes('second') }];
    {
      await using exchanging = await commandExchanging(root);
      await assert.rejects(applyOnce(second, root), /a test \(process \d+\) has .* open to write/);
    }
    await applyOnce(second, root);
    assert.deepEqual(await tree(directory), { ...applied, 'b/second.json': 'second' });
  });
  await inDirectory(async (directory, root) => {
    {
      await using holder = await commandHolding('write', root);
      await assert.rejects(applyOnce(set, root), /the holder \(process \d+\) has .* open to write/);
      assert.throws(() => openContentToRead('a reading', root), /the holder \(process \d+\) has .* open to write/);
    }
    await applyOnce(set, root);
    assert.deepEqual(await tree(directory), applied);
  });
});

/**
 * A command applying `set` to `root` in this process, once its files are exchanged and before its record is marked
 * applied: it waits there until disposed, then finishes.
 */
async function commandExchanging(root) {
  const exchanged = Promise.withResolvers(),
    resumed = Promise.withResolvers();
  const applying = applyOnce(set, root, {
    ...failing('none', 0),
    writeFile: async (file, written) => {
      if (path.basename(file) === '.content-changes.json.new' && JSON.parse(written).state === 'applied') {
        exchanged.resolve();
        await resumed.promise;
      }
      return writeFile(file, written);
    },
  });
  const ended = applying.then(() => {
    throw new Error('The change set was applied without the wait');
  });
  try {
    await within(Promise.race([exchanged.promise, ended]), 'the exchange of the files');
  } catch (error) {
    resumed.resolve();
    throw error;
  }
  return {
    async [Symbol.asyncDispose]() {
      resumed.resolve();
      await applying;
    },
  };
}

/**
 * Another process that has `root` open to read or to write, once it says so, killed when disposed. One that ends first, or
 * never says so, fails the test; none outlives the test's process, whose end closes its input.
 */
async function commandHolding(to, root) {
  const module = new URL('../../tools/node/node-content-store.ts', import.meta.url).href;
  const open =
    to === 'read' ? "openContentToRead('the holder', root)" : "await openContent('the holder', 'author', root)";
  const child = spawn(
    process.execPath,
    [
      ...['--import', 'tsx', '--input-type=module', '-e'],
      `const { openContent, openContentToRead } = await import(${JSON.stringify(module)});
       const root = new URL(${JSON.stringify(root.href)});
       ${open};
       console.log('open');
       process.stdin.resume();`,
    ],
    { stdio: ['pipe', 'pipe', 'inherit'], cwd: fileURLToPath(new URL('../../', import.meta.url)) },
  );
  const exited = once(child, 'exit');
  const holder = {
    async [Symbol.asyncDispose]() {
      child.kill('SIGKILL');
      await exited;
    },
  };
  const said = (async () => {
    for await (const line of createInterface({ input: child.stdout })) if (line === 'open') return;
    throw new Error(`The holder ended before it had ${root} open`);
  })();
  try {
    await within(said, 'the holder opening its files');
  } catch (error) {
    await holder[Symbol.asyncDispose]();
    throw error;
  }
  return holder;
}

// What a command reads is of one version: nothing writes between its first reading and its last (T34).
test('any number of commands read at once, and none writes until the last of them is done or killed', async () => {
  await inDirectory(async (directory, root) => {
    {
      await using holder = await commandHolding('read', root);
      {
        using reading = openContentToRead('a reading', root);
        assert.deepEqual(await reading.store.paths(''), ['a.json', 'gone.json']);
        const refusal = await applyOnce(set, root).catch((error) => error.diagnostics[0].message);
        assert.match(refusal, /the holder \(process \d+\) has .* open to read/);
        assert.match(refusal, /a reading \(process \d+\) has .* open to read/);
        // A command refused the right to write leaves the others reading, and new ones free to.
        openContentToRead('another reading', root)[Symbol.dispose]();
        assert.equal(new TextDecoder().decode(await reading.store.read('a.json')), 'old a');
      }
      await assert.rejects(applyOnce(set, root), (error) => !/a reading/.test(error.diagnostics[0].message));
    }
    await applyOnce(set, root);
    assert.deepEqual(await tree(directory), applied);
    // Nor is a name left of the one killed.
    assert.deepEqual((await readdir(directory)).sort(), ['.content-lock', 'a.json', 'b', 'sub']);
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

test('a holder whose name cannot be removed still gives its lock up, and writes no more (T37)', async () => {
  await inDirectory(async (directory, root) => {
    const listeners = process.listenerCount('exit');
    const content = await openContent('a test', 'author', root);
    const [name] = (await readdir(directory)).filter((entry) => entry.startsWith('.content-holder'));
    // A directory in its place is no name that can be removed.
    await rm(path.join(directory, name));
    await mkdir(path.join(directory, name));
    assert.throws(() => content[Symbol.dispose]());
    assert.equal(process.listenerCount('exit'), listeners);
    await assert.rejects(content.apply(set), /no longer has/);
    await rm(path.join(directory, name), { recursive: true });
    await applyOnce(set, root);
    assert.deepEqual(await tree(directory), applied);
  });
});

test('a path inside another of its change set is refused whichever comes first, and each directory is looked at once (T38)', async () => {
  await inDirectory(async (directory, root) => {
    const pair = ['x/y', 'x/y/z/c.json'].map((file) => ({ path: file, bytes: bytes('') }));
    for (const changes of [pair, pair.toReversed()])
      await assert.rejects(applyOnce(changes, root), (error) => /the directory of/.test(error.diagnostics[0].message));
    assert.deepEqual(await tree(directory), before);
    const looked = [];
    const files = { ...failing(''), lstat: (file) => (looked.push(path.relative(directory, file)), lstat(file)) };
    // A name that only begins as another does is not inside it.
    const names = ['d/e/a.json', 'd/e/b.json', 'd/e-2/c.json', 'd/e.json'];
    await applyOnce(
      names.map((file) => ({ path: file, bytes: bytes(file) })),
      root,
      files,
    );
    assert.deepEqual(looked.toSorted(), ['d', 'd/e', 'd/e-2', ...names].toSorted());
  });
});

// The sprite import's one change set, which `--check` names and an import writes (C06, C08).
test("a sprite source's changes are the images that differ, those missing and a reflection no longer made", async () => {
  using opened = openContentToRead('a test');
  const content = opened.store;
  const seen = (files) => createLayeredStore(content, new Map(files));
  const changesIn = async (store) =>
    spriteImportChanges(store, new Set(await store.paths('images')), 'board-blank', PNG);
  assert.ok(existsSync(new URL('../../content/sprite-sources/board-blank.png', import.meta.url)));

  assert.deepEqual(await changesIn(content), []);

  const stale = await changesIn(seen([['images/board-blank-mirrored.json', bytes('{}')]]));
  assert.deepEqual(stale, [{ path: 'images/board-blank-mirrored.json', bytes: null }]);

  const changed = await changesIn(seen([['images/board-blank.json', bytes('{}')]]));
  assert.deepEqual(
    changed.map((change) => change.path),
    ['images/board-blank.json'],
  );
  assert.deepEqual(changed[0].bytes, await content.read('images/board-blank.json'));

  const recipe = JSON.parse(new TextDecoder().decode(await content.read('sprite-sources/board-blank.json')));
  const mirrored = await changesIn(
    seen([['sprite-sources/board-blank.json', bytes(JSON.stringify({ ...recipe, mirror: true }))]]),
  );
  assert.deepEqual(
    mirrored.map((change) => change.path),
    ['images/board-blank-mirrored.json'],
  );
});
