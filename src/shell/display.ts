import { createLogicalFrame, createSceneFrame, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../view/display-scale.js';
import type { SoftwareSurface } from '../view/software-surface.js';
import { createFramePresentation } from './frame-presentation.js';
import { RESOLUTIONS, type Resolution } from './player-record.js';

/** The page's canvas and the two layers each frame is drawn into ([Browser](../../docs/specifications/browser.md#display-and-scheduling)). */
export interface Display {
  /**
   * The logical layer, 320×240: text, HUD, menus and cards. A pixel left `UNWRITTEN` shows the scene layer's beneath.
   */
  readonly framebuffer: SoftwareSurface;
  /** The scene layer at the display's fineness, which a scene is drawn into: one through a frame, from its beginning. */
  sceneLayer(): SoftwareSurface;
  /** Follow the player's RESOLUTION setting, read through `setting` as each frame begins; until then 320x240. */
  followResolution(setting: () => Resolution): void;
  /**
   * Begin a frame, before anything of it is drawn: it is presented at `brightness` eighths of full and on the share
   * `thinning` of lines, 0 to 1, the held frame on the rest. Here alone the frame takes the display's size, so what is
   * drawn is what is presented; while lines thin it keeps the size of the frame held.
   */
  beginFrame(brightness: number, thinning: number): void;
  /** Hold the frame presented last, which line thinning shows on the lines not yet the next frames'. */
  holdFrame(): void;
  /**
   * Compose the two layers per display pixel, the logical layer's where it is written, the scene layer's elsewhere,
   * present that to the canvas, then draw `overlay` (DEV only) on top in logical pixels.
   */
  present(overlay?: (ctx: CanvasRenderingContext2D) => void): void;
}

/**
 * The scene frame's `m` for a RESOLUTION step on a display `width` × `height` device pixels: the step's own, no greater
 * than the greatest whose 4m × 3m fits the display, never below the logical 80.
 */
export function sceneM(resolution: Resolution, width: number, height: number): number {
  return Math.max(LOGICAL_WIDTH / 4, Math.min(RESOLUTIONS[resolution], Math.floor(Math.min(width / 4, height / 3))));
}

/** The display on `canvas`, the one owner of its size and of its pixels. */
export function createDisplay(canvas: HTMLCanvasElement): Display {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('2D canvas context unavailable');
  let resolution = (): Resolution => '320x240',
    brightness = 8,
    thinning = 1;
  // The canvas's pixels, 4m × 3m: the scene layer, its presentation and the image both write.
  const sized = (m: number) => {
    const scene = createSceneFrame(m),
      frame = createFramePresentation(scene);
    canvas.width = scene.width;
    canvas.height = scene.height;
    ctx.imageSmoothingEnabled = false;
    const image = new ImageData(new Uint8ClampedArray(frame.presented.buffer), scene.width, scene.height);
    return { m, scene, frame, image };
  };
  const displayM = () => {
    const box = canvas.getBoundingClientRect(),
      ratio = window.devicePixelRatio || 1;
    return sceneM(resolution(), box.width * ratio, box.height * ratio);
  };
  let shown = sized(displayM());
  const framebuffer = createLogicalFrame();
  return Object.freeze({
    framebuffer,
    sceneLayer: () => shown.scene,
    followResolution(setting: () => Resolution): void {
      resolution = setting;
    },
    beginFrame(eighths: number, share: number): void {
      [brightness, thinning] = [eighths, share];
      if (thinning < 1) return;
      const m = displayM();
      if (m !== shown.m) shown = sized(m);
    },
    holdFrame: () => shown.frame.hold(),
    present(overlay?: (ctx: CanvasRenderingContext2D) => void): void {
      // Every screen draws its whole frame anew: the layers are presented afresh each frame, so a transition's
      // brightness never compounds.
      shown.frame.present(framebuffer, brightness, thinning);
      ctx.putImageData(shown.image, 0, 0);
      if (!overlay) return;
      ctx.setTransform(canvas.width / LOGICAL_WIDTH, 0, 0, canvas.height / LOGICAL_HEIGHT, 0, 0);
      overlay(ctx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
  });
}
