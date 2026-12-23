import assert from 'node:assert/strict';
import test from 'node:test';
import { openPlayerRecord, timeAttackKey, timeAttackRecord } from '../../src/shell/player-record.js';
import { settingCards } from '../../src/shell/settings-screens.js';
import { createRunRecords } from '../../src/shell/run-records.js';
import { settled } from '../waits.mjs';

const SETTINGS = 'super-outride-settings',
  RECORDS = 'super-outride-time-attack';
/** A storage the site's pages share, holding `items`, as localStorage would. */
function sharedStorage(items = {}) {
  const map = new Map(Object.entries(items));
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
  return { items: map, storage, locks: siteLocks() };
}
/** Locks as the site's pages share them: each held by one at a time, in the order asked. */
function siteLocks() {
  let last = Promise.resolve();
  return { request: (_name, held) => (last = last.then(held)) };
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
const KEY = timeAttackKey(SELECTION, 'vehicle');
const finish = async (run, seconds) => {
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
  await settled();
};
// A page whose locks wait until `grant`.
function waitingLocks(storage) {
  let grant;
  const granted = new Promise((resolve) => (grant = resolve));
  const { locks } = storage;
  storage.locks = { request: (name, held) => granted.then(() => locks.request(name, held)) };
  return async () => (grant(), await settled());
}
// The stored record's time as a page opened now reads it; null without one.
const storedMs = (storage) => openPlayerRecord(storage).records.timeAttack[KEY]?.timeMs ?? null;

test('settings and records are read back as they were saved, each from its own entry', async () => {
  const storage = sharedStorage();
  const player = openPlayerRecord(storage);
  player.updateSettings(setting({ slowDown: !DEFAULT_SETTINGS.slowDown, resolution: '640x480' }));
  await finish(createRunRecords(player, SELECTION), 60);
  const read = openPlayerRecord(storage);
  assert.equal(read.settings.slowDown, !DEFAULT_SETTINGS.slowDown);
  assert.equal(read.settings.resolution, '640x480');
  assert.equal(storedMs(storage), 60_000);
  assert.deepEqual([...storage.items.keys()].sort(), [SETTINGS, RECORDS]);
  assert.equal(JSON.parse(storage.items.get(SETTINGS)).timeAttack, undefined);
  assert.equal(JSON.parse(storage.items.get(RECORDS)).slowDown, undefined);
});

// R04: pages of the site open at once (A, B, then E) race their records, CLEAR RECORDS and their settings.
test('records are judged against the latest stored, and saving settings never writes records', async () => {
  const storage = sharedStorage();
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  const runA = createRunRecords(a, SELECTION),
    runB = createRunRecords(b, SELECTION);
  await finish(runA, 60);
  assert.equal(storedMs(storage), 60_000);
  // B, opened and started before A's record, is slower: A's record stands.
  await finish(runB, 75);
  assert.equal(storedMs(storage), 60_000);
  assert.equal(runB.outcome().newRecord, false);
  await a.clearRecords();
  assert.equal(storedMs(storage), null);
  // B's settings, read before the clear, bring no record back.
  b.updateSettings(setting({ slowDown: !b.settings.slowDown }));
  assert.equal(storedMs(storage), null);
  const e = openPlayerRecord(storage);
  await finish(createRunRecords(a, SELECTION), 55);
  assert.equal(storedMs(storage), 55_000);
  e.updateSettings(setting({ coursePictures: 'NORMAL' }));
  assert.equal(storedMs(storage), 55_000);
  // A change of one setting keeps the others another page saved.
  assert.equal(openPlayerRecord(storage).settings.slowDown, !DEFAULT_SETTINGS.slowDown);
});

test('a run that read the records before they were cleared records nothing after', async () => {
  const storage = sharedStorage();
  const player = openPlayerRecord(storage);
  const before = createRunRecords(player, SELECTION);
  await player.clearRecords();
  await finish(before, 50);
  assert.equal(storedMs(storage), null);
  assert.equal(before.outcome().newRecord, false);
  await finish(createRunRecords(player, SELECTION), 70);
  assert.equal(storedMs(storage), 70_000);
});

test("what a run compares with is what it read and what it set, not another page's later record", async () => {
  const storage = sharedStorage();
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  await finish(createRunRecords(a, SELECTION), 60);
  const run = createRunRecords(b, SELECTION);
  await finish(createRunRecords(a, SELECTION), 50);
  assert.equal(run.shown.timeMs, 60_000);
  await finish(run, 55);
  // The split compares with the 60 s record the run read; the 50 s record stored meanwhile stands.
  assert.equal(run.split.differenceMs, -5_000);
  assert.equal(run.outcome().previous.timeMs, 60_000);
  assert.equal(run.outcome().newRecord, false);
  assert.equal(storedMs(storage), 50_000);
});

test("a CIRCUIT's laps are each compared with the record, then with the run's own, and the first record it met is shown", async () => {
  const storage = sharedStorage();
  const player = openPlayerRecord(storage);
  const circuit = { ...SELECTION, circuit: true };
  // Each lap crosses a checkpoint halfway and the FINISH line, at race times from GO.
  const laps = async (run, seconds) => {
    let start = 0;
    const told = [];
    for (const lap of seconds) {
      const crossing = (kind, timeSeconds) => ({ competitorId: 'player', kind, finish: false, timeSeconds });
      run.step([crossing('checkpoint', start + lap / 2), crossing('finish', start + lap)], 'player');
      start += lap;
      await settled();
      // It is told once.
      told.push([run.tell(false), run.split?.differenceMs ?? null]);
      assert.equal(run.tell(false), false);
    }
    return told;
  };
  // Without a record the first lap sets one, which the next laps are compared with; a slower one sets none.
  assert.deepEqual(await laps(createRunRecords(player, circuit), [40, 38, 39]), [
    [true, null],
    [true, -2_000],
    [false, 1_000],
  ]);
  const run = createRunRecords(player, circuit);
  assert.deepEqual(await laps(run, [39, 36]), [
    [false, 1_000],
    [true, -2_000],
  ]);
  assert.deepEqual(run.outcome(), { previous: { timeMs: 38_000, vehicleId: 'vehicle' }, newRecord: true, saved: true });
  assert.equal(storedMs(storage), 36_000);
});

test('any other version or any malformed value reads as the defaults, and the next save replaces it', async () => {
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
    { version: 2, generation: 1, timeAttack: {} },
    { version: 1, generation: -1, timeAttack: {} },
    { version: 1, generation: 0.5, timeAttack: {} },
    { version: 1, timeAttack: {} },
  ]) {
    const storage = sharedStorage({ [RECORDS]: JSON.stringify(records) });
    assert.deepEqual(openPlayerRecord(storage).records, { generation: 0, timeAttack: {} });
  }
});

test('storage that refuses reading or writing leaves the record in memory', async () => {
  const refusing = {
    storage: {
      getItem() {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem() {
        throw new DOMException('full', 'QuotaExceededError');
      },
    },
    locks: siteLocks(),
  };
  for (const storage of [refusing, null]) {
    const player = openPlayerRecord(storage);
    assert.equal(player.settings.resolution, DEFAULT_SETTINGS.resolution);
    player.updateSettings(setting({ resolution: 'MAX' }));
    assert.equal(player.settings.resolution, 'MAX');
    await finish(createRunRecords(player, SELECTION), 60);
    assert.equal(player.records.timeAttack[KEY].timeMs, 60_000);
    await player.clearRecords();
    assert.deepEqual(player.records.timeAttack, {});
  }
});

test('pages open at once change different keys of one setting and keep every change', async () => {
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

test('a page whose saving was refused once keeps its own record and never writes to the shared one again', async () => {
  const storage = sharedStorage();
  const write = storage.storage.setItem;
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  const before = createRunRecords(a, SELECTION);
  assert.ok(a.saved);
  storage.storage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
  await finish(before, 60);
  storage.storage.setItem = write;
  assert.ok(!a.saved && b.saved);
  assert.ok(!before.outcome().saved);
  // Another page clears the records and changes a setting; the storage takes writes again.
  await b.clearRecords();
  b.updateSettings(setting({ resolution: 'MAX' }));
  const texts = [...storage.items];
  await finish(createRunRecords(a, SELECTION), 55);
  a.updateSettings(setting({ slowDown: false }));
  assert.equal(a.records.timeAttack[KEY].timeMs, 55_000);
  assert.deepEqual([...storage.items], texts);
  assert.equal(openPlayerRecord(storage).records.generation, 1);
});

test('a page clearing the records while another is writing its own leaves none of the generation it cleared', async () => {
  // Two pages in processes of their own: between any page's reading and its writing the other may run.
  const storage = sharedStorage();
  const a = openPlayerRecord(storage),
    b = openPlayerRecord(storage);
  const run = createRunRecords(a, SELECTION);
  // Another page's clearing asked as A's record is read, before it is written: it waits for the lock A holds.
  const { getItem } = storage.storage;
  let cleared = null;
  storage.storage.getItem = (key) => {
    const text = getItem(key);
    if (key === RECORDS && !cleared) cleared = b.clearRecords();
    return text;
  };
  await finish(run, 60);
  await cleared;
  const { generation, timeAttack } = openPlayerRecord(storage).records;
  assert.equal(generation, 1);
  assert.deepEqual(timeAttack, {});
});

test('a page without the locks, or refused them, keeps a record of its own', async () => {
  const storage = sharedStorage();
  storage.locks = { request: () => Promise.reject(new DOMException('denied', 'SecurityError')) };
  const player = openPlayerRecord(storage);
  await finish(createRunRecords(player, SELECTION), 60);
  assert.equal(player.records.timeAttack[KEY].timeMs, 60_000);
  assert.ok(!player.saved);
  assert.equal(storage.items.has(RECORDS), false);
});

test('a page that left the shared storage while a lock was asked keeps what it changed since', async () => {
  const storage = sharedStorage();
  const { setItem } = storage.storage;
  let refuse;
  storage.locks = { request: () => new Promise((_, reject) => (refuse = reject)) };
  const player = openPlayerRecord(storage);
  const cleared = player.clearRecords();
  // A setting refused by the storage gives the page its own; then the lock is refused too.
  storage.storage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
  player.updateSettings(setting({ resolution: 'MAX' }));
  storage.storage.setItem = setItem;
  refuse(new DOMException('denied', 'SecurityError'));
  await cleared;
  player.updateSettings(setting({ slowDown: false }));
  assert.equal(player.settings.resolution, 'MAX');
  assert.equal(player.records.generation, 1);
});

test('a stored record no run could have set, or no screen could write, is dropped alone', async () => {
  const storage = sharedStorage();
  await finish(createRunRecords(openPlayerRecord(storage), SELECTION), 60);
  const saved = JSON.parse(storage.items.get(RECORDS)),
    good = saved.timeAttack[KEY],
    other = timeAttackKey({ ...SELECTION, courseId: 'other' }, 'vehicle');
  for (const [timeMs, splitsMs] of [
    [Number.MAX_SAFE_INTEGER, [Number.MAX_SAFE_INTEGER]],
    [60_000_000, [60_000_000]],
    [60_000, []],
    [60_000, [30_000]],
    [60_000, [50_000, 40_000, 60_000]],
  ]) {
    saved.timeAttack = { [other]: { ...good, timeMs, splitsMs }, [KEY]: good };
    storage.items.set(RECORDS, JSON.stringify(saved));
    assert.deepEqual(Object.keys(openPlayerRecord(storage).records.timeAttack), [KEY], `${timeMs}: ${splitsMs}`);
  }
  saved.timeAttack[other] = { ...good, timeMs: 59_999_999, splitsMs: [0, 0, 59_999_999] };
  storage.items.set(RECORDS, JSON.stringify(saved));
  assert.equal(Object.keys(openPlayerRecord(storage).records.timeAttack).length, 2);
});

test('a finish answered late is being judged until then, and its record is told once, at RESULT', async () => {
  const storage = sharedStorage();
  const grant = waitingLocks(storage);
  const player = openPlayerRecord(storage);
  const run = createRunRecords(player, SELECTION);
  assert.equal(run.outcome().newRecord, false);
  await finish(run, 60);
  assert.equal(run.outcome().newRecord, null);
  assert.equal(run.tell(true), false);
  // The run started again meanwhile has nothing of the first's to show or tell.
  const again = createRunRecords(player, SELECTION);
  await grant();
  assert.equal(run.outcome().newRecord, true);
  assert.deepEqual([run.tell(false), run.tell(true), run.tell(true)], [false, true, false]);
  assert.equal(again.outcome().newRecord, false);
  assert.equal(again.tell(true), false);
  assert.equal(storedMs(storage), 60_000);
});

test('a finish of a generation cleared while it was judged is no record', async () => {
  const storage = sharedStorage();
  const run = createRunRecords(openPlayerRecord(storage), SELECTION);
  const cleared = openPlayerRecord({ ...storage }).clearRecords();
  await finish(run, 60);
  await cleared;
  assert.equal(run.outcome().newRecord, false);
  assert.equal(run.tell(true), false);
});

test('pages of two builds of a course or a vehicle, in either order, leave each other the record of theirs', async () => {
  const builds = [
    SELECTION,
    { ...SELECTION, courseSha256: 'c'.repeat(64) },
    { ...SELECTION, vehicleSha256: new Map([['vehicle', 'd'.repeat(64)]]) },
  ];
  for (const other of builds.slice(1))
    for (const order of [
      [SELECTION, other],
      [other, SELECTION],
    ]) {
      const storage = sharedStorage();
      const pages = order.map((build) => ({ build, player: openPlayerRecord(storage) }));
      const times = [50, 70];
      const runs = pages.map(({ build, player }) => createRunRecords(player, build));
      for (const [i, run] of runs.entries()) await finish(run, times[i]);
      const { records } = openPlayerRecord(storage);
      for (const [i, run] of runs.entries()) {
        assert.equal(run.outcome().newRecord, true);
        assert.equal(timeAttackRecord(records, order[i]).timeMs, times[i] * 1000);
      }
      await pages[0].player.clearRecords();
      for (const build of order) assert.equal(timeAttackRecord(openPlayerRecord(storage).records, build), null);
    }
});

test("a class's record is the fastest time of any of its vehicles, and a slower vehicle's takes no place", async () => {
  const player = openPlayerRecord(sharedStorage());
  const both = { ...SELECTION, vehicleSha256: new Map([...SELECTION.vehicleSha256, ['other', 'e'.repeat(64)]]) };
  const run = async (vehicleId, seconds) => {
    const records = createRunRecords(player, { ...both, vehicleId });
    await finish(records, seconds);
    return records.outcome();
  };
  assert.equal((await run('vehicle', 60)).newRecord, true);
  assert.equal((await run('other', 65)).newRecord, false);
  assert.deepEqual(await run('other', 55), {
    previous: { timeMs: 60_000, vehicleId: 'vehicle' },
    newRecord: true,
    saved: true,
  });
  assert.equal(timeAttackRecord(player.records, both).vehicleId, 'other');
});
