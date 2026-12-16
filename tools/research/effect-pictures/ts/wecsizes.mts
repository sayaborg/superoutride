import { readFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleWecLeMans24Main } from '../../../road-data/wec-le-mans-24/wec-le-mans-24-rom.js';
import { picture } from '../../../road-data/wec-le-mans-24/wec-le-mans-24-sprites.js';
const set = new RomSet('wec', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/wecleman.zip'))),
]);
const main = assembleWecLeMans24Main(set);
for (const n of [
  0x8b, 0x9a, 0x9b, 0x9f, 0xe5, 0xe9, 0xea, 0xfe, 0x114, 0x119, 0x124, 0x12a, 0x12f, 0x135, 0x170, 0x175,
]) {
  const p = picture(main, n);
  console.log(n.toString(16), p.width, p.sizes.length, p.sizes.map((s) => `${s.width}x${s.height}`).join(' '));
}
