/**
 * TURBO OUTRUN's things of several pieces ([Things of several
 * pieces](../../../docs/original-road-data.md#things-of-several-pieces), [TURBO OUTRUN road
 * data](../../../docs/turbo-outrun-road-data.md#things-of-several-pieces)): its placements' pieces joined into one picture
 * each, named as met across its legs, the pictures built from the ROMs' pixels.
 */
import { drawnName, reflectionName } from '../../graphics/sprite-mirror.js';
import { courseImageFile } from '../../graphics/sprite-import.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import {
  bandOrder,
  croppedPieces,
  joinedColors,
  joinPlan,
  layPieces,
  reflectedPieces,
  shownPaletteName,
  type JoinPiece,
  type Laid,
} from '../shared/joined-pictures.js';
import {
  boardColors,
  TRANSPARENT_PENS,
  coloredColumns,
  namedBoardMaster,
  paletteName,
  texelsAPixel,
  turned,
} from '../shared/pixel-grid.js';
import { widthExtent } from '../out-run-hardware/strips.js';
import { floats, partsOnGrid, pictureBody } from '../shared/sprite-rules.js';
import { PIXEL_ASPECT, SHADOW_PEN } from '../sega-16/display.js';
import { anchorPoint, OUTRUN_SPRITES, spritePixels } from '../sega-16/sprite-pixels.js';
import { pictureName, type PictureUse } from './turbo-outrun-boards.js';
import type { PlacedObject } from './turbo-outrun-objects.js';
import { readSizeList, readSpritePalette } from './turbo-outrun-sprites.js';
import { UNIT_METRES } from './turbo-outrun-cross-section.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** A placement as a piece: the piece, its placement, its original's id, and its body (metres) or none. */
interface PlacedPiece {
  readonly piece: JoinPiece;
  readonly placement: PlacedObject;
  readonly id: string;
  readonly body: number | null;
}

/** One arrangement of pieces, named: its pieces (drawing order) and the palette combinations it is drawn in. */
interface Arrangement {
  readonly name: string;
  readonly pieces: readonly PlacedPiece[];
  readonly combinations: Map<string, readonly number[]>;
  /** How many placements it stands as, over every leg. */
  placed: number;
  /** The arrangement it is the exact reflection of, and which of its pieces each of this one's reflects. */
  readonly mirrors?: { readonly of: Arrangement; readonly pieces: readonly number[] };
}

/** A use's base point across, its picture's pixels from its left edge: its anchor's, `aside` across. */
const pointX = (use: PictureUse, width: number) =>
  anchorPoint(use.anchor, width, 0, OUTRUN_SPRITES).x + use.aside / use.units;

/**
 * TURBO OUTRUN's things of several pieces, planned over every leg of `legs`, a course position `metres` metres ([Things
 * of several pieces](../../../docs/original-road-data.md#things-of-several-pieces)): each leg's placements with its things
 * baked whole and its bands each one placement, and those things' pictures.
 */
export function joinedTurboOutrun(
  main: Uint8Array,
  words: Uint32Array,
  metres: number,
  legs: readonly (readonly PlacedObject[])[],
) {
  const arrangements = new Map<string, Arrangement>();
  const named = new Set<string>();
  const largest = (use: PictureUse) => readSizeList(main, use.sizes, 1)[0]!;

  // Each picture's pixels as shown, turned once however often it stands.
  const shownPixels = new Map<string, Uint8Array>();
  /** A placement's piece, as `layPieces` and `joinPlan` read it. */
  const placedPiece = (o: PlacedObject): PlacedPiece => {
    const { use } = o;
    const size = largest(use);
    const shown = `${use.sizes} ${use.mirrored}`;
    let pixels = shownPixels.get(shown);
    if (!pixels) {
      pixels = Uint8Array.from(turned(spritePixels(words, size, OUTRUN_SPRITES), size.width, use.mirrored));
      shownPixels.set(shown, pixels);
    }
    const pixel = use.units * UNIT_METRES;
    // Its bottom edge below its base point's height by its anchor down (top, bottom or middle).
    const anchorY = anchorPoint(use.anchor & 12, size.width, size.height, OUTRUN_SPRITES).y;
    const bottom = o.height - (size.height - (anchorY + 0.5)) * pixel * PIXEL_ASPECT;
    return {
      piece: {
        unit: o.unit ?? '',
        s: o.g * metres,
        pixels: { width: size.width, height: size.height, pixels },
        pixel,
        aspect: PIXEL_ASPECT,
        left: o.x - (pointX(use, size.width) + 0.5) * pixel,
        bottom,
        floats: floats(o.height / (UNIT_METRES * PIXEL_ASPECT), use.units),
        joins: o.unit !== undefined && !use.strip && !o.lies,
        order: o.order,
      },
      placement: o,
      id: use.sizes.toString(16).padStart(5, '0'),
      // As wide as its hit extents, at most its picture's colored columns.
      body:
        o.body === null
          ? null
          : Math.min(o.body, coloredColumns(pixels, size.width, use.shades ? SHADOW_PEN : undefined) * pixel),
    };
  };

  /** An arrangement's key: its pieces (id, scale, mirroring, shading) at their laid places. */
  const keyOf = (pieces: readonly PlacedPiece[], laid: Laid, mirrored = false) =>
    JSON.stringify(
      pieces.map((p, k) => {
        const { x, y, times } = laid.places[k]!;
        const w = p.piece.pixels.width * times;
        const { use } = p.placement;
        return [
          p.id,
          use.units,
          use.mirrored !== mirrored,
          use.shades,
          (mirrored ? -1 : 1) * use.aside,
          mirrored ? laid.width - x - w : x,
          y,
          times,
        ];
      }),
    );

  /** A combination's palettes in the order of the pieces its picture is drawn from: a reflection's, the reflected's. */
  const ownOrder = (a: Arrangement, palettes: readonly number[]) =>
    a.mirrors ? a.mirrors.of.pieces.map((_, i) => palettes[a.mirrors!.pieces.indexOf(i)]!) : palettes;

  // A piece in the plan: its size list, mirrored or not.
  const planId = (p: PlacedPiece) => drawnName(p.id, p.placement.use.mirrored);
  const placed = legs.map((placements) => placements.map(placedPiece));
  const plans = joinPlan(placed.map((leg) => leg.map((p) => ({ ...p.piece, id: planId(p) }))));

  /**
   * The arrangement `members` stand in, named as first met (`toutrun-joined-<size list>`, the exact reflection of one
   * named before its `-mirrored`, another arrangement of one name `-2` on), drawn in their palettes too.
   */
  const arranged = (members: readonly PlacedPiece[], laid: Laid): Arrangement => {
    const key = keyOf(members, laid);
    let arrangement = arrangements.get(key);
    if (!arrangement) {
      const twin = arrangements.get(keyOf(members, laid, true));
      const reflected = twin?.mirrors ? undefined : twin;
      const stem = `toutrun-joined-${members[0]!.id}`;
      let name = reflected ? reflectionName(reflected.name) : stem;
      for (let n = 2; !reflected && named.has(name); n++) name = `${stem}-${n}`;
      named.add(name);
      arrangement = {
        name,
        pieces: members,
        combinations: new Map(),
        placed: 0,
        ...(reflected ? { mirrors: { of: reflected, pieces: reflectedPieces(reflected.pieces, members) } } : {}),
      };
      arrangements.set(key, arrangement);
    }
    const palettes = members.map((m) => m.placement.use.palette);
    arrangement.combinations.set(JSON.stringify(palettes), palettes);
    arrangement.placed++;
    return arrangement;
  };
  const things = plans.map((plan, leg) =>
    [...plan.baked, ...plan.bands].map((thing) => {
      const members = thing.map((k) => placed[leg]![k]!);
      const laid = layPieces(members.map((m) => m.piece));
      return { thing, members, laid, arrangement: arranged(members, laid) };
    }),
  );

  /**
   * An arrangement's picture: its pieces laid at the original's own size and cropped, its colors their (piece, pen)
   * pairs in every combination it is drawn in (`joinedColors`), through the sprites' rules once, each piece's pen 10
   * clear where it is drawn with shadows allowed; a reflection its arrangement's picture mirrored. With what the report
   * says of it.
   */
  const picture = (a: Arrangement) => {
    const build = (a: Arrangement, combinations: readonly (readonly number[])[]) => {
      const laid = croppedPieces(layPieces(a.pieces.map((p) => p.piece)));
      const colors = joinedColors(
        laid,
        a.pieces.map((_, k) =>
          combinations.map((palettes) => ({
            name: paletteName(palettes[k]!),
            colors: boardColors(readSpritePalette(main, palettes[k]!).rgb555, TRANSPARENT_PENS.sega),
          })),
        ),
      );
      const marks = {
        pens: laid.pens,
        owner: laid.owner,
        pieces: a.pieces.map((p) => ({ shadowPen: p.placement.use.shades ? SHADOW_PEN : undefined })),
      };
      const texels = texelsAPixel(laid.fine, PIXEL_ASPECT);
      const grid = partsOnGrid(
        colors.picture,
        pictureBody(colors.picture, undefined, marks),
        texels.across,
        texels.down,
        colors.picture.height - 1,
      );
      if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
        throw contractUnmet(`${a.name} is larger than imageMasterTexels`);
      const point = { x: grid.width / 2 - 0.5, y: grid.anchorY };
      return { grid, point, colors, laid };
    };
    const own = a.mirrors?.of ?? a;
    const made = build(
      own,
      [...a.combinations.values()].map((palettes) => ownOrder(a, palettes)),
    );
    const mirrored = a.mirrors !== undefined;
    const indices = turned(made.grid.indices, made.grid.width, mirrored);
    const point = mirrored ? { ...made.point, x: made.grid.width - 1 - made.point.x } : made.point;
    const master = namedBoardMaster(a.name, made.grid, indices, point, made.colors.palettes);
    return {
      name: a.name,
      image: courseImageFile(master),
      extent: widthExtent(made.grid.width),
      report: {
        name: a.name,
        pieces: a.pieces.map((p) => `${p.id}${p.placement.use.units === 2 ? '' : `-u${p.placement.use.units}`}`),
        placements: a.placed,
        texels: [made.grid.width, made.grid.height],
        colors: made.colors.distinct,
        replaced: Math.round(made.colors.replaced * 1000) / 1000,
        parts: a.pieces.filter((p) => p.body !== null).length,
        rounded: made.laid.places.flatMap((place, k) =>
          place.off[0] || place.off[1] ? [{ piece: a.pieces[k]!.id, off: place.off }] : [],
        ),
      },
    };
  };
  /** The joined pictures, by name. */
  const pictures = new Map([...arrangements.values()].map((a) => [a.name, picture(a)]));

  /**
   * Leg `leg`'s placements by the plan: each thing one placement, written where its first piece in the document is (the
   * nearest, of pieces as near the first drawn), at its outer edges' middle, standing where a piece stands, else at its
   * lowest colored row's height, its pieces' bodies its parts; the pieces of its kept things as they are, a band drawn
   * among them between the pieces the original draws under and over it (`bandOrder`). With each joined thing's pieces'
   * course positions, for the Sections' check.
   */
  const unlayered = new Set<string>();
  const joinLeg = (leg: number) => {
    const [plan, placements] = [plans[leg]!, legs[leg]!];
    const joined = new Set(things[leg]!.flatMap(({ thing }) => thing));
    const out: PlacedObject[] = placements.filter((_, k) => !joined.has(k));
    const spans: (readonly [number, number])[] = [];
    for (const { thing, members, laid, arrangement } of things[leg]!) {
      const palettes = members.map((m) => m.placement.use.palette);
      const crop = croppedPieces(laid);
      const middle = crop.left + (crop.width * crop.fine) / 2;
      const stands = members.some((m) => !m.piece.floats);
      const [left, right] = pictures.get(arrangement.name)!.extent;
      const first = members.reduce((a, b) =>
        b.placement.g < a.placement.g || (b.placement.g === a.placement.g && b.placement.order < a.placement.order)
          ? b
          : a,
      );
      spans.push([Math.min(...members.map((m) => m.placement.g)), Math.max(...members.map((m) => m.placement.g))]);
      // A band among its kept thing's pieces: at an order between those drawn under it and those over it.
      const kept = plan.bands.includes(thing) ? plan.kept.find((t) => t.pieces.includes(thing[0]!)) : undefined;
      const order = kept ? bandOrder(thing, kept, (k) => placements[k]!.order) : null;
      if (kept && order === null) unlayered.add(members.map(planId).join('+'));
      out.push({
        ...first.placement,
        ...(order === null ? {} : { order }),
        x: middle,
        height: stands ? 0 : crop.top - crop.height * crop.fine * crop.aspect,
        body: null,
        joined: {
          image: arrangement.name,
          // Its palette's name as its picture names it: its shown pieces' in its drawing order, a reflection's as the
          // one it reflects is drawn.
          palette: arrangement.mirrors
            ? shownPaletteName(
                layPieces(arrangement.mirrors.of.pieces.map((p) => p.piece)).owner,
                ownOrder(arrangement, palettes).map(paletteName),
              )
            : shownPaletteName(laid.owner, palettes.map(paletteName)),
          // Each piece's body, at most as wide as the picture, whose columns its chosen lines may make a little
          // narrower than its colored pixels.
          parts: members.flatMap((m) =>
            m.body === null ? [] : [{ across: m.placement.x - middle, width: Math.min(m.body, right - left) }],
          ),
        },
      });
    }
    return { placed: out, spans };
  };

  return {
    /** Each leg's placements, its things joined, and those things' spans. */
    legs: legs.map((_, leg) => joinLeg(leg)),
    /** The joined pictures, by name, each with its extent across, metres. */
    pictures,
    /** The pieces' pictures' names a joined picture draws. */
    pieces: new Set([...arrangements.values()].flatMap((a) => a.pieces.map((p) => pictureName(p.placement.use)))),
    /** What the plan makes of each leg's things, by their pieces. */
    plan: plans.map((plan, leg) => {
      const pieces = (thing: readonly number[]) => thing.map((k) => planId(placed[leg]![k]!));
      return {
        baked: plan.baked.map(pieces),
        bands: plan.bands.map(pieces),
        kept: plan.kept.map((t) => ({ pieces: pieces(t.pieces), reused: t.reused })),
      };
    }),
    /** The bands whose layering among their kept things' pieces the original's cannot be kept. */
    unlayered: [...unlayered],
  };
}
