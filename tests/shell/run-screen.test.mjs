import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunScreen, createRunScreenState } from '../../src/shell/run-screen.js';

/**
 * What a run screen does for `inputs` (menu commands, `finish` and `restart`), drawn `drawnAt(i)` times before each: the
 * response of each, what the menus asked for and whether the run runs.
 */
function play(inputs, drawnAt) {
  const done = [];
  const state = createRunScreenState(() => {});
  const screen = createRunScreen(
    state,
    {
      tick() {},
      draw: () => ({ writeHud() {}, present() {} }),
      result: () => ({ outcome: 'GOAL', standing: null, raceSeconds: 1, laps: null, bestLapSeconds: null }),
      showResult() {},
      end: () => false,
    },
    {},
    { clear() {}, write() {}, draw() {} },
    Object.fromEntries(['retry', 'changeVehicle', 'select', 'title'].map((name) => [name, () => done.push(name)])),
  );
  inputs.forEach((input, i) => {
    for (let n = 0; n < drawnAt(i); n++) screen.render();
    if (input === 'finish' || input === 'restart') state[input]();
    else done.push(screen.command(input));
    done.push(screen.live);
  });
  return done;
}

test('drawing the run screen, never or often, changes nothing its commands do', () => {
  const sequences = [
    // Reopened, PAUSE starts on RESUME whatever was chosen when it closed.
    ['PAUSE', 'RIGHT', 'PAUSE', 'PAUSE', 'CONFIRM'],
    ['PAUSE', 'RIGHT', 'BACK', 'PAUSE', 'RIGHT', 'RIGHT', 'CONFIRM'],
    // A finish while paused, and a run built again whose RESULT starts anew.
    ['PAUSE', 'RIGHT', 'finish', 'CONFIRM', 'RIGHT', 'restart', 'finish', 'CONFIRM'],
  ];
  for (const inputs of sequences) {
    const undrawn = play(inputs, () => 0);
    for (let at = 0; at < inputs.length; at++)
      for (const times of [1, 3])
        assert.deepEqual(
          play(inputs, (i) => (i === at ? times : 0)),
          undrawn,
          `${inputs}, drawn before ${at}`,
        );
    assert.deepEqual(
      play(inputs, () => 1),
      undrawn,
    );
  }
  assert.equal(play(sequences[0], () => 0).at(-1), true);
});
