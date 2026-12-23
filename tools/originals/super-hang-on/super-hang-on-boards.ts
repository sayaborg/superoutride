/**
 * SUPER HANG-ON's pictures as course images ([SUPER HANG-ON road
 * data](../../../docs/originals/super-hang-on/road-data.md)): each sprite or frame an object shows, mirrored as shown,
 * from its largest size's pixels by chosen lines onto its texel grid at the scale the original draws it where it passes
 * the bike, in every palette it is shown in, by the sprites' rules, its pen 10 a color, its base point the middle of
 * its bottom edge. They are the original's pictures, provisional: the product's are drawn again.
 */
import { drawnName } from '../../graphics/sprite-mirror.js';
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { boardColors, TRANSPARENT_PENS, boardMaster, texelsAPixel, turned } from '../shared/pixel-grid.js';
import { partsOnGrid } from '../shared/sprite-rules.js';
import { sizeList, spriteList, spritePalette, spritePixels, SPRITE_COUNT } from './super-hang-on-sprites.js';
import { PIXEL_ASPECT } from '../sega-16/display.js';

/** One way an object shows a picture: its size list, mirrored or not, in a palette. */
export interface PictureUse {
  readonly list: number;
  readonly mirrored: boolean;
  readonly palette: number;
}

/**
 * A picture's image name by the sprites' table of `main`: `shangon-<sprite>` for a size list the sprites' table names (the lowest such sprite, three
 * digits), else `shangon-frame-<address>`; then whether mirrored.
 */
export function pictureNames(main: Uint8Array) {
  const lists = Array.from({ length: SPRITE_COUNT }, (_, sprite) => spriteList(main, sprite));
  return ({ list, mirrored }: Pick<PictureUse, 'list' | 'mirrored'>): string => {
    const sprite = lists.indexOf(list);
    const shown = sprite >= 0 ? String(sprite).padStart(3, '0') : `frame-${list.toString(16)}`;
    return drawnName(`shangon-${shown}`, mirrored);
  };
}

/**
 * The pictures `uses` need, at `pixel` metres a pixel of their largest size (`drawScales`): one a size list and
 * mirroring (`pictureNames`), carrying every palette it is shown in (the lowest its default), from its largest size's
 * pixels by chosen lines, with its width in metres. Its pen 10 is a color, as its hardware shades no pen
 * (`SHADOW_PALETTE`); its base point the middle of its bottom edge.
 */
export function superHangOnPictures(main: Uint8Array, words: Uint16Array, uses: readonly PictureUse[], pixel: number) {
  return [...Map.groupBy(uses, pictureNames(main))]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, group]) => {
      const [first] = group as [PictureUse];
      // A mirrored picture is the unmirrored one's lines mirrored.
      const source = spritePixels(words, sizeList(main, first.list)[0]!);
      const picture = { ...source, height: source.pixels.length / source.width };
      const texels = texelsAPixel(pixel, PIXEL_ASPECT);
      // Its pen 10 a color: its hardware shades no pen (`SHADOW_PALETTE`).
      const grid = partsOnGrid(picture, picture.pixels, texels.across, texels.down, picture.height - 1);
      const anchor = { x: grid.width / 2 - 0.5, y: grid.anchorY };
      const palettes = [...new Set(group.map((u) => u.palette))].sort((a, b) => a - b);
      const colors = (p: number) => boardColors(spritePalette(main, p).slice(1), TRANSPARENT_PENS.sega);
      const master = boardMaster(
        name,
        grid,
        turned(grid.indices, grid.width, first.mirrored),
        anchor,
        palettes,
        colors,
      );
      return { name, width: grid.width / SPRITE_SOURCE_TEXELS_PER_METER, image: courseImageFile(master) };
    });
}
