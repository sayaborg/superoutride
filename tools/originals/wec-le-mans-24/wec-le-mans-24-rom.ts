/**
 * WEC LE MANS 24's ROM set ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-rom-set)): MAME's `weclemana`, version 2.00, its main
 * and sub programs, its sprite, tile and road ROMs; every ROM found by its CRC-32 and size.
 */
import { programImage } from '../cpu/program-words.js';
import type { Rom, RomSet, RomSource } from '../shared/rom-set.js';
import { gx602SpritePens } from '../konami/gx602-sprites.js';
import { gx602TilePens } from '../konami/gx602-tiles.js';
import { gx602RoadLines } from '../konami/gx602-road.js';

/** Where WEC LE MANS 24's ROMs come from: MAME's `weclemana` ([Development](../../../docs/guide/development.md#road-data-commands)). */
export const WEC_LE_MANS_24_ROMS: RomSource = Object.freeze({
  original: 'wec-le-mans-24',
  sets: Object.freeze(['weclemana']),
});

/** The main program: two pairs of 64 KiB ROMs, each its even and odd bytes, from 0 and from 0x20000. */
export const WEC_LE_MANS_24_MAIN_ROMS = Object.freeze([
  {
    even: { name: '602f08.17h', size: 0x10000, crc: 0x493b79d3 },
    odd: { name: '602f11.23h', size: 0x10000, crc: 0x6bb4f1fa },
  },
  {
    even: { name: '602a09.18h', size: 0x10000, crc: 0x8a9d756f },
    odd: { name: '602a10.22h', size: 0x10000, crc: 0x569f5001 },
  },
] as const);

/** The main CPU's ROM space from the ROM set, as it addresses it. */
export const assembleWecLeMans24Main = (set: RomSet): Uint8Array => programImage(set, WEC_LE_MANS_24_MAIN_ROMS);

/** The sub program: one pair of 32 KiB ROMs. */
export const WEC_LE_MANS_24_SUB_ROMS = Object.freeze([
  {
    even: { name: '602a06.18a', size: 0x8000, crc: 0xe12c0d11 },
    odd: { name: '602a07.20a', size: 0x8000, crc: 0x47968e51 },
  },
] as const);

/** The sub CPU's ROM space from the ROM set, as it addresses it. */
export const assembleWecLeMans24Sub = (set: RomSet): Uint8Array => programImage(set, WEC_LE_MANS_24_SUB_ROMS);

/** The sprite ROMs in the order the board's sprite space lays them. */
export const WEC_LE_MANS_24_SPRITE_ROMS: readonly Rom[] = Object.freeze([
  { name: '602a25.12e', size: 0x20000, crc: 0x0eacf1f9 },
  { name: '602a26.14e', size: 0x20000, crc: 0x2182edaf },
  { name: '602a27.15e', size: 0x20000, crc: 0xb22f08e9 },
  { name: '602a28.17e', size: 0x20000, crc: 0x5f6741fa },
  { name: '602a21.6e', size: 0x20000, crc: 0x8cab34f1 },
  { name: '602a22.7e', size: 0x20000, crc: 0xe40303cb },
  { name: '602a23.9e', size: 0x20000, crc: 0x75077681 },
  { name: '602a24.10e', size: 0x20000, crc: 0x583dadad },
  { name: '602a17.12c', size: 0x20000, crc: 0x31612199 },
  { name: '602a18.14c', size: 0x20000, crc: 0x3f061a67 },
  { name: '602a19.15c', size: 0x20000, crc: 0x5915dbc5 },
  { name: '602a20.17c', size: 0x20000, crc: 0xf87e4ef5 },
  { name: '602a13.6c', size: 0x20000, crc: 0x5d3589b8 },
  { name: '602a14.7c', size: 0x20000, crc: 0xe3a75f6c },
  { name: '602a15.9c', size: 0x20000, crc: 0x0d493c9f },
  { name: '602a16.10c', size: 0x20000, crc: 0xb08770b3 },
]);

/** The sprite space's pens from the ROM set. */
export const assembleWecLeMans24Sprites = (set: RomSet): Uint8Array =>
  gx602SpritePens(WEC_LE_MANS_24_SPRITE_ROMS.map((rom) => set.data(rom)));

/** The road ROMs, 32 KiB and 16 KiB, in the order the board's road picture lays them. */
export const WEC_LE_MANS_24_ROAD_ROMS: readonly Rom[] = Object.freeze([
  { name: '602a04.11e', size: 0x8000, crc: 0xade9f359 },
  { name: '602a05.13e', size: 0x4000, crc: 0xf22b7f2b },
]);

/** The road picture's pens from the ROM set. */
export const assembleWecLeMans24Road = (set: RomSet): Uint8Array =>
  gx602RoadLines(WEC_LE_MANS_24_ROAD_ROMS.map((rom) => set.data(rom)));

/** The layer ROMs, a plane each, in the order the board's tiles lay them. */
export const WEC_LE_MANS_24_LAYER_ROMS: readonly Rom[] = Object.freeze([
  { name: '602a31.26g', size: 0x8000, crc: 0x01fa40dd },
  { name: '602a30.24g', size: 0x8000, crc: 0xbe5c4138 },
  { name: '602a29.23g', size: 0x8000, crc: 0xf1a8d33e },
]);

/** The tiles' pens from the ROM set. */
export const assembleWecLeMans24Tiles = (set: RomSet): Uint8Array =>
  gx602TilePens(WEC_LE_MANS_24_LAYER_ROMS.map((rom) => set.data(rom)));
