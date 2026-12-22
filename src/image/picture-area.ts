import { requireAdmission } from '../core/admission.js';

/** The most texels one picture, and all of a set's pictures, may hold; a cast shadow is a picture as its board is. */
export interface PictureAreaLimits {
  readonly each: number;
  readonly total: number;
}

/**
 * A course's pictures: the largest, WEC LE MANS 24's `weclemana-joined-01a`, rounded up to a power of two, and the most
 * a course holds with their shadows, doubled and rounded up.
 */
export const COURSE_PICTURE_AREA: PictureAreaLimits = Object.freeze({ each: 1 << 21, total: 1 << 26 });

/** A vehicle sprite set's pictures: the largest and the most a set holds, FORD F-700's, doubled and rounded up. */
export const VEHICLE_PICTURE_AREA: PictureAreaLimits = Object.freeze({ each: 1 << 18, total: 1 << 24 });

/** The texels a set's pictures have taken so far, each admitted before anything is allocated for it. */
export class PictureArea {
  #texels = 0;

  constructor(readonly limits: PictureAreaLimits) {}

  /** The texels taken so far. */
  get texels(): number {
    return this.#texels;
  }

  /** Take a picture of `width` by `height` texels, or refuse it at `path`. */
  take(width: number, height: number, path: string): void {
    const texels = width * height;
    requireAdmission(
      texels <= this.limits.each,
      'resource_limit',
      path,
      `A picture holds at most ${this.limits.each} texels`,
    );
    this.#texels += texels;
    requireAdmission(
      this.#texels <= this.limits.total,
      'resource_limit',
      path,
      `These pictures hold at most ${this.limits.total} texels together`,
    );
  }
}
