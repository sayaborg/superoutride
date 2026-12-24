import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { audioContext } from '../audio/web-audio.mjs';

// The page: a document with only the sound toggle, and an audio device that never finishes loading.
class Element extends EventTarget {
  setAttribute() {}
}
const toggle = new Element();
globalThis.document = {
  getElementById: (id) => (id === 'sound-toggle' ? toggle : null),
  createElement: () => new Element(),
};
globalThis.window = new EventTarget();
let contexts = 0;
globalThis.AudioContext = class {
  sampleRate = 48_000;
  state = 'suspended';
  audioWorklet = { addModule: () => new Promise(() => {}) };
  constructor() {
    contexts++;
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend = () => Promise.resolve();
  close = () => Promise.resolve();
};
globalThis.AudioWorkletNode = class {};

const { createAudioLifecycle } = await import('../../src/shell/audio-lifecycle.js');
const { DEFAULT_AUDIO_SETTINGS } = await import('../../src/audio/audio-settings.js');
const { openPlayerRecord } = await import('../../src/shell/player-record.js');

const page = (settings) =>
  createAudioLifecycle(
    [],
    { materialIds: [], surfaces: { surfaces: {} }, engines: {}, engineLoudness: null },
    settings,
    openPlayerRecord(null),
    async () => new Uint8Array(),
  );

test('SOUND START creates the one audio on TITLE, and an ordinary gesture there creates none', () => {
  const audio = page({ unified: {}, rolling: {}, mix: {}, control: {}, rival: {}, impact: {} });
  toggle.dispatchEvent(new Event('click'));
  assert.equal(contexts, 0, 'the page does not show yet');
  audio.setRoute('menu', false);
  window.dispatchEvent(new Event('keydown'));
  assert.equal(contexts, 0);
  toggle.dispatchEvent(new Event('click'));
  assert.equal(contexts, 1);
  assert.notEqual(toggle.textContent, 'SOUND START');
  window.dispatchEvent(new Event('keydown'));
  audio.enable();
  assert.equal(contexts, 1);
  window.dispatchEvent(new Event('pagehide'));
});

test('a scene that finishes loading after its page went is disposed', async (t) => {
  const { context, worklets } = audioContext(t, { now: 1 });
  const disconnected = t.mock.method(globalThis.AudioWorkletNode.prototype, 'disconnect');
  const loading = Promise.withResolvers();
  const close = t.mock.fn(async () => {});
  Object.assign(context, { sampleRate: 48_000, resume: async () => {}, close });
  context.audioWorklet.addModule = () => loading.promise;
  t.mock.property(globalThis, 'AudioContext', function () {
    return context;
  });
  const audio = page(DEFAULT_AUDIO_SETTINGS);
  audio.setRoute('menu', false);
  audio.enable();
  assert.equal(audio.timing.context(), context);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(audio.timing.context(), null);
  assert.equal(close.mock.callCount(), 1);
  loading.resolve();
  await setImmediate();
  assert.ok(worklets.length > 0);
  for (const node of worklets) assert.ok(disconnected.mock.calls.some((call) => call.this === node));
});
