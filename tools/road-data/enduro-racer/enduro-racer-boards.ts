/**
 * ENDURO RACER's objects as boards ([ENDURO RACER road data](../../../docs/enduro-racer-road-data.md#enduro-racers-objects)): each
 * picture an object shows, mirrored as shown, becomes a course image of its unscaled size's drawn rows in every palette
 * it is shown in, on the texel grid by chosen lines, by the sprites' rules (scenery drawn with shadows allowed, its pen 10
 * clear). The pictures are the ROMs', provisional: the product draws its own.
 */
import { drawnName } from '../../graphics/sprite-mirror.js';
import { meanColor } from '../../../src/image/image-filter.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import {
  boardColors,
  TRANSPARENT_PENS,
  boardMaster,
  coloredColumns,
  texelsAPixel,
  turned,
} from '../shared/pixel-grid.js';
import { readSpritePalette, sizeSetPixels } from './enduro-racer-sprites.js';
import { partsOnGrid, pictureBody, type ExtractPicture } from '../shared/sprite-rules.js';
import type { JumpKind } from './enduro-racer-road.js';
import { PIXEL_ASPECT, SHADOW_PEN } from '../sega-16/display.js';

/** One way an object shows a picture: its size set, mirrored or not, in a palette. */
export interface PictureUse {
  readonly sizes: number;
  readonly mirrored: boolean;
  readonly palette: number;
}
/** A picture's image name: `enduror-<size set, five hex digits>`, then whether mirrored. */
export const pictureName = (use: Pick<PictureUse, 'sizes' | 'mirrored'>) =>
  drawnName(`enduror-${use.sizes.toString(16).padStart(5, '0')}`, use.mirrored);

/**
 * The boards the uses need, at `unit` metres a lateral unit, with each one's colored width in metres: one a name,
 * carrying every palette it is shown in (the lowest its default), its pixels (a size set's drawn rows, a mirrored
 * picture the unmirrored one's mirrored) by chosen lines onto its texel grid, a pixel `pixelUnits` across and
 * `PIXEL_ASPECT` times that down at 40 texels/m, the lines chosen from the extract's pixels, pixel 10 among them, its
 * pixel 10 clear. Its base point is its middle on its bottom edge.
 */
export function enduroRacerBoards(
  main: Uint8Array,
  words: Uint32Array,
  uses: readonly PictureUse[],
  unit: number,
  pixelUnits: number,
) {
  const sources = new Map<string, { source: ExtractPicture; palettes: Set<number>; use: PictureUse }>();
  for (const use of uses) {
    const name = pictureName(use);
    if (!sources.has(name))
      sources.set(name, { source: sizeSetPixels(main, words, use.sizes), palettes: new Set(), use });
    sources.get(name)!.palettes.add(use.palette);
  }
  const texels = texelsAPixel(pixelUnits * unit, PIXEL_ASPECT);
  const boards = [...sources]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, { source, palettes, use }]) => {
      // A mirrored picture is the unmirrored one's lines mirrored.
      const grid = partsOnGrid(source, pictureBody(source, SHADOW_PEN), texels.across, texels.down, source.height - 1);
      const anchor = { x: grid.width / 2 - 0.5, y: grid.anchorY };
      const sorted = [...palettes].sort((a, b) => a - b);
      const colors = (p: number) => boardColors(readSpritePalette(main, p).rgb555.slice(1), TRANSPARENT_PENS.sega);
      const master = boardMaster(name, grid, turned(grid.indices, grid.width, use.mirrored), anchor, sorted, colors);
      return {
        name,
        colored: coloredColumns(source.pixels, source.width, SHADOW_PEN) * pixelUnits * unit,
        width: grid.width / SPRITE_SOURCE_TEXELS_PER_METER,
        image: courseImageFile(master),
      };
    });
  return boards;
}

/**
 * A jump kind's color ([Jumps and dips](../../../docs/original-road-data.md#profile)): the linear-light mean of its size
 * set's pixels' colors in its palette (`meanColor`), the transparent (0 and 15) and the shadow's (10) aside (RGB555).
 */
export function jumpColor(main: Uint8Array, words: Uint32Array, kind: Pick<JumpKind, 'sizes' | 'palette'>) {
  const { pixels } = sizeSetPixels(main, words, kind.sizes);
  const palette = readSpritePalette(main, kind.palette).rgb555;
  const colors = [...pixels].filter((v) => v !== 0 && v !== SHADOW_PEN && v !== 15).map((v) => palette[v]!);
  if (!colors.length) throw romDiffers(`The jump's picture 0x${kind.sizes.toString(16)} has no colored pixel`);
  return meanColor(colors);
}
