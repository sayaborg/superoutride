/**
 * TOP SPEED's things' pictures ([Its things](../../../docs/originals/top-speed/road-data.md#its-things)), each drawn
 * once for all its courses, and a thing's sprites of them.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import type { OriginalOutputs } from '../shared/conversion.js';
import { deckRow } from '../shared/band-boards.js';
import {
  mouthFaceName,
  topSpeedBands,
  topSpeedBoards,
  topSpeedFlatBoards,
  topSpeedMouthFaces,
  type MouthPair,
} from './top-speed-boards.js';
import type { TopSpeedHit } from './top-speed-objects.js';
import { ceilingMetres, CEILING_SCALE } from '../taito/cloud-ceiling.js';
import { STANDING_CURVE, type TopSpeedReads } from './top-speed-reads.js';
import type { BankThing, FlatThing, PostThing, SpawnedRun, StandingThing } from './top-speed-spawned.js';
import { BIG_SPRITE } from './top-speed-sprites.js';
import { FIXED_WIDTH, pixelLaterals, SCREEN_WIDE } from './top-speed-things.js';

/**
 * The rows over the road's farthest row at which a cloud bank comes out: its bottom is the screen's row 138 (0x18, S
 * 0x1670A, and 114 on, its curve's first height 0), the road's farthest 160.
 */
const BANK_ROWS = 22;

/**
 * A thing's body ([Chosen lines](../../../docs/originals/README.md#chosen-lines)), metres right of its lateral `at`:
 * each part of its hit (`hit`, laterals `metres` each) as wide as it is, at most its picture's colored columns
 * (`colored`, from its point), and, where a car meets it from its side of P alone, the part on that side alone; then
 * each part of the hits it holds beside its own (`posts`: a gate's right post's), within the picture's colored columns;
 * none where it has no hit.
 */
function bodyOf(
  hit: TopSpeedHit | null,
  at: number,
  metres: number,
  colored: readonly [number, number],
  posts: readonly { readonly hit: TopSpeedHit; readonly at: number }[],
) {
  const sided = (h: TopSpeedHit, from: number, a: number, b: number) =>
    !h.ownSide ? [a, b] : from >= 0 ? [Math.max(a, -at), b] : [a, Math.min(b, -at)];
  const width = (h: TopSpeedHit) => Math.min(2 * h.half * metres, colored[1] - colored[0]);
  const part = ([a, b]: readonly number[]) => (b! - a! > 1e-6 ? [{ across: (a! + b!) / 2, width: b! - a! }] : []);
  const parts = [
    ...(hit
      ? hit.middles.flatMap((m) => part(sided(hit, at, m * metres - width(hit) / 2, m * metres + width(hit) / 2)))
      : []),
    ...posts.flatMap((p) =>
      p.hit.middles.flatMap((m) => {
        const middle = p.at - at + m * metres;
        const [a, b] = sided(p.hit, p.at, middle - p.hit.half * metres, middle + p.hit.half * metres);
        return part([Math.max(a!, colored[0]), Math.min(b!, colored[1])]);
      }),
    ),
  ];
  return parts.length ? parts : null;
}

/** A picture of a thing as it stands: how far right of its thing's lateral and how high, metres, and its body. */
export interface ThingSprite {
  readonly image: string;
  readonly palette: string;
  readonly lateral: number;
  readonly groundOffset: number;
  readonly body: ReturnType<typeof bodyOf>;
}

/** The two sides of each tunnel's mouth of a road's things, one pair: the record and station they stand at. */
export function mouthsOf({ sub }: TopSpeedReads, things: SpawnedRun['own']) {
  const pixels = pixelLaterals(sub, STANDING_CURVE);
  const sides = things.filter((t) => t.kind === 'mouth');
  return sides.flatMap((left) => {
    if (left.side !== 'left') return [];
    const right = sides.find((t) => t.side === 'right' && t.record === left.record && t.ahead === left.ahead);
    if (!right) throw contractUnmet(`TOP SPEED's tunnel mouth at record ${left.record} has no right side`);
    const pair: MouthPair = { left: left.shown, right: right.shown, apart: (right.lateral - left.lateral) / pixels };
    return [{ record: left.record, ahead: left.ahead, lateral: (left.lateral + right.lateral) / 2, pair }];
  });
}

/** The pictures of everything `runs` put out, written to `outputs`: a thing's sprites, by its kind. */
export function topSpeedPictures(reads: TopSpeedReads, runs: readonly SpawnedRun[], outputs: OriginalOutputs) {
  const { art, metresAcross, rightOfP, standingPixel, flatPixel } = reads;
  const own = runs.flatMap((r) => r.own);
  const all = [...own, ...runs.flatMap((r) => r.beside.flat())];
  if (runs.flatMap((r) => r.beside.flat()).filter((t) => t.kind === 'mouth').length)
    throw contractUnmet("A tunnel's mouth stands beside a road not taken");
  const write = <T extends { readonly image: { readonly path: string; readonly bytes: Uint8Array } }>(
    pictures: T[],
  ) => {
    for (const { image } of pictures) outputs.file(image.path, image.bytes);
    return pictures;
  };
  const byIndex = <T extends { readonly index: number }>(pictures: T[]) => new Map(pictures.map((p) => [p.index, p]));

  // The standing things': a board, or an overpass's deck, a band across the road.
  const shownOf = (pick: (types: readonly number[]) => boolean) =>
    [...new Set(all.filter((t) => t.kind === 'standing').map((t) => t.shown))].filter((i) =>
      pick(art.thing(i).pieces.map((p) => p.type)),
    );
  const boards = byIndex(
    write(
      topSpeedBoards(
        art,
        shownOf((types) => types.some((t) => t !== SCREEN_WIDE)),
        standingPixel,
      ),
    ),
  );
  const bands = byIndex(
    write(
      topSpeedBands(
        art,
        shownOf((types) => types.includes(SCREEN_WIDE)),
        standingPixel,
        deckRow,
      ),
    ),
  );

  // The cloud banks': each descriptor's four pieces of a fixed width a band across the road, its picture's ragged edges
  // kept, at a ceiling's height and size.
  const bankBands = byIndex(
    write(
      topSpeedBands(
        art,
        [...new Set(own.filter((t) => t.kind === 'bank').map((t) => t.shown))],
        standingPixel * CEILING_SCALE,
        (pieces) => pieces.filter((p) => p.type === FIXED_WIDTH),
        true,
      ),
    ),
  );

  // The tunnels' mouths' ([Tunnels](../../../docs/originals/README.md#tunnels)): each record's left and right mouth one
  // face, as far apart as they stand, its window its opening between them.
  const pairs = new Map(runs.flatMap((r) => mouthsOf(reads, r.own)).map(({ pair }) => [mouthFaceName(pair), pair]));
  const faces = new Map(write(topSpeedMouthFaces(art, [...pairs.values()], standingPixel)).map((f) => [f.name, f]));

  // The ground patches' and water's, a descriptor's by its side, standing at their inner edges and repeating outward,
  // water's shore drawn once and its water repeating beyond it; and how many pieces each has.
  const flats = new Map(
    topSpeedFlatBoards(
      art,
      all
        .filter((t) => t.kind === 'water' || t.kind === 'patch')
        .map((t) => ({ index: t.shown, side: t.side, water: t.kind === 'water' })),
      flatPixel,
    ).map((f) => {
      write(f.boards);
      const xs = art.thing(f.index).pieces.map((piece) => piece.x);
      return [
        `${f.index} ${f.side}`,
        {
          ...f,
          pieces: xs.length,
          // Its inner edge, metres outward from its lateral: its pieces lie from its head's point, which its anchor
          // moves (S 0x166BA to 0x16792), a left variant's a piece outward, each then at its pixels.
          inner: (f.side > 0 ? Math.min(...xs) : -(Math.max(...xs) + BIG_SPRITE)) * flatPixel,
        },
      ];
    }),
  );
  const flatOf = (t: FlatThing) => flats.get(`${t.shown} ${t.side}`)!;

  return {
    faces,
    faceOf: (pair: MouthPair) => faces.get(mouthFaceName(pair))!,
    /** How many pieces a flat thing has, and its inner edge's lateral, metres right of its road's P. */
    flat: (t: FlatThing) => {
      const { pieces, inner } = flatOf(t);
      return { pieces, lateral: rightOfP(t.lateral) + t.side * inner };
    },
    /** A flat thing's sprites from its inner edge, with no body. */
    flatSprites: (t: FlatThing): readonly ThingSprite[] =>
      flatOf(t).boards.map((b) => ({
        image: b.name,
        palette: b.palette,
        lateral: t.side * b.apart,
        groundOffset: 0,
        body: null,
      })),
    /** A cloud bank's band across the road, with no body. */
    bankSprites: (t: BankThing): readonly ThingSprite[] => {
      const { name, palette, groundOffset } = bankBands.get(t.shown)!;
      return [{ image: name, palette, lateral: 0, groundOffset: ceilingMetres(BANK_ROWS) + groundOffset, body: null }];
    },
    /**
     * A standing thing's sprites: its picture, its hit and `posts` its body, none where null (the car never reaches
     * it); and its band across the road, floating, with none.
     */
    sprites: (t: StandingThing, posts: readonly PostThing[] | null): readonly ThingSprite[] => {
      const [board, band] = [boards.get(t.shown), bands.get(t.shown)];
      const bodyFor = (colored: readonly [number, number]) =>
        posts &&
        bodyOf(
          t.hit,
          rightOfP(t.lateral),
          metresAcross,
          colored,
          posts.map((p) => ({ hit: p.hit, at: rightOfP(p.lateral) })),
        );
      return [
        ...(board
          ? [{ image: board.name, palette: board.palette, lateral: 0, groundOffset: 0, body: bodyFor(board.colored) }]
          : []),
        ...(band
          ? [{ image: band.name, palette: band.palette, lateral: 0, groundOffset: band.groundOffset, body: null }]
          : []),
      ];
    },
  };
}
/** TOP SPEED's things' pictures. */
export type TopSpeedPictures = ReturnType<typeof topSpeedPictures>;
