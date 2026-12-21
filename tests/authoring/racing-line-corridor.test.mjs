import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { normalizeCoursePositions } from '../../tools/authoring/course-joints.ts';
import { RACING_LINE_PROCEDURE, racingLineCorridor } from '../../tools/authoring/racing-line.ts';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const LANE = 5;

/**
 * A ring of three Sections, each a 200 m straight and a 120° right arc, two 5 m lanes (the road −5 to 5 m); on the
 * first's straight, `bodies` standing on the road: each `[station, from, to]`, its body across the road from `from` to
 * `to` metres.
 */
function ring(bodies) {
  const id = (k) => `sector-${k + 1}`;
  return normalizeCoursePositions({
    format: 'superoutride.course',
    version: 74,
    entry: id(0),
    maxLaps: 3,
    bearing: 0,
    sections: [0, 1, 2].map((k) => ({
      id: id(k),
      plan: [
        { kind: 'straight', id: `s${k}`, length: 200 },
        { kind: 'arc', id: `c${k}`, length: (80 * Math.PI * 120) / 180, radius: 80, turn: 'right' },
      ],
      profile: [
        { at: { joint: `s${k}`, offset: 0 }, y: 0, curveLength: 0 },
        { at: { joint: 'end', offset: 0 }, y: 0, curveLength: 0 },
      ],
      lanes: [
        { kind: 'lane', id: 'a', width: LANE },
        { kind: 'lane', id: 'b', width: LANE },
      ],
      centerLane: 'a',
      centerLateral: -LANE / 2,
      boundaries: [],
      strips: [
        {
          kind: 'strip',
          start: { joint: `s${k}`, offset: 0 },
          end: { joint: 'end', offset: 0 },
          left: { lane: 'a', side: 'left', offset: -8 },
          right: { lane: 'b', side: 'right', offset: 8 },
          color: 12683,
          material: 'ASPHALT',
        },
      ],
      sprites:
        k === 0
          ? bodies.map(([station, from, to]) => ({
              kind: 'sprite',
              image: 'tsukuba-stand',
              palette: 'original',
              at: { joint: `s${k}`, offset: station },
              lateral: (from + to) / 2,
              groundOffset: 0,
              body: [{ across: 0, width: to - from, movable: null }],
            }))
          : [],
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
                  at: { joint: `s${k}`, offset: 150 - 6 * slot },
                  lateral: { lane: slot % 2 ? 'b' : 'a', side: 'center', offset: 0 },
                })),
                bikeGrid: null,
              },
            ]
          : []),
        k === 2
          ? { kind: 'finish', id: 'RING-FINISH', at: { joint: 'end', offset: 0 } }
          : { kind: 'checkpoint', id: `RING-CP${k + 1}`, at: { joint: 'end', offset: 0 } },
      ],
    })),
    links: [0, 1, 2].map((k) => ({
      id: `${id(k)}-to-${id((k + 1) % 3)}`,
      from: { section: id(k), lane: 'a' },
      to: id((k + 1) % 3),
    })),
  }).document;
}

async function corridorOf(bodies) {
  const template = content.manifest.files.find((file) => file.kind === 'course' && file.id === 'tsukuba');
  const delivered = {
    ...content,
    manifest: { ...content.manifest, files: [...content.manifest.files, { ...template, id: 'ring' }] },
    bytes: async (kind, id) =>
      kind === 'course' && id === 'ring'
        ? new TextEncoder().encode(JSON.stringify(ring(bodies)))
        : content.bytes(kind, id),
  };
  return racingLineCorridor(await loadDeliveredCourse(delivered, 'ring', materials), RACING_LINE_PROCEDURE);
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
