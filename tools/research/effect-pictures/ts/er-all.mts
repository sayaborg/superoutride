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
const { main, mainInstructions, sub } = assembleEnduroRacerPrograms(set);
await writeFile('/tmp/fx/enduror-main.bin', main);
await writeFile('/tmp/fx/enduror-ops.bin', mainInstructions);
await writeFile('/tmp/fx/enduror-sub.bin', sub);
const words = assembleEnduroRacerSprites(set);
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const W = (a: number) => (main[a]! << 8) | main[a + 1]!;
const L = (a: number) => ((W(a) << 16) | W(a + 2)) >>> 0;
const arg = process.argv[2];
let addrs: number[];
if (arg) addrs = arg.split(',').map((x) => parseInt(x, 16));
else {
  const s = new Set<number>();
  for (let a = 0; a + 4 <= main.length; a += 2) {
    const v = L(a);
    if (v < main.length - 50 && v % 2 === 0 && v > 0x100) {
      const h = W(v),
        st = W(v + 2);
      if (h > 1 && h < 256 && st > 0 && st < 64 && W(v + 4) === (h - 1) * st && (W(v + 6) & ~15) === 0x80) s.add(v);
    }
  }
  addrs = [...s].sort((a, b) => a - b);
}
const pal = Number(process.argv[3] ?? 0);
const frames = [];
for (const a of addrs) {
  try {
    const p = sizeSetPixels(main, words, a);
    frames.push({
      label: a.toString(16),
      w: p.width,
      h: p.height,
      pixels: [...p.pixels],
      palette: readSpritePalette(main, pal).rgb555.map(rgb),
    });
  } catch {
    // a frame past the ROM: skipped
  }
}
await writeFile(
  process.argv[4] ?? '/tmp/fx/out/er-all.json',
  JSON.stringify({ game: 'ER', transparent: [0], effects: [{ name: 'x', frames }] }),
);
console.log(frames.length);
