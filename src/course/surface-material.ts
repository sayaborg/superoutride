import {
  admit,
  deepFreeze,
  readDocument,
  readIdentified,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';

export interface SurfaceMaterial {
  readonly id: string;
  readonly gripFactor: number;
  readonly rollingResistance: number;
  /** The mass of a cubic metre of it, kg/m³, for a material a tire pushes aside where it lies as a tread; absent else. */
  readonly density?: number;
}

/**
 * The depth of the layer a tread of each material lies in, metres, which a tire pushes aside: provisional (K decides
 * them in DEV, [Calibration values](../../docs/calibration.md#treads)); a material not named lies at depth 0.
 */
export const TREAD_DEPTH: Readonly<Record<string, number>> = Object.freeze({
  WATER: 0.01,
  SAND: 0.02,
  SNOW: 0.05,
  DIRT: 0.01,
  OIL: 0.002,
  GRASS: 0,
});

/**
 * The width a tire pushes a tread's layer aside over, metres, one value for every tire (the vehicles' data have no tire
 * width): provisional ([Calibration values](../../docs/calibration.md#treads)).
 */
export const TREAD_TIRE_WIDTH = 0.25;

// The depths treads lie at now: TREAD_DEPTH's, or DEV's.
let treadDepths: Readonly<Record<string, number>> = TREAD_DEPTH;

/** The depth a tread of `material` lies at now, metres. */
export function treadDepth(material: SurfaceMaterial): number {
  return treadDepths[material.id] ?? 0;
}

/** DEV's depths, material by material (TREAD_DEPTH's again when `depths` is null). */
export function setTreadDepths(depths: Readonly<Record<string, number>> | null): void {
  treadDepths = depths ?? TREAD_DEPTH;
}

export interface SurfaceMaterialDocument {
  readonly format: 'superoutride.surface-materials';
  readonly version: 4;
  readonly materials: readonly SurfaceMaterial[];
}

export interface SurfaceMaterialCatalog {
  readonly source: SurfaceMaterialDocument;
  /** SHA-256 of the delivered document, supplied by its catalog. */
  readonly sha256: string;
  get(id: string): SurfaceMaterial | undefined;
}

const MATERIAL_ID = { pattern: /^[A-Za-z0-9_-]+$/, patternMessage: 'Expected a stable ID using A-Z, a-z, 0-9, _ or -' };

/** Compile one surface-material document into its immutable catalog. */
export function compileSurfaceMaterialDocument(
  value: unknown,
  document: string,
  sha256: string,
): AdmissionResult<SurfaceMaterialCatalog> {
  return admit(document, () => {
    const root = readDocument(value, ['format', 'version', 'materials'], 'superoutride.surface-materials', 4);
    requireAdmission(
      Array.isArray(root.materials) && root.materials.length > 0,
      Array.isArray(root.materials) ? 'invalid_value' : 'invalid_shape',
      '/materials',
      'Expected a nonempty array of materials',
    );
    const materials = readIdentified(root.materials, '/materials', (item, path) => {
      const material = readRecord(item, path, [
        'id',
        'gripFactor',
        'rollingResistance',
        ...(item !== null && typeof item === 'object' && 'density' in item ? ['density'] : []),
      ]);
      return Object.freeze({
        id: readString(material.id, `${path}/id`, MATERIAL_ID),
        gripFactor: readNumber(material.gripFactor, `${path}/gripFactor`, { min: 0 }),
        rollingResistance: readNumber(material.rollingResistance, `${path}/rollingResistance`, { min: 0 }),
        ...(material.density !== undefined && {
          density: readNumber(material.density, `${path}/density`, { min: 0, exclusiveMin: true }),
        }),
      });
    });
    const source = deepFreeze({
      format: 'superoutride.surface-materials' as const,
      version: 4 as const,
      materials,
    });
    const table = new Map(source.materials.map((material) => [material.id, material]));
    return Object.freeze({
      source,
      sha256,
      get(materialId: string) {
        return table.get(materialId);
      },
    });
  });
}
