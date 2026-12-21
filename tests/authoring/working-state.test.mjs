import assert from 'node:assert/strict';
import test from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { openWorkingState } from '../../tools/browser-shared/working-state.ts';

// The pages' channel does not keep the test alive.
globalThis.BroadcastChannel = class extends BroadcastChannel {
  constructor(name) {
    super(name);
    this.unref();
  }
};
const events = { blocked() {}, closed() {} };
const bytes = (text) => new TextEncoder().encode(text);
const file = (path, text) => ({ path, bytes: bytes(text), content: text, base: null });
const build = (digit) => digit.repeat(40);

// The one contract, kept in IndexedDB and, where IndexedDB does not open, in the page's memory (R10).
const backends = {
  IndexedDB: () => (globalThis.indexedDB = new IDBFactory()),
  memory: () => delete globalThis.indexedDB,
};

for (const [backend, use] of Object.entries(backends)) {
  test(`${backend}: a write is taken only at the revision it was made from, inputs read included (R02)`, async () => {
    use();
    const working = await openWorkingState(build('0'), events);
    assert.equal(working.inPage, backend === 'memory' ? 'unavailable' : null);
    const made = await working.write([file('a.json', 'A1')], 0);
    assert.deepEqual(made, { ok: true, revision: 1 });
    // b.json is worked out from a.json at revision 1; meanwhile a.json alone is written again.
    assert.equal((await working.write([file('a.json', 'A2')], 1)).ok, true);
    const refused = await working.write([file('b.json', 'from A1')], 1);
    assert.deepEqual(refused, { ok: false, revision: 2, paths: ['a.json'] });
    const after = await working.read();
    assert.deepEqual([...after.files.keys()], ['a.json']);
    assert.equal(after.revision, 2);
  });

  test(`${backend}: of writes made from one revision at once, one is taken (R10)`, async () => {
    use();
    const working = await openWorkingState(build('1'), events);
    const results = await Promise.all([
      working.write([file('a.json', 'one')], 0),
      working.write([file('a.json', 'two')], 0),
    ]);
    assert.deepEqual(
      results.map((result) => result.ok),
      [true, false],
    );
    assert.equal((await working.read()).files.get('a.json').content, 'one');
  });

  test(`${backend}: a replacement is refused when any file was written since, and marks what it leaves saved`, async () => {
    use();
    const working = await openWorkingState(build('2'), events);
    await working.write([file('a.json', 'A'), file('b.json', 'B')], 0);
    const seen = await working.read();
    await working.write([file('c.json', 'C')], seen.revision);
    assert.deepEqual(await working.replace([], seen.revision, true), { ok: false, revision: 2, paths: ['c.json'] });
    assert.equal((await working.read()).files.size, 3);
    assert.deepEqual(await working.replace([file('b.json', 'D')], 2, true), { ok: true, revision: 3 });
    const after = await working.read();
    assert.deepEqual([...after.files.keys()], ['b.json']);
    assert.deepEqual(after.saved, { 'b.json': 'D' });
  });

  test(`${backend}: a discarded state goes on from its revision`, async () => {
    use();
    const working = await openWorkingState(build('3'), events);
    await working.write([file('a.json', 'old')], 0);
    assert.equal((await working.replace([], 1, true)).ok, true);
    // A write made from what was read before the discard is refused; a new one is past it.
    assert.equal((await working.write([file('a.json', 'outdated')], 1)).ok, false);
    assert.deepEqual(await working.write([file('a.json', 'fresh')], 2), { ok: true, revision: 3 });
  });
}

// Another build's state is removed from another build's page: only IndexedDB holds both.
test('a removed state keeps its revision: what was read before it is refused (R01)', async () => {
  backends.IndexedDB();
  const old = await openWorkingState(build('4'), events),
    current = await openWorkingState(build('5'), events);
  await old.write([file('a.json', 'old')], 0);
  const [listed] = await current.others();
  assert.deepEqual(
    { commit: listed.commit, count: listed.count, broken: listed.broken },
    { commit: build('4'), count: 1, broken: false },
  );
  assert.equal(await current.removeOther(listed.commit, listed.mark), true);
  assert.deepEqual(await current.others(), []);
  // The old build's page writes again: from what it read before, refused; from the removal on, past it.
  assert.equal((await old.write([file('a.json', 'outdated')], 1)).ok, false);
  const fresh = await old.write([file('a.json', 'fresh')], (await old.read()).revision);
  assert.deepEqual(fresh, { ok: true, revision: 3 });
  // The removal asked for before is refused, and leaves what was written since.
  assert.equal(await current.removeOther(listed.commit, listed.mark), false);
  assert.equal((await old.read()).files.get('a.json').content, 'fresh');
});

test("a broken state's removal is refused when its records changed since K was asked (R01)", async () => {
  const factory = backends.IndexedDB();
  const current = await openWorkingState(build('6'), events);
  // A newer page's record, which this reader does not admit.
  const database = await new Promise((resolve, reject) => {
    const opening = factory.open('superoutride-working-state');
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  const put = (record) =>
    new Promise((resolve, reject) => {
      const transaction = database.transaction('files', 'readwrite');
      transaction.objectStore('files').put(record);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  const newer = { format: 'superoutride.working-state', version: 99, commit: build('7'), path: 'a.json', revision: 1 };
  await put(newer);
  await put({ ...newer, revision: 1, path: 'b.json' });
  // The state's own record is missing: `others` lists states by their records, so one is written as a newer page would.
  await new Promise((resolve, reject) => {
    const transaction = database.transaction('states', 'readwrite');
    transaction.objectStore('states').put({ format: 'superoutride.working-state', version: 99, commit: build('7') });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  const [listed] = await current.others();
  assert.equal(listed.broken, true);
  await put({ ...newer, revision: 2 });
  assert.equal(await current.removeOther(listed.commit, listed.mark), false);
  const [again] = await current.others();
  assert.equal(await current.removeOther(again.commit, again.mark), true);
  assert.deepEqual(await current.others(), []);
  database.close();
});
