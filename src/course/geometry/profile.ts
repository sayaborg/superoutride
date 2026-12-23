import { lastStarted } from '../../core/math.js';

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
/**
 * PVI heights and the grades of their connecting tangents define the authoritative road. The knots are admitted: they
 * ascend strictly from 0 to the road's end, which carry no curve; a station past an end reads the tangent there.
 */
export class Profile implements ProfileReader {
  readonly knots: readonly ProfileKnot[];
  readonly #grades: readonly number[];
  readonly #scratch = { y: 0, dYdS: 0 };
  constructor(
    readonly courseLength: number,
    knots: readonly ProfileKnot[],
  ) {
    this.knots = Object.freeze(knots.map((knot) => Object.freeze({ ...knot })));
    this.#grades = Object.freeze(
      this.knots.slice(1).map((b, i) => (b.y - this.knots[i]!.y) / (b.s - this.knots[i]!.s)),
    );
  }
  sample(s: number): number {
    return this.sampleDifferential(s, this.#scratch).y;
  }
  sampleDifferential(s: number, out = { y: 0, dYdS: 0 }): ProfileSample {
    const i = lastStarted(0, this.knots.length - 1, (k) => this.knots[k]!.s, s);
    const next = this.knots[i + 1]!;
    const curveIndex = s < next.s - next.curveLength / 2 ? i : i + 1;
    const knot = this.knots[curveIndex]!;
    if (knot.curveLength > 0 && Math.abs(s - knot.s) <= knot.curveLength / 2) {
      const before = this.#grades[curveIndex - 1]!,
        after = this.#grades[curveIndex]!;
      const x = s - (knot.s - knot.curveLength / 2);
      out.y =
        knot.y - (before * knot.curveLength) / 2 + before * x + ((after - before) * x * x) / (2 * knot.curveLength);
      out.dYdS = before + ((after - before) * x) / knot.curveLength;
    } else {
      const a = this.knots[i]!,
        grade = this.#grades[i]!;
      out.y = a.y + grade * (s - a.s);
      out.dYdS = grade;
    }
    return out;
  }
}
