/**
 * The laps on their models solved from the ROM zips ([Original road
 * data](../../docs/original-road-data.md#a-lap-on-its-model), The answers kept): `model-laps` solves every course with
 * a model and writes `model-laps.json` once all are solved; with `--check` it writes nothing and compares what it solves,
 * every course or the one `--course` names, with the file, which must hold exactly these courses' laps. Each course takes
 * one to 13 minutes.
 */
import { readFile } from 'node:fs/promises';
import { requireInput } from '../authoring/authoring-error.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { atomicWrite } from '../node/authoring-io.js';
import { command, readSource, zipOptions, type RoadDataCommands } from '../road-data/road-data-commands.js';
import { admitLaps, lapDigest, type KeptLap } from '../road-data/shared/model-lap.js';
import { solveLap } from './shared/model-lap-solve.js';
import { assemblePolePositionII, POLE_POSITION_II_ROMS } from '../road-data/pole-position-ii/pole-position-ii-rom.js';
import { polePositionIIModelLaps } from '../road-data/pole-position-ii/pole-position-ii-course.js';
import { assembleFinalLap2, FINAL_LAP_2_ROMS } from '../road-data/final-lap-2/final-lap-2-rom.js';
import { finalLap2ModelLaps } from '../road-data/final-lap-2/final-lap-2-course.js';
import { CONTINENTAL_CIRCUS_ROMS } from '../road-data/continental-circus/continental-circus-rom.js';
import { continentalCircusModelLaps } from '../road-data/continental-circus/continental-circus-course.js';

const FILE = 'tools/road-data/shared/model-laps.json';

const ABOUT =
  'The laps on their models (Original road data, A lap on its model), solved from the ROM zips by ' +
  '`npm run research -- model-laps`. Each is a course with a model: its model, the SHA-256 of what it was solved from ' +
  "(its curve table, its model, its road width, its lanes' least radius and the procedure's numbers, the distance's " +
  'unit of 60 m among them), its turn scale, ' +
  'where its start lies on its model ' +
  "(metres from the model's start line) and its runs' factors in doublings, its runs read round its table from the " +
  'first that its start does not part.';

const lapsText = (laps: readonly KeptLap[]) => formatSavedJson({ about: ABOUT, laps });

/** The laps kept in the file's `text`, by course: exactly those of `courses`, in their order, as they are written. */
export function keptLaps(text: string, courses: readonly string[]): ReadonlyMap<string, KeptLap> {
  const laps = admitLaps(JSON.parse(text));
  const kept = [...laps.keys()];
  requireInput(
    kept.join() === courses.join(),
    `/${FILE}/laps`,
    `It keeps the laps of ${kept.join(', ')}; the courses with a model are ${courses.join(', ')}`,
  );
  requireInput(text === lapsText([...laps.values()]), `/${FILE}`, 'It is not as its laps are written');
  return laps;
}

export const MODEL_LAPS_COMMANDS: RoadDataCommands = Object.freeze({
  'model-laps': command(
    {
      '--check': 'flag',
      '--course': 'value',
      ...zipOptions(POLE_POSITION_II_ROMS, FINAL_LAP_2_ROMS, CONTINENTAL_CIRCUS_ROMS),
    },
    async function* (options) {
      const check = options.has('--check');
      const only = options.get('--course');
      requireInput(check || !only, '/--course', 'One course is solved to check it alone: the file is written whole');
      const laps = [
        ...polePositionIIModelLaps(assemblePolePositionII((await readSource(POLE_POSITION_II_ROMS, options)).set)),
        ...finalLap2ModelLaps(assembleFinalLap2((await readSource(FINAL_LAP_2_ROMS, options)).set)),
        ...continentalCircusModelLaps((await readSource(CONTINENTAL_CIRCUS_ROMS, options)).set),
      ];
      requireInput(!only || laps.some((l) => l.course === only), '/--course', `No course with a model is ${only}`);
      const courses = laps.map(({ course }) => course);
      const kept = check ? keptLaps(await readFile(FILE, 'utf8'), courses) : null;
      const differ: string[] = [];
      const solved: KeptLap[] = [];
      for (const { course, inputs } of only ? laps.filter((lap) => lap.course === only) : laps) {
        const started = performance.now();
        const { best, starts } = solveLap(inputs);
        const seconds = Math.round((performance.now() - started) / 1000);
        requireInput(best, `/${course}`, `${course}'s lap meets its rule from none of the procedure's starts`);
        const lap: KeptLap = { course, model: inputs.model.id, inputs: lapDigest(inputs), ...best.answer };
        if (kept && JSON.stringify(lap) !== JSON.stringify(kept.get(course))) differ.push(course);
        solved.push(lap);
        yield {
          ok: true,
          course,
          seconds,
          turnScale: lap.turnScale,
          start: lap.start,
          sum: best.measure.sum,
          starts: starts.map(({ measure, solved, rounds, steps, fit }) => ({
            sum: measure.sum,
            meets: measure.meets,
            solved,
            rounds,
            steps,
            fitSteps: fit.steps,
          })),
        };
      }
      if (check) requireInput(differ.length === 0, `/${FILE}`, `${differ.join(', ')} differ from the laps kept`);
      else await atomicWrite(FILE, lapsText(solved));
      yield { ok: true, checked: check, solved: solved.length, differ };
    },
    [POLE_POSITION_II_ROMS, FINAL_LAP_2_ROMS, CONTINENTAL_CIRCUS_ROMS],
  ),
});
