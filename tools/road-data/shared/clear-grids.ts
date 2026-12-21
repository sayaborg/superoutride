/**
 * The courses' grids laid again where their places are clear ([The grid](../../../docs/original-road-data.md#the-grid),
 * 2026-12-21): once a conversion has written its courses, each start gate the rule laid is laid again, its places
 * read on the course as written, its roads and its fixed objects (`gridPlaceClear`).
 */
import { readFile } from 'node:fs/promises';
import type { CourseDocument } from '../../../src/course/course-document.js';
import { courseImageNames, readCourseDocumentBytes } from '../../../src/course/course-document.js';
import { compileCourseDocument } from '../../../src/course/compiler/compiled-course.js';
import { resolveCourseLateral } from '../../../src/course/compiler/course-lateral.js';
import { gridPlaceClear } from '../../../src/course/vehicle-place.js';
import { GRID_BODIES } from '../../../src/course/run-rules.js';
import type { SurfaceMaterialCatalog } from '../../../src/course/surface-material.js';
import { requireLoaded } from '../../../src/content/content-load-error.js';
import { compileCourseImages } from '../../authoring/compile-course-images.js';
import { originalFile, type OriginalOutputs } from './conversion.js';
import { laidFrom, relaidStartGate, ruleGrid, type GridKind } from './grid-rule.js';

/** The bytes of image `name`: the conversion's own, else the originals' place's. */
async function imageBytes(outputs: OriginalOutputs, name: string): Promise<Uint8Array> {
  const place = `images/${name}.json`;
  return outputs.paths.includes(place) ? outputs.bytes(place) : readFile(originalFile(place));
}

/** Each of the conversion's courses with a start gate by the rule, its gate laid again where its places are clear. */
export async function clearGrids(outputs: OriginalOutputs, materials: SurfaceMaterialCatalog) {
  for (const { name, document } of outputs.courses) {
    const sectionIndex = document.sections.findIndex((section) =>
      section.gates.some((gate) => gate.kind === 'start' && laidFrom(gate) !== null),
    );
    if (sectionIndex < 0) continue;
    const section = document.sections[sectionIndex]!;
    const gateIndex = section.gates.findIndex((gate) => gate.kind === 'start');
    const gate = section.gates[gateIndex] as Extract<(typeof section.gates)[number], { kind: 'start' }>;
    const place = `courses/${name}.course.json`;
    const written = requireLoaded(readCourseDocumentBytes(outputs.bytes(place), originalFile(place)));
    const images = await Promise.all(
      courseImageNames(written).map(async (image) => ({ name: image, bytes: await imageBytes(outputs, image) })),
    );
    const prepared = await compileCourseImages(written, images);
    const compiled = requireLoaded(
      await compileCourseDocument(prepared.document, name, '0'.repeat(64), prepared.images, materials, place),
    );
    const start = compiled.gates.start;
    const lines = { boundaries: new Map(start.boundaries.map((b) => [b.id, b])), lanes: start.lanes };
    // The rule's stations are the start Section's, shifted by one length: the first slot's, as written.
    const { options } = laidFrom(gate)!;
    const rule = ruleGrid('car', options);
    const shift = compiled.gates.grid[0]!.at.s - rule[0]!.s;
    if (compiled.gates.grid.some((slot, k) => Math.abs(slot.at.s - rule[k]!.s - shift) > 1e-3))
      throw new Error(`${name}'s grid does not stand where its rule lays it`);
    const clear = (
      kind: GridKind,
      at: { readonly s: number; readonly lateral: Parameters<typeof resolveCourseLateral>[0] },
    ) => {
      const s = at.s + shift;
      // A place whose lane the road there does not hold is no place.
      let l: number;
      try {
        l = resolveCourseLateral(at.lateral, s, lines, `/grid`);
      } catch {
        return false;
      }
      return gridPlaceClear(start, s, l, GRID_BODIES[kind]);
    };
    const relaid = relaidStartGate(gate, clear)!;
    const gates = section.gates.map((g, k) => (k === gateIndex ? relaid : g));
    const sections = document.sections.map((s, k) => (k === sectionIndex ? { ...s, gates } : s));
    outputs.reviseCourse(name, { ...document, sections } as CourseDocument);
  }
}
