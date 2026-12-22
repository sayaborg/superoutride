import assert from 'node:assert/strict';
import test from 'node:test';
import { contentDigest } from '../../src/core/content-digest.js';
import { verifyPublishedFiles } from '../../tools/build/published-files.ts';

const root = new URL('https://example.test/game/');
const staged = new Map(
  ['index.html', 'build/x/tools/course-viewer/map-worker.js', 'build/x/tools/shared/chunk-1.js'].map((path) => [
    path,
    new TextEncoder().encode(path),
  ]),
);
const list = (
  await Promise.all([...staged].map(async ([path, bytes]) => `${await contentDigest(bytes)}  ./${path}\n`))
).join('');
const serve = (files) => async (url) => {
  assert.equal(url.search, '?verify=x');
  const bytes = files.get(url.pathname.slice(root.pathname.length));
  return new Response(bytes ?? 'absent', { status: bytes ? 200 : 404 });
};
const verify = (files) => verifyPublishedFiles(root, list, 'verify=x', serve(files));

// The check holds no list of its own: whichever one file a site lacks, or serves another's bytes for, it is named.
test('a site is refused for any one staged file it does not serve as staged', async () => {
  assert.equal(await verify(staged), staged.size);
  for (const path of staged.keys()) {
    const without = new Map(staged);
    without.delete(path);
    await assert.rejects(verify(without), new RegExp(`${path} \\(404\\)`));
    await assert.rejects(verify(new Map(staged).set(path, new Uint8Array(1))), new RegExp(`${path} \\(other bytes\\)`));
  }
  await assert.rejects(verifyPublishedFiles(root, '', '', serve(staged)), /no files/);
});
