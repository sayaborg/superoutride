import assert from 'node:assert/strict';
import test from 'node:test';
import { createEngineVoice } from '../../src/audio/engine-voice.js';
import { createVehicleAudioObservation } from '../../src/audio/vehicle-audio-observation.js';

/** An AudioParam whose value follows the set, target and linear events scheduled on it. */
function param(clock, initial = 0) {
  const events = [{ kind: 'set', at: 0, value: initial }];
  const add = (event) => void events.push(event);
  return {
    get value() {
      let value = initial;
      events.forEach((event, i) => {
        if (event.kind !== 'linear' && event.at > clock.now) return;
        const until = Math.min(clock.now, events[i + 1]?.at ?? Infinity);
        if (event.kind === 'set') value = event.value;
        else if (event.kind === 'target')
          value = event.value + (value - event.value) * Math.exp(-(until - event.at) / event.tau);
        else {
          const from = events[i - 1].at;
          value += (event.value - value) * Math.min(1, (clock.now - from) / (event.at - from));
        }
      });
      return value;
    },
    set value(value) {
      add({ kind: 'set', at: clock.now, value });
    },
    setValueAtTime: (value, at) => add({ kind: 'set', at, value }),
    setTargetAtTime: (value, at, tau) => add({ kind: 'target', at, value, tau }),
    linearRampToValueAtTime: (value, at) => add({ kind: 'linear', at, value }),
    cancelScheduledValues: (at) => {
      for (let i = events.length - 1; i > 0; i--) if (events[i].at >= at) events.splice(i, 1);
    },
  };
}

test('a voice given to another vehicle sounds nothing left of the one before, whether they share a sound or not', () => {
  const [one, other] = [{}, {}];
  for (const next of [one, other]) {
    const clock = { now: 1 };
    const posted = [];
    const parameters = new Map(['rpm', 'load', 'fuelCut', 'blip'].map((name) => [name, param(clock)]));
    globalThis.AudioWorkletNode = class {
      parameters = parameters;
      port = { postMessage: (message) => posted.push(message) };
      connect() {}
    };
    const output = { gain: param(clock), connect() {} };
    const context = {
      get currentTime() {
        return clock.now;
      },
      createGain: () => output,
    };
    const voice = createEngineVoice(context, {});
    const observation = (sequence, afterfire) => ({
      ...createVehicleAudioObservation(),
      rpm: 5000,
      shift: { sequence, direction: 'DOWN', fromRpm: 4000, toRpm: 6000 },
      afterfire,
    });
    voice.update(observation(1, 0), one, 1);
    clock.now += 0.1;
    voice.update(observation(2, 1), one, 1);
    clock.now += 0.01;
    assert.ok(parameters.get('blip').value > 0.9);
    assert.equal(posted.filter((message) => message === 'afterfire').length, 1);
    // The slot goes to a vehicle that has shifted and afterfired unheard, its throttle closed.
    posted.length = 0;
    voice.silence();
    for (let step = 0; step < 6; step++) {
      clock.now += 0.02;
      voice.update(observation(7, 5), next, 1);
      assert.equal(Math.max(parameters.get('load').value, parameters.get('blip').value), 0);
    }
    // It starts one kernel of its own, and is heard.
    assert.deepEqual(
      posted.filter((message) => 'sound' in message).map((message) => message.sound === next),
      [true],
    );
    assert.ok(output.gain.value > 0.5);
  }
  delete globalThis.AudioWorkletNode;
});
