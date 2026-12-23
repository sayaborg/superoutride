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
 * ([Calibration values](../../docs/specifications/calibration.md#treads)).
 */
export interface TreadLayer {
  readonly depth: number;
  readonly density: number;
}

/**
 * The width a tire pushes a tread's layer aside over, metres, one value for every tire (the vehicles' data have no tire
 * width): provisional ([Calibration values](../../docs/specifications/calibration.md#treads)).
 */
export const TREAD_TIRE_WIDTH = 0.25;

/**
 * How far a surface's numbers may go, some grip and no more than any ground has, so that no force of a tire's leaves the
 * numbers its solver holds: grip a share of dry asphalt's, rolling resistance a share of the load, a layer's depth
 * (metres) and density (kg/m³).
 */
export const SURFACE_MATERIAL_RANGES = Object.freeze({
  gripFactor: Object.freeze({ min: 0.01, max: 2 }),
  rollingResistance: Object.freeze({ min: 0, max: 1 }),
  depth: Object.freeze({ min: 0, exclusiveMin: true, max: 1 }),
  density: Object.freeze({ min: 0, exclusiveMin: true, max: 10_000 }),
});

export interface SurfaceMaterialDocument {
  readonly format: 'superoutride.surface-materials';
  readonly version: 5;
  readonly materials: readonly SurfaceMaterial[];
}

export interface SurfaceMaterialCatalog {
  readonly source: SurfaceMaterialDocument;
  get(id: string): SurfaceMaterial | undefined;
}

const MATERIAL_ID = { pattern: /^[A-Za-z0-9_-]+$/, patternMessage: 'Expected a stable ID using A-Z, a-z, 0-9, _ or -' };

function readTreadLayer(value: unknown, path: string): TreadLayer {
  const layer = readRecord(value, path, ['depth', 'density']);
  return Object.freeze({
    depth: readNumber(layer.depth, `${path}/depth`, SURFACE_MATERIAL_RANGES.depth),
    density: readNumber(layer.density, `${path}/density`, SURFACE_MATERIAL_RANGES.density),
  });
}

/** Compile one surface-material document into its immutable catalog. */
export function compileSurfaceMaterialDocument(
  value: unknown,
  document: string,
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
        gripFactor: readNumber(material.gripFactor, `${path}/gripFactor`, SURFACE_MATERIAL_RANGES.gripFactor),
        rollingResistance: readNumber(
          material.rollingResistance,
          `${path}/rollingResistance`,
          SURFACE_MATERIAL_RANGES.rollingResistance,
        ),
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
      get(materialId: string) {
        return table.get(materialId);
      },
    });
  });
}
