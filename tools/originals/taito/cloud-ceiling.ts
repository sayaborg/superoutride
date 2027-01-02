/**
 * The ceiling of cloud CHASE H.Q. and TOP SPEED draw over a stretch of road
 * ([Original road data](../../../docs/originals/README.md#a-ceiling-of-cloud)): banks across the road, one behind the
 * other, each put out well over the horizon and gone past the screen's top, whatever the road does under them.
 */

/**
 * How high a bank's bottom is held over the road, metres, where its original puts banks out with their bottom `rows`
 * over its horizon: as many rows at this game's far depth, 200 m, at its 240 pixels a radian (K, 2026-12-31).
 */
export const ceilingMetres = (rows: number): number => (rows * 200) / 240;

/** A bank's size over a standing thing's of its pixels, so that each bank meets the next behind it (K, 2026-12-31). */
export const CEILING_SCALE = 3;
