import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import {
  askedAngle,
  compileDriftDriving,
  DRIFT_DRIVER,
  driftDrivingInput,
  leastDriftSpeed,
} from '../../src/race/drift-driving.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createPlannedDriverWorkspace, resetPlannedDriving } from '../../src/race/planned-driver.js';

// The drift law alone: a vehicle placed at an angle and a speed before a plan written here, the angle asked there and the
// input it gives. Whole drives are `npm run drift-evaluation`'s.
const content = await readDeliveredContent();
const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const entry = vehicles.find(({ compiledVehicle }) => compiledVehicle.id === 'FC3S_DRIFT_TUNED');
const model = createVehicleModel(createRunVehicle(entry, driving), SIM_DT);
const drift = compileDriftDriving(model);
const [GEAR, SPEED] = [2, 15];
const DEGREE = Math.PI / 180;

/**
 * The plan of a road curving at `curvature(metres ahead)`, drifted in `GEAR` where it curves, `along` metres of which the
 * vehicle has gone, asking `target` m/s there and `lateral` m/s².
 */
function road(curvature, { target = SPEED, lateral = 0, grip = 1, along = 0 } = {}) {
  const count = 60,
    nodes = count + 1;
  const curvatures = Float64Array.from({ length: nodes }, (_, j) => curvature(j));
  return {
    count,
    distances: Float64Array.from({ length: nodes }, (_, j) => j),
    segmentCells: Int32Array.from({ length: nodes }, (_, j) => j),
    curvatures,
    // Segments run from 1 to the count.
    driftGears: Uint8Array.from(curvatures, (k, j) => (j === 0 || k === 0 ? 0 : GEAR)),
    steer: { along, target, travel: 0, lateral, grip },
  };
}
const RIGHT = () => 1 / 40,
  STRAIGHT = () => 0;
const PULL = SPEED ** 2 / 40;

/** The vehicle at `speed`, its body `degrees` right of its travel, which is along yaw 0, turning to the right. */
const car = (speed, degrees) => {
  const [along, across] = [speed * Math.cos(degrees * DEGREE), -speed * Math.sin(degrees * DEGREE)];
  return {
    yaw: degrees * DEGREE,
    longitudinalSpeed: along,
    lateralSpeed: across,
    powertrain: { gear: GEAR, engineRpm: 5000 },
    tires: {
      front: { load: 5000, wheelSpeed: along, longitudinalVelocity: along, lateralVelocity: across },
      rear: { load: 5000, wheelSpeed: along, longitudinalVelocity: along, lateralVelocity: across - speed / 40 },
    },
  };
};

/** The input of `steps` steps of `state` on `plan`: the last's, over a grip input of full throttle straight ahead. */
function drive(plan, at, state = { sideslip: NaN }, steps = 1) {
  let input;
  for (let n = 0; n < steps; n++) {
    input = { steering: 0, throttle: 1, brake: 0, holdGear: false, handbrake: false };
    driftDrivingInput(model, drift, at, plan, state, input);
  }
  return input;
}
const GRIPPING = { steering: 0, throttle: 1, brake: 0, holdGear: false, handbrake: false };

test('the angle is asked before the corner, to its side, and no longer once its end is as near', () => {
  const ahead = SPEED * DRIFT_DRIVER.lookSeconds;
  const at = (along) =>
    askedAngle(
      drift,
      road((s) => (s > 20 && s <= 40 ? -1 / 40 : 0), { along }),
      SPEED,
    );
  assert.equal(at(20 - ahead - 1), 0);
  assert.ok(at(20 - ahead + 1) < -10 * DEGREE);
  assert.ok(at(40 - ahead - 1) < -10 * DEGREE);
  assert.equal(at(40 - ahead + 1), 0);
});

// Two corners in sight at once: the one a moment ahead alone asks the angle, so it never goes back and forth.
test('through an S the asked angle changes side once', () => {
  const sides = [];
  for (let along = 0; along < 45; along += 0.25) {
    const side = Math.sign(
      askedAngle(
        drift,
        road((s) => (s <= 25 ? 1 / 40 : -1 / 40), { along }),
        SPEED,
      ),
    );
    if (side !== sides.at(-1)) sides.push(side);
  }
  assert.deepEqual(sides, [1, -1]);
});

test('the same corner seen again and again is driven the same', () => {
  for (const degrees of [0, 8, 25, 45]) {
    const plan = road(RIGHT, { lateral: PULL });
    const [state, twice] = [{ sideslip: NaN }, { sideslip: NaN }];
    assert.deepEqual(drive(plan, car(SPEED, degrees), state, 120), drive(plan, car(SPEED, degrees), twice, 2));
  }
});

test('no angle is asked too fast for the plan, nor slower than a drift holds', () => {
  assert.ok(askedAngle(drift, road(RIGHT), SPEED) > 0);
  assert.equal(askedAngle(drift, road(RIGHT, { target: SPEED / DRIFT_DRIVER.tooFast }), SPEED), 0);
  const least = leastDriftSpeed(drift, 1 / 40, 1);
  assert.equal(askedAngle(drift, road(RIGHT, { target: least }), least * 0.99), 0);
});

test('short of its angle the rear wheels are slipped: by the throttle at the speed planned, by the handbrake above it', () => {
  const driven = drive(road(RIGHT, { lateral: PULL, target: SPEED * 1.1 }), car(SPEED, 5));
  assert.deepEqual([driven.handbrake, driven.brake, driven.holdGear], [false, 0, true]);
  assert.ok(driven.throttle > 0.5, `${driven.throttle}`);
  const pulled = drive(road(RIGHT, { lateral: PULL, target: SPEED * 0.95 }), car(SPEED, 5));
  assert.deepEqual([pulled.handbrake, pulled.throttle, pulled.brake], [true, 1, 0]);
});

// The handbrake's rear force points backward, the drive's forward: at an angle into the corner the one pulls the vehicle
// out of it, the other into it, and the front makes up the difference.
test('at the same slip the front steers farther into the corner under the handbrake than under the throttle', () => {
  const at = (target) => drive(road(RIGHT, { lateral: PULL * 0.6, target }), car(SPEED, 20));
  const [pulled, driven] = [at(SPEED * 0.95), at(SPEED * 1.05)];
  assert.deepEqual([pulled.handbrake, driven.handbrake], [true, false]);
  assert.ok(pulled.steering > driven.steering + 0.05, `${pulled.steering} ${driven.steering}`);
});

test('beyond its angle it steers against the turn and takes the rear wheels’ slip away', () => {
  const plan = road(RIGHT, { lateral: PULL * 0.3 });
  const [short, beyond] = [drive(plan, car(SPEED, 20)), drive(plan, car(SPEED, 50))];
  assert.ok(beyond.steering < short.steering, `${beyond.steering} ${short.steering}`);
  assert.ok(beyond.throttle < short.throttle, `${beyond.throttle} ${short.throttle}`);
  assert.equal(beyond.handbrake, false);
});

test('past the corner it slides on until it is straight, its pedals lifted, then grips', () => {
  const plan = road(STRAIGHT);
  const sliding = drive(plan, car(SPEED, 25));
  assert.ok(sliding.steering < 0 && sliding.holdGear && !sliding.handbrake);
  assert.ok(sliding.throttle < 1, `${sliding.throttle}`);
  assert.deepEqual(drive(plan, car(SPEED, 5)), GRIPPING);
});

test('a vehicle that has all but stopped grips, on the throttle', () => {
  // At rest no travel is read, so the sideslip is 0 (`travelYaw`).
  assert.deepEqual(drive(road(RIGHT), car(0, 0)), { ...GRIPPING, holdGear: true });
});

test('a recovered vehicle drives as one driven on afresh, whatever it did before', () => {
  const [recovered, fresh] = [createPlannedDriverWorkspace(), createPlannedDriverWorkspace()];
  drive(road(RIGHT), car(SPEED, 45), recovered.drift, 30);
  resetPlannedDriving(recovered);
  assert.deepEqual(recovered.drift, fresh.drift);
});

test('in flight the grip input holds', () => {
  const flying = car(SPEED, 5);
  flying.tires.rear.load = 0;
  assert.deepEqual(drive(road(RIGHT), flying), { ...GRIPPING, holdGear: true });
});

test("a corner in the plan's last segment is drifted as any other", () => {
  const plan = road((s) => (s === 60 ? 1 / 40 : 0));
  plan.distances.forEach((_, j) => (plan.distances[j] = j / 10));
  assert.ok(askedAngle(drift, plan, SPEED) > 0);
});

test('on ground of no grip every input is a number', () => {
  const input = drive(road(RIGHT, { grip: 0 }), car(SPEED, 25));
  assert.ok(Number.isFinite(input.steering) && Number.isFinite(input.throttle), JSON.stringify(input));
});
