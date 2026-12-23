import { eachInTurn, type ContentDelivery } from './content-delivery.js';
import { courseImageNames, readCourseDocumentBytes } from '../course/course-document.js';
import { compileCourseDocument, type CourseCompileWork } from '../course/compiler/compiled-course.js';
import { compileCourseImageSource, compileCourseImageSources } from '../course/compiler/course-image-source.js';
import type { SurfaceMaterialCatalog } from '../course/surface-material.js';
import { missingContent, requireLoaded } from './content-load-error.js';

/**
 * Resolve a saved course and the delivered images it names through the admitted delivery index. `loaded` hears each
 * file read, the course and then its images in the order it names them, which are fetched at once: how many bytes of the
 * course's files are read, of all their bytes (their manifest sizes). The first to fail ends the reading. The compilation runs as `work` says.
 */
export async function loadDeliveredCourse(
  content: ContentDelivery,
  id: string,
  materials: SurfaceMaterialCatalog,
  loaded?: (bytes: number, totalBytes: number) => void,
  work?: CourseCompileWork,
) {
  const file = content.files.course.get(id);
  if (!file) throw missingContent('course', id);
  const bytes = await content.bytes('course', id);
  const source = requireLoaded(readCourseDocumentBytes(bytes, file.path));
  // A course names its images; the manifest's image entry of that name delivers them, checked against its digest.
  // An undelivered name supplies no bytes, and course admission reports it missing.
  const names = new Set(courseImageNames(source));
  const entries = [...names].flatMap((name) => content.files.image.get(name) ?? []);
  let read = file.size;
  const total = entries.reduce((sum, entry) => sum + entry.size, read);
  loaded?.(read, total);
  const images = new Map<string, Uint8Array<ArrayBuffer>>();
  await eachInTurn(
    entries.map((entry) => content.bytes('image', entry.id)),
    (bytes, index) => {
      const { id, size } = entries[index]!;
      images.set(id, bytes);
      loaded?.((read += size), total);
    },
  );
  const sources = requireLoaded(
    await compileCourseImageSources(
      [...names],
      (name) => {
        const bytes = images.get(name);
        return bytes ? compileCourseImageSource({ name, bytes }).source : null;
      },
      work?.slices,
    ),
  );
  return requireLoaded(await compileCourseDocument(source, id, file.sha256, sources, materials, file.path, work));
}
