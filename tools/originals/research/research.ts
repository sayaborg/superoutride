/**
 * The research tool: `npm run research -- <command>` ([Research
 * tools](../../../docs/guide/development.md#research-tools)): the originals' ROMs read for their research, never for
 * content the game ships: the tick runs against each program, the grades' pieces and the laps on their models solved. It reads ROMs as the road data tool does, whose readers it uses.
 */
import { runCommands } from '../road-data-commands.js';
import { WEC_LE_MANS_24_COMMANDS } from '../wec-le-mans-24/research/wec-le-mans-24-commands.js';
import { SCREEN_PIECES_COMMANDS } from './screen-pieces-commands.js';
import { MODEL_LAPS_COMMANDS } from './model-laps-commands.js';
import { HEIGHT_TICKS_COMMANDS } from './height-ticks-commands.js';
import { GOAL_TICKS_COMMANDS } from './goal-ticks-commands.js';
import { ROW_TICKS_COMMANDS } from './row-ticks-commands.js';

await runCommands({
  ...WEC_LE_MANS_24_COMMANDS,
  ...SCREEN_PIECES_COMMANDS,
  ...MODEL_LAPS_COMMANDS,
  ...HEIGHT_TICKS_COMMANDS,
  ...GOAL_TICKS_COMMANDS,
  ...ROW_TICKS_COMMANDS,
});
