/** Sound made by the road data tool as AAC-LC, encoded by ffmpeg bit-exact, the same for the same ffmpeg. */
import path from 'node:path';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { requireInput } from '../../authoring/authoring-error.js';

/** Runs ffmpeg with `args`, `input` its standard input; what it writes to its standard output. */
function ffmpeg(what: string, args: readonly string[], input?: Uint8Array): string {
  const result = spawnSync('ffmpeg', args, { input });
  requireInput(result.error === undefined, '/ffmpeg', 'This command needs ffmpeg on the path');
  requireInput(result.status === 0, '/ffmpeg', `ffmpeg did not ${what}: ${String(result.stderr)}`);
  return String(result.stdout);
}

/** The encoder's version, which the encoded bytes depend on beside the sound. */
export const encoderVersion = () => ffmpeg('tell its version', ['-version']).split('\n')[0]!;

/** Signed 16-bit samples as little-endian bytes (`s16le`), whatever the machine's order. */
function littleEndian(pcm: Int16Array): Uint8Array {
  const bytes = new DataView(new ArrayBuffer(2 * pcm.length));
  pcm.forEach((value, i) => bytes.setInt16(2 * i, value, true));
  return new Uint8Array(bytes.buffer);
}

/** Recording `name`, one channel of samples `rate` a second, resampled to `encodedRate` and encoded at `bitrate`. */
export async function aac(
  name: string,
  pcm: Int16Array,
  rate: number,
  { encodedRate, bitrate }: { readonly encodedRate: number; readonly bitrate: string },
): Promise<Uint8Array> {
  const scratch = await mkdtemp(path.join(tmpdir(), 'superoutride-aac-'));
  try {
    const file = path.join(scratch, 'sound.m4a');
    ffmpeg(
      `encode ${name}`,
      [
        ...['-v', 'error', '-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', 'pipe:0'],
        ...['-ar', String(encodedRate), '-c:a', 'aac', '-b:a', bitrate, '-map_metadata', '-1'],
        ...['-fflags', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', file],
      ],
      littleEndian(pcm),
    );
    return await readFile(file);
  } finally {
    await rm(scratch, { recursive: true });
  }
}
