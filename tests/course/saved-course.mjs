import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { courseImageReader } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';

const content = new URL('../../content/', import.meta.url);
const materials = await loadSurfaceMaterials(await readDeliveredContent());
const saved = async (file) => new Uint8Array(await readFile(new URL(file, content)));
// The originals' courses and pictures lie in a place of their own.
const ORIGINALS = 'originals/';

/** The saved document of the picture `name` of `place`, a new one each time, for a test to change. */
export const savedImage = async (name, place = ORIGINALS) =>
  JSON.parse(new TextDecoder().decode(await saved(`${place}images/${name}.json`)));

/**
 * The saved course `id` of `place`, admitted, for tests that compile it with its document changed: a saved course
 * refused fails here, by its diagnostics. `images` are picture documents by name, each taken for the saved one of its
 * name or, where none is saved, beside them.
 */
export async function savedCourse(id, { place = ORIGINALS, images = {} } = {}) {
  const file = `${id}.course.json`;
  const document = requireLoaded(readCourseDocumentBytes(await saved(`${place}courses/${file}`), file));
  const imagesOf = courseImageReader(async (name) =>
    Object.hasOwn(images, name)
      ? new TextEncoder().encode(JSON.stringify(images[name]))
      : saved(`${place}images/${name}.json`),
  );
  return {
    /** The document as saved; `change` is given a copy. */
    document,
    /** The course admitted and compiled with its document changed by `change`: its value, or the diagnostics of either. */
    async compile(change = () => {}) {
      const changed = structuredClone(document);
      change(changed);
      const admitted = readCourseDocument(changed);
      if (!admitted.ok) return admitted;
      const { value } = admitted;
      return compileCourseDocument(value, id, await courseFileSha256(value), (await imagesOf(value)).images, materials);
    },
  };
}
