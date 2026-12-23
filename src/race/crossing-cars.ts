import { routePosition, type RouteOccurrence, type CourseRoute } from '../course/course-route.js';
import type { CourseCrossing } from '../course/course-objects.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { createPlanCoordinateSample, type PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { CompiledVehicle } from '../vehicle/physics/vehicle-definitions.js';
import { createContactParty, createContactPush, type ContactBody, type createContactFaces } from './body-contacts.js';
import type { ContactLog } from './contact-log.js';
import type { ContactResponseObservation } from './contact-response.js';

/** What a crossing car's body reads of its vehicle: its mass, footprint and height. */
export type CrossingVehicle = Pick<CompiledVehicle, 'mass' | 'footprint' | 'overallHeight'>;

/**
 * A crossing car as the race publishes it, as a vehicle is drawn: its key, its vehicle and paint (`color`), its route
 * position, its underside's height (`renderY`), its world place and yaw. It neither leans, brakes nor explodes.
 */
export interface CrossingCarObservation {
  readonly id: string;
  readonly vehicleId: string;
  readonly color: string;
  readonly course: { readonly s: number; readonly l: number };
  readonly renderY: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly lateralAcceleration: 0;
  readonly brakeLampOn: false;
  readonly contactResponse: ContactResponseObservation;
}

interface CrossingCar {
  readonly key: string;
  readonly occurrence: RouteOccurrence;
  readonly crossing: CourseCrossing;
  readonly vehicle: CrossingVehicle;
  /** Its route position, and one step earlier. */
  s: number;
  l: number;
  previousS: number;
  previousL: number;
  /** Its speeds along the road and across it (route lateral), m/s: zero until it starts. */
  speedS: number;
  speedL: number;
  /** It stands until it sets off, then crosses; at its end, having met all it meets, it is gone for the rest of its occurrence. */
  state: 'standing' | 'crossing' | 'gone';
  readonly observation: {
    id: string;
    vehicleId: string;
    color: string;
    course: { s: number; l: number };
    renderY: number;
    x: number;
    z: number;
    yaw: number;
    lateralAcceleration: 0;
    brakeLampOn: false;
    contactResponse: ContactResponseObservation;
  };
}

const DRIVING: ContactResponseObservation = Object.freeze({
  phase: 'driving',
  seconds: 0,
  sequence: 0,
  seed: 0,
  yaw: 0,
});

/**
 * The race's crossing cars for fixed steps of `step` seconds ([Crossing
 * cars](../../docs/specifications/content-and-gameplay.md#crossing-cars)). Each crossing of a resident occurrence is a
 * car: it stands at its place until a vehicle comes its `meters` or less before it or pushes it, then drives on at its
 * speeds, facing the way they point across the road, as far as its end, where it is gone once it has met what it met on
 * the way there. It has no driver and meets no wall, object or line: it meets every vehicle as vehicles meet each other
 * (`createContactFaces`), a body of its vehicle's footprint, height and mass on the road, and a push changes its
 * speeds. A car is keyed by its occurrence, so it stands again where the Route meets its Section anew; one whose
 * occurrence has left the resident window is gone. `log` receives each contact that begins, as a vehicle's.
 */
export function createCrossingCars(options: {
  readonly route: Pick<CourseRoute, 'occurrences' | 'numbered'>;
  readonly coordinates: PlanCoordinateReader;
  readonly height: ProfileReader;
  readonly extent: { readonly start: number; readonly end: number };
  readonly faces: ReturnType<typeof createContactFaces>;
  readonly step: number;
  readonly log: ContactLog;
  /** A crossing's vehicle by its id. */
  readonly vehicleOf: (vehicleId: string) => CrossingVehicle;
}) {
  const { route, coordinates, height, extent, faces, step, log, vehicleOf } = options;
  const vehicle = createContactParty(),
    car = createContactParty(),
    force = createContactPush(),
    sample = createPlanCoordinateSample();
  const ground = (s: number) => height.sample(Math.min(extent.end, Math.max(extent.start, s)));
  // The resident occurrences' cars, by key, in occurrence and station order.
  const cars = new Map<string, CrossingCar>();
  const shown: CrossingCarObservation[] = [];
  // Every crossing of each resident occurrence has its car; one whose occurrence has left the window is gone.
  const settle = () => {
    for (const [key, { occurrence }] of cars) if (!route.numbered(occurrence.ordinal)) cars.delete(key);
    for (const occurrence of route.occurrences)
      occurrence.section.crossings.forEach((crossing, index) => {
        const key = `crossing ${occurrence.ordinal} ${index}`;
        if (cars.has(key)) return;
        const { s, l } = routePosition(occurrence, crossing.s, crossing.l);
        cars.set(key, {
          key,
          occurrence,
          crossing,
          vehicle: vehicleOf(crossing.vehicle),
          s,
          l,
          previousS: s,
          previousL: l,
          speedS: 0,
          speedL: 0,
          state: 'standing',
          observation: {
            id: key,
            vehicleId: crossing.vehicle,
            color: occurrence.section.appearance.crossingPalettes[index]!,
            course: { s, l },
            renderY: 0,
            x: 0,
            z: 0,
            yaw: 0,
            lateralAcceleration: 0,
            brakeLampOn: false,
            contactResponse: DRIVING,
          },
        });
      });
  };
  const writeCarParty = (held: CrossingCar) => {
    car.key = held.key;
    car.s = held.s;
    car.l = held.l;
    car.previousS = held.previousS;
    car.previousL = held.previousL;
    car.length = car.width = held.vehicle.footprint;
    car.bottom = ground(held.s);
    car.top = car.bottom + held.vehicle.overallHeight;
    car.mass = held.vehicle.mass;
    car.speedS = held.speedS;
    car.speedL = held.speedL;
    return car;
  };
  /** Whether `body` came within a standing car's `meters` before it over the previous step. */
  const startedBy = (held: CrossingCar, body: ContactBody) => {
    const { s, previousS } = faces.writeVehicle(vehicle, body);
    return held.s >= Math.min(previousS, s) && held.s - Math.max(previousS, s) <= held.crossing.meters;
  };
  const setOff = (held: CrossingCar) => {
    held.state = 'crossing';
    held.speedS = held.crossing.speedS;
    held.speedL = held.crossing.speedL;
  };
  /** The route lateral a car goes to. */
  const endOf = ({ occurrence, crossing }: CrossingCar) => routePosition(occurrence, crossing.s, crossing.to).l;
  return Object.freeze({
    /** The cars standing or crossing, drawn as vehicles are: one borrowed list, written by each call. */
    observe(): readonly CrossingCarObservation[] {
      settle();
      shown.length = 0;
      for (const held of cars.values()) {
        if (held.state === 'gone') continue;
        const { observation } = held;
        const at = coordinates.toWorld(held.s, held.l, sample);
        observation.course.s = held.s;
        observation.course.l = held.l;
        observation.renderY = ground(held.s);
        observation.x = at.x;
        observation.z = at.z;
        // It faces the way its start drives it, against the road's heading where it is.
        observation.yaw = at.heading + Math.atan2(held.crossing.speedL, held.crossing.speedS);
        shown.push(observation);
      }
      return shown;
    },
    /**
     * The cars' contacts for one step, from the state at its start: each car any vehicle comes near enough to sets off,
     * then every car meets every vehicle as it stands or crosses, one pushed as it stands setting off too, each force added to the vehicle's contact force, and
     * their sum, over the step, to the car's speeds.
     */
    contacts(bodies: readonly ContactBody[]) {
      settle();
      for (const held of cars.values()) {
        if (held.state === 'gone') continue;
        if (held.state === 'standing' && bodies.some((body) => startedBy(held, body))) setOff(held);
        writeCarParty(held);
        let x = 0,
          z = 0;
        for (const body of bodies) {
          if (!faces.push(faces.writeVehicle(vehicle, body), car, force)) continue;
          if (force.began) log.start(body.id, 'vehicle', force.dampingPower * step);
          body.contactForce.x -= force.x;
          body.contactForce.z -= force.z;
          x += force.x;
          z += force.z;
        }
        // At its end it has met all it meets.
        if (held.l === endOf(held)) {
          held.state = 'gone';
          continue;
        }
        if (x === 0 && z === 0) continue;
        if (held.state === 'standing') setOff(held);
        const { heading } = coordinates.toWorld(held.s, held.l, sample);
        held.speedS += ((x * Math.sin(heading) + z * Math.cos(heading)) * step) / held.vehicle.mass;
        held.speedL += ((x * Math.cos(heading) - z * Math.sin(heading)) * step) / held.vehicle.mass;
      }
    },
    /** One step of every car: it moves on at its speeds, as far as its end. */
    advance() {
      for (const held of cars.values()) {
        held.previousS = held.s;
        held.previousL = held.l;
        if (held.state !== 'crossing') continue;
        const end = endOf(held),
          next = held.l + held.speedL * step,
          past = Math.sign(held.crossing.speedL) * (next - end) >= 0;
        held.s += held.speedS * (past ? (end - held.l) / held.speedL : step);
        held.l = past ? end : next;
      }
    },
  });
}
