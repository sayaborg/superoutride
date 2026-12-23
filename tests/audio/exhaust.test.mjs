import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { Exhaust } from '../../src/audio/exhaust.js';
import { compileEngineSound, EXHAUST_LIMITS } from '../../src/audio/engine-sound.js';
import { ENGINE_FACT_LIMITS } from '../../src/vehicle/physics/automatic-powertrain.js';
import { DefinitionDomainError } from '../../src/core/admission.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const vehicle = (id) => vehicles.find(({ compiledVehicle }) => compiledVehicle.id === id);
const rate = 48000;

/**
 * The settled eleven sounds' values, taken from the kernel once its valve and mouth kept their energy (2026-12-24): at
 * 90 % of the redline, burning, the kernel's own sound over its second and third seconds, rendered 480 samples at a
 * time: fully open, its level and its peak over its level, and fully closed, its level (dB).
 */
const SETTLED = {
  FERRARI_F40_1988: [-74.75, 9.47, -71.5],
  PORSCHE_959_1987: [-68.82, 8.48, -82.33],
  RX_7_TURBO_II_1987: [-69.24, 8.25, -71.47],
  PORSCHE_928_S4_1987: [-73.55, 8.18, -81.44],
  XR600R_1985: [-68.84, 8.96, -74.22],
  TESTAROSSA: [-78.3, 7.54, -87.35],
  NSR500_1984: [-65.71, 8.76, -71.09],
  TURBO_ESPRIT_1984: [-74.14, 8.18, -69.21],
  COUNTACH_5000_QV_1985: [-68.77, 9.19, -71.45],
  '911_TURBO_3_3_1986': [-75.72, 7.73, -80.79],
  FERRARI_GTO_1984: [-71, 7.06, -65.11],
};

/**
 * The eleven settled sounds as the auditor wrote them (2026-11-23 and 11-25): the diameter (mm), then each tube as
 * `from>to length`, `v` a valve and `m` a mouth, its length in centimetres.
 */
const valves = (to, lengths) => lengths.map((length) => `v>${to.shift()} ${length}`);
const READ = {
  FERRARI_F40_1988: [
    40,
    ...valves([0, 1, 0, 1, 0, 1, 0, 1], [70, 70, 46, 46, 36, 36, 58, 58]),
    '0>2 56',
    '1>2 66',
    '2>m 74',
  ],
  PORSCHE_959_1987: [
    43,
    ...valves([0, 3, 0, 1, 2, 1], [22, 10, 10, 22, 10, 10]),
    '0>2 12',
    '2>4 58',
    '1>3 12',
    '3>4 68',
    '4>m 96',
  ],
  RX_7_TURBO_II_1987: [55, 'v>0 14', 'v>0 32', '0>m 326'],
  PORSCHE_928_S4_1987: [
    48,
    ...valves([0, 0, 1, 0, 1, 1, 0, 1], [20, 16, 16, 20, 20, 20, 16, 16]),
    '0>2 262',
    '1>2 292',
    '2>m 84',
  ],
  XR600R_1985: [42, 'v>m 130'],
  TESTAROSSA: [
    40,
    ...valves([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3], Array(12).fill(20)),
    '0>4 86',
    '2>4 74',
    '1>5 86',
    '3>5 74',
    '4>m 164',
    '5>m 164',
  ],
  NSR500_1984: [38, 'v>m 118', 'v>m 122', 'v>m 118', 'v>m 122'],
  TURBO_ESPRIT_1984: [43, ...valves([0, 1, 0, 1], [44, 26, 16, 36]), '0>2 34', '1>2 34', '2>m 214'],
  COUNTACH_5000_QV_1985: [
    43,
    ...valves([0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3], [40, 40, 46, 46, 34, 34, 32, 32, 36, 36, 36, 36]),
    '0>4 78',
    '1>4 50',
    '4>m 110',
    '2>5 78',
    '3>5 50',
    '5>m 110',
  ],
  '911_TURBO_3_3_1986': [
    43,
    ...valves([0, 3, 0, 1, 2, 1], [22, 10, 10, 22, 10, 10]),
    '0>2 12',
    '2>4 72',
    '1>3 12',
    '3>4 130',
    '4>m 144',
  ],
  FERRARI_GTO_1984: [
    40,
    ...valves([0, 2, 1, 3, 1, 3, 0, 2], [42, 42, 26, 26, 16, 16, 34, 34]),
    '0>4 22',
    '1>4 22',
    '2>5 22',
    '3>5 22',
    '4>6 48',
    '5>6 48',
    '6>m 72',
  ],
};

/** `seconds` of a sound at a steady `rpm` and `opening`, `quantum` samples a call; `afterfire` asks one a call. */
function steady(sound, seconds, rpm, opening, { quantum = 480, afterfire = false, burns = true } = {}) {
  const kernel = new Exhaust(sound, rate, 0.025);
  const out = new Float64Array(Math.round(seconds * rate));
  const speeds = new Float64Array(quantum).fill(rpm);
  const openings = new Float64Array(quantum).fill(opening);
  for (let n = 0; n < out.length; n += quantum) {
    if (afterfire) kernel.afterfire();
    kernel.render(out, n, Math.min(quantum, out.length - n), speeds, openings, burns);
  }
  return out;
}

const decibels = (value) => 20 * Math.log10(value);
function level(sound) {
  let energy = 0,
    peak = 0;
  for (const x of sound) {
    energy += x * x;
    peak = Math.max(peak, Math.abs(x));
  }
  const rms = Math.sqrt(energy / sound.length);
  return { rms: decibels(rms), crest: decibels(peak / rms) };
}

test("the exhaust kernel's sound of the settled eleven keeps its values within 0.1 dB", () => {
  for (const [id, [openRms, openCrest, closedRms]] of Object.entries(SETTLED)) {
    const { sound, compiledVehicle } = vehicle(id);
    const rpm = 0.9 * compiledVehicle.powertrain.redlineRpm;
    const open = level(steady(sound, 3, rpm, 1).subarray(rate));
    const closed = level(steady(sound, 3, rpm, 0).subarray(rate));
    assert.ok(Math.abs(open.rms - openRms) <= 0.1, `${id} open: ${open.rms} dB against ${openRms}`);
    assert.ok(Math.abs(open.crest - openCrest) <= 0.1, `${id} open: crest ${open.crest} dB against ${openCrest}`);
    assert.ok(Math.abs(closed.rms - closedRms) <= 0.1, `${id} closed: ${closed.rms} dB against ${closedRms}`);
  }
});

test('the settled eleven are written as tubes of one diameter, as the auditor wrote them', () => {
  for (const [id, [diameter, ...tubes]] of Object.entries(READ)) {
    const { exhaust } = vehicle(id).sound;
    assert.equal(Math.round(exhaust.diameter * 1000), diameter, id);
    const end = (junction, valveOrMouth) => (junction === null ? valveOrMouth : junction);
    assert.deepEqual(
      exhaust.tubes.map(({ from, to, length }) => `${end(from, 'v')}>${end(to, 'm')} ${Math.round(length * 100)}`),
      tubes,
      id,
    );
  }
});

test('every delivered sound meets three or more tubes at each junction', () => {
  for (const { sound, compiledVehicle } of vehicles) {
    const met = new Map();
    for (const { from, to } of sound.exhaust.tubes)
      for (const end of [from, to]) if (end !== null) met.set(end, (met.get(end) ?? 0) + 1);
    for (const [junction, count] of met) assert.ok(count >= 3, `${compiledVehicle.id}: junction ${junction}`);
  }
});

/** A two-cylinder sound, each valve's tube to junction 0, which a tube leaves for a mouth: every rule kept. */
const KEPT = Object.freeze({
  cycleRevolutions: 2,
  firingPhases: [0, 0.5],
  exhaust: {
    valve: { diameter: 0.04, open: 0.35 },
    diameter: 0.04,
    tubes: [
      { from: null, to: 0, length: 0.3 },
      { from: null, to: 0, length: 0.3 },
      { from: 0, to: null, length: 1 },
    ],
  },
});
const withTubes = (tubes, diameter = KEPT.exhaust.diameter) => ({
  ...KEPT,
  exhaust: { ...KEPT.exhaust, diameter, tubes },
});
const refused = (definition, path) =>
  assert.throws(
    () => compileEngineSound(definition),
    (error) => error instanceof DefinitionDomainError && error.path === path,
    path,
  );

test('an engine sound keeps every rule of its tubes, and each broken rule is refused where it is read', () => {
  const [one, two, out] = KEPT.exhaust.tubes;
  assert.doesNotThrow(() => compileEngineSound(KEPT));
  // 1. One diameter, and each tube's length, positive and within the limits.
  refused(withTubes(KEPT.exhaust.tubes, 0), 'exhaust/diameter');
  refused(withTubes(KEPT.exhaust.tubes, 0.0009), 'exhaust/diameter');
  refused(withTubes(KEPT.exhaust.tubes, 0.6), 'exhaust/diameter');
  refused(withTubes([one, two, { ...out, length: 0 }]), 'exhaust/tubes/2/length');
  refused(withTubes([one, two, { ...out, length: 8.5 }]), 'exhaust/tubes/2/length');
  assert.equal(compileEngineSound(withTubes([one, two, { ...out, length: 4.84 }])).exhaust.tubes[2].length, 4.84);
  // 2. The first tubes are the cylinders', from their valves, and no other is.
  refused(withTubes([one]), 'exhaust/tubes');
  refused(withTubes([{ ...one, from: 0 }, two, out]), 'exhaust/tubes/0/from');
  refused(withTubes([one, two, { ...out, from: null }]), 'exhaust/tubes/2/from');
  // 3. Junctions numbered from 0, none missing.
  refused(
    withTubes([
      { ...one, to: 1 },
      { ...two, to: 1 },
      { ...out, from: 1 },
    ]),
    'exhaust/tubes',
  );
  // 4. Three or more tubes meet at a junction: two meeting alone are one tube.
  refused(withTubes([{ ...one, to: 0 }, { ...two, to: null }, out]), 'exhaust/tubes');
  // 5. A mouth, which every junction reaches.
  refused(withTubes([one, two, { from: 0, to: 0, length: 1 }]), 'exhaust/tubes');
  refused(
    withTubes([one, two, out, { from: 1, to: 1, length: 0.2 }, { from: 1, to: 1, length: 0.3 }]),
    'exhaust/tubes',
  );
});

test('the exhaust kernel starts silent and renders finite sound, open, closed and with the fuel cut', () => {
  for (const { sound, compiledVehicle } of vehicles) {
    const id = compiledVehicle.id;
    const { idleRpm, redlineRpm } = compiledVehicle.powertrain;
    const rpm = (idleRpm + redlineRpm) / 2;
    for (const [opening, burns] of [
      [1, true],
      [0, true],
      [0, false],
    ]) {
      const sounded = steady(sound, 0.25, rpm, opening, { quantum: 128, burns });
      const at = `${id} at ${opening} ${burns ? 'burning' : 'cut'}`;
      assert.equal(sounded[0], 0, `${at} does not start silent`);
      assert.ok(
        sounded.every((x) => Number.isFinite(x)),
        `${at} is not finite`,
      );
      assert.ok(
        sounded.some((x) => x !== 0),
        `${at} is silent`,
      );
    }
  }
});

test('at the limits of everything admitted, the exhaust kernel renders finite sound', () => {
  const { least, most } = EXHAUST_LIMITS.diameterMeters;
  // Two exhausts, two cylinders' and the 911 Turbo's six, each at the narrowest, its own and the widest diameter, with
  // valves far smaller and far larger than its tubes.
  const turbo = vehicle('911_TURBO_3_3_1986').sound;
  const exhausts = [KEPT, turbo].flatMap(({ cycleRevolutions, firingPhases, exhaust }) =>
    [least, exhaust.diameter, most].flatMap((diameter) =>
      [1e-9, 10, 1e9].map((valve) =>
        compileEngineSound({
          cycleRevolutions,
          firingPhases,
          exhaust: { ...exhaust, diameter, valve: { ...exhaust.valve, diameter: valve } },
        }),
      ),
    ),
  );
  // One cylinder's swept volume and the compression ratio, as small and as large as the engine facts admit, and a
  // 100 cc cylinder between.
  const { displacementCc } = ENGINE_FACT_LIMITS;
  const engines = [(displacementCc.least * 1e-6) / EXHAUST_LIMITS.cylinders, 1e-4, displacementCc.most * 1e-6].flatMap(
    (sweptVolume) =>
      [1 + 1e-9, 30, ENGINE_FACT_LIMITS.compressionRatio].map((compressionRatio) => ({
        sweptVolume,
        compressionRatio,
      })),
  );
  // Idle, then the redline's rpm and on to a low rpm, the throttle opening and closing; the fuel cut for the second half,
  // an afterfire in each.
  const samples = 24000;
  const rpm = Float64Array.from({ length: samples }, (_, i) => [1, 24000, 800][Math.floor((3 * i) / samples)]),
    opening = Float64Array.from({ length: samples }, (_, i) => (i >> 12) & 1),
    half = samples / 2;
  for (const observation of [0.006, 0.1])
    for (const exhaust of exhausts)
      for (const engine of engines) {
        const kernel = new Exhaust({ ...exhaust, ...engine }, rate, observation);
        const out = new Float64Array(samples);
        kernel.afterfire();
        kernel.render(out, 0, half, rpm, opening, true);
        kernel.afterfire();
        kernel.render(out, half, half, rpm.subarray(half), opening.subarray(half), false);
        assert.ok(
          out.every((x) => Number.isFinite(x)),
          `${exhaust.firingPhases.length} cylinders ${JSON.stringify(exhaust.exhaust.valve)} ${exhaust.exhaust.diameter} ${JSON.stringify(engine)}`,
        );
      }
});

test('an afterfire sounds in the exhaust kernel', () => {
  for (const id of Object.keys(SETTLED)) {
    const { sound, compiledVehicle } = vehicle(id);
    const { idleRpm, redlineRpm } = compiledVehicle.powertrain;
    const rpm = (idleRpm + redlineRpm) / 2;
    const plain = level(steady(sound, 1, rpm, 0));
    const fired = level(steady(sound, 1, rpm, 0, { quantum: 1, afterfire: true }));
    assert.ok(fired.rms > plain.rms + 3, `${id}: ${fired.rms} dB afterfiring against ${plain.rms}`);
  }
});

test('two afterfires asked together each burn a charge of their own', () => {
  const { sound, compiledVehicle } = vehicle('911_TURBO_3_3_1986');
  const rpm = compiledVehicle.powertrain.idleRpm * 2;
  // The kernel asked for `count` afterfires at once, then a quarter second at that rpm with the throttle shut.
  const fired = (count) => {
    const kernel = new Exhaust(sound, rate, 0.025);
    for (let i = 0; i < count; i++) kernel.afterfire();
    const out = new Float64Array(rate / 4);
    kernel.render(out, 0, out.length, new Float64Array(out.length).fill(rpm), new Float64Array(out.length), true);
    return level(out).rms;
  };
  assert.ok(fired(2) > fired(1) + 1, `${fired(2)} dB for two against ${fired(1)} dB for one`);
});

test('the exhaust kernel refuses a rate not above twice its highest shelf', () => {
  const { sound } = vehicles[0];
  assert.throws(() => new Exhaust(sound, 20480, 0.025), RangeError);
});

/**
 * About 0.75 s of whole 128-sample quanta: opening to redline; the fuel cut at 1.04 times redline, fully open; then
 * closed at the middle of the revs with an afterfire asked before every sample, so at every firing.
 */
const SEGMENTS = [
  { samples: 12032, from: 'idle', to: 'redline', opening: 1, burns: true, afterfire: false },
  { samples: 12032, from: 'cut', to: 'cut', opening: 1, burns: false, afterfire: false },
  { samples: 12032, from: 'middle', to: 'middle', opening: 0, burns: true, afterfire: true },
];

/** The segments through a vehicle's kernel, `quantum` samples a call but one a call while afterfires are asked. */
function drive({ sound, compiledVehicle }, quantum) {
  const { idleRpm, redlineRpm } = compiledVehicle.powertrain;
  const speeds = { idle: idleRpm, redline: redlineRpm, cut: 1.04 * redlineRpm, middle: (idleRpm + redlineRpm) / 2 };
  const kernel = new Exhaust(sound, rate, 0.025);
  const out = new Float64Array(SEGMENTS.reduce((sum, { samples }) => sum + samples, 0));
  let offset = 0;
  for (const { samples, from, to, opening, burns, afterfire } of SEGMENTS) {
    const rpm = Float64Array.from(
      { length: samples },
      (_, n) => speeds[from] + ((speeds[to] - speeds[from]) * n) / samples,
    );
    const open = new Float64Array(samples).fill(opening);
    const count = afterfire ? 1 : quantum;
    for (let n = 0; n < samples; n += count) {
      if (afterfire) kernel.afterfire();
      kernel.render(out, offset + n, count, rpm.subarray(n, n + count), open.subarray(n, n + count), burns);
    }
    offset += samples;
  }
  return out;
}

test('the exhaust kernel renders the same sound one sample at a time, 128 at a time and a segment at once', () => {
  for (const vehicle of vehicles) {
    const whole = drive(vehicle, 12032);
    for (const quantum of [1, 128]) {
      const divided = drive(vehicle, quantum);
      const differs = whole.findIndex((value, n) => !Object.is(value, divided[n]));
      assert.equal(differs, -1, `${vehicle.compiledVehicle.id} ${quantum} at a time differs at sample ${differs}`);
    }
  }
});
