import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeElement, installFakePage } from './fake-page.mjs';

installFakePage();
globalThis.location = { href: 'https://example.test/build/tools/workbench/workbench.html' };
// Workers the module starts, each answering as the test says.
const workers = [];
globalThis.Worker = class extends FakeElement {
  constructor(url) {
    super('worker');
    this.url = String(url);
    this.requests = [];
    workers.push(this);
  }
  postMessage(request) {
    this.requests.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  answer(data) {
    this.dispatch('message', { data });
  }
};
const { measureModule } = await import('../../tools/workbench/measure-module.ts');

function mounted() {
  const listeners = new Set();
  let state = { status: 'running', last: null };
  const context = {
    root: 'https://example.test/build/authored/',
    changes: () => new Map(),
    preview: () => new Map(),
    compile: () => state,
    subscribe: (listener) => listeners.add(listener),
    addPreview() {},
  };
  const element = new FakeElement('section');
  measureModule.mount(element, context);
  const find = (match) => element.find(match);
  return {
    compiled(next) {
      state = next;
      listeners.forEach((listener) => listener());
    },
    button: (text) => find((e) => e.tag === 'button' && e.textContent === text),
    list: () => find((e) => e.tag === 'ul').children,
    summary: () => element.children[2].textContent,
    progress: () => find((e) => e.attributes.class === 'measure-progress').textContent,
  };
}
const unmeasured = () => ({ status: 'failed', diagnostics: [], last: null, unmeasured: { step: 1 } });
const plan = { type: 'plan', jobs: [], racingLines: ['oldcourse'], extra: [] };

test('a measurement whose worker fails ends, its buttons usable again (R05)', () => {
  const page = mounted();
  page.button('Measure stale').dispatch('click');
  assert.equal(page.button('Measure stale').disabled, true);
  workers.at(-1).dispatch('error', { message: '404' });
  assert.equal(page.button('Measure stale').disabled, false);
  assert.equal(page.button('Cancel').disabled, true);
  assert.match(page.progress(), /failed.*404/);
});

test("an older compile's plan arriving late is not shown beside the newer compile (R09)", () => {
  const page = mounted();
  page.compiled(unmeasured());
  const asked = workers.at(-1);
  page.compiled({ status: 'ok', last: { step: 2 }, measurements: 'saved' });
  asked.answer(plan);
  assert.deepEqual(page.list(), []);
  assert.equal(page.summary(), 'Measurements are current.');
  // The plan of the compile shown is.
  const stale = unmeasured();
  page.compiled(stale);
  workers.at(-1).answer(plan);
  assert.equal(page.list().length, 1);
  assert.equal(page.summary(), '1 stale:');
});
