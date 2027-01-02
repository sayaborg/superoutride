/**
 * Where a course of TOP SPEED's lays what its records put out ([Its
 * things](../../../docs/originals/top-speed/road-data.md#its-things)): its own road's things and those beside its roads
 * not taken, each with its sprites, its water and ground patches as runs flat on the ground, and whether each record's
 * thing is placed, for the read account.
 */
import { round1, round3 } from '../shared/conversion.js';
import type { NotPlacedReason } from '../shared/read-account.js';
import { LANE_METRES } from '../shared/shared-constants.js';
import { RECORD_UNITS } from '../taito/course-records.js';
import { STEP_POSITIONS } from './top-speed-heights.js';
import type { TopSpeedHit } from './top-speed-objects.js';
import { mouthsOf, type ThingSprite, type TopSpeedPictures } from './top-speed-pictures.js';
import { RECORD_METRES } from './top-speed-plan.js';
import { P, type TopSpeedReads } from './top-speed-reads.js';
import { besideOffset, type TopSpeedRoad } from './top-speed-road-laid.js';
import { POSITION_METRES } from './top-speed-road.js';
import {
  postsOf,
  type FlatThing,
  type PostThing,
  type SpawnedRun,
  type StandingThing,
  type SpawnedThing,
} from './top-speed-spawned.js';
import { BIG_SPRITE } from './top-speed-sprites.js';

/** A thing as it stands: its station, its lateral right of P and its sprites. */
export interface PlacedThing {
  readonly s: number;
  readonly lateral: number;
  readonly sprites: readonly ThingSprite[];
}

/** Water's or a ground patch's run flat on the ground: its picture, by its descriptor, and how many pieces it has. */
export interface FlatRun {
  readonly kind: FlatThing['kind'];
  readonly side: 1 | -1;
  readonly shown: number;
  readonly pieces: number;
  readonly from: number;
  readonly to: number;
  /** Its inner edge, metres right of its road's P. */
  readonly lateral: number;
}

/** A record's thing's row of the read account, and whether it is placed or why not. */
export interface ThingOutcome {
  readonly table: SpawnedThing['table'];
  readonly outcome: NotPlacedReason | 'placed';
}

/** A flat run's piece's width: a piece's 128 pixels at the flat things' full size, metres. */
const flatPieceMetres = ({ flatPixel }: TopSpeedReads) => BIG_SPRITE * flatPixel;

/** Where hit `hit` of a thing at lateral `lateral` lies across, its parts' edges, metres right of its lateral's P. */
const hitAcross = (hit: TopSpeedHit, lateral: number, metres: number) =>
  hit.middles.map((m) => [lateral + m * metres - hit.half * metres, lateral + m * metres + hit.half * metres] as const);

/**
 * The course's own things: each at its station, its water and patches' runs joined where the next record's goes on
 * alike, and where roads merge each roadside thing clear of the lanes yet to close beside it (`outward`). On a road
 * beside its own that cars drive (K, 2026-12-21) no thing of its own stands, as no car is set down on a thing
 * (`placeTaken`): one whose feet lie across a road leaving as it is drawn, from its P outward over its lanes and its
 * edge, is left out (`off`), as is every one whose middle lies on the side a road merges from, along that road and a
 * record before it, so that the road is seen coming in.
 */
function ownThings(reads: TopSpeedReads, pictures: TopSpeedPictures, road: TopSpeedRoad, things: SpawnedRun['own']) {
  const { metresAcross, rightOfP, across } = reads;
  const { back, besides, length, lanesBeside, lanesSet, stationOf } = road;
  const merges = road.run.merging.length > 0;
  const flats: FlatRun[] = [];
  // REJOINED's ground patches lie as far out on the left as on the right: the sand's and the grass's left pictures stand
  // a piece further out than the right's, where the sand grains' does not.
  const flatOf = (t: FlatThing) => {
    const flat = pictures.flat(t);
    return merges && t.kind === 'patch' ? { ...flat, lateral: rightOfP(t.lateral) } : flat;
  };
  for (const t of things.filter((t) => t.kind === 'water' || t.kind === 'patch')) {
    const from = back + t.record * RECORD_METRES;
    const run = { kind: t.kind, side: t.side, shown: t.shown, ...flatOf(t), from, to: from + RECORD_METRES };
    const alike = (w: FlatRun) => w.side === run.side && w.kind === run.kind && w.shown === run.shown;
    const last = flats.findIndex((w) => alike(w) && Math.abs(w.to - from) < 1e-6 && w.lateral === run.lateral);
    if (last >= 0) flats[last] = { ...flats[last]!, to: run.to };
    else if (!flats.some((w) => alike(w) && from >= w.from - 1e-6 && from < w.to - 1e-6)) flats.push(run);
  }
  const posts = postsOf(things);
  const mouths = mouthsOf(reads, things).map((m) => ({
    ...m,
    s: stationOf(m),
    lateral: rightOfP(m.lateral),
    face: pictures.faceOf(m.pair),
  }));
  // REJOINED's masks close lanes beside things its original placed by narrower roads: each keeps its distance from the
  // road's edge as drawn, further out by what its side's lanes have yet to close.
  const outward = (t: StandingThing, s: number) => {
    if (!merges) return 0;
    const right = t.lateral >= P;
    return (right ? 1 : -1) * Math.max(0, lanesBeside(s, right) - lanesSet(t.record, right) * LANE_METRES);
  };
  // What stands on the ground, where across: its hit's parts, or its lateral where it has none.
  const standing = [
    ...things
      .filter((t) => t.kind === 'standing')
      .map((t) => {
        const s = stationOf(t);
        const lateral = rightOfP(t.lateral) + (t.table === 'roadside' ? outward(t, s) : 0);
        return {
          s,
          lateral,
          feet: t.hit ? hitAcross(t.hit, lateral, metresAcross) : [[lateral, lateral] as const],
          record: t.record,
          sprites: pictures.sprites(t, posts.get(t) ?? []),
        };
      }),
    // Its tunnels' mouths, each its face at the middle between its two things, with no body.
    ...mouths.map(({ s, lateral, record, face }) => ({
      s,
      lateral,
      feet: [[lateral, lateral] as const],
      record,
      sprites: [{ image: face.name, palette: face.palette, lateral: 0, groundOffset: 0, body: null }],
    })),
  ].sort((a, b) => a.s - b.s);
  const onDriven = (t: (typeof standing)[number]) =>
    besides.some(({ n, from, to }) => {
      if (!n.driven) return false;
      const sign = n.beside === 'right' ? 1 : -1;
      if ('to' in n) return t.s > from - RECORD_METRES && t.s < to && sign * t.lateral > 0;
      if (!(t.s > from && t.s < to)) return false;
      const inner = sign * besideOffset(n, t.s - from);
      return t.feet.some(([a, b]) => {
        const [x, y] = sign > 0 ? [a, b] : [-b, -a];
        return y >= inner && x <= inner + n.lanes * LANE_METRES + across.edge;
      });
    });
  const off = standing.filter(onDriven);
  const banks = things
    .filter((t) => t.kind === 'bank')
    .map((t) => ({
      s: stationOf(t),
      lateral: rightOfP(t.lateral),
      sprites: pictures.bankSprites(t),
    }));
  // Its overpasses, each from its near deck to its far one, their tunnel lines beginning and ending the dark road; and
  // their undersides, each its far deck again midway between the two.
  const decks = things.filter((t) => t.kind === 'standing');
  const overpasses = decks.flatMap((near) => {
    const far = near.line === 1 && decks.find((t) => t.line === 2 && t.record === near.record);
    return far ? [{ from: stationOf(near), to: stationOf(far), far }] : [];
  });
  const undersides = overpasses.map(({ from, to, far }) => ({
    s: (from + to) / 2,
    lateral: rightOfP(far.lateral),
    sprites: pictures.sprites(far, null),
  }));
  const patches = things
    .filter((t) => t.kind === 'water' || t.kind === 'patch')
    .map((t) => ({
      s: stationOf(t),
      lateral: flatOf(t).lateral,
      sprites: pictures.flatSprites(t),
    }));
  // The posts whose hits lie wholly beyond their gates' pictures, and so add no part to their bodies.
  const partsOf = (gate: StandingThing, held: readonly PostThing[]) =>
    pictures.sprites(gate, held).flatMap((sprite) => sprite.body ?? []).length;
  const beyond = new Set<SpawnedThing>(
    [...posts].flatMap(([gate, held]) => held.filter((post) => partsOf(gate, [post]) === partsOf(gate, []))),
  );
  // Its flat things are the ground's Strips and pictures, a post a part of its gate's body.
  const outcomes = things.map((t): ThingOutcome => {
    const s = stationOf(t);
    const onCourse = s >= 0 && s <= length ? 'placed' : 'off-course';
    const { kind, table } = t;
    if (kind === 'empty' || kind === 'unread') return { table, outcome: kind };
    if (onCourse === 'placed' && beyond.has(t)) return { table, outcome: 'empty' };
    return { table, outcome: kind === 'water' || kind === 'patch' ? 'placed' : onCourse };
  });
  return {
    flats,
    mouths,
    /** Its gates, each its two posts' hits one body. */
    gates: posts.size,
    overpasses,
    standing,
    off,
    banks,
    placed: [...standing.filter((t) => !off.includes(t)), ...undersides, ...patches, ...banks],
    outcomes,
  };
}

/**
 * The things beside its roads not taken that lie on them as they are drawn, each at its lateral from its road's P as it
 * slides away, with no body: the car, held within its limits, reaches none. One whose hit, or whose water or patch, lies
 * within the limits is reported (`reached`); `clear` how far the nearest of them lies beyond the limits, metres. A post
 * draws nothing there and has no body to be part of; no bank is drawn there.
 */
function thingsBeside(
  reads: TopSpeedReads,
  pictures: TopSpeedPictures,
  { along, besides }: TopSpeedRoad,
  things: SpawnedRun['beside'],
) {
  const { metresAcross, rightOfP } = reads;
  const pieceMetres = flatPieceMetres(reads);
  let clear = Infinity;
  const within = (s: number, a: number, b: number) => {
    const limits = along.find((x) => s < x.to - 1e-9) ?? along.at(-1)!;
    const inside = Math.min(b, limits.right) - Math.max(a, limits.left);
    clear = Math.min(clear, -inside);
    return inside > 1e-6;
  };
  const reached: { at: number; lateral: number; image: string }[] = [];
  const roads = things.map((spawned, j) => {
    const { n, from, to } = besides[j]!;
    const alongOf = (t: SpawnedThing) => t.record * RECORD_UNITS + t.ahead;
    const drawn = (t: SpawnedThing) => alongOf(t) <= n.steps * STEP_POSITIONS;
    const starts = (t: SpawnedThing) => from + t.record * RECORD_METRES;
    const shown = spawned.filter(drawn);
    const placedAt = (t: SpawnedThing, lateral: number, sprites: readonly ThingSprite[]): PlacedThing => {
      const d = alongOf(t) * POSITION_METRES;
      return { s: from + d, lateral: besideOffset(n, d) + lateral, sprites };
    };
    const standing = shown
      .filter((t) => t.kind === 'standing')
      .map((t) => {
        const placed = placedAt(t, rightOfP(t.lateral), pictures.sprites(t, null));
        if (t.hit && hitAcross(t.hit, placed.lateral, metresAcross).some(([a, b]) => within(placed.s, a, b)))
          reached.push({
            at: round1(placed.s),
            lateral: round3(placed.lateral),
            image: placed.sprites[0]?.image ?? '',
          });
        return placed;
      });
    // Their water and ground patches over their records on the road as drawn.
    const flats = new Map<string, FlatRun>();
    for (const t of shown.filter((t) => t.kind === 'water' || t.kind === 'patch')) {
      const { pieces, lateral } = pictures.flat(t);
      const key = [t.record, t.side, t.kind, t.shown].join();
      if (!flats.has(key) && starts(t) < to - 1e-6)
        flats.set(key, {
          kind: t.kind,
          side: t.side,
          shown: t.shown,
          pieces,
          lateral,
          from: starts(t),
          to: Math.min(to, from + (t.record + 1) * RECORD_METRES),
        });
    }
    for (const w of flats.values())
      for (const s of [w.from, w.to]) {
        const edge = besideOffset(n, s - from) + w.lateral;
        const reach = w.kind === 'water' ? Infinity : w.pieces * pieceMetres;
        if (w.side > 0 ? within(s, edge, edge + reach) : within(s, edge - reach, edge))
          reached.push({ at: round1(s), lateral: round3(edge), image: w.kind });
      }
    const outcomes = spawned.map((t): ThingOutcome => {
      const { kind, table } = t;
      if (!drawn(t)) return { table, outcome: 'off-course' };
      if (kind === 'water' || kind === 'patch')
        return { table, outcome: starts(t) < to - 1e-6 ? 'placed' : 'off-course' };
      if (kind === 'bank' || kind === 'unread') return { table, outcome: 'unread' };
      return { table, outcome: kind === 'post' || kind === 'empty' ? 'empty' : 'placed' };
    });
    const patches = shown
      .filter((t) => t.kind === 'water' || t.kind === 'patch')
      .map((t) => placedAt(t, pictures.flat(t).lateral, pictures.flatSprites(t)));
    return { standing, flats: [...flats.values()], patches, outcomes };
  });
  return {
    /** Each road's water and patches, by its index. */
    flats: roads.map((r) => r.flats),
    standing: roads.flatMap((r) => r.standing),
    patches: roads.flatMap((r) => r.patches),
    outcomes: roads.flatMap((r) => r.outcomes),
    reached,
    clear,
  };
}

/** Everything `spawned` places on course `road`. */
export function placeTopSpeedThings(
  reads: TopSpeedReads,
  pictures: TopSpeedPictures,
  road: TopSpeedRoad,
  spawned: SpawnedRun,
) {
  const own = ownThings(reads, pictures, road, spawned.own);
  const beside = thingsBeside(reads, pictures, road, spawned.beside);
  return {
    own,
    beside,
    /** All its things, in station order. */
    things: [...own.placed, ...beside.standing, ...beside.patches].sort(
      (a: PlacedThing, b: PlacedThing) => a.s - b.s || a.lateral - b.lateral,
    ),
    outcomes: [...own.outcomes, ...beside.outcomes],
  };
}
/** What a course of TOP SPEED's lays. */
export type TopSpeedPlaced = ReturnType<typeof placeTopSpeedThings>;
