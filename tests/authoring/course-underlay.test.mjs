import assert from 'node:assert/strict';
import test from 'node:test';
import { installFakePage } from './fake-page.mjs';

installFakePage();
const { createUnderlayControls } = await import('../../tools/course-editor/course-underlay-controls.ts');

const bytes = (text) => new TextEncoder().encode(text);
// The controls' work (reading, decoding, digests) runs on its own time: wait until `done` holds, or fail after 5 s.
const until = async (done) => {
  for (const start = Date.now(); !done();) {
    if (Date.now() - start > 5000) throw new Error('waited too long');
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
};
const UNDERLAYS = 'course-underlays/c.json';
const underlays = (x) =>
  bytes(
    JSON.stringify({
      format: 'superoutride.course-underlays',
      version: 1,
      sections: { s1: { image: 'a.png', sha256: '0'.repeat(64), scale: 1, x, z: 0, rotation: 0 } },
    }),
  );

// Each image decodes when the test says: its bitmap is its file's text.
const decoding = new Map();
globalThis.createImageBitmap = async (blob) => {
  const text = await blob.text();
  return new Promise((resolve, reject) => decoding.set(text, { resolve, reject }));
};
const bitmap = (text) => ({
  text,
  closed: false,
  close() {
    this.closed = true;
  },
});

function controls(file = { bytes: underlays(7), revision: 1 }) {
  const shown = [],
    saved = [];
  const host = {
    file,
    store: () => ({
      read: async (path) => (path === UNDERLAYS && host.file.bytes ? host.file.bytes : Promise.reject(new Error(path))),
      list: async (directory) => (directory === 'course-underlays' && host.file.bytes ? ['c.json'] : []),
    }),
    revision: (path) => (path === UNDERLAYS ? host.file.revision : 0),
    course: () => 'c',
    section: () => 's1',
    centre: () => ({ x: 0, z: 0 }),
    show: (underlay) => shown.push(underlay),
    save: async (path, value, readAt) => {
      saved.push({ path, value, readAt });
      return null;
    },
  };
  const made = createUnderlayControls(host);
  const fileInput = made.element.find((e) => e.tag === 'input' && e.attributes.type === 'file');
  const choose = (name, text) => {
    fileInput.files = [{ name, arrayBuffer: async () => bytes(text).buffer }];
    fileInput.dispatch('change');
  };
  const save = made.element.find((e) => e.tag === 'button' && e.textContent === 'Save alignment');
  const status = made.element.find((e) => e.tag === 'p');
  return { host, shown, saved, choose, save, status, last: () => shown.at(-1) };
}

test('only the latest image chosen is laid, with its placement; an earlier one finishing later is let go (L07)', async () => {
  const page = controls();
  page.choose('a.png', 'A');
  page.choose('b.png', 'B');
  await until(() => decoding.has('A') && decoding.has('B'));
  const b = bitmap('B'),
    a = bitmap('A');
  decoding.get('B').resolve(b);
  await until(() => page.last()?.image === b);
  decoding.get('A').resolve(a);
  await until(() => a.closed);
  assert.equal(page.last().image, b);
  page.save.dispatch('click');
  await until(() => page.saved.length === 1);
  assert.equal(page.saved[0].value.sections.s1.image, 'b.png');

  // An image that does not decode leaves the one laid.
  page.choose('c.png', 'C');
  await until(() => decoding.has('C'));
  decoding.get('C').reject(new Error('not an image'));
  await until(() => /could not be opened/.test(page.status.textContent));
  assert.equal(page.last().image, b);
});

test('a save edits the saved alignments as read when the image was laid (L07)', async () => {
  const page = controls();
  page.choose('a.png', 'A2');
  await until(() => decoding.has('A2'));
  decoding.get('A2').resolve(bitmap('A2'));
  await until(() => page.last()?.alignment);
  assert.equal(page.last().alignment.x, 7);
  // Another page writes the course's alignments meanwhile: the save carries the revision laid from, which refuses it.
  page.host.file = { bytes: underlays(31), revision: 2 };
  page.save.dispatch('click');
  await until(() => page.saved.length === 1);
  assert.deepEqual({ readAt: page.saved[0].readAt, x: page.saved[0].value.sections.s1.x }, { readAt: 1, x: 7 });
});
