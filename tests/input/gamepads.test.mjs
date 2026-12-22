import assert from 'node:assert/strict';
import test from 'node:test';
import { GamepadReading } from '../../src/input/gamepads.js';
import { InputManager } from '../../src/input/input-manager.js';
import { MenuInput } from '../../src/input/menu-input.js';
import { TouchPointers } from '../../src/input/touch-pointers.js';

// A page whose `navigator.getGamepads()` answers `answer()` and counts its calls.
function page(answer) {
  const page = Object.assign(new EventTarget(), { calls: 0 });
  page.navigator = {
    getGamepads() {
      page.calls++;
      return answer();
    },
  };
  return page;
}
// The gamepad at index 1, its buttons `pressed` held.
const pad = (connected, pressed = []) => ({
  index: 1,
  id: 'pad',
  connected,
  mapping: 'standard',
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: Number(pressed.includes(i)) })),
  axes: [0, 0],
});
const read = (reading) => reading.connections.map((connection) => connection.gamepad);

test('a gamepad disconnected is absent from the read, and present again once reconnected', () => {
  const gamepad = pad(true);
  const reading = new GamepadReading(page(() => [null, gamepad]));
  reading.read();
  assert.deepEqual(read(reading), [gamepad]);
  gamepad.connected = false;
  reading.read();
  assert.deepEqual(read(reading), []);
  gamepad.connected = true;
  reading.read();
  assert.deepEqual(read(reading), [gamepad]);
});

test('without the Gamepad API, or refused by the browser, the read is empty and the steps go on', () => {
  const none = new GamepadReading(Object.assign(new EventTarget(), { navigator: {} }));
  none.read();
  assert.deepEqual(read(none), []);
  const refusing = page(() => {
    throw new DOMException('Use of the Gamepad API is disallowed by permissions policy', 'SecurityError');
  });
  const reading = new GamepadReading(refusing);
  for (let step = 0; step < 3; step++) reading.read();
  assert.deepEqual(read(reading), []);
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

test('what a gamepad holds when it connects, or when the route changes, acts only once released and pressed again', () => {
  let gamepad = pad(true);
  const browser = Object.assign(
    page(() => [null, gamepad]),
    { document: new EventTarget() },
  );
  const gamepads = new GamepadReading(browser),
    pointers = new TouchPointers(browser),
    area = () => ({ left: 0, top: 0, width: 400, height: 300 });
  const menu = new MenuInput(browser, pointers, gamepads, area),
    input = new InputManager(browser, pointers, gamepads, area);
  // A step with `pressed` held: the menu's commands and the pedal.
  const step = (...pressed) => {
    gamepad = pad(true, pressed);
    gamepads.read();
    return [menu.poll(), Number(input.sample().throttle)];
  };
  const A = 0;
  // Between two readings, both of a gamepad at this index and ID: disconnected and connected again, or hidden and shown.
  const reconnect = () =>
    browser.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: { index: 1 } }));
  const hide = () => {
    for (const route of ['off', 'menu']) menu.setRoute(route);
    input.reset();
  };
  menu.setRoute('menu');
  step();
  for (const between of [reconnect, hide]) {
    assert.deepEqual(step(A), [['CONFIRM'], 1]);
    assert.deepEqual(step(), [[], 0]);
    between();
    assert.deepEqual(step(A), [[], 0]);
    assert.deepEqual(step(), [[], 0]);
  }
  // A gamepad gone while held lets go.
  assert.deepEqual(step(A), [['CONFIRM'], 1]);
  reconnect();
  assert.deepEqual(step(A), [[], 0]);
});
