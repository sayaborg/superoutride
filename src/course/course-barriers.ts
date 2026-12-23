/**
 * A line vehicles cannot cross, the whole Section long: a course limit along the outer edge of the covered material.
 * `keep` is the side it keeps vehicles on (+1 right of the line, −1 left).
 */
export interface CourseBarrierLine {
  readonly keep: -1 | 1;
  /** The line's lateral at Section station `s`. */
  lateralAt(s: number): number;
  /** Its lateral change per metre of station at `s`: a slanted line moves across a vehicle travelling along the road. */
  slopeAt(s: number): number;
}
