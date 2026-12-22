import {
  admit,
  readonlyMap,
  requireAdmission,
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
import { playableLoudness } from '../audio/engine-chain.js';
import { MIX_SETTING_RANGES } from '../audio/sound-graph.js';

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

/** An engine loudness document's form: its procedure, and its entries as `readEntry` takes each. */
export function readEngineLoudnessForm<T>(input: unknown, readEntry: (item: unknown, at: string) => T) {
  const data = readDocument(
    input,
    ['format', 'version', 'procedureSha256', 'vehicles'],
    ENGINE_LOUDNESS_FORMAT.format,
    ENGINE_LOUDNESS_FORMAT.version,
  );
  return {
    procedureSha256: readString(data.procedureSha256, '/procedureSha256', SHA256_TEXT),
    vehicles: readArray(data.vehicles, '/vehicles', readEntry),
  };
}

/** One vehicle's entry: a loudness its engine plays at, whatever loudness the mix brings engines to. */
export function readEngineLoudnessEntry(item: unknown, at: string): EngineLoudnessEntry {
  const entry = readRecord(item, at, ['vehicleId', 'inputsSha256', 'lufs']);
  const lufs = readNumber(entry.lufs, `${at}/lufs`);
  requireAdmission(
    playableLoudness(lufs, MIX_SETTING_RANGES.engineDriveLufs),
    'invalid_value',
    `${at}/lufs`,
    `No engine plays at ${lufs} LUFS`,
  );
  return {
    vehicleId: readString(entry.vehicleId, `${at}/vehicleId`),
    inputsSha256: readString(entry.inputsSha256, `${at}/inputsSha256`, SHA256_TEXT),
    lufs,
  };
}

/**
 * Admit an engine loudness document for `sources`: every catalog vehicle once, in catalog order, with its inputs'
 * identity. Each vehicle's loudness by vehicle ID.
 */
export function readEngineLoudness(
  input: unknown,
  sources: EngineLoudnessSources,
  document = '',
): AdmissionResult<ReadonlyMap<string, number>> {
  return admit(document, () => {
    const { vehicles } = readEngineLoudnessForm(input, readEngineLoudnessEntry);
    const other = Array.from({ length: Math.max(vehicles.length, sources.length) }, (_, i) => i).find(
      (i) => vehicles[i]?.vehicleId !== sources[i]?.vehicleId || vehicles[i]?.inputsSha256 !== sources[i]?.inputsSha256,
    );
    requireAdmission(
      other === undefined,
      'invalid_value',
      `/vehicles/${other}`,
      sources[other!] ? `Expected ${sources[other!]!.vehicleId}, as it is now` : 'Expected no more vehicles',
    );
    return readonlyMap(new Map(vehicles.map(({ vehicleId, lufs }) => [vehicleId, lufs])));
  });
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
  return admitProduct(content, 'engine-loudness', ENGINE_LOUDNESS_ID, (value, document) =>
    readEngineLoudness(value, sources, document),
  );
}
