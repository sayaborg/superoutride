import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleTurboOutrunSprites } from '../../../road-data/turbo-outrun/turbo-outrun-rom.js';
import { readKind, readSizeList, readSpritePalette } from '../../../road-data/turbo-outrun/turbo-outrun-sprites.js';
import { spritePixels, OUTRUN_SPRITES } from '../../../road-data/sega-16/sprite-pixels.js';
const set = new RomSet('toutrun', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/toutrun.zip'))),
]);
const main = new Uint8Array(await readFile('/tmp/fx/toutrun-main-data.bin'));
const words = assembleTurboOutrunSprites(set);
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const frames = [];
for (let k = 0; k < 400; k++) {
  const r = readKind(main, k);
  if (r.collision < 4 || r.collision > 17) continue;
  let s;
  try {
    s = readSizeList(main, r.sizes, 1)[0]!;
  } catch {
    continue;
  }
  if (s.width > 400 || s.height > 300 || s.width === 0) continue;
  frames.push({
    label: `${k}:c${r.collision}`,
    w: s.width,
    h: s.height,
    pixels: [...spritePixels(words, s, OUTRUN_SPRITES)],
    palette: [[0, 0, 0], ...readSpritePalette(main, r.palette).rgb555.map(rgb)],
  });
  console.log(k, 'class', r.collision, 'routine', r.routine.toString(16), 'pal', r.palette, s.width + 'x' + s.height);
}
await writeFile(
  '/tmp/fx/out/tokinds.json',
  JSON.stringify({ game: 'TO kinds class 4-17', transparent: [0], effects: [{ name: 'kinds', frames }] }),
);
