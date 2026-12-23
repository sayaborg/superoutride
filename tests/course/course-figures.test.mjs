import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { compileCourseIndex, loadCourseIndex, readCourseIndex } from '../../src/content/course-index.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { normalizeCoursePositions } from '../../tools/authoring/course-joints.ts';
import { withCourses } from './ring-course.mjs';
import { COURSE_FIGURES, createCourseFigures } from '../../src/course/course-figures.js';

const content = await readDeliveredContent();
const courses = await loadCourseIndex(content);

test("a circuit's figures: its profile from its start, its climb over it, and its corners counted round its line", async () => {
  const entry = courses.find((course) => course.id === 'tsukuba');
  const course = await loadDeliveredCourse(content, entry.id, await loadSurfaceMaterials(content));
  const figures = createCourseFigures(course);
  assert.equal(figures.profile.length, COURSE_FIGURES.profileIntervals + 1);
  assert.equal(figures.profile[0], 0);
  assert.ok(Math.abs(figures.profile.at(-1)) < 0.5, 'a lap ends at its start');
  assert.ok(figures.climbMeters >= Math.max(...figures.profile) - Math.min(...figures.profile));
  // TSUKUBA runs clockwise: more of its turn is to the right, and its back straight is its longest.
  assert.ok(figures.corners.right > figures.corners.left && figures.corners.left > 0);
  assert.ok(figures.longestStraightMeters > 300 && figures.longestStraightMeters < 500);
  assert.ok(figures.tightestRadiusMeters > 10 && figures.tightestRadiusMeters < 40);
  // A lap gains what it loses, at least its climb each way, and turns at least once round; it parts nowhere.
  assert.ok(Math.abs(figures.ascentMeters - figures.descentMeters) < 0.5);
  assert.ok(figures.ascentMeters >= figures.climbMeters - 0.5);
  assert.ok(figures.turnRadians >= 2 * Math.PI);
  assert.equal(figures.partings, 0);
  // Its road, the drawing's lanes on asphalt.
  const { road } = figures;
  assert.ok(road.lanes.least >= 1 && road.lanes.least <= road.lanes.most);
  assert.ok(road.widthMeters.least > 8 && road.widthMeters.most < 20, JSON.stringify(road.widthMeters));
  assert.equal(road.surfaces[0].material, 'ASPHALT');
  // The index delivers them rounded.
  assert.equal(entry.figures.corners.left, figures.corners.left);
  assert.equal(entry.figures.longestStraightMeters, Math.round(figures.longestStraightMeters));
  assert.equal(entry.figures.ascentMeters, Number(figures.ascentMeters.toFixed(1)));
  assert.deepEqual(entry.figures.road.lanes, road.lanes);
});

test('every delivered course has figures, and a road with bends has a tightest radius', () => {
  for (const { id, figures } of courses)
    assert.equal(figures.tightestRadiusMeters === null, figures.corners.left + figures.corners.right === 0, id);
  // OUTRUN's roads part on the way to their goals, and ENDURO RACER's runs mostly on dirt.
  const of = (id) => courses.find((course) => course.id === id).figures;
  assert.ok(of('outrun-a').partings > 0);
  assert.equal(of('enduro-racer').road.surfaces[0].material, 'PACKED_DIRT');
});

/**
 * A ring of two 4998 m Sections, each a straight and a half turn, one 5 m lane on asphalt but for four 4 m bands, each
 * of a material of its own.
 */
function bandedRing() {
  const strip = (k, from, to, material) => ({
    kind: 'strip',
    start: { joint: `s${k}`, offset: from },
    end: to === null ? { joint: 'end', offset: 0 } : { joint: `s${k}`, offset: to },
    left: { lane: 'a', side: 'center', offset: -3 },
    right: { lane: 'a', side: 'center', offset: 3 },
    color: 12683,
    material,
  });
  const flat = (k) => [
    { at: { joint: `s${k}`, offset: 0 }, y: 0, curveLength: 0 },
    { at: { joint: 'end', offset: 0 }, y: 0, curveLength: 0 },
  ];
  const document = {
    format: 'superoutride.course',
    version: 76,
    kind: 'CIRCUIT',
    maxLaps: 3,
    bearing: 0,
    sections: [0, 1].map((k) => ({
      id: `sector-${k + 1}`,
      plan: [
        { kind: 'straight', id: `s${k}`, length: 4998 - 100 * Math.PI },
        { kind: 'arc', id: `c${k}`, length: 100 * Math.PI, radius: 100, turn: 'right' },
      ],
      profile: flat(k),
      lanes: [{ kind: 'lane', id: 'a', width: 5 }],
      centerLane: 'a',
      centerLateral: 0,
      boundaries: [],
      strips: [
        strip(k, 0, null, 'ASPHALT'),
        ...(k === 0 ? ['KERB', 'GRASS', 'SAND', 'DIRT'] : []).map((material, i) =>
          strip(k, 100 + 4 * i, 104 + 4 * i, material),
        ),
      ],
      sprites: [],
      crossings: [],
      environments: [
        {
          at: { joint: `s${k}`, offset: 0 },
          name: 'RING',
          background: { image: 'tsukuba-sky', horizonY: 320, yawOrigin: 0 },
          window: null,
          transition: 0,
        },
      ],
      weather: [],
      gates: [
        ...(k === 0
          ? [
              {
                kind: 'start',
                grid: Array.from({ length: 16 }, (_, slot) => ({
                  at: { joint: `s${k}`, offset: 300 - 6 * slot },
                  lateral: { lane: 'a', side: 'center', offset: 0 },
                })),
                bikeGrid: null,
              },
            ]
          : []),
        k === 1
          ? { kind: 'finish', id: 'RING-FINISH', at: { joint: 'end', offset: 0 } }
          : { kind: 'checkpoint', id: 'RING-CP', at: { joint: 'end', offset: 0 } },
      ],
      parting: null,
      exit: { lane: 'a' },
    })),
  };
  return normalizeCoursePositions(document).document;
}

test('a road climbs where it has a grade, however little: the index rounds each by itself', async () => {
  const ring = (rise) => {
    const document = bandedRing();
    // The first straight, level at its ends, rises by `rise` to its middle and falls again.
    const [first] = document.sections;
    const knot = (offset, y) => ({ at: { joint: 's0', offset }, y, curveLength: 20 });
    first.profile.splice(1, 0, knot(1000, 0), knot(2400, rise), knot(3800, 0));
    return normalizeCoursePositions(document).document;
  };
  const materials = await loadSurfaceMaterials(content),
    text = new Map([['ring', { name: 'RING', description: 'A ring.' }]]);
  for (const [rise, delivered] of [
    [0, 0],
    [0.04, 0],
    [40, 40],
  ]) {
    const course = await loadDeliveredCourse(withCourses(content, { ring: ring(rise) }), 'ring', materials);
    const figures = createCourseFigures(course);
    for (const value of [figures.climbMeters, figures.steepestGrade, figures.ascentMeters, figures.descentMeters])
      assert.equal(value > 0, rise > 0, `${rise} m`);
    const [entry] = compileCourseIndex([course], text, new Map([['ring', []]])).value.courses;
    assert.ok(Math.abs(entry.figures.climbMeters - delivered) < 0.2, `${rise} m`);
  }
});

test('an index is made only as it is read, however little of a road a surface covers', async () => {
  const course = await loadDeliveredCourse(
    withCourses(content, { ring: bandedRing() }),
    'ring',
    await loadSurfaceMaterials(content),
  );
  const text = new Map([['ring', { name: 'RING', description: 'A ring.' }]]);
  const compiled = compileCourseIndex([course], text, new Map([['ring', []]]));
  assert.ok(compiled.ok, JSON.stringify(compiled.diagnostics));
  const [entry] = readCourseIndex(new Set(['ring']), JSON.parse(JSON.stringify(compiled.value))).value;
  assert.deepEqual(entry.figures.road.surfaces, createCourseFigures(course).road.surfaces);
  assert.deepEqual(
    entry.figures.road.surfaces.map((surface) => surface.readings),
    [2496, 1, 1, 1, 1],
  );
  // A value the menus have no room for ends the compile instead of being delivered.
  const unwritable = new Map([['ring', { name: '', description: 'A ring.' }]]);
  assert.equal(compileCourseIndex([course], unwritable, new Map([['ring', []]])).ok, false);
});
