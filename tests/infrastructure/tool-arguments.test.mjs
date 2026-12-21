import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PNG } from 'pngjs';
import {
  namedOption,
  number,
  numberListOption,
  numberOption,
  options,
  outsideOriginals,
  valueOptions,
} from '../../tools/course/authoring-io.ts';

const run = promisify(execFile);
/** The diagnostic a tool's input error carries. */
const refused = (path, message) => (error) =>
  error.diagnostics?.[0]?.path === path && (message === undefined || message.test(error.diagnostics[0].message));

test('every tool reads its options one way: an option not taken, one given twice and a value missing are refused', () => {
  const kinds = { '--out': 'value', '--check': 'flag' };
  assert.deepEqual(
    [...options(['--check', '--out', 'x'], kinds)],
    [
      ['--check', 'yes'],
      ['--out', 'x'],
    ],
  );
  assert.throws(() => options(['--in', 'x'], kinds), refused('/arguments/0', /not an option/));
  assert.throws(() => options(['--check', '--check'], kinds), refused('/arguments/1', /given twice/));
  assert.throws(() => options(['--out'], kinds), refused('/arguments/1', /takes a value/));
  assert.throws(() => options(['--out', '--check'], kinds), refused('/arguments/1', /takes a value/));
  assert.deepEqual(valueOptions(['--a', '--b']), { '--a': 'value', '--b': 'value' });
});

test("a tool's number is decimal, finite and in its range, or refused naming the option", () => {
  const opts = (value) => new Map([['--n', value]]);
  assert.equal(numberOption(opts('1e3'), '--n'), 1000);
  assert.equal(numberOption(opts('-0.5'), '--n'), -0.5);
  assert.equal(numberOption(new Map(), '--n', {}, 7), 7);
  for (const text of ['NaN', 'Infinity', '-Infinity', 'x', '', ' ', ' 1', '0x10', '1,5', '1e999'])
    assert.throws(() => numberOption(opts(text), '--n'), refused('/arguments/--n'), text);
  assert.throws(() => numberOption(opts('-1'), '--n', { min: 0 }), refused('/arguments/--n', /at least 0, not -1/));
  assert.throws(() => numberOption(opts('2.5'), '--n', { whole: true }), refused('/arguments/--n', /whole/));
  assert.throws(() => numberOption(new Map(), '--n'), refused('/arguments/--n', /required/));
  assert.deepEqual(numberListOption(opts('0.5,1'), '--n', { min: 0, max: 1 }), [0.5, 1]);
  assert.equal(numberListOption(new Map(), '--n'), null);
  assert.throws(() => numberListOption(opts('0.5,NaN'), '--n'), refused('/arguments/--n'));
  // A request's numbers are read by the same range.
  assert.equal(number(3, '/x', { min: 0, max: 3, whole: true }), 3);
  for (const value of [Number.NaN, Infinity, -1, '1', null])
    assert.throws(() => number(value, '/x', { min: 0 }), refused('/x'), String(value));
});

test('an option naming what a command checks names at least one of it, or is refused naming what it could', () => {
  const tables = [1, 2, 3];
  assert.deepEqual(namedOption(new Map(), '--table', tables, String), tables);
  assert.deepEqual(namedOption(new Map([['--table', '2']]), '--table', tables, String), [2]);
  // A name that is none of them, and one that is no number at all, check nothing: refused, not passed on nothing.
  for (const name of ['4', 'xxx', ''])
    assert.throws(
      () => namedOption(new Map([['--table', name]]), '--table', tables, String),
      refused('/arguments/--table', /names nothing; it names one of 1, 2, 3/),
      name,
    );
});

test("no tool's output lies in the originals' place, however it is named", async () => {
  assert.equal(await outsideOriginals('/tmp/out.json'), '/tmp/out.json');
  for (const file of ['content/originals/x.json', 'content/originals', 'content/sprites/../originals/a/b.png'])
    await assert.rejects(outsideOriginals(file), refused('/arguments/--out', /originals' place/), file);
});

/** A measurement request over two blank frames in `directory`, with `templates` as the HUD's digit templates. */
async function measurementRequest(directory, templates) {
  const png = new PNG({ width: 32, height: 32 });
  await writeFile(path.join(directory, 'frame.png'), PNG.sync.write(png));
  const palette = { palette: [[0, 0, 0]], tolerance: 0 };
  const request = {
    format: 'superoutride.frame-measurement',
    version: 1,
    id: 'test',
    source: {},
    calibration: {
      camera: { focalLengthPixels: 100, heightMeters: 1, centerXPixels: 16, horizonReferencePixels: 10 },
      horizon: { ...palette, top: 0, bottom: 10, columns: [16] },
      road: { ...palette, left: 0, right: 31, maxGapPixels: 0, minWidthPixels: 2, rows: [20, 24, 28] },
      hud: {
        ...palette,
        digitWidth: 2,
        digitHeight: 1,
        spacing: 0,
        count: 1,
        x: 0,
        y: 0,
        maxMismatchFraction: 0.1,
        templates,
      },
    },
    frames: [
      { path: 'frame.png', timeSeconds: 0 },
      { path: 'frame.png', timeSeconds: 1 },
    ],
    environmentLabel: 'test',
  };
  const file = path.join(directory, 'request.json');
  await writeFile(file, JSON.stringify(request));
  return file;
}

/** The frame measurement tool's printed diagnostics for `request` written to `out`. */
async function measure(request, out) {
  const result = await run(process.execPath, [
    '--import',
    'tsx',
    'tools/course/measure.ts',
    request,
    '--out',
    out,
  ]).catch((error) => error);
  return JSON.parse(result.stdout);
}

test('the frame measurement refuses ten digits under one key and an output among the originals, writing nothing', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'measure-'));
  try {
    const out = path.join(directory, 'observations.json');
    const one = await measure(await measurementRequest(directory, { '0123456789': ['10'] }), out);
    assert.equal(one.ok, false);
    assert.equal(one.diagnostics[0].path, '/hud/templates');
    const digits = Object.fromEntries([...'0123456789'].map((digit) => [digit, ['10']]));
    const originals = await measure(await measurementRequest(directory, digits), 'content/originals/observations.json');
    assert.equal(originals.ok, false);
    assert.equal(originals.diagnostics[0].path, '/arguments/--out');
    assert.deepEqual((await readdir(directory)).sort(), ['frame.png', 'request.json']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
