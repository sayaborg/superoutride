import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord } from '../src/shell/player-record.js';

// The player's settings are there when the page is opened again.
test('settings last over the page', () => {
  const items = new Map();
  const storage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  const page = openPlayerRecord(storage);
  const slowDown = !page.settings.slowDown;
  page.updateSettings((latest) => ({ ...latest, slowDown }));
  assert.equal(openPlayerRecord(storage).settings.slowDown, slowDown);
});
