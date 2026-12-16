import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assemblePrograms, assembleSprites } from '../../../road-data/outrun/outrun-rom.js';
import { frameSize, spritePalette } from '../../../road-data/outrun/outrun-sprites.js';
import { spritePixels, OUTRUN_SPRITES } from '../../../road-data/sega-16/sprite-pixels.js';
const set = new RomSet('outrun', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/outrun.zip'))),
]);
const { main } = assemblePrograms(set);
const words = assembleSprites(set);
const L = (a: number) => ((main[a]! << 24) | (main[a + 1]! << 16) | (main[a + 2]! << 8) | main[a + 3]!) >>> 0;
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const tables: Record<string, number> = {};
for (let k = 0; k < 16; k++) tables[`acc6[${k}]`] = L(0xacc6 + 4 * k);
for (let k = 0; k < 8; k++) tables[`ad06[${k}]`] = L(0xad06 + 4 * k);
const uniq = [...new Set(Object.values(tables))].sort((a, b) => a - b);
const effects = [];
for (const t of uniq) {
  const names = Object.entries(tables)
    .filter(([, v]) => v === t)
    .map(([k]) => k);
  const frames = [];
  for (let e = 0; e < 8; e++) {
    const a = t + 8 * e;
    const fr = L(a),
      zoom = main[a + 4]!,
      pal = main[a + 5]!,
      b6 = main[a + 6]!,
      b7 = main[a + 7]!;
    const size = frameSize(main, fr);
    const pixels = spritePixels(words, size, OUTRUN_SPRITES);
    frames.push({
      label: `${e}`,
      attrs: { frame: fr.toString(16), zoom, palette: pal, b6: b6.toString(16), b7: b7.toString(16), size },
      w: size.width,
      h: size.height,
      pixels: [...pixels],
      palette: spritePalette(main, pal).map(rgb),
    });
  }
  effects.push({ name: `table ${t.toString(16)} (${names.join(',')})`, frames });
}
await writeFile('/tmp/fx/out/outrun.json', JSON.stringify({ game: 'OUT RUN', transparent: [0], effects }));
for (const e of effects)
  console.log(
    e.name,
    e.frames
      .map((f) => `${f.attrs.frame}:${f.w}x${f.h} z${f.attrs.zoom} p${f.attrs.palette} ${f.attrs.b6}/${f.attrs.b7}`)
      .join(' | '),
  );
