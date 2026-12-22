import { laneMoveLength, type createCourseLaneField, type DrivingLine } from './course-lane-field.js';
import { createPlannedDriverWorkspace, type PlannedDriver } from './planned-driver.js';
import { createSafetyNet, type SafetyNet } from './safety-net.js';
import { createWay, holdWay, wayOffset, type Way } from './way.js';

/**
 * A driver driving a vehicle: its planned driver, the line it drives along (`takeLine`), its way along it among the
 * others, its plan workspace and its safety net's counts (`countSafetyNet`).
 */
export interface VehicleDriving {
  readonly driver: PlannedDriver;
  readonly line: DrivingLine;
  readonly way: Way;
  readonly workspace: ReturnType<typeof createPlannedDriverWorkspace>;
  readonly net: SafetyNet;
}

/**
 * The driver takes `line` at route station `s` from lateral `l`: its way holds `l`'s offset from it until it finds its
 * way.
 */
export function takeLine(driving: { line: DrivingLine; readonly way: Way }, line: DrivingLine, s: number, l: number) {
  driving.line = line;
  holdWay(driving.way, l - line.at(s));
}

/** `driver` driving along `line` from route station `s` and lateral `l`, planning at `phase` (`replanDue`). */
export function createVehicleDriving(
  driver: PlannedDriver,
  line: DrivingLine,
  s: number,
  l: number,
  phase = 0,
): VehicleDriving {
  const driving = {
    driver,
    line,
    way: createWay(),
    workspace: createPlannedDriverWorkspace(phase),
    net: createSafetyNet(),
  };
  takeLine(driving, line, s, l);
  return driving;
}

/** The lateral `driving` heads along at route station `s`: its way's along its line. */
export const drivenLateral = ({ line, way }: VehicleDriving, s: number): number => line.at(s) + wayOffset(way, s);

/**
 * The line of lane `lane` at route station `s` for `driver`, held to route station `until` (`createCourseLaneField`'s
 * `laneLine`): it moves to another lane as fast as the driver drives, within its lateral limit at its utilization on
 * level ground of unit grip.
 */
export function laneLineOf(
  laneField: Pick<ReturnType<typeof createCourseLaneField>, 'laneLine'>,
  { model, limits, utilization, speedCap }: PlannedDriver,
  lane: number,
  s: number,
  until?: number,
): DrivingLine {
  const moveLength = (size: number) => laneMoveLength(speedCap, size, limits.lateralLimit(utilization, 1, 1, 0));
  return laneField.laneLine(lane, s, model.compiledVehicle.footprint, moveLength, until);
}
