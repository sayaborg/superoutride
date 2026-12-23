import assert from 'node:assert/strict';
import test from 'node:test';
import { RECORD_METRES } from '../../tools/originals/top-speed/top-speed-plan.ts';
import { rejoinedRuns } from '../../tools/originals/top-speed/top-speed-rejoined.ts';

const [STAGES, STAGE] = [5, 160];
/** A run whose records' masks are their own indices, a road leaving at each stage's record 32 but the first's. */
const run = (id, beside) => ({
  id,
  name: id,
  records: Array.from({ length: STAGES * STAGE }, (_, i) => ({
    record: { mask: Math.min(i, STAGES * STAGE - 4) },
    stage: Math.floor(i / STAGE),
    section: 0,
  })),
  mirrored: [],
  copied: [],
  leaving: [1, 2, 3, 4].map((stage) => ({
    from: stage * STAGE + 32,
    beside,
    lanes: 3,
    steps: 2,
    step: 10,
    offsets: [0, 1, 2],
    driven: false,
  })),
  merging: [],
  forks: [1, 2, 3, 4].map((stage) => ({
    from: (stage * STAGE + 31) * RECORD_METRES,
    to: (stage * STAGE + 32) * RECORD_METRES,
    left: 1,
    right: 2,
    halves: { left: true, right: true },
  })),
});

test("TOP SPEED REJOINED's runs are composed of the runs' values alone, which they leave as they were", () => {
  const originals = [run('left', 'right'), run('right', 'left')];
  const [composed] = rejoinedRuns(originals);
  const masks = composed.records.map((r) => r.record.mask);

  // Each forking stage's second half is its first in a mirror; the last's END, from its last change on, its own.
  assert.equal(masks[STAGE + 100], STAGE + 59);
  assert.equal(masks[2 * STAGE - 1], STAGE);
  assert.deepEqual(masks.slice(-5), [4 * STAGE + 4, 796, 796, 796, 796]);
  // Its start is stage 4's end, and then the original's own.
  assert.deepEqual(masks.slice(0, 80), masks.slice(4 * STAGE - 80, 4 * STAGE));
  assert.equal(masks[80], 80);

  // Each road leaving comes in again as far from its stage's end, then stage 4's at the start, of no fork; whose road
  // it is, the run's that took the other side.
  assert.deepEqual(
    composed.merging.map((m) => [m.to, m.fork, m.beside, m.offsets[0], m.courses.join()]),
    [
      [2 * STAGE - 32, 0, 'right', 2, 'right'],
      [3 * STAGE - 32, 1, 'right', 2, 'right'],
      [4 * STAGE - 32, 2, 'right', 2, 'right'],
      [5 * STAGE - 32, 3, 'right', 2, 'right'],
      [80 - 32, null, 'right', 2, 'right'],
    ],
  );
  assert.ok([...composed.leaving, ...composed.merging].every((n) => n.driven));
  assert.equal(composed.forks.length, 9);
  assert.ok(Math.abs(composed.forks.at(-1).from - 48 * RECORD_METRES) < 1e-6);

  assert.deepEqual(
    originals[0].records.map((r) => r.record.mask),
    run('left', 'right').records.map((r) => r.record.mask),
  );
  assert.ok(originals[0].merging.length === 0 && originals[0].leaving.every((n) => !n.driven));
});
