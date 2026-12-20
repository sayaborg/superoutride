import { expandRgb555Pixels, halveRgb555, rgba, rgbaToRgb555 } from '../../src/image/rgb555.js';
import { createSpritePalette, SPRITE_SOURCE_TEXELS_PER_METER, type CourseImage } from '../../src/image/sprite.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createLogicalFrame, pixelsPerMeterAtDepth } from '../../src/view/display-scale.js';
import { drawScaledSprite, spriteSizeAt } from '../../src/view/sprite.js';
import { groundShadowSpans, layOnGround, type GroundFrame } from '../../src/view/ground-pictures.js';
import { make } from '../browser-shared/dom.js';

/** The depths a preview offers, in metres. */
export const PREVIEW_DEPTH = { min: 2.5, max: 200 } as const;

/**
 * A product frame showing sprites: the logical frame drawn by the product's sprite drawing at the product's scale for a
 * depth, presented in RGB555 as the game presents it.
 */
export function createSpritePreview() {
  const surface = createLogicalFrame();
  const canvas = make('canvas', '', {
    width: String(surface.width),
    height: String(surface.height),
    class: 'sprite-preview',
  });
  const background = rgbaToRgb555(rgba(28, 42, 54));
  const pixels = new Uint32Array(surface.pixels.length);
  return {
    canvas,
    /**
     * Draw each asset with its palette at `depth` metres, in `columns` columns of rows, each anchor near the foot of its
     * place.
     */
    draw(
      sprites: readonly { readonly asset: CourseImage; readonly palette: string }[],
      depth: number,
      columns = sprites.length,
    ) {
      surface.clear(background);
      const ppm = pixelsPerMeterAtDepth(CAMERA_DEFINITION.focalLength, depth);
      const rows = Math.max(1, Math.ceil(sprites.length / columns));
      sprites.forEach(({ asset, palette }, i) => {
        const colored = createSpritePalette(asset, palette);
        const x = (((i % columns) + 0.5) * surface.width) / columns,
          y = ((Math.floor(i / columns) + 0.85) * surface.height) / rows;
        drawScaledSprite(surface, colored, x, y, ppm);
      });
      expandRgb555Pixels(surface.pixels, pixels);
      canvas
        .getContext('2d')!
        .putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), surface.width, surface.height), 0, 0);
    },
  };
}

/** The road's color behind a picture on the road, below the horizon, and the sky's above it. */
const ROAD = rgbaToRgb555(rgba(107, 107, 107));
const SKY = rgbaToRgb555(rgba(28, 42, 54));

/**
 * A picture standing on flat road at four scales: each in its own logical frame at the depth where the product draws it
 * at `40 / 2^k` pixels per metre (k from 0 to 3), its base point in the middle. The picture is drawn by the product's
 * sprite drawing and its shadow laid on the flat road as the renderer lays it (`layOnGround`, each ground row's spans
 * from `groundShadowSpans` at half brightness).
 */
export function createRoadPreview() {
  const frames = [0, 1, 2, 3].map(() => {
    const surface = createLogicalFrame();
    const canvas = make('canvas', '', {
      width: String(surface.width),
      height: String(surface.height),
      class: 'road-preview',
    });
    return { surface, canvas, pixels: new Uint32Array(surface.pixels.length) };
  });
  const element = make('div', '', { class: 'road-previews' });
  element.append(
    ...frames.map(({ canvas }, k) => {
      const figure = make('figure');
      figure.append(canvas, make('div', `${SPRITE_SOURCE_TEXELS_PER_METER / 2 ** k} px/m`, { class: 'hint' }));
      return figure;
    }),
  );
  const { focalLength, horizonRow, height } = CAMERA_DEFINITION;
  // The camera at station 0, `height` above the flat road heading 0, looking along it.
  const camera = {
    x: 0,
    y: height,
    z: 0,
    yaw: 0,
    pitch: 0,
    s: 0,
    focalLength,
    centerX: frames[0]!.surface.width / 2,
    centerY: horizonRow,
  };
  const shadows: GroundFrame[] = [],
    pool: GroundFrame[] = [];
  const spans: number[] = [];
  // The picture asked for, the one last drawn, and whether the frames are on the screen.
  type Wanted = { readonly asset: CourseImage; readonly palette: string };
  let wanted: Wanted | null = null,
    drawn: Wanted | null = null,
    visible = false,
    waiting = false;
  // The frames are drawn in a task of their own, once they are on the screen.
  const later = () => {
    if (waiting || !visible || !wanted || wanted === drawn) return;
    waiting = true;
    setTimeout(() => {
      waiting = false;
      if (!visible || !wanted || wanted === drawn) return;
      drawn = wanted;
      drawNow(wanted.asset, wanted.palette);
    });
  };
  new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    later();
  }).observe(element);
  const drawNow = (asset: CourseImage, palette: string) => {
    const colored = createSpritePalette(asset, palette);
    frames.forEach(({ surface, canvas, pixels }, k) => {
      const ppm = SPRITE_SOURCE_TEXELS_PER_METER / 2 ** k;
      const depth = focalLength / ppm,
        anchorRow = horizonRow + (focalLength * height) / depth;
      // The flat ground's rows below the horizon, far to near, with the camera at station 0 on a road heading 0: each
      // row's station at its centre, its ground's points one metre each side of the middle, and where they lie.
      const rows = Array.from({ length: surface.height - horizonRow - 1 }, (_, i) => {
        const y = horizonRow + 1 + i,
          d = (focalLength * height) / (y + 0.5 - horizonRow);
        return {
          y,
          s: d,
          xGroundL: surface.width / 2 - focalLength / d,
          xGroundR: surface.width / 2 + focalLength / d,
        };
      });
      surface.clear(SKY);
      for (const row of rows) surface.pixels.fill(ROAD, row.y * surface.width, (row.y + 1) * surface.width);
      shadows.length = 0;
      layOnGround(
        { sRender: depth, x: 0, y: 0, z: depth, asset: colored, shadow: { s: depth, l: 0, raise: 0 } },
        [],
        shadows,
        pool,
        0,
        camera,
        1,
        spriteSizeAt(colored, ppm),
      );
      if (shadows.length)
        for (const row of rows) {
          groundShadowSpans(row, shadows, surface.width, spans, 1);
          for (let i = 0; i < spans.length; i += 2)
            for (let x = spans[i]!; x < spans[i + 1]!; x++) {
              const at = row.y * surface.width + x;
              surface.pixels[at] = halveRgb555(surface.pixels[at]!);
            }
        }
      drawScaledSprite(surface, colored, surface.width / 2, anchorRow, ppm);
      expandRgb555Pixels(surface.pixels, pixels);
      canvas
        .getContext('2d')!
        .putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), surface.width, surface.height), 0, 0);
    });
  };
  return {
    element,
    /** Draw `asset` in `palette` at each size: in a task of its own, once the sizes are on the screen. */
    draw(asset: CourseImage, palette: string) {
      wanted = { asset, palette };
      later();
    },
  };
}
