import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import {
  assembleSuperHangOnPrograms,
  assembleSuperHangOnSprites,
} from '../../../road-data/super-hang-on/super-hang-on-rom.js';
import {
  sizeList,
  spriteList,
  spritePixels,
  spritePalette,
  SPRITE_COUNT,
} from '../../../road-data/super-hang-on/super-hang-on-sprites.js';
const set = new RomSet('shangon', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/shangon.zip'))),
]);
const { main, sub } = assembleSuperHangOnPrograms(set);
await writeFile('/tmp/fx/shangon-main.bin', main);
await writeFile('/tmp/fx/shangon-sub.bin', sub);
const words = assembleSuperHangOnSprites(set);
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const frames = [];
for (let k = 0; k < SPRITE_COUNT; k++) {
  try {
    const s = sizeList(main, spriteList(main, k))[0]!;
    const p = spritePixels(words, s);
    frames.push({
      label: `${k}`,
      w: p.width,
      h: s.height,
      pixels: [...p.pixels],
      palette: spritePalette(main, 0).map(rgb),
    });
  } catch (e) {
    console.log(k, String(e).slice(0, 80));
  }
}
const effects = [];
for (let i = 0; i < frames.length; i += 10) effects.push({ name: `sprites ${i}-`, frames: frames.slice(i, i + 10) });
await writeFile('/tmp/fx/out/sho-all.json', JSON.stringify({ game: 'SHO all', transparent: [0, 15], effects }));
console.log(SPRITE_COUNT, frames.length);
