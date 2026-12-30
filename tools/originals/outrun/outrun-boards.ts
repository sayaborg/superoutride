/**
 * OUTRUN's scenery as boards ([OUTRUN road data](../../../docs/originals/outrun/road-data.md#boards)): each sprite an
 * object shows, mirrored as it is shown, becomes a course image of its largest size's pixels in each palette it is
 * shown in, on the texel grid of the original's pixels at the road's scale, by the sprites' rules. The pictures are the
 * ROMs', provisional: the product draws its own.
 */
import { drawnName } from '../../graphics/sprite-mirror.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { courseImageFile } from '../../graphics/sprite-import.js';
import type { CourseImageDocument } from '../../../src/image/sprite.js';
import { stripBoard, stripExtent, widthExtent } from '../out-run-hardware/strips.js';
import { familySizes, objectAside, objectSize, spritePalette, type ObjectReads } from './outrun-sprites.js';
import { anchorPoint, OUTRUN_SPRITES, spritePixels } from '../sega-16/sprite-pixels.js';
import {
  boardColors,
  TRANSPARENT_PENS,
  boardMaster,
  coloredColumns,
  texelsAPixel,
  turned,
} from '../shared/pixel-grid.js';
import { partsOnGrid, pictureBody, shadingNames, spriteTable, tableKey } from '../shared/sprite-rules.js';
import { PIXEL_ASPECT, SHADOW_PEN } from '../sega-16/display.js';
import { UNIT_METRES } from './outrun-cross-section.js';

/** One way an object shows a sprite: mirrored or not, by an anchor and routine, in a palette. */
export interface SpriteUse {
  readonly sprite: number;
  readonly mirrored: boolean;
  readonly anchor: number;
  readonly routine: number;
  readonly palette: number;
  /** A frame of an animation no sprite names: the address of its size (its `sprite` then unused). */
  readonly frame?: number;
  /** How far right of and above its object's own place it is drawn, its pixels (`TurnedFrame`). */
  readonly offset?: { readonly right: number; readonly up: number };
}

/** A board's image name: the sprite's number, a strip's or cloud's family's address, or a frame's, then whether mirrored. */
export function boardName(objects: ObjectReads, use: Pick<SpriteUse, 'sprite' | 'routine' | 'mirrored' | 'frame'>) {
  const family = use.frame === undefined ? objects.routine(use.routine).family : undefined;
  const shown =
    use.frame !== undefined
      ? `frame-${use.frame.toString(16)}`
      : family === undefined
        ? String(use.sprite).padStart(3, '0')
        : `strip-${family.address.toString(16)}`;
  return drawnName(`outrun-${shown}`, use.mirrored);
}

/** The files of one board: its course image. */
export interface BoardFiles {
  readonly name: string;
  readonly image: { readonly path: string; readonly bytes: Uint8Array };
}

/** Whether an object of `use` stands by its edge: anchored by an edge, with no body (its routine never hits). */
export const standsByEdge = (objects: ObjectReads, use: Pick<SpriteUse, 'anchor' | 'routine'>) =>
  (use.anchor & 3) !== 0 && (use.anchor & 3) !== 3 && !objects.routine(use.routine).hits;

/** A sprite's use as a board needs it: whether it is drawn with shadows allowed (its pen 10 clear). */
export interface BoardUse extends SpriteUse {
  readonly shadows: boolean;
}

/**
 * The image name of a use of board `shown` drawn with shadows allowed or not, of all the boards' `uses`
 * (`shadingNames`): a board drawn both ways is two images, the latter's `-unshaded`.
 */
export const boardNames = (objects: ObjectReads, uses: readonly BoardUse[]) =>
  shadingNames(
    uses,
    (use) => boardName(objects, use),
    (use) => use.shadows,
  );

/** A picture as its uses show it, whichever of its palettes they show. */
interface Board {
  /** Its picture's colored columns' width (`coloredColumns`), metres: a body's most. */
  readonly colored: number;
  /** Where it reaches across from its base point on the ground, metres (`stripExtent` for a strip). */
  readonly extent: readonly [number, number];
  /** Its image `name` in `palettes`, a strip that does not loop to the scenery's `reach`. */
  readonly master: (name: string, palettes: readonly number[], reach: number) => CourseImageDocument;
}

/** Uses by the picture they show: a sprite, its mirroring and whether it is drawn with shadows allowed. */
const byPicture = (objects: ObjectReads, uses: readonly BoardUse[]) =>
  Map.groupBy(uses, (use) => pictureKey(boardName(objects, use), use.shadows));

/** The picture a use of board `shown` drawn with shadows allowed or not shows. */
export const pictureKey = (shown: string, shadows: boolean) => `${shown} ${shadows}`;

/**
 * The pictures `uses` show (`board`), by `pictureKey`, and the course images of those of them that remain boards
 * (`images`), each carrying every palette they show it in, a strip that does not loop to the scenery's `reach`.
 */
export function sceneryBoards(objects: ObjectReads, words: Uint32Array, uses: readonly BoardUse[]) {
  const boards = new Map([...byPicture(objects, uses)].map(([key, group]) => [key, boardOf(objects, words, group)]));
  return {
    board: (shown: string, shadows: boolean) => boards.get(pictureKey(shown, shadows))!,
    images(remaining: readonly BoardUse[], reach: number): BoardFiles[] {
      const nameOf = boardNames(objects, remaining);
      return [...byPicture(objects, remaining)]
        .map(([key, group]) => ({
          name: nameOf(boardName(objects, group[0]!), group[0]!.shadows),
          board: boards.get(key)!,
          // The first, by number, its default.
          palettes: [...new Set(group.map((u) => u.palette))].sort((a, b) => a - b),
        }))
        .sort((a, b) => (a.name < b.name ? -1 : 1))
        .map(({ name, board, palettes }) => ({ name, image: courseImageFile(board.master(name, palettes, reach)) }));
    },
  };
}

/**
 * The picture `group`'s uses show, made from the largest size's pixels (a family's nearest size) on its texel grid by
 * chosen lines (`chosenGrid`), a mirrored one the unmirrored output mirrored, in the palettes' own colors, by the
 * sprites' rules (`pictureBody`), drawn with shadows allowed as its drawing allows them. Across, an object standing by
 * its edge (`standsByEdge`) stands at that edge, any other at the middle of its hit extents, where a solid object's body
 * stands; down, at its anchor's (its bottom edge, middle or top edge). What its original draws on the road (drawing
 * 13) lies about its anchor (its middle). A family is a strip (`stripBoard`): a looping one its nearest size's colored
 * columns repeated, any other one wide picture of its sizes to the scenery's reach.
 */
function boardOf(objects: ObjectReads, words: Uint32Array, group: readonly BoardUse[]): Board {
  const { main } = objects;
  const first = group[0]!;
  const shown = boardName(objects, first);
  const { pixelUnits, family, lies } = objects.routine(first.routine);
  // One base point and scale for every use: the same anchor down, and by its edge alike (then the same edge).
  const base = (u: SpriteUse) => (standsByEdge(objects, u) ? u.anchor : u.anchor & 12);
  if (group.some((u) => base(u) !== base(first) || objects.routine(u.routine).pixelUnits !== pixelUnits))
    throw contractUnmet(`Board ${shown} is shown by different anchors or scales`);
  const largest = objectSize(objects, first);
  const size = { ...largest, pixels: spritePixels(words, largest, OUTRUN_SPRITES) };
  const { shadows } = first;
  const body = pictureBody(size, shadows ? SHADOW_PEN : undefined);
  const pixel = pixelUnits * UNIT_METRES;
  const colored = coloredColumns(body, size.width) * pixelUnits * UNIT_METRES;
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  const colors = (p: number) => boardColors(spritePalette(main, p).slice(1), TRANSPARENT_PENS.sega);
  const entry = spriteTable().get(tableKey(shown));
  if (family) {
    // A strip, from its family's sizes, its nearest the largest.
    const sizes = family.loops
      ? [{ picture: size, fraction: 1 }]
      : familySizes(main, family).map((s, k) => ({
          picture: { width: s.width, height: s.height, pixels: spritePixels(words, s, OUTRUN_SPRITES) },
          fraction: family.fractions![k]!,
        }));
    const strip = { loops: family.loops === true, pixel, texels, use: first, shadows, entry };
    return {
      colored,
      extent: stripExtent(size, pixel, first),
      master: (name, palettes, reach) => stripBoard(name, sizes, { ...strip, reach }, palettes, colors),
    };
  }
  const byEdge = standsByEdge(objects, first);
  const grid = partsOnGrid(size, body, texels.across, texels.down, size.height - 1);
  const aside = byEdge || lies ? 0 : (objectAside(objects, first) / pixelUnits) * (grid.width / size.width);
  const right = (first.offset?.right ?? 0) * (grid.width / size.width);
  const up = (first.offset?.up ?? 0) * (grid.gridHeight / size.height);
  const point = anchorPoint(byEdge ? first.anchor : first.anchor & 12, grid.width, grid.gridHeight, OUTRUN_SPRITES);
  const indices = turned(grid.indices, grid.width, first.mirrored);
  return {
    colored,
    extent: widthExtent(grid.width),
    master: (name, palettes) =>
      boardMaster(name, grid, indices, { x: point.x + aside - right, y: point.y + up }, palettes, colors, {
        ...(lies || entry?.lies ? { lies: true as const } : {}),
      }),
  };
}
