import type { SeesOffDocument } from '../course/course-document.js';
import type { RoadPosition } from '../course/course-route.js';
import {
  routeCrossingFraction,
  type createRouteCrossSections,
  type RouteRaceLine,
} from '../course/route-cross-sections.js';

/** A finish that sees the player off (`seesOff`), as seen from a place: how far ahead it lies, metres, negative once past, the middle of its road, and how the camera stands there. */
export interface FinishAhead {
  readonly ahead: number;
  readonly middle: number;
  readonly seesOff: SeesOffDocument;
}

export interface RouteRaceEvent {
  readonly landmark: RouteRaceLine['landmark'];
  readonly kind: RouteRaceLine['kind'];
  readonly lap: number;
  readonly u: number;
  readonly finish: boolean;
}
/**
 * Linear and circuit races consume the same ordered route lines. A vehicle's station names its place alone, on whatever
 * lap: its progress is the one count of the laps, the station it has come to (`s`) lap after lap, each step's place on
 * the lap where it lies nearest the last. A competitor awaits only the lines after the place it begins at (`initial`), its
 * grid slot or where it appears on the road. Each step proposes the lines its motion crossed, in route order, and accepts
 * none: its owner accepts them one at a time, in that order, for as long as the race runs.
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
  /** The line it finished at. */
  let finish: RouteRaceLine | null = null;
  // The competitor has come to `current`: how much farther than its station that is.
  const reach = (current: RoadPosition) => {
    state.s = lines.nearest(current.s, state.s);
    return state.s - current.s;
  };
  return Object.freeze({
    state,
    /** The step from `previous` to `current`: the lines it crossed, in route order, as candidates. */
    crossings(previous: RoadPosition, current: RoadPosition, recovered: boolean): readonly RouteRaceEvent[] {
      candidates.length = crossed.length = accepted = 0;
      const laps = reach(current);
      if (state.status === 'FINISHED' || recovered) return candidates;
      const from = { s: previous.s + laps, l: previous.l },
        to = { s: state.s, l: current.l };
      for (let line = state.next; line; line = lines.after(line.s)) {
        const u = routeCrossingFraction(line, from, to);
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
      state.next = null;
      finish = line;
      return true;
    },
    /** The finish that sees the player off, as seen from `current`; null while another line comes before it, or it does not. */
    finishFrom(current: RoadPosition): FinishAhead | null {
      const line = finish ?? state.next;
      const seesOff = line?.finish && line.landmark.seesOff;
      return seesOff ? { ahead: line.s - lines.nearest(current.s, state.s), middle: line.middle, seesOff } : null;
    },
    /** Whether it has finished where a crowd runs in round the player. */
    get crowded() {
      return finish?.landmark.crowded ?? false;
    },
    /** The competitor is at `current` by no motion of its own: no line crossed. */
    resync: (current: RoadPosition) => void reach(current),
  });
}
