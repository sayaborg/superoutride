import type { CoursePosition, SectionDocument, SpriteDocument } from '../course-document.js';
import type { CompiledCoursePosition } from '../course-geometry.js';
import type { CourseObject } from '../course-objects.js';
import type { ProfileReader } from '../geometry/profile.js';
import { expandCourseElements, expansionWork, shiftedCoursePosition } from '../course-repeat.js';
import { resolveCourseLateral } from './course-lateral.js';
import type { CourseLines } from '../course-lanes.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { requireCourse } from '../course-diagnostics.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../image/sprite.js';
import type { CourseSpriteResource } from '../course-appearance.js';
import { namedSprite, type CompiledCourseImageSource, type CompiledSpriteSource } from './course-image-source.js';
import type { createCourseSpriteResources } from './course-appearance.js';
import { brokenPieces, centreHeight } from '../../image/broken-pieces.js';

/**
 * A movable object's mass per square metre of its face, its body's width by its picture's height (Stage MO-5): the
 * one at which the median face of what BIG RUN's program breaks weighs 40 kg.
 */
export const MOVABLE_DENSITY = 1.5;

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
  section: SectionDocument,
  length: number,
  lines: CourseLines,
  assets: ReadonlyMap<string, CompiledCourseImageSource>,
  resource: ReturnType<typeof createCourseSpriteResources>,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  path: string,
): readonly CourseSpritePlacement[] {
  const placements: CourseSpritePlacement[] = [];
  expandCourseElements(
    section.sprites,
    `${path}/sprites`,
    expansionWork(COURSE_DOCUMENT_LIMITS.spritePlacements * (2 * COURSE_DOCUMENT_LIMITS.repeatDepth + 1)),
    (source, offset, at) => {
      requireCourse(
        placements.length < COURSE_DOCUMENT_LIMITS.spritePlacements,
        at,
        'Expanded sprite placement limit exceeded',
        'resource_limit',
      );
      const instance = resource(namedSprite(assets, source.image, `${at}/image`), source.palette, `${at}/palette`);
      const turn = (source.cycle?.images ?? []).map((name, i) => {
        const path = `${at}/cycle/images/${i}`;
        return resource(namedSprite(assets, name, path), source.palette, path);
      });
      const pictures = [instance, ...turn];
      // A picture folding at an anchor above its bottom edge lies on the ground below it: it stands at the ground alone.
      requireCourse(
        source.groundOffset === 0 || pictures.every(({ asset: { image } }) => image.anchorY === image.height - 0.5),
        `${at}/groundOffset`,
        'A picture not anchored at its bottom edge stands at height 0',
        'invalid_placement',
      );
      // A movable object stands, flies and breaks as its picture does: one with something to show, casting its shadow, on
      // its bottom edge.
      if (source.body?.[0]!.movable)
        requireCourse(
          pictures.every(
            ({ asset: { image } }) => image.levels[0]!.shadow !== null && image.anchorY === image.height - 0.5,
          ),
          `${at}/image`,
          "A movable object's picture stands on its bottom edge and casts a shadow: it is neither clear all over, lying nor terrain",
          'invalid_placement',
        );
      requireCourse(!(source.goal && source.tread), `${at}/goal`, 'A tread lies on every lap', 'invalid_placement');
      requireCourse(!(source.cycle && source.tread), `${at}/cycle`, 'A tread shows one picture', 'invalid_placement');
      const position = shiftedCoursePosition(resolve, offset, length)(source.at, `${at}/at`);
      placements.push(
        Object.freeze({
          source,
          path: at,
          at: position,
          l: resolveCourseLateral(source.lateral, position.s, lines, `${at}/lateral`),
          instance,
          cycle: source.cycle
            ? Object.freeze({ seconds: source.cycle.seconds, pictures: Object.freeze(pictures) })
            : null,
        }),
      );
    },
  );
  return Object.freeze(placements);
}

/**
 * The Section's solid sprites as objects, one per part of each placement's body: its middle `across` beside the
 * placement's lateral and its width, within the image's columns and no wider than its world width, from the road height
 * plus `groundOffset` up the image's world height, and, for a movable part, its mass, launch elevation and start; a placement's
 * parts in their order. The image's size is read here once; a state-selected sign cannot be solid, and an image
 * continuing sideways is solid within its own columns alone, its continuation for looks. The objects are in station
 * order, and `pictures` holds each one's placement index, the picture it is drawn by: the run reads the objects, the
 * frame their pictures.
 */
export function compileCourseSpriteObjects(
  placements: readonly CourseSpritePlacement[],
  height: ProfileReader,
): { readonly objects: readonly CourseObject[]; readonly pictures: readonly number[] } {
  const parts: { readonly object: CourseObject; readonly picture: number }[] = [];
  placements.forEach(({ source, path, at, l, instance }, sprite) => {
    const body = source.body;
    if (body === null) return;
    const { image } = instance.asset;
    // The image's columns, metres from the placement's lateral.
    const left = -(image.anchorX + 0.5) / SPRITE_SOURCE_TEXELS_PER_METER;
    const right = left + image.worldWidthMeters;
    const bottom = height.sample(at.s) + source.groundOffset;
    const top = bottom + image.height / SPRITE_SOURCE_TEXELS_PER_METER;
    body.forEach((part, i) => {
      requireCourse(
        part.width <= image.worldWidthMeters,
        `${path}/body/${i}/width`,
        'A solid width cannot exceed its image width',
        'invalid_placement',
      );
      requireCourse(
        part.across >= left && part.across <= right,
        `${path}/body/${i}/across`,
        "A solid part's middle lies within its image's columns",
        'invalid_placement',
      );
      parts.push({
        picture: sprite,
        object: Object.freeze({
          s: at.s,
          l: l + part.across,
          width: part.width,
          bottom,
          top,
          ...(source.goal && { goal: source.goal }),
          movable: part.movable
            ? Object.freeze({
                mass: MOVABLE_DENSITY * part.width * (top - bottom),
                launchRadians: (part.movable.launchDegrees * Math.PI) / 180,
                pieces: part.movable.near === null ? brokenPieces(image).bodies : WHOLE,
                centreHeight: centreHeight(image),
                near: part.movable.near
                  ? Object.freeze({
                      meters: part.movable.near.meters,
                      speedS: part.movable.near.along,
                      speedL: part.movable.near.across,
                      speedY: part.movable.near.up,
                      between: part.movable.near.between ?? null,
                    })
                  : null,
              })
            : null,
        }),
      });
    });
  });
  parts.sort((a, b) => a.object.s - b.object.s);
  return {
    objects: Object.freeze(parts.map((part) => part.object)),
    pictures: Object.freeze(parts.map((part) => part.picture)),
  };
}
