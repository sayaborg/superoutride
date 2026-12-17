export { STRIP_ACTIVE_LIMIT } from '../course/strip-ground.js';
import { createStripRenderMetrics, type StripGroundReader, type StripRenderMetrics } from './strip-ground-sampler.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import { wrapAngle } from '../core/math.js';
import { pseudoDepth, pseudoProject, type PseudoCamera } from './projection.js';
import { skyPainter, type CourseWindow, type RouteSky, type SkyPainter } from './background-transition.js';
import { mergeTerrainAndSprites } from './painter-merge.js';
import { SoftwareSurface, UNWRITTEN } from './software-surface.js';
import { pixelAt, pixelCentre, sceneFineness } from './display-scale.js';
import { drawScaledSprite, scaledSpriteBounds } from './sprite.js';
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
import { drawWallColumn, type RouteWall, type WallWorkspace } from './course-wall.js';

import { deriveVehicleLeanRadians } from './vehicle-visuals.js';
import {
  liesOn,
  placeOnGround,
  createPlacedShadow,
  placeShadow,
  shadowRowSpans,
  type GroundPlace,
  type PlacedShadow,
} from './sprite-shadow.js';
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
  /** How the course pictures are drawn: as boards in the road's section, or at their full width. */
  readonly coursePictures: CoursePictureDrawing;
}

interface RenderPlayer {
  readonly vehicle: VehicleRenderRead;
  /** The player picture's anchor: its base point (`basePoint`). */
  readonly base: BasePoint;
  /** The player's shadow place. */
  readonly shadow: SpriteShadowPlace;
  readonly set: VehicleSpriteImages;
}

export function createRenderWorkspace() {
  return {
    terrain: createTerrainWorkspace(),
    strips: createStripRenderMetrics(),
    /** A ground row's pixels' laterals. */
    laterals: new Float64Array(0),
    /** Each frame's walls within the visible interval and the x of each one's last column. */
    walls: [] as RouteWall[],
    wallX: [] as number[],
    wall: {
      column: new Uint16Array(0),
      heights: new Float64Array(0),
      strips: createStripRenderMetrics(),
      wallPixels: 0,
    } as WallWorkspace,
    /** Each row's shaded pixel spans. */
    shade: [] as number[],
    /** The frame's placed shadows and their pool. */
    shadows: [] as PlacedShadow[],
    shadowPool: [] as PlacedShadow[],
    /** The frame's pictures lying on the ground, far to near, and their places and the places' pool. */
    lying: [] as VisibleCourseSprite[],
    /** The watched picture drawn alone, to find which of its pixels the finished frame still shows. */
    watch: null as SoftwareSurface | null,
    /** The frame's windows within the visible interval, far to near, and each one's depth. */
    windows: [] as CourseWindow[],
    windowD: [] as number[],
    /** A window's picture drawn alone, to find its opening. */
    windowMask: null as SoftwareSurface | null,
    windowProjection: { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 },
    lyingPlaces: [] as GroundPlace[],
    shadowAnchor: { x: 0, y: 0, z: 0, s: 0 },
    shadowProjection: { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 },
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
 * Where `sprite` shows in `target` as drawn so far: drawn alone into `mask` over its bounds, it shows where some pixel of
 * it is still the frame's; null where what was drawn after it (the nearer ground over a crest, a wall, a picture
 * between) covers it, or where it lies outside the frame.
 */
function shownPicture(
  target: SoftwareSurface,
  sprite: VisibleCourseSprite,
  mask: SoftwareSurface,
  k: number,
): ShownPicture | null {
  const { x, y, scale } = sprite.projection;
  const bounds = scaledSpriteBounds(sprite.asset, scale, sprite.widthRatio);
  const left = Math.max(0, Math.floor(pixelAt(x + bounds.left, k))),
    right = Math.min(target.width - 1, Math.ceil(pixelAt(x + bounds.right, k))),
    top = Math.max(0, Math.floor(pixelAt(y + bounds.top, k))),
    bottom = Math.min(target.height - 1, Math.ceil(pixelAt(y + bounds.bottom, k)));
  if (left > right || top > bottom) return null;
  for (let row = top; row <= bottom; row++)
    mask.pixels.fill(UNWRITTEN, row * target.width + left, row * target.width + right + 1);
  drawScaledSprite(mask, sprite.asset, x, y, scale, top, bottom + 1, sprite.widthRatio, 0, k);
  for (let row = top; row <= bottom; row++)
    for (let i = row * target.width + left, end = row * target.width + right; i <= end; i++)
      if (mask.pixels[i] !== UNWRITTEN && mask.pixels[i] === target.pixels[i])
        return { x: x + (bounds.left + bounds.right) / 2, top: y + bounds.top };
  return null;
}

/**
 * Paint with `paint` every pixel of `target`, of fineness `k`, outside the opening of the window picture `asset` at
 * logical `x`, `y`, `scale` and `widthRatio`: its colored texels, as drawn alone into `mask`.
 */
function paintOutsideWindow(
  target: SoftwareSurface,
  paint: SkyPainter,
  asset: SpriteAsset,
  x: number,
  y: number,
  scale: number,
  widthRatio: number,
  mask: SoftwareSurface,
  k: number,
) {
  const width = target.width;
  const bounds = scaledSpriteBounds(asset, scale, widthRatio);
  const left = Math.max(0, Math.floor(pixelAt(x + bounds.left, k))),
    right = Math.min(width - 1, Math.ceil(pixelAt(x + bounds.right, k))),
    top = Math.max(0, Math.floor(pixelAt(y + bounds.top, k))),
    bottom = Math.min(target.height - 1, Math.ceil(pixelAt(y + bounds.bottom, k)));
  const open = left <= right && top <= bottom;
  if (open) {
    for (let row = top; row <= bottom; row++) mask.pixels.fill(UNWRITTEN, row * width + left, row * width + right + 1);
    drawScaledSprite(mask, asset, x, y, scale, top, bottom + 1, widthRatio, 0, k);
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
  { sky, skyYaw, windows, guide, camera, player, terrainParameters, worldSprites, walls, coursePictures }: RenderScene,
  { ground, workspace }: RenderOptions,
  measurements: RenderMeasurements | null = null,
  watched: string | null = null,
): ShownPicture | null {
  const renderCamera = camera;
  const k = sceneFineness(target);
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
        workspace.windowMask!,
        k,
      );
    }
  };
  const visibleSprites = visible
    ? collectVisibleCourseSprites(worldSprites, renderCamera, visible.dStart, visible.dEnd, coursePictures, {
        coordinates: guide.coordinates,
        height: terrainParameters.height,
      })
    : [];
  // A picture that all lies on the ground is drawn into the ground rows it lies on, as a shadow is, in its colors; the
  // others stand.
  const lying = workspace.lying,
    lyingPlaces = workspace.lyingPlaces;
  lying.length = 0;
  for (const sprite of visibleSprites)
    if (sprite.asset.lies) {
      const place = (lyingPlaces[lying.length] ??= { d: 0, row: 0, dNear: 0, dFar: 0 });
      placeOnGround(terrain, sprite.d, sprite.projection.y, place, k);
      lying.push(sprite);
    }
  const sprites = lying.length ? visibleSprites.filter((sprite) => !sprite.asset.lies) : visibleSprites;
  const playerProjection = player && pseudoProject(player.base, camera);
  const relativeYaw = player ? wrapAngle(player.vehicle.yaw - renderCamera.yaw) : NaN;
  const selected = player && selectVehicleSprite(player.set, relativeYaw, deriveVehicleLeanRadians(player.vehicle));
  // Every drawn picture with a shadow place casts its level's shadow there, drawn into the ground rows it lies on.
  const shadows = workspace.shadows,
    pool = workspace.shadowPool,
    anchor = workspace.shadowAnchor;
  shadows.length = 0;
  const cast = (
    asset: SpriteAsset,
    x: number,
    z: number,
    s: number,
    place: SpriteShadowPlace,
    widthRatio: number,
    shear: number,
  ) => {
    anchor.x = x;
    anchor.y = place.y;
    anchor.z = z;
    anchor.s = s;
    const projected = pseudoProject(anchor, camera, workspace.shadowProjection);
    const shadow = (pool[shadows.length] ??= createPlacedShadow());
    if (
      placeShadow(
        asset,
        projected.x,
        projected.y,
        projected.scale,
        projected.depth,
        terrain,
        shadow,
        widthRatio,
        place.raise,
        shear,
        k,
      )
    )
      shadows.push(shadow);
  };
  for (const sprite of sprites)
    if (sprite.shadow)
      cast(sprite.asset, sprite.x, sprite.z, sprite.sRender, sprite.shadow, sprite.widthRatio, sprite.shear);
  if (player) cast(selected!.asset, player.base.x, player.base.z, player.base.s, player.shadow, 1, 0);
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

  const drawSheared = (sprite: VisibleCourseSprite, rowStart: number, rowEnd: number, shear: number) => {
    if (rowStart >= rowEnd) return;
    const { x, y, scale } = sprite.projection;
    const stats = drawScaledSprite(target, sprite.asset, x, y, scale, rowStart, rowEnd, sprite.widthRatio, shear, k);
    spriteOutputSamples += stats.outputSamples;
    spriteWrittenPixels += stats.writtenPixels;
  };
  // A picture's rows from `rowStart` to the one before `rowEnd`: those lying on the ground, below its anchor's screen
  // row or all of a picture that lies, take its shear; those standing, on and above that row, none.
  const drawRows = (sprite: VisibleCourseSprite, rowStart: number, rowEnd: number) => {
    if (sprite.asset.lies) return drawSheared(sprite, rowStart, rowEnd, sprite.shear);
    const fold = Math.floor(pixelAt(sprite.projection.y, k)) + 1;
    drawSheared(sprite, rowStart, Math.min(rowEnd, fold), 0);
    drawSheared(sprite, Math.max(rowStart, fold), rowEnd, sprite.shear);
  };
  // A picture folds at its anchor's screen row: the rows on and above it draw at the anchor's depth. Each row below lies
  // on the ground in front of the anchor as far as that ground faces the camera: from the anchor toward the camera, the
  // terrain rows nearer than it are followed in Painter order up to the first facing away, to the picture's bottom row.
  // A row below draws after its screen row's farthest terrain row nearer than the anchor where that is one of them, else
  // at the anchor's depth, so a picture beyond a crest lays no row over the nearer slope. A picture anchored at its full
  // size's bottom edge all stands (`spriteFolds`).
  const drawSprite = (sprite: VisibleCourseSprite, index: number) => {
    if (!spriteFolds(sprite.asset)) return drawRows(sprite, 0, height);
    const { y, scale } = sprite.projection;
    const bounds = scaledSpriteBounds(sprite.asset, scale, sprite.widthRatio);
    const anchorRow = Math.floor(pixelAt(y, k)),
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
    for (let row = Math.max(0, anchorRow + 1); row <= bottom; row++) {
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
  if (workspace.laterals.length < target.width) workspace.laterals = new Float64Array(target.width);
  const laterals = workspace.laterals;
  let lineIndex = 0,
    spriteIndex = 0;
  mergeTerrainAndSprites(
    terrain,
    sprites,
    (line) => {
      passWindows(line.d, false);
      // Each pixel reads the lateral of its logical centre on the row's affine map: l = -1 and 1 at the row's two
      // projected points.
      const sum = line.xGroundL + line.xGroundR,
        span = line.xGroundR - line.xGroundL;
      for (let x = 0; x < target.width; x++) laterals[x] = (2 * pixelCentre(x, k) - sum) / span;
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
        shadowRowSpans(line, shadows, target.width, workspace.shade, k),
      );
      terrainOutputPixels += stripStats.outputPixels - before;
      // Then the pictures lying on this ground row, far to near, painted into it as its shadows darken it.
      for (let i = 0; i < lying.length; i++)
        if (liesOn(lyingPlaces[i]!, line.y, line.d)) drawRows(lying[i]!, line.y, line.y + 1);
      // At equal depth: ground, then walls, then sprites.
      for (let i = 0; i < shownWalls.length; i++) {
        const wall = shownWalls[i]!;
        if (wall.holds(line.s))
          wallX[i] = drawWallColumn(target, wall, line, renderCamera, wallX[i]!, wallWorkspace, k);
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
  const watchedIndex = watched === null ? -1 : sprites.findIndex((sprite) => sprite.name === watched);
  if (watchedIndex >= 0 && (workspace.watch?.width !== target.width || workspace.watch.height !== target.height))
    workspace.watch = new SoftwareSurface(target.width, target.height);
  const watch = () => shownPicture(target, sprites[watchedIndex]!, workspace.watch!, k);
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
        0,
        k,
      )
    : { outputSamples: 0, writtenPixels: 0 };
  for (let i = nearSprites; i < sprites.length; i++) {
    drawRows(sprites[i]!, 0, height);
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
