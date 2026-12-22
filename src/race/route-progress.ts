import type { RoadPosition } from '../course/course-route.js';
import {
  routeCrossingFraction,
  type createRouteCrossSections,
  type RouteRaceLine,
} from '../course/route-cross-sections.js';

export interface RouteRaceEvent {
  readonly landmark: RouteRaceLine['landmark'];
  readonly kind: RouteRaceLine['kind'];
  readonly lap: number;
  readonly u: number;
  readonly finish: boolean;
}
/**
 * Linear and circuit races consume the same ordered route lines. A competitor awaits only the
 * lines after the place it begins at (`initial`), its grid slot or where it appears on the road. Each step proposes the lines its motion crossed, in route
 * order, and accepts none: its owner accepts them one at a time, in that order, for as long as the race runs.
 */
export function createRouteProgress(lines: ReturnType<typeof createRouteCrossSections>, initial: RoadPosition) {
  const state = {
    /** The line it must cross next, wherever it is: one missed stays required. */
    next: lines.after(initial.s),
    s: initial.s,
    status: 'RUNNING' as 'RUNNING' | 'FINISHED',
    acceptedFinishCount: 0,
  };
  // The open step's crossing candidates and their lines, and how many of them were accepted.
  const candidates: RouteRaceEvent[] = [];
  const crossed: RouteRaceLine[] = [];
  let accepted = 0;
  return Object.freeze({
    state,
    /** The step from `previous` to `current`: the lines it crossed, in route order, as candidates. */
    crossings(previous: RoadPosition, current: RoadPosition, recovered: boolean): readonly RouteRaceEvent[] {
      candidates.length = crossed.length = accepted = 0;
      if (state.status === 'FINISHED') return candidates;
      state.s = current.s;
      if (recovered) return candidates;
      for (let line = state.next; line; line = lines.after(line.s)) {
        const u = routeCrossingFraction(line, previous, current);
        if (u === null) break;
        candidates.push(
          Object.freeze({ landmark: line.landmark, kind: line.kind, lap: line.lap, u, finish: line.finish }),
        );
        crossed.push(line);
        if (line.finish) break;
      }
      return candidates;
    },
    /** Accept the open step's next candidate; true when it is the completing FINISH. */
    accept(): boolean {
      const line = crossed[accepted++];
      if (!line) throw new Error('No crossing candidate left to accept');
      if (line.kind === 'finish') state.acceptedFinishCount += 1;
      state.next = lines.after(line.s);
      if (!line.finish) return false;
      state.status = 'FINISHED';
      state.s = line.s;
      state.next = null;
      return true;
    },
    resync(current: RoadPosition) {
      if (state.status === 'RUNNING') state.s = current.s;
    },
  });
}
