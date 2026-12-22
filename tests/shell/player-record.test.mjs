import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord, timeAttackRecordKey } from '../../src/shell/player-record.js';
import { settingCards } from '../../src/shell/settings-screens.js';
import { createRunRecords } from '../../src/shell/run-records.js';

const SETTINGS = 'super-outride-settings',
  RECORDS = 'super-outride-records';
/** A storage the site's pages share, holding `items`, as localStorage would. */
function sharedStorage(items = {}) {
  const map = new Map(Object.entries(items));
  return { items: map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}
const DEFAULT_SETTINGS = openPlayerRecord(null).settings;
// A change that sets `values` and passes on the rest.
const setting = (values) => (latest) => ({ ...latest, ...values });

// A TIME ATTACK class on a LINEAR course, and a run of it that finishes in `seconds`.
const SELECTION = Object.freeze({
  seriesId: 'series',
  classId: 'class',
  courseId: 'course',
  courseSha256: 'a'.repeat(64),
  vehicleSha256: new Map([['vehicle', 'b'.repeat(64)]]),
  vehicleId: 'vehicle',
  circuit: false,
});
const KEY = timeAttackRecordKey('series', 'class', 'course');
const finish = (run, seconds) =>
  run.step(
    [
      {
        competitorId: 'player',
        landmark: { id: 'goal' },
        kind: 'finish',
        lap: 1,
        finish: true,
        timeSeconds: seconds,
        extensionMs: null,
      },
    ],
    'player',
  );
// The stored record's time as a page opened now reads it; null without one.
const storedMs = (storage) => openPlayerRecord(storage).records.timeAttack[KEY]?.timeMs ?? null;

test('settings and records are read back as they were saved, each from its own entry', () => {
  const storage = sharedStorage();
  const player = openPlayerRecord(storage);
  player.updateSettings(setting({ slowDown: !DEFAULT_SETTINGS.slowDown, resolution: '640x480' }));
  finish(createRunRecords(player, SELECTION), 60);
  const read = openPlayerRecord(storage);
  assert.equal(read.settings.slowDown, !DEFAULT_SETTINGS.slowDown);
  assert.equal(read.settings.resolution, '640x480');
  assert.equal(storedMs(storage), 60_000);
  assert.deepEqual([...storage.items.keys()].sort(), [RECORDS, SETTINGS]);
  assert.equal(JSON.parse(storage.items.get(SETTINGS)).timeAttack, undefined);
  assert.equal(JSON.parse(storage.items.get(RECORDS)).slowDown, undefined);
});

// R04: pages of the site open at once (A, B, then E) race their records, CLEAR RECORDS and their settings.
test('records are judged against the latest stored, and saving settings never writes records', () => {
  const storage = sharedStorage();
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  const runA = createRunRecords(a, SELECTION),
    runB = createRunRecords(b, SELECTION);
  finish(runA, 60);
  assert.equal(storedMs(storage), 60_000);
  // B, opened and started before A's record, is slower: A's record stands.
  finish(runB, 75);
  assert.equal(storedMs(storage), 60_000);
  assert.equal(runB.outcome().newRecord, false);
  a.clearRecords();
  assert.equal(storedMs(storage), null);
  // B's settings, read before the clear, bring no record back.
  b.updateSettings(setting({ slowDown: !b.settings.slowDown }));
  assert.equal(storedMs(storage), null);
  const e = openPlayerRecord(storage);
  finish(createRunRecords(a, SELECTION), 55);
  assert.equal(storedMs(storage), 55_000);
  e.updateSettings(setting({ coursePictures: 'NORMAL' }));
  assert.equal(storedMs(storage), 55_000);
  // A change of one setting keeps the others another page saved.
  assert.equal(openPlayerRecord(storage).settings.slowDown, !DEFAULT_SETTINGS.slowDown);
});

test('a run that read the records before they were cleared records nothing after', () => {
  const storage = sharedStorage();
  const player = openPlayerRecord(storage);
  const before = createRunRecords(player, SELECTION);
  player.clearRecords();
  finish(before, 50);
  assert.equal(storedMs(storage), null);
  assert.equal(before.outcome().newRecord, false);
  finish(createRunRecords(player, SELECTION), 70);
  assert.equal(storedMs(storage), 70_000);
});

test("what a run compares with is what it read and what it set, not another page's later record", () => {
  const storage = sharedStorage();
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  finish(createRunRecords(a, SELECTION), 60);
  const run = createRunRecords(b, SELECTION);
  finish(createRunRecords(a, SELECTION), 50);
  assert.equal(run.shown.timeMs, 60_000);
  finish(run, 55);
  // The split compares with the 60 s record the run read; the 50 s record stored meanwhile stands.
  assert.equal(run.split.differenceMs, -5_000);
  assert.equal(run.outcome().previous.timeMs, 60_000);
  assert.equal(run.outcome().newRecord, false);
  assert.equal(storedMs(storage), 50_000);
});

test("a CIRCUIT's laps are each compared with the record, then with the run's own, and the first record it met is shown", () => {
  const storage = sharedStorage();
  const player = openPlayerRecord(storage);
  const circuit = { ...SELECTION, circuit: true };
  // Each lap crosses a checkpoint halfway and the FINISH line, at race times from GO.
  const laps = (run, seconds) => {
    let start = 0;
    return seconds.map((lap) => {
      const crossing = (kind, timeSeconds) => ({ competitorId: 'player', kind, finish: false, timeSeconds });
      const set = run.step([crossing('checkpoint', start + lap / 2), crossing('finish', start + lap)], 'player');
      start += lap;
      return [set, run.split?.differenceMs ?? null];
    });
  };
  // Without a record the first lap sets one, which the next laps are compared with; a slower one sets none.
  assert.deepEqual(laps(createRunRecords(player, circuit), [40, 38, 39]), [
    [true, null],
    [true, -2_000],
    [false, 1_000],
  ]);
  const run = createRunRecords(player, circuit);
  assert.deepEqual(laps(run, [39, 36]), [
    [false, 1_000],
    [true, -2_000],
  ]);
  assert.deepEqual(run.outcome(), { previous: { timeMs: 38_000, vehicleId: 'vehicle' }, newRecord: true, saved: true });
  assert.equal(storedMs(storage), 36_000);
});

test('any other version or any malformed value reads as the defaults, and the next save replaces it', () => {
  const settings = { ...DEFAULT_SETTINGS, slowDown: !DEFAULT_SETTINGS.slowDown };
  const saved = { version: 1, ...settings };
  const texts = [
    // Other versions, even of this version's shape.
    ...[0, 2, '1', null].map((version) => JSON.stringify({ ...saved, version })),
    // The single entry of earlier versions is another shape.
    JSON.stringify({ version: 1, settings, records: { timeAttack: {} } }),
    // Values that coerce to a valid one, or throw when coerced.
    ...[{ toString: 0 }, ['MAX'], { valueOf: 0 }].map((resolution) => JSON.stringify({ ...saved, resolution })),
    JSON.stringify({ ...saved, volumes: { master: '100', music: 100, effects: 100 } }),
    JSON.stringify({ ...saved, cameras: ['FACING', 'FACING'] }),
    JSON.stringify([saved]),
    '{',
    'null',
    '"text"',
  ];
  for (const text of texts) {
    const storage = sharedStorage({ [SETTINGS]: text });
    const player = openPlayerRecord(storage);
    assert.equal(player.settings.slowDown, DEFAULT_SETTINGS.slowDown, text);
    player.updateSettings(setting({}));
    assert.equal(JSON.parse(storage.items.get(SETTINGS)).version, 1, text);
  }
  for (const records of [
    { version: 1, generation: 1, timeAttack: {} },
    { version: 2, generation: -1, timeAttack: {} },
    { version: 2, generation: 0.5, timeAttack: {} },
    { version: 2, timeAttack: {} },
  ]) {
    const storage = sharedStorage({ [RECORDS]: JSON.stringify(records) });
    assert.deepEqual(openPlayerRecord(storage).records, { generation: 0, timeAttack: {} });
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
    const player = openPlayerRecord(storage);
    assert.equal(player.settings.resolution, DEFAULT_SETTINGS.resolution);
    player.updateSettings(setting({ resolution: 'MAX' }));
    assert.equal(player.settings.resolution, 'MAX');
    finish(createRunRecords(player, SELECTION), 60);
    assert.equal(player.records.timeAttack[KEY].timeMs, 60_000);
    player.clearRecords();
    assert.deepEqual(player.records.timeAttack, {});
  }
});

test('pages open at once change different keys of one setting and keep every change', () => {
  const storage = sharedStorage();
  const pages = [openPlayerRecord(storage), openPlayerRecord(storage)];
  // Each page changes, through its own SETTINGS cards, every setting with a key of its own.
  const cards = pages.map((player) =>
    settingCards(
      player,
      {
        setVolume: (name, percent) =>
          player.updateSettings((latest) => ({ ...latest, volumes: { ...latest.volumes, [name]: percent } })),
        audition: () => () => {},
      },
      { controls() {}, clearRecords() {} },
      { current: () => ({ name: '' }), step() {} },
    ),
  );
  const change = (page, name) => assert.ok(cards[page].find((card) => card.name === name).change(-1), name);
  const { volumes, cameras, steering } = DEFAULT_SETTINGS;
  change(0, 'MUSIC');
  change(1, 'EFFECTS');
  change(0, 'CAR CAMERA');
  change(1, 'BIKE CAMERA');
  change(0, 'CAR STEERING');
  change(1, 'CAR STEERING USE');
  const read = openPlayerRecord(storage).settings;
  assert.deepEqual(read.volumes, { ...volumes, music: volumes.music - 5, effects: volumes.effects - 5 });
  assert.notEqual(read.cameras.car, cameras.car);
  assert.notEqual(read.cameras.bike, cameras.bike);
  assert.notEqual(read.steering.car.reference, steering.car.reference);
  assert.notEqual(read.steering.car.utilization, steering.car.utilization);
});

test('a page whose saving was refused once keeps its own record and never writes to the shared one again', () => {
  const storage = sharedStorage();
  const write = storage.setItem;
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  const before = createRunRecords(a, SELECTION);
  assert.ok(a.saved);
  storage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
  finish(before, 60);
  storage.setItem = write;
  assert.ok(!a.saved && b.saved);
  assert.ok(!before.outcome().saved);
  // Another page clears the records and changes a setting; the storage takes writes again.
  b.clearRecords();
  b.updateSettings(setting({ resolution: 'MAX' }));
  const texts = [...storage.items];
  finish(createRunRecords(a, SELECTION), 55);
  a.updateSettings(setting({ slowDown: false }));
  assert.equal(a.records.timeAttack[KEY].timeMs, 55_000);
  assert.deepEqual([...storage.items], texts);
  assert.equal(openPlayerRecord(storage).records.generation, 1);
});
