import { TEXT_MARKS, TEXT_PALETTES, TEXT_TILE_SIZE } from '../image/text-tiles.js';
import type { ShownPicture } from './renderer.js';
import type { SoftwareSurface } from './software-surface.js';
import type { TextLayer } from './text-layer.js';

/**
 * An ordinal in English, its suffix lowercase: `1st`, `2nd`, `3rd`, `4th` …, `11th` to `13th`, `21st`, `22nd`, `23rd`
 * and so on.
 */
export function ordinal(n: number): string {
  const ones = n % 10,
    tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

/**
 * The marker's word over its arrow (K, 2026-12-07), by the count of competitors present: RIVAL in a race of two (a
 * DUEL), else the opponent's rank as an ordinal (a RACE).
 */
export function markerWord(standing: { readonly count: number }, opponentRank: number): string {
  return standing.count === 2 ? 'RIVAL' : ordinal(opponentRank);
}
/** The marker stands this many pixels clear above the top of the rival's picture. */
const CLEAR = 2;

/**
 * The opponent's marker (K, 2026-11-19; its word K, 2026-12-07): `word` over a downward arrow, YELLOW in the normal
 * 8×8 font, of one size however far the opponent is, centred above its picture where the finished frame shows it
 * (`ShownPicture`), over everything drawn. Kept within the frame, it stands at its edge where the picture reaches past
 * it.
 */
export function drawRivalMarker(frame: SoftwareSurface, text: TextLayer, shown: ShownPicture, word: string) {
  const width = word.length * TEXT_TILE_SIZE,
    height = 2 * TEXT_TILE_SIZE;
  const left = Math.min(frame.width - width, Math.max(0, Math.round(shown.x - width / 2))),
    top = Math.min(frame.height - height, Math.max(0, Math.round(shown.top) - CLEAR - height));
  text.stamp(frame, left, top, word, TEXT_PALETTES.YELLOW);
  text.stamp(
    frame,
    left + ((word.length - 1) / 2) * TEXT_TILE_SIZE,
    top + TEXT_TILE_SIZE,
    TEXT_MARKS.down,
    TEXT_PALETTES.YELLOW,
  );
}
