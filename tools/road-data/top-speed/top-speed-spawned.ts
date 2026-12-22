/**
 * The things TOP SPEED's sub program puts out along a course and along the roads not taken beside it ([Its
 * things](../../../docs/top-speed-road-data.md#its-things)), each read once as what it is: its picture as shown and its
 * kind, by which its pictures, its places and its row of the read account follow.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import { RECORD_UNITS } from '../taito/course-records.js';
import { FLAT_CURVE, P, STANDING_CURVE, type TopSpeedReads } from './top-speed-reads.js';
import { branchRecords, stagePast, topSpeedPlacements, type TopSpeedHit } from './top-speed-objects.js';
import type { TopSpeedPlacement } from './top-speed-objects.js';
import { recordsPastGoal, STAGES, type TopSpeedRecord } from './top-speed-road.js';
import type { TopSpeedRun } from './top-speed-run.js';
import { FIXED_WIDTH, thingSight } from './top-speed-things.js';

/** The records a thing is spawned ahead of the camera (S 0x65C6). */
const SPAWN_AHEAD = 5;

/** A hit about the lateral `lateral` (P 0x8000). */
export interface PlacedHit {
  readonly hit: TopSpeedHit;
  readonly lateral: number;
}

interface Spawned {
  /** The record it is put out by, along its road, its positions into it and its lateral (P 0x8000). */
  readonly record: number;
  readonly ahead: number;
  readonly lateral: number;
  /** Its picture's descriptor: the next one's where it stands left of P and has one (S 0x16634 to 0x1664A). */
  readonly shown: number;
  /** The table that puts it out, a row of the read account. */
  readonly table: 'roadside' | 'events' | 'banks';
}

/** Water or a ground patch: flat on the ground from its inner edge outward, right of P 1, left -1. */
export type FlatThing = Spawned & { readonly kind: 'water' | 'patch'; readonly side: 1 | -1 };
/** A cloud bank, a band across the view over the road. */
export type BankThing = Spawned & { readonly kind: 'bank' };
/** A side of a tunnel's mouth, met by no car (its walls its limits). */
export type MouthThing = Spawned & { readonly kind: 'mouth'; readonly side: 'left' | 'right' };
/** A thing that stands beside or over the road, its hit, and its tunnel line (`TopSpeedThing.line`). */
export type StandingThing = Spawned & {
  readonly kind: 'standing';
  readonly hit: TopSpeedHit | null;
  readonly line: number;
};
/** A hit of no picture: a gate's right post, part of the body of the thing its record stands across P (`posts`). */
export type PostThing = Spawned & { readonly kind: 'post'; readonly hit: TopSpeedHit };
/** A thing that draws nothing and that no car meets, and one the conversion does not read (its size curve no one's). */
export type NoThing = Spawned & { readonly kind: 'empty' | 'unread' };
export type SpawnedThing = FlatThing | BankThing | MouthThing | StandingThing | PostThing | NoThing;

/** What a road of TOP SPEED's puts out: its own things, and those of each of its roads leaving, by its index. */
export interface SpawnedRun {
  readonly own: readonly SpawnedThing[];
  readonly beside: readonly (readonly SpawnedThing[])[];
}

/** A thing's kind's things alone. */
export const ofKind = <K extends SpawnedThing['kind']>(things: readonly SpawnedThing[], ...kinds: K[]) =>
  things.filter((t): t is Extract<SpawnedThing, { kind: K }> => (kinds as readonly string[]).includes(t.kind));

/** Placement `p` put out by record `record`, as what it is. */
function spawnedThing(thing: TopSpeedReads['art']['thing'], p: TopSpeedPlacement, record: number): SpawnedThing {
  const shown = thing(p.index).leftVariant && p.lateral < P ? p.index + 1 : p.index;
  const { curve, pieces } = thing(shown);
  const spawned: Spawned = {
    record,
    ahead: p.ahead,
    lateral: p.lateral,
    shown,
    table: p.roadside ? 'roadside' : p.bank ? 'banks' : 'events',
  };
  if (p.water) return { ...spawned, kind: 'water', side: p.water === 'right' ? 1 : -1 };
  if (p.flat) {
    if (curve !== FLAT_CURVE || !pieces.length || pieces.some((x) => x.type !== FIXED_WIDTH))
      throw contractUnmet(`TOP SPEED's flat thing ${shown} is not pieces of a fixed width on the flat things' curve`);
    return { ...spawned, kind: 'patch', side: p.lateral < P ? -1 : 1 };
  }
  if (p.bank) return { ...spawned, kind: 'bank' };
  if (!pieces.length) return p.hit ? { ...spawned, kind: 'post', hit: p.hit } : { ...spawned, kind: 'empty' };
  if (curve !== STANDING_CURVE) return { ...spawned, kind: 'unread' };
  if (p.mouth) return { ...spawned, kind: 'mouth', side: p.mouth };
  return { ...spawned, kind: 'standing', hit: p.hit, line: thing(p.index).line };
}

/**
 * What each run puts out: a record's things by the camera's record five behind it (its section, for a gantry), in the
 * color set of the record before the camera's: the main program writes the word from its section (M 0x48DE to 0x48EA),
 * which on the frame the camera enters a section still holds the section before's. The start puts out the camera's
 * record and the four ahead at once (S 0x666A to 0x66BC), then a record's as the camera enters the record five behind
 * it (S 0x6596 to 0x65D0): the camera, starting in record 0, never puts out record 5's. On past its goal, as far as a
 * thing is drawn from it, the records of the block after the fifth stage's, put out by the stage after the fifth and
 * its section 0 (`past`). A road leaving's are its branch's first records' (`branchRecords`), the camera then in the
 * fork's section.
 */
export function topSpeedSpawning({ sub, colorSet, art }: TopSpeedReads) {
  const place = topSpeedPlacements(sub);
  const past: readonly TopSpeedRecord[] = recordsPastGoal(sub).slice(0, thingSight(sub) / RECORD_UNITS);
  const pastThings = past.map((record) => ({ record, stage: stagePast(sub, STAGES - 1), section: 0 }));
  const branched = branchRecords(sub);
  const spawn = ({ records, leaving }: TopSpeedRun): SpawnedRun => {
    const own = [...records, ...pastThings];
    /** The things of `r`, record `i` of its road, put out as the course's record `ahead` is five ahead. */
    const put = (r: (typeof own)[number], i: number, ahead: number) => {
      const camera = own[Math.max(0, ahead - SPAWN_AHEAD)]!;
      const set = own[Math.max(0, ahead - SPAWN_AHEAD - 1)]!;
      return place(r.record, r.stage, r.section, camera.section, colorSet(set.stage, set.section)).map((p) =>
        spawnedThing(art.thing, p, i),
      );
    };
    return {
      own: own.flatMap((r, i) => (i === SPAWN_AHEAD ? [] : put(r, i, i))),
      beside: leaving.map((n) =>
        n.records.slice(0, branched).flatMap((record, i) => put({ ...n, record }, i, n.from + i)),
      ),
    };
  };
  return { past, spawn };
}

/** The hits of no picture of a road's things `things`, each by the thing its record stands at its station across P. */
export function postsOf(things: readonly SpawnedThing[]) {
  const standing = ofKind(things, 'standing', 'mouth');
  const posts = new Map<SpawnedThing, PlacedHit[]>();
  for (const post of ofKind(things, 'post')) {
    const gate = standing.find(
      (t) => t.record === post.record && t.ahead === post.ahead && t.lateral < P !== post.lateral < P,
    );
    if (!gate) throw contractUnmet(`TOP SPEED's hit of no picture at record ${post.record} has no thing across P`);
    posts.set(gate, [...(posts.get(gate) ?? []), { hit: post.hit, lateral: post.lateral }]);
  }
  return posts;
}
