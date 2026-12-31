import type { CoursePosition, SectionDocument, SpriteDocument } from '../course-document.js';
import type { CompiledCoursePosition } from '../course-geometry.js';
import type { CourseObject } from '../course-objects.js';
import type { ProfileReader } from '../geometry/profile.js';
import { expandCourseElements, expansionWork, shiftedCoursePosition } from '../course-repeat.js';
import { resolveCourseLateral } from './course-lateral.js';
import type { CourseLines } from '../course-lanes.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { requireCourse } from '../course-diagnostics.js';
import { SPRITE_SOURCE_TEXELS_PER_METER, type ImageBody } from '../../image/sprite.js';
import type { CourseSpriteResource } from '../course-appearance.js';
import { namedSprite, type CompiledCourseImageSource, type CompiledSpriteSource } from './course-image-source.js';
import type { createCourseSpriteResources } from './course-appearance.js';
import { brokenPieces, centreHeight } from '../../image/broken-pieces.js';

/**
 * A movable object's mass per square metre of its face, its body's width by its picture's height (Stage MO-5): the
 * one at which the median face of what BIG RUN's program breaks weighs 40 kg.
 */
export const MOVABLE_DENSITY = 1.5;

/** The elevation a hit throws a movable object at, 30°: one value for every one (Stage MO). */
export const LAUNCH_RADIANS = (30 * Math.PI) / 180;

/** The one piece an object started moves as, whole. */
const WHOLE = Object.freeze([Object.freeze({ share: 1, across: 0, up: 0, centreAcross: 0, centreUp: 0 })]);

/**
 * One expanded sprite placement of a Section: its authored record, its document path, its resolved position and
 * lateral, and its image in its palette. Its index among the Section's placements is the sprite identity
 * race and appearance share.
 */
export interface CourseSpritePlacement {
  readonly source: SpriteDocument;
  readonly path: string;
  readonly at: CompiledCoursePosition;
  readonly l: number;
  readonly instance: CourseSpriteResource<CompiledSpriteSource>;
  /** The palette its pictures' change begins in (`SpritePalettePair`); null for one palette. */
  readonly paletteFrom: string | null;
  /** The pictures it shows in turn, `instance` first, each for `seconds`; null where it shows that alone. */
  readonly cycle: {
    readonly seconds: number;
    readonly pictures: readonly CourseSpriteResource<CompiledSpriteSource>[];
  } | null;
}

/**
 * The Section's sprites expanded once, in document order, within `spritePlacements`: the one list of placements, with
 * their identities and positions, that the object and appearance compilers read.
 */
export function compileCourseSpritePlacements(
  sprites: SectionDocument['sprites'],
  length: number,
  lines: CourseLines,
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resource: ReturnType<typeof createCourseSpriteResources>,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  path: string,
): readonly CourseSpritePlacement[] {
  const placements: CourseSpritePlacement[] = [];
  expandCourseElements(
    sprites,
    `${path}/sprites`,
    expansionWork(COURSE_DOCUMENT_LIMITS.spritePlacements * (2 * COURSE_DOCUMENT_LIMITS.repeatDepth + 1)),
    (source, offset, at) => {
      requireCourse(
        placements.length < COURSE_DOCUMENT_LIMITS.spritePlacements,
        at,
        'Expanded sprite placement limit exceeded',
        'resource_limit',
      );
      const { from, to } = typeof source.palette === 'string' ? { from: null, to: source.palette } : source.palette;
      /** Picture `name` in the placement's palette; each of a pair is the picture's own. */
      const inPalette = (name: string, path: string, palettePath: string) => {
        const asset = namedSprite(assets, name, path);
        if (from !== null) resource(asset, from, palettePath);
        return resource(asset, to, palettePath);
      };
      const instance = inPalette(source.image, `${at}/image`, `${at}/palette`);
      const turn = (source.cycle?.images ?? []).map((name, i) => {
        const path = `${at}/cycle/images/${i}`;
        return inPalette(name, path, path);
      });
      const pictures = [instance, ...turn];
      // A picture folding at an anchor above its bottom edge lies on the ground below it: it stands at the ground alone.
      requireCourse(
        source.groundOffset === 0 || pictures.every(({ asset: { image } }) => image.anchorY === image.height - 0.5),
        `${at}/groundOffset`,
        'A picture not anchored at its bottom edge stands at height 0',
        'invalid_placement',
      );
      const { body } = instance.asset.image;
      requireCourse(
        !(source.passable && !body),
        `${at}/passable`,
        'Vehicles pass through what has no body',
        'invalid_placement',
      );
      requireCourse(
        !source.near || (!!body?.movable && !source.passable),
        `${at}/near`,
        'Only a movable thing starts by itself',
        'invalid_placement',
      );
      // What moves goes on through its pictures: each stands on its bottom edge and casts a shadow, as its own does.
      requireCourse(
        !body?.movable ||
          source.passable ||
          pictures.every(
            ({ asset: { image } }) => image.levels[0]!.shadow !== null && image.anchorY === image.height - 0.5,
          ),
        `${at}/cycle`,
        "A movable thing's pictures stand on their bottom edges and cast shadows",
        'invalid_placement',
      );
      requireCourse(!(source.goal && source.tread), `${at}/goal`, 'A tread lies on every lap', 'invalid_placement');
      requireCourse(
        from === null || !(body?.movable || source.tread),
        `${at}/palette`,
        'A movable thing and a tread have one palette',
        'invalid_placement',
      );
      requireCourse(!(source.cycle && source.tread), `${at}/cycle`, 'A tread shows one picture', 'invalid_placement');
      const position = shiftedCoursePosition(resolve, offset, length)(source.at, `${at}/at`);
      placements.push(
        Object.freeze({
          source,
          path: at,
          at: position,
          l: resolveCourseLateral(source.lateral, position.s, lines, `${at}/lateral`),
          instance,
          paletteFrom: from,
          cycle: source.cycle
            ? Object.freeze({ seconds: source.cycle.seconds, pictures: Object.freeze(pictures) })
            : null,
        }),
      );
    },
  );
  return Object.freeze(placements);
}

/** The body a placement stands with: its image's, or null where it has none or vehicles pass through the placement. */
export const placedBody = ({ source, instance }: CourseSpritePlacement): ImageBody | null =>
  source.passable ? null : (instance.asset.image.body ?? null);

/**
 * The Section's solid sprites as objects, one per part of each placement's body (`placedBody`): its middle `across`
 * beside the placement's lateral and its width, from the road height plus `groundOffset` up the image's world height,
 * and, for a movable body, its mass, launch elevation and start; a placement's parts in their order. A state-selected
 * sign cannot be solid, and an image continuing sideways is solid within its own columns alone, its continuation for
 * looks. The objects are in station order, and `pictures` holds each one's placement index, the picture it is drawn by:
 * the run reads the objects, the frame their pictures.
 */
export function compileCourseSpriteObjects(
  placements: readonly CourseSpritePlacement[],
  height: ProfileReader,
): { readonly objects: readonly CourseObject[]; readonly pictures: readonly number[] } {
  const parts: { readonly object: CourseObject; readonly picture: number }[] = [];
  placements.forEach((placement, sprite) => {
    const body = placedBody(placement);
    if (body === null) return;
    const { source, at, l, instance } = placement;
    const { image } = instance.asset;
    const near = source.near ?? null;
    const bottom = height.sample(at.s) + source.groundOffset;
    const top = bottom + image.height / SPRITE_SOURCE_TEXELS_PER_METER;
    for (const { across, width } of body.parts)
      parts.push({
        picture: sprite,
        object: Object.freeze({
          s: at.s,
          l: l + across,
          width,
          bottom,
          top,
          ...(source.goal && { goal: source.goal }),
          movable: body.movable
            ? Object.freeze({
                mass: MOVABLE_DENSITY * width * (top - bottom),
                launchRadians: LAUNCH_RADIANS,
                pieces: near === null ? brokenPieces(image).bodies : WHOLE,
                centreHeight: centreHeight(image),
                near:
                  near &&
                  Object.freeze({
                    meters: near.meters,
                    speedS: near.along,
                    speedL: near.across,
                    speedY: near.up,
                    between: near.between ?? null,
                  }),
              })
            : null,
        }),
      });
  });
  parts.sort((a, b) => a.object.s - b.object.s);
  return {
    objects: Object.freeze(parts.map((part) => part.object)),
    pictures: Object.freeze(parts.map((part) => part.picture)),
  };
}
