import { readSource } from './road-data-commands.js';
import { assemblePrograms, OUTRUN_ROMS } from './outrun/outrun-rom.js';
import { outrunCourseTables } from './outrun/outrun-road.js';
import { assembleTurboOutrunPrograms, TURBO_OUTRUN_ROMS } from './turbo-outrun/turbo-outrun-rom.js';
import { turboOutrunCourseTables } from './turbo-outrun/turbo-outrun-road.js';
const o = outrunCourseTables(assemblePrograms((await readSource(OUTRUN_ROMS, new Map())).set));
const t = turboOutrunCourseTables(assembleTurboOutrunPrograms((await readSource(TURBO_OUTRUN_ROMS, new Map())).set));
console.log('turbo only', t.filter((n) => !o.includes(n)).join(' '));
console.log('both', t.filter((n) => o.includes(n)).join(' '));
