/**
 * The grades' rule's pieces' frames ([Original road
 * data](../../../docs/originals/README.md#profile-from-the-originals-screen), Pieces and Cameras), as every original's
 * are laid: an original's screen frame by frame and the camera reading it; a piece's frames, its cells and its stretch.
 * The research measures and solves them (`tools/originals/research/shared/`).
 */
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance, RENDER_FAR_DEPTH_METERS } from '../../../src/view/camera.js';
import { CELL_METRES } from './shared-constants.js';

/** This game's screen rows: twice its horizon's row. */
export const GAME_ROWS = 2 * CAMERA_DEFINITION.horizonRow;
/** The original's rows a row of this game's, its screen `screenRows` rows high. */
export const originalRowsARow = (screenRows: number) => screenRows / GAME_ROWS;
/** How far the read road is seen: as far as this game draws it. */
export const FAR = RENDER_FAR_DEPTH_METERS;
/** The original's screen, frame by frame. */
export interface ScreenFrames {
  /** Each frame's camera station, metres along the read road. */
  readonly cameras: Float64Array;
  /** Each frame's rows of the original's lines, near to far: the original's own, on its steps (`ROW_STEPS`). */
  readonly rows: readonly Float64Array[];
  /** Each frame's lines' distances from the reading camera, metres, ascending. */
  readonly lineDistances: readonly Float64Array[];
  /** Each frame's level road's rows at its lines: the original's own, or computed (a difference only). */
  readonly levelRows: readonly Float64Array[];
  /** The original's screen's rows (`SCREEN_ROWS`): its bottom cuts what it shows. */
  readonly screenRows: number;
  /** Each frame's weight in the cost; 1 where absent, 0 leaves a frame out. */
  readonly weights?: Float64Array;
}

/** The camera that reads the road: its focal length in this game's rows, its eye and its distance behind the player. */
export interface ReadingCamera {
  readonly focal: number;
  readonly eye: number;
  readonly behind: number;
  /** Whether it pitches with the grade under the player (this game's), or stays level (ENDURO RACER's). */
  readonly tilts: boolean;
}

/** This game's camera, the product camera at rest. */
export const GAME_CAMERA: ReadingCamera = Object.freeze({
  focal: CAMERA_DEFINITION.focalLength,
  eye: CAMERA_DEFINITION.height,
  behind: cameraDistance(CAMERA_DEFINITION),
  tilts: true,
});

/** A piece's frames, the camera reading them, its cells, its stretch's cells [a, b) and its borders. */
export interface PieceFrames {
  readonly frames: ScreenFrames;
  readonly camera: ReadingCamera;
  /** A cell's metres and positions. */
  readonly cell: number;
  readonly cellPositions: number;
  readonly a: number;
  readonly b: number;
  /** A piece repeated along the read road this many times, its stretch its whole (ENDURO RACER's cycle). */
  readonly repeats?: number;
  /** Whether it is a lap (its stretch its whole, repeated from its start): its grade at its start free, its end's the same. */
  readonly closed?: boolean;
  /** The long climbs it lies on, one a place it runs, each a grade at each of its own borders (`PieceShape`). */
  readonly beneath?: readonly (readonly number[])[];
}

export const cellPositionsOf = (metres: number) => Math.round(CELL_METRES / metres);

/**
 * A road that closes: its cell the whole number of its positions nearest `CELL_METRES` that divides its lap of `lap`
 * positions, so that its cells repeat by the lap (of two as near, the shorter).
 */
export function closedCellPositions(metres: number, lap: number): number {
  let best = 0;
  for (let d = 1; d <= lap; d++)
    if (lap % d === 0 && (!best || Math.abs(d * metres - CELL_METRES) < Math.abs(best * metres - CELL_METRES)))
      best = d;
  return best;
}

/** The fewest cells before a stretch that reach `FAR`: before them no stretch lies within the camera's sight. */
export const cellsBefore = (cell: number) => Math.ceil(FAR / cell);
