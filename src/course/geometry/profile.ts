import { compileStationSequence, stationSequenceChainage, stationIndexAt } from './station-sequence.js';

export interface ProfileKnot {
  readonly s: number;
  readonly y: number;
  readonly curveLength: number;
}
export interface ProfileSample {
  y: number;
  dYdS: number;
}
export interface ProfileReader {
  readonly knots: readonly ProfileKnot[];
  sample(s: number): number;
  sampleDifferential(s: number, out?: ProfileSample): ProfileSample;
}
/** PVI heights and the grades of their connecting tangents define the authoritative road. */
export class Profile implements ProfileReader {
  readonly knots: readonly ProfileKnot[];
  readonly #grades: readonly number[];
  readonly #scratch = { y: 0, dYdS: 0 };
  constructor(
    readonly courseLength: number,
    knots: readonly ProfileKnot[],
  ) {
    this.knots = compileStationSequence(knots, {
      length: courseLength,
      chainage: 's',
      endNode: true,
    });
    this.#grades = Object.freeze(
      this.knots.slice(1).map((b, i) => (b.y - this.knots[i]!.y) / (b.s - this.knots[i]!.s)),
    );
  }
  sample(s: number): number {
    return this.sampleDifferential(s, this.#scratch).y;
  }
  sampleDifferential(s: number, out = { y: 0, dYdS: 0 }): ProfileSample {
    const local = stationSequenceChainage(s, this.courseLength);
    const i = Math.min(this.knots.length - 2, stationIndexAt(this.knots, 's', local));
    const next = this.knots[i + 1]!;
    const curveIndex = local < next.s - next.curveLength / 2 ? i : i + 1;
    const knot = this.knots[curveIndex]!;
    if (knot.curveLength > 0 && Math.abs(local - knot.s) <= knot.curveLength / 2) {
      const before = this.#grades[curveIndex - 1]!,
        after = this.#grades[curveIndex]!;
      const x = local - (knot.s - knot.curveLength / 2);
      out.y =
        knot.y - (before * knot.curveLength) / 2 + before * x + ((after - before) * x * x) / (2 * knot.curveLength);
      out.dYdS = before + ((after - before) * x) / knot.curveLength;
    } else {
      const a = this.knots[i]!,
        grade = this.#grades[i]!;
      out.y = a.y + grade * (local - a.s);
      out.dYdS = grade;
    }
    return out;
  }
}
