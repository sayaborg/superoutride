/**
 * How a stage's background comes in column by column as ENDURO RACER's program draws its columns ([ENDURO RACER's
 * course](../../../docs/originals/enduro-racer/road-data.md#enduro-racers-course)): the layers' scrolls followed along
 * the positions, each column the scroll brings in the last stage's, an empty one or the new stage's, until every column
 * the screen shows is the new stage's.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { instruction, long } from '../cpu/program-words.js';
import { layerMiddles, SCREEN_COLUMNS } from '../sega-16/display.js';
import { LAYER_MIDDLE } from './enduro-racer-constants.js';
import { firstScrolls, LAYER_COLUMNS, readLayerTable } from './enduro-racer-backgrounds.js';
import type { EnduroRacerPrograms } from './enduro-racer-rom.js';

/** A heading word's turn (S 0x0A90: clockwise from ahead) and a column's scroll units, a layer pixel each. */
const TURN = 0x800;
const COLUMN = 64;
/** The scroll units around each layer: the front's 0x800 (its 32 columns), the back's 0x600 (its 24). */
const AROUND = { front: LAYER_COLUMNS.front * COLUMN, back: LAYER_COLUMNS.back * COLUMN } as const;

type Layer = 'front' | 'back';
type Shown = 'last' | 'empty' | 'new';

/**
 * One layer's way in: where its first empty column and its new stage's first come in, and where it first shows only
 * the new stage's columns.
 */
export interface LayerComing {
  /** Its column number at the stage's start, and its first column's direction (0 or 4, the program's d1). */
  readonly column: number;
  readonly direction: number | null;
  readonly empty: number | null;
  readonly new: number | null;
  readonly done: number | null;
}

/** A stage's way in: each layer's, and where both show only the new stage's columns (`null` past `until`). */
export interface ColumnsComing {
  readonly front: LayerComing;
  readonly back: LayerComing;
  readonly done: number | null;
}

/** The program's rule for the columns, read and checked from its instructions. */
interface ColumnRule {
  readonly empty: number;
  /** The column number at which each layer takes the new stage's table, by direction (0 and 4). */
  readonly front: { readonly 0: number; readonly 4: number };
  readonly back: { readonly 0: number; readonly 4: number };
  /** The back's columns that come in empty: from `from`, `count` of them. */
  readonly backEmpty: { readonly from: number; readonly count: number };
}

/**
 * The column routines' rule: while the stage's start's flag $3a is set, the front's new column is the empty column
 * 0xD3CA (`move.l #$D3CA, $4031C` at M 0xD2E2) and $3b is set (0xD2EC), until its column number $12 is 7 (direction 0)
 * or 0x1B (direction 4) (M 0xD2F2 to 0xD304), where it takes the new stage's table (0xD668); while $3b is set, the
 * back's new column numbered 5 to 0x14 (`subq.w #5`, `cmpi.w #$10` at M 0xD34E) is the empty column (0xD35C), until
 * its number $14 is 0xB (direction 0) or 0xE (direction 4) (M 0xD366 to 0xD378), where it takes the new stage's
 * table (0xD67C).
 */
function readColumnRule(mainInstructions: Uint8Array): ColumnRule {
  const read = (at: number, words: readonly (number | null)[], what: string) =>
    instruction(mainInstructions, at, words, what);
  const [hi, lo] = read(0xd2e2, [0x23fc, null, null, 0x0004, 0x031c], "the front's empty column");
  const [backHi, backLo] = read(0xd35c, [0x23fc, null, null, 0x0004, 0x0310], "the back's empty column");
  const empty = hi! * 0x10000 + lo!;
  if (backHi! * 0x10000 + backLo! !== empty) throw romDiffers("The back's empty column is not the front's");
  read(0xd2ec, [0x1b7c, 0xffff, 0x003b], "the back's flag from the front's");
  const pair = (first: number, what: string) => {
    const [up] = read(first, [0x343c, null], what);
    const [down] = read(first + 10, [0x343c, null], what);
    return { 0: up!, 4: down! };
  };
  read(0xd34e, [0x302d, 0x0014, 0x5b40], "the back's first empty column (`subq.w #5, d0`)");
  const [count] = read(0xd354, [0x0c40, null, 0x6400], "the back's empty columns");
  return {
    empty,
    front: pair(0xd2f2, "the front's column taking the new table"),
    back: pair(0xd366, "the back's column taking the new table"),
    backEmpty: { from: 5, count: count! },
  };
}

/**
 * The scrolls' following of the heading word: the front's takes the heading word's turn (`move.w $1261BC, d0` at
 * M 0xCF24), the back's three quarters of its opposite (`subi.w #$800`, `neg.w`, `andi.w #$7FF`, × 3 ÷ 4 at M 0xCF5E
 * to 0xCF6E); each takes a quarter of what is left a tick, which the positions alone do not give and is left out.
 */
function readScrollRule(mainInstructions: Uint8Array) {
  instruction(mainInstructions, 0xcf24, [0x3039, 0x0012, 0x61bc], "the front's scroll's heading");
  instruction(
    mainInstructions,
    0xcf5e,
    [0x0442, 0x0800, 0x4442, 0x0242, 0x07ff, 0x3202, 0xd242, 0xd242, 0xe441],
    "the back's scroll's heading",
  );
  return { front: 1, back: -3 / 4 };
}

const wrap = (x: number, n: number) => ((x % n) + n) % n;

/**
 * The camera's heading word at each position as the sub program reckons it (S 0x099E to 0x09A4, S 0x0A90 to 0x0AEC):
 * the sum of the path's four heading vectors {x right, y ahead} from the position, its turn clockwise from ahead,
 * 0x800 a turn, by its slope within each eighth of a turn (0x100 × x ÷ y, or 0x200 less 0x100 × y ÷ x, moved by the
 * quarters its signs put it in); unwrapped along the positions, as the scrolls follow its changes.
 */
export function headingWords(sub: Uint8Array, path: { readonly x: readonly number[]; readonly y: readonly number[] }) {
  instruction(sub, 0x099e, [0x3018, 0x3218, 0xd058, 0xd258], "the camera's first two heading vectors");
  instruction(sub, 0x0a9c, [0xd058, 0xd258, 0xd058, 0xd258], "the camera's next two heading vectors");
  instruction(sub, 0x0ab4, [0x383c, 0x0100, 0xc9c0, 0x89c1], 'the slope under an eighth of a turn');
  instruction(sub, 0x0abe, [0x383c, 0xff00, 0xc9c1, 0x89c0], 'the slope over an eighth of a turn');
  const word = (x: number, y: number) => {
    const steep = Math.abs(x) < Math.abs(y);
    let w = steep ? Math.trunc((0x100 * x) / y) : Math.trunc((-0x100 * y) / x);
    w += x > 0 || (x === 0 && y >= 0) ? 0x200 : 0x600;
    if (steep) w += x * y >= 0 ? -0x200 : 0x200;
    return w;
  };
  const words: number[] = [];
  for (let p = 0; p + 3 < path.x.length; p++) {
    const [x, y] = [0, 1, 2, 3].reduce(([sx, sy], k) => [sx + path.x[p + k]!, sy + path.y[p + k]!], [0, 0]);
    const w = word(x, y);
    const last = words.at(-1);
    words.push(last === undefined ? w : last + wrap(w - last + TURN / 2, TURN) - TURN / 2);
  }
  return words;
}

/**
 * How stage `stage`'s background comes in column by column from position `from` (its start), the heading word
 * `heading(p)` at each position p: both scrolls their first (`firstScrolls`) at position `base`, where the background
 * was last drawn whole, and following the heading's turn since (`readScrollRule`); each time a scroll's column (its
 * units ÷ 64) changes, the column it brings in, in the program's order (`readColumnRule`), is the last stage's, empty
 * or the new stage's, and lands at its place in the layer's picture (its table's pointer among the layer's columns);
 * the screen shows its 320 pixels about the layer's middle (`layerMiddles`). Followed to position `until`.
 */
export function columnsComing(
  programs: EnduroRacerPrograms,
  stage: number,
  from: number,
  base: number,
  until: number,
  heading: (position: number) => number,
): ColumnsComing {
  const { main, mainInstructions } = programs;
  const rule = readColumnRule(mainInstructions);
  const follows = readScrollRule(mainInstructions);
  const first = firstScrolls(programs);
  const tables = (s: number) => ({ front: readLayerTable(main, s, 'front'), back: readLayerTable(main, s, 'back') });
  const [last, next] = [tables(stage - 1), tables(stage)];
  const layers = (['front', 'back'] as const).map((layer: Layer) => {
    const count = LAYER_COLUMNS[layer];
    const scroll = (p: number) => wrap(first[layer] + follows[layer] * (heading(p) - heading(base)), AROUND[layer]);
    const middle = (p: number) =>
      layer === 'front'
        ? layerMiddles(LAYER_MIDDLE, scroll(p), 0).front
        : layerMiddles(LAYER_MIDDLE, 0, scroll(p)).middle;
    const shownColumns = (p: number) => {
      const m = middle(p);
      const [left, right] = [m - SCREEN_COLUMNS / 2, m + SCREEN_COLUMNS / 2];
      const columns = [];
      for (let c = Math.floor(left / COLUMN); c * COLUMN < right; c++) columns.push(wrap(c, count));
      return columns;
    };
    return { layer, count, scroll, shownColumns, shown: Array<Shown>(count).fill('last'), column: 0 };
  });
  const [front, back] = layers as [(typeof layers)[0], (typeof layers)[0]];
  const start: Record<Layer, { column: number; direction: number | null }> = {
    front: { column: 0, direction: null },
    back: { column: 0, direction: null },
  };
  const seen: Record<Layer, { empty: number | null; new: number | null; done: number | null }> = {
    front: { empty: null, new: null, done: null },
    back: { empty: null, new: null, done: null },
  };
  for (const l of layers) {
    l.column = Math.floor(l.scroll(from) / COLUMN);
    start[l.layer].column = l.column;
  }
  let [stageFlag, backFlag] = [true, false];
  const table = { front: last.front, back: last.back };
  let done: number | null = null;
  for (let p = from; p <= until && done === null; p++) {
    for (const l of [front, back]) {
      const to = Math.floor(l.scroll(p) / COLUMN);
      while (to !== l.column) {
        // Direction 0 where the column number rises, 4 where it falls (M 0xD070 to 0xD0A4, M 0xD0AE to 0xD0E2).
        const direction = wrap(to - l.column, l.count) <= l.count / 2 ? 0 : 4;
        start[l.layer].direction ??= direction;
        const c = l.column;
        const place = (t: typeof table.front) => t.place(long(main, t.table + 8 * c + direction));
        let shown: Shown = table[l.layer] === last[l.layer] ? 'last' : 'new';
        let at = place(table[l.layer]);
        if (l.layer === 'front' && stageFlag) {
          shown = 'empty';
          backFlag = true;
          if (c === rule.front[direction]) {
            stageFlag = false;
            table.front = next.front;
            [shown, at] = ['new', place(next.front)];
          }
        } else if (l.layer === 'back' && backFlag && wrap(c - rule.backEmpty.from, 0x10000) < rule.backEmpty.count) {
          shown = 'empty';
          if (c === rule.back[direction]) {
            backFlag = false;
            table.back = next.back;
            [shown, at] = ['new', place(next.back)];
          }
        }
        if (shown !== 'last') seen[l.layer][shown] ??= p;
        if (l.shownColumns(p).includes(at)) throw romDiffers(`The ${l.layer} layer draws a column the screen shows`);
        l.shown[at] = shown;
        l.column = wrap(c + (direction === 0 ? 1 : -1), l.count);
      }
      if (l.shownColumns(p).every((c) => l.shown[c] === 'new')) seen[l.layer].done ??= p;
    }
    if (layers.every((l) => l.shownColumns(p).every((c) => l.shown[c] === 'new'))) done = p;
  }
  return { front: { ...start.front, ...seen.front }, back: { ...start.back, ...seen.back }, done };
}
