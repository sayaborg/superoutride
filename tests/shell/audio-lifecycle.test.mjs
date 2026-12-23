import assert from 'node:assert/strict';
import test from 'node:test';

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
const { openPlayerRecord } = await import('../../src/shell/player-record.js');

test('SOUND START creates the one audio on TITLE, and an ordinary gesture there creates none', () => {
  const audio = createAudioLifecycle(
    [],
    { materialIds: [], surfaces: { surfaces: {} }, engines: {}, engineLoudness: null },
    { unified: {}, rolling: {}, mix: {}, control: {}, rival: {}, impact: {} },
    openPlayerRecord(null),
    async () => new Uint8Array(),
  );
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
});
