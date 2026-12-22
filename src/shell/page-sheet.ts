import { ornatePalette, TEXT_TILE_SIZE } from '../image/text-tiles.js';
import { CARD, type PageCanvas } from './card-face.js';
import { SMALL_PRINT } from './small-print.js';

/** One thing a page says of its subject: a label, its value with its unit, and a note after it. */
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

/**
 * Facts one under another, in the order of what matters most: from the pixel (`x`, `y`), `rows` rows of 8 pixels, each
 * `width` pixels with its label in the first `label`.
 */
export interface FactColumn {
  readonly facts: readonly PageFact[];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly label: number;
  readonly rows: number;
}

/** What a page writes: its title, facts along the line under it, and columns of facts. */
export interface PageText {
  readonly title: string;
  readonly line: readonly PageFact[];
  readonly columns: readonly FactColumn[];
}

const rgb = (red: number, green: number, blue: number) => (red << 10) | (green << 5) | blue;
/** The page's room: the card less `margin` either side, in rows of `row` pixels. */
export const SHEET = Object.freeze({
  margin: 4,
  row: TEXT_TILE_SIZE,
  width: CARD.columns * TEXT_TILE_SIZE - 8,
  /** What is said: values and descriptions. */
  value: rgb(31, 31, 31),
  /** What is said of it: labels, notes and a chart's ground. */
  dim: rgb(13, 16, 22),
});
const { margin: MARGIN, row: ROW, value: WHITE, dim: DIM } = SHEET;
export const smallWidth = (line: string) => line.length * SMALL_PRINT.width;
const normalWidth = (line: string) => line.length * TEXT_TILE_SIZE;
/** A unit after its value: after a space, but a percent sign at once. */
export const unitOf = (unit: string | undefined) => (!unit ? '' : unit === '%' ? unit : ` ${unit}`);

/** A piece of a row, `x` pixels into the room beyond the labels. */
interface RowPiece {
  readonly x: number;
  readonly text: string;
  readonly color: number;
  readonly main: boolean;
}

/**
 * The rows `fact` takes in `room` pixels beyond its label: one, its value in the normal font, where it is a main value
 * that fits so with its unit and note; else all in the small print, broken at spaces, and a longer word where its row
 * ends.
 */
function factRows(fact: PageFact, room: number): readonly (readonly RowPiece[])[] {
  const { value, note } = fact,
    unit = unitOf(fact.unit);
  const after = `${unit}${note ? ` ${note}` : ''}`.trimStart();
  if (fact.main && normalWidth(value) + (after ? 2 + smallWidth(after) : 0) <= room) {
    const end = normalWidth(value) + 2;
    return [
      [
        { x: 0, text: value, color: WHITE, main: true },
        { x: end, text: unit.trimStart(), color: WHITE, main: false },
        { x: end + smallWidth(unit), text: note ?? '', color: DIM, main: false },
      ],
    ];
  }
  const columns = Math.floor(room / SMALL_PRINT.width);
  const rows: RowPiece[][] = [[]];
  let used = 0;
  const put = (text: string, color: number) => {
    if (used > 0 && used + 1 + text.length > columns) {
      rows.push([]);
      used = 0;
    }
    if (used > 0) used += 1;
    rows.at(-1)!.push({ x: used * SMALL_PRINT.width, text, color, main: false });
    used += text.length;
  };
  for (const [text, color] of [
    [`${value}${unit}`, WHITE],
    [note ?? '', DIM],
  ] as const)
    for (let word of text.split(' ')) {
      for (; word.length > columns; word = word.slice(columns)) put(word.slice(0, columns), color);
      if (word) put(word, color);
    }
  return rows;
}

/**
 * A page's text (K, 2026-11-20: no decorated part, as much on the card as it holds): nothing but it, the page's picture
 * and its chart stands on the card's ground. Parts are told apart by where they stand and their colors alone: labels
 * dim, values WHITE and the title SUNSET in the small ornate font, or in the small print in its color where that font
 * cannot hold it. Nothing is left out: the rows a column has no room for go on on the page's next faces, a fact broken
 * between two with its label again; a column all shown by an earlier face stays as its last.
 */
export function createPageText({ title, line, columns }: PageText) {
  const laid = columns.map((column) => {
    const rows = column.facts.flatMap((fact) =>
      factRows(fact, column.width - column.label).map((pieces, i) => ({ fact, pieces, first: i === 0 })),
    );
    const faces = Array.from({ length: Math.ceil(rows.length / column.rows) }, (_, face) =>
      rows.slice(face * column.rows, (face + 1) * column.rows),
    );
    return { column, faces };
  });
  return Object.freeze({
    faces: Math.max(1, ...laid.map(({ faces }) => faces.length)),
    paint(canvas: PageCanvas, face: number): void {
      if (normalWidth(title) <= SHEET.width) canvas.ornate(MARGIN, 0, title);
      else canvas.small(MARGIN, 0, title, canvas.mainColor(ornatePalette('ornateSmall', 'SUNSET')));
      let at = MARGIN;
      for (const { label, value, unit } of line) {
        const text = `${value}${unitOf(unit)}`;
        canvas.small(at, ROW, label, DIM);
        canvas.small(at + smallWidth(`${label} `), ROW, text, WHITE);
        at += smallWidth(`${label} ${text}   `);
      }
      for (const { column, faces } of laid)
        faces[Math.min(face, faces.length - 1)]?.forEach(({ fact, pieces, first }, i) => {
          const y = column.y + i * ROW,
            x = column.x + column.label;
          if (first || i === 0)
            canvas.small(column.x, y, fact.label, fact.ink === undefined ? DIM : canvas.mainColor(fact.ink));
          for (const piece of pieces)
            if (piece.main) canvas.ink(x + piece.x, y, piece.text, piece.color);
            else canvas.small(x + piece.x, y, piece.text, piece.color);
        });
    },
  });
}
