import assert from 'node:assert/strict';
import test from 'node:test';
import { NO_RECORDS, openPlayerRecord } from '../../src/shell/player-record.js';

const KEY = 'super-outride-player';
/** A storage holding `text` under the record's key, as localStorage would. */
function storageOf(text) {
  const items = new Map([[KEY, text]]);
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
}
const DEFAULT_SETTINGS = openPlayerRecord(null).settings;
const saved = (settings) => ({ version: 14, settings, records: { timeAttack: {} } });

test('a record of this version is read back as it was saved', () => {
  const storage = storageOf(null);
  openPlayerRecord(storage).updateSettings({ slowDown: !DEFAULT_SETTINGS.slowDown, resolution: '640x480' });
  const read = openPlayerRecord(storage).settings;
  assert.equal(read.slowDown, !DEFAULT_SETTINGS.slowDown);
  assert.equal(read.resolution, '640x480');
});

test('any other version or any malformed value starts from the defaults, and the next save replaces it', () => {
  const settings = { ...DEFAULT_SETTINGS, slowDown: !DEFAULT_SETTINGS.slowDown };
  const texts = [
    // Earlier versions, even of this version's shape, and an unknown later one.
    ...[12, 13, 15, '14', null].map((version) => JSON.stringify({ ...saved(settings), version })),
    // Values that coerce to a valid one, or throw when coerced.
    ...[{ toString: 0 }, ['MAX'], { valueOf: 0 }].map((resolution) =>
      JSON.stringify(saved({ ...settings, resolution })),
    ),
    JSON.stringify(saved({ ...settings, volumes: { master: '100', music: 100, effects: 100 } })),
    JSON.stringify(saved({ ...settings, cameras: ['FACING', 'FACING'] })),
    JSON.stringify({ ...saved(settings), records: [] }),
    JSON.stringify([saved(settings)]),
    '{',
    'null',
    '"text"',
  ];
  for (const text of texts) {
    const storage = storageOf(text);
    const record = openPlayerRecord(storage);
    assert.equal(record.settings.slowDown, DEFAULT_SETTINGS.slowDown, text);
    assert.deepEqual(record.records, NO_RECORDS, text);
    record.updateSettings({});
    assert.equal(JSON.parse(storage.items.get(KEY)).version, 14, text);
  }
});

test('storage that refuses reading or writing leaves the record in memory', () => {
  const refusing = {
    getItem() {
      throw new DOMException('denied', 'SecurityError');
    },
    setItem() {
      throw new DOMException('full', 'QuotaExceededError');
    },
  };
  for (const storage of [refusing, null]) {
    const record = openPlayerRecord(storage);
    assert.equal(record.settings.resolution, DEFAULT_SETTINGS.resolution);
    record.updateSettings({ resolution: 'MAX' });
    assert.equal(record.settings.resolution, 'MAX');
  }
});
