/**
 * CISCO HEAT's skies ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-skies)): the JALECO board's
 * (`jaleco/ms1-skies`), read where its programs hold them, each plane turning at one rate (K, 2026-11-12).
 */
import { instruction, long, sword } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { boardScenes, type BoardSkies, type Plane } from '../jaleco/ms1-skies.js';

/** The stages. */
export const STAGES = 5;

/**
 * The radius its planes turn by at one rate, positions: 7,000 (113 m), its roads' sharpest common curves', a twelfth of
 * all its stages' curves' length on either road, at which its back plane's pictures are laid about 1.4 times narrower
 * than the original draws them (K, 2026-11-12).
 */
export const TURN_RADIUS = 7_000;

/**
 * The pixels each plane turns a turn, [back, front]: its program slides a plane only through a curve, by a rate of the
 * car's speed toward a limit of it (M 0xA454: its table from the `lea` at 0xA486, 8 bytes an index, the limit at +4, a
 * 16.16 number of pixels a frame; the index twice the speed's whole units, at most the `cmpi.w` at 0xA474's), each frame
 * the front by the limit's whole pixels and the back by half of them (M 0xA39C; 0xA7B4, its `asr.w #1` at 0xA7BA): 15
 * and 7 one way and 16 and 8 the other at the top speed (the `move.l` at M 0x31B8, 160 units), each plane taken at their
 * mean. A plane turns as many pixels a radian as it slides while the car turns one through a curve of `TURN_RADIUS`
 * at the top speed: its pixels a frame × the radius ÷ the speed.
 */
export function planeTurns(main: Uint8Array): readonly [number, number] {
  const [disp] = instruction(main, 0xa486, [0x43fa, null], "the planes' slide (lea pc)");
  const table = 0xa488 + ((disp << 16) >> 16);
  const [last] = instruction(main, 0xa474, [0x0c41, null], "the slide's last index (cmpi.w)");
  const [high, low] = instruction(main, 0x31b8, [0x243c, null, null], 'the top speed (move.l)');
  instruction(main, 0xa7ba, [0xe240], "the back's half (asr.w #1)");
  const top = (high * 0x10000 + low) / 0x10000;
  const limit = long(main, table + 8 * Math.min(Math.floor(2 * top), last) + 4) / 0x10000;
  const [ahead, back] = [Math.floor(limit), Math.floor(-limit)];
  const pixels = [(Math.floor(ahead / 2) - Math.floor(back / 2)) / 2, (ahead - back) / 2] as const;
  return [0, 1].map((plane) => (2 * Math.PI * pixels[plane]! * TURN_RADIUS) / top) as unknown as readonly [
    number,
    number,
  ];
}

/**
 * Where CISCO HEAT's programs read its skies: plane 0's scenes from M 0xA600 (their records' size at 0xA62E), plane 1's
 * from 0xA1A6 (0xA230); the planes' tile words at 0xA0000 and 0xA8000; each plane's turn (`planeTurns`); the sky's rows
 * from the second road CPU's table (R2 0x1B80, the first's the same).
 */
export const ciscoHeatSkies = (main: Uint8Array): BoardSkies =>
  Object.freeze({
    scenes: Object.freeze([0xa600, 0xa1a6] as const),
    sizes: Object.freeze([0xa62e, 0xa230] as const),
    planeRam: Object.freeze([0xa0000, 0xa8000] as const),
    turn: planeTurns(main),
    rows: 0x1b80,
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
