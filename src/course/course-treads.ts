import { extentOf } from '../core/math.js';
import { meanColor } from '../image/image-filter.js';
import { spriteLyingFrom, type CourseImage } from '../image/sprite.js';
import { PICTURE_CAMERA, pictureDepthAt, pictureRowsAt, pictureTexelAcross } from '../image/picture-camera.js';
import { CourseInputError, requireCourse } from './course-diagnostics.js';
import type { SurfaceMaterial, SurfaceMaterialCatalog } from './surface-material.js';

/**
 * The shape a lying picture treads the ground by, one for each picture and shared by its placements: its size, where its
 * base point is in it, its lying rows, and which of their texels are opaque. A picture's colors are none of it.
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

/**
 * A Section's treads: each placed tread, kept as data (a course's identity is its data), and the one on top
 * (`lyingOrder`) under Section station `s` and native lateral `l`, or null.
 */
export interface CourseTreads {
  readonly placed: readonly CourseTread[];
  at(s: number, l: number): CourseTread | null;
}

/** A course image's picture camera: its full size's, 6 m behind its base point. */
const D = PICTURE_CAMERA.distance;

const NONE: CourseTreads = Object.freeze({ placed: Object.freeze([]), at: () => null });

const shapes = new WeakMap<CourseImage, TreadShape | null>();

/** A picture's tread shape, read once for every placement; null where no texel of it both lies and is opaque. */
function treadShape(image: CourseImage): TreadShape | null {
  let shape = shapes.get(image);
  if (shape === undefined) {
    const { pattern, width, height, anchorX, anchorY } = image.levels[0]!;
    const from = spriteLyingFrom(image);
    const rows = Array.from({ length: height - from }, (_, row) =>
      Array.from({ length: width }, (_, u) => (pattern.indexAt((from + row) * width + u) ? '1' : '0')).join(''),
    );
    shape = rows.some((row) => row.includes('1'))
      ? Object.freeze({ width, height, u: anchorX + 0.5, v: anchorY + 0.5, from, rows: Object.freeze(rows) })
      : null;
    shapes.set(image, shape);
  }
  return shape;
}

/** A tread's color, that of what it throws: the linear-light mean of its picture's lying texels in `palette` (RGB555). */
export function treadColor(image: CourseImage, palette: string): number {
  const { pattern, width, height, paletteRgb555 } = image.levels[0]!;
  const colors = image.palettes[palette]?.colors ?? paletteRgb555;
  const lying: number[] = [];
  for (let i = spriteLyingFrom(image) * width; i < height * width; i++) {
    const index = pattern.indexAt(i);
    if (index) lying.push(colors[index]!);
  }
  return meanColor(lying);
}

/**
 * The Section's treads, from its placements with a `tread`: each the opaque texels of its picture's lying rows as they
 * lie on the ground, where the picture camera saw them as the picture is drawn ([Pictures on the
 * road](../../docs/architecture.md#pictures-on-the-road)), in its material. A tread lies: a picture with no opaque lying
 * texel cannot be one.
 */
export function compileCourseTreads(
  placements: readonly {
    readonly source: { readonly tread?: { readonly material: string } };
    readonly path: string;
    readonly at: { readonly s: number };
    readonly l: number;
    readonly image: { readonly image: CourseImage };
  }[],
  materials: SurfaceMaterialCatalog,
): CourseTreads {
  const treads: CourseTread[] = [];
  for (const { source, path, at, l, image } of placements) {
    if (!source.tread) continue;
    const shape = treadShape(image.image);
    requireCourse(shape !== null, `${path}/tread`, 'A tread has opaque lying texels', 'invalid_placement');
    const material = materials.get(source.tread.material);
    if (!material) throw new CourseInputError('unresolved_reference', `${path}/tread/material`, 'Unknown material');
    treads.push(Object.freeze({ order: treads.length, s: at.s, l, material, shape }));
  }
  if (treads.length === 0) return NONE;
  // The nearest and the farthest station a tread's lying rows reach.
  const near = ({ s, shape }: CourseTread) => s + pictureDepthAt(shape.height - shape.v, D) - D;
  const far = ({ s, shape }: CourseTread) => s + pictureDepthAt(shape.from - shape.v, D) - D;
  treads.sort((a, b) => near(a) - near(b));
  const nears = Float64Array.from(treads, near);
  const fars = Float64Array.from(treads, far);
  const [, reach] = extentOf(fars.map((end, i) => end - nears[i]!));
  return Object.freeze({
    placed: Object.freeze(treads),
    at(s: number, l: number): CourseTread | null {
      // From the first tread whose nearest station lies within the longest tread's reach behind `s`, on to `s`: of those
      // holding the point, the one on top.
      let top: CourseTread | null = null;
      let lo = 0,
        hi = nears.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (nears[mid]! < s - reach) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < nears.length && nears[i]! <= s; i++) {
        if (s > fars[i]!) continue;
        const t = treads[i]!;
        const { shape } = t;
        // Its row and column where the picture camera saw the road there.
        const z = s - t.s + D;
        const v = Math.floor(shape.v + pictureRowsAt(z, D));
        const column = Math.floor(shape.u + (l - t.l) / pictureTexelAcross(z));
        if (shape.rows[v - shape.from]?.[column] === '1' && (top === null || top.order < t.order)) top = t;
      }
      return top;
    },
  });
}
