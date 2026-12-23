import assert from 'node:assert/strict';
import test from 'node:test';

import { TEXT_FIELDS } from '../../src/image/text-fields.js';
import { TEXT_FONTS } from '../../src/image/text-tiles.js';
import { STEPS_PER_SECOND } from '../../src/race/fixed-step.js';
import { writeHud } from '../../src/shell/run-hud.js';

/** A text layer that records each line written and each tile put, by row and column. */
function recordingText() {
  const lines = [],
    tiles = [];
  return {
    lines,
    tiles,
    write: (column, row, line, palette, font = 'normal') => lines.push({ column, row, line, palette, font }),
    put: (column, row, tile, palette) => tiles.push({ column, row, tile, palette }),
  };
}

const tires = { load: 1, slidingFraction: 0 };
/** The HUD facts of a running LINEAR race at 10 s, `race` overriding its race facts. */
function facts(race = {}) {
  return {
    race: {
      events: [],
      simulationSeconds: 10,
      slowDown: 0,
      stage: 1,
      nextParting: null,
      lap: 1,
      lapCount: null,
      courseType: 'LINEAR',
      standing: { rank: 1, count: 1 },
      nextRankLimit: null,
      opponent: null,
      approachGap: null,
      outcome: { status: 'RUNNING', cause: null, endSeconds: null },
      clock: { elapsedSeconds: 10, deadlineSeconds: null, lastExtension: null },
      countdown: { signalLamps: 0 },
      player: { id: 'player', tally: { lapStartSeconds: 0, lastLapSeconds: null, bestLapSeconds: null } },
      ...race,
    },
    player: {
      speed: 30,
      form: 'car',
      frontSteerAngle: 0,
      tires: { front: tires, rear: tires },
      control: { steering: 0, throttle: 1, brake: 0, handbrake: false, frontBrakeApplied: 1, rearBrakeApplied: 1 },
      powertrain: { gear: 3, shiftSeconds: null, effectiveOpening: 1, engineRpm: 5000, fuelCut: false },
    },
    camera: { heldAtLimit: 0 },
    run: {
      courseName: 'COURSE',
      rules: 'FREE PLAY',
      redlineRpm: 7000,
      steeringPicture: {
        name: 'wheel',
        first: 0,
        palette: 0,
        frames: 32,
        step: Math.PI / 16,
        upright: 0,
        turn: 'full',
      },
      gearNames: null,
      slowDown: false,
    },
    recordMs: null,
    split: null,
    message: null,
  };
}
const shown = (race) => {
  const text = recordingText();
  writeHud(facts(race), text, false);
  return text.lines;
};
const lineAt = (lines, column, row) => lines.find((l) => l.column === column && l.row === row)?.line ?? null;

test('POS shows the standing and, under its value, the signed distance to the opponent (K, 2026-12-07)', () => {
  const cases = [
    [{ rank: 1, count: 2 }, { id: 'r', rank: 2, gap: -200.4 }, '1/2', '-200M'],
    [{ rank: 3, count: 5 }, { id: 'r', rank: 2, gap: 39.6 }, '3/5', '+40M'],
    [{ rank: 2, count: 2 }, { id: 'r', rank: 1, gap: 0.3 }, '2/2', '0M'],
  ];
  for (const [standing, opponent, value, gap] of cases) {
    const lines = shown({ standing, opponent });
    assert.equal(lineAt(lines, 21, 1), 'POS');
    assert.equal(lineAt(lines, 25, 1), value);
    // Under the value, from its left: STAGE leaves no room beside it.
    assert.equal(lineAt(lines, 25, 3), gap);
  }
  // No line of the old RIVAL distance.
  assert.ok(
    shown({ standing: { rank: 1, count: 2 }, opponent: { id: 'r', rank: 2, gap: 5 } }).every(
      (l) => !/RIVAL/.test(l.line),
    ),
  );
});

test('alone, no POS and no distance; before a CHASE rival appears, its distance alone', () => {
  const alone = shown();
  assert.equal(lineAt(alone, 21, 1), null);
  assert.equal(lineAt(alone, 25, 3), null);
  const chase = shown({ approachGap: -480.2, outcome: { status: 'READY', cause: null, endSeconds: null } });
  assert.equal(lineAt(chase, 21, 1), null);
  assert.equal(lineAt(chase, 25, 3), '-480M');
});

test("a rival's message stands on two centred rows: its speaker in capitals with a colon over its line as written", () => {
  const text = recordingText();
  writeHud({ ...facts(), message: { speaker: 'Lotus Turbo Esprit', text: "Hi! I'm Tony." } }, text, false);
  const speaker = text.lines.find((l) => l.line === 'LOTUS TURBO ESPRIT:');
  const line = text.lines.find((l) => l.line === "Hi! I'm Tony.");
  assert.deepEqual([speaker.row, line.row], [10, 11]);
  assert.equal(speaker.column, Math.floor((40 - speaker.line.length) / 2));
  assert.equal(line.column, Math.floor((40 - line.line.length) / 2));
  // No other line shares its rows while the race runs.
  assert.ok(text.lines.every((l) => l === speaker || l === line || (l.row !== 10 && l.row !== 11)));
  // A menu over the frame leaves it out.
  const under = recordingText();
  writeHud({ ...facts(), message: { speaker: 'A', text: 'B' } }, under, true);
  assert.ok(under.lines.every((l) => l.line !== 'A:' && l.line !== 'B'));
});

test('the gear shows red while the handbrake opens the clutch', () => {
  const gearPalettes = (handbrake) => {
    const puts = [];
    const text = { write() {}, put: (column, row, tile, palette) => puts.push({ column, row, palette }) };
    const f = facts();
    writeHud({ ...f, player: { ...f.player, control: { ...f.player.control, handbrake } } }, text, false);
    return new Set(puts.filter((p) => p.column === 37 && p.row === 26).map((p) => p.palette));
  };
  const pulled = gearPalettes(true),
    free = gearPalettes(false);
  assert.equal(pulled.size, 1);
  assert.notDeepEqual(pulled, free);
});

test('before GO a TIME ATTACK record shows its time alone, centred on row 12 (K, 2026-12-21)', () => {
  const text = recordingText();
  writeHud(
    { ...facts({ outcome: { status: 'READY', cause: null, endSeconds: null } }), recordMs: 83_456 },
    text,
    false,
  );
  const record = text.lines.find((l) => l.row === 12);
  assert.equal(record.line, `RECORD 1'23"456`);
  assert.equal(record.column, Math.floor((40 - record.line.length) / 2));
});

// Each cell of the grid that a frame writes: its line, or the tile put there.
function cells({ lines, tiles }) {
  const taken = new Map();
  const take = (column, row, what) => {
    assert.ok(column >= 0 && column < 40 && row >= 0 && row < 30, what);
    assert.ok(!taken.has(`${column},${row}`), `${what} over ${taken.get(`${column},${row}`)}`);
    taken.set(`${column},${row}`, what);
  };
  for (const { column, row, line, font } of lines)
    for (let r = row; r < row + TEXT_FONTS[font].rows; r++)
      for (let c = column; c < column + line.length; c++) take(c, r, line);
  for (const { column, row, tile } of tiles) take(column, row, `tile ${tile}`);
  return taken;
}

test('the longest texts and numbers a run has stand on the HUD whole, none over another', () => {
  const elapsedSeconds = 3599.999;
  const race = {
    stage: 10 ** TEXT_FIELDS.stageDigits - 1,
    standing: { rank: 16, count: 16 },
    nextRankLimit: 16,
    nextParting: 'left',
  };
  const message = { speaker: 'W'.repeat(TEXT_FIELDS.speaker), text: 'W'.repeat(TEXT_FIELDS.message) };
  for (const remaining of [9999, 10_000, 10_001]) {
    const text = recordingText();
    const clock = { elapsedSeconds, deadlineSeconds: elapsedSeconds + remaining, lastExtension: null };
    writeHud({ ...facts({ ...race, clock }), message, camera: { heldAtLimit: 1 } }, text, false);
    cells(text);
    for (const line of ['9999', '999', `${message.speaker}:`]) assert.ok(text.lines.some((l) => l.line === line));
  }
});

test('TIME counts down at each whole second left, and turns red below ten', () => {
  const time = (deadlineMs, steps) => {
    const clock = { elapsedSeconds: steps / STEPS_PER_SECOND, deadlineSeconds: deadlineMs / 1000, lastExtension: null };
    return shown({ clock }).find((l) => l.row === 1 && l.column + l.line.length === 9);
  };
  assert.deepEqual(
    [203, 204, 205].map((steps) => time(4400, steps).line),
    ['2', '1', '1'],
  );
  const [above, at, below] = [203, 204, 205].map((steps) => time(13_400, steps));
  assert.deepEqual([above.line, at.line, below.line], ['11', '10', '10']);
  assert.equal(above.palette, at.palette);
  assert.notEqual(at.palette, below.palette);
});
