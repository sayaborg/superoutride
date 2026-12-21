import assert from 'node:assert/strict';
import test from 'node:test';
import { LINE } from '../../src/race/course-lane-field.js';
import { CONDUCT, createLaneFollowing, laneIntent } from '../../src/race/lane-following.js';
import {
  PLANNED_DRIVER,
  steeringLookahead,
  steeringPathReach,
  traceSteeringPath,
} from '../../src/race/planned-driver.js';

// A straight road with the racing line at lateral 0, its edges 7 m either side and the ground 15 m. Drivers plan at
// 8 m/s² of braking and 40 m/s without a vehicle ahead.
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
const driver = { passes: true, braking: BRAKING, terms };
const vehicle = (s, l, speed, own = null) => ({
  s,
  l,
  length: 4,
  width: 2,
  speed,
  heading: 0,
  target: l,
  path: () => l,
  driver: own,
  standing: false,
});

/**
 * The target the driver at the origin, at 40 m/s heading for `to` by a move from station `at` over `length` metres, takes
 * among `others` between road `edges`: its offset, the station it is to be reached by and whether it is beside a fixed
 * object.
 */
function aim(others, to = 0, edges = { left: -7, right: 7 }, { at = 0, length = 0 } = {}) {
  const following = createLaneFollowing(laneField, { end: Infinity });
  const self = vehicle(0, to, FREE, driver);
  const offset = { from: to, to, at, length, clearing: false, beside: null, alongside: new Map() };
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
  const target = following.offsetTarget(laneIntent(self.width, LINE, 0), self, sightings, {
    line: () => 0,
    path: () => to,
    edges: () => edges,
    ground: () => ({ left: -15, right: 15 }),
    offset,
    lapLength: null,
    speedBehind,
  });
  return { ...target };
}
/** The offset `aim` gives. */
const avoid = (...args) => aim(...args).value;

// Beside a 2 m wide vehicle a 2 m wide driver keeps half the two widths plus `clearance`.
const SIDE = 2 + CONDUCT.clearance;

test('a driver passing a vehicle whose side another vehicle blocks takes the other side or the side beyond it', () => {
  const slow = vehicle(80, 0, 20);
  // Passing by the left, nothing in the way: it keeps that side.
  assert.equal(avoid([slow], -SIDE), -SIDE);
  // Another slow vehicle in that side: it moves to the right of the first, or to the left of the second.
  const value = avoid([slow, vehicle(60, -SIDE, 20)], -SIDE);
  assert.ok(value === SIDE || value === -2 * SIDE, `${value}`);
});

test('a driver leaves the line only for a path faster by the passing margin, and keeps its side while the line is held', () => {
  // A vehicle ahead on the line holds the plan below its free speed by less than the passing margin: it stays.
  const near = vehicle(
    FREE * PLANNED_DRIVER.responseSeconds + 4 + CONDUCT.stopGap + 39.9 * CONDUCT.followSeconds,
    0,
    39.9,
  );
  assert.equal(avoid([near]), 0);
  // A slow vehicle on the line: it goes by the left (the left on a tie).
  const slow = vehicle(80, 0, 20);
  assert.equal(avoid([slow]), -SIDE);
  // On that side it stays while the line is held, and goes back to the line once nothing holds the line.
  assert.equal(avoid([slow], -SIDE), -SIDE);
  assert.equal(avoid([], -SIDE), 0);
});

test('a driver does not move to a side a vehicle alongside takes, even to pass', () => {
  // A slow vehicle on the line, the road's right edge 3 m away (its right side beyond the edge margin): with the left
  // open it passes by the left; with a vehicle just behind alongside on the left it stays behind on the line.
  const slow = vehicle(80, 0, 20);
  const edges = { left: -7, right: 3 };
  assert.equal(avoid([slow], 0, edges), -SIDE);
  assert.equal(avoid([slow, vehicle(-1, -SIDE, FREE)], 0, edges), 0);
});

test('a driver moving to a side does not go back to the line while the move lasts, and does once it is over', () => {
  // Midway through a 60 m move to the left side, nothing holding the line: it keeps on to that side.
  assert.equal(avoid([], -SIDE, undefined, { at: -20, length: 60 }), -SIDE);
  // The move over: back to the line.
  assert.equal(avoid([], -SIDE, undefined, { at: -60, length: 60 }), 0);
});

test('a driver moves beside a vehicle over its usual length, and beside a fixed object ends the move before it', () => {
  // A slow vehicle 100 m ahead, closed on in 5 s, in which the driver's own path following takes it aside: the side it
  // takes has no station to be reached by.
  const beside = aim([vehicle(100, 0, 20)]);
  assert.equal(beside.value, -SIDE);
  assert.equal(beside.by, Infinity);
  assert.equal(beside.clearing, false);
  // A fixed object 1 m long and wide on the line 100 m ahead: beside it within the ground, the move ending half the two
  // lengths before it.
  const object = {
    s: 100,
    l: 0,
    length: 1,
    width: 1,
    speed: 0,
    heading: 0,
    target: 0,
    path: () => 0,
    driver: null,
    standing: true,
  };
  const clear = aim([object]);
  assert.equal(clear.value, -((2 + 1) / 2 + CONDUCT.clearance));
  assert.equal(clear.by, 100 - (4 + 1) / 2);
  assert.equal(clear.clearing, true);
});

test('a driver judged after another is judged by its own offset and width alone', () => {
  // The line at lateral 0, and lanes that lie by the vehicle they are read for.
  const field = {
    targetL: (s, intent) => (intent.lane === LINE ? (intent.offset?.(s) ?? 0) : 10 + 3 * intent.width),
    adjacentLanes: (s, lane, width) => (width > 1.5 ? [] : [0]),
  };
  const wide = { ...laneIntent(2, LINE, 0), offset: () => 5 };
  const narrow = laneIntent(1, LINE, 0);
  // A vehicle standing on the line, another 5 m beside it.
  const others = [vehicle(60, 0, 0), vehicle(80, 5, 0)];
  const judge = (following, intent, l) => {
    const self = { ...vehicle(0, l, FREE, driver), width: intent.width };
    const { s, clearance, gap, speed } = following.leader(intent, self, [self, ...others]);
    return { s, clearance, gap, speed };
  };
  const alone = judge(createLaneFollowing(field, { end: Infinity }), narrow, 0);
  const shared = createLaneFollowing(field, { end: Infinity });
  assert.equal(judge(shared, wide, 5).s, 80);
  assert.equal(alone.s, 60);
  assert.deepEqual(judge(shared, narrow, 0), alone);
});
