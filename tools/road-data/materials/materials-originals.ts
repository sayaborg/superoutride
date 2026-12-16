/**
 * Each original's materials rows (`research-materials`), by its name in the register: its stages' ground colors and
 * edge bands as its conversion reads them.
 */
import type { RomSet } from '../shared/rom-set.js';
import { chaseHqRows, continentalCircusRows, topSpeedRows } from './taito.js';
import { finalLap2Rows, polePositionIIRows } from './namco.js';
import { wecLeMans24Rows } from './konami.js';
import { bigRunRows, ciscoHeatRows } from './jaleco.js';
import { enduroRacerRows, outrunRows, superHangOnRows, turboOutrunRows } from './sega.js';

/** An original's rows from its ROM set. */
export type MaterialRows = (set: RomSet) => Iterable<unknown>;

export const MATERIAL_ORIGINALS: Readonly<Record<string, MaterialRows>> = Object.freeze({
  outrun: outrunRows,
  'turbo-outrun': turboOutrunRows,
  'super-hang-on': superHangOnRows,
  'enduro-racer': enduroRacerRows,
  'pole-position-ii': polePositionIIRows,
  'final-lap-2': finalLap2Rows,
  'chase-hq': chaseHqRows,
  'top-speed': topSpeedRows,
  'continental-circus': continentalCircusRows,
  'big-run': bigRunRows,
  'cisco-heat': ciscoHeatRows,
  'wec-le-mans-24': wecLeMans24Rows,
});
