/**
 * The courses' grids laid again where their places are clear ([The grid](../../../docs/originals/README.md#the-grid),
 * 2026-12-21): once a conversion has written its courses, each start gate the rule laid is laid again, its places
 * read on the course as written, its roads and its fixed objects (`gridPlaces`).
 */
import type { CourseDocument } from '../../../src/course/course-document.js';
import { CourseInputError } from '../../../src/course/course-diagnostics.js';
import { readCourseDocumentBytes } from '../../../src/course/course-document.js';
import { compileCourseDocument } from '../../../src/course/compiler/compiled-course.js';
import { resolveCourseLateral } from '../../../src/course/compiler/course-lateral.js';
import { gridPlaces } from '../../../src/course/vehicle-place.js';
import { GRID_BODIES } from '../../../src/course/run-rules.js';
import type { SurfaceMaterialCatalog } from '../../../src/course/surface-material.js';
import { requireLoaded } from '../../../src/content/content-load-error.js';
import { courseImageReader } from '../../authoring/compile-course-images.js';
import { originalFile, round3, type OriginalOutputs } from './conversion.js';
import {
  byRule,
  ruleGrid,
  ruleGrids,
  startGate,
  type GridKind,
  type GridPlace,
  type RuleStartGate,
} from './grid-rule.js';

/**
 * Each of the conversion's courses with a start gate by the rule, its gate laid again where its places are clear; and by
 * its id how far behind its origin each grid's first and last places stand then, metres, for the report.
 */
export async function clearGrids(
  outputs: OriginalOutputs,
  { materials, image }: { materials: SurfaceMaterialCatalog; image: (name: string) => Promise<Uint8Array> },
) {
  // Their pictures are the conversion's own, but the authored ones a course not the original's places.
  const own = new Set(outputs.paths);
  const imagesOf = courseImageReader(async (name) => {
    const place = `images/${name}.json`;
    return own.has(place) ? outputs.bytes(place) : image(name);
  });
  const stands: Record<string, Record<GridKind, number[]>> = {};
  for (const { name, document } of outputs.courses) {
    const sectionIndex = document.sections.findIndex((section) => section.gates.some(byRule));
    if (sectionIndex < 0) continue;
    const section = document.sections[sectionIndex]!;
    const gateIndex = section.gates.findIndex(byRule);
    const gate = section.gates[gateIndex] as RuleStartGate;
    const place = `courses/${name}.course.json`;
    const written = requireLoaded(readCourseDocumentBytes(outputs.bytes(place), originalFile(place)));
    const { images } = await imagesOf(written);
    const compiled = requireLoaded(
      await compileCourseDocument(written, name, '0'.repeat(64), images, materials, place),
    );
    const start = compiled.gates.start;
    const placeIsClear = gridPlaces(compiled);
    const lines = { boundaries: new Map(start.boundaries.map((b) => [b.id, b])), lanes: start.lanes };
    // The rule's stations are the start Section's, shifted by one length: the first slot's, as written.
    const { at, options } = gate.rule;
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
      } catch (error) {
        if (error instanceof CourseInputError && error.code === 'invalid_boundary') return false;
        throw error;
      }
      return placeIsClear(s, l, GRID_BODIES[kind]);
    };
    const grids = ruleGrids(options, clear);
    const ends = (places: readonly GridPlace[]) =>
      [places[0]!, places.at(-1)!].map((slot) => round3(options.origin.s - slot.s));
    stands[name] = { car: ends(grids.car), bike: ends(grids.bike) };
    const relaid = startGate(at, options, grids);
    const gates = section.gates.map((g, k) => (k === gateIndex ? relaid : g));
    const sections = document.sections.map((s, k) => (k === sectionIndex ? { ...s, gates } : s));
    outputs.reviseCourse(name, { ...document, sections } as CourseDocument);
  }
  return stands;
}
