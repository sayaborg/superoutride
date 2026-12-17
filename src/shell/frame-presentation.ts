import { LOGICAL_HEIGHT, LOGICAL_WIDTH, pixelCentre, sceneFineness } from '../view/display-scale.js';
import { expandRgb555Pixels, rgb555RgbaTable, rgb555ToRgba } from '../image/rgb555.js';
import { UNWRITTEN, type SoftwareSurface } from '../view/software-surface.js';
import { thinLines } from '../view/line-thinning.js';

/** Of each logical column (row), the first display column (row) whose centre lies in it, and one past the last. */
function logicalStarts(count: number, display: number, k: number): Int32Array {
  const starts = new Int32Array(count + 1);
  for (let i = 0, at = 0; i <= count; i++) {
    while (at < display && Math.floor(pixelCentre(at, k)) < i) at++;
    starts[i] = at;
  }
  return starts;
}

/**
 * The display's frame for a scene layer of 4m × 3m pixels ([Browser](../../docs/browser.md#display-and-scheduling)),
 * presented as RGBA: `present` expands the scene layer at the brightness, then writes each pixel the logical layer
 * wrote over the display pixels whose centres it holds, and while lines thin, the lines not yet new from the frame held.
 * Each pixel is read once and written at most twice.
 */
export function createFramePresentation(scene: SoftwareSurface) {
  const { width, height } = scene,
    k = sceneFineness(scene);
  // Before any frame is held, the held frame is black.
  const presented = new Uint32Array(width * height),
    held = new Uint32Array(width * height).fill(rgb555ToRgba(0));
  const columns = logicalStarts(LOGICAL_WIDTH, width, k),
    rows = logicalStarts(LOGICAL_HEIGHT, height, k);
  return Object.freeze({
    presented,
    /** Keep the frame last presented, which line thinning gives way from. */
    hold(): void {
      held.set(presented);
    },
    /**
     * Present the scene layer under the logical layer `logical` at `brightness` eighths, with the share `thinning` of
     * lines new ([Line thinning](../view/line-thinning.ts)).
     */
    present(logical: SoftwareSurface, brightness: number, thinning: number): void {
      expandRgb555Pixels(scene.pixels, presented, brightness);
      const table = rgb555RgbaTable(brightness),
        pixels = logical.pixels;
      for (let ly = 0; ly < LOGICAL_HEIGHT; ly++) {
        const top = rows[ly]!,
          bottom = rows[ly + 1]!;
        // Each run of one written color across the logical row, over its display pixels.
        for (let lx = 0, i = ly * LOGICAL_WIDTH; lx < LOGICAL_WIDTH;) {
          const pixel = pixels[i + lx]!;
          let end = lx + 1;
          while (end < LOGICAL_WIDTH && pixels[i + end] === pixel) end++;
          if (pixel !== UNWRITTEN) {
            const color = table[pixel & 0x7fff]!,
              left = columns[lx]!,
              right = columns[end]!;
            for (let y = top; y < bottom; y++) presented.fill(color, y * width + left, y * width + right);
          }
          lx = end;
        }
      }
      if (thinning < 1) thinLines(presented, held, width, height, thinning, k);
    },
  });
}
