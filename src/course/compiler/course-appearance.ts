import { oncePer } from '../../core/once-per.js';
import { expandCourseElements, expansionWork, shiftedCoursePosition } from '../course-repeat.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { type CoursePosition, type SectionDocument } from '../course-document.js';
import type { CompiledCoursePosition } from '../course-geometry.js';
import { CourseInputError, requireCourse } from '../course-diagnostics.js';
import type { CourseAppearance, CourseSpriteImage, CourseSpriteResource } from '../course-appearance.js';
import type { CourseLines } from '../course-lanes.js';
import type { CourseSpritePlacement } from './course-objects.js';
import { namedSprite, type CompiledCourseImageSource } from './course-image-source.js';
import type { StripColorPairExtent } from './course-strip-ground.js';
import { resolveCourseLateral } from './course-lateral.js';
import { brokenPieces } from '../../image/broken-pieces.js';
import { piecePlates } from '../../image/piece-plates.js';
import type { CourseWeather } from '../course-weather.js';
import { treadColor } from '../course-treads.js';
import { faceOpening, openingPicture } from '../../image/opening.js';
import type { CourseImage, SpriteAsset } from '../../image/sprite.js';

/** Each face's opening as a picture, read once for every window that names it; null where it has none. */
const windowOpening = oncePer((face: CourseImage): SpriteAsset | null => {
  const open = faceOpening(face);
  return open && openingPicture(face, open);
});

/** A course sky is a tile picture 80 tiles (640 px) high and opaque, so it writes every pixel it covers. */
export const SKY_TILE_ROWS = 80;

/** Share one immutable image/palette binding across every Section in a compilation. */
export function createCourseSpriteResources() {
  const images = new Map<CourseSpriteImage['image'], Map<string, CourseSpriteResource>>();
  return <Image extends CourseSpriteImage>(
    asset: Image,
    palette: string,
    path: string,
  ): CourseSpriteResource<Image> => {
    requireCourse(
      Object.hasOwn(asset.image.palettes, palette),
      path,
      `Unknown sprite palette ${JSON.stringify(palette)}`,
      'unresolved_reference',
    );
    let variants = images.get(asset.image);
    if (!variants) {
      variants = new Map();
      images.set(asset.image, variants);
    }
    let resource = variants.get(palette) as CourseSpriteResource<Image> | undefined;
    if (!resource) {
      resource = Object.freeze({ asset, palette });
      variants.set(palette, resource);
    }
    return resource;
  };
}

/** The Section's environments in station order, each color pair of its Strips (`pairs`) within one of them. */
export function compileCourseEnvironments(
  section: SectionDocument,
  length: number,
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  path: string,
  lines: CourseLines,
  pairs: readonly StripColorPairExtent[],
): CourseAppearance['environments'] {
  const ordered = (positions: readonly CompiledCoursePosition[], start: number, end: number, at: string) => {
    requireCourse(
      positions.length > 0 && positions[0]!.s === start,
      at,
      'Environment knots must begin at their declared domain start',
      'invalid_appearance',
    );
    for (let i = 0; i < positions.length; i += 1)
      requireCourse(
        positions[i]!.s < end && (i === 0 || positions[i]!.s > positions[i - 1]!.s),
        `${at}/${i}/at`,
        'Environment knots must strictly increase inside the domain',
        'invalid_appearance',
      );
  };
  const environments: CourseAppearance['environments'][number][] = [];
  expandCourseElements(
    section.environments,
    `${path}/environments`,
    expansionWork(COURSE_DOCUMENT_LIMITS.environmentKnots * (2 * COURSE_DOCUMENT_LIMITS.repeatDepth + 1)),
    (environment, offset, at) => {
      requireCourse(
        environments.length < COURSE_DOCUMENT_LIMITS.environmentKnots,
        at,
        'Expanded environment knot limit exceeded',
        'resource_limit',
      );
      const b = environment.background;
      let background: CourseAppearance['environments'][number]['background'];
      if ('color' in b) background = Object.freeze({ color: b.color });
      else {
        const asset = assets.get(b.image);
        if (!asset)
          throw new CourseInputError('unresolved_reference', `${at}/background/image`, 'Unknown course asset');
        if (asset.kind !== 'background')
          throw new CourseInputError(
            'invalid_image_role',
            `${at}/background/image`,
            'Background requires the tile picture format',
          );
        requireCourse(
          asset.image.rows === SKY_TILE_ROWS && asset.image.opaque,
          `${at}/background/image`,
          `A sky is an opaque tile picture ${SKY_TILE_ROWS} tiles high`,
          'invalid_image_role',
        );
        requireCourse(
          Number.isInteger(b.horizonY) && b.horizonY < asset.image.height,
          `${at}/background/horizonY`,
          'Background horizon must be an image row',
          'invalid_image_role',
        );
        background = Object.freeze({
          asset,
          horizonY: b.horizonY,
          yawOriginRadians: (b.yawOrigin * Math.PI) / 180,
        });
      }
      // A window is its face's opening, read once for each face: the face stands across the road, which no lying
      // picture does, and colored texels close its opening left, right and above.
      const position = shiftedCoursePosition(resolve, offset, length)(environment.at, `${at}/at`);
      const w = environment.window;
      let window: CourseAppearance['environments'][number]['window'] = null;
      if (w) {
        const face = namedSprite(assets, w.image, `${at}/window/image`).image;
        requireCourse(!face.lies, `${at}/window/image`, "A window's face stands across the road", 'invalid_appearance');
        const opening = windowOpening(face);
        requireCourse(
          opening !== null,
          `${at}/window/image`,
          "A window's face has an opening at its base point, closed left, right and above",
          'invalid_appearance',
        );
        window = Object.freeze({
          opening,
          l: resolveCourseLateral(w.lateral, position.s, lines, `${at}/window/lateral`),
          groundOffset: w.groundOffset,
        });
      }
      environments.push(
        Object.freeze({
          at: position,
          name: environment.name,
          background,
          window,
          transition: environment.transition,
        }),
      );
    },
  );
  ordered(
    environments.map((e) => e.at),
    0,
    length,
    `${path}/environments`,
  );
  // A color pair is the old and the new colors of the change in force where it lies: within one environment's interval.
  for (const pair of pairs) {
    const next = environments.find((e) => e.at.s > pair.start)?.at.s ?? length;
    requireCourse(
      pair.end <= next,
      `${pair.path}/color`,
      'A color pair lies within one environment interval, from its knot to the next',
      'invalid_strip',
    );
  }
  return Object.freeze(environments);
}

type Pieces = NonNullable<CourseAppearance['sprites'][number]['pieces']>;

/** A movable picture started whole: itself, its one piece and that piece's one step. */
const wholePiece = oncePer((instance: CourseSpriteResource): Pieces => Object.freeze([Object.freeze([instance])]));

/** The pieces a picture breaks into (`brokenPieces`) in its palette, each a plate seen at its steps (`piecePlates`). */
const platedPieces = oncePer(({ asset, palette }: CourseSpriteResource): Pieces =>
  Object.freeze(
    brokenPieces(asset.image).pictures.map((picture) =>
      Object.freeze(
        piecePlates(picture, palette).map((image) =>
          Object.freeze({ asset: Object.freeze({ kind: 'sprite' as const, image }), palette }),
        ),
      ),
    ),
  ),
);

/** What a placement flies as: nothing where it stands for good, whole where one near starts it, else its pieces. */
function flyingPieces({ source, instance }: CourseSpritePlacement): Pieces | null {
  const movable = source.body?.[0]!.movable;
  if (!movable) return null;
  return movable.near ? wholePiece(instance) : platedPieces(instance);
}

/** What the Section's placements look like, and its treads among them, in their order. */
export function compileCourseSpriteAppearance(
  placements: readonly CourseSpritePlacement[],
): Pick<CourseAppearance, 'sprites' | 'treadColors'> {
  return {
    sprites: Object.freeze(
      placements.map((placement) =>
        Object.freeze({
          instance: placement.instance,
          at: placement.at,
          l: placement.l,
          groundOffset: placement.source.groundOffset,
          pieces: flyingPieces(placement),
        }),
      ),
    ),
    treadColors: Object.freeze(
      placements.filter(({ source }) => source.tread).map(({ instance }) => treadColor(instance)),
    ),
  };
}

/**
 * The particle of each of the Section's weather stretches (`weather`, in the document's order). It stands in the air,
 * wherever it is: its pictures neither extend sideways nor lie, and stand on their bottom edge.
 */
export function compileCourseParticles(
  section: SectionDocument,
  weather: readonly CourseWeather[],
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resource: ReturnType<typeof createCourseSpriteResources>,
  path: string,
): CourseAppearance['weather'] {
  return Object.freeze(
    section.weather.map((source, i) =>
      Object.freeze({
        stretch: weather[i]!,
        pictures: Object.freeze(
          source.images.map((name, j) => {
            const at = `${path}/weather/${i}/images/${j}`;
            const picture = namedSprite(assets, name, at);
            requireCourse(
              picture.image.extend === undefined &&
                !picture.image.lies &&
                picture.image.anchorY === picture.image.height - 0.5,
              at,
              "A weather particle's picture stands on its bottom edge, neither extending sideways nor lying",
              'invalid_weather',
            );
            return resource(picture, source.palette, `${path}/weather/${i}/palette`);
          }),
        ),
      }),
    ),
  );
}
