import assert from 'node:assert/strict';
import test from 'node:test';
import { createAudioScene } from '../../src/audio/audio-scene.js';
import { DEFAULT_AUDIO_SETTINGS } from '../../src/audio/audio-settings.js';
import { createVehicleAudioObservation } from '../../src/audio/vehicle-audio-observation.js';
import { audioContext } from './web-audio.mjs';

const FRAME = 1 / 60;
const settings = DEFAULT_AUDIO_SETTINGS;
const surface = (level) => ({
  rolling: { low: level, high: level, textureLengthMeters: 1, textureDepth: 0 },
  friction: { roughness: level, susceptibility: level },
});

async function scene(t) {
  const clock = { now: 1 };
  const { context, worklets } = audioContext(t, clock);
  const built = await createAudioScene(context, ['ROAD'], settings, [surface(1)]);
  const [, rival, tires] = worklets;
  const sound = {};
  const at = (id, z) => ({ ...createVehicleAudioObservation(), id, vehicleId: id, x: 0, y: 0, z, yaw: 0 });
  // Draw frames for `seconds` with the rivals `rivalsAt` puts there, and say how long the rival's engine was heard.
  const run = (seconds, rivalsAt) => {
    let heard = 0;
    for (const end = clock.now + seconds; clock.now < end; clock.now += FRAME) {
      if (rival.output.gain.value > 0.1) heard += FRAME;
      built.update(at('PLAYER', 0), rivalsAt(clock.now), () => ({ sound, lufs: null }));
    }
    return heard;
  };
  return { built, tires, at, run };
}

test('two vehicles changing places as the nearest are heard, and one out of hearing is not', async (t) => {
  const { at, run } = await scene(t);
  const swapping = (now) => {
    const near = Math.floor(now / 0.05) % 2 === 0;
    return [at('A', near ? 3 : 3.01), at('B', near ? 3.01 : 3)];
  };
  assert.ok(run(1, swapping) > 0.5);
  assert.ok(run(0.5, () => [at('A', 3)]) > 0.4);
  run(0.1, () => [at('A', 500)]);
  assert.equal(
    run(0.5, () => [at('A', 500)]),
    0,
  );
});

test('the tires are replaced once by a value they read, and not by an equal one or by another control', async (t) => {
  const { built, tires, run } = await scene(t);
  const configurations = () => tires.posted.filter((message) => 'surfaces' in message).length;
  run(0.2, () => []);
  assert.equal(configurations(), 1);
  const level = tires.output.gain.value;
  built.configure({ ...settings, control: { ...settings.control, musicFadeSeconds: 5 } }, [surface(1)]);
  run(0.005, () => []);
  assert.ok(tires.output.gain.value >= level);
  run(0.2, () => []);
  assert.equal(configurations(), 1);
  // A change taken back before it is silent replaces nothing; one that stays replaces them once.
  built.configure(settings, [surface(0.5)]);
  run(0.005, () => []);
  built.configure(settings, [surface(1)]);
  run(0.2, () => []);
  assert.equal(configurations(), 1);
  assert.ok(tires.output.gain.value > 0.9);
  built.configure(settings, [surface(0.5)]);
  run(0.2, () => []);
  assert.equal(configurations(), 2);
  assert.ok(tires.output.gain.value > 0.9);
});
