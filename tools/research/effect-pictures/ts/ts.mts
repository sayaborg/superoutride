import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleTopSpeedSprites, topSpeedTilePen } from '../../../road-data/top-speed/top-speed-sprites.js';
// argv: spec JSON [[name,[[sprite,color,frame],...]],...] out.json dir
const set = new RomSet('ts', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/topspeed.zip'))),
]);
const gfx = assembleTopSpeedSprites(set);
const dir = process.argv[4]!;
const spec: [string, [number, number, number][]][] = JSON.parse(process.argv[2]!);
const cache = new Map<number, { map: Uint8Array; pal: Uint8Array }>();
async function mem(f: number) {
  if (!cache.has(f))
    cache.set(f, {
      map: new Uint8Array(await readFile(`${dir}/map-${f}.bin`)),
      pal: new Uint8Array(await readFile(`${dir}/pal-${f}.bin`)),
    });
  return cache.get(f)!;
}
const effects = [];
for (const [name, list] of spec) {
  const frames = [];
  for (const [s, col, f] of list) {
    const { map, pal } = await mem(f);
    const p = new Uint8Array(128 * 128);
    for (let ty = 0; ty < 16; ty++)
      for (let tx = 0; tx < 8; tx++) {
        const i = s * 128 + ty * 8 + tx;
        const code = (map[2 * i]! << 8) | map[2 * i + 1]!;
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 16; x++) p[(ty * 8 + y) * 128 + tx * 16 + x] = topSpeedTilePen(gfx, code, x, y);
      }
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
    if (x1 < 0) {
      x0 = y0 = 0;
      x1 = y1 = 7;
    }
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1,
      pixels: number[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) pixels.push(p[y * 128 + x]!);
    const palette = Array.from({ length: 16 }, (_, k) => {
      const a = 2 * (col * 16 + k);
      const wd = (pal[a]! << 8) | pal[a + 1]!;
      return [
        (((wd & 0x1f) * 255) / 31) | 0,
        ((((wd >> 5) & 0x1f) * 255) / 31) | 0,
        ((((wd >> 10) & 0x1f) * 255) / 31) | 0,
      ];
    });
    frames.push({ label: `${s.toString(16)}/${col.toString(16)}@${f} ${w}x${h}`, w, h, pixels, palette });
  }
  effects.push({ name, frames });
}
await writeFile(process.argv[3]!, JSON.stringify({ game: 'TOP SPEED', transparent: [0], effects }));
