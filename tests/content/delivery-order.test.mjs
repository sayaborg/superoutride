import assert from 'node:assert/strict';
import test from 'node:test';

import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { contentDigest } from '../../src/core/content-digest.js';
import { loadContentManifest } from '../../src/content/content-delivery.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';

const settled = () => new Promise((resolve) => setImmediate(resolve));

test('documents fail by the first of them that fails, as soon as it is known', async () => {
  const bytes = new TextEncoder().encode('{}'),
    sha256 = await contentDigest(bytes);
  const files = ['a', 'b', 'c'].map((id) => ({ kind: 'audio', id, path: `${id}.json`, sha256, size: 2 }));
  const manifest = new TextEncoder().encode(
    JSON.stringify({ format: 'superoutride.content-manifest', version: 2, files }),
  );
  // A reading of the three files, each answered as the test says.
  const reading = async () => {
    const answers = {};
    const content = await loadContentManifest(new URL('https://example.test/'), (url) => {
      if (url.pathname === '/manifest.json') return Promise.resolve(manifest);
      const id = url.pathname.slice(1, 2);
      return new Promise((resolve, reject) => {
        answers[id] = { give: () => resolve(bytes), refuse: () => reject(new Error(id)) };
      });
    });
    const documents = content.documents('audio');
    documents.catch(() => {});
    return { ...answers, documents };
  };
  // The first is refused: known at once, whatever the others do.
  const first = await reading();
  first.a.refuse();
  await assert.rejects(first.documents, /^Error: a$/);
  // The last is refused first, but one before it may yet fail.
  const last = await reading();
  last.c.refuse();
  last.a.give();
  last.b.give();
  await assert.rejects(last.documents, /^Error: c$/);
  const both = await reading();
  both.b.refuse();
  await settled();
  both.a.refuse();
  await assert.rejects(both.documents, /^Error: a$/);
});

test('a course that fails to read is heard of no more, and one that reads is heard whole', async () => {
  const content = await readDeliveredContent();
  const materials = await loadSurfaceMaterials(content);
  const read = [];
  await loadDeliveredCourse(content, 'tsukuba', materials, (...counts) => read.push(counts));
  assert.equal(read.at(-1)[0], read[0][1]);
  let failImage;
  const late = [];
  const failing = {
    ...content,
    bytes: (kind, id) => {
      if (kind !== 'image') return content.bytes(kind, id);
      if (!failImage) return new Promise((_, reject) => (failImage = () => reject(new Error(id))));
      return new Promise((resolve) => late.push(() => resolve(content.bytes(kind, id))));
    },
  };
  const heard = [];
  const loading = loadDeliveredCourse(failing, 'tsukuba', materials, (...counts) => heard.push(counts));
  loading.catch(() => {});
  while (!failImage) await settled();
  failImage();
  await assert.rejects(loading);
  assert.ok(late.length > 0);
  for (const arrive of late) arrive();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(heard.length, 1);
});
