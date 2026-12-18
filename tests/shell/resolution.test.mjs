import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord, RESOLUTION_STEPS } from '../../src/shell/player-record.js';
import { sceneM } from '../../src/shell/driving-shell.js';

/** A storage holding one record, as localStorage would. */
function storageWith(record) {
  const items = new Map([['super-outride-player', JSON.stringify(record)]]);
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}

/** The current defaults' settings, written back in the shape of version `version` with `resolution` as given. */
function olderRecord(version, resolution) {
  const { settings } = openPlayerRecord(null);
  const older = { ...settings };
  if (resolution === undefined) delete older.resolution;
  else older.resolution = resolution;
  return { version, settings: older, records: { timeAttack: {} } };
}

test('RESOLUTION offers five steps, 320x240 first and the default', () => {
  assert.deepEqual(RESOLUTION_STEPS, ['320x240', '640x480', '960x720', '1280x960', 'MAX']);
  assert.equal(openPlayerRecord(null).settings.resolution, '320x240');
});

test('an earlier record reads its resolution as a step', () => {
  assert.equal(openPlayerRecord(storageWith(olderRecord(12, 'ARCADE'))).settings.resolution, '320x240');
  assert.equal(openPlayerRecord(storageWith(olderRecord(12, 'DISPLAY'))).settings.resolution, 'MAX');
  assert.equal(openPlayerRecord(storageWith(olderRecord(11, undefined))).settings.resolution, '320x240');
  assert.equal(openPlayerRecord(storageWith(olderRecord(13, '640x480'))).settings.resolution, '640x480');
  // A value of neither version is no record: the defaults stand.
  const slowDown = !openPlayerRecord(null).settings.slowDown;
  const wrong = { ...olderRecord(12, 'MAX'), settings: { ...olderRecord(12, 'MAX').settings, slowDown } };
  assert.equal(openPlayerRecord(storageWith(wrong)).settings.slowDown, !slowDown);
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
