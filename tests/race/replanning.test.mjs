import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlannedDriverWorkspace, PLANNED_DRIVER, replanDue } from '../../src/race/planned-driver.js';

// A driver holding a plan that serves it plans again once in every `replanSteps` of its steps, at its phase, whatever
// whole number gives the phase: a traffic vehicle's position may be negative.
test('a held plan is planned again once in every replanSteps steps, from any whole-number phase', () => {
  const n = PLANNED_DRIVER.replanSteps;
  for (let phase = -2 * n - 1; phase <= 2 * n + 1; phase++) {
    const ws = createPlannedDriverWorkspace(phase);
    // A held plan along lateral 0 holding stations 0 to 100.
    Object.assign(ws, { count: 1, lane: 0 });
    ws.segments[0].end = 0;
    ws.segments[1].end = 100;
    const due = Array.from({ length: 4 * n }, () => replanDue(ws, 0, 50));
    for (let from = 0; from < due.length; from += n)
      assert.equal(due.slice(from, from + n).filter(Boolean).length, 1, `phase ${phase}: ${due}`);
    assert.equal(due.indexOf(true), ((phase % n) + n) % n, `phase ${phase}`);
  }
});
