import type { CourseImageDocument } from '../../src/image/sprite.js';

/** Reflect the completed master and shadow together; the light is not recast. */
export function mirrorSprite(master: CourseImageDocument): CourseImageDocument {
  const mirror = (indices: readonly number[], width: number) =>
    indices.map((_, i) => indices[Math.floor(i / width) * width + width - 1 - (i % width)]!);
  return {
    ...master,
    name: `${master.name}-mirrored`,
    anchorX: master.width - 1 - master.anchorX,
    indices: mirror(master.indices, master.width),
    ...(master.shadow
      ? {
          shadow: {
            ...master.shadow,
            anchorX: master.shadow.width - 1 - master.shadow.anchorX,
            indices: mirror(master.shadow.indices, master.shadow.width),
          },
        }
      : {}),
  };
}
