/**
 * CHASE H.Q.'s top speed checked against the original's own code ([Original road data](../../docs/original-road-data.md#rules-of-the-originals)):
 * `goal-ticks` runs the main program's speed routines tick by tick on `cpu-68000` and compares its top speed and the
 * tick it reaches it with the values the conversion uses. It writes nothing.
 */
import { assembleChaseHqMain, CHASE_HQ_ROMS } from '../road-data/chase-hq/chase-hq-rom.js';
import { TOP_SPEED, TOP_SPEED_TICK, topSpeed } from '../road-data/chase-hq/chase-hq-goals.js';
import { command, readSource, zipOptions, type RoadDataCommands } from '../road-data/road-data-commands.js';

export const GOAL_TICKS_COMMANDS: RoadDataCommands = Object.freeze({
  'goal-ticks': command(
    zipOptions(CHASE_HQ_ROMS),
    async function* (options) {
      const main = assembleChaseHqMain((await readSource(CHASE_HQ_ROMS, options)).set);
      const { top, rise } = topSpeed(main);
      yield { ok: top === TOP_SPEED && rise === TOP_SPEED_TICK, top, rise };
    },
    [CHASE_HQ_ROMS],
  ),
});
