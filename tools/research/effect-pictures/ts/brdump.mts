import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleBigRunSprites } from '../../../road-data/big-run/big-run-rom.js';
const set = new RomSet('br', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/bigrun.zip'))),
]);
const rom = assembleBigRunSprites(set);
await writeFile('/tmp/fx/br-sprites.bin', rom);
console.log(rom.length);
