import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { DEFAULT_AUDIO_SETTINGS } from '../../src/audio/audio-settings.js';
import { Exhaust } from '../../src/audio/exhaust.js';

const RATE = 48000,
  BLOCK = 128;

test('an ended source computes nothing from the time it is silent, and the next one sounds anew', async (t) => {
  const content = await readDeliveredContent();
  const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  // The worklet's scope: its rate, its clock and the processor it registers.
  let Processor;
  globalThis.sampleRate = RATE;
  globalThis.currentTime = 0;
  globalThis.AudioWorkletProcessor = class {
    port = { postMessage() {} };
  };
  globalThis.registerProcessor = (_name, type) => (Processor = type);
  t.after(() => {
    for (const name of ['sampleRate', 'currentTime', 'AudioWorkletProcessor', 'registerProcessor'])
      delete globalThis[name];
  });
  await import('../../src/audio/exhaust-processor.js');
  const render = t.mock.method(Exhaust.prototype, 'render');
  const processor = new Processor();
  const send = (data) => processor.port.onmessage({ data });
  const parameters = Object.fromEntries(
    Object.entries({ rpm: 5000, load: 1, fuelCut: 0, blip: 0 }).map(([name, value]) => [name, [value]]),
  );
  // Render until `until`: how many blocks the kernel computed, and the loudest sample put out.
  const run = (until) => {
    const before = render.mock.callCount();
    let loudest = 0;
    for (; globalThis.currentTime < until; globalThis.currentTime += BLOCK / RATE) {
      const output = new Float32Array(BLOCK).fill(1);
      assert.equal(processor.process([], [[output]], parameters), true);
      for (const sample of output) loudest = Math.max(loudest, Math.abs(sample));
    }
    return { computed: render.mock.callCount() - before, loudest };
  };
  const configuration = {
    sound: vehicles[0].sound,
    observationSeconds: DEFAULT_AUDIO_SETTINGS.control.observationSeconds,
    gain: 1,
  };
  send(configuration);
  assert.ok(run(0.1).loudest > 0);
  // It sounds on through its fade, and is gone once that is silent.
  send({ endAt: 0.15 });
  assert.ok(run(0.15).computed > 0);
  assert.deepEqual(run(0.3), { computed: 0, loudest: 0 });
  // The end of the one before does not end the next.
  send(configuration);
  assert.ok(run(0.4).computed > 0);
});
