import { ornatePalette, TEXT_MARKS, TEXT_PALETTES, TEXT_TILE_SIZE } from '../image/text-tiles.js';
import { CARD, wrappedLines, type PageCanvas, type PageWords, type PixelBox } from './card-face.js';
import { SMALL_PRINT } from './small-print.js';

/**
 * One thing a page says of its subject: a label, its value with its unit, and a note after it.
 */
export interface PageFact {
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly note?: string;
  /** The label's text palette where it is a chart's legend; dim otherwise. */
  readonly ink?: number;
  /** Whether its value is one of the page's main values, which are written in the normal font. */
  readonly main?: boolean;
}

/** A table of front and rear values: its columns' heads, and rows each of a label, two values and their unit. */
export interface PageTable {
  readonly heads: readonly [string, string];
  readonly rows: readonly {
    readonly label: string;
    readonly values: readonly [string, string];
    readonly unit: string;
  }[];
}

/**
 * What a page card says (K, 2026-11-20: no decoration, as much as the card holds), on one face, each part in the order
 * of what matters most: its title; `line`, facts along the line under the title; `beside`, facts in a column beside the
 * picture; `table`, front and rear values or none; `rest`, the other facts; a line for a choice (a vehicle's color,
 * between marks when UP and DOWN change it); a picture; a chart, a low strip or a block under the picture; and a
 * description. A page without a chart (a class's) has the picture across the card over its facts.
 */
export interface PageParts {
  readonly title: string;
  readonly line: readonly PageFact[];
  readonly beside: readonly PageFact[];
  readonly table: PageTable | null;
  readonly rest: readonly PageFact[];
  readonly choice: { readonly label: string; readonly value: string; readonly changes: boolean } | null;
  readonly chart: 'strip' | 'block' | null;
  readonly description: string | null;
}

/** Where the face leaves room for the page's picture and chart, and its words. */
export interface PageLayout {
  readonly picture: PixelBox;
  readonly chart: PixelBox | null;
  readonly words: PageWords | null;
}

const rgb = (red: number, green: number, blue: number) => (red << 10) | (green << 5) | blue;
const WIDTH = CARD.columns * TEXT_TILE_SIZE;
const WHITE = rgb(31, 31, 31),
  YELLOW = rgb(31, 29, 4);
/** What is said of a value: a label, a note, a chart's ink. */
export const PAGE_DIM = rgb(13, 16, 22);
const smallWidth = (line: string) => line.length * SMALL_PRINT.width;
const normalWidth = (line: string) => line.length * TEXT_TILE_SIZE;

/**
 * The choice's line on text row `row`: its label in the small print from `x`, and its value YELLOW from the second tile
 * after it, between marks if it changes;
 * the value in the normal font when the line then ends a tile inside the card, else in the small print (K, 2026-11-19).
 */
function choiceLine(canvas: PageCanvas, row: number, choice: NonNullable<PageParts['choice']>, x: number) {
  canvas.small(x, row * TEXT_TILE_SIZE, choice.label, PAGE_DIM);
  const column = Math.ceil((x + smallWidth(choice.label)) / TEXT_TILE_SIZE) + 1;
  const start = column + (choice.changes ? 2 : 0);
  // The columns the value takes in the normal font, and the last column the line uses with it.
  const normal = choice.value.length;
  const fits = start + normal - 1 + (choice.changes ? 2 : 0) <= CARD.columns - 2;
  const columns = fits ? normal : Math.ceil(smallWidth(choice.value) / TEXT_TILE_SIZE);
  if (fits) canvas.write(start, row, choice.value, TEXT_PALETTES.YELLOW);
  else canvas.small(start * TEXT_TILE_SIZE, row * TEXT_TILE_SIZE, choice.value, YELLOW);
  if (!choice.changes) return;
  canvas.write(column, row, TEXT_MARKS.up);
  canvas.write(start + columns + 1, row, TEXT_MARKS.down);
}

/** A unit after its value: after a space, but a percent sign at once. */
const unitOf = (unit: string | undefined) => (!unit ? '' : unit === '%' ? unit : ` ${unit}`);
const MARGIN = 4,
  ROW = TEXT_TILE_SIZE,
  INNER = WIDTH - 2 * MARGIN;
/** Words of `color` to be set in lines. */
type Run = { readonly text: string; readonly color: number };
/**
 * `runs` set in the small print from (`x`, `y`) in lines of `width` pixels, a line a row, breaking at spaces; how many
 * rows they take, at most `rows`, or 0 when they need more.
 */
const setRuns = (
  canvas: PageCanvas | null,
  runs: readonly Run[],
  x: number,
  y: number,
  width: number,
  rows: number,
) => {
  const columns = Math.floor(width / SMALL_PRINT.width);
  // Each word with its color, then the lines as the words fill them.
  const words = runs.flatMap((run) =>
    wrappedLines(run.text, columns).flatMap((line) => line.split(' ').map((word) => ({ word, color: run.color }))),
  );
  const lines: (typeof words)[] = [[]];
  let used = 0;
  for (const word of words) {
    const length = word.word.length;
    if (used > 0 && used + 1 + length > columns) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)!.push(word);
    used += (used > 0 ? 1 : 0) + length;
  }
  if (lines.length > rows) return 0;
  if (canvas)
    lines.forEach((line, row) => {
      let at = x;
      for (const { word, color } of line) {
        canvas.small(at, y + row * ROW, word, color);
        at += (word.length + 1) * SMALL_PRINT.width;
      }
    });
  return lines.length;
};
/**
 * A fact from (`x`, `y`) in `width` pixels, its label in the first `label`: its value in the normal font where it is
 * main and fits with its unit and note, else all in the small print; how many rows it takes, or 0 when it needs more
 * than `rows`.
 */
const fact = (
  canvas: PageCanvas | null,
  item: PageFact,
  x: number,
  y: number,
  width: number,
  label: number,
  rows: number,
) => {
  const room = width - label,
    unit = unitOf(item.unit),
    after = `${unit}${item.note ? ` ${item.note}` : ''}`.trimStart();
  if (rows < 1) return 0;
  if (item.main && normalWidth(item.value) + (after ? 2 + smallWidth(after) : 0) <= room) {
    if (canvas) {
      canvas.small(x, y, item.label, item.ink === undefined ? PAGE_DIM : canvas.mainColor(item.ink));
      canvas.ink(x + label, y, item.value, WHITE);
      if (unit) canvas.small(x + label + normalWidth(item.value) + 2, y, unit.trimStart(), WHITE);
      if (item.note) canvas.small(x + label + normalWidth(item.value) + 2 + smallWidth(unit), y, item.note, PAGE_DIM);
    }
    return 1;
  }
  const runs = [
    { text: `${item.value}${unit}`, color: WHITE },
    ...(item.note ? [{ text: item.note, color: PAGE_DIM }] : []),
  ];
  const taken = setRuns(null, runs, x + label, y, room, rows);
  if (taken === 0 || !canvas) return taken;
  canvas.small(x, y, item.label, item.ink === undefined ? PAGE_DIM : canvas.mainColor(item.ink));
  return setRuns(canvas, runs, x + label, y, room, rows);
};
/** `facts` in a column from (`x`, `y`) of `rows` rows, as many as it holds from the first. */
const column = (
  canvas: PageCanvas,
  facts: readonly PageFact[],
  x: number,
  y: number,
  width: number,
  label: number,
  rows: number,
) => {
  let row = 0;
  for (const item of facts) {
    const taken = fact(null, item, x, y + row * ROW, width, label, rows - row);
    if (taken === 0) return;
    fact(canvas, item, x, y + row * ROW, width, label, rows - row);
    row += taken;
  }
};
/** `facts` along row `y`, each its label and value, as many as the row holds from the first. */
const line = (canvas: PageCanvas, facts: readonly PageFact[], y: number) => {
  let x = MARGIN;
  for (const item of facts) {
    const value = `${item.value}${unitOf(item.unit)}`,
      width = smallWidth(`${item.label} ${value}`);
    if (x + width > MARGIN + INNER) return;
    canvas.small(x, y, item.label, PAGE_DIM);
    canvas.small(x + smallWidth(`${item.label} `), y, value, WHITE);
    x += width + 3 * SMALL_PRINT.width;
  }
};
/** A table from (`x`, `y`): its heads over its two columns, `at` and `at` + `pitch` pixels in, then a row each. */
const table = (canvas: PageCanvas, parts: PageTable, x: number, y: number, at: number, pitch: number, rows: number) => {
  canvas.small(x + at, y, parts.heads[0], PAGE_DIM);
  canvas.small(x + at + pitch, y, parts.heads[1], PAGE_DIM);
  parts.rows.slice(0, rows - 1).forEach((item, i) => {
    const top = y + (i + 1) * ROW;
    canvas.small(x, top, item.label, PAGE_DIM);
    canvas.small(x + at, top, item.values[0], WHITE);
    canvas.small(x + at + pitch, top, `${item.values[1]}${unitOf(item.unit)}`, WHITE);
  });
};
/** The title on the top row: in the small ornate font where it fits, else in the small print in its color. */
const title = (canvas: PageCanvas, text: string) => {
  if (normalWidth(text) <= INNER) canvas.ornate(MARGIN, 0, text);
  else canvas.small(MARGIN, 0, text, canvas.mainColor(ornatePalette('ornateSmall', 'SUNSET')));
};
/**
 * Paint a page of `parts` (K, 2026-11-20: no decorated part, as much on the card as it holds): one ground and nothing
 * drawn on it but text, the picture and the chart. Parts are told apart by where they stand and their colors alone:
 * labels dim, values WHITE and the title SUNSET in the small ornate font. The page's main values are in the normal font
 * and everything else in the small print. A value too long for its room goes on in the rows under it, broken at spaces;
 * a part's facts that the rows it has cannot hold are left out from its last.
 */
export function paintPage(canvas: PageCanvas, parts: PageParts): PageLayout {
  title(canvas, parts.title);
  line(canvas, parts.line, ROW);
  const half = INNER / 2;
  if (parts.chart === 'block') {
    // The facts beside the picture and the chart, stacked on the right; under them the table and the rest.
    column(canvas, parts.beside, MARGIN, 2 * ROW, half, 32, 9);
    if (parts.table) table(canvas, parts.table, MARGIN, 11 * ROW, 36, 28, 9);
    column(canvas, parts.rest, MARGIN + half, 11 * ROW, half, 40, 9);
    if (parts.choice) choiceLine(canvas, 20, parts.choice, MARGIN);
    return {
      picture: { x: MARGIN + half + 4, y: 2 * ROW, width: half - 4, height: 36 },
      chart: { x: MARGIN + half + 4, y: 2 * ROW + 36, width: half - 4, height: 36 },
      words: null,
    };
  }
  if (parts.chart === 'strip') {
    // The map on the left with the facts beside it, the profile across the card, the rest and then the words.
    column(canvas, parts.beside, 104, ROW, MARGIN + INNER - 104, 36, 11);
    column(
      canvas,
      parts.rest.filter((_, i) => i % 2 === 0),
      MARGIN,
      15 * ROW,
      half - 4,
      32,
      2,
    );
    column(
      canvas,
      parts.rest.filter((_, i) => i % 2 === 1),
      MARGIN + half,
      15 * ROW,
      half,
      32,
      2,
    );
    return {
      picture: { x: MARGIN, y: ROW, width: 96, height: 11 * ROW },
      chart: { x: MARGIN, y: 12 * ROW, width: INNER, height: 3 * ROW - 2 },
      words:
        parts.description === null
          ? null
          : {
              box: { x: MARGIN, y: 17 * ROW, width: INNER, height: 4 * ROW },
              description: parts.description,
            },
    };
  }
  // The picture across the card, the facts under it.
  column(canvas, parts.rest, MARGIN, 9 * ROW, INNER, 40, 12);
  return {
    picture: { x: MARGIN, y: 2 * ROW, width: INNER, height: 7 * ROW },
    chart: null,
    words: null,
  };
}
