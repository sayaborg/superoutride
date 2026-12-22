import type { ContentDelivery } from './content-delivery.js';
import { courseImageNames, readCourseDocumentBytes } from '../course/course-document.js';
import { compileCourseDocument, type CourseCompileWork } from '../course/compiler/compiled-course.js';
import { compileCourseImageSource, compileCourseImageSources } from '../course/compiler/course-image-source.js';
import type { SurfaceMaterialCatalog } from '../course/surface-material.js';
import { missingContent, requireLoaded } from './content-load-error.js';

/**
 * Resolve a saved course and the delivered images it names through the admitted delivery index. `loaded` hears each
 * fetched file: how many bytes of the course's files have arrived whole, of all their bytes (their manifest sizes),
 * once the course names its images. The compilation runs as `work` says.
 */
export async function loadDeliveredCourse(
  content: ContentDelivery,
  id: string,
  materials: SurfaceMaterialCatalog,
  loaded?: (bytes: number, totalBytes: number) => void,
  work?: CourseCompileWork,
) {
  const file = content.manifest.files.find((entry) => entry.kind === 'course' && entry.id === id);
  if (!file) throw missingContent('course', id);
  const bytes = await content.bytes('course', id);
  const source = requireLoaded(readCourseDocumentBytes(bytes, file.path));
  // A course names its images; the manifest's image entry of that name delivers them, checked against its digest.
  // An undelivered name supplies no bytes, and course admission reports it missing.
  const names = new Set(courseImageNames(source));
  const entries = content.manifest.files.filter((entry) => entry.kind === 'image' && names.has(entry.id));
  let arrived = file.size;
  const total = entries.reduce((sum, entry) => sum + entry.size, arrived);
  loaded?.(arrived, total);
  const images = await Promise.all(
    entries.map(async (entry) => {
      const bytes = await content.bytes('image', entry.id);
      loaded?.((arrived += entry.size), total);
      return { name: entry.id, bytes };
    }),
  );
  const sources = requireLoaded(
    await compileCourseImageSources(
      [...names],
      (name) => {
        const image = images.find((delivered) => delivered.name === name);
        return image ? compileCourseImageSource(image).source : null;
      },
      work?.slices,
    ),
  );
  return requireLoaded(await compileCourseDocument(source, id, file.sha256, sources, materials, file.path, work));
}
