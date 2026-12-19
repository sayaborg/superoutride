import { meanColor } from '../image/image-filter.js';
import { frameAnchorX, spriteLyingFrom, type CourseImage } from '../image/sprite.js';
import { PICTURE_CAMERA, pictureDepthAt, pictureRowsAt, pictureTexelAcross } from '../image/picture-camera.js';
import type { SpriteDocument } from './course-document.js';
import { CourseInputError, requireCourse } from './course-diagnostics.js';
import { TREAD_DEPTH, type SurfaceMaterial, type SurfaceMaterialCatalog } from './surface-material.js';

/**
 * A tread where a tire stands on it: its layer's material and its picture's color, the linear-light mean of its lying
 * texels in its placement's palette (RGB555), the color of what it throws.
 */
export interface CourseTread {
  readonly material: SurfaceMaterial;
  readonly color: number;
}

/** A Section's treads: the one under Section station `s` and native lateral `l`, or null. */
export interface CourseTreads {
  at(s: number, l: number): CourseTread | null;
}

/** One placed tread: its lying texels' extent on the ground and how a point reads its picture. */
interface PlacedTread extends CourseTread {
  /** Its lying rows' nearest and farthest stations. */
  readonly near: number;
  readonly far: number;
  /** Its base point's station and native lateral, and where it is in its picture, `u₀ + 0.5` and `v₀ + 0.5`. */
  readonly s: number;
  readonly l: number;
  readonly u: number;
  readonly v: number;
  readonly from: number;
  readonly width: number;
  readonly height: number;
  readonly flip: boolean;
  readonly opaque: (offset: number) => boolean;
}

/** A course image's picture camera: its full size's, 6 m behind its base point. */
const D = PICTURE_CAMERA.distance;

const NONE: CourseTreads = Object.freeze({ at: () => null });

/**
 * The Section's treads, from its placements with a `tread`: each the opaque texels of its picture's lying rows as they
 * lie on the ground, where the picture camera saw them as the picture is drawn ([Pictures on the
 * road](../../docs/architecture.md#pictures-on-the-road)), in its material. A tread lies: a picture with no lying row cannot be one, and its material is
 * one with a density where its layer has a depth.
 */
export function compileCourseTreads(
  placements: readonly {
    readonly source: SpriteDocument;
    readonly path: string;
    readonly at: { readonly s: number };
    readonly l: number;
    readonly image: { readonly image: CourseImage };
  }[],
  materials: SurfaceMaterialCatalog,
): CourseTreads {
  const treads: PlacedTread[] = [];
  for (const { source, path, at, l, image } of placements) {
    if (!source.tread) continue;
    const asset = image.image;
    const level = asset.levels[0]!;
    const from = spriteLyingFrom(asset);
    requireCourse(from < level.height, `${path}/tread`, 'A tread is a lying picture', 'invalid_placement');
    const material = materials.get(source.tread.material);
    if (!material) throw new CourseInputError('unresolved_reference', `${path}/tread/material`, 'Unknown material');
    requireCourse(
      !((TREAD_DEPTH[material.id] ?? 0) > 0) || material.density !== undefined,
      `${path}/tread/material`,
      'A tread whose layer has a depth needs its material’s density',
      'invalid_placement',
    );
    const palette = asset.palettes[source.palette]?.colors ?? level.paletteRgb555;
    const { pattern, width, height } = level;
    const colors: number[] = [];
    for (let v = from; v < height; v++)
      for (let u = 0; u < width; u++) {
        const index = pattern.indexAt(v * width + u);
        if (index) colors.push(palette[index]!);
      }
    requireCourse(colors.length > 0, `${path}/tread`, 'A tread has opaque lying texels', 'invalid_placement');
    const v = level.anchorY + 0.5;
    treads.push(
      Object.freeze({
        material,
        color: meanColor(colors),
        near: at.s + pictureDepthAt(height - v, D) - D,
        far: at.s + pictureDepthAt(from - v, D) - D,
        s: at.s,
        l,
        u: frameAnchorX(level, asset.flip) + 0.5,
        v,
        from,
        width,
        height,
        flip: asset.flip === true,
        opaque: (offset: number) => pattern.indexAt(offset) !== 0,
      }),
    );
  }
  if (treads.length === 0) return NONE;
  treads.sort((a, b) => a.near - b.near);
  const nears = Float64Array.from(treads, (t) => t.near);
  const reach = Math.max(...treads.map((t) => t.far - t.near));
  return Object.freeze({
    at(s: number, l: number): CourseTread | null {
      // The first tread whose nearest station lies within the longest tread's reach behind `s`, then on to `s`.
      let lo = 0,
        hi = nears.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (nears[mid]! < s - reach) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < nears.length && nears[i]! <= s; i++) {
        const t = treads[i]!;
        if (s > t.far) continue;
        // Its row and column where the picture camera saw the road there.
        const z = s - t.s + D;
        const v = Math.floor(t.v + pictureRowsAt(z, D));
        const column = Math.floor(t.u + (l - t.l) / pictureTexelAcross(z));
        if (v < t.from || v >= t.height || column < 0 || column >= t.width) continue;
        const u = t.flip ? t.width - 1 - column : column;
        if (t.opaque(v * t.width + u)) return t;
      }
      return null;
    },
  });
}
