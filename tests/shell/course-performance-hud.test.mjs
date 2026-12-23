import assert from 'node:assert/strict';
import test from 'node:test';

import { createCoursePerformanceHud } from '../../src/shell/course-performance-hud.js';

test("a run's performance line shows nothing of the run before it", (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const output = { setAttribute() {}, textContent: '' };
  globalThis.document = { createElement: () => output };
  t.after(() => delete globalThis.document);
  const start = createCoursePerformanceHud({ append() {} });
  const frame = (run, milliseconds, activeStrips, render) => {
    const started = now;
    now += milliseconds;
    run.frame(started, { activeStrips }, render, 0);
  };
  const before = start({ id: 'c', maxActiveStrips: 30 });
  before.step(90);
  frame(before, 600, 20, 80);
  assert.match(output.textContent, /active 20 visible \/ 30 course max/);
  // Left with measurements not yet reported, and idle for a while before the next run.
  before.step(90);
  frame(before, 10, 20, 80);
  now += 60_000;
  const run = start({ id: 'c', maxActiveStrips: 5 });
  assert.equal(output.textContent, '');
  now += 5_000;
  for (let i = 0; i < 50; i++) frame(run, 10, 3, 2);
  assert.match(output.textContent, /^c · 100 fps · frame 10\.0 ms · step 0\.0 ms · interval 10\.0 ms · /);
  assert.match(output.textContent, /active 3 visible \/ 5 course max .* render 2\.00 ms \/ max120 2\.00 ms/);
});
