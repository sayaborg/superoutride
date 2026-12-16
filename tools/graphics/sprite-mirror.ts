import type { CourseImageDocument } from '../../src/image/sprite.js';

/** Reflect the completed master; the game casts the reflection's shadow from it. */
export function mirrorSprite(master: CourseImageDocument): CourseImageDocument {
  const mirror = (indices: readonly number[], width: number) =>
    indices.map((_, i) => indices[Math.floor(i / width) * width + width - 1 - (i % width)]!);
  return {
    ...master,
    name: `${master.name}-mirrored`,
    anchorX: master.width - 1 - master.anchorX,
    indices: mirror(master.indices, master.width),
  };
}
