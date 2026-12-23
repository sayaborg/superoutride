import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const page = (name) => readFile(new URL(`../../${name}`, import.meta.url), 'utf8');

test('each page at the root names its build in the one form publishing replaces', async () => {
  for (const name of ['index.html', 'course-viewer.html'])
    assert.match(await page(name), /"\.\/dist\/[\w/-]+\.(?:js|html)"/, name);
});

test('what a page offers before its build is read needs no file but the page', async () => {
  // No script of a page's own imports: a module that cannot be read would take its page's words with it.
  for (const name of ['index.html', 'course-viewer.html']) assert.doesNotMatch(await page(name), /\bimport\b/, name);
  assert.match(await page('index.html'), /<button type="button" onclick="location\.reload\(\)">Retry<\/button>/);
  assert.match(await page('course-viewer.html'), /<a href="\.\/dist\/[^"]+">/);
});
