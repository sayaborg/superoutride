import assert from 'node:assert/strict';
import test from 'node:test';
import { depthPinhole } from '../../tools/road-data/cisco-heat/cisco-heat-camera.ts';

/** A road CPU's program with its rows' depths at the addresses CISCO HEAT's first has: a pinhole's, rounded. */
function program(rows, behind, count = 92) {
  const road = new Uint8Array(0x4000);
  const put = (at, words) => words.forEach((w, i) => ((road[at + 2 * i] = w >> 8), (road[at + 2 * i + 1] = w & 0xff)));
  put(0x2a66, [0x47f9, 0, 0x3232]); // lea.l $3232, a3
  put(0x2a72, [0x7e00 | (count - 1)]); // moveq #count - 1, d7
  put(
    0x3232,
    Array.from({ length: count }, (_, k) => Math.round((behind * k) / (rows - k))),
  );
  return road;
}

test("its rows' depths are read as the pinhole they are drawn from", () => {
  const road = program(92.7, 374.5);
  const { rows, behind } = depthPinhole(road);
  assert.ok(Math.abs(rows - 92.7) < 0.01 && Math.abs(behind - 374.5) < 0.1);
});

test("depths that are no pinhole's, or a program that differs, are refused", () => {
  const road = program(92.7, 374.5);
  road[0x3232 + 2 * 40 + 1] += 5;
  assert.throws(() => depthPinhole(road), /pinhole/);
  const other = program(92.7, 374.5);
  other[0x2a66] = 0x41;
  assert.throws(() => depthPinhole(other), /lea/);
});
