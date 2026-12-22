import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { compileContent } from '../../tools/authoring/compile-content.ts';
import { requireKnownPlaces } from '../../tools/authoring/content-places.ts';
import { namesIn } from '../../tools/authoring/content-store.ts';
import { createNodeContentStore } from '../../tools/node/node-content-store.ts';
import { deliveryDifferences } from '../../tools/build/delivery-differences.ts';
import { contentDigest } from '../../src/core/content-digest.ts';

const bytes = (text) => new TextEncoder().encode(text);

/** A directory holding `files` by path, and its node store. */
async function directoryOf(files) {
  const directory = await mkdtemp(path.join(tmpdir(), 'content-paths-'));
  for (const [file, text] of files) {
    await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
    await writeFile(path.join(directory, file), text);
  }
  return { directory, store: createNodeContentStore(pathToFileURL(`${directory}/`)) };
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
    // Each says of a file, a deleted one, a directory and one under a file whether it is there, as its listing does.
    for (const [file, held] of [
      ['images/c.json', true],
      ['images/b.json', false],
      ['images', false],
      ['music.json/a.json', false],
    ])
      assert.deepEqual([await seen.holds(file), await made.store.holds(file)], [held, held], file);
    assert.deepEqual(await seen.list(''), ['extra.json', 'music.json']);
    for (const directory of ['', 'images', 'absent'])
      assert.deepEqual(await seen.paths(directory), await made.store.paths(directory), directory);
    assert.deepEqual(await seen.paths(''), ['extra.json', 'images/a.json', 'images/c.json', 'music.json']);
    await assert.rejects(seen.read('course-texts.json'));
    assert.deepEqual(namesIn(['extra.json', 'images/a.json', 'images/deep/x.json'], ''), ['extra.json']);
  } finally {
    await rm(base.directory, { recursive: true, force: true });
    await rm(made.directory, { recursive: true, force: true });
  }
});

// A file where nothing reads, as an archive made before a place moved adds, ends the compile and is named.
test('a file in no place of content is refused by its path, and the system files are none', async () => {
  const { directory, store } = await directoryOf([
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
    await rm(directory, { recursive: true, force: true });
  }
});

// The delivery is the compile's both ways: missing, extra, named twice and differing are each named (C09).
test("a delivery's differences from its compile are found both ways", async () => {
  const file = (kind, id, text) => ({ kind, id, bytes: bytes(text) });
  const entry = async (kind, id, text) => ({
    kind,
    id,
    path: `${kind}/${id}`,
    sha256: await contentDigest(bytes(text)),
  });
  const compiled = [file('course', 'a', 'A'), file('course', 'b', 'B'), file('image', 'a', 'I')];
  assert.deepEqual(
    await deliveryDifferences(compiled, [
      await entry('course', 'a', 'A'),
      await entry('course', 'b', 'B'),
      await entry('image', 'a', 'I'),
    ]),
    [],
  );
  assert.deepEqual(
    await deliveryDifferences(
      [...compiled, file('course', 'a', 'A')],
      [await entry('course', 'a', 'A'), await entry('course', 'b', 'other'), await entry('music', 'x', 'X')],
    ),
    [
      'course a is named twice by the compile',
      'course b differs from its delivery',
      'image a is compiled but not delivered',
      'music x is delivered but not compiled',
    ],
  );
});
