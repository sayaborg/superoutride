/**
 * OUTRUN's scenery as boards ([OUTRUN road data](../../../docs/outrun-road-data.md#boards)): each sprite an object
 * shows, mirrored as it is shown, becomes a course image of its largest size's pixels in each palette it is shown in, on
 * the texel grid of the original's pixels at the road's scale, by the sprites' rules. The pictures are the ROMs',
 * provisional: the product draws its own.
 */
import { drawnName } from '../../graphics/sprite-mirror.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER, type CourseImageDocument } from '../../../src/image/sprite.js';
import { stripBoard, stripExtent } from '../out-run-hardware/strips.js';
import {
  familySizes,
  OBJECT_ROUTINES,
  routineFamily,
  routinePixelUnits,
  objectAside,
  objectSize,
  routineHits,
  spritePalette,
} from './outrun-sprites.js';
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
}

/** A board's image name: the sprite's number, a strip's or cloud's family's address, or a frame's, then whether mirrored. */
export function boardName(main: Uint8Array, use: Pick<SpriteUse, 'sprite' | 'routine' | 'mirrored' | 'frame'>) {
  const family = use.frame === undefined ? routineFamily(main, use.routine) : undefined;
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
export const standsByEdge = (main: Uint8Array, use: Pick<SpriteUse, 'anchor' | 'routine'>) =>
  (use.anchor & 3) !== 0 && (use.anchor & 3) !== 3 && !routineHits(main, use.routine);

/** A sprite's use as a board needs it: whether it is drawn with shadows allowed (its pen 10 clear). */
export interface BoardUse extends SpriteUse {
  readonly shadows: boolean;
}

/**
 * The image name of a use of board `shown` drawn with shadows allowed or not, of all the boards' `uses`
 * (`shadingNames`): a board drawn both ways is two images, the latter's `-unshaded`.
 */
export const boardNames = (main: Uint8Array, uses: readonly BoardUse[]) =>
  shadingNames(
    uses,
    (use) => boardName(main, use),
    (use) => use.shadows,
  );

/** The boards `uses` need, each written as its course image (`boardMasters`). */
export function sceneryBoards(
  main: Uint8Array,
  words: Uint32Array,
  uses: readonly BoardUse[],
  reach: number,
): BoardFiles[] {
  return boardMasters(main, words, uses, reach).map(({ name, master }) => ({ name, image: courseImageFile(master!) }));
}

/**
 * What the courses need of the boards `uses` show: each board's colored columns' width (`coloredColumns`), metres, a
 * body's most, and where it reaches across on the ground (`extent`), for the scenery's reach.
 */
export function boardShapes(main: Uint8Array, words: Uint32Array, uses: readonly BoardUse[]) {
  const boards = boardMasters(main, words, uses, undefined);
  return {
    colored: new Map(boards.map((b) => [b.name, b.colored])),
    extents: new Map(boards.map((b) => [b.name, b.extent])),
  };
}

/**
 * The boards `uses` need: one a sprite, mirroring and shadow, carrying every palette it is shown in (the first, by
 * number, its default). Each is made from the largest size's pixels (a family's nearest size) on its texel grid by
 * chosen lines (`chosenGrid`), a mirrored one the unmirrored output mirrored, in the palettes' own colors, by the
 * sprites' rules (`pictureBody`), drawn with shadows allowed as its drawing allows them. Across, an object standing by
 * its edge (`standsByEdge`) stands at that edge, any other at the middle of its hit extents, where a solid object's body
 * stands; down, at its anchor's (its bottom edge, middle or top edge). What its original draws on the road (drawing
 * 13) lies about its anchor (its middle). A family is a strip (`stripBoard`): a looping one its nearest size's colored
 * columns repeated, any other one wide picture of its sizes to the scenery's `reach` (without it, its board is not
 * made).
 */
function boardMasters(
  main: Uint8Array,
  words: Uint32Array,
  uses: readonly BoardUse[],
  reach: number | undefined,
): Board[] {
  const nameOf = boardNames(main, uses);
  const groups = new Map<string, BoardUse[]>();
  for (const use of uses) {
    const name = nameOf(boardName(main, use), use.shadows);
    groups.set(name, [...(groups.get(name) ?? []), use]);
  }
  const boards: Board[] = [];
  const table = spriteTable();
  for (const [name, group] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [first] = group;
    const routine = OBJECT_ROUTINES.get(first!.routine)!;
    const pixelUnits = routinePixelUnits(main, first!.routine);
    // One base point and scale for every use: the same anchor down, and by its edge alike (then the same edge).
    const base = (u: SpriteUse) => (standsByEdge(main, u) ? u.anchor : u.anchor & 12);
    if (group.some((u) => base(u) !== base(first!) || routinePixelUnits(main, u.routine) !== pixelUnits))
      throw contractUnmet(`Board ${name} is shown by different anchors or scales`);
    const largest = objectSize(main, first!);
    const lies = routine.lies !== undefined;
    const size = { ...largest, pixels: spritePixels(words, largest, OUTRUN_SPRITES) };
    const colored = coloredColumns(size.pixels, size.width, SHADOW_PEN) * pixelUnits * UNIT_METRES;
    const texels = texelsAPixel(pixelUnits * UNIT_METRES, PIXEL_ASPECT);
    const palettes = [...new Set(group.map((u) => u.palette))].sort((a, b) => a - b);
    const colors = (p: number) => boardColors(spritePalette(main, p).slice(1), TRANSPARENT_PENS.sega);
    const byEdge = standsByEdge(main, first!);
    const id = tableKey(name);
    const family = routineFamily(main, first!.routine);
    if (family) {
      // A strip, from its family's sizes, its nearest the largest; one that does not loop only with the scenery's reach.
      const pixel = pixelUnits * UNIT_METRES;
      const extent = stripExtent(size, pixel, first!);
      if (!family.loops && reach === undefined) {
        boards.push({ name, colored, extent });
        continue;
      }
      const sizes = family.loops
        ? [{ picture: size, fraction: 1 }]
        : familySizes(main, family).map((s, k) => ({
            picture: { width: s.width, height: s.height, pixels: spritePixels(words, s, OUTRUN_SPRITES) },
            fraction: family.fractions![k]!,
          }));
      const shown = {
        loops: family.loops === true,
        reach: reach ?? 0,
        pixel,
        texels,
        use: first!,
        shadows: first!.shadows,
        entry: table.get(id),
      };
      boards.push({ name, master: stripBoard(name, sizes, shown, palettes, colors), colored, extent });
      continue;
    }
    // The sprites' rules: shadows allowed as its drawing allows them, each of its uses alike.
    const shadows = first!.shadows;
    if (group.some((u) => u.shadows !== shadows))
      throw contractUnmet(`Board ${name} is drawn with and without shadows`);
    const grid = partsOnGrid(
      size,
      pictureBody(size, shadows ? SHADOW_PEN : undefined),
      texels.across,
      texels.down,
      size.height - 1,
    );
    const aside = byEdge || lies ? 0 : (objectAside(main, first!) / pixelUnits) * (grid.width / size.width);
    const point = anchorPoint(byEdge ? first!.anchor : first!.anchor & 12, grid.width, grid.gridHeight, OUTRUN_SPRITES);
    const indices = turned(grid.indices, grid.width, first!.mirrored);
    const master = boardMaster(name, grid, indices, { x: point.x + aside, y: point.y }, palettes, colors, {
      ...(lies || table.get(id)?.lies ? { lies: true as const } : {}),
    });
    boards.push({ name, master, colored, extent: widthExtent(master) });
  }
  return boards;
}

/** Where a board reaches across from its base point, metres: half its width either side. */
const widthExtent = (master: CourseImageDocument): readonly [number, number] => {
  const half = master.width / SPRITE_SOURCE_TEXELS_PER_METER / 2;
  return [-half, half];
};

/** A board: its master, but a strip's that does not loop without the scenery's reach. */
interface Board {
  readonly name: string;
  readonly master?: CourseImageDocument;
  /** Its picture's colored columns' width, metres. */
  readonly colored: number;
  /** Where it reaches across from its base point on the ground, metres (`stripExtent` for a strip). */
  readonly extent: readonly [number, number];
}
