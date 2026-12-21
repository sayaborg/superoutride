import {
  AdmissionError,
  admit,
  readonlyMap,
  type AdmissionDiagnostic,
  readArray,
  readDocument,
  readNumber,
  readRecord,
  readString,
  type AdmissionResult,
} from '../core/admission.js';
import { SHA256_TEXT } from '../core/content-digest.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import type { ContentDelivery } from './content-delivery.js';
import { admitProduct } from './delivered-product.js';
import { dataDigest } from '../core/data-digest.js';
import type { ControlSettings } from '../audio/audio-settings.js';

/**
 * The engine loudness: each vehicle's measured integrated loudness (LUFS) of its engine's compressed sound, before its
 * gain and soft clip, with the identity of what it was measured from. Saved under `content/` by the measurement tool
 * and delivered as saved.
 */
export const ENGINE_LOUDNESS_FORMAT = Object.freeze({ format: 'superoutride.engine-loudness', version: 7 } as const);
/** The one engine loudness document's identifier: its file name and manifest ID. */
export const ENGINE_LOUDNESS_ID = 'default';

export interface EngineLoudnessEntry {
  readonly vehicleId: string;
  /** The identity of what its measurement reads (`engineLoudnessInputs`). */
  readonly inputsSha256: string;
  /** Its engine's loudness (LUFS). */
  readonly lufs: number;
}

export interface EngineLoudnessDocument {
  readonly format: typeof ENGINE_LOUDNESS_FORMAT.format;
  readonly version: typeof ENGINE_LOUDNESS_FORMAT.version;
  /** The measurement procedure's identity. */
  readonly procedureSha256: string;
  /** Every catalog vehicle once, in catalog order. */
  readonly vehicles: readonly EngineLoudnessEntry[];
}

/** What a measurement is current for: each catalog vehicle's inputs' identity, in catalog order. */
export type EngineLoudnessSources = readonly Omit<EngineLoudnessEntry, 'lufs'>[];

/**
 * The identity of what a vehicle's engine loudness measurement reads (`dataDigest`): its engine sound's acoustic values
 * (not its ID, document identity or notes), its idle and redline engine speeds and the audio's observation window. A
 * change of anything else of the vehicle, its sound's document or the audio settings measures nothing again.
 */
export function engineLoudnessInputs(
  vehicle: CompiledVehicleDefinition,
  control: Pick<ControlSettings, 'observationSeconds'>,
): Promise<string> {
  const { idleRpm, redlineRpm } = vehicle.compiledVehicle.powertrain;
  return dataDigest(
    { sound: vehicle.sound, idleRpm, redlineRpm, observationSeconds: control.observationSeconds },
    { leave: (owner, key) => owner === vehicle.sound && SOUND_OUTSIDE.has(key) },
  );
}

const SOUND_OUTSIDE = new Set(['id', 'sha256', 'metadata']);

export async function engineLoudnessSources(
  vehicles: readonly CompiledVehicleDefinition[],
  control: Pick<ControlSettings, 'observationSeconds'>,
): Promise<EngineLoudnessSources> {
  const sources = [];
  for (const vehicle of vehicles)
    sources.push({ vehicleId: vehicle.compiledVehicle.id, inputsSha256: await engineLoudnessInputs(vehicle, control) });
  return sources;
}

/** Refuse a document measured from other sources: delivery's `invalid_value`; the build passes its stale diagnostic. */
type Mismatch = (path: string, reason: string) => never;
const invalid: Mismatch = (path, reason) => {
  throw new AdmissionError('invalid_value', path, reason);
};

/**
 * Admit an engine loudness document for `sources`: every catalog vehicle once in catalog order with its inputs'
 * identity; `procedureSha256`, when given, is the measurement's. Each mismatch is refused through `mismatch`. Returns
 * each vehicle's loudness by vehicle ID, and in `current` each entry's that is current by itself (the measurement
 * plan's: none when the procedure is not).
 */
export function readEngineLoudness(
  input: unknown,
  sources: EngineLoudnessSources,
  document = '',
  { procedureSha256 = null, mismatch = invalid }: { procedureSha256?: string | null; mismatch?: Mismatch } = {},
): { readonly whole: AdmissionResult<ReadonlyMap<string, number>>; readonly current: ReadonlyMap<string, number> } {
  const current = new Map<string, number>();
  const whole = admit(document, () => {
    const data = readDocument(
      input,
      ['format', 'version', 'procedureSha256', 'vehicles'],
      ENGINE_LOUDNESS_FORMAT.format,
      ENGINE_LOUDNESS_FORMAT.version,
    );
    const procedure = readString(data.procedureSha256, '/procedureSha256', SHA256_TEXT);
    if (procedureSha256 !== null && procedure !== procedureSha256)
      mismatch('/procedureSha256', 'The engine loudness procedure changed since it was measured');
    const entries = readArray(data.vehicles, '/vehicles', (item, at) => {
      const entry = readRecord(item, at, ['vehicleId', 'inputsSha256', 'lufs']);
      return { at, entry, vehicleId: readString(entry.vehicleId, `${at}/vehicleId`) };
    });
    // Each entry current by itself: its vehicle's, with its inputs' identity and a loudness.
    const failed: AdmissionDiagnostic<string>[] = [];
    for (const { at, entry, vehicleId } of entries) {
      const source = sources.find((candidate) => candidate.vehicleId === vehicleId);
      if (!source) continue;
      const read = admit('', () => {
        if (readString(entry.inputsSha256, `${at}/inputsSha256`, SHA256_TEXT) !== source.inputsSha256)
          mismatch(`${at}/inputsSha256`, `What ${vehicleId}'s engine loudness is measured from changed since`);
        return readNumber(entry.lufs, `${at}/lufs`);
      });
      if (read.ok) current.set(vehicleId, read.value);
      else failed.push(read.diagnostics[0]!);
    }
    if (failed.length) throw new AdmissionError(failed[0]!.code, failed[0]!.path, failed[0]!.message);
    if (
      entries.length !== sources.length ||
      entries.some(({ vehicleId }, index) => vehicleId !== sources[index]!.vehicleId)
    )
      mismatch('/vehicles', `Expected the catalog's vehicles, ${sources.map((v) => v.vehicleId).join(', ')}`);
    return readonlyMap(current);
  });
  return { whole, current };
}

/**
 * The delivered engine loudness of the catalog's `vehicles`, observed as `control` says, or null for a
 * delivery without it (the workbench's build while measurements are stale), whose engines are not levelled.
 */
export async function loadEngineLoudness(
  content: ContentDelivery,
  vehicles: readonly CompiledVehicleDefinition[],
  control: Pick<ControlSettings, 'observationSeconds'>,
): Promise<ReadonlyMap<string, number> | null> {
  if (!content.manifest.files.some((file) => file.kind === 'engine-loudness')) return null;
  const sources = await engineLoudnessSources(vehicles, control);
  return admitProduct(
    content,
    'engine-loudness',
    ENGINE_LOUDNESS_ID,
    (value, document) => readEngineLoudness(value, sources, document).whole,
  );
}
