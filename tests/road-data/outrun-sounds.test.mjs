import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { writeSounds } from '../../tools/road-data/outrun/outrun-sounds-commands.ts';

test('sounds are written once all are encoded: one that fails leaves every file as it was', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sounds-'));
  t.after(() => rm(directory, { recursive: true }));
  const root = pathToFileURL(`${directory}/`);
  const sounds = ['voices/a', 'voices/b'].map((recording) => [recording, new Int16Array(1)]);
  const encode = (byte) => async () => Uint8Array.of(byte);
  assert.deepEqual(await writeSounds(root, sounds, encode(1)), ['voices/a.m4a', 'voices/b.m4a']);
  const failing = async (recording) => {
    if (recording === 'voices/b') throw new Error('not encoded');
    return Uint8Array.of(2);
  };
  await assert.rejects(writeSounds(root, sounds, failing), /not encoded/);
  for (const [recording] of sounds)
    assert.deepEqual([...(await readFile(path.join(directory, `${recording}.m4a`)))], [1]);
  assert.deepEqual((await readdir(path.join(directory, 'voices'))).sort(), ['a.m4a', 'b.m4a']);
});
