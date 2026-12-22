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
  /** The layer it lies in as a tread, for a material a tire pushes aside; absent else. */
  readonly tread?: TreadLayer;
}

/**
 * The layer a tread lies in, which a tire pushes aside: its depth, metres, and its mass a cubic metre, kg/m³
 * ([Calibration values](../../docs/calibration.md#treads)).
 */
export interface TreadLayer {
  readonly depth: number;
  readonly density: number;
}

/**
 * The width a tire pushes a tread's layer aside over, metres, one value for every tire (the vehicles' data have no tire
 * width): provisional ([Calibration values](../../docs/calibration.md#treads)).
 */
export const TREAD_TIRE_WIDTH = 0.25;

// DEV's layers, by material ID; the others are the materials' own.
let devLayers: ReadonlyMap<string, TreadLayer> = new Map();

/** The layer a tread of `material` lies in now, or null: its own, or DEV's. */
export function treadLayer(material: SurfaceMaterial): TreadLayer | null {
  return devLayers.get(material.id) ?? material.tread ?? null;
}

/** DEV's layers, by material ID: a material without one lies in its own. */
export function setTreadLayers(layers: ReadonlyMap<string, TreadLayer>): void {
  devLayers = layers;
}

export interface SurfaceMaterialDocument {
  readonly format: 'superoutride.surface-materials';
  readonly version: 5;
  readonly materials: readonly SurfaceMaterial[];
}

export interface SurfaceMaterialCatalog {
  readonly source: SurfaceMaterialDocument;
  /** SHA-256 of the delivered document, supplied by its catalog. */
  readonly sha256: string;
  get(id: string): SurfaceMaterial | undefined;
}

const MATERIAL_ID = { pattern: /^[A-Za-z0-9_-]+$/, patternMessage: 'Expected a stable ID using A-Z, a-z, 0-9, _ or -' };

function readTreadLayer(value: unknown, path: string): TreadLayer {
  const layer = readRecord(value, path, ['depth', 'density']);
  return Object.freeze({
    depth: readNumber(layer.depth, `${path}/depth`, { min: 0, exclusiveMin: true }),
    density: readNumber(layer.density, `${path}/density`, { min: 0, exclusiveMin: true }),
  });
}

/** Compile one surface-material document into its immutable catalog. */
export function compileSurfaceMaterialDocument(
  value: unknown,
  document: string,
  sha256: string,
): AdmissionResult<SurfaceMaterialCatalog> {
  return admit(document, () => {
    const root = readDocument(value, ['format', 'version', 'materials'], 'superoutride.surface-materials', 5);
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
        ...(item !== null && typeof item === 'object' && 'tread' in item ? ['tread'] : []),
      ]);
      return Object.freeze({
        id: readString(material.id, `${path}/id`, MATERIAL_ID),
        gripFactor: readNumber(material.gripFactor, `${path}/gripFactor`, { min: 0 }),
        rollingResistance: readNumber(material.rollingResistance, `${path}/rollingResistance`, { min: 0 }),
        ...(material.tread !== undefined && { tread: readTreadLayer(material.tread, `${path}/tread`) }),
      });
    });
    const source = deepFreeze({
      format: 'superoutride.surface-materials' as const,
      version: 5 as const,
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
