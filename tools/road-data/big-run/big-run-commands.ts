/**
 * BIG RUN's road data commands ([Development](../../../docs/development.md#road-data-commands)), not registered among the
 * originals ([BIG RUN road data](../../../docs/big-run-road-data.md)): each prints one JSON result, or its diagnostics
 * and exits 1. `research-big-run-faces` raises its six courses under `reference-media/big-run/raised/`, which Git
 * ignores, and prints its pictures between the roads ([research notes](../../../docs/research/big-run.md#its-objects)).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { command, readSource, zipOptions, type RoadDataCommands } from '../road-data-commands.js';
import { round1 } from '../shared/conversion.js';
import { bigRunCourses } from './big-run-course.js';
import { bigRunObjects } from './big-run-objects.js';
import { BIG_RUN_ROMS, assembleBigRunMain } from './big-run-rom.js';
import { STAGES } from './big-run-backgrounds.js';

/** Where its courses are raised: beside its zips, never committed. */
const RAISED = 'reference-media/big-run/raised';

export const BIG_RUN_COMMANDS: RoadDataCommands = Object.freeze({
  'research-big-run-faces': command(
    zipOptions(BIG_RUN_ROMS),
    async function* (given) {
      const { zips, set } = await readSource(BIG_RUN_ROMS, given);
      const { outputs, report, faces } = bigRunCourses(set);
      for (const place of outputs.paths) {
        const file = path.join(RAISED, place);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, outputs.bytes(place));
      }
      // Its records of bit 14 and 15 by stage: faces, across from road 2, and those of its own rule.
      const main = assembleBigRunMain(set);
      const records = Array.from({ length: STAGES }, (_, stage) => {
        const objects = bigRunObjects(main, stage);
        const group = (keep: (o: (typeof objects)[number]) => boolean) => {
          const of = objects.filter(keep);
          return of.length
            ? {
                count: of.length,
                from: of[0]!.position,
                to: of.at(-1)!.position,
                descriptors: [...new Set(of.map((o) => o.descriptor))],
                laterals: [...new Set(of.map((o) => o.lateral))].sort((a, b) => a - b),
              }
            : null;
        };
        return {
          stage,
          faces: group((o) => o.face),
          acrossFromOtherRoad: group((o) => o.acrossFromOtherRoad),
          ownRule: group((o) => (o.flags & 0x8000) !== 0),
        };
      });
      yield {
        ok: true,
        zips,
        raised: RAISED,
        courses: report.courses.map((c) => ({ course: c.course, sections: c.sections, faces: c.faces })),
        account: report.account,
        records,
        faces: faces.map(({ name, faces: list }) => ({
          name,
          faces: list.map((f) => [f.position, round1(f.apart), round1(f.picture)]),
        })),
      };
    },
    [BIG_RUN_ROMS],
  ),
});
