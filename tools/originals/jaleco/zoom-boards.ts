/**
 * The JALECO board's objects' pictures as course images ([CISCO HEAT road
 * data](../../../docs/originals/cisco-heat/road-data.md#its-objects)): each a sprite of the board's zoomed sprites in a
 * palette entry, mirrored where its object asks, at its scales, pen 15 transparent and pen 0 transparent where its use
 * draws it as a shadow (its sprite's attribute's bit 12) and its palette entry's color 0 where it does not, none where
 * it draws nothing; by chosen lines and the sprites' rules, its base point its bottom row's left edge, where its
 * object's lateral and height put it, lying there where K's table says so.
 */
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { namedBoardMaster, texelsAPixel } from '../shared/pixel-grid.js';
import { partsOnGrid, spriteTable, tableKey } from '../shared/sprite-rules.js';
import { SPRITE_CLEAR, SPRITE_SHADOW, SPRITE_TILE, spritePen } from './zoom-sprites.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** The index pen 0 takes where it is a color: pen 15's, free as pen 15 lies at the transparent index 0. */
const COLORED_SHADOW = 15;

/**
 * A board to draw: its image's name; its sprite's tiles from `tile`, `across` × `down`; its scales across and down,
 * 1 its own size; whether its objects mirror it; whether they draw its pen 0 as a shadow (its sprite's attribute's bit
 * 12) or as a color; how far right it stands; and its palettes, each its name and 16 colors. A board drawn both ways is two uses, two names.
 */
export interface BoardUse {
  readonly name: string;
  readonly tile: number;
  readonly across: number;
  readonly down: number;
  readonly xScale: number;
  readonly yScale: number;
  readonly mirrored: boolean;
  readonly shadows: boolean;
  /** How far right of its object's lateral it is drawn, metres: what a picture shown in turn moves by. */
  readonly right: number;
  readonly palettes: readonly { readonly name: string; readonly colors: readonly number[] }[];
}

/** How a picture drawn `right` units right of its object's lateral is named, a board of its own: `-right<units>`, `-left<units>`. */
export const asideName = (right = 0) => (right ? `-${right < 0 ? 'left' : 'right'}${Math.abs(right)}` : '');

/** A board's sprite: a use without its palettes. */
export type BoardSprite = Omit<BoardUse, 'palettes'>;

/**
 * Boards' uses gathered object by object: one a board's name, a palette each set of colors an object of a stage takes,
 * named `p<its entry, three digits>`, then `-<its stage>` where another stage gives that entry other colors.
 */
export function boardUses() {
  const uses = new Map<string, BoardUse & { palettes: { name: string; colors: readonly number[] }[] }>();
  const names = new Map<string, string>();
  return {
    /** An object of stage `stage` drawing `sprite` in its palette entry `color`, of colors `colors`. */
    add(sprite: BoardSprite, stage: number, color: number, colors: readonly number[]) {
      const use = uses.get(sprite.name) ?? { ...sprite, palettes: [] };
      uses.set(sprite.name, use);
      const key = `${sprite.name} ${stage} ${color}`;
      if (names.has(key)) return;
      const entry = `p${String(color).padStart(3, '0')}`;
      const same = use.palettes.find((p) => p.colors.join() === colors.join());
      const name = same?.name ?? `${entry}${use.palettes.some((p) => p.name.startsWith(entry)) ? `-${stage}` : ''}`;
      if (!same) use.palettes.push({ name, colors });
      names.set(key, name);
    },
    /** The palette's name of board `board` in stage `stage`'s entry `color`. */
    paletteOf: (board: string, stage: number, color: number) => names.get(`${board} ${stage} ${color}`)!,
    uses: (): readonly BoardUse[] => [...uses.values()],
  };
}

/**
 * The boards of `uses` from the sprites' tiles `rom`, a sprite's pixel at its own size `unitMetres` metres across, at its
 * use's scale across, and down its scale down's share of that times `aspect` (a screen pixel's height over its width):
 * each its name, colored columns from its left edge (metres), its clear rows' height below its lowest colored row
 * (metres), its width and its image, its palettes the use's: pen 15
 * transparent (index 0), pens 1 to 14 their own indices, and pen 0 transparent where the use draws it as a shadow,
 * else index 15 in its palette's color 0. Pictures between two roads are marked `terrain`: the ground's
 * own shape, casting no shadow.
 */
export function zoomBoards(
  rom: Uint8Array,
  uses: readonly BoardUse[],
  unitMetres: number,
  aspect: number,
  terrain: { readonly terrain?: true } = {},
) {
  return uses.flatMap((use) => {
    const { name } = use;
    const [width, height] = [use.across * SPRITE_TILE, use.down * SPRITE_TILE];
    const pixels = new Uint8Array(width * height);
    for (let ty = 0; ty < use.down; ty++)
      for (let tx = 0; tx < use.across; tx++)
        for (let y = 0; y < SPRITE_TILE; y++)
          for (let x = 0; x < SPRITE_TILE; x++) {
            const pen = spritePen(rom, use.tile + ty * use.across + tx, x, y);
            const X = tx * SPRITE_TILE + x;
            // Pen 15 lies clear, and pen 0 where it is a shadow; pen 0 a color takes `COLORED_SHADOW`.
            const clear = pen === SPRITE_CLEAR || (pen === SPRITE_SHADOW && use.shadows);
            pixels[(ty * SPRITE_TILE + y) * width + (use.mirrored ? width - 1 - X : X)] = clear
              ? 0
              : pen === SPRITE_SHADOW
                ? COLORED_SHADOW
                : pen;
          }
    const pixel = unitMetres * use.xScale;
    const texels = texelsAPixel(pixel, (aspect * use.yScale) / use.xScale);
    const source = { width, height, pixels };
    const grid = partsOnGrid(source, pixels, texels.across, texels.down, height - 1);
    if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
      throw contractUnmet(`${name} is larger than imageMasterTexels`);
    const master = namedBoardMaster(
      name,
      grid,
      grid.indices,
      { x: -0.5 - use.right * SPRITE_SOURCE_TEXELS_PER_METER, y: grid.anchorY },
      use.palettes.map((p) => ({
        name: p.name,
        colors: [0, ...p.colors.slice(1, COLORED_SHADOW), use.shadows ? 0 : p.colors[SPRITE_SHADOW]!],
      })),
      { ...(spriteTable().get(tableKey(name))?.lies ? { lies: true } : {}), ...terrain },
    );
    let [from, to] = [Infinity, -Infinity];
    pixels.forEach((v, at) => {
      if (v) [from, to] = [Math.min(from, at % width), Math.max(to, (at % width) + 1)];
    });
    // A sprite drawing nothing but its shadow (pen 0) draws no board.
    if (from === Infinity) return [];
    const across = grid.width / width / SPRITE_SOURCE_TEXELS_PER_METER;
    // Its clear rows below its lowest colored one.
    let lowest = grid.indices.length - 1;
    while (lowest >= 0 && grid.indices[lowest] === 0) lowest--;
    if (lowest < 0) throw contractUnmet(`${name} keeps none of its colored pixels at its scale`);
    const clearRows = grid.height - 1 - Math.floor(lowest / grid.width);
    return [
      {
        name,
        colored: [from * across, to * across] as const,
        clearBelow: clearRows / SPRITE_SOURCE_TEXELS_PER_METER,
        width: grid.width / SPRITE_SOURCE_TEXELS_PER_METER,
        image: courseImageFile(master),
      },
    ];
  });
}
