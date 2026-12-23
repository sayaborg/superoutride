import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readMp4Audio } from '../../src/content/mp4-audio.js';

const recording = await readFile(new URL('../../content/effects/checkpoint.m4a', import.meta.url));
/** Where the content of the first box or descriptor marked `type` begins. */
const contentOf = (type) => {
  const at = recording.indexOf(type, 0, 'latin1');
  assert.ok(at > 0, type);
  return at + type.length;
};
const altered = (at, ...bytes) => {
  const copy = Uint8Array.from(recording);
  copy.set(bytes, at);
  return copy;
};

test('a recording of a form its reader does not know is refused, not read as another', () => {
  assert.ok(readMp4Audio(altered(0)).durationSeconds > 0);
  for (const type of ['mvhd', 'mdhd', 'elst'])
    assert.throws(() => readMp4Audio(altered(contentOf(type), 2)), { code: 'unsupported_format' }, type);
  // An `esds` box's first descriptor, its length marked to go on past the four bytes one may have.
  const descriptor = contentOf('esds') + 4;
  assert.throws(() => readMp4Audio(altered(descriptor + 1, 0x80, 0x80, 0x80, 0x80)), {
    message: 'Malformed MP4 descriptor',
  });
});
