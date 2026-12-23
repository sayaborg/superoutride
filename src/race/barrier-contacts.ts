import { sectionPosition, type CourseRoute } from '../course/course-route.js';
import type { CompiledLink } from '../course/compiler/course-graph.js';
import {
  bodyContactDampingPower,
  bodyContactForce,
  type CompiledBodyContact,
} from '../vehicle/physics/body-contact.js';
import type { ContactLog } from './contact-log.js';
import type { ContactBody, createContactFaces } from './body-contacts.js';

/**
 * The race's course-limit contacts for one fixed step of `step` seconds, from the state at the step's start, added to
 * each body's contact force. A course limit is a line that keeps vehicles on one side of it: the overlap is half the
 * vehicle's footprint less its centre's distance from the line, measured toward the side kept. Overlapping, the line
 * pushes away from itself, along the road's horizontal right for a side limit and along its tangent for a line across
 * the road, with the body contact spring-damper on the vehicle's own mass (the line does not move) and how fast the
 * overlap grows. Friction along the line opposes the vehicle's speed along it, at `barrierFriction` times the push,
 * never enough to reverse that speed within the step. Height is not compared. Each body a line pushes is passed to
 * `pushed`. Every line touch is recorded in the contact faces, so a line's contact begins as a pair's does, with its
 * first push; `log` receives each begun contact (a `wall`, with its damper term's work over the step). A course limit,
 * a Route end or a seam's step is a line of the course's rules, which nothing rubs (K, 2026-12-16).
 *
 * The side limits are two lines, the road's left and right ones all its length, whichever Sections write them; a slanted
 * one closes on a vehicle by its slope times the rate of the vehicle's route station.
 *
 * The Route's ends are course limits across the road (K, 2026-11-12): its start (`origin`) keeps vehicles after it
 * and its terminal (`terminal`, the end of a Section no Link leaves; none on a circuit) before it. Contact records,
 * sound and an exploding vehicle's explosion follow as for any limit.
 *
 * A seam's limit steps are course limits across the road too (K, 2026-11-16): where the seam's two Sections hold a side's
 * limit at different laterals, a vehicle whose centre lies between the two laterals (beyond the narrower Section's limit,
 * within the wider's) and within half its footprint of the seam meets the step as it meets a Route end, kept in the wider
 * Section. A vehicle reads the steps at its occurrence's start (its incoming Link's) and at its end (its Section's
 * exit's), each in its own route laterals.
 */
export function createBarrierContacts(
  route: Pick<CourseRoute, 'at' | 'origin' | 'terminal'>,
  contact: CompiledBodyContact,
  faces: ReturnType<typeof createContactFaces>,
  step: number,
  log: ContactLog,
) {
  /*
   * `body` against the line `key`, its centre `distance` from it on the side `keep` kept: a line `across` the road, or a
   * side limit, whose lateral changes by `slope` for each metre of station.
   */
  const meet = (
    body: ContactBody,
    key: string,
    across: boolean,
    keep: 1 | -1,
    distance: number,
    slope: number,
    pushed: (body: ContactBody) => void,
  ) => {
    const { footprint, mass } = body.model.compiledVehicle;
    const overlap = footprint / 2 - distance;
    if (overlap <= 0) return;
    const motion = faces.motionOf(body.vehicle);
    const approach = keep * (across ? -motion.speedS : slope * motion.speedS - motion.across);
    const push = bodyContactForce(contact, mass, overlap, approach);
    if (faces.touchLine(body.id, key, push > 0))
      log.start(body.id, 'wall', bodyContactDampingPower(contact, mass, approach) * step);
    if (push === 0) return;
    const slide = across ? motion.across : motion.along;
    const friction = Math.sign(slide) * Math.min(contact.barrierFriction * push, (mass * Math.abs(slide)) / step);
    // The road's tangent and its right carry the push and the friction, one each.
    const [tangent, right] = across ? [keep * push, -friction] : [-friction, keep * push];
    const [sine, cosine] = [Math.sin(motion.heading), Math.cos(motion.heading)];
    body.contactForce.x += tangent * sine + right * cosine;
    body.contactForce.z += tangent * cosine - right * sine;
    pushed(body);
  };
  // A line across the road at `station`, a Route end or a seam's step.
  const end = (body: ContactBody, station: number, keep: 1 | -1, key: string, pushed: (body: ContactBody) => void) =>
    meet(body, key, true, keep, keep * (body.vehicle.course.s - station), 0, pushed);
  // The limit steps of `link`, the seam at route station `station` whose `to` Section's laterals lie `origin` from the
  // route's: those between whose two laterals `body`'s centre lies act as Route ends do.
  const steps = (
    body: ContactBody,
    link: CompiledLink,
    station: number,
    origin: number,
    pushed: (body: ContactBody) => void,
  ) => {
    const { vehicle } = body;
    // A step stands across the road at its seam alone: it reaches a vehicle whose centre lies within half its footprint
    // of the seam, either side; further from it, the Section the vehicle is in holds it by its own limits.
    if (!(Math.abs(vehicle.course.s - station) < body.model.compiledVehicle.footprint / 2)) return;
    const l = vehicle.course.l + origin;
    for (const step of link.limitSteps)
      if (step.side === 'left' ? l >= step.outer && l < step.inner : l > step.inner && l <= step.outer)
        end(body, station, step.keep, `step ${link.from.section.id} ${step.side}`, pushed);
  };
  return (bodies: readonly ContactBody[], pushed: (body: ContactBody) => void) => {
    for (const body of bodies) {
      if (route.origin !== null) end(body, route.origin, 1, 'route start', pushed);
      if (route.terminal !== null) end(body, route.terminal, -1, 'route terminal', pushed);
      const vehicle = body.vehicle;
      const occurrence = route.at(vehicle.course.s);
      if (!occurrence) continue;
      if (occurrence.incoming) steps(body, occurrence.incoming, occurrence.start, occurrence.lateralOrigin, pushed);
      const { exit } = occurrence.section;
      if (exit)
        steps(
          body,
          exit,
          occurrence.end,
          occurrence.lateralOrigin + exit.to.lateralOrigin - exit.from.lateralOrigin,
          pushed,
        );
      const { s, l } = sectionPosition(occurrence, vehicle.course.s, vehicle.course.l);
      for (const line of occurrence.section.barriers) {
        const { keep } = line;
        const key = keep > 0 ? 'left limit' : 'right limit';
        meet(body, key, false, keep, keep * (l - line.lateralAt(s)), line.slopeAt(s), pushed);
      }
    }
  };
}
