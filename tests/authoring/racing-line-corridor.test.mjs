import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { RACING_LINE_PROCEDURE, racingLineCorridor, solveRacingLines } from '../../tools/authoring/racing-line.ts';
import { measureRacingLines, readSavedRacingLines } from '../../tools/authoring/measured-products.ts';
import { ringDocument, withCourses } from '../course/ring-course.mjs';

const SHA256 = '0'.repeat(64);
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);

/**
 * The ring with `bodies` standing on its first straight's road (−5 to 5 m): each `[station, from, to]`,
 * its body across the road from `from` to `to` metres.
 */
async function ringCourse(bodies) {
  const ring = ringDocument(({ sections: [first] }) => {
    first.sprites = bodies.map(([station, from, to]) => ({
      kind: 'sprite',
      image: 'tsukuba-stand',
      palette: 'original',
      at: { joint: 's0', offset: station },
      lateral: (from + to) / 2,
      groundOffset: 0,
      body: [{ across: 0, width: to - from, movable: null }],
    }));
  });
  return loadDeliveredCourse(withCourses(content, { ring }), 'ring', materials);
}
/** Whether an error refuses with `code`. */
const refusal = (code) => (error) => error.diagnostics?.[0].code === code;
const corridorOf = async (bodies) => racingLineCorridor(await ringCourse(bodies), RACING_LINE_PROCEDURE);

test("a racing line's corridor tells a gap short of its clearance from one short of the vehicle itself", async () => {
  const { vehicleWidth, edgeClearance, bodyClearance, leastWidth } = RACING_LINE_PROCEDURE;
  // An open road keeps its margins everywhere.
  assert.deepEqual((await corridorOf([])).relaxations, []);
  // At 60 m a body leaves 2.5 m on the left: the vehicle fits, not its clearances. At 120 m one leaves 1.5 m, narrower
  // than the vehicle.
  const { relaxations } = await corridorOf([
    [60, -2.5, 5],
    [120, -3.5, 5],
  ]);
  const at = (from, to) => relaxations.filter((r) => r.section === 'sector-1' && r.station >= from && r.station <= to);
  const short = at(55, 65),
    closed = at(115, 125);
  assert.ok(short.length > 0 && closed.length > 0, JSON.stringify(relaxations));
  for (const r of short) {
    assert.deepEqual([r.kind, r.constraint], ['clearance', 'body']);
    assert.ok(Math.abs(r.width - 2.5) < 1e-9);
    // What was given up: the margins beside the edge and the body, and the least width, less the gap.
    assert.ok(Math.abs(r.relaxed - (vehicleWidth + edgeClearance + bodyClearance + leastWidth - 2.5)) < 1e-9);
  }
  for (const r of closed) {
    assert.deepEqual([r.kind, r.constraint], ['vehicle', 'body']);
    assert.ok(Math.abs(r.width - 1.5) < 1e-9);
  }
  // Nowhere else.
  assert.equal(relaxations.length, short.length + closed.length);
});

test('a road of no width is told from one its bodies close, and a gap short of the least width is a relaxation (T24)', async () => {
  const ring = await ringCourse([]);
  /** The ring's first Section alone, its road `width` wide all along. */
  const alone = (width) => {
    const [section] = ring.sections;
    const edge = (l) => ({ id: '', vertices: [0, section.coordinates.domain.end].map((s) => ({ at: { s }, l })) });
    const lane = { ...section.lanes.center, left: edge(-width / 2), center: edge(0), right: edge(width / 2) };
    const lanes = { ...section.lanes, center: lane, elements: [{ kind: 'lane', lane }] };
    return { ...ring, sections: [{ ...section, exit: null, objects: [], lanes }] };
  };
  const corridor = (course) => racingLineCorridor(course, RACING_LINE_PROCEDURE);
  assert.throws(() => corridor(alone(0)), { code: 'road_closed', message: /^The road has no width/ });
  await assert.rejects(corridorOf([[60, -5, 5]]), { code: 'road_closed', message: /^Bodies close/ });
  // The margins from both edges, and then half the least width.
  const { vehicleWidth, edgeClearance, leastWidth } = RACING_LINE_PROCEDURE;
  const margins = vehicleWidth + 2 * edgeClearance;
  assert.deepEqual(corridor(alone(margins + 2 * leastWidth)).relaxations, []);
  const { relaxations } = corridor(alone(margins + leastWidth / 2));
  assert.ok(relaxations.length > 0);
  for (const { kind, relaxed } of relaxations) {
    assert.equal(kind, 'clearance');
    assert.ok(Math.abs(relaxed - leastWidth / 2) < 1e-9);
  }
});

test('lines that cannot be solved are refused by their course, and those that came to a limit are told (T23)', async () => {
  const ring = await ringCourse([]);
  const solve = (procedure, course = ring) =>
    solveRacingLines(course, { ...RACING_LINE_PROCEDURE, lengthWeights: [0], ...procedure }, () => []);
  assert.deepEqual(solve({}).limited, []);
  assert.deepEqual(solve({ passes: 1 }).limited, [0]);
  assert.deepEqual(solve({ iterations: 1 }).limited, [0]);
  // With no end to come to, the slacks shrink until the system is no longer finite.
  const endless = { complementarity: 0, iterations: 1e4 };
  assert.throws(() => solve(endless), { code: 'line_unsolved', message: /weight 0, pass 1: the matrix/ });
  assert.throws(
    () => measureRacingLines(ring, { ...RACING_LINE_PROCEDURE, ...endless }, SHA256, [], []),
    (error) => error.diagnostics[0].code === 'line_unsolved' && /ring/.test(error.diagnostics[0].document),
  );
  // Every sample at one point.
  const [section] = ring.sections;
  const coordinates = { ...section.coordinates, toWorld: () => ({ x: 0, z: 0, heading: 0 }) };
  const still = { ...ring, sections: [{ ...section, exit: null, coordinates }] };
  assert.throws(() => solve({}, still), { code: 'line_unsolved', message: /stand at one point/ });
});

test('the corridor moves no farther than a body does: onto the road, or closing a gap to its margins', async () => {
  const step = 0.05;
  // A body beside the road's right edge (5 m) coming onto it, and one closing the left gap past its margins (2.8 m).
  for (const [from, to, first] of [
    [5, 7, 0.3],
    [-2.2, 5, 0.15],
  ]) {
    let before = null;
    for (let moved = first; moved >= -first; moved -= step) {
      const { lower, upper } = await corridorOf([[60, from + moved, to + moved]]);
      const bounds = [...lower, ...upper];
      if (before) {
        const most = Math.max(...bounds.map((bound, i) => Math.abs(bound - before[i])));
        assert.ok(most <= step + 1e-3, `a body moved ${step} m at ${from + moved} m moved a bound ${most} m`);
      }
      before = bounds;
    }
  }
});

test('racing lines through a body between two samples are refused, solved or saved, and one side past them is taken', async () => {
  const solve = (course) =>
    measureRacingLines(course, { ...RACING_LINE_PROCEDURE, lengthWeights: [0] }, SHA256, [], []);
  // The bodies leave the right open at 60 m and the left at 65 m, and one between them stands in the middle.
  const blocked = await ringCourse([
    [60, -5, -1],
    [62.5, -1, 1],
    [65, 1, 5],
  ]);
  assert.throws(() => solve(blocked), refusal('line_through_body'));
  // The same lines saved: solved with the middle one away, under the blocked course's identity.
  const open = await ringCourse([
    [60, -5, -1],
    [65, 1, 5],
  ]);
  const saved = { ...solve(open), courseBuildSha256: blocked.identity.buildSha256 };
  const read = readSavedRacingLines(blocked, SHA256, [], saved);
  assert.deepEqual([read.ok, read.diagnostics[0].code], [false, 'line_through_body']);
  solve(
    await ringCourse([
      [60, -5, -1],
      [62.5, -5, 1],
      [65, -5, -1],
    ]),
  );
});
