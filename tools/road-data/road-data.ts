/**
 * The road data tool: `npm run road-data -- <command>` ([Development](../../docs/development.md#road-data-commands)):
 * the originals raised again from their ROMs, each conversion's command, every one's and its read account, and OUTRUN's
 * local originals. The research on the ROMs is the research tool's (`npm run research`).
 */
import { runCommands } from './road-data-commands.js';
import { ORIGINALS_COMMANDS } from './originals-commands.js';
import { OUTRUN_SOUNDS_COMMANDS } from './outrun/outrun-sounds-commands.js';

await runCommands({ ...ORIGINALS_COMMANDS, ...OUTRUN_SOUNDS_COMMANDS });
