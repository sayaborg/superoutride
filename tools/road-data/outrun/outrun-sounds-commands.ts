/**
 * OUTRUN's local originals ([Local originals](../../../docs/development.md#local-originals)): the original's voices and
 * effects written from its PCM ROMs as the local originals of this game's recordings.
 */
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { requireInput } from '../../authoring/authoring-error.js';
import { commandSample, OUTRUN_SOUNDS, PCM_OUTPUT_RATE, samplePcm } from './outrun-sounds.js';
import { assembleSound, OUTRUN_ROMS } from './outrun-rom.js';
import { ORIGINALS_DIRECTORY, readSource, zipOptions, type RoadDataCommands, command } from '../road-data-commands.js';

export const OUTRUN_SOUNDS_COMMANDS: RoadDataCommands = Object.freeze({
  'outrun-sounds': command(
    zipOptions(OUTRUN_ROMS),
    async function* (options) {
      // The original's voices and effects as the local originals of this game's recordings, AAC-LC at 44.1 kHz.
      const { zips, set } = await readSource(OUTRUN_ROMS, options);
      const { program, banks } = assembleSound(set);
      const written: string[] = [];
      for (const [recording, command] of OUTRUN_SOUNDS) {
        const sample = commandSample(program, command);
        const pcm = samplePcm(banks, sample);
        const file = path.join(ORIGINALS_DIRECTORY, `${recording}.m4a`);
        await mkdir(path.dirname(file), { recursive: true });
        // ffmpeg resamples the chip's output and encodes it, bit-exact so the same ROMs give the same file.
        const result = spawnSync(
          'ffmpeg',
          [
            ...['-v', 'error', '-y', '-f', 's16le', '-ar', String(PCM_OUTPUT_RATE)],
            ...['-ac', '1', '-i', 'pipe:0', '-ar', '44100', '-c:a', 'aac', '-b:a', '96k'],
            ...['-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', file],
          ],
          { input: new Uint8Array(pcm.buffer) },
        );
        requireInput(result.error === undefined, '/ffmpeg', 'The sounds command needs ffmpeg on the path');
        requireInput(result.status === 0, '/ffmpeg', `ffmpeg did not encode ${recording}: ${String(result.stderr)}`);
        written.push(file);
      }
      yield { ok: true, zips, originals: written };
    },
    [OUTRUN_ROMS],
  ),
});
