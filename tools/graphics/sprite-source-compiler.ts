import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { requireAdmission } from '../../src/core/admission.js';
import { integrateImageBox } from '../../src/image/image-filter.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../src/image/sprite.js';

/** Shared decoded-image admission, also checked by file adapters before allocation. */
export const SPRITE_SOURCE_PIXEL_LIMIT = 16 * 1024 * 1024;

export interface SourceImage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;
}

export interface SpriteCrop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The width in texels of a master `widthMeters` wide. */
function spriteMasterWidth(widthMeters: number): number {
  return Math.round(widthMeters * SPRITE_SOURCE_TEXELS_PER_METER);
}

/** The rows of a master `width` texels across made from `crop`: its aspect kept, a fractional last row padded. */
function spriteMasterHeight(crop: { readonly width: number; readonly height: number }, width: number): number {
  return Math.ceil((crop.height * width) / crop.width);
}

/**
 * The master a crop of `image` normalizes to at `widthMeters`: its extent (40 texels per metre across, the aspect kept,
 * a fractional last row padded with transparency rather than stretched) and each texel's linear-light area sample of
 * the crop, row by row, which the color rule and the choice of slots read; and `toMaster`, a source pixel-centre
 * coordinate as the master's texel-centre one from the crop's edge `origin`, by pixel edges, so that a point of the
 * picture is kept.
 */
export function sampleSpriteCrop(image: SourceImage, crop: SpriteCrop, widthMeters: number) {
  const width = spriteMasterWidth(widthMeters);
  const height = spriteMasterHeight(crop, width);
  requireAdmission(
    Number.isSafeInteger(width) &&
      width >= 1 &&
      Number.isSafeInteger(height) &&
      width * height <= COURSE_DOCUMENT_LIMITS.imageMasterTexels,
    'resource_limit',
    '/widthMeters',
    `Normalized master must contain 1 to ${COURSE_DOCUMENT_LIMITS.imageMasterTexels} texels`,
  );
  const scale = width / crop.width;
  return {
    ...sampleCropAt(image, crop, width),
    toMaster: (at: number, origin: number) => (at + 0.5 - origin) * scale - 0.5,
  };
}

/** The crop's linear-light area samples at `width` texels across, as `sampleSpriteCrop` takes them. */
function sampleCropAt(image: SourceImage, crop: SpriteCrop, width: number) {
  if (
    ![crop.x, crop.y, crop.width, crop.height, width].every(Number.isSafeInteger) ||
    crop.x < 0 ||
    crop.y < 0 ||
    crop.width < 1 ||
    crop.height < 1 ||
    width < 1 ||
    crop.x + crop.width > image.width ||
    crop.y + crop.height > image.height
  )
    throw new RangeError('crop must be an integer rectangle inside the source, sampled at a positive width');
  const { x, y, width: cropWidth, height: cropHeight } = crop;
  const height = spriteMasterHeight(crop, width);
  const samples: ReturnType<typeof integrateImageBox>[] = [];
  for (let dy = 0; dy < height; dy++)
    for (let dx = 0; dx < width; dx++) {
      // Integer overlap units avoid fractional resampling gaps at fully opaque boundaries.
      const x0 = x * width + dx * cropWidth,
        y0 = y * width + dy * cropWidth;
      const x1 = Math.min((x + cropWidth) * width, x0 + cropWidth);
      const y1 = Math.min((y + cropHeight) * width, y0 + cropWidth);
      // A fractional final row is transparent padding in the new master, not vertical stretching.
      samples.push(integrateImageBox(image.pixels, image.width, x0, y0, x1, y1, cropWidth * cropWidth, width));
    }
  return { width, height, samples };
}
