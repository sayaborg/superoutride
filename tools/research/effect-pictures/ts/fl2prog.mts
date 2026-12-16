import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleFinalLap2 } from '../../../road-data/final-lap-2/final-lap-2-rom.js';
const set = new RomSet('fl2', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/finalap2.zip'))),
]);
const p = assembleFinalLap2(set);
await writeFile('/tmp/fx/fl2-master.bin', p.master);
await writeFile('/tmp/fx/fl2-slave.bin', p.slave);
await writeFile('/tmp/fx/fl2-data.bin', p.data);
