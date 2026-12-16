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
const fam = (name: string, addrs: number[], pal: number) => ({
  name,
  frames: addrs.map((a, k) => {
    const s = sizeList(main, a)[0]!;
    const p = spritePixels(words, s);
    return {
      label: `${k} ${a.toString(16)}`,
      w: p.width,
      h: s.height,
      pixels: [...p.pixels],
      palette: spritePalette(main, pal).map(rgb),
    };
  }),
});
const effects = [
  fam('off road, kind 0 (table M 0xCD90), palette 20', [0x12992, 0x1299c, 0x129a6, 0x129b0], 20),
  fam('off road, kind 1 (0xCDB0), palette 22', [0x1296a, 0x12974, 0x1297e, 0x12988], 22),
  fam('off road, kind 2 (0xCDD0), palette 23', [0x12942, 0x1294c, 0x12956, 0x12960], 23),
  fam('slide ($2600E6), kind 3 (0xCE10), palette 21', [0x1291a, 0x12924, 0x1292e, 0x12938], 21),
  fam(
    'hard brake ($260054) and off road kind 4 (0xCDF0), palette 49',
    [0x12910, 0x12906, 0x128fc, 0x128f2, 0x128e8, 0x128de, 0x128d4, 0x128ca],
    49,
  ),
  ...[0, 1, 2, 3].map((pose) =>
    fam(
      `turbo flame ($60412), lean ${pose} (table M 0x6136), palette 26`,
      [0, 1, 2, 3].map((k) => 0x12b7c + 10 * (4 * pose + k)),
      26,
    ),
  ),
  fam(
    'reference: the fallen bike sliding, dust drawn into the bike picture (M 0xCCC8), palette 0 (not the game colours)',
    [0x12cb2, 0x12cbc, 0x12cc6, 0x12cd0, 0x12cda, 0x12ce4, 0x12cee, 0x12cf8],
    0,
  ),
];
await writeFile('/tmp/fx/out/shangon.json', JSON.stringify({ game: 'SUPER HANG-ON', transparent: [0], effects }));
for (const e of effects) console.log(e.name, e.frames.map((f) => `${f.w}x${f.h}`).join(' '));
