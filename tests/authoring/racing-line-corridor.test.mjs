import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { RACING_LINE_PROCEDURE, racingLineCorridor } from '../../tools/authoring/racing-line.ts';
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
const corridorOf = async (bodies) => racingLineCorridor(await ringCourse(bodies), RACING_LINE_PROCEDURE);

test("a racing line's corridor tells a gap short of its clearance from one short of the vehicle itself", async () => {
  const { vehicleWidth, edgeClearance, bodyClearance } = RACING_LINE_PROCEDURE;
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
    // What was given up: the margins beside the edge and the body less the gap.
    assert.ok(Math.abs(r.relaxed - (vehicleWidth + edgeClearance + bodyClearance - 2.5)) < 1e-9);
  }
  for (const r of closed) {
    assert.deepEqual([r.kind, r.constraint], ['vehicle', 'body']);
    assert.ok(Math.abs(r.width - 1.5) < 1e-9);
  }
  // Nowhere else.
  assert.equal(relaxations.length, short.length + closed.length);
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
  assert.throws(() => solve(blocked), { code: 'line_through_body' });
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
