import assert from 'node:assert/strict';
import test from 'node:test';
import { contentDigest } from '../../src/core/content-digest.js';
import { createCountedReading, loadContentManifest } from '../../src/content/content-delivery.js';
import { UNSLICED } from '../../src/core/work-slices.js';

test('a file planned twice is one file: all of it read is the whole, and the reading may finish', async () => {
  const bytes = new TextEncoder().encode('{}');
  const file = { kind: 'audio', id: 'default', path: 'audio.json', sha256: await contentDigest(bytes), size: 2 };
  const manifest = { format: 'superoutride.content-manifest', version: 2, files: [file] };
  const content = await loadContentManifest(new URL('https://example.test/'), async (url) =>
    url.pathname === '/manifest.json' ? new TextEncoder().encode(JSON.stringify(manifest)) : bytes,
  );
  const entry = content.files.audio.get('default'),
    heard = [];
  const reading = createCountedReading(content, [entry, entry], UNSLICED, (...counts) => heard.push(counts));
  await reading.read((delivery) => delivery.json('audio', 'default'));
  assert.deepEqual(heard, [[2, 2]]);
  reading.finish();
});
