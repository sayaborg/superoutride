import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleContinentalCircusMain } from '../../../road-data/continental-circus/continental-circus-rom.js';
import {
  assembleContinentalCircusSprites,
  continentalCircusSprite,
  spriteColors,
} from '../../../road-data/continental-circus/continental-circus-sprites.js';
const set = new RomSet('cc', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/contcirc.zip'))),
]);
const main = assembleContinentalCircusMain(set);
const sprites = assembleContinentalCircusSprites(set);
const colors = spriteColors(main);
const spec: [string, [number, number][]][] = JSON.parse(process.argv[2]!);
const crop = process.argv[4] !== 'full';
let rt: number[] | undefined;
if (process.argv[5]) {
  const [fr, line0] = process.argv[5].split('@');
  const l = (await readFile(fr!, 'utf8')).split('\n').find((x) => x.startsWith(line0! + ' '))!;
  rt = l
    .split(' ')
    .slice(2)
    .map((h) => parseInt(h, 16));
}
const effects = spec.map(([name, list]) => ({
  name,
  frames: list.map(([code, line]) => {
    const p = continentalCircusSprite(sprites, code);
    let x0 = 128,
      y0 = 128,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++)
        if (p[y * 128 + x]) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    if (!crop || x1 < 0) {
      x0 = 0;
      y0 = 0;
      x1 = 127;
      y1 = 127;
    }
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1,
      pixels: number[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) pixels.push(p[y * 128 + x]!);
    const pal = (rt ? rt.slice(line * 16, line * 16 + 16) : colors(line)).map((c) => [
      (c >> 16) & 255,
      (c >> 8) & 255,
      c & 255,
    ]);
    return { label: `0x${code.toString(16)}/${line.toString(16)} ${w}x${h}`, w, h, pixels, palette: pal };
  }),
}));
await writeFile(process.argv[3]!, JSON.stringify({ game: 'CONTINENTAL CIRCUS', transparent: [0], effects }));
