import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { openBuild } from '../../build-entry.js';

test('a page whose build does not open says so once, with a retry that asks for the page anew', async (t) => {
  const shown = [];
  let reloads = 0;
  const element = () => ({
    children: [],
    setAttribute() {},
    addEventListener(type, listener) {
      if (type === 'click') this.click = listener;
    },
    append(...children) {
      this.children.push(...children);
    },
  });
  globalThis.document = { createElement: element, body: { prepend: (child) => shown.push(child) } };
  globalThis.location = { reload: () => reloads++ };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.location;
  });
  t.mock.method(console, 'error', () => {});
  await openBuild(async () => {});
  assert.equal(shown.length, 0);
  await openBuild(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
  assert.equal(shown.length, 1);
  shown[0].children.find((child) => child.click).click();
  assert.equal(reloads, 1);
});

test('each page at the root names its build in the one form publishing replaces', async () => {
  for (const page of ['index.html', 'course-viewer.html']) {
    const text = await readFile(new URL(`../../${page}`, import.meta.url), 'utf8');
    assert.match(text, /'\.\/dist\/[\w/-]+\.(?:js|html)'/, page);
  }
});
