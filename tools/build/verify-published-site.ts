import { fetchContentBytes, loadContentManifest } from '../../src/content/content-delivery.js';
import { loadCourseIndex } from '../../src/content/course-index.js';
import assert from 'node:assert/strict';
import { startedGame } from './started-game.js';

const [site, sha] = process.argv.slice(2);
if (!site || !sha || !/^[0-9a-f]{40}$/.test(sha))
  throw new Error('Usage: verify-published-site.ts <Pages URL> <commit>');
const root = new URL(site.endsWith('/') ? site : `${site}/`);
assert.ok(['http:', 'https:'].includes(root.protocol), 'Expected an HTTP site');
/** How long all the files an attempt reads of the site have to arrive. */
const READING_MILLISECONDS = 30000;

let failure: unknown;
for (let attempt = 1; attempt <= 10; attempt++) {
  try {
    // The attempt's one deadline ends whatever it still reads, so nothing of it runs on into the next.
    const signal = AbortSignal.timeout(READING_MILLISECONDS);
    const read = (url: URL) => fetchContentBytes(url, { cache: 'no-store', signal });
    // The course viewer's page opens this build and no other; the game's is asked of the page that runs.
    const viewer = new TextDecoder().decode(await read(new URL(`course-viewer.html?verify=${sha}`, root)));
    assert.ok(viewer.includes(`"./build/${sha}/`), 'course-viewer.html does not open this build yet');
    assert.ok(!viewer.includes('./dist/'), 'course-viewer.html opens dist');
    const content = await loadContentManifest(new URL(`build/${sha}/delivery/`, root), read);
    const courses = await loadCourseIndex(content);
    const status = await startedGame(root, sha, courses[0]!.id);
    console.log(JSON.stringify({ publishedCommit: sha, started: true, status }));
    failure = null;
    break;
  } catch (error) {
    failure = error;
    console.error(`Published startup attempt ${attempt}: ${error instanceof Error ? error.message : String(error)}`);
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
if (failure) throw failure;
