export { STRIP_ACTIVE_LIMIT } from '../course/strip-ground.js';
import { createStripRenderMetrics, type StripGroundReader, type StripRenderMetrics } from './strip-ground-sampler.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import {
  pictureHeightRatio,
  cameraRulerStation,
  pseudoDepth,
  pseudoProject,
  type PseudoCamera,
  type PseudoProjection,
} from './projection.js';
import { skyPainter, type CourseWindow, type RouteSky, type SkyPainter } from './background-transition.js';
import { mergeTerrainAndSprites } from './painter-merge.js';
import { SoftwareSurface, UNWRITTEN } from './software-surface.js';
import { pixelAt, pixelsBefore, sceneFineness } from './display-scale.js';
import { drawScaledSprite, scaledSpriteBounds, spriteSizeAt } from './sprite.js';
import type { VehicleRenderRead } from '../vehicle/physics/vehicle-contract.js';
import {
  generateTerrainLines,
  createTerrainWorkspace,
  type TerrainLine,
  type TerrainRenderParameters,
} from './terrain-line.js';
import { selectVehicleSprite, type VehicleSpriteImages } from '../vehicle/vehicle-sprite-set.js';
import {
  collectVisibleCourseSprites,
  spriteWidthRatio,
  type CoursePictureDrawing,
  type CourseSprite,
  type SpriteShadowPlace,
  type VisibleCourseSprite,
} from './course-sprite.js';

import { deriveVehicleLeanRadians } from './vehicle-visuals.js';
import {
  groundShadowSpans,
  layOnGround,
  paintGroundPictures,
  type GroundShadow,
  type LyingPicture,
} from './ground-pictures.js';
import { lyingOrder } from '../course/course-treads.js';
import { spriteFolds, type SpriteAsset } from '../image/sprite.js';
import type { BasePoint } from './base-point.js';

/** DEV and tool measurements of one rendered frame; the product render takes none. */
export interface RenderMeasurements {
  stripGround: StripRenderMetrics;
  terrainLineCount: number;
  terrainOutputPixels: number;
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
   * The player, drawn after the ground and among the pictures by its base point's depth, before the nearer
   * ones; null draws none.
   */
  readonly player: RenderPlayer | null;
  readonly terrainParameters: TerrainRenderParameters;
  /**
   * The pictures but the player's, course images, puffs and the other vehicles' pictures, on the route's own ruler: what
   * they lay on the road is read there, whichever way the camera looks.
   */
  readonly worldSprites: readonly CourseSprite[];
  /** The same pictures as they stand on the ruler the camera reads the road by: a camera looking ahead's, themselves. */
  readonly standingSprites: readonly CourseSprite[];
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
    /** Each row's shaded pixel spans. */
    shade: [] as number[],
    /**
     * The frame's frames lying on the road (`layOnGround`): pictures and shadows, each in order of the depth where
     * its lying rows begin, far to near; and those on the current ground row, pictures in their lying order.
     */
    groundPictures: [] as LyingPicture[],
    groundShadows: [] as GroundShadow[],
    onPictures: [] as LyingPicture[],
    onShadows: [] as GroundShadow[],
    /** A window's picture drawn alone, to find its opening. */
    windowMask: null as SoftwareSurface | null,
    /** Each screen row's terrain rows, far to near: `rowLines` from `rowFirst[y]` to `rowFirst[y + 1]`. */
    rowFirst: new Int32Array(0),
    rowLines: [] as number[],
    /**
     * The picture rows drawn after a terrain row, lying on the ground: each terrain row's first and last entry, and each
     * entry's picture, screen row and next entry (-1 ends).
     */
    laid: {
      first: [] as number[],
      last: [] as number[],
      sprite: [] as number[],
      row: [] as number[],
      next: [] as number[],
    },
  };
}

type RenderWorkspace = ReturnType<typeof createRenderWorkspace>;

interface RenderOptions {
  readonly workspace: RenderWorkspace;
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

/** The display pixels, within `target`'s frame, of a picture's `bounds` about logical (`x`, `y`) at fineness `k`. */
function pixelBounds(
  { width, height }: SoftwareSurface,
  bounds: ReturnType<typeof scaledSpriteBounds>,
  x: number,
  y: number,
  k: number,
) {
  return {
    left: Math.max(0, Math.floor(pixelAt(x + bounds.left, k))),
    right: Math.min(width - 1, Math.ceil(pixelAt(x + bounds.right, k))),
    top: Math.max(0, Math.floor(pixelAt(y + bounds.top, k))),
    bottom: Math.min(height - 1, Math.ceil(pixelAt(y + bounds.bottom, k))),
  };
}

/**
 * Where the frame's watched picture, drawn marked (`WATCH_MARK`), shows as drawn so far, over the sky that fills the frame
 * first: where some pixel within its bounds still holds the mark; null where what was drawn after it (the nearer ground
 * over a crest, a picture between) covers all of it, or where it lies outside the frame. Its marks are then taken off,
 * leaving its colors.
 */
function shownPicture({ target, sprites, watchedIndex, heightRatio, k }: PreparedFrame): ShownPicture | null {
  const { asset, projection, widthRatio } = sprites[watchedIndex]!;
  const { x, y, scale } = projection;
  const bounds = scaledSpriteBounds(asset, scale, widthRatio, heightRatio);
  const { left, right, top, bottom } = pixelBounds(target, bounds, x, y, k);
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
 * Paint every pixel of the frame outside `window`'s opening, its picture's colored texels as drawn alone into `mask`, with
 * what lies outside it.
 */
function paintOutsideWindow(
  { target, camera, heightRatio, k }: PreparedFrame,
  { picture, widthRatio, outside: paint }: ShownWindow,
  mask: SoftwareSurface,
) {
  const { width, height } = target;
  const { x, y, scale } = pseudoProject({ x: picture.x, y: picture.y, z: picture.z, s: picture.sRender }, camera);
  const bounds = scaledSpriteBounds(picture.asset, scale, widthRatio, heightRatio);
  const { left, right, top, bottom } = pixelBounds(target, bounds, x, y, k);
  if (left > right || top > bottom) {
    paint(target, 0, height, 0, width);
    return;
  }
  for (let row = top; row <= bottom; row++) mask.pixels.fill(UNWRITTEN, row * width + left, row * width + right + 1);
  drawScaledSprite(mask, picture.asset, x, y, scale, top, bottom + 1, widthRatio, heightRatio, k);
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
  paint(target, bottom + 1, height, 0, width);
}

/** What one frame draws, prepared once (`prepareFrame`) and read by every step after: nothing here changes as it draws. */
interface PreparedFrame {
  readonly target: SoftwareSurface;
  readonly camera: PseudoCamera;
  /** The frame's fineness. */
  readonly k: number;
  /** The share of its scale every standing picture's height is drawn at: `f·cos(pitch) / d`, as the ground's is. */
  readonly heightRatio: number;
  /** The ground rows in Painter order, with each display row's of them, far to near, in the workspace's `rowLines`. */
  readonly terrain: readonly TerrainLine[];
  /** The windows in view, far to near, each with its depth and what is painted outside its opening. */
  readonly windows: readonly ShownWindow[];
  /** The standing pictures but the player's, far to near; the last ones, from `nearSprites`, are nearer than it. */
  readonly sprites: readonly VisibleCourseSprite[];
  readonly nearSprites: number;
  /** How many pictures lie in the visible interval, those that all lie on the road included. */
  readonly visibleSpriteCount: number;
  readonly player: ShownPlayer | null;
  /** The watched vehicle's place among `sprites`, drawn marked (`WATCH_MARK`), or -1. */
  readonly watchedIndex: number;
}

interface ShownWindow {
  readonly d: number;
  readonly picture: CourseWindow['picture'];
  readonly widthRatio: number;
  readonly outside: SkyPainter;
}

interface ShownPlayer {
  readonly projection: PseudoProjection;
  readonly relativeYaw: number;
  readonly selected: ReturnType<typeof selectVehicleSprite>;
}

/** The pixels a drawing measured and wrote. */
interface DrawnPixels {
  outputSamples: number;
  writtenPixels: number;
}

/**
 * Render the driving frame into `target`, a scene frame of any fineness (`sceneFineness`): every coordinate logical,
 * each display pixel measured at its logical centre (`pixelCentre`); with `watched`, the ID of a vehicle among the world's
 * pictures, where its picture shows (`ShownPicture`) under the ground and pictures drawn after it, but not the player's
 * picture or those nearer than it, else null.
 */
export function renderDriving(
  target: SoftwareSurface,
  scene: RenderScene,
  { ground, workspace }: RenderOptions,
  measurements: RenderMeasurements | null = null,
  watched: string | null = null,
): ShownPicture | null {
  const frame = prepareFrame(target, scene, workspace, watched);
  const pictures: DrawnPixels = { outputSamples: 0, writtenPixels: 0 };
  composeGroundAndPictures(frame, ground, workspace, pictures);
  // The watched picture shows where what is drawn after it, up to the player's picture, leaves any of it: the player's
  // own picture, and the pictures nearer, hide none of it.
  const { watchedIndex, nearSprites } = frame;
  const behind = watchedIndex >= 0 && watchedIndex < nearSprites ? shownPicture(frame) : null;
  const player: DrawnPixels = { outputSamples: 0, writtenPixels: 0 };
  const shown = drawPlayerAndNearer(frame, player, pictures) ?? behind;
  // Only a measured render keeps the frame's measurements; the product render leaves them.
  if (measurements) measure(frame, workspace.strips, pictures, player, measurements);
  return shown;
}

/**
 * The view and the rows of a frame: its ground rows and visible interval, computed once and bounding everything else;
 * its windows, pictures and player there; and the frames lying on its road. Its farthest background is drawn.
 */
function prepareFrame(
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
    standingSprites,
    coursePictures,
  }: RenderScene,
  workspace: RenderWorkspace,
  watched: string | null,
): PreparedFrame {
  const k = sceneFineness(target),
    height = target.height,
    heightRatio = pictureHeightRatio(camera);
  const { lines: terrain, visible } = generateTerrainLines(
    guide,
    camera,
    terrainParameters,
    target.height,
    workspace.terrain,
  );
  indexRows(terrain, height, workspace);

  // The windows in view, far to near ([Ground and
  // background](../../docs/specifications/architecture.md#ground-and-background)): the frame begins with the farthest
  // one's background; each repaints all outside its opening, at its depth, with the background before its knot, the
  // nearest with the frame's sky, before the pictures at its knot and all nearer.
  const painterOf = (of: RouteSky) => skyPainter(of, camera, skyYaw, height, k);
  const depthOf = (window: CourseWindow) => pseudoDepth(window.picture.sRender, camera.s);
  const inView = visible
    ? windows.filter((window) => depthOf(window) >= visible.dStart && depthOf(window) <= visible.dEnd).reverse()
    : [];
  const cameraSky = painterOf(sky);
  const beyond = inView.length ? painterOf({ from: null, to: inView[0]!.beyond, p: 1 }) : cameraSky;
  beyond(target, 0, height, 0, target.width);
  if (inView.length && (workspace.windowMask?.width !== target.width || workspace.windowMask.height !== height))
    workspace.windowMask = new SoftwareSurface(target.width, height);

  const shownPlayer = player && {
    projection: pseudoProject(player.base, camera),
    relativeYaw: player.relativeYaw,
    selected: selectVehicleSprite(player.set, player.relativeYaw, deriveVehicleLeanRadians(player.vehicle)),
  };
  // A picture on the road lays its rows below its base point and an image that all lies on the road, and every picture
  // that casts a shadow lays it there at the size its picture is drawn at, all drawn as the ground rows are
  // (`layOnGround`); an image that all lies does not stand.
  const { groundPictures, groundShadows } = workspace;
  groundPictures.length = groundShadows.length = 0;
  if (visible) {
    for (const sprite of worldSprites) {
      const d = pseudoDepth(cameraRulerStation(camera, sprite.sRender), camera.s);
      const level = d > 0 ? spriteSizeAt(sprite.asset, camera.focalLength * (1 / d)) : 0;
      layOnGround(sprite, groundPictures, groundShadows, camera, heightRatio, level);
    }
    if (shownPlayer) {
      const { asset } = shownPlayer.selected;
      layOnGround(
        { sRender: player!.base.s, ...player!.base, asset, shadow: player!.shadow },
        groundPictures,
        groundShadows,
        camera,
        heightRatio,
        spriteSizeAt(asset, shownPlayer.projection.scale),
      );
    }
    keepWithin(groundPictures, visible.dStart, visible.dEnd);
    keepWithin(groundShadows, visible.dStart, visible.dEnd);
  }
  const visibleSprites = visible
    ? collectVisibleCourseSprites(standingSprites, camera, visible.dStart, visible.dEnd, coursePictures)
    : [];
  const sprites = visibleSprites.filter((sprite) => !(sprite.asset.lies && sprite.l !== undefined));
  // The pictures at the player's depth or beyond join the terrain merge; the nearer ones follow the player.
  let nearSprites = sprites.length;
  if (shownPlayer) while (nearSprites > 0 && sprites[nearSprites - 1]!.d < shownPlayer.projection.depth) nearSprites--;
  return {
    target,
    camera,
    k,
    heightRatio,
    terrain,
    windows: inView.map((window, i) => ({
      d: depthOf(window),
      picture: window.picture,
      widthRatio: spriteWidthRatio(window.picture, camera, coursePictures),
      outside: i === inView.length - 1 ? cameraSky : painterOf({ from: null, to: window.before, p: 1 }),
    })),
    sprites,
    nearSprites,
    visibleSpriteCount: visibleSprites.length,
    player: shownPlayer,
    watchedIndex: watched === null ? -1 : sprites.findIndex((sprite) => sprite.vehicle === watched),
  };
}

/** Each display row's terrain rows, far to near: the workspace's `rowLines` from `rowFirst[y]` to `rowFirst[y + 1]`. */
function indexRows(terrain: readonly TerrainLine[], height: number, workspace: RenderWorkspace) {
  if (workspace.rowFirst.length < height + 1) workspace.rowFirst = new Int32Array(height + 1);
  const { rowFirst, rowLines } = workspace;
  rowFirst.fill(0);
  for (const line of terrain) rowFirst[line.y + 1]!++;
  for (let y = 0; y < height; y++) rowFirst[y + 1]! += rowFirst[y]!;
  rowLines.length = terrain.length;
  for (let i = 0; i < terrain.length; i++) rowLines[rowFirst[terrain[i]!.y]!++] = i;
  for (let y = height; y > 0; y--) rowFirst[y] = rowFirst[y - 1]!;
  rowFirst[0] = 0;
}

/** Keep the frames reaching depths `[near, far]`, in order of the depth where each one's lying rows begin, far to near. */
function keepWithin(frames: (LyingPicture | GroundShadow)[], near: number, far: number) {
  let kept = 0;
  for (const frame of frames) if (frame.dFar >= near && frame.dNear <= far) frames[kept++] = frame;
  frames.length = kept;
  frames.sort((a, b) => b.dFar - a.dFar);
}

/**
 * The merge, far to near, of the ground rows and the pictures at the player's depth or beyond: each ground row with what
 * lies on it, each picture's standing rows at its depth, and each window before the first thing at its depth or nearer.
 */
function composeGroundAndPictures(
  frame: PreparedFrame,
  ground: StripGroundReader,
  workspace: RenderWorkspace,
  drawn: DrawnPixels,
) {
  const { target, k, terrain, sprites, windows } = frame;
  const { laterals, strips, groundPictures, groundShadows, onPictures, onShadows } = workspace;
  laterals.k = k;
  strips.activeStrips = strips.outputPixels = 0;
  onPictures.length = onShadows.length = 0;
  const laid = workspace.laid;
  laid.first.length = laid.last.length = terrain.length;
  laid.first.fill(-1);
  laid.sprite.length = laid.row.length = laid.next.length = 0;
  let nextWindow = 0,
    nextPicture = 0,
    nextShadow = 0;
  // Each window not yet drawn beyond depth `d`, or at it when `at`.
  const passWindows = (d: number, at: boolean) => {
    for (; nextWindow < windows.length; nextWindow++) {
      const window = windows[nextWindow]!;
      if (window.d < d || (window.d === d && !at)) return;
      paintOutsideWindow(frame, window, workspace.windowMask!);
    }
  };
  mergeTerrainAndSprites(
    terrain,
    sprites,
    (line, index) => {
      passWindows(line.d, false);
      // Each pixel reads the lateral of its logical centre on the row's affine map: l = -1 and 1 at the row's two
      // projected points.
      laterals.minus = line.xGroundL + line.xGroundR;
      laterals.over = line.xGroundR - line.xGroundL;
      // Pictures are kept in their lying order, the one a tire reads too.
      const joined = reach(groundPictures, nextPicture, onPictures, line.d);
      if (joined > nextPicture) onPictures.sort(lyingOrder);
      nextPicture = joined;
      nextShadow = reach(groundShadows, nextShadow, onShadows, line.d);
      const shade = groundShadowSpans(line, onShadows, target.width, workspace.shade, k);
      // Shadows darken the row's own ground as it is written, before any sprite at its depth.
      const offset = line.y * target.width;
      ground.sampleSpan(target.pixels, offset, target.width, line.s, laterals, line.d, strips, shade);
      // Then the pictures lying on this ground row, in their lying order, darkened as its shadows darken it.
      if (onPictures.length) drawn.writtenPixels += paintGroundPictures(target, line, onPictures, shade, k);
      // Then the picture rows lying on this ground row, far anchors to near.
      for (let entry = laid.first[index]!; entry >= 0; entry = laid.next[entry]!)
        drawRows(frame, laid.sprite[entry]!, laid.row[entry]!, laid.row[entry]! + 1, drawn);
    },
    (sprite, index, nextLine) => {
      passWindows(sprite.d, true);
      if (sprite.l === undefined && spriteFolds(sprite.asset)) foldPicture(frame, index, nextLine, workspace, drawn);
      else drawRows(frame, index, 0, standingRows(frame, sprite), drawn);
    },
    frame.nearSprites,
  );
  passWindows(-Infinity, true);
}

/**
 * The ground frames `on` a ground row at depth `d`, and the first of `frames` from `next` not yet reached: rows come far
 * to near, so each frame joins once its lying rows begin and leaves once they end.
 */
function reach<F extends LyingPicture | GroundShadow>(frames: readonly F[], next: number, on: F[], d: number): number {
  let kept = 0;
  for (const frame of on) if (frame.dNear <= d) on[kept++] = frame;
  on.length = kept;
  for (; next < frames.length && frames[next]!.dFar >= d; next++) if (frames[next]!.dNear <= d) on.push(frames[next]!);
  return next;
}

/** Draw the rows of picture `index` from `rowStart` to the one before `rowEnd`, the watched one's marked (`WATCH_MARK`). */
function drawRows(frame: PreparedFrame, index: number, rowStart: number, rowEnd: number, drawn: DrawnPixels) {
  if (rowStart >= rowEnd) return;
  const { asset, projection, widthRatio } = frame.sprites[index]!;
  const { x, y, scale } = projection;
  const picture = index === frame.watchedIndex ? markedPicture(asset) : asset;
  const { target, heightRatio, k } = frame;
  addPixels(drawn, drawScaledSprite(target, picture, x, y, scale, rowStart, rowEnd, widthRatio, heightRatio, k));
}

function addPixels(to: DrawnPixels, { outputSamples, writtenPixels }: DrawnPixels) {
  to.outputSamples += outputSamples;
  to.writtenPixels += writtenPixels;
}

/**
 * The display rows a picture stands on: a screen row stands where its centre lies above its picture's anchor, as the
 * ground's rows are measured at their centres. A picture on the road lays the rows below on the road (`layOnGround`);
 * any other stands on every row, but that one folding at its anchor lays some of them on the ground (`foldPicture`).
 */
const standingRows = ({ target, k }: PreparedFrame, sprite: VisibleCourseSprite) =>
  sprite.l !== undefined ? pixelsBefore(sprite.projection.y, k) : target.height;

/**
 * Draw picture `index`, not on the road, folded at its anchor: its standing rows draw now, at the anchor's depth. Each row
 * below lies on the ground in front of the anchor as far as that ground faces the camera: from the anchor toward the
 * camera, the terrain rows nearer than it, from `nextLine` on, are followed in Painter order up to the first facing away,
 * to the picture's bottom row. A row below draws after its screen row's farthest terrain row nearer than the anchor where
 * that is one of them (`laid`), else at the anchor's depth, so a picture beyond a crest lays no row over the nearer slope.
 */
function foldPicture(
  frame: PreparedFrame,
  index: number,
  nextLine: number,
  { rowFirst, rowLines, laid }: RenderWorkspace,
  drawn: DrawnPixels,
) {
  const { target, terrain, heightRatio, k } = frame;
  const sprite = frame.sprites[index]!;
  const { y, scale } = sprite.projection;
  const bounds = scaledSpriteBounds(sprite.asset, scale, sprite.widthRatio, heightRatio);
  const bottom = Math.min(target.height - 1, Math.ceil(pixelAt(y + bounds.bottom, k)));
  let groundNear = sprite.d;
  for (let i = nextLine; i < terrain.length; i++) {
    const line = terrain[i]!;
    if (line.away) break;
    groundNear = line.d;
    if (line.y >= bottom) break;
  }
  let runStart = 0;
  for (let row = Math.max(0, pixelsBefore(y, k)); row <= bottom; row++) {
    let line = -1;
    for (let i = rowFirst[row]!; i < rowFirst[row + 1]!; i++)
      if (terrain[rowLines[i]!]!.d < sprite.d) {
        line = rowLines[i]!;
        break;
      }
    if (line < 0 || terrain[line]!.d < groundNear) continue;
    drawRows(frame, index, runStart, row, drawn);
    runStart = row + 1;
    const entry = laid.sprite.length;
    laid.sprite.push(index);
    laid.row.push(row);
    laid.next.push(-1);
    if (laid.first[line]! < 0) laid.first[line] = entry;
    else laid.next[laid.last[line]!] = entry;
    laid.last[line] = entry;
  }
  drawRows(frame, index, runStart, target.height, drawn);
}

/**
 * The player's picture over the ground and every picture at its depth or beyond, then the nearer pictures, far to near,
 * each standing whole; where the watched picture shows when it is one of them, else null.
 */
function drawPlayerAndNearer(frame: PreparedFrame, player: DrawnPixels, pictures: DrawnPixels): ShownPicture | null {
  const { target, sprites, nearSprites, watchedIndex, heightRatio, k } = frame;
  if (frame.player) {
    const { selected, projection } = frame.player;
    const { x, y, scale } = projection;
    addPixels(player, drawScaledSprite(target, selected.asset, x, y, scale, 0, target.height, 1, heightRatio, k));
  }
  let shown: ShownPicture | null = null;
  for (let i = nearSprites; i < sprites.length; i++) {
    drawRows(frame, i, 0, standingRows(frame, sprites[i]!), pictures);
    if (i === watchedIndex) shown = shownPicture(frame);
  }
  return shown;
}

/** Write the frame's measurements into `out`. */
function measure(
  { terrain, visibleSpriteCount, player }: PreparedFrame,
  strips: StripRenderMetrics,
  pictures: DrawnPixels,
  playerPixels: DrawnPixels,
  out: RenderMeasurements,
) {
  Object.assign(out.stripGround, strips);
  out.terrainLineCount = terrain.length;
  out.terrainOutputPixels = strips.outputPixels;
  out.visibleSpriteCount = visibleSpriteCount;
  out.spriteOutputSamples = pictures.outputSamples;
  out.spriteWrittenPixels = pictures.writtenPixels;
  out.playerOutputSamples = playerPixels.outputSamples;
  out.playerWrittenPixels = playerPixels.writtenPixels;
  out.playerScreenX = player?.projection.x ?? NaN;
  out.playerScreenY = player?.projection.y ?? NaN;
  out.playerYawVariant = player?.selected.yawIndex ?? -1;
  out.playerBankVariant = player?.selected.bankIndex ?? -1;
  out.playerRelativeYaw = player?.relativeYaw ?? NaN;
  out.spriteOutputSamplesIncludingPlayer = pictures.outputSamples + playerPixels.outputSamples;
  out.spriteWrittenPixelsIncludingPlayer = pictures.writtenPixels + playerPixels.writtenPixels;
}
