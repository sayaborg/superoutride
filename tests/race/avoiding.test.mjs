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
  path: () => l,
  way: null,
  standing: false,
  ...own,
});
const object = (s, l) => vehicle(s, l, 0, { length: 1, width: 1, standing: true });

/**
 * The way the driver `self` finds among `others` between road `edges`, along the racing line or keeping a lane
 * (`keeps`), at its plan's speeds `speedAt`: `at(s)`, its offset at station s, its timetable `way`, and the end of its
 * plan `behind` whom it waits for.
 */
function find(others, own = {}) {
  const { self = vehicle(0, 0, FREE), edges = 7, ground = 15, lapLength = null, speed = FREE } = own;
  const { until = Infinity, keeps = false, speedAt = () => speed } = own;
  const finder = createWayFinder({
    roadEdges: () => ({ left: -edges, right: edges }),
    groundEdges: () => ({ left: -ground, right: ground }),
    lapLength,
  });
  const way = createWay();
  // The speed a driver braking at 8 m/s² may have now before an end.
  const allows = ({ s, clearance, gap, speed: kept }) =>
    Math.sqrt(kept ** 2 + 16 * Math.max(0, s - clearance - gap - self.s));
  const end = finder.find(
    way,
    self,
    { at: () => 0, lane: keeps ? () => 0 : null },
    [self, ...others],
    speedAt,
    until,
    0,
    allows,
  );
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

// 14 m wide: beside it the road leaves no room, nor does the ground of `NARROW`.
const WIDE = { width: 14 };
const NARROW = { self: vehicle(0, 0, 30), speed: 30, ground: 7 };

test('whom a driver waits for does not depend on the order it sees the others in', () => {
  const orders = (list) =>
    list.length < 2
      ? [list]
      : list.flatMap((one, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [one, ...rest]));
  const scenes = {
    standing: [vehicle(60, 0, 0, { ...WIDE, length: 1, standing: true }), vehicle(62, 0, 0, WIDE)],
    // The first two, abreast and equally fast, leave a place at once.
    moving: [vehicle(40, -3, 15, { width: 5 }), vehicle(40, 2, 15, { width: 9 }), vehicle(47, 0, 15, WIDE)],
    both: [vehicle(45, 0, 10, WIDE), vehicle(60, 0, 0, WIDE), vehicle(62, 0, 0, { ...WIDE, standing: true })],
  };
  for (const [name, others] of Object.entries(scenes)) {
    const [first, ...rest] = orders(others).map((order) => {
      const { way, behind } = find(order, NARROW);
      return { offsets: [...way.offsets], times: [...way.times], behind };
    });
    assert.ok(first.behind, `${name}: it waits`);
    for (const other of rest) assert.deepEqual(other, first, name);
  }
});

test('nothing farther loosens the end a nearer one makes of the plan', () => {
  const self = vehicle(0, 0, 60, { length: 2 });
  const fixed = (s) => vehicle(s, 0, 0, { width: 3, length: 0, standing: true });
  const own = { self, speed: 60, edges: 2, ground: 2 };
  const alone = find([fixed(15)], own).behind;
  assert.equal(alone.s, 15);
  assert.deepEqual(find([fixed(15), fixed(41)], own).behind, alone);
  // Nor one that leaves nearer the end of one that stays, and the other way about.
  const slow = vehicle(20, 0, 5, WIDE),
    stands = vehicle(60, 0, 0, WIDE);
  assert.deepEqual(find([slow, stands], NARROW).behind, find([slow], NARROW).behind);
});

test('a driver waits for the one in its way however many others it sees', () => {
  const beside = Array.from({ length: 2 ** 15 }, () => object(60, 100));
  const alone = find([vehicle(60, 0, 0, WIDE)], NARROW).behind;
  assert.equal(alone.s, 60);
  assert.deepEqual(find([...beside, vehicle(60, 0, 0, WIDE)], NARROW).behind, alone);
});

test('a driver waits, however long, where another way leads into something that stays', () => {
  const size = { width: 1, length: 1 };
  const self = vehicle(0, 0, 5, size);
  const slow = [-1.6, 1.6].map((l) => vehicle(0.1, l, 0.51, size));
  const { way } = find([vehicle(5, 0, 0, { width: 0.2, length: 1, standing: true }), ...slow], {
    self,
    speed: 5,
    until: 5,
  });
  assert.equal(way.count, 1);
  assert.ok(Math.abs(way.offsets[1]) >= 1, `${way.offsets[1]} beside it`);
  assert.ok(way.times[1] > 12, `${way.times[1]} s`);
});

test('a driver that keeps its lane waits behind a slower vehicle, however slow, and goes beside one that stays', () => {
  for (const speed of [20, 2, 0.6]) {
    const { way, behind } = find([vehicle(60, 0, speed)], { keeps: true });
    assert.ok(way.offsets.every((offset) => offset === 0));
    assert.deepEqual([behind.s, behind.speed], [60, speed]);
  }
  for (const one of [vehicle(100, 0, 0), object(100, 0)]) {
    const { at, behind } = find([one], { keeps: true });
    assert.equal(behind, null);
    assert.ok(Math.abs(at(100)) >= (one.width + 2) / 2, `${at(100)}`);
    // No sooner than it must, and back at once.
    assert.equal(at(20), 0);
    assert.equal(at(190), 0);
  }
});

test('a driver that keeps its lane goes back to it from beside it no faster than a way goes across', () => {
  const { way } = find([], { keeps: true, self: vehicle(0, 6, FREE) });
  for (let i = 1; i <= way.count; i++) {
    const across = Math.abs(way.offsets[i] - way.offsets[i - 1]);
    // To the nearest column.
    assert.ok(across <= WAY.across * (way.times[i] - way.times[i - 1]) + WAY.column / 2 + 1e-9, `${across} m`);
  }
  assert.equal(way.offsets.at(-1), 0);
});

test('a driver whose plan stops never comes to where it does, and the others go round it as round one that stays', () => {
  // It stands 2 m short of where its plan stops.
  const other = vehicle(100, 0, 0);
  const { way } = find([], { self: other, speedAt: (s) => (s >= 102 ? 0 : 5) });
  assert.equal(way.times[way.count], Infinity);
  other.way = way;
  other.path = (s) => wayOffset(way, s);
  const round = find([other]),
    stays = find([vehicle(100, 0, 0)]);
  assert.deepEqual([...round.way.offsets], [...stays.way.offsets]);
  assert.ok(Math.abs(round.at(100)) >= SIDE);
  // One still driving, as fast as itself, holds the way it leaves no room beside from where its own plan stops.
  const coming = vehicle(60, 0, 30, WIDE);
  coming.path = () => 0;
  coming.way = find([], { ...NARROW, self: coming }).way;
  assert.equal(find([coming], NARROW).behind, null);
  coming.way = find([], { ...NARROW, self: coming, speedAt: (s) => (s >= 150 ? 0 : 30) }).way;
  assert.equal(find([coming], NARROW).behind.s, 60);
  // One slower covers nothing beyond there: a driver goes round it, and back to its line, as round one standing there.
  const slower = vehicle(60, 0, 25);
  slower.path = () => 0;
  slower.way = find([], { self: slower, speedAt: (s) => (s >= 100 ? 0 : 25) }).way;
  const passes = find([slower]);
  assert.ok(Math.abs(passes.at(100)) >= SIDE);
  assert.ok(Math.abs(passes.at(200)) <= WAY.column);
});

test('a driver enters no place a vehicle alongside is in, whichever way that moves and whoever drives it', () => {
  // Its lane's line leads into the lane of one alongside, 4 m to the right; from beside it, it goes on behind it, or
  // where that one is going back, once it has left.
  const line = { at: (s) => 2 * (1 - Math.cos(Math.PI * Math.min(1, s / 30))), lane: () => 0 };
  const finder = createWayFinder({
    roadEdges: () => ({ left: -2, right: 6 }),
    groundEdges: () => ({ left: -2, right: 6 }),
    lapLength: null,
  });
  const way = createWay(),
    held = createWay();
  held.count = 1;
  held.stations.set([1, 61]);
  held.times.set([0, 60]);
  for (const speed of [-3, -0.6, 0, 0.6, 3, 10])
    for (const its of [null, held]) {
      const self = vehicle(0, 0, 10),
        other = vehicle(1, 4, speed, { way: its });
      finder.find(
        way,
        self,
        line,
        [self, other],
        () => 10,
        Infinity,
        0,
        () => 0,
      );
      for (let i = 1; i <= way.count; i++) {
        const s = way.stations[i],
          t = way.times[i],
          beside = Math.abs(line.at(s) + way.offsets[i] - other.l) >= 2,
          at = its && speed > 0 ? 1 + t : 1 + speed * t;
        assert.ok(beside || Math.abs(s - at) >= 4 - 1e-9, `at ${speed} m/s: ${s} m at ${t} s, it at ${at} m`);
      }
    }
});
