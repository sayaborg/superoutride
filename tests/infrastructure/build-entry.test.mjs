import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUrl } from '../../build-entry.js';

const PUBLISHED = 'a'.repeat(40),
  OLD = 'b'.repeat(40);

// A page at `href` whose site answers `version.txt` by `version` and serves the builds in `served`; what it shows.
function page(href, version, served = [PUBLISHED]) {
  const shown = [];
  const element = (tag) => ({
    tag,
    children: [],
    setAttribute() {},
    addEventListener() {},
    append(...children) {
      this.children.push(...children);
    },
  });
  globalThis.location = new URL(href);
  globalThis.document = { createElement: element, body: { prepend: (child) => shown.push(child) } };
  globalThis.fetch = async (url, options) => {
    const address = String(url);
    if (address.startsWith('./version.txt')) return version();
    const build = /\/build\/([0-9a-f]{40})\//.exec(address)?.[1];
    assert.equal(options.method, 'HEAD');
    return { ok: served.includes(build), status: served.includes(build) ? 200 : 404 };
  };
  return shown;
}
const answer =
  (status, text = '') =>
  () => ({ ok: status === 200, status, text: async () => text });
// The address a shown message links to, the published build, if any.
const linkOf = ([message]) => message.children.find((child) => child.tag === 'a')?.href ?? null;

test('local development, without version.txt, opens dist', async () => {
  const shown = page('http://localhost:8000/', answer(404));
  assert.equal((await buildUrl('shell/main-course.js')).href, 'http://localhost:8000/dist/shell/main-course.js');
  assert.deepEqual(shown, []);
});

test("a published site opens its version's build, or the asked one while it is served", async () => {
  page('https://example.test/game/?course=tsukuba', answer(200, `${PUBLISHED}\n`), [PUBLISHED, OLD]);
  assert.equal(
    (await buildUrl('shell/main-course.js')).href,
    `https://example.test/game/build/${PUBLISHED}/shell/main-course.js`,
  );
  assert.equal(
    (await buildUrl('shell/main-course.js', OLD)).href,
    `https://example.test/game/build/${OLD}/shell/main-course.js`,
  );
});

test('a published page that cannot reach its build never opens dist, and says why with a way back', async () => {
  for (const version of [
    () => {
      throw new TypeError('Failed to fetch');
    },
    answer(503),
    answer(200, '<!doctype html>'),
  ]) {
    const shown = page('https://example.test/game/', version);
    assert.equal(await buildUrl('shell/main-course.js'), null);
    assert.equal(shown.length, 1);
    assert.equal(linkOf(shown), null);
  }
  const shown = page(`https://example.test/game/?dev=1&workbench=${OLD}`, answer(200, PUBLISHED));
  assert.equal(await buildUrl('shell/main-course.js', OLD), null);
  assert.equal(linkOf(shown), 'https://example.test/game/?dev=1');
});
