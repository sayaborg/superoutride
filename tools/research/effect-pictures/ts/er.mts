import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import {
  assembleEnduroRacerPrograms,
  assembleEnduroRacerSprites,
  ENDURO_RACER_ROMS,
} from '../../../road-data/enduro-racer/enduro-racer-rom.js';
import { sizeSetPixels, readSpritePalette } from '../../../road-data/enduro-racer/enduro-racer-sprites.js';
const zips = [];
for (const s of ENDURO_RACER_ROMS.sets)
  zips.push(await readZip(new Uint8Array(await readFile(`/mnt/project-files/knowledge/roms/${s}.zip`))));
const set = new RomSet('enduro', zips);
const { main } = assembleEnduroRacerPrograms(set);
const words = assembleEnduroRacerSprites(set);
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const fam = (name: string, addrs: number[], pal: number) => ({
  name,
  frames: addrs.map((a, k) => {
    const p = sizeSetPixels(main, words, a);
    return {
      label: `${k} ${a.toString(16)}`,
      w: p.width,
      h: p.height,
      pixels: [...p.pixels],
      palette: readSpritePalette(main, pal).rgb555.map(rgb),
    };
  }),
});
const dustA = [0x112c0, 0x112f2, 0x11324, 0x11356],
  dustB = [0x11482, 0x114b4, 0x114e6, 0x11518];
const effects = [
  fam('rear wheel dust (M 0x9244, table 0x9324), stages 1-3 palette 11', dustA, 11),
  fam('rear wheel dust, second set (bike flag bit 3), palette 11', dustB, 11),
  fam('rear wheel dust, stage 4 palette 40', dustA, 40),
  fam('rear wheel dust, stage 4 second set, palette 40', dustB, 40),
  fam('rear wheel dust, stage 5 palette 12', dustA, 12),
  fam('rear wheel dust, stage 5 second set, palette 12', dustB, 12),
  fam(
    'water splash (stage 3 fords, M 0x93F0, sound 0x8D; also the bike fallen in water M 0x7A82) palette 0x27',
    [0x10faa, 0x10fdc, 0x1100e, 0x11040, 0x11072],
    0x27,
  ),
  fam('landing dust (M 0x9408, sound 0x8C; reading tentative) palette 0x28', [0x11388, 0x113ba, 0x113ec], 0x28),
  fam(
    'crashed bike burning (M 0x7AB0, after the rider frames) palette code 7, in RAM ROM palette 83 (MAME)',
    [0x10442, 0x10438, 0x1042e],
    83,
  ),
  fam('dark smoke at the start (object routine M 0x9194) palette 13', [0x10866], 13),
  fam(
    'small bits with their own speeds (M 0x9A74, table 0x9CC0; use not read) palette 0x2D',
    [0x10366, 0x10370, 0x1037a],
    0x2d,
  ),
];
await writeFile('/tmp/fx/out/enduror.json', JSON.stringify({ game: 'ENDURO RACER', transparent: [0], effects }));
for (const e of effects) console.log(e.name, e.frames.map((f) => `${f.w}x${f.h}`).join(' '));
