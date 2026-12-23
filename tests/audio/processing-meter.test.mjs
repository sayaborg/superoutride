import assert from 'node:assert/strict';
import test from 'node:test';
import { ProcessingMeter } from '../../src/audio/processing-meter.js';

test('a report counts every block from the first measured, the one that overran at the start among them', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 5000 });
  const reports = [];
  const meter = new ProcessingMeter({ postMessage: (report) => reports.push(report) }, 48000);
  meter.receive({ measure: true });
  const block = (milliseconds) => {
    const started = meter.begin();
    t.mock.timers.setTime(Date.now() + milliseconds);
    meter.end(started, 128);
  };
  block(40);
  assert.deepEqual(reports, []);
  t.mock.timers.setTime(6000);
  block(1);
  assert.deepEqual(reports, [{ blocks: 2, overruns: 1, maxMilliseconds: 40 }]);
});
