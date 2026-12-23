/**
 * What stands at each leg's start in TURBO OUTRUN ([TURBO OUTRUN road
 * data](../../../docs/originals/turbo-outrun/road-data.md)): the start objects the main CPU's start table lists, and
 * the start figures its encrypted code moves, as the stage's description gives them.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { long, sword, word } from '../cpu/program-words.js';
import { START_MOTION } from './turbo-outrun-constants.js';
import { readItem, LEG_COUNT, type TurboOutrunItem } from './turbo-outrun-road.js';

/** The start table at 0x7B46: for each leg {long items' address, word c}, 8 bytes. */
const START_TABLE = 0x7b46;

/** A start figure's record: 24 bytes, its word 0x007F at 6. */
const FIGURE_RECORD = 24;
const FIGURE_MARK = 0x007f;

/**
 * A start figure as it stands in the countdown's last tick: its picture (a size list), palette, whether mirrored, x
 * (road units from road 0's centre), height (road units, before the pixel aspect), depth (a road line) and pixel (road
 * units a pixel of its largest size spans).
 */
export interface StartFigure {
  readonly figure: string;
  readonly sizes: number;
  readonly palette: number;
  readonly mirrored: boolean;
  readonly x: number;
  readonly height: number;
  readonly line: number;
  readonly pixel: number;
}

/** What stands at a leg's start. */
export interface LegStart {
  /** Its entry in the start table, and its item list's address. */
  readonly entry: number;
  readonly address: number;
  /**
   * Its start objects: items 0 to c of the list its entry names, 8-byte scenery items whose flags' bit 1 sets their
   * depth to the word (b6, b7).
   */
  readonly items: readonly TurboOutrunItem[];
  /** The item never shown: the program writes them over two ticks, and item c / 2 − 1 is written over. */
  readonly hidden: number;
  /**
   * Its start figures: its records, 24 bytes {word x, word height, word line, word 0x007F, word palette, long size
   * list, long routine, long, word}, lying from the start table's end (leg 0) or the previous leg's start items' end to
   * its own start items, each checked by its word 0x007F; each as the countdown's encrypted motion leaves it
   * (`START_MOTION`).
   */
  readonly figures: readonly StartFigure[];
}

/** Every leg's start, by leg. */
export function readLegStarts(main: Uint8Array): LegStart[] {
  let from = START_TABLE + 8 * LEG_COUNT;
  return Array.from({ length: LEG_COUNT }, (_, leg) => {
    const entry = START_TABLE + 8 * leg;
    const address = long(main, entry),
      c = word(main, entry + 4);
    const items = Array.from({ length: c + 1 }, (_, i) => readItem(main, address + 8 * i));
    const motion = START_MOTION[leg]!;
    if (address - from !== FIGURE_RECORD * motion.length)
      throw romDiffers(`Leg ${leg}'s start figures' records are not ${motion.length}`);
    const figures = motion.map(({ figure, mirrored, pixel, ...changes }, i): StartFigure => {
      const a = from + FIGURE_RECORD * i;
      if (word(main, a + 6) !== FIGURE_MARK) throw romDiffers(`Leg ${leg}'s start figure ${i} has no record`);
      return {
        figure,
        sizes: long(main, a + 10),
        palette: word(main, a + 8),
        mirrored,
        x: sword(main, a),
        height: sword(main, a + 2),
        line: word(main, a + 4),
        pixel,
        ...changes,
      };
    });
    from = address + 8 * items.length;
    return { entry, address, items, hidden: Math.floor(c / 2) - 1, figures };
  });
}
