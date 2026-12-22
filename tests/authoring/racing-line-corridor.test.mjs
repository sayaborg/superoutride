import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { RACING_LINE_PROCEDURE, racingLineCorridor } from '../../tools/authoring/racing-line.ts';
import { ringDocument, withCourses } from '../course/ring-course.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);

/**
 * The corridor of the ring with `bodies` standing on its first straight's road (−5 to 5 m): each `[station, from, to]`,
 * its body across the road from `from` to `to` metres.
 */
async function corridorOf(bodies) {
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
  return racingLineCorridor(
    await loadDeliveredCourse(withCourses(content, { ring }), 'ring', materials),
    RACING_LINE_PROCEDURE,
  );
}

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
