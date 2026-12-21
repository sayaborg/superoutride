/**
 * What a conversion makes ([Raising the originals again](../../../docs/original-road-data.md#raising-the-originals-again)):
 * its files by their paths in the originals' place, and the parts of its report.
 */
import { ORIGINALS_PLACE } from '../../authoring/content-places.js';
import { formatSavedJson } from '../../../src/content/saved-json.js';
import { normalizeCoursePositions } from '../../authoring/course-joints.js';
import type { Json } from '../../authoring/json-pointer.js';
import { readCourseDocument, type CourseDocument } from '../../../src/course/course-document.js';
import type { LapRing } from './curve-plan.js';
import { planFidelity } from './heading-plan.js';
import { profileOf, type Profile } from './road-profile.js';
import { curved, laidProfile, type RoadHeights } from './vertical-curves.js';
import type { RomSet } from './rom-set.js';
import type { ReadAccount } from './read-account.js';
import { steepestGrade } from './screen-pieces.js';
import { VECTOR_RESOLUTION } from './shared-constants.js';
import type { SkyGroundCourse } from './sky-ground.js';
import { writtenGate } from './grid-rule.js';

/** Where a conversion's file lies in the repository: `path` under the originals' place (`courses/…`, `images/…`). */
export const originalFile = (path: string) => `content/${ORIGINALS_PLACE}/${path}`;

/** A conversion's files by their paths in the originals' place (`courses/<id>.course.json`, `images/<name>.json`). */
export class OriginalOutputs {
  readonly #files = new Map<string, Uint8Array>();
  readonly #pieces = new Set<string>();
  readonly #courses: SkyGroundCourse[] = [];

  /** The pictures drawn as pieces of a joined one, by name, which K's table may judge as drawn. */
  get pieces(): readonly string[] {
    return [...this.#pieces];
  }

  /** A picture drawn as a piece of a joined one ([Things of several pieces](../../../docs/original-road-data.md#things-of-several-pieces)). */
  piece(name: string) {
    this.#pieces.add(name);
  }

  /** The paths of the files, in the order they were added. */
  get paths(): readonly string[] {
    return [...this.#files.keys()];
  }

  /** The bytes of the file at `place`, which must be one of the outputs. */
  bytes(place: string): Uint8Array {
    const bytes = this.#files.get(place);
    if (!bytes) throw new Error(`${place} is not an output`);
    return bytes;
  }

  /** A file the conversion writes; a path written twice is an internal fault. */
  file(place: string, bytes: Uint8Array | string) {
    if (this.#files.has(place)) throw new Error(`${place} is written twice`);
    this.#files.set(place, typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes);
  }

  /** A file the conversion wrote, written again where a later step changes it ([Shadows at the feet](../../../docs/original-road-data.md#shadows-at-the-feet)). */
  revise(place: string, bytes: string) {
    if (!this.#files.has(place)) throw new Error(`${place} is not an output`);
    this.#files.set(place, new TextEncoder().encode(bytes));
  }

  /**
   * A course document as the ROMs alone determine it, its Positions normalized, saved as the course format admits it;
   * its path in the originals' place. Where no Strip of it reaches out to a side, `ground` is the color its ground
   * shows there, for its skies ([The color below a sky's horizon](../../../docs/original-road-data.md#the-color-below-a-skys-horizon)).
   */
  course(id: string, document: CourseDocument, ground?: number): string {
    const place = `courses/${id}.course.json`;
    this.file(place, saved(document, originalFile(place)));
    this.#courses.push({ name: id, document, ...(ground === undefined ? {} : { ground }) });
    return place;
  }

  /**
   * A course document the conversion wrote, written again where a later step changes it (its grids, `clearGrids`):
   * `document` takes the place of the one added under its id.
   */
  reviseCourse(id: string, document: CourseDocument) {
    const place = `courses/${id}.course.json`;
    this.revise(place, saved(document, originalFile(place)));
    const k = this.#courses.findIndex((course) => course.name === id);
    this.#courses[k] = { ...this.#courses[k]!, document };
  }

  /** The course documents, in the order they were added. */
  get courses(): readonly SkyGroundCourse[] {
    return this.#courses;
  }
}

/** A laid course as it is written: each start gate by the rule without what it was laid from (`writtenGate`). */
export const writtenCourse = (document: CourseDocument): CourseDocument => ({
  ...document,
  sections: document.sections.map((section) => ({ ...section, gates: section.gates.map(writtenGate) })),
});

/**
 * A course document as the ROMs alone determine it, its Positions normalized, saved as the course format admits it
 * (`writtenCourse`).
 */
function saved(document: CourseDocument, file: string) {
  const written = writtenCourse(document);
  const read = readCourseDocument(normalizeCoursePositions(written as unknown as Json).document, file);
  if (!read.ok) throw Object.assign(new Error(`${file} does not read`), { diagnostics: read.diagnostics });
  return formatSavedJson(read.value);
}

/**
 * An original's conversion: from its ROM set alone, the files it raises (its courses, pictures and skies) and its
 * report, which holds its read account ([The read account](../../../docs/original-road-data.md#the-read-account)).
 * Reading the zips and writing or comparing the files are its command's.
 */
export type Conversion = (set: RomSet) => {
  readonly outputs: OriginalOutputs;
  readonly report: Readonly<{ account: ReadAccount } & Record<string, unknown>>;
};

/** A value rounded to tenths, and to thousandths. */
export const round1 = (value: number) => Math.round(value * 10) / 10;
export const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Values' least, median and most, to a tenth, as a report gives them; none for none. */
export function spread(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? [sorted[0]!, sorted[Math.floor(sorted.length / 2)]!, sorted.at(-1)!].map(round1) : [];
}

/**
 * A road's grades as the commands report them, sampled every metre to its end: its profile's heights' range and its
 * end's, its steepest grade by its screen's `pieces` alone and with all else (jumps, dips), the pieces' `overlaps`, and
 * what its vertical curves do to it (`curveReport`).
 */
export function gradeReport(
  heights: RoadHeights,
  pieces: Profile,
  overlaps?: { readonly count: number; readonly metres: number },
) {
  const profile = laidProfile(heights);
  const stations = Array.from({ length: Math.floor(heights.length) + 1 }, (_, s) => s);
  const steepest = (p: Profile) => round3(Math.max(...stations.map((s) => Math.abs(p.grade(s)))));
  return {
    heights: [round1(Math.min(...stations.map(profile.height))), round1(Math.max(...stations.map(profile.height)))],
    endHeight: round1(profile.height(heights.length)),
    steepest: { pieces: steepest(pieces), course: steepest(profile) },
    ...(overlaps ? { overlaps: { count: overlaps.count, metres: round1(overlaps.metres) } } : {}),
    ...curveReport(heights),
  };
}

/** A lap's heights as the report gives them: its steepest grade, %, and its highest and lowest, metres from the line's. */
export function heightsReport(profile: Profile, length: number) {
  const heights = Array.from({ length: Math.ceil(length) + 1 }, (_, k) => profile.height(Math.min(k, length)));
  return {
    steepest: round1(100 * steepestGrade(profile)),
    highest: round1(Math.max(...heights)),
    lowest: round1(Math.min(...heights)),
    closes: round3(profile.height(length)),
  };
}

/**
 * What the vertical curves' rule ([Original road data](../../../docs/original-road-data.md#vertical-curves)) does to a
 * road, sampled every metre to its end: the curves it lays, the most it moves the road, the share of its length it
 * moves 0.5 m or more, and the steepest grade of the road it lays, before any jump or dip is added; none where its
 * original's road takes no rule.
 */
export function curveReport(heights: RoadHeights) {
  if (!heights.radii) return {};
  const { crest, dip } = heights.radii;
  const road = profileOf(heights.road.bends, [], heights.road.kinks);
  const laid = curved(road, heights);
  const stations = Array.from({ length: Math.floor(heights.length) + 1 }, (_, s) => s);
  const moved = stations.map((s) => Math.abs(laid.height(s) - road.height(s)));
  return {
    curves: {
      laid: laid === road ? 0 : laid.bends.filter((b) => b.curvature === -1 / crest || b.curvature === 1 / dip).length,
      most: round1(Math.max(...moved)),
      moved: round3(moved.filter((d) => d >= 0.5).length / stations.length),
      steepest: round3(Math.max(...stations.map((s) => Math.abs(laid.grade(s))))),
    },
  };
}

/** A lap's rings as the commands report them: each its start and end, metres from its table's start, and its scale. */
export const ringsReport = (rings: readonly LapRing[]) =>
  rings.map((r) => ({ from: round1(r.from), to: round1(r.to), valueCurvature: Number(r.scale.toPrecision(4)) }));

/**
 * A plan's fidelity to its table (`planFidelity`), as the commands report it: its heading's most departure, in the
 * table's resolution, and the count of positions beyond it; its position's most drift, metres; and each widened turn's
 * table positions with its heading's and position's most there.
 */
export const fidelityReport = (fidelity: ReturnType<typeof planFidelity>, span?: string) => ({
  heading: round3(fidelity.heading / VECTOR_RESOLUTION),
  beyond: fidelity.beyond.length,
  positionDrift: round3(fidelity.drift),
  widened: fidelity.turns.map((t) => ({
    ...(span === undefined ? {} : { span }),
    at: [round1(t.from), round1(t.to)],
    heading: round3(t.heading / VECTOR_RESOLUTION),
    drift: round3(t.drift),
  })),
});

/** How many of the objects that differ a report lists, for each road. */
const LISTED = 10;

/**
 * An object where it stands, along the road and across it (which follows the road's width there), and what tells it
 * from the others: its board, palette and height.
 */
export interface Standing {
  readonly position: number;
  readonly x: number;
  readonly key: string;
}

/**
 * The objects of `limit` and `ticks` paired, each kind (`key`) in position order, where they stand within `tolerance`
 * road positions of each other: how many pair, the most a pair stands apart along the road and across it, and the first
 * `LISTED` of those that pair with none on each side.
 */
export function compareStandings(limit: readonly Standing[], ticks: readonly Standing[], tolerance: number) {
  const byKey = (list: readonly Standing[]) => {
    const groups = new Map<string, Standing[]>();
    for (const o of list) (groups.get(o.key) ?? groups.set(o.key, []).get(o.key)!).push(o);
    for (const group of groups.values()) group.sort((x, y) => x.position - y.position || x.x - y.x);
    return groups;
  };
  const a = byKey(limit),
    b = byKey(ticks);
  let paired = 0,
    along = 0,
    across = 0;
  const onlyLimit: Standing[] = [],
    onlyTicks: Standing[] = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const p = a.get(key) ?? [],
      q = b.get(key) ?? [];
    let i = 0,
      j = 0;
    while (i < p.length || j < q.length) {
      const [x, y] = [p[i], q[j]];
      if (x && y && Math.abs(x.position - y.position) <= tolerance) {
        along = Math.max(along, Math.abs(x.position - y.position));
        across = Math.max(across, Math.abs(x.x - y.x));
        paired++;
        i++;
        j++;
      } else if (x && (!y || x.position < y.position)) {
        onlyLimit.push(x);
        i++;
      } else {
        onlyTicks.push(y!);
        j++;
      }
    }
  }
  const listed = (list: Standing[]) =>
    list
      .sort((x, y) => x.position - y.position)
      .slice(0, LISTED)
      .map((o) => ({ position: round3(o.position), x: round3(o.x), object: o.key }));
  return {
    limit: limit.length,
    ticks: ticks.length,
    paired,
    mostApart: { along: round3(along), across: round3(across) },
    onlyLimit: { count: onlyLimit.length, first: listed(onlyLimit) },
    onlyTicks: { count: onlyTicks.length, first: listed(onlyTicks) },
  };
}
