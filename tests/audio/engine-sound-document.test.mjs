import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileEngineSoundDocument, engineSoundDocument } from '../../src/audio/engine-sound-document.js';

const text = readFileSync(new URL('../../content/vehicles/GOLF_GTI_16V/sound.json', import.meta.url), 'utf8');

test("reading an engine sound leaves its document alone, and what is written of it keeps the document's notes", () => {
  const written = JSON.parse(text);
  const { value: sound } = compileEngineSoundDocument(written, 'golf', 'sound.json');
  written.metadata.note = 'edited after it was read';
  const saved = engineSoundDocument(written, { ...sound, exhaust: { ...sound.exhaust, diameter: 0.05 } });
  const expected = JSON.parse(text);
  expected.exhaust.diameter = 0.05;
  expected.metadata.note = 'edited after it was read';
  assert.deepEqual(saved, expected);
  assert.deepEqual(Object.keys(saved), Object.keys(expected));
});
