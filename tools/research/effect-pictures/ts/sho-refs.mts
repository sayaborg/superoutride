import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import {
  assembleSuperHangOnPrograms,
  assembleSuperHangOnSprites,
} from '../../../road-data/super-hang-on/super-hang-on-rom.js';
import { sizeList, spritePixels, spritePalette } from '../../../road-data/super-hang-on/super-hang-on-sprites.js';
const set = new RomSet('shangon', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/shangon.zip'))),
]);
const { main } = assembleSuperHangOnPrograms(set);
const words = assembleSuperHangOnSprites(set);
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const addrs = (process.argv[2] ?? '').split(',').map((x) => parseInt(x, 16));
const pal = Number(process.argv[3] ?? 0);
const frames = [];
for (const a of addrs) {
  try {
    const s = sizeList(main, a)[0]!;
    const p = spritePixels(words, s);
    frames.push({
      label: a.toString(16),
      w: p.width,
      h: s.height,
      pixels: [...p.pixels],
      palette: spritePalette(main, pal).map(rgb),
    });
  } catch (e) {
    console.log(a.toString(16), String(e).slice(0, 60));
  }
}
await writeFile(
  process.argv[4] ?? '/tmp/fx/out/sho-refs.json',
  JSON.stringify({ game: 'SHO refs', transparent: [0], effects: [{ name: 'x', frames }] }),
);
