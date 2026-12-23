/**
 * The check of [Time made into position](../../../docs/originals/README.md#time-made-into-position) against the
 * originals' own ticks ([Development](../../../docs/guide/development.md#research-tools)): each original's objects run
 * tick by tick at one low speed, as the conversion ran them before the rule, compared with where the conversion places
 * them in the limit of a speed falling to 0. It writes nothing.
 */
import { OUTRUN_ROMS } from '../outrun/outrun-rom.js';
import { outrunAtSpeed } from '../outrun/research/outrun-ticks.js';
import { TURBO_OUTRUN_ROMS } from '../turbo-outrun/turbo-outrun-rom.js';
import { turboOutrunAtSpeed } from '../turbo-outrun/research/turbo-outrun-ticks.js';
import { SUPER_HANG_ON_ROMS } from '../super-hang-on/super-hang-on-rom.js';
import { superHangOnAtSpeed } from '../super-hang-on/research/super-hang-on-ticks.js';
import { command, readSource, zipOptions, type RoadDataCommands } from '../road-data-commands.js';
import { numberOption } from '../../node/authoring-io.js';

/** The speed the ticks run at unless told otherwise, km/h: low, so a tick advances the road a small part of a position. */
const LOW_KMH = 15;
export const AT_SPEED_COMMANDS: RoadDataCommands = Object.freeze({
  'positions-at-speed': command(
    { '--kmh': 'value', ...zipOptions(OUTRUN_ROMS, TURBO_OUTRUN_ROMS, SUPER_HANG_ON_ROMS) },
    async function* (options) {
      const kmh = numberOption(options, '--kmh', { whole: true, min: 1 }, LOW_KMH);
      const originals = [
        outrunAtSpeed((await readSource(OUTRUN_ROMS, options)).set, kmh),
        turboOutrunAtSpeed((await readSource(TURBO_OUTRUN_ROMS, options)).set, kmh),
        superHangOnAtSpeed((await readSource(SUPER_HANG_ON_ROMS, options)).set, kmh),
      ];
      // A measurement, which no bound judges: its result says nothing of a check.
      yield { originals };
    },
    [OUTRUN_ROMS, TURBO_OUTRUN_ROMS, SUPER_HANG_ON_ROMS],
  ),
});
