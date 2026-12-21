import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorkingState } from '../../tools/browser-shared/working-state.ts';

// Without IndexedDB (Node), the working state lives in the page's memory: the same one write applies. The pages'
// channel does not keep the test alive.
globalThis.BroadcastChannel = class extends BroadcastChannel {
  constructor(name) {
    super(name);
    this.unref();
  }
};
const events = { blocked() {}, closed() {} };
const bytes = (text) => new TextEncoder().encode(text);
const file = (path, text, expected) => ({ path, bytes: bytes(text), content: text, base: null, expected });

test('a whole write is refused when any page wrote since its writer read the state', async () => {
  // Another page writes after the state was read: once to a file the writer holds, once to a file it never saw.
  for (const [commit, other] of [
    ['0', (seen) => file('a.json', 'B', seen.files.get('a.json').revision)],
    ['1', () => file('b.json', 'B', 0)],
  ]) {
    const working = await openWorkingState(commit.repeat(40), events);
    assert.equal((await working.write([file('a.json', 'A', 0)])).ok, true);
    const seen = await working.read();
    const before = await working.read();
    const written = other(seen);
    assert.equal((await working.write([written])).ok, true);
    const replace = [...seen.files].map(([path, held]) => ({ ...file(path, '', held.revision), bytes: 'build' }));
    const result = await working.write(replace, { saved: true });
    assert.deepEqual({ ok: result.ok, path: result.ok ? null : result.path }, { ok: false, path: written.path });
    const after = await working.read();
    assert.equal(after.files.get(written.path).content, 'B');
    assert.ok(after.revision > before.revision);
  }
});

test('a whole write names the state it leaves and marks it saved', async () => {
  const working = await openWorkingState('2'.repeat(40), events);
  await working.write([file('a.json', 'A', 0), file('b.json', 'B', 0)]);
  const seen = await working.read();
  const at = (path) => seen.files.get(path).revision;
  const result = await working.write(
    [{ ...file('a.json', '', at('a.json')), bytes: 'build' }, file('b.json', 'C', at('b.json'))],
    {
      saved: true,
    },
  );
  assert.equal(result.ok, true);
  const after = await working.read();
  assert.deepEqual([...after.files.keys()], ['b.json']);
  assert.deepEqual(after.saved, { 'b.json': 'C' });
});
