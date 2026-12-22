import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord, RESOLUTION_STEPS } from '../../src/shell/player-record.js';
import { createDisplay, sceneM } from '../../src/shell/display.js';

test('RESOLUTION offers five steps, 320x240 first and the default', () => {
  assert.deepEqual(RESOLUTION_STEPS, ['320x240', '640x480', '960x720', '1280x960', 'MAX']);
  assert.equal(openPlayerRecord(null).settings.resolution, '320x240');
});

test("each step's m is its own, no finer than the display's, never below 80", () => {
  assert.equal(sceneM('320x240', 1440, 1080), 80);
  assert.equal(sceneM('640x480', 1440, 1080), 160);
  assert.equal(sceneM('960x720', 1440, 1080), 240);
  assert.equal(sceneM('1280x960', 1440, 1080), 320);
  assert.equal(sceneM('MAX', 1440, 1080), 360);
  assert.equal(sceneM('1280x960', 1024, 768), 256);
  assert.equal(sceneM('MAX', 1920, 1080), 360);
  assert.equal(sceneM('MAX', 200, 150), 80);
});

test('a frame takes the size of the display before it is drawn, so the canvas always shows the frame presented', (t) => {
  // A canvas as a browser's: a new size clears it, and an image of another size is not the whole of it.
  let size = [320, 240],
    shows = null;
  const dimensions = { width: 0, height: 0 };
  const canvas = {
    getBoundingClientRect: () => ({ width: size[0], height: size[1] }),
    getContext: () => ({
      putImageData(image) {
        assert.deepEqual([image.width, image.height], [canvas.width, canvas.height]);
        shows = image;
      },
    }),
  };
  for (const side of ['width', 'height'])
    Object.defineProperty(canvas, side, {
      get: () => dimensions[side],
      set(value) {
        dimensions[side] = value;
        shows = null;
      },
    });
  const { window, ImageData } = globalThis;
  t.after(() => Object.assign(globalThis, { window, ImageData }));
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.ImageData = class {
    constructor(data, width, height) {
      Object.assign(this, { data, width, height });
    }
  };
  const display = createDisplay(canvas);
  display.followResolution(() => 'MAX');
  const frame = (thinning) => {
    display.beginFrame(8, thinning);
    const drawn = display.sceneLayer();
    drawn.pixels.fill(0x7fff);
    display.framebuffer.pixels.fill(0xffff);
    display.present();
    assert.ok(shows, 'the canvas shows the frame');
    assert.equal(shows.width, drawn.width);
    return shows;
  };
  frame(1);
  size = [640, 480];
  assert.equal(frame(1).width, 640);
  // A size that changes while lines thin waits for the thinning's end: the held frame stays whole.
  display.holdFrame();
  size = [320, 240];
  const thinned = frame(0.5);
  assert.equal(thinned.width, 640);
  assert.ok(new Uint32Array(thinned.data.buffer).every((pixel) => pixel === 0xffffffff));
  assert.equal(frame(1).width, 320);
});
