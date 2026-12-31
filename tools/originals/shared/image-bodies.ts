/**
 * The bodies of an original's things, put on their pictures ([A thing's
 * body](../../../docs/originals/README.md#a-things-body)): a conversion raises each placement with the body its
 * original gives it (`RaisedSprite`), and once its courses are written each picture takes the body its things have.
 */
import { drawnName, reflectedOf } from '../../graphics/sprite-mirror.js';
import type { CourseDocument, SpriteDocument } from '../../../src/course/course-document.js';
import { SPRITE_SOURCE_TEXELS_PER_METER, type CourseImageDocument, type ImageBody } from '../../../src/image/sprite.js';
import { formatSavedJson } from '../../../src/content/saved-json.js';
import type { OriginalOutputs } from './conversion.js';

/** A placement as a conversion raises it: with its body, or null where its original lets vehicles through. */
export interface RaisedSprite extends SpriteDocument {
  readonly body: ImageBody | null;
}

/** Whether two bodies are one on a picture: their parts no farther apart than one of its texels, which it cannot show. */
const sameOnPicture = (a: ImageBody, b: ImageBody) =>
  a.movable === b.movable &&
  a.parts.length === b.parts.length &&
  a.parts.every((part, i) =>
    [part.across - b.parts[i]!.across, part.width - b.parts[i]!.width].every(
      (apart) => Math.abs(apart) * SPRITE_SOURCE_TEXELS_PER_METER < 1,
    ),
  );

type Sprites = CourseDocument['sections'][number]['sprites'];

/** `document` with each of its sprites, a repeat's elements too, as `each` makes it. */
function withSprites(document: CourseDocument, each: (sprite: RaisedSprite) => SpriteDocument): CourseDocument {
  const remade = (sprites: Sprites): Sprites =>
    sprites.map((sprite) =>
      sprite.kind === 'repeat'
        ? { ...sprite, elements: remade(sprite.elements as Sprites) }
        : each(sprite as RaisedSprite),
    ) as Sprites;
  return {
    ...document,
    sections: document.sections.map((section) => ({ ...section, sprites: remade(section.sprites) })),
  } as CourseDocument;
}

/** A raised course as the course format holds it: its placements without the bodies their pictures have. */
export const withoutBodies = (document: CourseDocument): CourseDocument =>
  withSprites(document, ({ body: _, ...sprite }) => sprite);

/**
 * Each picture of `outputs` its body: the one its solid placements have. A picture standing for things of more than one
 * body, a texel or more apart, is written once for each, the body most of them have under its own name
 * and each other as `<name>-2`, `-3` and on; and a placement its original lets vehicles through, of a picture with a
 * body, is `passable`. It gives the pictures written more than once, by name, with how many.
 */
export function bodiesOnImages(outputs: OriginalOutputs): Readonly<Record<string, number>> {
  const bodies = new Map<string, Map<string, number>>();
  const count = (sprite: RaisedSprite) => {
    if (sprite.body) {
      const key = JSON.stringify(sprite.body);
      const of = bodies.get(sprite.image) ?? new Map<string, number>();
      bodies.set(sprite.image, of.set(key, (of.get(key) ?? 0) + 1));
    }
    return sprite;
  };
  for (const { document } of outputs.courses) withSprites(document, count);
  // Each picture's bodies, the most placed first, each with the name of the picture that has it.
  const named = new Map<string, Map<string, string>>();
  const several: Record<string, number> = {};
  for (const [image, of] of bodies) {
    const place = `images/${image}.json`;
    const picture = JSON.parse(new TextDecoder().decode(outputs.bytes(place))) as CourseImageDocument;
    const names = new Map<string, string>();
    const written: { readonly name: string; readonly body: ImageBody }[] = [];
    for (const [key] of [...of].sort(([, a], [, b]) => b - a)) {
      const body = JSON.parse(key) as ImageBody;
      let found = written.find((one) => sameOnPicture(one.body, body));
      if (!found) {
        const reflected = reflectedOf(image);
        const name = written.length
          ? drawnName(`${reflected ?? image}-${written.length + 1}`, reflected !== null)
          : image;
        const file = formatSavedJson({ ...picture, name, body });
        if (written.length) outputs.file(`images/${name}.json`, file);
        else outputs.revise(place, file);
        written.push((found = { name, body }));
      }
      names.set(key, found.name);
    }
    named.set(image, names);
    if (written.length > 1) several[image] = written.length;
  }
  for (const { name, document } of outputs.courses)
    outputs.reviseCourse(
      name,
      withSprites(document, (sprite) => {
        const names = named.get(sprite.image);
        if (!names) return sprite;
        if (!sprite.body) return { ...sprite, passable: true };
        return { ...sprite, image: names.get(JSON.stringify(sprite.body))! };
      }),
    );
  return several;
}
