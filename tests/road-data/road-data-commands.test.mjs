import assert from 'node:assert/strict';
import test from 'node:test';
import { namedOption, numberOption, parse } from '../../tools/road-data/road-data-commands.ts';

const KINDS = { '--table': 'value', '--kmh': 'value' };

test('an option naming what a command checks names at least one, or is refused', () => {
  const tables = [2, 7, 32];
  // Not given: every one.
  assert.deepEqual(namedOption(parse([], KINDS), '--table', tables, String), tables);
  assert.deepEqual(namedOption(parse(['--table', '32'], KINDS), '--table', tables, String), [32]);
  // A name that is none of them, and one that is no number at all, check nothing: refused, not passed on nothing.
  for (const name of ['99999', 'xxx', ''])
    assert.throws(
      () => namedOption(parse(['--table', name], KINDS), '--table', tables, String),
      (error) => /names nothing/.test(error.diagnostics[0].message),
    );
});

test('a number is admitted only in its domain', () => {
  const speed = (text) => numberOption(parse(['--kmh', text], KINDS), '--kmh', { whole: true, least: 1 }, 293);
  assert.equal(numberOption(parse([], KINDS), '--kmh', { whole: true, least: 1 }, 293), 293);
  assert.equal(speed('15'), 15);
  for (const text of ['0', '-3', '1.5', 'NaN', 'Infinity', 'x', ' '])
    assert.throws(
      () => speed(text),
      (error) => error.diagnostics[0].path === '/arguments/--kmh',
    );
});
