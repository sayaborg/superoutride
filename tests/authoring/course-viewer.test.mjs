import assert from 'node:assert/strict';
import test from 'node:test';
import { placeOf, placeParameters, stationOf } from '../../tools/course-viewer/course-place.ts';
import { solveCourseMap } from '../../tools/course-viewer/course-map.ts';
import { cameraBasis, moveCamera } from '../../tools/course-viewer/viewer-camera.ts';
import { createDrive } from '../../tools/course-viewer/viewer-drive.ts';
import { layOutCourse } from '../../tools/course-viewer/viewer-layout.ts';
import { pickBoard } from '../../tools/course-viewer/viewer-pick.ts';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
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
const content = withCourses(await readDeliveredContent(), { ring });
const layout = layOutCourse(await loadDeliveredCourse(content, 'ring', await loadSurfaceMaterials(content)));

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
  assert.equal(run([]).asked.stripes, null);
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
