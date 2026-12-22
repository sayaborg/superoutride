import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sequence } from '../../src/core/sequence.js';
import { openContent } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';

/**
 * Reproducible provisional game sound: a seeded 1.2 s synthesized AAC recording. The explosion's pictures are POLE
 * POSITION II's, which the road data tool writes.
 */
const SOUND = 'effects/explosion.m4a';

const rate = 48000,
  count = Math.round(rate * 1.2);
const wav = Buffer.alloc(44 + count * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24);
wav.writeUInt32LE(rate * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(count * 2, 40);
const noise = sequence(0x1978);
let low = 0;
for (let sample = 0; sample < count; sample++) {
  const t = sample / rate,
    envelope = Math.min(1, t / 0.003) * Math.exp(-t * 5) * Math.min(1, (1.2 - t) / 0.08);
  low += 0.12 * (noise() * 2 - 1 - low);
  const tone = Math.sin(2 * Math.PI * (105 * t - 30 * t * t));
  const value = Math.tanh((low * 3 + tone * 0.4) * 1.7) * envelope * 0.85;
  wav.writeInt16LE(Math.round(value * 32767), 44 + sample * 2);
}
const temporary = await mkdtemp(join(tmpdir(), 'superoutride-explosion-'));
try {
  using content = await openContent('npm run contact-explosion', 'author');
  const source = join(temporary, 'explosion.wav'),
    encoded = join(temporary, 'explosion.m4a');
  await writeFile(source, wav);
  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      source,
      '-map_metadata',
      '-1',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-fflags',
      '+bitexact',
      '-flags:a',
      '+bitexact',
      '-movflags',
      '+faststart',
      encoded,
    ],
    { encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${result.stderr}`);
  await content.apply([{ path: SOUND, bytes: await readFile(encoded) }]);
  console.log(JSON.stringify({ audio: SOUND }));
} catch (error) {
  reportError(error);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
