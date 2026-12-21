import assert from 'node:assert/strict';
import test from 'node:test';
import { GamepadReading } from '../../src/input/gamepads.js';

// A page whose `navigator.getGamepads()` answers `answer()` and counts its calls.
function page(answer) {
  const page = { calls: 0 };
  page.navigator = {
    getGamepads() {
      page.calls++;
      return answer();
    },
  };
  return page;
}
const pad = (connected) => ({ connected, mapping: 'standard', buttons: [], axes: [] });

test('a gamepad disconnected is absent from the read, and present again once reconnected', () => {
  const gamepad = pad(true);
  const reading = new GamepadReading(page(() => [null, gamepad]));
  reading.read();
  assert.deepEqual(reading.gamepads, [gamepad]);
  gamepad.connected = false;
  reading.read();
  assert.deepEqual(reading.gamepads, []);
  gamepad.connected = true;
  reading.read();
  assert.deepEqual(reading.gamepads, [gamepad]);
});

test('without the Gamepad API, or refused by the browser, the read is empty and the steps go on', () => {
  const none = new GamepadReading({ navigator: {} });
  none.read();
  assert.deepEqual(none.gamepads, []);
  const refusing = page(() => {
    throw new DOMException('Use of the Gamepad API is disallowed by permissions policy', 'SecurityError');
  });
  const reading = new GamepadReading(refusing);
  for (let step = 0; step < 3; step++) reading.read();
  assert.deepEqual(reading.gamepads, []);
  assert.equal(refusing.calls, 1, 'a refusal holds for the page');
});

test('any other failure of the read is thrown', () => {
  const reading = new GamepadReading(
    page(() => {
      throw new TypeError('broken');
    }),
  );
  assert.throws(() => reading.read(), TypeError);
});
