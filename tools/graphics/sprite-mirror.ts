import type { CourseImageDocument } from '../../src/image/sprite.js';

/** What a picture's reflection adds to its name: `<name>-mirrored` is only ever `<name>`'s reflection. */
export const REFLECTION = '-mirrored';
/** The name of `name`'s reflection. */
export const reflectionName = (name: string) => `${name}${REFLECTION}`;

/** Reflect the completed master; the game casts the reflection's shadow from it. */
export function mirrorSprite(master: CourseImageDocument): CourseImageDocument {
  const mirror = (indices: readonly number[], width: number) =>
    indices.map((_, i) => indices[Math.floor(i / width) * width + width - 1 - (i % width)]!);
  return {
    ...master,
    name: reflectionName(master.name),
    anchorX: master.width - 1 - master.anchorX,
    indices: mirror(master.indices, master.width),
  };
}
