import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import {
  compileDriftDriving,
  createDriftState,
  DRIFT_DRIVER,
  driftDrivingInput,
  resetDriftState,
} from '../../src/race/drift-driving.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

// The drift law alone: a vehicle placed at an angle and a speed before a plan written here, its phase and the input the
// phase gives. Whole drives are `npm run drift-evaluation`'s.
const content = await readDeliveredContent();
const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const entry = vehicles.find(({ compiledVehicle }) => compiledVehicle.id === 'FC3S_DRIFT_TUNED');
const model = createVehicleModel(createRunVehicle(entry, driving), SIM_DT);
const drift = compileDriftDriving(model);
const [GEAR, SPEED] = [2, 15];
const DEGREE = Math.PI / 180;

/** The plan of a road curving at `curvature(metres ahead)`, drifted in `GEAR` at `SPEED` where it curves. */
function road(curvature, target = SPEED) {
  const count = 40,
    nodes = count + 1;
  const curvatures = Float64Array.from({ length: nodes }, (_, j) => curvature(j));
  return {
    count,
    distances: Float64Array.from({ length: nodes }, (_, j) => j),
    segmentCells: Int32Array.from({ length: nodes }, (_, j) => j),
    curvatures,
    cornering: { drifts: new Float64Array(nodes).fill(SPEED ** 2) },
    constrained: new Float64Array(nodes).fill(target ** 2),
    // Segments run from 1 to the count.
    driftGears: Uint8Array.from(curvatures, (k, j) => (j === 0 || k === 0 ? 0 : GEAR)),
    plan: { target },
    steer: { lateral: 0, grip: 1 },
  };
}
const CORNER = road(() => 1 / 40);
const STRAIGHT = road(() => 0);

/** The vehicle at `speed`, its body `degrees` right of its travel, which is along yaw 0. */
const car = (speed, degrees) => ({
  yaw: degrees * DEGREE,
  longitudinalSpeed: speed * Math.cos(degrees * DEGREE),
  lateralSpeed: -speed * Math.sin(degrees * DEGREE),
  powertrain: { gear: GEAR, engineRpm: 5000 },
  tires: {
    front: { load: 5000, wheelSpeed: speed, longitudinalVelocity: speed },
    rear: { load: 5000, wheelSpeed: speed, longitudinalVelocity: speed },
  },
});

/** `seconds` of steps of `state` on `plan`, at least one: the last step's input over a grip input of full throttle. */
function drive(state, plan, at, seconds = 0) {
  let input;
  for (let n = 0; n < Math.max(1, Math.round(seconds / SIM_DT)); n++) {
    input = { steering: 0, throttle: 1, brake: 0, holdGear: false, handbrake: false };
    driftDrivingInput(model, drift, at, plan, state, 0, input);
  }
  return input;
}
const phase = ({ phase, reason, side }) => [phase, reason, side];

test('a drift opens with the handbrake, builds, holds and leaves, each phase for its reason', () => {
  const state = createDriftState();
  drive(state, STRAIGHT, car(SPEED, 0));
  assert.deepEqual(phase(state), ['grip', 'afresh', 0]);
  const opening = drive(state, CORNER, car(SPEED, 0));
  assert.deepEqual(phase(state), ['open', 'corner', 1]);
  assert.deepEqual([opening.handbrake, opening.throttle, opening.holdGear], [true, 1, true]);
  const building = drive(state, CORNER, car(SPEED, 8), DRIFT_DRIVER.pullSeconds);
  assert.deepEqual(phase(state), ['build', 'corner', 1]);
  assert.deepEqual([building.handbrake, building.throttle], [false, 1]);
  drive(state, CORNER, car(SPEED, 25));
  assert.deepEqual(phase(state), ['hold', 'corner', 1]);
  drive(state, STRAIGHT, car(SPEED, 25));
  assert.deepEqual(phase(state), ['leave', 'corner-over', 1]);
  drive(state, STRAIGHT, car(SPEED, 5));
  assert.deepEqual(phase(state), ['grip', 'straight', 0]);
});

test('a corner the other way close ahead is swung into at its speed, and left for where it is too fast', () => {
  const esses = (target) => road((s) => (s < 4 ? 1 / 40 : -1 / 40), target);
  for (const [target, expected] of [
    [SPEED, ['switch', -1]],
    [SPEED / 2, ['other-way', 1]],
  ]) {
    const state = createDriftState();
    drive(state, CORNER, car(SPEED, 25));
    assert.deepEqual(phase(state), ['hold', 'sliding', 1]);
    drive(state, esses(target), car(SPEED, 25));
    assert.deepEqual([state.reason, state.side], expected);
  }
});

test('a corner whose angle does not build is given up until it ends', () => {
  const state = createDriftState();
  drive(state, CORNER, car(SPEED, 0), DRIFT_DRIVER.giveUpSeconds + 0.1);
  assert.deepEqual(phase(state), ['grip', 'given-up', 0]);
  drive(state, CORNER, car(SPEED, 0), 1);
  assert.equal(state.phase, 'grip');
  drive(state, STRAIGHT, car(SPEED, 0));
  drive(state, CORNER, car(SPEED, 0));
  assert.deepEqual(phase(state), ['open', 'corner', 1]);
});

test('no phase holds a vehicle that has all but stopped: from any it grips again, on the throttle', () => {
  for (const [name, plan, degrees] of [
    ['open', CORNER, 0],
    ['hold', CORNER, 25],
    ['leave', STRAIGHT, 25],
  ]) {
    const state = createDriftState();
    drive(state, CORNER, car(SPEED, degrees));
    if (plan !== CORNER) drive(state, plan, car(SPEED, degrees));
    assert.equal(state.phase, name);
    // At rest no travel is read, so the sideslip is 0 (`travelYaw`).
    const input = drive(state, plan, car(0, 0), DRIFT_DRIVER.giveUpSeconds + 0.1);
    assert.equal(state.phase, 'grip', name);
    assert.ok(input.throttle > 0 && input.brake === 0 && !input.handbrake, name);
  }
});

test('a recovered vehicle drives as one driven on afresh, whatever it did before', () => {
  const state = createDriftState();
  drive(state, CORNER, car(SPEED, 25), 0.5);
  resetDriftState(state);
  const fresh = createDriftState();
  assert.deepEqual(state, fresh);
  assert.deepEqual(drive(state, CORNER, car(2, 0)), drive(fresh, CORNER, car(2, 0)));
  assert.equal(state.phase, 'grip');
});

test('in flight the grip input holds and the phase waits', () => {
  const state = createDriftState();
  drive(state, CORNER, car(SPEED, 25));
  const flying = car(SPEED, 25);
  flying.tires.rear.load = 0;
  const { seconds } = state;
  assert.equal(drive(state, CORNER, flying, 1).handbrake, false);
  assert.deepEqual([...phase(state), state.seconds], ['hold', 'sliding', 1, seconds]);
});

test("a corner in the plan's last segment is drifted as any other", () => {
  const plan = road((s) => (s === 40 ? 1 / 40 : 0));
  plan.distances.forEach((_, j) => (plan.distances[j] = j / 10));
  const state = createDriftState();
  drive(state, plan, car(SPEED, 0));
  assert.deepEqual(phase(state), ['open', 'corner', 1]);
});

test('on ground of no grip every input is a number', () => {
  const plan = { ...CORNER, steer: { lateral: 0, grip: 0 } };
  const state = createDriftState();
  const input = drive(state, plan, car(SPEED, 25));
  assert.ok(Number.isFinite(input.steering) && Number.isFinite(input.throttle), JSON.stringify(input));
});
