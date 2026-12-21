import assert from 'node:assert/strict';
import test from 'node:test';
import { createScreenHost, TRANSITION_STEPS } from '../../src/shell/screen-host.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

// The host's frame loop on a stepped clock: each frame advances one fixed step.
function steppedFrames() {
  let now = 0;
  const pending = [];
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = (callback) => pending.push(callback);
  globalThis.cancelAnimationFrame = () => {};
  return (count) => {
    for (let i = 0; i < count; i++) {
      now += SIM_DT * 1000;
      pending.splice(0).forEach((callback) => callback(now));
    }
  };
}

const events = () => ({ addEventListener: () => {}, hidden: false, location: { reload: () => {} } });
const screen = (name, log) => ({
  live: false,
  tick: () => log.push(`tick ${name}`),
  render: () => log.push(`render ${name}`),
  command: () => null,
  leave: () => log.push(`leave ${name}`),
});

test('a screen shown before the page has brightened becomes current through black', () => {
  const frames = steppedFrames();
  const log = [],
    brightness = [];
  const devices = {
    setRoute() {},
    menuCommands: () => [],
    menuSound() {},
    setBrightness: (b) => brightness.push(b),
    holdFrame() {},
    setThinning() {},
  };
  const host = createScreenHost(events(), events(), devices, screen('first', log));
  // The page starts from black; the next screen is asked for at once.
  host.show(screen('second', log));
  frames(4 * TRANSITION_STEPS);
  assert.ok(log.includes('leave first'));
  assert.equal(log.at(-1), 'render second');
  assert.ok(log.includes('tick second'), 'the second screen advances once it is fully bright');
  assert.ok(brightness.every((b) => Number.isInteger(b) && b >= 0 && b <= TRANSITION_STEPS));
  assert.equal(brightness.at(-1), TRANSITION_STEPS);
});

test('a screen that thins away gives way by line thinning, never through black', () => {
  const frames = steppedFrames();
  const log = [],
    brightness = [],
    shares = [];
  let held = 0;
  const devices = {
    setRoute() {},
    menuCommands: () => [],
    menuSound() {},
    setBrightness: (b) => brightness.push(b),
    holdFrame: () => held++,
    setThinning: (share) => shares.push(share),
  };
  const host = createScreenHost(events(), events(), devices, screen('blank', log));
  // LOADING stands at once, at full brightness, and leaves by thinning for the next screen.
  host.cut({ ...screen('loading', log), thinsAway: true });
  frames(2);
  host.show(screen('next', log));
  frames(4 * TRANSITION_STEPS);
  assert.equal(held, 1, 'the frame LOADING showed last is held once');
  assert.ok(log.includes('leave loading'));
  assert.ok(log.includes('tick next'), 'the next screen advances once the thinning ends');
  assert.ok(
    brightness.every((b) => b === TRANSITION_STEPS),
    'no frame is darkened',
  );
  const thinning = shares.filter((share) => share < 1);
  assert.ok(thinning.length > 0 && thinning.every((share, i) => i === 0 || share >= thinning[i - 1]));
  assert.equal(shares.at(-1), 1);
});

test('once a command changes the screen or begins to, the rest of the step reaches no screen', () => {
  const wallpaper = {};
  for (const change of ['black', 'thinning', 'wallpaper']) {
    const frames = steppedFrames();
    const log = [];
    let commands = [];
    const devices = {
      setRoute() {},
      menuCommands: () => commands.splice(0),
      menuSound: (response) => log.push(`sound ${response}`),
      setBrightness() {},
      holdFrame() {},
      setThinning() {},
    };
    const host = createScreenHost(events(), events(), devices, screen('blank', log));
    const next = { ...screen('next', log), wallpaper: change === 'wallpaper' ? wallpaper : null };
    const menu = {
      ...screen('menu', log),
      thinsAway: change === 'thinning',
      wallpaper: change === 'wallpaper' ? wallpaper : null,
      command(command) {
        log.push(`command ${command} menu`);
        if (command === 'confirm') host.show(next);
        return 'confirm';
      },
    };
    host.cut(menu);
    commands = ['confirm', 'back'];
    log.length = 0;
    frames(1);
    assert.deepEqual(
      log.filter((entry) => !entry.startsWith('render')),
      change === 'black'
        ? ['command confirm menu', 'sound confirm']
        : ['command confirm menu', 'leave menu', 'sound confirm'],
      change,
    );
  }
});
