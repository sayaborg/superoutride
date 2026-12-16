import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assemblePolePositionII } from '../../../road-data/pole-position-ii/pole-position-ii-rom.js';
import { decodeZ8000 } from '../../../road-data/cpu/z8000-instructions.js';
const set = new RomSet('pp2', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/polepos2.zip'))),
]);
const p = assemblePolePositionII(set);
await writeFile('/tmp/fx/pp2-first.bin', p.first);
await writeFile('/tmp/fx/pp2-second.bin', p.second);
console.log(p.first.length, p.second.length, decodeZ8000.length);
