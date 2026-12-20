import assert from 'node:assert/strict';
import test from 'node:test';

import { createRunMessages } from '../../src/shell/run-messages.js';
import { HUD_DURATIONS } from '../../src/shell/run-hud.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const say = (speaker, text) => ({ speaker, text });
const entries = [
  { id: 'PLAYER', messages: null },
  {
    id: 'RIVAL_01',
    messages: {
      join: say('A', 'a joins'),
      fork: { ahead: say('A', 'a wins'), behind: say('A', 'a loses') },
      onward: { ahead: say('A', 'a leads on'), behind: null },
    },
  },
  { id: 'RIVAL_02', messages: { join: null, fork: { ahead: null, behind: say('B', 'b loses') }, onward: null } },
  { id: 'RIVAL_03', messages: null },
];
const steps = Math.round(HUD_DURATIONS.message / SIM_DT);

test("a join or fork shows its entry's message for its seconds; one without a message shows nothing", () => {
  const messages = createRunMessages(entries);
  messages.step([
    { competitorId: 'RIVAL_03', kind: 'join' },
    { competitorId: 'RIVAL_02', kind: 'join' },
    { competitorId: 'RIVAL_02', kind: 'fork', ahead: true, leaves: true },
    { competitorId: 'RIVAL_03', kind: 'fork', ahead: false, leaves: true },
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

test('at a fork it goes on at, an entry shows its onward message; at the one it leaves at, its fork message', () => {
  const messages = createRunMessages(entries);
  messages.step([
    { competitorId: 'RIVAL_01', kind: 'fork', ahead: false, leaves: false },
    { competitorId: 'RIVAL_02', kind: 'fork', ahead: false, leaves: false },
    { competitorId: 'RIVAL_01', kind: 'fork', ahead: true, leaves: false },
    { competitorId: 'RIVAL_01', kind: 'fork', ahead: true, leaves: true },
  ]);
  const shown = [];
  for (let i = 0; i < 3 * steps; i++) {
    shown.push(messages.shown?.text ?? null);
    messages.step([]);
  }
  assert.deepEqual([...new Set(shown)], ['a leads on', 'a wins', null]);
});

test('messages coming together show one at a time, in the order they came; at a fork, by who passed first', () => {
  const messages = createRunMessages(entries);
  messages.step([
    { competitorId: 'RIVAL_01', kind: 'fork', ahead: true, leaves: true },
    { competitorId: 'RIVAL_02', kind: 'fork', ahead: false, leaves: true },
    { competitorId: 'RIVAL_01', kind: 'fork', ahead: false, leaves: true },
  ]);
  const shown = [];
  for (let i = 0; i < 4 * steps; i++) {
    if (i === steps / 2) messages.step([{ competitorId: 'RIVAL_01', kind: 'join' }]);
    else messages.step([]);
    shown.push(messages.shown?.text ?? null);
  }
  // Each shows its whole time in turn, the first from the step before these.
  const runs = shown.reduce((r, t) => (r.at(-1)?.[0] === t ? (r.at(-1)[1]++, r) : [...r, [t, 1]]), []);
  assert.deepEqual(runs, [
    ['a wins', steps - 1],
    ['b loses', steps],
    ['a loses', steps],
    ['a joins', steps],
    [null, 1],
  ]);
});
