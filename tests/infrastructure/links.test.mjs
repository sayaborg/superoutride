import assert from 'node:assert/strict';
import test from 'node:test';
import { brokenLinks } from '../../tools/docs/links.ts';

/** The broken links' targets of one document `docs/a.md` among a small repository. */
function broken(text, others = {}) {
  const documents = new Map([['docs/a.md', text], ...Object.entries(others)]);
  const entries = new Map([
    ['docs', 'directory'],
    ['docs/a.md', 'file'],
    ['docs/b.md', 'file'],
    ['docs/f(1).md', 'file'],
    ['docs/s p.md', 'file'],
    ['docs/p.png', 'file'],
    ['README.md', 'file'],
    ...Object.keys(others).map((file) => [file, 'file']),
  ]);
  return brokenLinks(
    documents,
    (file) => entries.get(file) ?? null,
    () => '',
  ).map((line) => line.split(': ')[1]);
}

const B = { 'docs/b.md': '# Title\n\nSetext title\n============\n\n## `code` & *em* [link](a.md)\n\n## Title\n' };

test('each shape of a link is read: valid and broken alike', () => {
  const pairs = [
    ['[x](b.md)', '[x](c.md)'],
    ['[x](f(1).md)', '[x](f(2).md)'],
    ['[x](<s p.md>)', '[x](<s q.md>)'],
    ['[x](b.md?plain=1)', '[x](c.md?plain=1)'],
    ['[x](b.md "a title")', '[x](c.md "a title")'],
    ['![x](p.png)', '![x](q.png)'],
    ['[x]: b.md', '[x]: c.md'],
    ['| a |\n| - |\n| [x](b.md) |', '| a |\n| - |\n| [x](c.md) |'],
    ['> [x](b.md)', '> [x](c.md)'],
    ['- [x](b.md)', '- [x](c.md)'],
    ['[x](/README.md)', '[x](/READ.md)'],
    ['[x](../docs/)', '[x](../doc/)'],
  ];
  for (const [valid, invalid] of pairs) {
    assert.deepEqual(broken(valid, B), [], valid);
    assert.equal(broken(invalid, B).length, 1, invalid);
  }
});

test('a fragment names a heading by GitHub anchor, setext and repeated headings included', () => {
  const pairs = [
    ['[x](b.md#title)', '[x](b.md#titles)'],
    ['[x](b.md#setext-title)', '[x](b.md#setext-title-1)'],
    ['[x](b.md#code--em-link)', '[x](b.md#code-em-link)'],
    ['[x](b.md#title-1)', '[x](b.md#title-2)'],
    ['[x](#own)\n\n# Own', '[x](#own)\n\n# Other'],
  ];
  for (const [valid, invalid] of pairs) {
    assert.deepEqual(broken(valid, B), [], valid);
    assert.equal(broken(invalid, B).length, 1, invalid);
  }
});

test('code, schemes and paths outside the repository', () => {
  assert.deepEqual(broken('`[x](c.md)`\n\n```\n[x](c.md)\n```\n\n    [x](c.md)\n', B), []);
  assert.deepEqual(broken('[x](https://example.com/c.md) [y](mailto:k@example.com)', B), []);
  assert.deepEqual(broken('[x](../../c.md)', B), ['../../c.md']);
});

test('a broken link is reported at its own line', () => {
  const [line] = brokenLinks(
    new Map([['docs/a.md', '# A\n\ntext\nmore [x](c.md) and\n\n> quoted\n> [y](d.md)\n']]),
    (file) => (file === 'docs/a.md' ? 'file' : null),
    () => '',
  );
  assert.equal(line, 'docs/a.md:4: c.md: no such file');
});
