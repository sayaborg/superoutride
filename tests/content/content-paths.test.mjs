import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { compileContent } from '../../tools/authoring/compile-content.ts';
import { requireKnownPlaces } from '../../tools/authoring/content-places.ts';
import { openContentToRead } from '../../tools/node/node-content-store.ts';
import { readOriginals } from '../../tools/node/originals.ts';

const bytes = (text) => new TextEncoder().encode(text);

/** A directory holding `files` by path, its node store, and their removal once the store is closed. */
async function directoryOf(files) {
  const directory = await mkdtemp(path.join(tmpdir(), 'content-paths-'));
  for (const [file, text] of files) {
    await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
    await writeFile(path.join(directory, file), text);
  }
  const root = pathToFileURL(`${directory}/`);
  const opened = openContentToRead('a test', root);
  return {
    root,
    store: opened.store,
    async remove() {
      opened[Symbol.dispose]();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

// The root, `''`, and a directory below it list and read alike in every store, seen through changes or not (C07).
test('a store seen through changes lists and reads as the store with those changes made, at the root too', async () => {
  const base = await directoryOf([
    ['course-texts.json', 'texts'],
    ['music.json', 'music'],
    ['images/a.json', 'a'],
    ['images/b.json', 'b'],
  ]);
  const made = await directoryOf([
    ['extra.json', 'extra'],
    ['music.json', 'music 2'],
    ['images/a.json', 'a'],
    ['images/c.json', 'c'],
  ]);
  try {
    const seen = createLayeredStore(
      base.store,
      new Map([
        ['course-texts.json', null],
        ['extra.json', bytes('extra')],
        ['music.json', bytes('music 2')],
        ['images/b.json', null],
        ['images/c.json', bytes('c')],
      ]),
    );
    for (const directory of ['', 'images', 'absent']) {
      const names = await seen.list(directory);
      assert.deepEqual(names, await made.store.list(directory), directory);
      for (const name of names) {
        const file = directory ? `${directory}/${name}` : name;
        assert.deepEqual(await seen.read(file), await made.store.read(file), file);
      }
    }
    assert.deepEqual(await seen.list(''), ['extra.json', 'music.json']);
    for (const directory of ['', 'images', 'absent'])
      assert.deepEqual(await seen.paths(directory), await made.store.paths(directory), directory);
    assert.deepEqual(await seen.paths(''), ['extra.json', 'images/a.json', 'images/c.json', 'music.json']);
    await assert.rejects(seen.read('course-texts.json'));
  } finally {
    await base.remove();
    await made.remove();
  }
});

// A file where nothing reads ends the compile and is named.
test('a file in no place of content is refused by its path, and the system files are none', async () => {
  const { store, remove } = await directoryOf([
    ['.DS_Store', ''],
    ['course-texts.json', '{}'],
    ['music/a.json', '{}'],
  ]);
  try {
    await requireKnownPlaces(store);
    const strays = ['racing-lines/new.json', 'stray.json'];
    const seen = createLayeredStore(store, new Map(strays.map((path) => [path, bytes('{}')])));
    const { ok, diagnostics } = await compileContent(seen);
    assert.equal(ok, false);
    assert.deepEqual(
      diagnostics.map((diagnostic) => diagnostic.document),
      strays.map((path) => `content/${path}`),
    );
  } finally {
    await remove();
  }
});

// Whatever the name of a file, the listing of its directory and that of all below agree on it (T57).
test('a file whose name no content has is listed as any other, and refused by its path', async () => {
  const names = ['a copy.json', 'ア.json', 'a.json'];
  const { store, remove } = await directoryOf([
    ['music/.DS_Store', ''],
    ['.git/config.json', ''],
    ...names.map((name) => [`music/${name}`, '{}']),
    ['misc/a copy.json', '{}'],
  ]);
  try {
    assert.deepEqual(await store.list('music'), names.toSorted());
    assert.deepEqual(await store.paths(''), ['misc/a copy.json', ...names.map((name) => `music/${name}`).toSorted()]);
    await assert.rejects(requireKnownPlaces(store), ({ diagnostics }) => {
      assert.deepEqual(
        diagnostics.map(({ document }) => document),
        ['content/misc/a copy.json', 'content/music/a copy.json', 'content/music/ア.json'],
      );
      return true;
    });
  } finally {
    await remove();
  }
});

test('the originals replace what the published listing holds, none of it read, and a listing that fails is said (T36)', async () => {
  const originals = await directoryOf([
    ['images/a.json', 'original a'],
    ['images/other.json', 'original other'],
  ]);
  const fails = () => assert.fail('read');
  try {
    const published = { read: fails, list: fails, paths: async () => ['images/a.json', 'images/b.json'] };
    assert.deepEqual([...(await readOriginals(published, originals.root))], [['images/a.json', bytes('original a')]]);
    await assert.rejects(
      readOriginals({ ...published, paths: () => Promise.reject(new Error('EIO')) }, originals.root),
    );
  } finally {
    await originals.remove();
  }
});
