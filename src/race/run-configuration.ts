import type { TrafficSettings } from '../course/run-rules.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import { courseStartGrid } from '../course/compiler/course-rules.js';
import type { ClassRules, SeriesClass, SeriesEntry } from '../content/series-catalog.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { spriteSetHasColor } from '../vehicle/vehicle-sprite-set.js';

/** The most rivals a grid of `slots` holds: every slot but the player's. */
export function gridRivalCapacity(slots: number): number {
  return slots - 1;
}

/**
 * The RACE class entry the player takes: the rearmost grid entry of its vehicle; an entry without a vehicle is the
 * player's own vehicle (a class of any vehicle). Undefined where the class has none.
 */
export const ownEntry = <E extends SeriesEntry>(
  runClass: { readonly entries: readonly E[] },
  vehicleId: string | null,
) => runClass.entries.filter((entry) => entry.slot !== null && (entry.vehicle ?? vehicleId) === vehicleId).at(-1);

/**
 * Where a class's RACE starts its field, by its course grid's slot indices, the player in `playerVehicleId`: the
 * player's slot, and each other entry, in entry order, with its slot, null for one appearing on the road. The player
 * takes the rearmost grid entry of its vehicle (`ownEntry`; a class with none for it starts no run of it, a
 * `RangeError`); `own` keeps every grid entry's slot, `last` gives the player the rearmost of the grid entries' slots
 * and the other grid entries, in order, the slots in front of it, and `first` the frontmost, and them the slots behind
 * it.
 */
export function classGridSlots<E extends SeriesEntry>(
  runClass: { readonly entries: readonly E[]; readonly playerSlot: SeriesClass['playerSlot'] },
  playerVehicleId: string | null,
) {
  const own = ownEntry(runClass, playerVehicleId);
  if (!own) throw new RangeError(`The field has no grid entry of ${playerVehicleId} for the player`);
  const slots = runClass.entries.filter((entry) => entry.slot !== null).map((entry) => entry.slot!);
  const otherGridSlots =
    runClass.playerSlot === 'own' ? null : runClass.playerSlot === 'last' ? slots.slice(0, -1) : slots.slice(1);
  let gridIndex = 0;
  return Object.freeze({
    player: runClass.playerSlot === 'own' ? own.slot! : runClass.playerSlot === 'last' ? slots.at(-1)! : slots[0]!,
    others: Object.freeze(
      runClass.entries
        .filter((entry) => entry !== own)
        .map((entry) =>
          Object.freeze({
            entry,
            slot: entry.slot === null ? null : otherGridSlots ? otherGridSlots[gridIndex++]! : entry.slot,
          }),
        ),
    ),
  });
}

interface PlayerChoice {
  readonly vehicleId: string;
  /** The player's color; null for the run's own choice (the vehicle's default, or a fixed class color). */
  readonly color: string | null;
}

/**
 * A requested run: what the player chose, and nothing else. RACE takes its laps, field and traffic from its class;
 * TIME ATTACK runs its class's course alone.
 */
export type RunRulesRequest = PlayerChoice & { readonly mode: 'RACE' | 'TIME_ATTACK' };

/** A run's admitted rules: what it runs, before its seed is drawn. */
export interface RunConfiguration extends PlayerChoice {
  /** TIME ATTACK runs alone: no rivals, no traffic and no clock. */
  readonly mode: RunRulesRequest['mode'];
  /** Opponents only; the player is not included. */
  readonly rivalCount: number;
  /** The laps to the finish; null for a run without a finish, TIME ATTACK on a CIRCUIT, which the player ends. */
  readonly lapCount: number | null;
  /** The checkpoint clock; a RACE whose class has a margin, never TIME ATTACK. */
  readonly timeLimit: boolean;
  /** m/s along the grid slot's road tangent for every competitor at spawn; finite, negative allowed. The product uses 0. */
  readonly initialSpeed: number;
  /** Traffic, its one or two groups, or null for none; TIME ATTACK has none. RACE takes its class's. */
  readonly traffic: readonly TrafficSettings[] | null;
  /** A CHASE start, its class's (RACE only); null for the field together from the grid. */
  readonly chase: ClassRules['chase'];
}

/**
 * Admit a requested run against its course, its class on that course (`classOnCourse`) and the vehicle catalog, and
 * derive its rules: the one admission and derivation of every request. The vehicle must be one of the class's and the
 * color one of its sprite set. RACE takes the class's field, laps and traffic with its clock; TIME ATTACK runs alone,
 * without traffic or clock, the class's laps to a finish on a LINEAR course and without a finish on a CIRCUIT. The
 * field's grid entries fit the grid it starts from, and the player has its own grid entry there (`classGridSlots`). `initialSpeed` is the start speed (the product's is 0).
 */
export function compileRunConfiguration(
  request: RunRulesRequest,
  course: Pick<CompiledCourse, 'type' | 'rules' | 'gates'>,
  runClass: ClassRules,
  catalog: { readonly vehicles: readonly CompiledVehicleDefinition[] },
  initialSpeed = 0,
): RunConfiguration {
  const { vehicles } = catalog;
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === request.vehicleId);
  if (!vehicle) throw new RangeError('Unknown run vehicle');
  if (request.color !== null && !spriteSetHasColor(vehicle.spriteSet, request.color))
    throw new RangeError('Unknown vehicle color');
  if (!Number.isFinite(initialSpeed)) throw new RangeError('Run initialSpeed must be finite');
  if (!runClass.vehicles.includes(request.vehicleId))
    throw new RangeError('A class run requires a vehicle of its class');
  const choice = { vehicleId: request.vehicleId, color: request.color, initialSpeed };
  const rules: Pick<RunConfiguration, 'mode' | 'rivalCount' | 'lapCount' | 'timeLimit' | 'traffic' | 'chase'> =
    request.mode === 'RACE'
      ? {
          mode: 'RACE',
          rivalCount: runClass.entries.length - 1,
          lapCount: runClass.laps,
          // A class without a margin races without a clock.
          timeLimit: runClass.timeMargin !== null,
          traffic: runClass.traffic,
          chase: runClass.chase,
        }
      : {
          mode: 'TIME_ATTACK',
          rivalCount: 0,
          lapCount: course.type === 'CIRCUIT' ? null : runClass.laps,
          timeLimit: false,
          traffic: null,
          chase: null,
        };
  // The grid holds the rivals that start from it: the entries with a slot, not those appearing on the road or a CHASE
  // rival, on the grid of the class's field.
  const formOf = (id: string) => vehicles.find((v) => v.compiledVehicle.id === id)!.listing.form;
  const slots = courseStartGrid(
    course.gates,
    runClass.entries.every((entry) => formOf(entry.vehicle) === 'bike'),
  ).length;
  const gridRivals = rules.mode === 'RACE' ? runClass.entries.filter((entry) => entry.slot !== null).length - 1 : 0;
  if (gridRivals > gridRivalCapacity(slots)) throw new RangeError('The authored grid cannot hold this field');
  // The player stands in its own grid entry's slot, which RACE and TIME ATTACK alike start it from.
  if (classGridSlots(runClass, request.vehicleId).player >= slots)
    throw new RangeError(`The grid has no slot for the player in ${request.vehicleId}`);
  return Object.freeze({ ...choice, ...rules });
}
