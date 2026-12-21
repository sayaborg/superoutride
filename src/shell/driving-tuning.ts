import type { DrivingDefinition, DrivingDocument } from '../vehicle/driving-definition.js';
import type { VehicleMechanicsDocument } from '../vehicle/definition-document.js';
import type { WheelSlipProtection } from '../vehicle/physics/torque-protection.js';

/**
 * DEV tuning of the game-wide driving definition and the player vehicle's own tire, grip balance and wheel slip, in
 * their saved units. Only author-facing design values are listed; numerical margins (fuel-cut and clutch-lock idle
 * margins) stay file-only.
 */
export type DrivingTuningGroup = 'STEERING' | 'PEDALS' | 'TIRES' | 'POWERTRAIN' | 'RIVALS' | 'CONTACT';

/**
 * The two documents DEV tunes: the game-wide driving definition and the player vehicle's mechanics. TIRES and the wheel
 * slip switch tune the vehicle's own tire and wheel slip where its mechanics give them, as its model uses them, else
 * the driving definition's; LS is always the driving definition's and BAL always the vehicle's; every other value is
 * the driving definition's.
 */
export interface TuningDocuments {
  readonly driving: DrivingDocument;
  readonly mechanics: VehicleMechanicsDocument;
}

/** Which document holds the tire or the wheel slip switches DEV tunes. */
export function tuningOwner(documents: TuningDocuments, key: 'tire' | 'wheelSlip'): 'VEHICLE' | 'DRIVING' {
  return documents.mechanics[key] === undefined ? 'DRIVING' : 'VEHICLE';
}

interface NumericTuningItem {
  readonly id: string;
  readonly group: DrivingTuningGroup;
  /** Short label shared by DEV buttons and HUD. */
  readonly label: string;
  readonly description: string;
  readonly unit: string;
  /** Grid in integer ticks of 1/scale definition units: min, max and step are ticks. */
  readonly scale: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Displayed as a percentage of the definition value. */
  readonly percent?: boolean;
  read(documents: TuningDocuments): number;
  write(documents: TuningDocuments, value: number): TuningDocuments;
}

const item = (value: NumericTuningItem): NumericTuningItem => Object.freeze(value);
/** A driving definition value: read and written in the driving document. */
const driving = (
  read: (d: DrivingDefinition) => number,
  write: (d: DrivingDocument, value: number) => DrivingDocument,
) => ({
  read: (documents: TuningDocuments) => read(documents.driving),
  write: (documents: TuningDocuments, value: number): TuningDocuments => ({
    ...documents,
    driving: write(documents.driving, value),
  }),
});
const tire = (key: keyof DrivingDefinition['tire']) => ({
  read: ({ driving, mechanics }: TuningDocuments) => (mechanics.tire ?? driving.tire)[key],
  write: (documents: TuningDocuments, value: number): TuningDocuments => {
    const { driving, mechanics } = documents;
    return mechanics.tire === undefined
      ? { ...documents, driving: { ...driving, tire: { ...driving.tire, [key]: value } } }
      : { ...documents, mechanics: { ...mechanics, tire: { ...mechanics.tire, [key]: value } } };
  },
});
/** A vehicle value: read and written in the player vehicle's mechanics document, `fallback` where it gives none. */
const vehicle = (key: 'gripBalance', fallback: number) => ({
  read: ({ mechanics }: TuningDocuments) => mechanics[key] ?? fallback,
  write: (documents: TuningDocuments, value: number): TuningDocuments => ({
    ...documents,
    mechanics: { ...documents.mechanics, [key]: value },
  }),
});
const pedal = (pedalKey: 'throttle' | 'brake', key: 'applySeconds' | 'releaseSeconds') =>
  driving(
    (d) => d[pedalKey][key],
    (d, value) => ({ ...d, [pedalKey]: { ...d[pedalKey], [key]: value } }),
  );
const rival = (key: keyof DrivingDefinition['roles']['rival']) =>
  driving(
    (d) => d.roles.rival[key],
    (d, value) => ({ ...d, roles: { ...d.roles, rival: { ...d.roles.rival, [key]: value } } }),
  );
const bodyContact = (key: keyof DrivingDefinition['bodyContact']) =>
  driving(
    (d) => d.bodyContact[key],
    (d, value) => ({ ...d, bodyContact: { ...d.bodyContact, [key]: value } }),
  );
const field = <K extends keyof DrivingDefinition>(key: K) =>
  driving(
    (d) => d[key] as number,
    (d, value) => ({ ...d, [key]: value }),
  );

/** One registry for DEV buttons, HUD lines and step positions. */
const DRIVING_TUNING_ITEMS: readonly NumericTuningItem[] = Object.freeze([
  item({
    id: 'M',
    group: 'STEERING',
    label: 'M',
    description: 'mechanical road-wheel rack bound',
    unit: '°',
    scale: 1,
    min: 50,
    max: 80,
    step: 5,
    ...field('maxRoadWheelSteerDegrees'),
  }),
  item({
    id: 'ACT',
    group: 'STEERING',
    label: 'ACT',
    description: 'symmetric steering traversal time',
    unit: 's',
    scale: 1000,
    min: 200,
    max: 400,
    step: 25,
    ...field('steeringTraversalSeconds'),
  }),
  item({
    id: 'THR+',
    group: 'PEDALS',
    label: 'THR+',
    description: 'throttle apply time',
    unit: 's',
    scale: 1000,
    min: 50,
    max: 500,
    step: 25,
    ...pedal('throttle', 'applySeconds'),
  }),
  item({
    id: 'THR-',
    group: 'PEDALS',
    label: 'THR-',
    description: 'throttle release time',
    unit: 's',
    scale: 1000,
    min: 25,
    max: 500,
    step: 25,
    ...pedal('throttle', 'releaseSeconds'),
  }),
  item({
    id: 'BRK+',
    group: 'PEDALS',
    label: 'BRK+',
    description: 'brake apply time',
    unit: 's',
    scale: 1000,
    min: 50,
    max: 500,
    step: 25,
    ...pedal('brake', 'applySeconds'),
  }),
  item({
    id: 'BRK-',
    group: 'PEDALS',
    label: 'BRK-',
    description: 'brake release time',
    unit: 's',
    scale: 1000,
    min: 25,
    max: 500,
    step: 25,
    ...pedal('brake', 'releaseSeconds'),
  }),
  item({
    id: 'G',
    group: 'TIRES',
    label: 'G',
    description: 'tire grip, the force bound over the load',
    unit: '',
    scale: 100,
    min: 50,
    max: 400,
    step: 5,
    ...tire('grip'),
  }),
  item({
    id: 'C',
    group: 'TIRES',
    label: 'C',
    description: 'tire stiffness, the force over the load at unit slip',
    unit: '',
    scale: 1,
    min: 10,
    max: 150,
    step: 1,
    ...tire('stiffness'),
  }),
  item({
    id: 'SR',
    group: 'TIRES',
    label: 'SR',
    description: 'force sliding far past the peak, over the peak force',
    unit: '',
    scale: 100,
    min: 50,
    max: 100,
    step: 1,
    ...tire('slidingRatio'),
  }),
  item({
    id: 'LS',
    group: 'TIRES',
    label: 'LS',
    description: 'game-wide tire load sensitivity',
    unit: '',
    scale: 100,
    min: 0,
    max: 50,
    step: 1,
    ...field('tireLoadSensitivity'),
  }),
  item({
    id: 'BAL',
    group: 'TIRES',
    label: 'BAL',
    description: "the vehicle's grip balance: front grip × (1 − BAL), rear × (1 + BAL)",
    unit: '',
    scale: 100,
    min: -10,
    max: 20,
    step: 1,
    ...vehicle('gripBalance', 0),
  }),
  item({
    id: 'FMEP0',
    group: 'POWERTRAIN',
    label: 'FMEP0',
    description: 'friction mean effective pressure at idle',
    unit: 'bar',
    scale: 10,
    min: 5,
    max: 30,
    step: 1,
    ...field('idleFrictionMeanEffectivePressureBar'),
  }),
  item({
    id: 'FMEP1',
    group: 'POWERTRAIN',
    label: 'FMEP1',
    description: 'friction mean effective pressure at redline',
    unit: 'bar',
    scale: 10,
    min: 10,
    max: 50,
    step: 1,
    ...field('redlineFrictionMeanEffectivePressureBar'),
  }),
  item({
    id: 'J',
    group: 'POWERTRAIN',
    label: 'J',
    description: 'engine inertia per litre (kg m²/L)',
    unit: '',
    scale: 1000,
    min: 10,
    max: 100,
    step: 5,
    ...field('engineInertiaKilogramSquareMetersPerLitre'),
  }),
  item({
    id: 'ETA',
    group: 'POWERTRAIN',
    label: 'ETA',
    description: 'driveline efficiency',
    unit: '',
    scale: 100,
    min: 70,
    max: 100,
    step: 1,
    ...field('drivelineEfficiency'),
  }),
  item({
    id: 'CLU',
    group: 'POWERTRAIN',
    label: 'CLU',
    description: 'clutch capacity factor (× maximum curve torque)',
    unit: '×',
    scale: 10,
    min: 11,
    max: 30,
    step: 1,
    ...field('clutchCapacityFactor'),
  }),
  item({
    id: 'ULVL',
    group: 'RIVALS',
    label: 'ULVL',
    description: 'rival driving utilization level with the player',
    unit: '',
    scale: 100,
    min: 30,
    max: 100,
    step: 1,
    ...rival('utilization'),
  }),
  item({
    id: 'UMIN',
    group: 'RIVALS',
    label: 'UMIN',
    description: 'rival driving utilization at the span ahead of the player',
    unit: '',
    scale: 100,
    min: 30,
    max: 100,
    step: 1,
    ...rival('leastUtilization'),
  }),
  item({
    id: 'UMAX',
    group: 'RIVALS',
    label: 'UMAX',
    description: 'rival driving utilization at the span behind the player',
    unit: '',
    scale: 100,
    min: 30,
    max: 100,
    step: 1,
    ...rival('mostUtilization'),
  }),
  item({
    id: 'SPAN',
    group: 'RIVALS',
    label: 'SPAN',
    description: 'rival distance from the player at which its utilization reaches a bound',
    unit: 'm',
    scale: 1,
    min: 20,
    max: 1000,
    step: 10,
    ...rival('spanMeters'),
  }),
  item({
    id: 'RESP',
    group: 'RIVALS',
    label: 'RESP',
    description: 'rival utilization response time constant',
    unit: 's',
    scale: 10,
    min: 5,
    max: 300,
    step: 5,
    ...rival('responseSeconds'),
  }),
  // Every grid point is stable at the 1/60 s step (the model admits the body contact's stability).
  item({
    id: 'BCF',
    group: 'CONTACT',
    label: 'BCF',
    description: 'body contact natural frequency',
    unit: 'Hz',
    scale: 10,
    min: 10,
    max: 60,
    step: 5,
    ...bodyContact('frequencyHertz'),
  }),
  item({
    id: 'BCZ',
    group: 'CONTACT',
    label: 'BCZ',
    description: 'body contact damping ratio',
    unit: '',
    scale: 10,
    min: 2,
    max: 15,
    step: 1,
    ...bodyContact('dampingRatio'),
  }),
  item({
    id: 'BWF',
    group: 'CONTACT',
    label: 'BWF',
    description: 'course limit friction, as a fraction of the push',
    unit: '',
    scale: 100,
    min: 0,
    max: 100,
    step: 5,
    ...bodyContact('barrierFriction'),
  }),
]);

export const DRIVING_TUNING_GROUPS: readonly DrivingTuningGroup[] = Object.freeze([
  'STEERING',
  'PEDALS',
  'TIRES',
  'POWERTRAIN',
  'RIVALS',
  'CONTACT',
]);

// Integer grid ticks: tolerance for decimal definition values converted to ticks (e.g. 0.325*1000).
const TICK_TOLERANCE = 1e-9;

/**
 * One grid step from any finite value: +1 moves to the smallest grid value above it, -1 to the largest
 * below it, wrapping from the last to the first grid value and back, including from outside the range.
 * The grid only places steps; the documents' compilers admit the result. Its documents are unadmitted saved forms.
 */
export function stepDrivingTuning(documents: TuningDocuments, id: string, direction: -1 | 1): TuningDocuments {
  const entry = tuningItem(id);
  const last = (entry.max - entry.min) / entry.step;
  const ticks = entry.read(documents) * entry.scale;
  let index =
    direction > 0
      ? Math.max(0, Math.floor((ticks + TICK_TOLERANCE - entry.min) / entry.step) + 1)
      : Math.min(last, Math.ceil((ticks - TICK_TOLERANCE - entry.min) / entry.step) - 1);
  if (index > last) index = 0;
  if (index < 0) index = last;
  return entry.write(documents, (entry.min + index * entry.step) / entry.scale);
}

/** The wheel slip protection DEV tunes, the vehicle's own or the driving definition's. */
export function tunedWheelSlip({ driving, mechanics }: TuningDocuments): Readonly<WheelSlipProtection> {
  return mechanics.wheelSlip ?? driving.wheelSlip;
}

/**
 * Wheel slip protection's two sides are two switches, TCS and MSR (`drive`) and ABS (`brake`), in the document that
 * holds them.
 */
export function toggleDrivingWheelSlip(documents: TuningDocuments, side: keyof WheelSlipProtection): TuningDocuments {
  const tuned = tunedWheelSlip(documents);
  const wheelSlip = { ...tuned, [side]: !tuned[side] };
  return tuningOwner(documents, 'wheelSlip') === 'VEHICLE'
    ? { ...documents, mechanics: { ...documents.mechanics, wheelSlip } }
    : { ...documents, driving: { ...documents.driving, wheelSlip } };
}

export function formatDrivingTuningValue(id: string, documents: TuningDocuments): string {
  const entry = tuningItem(id);
  const value = entry.read(documents);
  // Grid values use the grid's decimals; any other value is shown exactly, never rounded onto the grid.
  if (entry.percent) {
    const percent = Number((value * 100).toFixed(2));
    return `${percent / 100 === value ? percent : Number((value * 100).toPrecision(15))}%`;
  }
  // Ticks fix the decimals; millisecond grids drop a trailing zero (0.30 s, 0.325 s).
  const text = value.toFixed(Math.round(Math.log10(entry.scale)));
  if (Number(text) !== value) return `${value}${entry.unit}`;
  return `${entry.scale >= 1000 && text.endsWith('0') ? text.slice(0, -1) : text}${entry.unit}`;
}

export function drivingTuningItems(group: DrivingTuningGroup): readonly NumericTuningItem[] {
  return DRIVING_TUNING_ITEMS.filter((entry) => entry.group === group);
}

function tuningItem(id: string): NumericTuningItem {
  const entry = DRIVING_TUNING_ITEMS.find((candidate) => candidate.id === id);
  if (!entry) throw new RangeError(`unknown DEV tuning item: ${id}`);
  return entry;
}
