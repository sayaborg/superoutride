import {
  admit,
  readDocument,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../../src/core/admission.js';
import { authoredDocumentSource, type DocumentSource } from '../../src/content/document-catalog.js';
import {
  compileVehicleMechanicsDocument,
  type VehicleMechanicsDocument,
} from '../../src/vehicle/definition-document.js';

export const VEHICLE_TUNE_FORMAT = 'superoutride.vehicle-tune';
export const VEHICLE_TUNE_VERSION = 1;
/** What a tune may give of its own: these of the mechanics, and these of their powertrain; the rest is its base's. */
const TUNED = ['wheelSlip', 'tire', 'rearBrakeTorqueMax'] as const;
const TUNED_POWERTRAIN = ['finalDriveRatio', 'torqueCurve'] as const;

/**
 * The vehicles' mechanics documents complete, in their order: a complete one as it is, and a tune, its
 * base (a complete document among them) with the tune's values in place of the base's. The base's other values are the
 * tune's, so a change to the base is a change to the tune too. A tune is delivered complete under its own ID, its
 * values in the mechanics document's own order, and the game never reads a tune.
 */
export async function completeVehicleMechanics(
  sources: readonly DocumentSource[],
): Promise<AdmissionResult<readonly DocumentSource[]>> {
  const complete: DocumentSource[] = [];
  for (const source of sources) {
    const completed = await completeMechanics(source, (id) => sources.find((candidate) => candidate.id === id) ?? null);
    if (!completed.ok) return completed;
    complete.push(completed.value);
  }
  return Object.freeze({ ok: true as const, value: Object.freeze(complete) });
}

/** One vehicle's mechanics document complete (`completeVehicleMechanics`), a tune's base found by `find`, null for none. */
export async function completeMechanics(
  source: DocumentSource,
  find: (id: string) => DocumentSource | null | Promise<DocumentSource | null>,
): Promise<AdmissionResult<DocumentSource>> {
  if (!isTune(source.value)) return Object.freeze({ ok: true as const, value: source });
  const tune = admit(source.path, () => readTune(source.value));
  if (!tune.ok) return tune;
  const found = await find(tune.value.base);
  const base = admit(source.path, () => tuneBase(tune.value.base, found));
  if (!base.ok) return base;
  const admittedBase = compileVehicleMechanicsDocument(base.value.value, base.value.id, base.value.path, null);
  if (!admittedBase.ok) return admittedBase;
  // The merged document's pointers are the tune's own, where its values stand.
  const admitted = compileVehicleMechanicsDocument(
    tunedMechanics(tune.value, admittedBase.value.source),
    source.id,
    source.path,
    null,
  );
  if (!admitted.ok) return admitted;
  return Object.freeze({
    ok: true as const,
    value: await authoredDocumentSource(source.id, source.path, admitted.value.source),
  });
}

const isTune = (value: unknown) =>
  typeof value === 'object' && value !== null && (value as { format?: unknown }).format === VEHICLE_TUNE_FORMAT;
const present = <K extends string>(value: unknown, keys: readonly K[]) =>
  keys.filter((key) => typeof value === 'object' && value !== null && Object.hasOwn(value, key));

/**
 * A tune's fields, each one it may give and no other: `wheelSlip`, `tire` and `rearBrakeTorqueMax` whole, and of its
 * `powertrain`, `finalDriveRatio` and `torqueCurve`.
 */
function readTune(value: unknown) {
  const own = present(value, [...TUNED, 'powertrain'] as const);
  const tune = readDocument(value, ['format', 'version', 'base', ...own], VEHICLE_TUNE_FORMAT, VEHICLE_TUNE_VERSION);
  return {
    base: readString(tune.base, '/base'),
    mechanics: Object.fromEntries(present(tune, TUNED).map((key) => [key, tune[key]])),
    powertrain: own.includes('powertrain') ? readRecord(tune.powertrain, '/powertrain', [], TUNED_POWERTRAIN) : {},
  };
}

/** The complete mechanics document a tune names as its base: one step, so no tune is another tune's or its own. */
function tuneBase(base: string, source: DocumentSource | null): DocumentSource {
  requireAdmission(!!source, 'unresolved_reference', '/base', `Unknown vehicle mechanics: ${base}`);
  requireAdmission(
    !isTune(source!.value),
    'invalid_value',
    '/base',
    `Expected a complete mechanics document, not the tune ${base}`,
  );
  return source!;
}

/** The admitted base's values with the tune's in their place, before the mechanics' own admission. */
function tunedMechanics(
  { mechanics, powertrain }: ReturnType<typeof readTune>,
  base: VehicleMechanicsDocument,
): Record<string, unknown> {
  return { ...base, ...mechanics, powertrain: { ...base.powertrain, ...powertrain } };
}
