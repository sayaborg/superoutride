import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleChaseHqSprites } from '../../../road-data/chase-hq/chase-hq-rom.js';
import { zTilePen } from '../../../road-data/taito/z-sprites.js';
const set = new RomSet('chq', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/chasehq.zip'))),
]);
const { gfx, map } = assembleChaseHqSprites(set);
const palTxt = (await readFile(process.env.CHQ_PAL ?? '/tmp/mw/play/chq2-pal.txt', 'utf8')).split('\n');
// spec: [[name, [[tilenum, sizeClass(128|64|32), color, palFrame], ...]], ...]
const spec: [string, [number, number, number, number][]][] = JSON.parse(process.argv[2]!);
const word = (i: number) => map[2 * i]! | (map[2 * i + 1]! << 8);
function pic(t: number, size: number) {
  const p = new Uint8Array(size * size);
  const [across, down, rows, base] =
    size === 128 ? [8, 8, 16, t << 6] : size === 64 ? [4, 8, 8, (t << 5) + 0x20000] : [2, 4, 8, (t << 3) + 0x30000];
  for (let j = 0; j < down; j++)
    for (let k = 0; k < across; k++) {
      const code = word(base + j * across + k);
      if (code === 0xffff) continue;
      const tiles = gfx.length / (rows * 8);
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < 16; x++)
          p[(j * rows + y) * size + k * 16 + x] = zTilePen(gfx, code % tiles, x, y, rows as 16 | 8);
    }
  return p;
}
const effects = spec.map(([name, list]) => ({
  name,
  frames: list.map(([t, size, col, pf]) => {
    const p = pic(t, size);
    let x0 = size,
      y0 = size,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        if (p[y * size + x]) {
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
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) pixels.push(p[y * size + x]!);
    const line = palTxt
      .find((l) => l.startsWith(`F${pf} `))!
      .split(' ')
      .slice(2)
      .map((h) => parseInt(h, 16));
    const palette = Array.from({ length: 16 }, (_, k) => {
      const c = line[col * 16 + k]!;
      return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    });
    return { label: `${t.toString(16)}/${size}/c${col.toString(16)} ${w}x${h}`, w, h, pixels, palette };
  }),
}));
await writeFile(process.argv[3]!, JSON.stringify({ game: 'CHASE H.Q.', transparent: [0], effects }));
