import assert from 'node:assert/strict';
import test from 'node:test';
import { InputManager } from '../../src/input/input-manager.js';
import { TouchPointers } from '../../src/input/touch-pointers.js';
import { GamepadReading } from '../../src/input/gamepads.js';
import { MenuInput } from '../../src/input/menu-input.js';

// A page whose events are dispatched by hand: no Gamepad API, a visible document.
function fakePage() {
  const page = new EventTarget();
  page.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  return page;
}
const fire = (target, type, fields) => target.dispatchEvent(Object.assign(new Event(type), fields));

test('a touch whose up and cancel never arrive holds no input once no finger touches the screen', () => {
  const page = fakePage();
  const pointers = new TouchPointers(page);
  const input = new InputManager(page, pointers, new GamepadReading(page), () => ({
    left: 0,
    top: 0,
    width: 400,
    height: 300,
  }));
  // A pedal finger in the right half pushed up to full throttle.
  fire(page, 'pointerdown', { pointerType: 'touch', pointerId: 7, clientX: 300, clientY: 200 });
  fire(page, 'pointermove', { pointerType: 'touch', pointerId: 7, clientX: 300, clientY: 100 });
  assert.equal(input.sample().throttle, 1);
  // Neither pointerup nor pointercancel arrives; only the fact that no touch remains.
  fire(page, 'touchend', { touches: [] });
  const sample = input.sample();
  assert.equal(Number(sample.throttle), 0);
  assert.equal(Number(sample.brake), 0);
  assert.equal(sample.steering, 0);
  assert.deepEqual(input.touch, { steering: null, pedal: null });
});

test('a menu tap ended by touchcancel commands nothing; one ended by touchend confirms', () => {
  const page = fakePage();
  const pointers = new TouchPointers(page);
  const gamepads = new GamepadReading(page);
  const area = () => ({ left: 0, top: 0, width: 400, height: 300 });
  const input = new InputManager(page, pointers, gamepads, area);
  const menu = new MenuInput(page, pointers, gamepads, area);
  menu.setRoute('menu');
  input.setSuspended(true);
  // A still finger in the right half whose pointerup and pointercancel never arrive.
  fire(page, 'pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 300, clientY: 150 });
  fire(page, 'touchcancel', { touches: [] });
  assert.deepEqual(menu.poll(), []);
  fire(page, 'pointerdown', { pointerType: 'touch', pointerId: 4, clientX: 300, clientY: 150 });
  fire(page, 'touchend', { touches: [] });
  assert.deepEqual(menu.poll(), ['CONFIRM']);
  // Driving: a cancelled touch leaves neutral input, as a lifted one does.
  menu.setRoute('driving');
  input.setSuspended(false);
  fire(page, 'pointerdown', { pointerType: 'touch', pointerId: 5, clientX: 300, clientY: 200 });
  fire(page, 'pointermove', { pointerType: 'touch', pointerId: 5, clientX: 300, clientY: 100 });
  assert.equal(input.sample().throttle, 1);
  fire(page, 'touchcancel', { touches: [] });
  assert.equal(Number(input.sample().throttle), 0);
  assert.deepEqual(input.touch, { steering: null, pedal: null });
});

test('a menu touch is a flick or a tap by where it ends, whether or not a move came before its end', () => {
  const at = (type, clientX) => fire(page, type, { pointerType: 'touch', pointerId: 1, clientX, clientY: 150 });
  const page = fakePage();
  const area = () => ({ left: 0, top: 0, width: 400, height: 300 });
  const menu = new MenuInput(page, new TouchPointers(page), new GamepadReading(page), area);
  menu.setRoute('menu');
  for (const moved of [true, false])
    for (const [from, to, commands] of [
      [50, 120, ['RIGHT']],
      [120, 50, ['LEFT']],
      [300, 370, []],
      [300, 300, ['CONFIRM']],
    ]) {
      at('pointerdown', from);
      if (moved) at('pointermove', to);
      at('pointerup', to);
      assert.deepEqual(menu.poll(), commands, `${from} to ${to}, ${moved ? 'moved' : 'not moved'}`);
    }
});

test('a key pressed after a steering touch keeps steering however the touch ends', () => {
  const touch = { pointerType: 'touch', pointerId: 1, clientX: 60, clientY: 150 };
  for (const [type, fields] of [
    ['pointerup', touch],
    ['pointerup', { ...touch, clientX: 20 }],
    ['touchend', { touches: [] }],
    ['pointercancel', touch],
    ['touchcancel', { touches: [] }],
  ]) {
    const page = fakePage();
    const area = () => ({ left: 0, top: 0, width: 400, height: 300 });
    const input = new InputManager(page, new TouchPointers(page), new GamepadReading(page), area);
    fire(page, 'pointerdown', touch);
    fire(page, 'keydown', { code: 'ArrowRight', repeat: false });
    fire(page, type, fields);
    assert.equal(input.sample().steering, 1, type);
    assert.equal(input.touch.steering, null);
  }
});
