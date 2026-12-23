import { admit, requireAdmission, type AdmissionResult } from '../../src/core/admission.js';
import { courseBudgetLandmarks } from '../../src/content/course-time-budgets.js';
import {
  ENGINE_LOUDNESS_FORMAT,
  engineLoudnessSources,
  readEngineLoudnessEntry,
  readEngineLoudnessForm,
  type EngineLoudnessDocument,
  type EngineLoudnessEntry,
} from '../../src/content/engine-loudness.js';
import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import { racingLinesSha256, type RacingLineDocument } from '../../src/content/racing-line.js';
import { createRunVehicle, runVehicleSha256, type RunVehicle } from '../../src/content/run-vehicle.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import type { CompiledContent } from './compile-content.js';
import { MEASURED_PLACE } from './content-places.js';
import type { ContentStore } from './content-store.js';
import { ENGINE_LOUDNESS_PATH, engineLoudnessProcedureSha256 } from './engine-loudness.js';
import {
  REFERENCE_TIMES_FORMAT,
  admitted,
  crossingVehicleIds,
  measuringVehicles,
  racingLinePath,
  readReferenceEntry,
  readReferenceTimesForm,
  readSavedRacingLines,
  referenceTimesPath,
  sameIdentities,
  staleMeasurement,
  type SavedReferenceTimes,
  type SavedReferenceVehicle,
  type VehicleIdentity,
} from './measured-products.js';
import { procedureSha256 } from './procedure.js';
import { RACING_LINE_PROCEDURE } from './racing-line.js';
import { REFERENCE_RUN } from './reference-run.js';

/**
 * The one answer for each saved measured product, with its reason: it is kept as it is, rebuilt from the current values
 * it holds, measured (some of it), or removed. The measurement tool writes by it and delivery takes only what it keeps,
 * so neither judges a saved file another way.
 */
export interface PlannedProduct {
  /** The file under `content/`. */
  readonly path: string;
  readonly decision: 'keep' | 'rebuild' | 'measure' | 'remove';
  /** The first field that is not current, as a JSON Pointer, and why; both empty when it is kept. */
  readonly at: string;
  readonly reason: string;
  /** The vehicles measured for it; none for racing lines, which are solved whole. */
  readonly vehicles: readonly string[];
}

/** What of the compiled content the measured products are measured from. */
export type MeasuredContent = Pick<CompiledContent, 'definitions' | 'audio' | 'courses' | 'seriesClasses'>;

/** A vehicle as it is measured: its Run vehicle and that one's identity. */
export interface MeasuredVehicle extends VehicleIdentity {
  readonly vehicle: RunVehicle;
}

export interface PlanOptions {
  /** Take nothing saved as current. */
  readonly everything?: boolean;
  /**
   * Solve the racing lines of a course whose saved ones are not current, timed by `timing`; its reference times are
   * judged by them. Without it such lines are left to be solved, and those times are to be measured too.
   */
  readonly solve?: (course: CompiledCourse, timing: readonly MeasuredVehicle[]) => RacingLineDocument;
}

/**
 * Plan the measured products saved in `store` for `content`: every course's racing lines, the reference times of each
 * course a class with a clock runs, the engine loudness, and whatever else lies in their place. A plan reads each file
 * once and judges it: it writes nothing and measures nothing but the lines it is given to `solve`, and nothing saved,
 * whatever it is, stops it.
 */
export async function planMeasurement(
  store: ContentStore,
  content: MeasuredContent,
  { everything = false, solve }: PlanOptions = {},
) {
  const { definitions } = content;
  const names = new Set(await store.paths(MEASURED_PLACE));
  // The text of every byte saved, a byte order mark's too, which no file written here has.
  const saved = async (path: string) =>
    names.has(path) ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(await store.read(path)) : null;

  const vehicles = new Map<string, MeasuredVehicle>();
  for (const entry of definitions.vehicles) {
    const vehicleId = entry.compiledVehicle.id,
      vehicle = createRunVehicle(entry, definitions.driving);
    vehicles.set(vehicleId, { vehicleId, vehicleSha256: await runVehicleSha256(vehicle), vehicle });
  }
  const measuring = measuringVehicles(content.seriesClasses, [...vehicles.keys()]);
  const identified = (ids: readonly string[]) => ids.map((id) => vehicles.get(id)!);

  const lineSha256 = await procedureSha256(RACING_LINE_PROCEDURE),
    referenceSha256 = await procedureSha256(REFERENCE_RUN);
  const lines = new Map<string, JudgedFile<RacingLineDocument>>(),
    times = new Map<string, JudgedEntries<SavedReferenceVehicle, SavedReferenceTimes>>();
  for (const course of content.courses) {
    const timing = identified(measuring.racingLines.get(course.id) ?? []);
    const line = judgeFile(racingLinePath(course.id), await saved(racingLinePath(course.id)), everything, (input) =>
      admitted(readSavedRacingLines(course, lineSha256, timing, input)),
    );
    const document = line.document ?? solve?.(course, timing) ?? null;
    lines.set(course.id, { ...line, document });

    const candidates = measuring.referenceTimes.get(course.id);
    if (!candidates) continue;
    const linesSha256 = document && (await racingLinesSha256(document));
    const crossings = identified(crossingVehicleIds(course)).map(({ vehicleId, vehicleSha256 }) => ({
      vehicleId,
      vehicleSha256,
    }));
    const landmarks = courseBudgetLandmarks(course);
    times.set(
      course.id,
      judgeEntries({
        path: referenceTimesPath(course.id),
        text: await saved(referenceTimesPath(course.id)),
        everything,
        vehicles: candidates,
        readForm: readReferenceTimesForm,
        readEntry: readReferenceEntry,
        requireFile(file: Omit<ReturnType<typeof readReferenceTimesForm>, 'vehicles'>) {
          if (file.courseBuildSha256 !== course.identity.buildSha256)
            staleMeasurement('/courseBuildSha256', 'The course changed since its reference times were measured');
          if (file.procedureSha256 !== referenceSha256)
            staleMeasurement('/procedureSha256', 'The reference run changed since the reference times were measured');
          if (linesSha256 === null)
            staleMeasurement('/racingLinesSha256', 'The racing lines its runs drive are to be solved again');
          if (file.racingLinesSha256 !== linesSha256)
            staleMeasurement('/racingLinesSha256', 'The racing lines changed since the reference times were measured');
          if (!sameIdentities(file.crossings, crossings))
            staleMeasurement(
              '/crossings',
              "The crossing cars' vehicles changed since the reference times were measured",
            );
        },
        requireEntry({ vehicleId, vehicleSha256, after }, at) {
          if (vehicleSha256 !== vehicles.get(vehicleId)!.vehicleSha256)
            staleMeasurement(`${at}/vehicleSha256`, 'The vehicle changed since it was measured');
          requireAdmission(
            after.length === landmarks.length &&
              landmarks.every(({ gate, laps }, i) => after[i]![0] === gate.id && after[i]![1].length === laps),
            'invalid_value',
            `${at}/after`,
            "Expected a time for each of the course's gates and laps",
          );
        },
        build: withVehicles({
          ...REFERENCE_TIMES_FORMAT,
          courseBuildSha256: course.identity.buildSha256,
          procedureSha256: referenceSha256,
          racingLinesSha256: linesSha256!,
          crossings,
        }),
      }),
    );
  }

  const sources = new Map(
    (await engineLoudnessSources(definitions.vehicles, content.audio.control)).map((source) => [
      source.vehicleId,
      source.inputsSha256,
    ]),
  );
  const loudnessSha256 = await engineLoudnessProcedureSha256();
  const loudness: JudgedEntries<EngineLoudnessEntry, EngineLoudnessDocument> = judgeEntries({
    path: ENGINE_LOUDNESS_PATH,
    text: await saved(ENGINE_LOUDNESS_PATH),
    everything,
    vehicles: [...sources.keys()],
    readForm: readEngineLoudnessForm,
    readEntry: readEngineLoudnessEntry,
    requireFile(file: Omit<ReturnType<typeof readEngineLoudnessForm>, 'vehicles'>) {
      if (file.procedureSha256 !== loudnessSha256)
        staleMeasurement('/procedureSha256', 'The measurement changed since the engine loudness was measured');
    },
    requireEntry({ vehicleId, inputsSha256 }, at) {
      if (inputsSha256 !== sources.get(vehicleId))
        staleMeasurement(`${at}/inputsSha256`, "The vehicle's engine sound changed since it was measured");
    },
    build: withVehicles({ ...ENGINE_LOUDNESS_FORMAT, procedureSha256: loudnessSha256 }),
  });

  const files = [...lines.values(), ...times.values(), loudness].map(({ product }) => product);
  const owned = new Set(files.map(({ path }) => path));
  const unowned = [...names].filter((path) => !owned.has(path));
  return {
    products: [
      ...files,
      ...unowned.map((path): PlannedProduct => ({
        ...KEPT,
        path,
        decision: 'remove',
        reason: 'Nothing measured owns it',
      })),
    ],
    vehicles,
    /** Each vehicle's identity of what its loudness is measured from. */
    loudnessInputs: sources,
    /** The racing lines, and the reference times of each course a class with a clock runs, by course ID. */
    lines,
    times,
    loudness,
  };
}

/**
 * What a delivery takes of a plan: every product as the plan judged it, complete, or each that is not kept as saved,
 * with its reason.
 */
export type DeliverableProducts =
  | {
      readonly ok: true;
      readonly lines: ReadonlyMap<string, RacingLineDocument>;
      /** Each course's reference times by vehicle ID. */
      readonly times: ReadonlyMap<string, ReadonlyMap<string, SavedReferenceVehicle>>;
      readonly loudness: EngineLoudnessDocument;
    }
  | { readonly ok: false; readonly stale: readonly PlannedProduct[] };

export function deliverableProducts(plan: Awaited<ReturnType<typeof planMeasurement>>): DeliverableProducts {
  const stale = plan.products.filter(({ decision }) => decision !== 'keep');
  const lines = new Map<string, RacingLineDocument>();
  for (const [id, { document }] of plan.lines) if (document) lines.set(id, document);
  const times = new Map([...plan.times].map(([id, { kept }]) => [id, kept]));
  const loudness = plan.loudness.document;
  return stale.length || !loudness ? { ok: false, stale } : { ok: true, lines, times, loudness };
}

/** A saved file judged: its answer, its text as saved (null when absent), and its document while it is current. */
interface JudgedFile<D> {
  readonly product: PlannedProduct;
  readonly text: string | null;
  readonly document: D | null;
}

/** A saved file of one entry a vehicle judged, each entry on its own. */
interface JudgedEntries<E, D> extends JudgedFile<D> {
  /** Each vehicle's saved entry that reads as one, current or not: what a new measurement is compared with. */
  readonly previous: ReadonlyMap<string, E>;
  /** Each vehicle's saved entry that is current. */
  readonly kept: ReadonlyMap<string, E>;
  /** The file of the entries kept and those `measured`, by vehicle ID. */
  complete(measured: ReadonlyMap<string, E>): D;
}

const KEPT = Object.freeze({ decision: 'keep', at: '', reason: '', vehicles: [] } as const);
const REBUILT = Object.freeze({
  decision: 'rebuild',
  at: '',
  reason: 'It is not as its current values are saved: in its order, its form or with more than them',
} as const);

/** Judge a saved file measured whole: `read` admits its JSON value as it is current. */
function judgeFile<D>(
  path: string,
  text: string | null,
  everything: boolean,
  read: (input: unknown) => D,
): JudgedFile<D> {
  const current = admit('', () => read(everything ? measuredAgain() : savedValue(text)));
  if (!current.ok) return { product: { ...KEPT, path, ...measureFor(current) }, text, document: null };
  const document = current.value;
  return { product: { ...KEPT, path, ...(formatSavedJson(document) === text ? {} : REBUILT) }, text, document };
}

/**
 * Judge a saved file of one entry for each of `vehicles`, in order. The file's own identities are read first
 * (`requireFile`): when one is not current no entry is. Then each vehicle's entry is taken alone (`requireEntry`), so
 * what is wrong with one measures that vehicle and no other; a vehicle with two entries has none.
 */
function judgeEntries<F, E extends { readonly vehicleId: string }, D>({
  path,
  text,
  everything,
  vehicles,
  readForm,
  readEntry,
  requireFile,
  requireEntry,
  build,
}: {
  readonly path: string;
  readonly text: string | null;
  readonly everything: boolean;
  readonly vehicles: readonly string[];
  readonly readForm: (
    input: unknown,
    readRow: (item: unknown, at: string) => Row<E>,
  ) => F & { readonly vehicles: readonly Row<E>[] };
  readonly readEntry: (item: unknown, at: string) => E;
  readonly requireFile: (file: F) => void;
  readonly requireEntry: (entry: E, at: string) => void;
  readonly build: (entries: readonly E[]) => D;
}): JudgedEntries<E, D> {
  const form = admit('', () =>
    readForm(savedValue(text), (item, at) => ({
      at,
      vehicleId: (item as Partial<E> | null)?.vehicleId,
      entry: admit('', () => readEntry(item, at)),
    })),
  );
  const file = admit('', () => {
    if (everything) measuredAgain();
    requireFile(admitted(form));
  });
  const rows = new Map<unknown, Row<E> | 'twice'>();
  for (const row of form.ok ? form.value.vehicles : [])
    rows.set(row.vehicleId, rows.has(row.vehicleId) ? 'twice' : row);
  const kept = new Map<string, E>(),
    previous = new Map<string, E>(),
    due: string[] = [];
  let first: AdmissionResult<unknown> | null = null;
  for (const id of vehicles) {
    const row = rows.get(id);
    if (row && row !== 'twice' && row.entry.ok) previous.set(id, row.entry.value);
    const current = admit('', () => {
      admitted(file);
      if (!row) return staleMeasurement('/vehicles', `${id} has no entry`);
      if (row === 'twice') return staleMeasurement('/vehicles', `${id} has more than one entry`);
      const entry = admitted(row.entry);
      requireEntry(entry, row.at);
      return entry;
    });
    if (current.ok) kept.set(id, current.value);
    else {
      due.push(id);
      first ??= current;
    }
  }
  const complete = completed(vehicles, kept, build);
  const judged = { text, previous, kept, complete };
  if (first) return { product: { path, ...measureFor(first), vehicles: due }, ...judged, document: null };
  const document = complete(new Map());
  return { product: { ...KEPT, path, ...(formatSavedJson(document) === text ? {} : REBUILT) }, ...judged, document };
}

/** One entry of a saved file as it lies there, read on its own. */
interface Row<E> {
  readonly at: string;
  readonly vehicleId: unknown;
  readonly entry: AdmissionResult<E>;
}

const measuredAgain = () => staleMeasurement('', 'Everything is measured again');

/** The JSON value saved as `text`. */
function savedValue(text: string | null): unknown {
  if (text === null) return staleMeasurement('', 'It is absent');
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return staleMeasurement('', 'It is not JSON');
  }
}

/** Measured again, for the first thing found not current. */
function measureFor(read: AdmissionResult<unknown>) {
  const { path: at, message: reason } = read.ok ? { path: '', message: '' } : read.diagnostics[0]!;
  return { decision: 'measure', at, reason } as const;
}

// These two hold what they are given alone, and so none of the compiled content the plan read.
const withVehicles =
  <H, E>(header: H) =>
  (vehicles: readonly E[]) => ({ ...header, vehicles });
const completed =
  <E, D>(vehicles: readonly string[], kept: ReadonlyMap<string, E>, build: (entries: readonly E[]) => D) =>
  (measured: ReadonlyMap<string, E>) =>
    build(vehicles.map((id) => measured.get(id) ?? kept.get(id)!));
