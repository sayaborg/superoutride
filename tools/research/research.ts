/**
 * The research tool: `npm run research -- <command>` ([Research tools](../../docs/development.md#research-tools)): the
 * originals' ROMs read for their research, never for content the game ships: the dumps, the tick runs against each
 * program, the grades' pieces and the laps on their models solved, and the research aids. It reads ROMs as the road
 * data tool does, whose readers it uses.
 */
import { runCommands } from '../road-data/road-data-commands.js';
import { OUTRUN_COMMANDS } from './outrun/outrun-commands.js';
import { SUPER_HANG_ON_COMMANDS } from './super-hang-on/super-hang-on-commands.js';
import { TURBO_OUTRUN_COMMANDS } from './turbo-outrun/turbo-outrun-commands.js';
import { ENDURO_RACER_COMMANDS } from './enduro-racer/enduro-racer-commands.js';
import { POLE_POSITION_II_COMMANDS } from './pole-position-ii/pole-position-ii-commands.js';
import { FINAL_LAP_2_COMMANDS } from './final-lap-2/final-lap-2-commands.js';
import { CHASE_HQ_COMMANDS } from './chase-hq/chase-hq-commands.js';
import { TOP_SPEED_COMMANDS } from './top-speed/top-speed-commands.js';
import { WEC_LE_MANS_24_COMMANDS } from './wec-le-mans-24/wec-le-mans-24-commands.js';
import { SCREEN_PIECES_COMMANDS } from './screen-pieces-commands.js';
import { MODEL_LAPS_COMMANDS } from './model-laps-commands.js';
import { AT_SPEED_COMMANDS } from './at-speed-commands.js';
import { HEIGHT_TICKS_COMMANDS } from './height-ticks-commands.js';
import { GOAL_TICKS_COMMANDS } from './goal-ticks-commands.js';
import { ROW_TICKS_COMMANDS } from './row-ticks-commands.js';
import { RESEARCH_COMMANDS } from './research-commands.js';

await runCommands({
  ...OUTRUN_COMMANDS,
  ...SUPER_HANG_ON_COMMANDS,
  ...TURBO_OUTRUN_COMMANDS,
  ...ENDURO_RACER_COMMANDS,
  ...POLE_POSITION_II_COMMANDS,
  ...FINAL_LAP_2_COMMANDS,
  ...CHASE_HQ_COMMANDS,
  ...TOP_SPEED_COMMANDS,
  ...WEC_LE_MANS_24_COMMANDS,
  ...SCREEN_PIECES_COMMANDS,
  ...MODEL_LAPS_COMMANDS,
  ...AT_SPEED_COMMANDS,
  ...HEIGHT_TICKS_COMMANDS,
  ...GOAL_TICKS_COMMANDS,
  ...ROW_TICKS_COMMANDS,
  ...RESEARCH_COMMANDS,
});
