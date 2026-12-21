import assert from 'node:assert/strict';
import test from 'node:test';
import { contentDigest } from '../../src/core/content-digest.ts';
import { createDeliveryHolds } from '../../tools/browser-shared/delivery-holds.ts';
import { createGameRunner } from '../../tools/browser-shared/game-run.ts';

const encoded = (value) => new TextEncoder().encode(JSON.stringify(value));
const course = encoded({ course: 'a' });
const files = Object.freeze([{ kind: 'course', id: 'a', bytes: course }]);

/**
 * A workbench page and the game tab it opens, both in this process: each window's `postMessage` reaches the listeners
 * as a message from the other, as the browser delivers it.
 */
function installPages() {
  const listeners = [];
  const message =
    (source) =>
    (data, origin, ports = []) =>
      queueMicrotask(() => listeners.forEach((listener) => listener({ data, source, origin, ports })));
  const workbench = { closed: false };
  const game = { closed: false };
  workbench.postMessage = message(game);
  game.postMessage = message(workbench);
  globalThis.window = globalThis;
  globalThis.window.opener = workbench;
  globalThis.location = new URL('https://example.test/build/x/index.html?dev=1&workbench=x');
  globalThis.addEventListener = (type, listener) => type === 'message' && listeners.push(listener);
  globalThis.removeEventListener = (type, listener) => listeners.splice(listeners.indexOf(listener) >>> 0, 1);
  globalThis.open = () => game;
  return { workbench, game };
}

// The compile worker's side, holding and serving as the worker does; `latest` is its latest compile.
function workerHolds(latest) {
  const deliver = createDeliveryHolds(contentDigest);
  const requests = [];
  const ports = [];
  return {
    requests,
    // The channels the game was served on, which a test closes so the process can end.
    close: () => ports.forEach((port) => port.close()),
    hold: (step) => {
      const game = requests.length + 1;
      deliver({ type: 'hold', game, generation: step }, latest);
      requests.push(step);
      return {
        serve: (port) => {
          ports.push(port);
          deliver({ type: 'serve', game, port }, latest);
        },
        release: () => {
          requests.push(`release ${step}`);
          deliver({ type: 'release', game }, latest);
        },
      };
    },
  };
}

test('a run reads only the files it asks for from the compile it opened on, and the hold ends when its tab closes', async (t) => {
  const { game } = installPages();
  const worker = workerHolds({ generation: 7, files });
  const run = createGameRunner('x', worker.hold);
  assert.equal(run(new URLSearchParams({ course: 'a' }), { step: 7, seconds: 0, runs: [], products: [] }), true);

  const { browserContent } = await import('../../src/shell/browser-content.ts');
  const content = await browserContent();
  assert.deepEqual(
    content.manifest.files.map((file) => file.path),
    ['courses/a.course.json'],
  );
  const read = await content.bytes('course', 'a');
  assert.deepEqual(read, course);
  assert.notEqual(read.buffer, course.buffer, 'each answer is a copy of that file alone');

  game.closed = true;
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(worker.requests, [7, 'release 7']);
  worker.close();
  t.after(() => delete globalThis.window);
});

test('a game holds nothing when the worker compiled again before it opened, and after its release', async () => {
  const deliver = createDeliveryHolds(contentDigest);
  const latest = { generation: 8, files };
  const ask = async (game, path) => {
    const { port1, port2 } = new MessageChannel();
    deliver({ type: 'serve', game, port: port1 }, latest);
    const answer = new Promise((resolve) => (port2.onmessage = ({ data }) => resolve(data)));
    port2.postMessage({ id: 1, path });
    const data = await answer;
    port1.close();
    port2.close();
    return data;
  };
  deliver({ type: 'hold', game: 1, generation: 7 }, latest);
  assert.match((await ask(1, 'manifest.json')).message, /run it again/);
  deliver({ type: 'hold', game: 2, generation: 8 }, latest);
  assert.ok((await ask(2, 'manifest.json')).bytes);
  assert.match((await ask(2, 'courses/b.course.json')).message, /Not in the workbench build/);
  deliver({ type: 'release', game: 2 }, latest);
  assert.match((await ask(2, 'manifest.json')).message, /run it again/);
});
