import assert from 'node:assert/strict';
import test from 'node:test';
import { LINE } from '../../src/race/course-lane-field.js';
import { CONDUCT, ON_GOAL, createLaneFollowing } from '../../src/race/lane-following.js';
import {
  PLANNED_DRIVER,
  steeringLookahead,
  steeringPathReach,
  traceSteeringPath,
} from '../../src/race/planned-driver.js';

// A straight road with the racing line at lateral 0, its edges 7 m either side and the ground 15 m. Drivers plan at
// 8 m/s² of braking and of lateral acceleration and 40 m/s without a vehicle ahead.
const FREE = 40,
  BRAKING = 8;
const laneField = {
  targetL: (s, intent) => (intent.offset ? intent.offset(s) : 0),
  adjacentLanes: () => [],
};
const terms = {
  lookahead: PLANNED_DRIVER.lookahead,
  endSpeedSquared: () => 0,
  traceSteering: (path, s, l, heading, speed, target) =>
    traceSteeringPath(path, s, l, heading, steeringLookahead(speed), target),
  steeringReach: steeringPathReach,
};
const driver = {
  passes: true,
  braking: BRAKING,
  utilization: 1,
  speedCap: FREE,
  limits: { lateralLimit: () => BRAKING },
  terms,
};
const vehicle = (s, l, speed, own = null) => ({
  s,
  l,
  length: 4,
  width: 2,
  speed,
  pace: speed,
  heading: 0,
  target: l,
  path: () => l,
  driver: own,
  standing: false,
});

/**
 * The path the driver at the origin, at 40 m/s on the path `to` metres from the line, takes among `others` between road
 * `edges`: its choice (`path`, the driver's own `offset` when it keeps the path it is on, and `end`).
 */
function choose(others, to = 0, edges = { left: -7, right: 7 }) {
  const following = createLaneFollowing(laneField, { end: Infinity });
  const self = vehicle(0, to, FREE, driver);
  const offset = { to, beside: null, clearing: false, move: ON_GOAL, alongside: new Map() };
  const sightings = [self, ...others].sort((a, b) => a.s - b.s);
  const speedBehind = (end) =>
    end === null
      ? FREE
      : Math.min(
          FREE,
          Math.sqrt(
            end.speed ** 2 +
              2 *
                BRAKING *
                Math.max(0, end.s - self.s - end.clearance - end.gap - FREE * PLANNED_DRIVER.responseSeconds),
          ),
        );
  const { path, end } = following.offsetTarget({ lane: LINE, at: 0 }, self, sightings, {
    line: () => 0,
    path: () => to,
    edges: () => edges,
    ground: () => ({ left: -15, right: 15 }),
    offset,
    lapLength: null,
    speedBehind,
  });
  return { path, end: end && { ...end }, kept: path === offset };
}

// Beside a 2 m wide vehicle a 2 m wide driver keeps half the two widths plus `clearance`.
const SIDE = 2 + CONDUCT.clearance;

test('a driver keeps the path it is on while nothing ahead holds it', () => {
  assert.ok(choose([]).kept);
  // A vehicle ahead on its path at its own speed holds nothing.
  assert.ok(choose([vehicle(60, 0, FREE)]).kept);
});

test('a driver passes a slow vehicle ahead by a side of its path, the left on a tie', () => {
  const { path, kept, end } = choose([vehicle(80, 0, 20)]);
  assert.ok(!kept);
  assert.equal(path.beside?.side, -1);
  assert.equal(path.beside.room, SIDE);
  assert.equal(end, null);
  // Its move starts from the driver's own lateral and ends on the goal.
  assert.ok(path.move.deviation === SIDE && path.move.length > 0);
});

test('a driver whose sides are shut follows on the path it is on', () => {
  // The road's right edge 3 m away (the right side beyond the edge margin) and a vehicle alongside on the left: no side
  // keeps its room, so it follows the slow vehicle on its path.
  const slow = vehicle(80, 0, 20);
  const { kept, end } = choose([slow, vehicle(-1, -SIDE, FREE)], 0, { left: -7, right: 3 });
  assert.ok(kept);
  // Its plan ends that vehicle's following gap short of it, at its speed.
  assert.equal(end?.s, 80 - (CONDUCT.stopGap + 20 * CONDUCT.followSeconds));
  assert.equal(end?.speed, 20);
});

test('a driver goes beside a fixed object over the ground inside the course limits', () => {
  const object = {
    s: 100,
    l: 0,
    length: 1,
    width: 1,
    speed: 0,
    pace: 0,
    heading: 0,
    target: 0,
    path: () => 0,
    driver: null,
    standing: true,
  };
  const { path } = choose([object]);
  assert.equal(path.clearing, true);
  assert.equal(path.beside?.vehicle.standing, true);
  assert.equal(path.beside.room, (2 + 1) / 2 + CONDUCT.clearance);
});
