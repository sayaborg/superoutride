import assert from 'node:assert/strict';
import { courseRoadsAt } from '../../src/course/course-lanes.js';
import { routeSectionS } from '../../src/course/course-route.js';
import { supportedTargetSurface, publishVehicleRenderY } from '../../src/vehicle/physics/vehicle-physics.js';
import { fieldDrives } from './driving-observers.mjs';
import { initializePlanCoordinateObservation } from '../../src/vehicle/physics/vehicle-state.js';

/*
 * How a scenario drives the player once READY lets it go: each policy's input (null hands the player to its run
 * driver, the standard driver), its speed when it is prepared, where it stands the player before READY, whether it
 * sends the player off the road (`offRoad`), the observers it adds and what it must have shown.
 */

const idle = { steering: 0, throttle: false, brake: false };

/**
 * The closed course limits at a route station, as route laterals: each side's limit where that side's limit runs, else
 * null.
 */
function closedLimitsAt(scene, s) {
  const occurrence = scene.runtime.route.at(s);
  if (!occurrence) return { left: null, right: null };
  const nativeS = routeSectionS(occurrence, s);
  const at = (keep) => {
    const line = occurrence.section.barriers.find((b) => b.keep === keep && nativeS >= b.start && nativeS <= b.end);
    return line ? line.lateralAt(nativeS) - occurrence.lateralOrigin : null;
  };
  return { left: at(1), right: at(-1) };
}

function pavementBounds(scene, vehicle) {
  const occurrence = scene.runtime.route.at(vehicle.course.s);
  if (!occurrence) return null;
  const s = routeSectionS(occurrence, vehicle.course.s);
  const roads = courseRoadsAt(occurrence.section.lanes, s);
  if (!roads.length) return null;
  return {
    left: Math.min(...roads.map((r) => r.left)) - occurrence.lateralOrigin,
    right: Math.max(...roads.map((r) => r.right)) - occurrence.lateralOrigin,
  };
}

/**
 * Stands the player still at a route station, turned a quarter turn toward the left course limit, its centre where its
 * front contact station reaches `reach` metres past the limit.
 */
function placeBroadside(scene, vehicle, model, s, reach) {
  const p = model.compiledVehicle;
  const limit = closedLimitsAt(scene, s).left;
  assert.notEqual(limit, null, 'no closed left course limit at the broadside station');
  const l = limit + p.frontAxle - reach;
  const surface = supportedTargetSurface(scene.world, s, l);
  vehicle.x = surface.point.x + surface.normal.x * p.desiredCgHeight;
  vehicle.y = surface.point.y + surface.normal.y * p.desiredCgHeight;
  vehicle.z = surface.point.z + surface.normal.z * p.desiredCgHeight;
  vehicle.yaw = Math.atan2(surface.horizontalTangent.x, surface.horizontalTangent.z) - Math.PI / 2;
  vehicle.pitch = 0;
  vehicle.yawRate = vehicle.pitchRate = 0;
  vehicle.velocityX = vehicle.velocityY = vehicle.velocityZ = 0;
  vehicle.frontWheelOmega = vehicle.rearWheelOmega = 0;
  vehicle.course = initializePlanCoordinateObservation(scene.world.coordinates, vehicle.x, vehicle.z, s);
  publishVehicleRenderY(vehicle, model);
}

/**
 * Lifts the player above the road at a route station, its centre `height` metres above its ride height, level with the
 * road and moving along it at `speed` with its wheels rolling.
 */
function placeAirborne(scene, vehicle, model, s, height, speed) {
  const p = model.compiledVehicle;
  const surface = supportedTargetSurface(scene.world, s, vehicle.course.l);
  const lift = p.desiredCgHeight + height;
  vehicle.x = surface.point.x + surface.normal.x * lift;
  vehicle.y = surface.point.y + surface.normal.y * lift;
  vehicle.z = surface.point.z + surface.normal.z * lift;
  vehicle.yaw = Math.atan2(surface.horizontalTangent.x, surface.horizontalTangent.z);
  vehicle.pitch = surface.gradeAngle;
  vehicle.yawRate = vehicle.pitchRate = 0;
  vehicle.velocityX = surface.tangent.x * speed;
  vehicle.velocityY = surface.tangent.y * speed;
  vehicle.velocityZ = surface.tangent.z * speed;
  vehicle.frontWheelOmega = speed / p.frontStation.rollingRadius;
  vehicle.rearWheelOmega = speed / p.rearStation.rollingRadius;
  vehicle.course = initializePlanCoordinateObservation(scene.world.coordinates, vehicle.x, vehicle.z, s);
  publishVehicleRenderY(vehicle, model);
}

/**
 * How far the player's contacts reach past a closed course limit, at the farthest, and the support they read there: a
 * broadside stand reaches past the limit and keeps both contacts loaded on ground from its first free step on.
 */
function broadsideReach({ scene, vehicle, actor }) {
  let limitReach = null,
    unsupportedTicks = 0;
  const p = actor.model.compiledVehicle;
  return {
    step({ tick, held }) {
      if (held) return;
      const { s, l } = vehicle.course;
      const limits = closedLimitsAt(scene, s);
      const heading = scene.world.coordinates.toWorld(s, l, { x: 0, z: 0, s: 0, l: 0, heading: 0 }).heading;
      const across = Math.sin(vehicle.yaw - heading);
      const contacts = [
        { l: l + across * p.frontAxle, tire: vehicle.tires.front },
        { l: l - across * p.rearAxle, tire: vehicle.tires.rear },
      ];
      const past = (c) =>
        Math.max(
          limits.left === null ? -Infinity : limits.left - c.l,
          limits.right === null ? -Infinity : c.l - limits.right,
        );
      const reach = {
        past: Math.max(...contacts.map(past)),
        front: { load: contacts[0].tire.load, surface: contacts[0].tire.surface },
        rear: { load: contacts[1].tire.load, surface: contacts[1].tire.surface },
      };
      if (reach.past > (limitReach?.past ?? -Infinity)) limitReach = { tick, ...reach };
      if (!(reach.front.load > 0 && reach.rear.load > 0 && reach.front.surface && reach.rear.surface))
        unsupportedTicks++;
    },
    verdict() {
      assert.ok(limitReach.past > 0, 'no contact reached past the course limit');
      assert.equal(unsupportedTicks, 0, 'a contact lost its support behind the course limit');
    },
    evidence: () => ({ limitReach, unsupportedTicks }),
  };
}

/**
 * In the air the driven wheels spin up the engine, which no shift may follow: the flight's steps, the engine's highest
 * speed over redline and the shifts in it. The gear holds while the wheels take the engine past redline.
 */
function airborneShifts({ vehicle, actor }) {
  let airborneTicks = 0,
    airborneRedline = 0,
    airShifts = 0;
  return {
    step({ held, shiftBefore }) {
      if (held || vehicle.supported) return;
      airborneTicks++;
      const redline = vehicle.powertrain.engineRpm / actor.model.compiledVehicle.powertrain.redlineRpm;
      airborneRedline = Math.max(airborneRedline, Number(redline.toFixed(3)));
      if (vehicle.powertrain.shift.sequence !== shiftBefore) airShifts++;
    },
    verdict() {
      assert.equal(airShifts, 0, 'a gear changed in the air');
      assert.ok(airborneRedline > 1, 'the engine never passed redline in the air');
    },
    evidence: () => ({ airborneTicks, airborneRedline, airShifts }),
  };
}

export const POLICIES = Object.freeze({
  // The player's run driver drives, as the field does, to the outcome, which an unbounded scenario must reach in its time.
  finish: {
    input: () => null,
    observers: [fieldDrives],
    verdict({ scenario, race, setup }, { reached }) {
      if (scenario.bounded) return;
      assert.ok(reached, `${scenario.name}: did not reach its outcome`);
      // It reaches GOAL unless its run rules expect another outcome or leave it open.
      if (scenario.expect.outcome !== 'GOAL') return;
      assert.equal(race.outcome.status, 'GOAL');
      assert.equal(race.player.progress.acceptedFinishCount, setup.plan.laps);
    },
  },
  // Toward a course limit for a while, then back to the reference line: a run into a course limit succeeds by lasting
  // its time on the course, back on the road and driving on.
  limit: {
    initialSpeed: 30,
    offRoad: true,
    input: ({ scenario, race }) =>
      race.clock.elapsedSeconds < scenario.steerSeconds
        ? { ...idle, steering: scenario.steering, throttle: true }
        : null,
    verdict({ scene, vehicle }) {
      const bounds = pavementBounds(scene, vehicle);
      assert.ok(vehicle.course.l > bounds.left && vehicle.course.l < bounds.right, 'did not return to the road');
      assert.ok(Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed) > 20, 'did not drive on after the limit');
    },
  },
  // Stood against the course limit before READY, which holds it there until GO, then braked.
  broadside: {
    offRoad: true,
    place: ({ scenario, scene, vehicle, actor }) =>
      placeBroadside(scene, vehicle, actor.model, vehicle.course.s + scenario.ahead, scenario.reach),
    input: () => ({ ...idle, brake: true }),
    observers: [broadsideReach],
  },
  // Lifted above the road before READY, which holds it there until GO; the throttle open from GO, so the driven wheels
  // spin up in the air.
  airborne: {
    place: ({ scenario, scene, vehicle, actor }) =>
      placeAirborne(scene, vehicle, actor.model, vehicle.course.s + scenario.ahead, scenario.height, scenario.speed),
    input: () => ({ ...idle, throttle: true }),
    observers: [airborneShifts],
    verdict({ scenario }, { reached }) {
      if (!scenario.bounded) assert.ok(reached, `${scenario.name}: did not reach its outcome`);
    },
  },
});
