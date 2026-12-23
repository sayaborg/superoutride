import assert from 'node:assert/strict';
import test from 'node:test';
import { placeOf, placeParameters, stationOf } from '../../tools/course-viewer/course-place.ts';
import { solveCourseMap } from '../../tools/course-viewer/course-map.ts';
import { attachFlyControls, cameraBasis, eachFrame, moveCamera } from '../../tools/course-viewer/viewer-camera.ts';
import { createDrive } from '../../tools/course-viewer/viewer-drive.ts';
import { layOutCourse, sectionPoint } from '../../tools/course-viewer/viewer-layout.ts';
import { buildLanes, buildLimitCurtains } from '../../tools/course-viewer/viewer-overlays.ts';
import { buildBoards } from '../../tools/course-viewer/viewer-boards.ts';
import { buildGround, rgb555Bytes } from '../../tools/course-viewer/viewer-surfaces.ts';
import { pickBoard } from '../../tools/course-viewer/viewer-pick.ts';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { extendedColumn } from '../../src/image/sprite.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { readCourseDocumentBytes } from '../../src/course/course-document.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { ringDocument, withCourses } from '../course/ring-course.mjs';

// A ring whose first arc crosses a rise while its lanes move 8 m across it, one way and back, and whose last straight
// falls as far, so that its lap closes.
const ring = ringDocument(({ sections: [section, , last] }) => {
  const on = (offset) => ({ joint: 'c0', offset });
  section.centerLateral = [
    { at: { joint: 's0', offset: 0 }, lateral: -2.5 },
    { at: on(20), lateral: -2.5 },
    { at: on(60), lateral: 5.5 },
    { at: on(100), lateral: 5.5 },
    { at: on(140), lateral: -2.5 },
    { at: { joint: 'end', offset: 0 }, lateral: -2.5 },
  ];
  section.profile.splice(1, 0, { at: on(0), y: 0, curveLength: 0 }, { at: on(150), y: 9, curveLength: 0 });
  section.profile.at(-1).y = 9;
  const down = (offset) => ({ joint: 's2', offset });
  last.profile.splice(1, 0, { at: down(50), y: 0, curveLength: 0 }, { at: down(150), y: -9, curveLength: 0 });
  last.profile.at(-1).y = -9;
});
// One whose second Section's right lane narrows away on the straight and comes back, the ground's right edge with it.
const narrowing = ringDocument(({ sections: [, second] }) => {
  const wide = (offset, width) => ({ at: { joint: 's1', offset }, width });
  second.lanes[1].width = [
    wide(0, 5),
    wide(50, 0),
    wide(90, 0),
    wide(130, 5),
    { at: { joint: 'end', offset: 0 }, width: 5 },
  ];
});
// The same, its first two colors beneath meeting at 1.7 m, which the edge of the red over them crosses as the lane narrows.
const [RED, GREEN, BLUE] = [31, 31 << 5, 31 << 10];
const crossing = structuredClone(narrowing);
{
  const [, second] = crossing.sections;
  const [ground] = second.strips;
  const strip = (left, right, color) => ({ ...ground, left, right, color, material: null });
  const beneath = (color) => ({ near: color, far: [{ beyond: 100, color }] });
  second.strips = [
    strip(null, 1.7, beneath(GREEN)),
    strip(1.7, null, beneath(BLUE)),
    { ...ground, color: null },
    strip(null, { lane: 'b', side: 'right', offset: 0 }, RED),
  ];
}
const content = withCourses(await readDeliveredContent(), { ring, narrowing, crossing });
const materials = await loadSurfaceMaterials(content);
const [layout, narrowed, crossed] = await Promise.all(
  ['ring', 'narrowing', 'crossing'].map(async (id) => layOutCourse(await loadDeliveredCourse(content, id, materials))),
);

test('a board is picked where the height scale draws it: its road stretched, its own height kept', () => {
  // A picture 2 m wide and high, standing on a road 10 m up, 5 m before the eye, repeated once to its right.
  const quad = (x, mesh) => ({
    corners: [x - 1, 12, 5, x + 1, 12, 5, x - 1, 10, 5, x + 1, 10, 5],
    texels: [0, 0, 2, 0, 0, 2, 2, 2],
    lying: false,
    mesh,
  });
  const record = {
    road: 10,
    image: { levels: [{ width: 2, height: 2, pattern: { indexAt: () => 1 } }] },
    quads: [quad(0, 'standing'), quad(2, 'bandStanding')],
  };
  const meets = (x, y, k, shown = () => true) => pickBoard([record], [x, y, 0], [0, 0, 1], k, shown) !== null;
  for (const k of [0.5, 1, 2]) {
    assert.ok(meets(0, 10 * k + 0.1, k), `${k}`);
    assert.ok(meets(0, 10 * k + 1.9, k), `${k}`);
    assert.ok(!meets(0, 10 * k + 2.1, k), `${k}`);
    assert.ok(!meets(0, 10 * k - 0.1, k), `${k}`);
  }
  // Its repetitions hidden, the picture itself is still picked.
  const itself = (one) => one.mesh === 'standing';
  assert.ok(meets(0, 11, 1, itself));
  assert.ok(meets(2, 11, 1) && !meets(2, 11, 1, itself));
});

test("an address names a station within its Section, never past the Section's end", () => {
  for (const s of [785.6, 785.629, 0, 0.09, 12.3]) {
    const again = placeOf(`?${new URLSearchParams(placeParameters({ course: 'c', section: 'a', s }))}`).s;
    assert.ok(again <= s && s - again < 0.1 + 1e-9, `${s} → ${again}`);
    assert.equal(placeParameters({ course: 'c', section: 'a', s: again }).s, String(again));
  }
});

test('an address is admitted only at a station of its Section', () => {
  const [, second] = layout.sections;
  const { end } = second.section.coordinates.domain;
  const at = (s, section = second.section.id) => stationOf(layout, placeOf(`?course=ring&section=${section}&s=${s}`));
  assert.equal(at(0), second.routeStart);
  assert.equal(at(end - 0.1), second.routeStart + end - 0.1);
  assert.equal(at(end), second.routeStart + end);
  for (const s of [end + 0.1, 1e15, -1, 'Infinity', 'x']) assert.equal(at(s), null, `${s}`);
  assert.equal(at(0, 'nowhere'), null);
  // Another course's Section of the same name is not this one's.
  assert.equal(stationOf(layout, { course: 'renamed', section: second.section.id, s: 0 }), null);
});

test("the drive's car faces and climbs the way it goes, its lanes moving across a curve or not", () => {
  const drive = createDrive(layout.course, layout.route);
  // No station is within the drive's heading step of a bend in the lanes.
  const STEP = 0.1;
  for (const lane of [0, 1])
    for (let s = 150; s < 360; s += 7) {
      const [a, b] = [s, s + STEP].map((at) => drive.pose(drive.car(at, lane)));
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const turn = Math.atan2(dx, dz) - a.heading;
      assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 2e-3, `lane ${lane} at ${s} m turns ${turn}`);
      const climb = (b.y - a.y) / Math.hypot(dx, dz);
      assert.ok(Math.abs(climb - a.grade) < 1e-3, `lane ${lane} at ${s} m climbs ${climb}, not ${a.grade}`);
    }
});

test('moving the eye leaves it looking straight down, as Top does', () => {
  const camera = { position: [0, 100, 0], yaw: 0, pitch: Math.PI / 2, perspective: true, distance: 1, speed: 1 };
  moveCamera(camera, { ahead: 10, aside: 5, rise: 0, yaw: 0, pitch: 0 });
  assert.equal(cameraBasis(camera).forward[1], -1);
  assert.ok(camera.position.every((value, i) => Math.abs(value - [5, 90, 0][i]) < 1e-9));
});

test("a course's map ends its worker once solved, failed or ended, and hears nothing after", () => {
  const settings = { spacing: 2, margin: 10, tension: 0.3, lambda: 1, wall: 1, stripes: false };
  const done = {
    type: 'done',
    grid: { spacing: 2, nx: 1, nz: 1 },
    heights: Float32Array.of(0),
    stripes: null,
    unsettled: [],
    seconds: { terrain: 0, stripes: 0 },
  };
  /** `course`'s map on a worker that says `messages`; `draw` its drawing. */
  const run = (messages, draw = () => {}, course = layout) => {
    const worker = new EventTarget();
    let [ended, drawn, asked] = [0, 0, null];
    Object.assign(worker, { postMessage: (request) => (asked = request), terminate: () => ended++ });
    const say = (data) => worker.dispatchEvent(Object.assign(new Event('message'), { data }));
    const map = solveCourseMap(
      course,
      settings,
      () => {
        drawn++;
        draw();
      },
      () => {},
      () => worker,
    );
    for (const message of messages)
      if (message === 'end') map.end();
      else say(message);
    return { ended, drawn, asked, solved: map.solved, status: map.status };
  };
  assert.equal(run([]).ended, 0);
  assert.equal(run([]).asked.bands, null);
  const solved = run([done, done]);
  assert.deepEqual([solved.ended, solved.drawn, solved.solved], [1, 1, true]);
  // A map without stripes reads no color.
  const colorless = layout.sections.map((placed) => ({
    ...placed,
    section: Object.create(placed.section, { appearance: { get: () => assert.fail('a color read') } }),
  }));
  assert.equal(run([done], undefined, { ...layout, sections: colorless }).solved, true);
  const ended = run(['end', done]);
  assert.deepEqual([ended.ended, ended.drawn, ended.solved], [1, 0, false]);
  const undrawable = () => {
    throw new Error('too large');
  };
  for (const failed of [run([{ type: 'error', message: 'too large' }]), run([done], undrawable)]) {
    assert.deepEqual([failed.ended, failed.solved], [1, false]);
    assert.match(failed.status, /failed: too large/);
  }
});

/** The page's frames and events in Node, for what is done within `act`: `frame(ms)` runs the frames asked for. */
function onPage(t, act) {
  let [now, id] = [0, 0];
  const asked = new Map();
  const page = {
    window: new EventTarget(),
    requestAnimationFrame: (run) => (asked.set(++id, run), id),
    cancelAnimationFrame: (one) => asked.delete(one),
  };
  t.mock.method(performance, 'now', () => now);
  Object.assign(globalThis, page);
  try {
    act((ms) => {
      now += ms;
      const runs = [...asked.values()];
      asked.clear();
      for (const run of runs) run(now);
      return runs.length;
    });
  } finally {
    for (const name of Object.keys(page)) delete globalThis[name];
  }
}

test('frames begun and stopped within one frame leave one step a frame', (t) =>
  onPage(t, (frame) => {
    const steps = [];
    const begin = (name) => eachFrame((seconds) => steps.push([name, seconds]) < 3);
    for (const name of ['first', 'second']) begin(name)();
    begin('last');
    for (let i = 0; i < 5; i++) assert.equal(frame(50), i < 3 ? 1 : 0);
    assert.deepEqual(steps, Array(3).fill(['last', 0.05]));
  }));

test('one finger on the left moves the eye, two only raise it, by their middle, and one left alone starts anew', (t) =>
  onPage(t, (frame) => {
    const element = Object.assign(new EventTarget(), {
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, width: 800 }),
      clientHeight: 400,
    });
    const moved = { ahead: 0, aside: 0, rise: 0, yaw: 0, pitch: 0 };
    const move = (motion) => Object.keys(moved).forEach((key) => (moved[key] += motion[key]));
    attachFlyControls(element, { speed: 30, perspective: true }, move, () => {});
    const finger = (type, pointerId, clientX, clientY) =>
      element.dispatchEvent(
        Object.assign(new Event(type), { pointerType: 'touch', pointerId, clientX, clientY, button: 0 }),
      );
    const frames = () => Array.from({ length: 4 }, () => frame(50));
    finger('pointerdown', 1, 100, 300);
    finger('pointerdown', 2, 700, 300);
    // Both half the screen up, a little at a time: one second's rise at the speed.
    for (let y = 290; y >= 100; y -= 10)
      for (const [id, x] of [
        [1, 100],
        [2, 700],
      ])
        finger('pointermove', id, x, y);
    frames();
    finger('pointerup', 2, 700, 100);
    frames();
    assert.ok(Math.abs(moved.rise - 30) < 1e-9, `${moved.rise}`);
    assert.deepEqual({ ...moved, rise: 0 }, { ahead: 0, aside: 0, rise: 0, yaw: 0, pitch: 0 });
    // The one left is a stick from where it is: its full reach up, the speed ahead.
    finger('pointermove', 1, 100, 20);
    frames();
    assert.ok(Math.abs(moved.ahead - 30 * 0.2) < 1e-9, `${moved.ahead}`);
  }));

const key = (point) => point.map((value) => value.toFixed(3)).join(' ');
const pointAt = (course, placed, s, l) => {
  const point = [];
  sectionPoint(course, placed, s, l, 0, point);
  return key(point);
};

test('the course limits stand through every station where they bend', () => {
  for (const course of [layout, narrowed]) {
    const { positions, vertexCount } = buildLimitCurtains(course);
    const vertex = (i) => key(Array.from(positions.data.subarray(3 * i, 3 * i + 3)));
    const stood = new Set(Array.from({ length: vertexCount }, (_, i) => vertex(i)));
    for (const placed of course.sections)
      for (const s of placed.limits.changes) {
        const { left, right } = placed.limits.at(s, { left: 0, right: 0 });
        for (const l of [left, right])
          assert.ok(stood.has(pointAt(course, placed, s, l)), `${placed.section.id}, ${s} m`);
      }
  }
});

test('a lane has no line where it has no width', () => {
  const { points } = buildLanes(narrowed).lines;
  const lines = [];
  for (let i = 0; i < points.length; i += 8)
    lines.push(`${key(points.slice(i, i + 3))}, ${key(points.slice(i + 4, i + 7))}`);
  const [, second] = narrowed.sections;
  const [, right] = second.section.lanes.elements;
  const edge = right.lane.right.vertices.map(({ at, l }) => pointAt(narrowed, second, at.s, l));
  // Its right edge as it narrows, the left lane's alone while it has no width, and its own again.
  for (const i of [0, 1, 2])
    assert.equal(lines.filter((line) => line === `${edge[i]}, ${edge[i + 1]}`).length, 1, `${edge[i]}, ${edge[i + 1]}`);
});

test("a lane's ID stands at the middle of its longest run", () => {
  const { labels } = buildLanes(narrowed);
  const [, second] = narrowed.sections;
  const [, right] = second.section.lanes.elements;
  // It runs from 0 to 50 m and from 90 m to the end.
  const s = (90 + second.section.coordinates.domain.end) / 2;
  const at = pointAt(narrowed, second, s, courseBoundaryAt(right.lane.center, s));
  assert.ok(labels.some(({ at: here, text }) => text === 'b' && key(here) === at));
  assert.equal(labels.length, 6);
});

test("the ground is colored as the game draws it on both sides of where two of its colors' edges cross", () => {
  const { positions, colors, vertexCount } = buildGround(crossed, 0, null).ground;
  const [p, c] = [positions.data, colors.data];
  /** The color drawn at (x, z). */
  const drawn = (x, z) => {
    for (let v = 0; v < vertexCount; v += 3) {
      const side = (a, b) =>
        (p[3 * (v + b)] - p[3 * (v + a)]) * (z - p[3 * (v + a) + 2]) -
        (p[3 * (v + b) + 2] - p[3 * (v + a) + 2]) * (x - p[3 * (v + a)]);
      const sides = [side(0, 1), side(1, 2), side(2, 0)];
      if (sides.every((one) => one > 0) || sides.every((one) => one < 0)) return [...c.subarray(4 * v, 4 * v + 4)];
    }
    return null;
  };
  const [, second] = crossed.sections;
  // The red's edge runs from 5 m to 0 m over the first 50 m.
  for (const s of [1, 10, 20, 30, 32, 34, 40, 49])
    for (const l of [-1, 0.95, 1.65, 1.75, 2.55, 6]) {
      const point = [];
      sectionPoint(crossed, second, s, l, 0, point);
      const color = l < 5 - s / 10 ? RED : l < 1.7 ? GREEN : BLUE;
      assert.deepEqual(drawn(point[0], point[2]), rgb555Bytes(color), `${s} m, ${l} m across`);
    }
});

test('a picture continuing sideways is one board more a side however far the ground is drawn, its columns as the game repeats them', async () => {
  const course = layOutCourse(await loadDeliveredCourse(content, 'tsukuba', materials));
  const document = requireLoaded(readCourseDocumentBytes(await content.bytes('course', 'tsukuba')));
  const [near, far] = [20, 1000].map((width) => buildBoards(course, document, width).records);
  const reach = ({ quads }) => Math.max(...quads.flatMap(({ texels }) => texels.map(Math.abs)));
  let [widened, picked] = [0, 0];
  far.forEach((record, i) => {
    assert.equal(record.quads.length, near[i].quads.length);
    if (reach(record) > reach(near[i])) widened++;
    const { image } = record;
    const [level] = image.levels;
    // Where a ray meets the continuation, it meets the picture there just where the column the game reads is opaque.
    for (const quad of record.quads.filter(({ mesh, lying }) => mesh === 'bandStanding' && !lying).slice(0, 1)) {
      const [u0, , u1, , , v1] = quad.texels;
      for (const u of [u0 + 0.25, Math.floor((u0 + u1) / 2) + 0.5, u1 - 0.25])
        for (const v of [0.5, Math.floor(v1 / 2) + 0.5]) {
          const at = [0, 1, 2].map((c) => {
            const [a, b, d] = [quad.corners[c], quad.corners[3 + c], quad.corners[6 + c]];
            return a + ((b - a) * (u - u0)) / (u1 - u0) + ((d - a) * v) / v1;
          });
          const [a, b] = [quad.corners.slice(0, 3), quad.corners.slice(3, 6)];
          const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
          const normal = [(b[2] - a[2]) / length, 0, -(b[0] - a[0]) / length];
          const origin = at.map((value, c) => value - normal[c]);
          const column = extendedColumn(Math.floor(u), level.width, image.extend);
          const opaque = level.pattern.indexAt(Math.floor(v) * level.width + column) !== 0;
          assert.equal(
            pickBoard([record], origin, normal, 1, (one) => one === quad) !== null,
            opaque,
            `${image.name}, ${u}`,
          );
          picked++;
        }
    }
  });
  assert.ok(widened > 0 && picked > 0, `${widened} wider, ${picked} rays`);
});
