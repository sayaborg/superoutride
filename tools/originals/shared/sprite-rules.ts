/**
 * The sprites' rules ([Original road data](../../../docs/original-road-data.md#pictures-from-the-extract)): one set for
 * every original, turning a picture of the extract (its pixels as the ROM holds them, pen 10 among them) into its body
 * on its texel grid and its base point's height, by the original's flags for a use and K's table (`sprite-table.json`).
 */
import { readFileSync } from 'node:fs';
import { requireInput } from '../../authoring/authoring-error.js';
import { chosenGrid } from './pixel-grid.js';

/** A picture of the extract: its pixels (row-major palette indices, 0 transparent), unmirrored, `width` wide. */
export interface ExtractPicture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

/**
 * K's judgement of a picture where the ROM alone does not decide how it is shown, with its reason: it lies wholly on
 * the ground (`lies`), or stands on its bottom edge where its original anchors it higher (`standsOnBottom`); the
 * car passes through it (`noBody`); and the shadow at its feet is kept where the rule takes it (`keepsShadow`) or
 * taken where the rule keeps it (`takesShadow`).
 */
export interface TableEntry {
  readonly lies?: true;
  readonly standsOnBottom?: true;
  readonly noBody?: true;
  readonly keepsShadow?: true;
  readonly takesShadow?: true;
  readonly reason: string;
}

/**
 * Whether a use lifted `lift` above the road floats: by a pixel of its original's at its picture's largest size
 * (`pixel`, in the same unit) or more. A thing of several pieces joins its floating pieces to what they touch.
 */
export const floats = (lift: number, pixel: number) => lift >= pixel;

/**
 * The image name of a use of picture `shown` drawn with shadows allowed or not (`shades`), of all its pictures' `uses`
 * (`name`, `shades` of each): the picture's, with `-unshaded` after it where its pen 10 is a color and another use of
 * the same picture shades.
 */
export function shadingNames<U>(uses: readonly U[], name: (use: U) => string, shades: (use: U) => boolean) {
  const shading = new Map<string, Set<boolean>>();
  for (const use of uses) {
    const shown = name(use);
    shading.set(shown, (shading.get(shown) ?? new Set()).add(shades(use)));
  }
  return (shown: string, shaded: boolean) => (!shaded && shading.get(shown)?.size === 2 ? `${shown}-unshaded` : shown);
}

/**
 * A joined picture's pieces as the sprites' rules read them: each pixel's pen and piece (−1 none), and each piece's
 * shadow pen where it is drawn with shadows allowed (else undefined).
 */
export interface PieceMarks {
  readonly pens: Uint8Array;
  readonly owner: Int16Array;
  readonly pieces: readonly { readonly shadowPen: number | undefined }[];
}

/**
 * The body of `picture` in a use drawn with shadows allowed, its original's shadow pen `shadowPen`, or not
 * (`undefined`): its pixels, the shadow pen clear where shadows are allowed and a color else. A joined picture's
 * (`marks`): each pixel by its piece's pen and shadow pen.
 */
export function pictureBody(picture: ExtractPicture, shadowPen: number | undefined, marks?: PieceMarks): Uint8Array {
  const body = Uint8Array.from(picture.pixels);
  for (let i = 0; i < body.length; i++) {
    const pen = marks ? marks.pens[i]! : body[i]!;
    const shadow = marks ? marks.pieces[marks.owner[i]!]?.shadowPen : shadowPen;
    if (shadow !== undefined && pen === shadow) body[i] = 0;
  }
  return body;
}

/**
 * A picture's body on the texel grid of `across` and `down` texels a pixel, the lines chosen from the extract's pixels
 * (`chosenGrid`): its indices, to its last row holding a pixel or its `base` row, whichever is lower, and its base
 * point's height (`anchorY`), the bottom edge of the grid's last row from the `base` row, the row its original stands it on
 * or measures its height from: its bottom edge's (`picture.height - 1`) where its ROM draws it from there.
 */
export function partsOnGrid(picture: ExtractPicture, body: Uint8Array, across: number, down: number, base: number) {
  const { columns, rows } = chosenGrid(picture.pixels, picture.width, across, down);
  const drawn = (y: number) => body.subarray(y * picture.width, (y + 1) * picture.width).some((v) => v);
  const last = (keep: (y: number) => boolean) => rows.reduce((found, y, t) => (keep(y) ? t : found), 0);
  const kept = rows.slice(0, last((y) => y <= base || drawn(y)) + 1);
  return {
    width: columns.length,
    height: kept.length,
    /** The whole grid's height, the picture's rows below its base and its bottom edge's included. */
    gridHeight: rows.length,
    indices: kept.flatMap((y) => columns.map((x) => body[y * picture.width + x]!)),
    anchorY: last((y) => y <= base) + 0.5,
  };
}

/**
 * Whether a picture with its foot `foot` above the ground and `height` tall, in one unit, lies wholly below the ground:
 * such a one is never seen and not placed; one whose foot alone lies below it keeps its height.
 */
export const liesBelowGround = (foot: number, height: number) => foot < 0 && foot + height <= 0;

let table: ReadonlyMap<string, TableEntry> | undefined;
let kinds: ReadonlyMap<string, KindEntry> | undefined;

/** K's judgement of a kind where the ROM alone does not decide what falls (`falling`), with its reason. */
export interface KindEntry {
  readonly falling: 'snow' | 'sand';
  readonly reason: string;
}

/**
 * A picture's key in K's table: its board's or image's name less what it is drawn as (mirrored, flipped, unshaded),
 * one key for every original.
 */
export const tableKey = (name: string) => name.replace(/(-(mirrored|flipped|unshaded))+$/, '');

/** K's table (`sprite-table.json`), admitted once: an entry an extract picture's id, its judgements and its reason. */
export function spriteTable(): ReadonlyMap<string, TableEntry> {
  if (table) return table;
  const document = tableDocument();
  const entries = new Map<string, TableEntry>();
  for (const [id, entry] of Object.entries(document.pictures)) {
    const path = `${TABLE_FILE}/pictures/${id}`;
    requireInput(isRecord(entry) && typeof entry.reason === 'string' && entry.reason !== '', path, 'A reason');
    const flags = ['lies', 'standsOnBottom', 'noBody', 'keepsShadow', 'takesShadow'];
    requireInput(
      Object.keys(entry).every((k) => k === 'reason' || flags.includes(k)),
      path,
      'Judgements lies, standsOnBottom, noBody, keepsShadow and takesShadow alone',
    );
    for (const flag of flags)
      if (flag in entry) requireInput(entry[flag] === true, `${path}/${flag}`, 'A flag is true');
    requireInput(!('lies' in entry && 'standsOnBottom' in entry), path, 'It lies or stands, not both');
    requireInput(!('keepsShadow' in entry && 'takesShadow' in entry), path, 'Its shadow is kept or taken, not both');
    requireInput(
      flags.some((k) => k in entry),
      path,
      'A judgement',
    );
    entries.set(id, Object.freeze(entry as unknown as TableEntry));
  }
  return (table = entries);
}

/** K's table's kinds, admitted once: an entry `<original's picture prefix>-<kind>`, what falls and its reason. */
export function kindTable(): ReadonlyMap<string, KindEntry> {
  if (kinds) return kinds;
  const entries = new Map<string, KindEntry>();
  for (const [id, entry] of Object.entries(tableDocument().kinds)) {
    const path = `${TABLE_FILE}/kinds/${id}`;
    requireInput(
      isRecord(entry) &&
        Object.keys(entry).sort().join() === 'falling,reason' &&
        (entry.falling === 'snow' || entry.falling === 'sand') &&
        typeof entry.reason === 'string' &&
        entry.reason !== '',
      path,
      'What falls, snow or sand, and a reason',
    );
    entries.set(id, Object.freeze(entry as unknown as KindEntry));
  }
  return (kinds = entries);
}

const TABLE_FILE = '/tools/originals/shared/sprite-table.json';
/** K's table's document, its pictures and its kinds. */
function tableDocument(): { readonly pictures: Record<string, unknown>; readonly kinds: Record<string, unknown> } {
  const document: unknown = JSON.parse(readFileSync(new URL('./sprite-table.json', import.meta.url), 'utf8'));
  requireInput(
    isRecord(document) &&
      Object.keys(document).sort().join() === 'about,kinds,pictures' &&
      isRecord(document.pictures) &&
      isRecord(document.kinds),
    TABLE_FILE,
    'Its shape',
  );
  return document as { pictures: Record<string, unknown>; kinds: Record<string, unknown> };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
