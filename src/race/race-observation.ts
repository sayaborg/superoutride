import type { CourseRoute } from '../course/course-route.js';
import {
  createCompetitorObservation,
  writeCompetitorObservation,
  type CompetitorObservation,
} from './competitor-observation.js';
import type { CrossingCarObservation } from './crossing-cars.js';
import { STEPS_PER_SECOND } from './fixed-step.js';
import type { KnockedObjectObservation } from './object-contacts.js';
import type { PresentVehicle } from './present-vehicle.js';
import type { Competitor, PresentCompetitor } from './race-field.js';
import { createSlowDown } from './slow-down.js';
import type { TrafficMotion } from './traffic.js';

/**
 * What the view, the sounds and the displays see of the run: one copy of the step of each vehicle on the resident road, written over at every
 * step's end and lent until the next, the simulation time it is stamped with, and SLOW DOWN. It decides nothing.
 */
export function createRaceObservation(options: {
  /** The player, always in the run, then the rivals. */
  readonly competitors: readonly [PresentCompetitor, ...Competitor[]];
  readonly traffic: readonly TrafficMotion[];
  readonly knocked: readonly KnockedObjectObservation[];
  readonly crossings: () => readonly CrossingCarObservation[];
  readonly route: Pick<CourseRoute, 'at'>;
  /** SLOW DOWN for the player, planned with its vehicle's mechanics. */
  readonly slowDown: ReturnType<typeof createSlowDown>;
}) {
  const { competitors, traffic, knocked, crossings, route, slowDown } = options;
  // Every advanced fixed step, READY and after the ending included; it stops only when no step runs. Its seconds are
  // made from the count, never summed.
  let steps = 0;
  const seconds = () => steps / STEPS_PER_SECOND;
  const copies = competitors.map(({ id, entry: { vehicle, color } }) => {
    const { compiledVehicle, listing } = vehicle.vehicleDefinition;
    return createCompetitorObservation(id, compiledVehicle.id, color, listing.form);
  });
  const copy = (observation: CompetitorObservation, { vehicle, step, actor }: PresentVehicle) =>
    writeCompetitorObservation(observation, vehicle, step.input, seconds(), actor.contactResponse);
  // Only rivals and traffic in the resident window are observable; this is the single residency decision.
  const resident = ({ vehicle }: PresentVehicle) => route.at(vehicle.course.s) !== null;
  const visible: CompetitorObservation[] = [];
  const visibleTraffic: CompetitorObservation[] = [];
  const observed: {
    readonly player: CompetitorObservation;
    readonly rivals: readonly CompetitorObservation[];
    /** Traffic observations, separate from the competitors'. */
    readonly traffic: readonly CompetitorObservation[];
    /** The movable objects knocked so far, flying or landed, in the order they were knocked. */
    readonly knocked: readonly KnockedObjectObservation[];
    /** The crossing cars standing or crossing in the resident window. */
    readonly crossings: readonly CrossingCarObservation[];
  } = { player: copies[0]!, rivals: visible, traffic: visibleTraffic, knocked, crossings: crossings() };
  /** Writes every copy from the vehicles as they stand. */
  const write = () => {
    visible.length = visibleTraffic.length = 0;
    competitors.forEach(({ body }, i) => {
      if (!body || !resident(body)) return;
      copy(copies[i]!, body);
      if (i > 0) visible.push(copies[i]!);
    });
    for (const body of traffic) {
      if (!resident(body)) continue;
      copy(body.observation, body);
      visibleTraffic.push(body.observation);
    }
    crossings();
  };
  write();
  return Object.freeze({
    observed,
    /**
     * Seconds of every fixed step advanced so far, READY and after the ending included: the time base of displays
     * timed across the ending, such as a shift's.
     */
    get simulationSeconds() {
      return seconds();
    },
    /**
     * The SLOW DOWN stage (0 when it does not show): while the player's own input drives it in a running run and it is
     * not in flight, the highest stage whose plan along its lateral its speed exceeds half a second ahead, held for a
     * blink period before it falls ([SLOW DOWN](../../docs/specifications/browser.md#slow-down)).
     */
    get slowDown() {
      return slowDown.stage;
    },
    write,
    /** Closes a step: `warned` while the player's own input drives it in a running run. */
    step(warned: boolean) {
      steps += 1;
      slowDown.update(competitors[0].body.vehicle, warned);
      write();
    },
  });
}
