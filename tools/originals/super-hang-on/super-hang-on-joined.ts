/**
 * SUPER HANG-ON's things of several pieces ([Things of several
 * pieces](../../../docs/originals/README.md#things-of-several-pieces), [SUPER HANG-ON road
 * data](../../../docs/originals/super-hang-on/road-data.md#things-of-several-pieces)): a gate's parts as one picture,
 * laid at the original's own size where its program places them where the bike's line draws them, named as met, built
 * from the ROMs' pixels once every course is laid.
 */
import { courseImageFile } from '../../graphics/sprite-import.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import {
  bandOrder,
  croppedPieces,
  joinedColors,
  joinPlan,
  layPieces,
  shownPaletteName,
  type JoinPiece,
  type Laid,
} from '../shared/joined-pictures.js';
import {
  boardColors,
  TRANSPARENT_PENS,
  namedBoardMaster,
  paletteName,
  texelsAPixel,
  turned,
} from '../shared/pixel-grid.js';
import { floats, partsOnGrid, tableKey } from '../shared/sprite-rules.js';
import { PIXEL_ASPECT } from '../sega-16/display.js';
import { pictureNames } from './super-hang-on-boards.js';
import {
  GATE_OBJECT,
  sizeList,
  spritePalette,
  spritePixels,
  type GateBringOut,
  type GatePart,
} from './super-hang-on-sprites.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** A gate's part as it comes out: its template, its object's number (27 on), its palette and its lift (road units). */
export interface ShownPart {
  readonly part: GatePart;
  readonly object: number;
  readonly palette: number;
  readonly lift: number;
}

/**
 * A gate's parts as `bringOut` shows them: each part's template, its object (27 on), its palette (the banner's the
 * bring-out's, the others' their templates', the signal's with its lamps off) and its lift (road units, `gateLift` a
 * part's lift unit).
 */
export const shownGateParts = (
  gates: readonly GatePart[],
  { parts, banner, palette: shown }: GateBringOut,
  gateLift: number,
): ShownPart[] =>
  parts.map((k) => {
    const part = gates[k]!;
    const palette = k === banner ? shown : part.palette;
    return { part, object: GATE_OBJECT + k, palette, lift: part.lift * gateLift };
  });

/** One arrangement of a gate's parts, named: its parts (drawing order) and the palette combinations it is drawn in. */
interface Arrangement {
  readonly name: string;
  readonly parts: readonly ShownPart[];
  readonly laid: Laid;
  readonly combinations: Map<string, readonly number[]>;
  placed: number;
}

/** The gates, as each comes out. */
export type GateKind = 'start' | 'check' | 'goal';

/**
 * A gate as it is placed ([Things of several
 * pieces](../../../docs/originals/README.md#things-of-several-pieces)): its parts; its things baked whole and its
 * bands, each its picture's name and palette, its outer edges' middle (metres right of P), its height (metres: on the
 * ground where a part stands, else its lowest colored row's) and its place in the gate's drawing order (a band's between
 * the parts the original draws under and over it, `bandOrder`, which there must be); and the parts left as they are, in
 * its objects' order.
 */
export interface Gate {
  readonly parts: readonly ShownPart[];
  readonly rest: readonly (ShownPart & { readonly order: number })[];
  readonly things: readonly {
    readonly image: string;
    readonly palette: string;
    readonly lateral: number;
    readonly height: number;
    readonly order: number;
  }[];
}

/**
 * SUPER HANG-ON's joining: `gate` a gate placed once more, `pictures` the joined pictures. A part's pixel is
 * `pixel` metres; the program draws a part `x` × `row` / `nearest` pixels across and its lift × `row` / `lift` up, each
 * cut toward 0 (`divs`, `divu`), `row` the bike's line, where they are drawn at their largest size.
 */
export function superHangOnJoining(
  main: Uint8Array,
  words: Uint16Array,
  pixel: number,
  pixelUnits: number,
  draws: { readonly row: number; readonly nearest: number; readonly lift: number },
  original: {
    /** Each gate's parts as it comes out. */
    readonly gates: Readonly<Record<GateKind, readonly ShownPart[]>>;
    /** Every other placement's picture (its name, mirrored or not) and whether it floats: the scenery, the crowd. */
    readonly others: readonly { readonly id: string; readonly floats: boolean }[];
  },
) {
  const arrangements = new Map<string, Arrangement>();
  const named = new Set<string>();
  const piecesNamed = new Set<string>();
  const pictureName = pictureNames(main);
  const nameOf = (part: ShownPart) => pictureName({ list: part.part.sprite, mirrored: part.part.mirrored });

  /** A part as a piece: its pixels as drawn, its left edge and bottom where the program draws it. */
  const pieceOf = (part: ShownPart): JoinPiece & { readonly id: string } => {
    const { width, pixels } = spritePixels(words, sizeList(main, part.part.sprite)[0]!);
    const height = pixels.length / width;
    const across = Math.trunc((part.part.x * draws.row) / draws.nearest);
    const up = Math.trunc((part.part.lift * draws.row) / draws.lift);
    return {
      id: nameOf(part),
      unit: 'gate',
      s: 0,
      pixels: { width, height, pixels: Uint8Array.from(turned([...pixels], width, part.part.mirrored)) },
      pixel,
      aspect: PIXEL_ASPECT,
      left: (across - width / 2) * pixel,
      bottom: up * pixel * PIXEL_ASPECT,
      floats: floats(part.lift, pixelUnits),
      joins: true,
      order: part.object,
    };
  };

  // The plan over the original ([Things of several
  // pieces](../../../docs/originals/README.md#things-of-several-pieces)): each gate's parts, and every other placement,
  // which joins nothing; a piece is its picture's name, mirrored or not.
  const kinds = ['start', 'check', 'goal'] as const;
  const gates = kinds.map((kind) => original.gates[kind].map((part) => ({ part, piece: pieceOf(part) })));
  const plans = joinPlan(
    gates.map((gate) => gate.map(({ piece }) => piece)),
    original.others,
  );

  /** Gate `g` joined by its plan, and the arrangements it stands in. */
  const joined = gates.map((gate, g) => {
    const plan = plans[g]!;
    const parts = gate.map(({ part }) => part),
      pieces = gate.map(({ piece }) => piece);
    const things = [...plan.baked, ...plan.bands];
    const inThings = new Set(things.flat());
    const order = (k: number) => parts[k]!.object;
    const thingOrder = (thing: readonly number[]) => {
      if (!plan.bands.includes(thing)) return order(thing[0]!);
      const kept = plan.kept.find((t) => t.pieces.includes(thing[0]!))!;
      const between = bandOrder(thing, kept, order);
      if (between === null) throw contractUnmet("A gate's band has no place among its parts' drawing order");
      return between;
    };
    const stood: Arrangement[] = [];
    const placed: Gate = {
      parts,
      rest: parts.flatMap((part, k) => (inThings.has(k) ? [] : [{ ...part, order: order(k) }])),
      things: things.map((thing) => {
        const members = thing.map((k) => parts[k]!);
        const laid = layPieces(thing.map((k) => pieces[k]!));
        const key = JSON.stringify(members.map((m, i) => [nameOf(m), laid.places[i]!.x, laid.places[i]!.y]));
        let arrangement = arrangements.get(key);
        if (!arrangement) {
          const stem = `shangon-joined-${tableKey(nameOf(members[0]!)).replace(/^shangon-/, '')}`;
          let name = stem;
          for (let n = 2; named.has(name); n++) name = `${stem}-${n}`;
          named.add(name);
          arrangement = {
            name,
            parts: members,
            laid,
            combinations: new Map(),
            placed: 0,
          };
          arrangements.set(key, arrangement);
          for (const m of members) piecesNamed.add(nameOf(m));
        }
        const palettes = members.map((m) => m.palette);
        const palette = shownPaletteName(laid.owner, palettes.map(paletteName));
        arrangement.combinations.set(palette, palettes);
        stood.push(arrangement);
        const crop = croppedPieces(laid);
        const stands = thing.some((k) => !pieces[k]!.floats);
        return {
          image: arrangement.name,
          palette,
          lateral: crop.left + (crop.width * crop.fine) / 2,
          height: stands ? 0 : crop.top - crop.height * crop.fine * crop.aspect,
          order: thingOrder(thing),
        };
      }),
    };
    return { placed, stood };
  });
  const gate = (kind: GateKind) => {
    const { placed, stood } = joined[kinds.indexOf(kind)]!;
    for (const arrangement of stood) arrangement.placed++;
    return placed;
  };

  /**
   * Each arrangement's picture: its parts laid at the original's own size and cropped, its colors their (part, pen)
   * pairs in every combination it is drawn in (`joinedColors`), through the sprites' rules once, every part's pen 10 a
   * color, as its hardware shades no pen (`SHADOW_PALETTE`); with what the report says of it.
   */
  const pictures = () =>
    [...arrangements.values()].map((a) => {
      const laid = croppedPieces(a.laid);
      const combinations = [...a.combinations.values()];
      const colors = joinedColors(
        laid,
        a.parts.map((_, k) =>
          combinations.map((palettes) => ({
            name: paletteName(palettes[k]!),
            colors: boardColors(spritePalette(main, palettes[k]!).slice(1), TRANSPARENT_PENS.sega),
          })),
        ),
      );
      const texels = texelsAPixel(laid.fine, PIXEL_ASPECT);
      const grid = partsOnGrid(
        colors.picture,
        colors.picture.pixels,
        texels.across,
        texels.down,
        colors.picture.height - 1,
      );
      if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
        throw contractUnmet(`${a.name} is larger than imageMasterTexels`);
      const point = { x: grid.width / 2 - 0.5, y: grid.anchorY };
      const master = namedBoardMaster(a.name, grid, grid.indices, point, colors.palettes);
      return {
        name: a.name,
        image: courseImageFile(master),
        report: {
          name: a.name,
          pieces: a.parts.map((part) => tableKey(nameOf(part)).replace(/^shangon-/, '')),
          placements: a.placed,
          texels: [grid.width, grid.height],
          colors: colors.distinct,
          replaced: Math.round(colors.replaced * 1000) / 1000,
          palettes: colors.palettes.map((p) => p.name),
          rounded: laid.places.flatMap((place, k) =>
            place.off[0] || place.off[1] ? [{ piece: nameOf(a.parts[k]!), off: place.off }] : [],
          ),
        },
      };
    });

  /** Each gate's plan, for the report: what is baked, its bands and its kept things with why. */
  const planned = () =>
    plans.map((plan, g) => {
      const names = (thing: readonly number[]) => thing.map((k) => gates[g]![k]!.piece.id);
      return {
        baked: plan.baked.map(names),
        bands: plan.bands.map(names),
        kept: plan.kept.map((t) => ({ pieces: names(t.pieces), reused: t.reused })),
      };
    });

  return { gate, pictures, planned, pieces: () => [...piecesNamed] };
}
