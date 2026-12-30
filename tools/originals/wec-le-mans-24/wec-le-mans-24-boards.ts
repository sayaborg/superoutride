/**
 * WEC LE MANS 24's objects' pictures as course images ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-objects)): each piece its picture's first size, the
 * size its main program draws at full zoom, a pixel its type's scale over 256 lateral units across and the screen's
 * aspect times that up; the pieces a record puts out joined by [Things of several
 * pieces](../../../docs/originals/README.md#things-of-several-pieces), the rest each its own picture, mirrored as its
 * piece is; each coloured by its pieces' colour codes at their times of day, pens 0 and 15 clear.
 */
import { drawnName } from '../../graphics/sprite-mirror.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { courseImageFile } from '../../graphics/sprite-import.js';
import { PIXEL_ASPECT } from '../konami/gx602-display.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import {
  croppedPieces,
  joinedColors,
  joinPlan,
  layPieces,
  shownPaletteName,
  type JoinPiece,
} from '../shared/joined-pictures.js';
import {
  boardColors,
  coloredColumns,
  namedBoardMaster,
  paletteName,
  texelsAPixel,
  TRANSPARENT_PENS,
  turned,
} from '../shared/pixel-grid.js';
import { floats, partsOnGrid } from '../shared/sprite-rules.js';
import type { ObjectPiece, PieceLook } from './wec-le-mans-24-objects.js';
import { colours, picture, sizePens } from './wec-le-mans-24-sprites.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** A piece as laid: its record's index (what put it out at once), its station, its type's scale and its drawing order. */
export interface LaidPiece {
  /** The course it stands on, and its record among all the courses' (its pieces a thing joined only with each other). */
  readonly course: string;
  readonly record: number;
  readonly s: number;
  /** Its type's scale (M 0x82C6: the word at the long at 0x24004 plus twice its type), 256 a lateral unit a pixel. */
  readonly scale: number;
  readonly piece: ObjectPiece;
  readonly order: number;
  /** The time of day it is coloured at. */
  readonly time: number;
}

/** A piece's colouring: its colour code at a time of day. */
interface Colouring {
  readonly code: number;
  readonly time: number;
}

/**
 * An image of pieces alone: its picture, the piece it is laid by and its palettes' colourings. A picture's own takes its
 * colours by its palettes; what a piece shows in turn is an image a colour code, in the palette of the piece's own.
 */
interface Alone {
  readonly k: number;
  readonly look: PieceLook;
  readonly colourings: Map<string, Colouring>;
}

/** A colouring's palette's name: its code's (`paletteName`) and its time. */
const colouringName = ({ code, time }: Colouring) => `${paletteName(code)}-${time}`;

/** A placement for the course: its station, lateral and height, image, palette and body's parts. */
export interface Placement {
  readonly course: string;
  /** Its pieces' records (`LaidPiece`). */
  readonly records: readonly number[];
  readonly s: number;
  readonly lateral: number;
  readonly height: number;
  readonly image: string;
  readonly palette: string;
  readonly body: readonly { readonly across: number; readonly width: number }[] | null;
  /** The images it shows in turn after its own, each for `ticks` of the program's; null where it keeps its own. */
  readonly cycle: { readonly ticks: number; readonly images: readonly string[] } | null;
}

/** A picture's name: `weclemana-<its three hex digits>`, `-<a look's>` where it is one of several, `-mirrored` where drawn so. */
export const pictureName = (n: number, mirrored: boolean, look = '') =>
  drawnName(`weclemana-${n.toString(16).padStart(3, '0')}${look && `-${look}`}`, mirrored);

/**
 * The column of a picture's first size its base point stands on, from its left: the program draws a picture about its
 * width at its scale's unit `w` plus 2, its left edge half that and a half before its point (M 0x8364); mirrored, the
 * board's mirror moves it by its size's width at full zoom less that width (M 0x83E4).
 */
function anchorColumn(w: number, sizeWidth: number, mirrored: boolean) {
  const left = Math.floor((w + 3) / 2);
  return mirrored ? left + Math.floor((sizeWidth * 0x7f) / 0x80) - (w + 2) : left;
}

/**
 * The pictures and placements of `laid`, a lateral unit `unit` metres, each piece coloured at its time of day: the things the
 * plan bakes (`joinPlan`, one road) one picture each, at their pieces' outer edges' middle, standing where a piece
 * stands, else at their lowest colored row's height; every other piece its own picture at its point. A piece the
 * player's car hits gives a part as wide as its hit's two halves, at most its colored columns, its middle the hit's.
 */
export function wecLeMans24Boards(main: Uint8Array, pens: Uint8Array, laid: readonly LaidPiece[], unit: number) {
  // Each picture's first size, read once, with its pixels as drawn unmirrored and mirrored and its coloured columns.
  const sourceOf = (n: number) => {
    const { width: w, sizes } = picture(main, n);
    const size = sizes[0]!;
    // Its pens 0 and 15 are not drawn ([Its sprites](../../../docs/originals/wec-le-mans-24/road-data.md#its-sprites)):
    // both 0.
    const pixels = sizePens(pens, size).map((pen) => (pen === 15 ? 0 : pen));
    const shown = [false, true].map((mirrored) => Uint8Array.from(turned(pixels, size.width, mirrored)));
    return { w, size, pixels, shown, colored: coloredColumns(pixels, size.width) };
  };
  const pictures = new Map(
    [...new Set(laid.flatMap(({ piece }) => [piece, ...(piece.cycle?.looks ?? [])].map((p) => p.picture)))].map((n) => [
      n,
      sourceOf(n),
    ]),
  );
  const sources = laid.map(({ piece }) => pictures.get(piece.picture)!);
  const pixelOf = (k: number) => (unit * laid[k]!.scale) / 256;
  const pointOf = (n: number, mirrored: boolean) => {
    const { w, size } = pictures.get(n)!;
    return anchorColumn(w, size.width, mirrored);
  };
  const joins = laid.map(({ piece, record, s, order }, k): JoinPiece => {
    const { size, shown } = sources[k]!;
    const pixel = pixelOf(k);
    return {
      unit: String(record),
      s,
      pixels: { width: size.width, height: size.height, pixels: shown[Number(piece.mirrored)]! },
      pixel,
      aspect: PIXEL_ASPECT,
      left: piece.lateral * unit - pointOf(piece.picture, piece.mirrored) * pixel,
      bottom: piece.height * unit * PIXEL_ASPECT,
      floats: floats(piece.height, 1),
      joins: !piece.cycle,
      order,
    };
  });
  // Its coloured columns' width on its image's grid of whole texels, metres: a body's most.
  const colouredOf = (k: number) =>
    Math.floor(sources[k]!.colored * texelsAPixel(pixelOf(k), PIXEL_ASPECT).across) / SPRITE_SOURCE_TEXELS_PER_METER;
  const partOf = (k: number, about: number) => {
    const { piece } = laid[k]!;
    if (!piece.hit) return [];
    const centre = (piece.lateral + (piece.mirrored ? -piece.hit.centre : piece.hit.centre)) * unit;
    return [{ across: centre - about, width: Math.min(2 * piece.hit.half * unit, colouredOf(k)) }];
  };
  const coloursOf = ({ code, time }: Colouring) =>
    boardColors([...colours(main, code, time), 0], TRANSPARENT_PENS.konami);
  const colouringOf = (k: number): Colouring => ({ code: laid[k]!.piece.code, time: laid[k]!.time });

  const [plan] = joinPlan([
    joins.map((j, k) => ({ ...j, id: pictureName(laid[k]!.piece.picture, laid[k]!.piece.mirrored) })),
  ]);
  const things = [...plan!.baked, ...plan!.bands];
  const joined = new Set(things.flat());

  // Joined things: one picture an arrangement, a palette each combination of its pieces' colourings.
  const arrangements = new Map<
    string,
    { name: string; ks: readonly number[]; colourings: Map<string, readonly Colouring[]> }
  >();
  const named = new Set<string>();
  const placements: Placement[] = [];
  for (const thing of things) {
    const lay = layPieces(thing.map((k) => joins[k]!));
    // An arrangement is its pieces at their places in their drawing order, which its colourings follow.
    const key = JSON.stringify(
      thing.map((k, i) => {
        const { picture, mirrored } = laid[k]!.piece;
        return [pictureName(picture, mirrored), laid[k]!.scale, lay.places[i]!.x, lay.places[i]!.y];
      }),
    );
    let arrangement = arrangements.get(key);
    if (!arrangement) {
      const stem = `weclemana-joined-${laid[thing[0]!]!.piece.picture.toString(16).padStart(3, '0')}`;
      let name = stem;
      for (let n = 2; named.has(name); n++) name = `${stem}-${n}`;
      named.add(name);
      arrangement = { name, ks: thing, colourings: new Map() };
      arrangements.set(key, arrangement);
    }
    const colourings = thing.map(colouringOf);
    arrangement.colourings.set(JSON.stringify(colourings), colourings);
    const crop = croppedPieces(lay);
    const middle = crop.left + (crop.width * crop.fine) / 2;
    const stands = thing.some((k) => !joins[k]!.floats);
    const parts = thing.flatMap((k) => partOf(k, middle));
    placements.push({
      course: laid[thing[0]!]!.course,
      records: thing.map((k) => laid[k]!.record),
      s: laid[thing[0]!]!.s,
      lateral: middle,
      height: stands ? 0 : crop.top - crop.height * crop.fine * crop.aspect,
      image: arrangement.name,
      palette: shownPaletteName(lay.owner, colourings.map(colouringName)),
      body: parts.length ? parts : null,
      cycle: null,
    });
  }
  const joinedImages = [...arrangements.values()].map((a) => {
    const lay = croppedPieces(layPieces(a.ks.map((k) => joins[k]!)));
    const combinations = [...a.colourings.values()];
    const coloured = joinedColors(
      lay,
      a.ks.map((_, i) => combinations.map((c) => ({ name: colouringName(c[i]!), colors: coloursOf(c[i]!) }))),
    );
    const texels = texelsAPixel(lay.fine, PIXEL_ASPECT);
    const grid = partsOnGrid(
      coloured.picture,
      coloured.picture.pixels,
      texels.across,
      texels.down,
      coloured.picture.height - 1,
    );
    if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
      throw contractUnmet(`${a.name} is larger than imageMasterTexels`);
    const master = namedBoardMaster(
      a.name,
      grid,
      grid.indices,
      { x: grid.width / 2 - 0.5, y: grid.anchorY },
      coloured.palettes,
    );
    return { name: a.name, image: courseImageFile(master), texels: grid.width * grid.height };
  });

  // Pieces alone: one image each picture and mirroring, a palette each colouring it is drawn in, and each look its step
  // shows in turn after its own.
  const alone = new Map<string, Alone>();
  const drawn = (name: string, k: number, look: PieceLook, palette: string) => {
    if (!alone.has(name)) alone.set(name, { k, look, colourings: new Map() });
    const { look: first, colourings } = alone.get(name)!;
    if (first.right !== look.right || first.up !== look.up) throw contractUnmet(`${name} is shown at two places`);
    colourings.set(palette, { code: look.code, time: laid[k]!.time });
    return name;
  };
  laid.forEach(({ course, record, piece, s, time }, k) => {
    if (joined.has(k)) return;
    const palette = colouringName({ code: piece.code, time });
    const imageOf = (look: PieceLook) =>
      drawn(
        pictureName(look.picture, piece.mirrored, look.code === piece.code ? '' : paletteName(look.code)),
        k,
        look,
        palette,
      );
    const image = imageOf({ picture: piece.picture, code: piece.code, right: 0, up: 0 });
    const lateral = piece.lateral * unit;
    const parts = partOf(k, lateral);
    placements.push({
      course,
      records: [record],
      s,
      lateral,
      height: piece.height * unit * PIXEL_ASPECT,
      image,
      palette,
      body: parts.length ? parts : null,
      cycle: piece.cycle && { ticks: piece.cycle.ticks, images: piece.cycle.looks.map(imageOf) },
    });
  });
  const aloneImages = [...alone]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, { k, look, colourings }]) => {
      const { size, pixels } = pictures.get(look.picture)!;
      const texels = texelsAPixel(pixelOf(k), PIXEL_ASPECT);
      // A mirrored picture is the unmirrored one's lines mirrored.
      const source = { width: size.width, height: size.height, pixels };
      const pictured = partsOnGrid(source, pixels, texels.across, texels.down, size.height - 1);
      // A look above its piece stands on empty rows: every picture a raised thing shows stands on its bottom edge.
      const texelsAUnit = unit * SPRITE_SOURCE_TEXELS_PER_METER;
      const under = Math.round(look.up * texelsAUnit * PIXEL_ASPECT);
      if (under < 0) throw contractUnmet(`${name} is shown below its piece`);
      const grid = {
        ...pictured,
        height: pictured.height + under,
        indices: [...pictured.indices, ...new Array<number>(under * pictured.width).fill(0)],
      };
      if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
        throw contractUnmet(`${name} is larger than imageMasterTexels`);
      const { mirrored } = laid[k]!.piece;
      const anchor = {
        x: (pointOf(look.picture, mirrored) * grid.width) / size.width - 0.5 - look.right * texelsAUnit,
        y: grid.anchorY + under,
      };
      const master = namedBoardMaster(
        name,
        grid,
        turned(grid.indices, grid.width, mirrored),
        anchor,
        [...colourings]
          .sort(([, a], [, b]) => a.code - b.code || a.time - b.time)
          .map(([name, c]) => ({ name, colors: coloursOf(c) })),
      );
      return { name, image: courseImageFile(master), texels: grid.width * grid.height };
    });
  return {
    placements: placements.sort((a, b) => a.s - b.s || a.lateral - b.lateral),
    images: [...aloneImages, ...joinedImages],
    /** The pieces' pictures a joined picture draws. */
    pieces: [
      ...new Set(
        [...arrangements.values()].flatMap((a) => a.ks.map((k) => pictureName(laid[k]!.piece.picture, false))),
      ),
    ],
    kept: plan!.kept.map((t) => ({
      pieces: t.pieces.map((k) => pictureName(laid[k]!.piece.picture, laid[k]!.piece.mirrored)),
      reused: t.reused,
    })),
  };
}
