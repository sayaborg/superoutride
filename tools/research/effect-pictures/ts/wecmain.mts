import { readFile, writeFile } from 'node:fs/promises';
import { readZip } from '../../../road-data/shared/zip.js';
import { RomSet } from '../../../road-data/shared/rom-set.js';
import { assembleWecLeMans24Main } from '../../../road-data/wec-le-mans-24/wec-le-mans-24-rom.js';
const set = new RomSet('wec', [
  await readZip(new Uint8Array(await readFile('/mnt/project-files/knowledge/roms/wecleman.zip'))),
]);
await writeFile('/tmp/fx/wec-main.bin', assembleWecLeMans24Main(set));
