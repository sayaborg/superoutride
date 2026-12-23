import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { startedGame } from '../../tools/build/started-game.ts';

const [published, before] = ['a', 'b'].map((digit) => digit.repeat(40));

/** A page of build `sha` whose performance HUD a run on `course` has filled. */
const page = (sha, course) => `<!doctype html><script type="module" src="./build/${sha}/shell/main-course.js"></script>
  <output aria-label="Course performance">${course} · 60 fps</output>`;

test('a started game is the published build on the course asked, whatever other copies of its page say', async () => {
  let run;
  // The page a run's URL opens is cached apart from index.html, which is the published one throughout.
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    response.setHeader('content-type', pathname.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8');
    response.end(pathname.endsWith('.js') ? '' : searchParams.has('course') ? run : page(published, 'first'));
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  try {
    const start = () => startedGame(new URL(`http://127.0.0.1:${server.address().port}/`), published, 'first');
    run = page(published, 'first');
    assert.equal(await start(), 'first · 60 fps');
    run = page(before, 'first');
    await assert.rejects(start, /runs another build/);
    run = page(published, 'second');
    await assert.rejects(start, /Expected a run on first/);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
