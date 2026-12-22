import { AdmissionError } from '../../core/admission.js';
import { contentDigest } from '../../core/content-digest.js';
import { UNSLICED, type WorkSlices } from '../../core/work-slices.js';
import { CourseAssetError, courseFailures, courseSuccess, type CourseResult } from '../course-diagnostics.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { compileTilePicture, TILE_PICTURE_FORMAT, type TilePicture } from '../../image/tile-picture.js';
import { COURSE_PICTURE_AREA, PictureArea } from '../../image/picture-area.js';
import { readCourseImage, type CourseImage } from '../../image/sprite.js';

/** Offline source admission bounds, not resident image/device budgets or art-quality settings. */
export const COURSE_IMAGE_SOURCE_RECIPE = Object.freeze({
  id: 'superoutride.course-image-source',
  version: 3,
});

/** A course image's saved bytes, by the name the course document uses for it. */
export interface CourseImageBytes {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/**
 * An image as the course uses it: its name (`id`), the SHA-256 of its saved bytes, worked out from the bytes, and the
 * immutable reader decoded once at admission; consumers borrow it.
 */
export type CompiledCourseImageSource = { readonly id: string; readonly sha256: string } & (
  | { readonly kind: 'sprite'; readonly image: CourseImage }
  | { readonly kind: 'background'; readonly image: TilePicture }
);

/** Compile the images a course names into their decoded readers, pausing between images when `slices` is due. */
export function compileCourseImageSources(
  names: readonly string[],
  inputs: readonly CourseImageBytes[],
  slices: WorkSlices = UNSLICED,
): Promise<CourseResult<readonly CompiledCourseImageSource[]>> {
  return admitCourseImageSources(names, inputs, (image) => image, slices);
}

/**
 * Admit the saved bytes of the images a course names, each name once, one after another: `keep` gives what is kept of
 * each image and its parsed document, and nothing else holds the document. The names have passed document admission; all
 * caller bytes are owned before the first await.
 */
export async function admitCourseImageSources<T>(
  names: readonly string[],
  inputs: readonly CourseImageBytes[],
  keep: (image: CompiledCourseImageSource, document: unknown) => T,
  slices: WorkSlices = UNSLICED,
): Promise<CourseResult<readonly T[]>> {
  if (!Array.isArray(inputs)) throw new TypeError('Image inputs must be an array');
  const required = new Set(names);
  const errors: CourseAssetError[] = [];
  const error = (
    code: ConstructorParameters<typeof CourseAssetError>[0],
    name: string,
    message: string,
    inputIndex?: number,
    path?: string,
  ) => errors.push(new CourseAssetError(code, name, message, inputIndex, path));
  const supplied = new Map<string, { inputIndex: number; bytes: Uint8Array<ArrayBuffer> }>();
  let encodedBytes = 0;
  // Do not copy or hash an over-budget input set. Wrong API types remain programming errors.
  for (const [index, input] of inputs.entries()) {
    if (!input || typeof input.name !== 'string' || !(input.bytes instanceof Uint8Array))
      throw new TypeError('Each image input requires a name and Uint8Array bytes');
    if (!(input.bytes.buffer instanceof ArrayBuffer)) throw new TypeError('Image input must not use shared memory');
    encodedBytes += input.bytes.byteLength;
    if (
      index >= COURSE_DOCUMENT_LIMITS.images ||
      input.bytes.byteLength > COURSE_DOCUMENT_LIMITS.imageEncodedBytes ||
      encodedBytes > COURSE_DOCUMENT_LIMITS.imageTotalEncodedBytes
    )
      error('resource_limit', input.name, 'Encoded image input exceeds source admission limits', index);
    if (index >= COURSE_DOCUMENT_LIMITS.images) break;
    if (supplied.has(input.name)) error('asset_duplicate', input.name, 'Supply each image once', index);
    else supplied.set(input.name, { inputIndex: index, bytes: input.bytes as Uint8Array<ArrayBuffer> });
    if (!required.has(input.name)) error('asset_unreferenced', input.name, 'The course does not use this image', index);
  }
  for (const name of required) if (!supplied.has(name)) error('asset_missing', name, 'Saved image bytes are required');
  if (errors.length) return courseFailures(errors);
  // Iterate by document order, independent of input delivery order, including resource accounting.
  const owned = [...required].map((name) => {
    const input = supplied.get(name)!;
    return { name, inputIndex: input.inputIndex, bytes: new Uint8Array(input.bytes) };
  });
  const kept: T[] = [];
  const area = new PictureArea(COURSE_PICTURE_AREA);
  for (const { name, inputIndex, bytes } of owned) {
    if (slices.due()) await slices.pause();
    const sha256 = await contentDigest(bytes);
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (cause) {
      if (!(cause instanceof SyntaxError || cause instanceof TypeError)) throw cause;
      error('asset_parse_failure', name, 'Saved image must be UTF-8 JSON', inputIndex);
      continue;
    }
    const format = (value as { readonly format?: unknown } | null)?.format;
    try {
      const image: CompiledCourseImageSource =
        format === TILE_PICTURE_FORMAT
          ? { id: name, sha256, kind: 'background', image: compileTilePicture(value, area) }
          : { id: name, sha256, kind: 'sprite', image: readCourseImage(value, area) };
      kept.push(keep(Object.freeze(image), value));
    } catch (cause) {
      if (!(cause instanceof AdmissionError)) throw cause;
      const code = cause.code === 'resource_limit' ? cause.code : 'asset_invalid_image';
      error(code, name, cause.message, inputIndex, cause.path);
    }
  }
  if (errors.length) return courseFailures(errors);
  return courseSuccess(Object.freeze(kept));
}
