import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { PNG } from 'pngjs';
import { applyContentChanges, createNodeContentStore } from '../../tools/build/node-content-store.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { spriteImportChanges } from '../../tools/graphics/sprite-import.ts';

const bytes = (text) => new TextEncoder().encode(text);

// A change set is written all or nothing: a failure while staging leaves the directory as it was (C08).
test('content changes are applied all or nothing', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'content-changes-'));
  const root = pathToFileURL(`${directory}/`);
  try {
    await writeFile(path.join(directory, 'kept.json'), 'kept');
    await writeFile(path.join(directory, 'blocked'), 'a file where a directory would go');
    await assert.rejects(
      applyContentChanges(
        [
          { path: 'new.json', bytes: bytes('new') },
          { path: 'kept.json', bytes: null },
          { path: 'blocked/inner.json', bytes: bytes('inner') },
        ],
        root,
      ),
    );
    assert.deepEqual((await readdir(directory)).sort(), ['blocked', 'kept.json']);

    await applyContentChanges(
      [
        { path: 'new.json', bytes: bytes('new') },
        { path: 'kept.json', bytes: null },
        { path: 'sub/inner.json', bytes: bytes('inner') },
      ],
      root,
    );
    assert.deepEqual((await readdir(directory)).sort(), ['blocked', 'new.json', 'sub']);
    assert.equal(await readFile(path.join(directory, 'sub/inner.json'), 'utf8'), 'inner');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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
