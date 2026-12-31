import { routePosition, standsOn, type RouteOccurrence, type CourseRoute } from '../course/course-route.js';
import type { CompiledSection } from '../course/compiler/course-graph.js';
import type { CourseObject } from '../course/course-objects.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { createPlanCoordinateSample, type PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import { fly, type FlyingPoint } from '../core/flight.js';
import { VEHICLE_GRAVITY } from '../vehicle/physics/vehicle-state.js';
import {
  createContactParty,
  createContactPush,
  type ContactBody,
  type ContactParty,
  type createContactFaces,
} from './body-contacts.js';
import type { ContactLog } from './contact-log.js';

/** The index of the first object at or after station `s` in a station-ordered list. */
export function firstObjectFrom(objects: readonly CourseObject[], s: number): number {
  let low = 0,
    high = objects.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (objects[mid]!.s < s) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * A knocked or started movable object's piece as the race publishes it: the occurrence it stood in and its index among
 * the Section's objects (`object`), its index among the object's pieces (`piece`), whether it is flying or has landed,
 * and its route position and height, where a landed one lies.
 */
export interface KnockedObjectObservation {
  readonly occurrence: RouteOccurrence;
  readonly object: number;
  readonly piece: number;
  readonly state: 'airborne' | 'landed';
  readonly s: number;
  readonly l: number;
  readonly y: number;
  /** A walking point walking back, the way it did not set off, drawn mirrored. */
  readonly mirrored: boolean;
  /**
   * A broken piece's turn, radians, from facing the way it was pushed from (its face upright) about the level axis
   * across the push: forward over its top; π / 2 lying face up once landed; null for an object started, whole.
   */
  readonly turn: number | null;
}

type Movable = NonNullable<CourseObject['movable']>;
type Start = NonNullable<Movable['near']>;

/** A point started level, which goes on along the road at its start's speeds, from where it set off. */
interface Walker extends KnockedObjectObservation {
  readonly state: 'airborne';
  readonly near: Start;
  readonly from: { readonly s: number; readonly l: number };
  /** Its height over the road, which it keeps. */
  readonly height: number;
  /** Its steps since it set off. */
  steps: number;
  s: number;
  l: number;
  y: number;
  mirrored: boolean;
}

/** A point in flight, which lands and stays. */
interface Flyer extends KnockedObjectObservation, FlyingPoint {
  readonly near: null;
  s: number;
  l: number;
  y: number;
  state: 'airborne' | 'landed';
  turn: number | null;
  /** Its turn's rate, radians per second, while it flies. */
  readonly spin: number;
}

/** A movable object pushed in a step, and the sum of its pushes, world x and z, N. */
interface Hit {
  readonly occurrence: RouteOccurrence;
  readonly index: number;
  readonly movable: Movable;
  readonly s: number;
  readonly l: number;
  readonly force: { x: number; z: number };
}

/** How high over its foot a vehicle hits a movable object, metres: a bumper's height. */
export const HIT_HEIGHT = 0.5;

/** A knocked object's air: none catches it, and gravity alone pulls it. */
const FREE_FLIGHT = Object.freeze({ holdSeconds: Infinity, pullMps2: -VEHICLE_GRAVITY });

/** A roadside object's identity: its occurrence and its index among the Section's objects. */
const objectKey = (occurrence: RouteOccurrence, index: number) => `object ${occurrence.ordinal} ${index}`;

/** An object's extent along the road: a movable object's footprint is a square of its width; a fixed one has no depth. */
export const objectDepth = (object: CourseObject) => (object.movable ? object.width : 0);

/**
 * How far along the road a Section's objects reach, metres: `body` half the widest one's width, how far from its station
 * a footprint can lie, and `start` the farthest a vehicle sets one off from, -1 where none starts by itself.
 */
const objectReaches = new WeakMap<CompiledSection, { readonly body: number; readonly start: number }>();
function objectReachOf(section: CompiledSection) {
  let reach = objectReaches.get(section);
  if (!reach) {
    let [body, start] = [0, -1];
    for (const { width, movable } of section.objects) {
      body = Math.max(body, width / 2);
      start = Math.max(start, movable?.near?.meters ?? -1);
    }
    objectReaches.set(section, (reach = { body, start }));
  }
  return reach;
}

// An object's place on the Route, read as it is converted.
const placed = { s: 0, l: 0 };

/**
 * A standing object of a Route occurrence as a contact party: its footprint (a movable object's square of its width, a
 * fixed object's width with no depth) and height range, at rest.
 */
function writeObjectParty(
  party: ContactParty,
  occurrence: RouteOccurrence,
  index: number,
  s: number,
  l: number,
): ContactParty {
  const object = occurrence.section.objects[index]!;
  party.key = objectKey(occurrence, index);
  party.s = party.previousS = s;
  party.l = party.previousL = l;
  party.length = objectDepth(object);
  party.width = object.width;
  party.bottom = object.bottom + occurrence.heightOrigin;
  party.top = object.top + occurrence.heightOrigin;
  party.mass = object.movable?.mass ?? Infinity;
  party.speedS = party.speedL = 0;
  return party;
}

/*
 * One step of a started level point: its place and facing, from the time since it set off alone. One that turns back
 * goes round its walk and back, a lap of twice the walk's width: the first half to the right, the second back to the
 * left.
 */
function walk(point: Walker, step: number, ground: (s: number) => number) {
  const { speedS, speedL, between } = point.near;
  const time = ++point.steps * step,
    across = speedL * time;
  point.s = point.from.s + speedS * time;
  point.y = ground(point.s) + point.height;
  if (!between) {
    point.l = point.from.l + across;
    return;
  }
  const [from, to] = between,
    width = to - from,
    gone = across - from,
    round = gone - 2 * width * Math.floor(gone / (2 * width));
  // It set off in the first half, whichever way: rightward it leaves by the first's end, leftward by its beginning.
  point.mirrored = round > width;
  point.l = point.from.l + from + (point.mirrored ? 2 * width - round : round);
}

/**
 * The race's roadside objects for fixed steps of `step` seconds. A standing object meets a vehicle as another vehicle
 * would (`createContactFaces`), as a party of its footprint (`objectDepth` along the road, its width across), at rest. A fixed object never moves, so only the
 * vehicle receives the force, on its own mass, and those at one station it has no room to pass between are one to it
 * (`meetFixed`). A movable object takes the reduced mass of the two; in the step it is
 * pushed it is knocked: it receives the opposite of every vehicle's push and an upward force of their sum times
 * `tan(launch)`, as the velocity change of one step, and contacts end. Knocked, it flies as its pieces, each from its
 * place in it, the object turning as one body hit `HIT_HEIGHT` over its foot and each piece moving with it, each a point the air never catches (`fly`, under gravity alone), on route coordinates, until its height reaches the road height at its station, where it
 * lands and stays. Lines and limits do not act on it. An object belongs to its occurrence (`objectKey`), and all that
 * became of it goes with that: where the Route meets the Section again, it stands. Each step a vehicle meets every standing object whose footprint its own
 * footprint could have reached over the step, from its station one step earlier to its station now, across occurrences
 * (`sight`); the contact faces hold which pairs are in contact. `log` receives each contact that begins, with its damper
 * term's work over the step: a fixed object's (`object`) or a movable one's (`movable`), which its first push knocks.
 */
export function createRoadsideObjects(options: {
  readonly route: Pick<CourseRoute, 'occurrences' | 'numbered'>;
  readonly coordinates: PlanCoordinateReader;
  readonly height: ProfileReader;
  readonly extent: { readonly start: number; readonly end: number };
  readonly faces: ReturnType<typeof createContactFaces>;
  readonly step: number;
  readonly log: ContactLog;
}) {
  const { route, coordinates, height, extent, faces, step, log } = options;
  const vehicle = createContactParty(),
    object = createContactParty(),
    force = createContactPush(),
    sample = createPlanCoordinateSample();
  // The keys of the resident occurrences' objects that no longer stand.
  const moved = new Set<string>();
  // The road height at a station, within the Route's extent.
  const ground = (s: number) => height.sample(Math.min(extent.end, Math.max(extent.start, s)));
  const observations: (Walker | Flyer)[] = [];
  /** Whether the object at `index` of an occurrence still stands. */
  const standing = (occurrence: RouteOccurrence, index: number) =>
    standsOn(occurrence, occurrence.section.objects[index]!.goal) && !moved.has(objectKey(occurrence, index));
  /*
   * Visit the standing objects of the resident occurrences whose route stations lie from `start` through `end`, in
   * occurrence and station order, each read from its Section's station-ordered list, never by scanning.
   */
  const visitStanding = (
    start: number,
    end: number,
    visit: (occurrence: RouteOccurrence, index: number, s: number, l: number, width: number, depth: number) => void,
  ) => {
    for (const occurrence of route.occurrences) {
      if (occurrence.end < start || occurrence.start > end) continue;
      const objects = occurrence.section.objects;
      for (let i = firstObjectFrom(objects, start - occurrence.start); i < objects.length; i++) {
        const object = objects[i]!;
        const { s, l } = routePosition(occurrence, object.s, object.l, placed);
        if (s > end) break;
        if (standing(occurrence, i)) visit(occurrence, i, s, l, object.width, objectDepth(object));
      }
    }
  };
  // How far from its station a resident object's footprint can reach along the road: half the widest one's width.
  const objectReach = () => {
    let reach = 0;
    for (const { section } of route.occurrences) reach = Math.max(reach, objectReachOf(section).body);
    return reach;
  };
  // The farthest a resident object is started from.
  const startReach = () => {
    let reach = -1;
    for (const { section } of route.occurrences) reach = Math.max(reach, objectReachOf(section).start);
    return reach;
  };
  // An object stands no longer: where its points set off, from its foot or the road where its foot is below it.
  const depart = (occurrence: RouteOccurrence, index: number, s: number, l: number) => {
    moved.add(objectKey(occurrence, index));
    const y = Math.max(occurrence.section.objects[index]!.bottom + occurrence.heightOrigin, ground(s));
    return { occurrence, object: index, state: 'airborne', s, l, y, mirrored: false } as const;
  };
  /*
   * Start an object by itself: it sets off whole, as its first piece, at its start's speeds; started upward it flies
   * under gravity and lands, started level it keeps its height over the road.
   */
  const start = (occurrence: RouteOccurrence, index: number, s: number, l: number, near: Start) => {
    const point = { ...depart(occurrence, index, s, l), piece: 0, turn: null };
    const { speedS, speedL, speedY } = near;
    observations.push(
      speedY > 0
        ? { ...point, near: null, speedS, speedL, speedY, spin: 0 }
        : { ...point, near, from: { s, l }, height: point.y - ground(s), steps: 0 },
    );
  };
  const knock = ({ occurrence, index, movable, s, l, force }: Hit) => {
    const point = depart(occurrence, index, s, l);
    const source = occurrence.section.objects[index]!;
    const { mass, launchRadians, pieces } = movable;
    // The object's share of the step's pushes, as its velocity change: horizontal along their sum, upward by the elevation.
    const push = Math.hypot(force.x, force.z);
    const { heading } = coordinates.toWorld(s, l, sample);
    const speedS = ((force.x * Math.sin(heading) + force.z * Math.cos(heading)) * step) / mass;
    const speedL = ((force.x * Math.cos(heading) - force.z * Math.sin(heading)) * step) / mass;
    const speedY = (push * Math.tan(launchRadians) * step) / mass;
    // Hit `HIT_HEIGHT` over its foot, the object turns as one body about the level axis across the push: the push's
    // moment about its centre over its moment of inertia, a plate's `m H² / 12` for its height H, forward over its top
    // where it is hit above its centre. Its pieces fly from their places in it at its velocity and its turn's at their
    // centres, ω × r, so that their momenta, each its share of the mass, sum to the object's (its centre's is 0).
    const level = Math.hypot(speedS, speedL);
    const height = source.top - source.bottom;
    const spin = level > 0 ? (12 * (HIT_HEIGHT - movable.centreHeight) * level) / (height * height) : 0;
    const [alongS, alongL] = level > 0 ? [speedS / level, speedL / level] : [0, 0];
    pieces.forEach((piece, k) => {
      observations.push({
        ...point,
        near: null,
        piece: k,
        l: l + piece.across,
        y: point.y + piece.up,
        speedS: speedS + spin * alongS * piece.centreUp,
        speedL: speedL + spin * alongL * piece.centreUp,
        speedY: speedY - spin * alongL * piece.centreAcross,
        // Only a plate turns.
        turn: movable.near === null ? 0 : null,
        spin,
      });
    });
  };
  /** Meet `body`, written to `vehicle`, and `party`. */
  const push = (body: ContactBody, party: ContactParty, counterpart: 'movable' | 'object') => {
    if (!faces.push(vehicle, party, force)) return false;
    body.contactForce.x -= force.x;
    body.contactForce.z -= force.z;
    if (force.began) log.start(body.id, counterpart, force.dampingPower * step);
    return true;
  };
  /*
   * Meet the fixed objects a vehicle is near, those in its height range: at one station, any it has no room to pass
   * between are one obstacle from the leftmost's left to the rightmost's right, so it touches one there at a time and
   * how many objects draw an obstacle changes nothing. Each is keyed by its leftmost object.
   */
  const meetFixed = (body: ContactBody, near: ContactParty[]) => {
    const left = ({ l, width }: ContactParty) => l - width / 2,
      right = ({ l, width }: ContactParty) => l + width / 2;
    near.sort((a, b) => a.s - b.s || left(a) - left(b));
    for (let i = 0; i < near.length;) {
      const first = near[i]!,
        from = left(first);
      let to = right(first);
      for (i++; i < near.length && near[i]!.s === first.s && left(near[i]!) - to < vehicle.width; i++) {
        to = Math.max(to, right(near[i]!));
        first.bottom = Math.min(first.bottom, near[i]!.bottom);
        first.top = Math.max(first.top, near[i]!.top);
        first.l = first.previousL = (from + to) / 2;
        first.width = to - from;
      }
      push(body, first, 'object');
    }
  };
  return Object.freeze({
    /**
     * Visit the standing objects of the resident occurrences whose route stations lie from `start` through `end`, in
     * occurrence and station order, with each one's route station, lateral, width and depth along the road and whether
     * it is fixed: the one search for standing objects that drivers' sightings, placement and contacts all use.
     */
    sight(
      start: number,
      end: number,
      visit: (s: number, l: number, width: number, depth: number, fixed: boolean) => void,
    ) {
      visitStanding(start, end, (occurrence, index, s, l, width, depth) =>
        visit(s, l, width, depth, !occurrence.section.objects[index]!.movable),
      );
    },
    objectReach,
    /** The knocked objects' pieces and the started objects, in the order they were knocked or started. */
    knocked: observations as readonly KnockedObjectObservation[],
    /** Whether the object at `index` of an occurrence still stands (fixed objects always do). */
    standing,
    /** Every object any vehicle has come near enough to, from the state at the step's start, starts by itself. */
    setOff(bodies: readonly ContactBody[]) {
      const starts = startReach();
      if (starts < 0) return;
      for (const body of bodies) {
        faces.writeVehicle(vehicle, body);
        const to = Math.max(vehicle.previousS, vehicle.s);
        visitStanding(Math.min(vehicle.previousS, vehicle.s), to + starts, (occurrence, index, s, l) => {
          const near = occurrence.section.objects[index]!.movable?.near;
          if (near && s - to <= near.meters) start(occurrence, index, s, l, near);
        });
      }
    },
    /**
     * The standing objects' contacts for one step, from the state at its start, added to each body's contact force:
     * every vehicle meets every object still standing, then each movable one pushed is knocked by the sum of its pushes.
     */
    contacts(bodies: readonly ContactBody[]) {
      const reach = objectReach();
      // The movable objects pushed, by key: each stands until every vehicle has met it.
      const hits = new Map<string, Hit>();
      for (const body of bodies) {
        faces.writeVehicle(vehicle, body);
        // Every object the footprint could have met over the step, including one it passed through within it.
        const near = vehicle.length / 2 + reach,
          fixed: ContactParty[] = [];
        visitStanding(
          Math.min(vehicle.previousS, vehicle.s) - near,
          Math.max(vehicle.previousS, vehicle.s) + near,
          (occurrence, index, s, l) => {
            const { movable } = occurrence.section.objects[index]!;
            if (!movable) {
              const party = writeObjectParty(createContactParty(), occurrence, index, s, l);
              if (party.bottom < vehicle.top && party.top > vehicle.bottom) fixed.push(party);
              return;
            }
            const { key } = writeObjectParty(object, occurrence, index, s, l);
            if (!push(body, object, 'movable') || (force.x === 0 && force.z === 0)) return;
            const hit = hits.get(key);
            if (hit) {
              hit.force.x += force.x;
              hit.force.z += force.z;
            } else hits.set(key, { occurrence, index, movable, s, l, force: { x: force.x, z: force.z } });
          },
        );
        meetFixed(body, fixed);
      }
      for (const hit of hits.values()) knock(hit);
    },
    /**
     * One step of every moving object: a level started one carried on at its speeds at its height over the road, every
     * other's flight under gravity alone, and its landing. What became of an object whose occurrence has left the
     * resident window is gone with it.
     */
    advance() {
      let kept = 0;
      for (const record of observations) {
        if (!route.numbered(record.occurrence.ordinal)) moved.delete(objectKey(record.occurrence, record.object));
        else observations[kept++] = record;
      }
      observations.length = kept;
      for (const record of observations) {
        if (record.near) {
          walk(record, step, ground);
          continue;
        }
        if (record.state === 'landed') continue;
        if (fly(record, step, FREE_FLIGHT, ground)) record.state = 'landed';
        // A plate lands lying face up and turns no more.
        if (record.turn !== null)
          record.turn = record.state === 'landed' ? Math.PI / 2 : record.turn + record.spin * step;
      }
    },
  });
}
