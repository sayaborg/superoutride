/**
 * An original's road path P laid in the world ([Original road
 * data](../../../docs/originals/README.md#plan-from-a-heading-table)): its straights and arcs one after another from
 * the course's entry, a station a distance along it.
 */

/** A pose in a plane: its position (metres, or a table's positions) and heading, radians counterclockwise from +x. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
}

/** A piece of P: a straight (`turn` 0), or an arc turning `turn` radians (left positive), `length` metres. */
export interface PathPiece {
  readonly length: number;
  readonly turn: number;
}

/** An element of P: a piece from `start`, the lengths before it, metres along P. */
export interface PathElement extends PathPiece {
  readonly start: number;
}

/** P: its elements from the entry, facing +y. */
export class CoursePath {
  readonly length: number;
  readonly elements: readonly PathElement[];
  /** Each element's pose where it starts. */
  private readonly poses: readonly Pose[];
  /** P laid from `pieces` in order, straights one after another one straight. */
  constructor(pieces: readonly PathPiece[]) {
    const joined: PathPiece[] = [];
    for (const piece of pieces) {
      const last = joined.at(-1);
      if (last && last.turn === 0 && piece.turn === 0)
        joined[joined.length - 1] = { ...last, length: last.length + piece.length };
      else joined.push(piece);
    }
    let start = 0;
    this.elements = joined.map((piece) => {
      const element = { start, length: piece.length, turn: piece.turn };
      start += piece.length;
      return element;
    });
    this.length = start;
    const poses: Pose[] = [{ x: 0, y: 0, heading: Math.PI / 2 }];
    for (const e of this.elements) poses.push(advanced(poses.at(-1)!, e.turn, e.length));
    this.poses = poses;
  }

  /** The element holding `u` metres along P (the later at a joint), and its index. */
  private at(u: number): { e: PathElement; k: number } {
    let [lo, hi] = [0, this.elements.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.elements[mid]!.start <= u) lo = mid;
      else hi = mid - 1;
    }
    return { e: this.elements[lo]!, k: lo };
  }

  /** P's pose `u` metres along it. */
  pose(u: number): Pose {
    const { e, k } = this.at(u);
    return advanced(this.poses[k]!, (e.turn * (u - e.start)) / e.length, u - e.start);
  }

  /** The point `lateral` metres right of P `u` metres along it. */
  aside(u: number, lateral: number): Pose {
    const p = this.pose(u);
    return { x: p.x + lateral * Math.sin(p.heading), y: p.y - lateral * Math.cos(p.heading), heading: p.heading };
  }
}

/** Pose `p` taken `d` on, turning `turn` radians evenly over them: by its chord, whose length holds at any curvature. */
export function advanced(p: Pose, turn: number, d: number): Pose {
  const chord = turn === 0 ? d : (2 * Math.sin(turn / 2) * d) / turn;
  return {
    x: p.x + chord * Math.cos(p.heading + turn / 2),
    y: p.y + chord * Math.sin(p.heading + turn / 2),
    heading: p.heading + turn,
  };
}
