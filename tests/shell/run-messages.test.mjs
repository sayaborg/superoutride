import assert from 'node:assert/strict';
import test from 'node:test';

import { createRunMessages } from '../../src/shell/run-messages.js';
import { HUD_DURATIONS } from '../../src/shell/run-hud.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const say = (speaker, text) => ({ speaker, text });
const entries = [
  { id: 'PLAYER', messages: null },
  { id: 'RIVAL_01', messages: { join: say('A', 'a joins'), part: say('A', 'a parts') } },
  { id: 'RIVAL_02', messages: { join: null, part: say('B', 'b parts') } },
  { id: 'RIVAL_03', messages: null },
];
const steps = Math.round(HUD_DURATIONS.message / SIM_DT);

test('a message shows for 3 s for now', () => assert.equal(HUD_DURATIONS.message, 3));

test("a join or part shows its entry's message for its seconds; one without a message shows nothing", () => {
  const messages = createRunMessages(entries);
  messages.step([
    { competitorId: 'RIVAL_03', kind: 'join' },
    { competitorId: 'RIVAL_02', kind: 'join' },
  ]);
  assert.equal(messages.shown, null);
  messages.step([{ competitorId: 'RIVAL_01', kind: 'join' }]);
  // It shows from the step it came for its seconds of fixed steps, then none.
  for (let i = 0; i < steps; i++) {
    assert.deepEqual(messages.shown, say('A', 'a joins'), `step ${i}`);
    messages.step([]);
  }
  assert.equal(messages.shown, null);
});

test('messages coming together show one at a time, in the order they came', () => {
  const messages = createRunMessages(entries);
  messages.step([
    { competitorId: 'RIVAL_01', kind: 'part' },
    { competitorId: 'RIVAL_02', kind: 'part' },
  ]);
  const shown = [];
  for (let i = 0; i < 3 * steps; i++) {
    if (i === steps / 2) messages.step([{ competitorId: 'RIVAL_01', kind: 'join' }]);
    else messages.step([]);
    shown.push(messages.shown?.text ?? null);
  }
  // Each shows its whole time in turn, the first from the step before these.
  const runs = shown.reduce((r, t) => (r.at(-1)?.[0] === t ? (r.at(-1)[1]++, r) : [...r, [t, 1]]), []);
  assert.deepEqual(runs, [
    ['a parts', steps - 1],
    ['b parts', steps],
    ['a joins', steps],
    [null, 1],
  ]);
});
