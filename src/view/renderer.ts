export { STRIP_ACTIVE_LIMIT } from '../course/strip-ground.js';
import { createStripRenderMetrics, type StripGroundReader, type StripRenderMetrics } from './strip-ground-sampler.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import { pictureHeightRatio, pseudoDepth, pseudoProject, type PseudoCamera } from './projection.js';
import { skyPainter, type CourseWindow, type RouteSky, type SkyPainter } from './background-transition.js';
import { mergeTerrainAndSprites } from './painter-merge.js';
import { SoftwareSurface, UNWRITTEN } from './software-surface.js';
import { pixelAt, pixelsBefore, sceneFineness } from './display-scale.js';
import { drawScaledSprite, scaledSpriteBounds, spriteSizeAt } from './sprite.js';
import type { VehicleRenderRead } from '../vehicle/physics/vehicle-contract.js';
import { generateTerrainLines, createTerrainWorkspace, type TerrainRenderParameters } from './terrain-line.js';
import { selectVehicleSprite, type VehicleSpriteImages } from '../vehicle/vehicle-sprite-set.js';
import {
  collectVisibleCourseSprites,
  spriteWidthRatio,
  type CoursePictureDrawing,
  type CourseSprite,
  type SpriteShadowPlace,
  type VisibleCourseSprite,
} from './course-sprite.js';
import { drawCeilingRows, type RouteCeiling } from './course-ceiling.js';
import { drawWallColumn, type RouteWall, type WallWorkspace } from './course-wall.js';

import { deriveVehicleLeanRadians } from './vehicle-visuals.js';
import { groundShadowSpans, layOnGround, paintGroundPictures, type GroundFrame } from './ground-pictures.js';
import { lyingOrder } from '../course/course-treads.js';
import { spriteFolds, type SpriteAsset } from '../image/sprite.js';
import type { BasePoint } from './base-point.js';

/** DEV and tool measurements of one rendered frame; the product render takes none. */
export interface RenderMeasurements {
  stripGround: StripRenderMetrics;
  terrainLineCount: number;
  terrainOutputPixels: number;
  /** Pixels the visible walls painted. */
  wallPixels: number;
  visibleSpriteCount: number;
  spriteOutputSamples: number;
  spriteWrittenPixels: number;
  playerOutputSamples: number;
  playerWrittenPixels: number;
  /**
   * The player's reference point on screen; the renderer's projection is its one authority. A render without a player
   * measures NaN here, and -1 for its variants.
   */
  playerScreenX: number;
  playerScreenY: number;
  playerYawVariant: number;
  playerBankVariant: number;
  playerRelativeYaw: number;
  spriteOutputSamplesIncludingPlayer: number;
  spriteWrittenPixelsIncludingPlayer: number;
}

/** A measurement sink to pass to every measured render. */
export function createRenderMeasurements(): RenderMeasurements {
  return {
    stripGround: createStripRenderMetrics(),
    terrainLineCount: 0,
    terrainOutputPixels: 0,
    wallPixels: 0,
    visibleSpriteCount: 0,
    spriteOutputSamples: 0,
    spriteWrittenPixels: 0,
    playerOutputSamples: 0,
    playerWrittenPixels: 0,
    playerScreenX: 0,
    playerScreenY: 0,
    playerYawVariant: 0,
    playerBankVariant: 0,
    playerRelativeYaw: 0,
    spriteOutputSamplesIncludingPlayer: 0,
    spriteWrittenPixelsIncludingPlayer: 0,
  };
}

interface RenderScene {
  /** The frame's sky: a map, or a transition between two, at the sky's yaw `skyYaw`. */
  readonly sky: RouteSky;
  readonly skyYaw: number;
  /** The windows the frame sees through, in order along the road: those ahead of the point the camera follows. */
  readonly windows: readonly CourseWindow[];
  readonly guide: { readonly coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'forwardEnd'> };
  readonly camera: PseudoCamera;
  /**
   * The player, drawn after the ground and walls and among the pictures by its base point's depth, before the nearer
   * ones; null draws none.
   */
  readonly player: RenderPlayer | null;
  readonly terrainParameters: TerrainRenderParameters;
  /** The pictures but the player's: course images, puffs and the other vehicles' pictures. */
  readonly worldSprites: readonly CourseSprite[];
  /** The visible walls on the resident Route. */
  readonly walls: readonly RouteWall[];
  /** The ceilings on the resident Route. */
  readonly ceilings: readonly RouteCeiling[];
  /** How the course pictures are drawn: as boards in the road's section, or at their full width. */
  readonly coursePictures: CoursePictureDrawing;
}

interface RenderPlayer {
  readonly vehicle: VehicleRenderRead;
  /** The player picture's anchor: its base point (`basePoint`). */
  readonly base: BasePoint;
  /** The angle its yaw image is chosen by (`vehicleSpriteYaw`). */
  readonly relativeYaw: number;
  /** The player's shadow place. */
  readonly shadow: SpriteShadowPlace;
  readonly set: VehicleSpriteImages;
}

export function createRenderWorkspace() {
  return {
    terrain: createTerrainWorkspace(),
    strips: createStripRenderMetrics(),
    /** A ground row's pixels' laterals: `(2 × pixelCentre(x) − (xGroundL + xGroundR)) / (xGroundR − xGroundL)`. */
    laterals: { first: 0, k: 1, times: 2, minus: 0, over: 1 },
    /** Each frame's walls within the visible interval and the x of each one's last column. */
    walls: [] as RouteWall[],
    wallX: [] as number[],
    wall: {
      column: new Uint16Array(0),
      heights: { first: 0, k: 1, times: -1, minus: 0, over: 1 },
      strips: createStripRenderMetrics(),
      wallPixels: 0,
    } as WallWorkspace,
    /** Each frame's ceilings within the visible interval and the y of each one's last row. */
    ceilings: [] as RouteCeiling[],
    ceilingY: [] as number[],
    ceilingStrips: createStripRenderMetrics(),
    /** Each row's shaded pixel spans. */
    shade: [] as number[],
    /**
     * The frame's frames lying on the road (`layOnGround`): pictures and shadows, each in order of the station where
     * its lying rows begin, far to near; those on the current ground row, pictures in their lying order; and their pool.
     */
    groundPictures: [] as GroundFrame[],
    groundShadows: [] as GroundFrame[],
    onPictures: [] as GroundFrame[],
    onShadows: [] as GroundFrame[],
    groundPool: [] as GroundFrame[],
    /** The frame's windows within the visible interval, far to near, and each one's depth. */
    windows: [] as CourseWindow[],
    windowD: [] as number[],
    /** A window's picture drawn alone, to find its opening. */
    windowMask: null as SoftwareSurface | null,
    windowProjection: { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 },
    /** Each screen row's terrain rows, far to near: `rowLines` from `rowFirst[y]` to `rowFirst[y + 1]`. */
    rowFirst: new Int32Array(0),
    rowLines: [] as number[],
    /**
     * The picture rows drawn after a terrain row and its walls, lying on the ground: each terrain row's first and last entry, and each
     * entry's picture, screen row and next entry (-1 ends).
     */
    laidFirst: [] as number[],
    laidLast: [] as number[],
    laidSprite: [] as number[],
    laidRow: [] as number[],
    laidNext: [] as number[],
  };
}

interface RenderOptions {
  readonly workspace: ReturnType<typeof createRenderWorkspace>;
  /** Final compiled color field in scene-local coordinates; never source-rebased or repainted. */
  readonly ground: StripGroundReader;
}

/** Where a picture shows in a drawn frame: the logical column of its middle and logical row of its top. */
export interface ShownPicture {
  readonly x: number;
  readonly top: number;
}

/**
 * The mark a watched picture's pixels carry while the frame is drawn: bit 15, which no RGB555 color sets. A pixel shows
 * the picture while it holds the mark, whatever its color; anything drawn over it writes a color without it.
 */
const WATCH_MARK = 0x8000;
const markedPictures = new WeakMap<SpriteAsset, SpriteAsset>();
/** `asset` with every color marked (`WATCH_MARK`), made once for each picture. */
function markedPicture(asset: SpriteAsset): SpriteAsset {
  let marked = markedPictures.get(asset);
  if (!marked)
    markedPictures.set(
      asset,
      (marked = Object.freeze({
        ...asset,
        levels: Object.freeze(
          asset.levels.map((level) =>
            Object.freeze({ ...level, paletteRgb555: Object.freeze(level.paletteRgb555.map((c) => c | WATCH_MARK)) }),
          ),
        ),
      })),
    );
  return marked;
}

/**
 * Where `sprite`, drawn marked (`WATCH_MARK`), shows in `target` as drawn so far, which the sky fills first: where some
 * pixel within its bounds still holds the mark; null where what was drawn after it (the nearer ground over a crest, a wall, a picture between)
 * covers all of it, or where it lies outside the frame. Its marks are then taken off, leaving its colors.
 */
function shownPicture(
  target: SoftwareSurface,
  sprite: VisibleCourseSprite,
  heightRatio: number,
  k: number,
): ShownPicture | null {
  const { x, y, scale } = sprite.projection;
  const bounds = scaledSpriteBounds(sprite.asset, scale, sprite.widthRatio, heightRatio);
  const left = Math.max(0, Math.floor(pixelAt(x + bounds.left, k))),
    right = Math.min(target.width - 1, Math.ceil(pixelAt(x + bounds.right, k))),
    top = Math.max(0, Math.floor(pixelAt(y + bounds.top, k))),
    bottom = Math.min(target.height - 1, Math.ceil(pixelAt(y + bounds.bottom, k)));
  let shows = false;
  const pixels = target.pixels;
  for (let row = top; row <= bottom; row++)
    for (let i = row * target.width + left, end = row * target.width + right; i <= end; i++)
      if (pixels[i]! & WATCH_MARK) {
        shows = true;
        pixels[i]! &= ~WATCH_MARK;
      }
  return shows ? { x: x + (bounds.left + bounds.right) / 2, top: y + bounds.top } : null;
}

/**
 * Paint with `paint` every pixel of `target`, of fineness `k`, outside the opening of the window picture `asset` at
 * logical `x`, `y`, `scale`, `widthRatio` and `heightRatio`: its colored texels, as drawn alone into `mask`.
 */
function paintOutsideWindow(
  target: SoftwareSurface,
  paint: SkyPainter,
  asset: SpriteAsset,
  x: number,
  y: number,
  scale: number,
  widthRatio: number,
  heightRatio: number,
  mask: SoftwareSurface,
  k: number,
) {
  const width = target.width;
  const bounds = scaledSpriteBounds(asset, scale, widthRatio, heightRatio);
  const left = Math.max(0, Math.floor(pixelAt(x + bounds.left, k))),
    right = Math.min(width - 1, Math.ceil(pixelAt(x + bounds.right, k))),
    top = Math.max(0, Math.floor(pixelAt(y + bounds.top, k))),
    bottom = Math.min(target.height - 1, Math.ceil(pixelAt(y + bounds.bottom, k)));
  const open = left <= right && top <= bottom;
  if (open) {
    for (let row = top; row <= bottom; row++) mask.pixels.fill(UNWRITTEN, row * width + left, row * width + right + 1);
    drawScaledSprite(mask, asset, x, y, scale, top, bottom + 1, widthRatio, heightRatio, k);
  }
  if (!open) {
    paint(target, 0, target.height, 0, width);
    return;
  }
  paint(target, 0, top, 0, width);
  for (let row = top; row <= bottom; row++) {
    let run = 0;
    for (let column = left, i = row * width + left; column <= right; column++, i++)
      if (mask.pixels[i] !== UNWRITTEN) {
        if (column > run) paint(target, row, row + 1, run, column);
        run = column + 1;
      }
    if (run < width) paint(target, row, row + 1, run, width);
  }
  paint(target, bottom + 1, target.height, 0, width);
}

/**
 * Render the driving frame into `target`, a scene frame of any fineness (`sceneFineness`): every coordinate logical,
 * each display pixel measured at its logical centre (`pixelCentre`); with `watched`, the name of a picture among the world's, where that picture
 * shows (`ShownPicture`) under the ground, walls and pictures drawn after it, but not the player's picture or those
 * nearer than it, else null.
 */
export function renderDriving(
  target: SoftwareSurface,
  {
    sky,
    skyYaw,
    windows,
    guide,
    camera,
    player,
    terrainParameters,
    worldSprites,
    walls,
    ceilings,
    coursePictures,
  }: RenderScene,
  { ground, workspace }: RenderOptions,
  measurements: RenderMeasurements | null = null,
  watched: string | null = null,
): ShownPicture | null {
  const renderCamera = camera;
  const k = sceneFineness(target);
  // Every standing picture's height is drawn at f·cos(pitch)/d, as a wall's and the ground's are.
  const heightRatio = pictureHeightRatio(camera);
  // The terrain's forward visible interval also bounds the course sprites; it is computed once per frame.
  const { lines: terrain, visible } = generateTerrainLines(guide, camera, terrainParameters, k, workspace.terrain);
  const height = target.height;
  const cameraSky = skyPainter(sky, renderCamera, skyYaw, height, k);
  // The windows in view, far to near ([Ground and background](../../docs/architecture.md#ground-and-background)): the
  // frame begins with the farthest one's background; each repaints all outside its opening, at its depth, with the
  // background before its knot, the nearest with the frame's sky, before the pictures at its knot and all nearer.
  const shownWindows = workspace.windows,
    windowD = workspace.windowD;
  shownWindows.length = windowD.length = 0;
  if (visible)
    for (let i = windows.length - 1; i >= 0; i--) {
      const d = pseudoDepth(windows[i]!.picture.sRender, renderCamera.s);
      if (d >= visible.dStart && d <= visible.dEnd) {
        shownWindows.push(windows[i]!);
        windowD.push(d);
      }
    }
  const beyond = shownWindows.length
    ? skyPainter({ from: null, to: shownWindows[0]!.beyond, p: 1 }, renderCamera, skyYaw, height, k)
    : cameraSky;
  beyond(target, 0, height, 0, target.width);
  if (shownWindows.length && (workspace.windowMask?.width !== target.width || workspace.windowMask.height !== height))
    workspace.windowMask = new SoftwareSurface(target.width, height);
  let windowIndex = 0;
  // Each window not yet drawn beyond depth `d`, or at it when `at`.
  const passWindows = (d: number, at: boolean) => {
    for (; windowIndex < shownWindows.length; windowIndex++) {
      const windowDepth = windowD[windowIndex]!;
      if (windowDepth < d || (windowDepth === d && !at)) return;
      const window = shownWindows[windowIndex]!;
      const outside =
        windowIndex === shownWindows.length - 1
          ? cameraSky
          : skyPainter({ from: null, to: window.before, p: 1 }, renderCamera, skyYaw, height, k);
      const { picture } = window;
      const projection = pseudoProject(
        { x: picture.x, y: picture.y, z: picture.z, s: picture.sRender },
        renderCamera,
        workspace.windowProjection,
      );
      paintOutsideWindow(
        target,
        outside,
        picture.asset,
        projection.x,
        projection.y,
        projection.scale,
        spriteWidthRatio(picture, renderCamera, coursePictures),
        heightRatio,
        workspace.windowMask!,
        k,
      );
    }
  };
  const visibleSprites = visible
    ? collectVisibleCourseSprites(worldSprites, renderCamera, visible.dStart, visible.dEnd, coursePictures)
    : [];
  const playerProjection = player && pseudoProject(player.base, camera);
  const relativeYaw = player ? player.relativeYaw : NaN;
  const selected = player && selectVehicleSprite(player.set, relativeYaw, deriveVehicleLeanRadians(player.vehicle));
  // A picture on the road lays its rows below its base point and an image that all lies on the road, and every picture
  // that casts a shadow lays it there at the size its picture is drawn at, all drawn as the ground rows are
  // (`layOnGround`); an image that all lies does not stand.
  const groundPictures = workspace.groundPictures,
    groundShadows = workspace.groundShadows;
  groundPictures.length = groundShadows.length = 0;
  if (visible) {
    const near = camera.s + visible.dStart,
      far = camera.s + visible.dEnd;
    let used = 0;
    for (const sprite of worldSprites) {
      const d = pseudoDepth(sprite.sRender, camera.s);
      const level = d > 0 ? spriteSizeAt(sprite.asset, camera.focalLength * (1 / d)) : 0;
      used = layOnGround(
        sprite,
        groundPictures,
        groundShadows,
        workspace.groundPool,
        used,
        camera,
        heightRatio,
        level,
        terrainParameters.reversed,
      );
    }
    if (player)
      used = layOnGround(
        { sRender: player.base.s, ...player.base, asset: selected!.asset, shadow: player.shadow },
        groundPictures,
        groundShadows,
        workspace.groundPool,
        used,
        camera,
        heightRatio,
        spriteSizeAt(selected!.asset, playerProjection!.scale),
      );
    const within = (frames: GroundFrame[]) => {
      let kept = 0;
      for (const frame of frames) if (frame.sFar >= near && frame.sNear <= far) frames[kept++] = frame;
      frames.length = kept;
      frames.sort((a, b) => b.sFar - a.sFar);
    };
    within(groundPictures);
    within(groundShadows);
  }
  const sprites = visibleSprites.some((sprite) => sprite.asset.lies && sprite.l !== undefined)
    ? visibleSprites.filter((sprite) => !(sprite.asset.lies && sprite.l !== undefined))
    : visibleSprites;
  // Walls reaching the visible interval; each paints a column after every terrain row at its stations.
  const shownWalls = workspace.walls,
    wallX = workspace.wallX,
    wallWorkspace = workspace.wall;
  shownWalls.length = wallX.length = 0;
  wallWorkspace.wallPixels = 0;
  if (visible)
    for (const wall of walls)
      if (wall.end >= camera.s + visible.dStart && wall.start <= camera.s + visible.dEnd) {
        shownWalls.push(wall);
        wallX.push(NaN);
      }
  // Ceilings reaching the visible interval; each paints its rows after every terrain row at its stations.
  const shownCeilings = workspace.ceilings,
    ceilingY = workspace.ceilingY;
  shownCeilings.length = ceilingY.length = 0;
  if (visible)
    for (const ceiling of ceilings)
      if (ceiling.end >= camera.s + visible.dStart && ceiling.start <= camera.s + visible.dEnd) {
        shownCeilings.push(ceiling);
        ceilingY.push(NaN);
      }

  let terrainOutputPixels = 0;
  let spriteOutputSamples = 0;
  let spriteWrittenPixels = 0;

  const stripStats = workspace.strips;
  stripStats.activeStrips = stripStats.outputPixels = 0;
  // Each display row's terrain rows, far to near, for the picture rows lying on the ground.
  if (workspace.rowFirst.length < height + 1) workspace.rowFirst = new Int32Array(height + 1);
  const rowFirst = workspace.rowFirst,
    rowLines = workspace.rowLines;
  rowFirst.fill(0);
  for (const line of terrain) rowFirst[line.y + 1]!++;
  for (let y = 0; y < height; y++) rowFirst[y + 1]! += rowFirst[y]!;
  rowLines.length = terrain.length;
  for (let i = 0; i < terrain.length; i++) rowLines[rowFirst[terrain[i]!.y]!++] = i;
  for (let y = height; y > 0; y--) rowFirst[y] = rowFirst[y - 1]!;
  rowFirst[0] = 0;
  const { laidFirst, laidLast, laidSprite, laidRow, laidNext } = workspace;
  laidFirst.length = laidLast.length = terrain.length;
  laidFirst.fill(-1);
  laidSprite.length = laidRow.length = laidNext.length = 0;

  // The watched picture among the world's, drawn marked (`WATCH_MARK`): where it shows is where its marks survive.
  const watchedIndex = watched === null ? -1 : sprites.findIndex((sprite) => sprite.name === watched);
  const watchedSprite = watchedIndex >= 0 ? sprites[watchedIndex]! : null;
  // A picture's rows from `rowStart` to the one before `rowEnd`.
  const drawRows = (sprite: VisibleCourseSprite, rowStart: number, rowEnd: number) => {
    if (rowStart >= rowEnd) return;
    const { x, y, scale } = sprite.projection;
    const stats = drawScaledSprite(
      target,
      sprite === watchedSprite ? markedPicture(sprite.asset) : sprite.asset,
      x,
      y,
      scale,
      rowStart,
      rowEnd,
      sprite.widthRatio,
      heightRatio,
      k,
    );
    spriteOutputSamples += stats.outputSamples;
    spriteWrittenPixels += stats.writtenPixels;
  };
  // A screen row stands where its centre lies above a picture's anchor, as the ground's rows are measured at their centres:
  // the rows before `pixelsBefore` its projected y. A picture on the road stands on those rows; the rows below lie on
  // the road (`layOnGround`). Any other picture folds there: its standing rows draw at the anchor's depth. Each row below lies
  // on the ground in front of the anchor as far as that ground faces the camera: from the anchor toward the camera, the
  // terrain rows nearer than it are followed in Painter order up to the first facing away, to the picture's bottom row.
  // A row below draws after its screen row's farthest terrain row nearer than the anchor where that is one of them, else
  // at the anchor's depth, so a picture beyond a crest lays no row over the nearer slope. A picture anchored at its full
  // size's bottom edge all stands (`spriteFolds`).
  const standing = (sprite: VisibleCourseSprite) =>
    sprite.l !== undefined ? pixelsBefore(sprite.projection.y, k) : height;
  const drawSprite = (sprite: VisibleCourseSprite, index: number) => {
    if (sprite.l !== undefined) return drawRows(sprite, 0, standing(sprite));
    if (!spriteFolds(sprite.asset)) return drawRows(sprite, 0, height);
    const { y, scale } = sprite.projection;
    const bounds = scaledSpriteBounds(sprite.asset, scale, sprite.widthRatio, heightRatio);
    const lyingFrom = pixelsBefore(y, k),
      bottom = Math.min(height - 1, Math.ceil(pixelAt(y + bounds.bottom, k)));
    // The ground the rows below lie on: the merge has drawn every farther terrain row, so the nearer ones start at
    // `lineIndex`; followed to the first facing away, or to the picture's bottom row.
    let groundNear = sprite.d;
    for (let i = lineIndex; i < terrain.length; i++) {
      const line = terrain[i]!;
      if (line.away) break;
      groundNear = line.d;
      if (line.y >= bottom) break;
    }
    let runStart = 0;
    for (let row = Math.max(0, lyingFrom); row <= bottom; row++) {
      let line = -1;
      for (let i = rowFirst[row]!; i < rowFirst[row + 1]!; i++)
        if (terrain[rowLines[i]!]!.d < sprite.d) {
          line = rowLines[i]!;
          break;
        }
      if (line < 0 || terrain[line]!.d < groundNear) continue;
      drawRows(sprite, runStart, row);
      runStart = row + 1;
      const entry = laidSprite.length;
      laidSprite.push(index);
      laidRow.push(row);
      laidNext.push(-1);
      if (laidFirst[line]! < 0) laidFirst[line] = entry;
      else laidNext[laidLast[line]!] = entry;
      laidLast[line] = entry;
    }
    drawRows(sprite, runStart, height);
  };
  // The pictures at the player's depth or beyond join the terrain merge; the nearer ones follow the player.
  let nearSprites = sprites.length;
  if (playerProjection) while (nearSprites > 0 && sprites[nearSprites - 1]!.d < playerProjection.depth) nearSprites--;
  const laterals = workspace.laterals;
  laterals.k = k;
  let lineIndex = 0,
    spriteIndex = 0,
    nextPicture = 0,
    nextShadow = 0;
  const onPictures = workspace.onPictures,
    onShadows = workspace.onShadows;
  onPictures.length = onShadows.length = 0;
  // The ground frames reaching a ground row at station `s`: rows come far to near, so each frame joins once its lying
  // rows begin and leaves once they end. Pictures are kept in their lying order, the one a tire reads too.
  const reach = (frames: readonly GroundFrame[], next: number, on: GroundFrame[], s: number) => {
    let kept = 0;
    for (const frame of on) if (frame.sNear <= s) on[kept++] = frame;
    on.length = kept;
    let joined = false;
    for (; next < frames.length && frames[next]!.sFar >= s; next++)
      if (frames[next]!.sNear <= s) {
        on.push(frames[next]!);
        joined = true;
      }
    if (joined && on === onPictures) on.sort(lyingOrder);
    return next;
  };
  mergeTerrainAndSprites(
    terrain,
    sprites,
    (line) => {
      passWindows(line.d, false);
      // Each pixel reads the lateral of its logical centre on the row's affine map: l = -1 and 1 at the row's two
      // projected points.
      laterals.minus = line.xGroundL + line.xGroundR;
      laterals.over = line.xGroundR - line.xGroundL;
      nextPicture = reach(groundPictures, nextPicture, onPictures, line.s);
      nextShadow = reach(groundShadows, nextShadow, onShadows, line.s);
      const shade = groundShadowSpans(line, onShadows, target.width, workspace.shade, k);
      const before = stripStats.outputPixels;
      ground.sampleSpan(
        target.pixels,
        line.y * target.width,
        target.width,
        line.s,
        laterals,
        line.d,
        stripStats,
        // Shadows darken the row's own ground as it is written, before any wall or sprite at its depth.
        shade,
      );
      terrainOutputPixels += stripStats.outputPixels - before;
      // Then the pictures lying on this ground row, in their lying order, darkened as its shadows darken it.
      if (onPictures.length) spriteWrittenPixels += paintGroundPictures(target, line, onPictures, shade, k);
      // At equal depth: ground, then walls, then ceilings, then sprites.
      for (let i = 0; i < shownWalls.length; i++) {
        const wall = shownWalls[i]!;
        if (wall.holds(line.s))
          wallX[i] = drawWallColumn(target, wall, line, renderCamera, wallX[i]!, wallWorkspace, k);
      }
      // Then the ceilings over it: the ground turned over at their heights.
      for (let i = 0; i < shownCeilings.length; i++) {
        const ceiling = shownCeilings[i]!;
        ceilingY[i] = ceiling.holds(line.s)
          ? drawCeilingRows(target, ceiling, line, renderCamera, ceilingY[i]!, laterals, workspace.ceilingStrips, k)
          : NaN;
      }
      // Then the picture rows lying on this ground row, far anchors to near.
      for (let entry = laidFirst[lineIndex++]!; entry >= 0; entry = laidNext[entry]!)
        drawRows(sprites[laidSprite[entry]!]!, laidRow[entry]!, laidRow[entry]! + 1);
    },
    (sprite) => {
      passWindows(sprite.d, true);
      drawSprite(sprite, spriteIndex++);
    },
    nearSprites,
  );
  passWindows(-Infinity, true);

  // The watched picture shows where what is drawn after it, up to the player's picture, leaves any of it: the player's
  // own picture, and the pictures nearer, hide none of it.
  const watch = () => shownPicture(target, watchedSprite!, heightRatio, k);
  let shown = watchedIndex >= 0 && watchedIndex < nearSprites ? watch() : null;
  const playerStats = selected
    ? drawScaledSprite(
        target,
        selected.asset,
        playerProjection!.x,
        playerProjection!.y,
        playerProjection!.scale,
        0,
        height,
        1,
        heightRatio,
        k,
      )
    : { outputSamples: 0, writtenPixels: 0 };
  for (let i = nearSprites; i < sprites.length; i++) {
    drawRows(sprites[i]!, 0, standing(sprites[i]!));
    if (i === watchedIndex) shown = watch();
  }

  // Only a measured render keeps the frame's measurements; the product render leaves them.
  if (!measurements) return shown;
  Object.assign(measurements.stripGround, stripStats);
  measurements.terrainLineCount = terrain.length;
  measurements.terrainOutputPixels = terrainOutputPixels;
  measurements.wallPixels = wallWorkspace.wallPixels;
  measurements.visibleSpriteCount = visibleSprites.length;
  measurements.spriteOutputSamples = spriteOutputSamples;
  measurements.spriteWrittenPixels = spriteWrittenPixels;
  measurements.playerOutputSamples = playerStats.outputSamples;
  measurements.playerWrittenPixels = playerStats.writtenPixels;
  measurements.playerScreenX = playerProjection?.x ?? NaN;
  measurements.playerScreenY = playerProjection?.y ?? NaN;
  measurements.playerYawVariant = selected?.yawIndex ?? -1;
  measurements.playerBankVariant = selected?.bankIndex ?? -1;
  measurements.playerRelativeYaw = relativeYaw;
  measurements.spriteOutputSamplesIncludingPlayer = spriteOutputSamples + playerStats.outputSamples;
  measurements.spriteWrittenPixelsIncludingPlayer = spriteWrittenPixels + playerStats.writtenPixels;
  return shown;
}
