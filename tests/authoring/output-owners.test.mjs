import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { CHANGE_LIST_FORMAT, CHANGE_LIST_NAME, readChangeArchive } from '../../tools/authoring/change-archive.ts';
import { writeZip } from '../../tools/authoring/zip.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { spriteImportChanges } from '../../tools/graphics/sprite-import.ts';
import { createNodeContentStore } from '../../tools/node/node-content-store.ts';

const bytes = (text) => new TextEncoder().encode(text);

// `<name>-mirrored` is only ever `<name>`'s reflection: a source of that name imports nothing, naming both (L02).
test('a sprite source named as a reflection is refused, naming the source it reflects', async () => {
  const content = createNodeContentStore();
  const source = async (name) => [
    [`sprite-sources/${name}.png`, await content.read('sprite-sources/board-advan.png')],
    [`sprite-sources/${name}.json`, await content.read('sprite-sources/board-advan.json')],
  ];
  const seen = createLayeredStore(content, new Map([...(await source('board')), ...(await source('board-mirrored'))]));
  await assert.rejects(spriteImportChanges(seen, 'board-mirrored', PNG), /board-mirrored .*reflection of board\b/);
  // The source it would reflect imports, and imports to nothing more the second time.
  const made = await spriteImportChanges(seen, 'board', PNG);
  const after = createLayeredStore(seen, new Map(made.map((change) => [change.path, change.bytes])));
  assert.deepEqual(await spriteImportChanges(after, 'board', PNG), []);
});

// The archive's entries are one per path, whatever their order (L08).
test('a change archive naming a file twice is refused alike in either order', () => {
  const list = {
    entry: CHANGE_LIST_NAME,
    bytes: bytes(
      JSON.stringify({
        ...CHANGE_LIST_FORMAT,
        commit: '0'.repeat(40),
        changes: [{ path: 'a.json', base: null, deleted: false }],
      }),
    ),
  };
  const read = (first, second) =>
    readChangeArchive(
      writeZip([
        { name: list.entry, bytes: list.bytes },
        { name: 'content/a.json', bytes: bytes(first) },
        { name: 'content/a.json', bytes: bytes(second) },
      ]),
    );
  const [one, two] = [read('one', 'two'), read('two', 'one')];
  assert.equal(one.ok, false);
  assert.deepEqual(one.diagnostics, two.diagnostics);
  assert.match(one.diagnostics[0].message, /content\/a\.json/);
});
