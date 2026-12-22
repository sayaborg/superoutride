import assert from 'node:assert/strict';
import test from 'node:test';
import { createWay, createWayFinder, wayOffset, WAY } from '../../src/race/way.js';

// A straight road with the racing line at lateral 0, its edges 7 m either side and the ground 15 m, on which the driver
// at the origin plans 40 m/s.
const FREE = 40;
const vehicle = (s, l, speed, own = {}) => ({
  s,
  l,
  length: 4,
  width: 2,
  speed,
  heading: 0,
  target: l,
  path: () => l,
  driver: null,
  way: null,
  standing: false,
  ...own,
});
const object = (s, l) => vehicle(s, l, 0, { length: 1, width: 1, standing: true });

/**
 * The way the driver `self` finds among `others` between road `edges`: `at(s)`, its offset at station s, its timetable
 * `way`, and the end of its plan `behind` whom it waits for.
 */
function find(others, { self = vehicle(0, 0, FREE), edges = 7, lapLength = null, speed = FREE } = {}) {
  const finder = createWayFinder({
    line: () => 0,
    roadEdges: () => ({ left: -edges, right: edges }),
    groundEdges: () => ({ left: -15, right: 15 }),
    lapLength,
  });
  const way = createWay();
  const end = finder.find(way, self, [self, ...others], () => speed, Infinity, 0);
  return { way, at: (s) => wayOffset(way, s), behind: end && { ...end } };
}
// Beside a 2 m wide vehicle a 2 m wide driver keeps half the two widths plus `clearance`.
const SIDE = 2 + WAY.clearance;

test('alone a driver keeps the line, and goes back to it from beside it', () => {
  const alone = find([]);
  assert.deepEqual([...alone.way.offsets], Array(WAY.stages + 1).fill(0));
  assert.equal(alone.behind, null);
  const beside = find([], { self: vehicle(0, 3, FREE) });
  assert.equal(beside.at(0), 3);
  assert.equal(beside.at(200), 0);
});

test('a driver goes beside a slower vehicle where it meets it, without waiting', () => {
  // 80 m ahead at half its speed: met 160 m on.
  const { at, behind } = find([vehicle(80, 0, 20)]);
  assert.equal(behind, null);
  assert.ok(Math.abs(at(160)) >= SIDE, `${at(160)} beside it`);
});

test('a driver behind a vehicle as fast as itself keeps the line', () => {
  const { way, behind } = find([vehicle(40, 0, FREE)]);
  assert.ok(way.offsets.every((offset) => offset === 0));
  assert.equal(behind, null);
});

test('a driver takes the side no vehicle blocks', () => {
  for (const side of [-1, 1]) {
    const { at, behind } = find([vehicle(80, 0, 20), vehicle(80, side * SIDE, 20)], { edges: 5 });
    assert.equal(behind, null);
    assert.ok(-side * at(160) >= SIDE, `${at(160)}, the ${side < 0 ? 'left' : 'right'} blocked`);
  }
});

test('a driver waits behind vehicles that leave it no side, as far as one that drives keeps behind it', () => {
  const { behind } = find([vehicle(40, 0, 20), vehicle(40, 3, 20), vehicle(40, -3, 20)], { edges: 4.5 });
  assert.equal(behind.s, 40);
  assert.equal(behind.speed, 20);
  assert.ok(behind.gap >= 20 * WAY.headway);
});

test('a driver does not move into a vehicle alongside', () => {
  // A slow vehicle ahead on the line and one at its own speed alongside on the left, which keeps there.
  const { at } = find([vehicle(80, 0, 20), vehicle(-1, -SIDE, FREE)], { edges: 5 });
  assert.ok(at(160) >= SIDE, `${at(160)}`);
});

test('a driver gives a faster vehicle coming from behind the place it is heading for', () => {
  // Beside the line to the right, back to it but for one coming along the line half as fast again.
  const self = vehicle(0, SIDE + 0.1, FREE);
  const { at } = find([vehicle(-15, 0, 60)], { self });
  assert.ok(find([], { self }).at(30) < SIDE);
  assert.ok(at(30) >= SIDE - WAY.column, `${at(30)}`);
  assert.equal(at(250), 0);
});

test("a driver reads another's timetable: one about to leave the line does not hold it there", () => {
  const other = vehicle(60, 0, 20);
  const way = createWay();
  way.count = 2;
  // It goes 4 m to the right within 20 m and stays there.
  way.stations.set([60, 80, 220]);
  way.times.set([0, 1, 8]);
  way.offsets.set([0, 4, 4]);
  other.way = way;
  other.path = (s) => wayOffset(way, s);
  const { way: own, behind } = find([other]);
  assert.equal(behind, null);
  assert.ok(own.offsets.every((offset) => offset === 0));
});

test('a driver goes beside a standing object, over the ground where the road leaves no room', () => {
  const clear = (1 + 2) / 2;
  const { at, behind } = find([object(100, 0)]);
  assert.equal(behind, null);
  assert.ok(Math.abs(at(100)) >= clear, `${at(100)}`);
  // Objects across the whole road: beyond its edge, on the ground.
  const across = Array.from({ length: 7 }, (_, k) => object(200, -4.2 + 1.4 * k));
  const around = find(across, { edges: 4 });
  assert.equal(around.behind, null);
  assert.ok(Math.abs(around.at(200)) >= 4.2 + clear, `${around.at(200)}`);
  // Across the ground too: it stops short of them.
  const wall = Array.from({ length: 23 }, (_, k) => object(200, -15.4 + 1.4 * k));
  assert.equal(find(wall).behind.speed, 0);
});

test('on a circuit a driver goes among the vehicles of other laps as among those of its own', () => {
  const own = find([vehicle(40, 0, 20)]);
  for (const laps of [-2, 1]) {
    const other = find([vehicle(40 + 1000 * laps, 0, 20)], { lapLength: 1000 });
    assert.deepEqual([...other.way.offsets], [...own.way.offsets]);
  }
});
