import type { MapRibbon } from './map-grid.js';
import type { Stripes } from './map-stripes.js';
import type { MapGrid, TerrainParameters } from './map-terrain.js';
import type { WallMesh } from './map-walls.js';

/**
 * What the page asks the map worker: the ribbons, the grid it wants, the terrain's parameters, and for its stripes the
 * ribbons' bands (`mapBands`) with how many pairs of colors they name, or null to solve none.
 */
export interface MapRequest {
  readonly ribbons: readonly MapRibbon[];
  readonly stripes: { readonly bands: readonly Float64Array[]; readonly pairCount: number } | null;
  /** Metres between the grid's nodes asked for, and around the ribbons. */
  readonly spacing: number;
  readonly margin: number;
  readonly parameters: TerrainParameters;
}

export type MapMessage =
  | {
      readonly type: 'progress';
      readonly grid: MapGrid;
      /** What is being solved, at which spacing, and the terrain's step there. */
      readonly stage: 'terrain' | 'stripes';
      readonly spacing: number;
      readonly step: number;
    }
  | {
      readonly type: 'done';
      readonly grid: MapGrid;
      /** The terrain's height at each node, and its walls as the map draws them. */
      readonly heights: Float32Array;
      readonly walls: WallMesh;
      /** The stripes, or none where none were asked for or no ribbon has a band. */
      readonly stripes: Stripes | null;
      /** The spacings, metres, whose terrain solve a limit ended before it settled; none when all settled. */
      readonly unsettled: readonly number[];
      /** Seconds the terrain and the stripes took. */
      readonly seconds: { readonly terrain: number; readonly stripes: number };
    }
  | { readonly type: 'error'; readonly message: string };
