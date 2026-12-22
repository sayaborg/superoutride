import { courseImageNames, type CourseDocument } from '../../src/course/course-document.js';
import {
  compileCourseImageSource,
  compileCourseImageSources,
  type CompiledCourseImageSource,
} from '../../src/course/compiler/course-image-source.js';
import { CourseAssetError } from '../../src/course/course-diagnostics.js';
import { encodeContentJson } from '../../src/content/content-manifest.js';
import { requireLoaded } from '../../src/content/content-load-error.js';

/** Delivered image IDs that are not course images: a course cannot name an image so. */
export const RESERVED_IMAGE_NAMES: readonly string[] = ['text-tiles'];

/** An image's delivered bytes, by its name. */
interface DeliveredImage {
  readonly name: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/** The images a course names, in its order: admitted, and as delivered, each its saved document as compact JSON. */
export interface CourseImages {
  readonly images: readonly CompiledCourseImageSource[];
  readonly files: readonly DeliveredImage[];
}

/**
 * The reader of the images of the courses of one compile: each image is read by its name (`read`, null for one saved
 * nowhere), admitted and written for delivery once, whichever of its courses name it.
 */
export function courseImageReader(
  read: (name: string) => Promise<Uint8Array> | null,
): (document: CourseDocument) => Promise<CourseImages> {
  const admitted = new Map<string, Promise<{ source: CompiledCourseImageSource; file: DeliveredImage } | null>>();
  const admit = async (name: string) => {
    if (RESERVED_IMAGE_NAMES.includes(name))
      throw new CourseAssetError('asset_invalid_image', name, 'This image name is reserved');
    const bytes = await read(name);
    if (!bytes) return null;
    const { source, document } = compileCourseImageSource({ name, bytes });
    return { source, file: { name, bytes: encodeContentJson(document) } };
  };
  return async (document) => {
    const files: DeliveredImage[] = [];
    const images = requireLoaded(
      await compileCourseImageSources(courseImageNames(document), async (name) => {
        let image = admitted.get(name);
        if (!image) admitted.set(name, (image = admit(name)));
        const found = await image;
        if (found) files.push(found.file);
        return found && found.source;
      }),
    );
    return { images, files };
  };
}
