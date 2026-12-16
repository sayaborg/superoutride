import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assemblePrograms } from '../../../road-data/outrun/outrun-rom.js';
const set = new RomSet('outrun', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/outrun.zip'))),
]);
const p = assemblePrograms(set);
await writeFile('/tmp/fx/outrun-main.bin', p.main);
await writeFile('/tmp/fx/outrun-sub.bin', p.sub);
console.log(p.main.length, p.sub.length);
