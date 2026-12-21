import { courseBoundaryAt, type CompiledBoundary } from './course-boundaries.js';

/** The road not taken at a parting: its edges, all running from its Section's start, to where the first of them ends. */
export interface RoadNotTaken {
  readonly edges: readonly CompiledBoundary[];
  readonly end: number;
}

/** A parting at its Section's start: the side this course's road takes there, and the road not taken. */
export interface CompiledParting {
  readonly side: 'left' | 'right';
  readonly roadNotTaken: RoadNotTaken;
}

/** The middle of a road not taken at native station `s`: halfway between its outermost edges there (native lateral). */
export function roadNotTakenMiddle({ edges }: RoadNotTaken, s: number): number {
  const laterals = edges.map((edge) => courseBoundaryAt(edge, s));
  return (Math.min(...laterals) + Math.max(...laterals)) / 2;
}
