/**
 * The heights of JALECO's driving board's roads ([Original road
 * data](../../../docs/original-road-data.md#profile-from-the-originals-screen), [CISCO HEAT road
 * data](../../../docs/cisco-heat-road-data.md#its-3d-road)): a road's 3D road, its straights and vertical arcs laid as
 * they are, its height, angle and level run along its positions.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import { ANGLE_RADIANS, type RoadProfileRecord } from './road-tables.js';

/** A 3D road laid as its arcs are: its height and its angle along its positions. */
export interface ArcRoad {
  /** Its height at position `s`, positions up, laid from its first record at height 0. */
  height(s: number): number;
  /** Its angle at position `s`, radians up, as its records give it, a jump where one starts at another angle. */
  angle(s: number): number;
  /** How far it runs level to position `s`, positions: its angle's cosines along it, laid from its first record. */
  run(s: number): number;
  /** The most its height departs from the table's where each record starts. */
  readonly departure: number;
}

/**
 * A road's 3D road to `end` laid as its arcs are: a straight at its record's angle, a vertical arc's
 * angle changing evenly along it by its length over its radius, up where its record rises; each record from its own
 * angle, so that where one starts at another angle than the record before ends at, the road kinks there.
 */
export function arcRoad(records: readonly RoadProfileRecord[], end: number): ArcRoad {
  if (!records.length || records[0]!.start !== 0) throw contractUnmet("A road's 3D road does not start at 0");
  const unit = ANGLE_RADIANS;
  const pieces: {
    readonly from: number;
    readonly height: number;
    readonly run: number;
    readonly angle: number;
    readonly bend: number;
  }[] = [];
  let [height, run] = [0, 0];
  records.forEach((r, i) => {
    const to = records[i + 1]?.start ?? end;
    if (!(to > r.start)) throw contractUnmet(`A profile record at ${r.start} has no length`);
    const angle = r.grade * unit;
    const piece = { from: r.start, height, run, angle, bend: r.radius ? (r.rising ? 1 : -1) / r.radius : 0 };
    pieces.push(piece);
    height = rise(piece, to - r.start) + height;
    run = level(piece, to - r.start) + run;
  });
  const pieceAt = (s: number) => {
    let lo = 0;
    for (let hi = pieces.length; hi - lo > 1;) {
      const mid = (lo + hi) >> 1;
      if (pieces[mid]!.from <= s) lo = mid;
      else hi = mid;
    }
    return pieces[lo]!;
  };
  const road = {
    height: (s: number) => {
      const p = pieceAt(s);
      return p.height + rise(p, s - p.from);
    },
    angle: (s: number) => {
      const p = pieceAt(s);
      return p.angle + p.bend * (s - p.from);
    },
    run: (s: number) => {
      const p = pieceAt(s);
      return p.run + level(p, s - p.from);
    },
  };
  const departure = Math.max(...records.map((r) => Math.abs(road.height(r.start) - (r.height - records[0]!.height))));
  return { ...road, departure };
}

/** A piece's level run over `d` positions from its start: its angle's cosine along a straight, along an arc its sines'. */
function level(piece: { readonly angle: number; readonly bend: number }, d: number): number {
  if (!piece.bend) return Math.cos(piece.angle) * d;
  return (Math.sin(piece.angle + piece.bend * d) - Math.sin(piece.angle)) / piece.bend;
}

/** A piece's rise over `d` positions from its start: its angle's sine along a straight, along an arc its cosines'. */
function rise(piece: { readonly angle: number; readonly bend: number }, d: number): number {
  if (!piece.bend) return Math.sin(piece.angle) * d;
  return (Math.cos(piece.angle) - Math.cos(piece.angle + piece.bend * d)) / piece.bend;
}
