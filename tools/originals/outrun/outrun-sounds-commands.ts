/**
 * OUTRUN's local originals ([Local originals](../../../docs/guide/development.md#local-originals)): the original's
 * voices and effects written from its PCM ROMs as the local originals of this game's recordings.
 */
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { openContent } from '../../node/node-content-store.js';
import { ORIGINALS_ROOT } from '../../node/originals.js';
import { aac, encoderVersion } from '../shared/aac.js';
import { commandSample, OUTRUN_SOUNDS, PCM_OUTPUT_RATE, samplePcm } from './outrun-sounds.js';
import { assembleSound, OUTRUN_ROMS } from './outrun-rom.js';
import { ORIGINALS_DIRECTORY, readSource, zipOptions, type RoadDataCommands, command } from '../road-data-commands.js';

/** Writes each of `sounds` under `root`, once `encode` has made them all: one that fails leaves every file as it was. */
export async function writeSounds(
  root: URL,
  sounds: Iterable<readonly [recording: string, pcm: Int16Array]>,
  encode: (recording: string, pcm: Int16Array) => Promise<Uint8Array>,
): Promise<string[]> {
  await mkdir(root, { recursive: true });
  using originals = await openContent('npm run road-data -- outrun-sounds', 'author', root);
  const changes = [];
  for (const [recording, pcm] of sounds)
    changes.push({ path: `${recording}.m4a`, bytes: await encode(recording, pcm) });
  await originals.apply(changes);
  return changes.map((change) => change.path);
}

export const OUTRUN_SOUNDS_COMMANDS: RoadDataCommands = Object.freeze({
  'outrun-sounds': command(
    zipOptions(OUTRUN_ROMS),
    async function* (options) {
      const { zips, set } = await readSource(OUTRUN_ROMS, options);
      const { program, banks } = assembleSound(set);
      // The PCM is the ROMs' alone; the encoded files are ffmpeg's too, so its version is told with them.
      const encoder = encoderVersion();
      const written = await writeSounds(
        ORIGINALS_ROOT,
        [...OUTRUN_SOUNDS].map(
          ([recording, command]) => [recording, samplePcm(banks, commandSample(program, command))] as const,
        ),
        (recording, pcm) => aac(recording, pcm, PCM_OUTPUT_RATE, { encodedRate: 44100, bitrate: '96k' }),
      );
      yield { ok: true, zips, encoder, originals: written.map((p) => path.join(ORIGINALS_DIRECTORY, p)) };
    },
    [OUTRUN_ROMS],
  ),
});
