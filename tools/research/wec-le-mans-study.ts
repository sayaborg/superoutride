/**
 * WEC LE MANS 24's study (Stage WE-0b, K's branch `codex/wec-study-tools`, never main): the original's own routines run
 * by `cpu-68000`, to check what its program was read to do. It writes nothing and holds no ROM data: it reads
 * `weclemana.zip` (MAME's `weclemana`, v2.00) by CRC-32 and prints what the routines compute, which is research output
 * under the rules of the originals and enters no commit or PR.
 *
 *   node --import tsx tools/research/wec-le-mans-study.ts <zip> speed [accelerator 0-255] [gear 0|1]
 *     the main program's speed step (M 0x8978) tick by tick from a standing start: its speed word (M RAM 0x41E), the
 *     speed it shows (its first three decimal digits of the word over 8, M 0x2088) and the road positions a tick
 *     (M RAM 0x28, the word over 128, M 0x89BA).
 *   node --import tsx tools/research/wec-le-mans-study.ts <zip> rows [position] [lateral] [pitch]
 *     the sub program's road frame (S 0x14B8, then S 0x4910) at a road position, and each screen row's four words as
 *     its interrupt copies them to the road layer (S 0x1138): line, scroll, the fourth word and color.
 */
import { readFile } from 'node:fs/promises';
import { Cpu68000 } from '../road-data/cpu/cpu-68000.js';
import { interleave } from '../road-data/cpu/program-words.js';
import { readZip } from '../road-data/shared/zip.js';

/** The ROMs a run reads, by MAME's `weclemana` names and CRC-32s. */
const ROMS = {
  mainEven: 0x493b79d3, // 602f08.17h
  mainOdd: 0x6bb4f1fa, // 602f11.23h
  dataEven: 0x8a9d756f, // 602a09.18h
  dataOdd: 0x569f5001, // 602a10.22h
  subEven: 0xe12c0d11, // 602a06.18a
  subOdd: 0x47968e51, // 602a07.20a
} as const;

async function programs(zip: string) {
  const files = await readZip(new Uint8Array(await readFile(zip)), zip);
  const byCrc = new Map([...files.values()].map((f) => [f.crc >>> 0, f.data]));
  const rom = (crc: number) => {
    const data = byCrc.get(crc);
    if (!data) throw new Error(`${zip} has no ROM of CRC-32 ${crc.toString(16).padStart(8, '0')}`);
    return data;
  };
  const main = new Uint8Array(0x40000);
  main.set(interleave(rom(ROMS.mainEven), rom(ROMS.mainOdd)), 0);
  main.set(interleave(rom(ROMS.dataEven), rom(ROMS.dataOdd)), 0x20000);
  return { main, sub: interleave(rom(ROMS.subEven), rom(ROMS.subOdd)) };
}

/** The speed step from a standing start, the accelerator and gear held. */
function speed(main: Uint8Array, accelerator: number, gear: number) {
  const cpu = new Cpu68000(main, new Uint8Array(0x4000), 0x40000, [
    { start: 0x124000, bytes: new Uint8Array(0x4000) },
    { start: 0x60000, bytes: new Uint8Array(8) },
  ]);
  cpu.ramWrite(0x40a, 2, 0x0060); // time left, so that the accelerator counts (M 0x89E8)
  cpu.ramWrite(0x410, 1, accelerator);
  cpu.ramWrite(0x419, 1, gear);
  let last = -1;
  for (let tick = 0; tick < 2000; tick++) {
    cpu.call(0x8978, { a6: 0x40000, stack: 0x43f00 });
    const v = cpu.ramRead(0x41e, 2);
    if (v !== last || tick % 250 === 0)
      console.log(
        `tick ${tick}: speed word ${v}, shown ${Math.floor((v >> 3) / 10)} km/h, ${cpu.ramRead(0x28, 2)} positions a tick`,
      );
    last = v;
  }
}

/** One road frame of the sub program at `position`, `lateral` and `pitch`, its rows as the road layer takes them. */
function rows(sub: Uint8Array, position: number, lateral: number, pitch: number) {
  const cpu = new Cpu68000(sub, new Uint8Array(0x4000), 0x70000, [{ start: 0x60000, bytes: new Uint8Array(0x1000) }]);
  const set = (address: number, size: 2 | 4, value: number) => cpu.ramWrite(address - 0x70000, size, value);
  const get = (address: number) => cpu.ramRead(address - 0x70000, 2);
  // What S 0x1086 to 0x110E copies from the main program's words before the frame: a new road, its position,
  // lateral and pitch.
  set(0x73886, 2, 1);
  set(0x73868, 2, 0xffff);
  set(0x73860, 4, position);
  set(0x73864, 4, (lateral & 0xffff) * 0x10000);
  set(0x73816, 2, pitch & 0xffff);
  set(0x73818, 2, 0);
  set(0x73894, 2, 0);
  for (let frame = 0; frame < 2; frame++) {
    cpu.call(0x14b8, { stack: 0x74000 });
    cpu.call(0x4910, { stack: 0x74000 });
  }
  console.log(`road rows: ${get(0x73844)}`);
  for (let row = 0; row < 224; row++) {
    const words = [get(0x73000 + 2 * row), get(0x70400 + 2 * row), get(0x70600 + 2 * row), get(0x70c00 + 2 * row)];
    console.log(`row ${row}: ${words.map((w) => w.toString(16).padStart(4, '0')).join(' ')}`);
  }
}

const [zip, command, ...args] = process.argv.slice(2);
if (!zip || !command) throw new Error('usage: wec-le-mans-study.ts <zip> speed|rows [arguments]');
const { main, sub } = await programs(zip);
const n = (i: number, fallback: number) => (args[i] === undefined ? fallback : Number(args[i]));
if (command === 'speed') speed(main, n(0, 255), n(1, 1));
else if (command === 'rows') rows(sub, n(0, 0x2000), n(1, 0), n(2, 0));
else throw new Error(`unknown command ${command}`);
