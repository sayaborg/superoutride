import { readonlyMap } from '../../core/admission.js';
import { compileCourseGround } from '../course-ground.js';
import { compileCourseTreads } from '../course-treads.js';
import { createStripBudget } from '../strip-budget.js';
import { compileCourseStrips } from './course-strip-ground.js';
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
import { courseImageNames, type CourseDocument, type CourseRules, type SectionDocument } from '../course-document.js';
import { compileCourseGeometry, resolveCoursePosition } from '../course-geometry.js';
import { compileMaterialCoordinateDomain, materialOuterEdges } from '../course-coordinate-domain.js';
import type { CompiledSection, CourseType } from './course-graph.js';
import { COURSE_PHYSICAL_RECIPE, compileCoursePhysicalContent } from './course-physical-content.js';
import { COURSE_LINK_RECIPE, compileCourseCut, entryCut, compileCourseLink } from './course-links.js';
import {
  COURSE_IMAGE_SOURCE_RECIPE,
  compileCourseImageSources,
  type CourseImageBytes,
  type CompiledCourseImageSource,
} from './course-image-source.js';
import { COURSE_APPEARANCE_RECIPE, compileCourseAppearance, createCourseSpriteResources } from './course-appearance.js';
import { compileCourseBoundaries } from './course-lateral.js';
import { compileCourseBarriers } from './course-barriers.js';
import { compileCourseSpriteObjects, compileCourseSpritePlacements } from './course-objects.js';
import { compileCourseGates } from './course-rules.js';
import type { SurfaceMaterialCatalog } from '../surface-material.js';

/** A Section compiled but not yet closed: its exit and appearance come when every Section is compiled. */
interface OpenSection extends Omit<CompiledSection, 'exit' | 'appearance'> {
  exit: CompiledSection['exit'];
  appearance: CompiledSection['appearance'];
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
  version: 56,
  links: COURSE_LINK_RECIPE,
  physical: COURSE_PHYSICAL_RECIPE,
  images: COURSE_IMAGE_SOURCE_RECIPE,
  appearance: COURSE_APPEARANCE_RECIPE,
});

/**
 * What no course identity holds, by the compiled value that holds it: a Section's appearance, which no run reads, and
 * where the compiler lays the course in the plan (its segments' start poses, its cuts' poses and its Links'
 * transforms), which follow from the geometry the identity holds by sine and cosine, which engines round differently:
 * a build and a browser give one course one identity.
 */
const OUTSIDE_IDENTITY = Object.freeze({
  section: new Set(['appearance']),
  segment: new Set(['start']),
  cut: new Set(['pose']),
  link: new Set(['toFromFrom']),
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
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resources: ReturnType<typeof createCourseSpriteResources>,
  materials: SurfaceMaterialCatalog,
  path: string,
  slices: WorkSlices,
) {
  const { segments, length, joints } = compileCourseGeometry(section, path);
  const resolve = (position: Parameters<typeof resolveCoursePosition>[0], at: string) =>
    resolveCoursePosition(position, joints, at);
  const lanes = compileCourseLanes(section, resolve, length, `${path}/lanes`);
  const boundaries = compileCourseBoundaries(section.boundaries, lanes, resolve, `${path}/boundaries`);
  const lines: CourseLines = Object.freeze({
    boundaries: readonlyMap(boundaries.map((boundary) => [boundary.id, boundary])),
    lanes,
  });
  const stripBudget = createStripBudget();
  const { pairs, color, colorFrom, under, ...strips } = await compileCourseStrips(
    section.strips,
    { segments, length },
    `${path}/strips`,
    resolve,
    lines,
    materials,
    stripBudget,
    slices,
  );
  validateCourseLanes(lanes, strips.material, length, `${path}/lanes`);
  const edges = materialOuterEdges(strips.material, `${path}/strips`);
  const barriers = compileCourseBarriers(edges, length);
  const physical = compileCoursePhysicalContent(section, length, resolve, path);
  // The Section's sprites expanded once: the placements, which its objects, treads and appearance share.
  const placements = compileCourseSpritePlacements(section, length, lines, assets, resolve, path);
  const { objects, pictures } = compileCourseSpriteObjects(placements, physical.height);
  const crossings = Object.freeze(
    section.crossings
      .map((c, i) =>
        Object.freeze({
          vehicle: c.vehicle,
          palette: c.palette,
          s: resolve(c.at, `${path}/crossings/${i}/at`).s,
          l: c.lateral,
          to: c.to,
          meters: c.near.meters,
          speedS: c.near.along,
          speedL: c.near.across,
        }),
      )
      .sort((a, b) => a.s - b.s),
  );
  const lateralDomain = compileMaterialCoordinateDomain(edges);
  const result: OpenSection = {
    id: section.id,
    segments,
    coordinates: createPlanCoordinateReader(segments, length, lateralDomain.lateralAt),
    boundaries: Object.freeze(boundaries),
    lanes,
    ...physical,
    ...strips,
    barriers,
    ground: compileCourseGround(strips.material, edges, compileCourseTreads(placements, materials)),
    objects,
    crossings,
    parting: section.parting && compileCourseParting(section.parting, boundaries, `${path}/parting`),
    // Set by `compileAppearance`, once every Section is compiled and before anything reads it.
    appearance: null as unknown as OpenSection['appearance'],
    // Set once every Section is compiled: the Link to the next.
    exit: null,
  };
  /** Appearance compiles once every Section is compiled. */
  const compileAppearance = () => {
    const appearance = compileCourseAppearance(
      section,
      length,
      assets,
      resources,
      resolve,
      path,
      placements,
      pictures,
      pairs,
      lines,
      physical.weather,
      { color, colorFrom, under },
    );
    result.appearance = appearance;
  };
  return {
    section: result,
    joints,
    compileAppearance,
  };
}

/**
 * Compile an admitted course document. `readCourseDocument` is the only admission; its deeply frozen
 * value cannot change across awaits. Publish only a fully validated graph, never the construction tables.
 * The catalog supplies the course's identifier (its file name stem and manifest ID) and the SHA-256
 * of its delivered document. The work pauses between its units (an image, a Section's stage, an expanded Strip, a
 * Strip slab) when its slice is due, and reports each compiled Section.
 */
export async function compileCourseDocument(
  document: CourseDocument,
  id: string,
  sha256: string,
  assetSources: readonly CourseImageBytes[],
  materials: SurfaceMaterialCatalog,
  documentPath = '',
  work: CourseCompileWork = {},
): Promise<CourseResult<CompiledCourse>> {
  const slices = work.slices ?? UNSLICED;
  try {
    const images = await compileCourseImageSources(courseImageNames(document), assetSources, slices);
    if (!images.ok) return images;
    const assets = new Map(images.value.map((asset) => [asset.id, asset]));
    const resources = createCourseSpriteResources();
    const opened = await compileStage(document.sections, slices, async (section, index) => {
      const open = await compileSection(section, assets, resources, materials, `/sections/${index}`, slices);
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
      type === 'CIRCUIT' || sections[0].parting === null,
      '/sections/0/parting',
      "No road leads to a linear course's first Section, so none part at its start",
      'invalid_topology',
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
    await compileStage(opened, slices, (open) => open.compileAppearance());
    const gates = compileCourseGates(
      document,
      type,
      sections,
      new Map(opened.map((open) => [open.section, open.joints])),
    );
    // Close a circuit's cycle before freezing/publication. No open Section or construction table escapes.
    for (const section of sections) Object.freeze(section);
    // The course as runs read it: everything it holds but its map's bearing, its Sections' appearance and where it lays
    // them in the plan, with the compiler that made it; each Section held in its list and met elsewhere by its ID
    // ([identity](../../../docs/content-and-gameplay.md#compiled-identity-and-project-publication)).
    const held = sections.map((section) => ({ ...section }));
    const outside = new Map<object, ReadonlySet<string>>(),
      rules = Object.freeze({ maxLaps: document.maxLaps });
    for (const section of held) {
      outside.set(section, OUTSIDE_IDENTITY.section);
      for (const segment of section.segments) outside.set(segment, OUTSIDE_IDENTITY.segment);
    }
    for (const { exit: link } of sections) {
      if (!link) continue;
      outside.set(link, OUTSIDE_IDENTITY.link);
      outside.set(link.from, OUTSIDE_IDENTITY.cut);
      outside.set(link.to, OUTSIDE_IDENTITY.cut);
    }
    const buildSha256 = await dataDigest(
      { compiler: COURSE_COMPILER, type, rules, gates, sections: held },
      {
        leave: (owner, key) => outside.get(owner)?.has(key) === true,
        names: new Map(sections.map((section) => [section, section.id])),
      },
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
