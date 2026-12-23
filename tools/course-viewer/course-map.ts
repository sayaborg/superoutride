import { mapBands } from './map-bands.js';
import { mapRibbons } from './map-grid.js';
import type { MapMessage, MapRequest } from './map-protocol.js';
import type { MapGrid, TerrainParameters } from './map-terrain.js';
import type { CourseLayout } from './viewer-layout.js';
import { rgb555Bytes } from './viewer-surfaces.js';

/** What a course map is solved for: its grid's spacing and margin (metres), the terrain's parameters, and its stripes. */
export interface CourseMapSettings extends TerrainParameters {
  readonly spacing: number;
  readonly margin: number;
  readonly stripes: boolean;
}

/** A solved map: the worker's answer, and each kept pair's brighter and darker colors as the game presents them, RGBA bytes. */
export type SolvedMap = Extract<MapMessage, { type: 'done' }> & { readonly pairColors: Uint8Array };

/** One course's map, solved or being solved, which its owner ends. */
export interface CourseMap {
  /** How it stands, for the page to say. */
  readonly status: string;
  readonly solved: boolean;
  /** Whether its stripes were asked for. */
  readonly striped: boolean;
  /** Ends its worker, whatever it was doing. */
  end(): void;
}

/**
 * Solve a course's map on a worker of its own: `draw` takes it when it is solved and `changed` hears each new status.
 * Whatever fails, here, in the worker or in `draw`, is the map's status and nothing else's error.
 */
export function solveCourseMap(
  layout: CourseLayout,
  { spacing, margin, tension, lambda, wall, stripes }: CourseMapSettings,
  draw: (map: SolvedMap) => void,
  changed: () => void,
  createWorker = () => new Worker(new URL('./map-worker.js', import.meta.url), { type: 'module' }),
): CourseMap {
  let worker: Worker | null = null;
  const map = {
    status: 'solving the terrain…',
    solved: false,
    striped: stripes,
    end() {
      worker?.terminate();
      worker = null;
    },
  };
  const fail = (message: string) => {
    map.end();
    map.status = `the terrain failed: ${message}`;
  };
  const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
  try {
    const striping = stripes ? mapBands(layout) : null;
    const hear = (data: MapMessage) => {
      if (data.type === 'error') fail(data.message);
      else if (data.type === 'progress') map.status = progressStatus(data);
      else {
        map.end();
        const pairs = data.stripes?.kept.map((index) => striping!.pairs[index]!) ?? [];
        draw({ ...data, pairColors: Uint8Array.from(pairs.flatMap((pair) => pair.flatMap(rgb555Bytes))) });
        map.solved = true;
        map.status = solvedStatus(data);
      }
    };
    // An ended map hears nothing more, though a message was on its way.
    const heard = (act: () => void) => {
      if (!worker) return;
      try {
        act();
      } catch (error) {
        fail(messageOf(error));
      }
      changed();
    };
    worker = createWorker();
    worker.addEventListener('message', ({ data }: MessageEvent<MapMessage>) => heard(() => hear(data)));
    worker.addEventListener('error', (event) => heard(() => fail(event.message || 'its worker could not run')));
    worker.addEventListener('messageerror', () => heard(() => fail("its worker's message could not be read")));
    worker.postMessage({
      ribbons: mapRibbons(layout),
      bands: striping && striping.bands,
      spacing,
      margin,
      parameters: { tension, lambda, wall },
    } satisfies MapRequest);
  } catch (error) {
    fail(messageOf(error));
  }
  return map;
}

const size = (grid: MapGrid) => `${grid.spacing} m grid of ${grid.nx} × ${grid.nz}`;

const progressStatus = ({ stage, grid, spacing, step }: Extract<MapMessage, { type: 'progress' }>) =>
  stage === 'terrain'
    ? `terrain on a ${size(grid)}: at ${spacing} m, step ${step + 1}`
    : `stripes on a ${size(grid)}: at ${spacing} m`;

function solvedStatus({ grid, heights, stripes, seconds, unsettled }: Extract<MapMessage, { type: 'done' }>) {
  let low = Infinity,
    high = -Infinity;
  for (const height of heights) {
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  return (
    `terrain on a ${size(grid)} in ${seconds.terrain.toFixed(1)} s, ${low.toFixed(1)} to ${high.toFixed(1)} m` +
    (stripes ? `; stripes in ${seconds.stripes.toFixed(1)} s` : '') +
    // A solve a limit ended is drawn as it stood, and said.
    (unsettled.length ? `; not settled at ${unsettled.join(', ')} m (stopped at its limit)` : '')
  );
}
