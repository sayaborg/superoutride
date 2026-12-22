import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { spriteImportChanges } from '../../tools/graphics/sprite-import.ts';
import { openContentToRead } from '../../tools/node/node-content-store.ts';

// `<name>-mirrored` is only ever `<name>`'s reflection: a source of that name imports nothing, naming both (L02).
test('a sprite source named as a reflection is refused, naming the source it reflects', async () => {
  const content = openContentToRead('a test').store;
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
