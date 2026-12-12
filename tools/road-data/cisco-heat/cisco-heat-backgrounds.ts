/**
 * CISCO HEAT's skies ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-skies)): the JALECO board's
 * (`jaleco/ms1-skies`), read where its programs hold them.
 */
import { instruction, long, sword } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { boardScenes, type BoardSkies, type Plane } from '../jaleco/ms1-skies.js';

/** The stages. */
export const STAGES = 5;

/**
 * Where CISCO HEAT's programs read its skies: plane 0's scenes from M 0xA600 (their records' size at 0xA62E), plane 1's
 * from 0xA1A6 (0xA230); the planes' tile words at 0xA0000 and 0xA8000, a tile's palette entry five bits (MAME's
 * description); the sky's rows from the second road CPU's table (R2 0x1B80, the first's the same).
 */
export const ciscoHeatSkies = (): BoardSkies =>
  Object.freeze({
    scenes: Object.freeze([0xa600, 0xa1a6] as const),
    sizes: Object.freeze([0xa62e, 0xa230] as const),
    planeRam: Object.freeze([0xa0000, 0xa8000] as const),
    rows: 0x1b80,
    entryBits: 5,
  });

/** A step of a scene's: from road position `start`, the rows its plane moves by the next step's start, at `rate`. */
export interface SceneStep {
  readonly start: number;
  readonly rows: number;
  readonly rate: number;
}

/** A scene's record's pointer to its steps (+1A), 8 bytes a step, as each plane's program loads it (`$28(a6)`). */
const STEPS_AT = 0x1a;
const STEP_BYTES = 8;
const MOST_STEPS = 256;
/** Where each plane's program loads its scene's steps and steps them on: plane 0's, plane 1's. */
const STEPPING = Object.freeze([
  { load: 0xa650, step: 0xa804 },
  { load: 0xa252, step: 0xa3f8 },
] as const);

/**
 * Plane `plane`'s scenes' steps in stage `stage`, a list a scene (M 0xA3F8 plane 1's, M 0xA804 plane 0's): as a scene
 * loads, its record's +1A is its steps (M 0xA252, 0xA650: `move.l $1a(a5), $28(a6)`), each its start (+0), its rows
 * (+4) and its rate (+6); each frame the program takes the next step where the road position (`$f0410`) reaches its
 * start, adding the step left's rows to its plane's offset, and moves the plane by the rate times the position past
 * the step's start. The steps read are a scene's first and each one after whose start lies before the next scene's or
 * `end`; a scene starting at or past `end` reads none.
 */
export function sceneSteps(main: Uint8Array, board: BoardSkies, plane: Plane, stage: number, end: number) {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const { load, step } = STEPPING[plane];
  instruction(main, load, [0x2d6d, STEPS_AT, 0x0028], "a scene's steps (move.l $1a(a5), $28(a6))");
  instruction(main, step, [0x206e, 0x0028, 0x2639, 0x000f, 0x0410, 0xb6a8, 0x0008], "the next step's start (cmp.l)");
  const [disp] = instruction(main, board.scenes[plane], [0x41fa, null], "a plane's scenes (lea pc)");
  const [size] = instruction(main, board.sizes[plane], [0x06ae, 0x0000, null, 0x0006], "a scene's size (addi.l)");
  const first = long(main, board.scenes[plane] + 2 + ((disp << 16) >> 16) + 4 * stage);
  const scenes = boardScenes(main, board, plane, stage);
  return scenes.map((scene, i): readonly SceneStep[] => {
    const until = Math.min(scenes[i + 1]?.start ?? Infinity, end);
    if (scene.start >= end) return [];
    const steps: SceneStep[] = [];
    for (let at = long(main, first + i * size + STEPS_AT); ; at += STEP_BYTES) {
      const start = long(main, at);
      if (steps.length && start >= until) return steps;
      if (steps.length === MOST_STEPS) throw romDiffers(`A scene's steps at 0x${at.toString(16)} do not end`);
      steps.push({ start, rows: sword(main, at + 4), rate: sword(main, at + 6) });
    }
  });
}

/** A plane's move to a level of its scene's: from road position `at`, over `length` positions, `rows` from its offset. */
export interface PlaneMove {
  readonly at: number;
  readonly length: number;
  readonly rows: number;
}

/** A plane's rise at `rate` over `past` positions of a run of a step's, to the nearest row. */
const rise = (rate: number, past: number) => Math.sign(rate) * Math.round((Math.abs(rate) * past) / 65536);

/**
 * Plane `plane`'s moves in stage `stage` to its end `end`, a list a scene, and whether each of its steps is laid
 * (`sceneSteps`). Each frame the program moves the plane by a step's rate times the low word of the position past its
 * start over 65,536 rows (M 0xA42A, 0xA434, M 0xA836, 0xA840: `mulu.w`, `swap`; a negative rate's negated either
 * side), so that it rises along each 65,536 positions of the step and falls back at the next; where the next step
 * begins it adds the step's rows to the plane's offset (M 0xA40E, 0xA81A). Its moves are the original's levels: a rise
 * over each run of 65,536 positions within the scene and the stage, a fall back or a step's rows at once. Every step
 * read is laid.
 */
export function planeMoves(main: Uint8Array, board: BoardSkies, plane: Plane, stage: number, end: number) {
  const scenes = boardScenes(main, board, plane, stage);
  for (const at of [0xa42a, 0xa434, 0xa836, 0xa840]) instruction(main, at, [0xc0c3, 0x4840], 'a rate times a low word');
  return sceneSteps(main, board, plane, stage, end).map((steps, i) => {
    const scene = scenes[i]!;
    const until = Math.min(scenes[i + 1]?.start ?? Infinity, end);
    const moves: PlaneMove[] = [];
    let [base, level] = [0, 0];
    const reach = (at: number, length: number, rows: number) => {
      if (rows === level) return;
      moves.push({ at, length, rows });
      level = rows;
    };
    for (const [k, step] of steps.entries()) {
      const next = steps[k + 1]?.start ?? until;
      const from = Math.max(step.start, scene.start);
      for (let run = step.start + Math.floor((from - step.start) / 65536) * 65536; run < next; run += 65536) {
        const [a, b] = [Math.max(run, from), Math.min(run + 65536, next)];
        if (b <= a) continue;
        reach(a, 0, base + rise(step.rate, a - run));
        reach(a, b - a, base + rise(step.rate, b - run));
      }
      if (k + 1 < steps.length) {
        base += step.rows;
        reach(next, 0, base);
      }
    }
    return { moves, laid: steps.map(() => true) };
  });
}
