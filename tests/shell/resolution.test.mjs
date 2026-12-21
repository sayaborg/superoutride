import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord, RESOLUTION_STEPS } from '../../src/shell/player-record.js';
import { sceneM } from '../../src/shell/driving-shell.js';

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
