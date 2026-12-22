/**
 * OUTRUN's local originals ([Local originals](../../../docs/development.md#local-originals)): the original's voices and
 * effects written from its PCM ROMs as the local originals of this game's recordings.
 */
import path from 'node:path';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { requireInput } from '../../authoring/authoring-error.js';
import { openContent } from '../../node/node-content-store.js';
import { ORIGINALS_ROOT } from '../../node/originals.js';
import { commandSample, OUTRUN_SOUNDS, PCM_OUTPUT_RATE, samplePcm } from './outrun-sounds.js';
import { assembleSound, OUTRUN_ROMS } from './outrun-rom.js';
import { ORIGINALS_DIRECTORY, readSource, zipOptions, type RoadDataCommands, command } from '../road-data-commands.js';

/** Signed 16-bit samples as little-endian bytes (`s16le`), whatever the machine's order. */
function littleEndian(pcm: Int16Array): Uint8Array {
  const bytes = new DataView(new ArrayBuffer(2 * pcm.length));
  pcm.forEach((value, i) => bytes.setInt16(2 * i, value, true));
  return new Uint8Array(bytes.buffer);
}

/** Runs ffmpeg with `args`, `input` its standard input; what it writes to its standard output. */
function ffmpeg(what: string, args: readonly string[], input?: Uint8Array): string {
  const result = spawnSync('ffmpeg', args, { input });
  requireInput(result.error === undefined, '/ffmpeg', 'The sounds command needs ffmpeg on the path');
  requireInput(result.status === 0, '/ffmpeg', `ffmpeg did not ${what}: ${String(result.stderr)}`);
  return String(result.stdout);
}

/** `pcm` as AAC-LC at 44.1 kHz: ffmpeg resamples the chip's output and encodes it, bit-exact, into a file in `scratch`. */
async function encoded(scratch: string, recording: string, pcm: Int16Array): Promise<Uint8Array> {
  const file = path.join(scratch, 'sound.m4a');
  ffmpeg(
    `encode ${recording}`,
    [
      ...['-v', 'error', '-y', '-f', 's16le', '-ar', String(PCM_OUTPUT_RATE)],
      ...['-ac', '1', '-i', 'pipe:0', '-ar', '44100', '-c:a', 'aac', '-b:a', '96k'],
      ...['-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', file],
    ],
    littleEndian(pcm),
  );
  return readFile(file);
}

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
      const [version] = ffmpeg('tell its version', ['-version']).split('\n');
      const scratch = await mkdtemp(path.join(tmpdir(), 'outrun-sounds-'));
      try {
        const written = await writeSounds(
          ORIGINALS_ROOT,
          [...OUTRUN_SOUNDS].map(
            ([recording, command]) => [recording, samplePcm(banks, commandSample(program, command))] as const,
          ),
          (recording, pcm) => encoded(scratch, recording, pcm),
        );
        yield { ok: true, zips, encoder: version, originals: written.map((p) => path.join(ORIGINALS_DIRECTORY, p)) };
      } finally {
        await rm(scratch, { recursive: true });
      }
    },
    [OUTRUN_ROMS],
  ),
});
