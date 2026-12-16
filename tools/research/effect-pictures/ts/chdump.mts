import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleCiscoHeatSprites } from '../../../road-data/cisco-heat/cisco-heat-rom.js';
const set = new RomSet('ch', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/cischeat.zip'))),
]);
const rom = assembleCiscoHeatSprites(set);
await writeFile('/tmp/fx/ch-sprites.bin', rom);
console.log(rom.length);
