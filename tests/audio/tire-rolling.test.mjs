import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_AUDIO_SETTINGS } from '../../src/audio/audio-settings.js';
import { TireRollingSynthesis } from '../../src/audio/tire-rolling-model.js';

const surface = (level) => ({
  rolling: { low: level, high: level, textureLengthMeters: 1, textureDepth: 0 },
  friction: { roughness: 0, susceptibility: 0 },
});
const [LOUD, SILENT, UNUSED] = [surface(1), surface(0), surface(0.5)];

/** The samples of a tire in the air, then on SILENT, then on LOUD, with its materials in the order of `catalog`. */
function drive(catalog) {
  const rolling = new TireRollingSynthesis(48000, catalog, 123, DEFAULT_AUDIO_SETTINGS.rolling);
  const contact = (load) => ({
    longitudinalVelocity: 10,
    lateralVelocity: 0,
    wheelAngularSpeed: 20,
    wheelSpeed: 10,
    load,
    longitudinalPower: 0,
    lateralPower: 0,
  });
  return [
    [0, 0],
    [1000, catalog.indexOf(SILENT)],
    [1000, catalog.indexOf(LOUD)],
  ].map(([load, index]) => {
    rolling.update(contact(load), index);
    return Array.from({ length: 2400 }, () => rolling.sample());
  });
}

test('a tire sounds the materials it touches, wherever the catalog lists them and whatever else it lists', () => {
  const [air, silent, loud] = drive([LOUD, SILENT]);
  assert.ok([...air, ...silent].every((sample) => sample === 0));
  assert.ok(loud.some((sample) => Math.abs(sample) > 1e-4));
  for (const catalog of [
    [SILENT, LOUD],
    [UNUSED, SILENT, LOUD],
  ])
    assert.deepEqual(drive(catalog), [air, silent, loud]);
});
