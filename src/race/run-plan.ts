import { admit, AdmissionError, requireAdmission, type AdmissionResult } from '../core/admission.js';
import type { TrafficSettings } from '../course/run-rules.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import { courseStartGrid, type CompiledGridSlot } from '../course/compiler/course-rules.js';
import { courseRoadsAt } from '../course/course-lanes.js';
import { routePosition } from '../course/course-route.js';
import { appearancePlace, layCourseRun } from '../course/course-run.js';
import {
  courseOffer,
  runsAnyCourse,
  standsOnGrid,
  type EntryMessage,
  type EntryMessages,
  type ForkMessages,
  type SeriesClass,
  type SeriesEntry,
  type StageInterval,
  type EntryStart,
} from '../content/series-catalog.js';
import type { VehicleId } from '../vehicle/physics/vehicle-definitions.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { spriteSetHasColor } from '../vehicle/vehicle-sprite-set.js';

/**
 * A run's plan: what one choice drives, settled once. A choice — a class offered on a course, a session,
 * the player's vehicle and color — becomes a `RunPlan` by one pure resolution, `planRun`, which the build, the browser and
 * the headless runs share; the run's seed then draws what is left to chance
 * (`resolveRunSetup`) and the race runs it. Nothing downstream resolves the choice again.
 */

/** How a class is driven (K, 2026-11-09): RACE, its field, or TIME ATTACK, the player alone. FREE PLAY is a series. */
export type Session = 'RACE' | 'TIME_ATTACK';

/** One choice: a class, the session it is driven in, and the player's vehicle and color. */
export interface RunChoice {
  /** The class; the course it runs is the plan's (`courseOffer`). */
  readonly runClass: SeriesClass;
  readonly session: Session;
  readonly vehicleId: VehicleId;
  /** The player's color; null for the run's own: its entry's in a class of fixed colors, else the vehicle's default. */
  readonly color: string | null;
}

/** An entry's messages with each speaker named: its own, or else its vehicle's manufacturer and model. */
export interface RunMessages {
  readonly join: RunMessage | null;
  /** At the fork it leaves at, by which of the entry and the player passes there first (`EntryMessages`). */
  readonly fork: RunForkMessages | null;
  /** At each other fork it reaches, likewise. */
  readonly onward: RunForkMessages | null;
}
export interface RunForkMessages {
  readonly ahead: RunMessage | null;
  readonly behind: RunMessage | null;
}
export interface RunMessage {
  readonly speaker: string;
  readonly text: string;
}

/** Where on the run's Route an entry appearing on the road appears (`appearancePlace`). */
export interface PlannedAppearance {
  /** Metres from the player along the road, ahead positive and behind negative. */
  readonly offset: number;
  /** Its lane's index in the Section that begins at route station `from`, and the station its place opens at. */
  readonly lane: number;
  readonly from: number;
  readonly opening: number;
  /** The station its part ends at, on or past which it never appears: the parting it leaves at, or its last stage's end. */
  readonly closing: number;
}

/** Where and when a competitor takes part in a run, as its plan settles it. */
export interface EntryPart {
  /** Its run ID: `PLAYER`, or `RIVAL_nn` in field order; an entry coming in again is a new rival with its own ID. */
  readonly id: string;
  /** The grid slot of a competitor taking part from STAGE 1; null for one appearing on the road or a CHASE rival. */
  readonly slot: CompiledGridSlot | null;
  readonly appears: PlannedAppearance | null;
  /** A CHASE rival's: the Section lateral it passes the player at (`passLateral`); null for every other entry. */
  readonly passes: number | null;
  /** The stages the competitor takes part in; null for the whole run. */
  readonly stages: Pick<StageInterval, 'first' | 'last'> | null;
  /** The route station of the parting it leaves the run at; null where it drives through its last stage. */
  readonly leavesAt: number | null;
  /** What it says as it joins or parts from the run; null for nothing (the player's). */
  readonly messages: RunMessages | null;
}

/** A planned competitor: its part, its vehicle and color, and where its series writes it. */
export interface PlannedEntry extends EntryPart {
  /** Its vehicle's catalog ID. */
  readonly vehicleId: VehicleId;
  /** A color of its vehicle's sprite set; null for one the run's seed draws (the player's vehicle in a class of any). */
  readonly color: string | null;
  /**
   * Its entry in its series document: the entry's JSON pointer and, for an entry coming in at each joining of its
   * course (`course`), which joining, from 0; null for a run of no class (`referencePlan`).
   */
  readonly source: { readonly path: string; readonly joining: number | null } | null;
}

export interface RunPlan {
  readonly course: CompiledCourse;
  readonly session: Session;
  /** The laps to the finish; null for a run without a finish (TIME ATTACK on a CIRCUIT), which the player ends. */
  readonly laps: number | null;
  /** The clock's margin over the reference times; null for a run without a clock, whose rivals drive unpaced. */
  readonly timeMargin: number | null;
  /** The slots the field starts from: the course's bike grid when every competitor rides a bike (`courseStartGrid`). */
  readonly grid: readonly CompiledGridSlot[];
  /** The field: the player first, then each rival. */
  readonly entries: readonly PlannedEntry[];
  /** Traffic, its one or two groups, or null for none. */
  readonly traffic: readonly TrafficSettings[] | null;
  /** A CHASE start (`SeriesClass.chase`); null for the field together from the grid. */
  readonly chase: SeriesClass['chase'];
  /** Rank limit N by race gate ID. */
  readonly rankLimits: Readonly<Record<string, number>>;
  /**
   * Every vehicle the run may drive, unique: the player's first, then the field's, its traffic's and its course's
   * crossing cars', in first-use order.
   */
  readonly vehicleIds: readonly VehicleId[];
  /** m/s along the grid slot's road tangent for every competitor at spawn; finite, negative allowed. The product's is 0. */
  readonly initialSpeed: number;
}

/**
 * The RACE class entry the player takes: the rearmost grid entry of its vehicle. Undefined where the field has none.
 */
export const ownEntry = <E extends Pick<SeriesEntry, 'car' | 'start'>>(
  entries: readonly E[],
  vehicleId: string | null,
) =>
  entries.filter(({ car, start }) => start.from === 'grid' && (car === 'player' || car.vehicle === vehicleId)).at(-1);

/** The grid slot an entry stands in; null for one that joins the run otherwise. */
const gridSlot = ({ start }: Pick<SeriesEntry, 'start'>) => (start.from === 'grid' ? start.slot : null);

/**
 * Where a class's RACE starts its field, by grid slot index, the player in `playerVehicleId`: the player's slot, and
 * each other entry, in entry order, with its slot, null for one not from the grid. The player takes the rearmost
 * grid entry of its vehicle (`ownEntry`; a field with none for it starts no run of it, a `RangeError`); `own` keeps
 * every grid entry's slot, `last` gives the player the rearmost of the grid entries' slots and the other grid entries,
 * in order, the slots in front of it, and `first` the frontmost, and them the slots behind it. The class's card shows
 * the same start before a vehicle is chosen (`playerVehicleId` null in a class of any vehicle).
 */
export function classGridSlots<E extends Pick<SeriesEntry, 'car' | 'start'>>(
  entries: readonly E[],
  playerSlot: SeriesClass['playerSlot'],
  playerVehicleId: string | null,
) {
  const own = ownEntry(entries, playerVehicleId);
  if (!own) throw new RangeError(`The field has no grid entry of ${playerVehicleId} for the player`);
  const slots = entries.map(gridSlot).filter((slot) => slot !== null);
  const otherGridSlots = playerSlot === 'own' ? null : playerSlot === 'last' ? slots.slice(0, -1) : slots.slice(1);
  let gridIndex = 0;
  return Object.freeze({
    own,
    player: playerSlot === 'own' ? gridSlot(own)! : playerSlot === 'last' ? slots.at(-1)! : slots[0]!,
    others: Object.freeze(
      entries
        .filter((entry) => entry !== own)
        .map((entry) => {
          const slot = gridSlot(entry);
          return Object.freeze({ entry, slot: slot !== null && otherGridSlots ? otherGridSlots[gridIndex++]! : slot });
        }),
    ),
  });
}

/** An entry's authored color; null for the player's own vehicle's, which takes none. */
const carColor = ({ car }: Pick<SeriesEntry, 'car'>) => (car === 'player' ? null : car.color);

/**
 * The player's color: in a class whose colors are fixed (RACE and TIME ATTACK alike), its own entry's; else the
 * chosen color, else the vehicle's default color. The selection screens show the same color.
 */
export function runPlayerColor(
  runClass: {
    readonly entries: readonly Pick<SeriesEntry, 'car' | 'start'>[];
    readonly fixedColors: boolean;
  },
  vehicle: CompiledVehicleDefinition,
  chosen: string | null,
): string {
  const own = runClass.fixedColors ? ownEntry(runClass.entries, vehicle.compiledVehicle.id) : undefined;
  return (own && carColor(own)) ?? chosen ?? vehicle.listing.visuals.palette;
}

/**
 * The laps a class runs on a course in `session`: its laps, on a course of any course at most the course's lap
 * maximum; TIME ATTACK on a circuit has no finish (null). The PRE-RACE card shows the same before the course loads.
 */
export function runLaps(
  runClass: SeriesClass,
  session: Session,
  course: { readonly type: CompiledCourse['type']; readonly maxLaps: number },
): number | null {
  if (session === 'TIME_ATTACK' && course.type === 'CIRCUIT') return null;
  return runsAnyCourse(runClass) ? Math.min(runClass.laps, course.maxLaps) : runClass.laps;
}

/**
 * How far ahead of the player a rival coming in at a joining comes in, as a rival appearing on the road does (Stage
 * TM-2).
 */
const OWN_ROAD_OFFSET = 50;

const rivalId = (index: number) => `RIVAL_${String(index + 1).padStart(2, '0')}`;

/** The vehicles of a course's crossing cars, unique, in Section and station order. */
export const crossingVehicleIds = (course: Pick<CompiledCourse, 'sections'>) => [
  ...new Set(course.sections.flatMap((section) => section.crossings.map((crossing) => crossing.vehicle))),
];

/** An entry's authored messages with their speaker resolved: the vehicle's name where a message names none. */
export function runMessages(messages: EntryMessages | null, vehicle: CompiledVehicleDefinition): RunMessages | null {
  if (messages === null) return null;
  const { manufacturer, model } = vehicle.listing.metadata;
  const named = (message: EntryMessage | null) =>
    message && Object.freeze({ speaker: message.speaker ?? `${manufacturer} ${model}`, text: message.text });
  const both = (messages: ForkMessages | null) =>
    messages && Object.freeze({ ahead: named(messages.ahead), behind: named(messages.behind) });
  return Object.freeze({ join: named(messages.join), fork: both(messages.fork), onward: both(messages.onward) });
}

/** An entry of a field on its course, before its run ID and grid slot, and where its series writes it. */
interface FieldEntry extends Pick<SeriesEntry, 'car' | 'messages'> {
  readonly start: Exclude<EntryStart, { readonly from: 'course' }>;
  readonly source: { readonly path: string; readonly joining: number | null };
}

/** A field entry with its appearance and its leaving placed on the run (`placeOnRun`). */
interface PlacedEntry extends FieldEntry {
  readonly place: Pick<EntryPart, 'stages' | 'appears' | 'leavesAt'>;
}

/** The sessions a class offers: RACE and, on a class of its own courses, TIME ATTACK. */
export const classSessions = (runClass: SeriesClass): readonly Session[] =>
  runsAnyCourse(runClass) ? ['RACE'] : ['RACE', 'TIME_ATTACK'];

/**
 * Plan the run of `choice` on `course`: the one resolution of a choice, which the build makes for every
 * choice the selection offers and a run makes for its own. A choice the class does not offer is a `RangeError`: a
 * course it does not run, TIME ATTACK of a class of any course, a vehicle that is not its candidate (in a class of any
 * vehicle, one that stands on no grid, `standsOnGrid`) or a color its sprite set lacks. What the series writes wrong for
 * the course is a diagnostic at its place in the series document `document`.
 *
 * The class's field on the course: its entries, a class of any course's cut to the grid's slots, each running its own
 * course's road coming in at each joining that names that course (`ownRoadEntries`); the player's vehicle for every
 * entry naming none. Its run, laid once to its laps' finish (`layCourseRun`), places its stages, forks and appearances
 * as the race places them. Every grid entry's slot is in the grid it starts from, a CHASE rival has room beside the
 * player's, a bike candidate of a field not all bikes does not start on a course with a bike grid (whose reference run
 * starts from that grid), every entry's stages, appearance and leaving have their places on the run (`placeOnRun`), and
 * each rank limit names a race gate with N below the field size.
 *
 * Three starts, each one rule: RACE starts the class's field as the class places it (`classGridSlots`); TIME ATTACK
 * starts the player alone in the first slot (`alonePlan`) without traffic, clock or rank limits; a reference run starts
 * it alone in the last (`referencePlan`).
 */
export function planRun(
  choice: RunChoice,
  course: CompiledCourse,
  vehicles: readonly CompiledVehicleDefinition[],
  document: string,
  initialSpeed = 0,
): AdmissionResult<RunPlan> {
  const { runClass, session, vehicleId } = choice;
  const offer = courseOffer(runClass, course.id);
  if (!classSessions(runClass).includes(session)) throw new RangeError('A class of any course has no TIME ATTACK');
  const definitionOf = (id: string) => vehicles.find((v) => v.compiledVehicle.id === id);
  const player = definitionOf(vehicleId);
  if (!player) throw new RangeError(`Unknown run vehicle ${vehicleId}`);
  if (runClass.vehicles ? !runClass.vehicles.includes(vehicleId) : !standsOnGrid(player))
    throw new RangeError(`Class ${runClass.id} of series ${runClass.series.id} offers no ${vehicleId}`);
  if (choice.color !== null && !spriteSetHasColor(player.spriteSet, choice.color))
    throw new RangeError(`${vehicleId} has no color ${choice.color}`);
  if (!Number.isFinite(initialSpeed)) throw new RangeError('Run initialSpeed must be finite');
  const bike = (id: string) => definitionOf(id)!.listing.form === 'bike';
  const classAt = runClass.source;
  const laps = runLaps(runClass, 'RACE', { type: course.type, maxLaps: course.rules.maxLaps })!;
  // The class's run, laid once and only when an entry has stages, a fork or an appearance to place on it.
  let laid: ReturnType<typeof layCourseRun> | null = null;
  const run = () => (laid ??= layCourseRun(course, laps));
  return admit(document, () => {
    requireAdmission(
      laps <= course.rules.maxLaps,
      'invalid_value',
      `${classAt}/laps`,
      `Series laps exceed the lap maximum of ${course.id}`,
    );
    const authored = ownRoadEntries(offer.entries, course, run);
    const vehicleOf = ({ car }: FieldEntry) => (car === 'player' ? vehicleId : car.vehicle);
    const bikesOnly = authored.every((entry) => bike(vehicleOf(entry)));
    const grid = courseStartGrid(course.gates, bikesOnly);
    // A class of any course runs the entries its grid holds on each course; a class of its own fits its grid.
    const entries = runsAnyCourse(runClass)
      ? authored.filter((entry) => (gridSlot(entry) ?? 0) < grid.length)
      : authored;
    for (const entry of entries)
      requireAdmission(
        (gridSlot(entry) ?? 0) < grid.length,
        'invalid_value',
        `${entry.source.path}/start/slot`,
        `The grid of ${course.id} has no slot ${gridSlot(entry)}`,
      );
    // A bike's reference run, alone, starts from the bike grid; its class's field must start there too.
    (runClass.vehicles ?? [vehicleId]).forEach((candidate, i) =>
      requireAdmission(
        bikesOnly || course.gates.bikeGrid === null || !bike(candidate),
        'invalid_value',
        runClass.vehicles ? `${classAt}/vehicles/${i}` : `${classAt}/vehicles`,
        `${candidate} starts from the bike grid of ${course.id}, where only a field of bikes starts`,
      ),
    );
    const field = entries.map((entry) =>
      placeOnRun(entry, course, run, definitionOf(vehicleOf(entry))!.compiledVehicle.footprint),
    );
    const gates = new Set(
      course.gates.intervals
        .flatMap(({ checkpoints, finish }) => [...checkpoints, ...(finish ? [finish] : [])])
        .map((gate) => gate.id),
    );
    for (const [gate, limit] of Object.entries(runClass.rankLimits)) {
      const at = `${classAt}/rankLimits/${gate.replaceAll('~', '~0').replaceAll('/', '~1')}`;
      requireAdmission(gates.has(gate), 'unresolved_reference', at, `${course.id} has no race gate ${gate}`);
      requireAdmission(
        limit < field.length,
        'invalid_value',
        at,
        `Rank limit ${limit} must be below the field size ${field.length}`,
      );
    }
    const slots = classGridSlots(field, runClass.playerSlot, vehicleId);
    // A CHASE rival passes the player where the road beside it has room.
    const passes = (rival: string) => {
      const widthOf = (id: string) => definitionOf(id)!.compiledVehicle.footprint;
      const l = passLateral(course, grid[slots.player]!, widthOf(vehicleId), widthOf(rival));
      requireAdmission(
        l !== null,
        'invalid_value',
        `${classAt}/chase`,
        `The road of ${course.id} has no room beside the player's slot for a CHASE rival to pass`,
      );
      return l;
    };
    const color = runPlayerColor({ entries: field, fixedColors: runClass.fixedColors }, player, choice.color);
    const playerEntry = Object.freeze({
      id: 'PLAYER',
      vehicleId,
      color,
      slot: grid[slots.player]!,
      appears: null,
      passes: null,
      stages: null,
      leavesAt: null,
      messages: null,
      source: slots.own.source,
    });
    const traffic =
      offer.traffic &&
      Object.freeze(
        offer.traffic.map((group) =>
          Object.freeze({ ...group, vehicles: Object.freeze(group.vehicles.map((v) => v ?? vehicleId)) }),
        ),
      );
    const raced = plan({
      course,
      session: 'RACE',
      laps,
      timeMargin: offer.timeMargin,
      grid,
      entries: [
        playerEntry,
        ...slots.others.map(({ entry, slot }, index) =>
          Object.freeze({
            id: rivalId(index),
            vehicleId: vehicleOf(entry),
            color: carColor(entry),
            slot: slot === null ? null : grid[slot]!,
            appears: entry.place.appears,
            passes: entry.start.from === 'chase' ? passes(vehicleOf(entry)) : null,
            stages: entry.place.stages,
            leavesAt: entry.place.leavesAt,
            messages: runMessages(entry.messages, definitionOf(vehicleOf(entry))!),
            source: entry.source,
          }),
        ),
      ],
      traffic,
      chase: runClass.chase,
      rankLimits: runClass.rankLimits,
      initialSpeed,
    });
    if (session === 'RACE') return raced;
    const attack = runLaps(runClass, session, { type: course.type, maxLaps: course.rules.maxLaps });
    return alone(course, playerEntry, 'first', { session, laps: attack, initialSpeed }, vehicles);
  });
}

/**
 * The Section lateral at which a vehicle `rival` wide passes one `player` wide standing in `slot`: the middle of the
 * wider part of the slot's road left free beside it there, the left on a tie; null where that has no room for the rival.
 */
function passLateral(course: CompiledCourse, slot: CompiledGridSlot, player: number, rival: number): number | null {
  const { at, l } = slot;
  const road = courseRoadsAt(course.gates.start.lanes, at.s).find(({ left, right }) => left <= l && l <= right);
  if (!road) return null;
  const left = l - player / 2 - road.left,
    right = road.right - (l + player / 2);
  if (Math.max(left, right) < rival) return null;
  return left >= right ? road.left + left / 2 : road.right - right / 2;
}

/** A plan with its vehicles listed (`RunPlan.vehicleIds`), frozen. */
function plan(values: Omit<RunPlan, 'vehicleIds'>): RunPlan {
  const ids = [
    ...values.entries.map((entry) => entry.vehicleId),
    ...(values.traffic?.flatMap((group) => group.vehicles) ?? []),
    ...crossingVehicleIds(values.course),
  ];
  return Object.freeze({
    ...values,
    entries: Object.freeze(values.entries),
    vehicleIds: Object.freeze([...new Set(ids)]),
  });
}

/**
 * `player` alone on `course` in the `first` or `last` slot of the grid its vehicle starts from, without rivals,
 * traffic, clock, rank limits or a start of its own, in its color.
 */
function alone(
  course: CompiledCourse,
  player: PlannedEntry,
  slot: 'first' | 'last',
  run: Pick<RunPlan, 'session' | 'laps' | 'initialSpeed'>,
  vehicles: readonly CompiledVehicleDefinition[],
): RunPlan {
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === player.vehicleId)!;
  const grid = courseStartGrid(course.gates, vehicle.listing.form === 'bike');
  return plan({
    course,
    ...run,
    timeMargin: null,
    grid,
    entries: [Object.freeze({ ...player, slot: slot === 'first' ? grid[0]! : grid.at(-1)! })],
    traffic: null,
    chase: null,
    rankLimits: Object.freeze({}),
  });
}

/**
 * The player of `planned` alone in the first slot, to the plan's laps, as TIME ATTACK starts it: DEV's rebuilt run,
 * whose tuned vehicle has no reference times.
 */
export const alonePlan = (planned: RunPlan, vehicles: readonly CompiledVehicleDefinition[]): RunPlan =>
  alone(planned.course, planned.entries[0]!, 'first', planned, vehicles);

/**
 * A reference run's plan (`runCourseReference`): `vehicleId` alone on `course`, `laps` laps without rivals, traffic or
 * a clock, from the last slot of the grid its vehicle starts from, in its default color. It belongs to no class.
 */
export function referencePlan(
  course: CompiledCourse,
  vehicles: readonly CompiledVehicleDefinition[],
  vehicleId: VehicleId,
  laps: number,
): RunPlan {
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === vehicleId);
  if (!vehicle) throw new RangeError(`Unknown run vehicle ${vehicleId}`);
  const player: PlannedEntry = Object.freeze({
    id: 'PLAYER',
    vehicleId,
    color: vehicle.listing.visuals.palette,
    slot: null,
    appears: null,
    passes: null,
    stages: null,
    leavesAt: null,
    messages: null,
    source: null,
  });
  return alone(course, player, 'last', { session: 'RACE', laps, initialSpeed: 0 }, vehicles);
}

/**
 * The field `entries` on `course` with each entry running its own course's road as the stretches it drives with the
 * player (K, 2026-12-21): it comes in at each joining that names its course, on that joining's lane from where it
 * lies, `OWN_ROAD_OFFSET` ahead of the player once the lane has room there; and it leaves at the parting the next such
 * joining mirrors, the fork its last stage reaches there after it came in, its message at it the entry's fork message;
 * after the last, it drives to the end. The parting lies between the two joinings, so there is never more than one of it;
 * a joining none lies before is refused. Its first joining mirrors none: no such rival stands on the grid, and a run on
 * which that joining comes round again is refused so. Stages are the run's (`stageAt`), as the race counts them.
 */
function ownRoadEntries(
  entries: readonly SeriesEntry[],
  course: CompiledCourse,
  run: () => ReturnType<typeof layCourseRun>,
): readonly FieldEntry[] {
  return entries.flatMap(({ car, start, messages, source }): FieldEntry[] => {
    if (start.from !== 'course') return [{ car, start, messages, source: { path: source, joining: null } }];
    const ownCourse = start.course;
    const { route, lines } = run();
    const intervalOf = (o: (typeof route.occurrences)[number]) =>
      course.gates.intervals.find((i) => i.section === o.section)!;
    const joinings = route.occurrences.flatMap((o) =>
      intervalOf(o).joinings.map((j) => ({ o, j, s: routePosition(o, j.at.s, 0).s })),
    );
    const own = joinings.filter(({ j }) => j.courses.includes(ownCourse));
    requireAdmission(
      own.length > 0 && own[0]!.j.parting === null,
      'invalid_value',
      `${source}/start/course`,
      `${course.id} has no joining first bringing in ${ownCourse}'s road`,
    );
    return own.map((coming, k) => {
      const next = own[k + 1];
      const parting =
        next && route.occurrences.find((o) => o.section === next.j.parting && o.start > coming.s && o.start < next.s);
      requireAdmission(
        !next || parting !== undefined,
        'invalid_value',
        `${source}/start/course`,
        `Joining ${k + 1} of ${ownCourse}'s road on ${course.id}: it parts at no fork before it comes in again`,
      );
      const last = parting ? lines.stageAt(parting.start) : lines.count;
      return {
        car,
        start: Object.freeze({
          from: 'road' as const,
          stages: Object.freeze({
            first: lines.stageAt(coming.s),
            last,
            fork: parting
              ? route.occurrences.filter(
                  (o) => o.start <= parting.start && lines.stageAt(o.start) === last && o.section.parting,
                ).length
              : null,
          }),
          appears: Object.freeze({
            section: coming.o.section.id,
            at: coming.j.at.s,
            lane: coming.j.lane,
            offset: OWN_ROAD_OFFSET,
          }),
        }),
        messages:
          messages && (messages.join || (parting && messages.fork))
            ? Object.freeze({ join: messages.join, fork: parting ? messages.fork : null, onward: null })
            : null,
        source: { path: source, joining: k },
      };
    });
  });
}

/**
 * Place a field entry on its run, for its vehicle `width` wide: its stages lie in the run; an appearing entry has its
 * place in its first stage (`appearancePlace`); and one leaving at a fork leaves at a parting of its last stage, beyond
 * the place it appears at. The race reads the places alone, so where a competitor appears or leaves never depends on how
 * the run went. A diagnostic names the entry's place in its series document, and for an entry coming in at a joining of
 * its course, which joining.
 */
function placeOnRun(
  entry: FieldEntry,
  course: CompiledCourse,
  run: () => ReturnType<typeof layCourseRun>,
  width: number,
): PlacedEntry {
  const { start, source } = entry;
  // A CHASE rival, and one from the grid without stages, takes part throughout.
  if (start.from === 'chase' || start.stages === null)
    return Object.freeze({ ...entry, place: { stages: null, appears: null, leavesAt: null } });
  const { stages } = start,
    appears = start.from === 'road' ? start.appears : null;
  // An entry coming in at a joining has its stages from the course: the joining is what is wrong.
  const at = (value: string) =>
    source.joining === null ? `${source.path}/start/${value}` : `${source.path}/start/course`;
  const joining = source.joining === null ? '' : `joining ${source.joining + 1}: `;
  const { route, lines } = run();
  const { first, last, fork } = stages;
  requireAdmission(
    last <= lines.count,
    'invalid_value',
    at('stages/last'),
    `${joining}Every run of ${course.id} has ${lines.count} stages`,
  );
  let leavesAt: number | null = null;
  if (fork !== null) {
    const forks = route.occurrences.filter((o) => o.section.parting && lines.stageAt(o.start) === last);
    const parting = forks[fork - 1];
    if (!parting)
      throw new AdmissionError(
        'invalid_value',
        at('stages/fork'),
        `${joining}STAGE ${last} of ${course.id} holds ${forks.length} forks`,
      );
    leavesAt = parting.start;
  }
  let placed: PlannedAppearance | null = null;
  if (appears) {
    const place = appearancePlace(route, lines, appears, first, width);
    if ('field' in place)
      throw new AdmissionError(
        place.field === 'lane' ? 'unresolved_reference' : 'invalid_value',
        at(`appears/${place.field}`),
        `${joining}${course.id}: ${place.reason}`,
      );
    const { occurrence, lane, opening } = place;
    const closing = leavesAt ?? lines.line(last - 1)!.s;
    requireAdmission(
      opening < closing,
      'invalid_value',
      at('stages/fork'),
      `${joining}Fork ${fork} of STAGE ${last} of ${course.id} lies before the place the entry appears at`,
    );
    placed = Object.freeze({ offset: appears.offset, lane, from: occurrence.start, opening, closing });
  }
  return Object.freeze({ ...entry, place: { stages: Object.freeze({ first, last }), appears: placed, leavesAt } });
}
