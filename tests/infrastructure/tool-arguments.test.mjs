import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  namedOption,
  numberListOption,
  numberOption,
  options,
  outsideContent,
  valueOptions,
} from '../../tools/node/authoring-io.ts';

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

test("no tool's output lies in content/, however it is named", async () => {
  assert.equal(await outsideContent('/tmp/out.json'), '/tmp/out.json');
  for (const file of ['content/originals/x.json', 'content/originals', 'content/sprites/../images/b.png'])
    await assert.rejects(outsideContent(file), refused('/arguments/--out', /lies in content/), file);
});

test("the field runs' seed is one a run takes, refused before any course is run", () => {
  const { status, stdout } = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'tools/race/field-runs.ts', '--seed', String(2 ** 32)],
    { encoding: 'utf8' },
  );
  assert.equal(status, 1);
  assert.equal(JSON.parse(stdout).diagnostics[0].path, '/arguments/--seed');
});
