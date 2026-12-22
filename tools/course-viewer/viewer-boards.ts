import {
  createSpritePalette,
  spriteFolds,
  SPRITE_SOURCE_TEXELS_PER_METER,
  type SpriteFrame,
  type CourseImage,
} from '../../src/image/sprite.js';
import { compileCourseSprite } from '../../src/view/course-sprite.js';
import { courseElementLeaves, expansionWork, type CourseElementLeaf } from '../../src/course/course-repeat.js';
import type { CourseDocument, SpriteDocument } from '../../src/course/course-document.js';
import type { StripGround, StripSlabTarget } from '../../src/course/strip-ground.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { transformPlanarPoint } from '../../src/core/planar-transform.js';
import { BoardBuilder, LineBuilder } from './viewer-gl.js';
import type { CourseLayout, PlacedSection } from './viewer-layout.js';
import { courseLimits, rgb555Bytes } from './viewer-surfaces.js';

/**
 * The course's pictures as boards by the viewer's rules ([Development](../../docs/development.md#course-viewer)): a
 * picture is one flat board at its base point; the rows on and above its anchor stand in the cross section at its
 * station, facing the coming cars, and the rows below fold at the anchor toward −s onto the lying plane, the road's
 * plane at that station (tilted to its grade, level across), and a picture that all lies lies whole on it about its
 * anchor; a band repeats sideways in the game's direction to the edge of the drawn ground, each repetition folding
 * alike; every picture with a shadow casts it flat on the lying plane on the road beneath it.
 */

/** Atlas pages are this many texels square. */
const ATLAS_SIZE = 4096;
/** The frame table's columns: a frame's place and its extent. */
export const FRAME_TABLE_WIDTH = 2;

/** How an element is written, its color and name: a repeat's original or copy, else one element by reference or number. */
export const BOARD_FORMS = {
  original: { color: [0xff, 0xa6, 0x57], text: 'repeat original' },
  copy: { color: [0xf2, 0xcc, 0x8f], text: 'repeat copy' },
  reference: { color: [0x58, 0xa6, 0xff], text: 'one, by reference to a Boundary or a lane' },
  absolute: { color: [0xf7, 0x78, 0xba], text: 'one, by number' },
} as const;
type BoardForm = keyof typeof BOARD_FORMS;

/** One drawn board and what it was drawn from, for picking and description. */
export interface BoardRecord {
  readonly placed: PlacedSection;
  /** Its index among the Section's expanded sprites. */
  readonly index: number;
  readonly leaf: CourseElementLeaf<SpriteDocument>;
  readonly image: CourseImage;
  readonly palette: string;
  readonly s: number;
  readonly l: number;
  readonly groundOffset: number;
  /** Its base point, relative to the layout's origin. */
  readonly base: readonly number[];
  readonly movable: boolean;
  readonly form: BoardForm;
  /** The road's height at its station, which the height scale stretches: what stands keeps its own height above it. */
  readonly road: number;
  /** The picture and its continuation's repetitions, the picture first: each its lateral offset and the columns it shows. */
  readonly copies: readonly { readonly offset: number; readonly u0: number; readonly u1: number }[];
  readonly quads: BoardQuad[];
}

/** One drawn quad: four corners (12 values), its master texels (8 values), whether it lies and the mesh it is of. */
export interface BoardQuad {
  readonly corners: number[];
  readonly texels: number[];
  readonly lying: boolean;
  readonly mesh: PictureMesh;
}

/** The boards by what shows them: their standing and lying parts apart, as lying parts draw onto the ground. */
export interface BoardMeshes {
  standing: BoardBuilder;
  lying: BoardBuilder;
  bandStanding: BoardBuilder;
  bandLying: BoardBuilder;
  movableStanding: BoardBuilder;
  movableLying: BoardBuilder;
  shadows: BoardBuilder;
}
/** The meshes of the pictures themselves. */
export type PictureMesh = Exclude<keyof BoardMeshes, 'shadows'>;

/**
 * The layers that show each mesh, every one of which must be shown: what is drawn, outlined, casts and is picked by a
 * tap alike.
 */
export const BOARD_LAYERS = {
  standing: ['standing'],
  bandStanding: ['standing', 'bands'],
  movableStanding: ['standing', 'movable'],
  lying: ['lying'],
  bandLying: ['lying', 'bands'],
  movableLying: ['lying', 'movable'],
} as const satisfies Record<PictureMesh, readonly string[]>;
/** The meshes whose pictures stand, and those whose lie, in the order they are drawn. */
export const STANDING_MESHES = ['standing', 'bandStanding', 'movableStanding'] as const;
export const LYING_MESHES = ['lying', 'bandLying', 'movableLying'] as const;

/** The atlas, the frame table (each picture's and shadow's place) and the palettes (one row a picture and palette). */
export interface BoardTextures {
  readonly size: number;
  readonly pages: Uint8Array[];
  /** `FRAME_TABLE_WIDTH` columns of 4 unsigned shorts a row: (x, y, page, 0) then (width, height, 0, 0). */
  readonly frames: Uint16Array;
  readonly palettes: Uint8Array;
}

/** Shelf-packed atlas pages of palette indices. */
class Atlas {
  pages: Uint8Array[] = [];
  #x = 0;
  #y = 0;
  #row = 0;
  place(frame: SpriteFrame): { page: number; x: number; y: number } {
    // A picture larger than a page would be written over its neighbours: it is refused, said, instead.
    if (frame.width > ATLAS_SIZE || frame.height > ATLAS_SIZE)
      throw new RangeError(
        `A ${frame.width} × ${frame.height} picture does not fit the viewer's ${ATLAS_SIZE}-texel atlas page`,
      );
    if (!this.pages.length) this.pages.push(new Uint8Array(ATLAS_SIZE * ATLAS_SIZE));
    if (this.#x + frame.width > ATLAS_SIZE) {
      this.#x = 0;
      this.#y += this.#row + 1;
      this.#row = 0;
    }
    if (this.#y + frame.height > ATLAS_SIZE) {
      this.pages.push(new Uint8Array(ATLAS_SIZE * ATLAS_SIZE));
      this.#x = this.#y = this.#row = 0;
    }
    const entry = { page: this.pages.length - 1, x: this.#x, y: this.#y };
    const page = this.pages[entry.page]!;
    for (let v = 0; v < frame.height; v++)
      for (let u = 0; u < frame.width; u++)
        page[(entry.y + v) * ATLAS_SIZE + entry.x + u] = frame.pattern.indexAt(v * frame.width + u);
    this.#x += frame.width + 1;
    this.#row = Math.max(this.#row, frame.height);
    return entry;
  }
}

const TEXELS = SPRITE_SOURCE_TEXELS_PER_METER;
const OUTLINE = [0, 255, 255, 255];
/** The fold, where a picture's lying rows meet its standing ones. */
const FOLD = [255, 0, 255, 255];

/**
 * The drawn ground's lateral edge on one side at a station: the outermost opaque span's edge, clipped to the course
 * limit widened by the display width.
 */
function groundEdge(placed: PlacedSection, s: number, width: number, side: 1 | -1, target: StripSlabTarget): number {
  const limits = courseLimits(placed, s, s);
  // The Strips' and the ground's beneath (nearest the camera), the outermost of either.
  const grounds = [
    placed.section.appearance.color,
    ...placed.section.appearance.under.slice(0, 1).map((near) => near.color),
  ];
  const colored = grounds.map((ground) => coloredEdge(ground.reader, s, side, target));
  const outer = side > 0 ? Math.max(...colored) : Math.min(...colored);
  return side > 0 ? Math.min(outer, limits.right[0]! + width) : Math.max(outer, limits.left[0]! - width);
}

/** A ground's outermost opaque span's edge on one side at a station. */
function coloredEdge(reader: StripGround['reader'], s: number, side: 1 | -1, target: StripSlabTarget): number {
  let lo = 0,
    hi = reader.slabCount;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (reader.readSlab(mid, target).start <= s) lo = mid + 1;
    else hi = mid;
  }
  reader.readSlab(Math.max(0, lo - 1), target);
  const t = target.end > target.start ? (s - target.start) / (target.end - target.start) : 0;
  const edge = (k: number) => target.edges[2 * k]! + (target.edges[2 * k + 1]! - target.edges[2 * k]!) * t;
  const n = target.colors.length;
  let colored = side > 0 ? -Infinity : Infinity;
  for (let k = 0; k < n; k++) {
    if (target.colors[k]! < 0) continue;
    colored = side > 0 ? (k === n - 1 ? Infinity : edge(k)) : k === 0 ? -Infinity : edge(k - 1);
    if (side < 0) break;
  }
  return colored;
}

/**
 * A board's planes at a station: the right normal (across, level), the road's direction tilted to its grade there (the
 * lying plane's toward +s) and the lying plane's upward normal, as unit vectors.
 */
function boardPlanes(placed: PlacedSection, s: number) {
  const heading = placed.section.coordinates.toWorld(s, 0, planSample).heading + placed.rotation;
  const grade = placed.section.height.sampleDifferential(s, gradeSample).dYdS;
  const n = Math.hypot(1, grade);
  return {
    across: [Math.cos(heading), 0, -Math.sin(heading)],
    along: [Math.sin(heading) / n, grade / n, Math.cos(heading) / n],
    lie: [(-grade * Math.sin(heading)) / n, 1 / n, (-grade * Math.cos(heading)) / n],
  };
}
const planSample = createPlanCoordinateSample(),
  gradeSample = { y: 0, dYdS: 0 };

export function buildBoards(
  layout: CourseLayout,
  document: CourseDocument,
  displayWidth: number,
): {
  meshes: BoardMeshes;
  records: BoardRecord[];
  textures: BoardTextures;
  outlines: Record<PictureMesh, LineBuilder>;
  anchors: LineBuilder;
} {
  const atlas = new Atlas();
  const frameRows: number[] = [];
  const frames = new Map<SpriteFrame, number>();
  /** A picture's (or a shadow's) frame in the atlas: its frame table row. */
  const placeFrame = (frame: SpriteFrame) => {
    let row = frames.get(frame);
    if (row !== undefined) return row;
    row = frameRows.length / (FRAME_TABLE_WIDTH * 4);
    const entry = atlas.place(frame);
    frameRows.push(entry.x, entry.y, entry.page, 0, frame.width, frame.height, 0, 0);
    frames.set(frame, row);
    return row;
  };
  const paletteRows: number[] = [];
  const paletteIndex = new Map<CourseImage, Map<string, number>>();
  /** A picture's palette row in a named palette. */
  const paletteOf = (image: CourseImage, name: string) => {
    let byName = paletteIndex.get(image);
    if (!byName) paletteIndex.set(image, (byName = new Map()));
    let row = byName.get(name);
    if (row === undefined) {
      row = paletteRows.length / 64;
      for (const color of createSpritePalette(image, name).levels[0]!.paletteRgb555)
        paletteRows.push(...rgb555Bytes(color));
      byName.set(name, row);
    }
    return row;
  };
  const meshes: BoardMeshes = {
    standing: new BoardBuilder(),
    lying: new BoardBuilder(),
    bandStanding: new BoardBuilder(),
    bandLying: new BoardBuilder(),
    movableStanding: new BoardBuilder(),
    movableLying: new BoardBuilder(),
    shadows: new BoardBuilder(),
  };
  const records: BoardRecord[] = [];
  const outlines = Object.fromEntries(
    [...STANDING_MESHES, ...LYING_MESHES].map((key) => [key, new LineBuilder()]),
  ) as Record<PictureMesh, LineBuilder>;
  const anchors = new LineBuilder();
  const slab: StripSlabTarget = { start: 0, end: 0, colors: [], edges: [] };
  const up = [0, 1, 0];
  for (const placed of layout.sections) {
    const section = placed.section;
    // How each placement is written, from the course's document: its leaf in the Section's expansion.
    const leaves = [
      ...courseElementLeaves(
        document.sections[placed.index]!.sprites,
        `/sections/${placed.index}/sprites`,
        expansionWork(Infinity),
      ),
    ];
    section.appearance.sprites.forEach((sprite, index) => {
      const image = sprite.instance.asset.image;
      const frame = image.levels[0]!;
      const leaf = leaves[index]!;
      const form: BoardForm = leaf.copies.length
        ? leaf.copies.every((copy) => copy.index === 0)
          ? 'original'
          : 'copy'
        : typeof leaf.element.lateral === 'number'
          ? 'absolute'
          : 'reference';
      const movable = sprite.pieces !== null;
      const s = sprite.at.s,
        l = sprite.l;
      // The base point: the game's own placement of a course picture, carried to the world by the occurrence.
      const native = compileCourseSprite(section, section.height, {
        s,
        l,
        groundOffset: sprite.groundOffset,
        asset: image,
      });
      const world = transformPlanarPoint(placed.worldFromSection, native);
      const base = [world.x - layout.origin.x, native.y + placed.occurrence.heightOrigin, world.z - layout.origin.z];
      const table = placeFrame(frame);
      const palette = paletteOf(image, sprite.instance.palette);
      const fold = frame.anchorY + 0.5;
      const tint = [...BOARD_FORMS[form].color, 255];
      const planes = boardPlanes(placed, s);
      // Facing the coming cars: toward −s.
      const facing = [planes.across[2]!, 0, -planes.across[0]!];
      const quads: BoardRecord['quads'] = [];
      // Rows that lie: a picture that all lies (`lies`) lies whole about its anchor; any other folds below it.
      const lies = image.lies === true;
      const lyingFrom = lies ? 0 : Math.max(0, fold);
      // Master texel (u, v) of the repetition `offset` metres across: standing above the fold, or lying on the lying
      // plane, rows above the anchor toward +s and rows below it toward −s.
      const point = (offset: number, u: number, v: number, lying: boolean) => {
        const across = offset + (u - frame.anchorX - 0.5) / TEXELS;
        const p = [base[0]! + across * planes.across[0]!, base[1]!, base[2]! + across * planes.across[2]!];
        if (!lying) p[1] = p[1]! + (fold - v) / TEXELS;
        else for (let c = 0; c < 3; c++) p[c] = p[c]! - ((v - fold) / TEXELS) * planes.along[c]!;
        return p;
      };
      // Standing rows stand on the road at the anchor's station; lying rows lie on the ground they draw on.
      const road = section.height.sample(s) + placed.occurrence.heightOrigin;
      const quad = (mesh: PictureMesh, corners: number[][], texels: number[], lying: boolean) => {
        for (const i of [0, 1, 2, 2, 1, 3])
          meshes[mesh].vertex(
            corners[i]!,
            lying ? corners[i]![1]! : road,
            texels[2 * i]!,
            texels[2 * i + 1]!,
            table,
            palette,
            lying ? up : facing,
            tint,
            planes.lie,
          );
        quads.push({ corners: corners.flat(), texels, lying, mesh });
        // Its outline, the edge a picture folds at (the bottom of what stands, the top of what lies) marked.
        const folds = !lies && spriteFolds(image);
        for (const [a, b, fold] of [
          [0, 1, folds && lying],
          [0, 2, false],
          [1, 3, false],
          [2, 3, folds && !lying],
        ] as const) {
          const [p, q] = [corners[a]!, corners[b]!];
          outlines[mesh].segment(p, q, fold ? FOLD : OUTLINE, lying ? p[1]! : road, lying ? q[1]! : road);
        }
      };
      // Its continuation's repetitions: on each side it continues, its outermost columns there repeated outward, to the
      // drawn ground's edge at its station, a partial one keeping its part nearer the picture.
      const copies = [{ offset: 0, u0: 0, u1: frame.width }];
      for (const side of [-1, 1] as const) {
        const unit = side > 0 ? image.extend?.right : image.extend?.left;
        if (!unit) continue;
        const period = unit / TEXELS;
        const edge = groundEdge(placed, s, displayWidth, side, slab);
        const near = side > 0 ? (frame.width - frame.anchorX - 0.5) / TEXELS : (frame.anchorX + 0.5) / TEXELS;
        for (let k = 1; k < 100000; k++) {
          const start = l + side * (near + (k - 1) * period);
          const room = (edge - start) * side;
          if (room <= 0) break;
          const shown = Math.min(unit, room * TEXELS);
          copies.push(
            side > 0
              ? { offset: k * period, u0: frame.width - unit, u1: frame.width - unit + shown }
              : { offset: -k * period, u0: unit - shown, u1: unit },
          );
          if (room < period) break;
        }
      }
      copies.forEach((copy, k) => {
        const { u0, u1 } = copy;
        const standing = movable ? 'movableStanding' : k ? 'bandStanding' : 'standing',
          lying = movable ? 'movableLying' : k ? 'bandLying' : 'lying';
        // The rows on and above the anchor stand, unless all of it lies.
        if (!lies && fold > 0) {
          const v1 = Math.min(frame.height, fold);
          const corners = [
            point(copy.offset, u0, 0, false),
            point(copy.offset, u1, 0, false),
            point(copy.offset, u0, v1, false),
            point(copy.offset, u1, v1, false),
          ];
          quad(standing, corners, [u0, 0, u1, 0, u0, v1, u1, v1], false);
        }
        // The rows below it lie, folded toward −s; all of them for a picture that all lies.
        if (lies || spriteFolds(image)) {
          const v0 = lyingFrom;
          const corners = [
            point(copy.offset, u0, v0, true),
            point(copy.offset, u1, v0, true),
            point(copy.offset, u0, frame.height, true),
            point(copy.offset, u1, frame.height, true),
          ];
          quad(lying, corners, [u0, v0, u1, v0, u0, frame.height, u1, frame.height], true);
        }
      });
      // The anchor, the picture's base point: a small cross.
      for (let axis = 0; axis < 3; axis++) {
        const a = [...base],
          b = [...base];
        a[axis] = a[axis]! - 0.3;
        b[axis] = b[axis]! + 0.3;
        anchors.segment(a, b, FOLD, road, road);
      }
      // A picture with a shadow casts it, as in the game: the shadow's anchor where the game's placement puts it (on the
      // road beneath the base point), flat on the lying plane, up toward +s.
      if (frame.shadow && native.shadow) {
        const shadow = frame.shadow;
        const shadowTable = placeFrame(shadow);
        const beneath = [base[0]!, base[1]! - native.shadow.raise, base[2]!];
        const at = (u: number, v: number) => {
          const across = (u - shadow.anchorX - 0.5) / TEXELS,
            ahead = (shadow.anchorY + 0.5 - v) / TEXELS;
          return beneath.map((c, i) => c + across * planes.across[i]! + ahead * planes.along[i]!);
        };
        const corners = [at(0, 0), at(shadow.width, 0), at(0, shadow.height), at(shadow.width, shadow.height)];
        const texels = [0, 0, shadow.width, 0, 0, shadow.height, shadow.width, shadow.height];
        for (const i of [0, 1, 2, 2, 1, 3])
          meshes.shadows.vertex(
            corners[i]!,
            corners[i]![1]!,
            texels[2 * i]!,
            texels[2 * i + 1]!,
            shadowTable,
            0,
            up,
            [0, 0, 0, 0],
            planes.lie,
          );
      }
      records.push({
        placed,
        index,
        leaf,
        image,
        palette: sprite.instance.palette,
        s,
        l,
        groundOffset: sprite.groundOffset,
        base,
        movable,
        form,
        road,
        copies,
        quads,
      });
    });
  }
  return {
    meshes,
    records,
    textures: {
      size: ATLAS_SIZE,
      pages: atlas.pages,
      frames: new Uint16Array(frameRows),
      palettes: new Uint8Array(paletteRows),
    },
    outlines,
    anchors,
  };
}
