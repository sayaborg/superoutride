import { readonlyMap } from '../../core/admission.js';
import { compileCourseGround } from '../course-ground.js';
import { compileCourseTreads } from '../course-treads.js';
import { createStripBudget } from '../strip-budget.js';
import { compileCourseStrips } from './course-strip-ground.js';
import { compileCourseClosures, type SectionClosures } from './course-closures.js';
import { compileCourseLanes, validateCourseLanes } from './course-lanes.js';
import { compileCourseParting } from './course-parting.js';
import { courseLane, type CourseLines } from '../course-lanes.js';
import { createPlanCoordinateReader } from '../geometry/plan-coordinate-reader.js';
import { dataDigest } from '../../core/data-digest.js';
import { UNSLICED, type WorkSlices } from '../../core/work-slices.js';
import {
  CourseInputError,
  courseFailure,
  courseFailures,
  courseSuccess,
  requireCourse,
  type CourseResult,
} from '../course-diagnostics.js';
import type { CourseDocument, CourseRules, SectionDocument } from '../course-document.js';
import { compileCourseGeometry, planStretch, resolveCoursePosition } from '../course-geometry.js';
import { compileMaterialCoordinateDomain, materialOuterEdges } from '../course-coordinate-domain.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import type { CompiledSection, CourseType, SectionRunValues } from './course-graph.js';
import { COURSE_PHYSICAL_RECIPE, compileCoursePhysicalContent } from './course-physical-content.js';
import { COURSE_LINK_RECIPE, compileCourseCut, entryCut, compileCourseLink, requireClosedLap } from './course-links.js';
import type { CompiledCourseImageSource } from './course-image-source.js';
import {
  compileCourseEnvironments,
  compileCourseCrowd,
  compileCourseParticles,
  compileCourseSpriteAppearance,
  createCourseSpriteResources,
} from './course-appearance.js';
import { compileCourseBoundaries } from './course-lateral.js';
import { compileCourseBarriers } from './course-barriers.js';
import { compileCourseSpriteObjects, compileCourseSpritePlacements } from './course-objects.js';
import { compileCourseGates } from './course-rules.js';
import type { SurfaceMaterialCatalog } from '../surface-material.js';

/** A Section compiled but for its exit, which is set once the Section it leads to is compiled. */
interface OpenSection extends Omit<CompiledSection, 'exit'> {
  exit: CompiledSection['exit'];
}

/** Upper-level immutable product. Consumers receive its ordinary reader/data facets, never this root. */
export interface CompiledCourse {
  readonly id: string;
  readonly type: CourseType;
  readonly rules: CourseRules;
  /** The entry Section's road direction at its origin, degrees clockwise from north: the course map's north. */
  readonly bearing: number;
  readonly gates: ReturnType<typeof compileCourseGates>;
  readonly identity: {
    /** The delivered SHA-256 of the course document it was compiled from. */
    readonly sourceSha256: string;
    /** The SHA-256 of what runs read of it (`dataDigest`): what its measured products and records are kept against. */
    readonly buildSha256: string;
  };
  /**
   * The Sections in order, the first where a run enters: each one's exit leads to the next, a circuit's last one's to
   * the first.
   */
  readonly sections: readonly [CompiledSection, ...CompiledSection[]];
}

const COURSE_COMPILER = Object.freeze({
  id: 'superoutride.course-compiler',
  version: 58,
  links: COURSE_LINK_RECIPE,
  physical: COURSE_PHYSICAL_RECIPE,
});

function reference<T>(lookup: (id: string) => T | undefined, id: string, path: string): T {
  const value = lookup(id);
  if (value === undefined)
    throw new CourseInputError('unresolved_reference', path, `Unknown reference ${JSON.stringify(id)} in this scope`);
  return value;
}

/** Expected failures in an independent construction phase; no incomplete values escape it. */
class CourseStageErrors extends Error {
  constructor(readonly errors: readonly CourseInputError[]) {
    super('Independent authoring inputs failed');
  }
}

/**
 * How a compilation runs: the work slices it pauses in (none: it runs through), and what hears its progress, the share of
 * the course's Sections compiled.
 */
export interface CourseCompileWork {
  readonly slices?: WorkSlices;
  readonly compiled?: (fraction: number) => void;
}

/** The stage's values built in order, pausing between them when `slices` is due. */
async function compileStage<T, U>(
  values: readonly T[],
  slices: WorkSlices,
  build: (value: T, index: number) => U | Promise<U>,
): Promise<U[]> {
  const result: U[] = [],
    errors: CourseInputError[] = [];
  for (const [index, value] of values.entries()) {
    if (slices.due()) await slices.pause();
    try {
      result.push(await build(value, index));
    } catch (error) {
      if (error instanceof CourseInputError) errors.push(error);
      else if (error instanceof CourseStageErrors) errors.push(...error.errors);
      else throw error;
    }
  }
  if (errors.length) throw new CourseStageErrors(Object.freeze(errors));
  return result;
}

async function compileSection(
  section: SectionDocument,
  closures: SectionClosures | undefined,
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resources: ReturnType<typeof createCourseSpriteResources>,
  materials: SurfaceMaterialCatalog,
  path: string,
  slices: WorkSlices,
) {
  const { segments, length, joints } = compileCourseGeometry(section, path);
  const resolve = (position: Parameters<typeof resolveCoursePosition>[0], at: string) =>
    resolveCoursePosition(position, joints, at);
  const lanes = compileCourseLanes(section, resolve, length, `${path}/lanes`, closures?.closed);
  const boundaries = compileCourseBoundaries(section.boundaries, lanes, resolve, `${path}/boundaries`);
  const lines: CourseLines = Object.freeze({
    boundaries: readonlyMap(boundaries.map((boundary) => [boundary.id, boundary])),
    lanes,
  });
  const stripBudget = createStripBudget();
  const { pairs, color, colorFrom, under, material } = await compileCourseStrips(
    section.strips,
    { segments, length },
    `${path}/strips`,
    resolve,
    lines,
    materials,
    stripBudget,
    slices,
  );
  validateCourseLanes(lanes, material, length, `${path}/lanes`);
  const edges = materialOuterEdges(material, `${path}/strips`);
  const barriers = compileCourseBarriers(edges);
  const physical = compileCoursePhysicalContent(section, length, resolve, path);
  // The Section's sprites and barricades expanded once: the placements, which its objects, treads and appearance share.
  const placements = compileCourseSpritePlacements(
    [...section.sprites, ...(closures?.barricades ?? [])],
    length,
    lines,
    assets,
    resources,
    resolve,
    path,
  );
  const { objects, pictures } = compileCourseSpriteObjects(placements, physical.height);
  // The crossing cars in station order: what runs read of each, and its color.
  const crossings = section.crossings
    .map((c, i) => ({ source: c, s: resolve(c.at, `${path}/crossings/${i}/at`).s }))
    .sort((a, b) => a.s - b.s);
  const lateralDomain = compileMaterialCoordinateDomain(edges);
  const run: SectionRunValues = {
    id: section.id,
    plan: Object.freeze(section.plan.map((element) => Object.freeze(planStretch(element)))),
    boundaries: Object.freeze(boundaries),
    lanes,
    ...physical,
    material,
    barriers,
    ground: compileCourseGround(material, edges, compileCourseTreads(placements, materials)),
    objects,
    crossings: Object.freeze(
      crossings.map(({ source: { vehicle, lateral, to, near }, s }) =>
        Object.freeze({ vehicle, s, l: lateral, to, meters: near.meters, speedS: near.along, speedL: near.across }),
      ),
    ),
    parting: section.parting && compileCourseParting(section.parting, boundaries, `${path}/parting`),
  };
  const opened: OpenSection = {
    ...run,
    segments,
    coordinates: createPlanCoordinateReader(segments, length, lateralDomain.lateralAt),
    appearance: Object.freeze({
      ...{ color, colorFrom, under },
      environments: compileCourseEnvironments(section, length, assets, resolve, path, lines, pairs),
      ...compileCourseSpriteAppearance(placements),
      objectPictures: pictures,
      crossingPalettes: Object.freeze(crossings.map(({ source }) => source.palette)),
      weather: compileCourseParticles(section, physical.weather, assets, resources, path),
      crowd: compileCourseCrowd(section, assets, resources, path),
    }),
    // Set once every Section is compiled: the Link to the next.
    exit: null,
  };
  return { run, section: opened, joints };
}

/**
 * Compile an admitted course document. `readCourseDocument` is the only admission; its deeply frozen
 * value cannot change across awaits. Publish only a fully validated graph, never the construction tables.
 * The catalog supplies the course's identifier (its file name stem and manifest ID) and the SHA-256
 * of its delivered document; `images` are the images it names, admitted (`compileCourseImageSources`), which courses
 * compiled together share. The work pauses between its units (a Section's stage, an expanded Strip, a
 * Strip slab) when its slice is due, and reports each compiled Section.
 */
export async function compileCourseDocument(
  document: CourseDocument,
  id: string,
  sha256: string,
  images: readonly CompiledCourseImageSource[],
  materials: SurfaceMaterialCatalog,
  documentPath = '',
  work: CourseCompileWork = {},
): Promise<CourseResult<CompiledCourse>> {
  const slices = work.slices ?? UNSLICED;
  try {
    const assets = new Map(images.map((image) => [image.id, image]));
    const resources = createCourseSpriteResources();
    const closures = compileCourseClosures(document);
    const opened = await compileStage(document.sections, slices, async (section, index) => {
      const open = await compileSection(
        section,
        closures.get(index),
        assets,
        resources,
        materials,
        `/sections/${index}`,
        slices,
      );
      work.compiled?.((index + 1) / document.sections.length);
      return open;
    });
    const sections = opened.map((open) => open.section) as [OpenSection, ...OpenSection[]];
    // The course is its Sections in order (K, 2026-12-22): each leaves by its exit for the next, a circuit's last for
    // the first, and a linear course's last by none.
    const type: CourseType = document.kind;
    requireCourse(
      type === 'LINEAR' || sections.length >= 2,
      '/sections',
      'A circuit has two Sections at least',
      'invalid_topology',
    );
    requireCourse(
      type === 'LINEAR' ||
        sections.reduce((lap, section) => lap + section.coordinates.domain.end, 0) >= COURSE_DOCUMENT_LIMITS.lapMeters,
      '/sections',
      `A circuit's lap is ${COURSE_DOCUMENT_LIMITS.lapMeters} m at least`,
      'invalid_topology',
    );
    sections.forEach(({ parting }, index) =>
      requireCourse(
        parting === null || (type === 'LINEAR' && index > 0),
        `/sections/${index}/parting`,
        type === 'LINEAR'
          ? "No road leads to a linear course's first Section, so none part at its start"
          : 'The roads of a circuit do not part',
        'invalid_topology',
      ),
    );
    sections.forEach(({ appearance }, index) =>
      requireCourse(
        type === 'CIRCUIT' || appearance.sprites.every(({ goal }) => !goal),
        `/sections/${index}/sprites`,
        'Only a circuit has road past its GOAL for a thing to stand on there alone',
        'invalid_placement',
      ),
    );
    await compileStage(sections, slices, (from, index) => {
      const path = `/sections/${index}/exit`;
      const exit = document.sections[index]!.exit;
      const nextIndex = index + 1 < sections.length ? index + 1 : type === 'CIRCUIT' ? 0 : null;
      requireCourse(
        (exit === null) === (nextIndex === null),
        path,
        nextIndex === null ? "A linear course's last Section has no exit" : 'A Section another follows has an exit',
        'invalid_topology',
      );
      if (exit === null || nextIndex === null) return;
      const lane = reference((id) => courseLane(from.lanes, id), exit.lane, `${path}/lane`);
      const to = sections[nextIndex]!;
      from.exit = compileCourseLink(
        compileCourseCut(from, lane, from.coordinates.domain.end),
        entryCut(to, `/sections/${nextIndex}/lanes`),
        path,
      );
    });
    if (type === 'CIRCUIT') requireClosedLap(sections[0], '/sections');
    const gates = compileCourseGates(
      document,
      type,
      sections,
      new Map(opened.map((open) => [open.section, open.joints])),
    );
    // Close a circuit's cycle before freezing/publication. No open Section or construction table escapes.
    for (const section of sections) Object.freeze(section);
    // The course as runs read it, with the compiler that made it, a Section met in it by reference counting as its ID
    // ([identity](../../../docs/specifications/courses.md#compiled-identity-and-project-publication)).
    const rules = Object.freeze({ maxLaps: document.maxLaps });
    const buildSha256 = await dataDigest(
      {
        compiler: COURSE_COMPILER,
        type,
        rules,
        gates,
        sections: opened.map((open) => open.run),
        exits: sections.map((section) => section.exit),
      },
      new Map(sections.map((section) => [section, section.id])),
    );
    return courseSuccess(
      Object.freeze({
        id,
        type,
        rules,
        bearing: document.bearing,
        gates,
        identity: Object.freeze({ sourceSha256: sha256, buildSha256 }),
        sections: Object.freeze(sections) as CompiledCourse['sections'],
      }),
    );
  } catch (error) {
    if (error instanceof CourseStageErrors) return courseFailures(error.errors, documentPath);
    if (error instanceof CourseInputError) return courseFailure(error, documentPath);
    throw error;
  }
}
