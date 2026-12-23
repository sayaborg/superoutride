import assert from 'node:assert/strict';
import test from 'node:test';
import { admitModels } from '../../tools/road-data/shared/course-models.ts';
import { profileOf } from '../../tools/road-data/shared/road-profile.ts';
import { lapHeights } from '../../tools/road-data/final-lap-2/final-lap-2-course.ts';
import { INTERVAL_UNITS, INTERVALS, LAP_UNITS } from '../../tools/road-data/final-lap-2/final-lap-2-road.ts';

/** A unit's metres by the clock, a cell's units (where the pieces' grades change), and a small lap's runs' factors. */
const METRES = 0.01;
const CELL = 4 * INTERVAL_UNITS;
const factors = [0.6, 1.5, 0.8, 1.25];

/** A lap whose runs, a quarter of its intervals each, are laid at their factors: its stations and its length. */
function laidLap() {
  const lengths = Array.from(
    { length: INTERVALS },
    (_, i) => INTERVAL_UNITS * METRES * factors[Math.floor((i * factors.length) / INTERVALS)],
  );
  const starts = [0];
  for (const l of lengths) starts.push(starts.at(-1) + l);
  const length = starts.at(-1);
  const fromStart = (u) => {
    const i = Math.floor(u / INTERVAL_UNITS);
    return starts[i] + ((u % INTERVAL_UNITS) / INTERVAL_UNITS) * lengths[i];
  };
  return { length, fromStart };
}

/** A piece: a grade, and changes over cells (`[from cell, to cell, change]`), metres along its stretch. */
const piece = (grade, changes) => ({
  stretch: LAP_UNITS * METRES,
  grade,
  changes: changes.map(([a, b, change]) => ({ from: a * CELL * METRES, to: b * CELL * METRES, change })),
});

test('a lap of runs laid at different lengths keeps its grade where they meet, and closes', () => {
  const { length, fromStart } = laidLap();
  // The line a third of the way into an interval, so that the lap is cut there too.
  const line = 37 * INTERVAL_UNITS + 85;
  const atLine = fromStart(line);
  const station = (u) => (((fromStart(u) - atLine) % length) + length) % length;
  const changes = [
    [10, 20, 0.04],
    [60, 63, -0.07],
    [128, 130, 0.02],
    [200, 240, 0.015],
  ];
  const heights = lapHeights(piece(0.01, changes), METRES, station, length, line);
  assert.equal(heights.factor, (LAP_UNITS * METRES) / length);
  const road = profileOf(heights.bends, [], heights.kinks);
  // Each change is there, as steep as the laid length makes it: the road is neither flat nor straightened.
  for (const [from, to, change] of changes) {
    const [before, after] = [from, to].map((cell) => road.grade(station(cell * CELL)));
    assert.ok(Math.abs(after - before - change * heights.factor) <= 1e-12, `cells ${from} to ${to}: ${after - before}`);
  }
  // No step: no kink within the lap, and each bend's grade at its end the next one's at its start.
  assert.deepEqual(
    road.kinks.filter((k) => k.at > 0),
    [],
  );
  const bends = [...road.bends].sort((p, q) => p.from - q.from);
  let most = 0,
    meetings = 0;
  for (let i = 1; i < bends.length; i++) {
    const [p, q] = [bends[i - 1], bends[i]];
    if (Math.abs(p.to - q.from) > 1e-9) continue;
    meetings++;
    most = Math.max(most, Math.abs(road.grade(p.from) + p.curvature * (p.to - p.from) - road.grade(q.from)));
  }
  assert.ok(meetings > 0, 'no bend meets another');
  assert.ok(most <= 1e-12, `the grade steps by ${most}`);
  assert.ok(Math.abs(road.height(length)) <= 1e-9, `the lap ends ${road.height(length)} m up`);
  assert.ok(Math.abs(road.grade(length) - road.grade(0)) <= 1e-9, "the lap's grade does not close");
});

/** A circle 50 m about its centre, two half-circles from its start line: a segment from `from` to `to` (radians). */
const half = (from, to, s) => ({
  type: 'arc',
  start_xy_m: [50 * Math.cos(from), 50 * Math.sin(from)],
  end_xy_m: [50 * Math.cos(to), 50 * Math.sin(to)],
  center_xy_m: [0, 0],
  radius_m: 50,
  sweep_rad: Math.PI,
  length_m: 50 * Math.PI,
  s_start_m: s,
  s_end_m: s + 50 * Math.PI,
});

/** A layout's document (schema 3.0) of the circle, its start line at its origin, with `extra` fields. */
const circle = (extra) => [
  {
    name: 'circle',
    source: 'tracks/circle.json',
    document: {
      schema_version: '3.0',
      id: 'circle',
      game: 'AN ORIGINAL',
      game_course: 'A CIRCLE',
      geometric_length_2d_m: 100 * Math.PI,
      start_pose: { x_m: 0, y_m: 0, heading_rad: Math.PI / 2 },
      ...extra,
      segments: [half(0, Math.PI, 0), half(Math.PI, 2 * Math.PI, 50 * Math.PI)].map((s) => ({
        ...s,
        start_xy_m: [s.start_xy_m[0] - 50, s.start_xy_m[1]],
        end_xy_m: [s.end_xy_m[0] - 50, s.end_xy_m[1]],
        center_xy_m: [-50, 0],
      })),
    },
  },
];

test("a model's course is read from its layout", () => {
  const model = admitModels(circle({})).get('circle');
  assert.equal(model.course, 'AN ORIGINAL A CIRCLE');
});
