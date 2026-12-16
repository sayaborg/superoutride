import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import {
  assembleWecLeMans24Main,
  assembleWecLeMans24Sprites,
} from '../../../road-data/wec-le-mans-24/wec-le-mans-24-rom.js';
import { PICTURES, picture, sizePens, colours } from '../../../road-data/wec-le-mans-24/wec-le-mans-24-sprites.js';
const set = new RomSet('wec', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/wecleman.zip'))),
]);
const main = assembleWecLeMans24Main(set);
const pens = assembleWecLeMans24Sprites(set);
// mode "all": every picture's first size, grey; mode "spec": [[name,[[pic,colour,time,sizeIndex|-1 all]]]]
const mode = process.argv[2]!;
const effects: unknown[] = [];
const grey = Array.from({ length: 16 }, (_, k) => [k * 16, k * 16, k * 16]);
function frame(n: number, k: number, pal: number[][]) {
  const s = picture(main, n).sizes[k]!;
  const p = sizePens(pens, s);
  return {
    label: `${n.toString(16)}:${k} ${s.width}x${s.height}`,
    w: s.width,
    h: s.height,
    pixels: Array.from(p),
    palette: pal,
  };
}
if (mode === 'all') {
  const frames = [];
  for (let n = 0; n < PICTURES; n++) {
    const s = picture(main, n).sizes[0]!;
    if (s.width && s.height && s.width * s.height < 200000) frames.push(frame(n, 0, grey));
  }
  effects.push({ name: 'all', frames });
} else {
  for (const [name, list] of JSON.parse(process.argv[4]!) as [string, [number, number, number, number][]][]) {
    const frames = [];
    for (const [n, code, time, k] of list) {
      const rgb = colours(main, code, time);
      const pal = [[0, 0, 0], ...rgb.map((c) => [((c >> 10) & 31) * 8, ((c >> 5) & 31) * 8, (c & 31) * 8]), [0, 0, 0]];
      const ks = k < 0 ? picture(main, n).sizes.map((_, i) => i) : [k];
      for (const i of ks) {
        const s = picture(main, n).sizes[i]!;
        if (s.width && s.height) frames.push(frame(n, i, pal));
      }
    }
    effects.push({ name, frames });
  }
}
await writeFile(process.argv[3]!, JSON.stringify({ game: 'WEC LE MANS 24', transparent: [0, 15], effects }));
