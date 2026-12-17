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
import type { CourseWeather } from '../course-weather.js';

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
  placements: readonly CourseSpritePlacement[],
  pairs: readonly StripColorPairExtent[],
  lines: CourseLines,
  weather: readonly CourseWeather[],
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
      // A window's picture stands across the road; only which texels are colored counts, so its palette is its default.
      const position = shiftedCoursePosition(resolve, offset, length)(environment.at, `${at}/at`);
      const w = environment.window;
      let window: CourseAppearance['environments'][number]['window'] = null;
      if (w) {
        const picture = image(w.image, `${at}/window/image`);
        requireCourse(
          picture.image.extend === undefined && !picture.image.lies,
          `${at}/window/image`,
          'A window stands across the road, neither extending sideways nor lying on the ground',
          'invalid_appearance',
        );
        window = Object.freeze({
          instance: resource(picture, picture.image.defaultPalette, `${at}/window/image`),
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
    // A movable placement's knocked pieces' pictures share its palette; its standing, flying and landed pictures each cast a
    // shadow, so each has one.
    const movable = placement.body?.[0]!.movable ?? null;
    const shadowed = <Picture extends CourseSpriteImage>(picture: Picture, pictureAt: string) => {
      requireCourse(
        picture.kind === 'sprite' && picture.image.levels[0]!.shadow !== null,
        pictureAt,
        "A movable object's pictures have shadows",
        'invalid_placement',
      );
      return picture;
    };
    if (movable !== null) shadowed(asset, `${at}/image`);
    // A knocked picture is the solid object's too, so, like its standing one, it does not extend sideways; it flies,
    // so it stands on its bottom edge.
    const knockedPicture = (name: string, pictureAt: string) => {
      const picture = shadowed(image(name, pictureAt), pictureAt);
      requireCourse(
        picture.image.extend === undefined,
        pictureAt,
        'A board extending sideways cannot be solid',
        'invalid_placement',
      );
      requireCourse(
        picture.image.anchorY === picture.image.height - 0.5,
        pictureAt,
        'A picture not anchored at its bottom edge stands at height 0',
        'invalid_placement',
      );
      return resource(picture, placement.palette, `${at}/palette`);
    };
    const knocked =
      movable !== null
        ? Object.freeze(
            movable.knocked.map((piece, k) =>
              Object.freeze({
                airborne: knockedPicture(piece.airborne, `${at}/body/0/movable/knocked/${k}/airborne`),
                landed: knockedPicture(piece.landed, `${at}/body/0/movable/knocked/${k}/landed`),
              }),
            ),
          )
        : null;
    return Object.freeze({
      instance,
      at: position,
      l,
      groundOffset: placement.groundOffset,
      knocked,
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
    environments: Object.freeze(environments),
    sprites: Object.freeze(sprites),
    walls: Object.freeze(visible.map(compileWallAppearance)),
    weather: Object.freeze(particles),
  });
}
