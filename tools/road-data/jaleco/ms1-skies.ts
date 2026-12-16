/**
 * The skies of JALECO's driving board ([Original road data](../../../docs/original-road-data.md#sky-baking), [CISCO
 * HEAT road data](../../../docs/cisco-heat-road-data.md#its-skies)): its two tile planes over its road layer's sky
 * rows, each plane's scenes along the road a picture of columns of 16 × 16 tiles its program streams as it turns,
 * colored by the scene's palette; the back plane (plane 0) facing the sky; the sky's rows above the horizon the road
 * layer's, a color each. Each original's program holds its tables at its own addresses, and each table is found by the
 * instruction that reads it ([`BoardSkies`]).
 */
import { instruction, long, sword, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import type { SkyBand, SkyBands } from '../shared/sky-baking.js';
import {
  bandTurn,
  pictureShown,
  sectionYawOrigin,
  SKY_WIDTH,
  skyYawOrigin,
  TRANSPARENT,
  type SkyBandsReport,
} from '../shared/sky-baking.js';
import { joinedChanges } from '../shared/color-stretches.js';
import { micrometre } from '../shared/section-writing.js';
import type { CoursePath } from '../shared/course-path.js';
import { CLEAR_PEN, TILE, tileOf, tilePen } from './ms1-tiles.js';
import { paletteEntry } from './palette.js';

/** The back plane (0) and the front plane (1), in the order the board draws them. */
export type Plane = 0 | 1;
/** A plane's column of tile words: 16 tiles (MAME's description). */
const COLUMN_TILES = 16;

/** Where an original's program reads its skies, each plane's as [plane 0, plane 1]. */
export interface BoardSkies {
  /** The main program's `lea` of each plane's scenes table, a pointer a stage. */
  readonly scenes: readonly [number, number];
  /** The main program's `addi.l` of each plane's scene record's size. */
  readonly sizes: readonly [number, number];
  /** Each plane's tile words' RAM, as the main program addresses it. */
  readonly planeRam: readonly [number, number];
  /** The road CPU program's `lea` of the sky's rows. */
  readonly rows: number;
  /** The bits of a plane's tile word its palette entry takes, its top bits (`tileOf`). */
  readonly entryBits: number;
  /** The main program's `move.l $1a(a5), $28(a6)` loading each plane's scene's steps, and its `cmp.l` of the next. */
  readonly steps: readonly [number, number];
  readonly nextStep: readonly [number, number];
  /** The road position's address, which a step's start is compared with. */
  readonly position: number;
}

/**
 * The picture's pixel at the screen's middle column as a scene is loaded: its first columns written from the plane's
 * first, its horizontal scroll 8, the screen 256 pixels wide: 8 + 128. Every plane faces it where it is loaded.
 */
export const SKY_MIDDLE = 8 + 128;
/**
 * The screen's first row below the horizon less a scene's row offset: a plane's pixel row Y shows at screen row
 * Y − (y + h), the road's h rows above its last line (239) at the horizon, so a scene's bottom pixel row lies
 * Y + 1 − y − 240 rows below its first row below the horizon, whatever h.
 */
const BELOW = 240;

/** A plane's scene: from road position `start`, its picture's tile columns, their place in the plane and its palette. */
export interface BoardScene {
  readonly plane: Plane;
  readonly start: number;
  /** Its columns' tile words from `from` to `to` (M), `stride` bytes a column, `rows` tile words each. */
  readonly from: number;
  readonly to: number;
  readonly stride: number;
  readonly rows: number;
  /** The plane's tile row its first word goes to, and its row offset (the plane's scroll less the road's horizon). */
  readonly top: number;
  readonly y: number;
  /** Its palette words (M) and their entries, loaded to the plane's first. */
  readonly palette: number;
  readonly entries: number;
}

/** A plane's scenes table and its records' size, as its program reads them. */
function sceneTable(main: Uint8Array, board: BoardSkies, plane: Plane) {
  const [lea, step] = [board.scenes[plane], board.sizes[plane]];
  const [disp] = instruction(main, lea, [0x41fa, null], "a plane's scenes (lea pc)");
  const [size] = instruction(main, step, [0x06ae, 0x0000, null, 0x0006], "a scene's record's size (addi.l)");
  return { at: lea + 2 + ((disp << 16) >> 16), size };
}

/**
 * Plane `plane`'s scenes in stage `stage`, in their order, each from its start to the next's: a record's start (+0), its
 * columns (+4 to +16, +A bytes a column, +C + 1 tile words), where they go (+E) and its row offset (+8), its palette (+20)
 * and its entries (+24), the table ending at a start no later than the one before.
 */
export function boardScenes(main: Uint8Array, board: BoardSkies, plane: Plane, stage: number): BoardScene[] {
  const { at, size } = sceneTable(main, board, plane);
  const first = long(main, at + 4 * stage);
  const out: BoardScene[] = [];
  for (let r = first; ; r += size) {
    const start = long(main, r);
    if (start === 0xffffffff || (out.length > 0 && start <= out.at(-1)!.start)) break;
    const dest = long(main, r + 0xe) - board.planeRam[plane];
    out.push({
      plane,
      start,
      from: long(main, r + 4),
      to: long(main, r + 0x16),
      stride: word(main, r + 0xa),
      rows: word(main, r + 0xc) + 1,
      top: (dest / 2) % COLUMN_TILES,
      y: sword(main, r + 8),
      palette: long(main, r + 0x20),
      entries: word(main, r + 0x24),
    });
  }
  return out;
}

/** A step of a scene's plane: from road position `start`, the rows its plane moves by the next step's start, at `rate`. */
export interface SceneStep {
  readonly start: number;
  readonly rows: number;
  readonly rate: number;
}

/** A scene's record's pointer to its steps (+1A), 8 bytes a step, as each plane's program loads it (`$28(a6)`). */
const STEPS_AT = 0x1a;
const STEP_BYTES = 8;
const MOST_STEPS = 256;

/**
 * Plane `plane`'s scenes' steps in stage `stage`, a list a scene: as a scene loads, its record's +1A is its steps
 * (`move.l $1a(a5), $28(a6)`), each its start (+0), its rows (+4) and its rate (+6); each frame the program takes the
 * next step where the road position reaches its start (`cmp.l`), adding the step left's rows to its plane's offset,
 * and moves the plane by the rate times the low word of the position past the step's start over 65,536 rows. The steps
 * read are a scene's first and each one after whose start lies before the next scene's or `end`; a scene starting at or
 * past `end` reads none.
 */
export function sceneSteps(main: Uint8Array, board: BoardSkies, plane: Plane, stage: number, end: number) {
  const [high, low] = [Math.floor(board.position / 0x10000), board.position % 0x10000];
  instruction(main, board.steps[plane], [0x2d6d, STEPS_AT, 0x0028], "a scene's steps (move.l $1a(a5), $28(a6))");
  instruction(
    main,
    board.nextStep[plane],
    [0x206e, 0x0028, 0x2639, high, low, 0xb6a8, 0x0008],
    'the next step (cmp.l)',
  );
  const { at, size } = sceneTable(main, board, plane);
  const first = long(main, at + 4 * stage);
  const scenes = boardScenes(main, board, plane, stage);
  return scenes.map((scene, i): readonly SceneStep[] => {
    const until = Math.min(scenes[i + 1]?.start ?? Infinity, end);
    if (scene.start >= end) return [];
    const steps: SceneStep[] = [];
    for (let s = long(main, first + i * size + STEPS_AT); ; s += STEP_BYTES) {
      const start = long(main, s);
      if (steps.length && start >= until) return steps;
      if (steps.length === MOST_STEPS) throw romDiffers(`A scene's steps at 0x${s.toString(16)} do not end`);
      steps.push({ start, rows: sword(main, s + 4), rate: sword(main, s + 6) });
    }
  });
}

/** The positions over which a step's rise goes on before it falls back: the low word of the position past its start. */
const RISE_WORD = 0x10000;

/**
 * A level a plane rests at: its scene (its index), its rows from its scene's own offset, from road position `from` to
 * `to`, reached by a move from `move` (`from` where it is reached at once).
 */
export interface PlaneRest {
  readonly scene: number;
  readonly rows: number;
  readonly move: number;
  readonly from: number;
  readonly to: number;
}

/**
 * Plane `plane`'s levels in stage `stage` to its end `end`, each where the plane rests (K's rule, 2026-12-16: a sky for
 * each level a plane rests at). A step whose rate carries the plane toward the level the next takes (the rate's sign
 * its rows'), never falling back (its length within the low word's 65,536 positions), moves it there: the plane rests at
 * no level within it, and the level it reaches is reached by a move from its start. Any other step, one of rate 0 or
 * one whose motion falls back or turns away, holds the plane where it began, a rest; the rows it adds come at once where
 * the next begins; the level its scene loads it at is held until its first step begins. A rest is a level the plane
 * holds over a length of road (one cut by the stage's end too, if it has length there); a level held over no length is
 * passed through. A scene that rests nowhere has one level, the one it ends at, shown from its start, so that its
 * picture changes where the original's does. Rests at one level of one scene in a row are one.
 */
export function planeRests(main: Uint8Array, board: BoardSkies, plane: Plane, stage: number, end: number) {
  const scenes = boardScenes(main, board, plane, stage);
  const rests: PlaneRest[] = [];
  let move: number | null = null;
  const rest = (scene: number, rows: number, from: number, to: number) => {
    const last = rests.at(-1);
    if (last && move === null && last.scene === scene && last.rows === rows) rests[rests.length - 1] = { ...last, to };
    else rests.push({ scene, rows, move: move ?? from, from, to });
    move = null;
  };
  for (const [i, steps] of sceneSteps(main, board, plane, stage, end).entries()) {
    const start = scenes[i]!.start;
    const until = Math.min(scenes[i + 1]?.start ?? Infinity, end);
    // The level its scene loads it at, held until its first step begins.
    if (steps.length && steps[0]!.start > start) rest(i, 0, start, Math.min(steps[0]!.start, until));
    let base = 0;
    for (const [k, step] of steps.entries()) {
      const next = steps[k + 1]?.start ?? until;
      const [from, to] = [Math.max(step.start, start), Math.min(next, until)];
      const moves = step.rate !== 0 && Math.sign(step.rate) === Math.sign(step.rows) && next - step.start <= RISE_WORD;
      if (moves) move ??= from;
      else if (to > from) rest(i, base, from, to);
      base += step.rows;
    }
    // A scene that rests nowhere shows the level it ends at from its start, its picture where the original changes it.
    if (steps.length && !rests.some((r) => r.scene === i)) {
      move = null;
      rest(i, base, start, until);
    }
  }
  return rests;
}

/** A record's columns where its scene clears its plane, each column tile 0 (CISCO HEAT's M 0xA2E6). */
const NO_COLUMNS = 0xffffffff;

/** A scene's picture's width, pixels: its tile columns'; none where its columns are 0xFFFFFFFF. */
export function sceneWidth(scene: BoardScene): number | null {
  if (scene.from === NO_COLUMNS) return null;
  const columns = (scene.to - scene.from) / scene.stride + 1;
  if (!Number.isInteger(columns)) throw romDiffers(`A scene's columns at 0x${scene.from.toString(16)} are not whole`);
  return columns * TILE;
}

/**
 * A scene's picture as the sky lays it, none where its columns are 0xFFFFFFFF: its tile columns side by side, its rows
 * from the plane's first, the tiles' pens in their palette entries' RGB555 (`TRANSPARENT` at pen 15 and above its first
 * row), its bottom row's place below the horizon, and `SKY_MIDDLE` at the middle.
 */
export function scenePicture(
  main: Uint8Array,
  board: BoardSkies,
  tiles: Uint8Array,
  scene: BoardScene,
): SkyBand | null {
  const width = sceneWidth(scene);
  if (width === null) return null;
  const columns = width / TILE;
  const height = (scene.top + scene.rows) * TILE;
  const pixels = new Int32Array(width * height).fill(TRANSPARENT);
  const palettes = Array.from({ length: scene.entries }, (_, e) => paletteEntry(main, scene.palette, e));
  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < scene.rows; r++) {
      const { tile, entry } = tileOf(word(main, scene.from + c * scene.stride + 2 * r), board.entryBits);
      const colors = palettes[entry];
      if (!colors)
        throw romDiffers(`A scene's tile at 0x${scene.from.toString(16)} takes entry ${entry} it loads none of`);
      for (let y = 0; y < TILE; y++)
        for (let x = 0; x < TILE; x++) {
          const pen = tilePen(tiles, tile, x, y);
          if (pen !== CLEAR_PEN) pixels[((scene.top + r) * TILE + y) * width + c * TILE + x] = colors[pen]!;
        }
    }
  }
  return { width, pixels, bottom: height - scene.y - BELOW, middle: SKY_MIDDLE };
}

/** The road layer's rows above the horizon, from a road CPU's table of them: a line, scroll, entry. */
const SKY_ROWS = 224;
const LINE_BANDS = 4;
const BAND = 256;

/**
 * The sky's ramp in a road layer's palette `palette` (its entries' pens, RGB555, as a stage loads them): each row up
 * from the horizon the road layer's color there, its line (0 to 3) four bands of 256 pixels, each one pen of its entry
 * (the line's bands its pens 4 × line to 4 × line + 3), its scroll choosing the band.
 */
export function skyRamp(
  road: Uint8Array,
  board: BoardSkies,
  palette: readonly (readonly number[])[],
): SkyBands['ramp'] {
  const [high, low] = instruction(road, board.rows, [0x43f9, null, null], "the sky's rows (lea)");
  const at = high * 0x10000 + low;
  const rows = Array.from({ length: SKY_ROWS }, (_, k) => {
    const [line, scroll, entry] = [word(road, at + 6 * k), word(road, at + 6 * k + 2), word(road, at + 6 * k + 4)];
    if (line >= LINE_BANDS || scroll % BAND !== 0) throw romDiffers(`The sky's row ${k} draws no single color`);
    const color = palette[entry & 0x3f]?.[LINE_BANDS * line + scroll / BAND];
    if (color === undefined) throw romDiffers(`The sky's row ${k} takes a pen its palette lacks`);
    return color;
  });
  return { rows };
}

/**
 * The sky of the back plane's scene `back` and the front plane's `front` (either absent where its plane shows none, and
 * no band where it shows no picture), over the ramp in the road layer's palette `palette`: the back plane facing where
 * it shows one, else the front; both facing `SKY_MIDDLE`, as the program loads them.
 */
export function boardSky(
  main: Uint8Array,
  board: BoardSkies,
  tiles: readonly [Uint8Array, Uint8Array],
  road: Uint8Array,
  palette: readonly (readonly number[])[],
  back: BoardScene | undefined,
  front: BoardScene | undefined,
): SkyBands {
  const ramp = skyRamp(road, board, palette);
  const layers = [
    back && scenePicture(main, board, tiles[0], back),
    front && scenePicture(main, board, tiles[1], front),
  ].filter((band): band is SkyBand => !!band);
  return { layers, facing: 0, ramp };
}

/** The scene of the sky's facing band (`boardSky`): the back plane's where it shows a picture, else the front's. */
export const facingScene = (back: BoardScene | undefined, front: BoardScene | undefined): BoardScene | undefined =>
  [back, front].find((scene) => scene && sceneWidth(scene) !== null);

/**
 * The yaw origin of the sky of the back plane's scene `back` and the front plane's `front` (`boardSky`) where its facing
 * band's picture is shown (`pictureShown`), turning its pixels a turn (`bandTurn`): the facing band shows `SKY_MIDDLE`
 * at the screen's middle, as the program loads it.
 */
export function boardSkyOrigin(back: BoardScene | undefined, front: BoardScene | undefined): number {
  const facing = facingScene(back, front);
  const turn = facing ? bandTurn(sceneWidth(facing)!) : SKY_WIDTH;
  return skyYawOrigin(SKY_MIDDLE, turn);
}

/** What a stage's skies are laid from (`boardSkies`): its original's tables and pictures, and its sky's change. */
export interface BoardStageSkies {
  readonly main: Uint8Array;
  readonly board: BoardSkies;
  readonly tiles: readonly [Uint8Array, Uint8Array];
  /** The road CPU's program holding the sky's rows (`skyRamp`). */
  readonly road: Uint8Array;
  readonly stage: number;
  readonly end: number;
  /** Its skies' names' start, `<original>-sky`. */
  readonly name: string;
  /** The road layer's palette at its ramp's first set and at its last. */
  readonly palettes: readonly [readonly (readonly number[])[], readonly (readonly number[])[]];
  /** Its last set's number, in its skies' names. */
  readonly lastSet: number;
  /** Where its ramp changes to its last set and over how many metres; none where it does not. */
  readonly change: { readonly at: number; readonly metres: number } | null;
  /** Its pixels' width over their height. */
  readonly aspect: number;
}

/**
 * A stage's skies, the JALECO board's ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-skies)): each
 * plane's scene at each level it rests at (`planeRests`; K, 2026-12-16), named by its scene, its level and its ramp's
 * set, with the ramp's first set and its last from where it changes; each change from where the original begins it
 * over its length, those that overlap joined (`joinedChanges`). Laid by its course's stations and path: its knots, each
 * laid into `bands` and named into `names`, and each Section's yaw origin, a sky facing where its facing band's picture
 * is shown (`facingScene`, `pictureShown`, `boardSkyOrigin`).
 */
export function boardSkies(stage: BoardStageSkies) {
  const { main, board, end, change } = stage;
  const planes = [0, 1] as const;
  const scenes = planes.map((plane) => boardScenes(main, board, plane, stage.stage));
  const rests = planes.map((plane) => planeRests(main, board, plane, stage.stage, end));
  const changeAt = change && change.at < end ? change.at : Infinity;
  // Each plane's scene and its level where a change begins at `p`, as the change leaves it.
  const planeAt = (plane: Plane, p: number) => {
    const rest = rests[plane]!.filter((r) => r.move <= p).at(-1);
    if (!rest) return undefined;
    const scene = scenes[plane]![rest.scene]!;
    return {
      index: rest.scene,
      rows: rest.rows,
      scene: rest.rows === 0 ? scene : { ...scene, y: scene.y + rest.rows },
    };
  };
  const levelName = (rows: number) => (rows === 0 ? '' : rows > 0 ? `p${rows}` : `m${-rows}`);
  const skyName = (p: number) => {
    const [back, front] = [planeAt(0, p), planeAt(1, p)];
    const set = p >= changeAt ? stage.lastSet : 0;
    const part = (plane: typeof back) => (plane ? `${plane.index}${levelName(plane.rows)}` : 'none');
    return { image: `${stage.name}-${stage.stage}-${part(back)}-${part(front)}-${set}`, back, front, set };
  };
  // Its changes, positions: each rest from the start of the move that reaches it, the ramp's change over its metres.
  const changes = [
    ...rests.flat().map((r) => ({ at: r.move, length: r.from - r.move, metres: 0 })),
    ...(changeAt < end ? [{ at: changeAt, length: 0, metres: change!.metres }] : []),
  ]
    .filter((c) => c.at > 0 && c.at < end)
    .sort((a, b) => a.at - b.at || a.length - b.length);
  return (
    { station, path }: { station(p: number): number; readonly path: CoursePath },
    bands: SkyBandsReport,
    names: Set<string>,
  ) => {
    // Each change's start and its stretch, metres: its positions' along the course, or its ramp's.
    const shown = changes
      .map((c) => ({ at: station(c.at), length: c.metres + station(c.at + c.length) - station(c.at), p: c.at }))
      .map((c) => ({ ...c, sky: skyName(c.p) }))
      .filter((c, k, all) => c.sky.image !== (k ? all[k - 1]!.sky : skyName(0)).image);
    const joined = joinedChanges(
      [skyName(0), ...shown.map((c) => c.sky)],
      shown.map(({ at, length }) => ({ at, length })),
    );
    // Each knot facing where its facing band's picture, that plane's scene, is shown: the other plane's scene, a
    // level, a set or a change of the ramp faces it no more.
    const knots = pictureShown(
      [
        { s: 0, transition: 0, ...joined.colors[0]! },
        ...joined.changes.map((c, k) => ({ s: c.at, transition: c.length, ...joined.colors[k + 1]! })),
      ].filter((k, i, all) => i === 0 || k.image !== all[i - 1]!.image),
      (k) => {
        const facing = facingScene(k.back?.scene, k.front?.scene);
        return facing ? `${facing.plane} ${facing.start}` : 'none';
      },
    );
    for (const k of knots) {
      names.add(k.image);
      const palette = stage.palettes[k.set === 0 ? 0 : 1];
      bands.lay(
        k.image,
        () => boardSky(main, board, stage.tiles, stage.road, palette, k.back?.scene, k.front?.scene),
        stage.aspect,
      );
    }
    // Each sky's yaw: its facing band faces its middle column where its picture is shown (`boardSkyOrigin`), turned
    // as the road turns from there (Sky baking's rule 4).
    const yawOf = (k: { readonly s: number }, s: number) => {
      const knot = k as (typeof knots)[number];
      const origin = boardSkyOrigin(knot.back?.scene, knot.front?.scene);
      const turn = ((path.pose(s).heading - path.pose(knot.shown).heading) * 180) / Math.PI;
      return micrometre(sectionYawOrigin(origin, turn));
    };
    return { knots, yawOf };
  };
}
