import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord, timeAttackRecord } from '../src/shell/player-record.js';
import { createRunRecords } from '../src/shell/run-records.js';

// The player's settings and a TIME ATTACK record are there when the page is opened again.
test('settings and records last over the page', async () => {
  const items = new Map();
  const site = {
    storage: { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) },
    locks: { request: async (_name, held) => held() },
  };
  const selection = {
    seriesId: 'series',
    classId: 'class',
    courseId: 'course',
    courseSha256: 'a'.repeat(64),
    vehicleSha256: new Map([['vehicle', 'b'.repeat(64)]]),
    vehicleId: 'vehicle',
    circuit: false,
  };
  const page = openPlayerRecord(site);
  const slowDown = !page.settings.slowDown;
  page.updateSettings((latest) => ({ ...latest, slowDown }));
  // A run finishes in 60 s, and a slower one after it leaves its record.
  for (const timeSeconds of [60, 61]) {
    const landmark = { id: 'goal' };
    const finish = { competitorId: 'player', landmark, kind: 'finish', lap: 1, finish: true, extensionMs: null };
    createRunRecords(page, selection).step([{ ...finish, timeSeconds }], 'player');
    await new Promise(setImmediate);
  }
  const reopened = openPlayerRecord(site);
  assert.equal(reopened.settings.slowDown, slowDown);
  assert.equal(timeAttackRecord(reopened.records, selection).timeMs, 60_000);
});
