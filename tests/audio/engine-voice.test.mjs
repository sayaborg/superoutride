import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_AUDIO_SETTINGS } from '../../src/audio/audio-settings.js';
import { createEngineVoice } from '../../src/audio/engine-voice.js';
import { createVehicleAudioObservation } from '../../src/audio/vehicle-audio-observation.js';
import { audioContext } from './web-audio.mjs';

test('a voice given to another vehicle sounds nothing left of the one before, whether they share a sound or not', (t) => {
  const [one, other] = [{}, {}];
  for (const next of [one, other]) {
    const clock = { now: 1 };
    const { context, worklets } = audioContext(t, clock);
    const voice = createEngineVoice(context, {}, DEFAULT_AUDIO_SETTINGS.control);
    const [{ posted, parameters, output }] = worklets;
    const observation = (sequence, afterfire) => ({
      ...createVehicleAudioObservation(),
      rpm: 5000,
      shift: { sequence, direction: 'DOWN', fromRpm: 4000, toRpm: 6000 },
      afterfire,
    });
    voice.update('one', observation(1, 0), one, 1);
    clock.now += 0.1;
    voice.update('one', observation(2, 1), one, 1);
    clock.now += 0.01;
    assert.ok(parameters.get('blip').value > 0.9);
    assert.equal(posted.filter((message) => message === 'afterfire').length, 1);
    // The slot goes to a vehicle that has shifted and afterfired unheard, its throttle closed.
    posted.length = 0;
    for (let step = 0; step < 6; step++) {
      voice.update('next', observation(7, 5), next, 1);
      assert.equal(Math.max(parameters.get('load').value, parameters.get('blip').value), 0);
      clock.now += 0.02;
    }
    // It starts one kernel of its own, and is heard.
    assert.deepEqual(
      posted.filter((message) => 'sound' in message).map((message) => message.sound === next),
      [true],
    );
    assert.ok(output.gain.value > 0.5);
  }
});
