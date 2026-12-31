import { clamp, wrapAngle } from '../core/math.js';
import { lightRgb555, WHITE_RGB555 } from '../image/image-filter.js';
import type { SpriteAsset, SpriteFrame } from '../image/sprite.js';

/**
 * One size of a vehicle picture, size `k` at `40 / 2^k` texels per metre at its base point: its indices into the set's
 * palette and its shadow's frame, on the same texel grid.
 */
export interface VehiclePictureSize extends SpriteFrame {
  readonly shadow: SpriteFrame;
}

/** One cell's picture: every size, each its own picture of the vehicle seen from that size's camera. */
export interface VehiclePicture {
  readonly name: string;
  readonly sizes: readonly VehiclePictureSize[];
}

/**
 * An admitted vehicle sprite set: its yaw × bank grid of pictures and one palette for all of them, slots 1–14 by color
 * name and slot 15 the brake lamp, off or on.
 */
export interface VehicleSpriteSet {
  readonly yawVariants: number;
  readonly bankVariants: number;
  /**
   * The lean from vertical of the rider-and-machine centre-of-mass line that the outermost bank images
   * depict; null for a set with one bank image.
   */
  readonly bankDegrees: number | null;
  /** The color names, in declaration order. */
  readonly colors: readonly string[];
  /** Slots 1–14 by color name. */
  readonly palettes: Readonly<Record<string, readonly number[]>>;
  readonly brakeLamp: Readonly<{ off: number; on: number }>;
  readonly pictures: readonly (readonly VehiclePicture[])[];
}

/**
 * What a vehicle and the selection read of its sprite set without its pictures: the set's ID, its color names in
 * declaration order and its bank count. A listing is admitted against these; the pictures are read when drawn.
 */
export interface VehicleSpriteSetFacts {
  readonly id: string;
  readonly colors: readonly string[];
  readonly bankVariants: number;
}

/** The sprite sets' facts by set ID. */
export type VehicleSpriteFacts = Readonly<Record<string, VehicleSpriteSetFacts>>;

/** The read sprite set of ID `id`, which drawing asks for only once it is read. */
export type VehicleSpriteSetOf = (id: string) => VehicleSpriteSet;

/** Set `id`'s facts. */
export const spriteSetFacts = (id: string, set: VehicleSpriteSet): VehicleSpriteSetFacts =>
  Object.freeze({ id, colors: set.colors, bankVariants: set.bankVariants });

/** A set's pictures in one color, lamp state and light, ready to draw. */
export interface VehicleSpriteImages {
  readonly yawVariants: number;
  readonly bankVariants: number;
  readonly bankDegrees: number | null;
  readonly picture: (yawIndex: number, bankIndex: number) => SpriteAsset;
}

/** rho counts native units covered by a destination pixel. */
function vehiclePictureExponent(rho: number): number {
  if (!(rho > 0) || !Number.isFinite(rho)) throw new RangeError('image footprint must be positive and finite');
  return Math.max(0, Math.log2(rho));
}

/**
 * The size a vehicle picture is drawn at
 * ([Architecture](../../docs/specifications/architecture.md#vehicle-picture-size-selection)): one size per octave,
 * `scale` (1/rho) destination pixels per texel of size 0; geometric-mean equality selects the coarser size.
 */
export function selectVehiclePictureSize(scale: number, maxSize: number): number {
  if (!(scale > 0) || !Number.isFinite(scale)) throw new RangeError('image scale must be finite and positive');
  let size = Math.min(maxSize, Math.floor(vehiclePictureExponent(1 / scale)));
  let boundary = Math.SQRT1_2 * 2 ** -size;
  while (size < maxSize && scale <= boundary) {
    size += 1;
    boundary *= 0.5;
  }
  return size;
}

/** Whether the set declares `color`: the colors a vehicle with this set can be drawn in. */
export function spriteSetHasColor(set: Pick<VehicleSpriteSetFacts, 'colors'>, color: string): boolean {
  return set.colors.includes(color);
}

/** Every color the set can be drawn in, in declaration order. */
export function spriteSetColors(set: Pick<VehicleSpriteSetFacts, 'colors'>): readonly string[] {
  return set.colors;
}

/**
 * A set's pictures in a color and lamp state, seen in `light`: the set's one palette, made once, for every picture and
 * size, each picture made when first drawn. A lit brake lamp shines of itself.
 */
export function createVehiclePaletteVariant(
  set: VehicleSpriteSet,
  color: string,
  brakeLampOn = false,
  light = WHITE_RGB555,
): VehicleSpriteImages {
  const { yawVariants, bankVariants, bankDegrees, brakeLamp } = set;
  const paletteRgb555 = Object.freeze([
    0,
    ...set.palettes[color]!.map((c) => lightRgb555(c, light)),
    brakeLampOn ? brakeLamp.on : lightRgb555(brakeLamp.off, light),
  ]);
  const images = new Map<VehiclePicture, SpriteAsset>();
  const picture = (yawIndex: number, bankIndex: number) => {
    const drawn = set.pictures[yawIndex]![bankIndex]!;
    let asset = images.get(drawn);
    if (!asset) {
      const levels = Object.freeze(drawn.sizes.map((size) => Object.freeze({ ...size, paletteRgb555 })));
      images.set(drawn, (asset = Object.freeze({ name: drawn.name, levels })));
    }
    return asset;
  };
  return Object.freeze({ yawVariants, bankVariants, bankDegrees, picture });
}

/**
 * The direction from which the camera sees a vehicle whose base point lies `cameraRight` metres right of the camera's
 * axis at depth `depth`: its view ray, `atan(cameraRight / depth)`, positive to the right. A picture is selected by the
 * body's yaw relative to the camera less this direction.
 */
export function vehicleSpriteViewYaw(cameraRight: number, depth: number): number {
  return Math.atan2(cameraRight, depth);
}

/**
 * How far past its sector's edge, in yaw steps, a held yaw image stays selected: an angle wavering at a boundary keeps
 * one image, and a steadily turning one changes image one step at a time.
 */
const YAW_HOLD_STEPS = 0.25;

function selectYawVariant(relativeYaw: number, count: number, held?: number): number {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('yaw variant count must be >= 1');
  const step = (Math.PI * 2) / count;
  if (
    held !== undefined &&
    held < count &&
    Math.abs(wrapAngle(relativeYaw - held * step)) <= step * (0.5 + YAW_HOLD_STEPS)
  )
    return held;
  const angle = wrapAngle(relativeYaw);
  const normalized = angle < 0 ? angle + Math.PI * 2 : angle;
  return Math.round((normalized / (Math.PI * 2)) * count) % count;
}

function selectBankVariant(bank: number, count: number): number {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('bank variant count must be >= 1');
  if (count === 1) return 0;
  const t = (clamp(bank, -1, 1) + 1) * 0.5;
  return Math.round(t * (count - 1));
}

/**
 * `leanRadians` is the vehicle's centre-of-mass lean; the set's bankDegrees maps it to its bank images. `heldYawIndex`,
 * the yaw image this vehicle showed in its previous frame, stays selected within a quarter step beyond its sector.
 */
export function selectVehicleSprite(
  set: VehicleSpriteImages,
  relativeYaw: number,
  leanRadians = 0,
  heldYawIndex?: number,
): { asset: SpriteAsset; yawIndex: number; bankIndex: number } {
  const yawIndex = selectYawVariant(relativeYaw, set.yawVariants, heldYawIndex);
  const bank = set.bankDegrees === null ? 0 : leanRadians / ((set.bankDegrees * Math.PI) / 180);
  const bankIndex = selectBankVariant(bank, set.bankVariants);
  return {
    asset: set.picture(yawIndex, bankIndex),
    yawIndex,
    bankIndex,
  };
}
