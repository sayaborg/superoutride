import { createPlanCoordinateSample, type PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { Writable } from '../core/writable.js';
import type { Vec3 } from '../core/vector3.js';
import {
  bodyContactDampingPower,
  bodyContactForce,
  type CompiledBodyContact,
} from '../vehicle/physics/body-contact.js';
import type { ContactLog } from './contact-log.js';
import type { VehicleState } from '../vehicle/physics/vehicle-physics.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';

/**
 * A footprint on the Route: its centre (route s and l) and its extents along the road and across it. A vehicle's and
 * a movable object's are squares; a fixed object's has no length.
 */
export interface RouteFootprint {
  readonly s: number;
  readonly l: number;
  readonly length: number;
  readonly width: number;
}

/**
 * Two footprints laid along the road overlap when both their ahead-behind and side-to-side overlaps are positive:
 * `(length₁ + length₂)/2 − |Δs|` and `(width₁ + width₂)/2 − |Δl|`. Height is not compared.
 */
export function footprintsOverlap(a: RouteFootprint, b: RouteFootprint): boolean {
  return (a.length + b.length) / 2 - Math.abs(b.s - a.s) > 0 && (a.width + b.width) / 2 - Math.abs(b.l - a.l) > 0;
}

/** One vehicle in body contact: its stable id, live state and model, its route position one step earlier, and the external force the contacts write. */
export interface ContactBody {
  readonly id: string;
  readonly vehicle: VehicleState;
  readonly model: VehicleModel;
  /** Its route position at the start of the previous step. */
  readonly previous: Readonly<{ s: number; l: number }>;
  /** Whether the previous step recovered it: recovery placed it where it is, so it swept nothing to get there. */
  readonly recovered: boolean;
  readonly contactForce: Writable<Vec3>;
}

/**
 * What one meeting of a pair wrote: the force on `b` (world x and z, N), whether it is the contact's first push, and the
 * power its damper term dissipates (W).
 */
export interface ContactPush {
  x: number;
  z: number;
  began: boolean;
  dampingPower: number;
}

/** An empty contact push, written by each meeting. */
export const createContactPush = (): ContactPush => ({ x: 0, z: 0, began: false, dampingPower: 0 });

/** A pair's contact face, fixed when the contact begins: ahead-behind (`s`) or side to side (`l`), and b's side of a. */
interface ContactFace {
  readonly alongS: boolean;
  readonly sign: 1 | -1;
}

/** A contact held from step to step: its face, none against a line, which has one side, and whether it has pushed yet. */
interface Contact {
  readonly face: ContactFace | null;
  pushed: boolean;
}

/**
 * One side of a contact as contacts read it, on the Route: its stable key, its route position now and at the start of
 * the previous step, how fast that position moves, its footprint (overall length and width), its height range and its
 * mass (infinite for a body that does not move).
 */
export interface ContactParty {
  key: string;
  s: number;
  l: number;
  previousS: number;
  previousL: number;
  /** m/s of route station and of route lateral. */
  speedS: number;
  speedL: number;
  length: number;
  width: number;
  bottom: number;
  top: number;
  mass: number;
}

/** How a vehicle moves on the road at its place, m/s. */
export interface RouteMotion {
  /** The road's heading there, radians. */
  heading: number;
  /** Its speeds over the ground along the road's tangent and to its right; the right one is its lateral's rate too. */
  along: number;
  across: number;
  /** The rate of its route station: on the inside of a bend the road's stations lie closer together. */
  speedS: number;
}

/**
 * The fraction of the previous step at which a separated axis began to overlap, from the relative positions `before`
 * (separated) and `now` (overlapping) along it and the half sum `half` of the two extents, moving linearly between them.
 */
function overlapStart(before: number, now: number, half: number): number {
  const sign = before < 0 ? -1 : 1;
  return (sign * before - half) / (sign * before - sign * now);
}

/**
 * Whether the relative position, moving linearly from (`ps`, `pl`) to (`ds`, `dl`) through the step, entered the open
 * overlap box `|s| < hs`, `|l| < hl` from outside it at some time within it: the pair met during the step even if it is
 * apart at both ends, as two thin footprints passing through each other in one step are. A pair in the box as the step
 * began did not meet in it.
 */
function sweptOverlap(ps: number, pl: number, ds: number, dl: number, hs: number, hl: number): boolean {
  let enter = -Infinity,
    leave = 1;
  for (const [from, to, half] of [
    [ps, ds, hs],
    [pl, dl, hl],
  ] as const) {
    const move = to - from;
    if (move === 0) {
      if (Math.abs(from) >= half) return false;
      continue;
    }
    const a = (-half - from) / move,
      b = (half - from) / move;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter >= 0 && enter < leave;
}

/**
 * Decide the face of a contact beginning this step from the pair's relative positions one step earlier (`ps`, `pl`) and
 * now (`ds`, `dl`), with half sums `hs` and `hl`: the axis that was separated while the other overlapped; when both were
 * separated, the one that began to overlap later within the step (ahead-behind when equal). The sign is b's side of a
 * along that axis one step earlier. A contact that begins with both axes already overlapping — two footprints that
 * overlapped while their heights did not, when their heights come to overlap — takes the shallower overlap of this step,
 * signed by the current side.
 */
function entryFace(ps: number, pl: number, ds: number, dl: number, hs: number, hl: number): ContactFace {
  const apartS = hs - Math.abs(ps) <= 0,
    apartL = hl - Math.abs(pl) <= 0;
  let alongS: boolean;
  if (apartS && apartL) alongS = overlapStart(ps, ds, hs) >= overlapStart(pl, dl, hl);
  else if (apartS || apartL) alongS = apartS;
  else {
    alongS = hs - Math.abs(ds) <= hl - Math.abs(dl);
    return { alongS, sign: (alongS ? ds : dl) < 0 ? -1 : 1 };
  }
  return { alongS, sign: (alongS ? ps : pl) < 0 ? -1 : 1 };
}

/**
 * The race's contact faces, one rule for every pair that pushes apart: two vehicles, a vehicle and an object. A contact
 * is held from when the two footprints and height ranges overlap, or when the height ranges overlap and the footprints
 * passed through each other within the step (`sweptOverlap`), as thin footprints at a high closing speed do. Its face,
 * the axis and the side each is pushed to, is decided once then (`entryFace`) and kept until the two separate: until the
 * overlap along the face, the half sum less the signed relative position, the other axis's overlap or the height
 * ranges' is no longer positive. It pushes along that axis, the road's horizontal tangent or right read at the pair's
 * midpoint, with the spring-damper on the pair's reduced mass (a party that does not move contributes the other's mass)
 * and on how fast the overlap along the face grows. A pair is keyed by its two keys in
 * order, so neither key nor face depends on which party is `a`; a pair not in contact in a step is forgotten. A contact begins, for
 * whoever records it, with its first push: a pair already parting where it is first held has none until it closes again.
 */
export function createContactFaces(coordinates: PlanCoordinateReader, response: CompiledBodyContact) {
  const sample = createPlanCoordinateSample(),
    metrics = { curvature: 0, offsetMetric: 1 };
  const motion: RouteMotion = { heading: 0, along: 0, across: 0, speedS: 0 };
  const motionOf = ({ course: { s, l }, velocityX, velocityZ }: ContactBody['vehicle']): Readonly<RouteMotion> => {
    const { heading } = coordinates.toWorld(s, l, sample);
    motion.heading = heading;
    motion.along = velocityX * Math.sin(heading) + velocityZ * Math.cos(heading);
    motion.across = velocityX * Math.cos(heading) - velocityZ * Math.sin(heading);
    motion.speedS = motion.along / coordinates.metricsAt(s, l, metrics).offsetMetric;
    return motion;
  };
  // Contacts by the pair's lesser key, then its greater one: a lookup allocates nothing.
  type Contacts = Map<string, Map<string, Contact>>;
  let contacts: Contacts = new Map(),
    next: Contacts = new Map();
  const held = (low: string, high: string) => contacts.get(low)?.get(high);
  /** Hold a contact through this step; true when this is its first push. */
  const hold = (low: string, high: string, contact: Contact, pushing: boolean): boolean => {
    let met = next.get(low);
    if (!met) next.set(low, (met = new Map()));
    met.set(high, contact);
    const began = pushing && !contact.pushed;
    contact.pushed ||= pushing;
    return began;
  };
  return Object.freeze({
    /** Start a step: only the pairs met in the previous step keep their contacts. */
    beginStep() {
      [contacts, next] = [next, contacts];
      next.clear();
    },
    /** How a vehicle moves on the road: one borrowed value. */
    motionOf,
    /** Write a vehicle as a contact party. */
    writeVehicle(party: ContactParty, { id, vehicle, model, previous, recovered }: ContactBody): ContactParty {
      const { footprint, overallHeight, desiredCgHeight, mass } = model.compiledVehicle;
      const { s, l } = vehicle.course;
      // A vehicle recovery placed swept nothing to its place: its contacts start from where it stands.
      const from = recovered ? vehicle.course : previous;
      const { speedS, across } = motionOf(vehicle);
      const bottom = vehicle.y - desiredCgHeight;
      return Object.assign(party, {
        key: id,
        s,
        l,
        previousS: from.s,
        previousL: from.l,
        speedS,
        speedL: across,
        length: footprint,
        width: footprint,
        bottom,
        top: bottom + overallHeight,
        mass,
      });
    },
    /**
     * Record that the body keyed `body` touches the line keyed `line` this step, which pushes it or not; true when the
     * contact begins, with its first push.
     */
    touchLine(body: string, line: string, pushing: boolean): boolean {
      return hold(body, line, held(body, line) ?? { face: null, pushed: false }, pushing);
    },
    /**
     * Meet `a` and `b` this step: true while they are in contact, with the force on `b` (world x and z, N), whether it is
     * the contact's first push and its damping power written to `out`; `a` receives the opposite force.
     */
    push(a: ContactParty, b: ContactParty, out: ContactPush): boolean {
      if (Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) <= 0) return false;
      const hs = (a.length + b.length) / 2,
        hl = (a.width + b.width) / 2;
      const ds = b.s - a.s,
        dl = b.l - a.l;
      const ordered = a.key < b.key;
      const low = ordered ? a.key : b.key,
        high = ordered ? b.key : a.key;
      const flip = ordered ? 1 : -1;
      const before = held(low, high);
      let face = before?.face;
      if (face) {
        const along = face.sign * flip * (face.alongS ? ds : dl);
        if (hs - (face.alongS ? along : Math.abs(ds)) <= 0 || hl - (face.alongS ? Math.abs(dl) : along) <= 0)
          return false;
      } else {
        const ps = flip * (b.previousS - a.previousS),
          pl = flip * (b.previousL - a.previousL);
        // A pair apart now begins only if it passed through the other within the step; it is pushed back to its side.
        if ((hs - Math.abs(ds) <= 0 || hl - Math.abs(dl) <= 0) && !sweptOverlap(ps, pl, flip * ds, flip * dl, hs, hl))
          return false;
        face = entryFace(ps, pl, flip * ds, flip * dl, hs, hl);
      }
      const contact = before ?? { face, pushed: false };
      const { heading } = coordinates.toWorld((a.s + b.s) / 2, (a.l + b.l) / 2, sample);
      // The unit axis from a towards b, and the overlap along it.
      const sign = face.sign * flip;
      const overlap = face.alongS ? hs - sign * ds : hl - sign * dl;
      const nx = sign * (face.alongS ? Math.sin(heading) : Math.cos(heading));
      const nz = sign * (face.alongS ? Math.cos(heading) : -Math.sin(heading));
      const approach = sign * (face.alongS ? a.speedS - b.speedS : a.speedL - b.speedL);
      const reduced = !Number.isFinite(b.mass)
        ? a.mass
        : !Number.isFinite(a.mass)
          ? b.mass
          : (a.mass * b.mass) / (a.mass + b.mass);
      const force = bodyContactForce(response, reduced, overlap, approach);
      out.x = force * nx;
      out.z = force * nz;
      out.began = hold(low, high, contact, force > 0);
      out.dampingPower = force > 0 ? bodyContactDampingPower(response, reduced, approach) : 0;
      return true;
    },
  });
}

/** An empty contact party, to be written before each use. */
export function createContactParty(): ContactParty {
  return {
    key: '',
    s: 0,
    l: 0,
    previousS: 0,
    previousL: 0,
    speedS: 0,
    speedL: 0,
    length: 0,
    width: 0,
    bottom: 0,
    top: 0,
    mass: 0,
  };
}

/**
 * The race's body contacts between the present vehicles for fixed steps of `step` seconds, from the state at the step's
 * start (a vehicle's height range runs from its bottom, its centre-of-mass height less `desiredCgHeight`, up
 * `overallHeight`). It resets every body's contact force, then adds each pair's equal and opposite push
 * (`createContactFaces`), summed over its pairs. A contact that begins is reported to `log` for both
 * vehicles, with its damper term's work over the step.
 */
export function createBodyContacts(faces: ReturnType<typeof createContactFaces>, step: number, log: ContactLog) {
  const parties: ContactParty[] = [];
  const force = createContactPush();
  return (bodies: readonly ContactBody[]) => {
    while (parties.length < bodies.length) parties.push(createContactParty());
    for (let i = 0; i < bodies.length; i += 1) {
      const body = bodies[i]!;
      body.contactForce.x = 0;
      body.contactForce.y = 0;
      body.contactForce.z = 0;
      faces.writeVehicle(parties[i]!, body);
    }
    for (let i = 0; i < bodies.length; i += 1)
      for (let j = i + 1; j < bodies.length; j += 1) {
        if (!faces.push(parties[i]!, parties[j]!, force)) continue;
        if (force.began) {
          const work = force.dampingPower * step;
          log.start(bodies[i]!.id, 'vehicle', work);
          log.start(bodies[j]!.id, 'vehicle', work);
        }
        const a = bodies[i]!.contactForce,
          b = bodies[j]!.contactForce;
        a.x -= force.x;
        a.z -= force.z;
        b.x += force.x;
        b.z += force.z;
      }
  };
}
