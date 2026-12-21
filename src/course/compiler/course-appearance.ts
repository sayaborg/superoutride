import { expandCourseElements, expansionWork, shiftedCoursePosition } from '../course-repeat.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { type CoursePosition, type SectionDocument } from '../course-document.js';
import type { CompiledCoursePosition } from '../course-geometry.js';
import { CourseInputError, requireCourse } from '../course-diagnostics.js';
import type {
  CourseAppearance,
  CourseSpriteImage,
  CourseSpriteResource,
  CourseWallAppearance,
} from '../course-appearance.js';
import type { StripGround } from '../strip-ground.js';
import type { CourseLines } from '../course-lanes.js';
import type { CompiledWall } from './course-walls.js';
import type { CourseSpritePlacement } from './course-objects.js';
import type { CompiledCourseImageSource } from './course-image-source.js';
import type { StripColorPairExtent } from './course-strip-ground.js';
import { resolveCourseLateral } from './course-lateral.js';
import { brokenPieces } from '../../image/broken-pieces.js';
import { piecePlates } from '../../image/piece-plates.js';
import type { CourseWeather } from '../course-weather.js';
import { faceOpening, openingPicture } from '../../image/opening.js';
import type { CourseImage, SpriteAsset } from '../../image/sprite.js';

/** Each face's opening as a picture, read once for every window that names it; null where it has none. */
const openings = new WeakMap<CourseImage, SpriteAsset | null>();

/** A course sky is a tile picture 80 tiles (640 px) high and opaque, so it writes every pixel it covers. */
export const SKY_TILE_ROWS = 80;

export const COURSE_APPEARANCE_RECIPE = Object.freeze({ id: 'superoutride.course-appearance', version: 17 });

/** A visible wall's picture: its color ground and the height range its opaque Strips span. */
function compileWallAppearance(wall: CompiledWall & { readonly color: StripGround }): CourseWallAppearance {
  const { left: bottom, right: top } = wall.color.coverage;
  return Object.freeze({ boundary: wall.boundary, start: wall.start, end: wall.end, bottom, top, color: wall.color });
}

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

/** Resolve saved environment and sprites through canonical geometry/assets. */
export function compileCourseAppearance(
  section: SectionDocument,
  length: number,
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resource: ReturnType<typeof createCourseSpriteResources>,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  path: string,
  walls: readonly CompiledWall[],
  ceilings: CourseAppearance['ceilings'],
  placements: readonly CourseSpritePlacement[],
  pairs: readonly StripColorPairExtent[],
  lines: CourseLines,
  weather: readonly CourseWeather[],
  ground: Pick<CourseAppearance, 'color' | 'colorFrom' | 'under'>,
): CourseAppearance {
  const source = section.environments;
  const visible = walls.filter((wall): wall is CompiledWall & { readonly color: StripGround } => wall.color !== null);
  const image = (id: string, at: string) => {
    const asset = assets.get(id);
    if (!asset) throw new CourseInputError('unresolved_reference', at, 'Unknown course asset');
    if (asset.kind !== 'sprite')
      throw new CourseInputError('invalid_image_role', at, 'Sprites require sprite patterns');
    return asset;
  };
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
    source,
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
        const face = image(w.image, `${at}/window/image`).image;
        requireCourse(!face.lies, `${at}/window/image`, "A window's face stands across the road", 'invalid_appearance');
        let opening = openings.get(face);
        if (opening === undefined) {
          const open = faceOpening(face);
          openings.set(face, (opening = open && openingPicture(face, open)));
        }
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
  const sprites = placements.map(({ source: placement, path: at, at: position, l, image: asset }) => {
    const instance = resource(asset, placement.palette, `${at}/palette`);
    // A movable placement's pieces' pictures share its palette; its standing picture and its pieces' each cast a
    // shadow, its pieces' as its own does.
    const movable = placement.body?.[0]!.movable ?? null;
    if (movable !== null)
      requireCourse(
        asset.image.levels[0]!.shadow !== null,
        `${at}/image`,
        "A movable object's pictures have shadows",
        'invalid_placement',
      );
    // A movable object flies as its own picture, or as the pieces it breaks into (`brokenPieces`), each a plate seen
    // at its steps (`piecePlates`); it flies, so it stands on its bottom edge.
    if (movable !== null)
      requireCourse(
        asset.image.anchorY === asset.image.height - 0.5,
        `${at}/image`,
        'A picture not anchored at its bottom edge stands at height 0',
        'invalid_placement',
      );
    const pieces =
      movable === null
        ? null
        : movable.near === null
          ? Object.freeze(
              brokenPieces(asset.image).map(({ picture }) =>
                Object.freeze(
                  piecePlates(picture).map((image) =>
                    resource({ kind: 'sprite' as const, image }, placement.palette, `${at}/palette`),
                  ),
                ),
              ),
            )
          : Object.freeze([Object.freeze([instance])]);
    return Object.freeze({
      instance,
      at: position,
      l,
      groundOffset: placement.groundOffset,
      pieces,
    });
  });
  // A weather stretch's particle stands in the air, wherever it is: its pictures neither extend sideways nor lie, and
  // stand on their bottom edge.
  const particles = section.weather.map((source, i) =>
    Object.freeze({
      stretch: weather[i]!,
      pictures: Object.freeze(
        source.images.map((name, j) => {
          const at = `${path}/weather/${i}/images/${j}`;
          const picture = image(name, at);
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
  );
  return Object.freeze({
    ...ground,
    environments: Object.freeze(environments),
    sprites: Object.freeze(sprites),
    walls: Object.freeze(visible.map(compileWallAppearance)),
    ceilings,
    weather: Object.freeze(particles),
  });
}
