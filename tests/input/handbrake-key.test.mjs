import assert from 'node:assert/strict';
import test from 'node:test';
import { InputManager } from '../../src/input/input-manager.js';
import { TouchPointers } from '../../src/input/touch-pointers.js';
import { GamepadReading } from '../../src/input/gamepads.js';

// A page whose events are dispatched by hand: no Gamepad API, a visible document.
function fakePage() {
  const page = new EventTarget();
  page.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  return page;
}
const key = (page, type, code) =>
  page.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat: false }));

test('Space holds the handbrake beside the pedals; release and suspension let it go', () => {
  const page = fakePage();
  const input = new InputManager(page, new TouchPointers(page), new GamepadReading(page), () => ({
    left: 0,
    top: 0,
    width: 400,
    height: 300,
  }));
  assert.equal(input.sample().handbrake, false);
  key(page, 'keydown', 'ArrowUp');
  key(page, 'keydown', 'Space');
  const pulled = input.sample();
  assert.equal(pulled.handbrake, true);
  assert.equal(pulled.throttle, true);
  key(page, 'keyup', 'Space');
  assert.equal(input.sample().handbrake, false);
  key(page, 'keydown', 'Space');
  input.setSuspended(true);
  assert.equal(input.sample().handbrake, false);
});
