import assert from 'node:assert/strict';
import test from 'node:test';
import { buildUrl } from '../../build-entry.js';

const PUBLISHED = 'a'.repeat(40);

// A page at `href` whose site answers `version.txt` by `version` and a build's HEAD by `head`; what it shows.
function page(href, version, head = (build) => ({ ok: build === PUBLISHED, status: build === PUBLISHED ? 200 : 404 })) {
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
    assert.equal(options.method, 'HEAD');
    return head(/\/build\/([0-9a-f]{40})\//.exec(address)?.[1]);
  };
  return shown;
}
const answer =
  (status, text = '') =>
  () => ({ ok: status === 200, status, text: async () => text });
const refused = () => {
  throw new TypeError('Failed to fetch');
};
// A version answer whose text breaks off while it is read.
const cutOff = () => ({ ok: true, status: 200, text: async () => refused() });

test('local development, without version.txt, opens dist', async () => {
  const shown = page('http://localhost:8000/', answer(404));
  assert.equal((await buildUrl('shell/main-course.js')).href, 'http://localhost:8000/dist/shell/main-course.js');
  assert.deepEqual(shown, []);
});

test("a published site opens its version's build", async () => {
  page('https://example.test/game/?course=tsukuba', answer(200, `${PUBLISHED}\n`));
  assert.equal(
    (await buildUrl('shell/main-course.js')).href,
    `https://example.test/game/build/${PUBLISHED}/shell/main-course.js`,
  );
});

// Each way reading the site can fail answers null and shows one message with a retry, never opening dist.
for (const [name, version, head] of [
  ['no answer', refused],
  ['a failed answer', answer(503)],
  ['a version that is no commit', answer(200, '<!doctype html>')],
  ['a version whose text breaks off', cutOff],
  ['a build whose HEAD gets no answer', answer(200, PUBLISHED), refused],
  ['a published build not served', answer(200, PUBLISHED), () => ({ ok: false, status: 404 })],
])
  test(`a published page shows why it cannot open: ${name}`, async () => {
    const shown = page('https://example.test/game/', version, head);
    assert.equal(await buildUrl('shell/main-course.js'), null);
    assert.equal(shown.length, 1);
  });
