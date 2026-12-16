import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleTurboOutrunSprites } from '../../../road-data/turbo-outrun/turbo-outrun-rom.js';
import { readSizeList, readSpritePalette } from '../../../road-data/turbo-outrun/turbo-outrun-sprites.js';
import { spritePixels, OUTRUN_SPRITES } from '../../../road-data/sega-16/sprite-pixels.js';
const set = new RomSet('toutrun', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/toutrun.zip'))),
]);
const main = new Uint8Array(await readFile('/tmp/fx/toutrun-main-data.bin'));
const words = assembleTurboOutrunSprites(set);
const L = (a: number) => ((main[a]! << 24) | (main[a + 1]! << 16) | (main[a + 2]! << 8) | main[a + 3]!) >>> 0;
const rgb = (c: number) => [
  ((((c >> 10) & 31) * 255) / 31) | 0,
  ((((c >> 5) & 31) * 255) / 31) | 0,
  (((c & 31) * 255) / 31) | 0,
];
const pal = (p: number) => [[0, 0, 0], ...readSpritePalette(main, p).rgb555.map(rgb)];
const frame = (fr: number, p: number, label: string, attrs: object) => {
  const size = readSizeList(main, fr, 1)[0]!;
  return {
    label,
    attrs: { frame: fr.toString(16), palette: p, ...attrs, size },
    w: size.width,
    h: size.height,
    pixels: [...spritePixels(words, size, OUTRUN_SPRITES)],
    palette: pal(p),
  };
};
interface Frame {
  attrs: Record<string, unknown>;
  w: number;
  h: number;
}
const effects: { name: string; frames: Frame[] }[] = [];
const tables: [string, number][] = [
  ['smoke/dust table 136dc[0] (start, corner, off road)', 0x13720],
  ['table 136dc[1] (unused: every stage 0)', 0x13760],
];
const cls = [
  'class 4 (none placed)',
  'class 5 sand patch',
  'class 6 water puddle',
  'class 7 snow patch',
  'class 8 stones',
  'class 9 mud/oil puddle',
  'class 10 dirt patch',
  'class 11 barrier',
  'class 12 cones/snow',
  'class 13',
  'class 14 puddle',
  'class 15',
  'class 16 rocks',
  'class 17',
];
for (let k = 0; k < 15; k++)
  tables.push([
    `road effect 136e4[${k}] (60c22=${4 * k}; ${k < 14 ? 'hit ' + cls[k] : 'random 1/8 when $260310=0 and $60b8a=1'})`,
    L(0x136e4 + 4 * k),
  ]);
const seen = new Set<number>();
for (const [name, t] of tables) {
  if (seen.has(t)) {
    effects.push({ name: name + ` = ${t.toString(16)} (same as above)`, frames: [] });
    continue;
  }
  seen.add(t);
  const frames = [];
  for (let e = 0; e < 8; e++) {
    const a = t + 8 * e;
    frames.push(frame(L(a), main[a + 5]!, `${e}`, { zoom: main[a + 4], b6: main[a + 6], b7: main[a + 7] }));
  }
  effects.push({ name: `${name} @${t.toString(16)}`, frames });
}
effects.push({
  name: 'turbo flame start 13624 (8 frames, 1 a frame at >=40 km/h) palette 300',
  frames: [0x24fc8, 0x24fd2, 0x24fdc, 0x24fe6].map((f, k) => frame(f, 300, `${k}`, {})),
});
effects.push({
  name: 'turbo flame burning 13644 (4 frames looped, 1 a frame) palette 300',
  frames: [0x24ff0, 0x25022, 0x25054, 0x25022].map((f, k) => frame(f, 300, `${k}`, {})),
});
effects.push({
  name: 'contact flash 135d4 (side contact with a car or the road side, $608cd; 8 frames, a picture each 2) palette 300',
  frames: [0x25086, 0x250b8, 0x250ea].map((f, k) => frame(f, 300, `${k}`, {})),
});
effects.push({
  name: 'backfire 135e4 (sound 0x86; 8 frames) palette 300',
  frames: [0x24ff0, 0x25022, 0x25054].map((f, k) => frame(f, 300, `${k}`, {})),
});
effects.push({
  name: 'exhaust glow 139a0 list 2 (13a7c, by the car pose, $608f8=2) palette 300',
  frames: [0x24e06, 0x24e38, 0x24e6a, 0x24e9c, 0x24ece, 0x24f00, 0x24f32, 0x24f64, 0x24f96].map((f, k) =>
    frame(f, 300, `${k}`, {}),
  ),
});
const pairs = [];
for (let k = 0; k < 32; k++) pairs.push(frame(L(0x13e1c + 4 * k), Number(process.argv[2] ?? 0), `${k}`, {}));

await writeFile(
  '/tmp/fx/out/toutrun.json',
  JSON.stringify({
    game: 'TURBO OUTRUN',
    transparent: [0],
    shadow: 10,
    effects: effects.filter((e) => e.frames.length),
  }),
);
for (const e of effects)
  console.log(
    e.name,
    e.frames
      .map((f) => `${f.attrs.frame}:${f.w}x${f.h} z${f.attrs.zoom} p${f.attrs.palette} ${f.attrs.b6}/${f.attrs.b7}`)
      .join(' | '),
  );
