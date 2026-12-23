import { IndexedPattern } from './indexed-image.js';
import { castBoardShadow } from './board-shadow.js';
import type { CourseImage } from './sprite.js';
import { oncePer } from '../core/once-per.js';

/**
 * A broken piece as a plate ([Roadside objects](../../docs/specifications/content-and-gameplay.md#roadside-objects),
 * Stage MO-5, K 2026-12-19): its picture its face, a texel thick, its edge in the darkest of the colors it uses in its
 * palette, its back its face upside down. It is seen at `PLATE_STEPS` angles from its face to its back, step k at `k /
 * (PLATE_STEPS − 1)` of a half turn: its face drawn `|cos θ|` as high (each row the nearest of its own, no colors
 * mixed) over its edge, a texel high where `|sin θ|` is a half or more, and its back where `cos θ` is below 0. Each
 * stands on its bottom edge at the middle of its columns and casts its shadow as a board does.
 */

/** The angles a plate is seen at, from its face to its back. */
export const PLATE_STEPS = 8;

/** What a picture's plates share, whatever their palette, and the plates made so far. */
interface Plates {
  /** The slots the piece uses, in the order they are met, and the columns it covers. */
  readonly slots: readonly number[];
  readonly covered: readonly boolean[];
  /** The plates by step, by the slot of their edge; a step showing no edge, and every step's shadow, is one for all. */
  readonly byEdge: Map<number, readonly CourseImage[]>;
}

/**
 * The pictures of `picture` in its palette `palette` as a plate, by step. A palette chooses the edge's slot alone, the
 * darkest the piece uses, the first of equals: palettes that choose one slot share one plate.
 */
export function piecePlates(picture: CourseImage, palette: string): readonly CourseImage[] {
  const shared = platesOf(picture);
  const { colors } = picture.palettes[palette]!;
  const edge = shared.slots.reduce((dark, slot) =>
    brightness(colors[slot]!) < brightness(colors[dark]!) ? slot : dark,
  );
  let steps = shared.byEdge.get(edge);
  if (!steps) shared.byEdge.set(edge, (steps = bakePlates(picture, edge, shared)));
  return steps;
}

/** The step nearest a plate seen `angle` radians from its face (any angle, its turn either way). */
export function plateStep(angle: number): number {
  const turn = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  return Math.round((turn / Math.PI) * (PLATE_STEPS - 1));
}

/** RGB555 colour's brightness: its channels' sum. */
const brightness = (color: number) => (color & 31) + ((color >> 5) & 31) + ((color >> 10) & 31);

const platesOf = oncePer((picture: CourseImage): Plates => {
  const { width, height, pattern } = picture.levels[0]!;
  const slots = new Set<number>(),
    covered = Array<boolean>(width).fill(false);
  for (let i = 0; i < width * height; i++) {
    const slot = pattern.indexAt(i);
    if (!slot) continue;
    slots.add(slot);
    covered[i % width] = true;
  }
  return { slots: [...slots], covered, byEdge: new Map() };
});

function bakePlates(picture: CourseImage, edge: number, { covered, byEdge }: Plates): readonly CourseImage[] {
  const face = picture.levels[0]!;
  const { width, height, pattern, paletteRgb555 } = face;
  // Any plate made before: what does not show its edge is this one's too.
  const made = byEdge.values().next().value;
  return Object.freeze(
    Array.from({ length: PLATE_STEPS }, (_, k) => {
      const theta = (k / (PLATE_STEPS - 1)) * Math.PI;
      const faceRows = Math.round(height * Math.abs(Math.cos(theta)));
      const edgeRows = Math.abs(Math.sin(theta)) >= 0.5 || faceRows === 0 ? 1 : 0;
      if (made && !edgeRows) return made[k]!;
      const rows = faceRows + edgeRows;
      const indices = new Uint8Array(width * rows);
      for (let r = 0; r < faceRows; r++) {
        const row = Math.min(height - 1, Math.floor(((r + 0.5) * height) / faceRows));
        const from = (Math.cos(theta) < 0 ? height - 1 - row : row) * width;
        for (let x = 0; x < width; x++) indices[r * width + x] = pattern.indexAt(from + x);
      }
      if (edgeRows) for (let x = 0; x < width; x++) indices[faceRows * width + x] = covered[x] ? edge : 0;
      const frame = Object.freeze({
        width,
        height: rows,
        anchorX: face.anchorX,
        anchorY: rows - 0.5,
        pattern: new IndexedPattern(width, rows, indices),
      });
      return Object.freeze({
        ...picture,
        name: `${picture.name}-plate${k}`,
        height: rows,
        anchorY: frame.anchorY,
        levels: Object.freeze([
          Object.freeze({
            ...frame,
            paletteRgb555,
            shadow: made ? made[k]!.levels[0]!.shadow : castBoardShadow(frame),
          }),
        ]),
      });
    }),
  );
}
