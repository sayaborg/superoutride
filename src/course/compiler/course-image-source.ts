import { AdmissionError } from '../../core/admission.js';
import { UNSLICED, type WorkSlices } from '../../core/work-slices.js';
import {
  CourseAssetError,
  CourseInputError,
  courseFailures,
  courseSuccess,
  type CourseResult,
} from '../course-diagnostics.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { compileTilePicture, TILE_PICTURE_FORMAT, type TilePicture } from '../../image/tile-picture.js';
import { COURSE_PICTURE_AREA, PictureArea } from '../../image/picture-area.js';
import { readCourseImage, type CourseImage } from '../../image/sprite.js';

/** A course image's saved bytes, by the name the course document uses for it. */
export interface CourseImageBytes {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/**
 * An image as the courses naming it use it: its name (`id`), its immutable reader decoded once at admission, which
 * consumers borrow, and what it takes of each such course's limits: its saved bytes, and its texels with its shadow's.
 */
export type CompiledCourseImageSource = {
  readonly id: string;
  readonly encodedBytes: number;
  readonly texels: number;
} & (
  | { readonly kind: 'sprite'; readonly image: CourseImage }
  | { readonly kind: 'background'; readonly image: TilePicture }
);

export type CompiledSpriteSource = CompiledCourseImageSource & { readonly kind: 'sprite' };

/** The picture a course names `id` at `path` of its document, where a sprite pattern is meant. */
export function namedSprite(
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  id: string,
  path: string,
): CompiledSpriteSource {
  const asset = assets.get(id);
  if (!asset) throw new CourseInputError('unresolved_reference', path, 'Unknown course asset');
  if (asset.kind !== 'sprite')
    throw new CourseInputError('invalid_image_role', path, 'Sprites require sprite patterns');
  return asset;
}

/** Admit one image's saved bytes: its decoded reader, and the saved document it was read from. */
export function compileCourseImageSource({ name, bytes }: CourseImageBytes): {
  readonly source: CompiledCourseImageSource;
  readonly document: unknown;
} {
  const encodedBytes = bytes.byteLength;
  if (encodedBytes > COURSE_DOCUMENT_LIMITS.imageEncodedBytes)
    throw new CourseAssetError('resource_limit', name, 'The saved image exceeds the bytes one image may hold');
  let document: unknown;
  try {
    document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (cause) {
    if (!(cause instanceof SyntaxError || cause instanceof TypeError)) throw cause;
    throw new CourseAssetError('asset_parse_failure', name, 'Saved image must be UTF-8 JSON');
  }
  const format = (document as { readonly format?: unknown } | null)?.format;
  const area = new PictureArea(COURSE_PICTURE_AREA);
  try {
    const decoded =
      format === TILE_PICTURE_FORMAT
        ? { kind: 'background' as const, image: compileTilePicture(document, area) }
        : { kind: 'sprite' as const, image: readCourseImage(document, area) };
    return { source: Object.freeze({ id: name, encodedBytes, texels: area.texels, ...decoded }), document };
  } catch (cause) {
    if (!(cause instanceof AdmissionError)) throw cause;
    const code = cause.code === 'resource_limit' ? cause.code : 'asset_invalid_image';
    throw new CourseAssetError(code, name, cause.message, cause.path);
  }
}

/**
 * The images a course names, one after another in its order: each as `image` gives it (null for one saved nowhere),
 * admitted, and all within the course's limits together. It pauses between images when `slices` is due.
 */
export async function compileCourseImageSources(
  names: readonly string[],
  image: (name: string) => CompiledCourseImageSource | null | Promise<CompiledCourseImageSource | null>,
  slices: WorkSlices = UNSLICED,
): Promise<CourseResult<readonly CompiledCourseImageSource[]>> {
  const sources: CompiledCourseImageSource[] = [],
    errors: CourseAssetError[] = [];
  let encodedBytes = 0,
    texels = 0;
  for (const name of names) {
    if (slices.due()) await slices.pause();
    try {
      const source = await image(name);
      if (!source) throw new CourseAssetError('asset_missing', name, 'Saved image bytes are required');
      sources.push(source);
      encodedBytes += source.encodedBytes;
      texels += source.texels;
    } catch (error) {
      if (!(error instanceof CourseAssetError)) throw error;
      errors.push(error);
    }
    if (encodedBytes <= COURSE_DOCUMENT_LIMITS.imageTotalEncodedBytes && texels <= COURSE_PICTURE_AREA.total) continue;
    errors.push(new CourseAssetError('resource_limit', name, "The course's images exceed what they may hold together"));
    break;
  }
  return errors.length ? courseFailures(errors) : courseSuccess(Object.freeze(sources));
}
