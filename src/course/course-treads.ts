import { meanColor } from '../image/image-filter.js';
import { extendedColumn, spriteLyingFrom, type CourseImage, type SpriteExtend } from '../image/sprite.js';
import { PICTURE_CAMERA, pictureDepthAt, pictureRowsAt, pictureTexelAcross } from '../image/picture-camera.js';
import { oncePer } from '../core/once-per.js';
import type { CourseSpriteResource } from './course-appearance.js';
import { CourseInputError, requireCourse } from './course-diagnostics.js';
import type { RouteOccurrence } from './course-route.js';
import type { SurfaceMaterial, SurfaceMaterialCatalog } from './surface-material.js';

/**
 * The shape a lying picture treads the ground by, one for each picture and shared by its placements: its size, where its
 * base point is in it, its lying rows, which of their texels are opaque, and how they continue sideways. A picture's colors
 * are none of it.
 */
export interface TreadShape {
  readonly width: number;
  readonly height: number;
  /** Its base point's column and row, `u₀ + 0.5` and `v₀ + 0.5`. */
  readonly u: number;
  readonly v: number;
  /** Its first lying row; the rows from it to `height` lie. */
  readonly from: number;
  /** Each lying row's texels from its left: `1` opaque, `0` clear. */
  readonly rows: readonly string[];
  /** How its rows go on sideways, where it does. */
  readonly extend?: SpriteExtend;
}

/**
 * A placed tread: its place among the Section's treads as placed, its base point's station and native lateral, its
 * layer's material and its picture's shape.
 */
export interface CourseTread {
  readonly order: number;
  readonly s: number;
  readonly l: number;
  readonly material: SurfaceMaterial;
  readonly shape: TreadShape;
}

/**
 * Of two pictures lying on the ground at one point, which lies over the other: the one placed later in the course, its
 * Sections in order and each one's pictures in the order they are placed (an author orders them by placing them).
 * Negative while `a` lies under `b`. The frame draws the ground's pictures by it, and a tire treads the one it puts on
 * top: a Section's treads keep their order among themselves (`CourseTread.order`), which no picture without a tread
 * changes.
 */
export function lyingOrder(a: { readonly placement: number }, b: { readonly placement: number }): number {
  return a.placement - b.placement;
}

/** A Section's treads as placed, kept as data: a course's identity is its data. */
export interface CourseTreads {
  readonly placed: readonly CourseTread[];
}

/** A course image's picture camera: its full size's, 6 m behind its base point. */
const D = PICTURE_CAMERA.distance;

/** A picture's tread shape, read once for every placement; null where no texel of it both lies and is opaque. */
const treadShape = oncePer((image: CourseImage): TreadShape | null => {
  const { pattern, width, height, anchorX, anchorY } = image.levels[0]!;
  const from = spriteLyingFrom(image);
  const rows = Array.from({ length: height - from }, (_, row) =>
    Array.from({ length: width }, (_, u) => (pattern.indexAt((from + row) * width + u) ? '1' : '0')).join(''),
  );
  return rows.some((row) => row.includes('1'))
    ? Object.freeze({
        ...{ width, height, u: anchorX + 0.5, v: anchorY + 0.5, from, rows: Object.freeze(rows) },
        ...(image.extend && { extend: image.extend }),
      })
    : null;
});

/**
 * A tread's color, that of what it throws: the linear-light mean of its picture's lying texels in its palette (RGB555),
 * read once for every placement of the picture in that palette.
 */
export const treadColor = oncePer(({ asset: { image }, palette }: CourseSpriteResource): number => {
  const { pattern, width, height } = image.levels[0]!;
  const { colors } = image.palettes[palette]!;
  const lying: number[] = [];
  for (let i = spriteLyingFrom(image) * width; i < height * width; i++) {
    const index = pattern.indexAt(i);
    if (index) lying.push(colors[index]!);
  }
  return meanColor(lying);
});

/**
 * The Section's treads, from its placements with a `tread`: each the opaque texels of its picture's lying rows as they
 * lie on the ground, where the picture camera saw them as the picture is drawn ([Pictures on the
 * road](../../docs/specifications/architecture.md#pictures-on-the-road)), in its material. A tread lies: a picture with
 * no opaque lying texel cannot be one.
 */
export function compileCourseTreads(
  placements: readonly {
    readonly source: { readonly tread?: { readonly material: string } };
    readonly path: string;
    readonly at: { readonly s: number };
    readonly l: number;
    readonly instance: { readonly asset: { readonly image: CourseImage } };
  }[],
  materials: SurfaceMaterialCatalog,
): CourseTreads {
  const treads: CourseTread[] = [];
  for (const { source, path, at, l, instance } of placements) {
    if (!source.tread) continue;
    const shape = treadShape(instance.asset.image);
    requireCourse(shape !== null, `${path}/tread`, 'A tread has opaque lying texels', 'invalid_placement');
    const material = materials.get(source.tread.material);
    if (!material) throw new CourseInputError('unresolved_reference', `${path}/tread/material`, 'Unknown material');
    treads.push(Object.freeze({ order: treads.length, s: at.s, l, material, shape }));
  }
  return Object.freeze({ placed: Object.freeze(treads) });
}

/** What a tire treads where a tread lies on top: its layer's material and its color (RGB555). */
export interface LyingTread {
  readonly material: SurfaceMaterial;
  readonly color: number;
}

/** What lies on the ground along a road made of several Sections, by route position. */
export interface TreadReader {
  /** The tread on top (`lyingOrder`) at station `s` and lateral `l`, or null. */
  at(s: number, l: number): LyingTread | null;
}

/**
 * The treads of the Sections `along` a road, in its order, as one list: a tread lies where its picture does, past its
 * Section's ends too.
 */
export function createTreadReader(
  along: readonly Pick<RouteOccurrence, 'section' | 'start' | 'lateralOrigin'>[],
): TreadReader {
  let before = 0;
  const lying = along.flatMap(({ section, start, lateralOrigin }) => {
    const { placed } = section.ground.treads;
    const first = before;
    before += placed.length;
    return placed.map((tread) => {
      const { shape } = tread;
      const s = start + tread.s;
      return Object.freeze({
        shape,
        trodden: Object.freeze({ material: tread.material, color: section.appearance.treadColors[tread.order]! }),
        s,
        l: tread.l - lateralOrigin,
        // The nearest and the farthest station its lying rows reach.
        near: s + pictureDepthAt(shape.height - shape.v, D) - D,
        far: s + pictureDepthAt(shape.from - shape.v, D) - D,
        placement: first + tread.order,
      });
    });
  });
  lying.sort((a, b) => a.near - b.near);
  const nears = Float64Array.from(lying, (t) => t.near);
  const reach = lying.reduce((most, { near, far }) => Math.max(most, far - near), 0);
  return Object.freeze({
    at(s: number, l: number): LyingTread | null {
      // From the first tread whose nearest station lies within the longest tread's reach behind `s`, on to `s`: of those
      // holding the point, the one on top.
      let top: (typeof lying)[number] | null = null;
      let lo = 0,
        hi = nears.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (nears[mid]! < s - reach) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < nears.length && nears[i]! <= s; i++) {
        const t = lying[i]!;
        if (s > t.far) continue;
        const { shape } = t;
        // Its row and column where the picture camera saw the road there, the column as it is drawn.
        const z = s - t.s + D;
        const v = Math.floor(shape.v + pictureRowsAt(z, D));
        const across = Math.floor(shape.u + (l - t.l) / pictureTexelAcross(z));
        const column = extendedColumn(across, shape.width, shape.extend ?? {});
        if (shape.rows[v - shape.from]?.[column] === '1' && (!top || lyingOrder(top, t) < 0)) top = t;
      }
      return top && top.trodden;
    },
  });
}
