import { mirroredBody, mirroredExtend, type CourseImageDocument } from '../../src/image/sprite.js';

/** What a picture's reflection adds to its name: `<name>-mirrored` is only ever `<name>`'s reflection. */
export const REFLECTION = '-mirrored';
/** The name of `name`'s reflection. */
export const reflectionName = (name: string) => `${name}${REFLECTION}`;
/** The name of the picture `name` is the reflection of, or null where it is none. */
export const reflectedOf = (name: string) => (name.endsWith(REFLECTION) ? name.slice(0, -REFLECTION.length) : null);
/** The name of the picture `name` as drawn, `mirrored` or not. */
export const drawnName = (name: string, mirrored: boolean) => (mirrored ? reflectionName(name) : name);

/** Reflect the completed master; the game casts the reflection's shadow from it. */
export function mirrorSprite(master: CourseImageDocument): CourseImageDocument {
  const mirror = (indices: readonly number[], width: number) =>
    indices.map((_, i) => indices[Math.floor(i / width) * width + width - 1 - (i % width)]!);
  return {
    ...master,
    name: reflectionName(master.name),
    anchorX: master.width - 1 - master.anchorX,
    ...(master.extend && { extend: mirroredExtend(master.extend) }),
    ...(master.body && { body: mirroredBody(master.body) }),
    indices: mirror(master.indices, master.width),
  };
}
