import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleFinalLap2 } from '../../../road-data/final-lap-2/final-lap-2-rom.js';
import { spritePens } from '../../../road-data/namco-system-2/sprites.js';
const set = new RomSet('fl2', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/finalap2.zip'))),
]);
const p = assembleFinalLap2(set);
const n = p.sprites.length / 1024;
const out = new Uint8Array(n * 1024);
for (let c = 0; c < n; c++) out.set(spritePens(p.sprites, c), c * 1024);
await writeFile('/tmp/fx/fl2-pens.bin', out);
await writeFile('/tmp/fx/fl2-main.bin', p.master);
console.log(n, Object.keys(p));
