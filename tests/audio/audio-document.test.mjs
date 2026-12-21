import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { compileAudioDocument } from '../../src/audio/audio-document.js';

const delivered = JSON.parse(await readFile(new URL('../../content/audio/default.json', import.meta.url), 'utf8'));
// The diagnostic of the delivered document with `section`'s `values` changed.
const refused = (section, values) => {
  const result = compileAudioDocument(
    { ...delivered, [section]: { ...delivered[section], ...values } },
    'audio/default.json',
    '',
  );
  assert.equal(result.ok, false);
  return result.diagnostics.map(({ code, path }) => ({ code, path }));
};

test('a value the audio settings refuse is named at the field its rule reads', () => {
  assert.equal(compileAudioDocument(delivered, 'audio/default.json', '').ok, true);
  assert.deepEqual(refused('mix', { engineDriveLufs: 1 }), [{ code: 'invalid_value', path: '/mix/engineDriveLufs' }]);
  assert.deepEqual(refused('rolling', { lowOrder: 2.5 }), [{ code: 'invalid_value', path: '/rolling/lowOrder' }]);
  assert.deepEqual(refused('unified', { lowFrequencyHz: 275, resonanceDampingPerSecond: 4000 }), [
    { code: 'invalid_value', path: '/unified/resonanceDampingPerSecond' },
  ]);
});
