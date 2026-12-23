/**
 * The heights of JALECO's driving board's roads ([Original road
 * data](../../../docs/originals/README.md#profile-from-the-originals-screen), [CISCO HEAT road
 * data](../../../docs/originals/cisco-heat/road-data.md#its-3d-road)): a road's 3D road, its straights and vertical
 * arcs laid as they are, its height, angle and level run along its positions.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import { ANGLE_RADIANS, type RoadProfileRecord } from './road-tables.js';

/**
 * Where a record starts, the difference between its angle and the angle the record before reaches there by its own
 * radius is either its table's rounding or a kink. Its angles are whole units of `ANGLE_RADIANS` and an arc's end angle
 * is not, so the rounding leaves differences of no more than `ROUNDING_ANGLE` (CISCO HEAT's at most 0.0145°); its
 * kinks are `LEAST_KINK` or more (CISCO HEAT's least about 10°). Any bound between parts them alike: `KINK_ANGLE` is
 * where they are parted, and a difference between the two stops the conversion.
 */
const ROUNDING_ANGLE = (0.02 * Math.PI) / 180;
const LEAST_KINK = (3 * Math.PI) / 180;
const KINK_ANGLE = (0.1 * Math.PI) / 180;

/** A 3D road laid as its arcs are: its height and its angle along its positions. */
export interface ArcRoad {
  /** Its height at position `s`, positions up, laid from its first record at height 0. */
  height(s: number): number;
  /** Its angle at position `s`, radians up, past a kink there where `past` (else before it). */
  angle(s: number, past?: boolean): number;
  /** How far it runs level to position `s`, positions: its angle's cosines along it, laid from its first record. */
  run(s: number): number;
  /** Its kinks: where a record starts, positions, and its angle's change there, radians. */
  readonly kinks: readonly { readonly at: number; readonly change: number }[];
  /** The most its height departs from the table's where each record starts. */
  readonly departure: number;
}

/**
 * A road's 3D road to `end` laid as its records give it ([its 3D
 * road](../../../docs/originals/cisco-heat/road-data.md#its-3d-road)): its angle continuous but at its kinks, each
 * record's changing evenly along it from its own angle to the angle the next starts at; where the next starts a kink
 * away from the angle the record's own radius reaches (`KINK_ANGLE`), it bends at its own radius, up where it rises,
 * and the road kinks there; the last bends at its own radius.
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
  const kinks: { at: number; change: number }[] = [];
  let [height, run] = [0, 0];
  records.forEach((r, i) => {
    const next = records[i + 1];
    const to = next?.start ?? end;
    if (!(to > r.start)) throw contractUnmet(`A profile record at ${r.start} has no length`);
    const angle = r.grade * unit;
    const own = r.radius ? (r.rising ? 1 : -1) / r.radius : 0;
    const change = next ? next.grade * unit - (angle + own * (to - r.start)) : 0;
    if (Math.abs(change) > ROUNDING_ANGLE && Math.abs(change) < LEAST_KINK)
      throw contractUnmet(
        `A profile record at ${to} starts ${(change * 180) / Math.PI}° from where the one before reaches: a kink or not`,
      );
    const kink = Math.abs(change) >= KINK_ANGLE;
    if (kink) kinks.push({ at: to, change });
    const bend = next && !kink ? (next.grade * unit - angle) / (to - r.start) : own;
    const piece = { from: r.start, height, run, angle, bend };
    pieces.push(piece);
    height = rise(piece, to - r.start) + height;
    run = level(piece, to - r.start) + run;
  });
  // The piece at `s`, the one before where `s` starts one and `past` is false.
  const pieceAt = (s: number, past = true) => {
    let lo = 0;
    for (let hi = pieces.length; hi - lo > 1;) {
      const mid = (lo + hi) >> 1;
      if (past ? pieces[mid]!.from <= s : pieces[mid]!.from < s) lo = mid;
      else hi = mid;
    }
    return pieces[lo]!;
  };
  const road = {
    height: (s: number) => {
      const p = pieceAt(s);
      return p.height + rise(p, s - p.from);
    },
    angle: (s: number, past = true) => {
      const p = pieceAt(s, past);
      return p.angle + p.bend * (s - p.from);
    },
    run: (s: number) => {
      const p = pieceAt(s);
      return p.run + level(p, s - p.from);
    },
  };
  const departure = Math.max(...records.map((r) => Math.abs(road.height(r.start) - (r.height - records[0]!.height))));
  return { ...road, kinks, departure };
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
