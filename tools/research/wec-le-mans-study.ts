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
 *   node --import tsx tools/research/wec-le-mans-study.ts <zip> colors [start 0-3] [positions a tick]
 *     a race from the grid at a steady speed (top speed's 225 positions a tick unless given): each tick the line and checkpoint step (M 0x27A4) and
 *     the time-of-day step (M 0x443C), the start's phase by M 0x43D4; at each crossing the lap word ($408), the table's
 *     step (M 0x44D4) and the phases it fades from and to, and the sky's cloud bit ($494).
 *   node --import tsx tools/research/wec-le-mans-study.ts <zip> objects [depth]
 *     each type word of the roadside list (M 0xB010) put alone in an object slot on a level straight and run through
 *     the object step (M 0x8058): the slots it fills (its pieces), each one's picture (M 0x30000's table), lateral,
 *     height and sprite words; and the player's car (type 2) at its own depth.
 *   node --import tsx tools/research/wec-le-mans-study.ts <zip> background [cloud 0|1]
 *     the background's step (M 0x4906) over two laps at top speed, its target read from the road position: the pixels
 *     each lap turns the near layer and the far layer's top and bottom bands.
 *
 * The main program's traps have no system here: a run that stops at one is run again from the same state with that one
 * instruction made a nop, or for #6, its random number, `moveq #0,d0`. #3, #5 and #9 drive the display and the sound;
 * #7 (M 0x8142) brings an object nearer by the tick's advance ($28), 0 in these runs.
 */
import { readFile } from 'node:fs/promises';
import { Cpu68000, type Region } from '../road-data/cpu/cpu-68000.js';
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

const region = (start: number, length: number): Region => ({ start, bytes: new Uint8Array(length) });

/** A main program CPU on a copy of `main`, its work RAM and the regions its steps touch. */
function mainCpu(main: Uint8Array) {
  const program = main.slice();
  const ram = new Uint8Array(0x4000);
  const regions = [
    region(0x124000, 0x4000), // shared RAM
    region(0x60000, 8), // the blend chip
    region(0x80000, 0x100), // the blitter's registers
    region(0x100000, 0x10000), // page and text RAM
    region(0x110000, 0x2000), // palette
    region(0x130000, 0x1000), // sprite RAM
    region(0x140000, 0x100), // inputs and outputs
  ];
  const cpu = new Cpu68000(program, ram, 0x40000, regions);
  /** Runs the routine at `address`; at a service trap, again from the same state with that trap a nop. */
  const run = (address: number) => {
    for (;;) {
      const saved = [ram.slice(), ...regions.map((r) => r.bytes.slice())];
      cpu.call(address, { a6: 0x40000, stack: 0x43f00 });
      const at = cpu.programCounter - 2;
      if (cpu.programCounter === 0xfffffe || program[at] !== 0x4e) return;
      const trap = program[at + 1]! & 0x0f;
      [program[at], program[at + 1]] = trap === 6 ? [0x70, 0x00] : [0x4e, 0x71];
      ram.set(saved[0]!);
      regions.forEach((r, i) => r.bytes.set(saved[i + 1]!));
    }
  };
  return { cpu, run, shared: regions[0]!, program };
}

const LAP = 0x9f7ed;
const TOP_ADVANCE = 225;

/**
 * A race from the grid at `advance` positions a tick, the time-of-day step at each line and checkpoint crossed: a crossing
 * while the last one's fade still runs ($49E bit 0 set) starts none.
 */
function colors(main: Uint8Array, start: number, advance: number) {
  const { cpu, run } = mainCpu(main);
  cpu.ramWrite(0x226, 2, start);
  run(0x43d4);
  cpu.ramWrite(0x46, 4, 0x997ed); // the grid (M 0x80E2)
  const step = () => cpu.ramRead(0x872, 4) >> 10;
  const phase = () => `${cpu.ramRead(0x878, 2)}→${cpu.ramRead(0x87a, 2)}`;
  console.log(`start ${start} at ${advance} positions a tick: phase ${phase()}, step ${step()}`);
  const passed = (from: number, to: number, at: number) => (to < from ? from < at || to >= at : from < at && to >= at);
  let crossings = 0;
  for (let tick = 0; tick < 40000 && cpu.ramRead(0x43a, 1) === 0; tick++) {
    const from = cpu.ramRead(0x46, 4);
    const to = (from + advance) % LAP;
    cpu.ramWrite(0x42, 4, from);
    cpu.ramWrite(0x46, 4, to);
    const fading = (cpu.ramRead(0x49e, 1) & 1) === 1;
    run(0x27a4);
    run(0x443c);
    const kind = passed(from, to, 0x9f6ed)
      ? 'line'
      : passed(from, to, 0x71800)
        ? 'checkpoint 2'
        : passed(from, to, 0x37e00)
          ? 'checkpoint 1'
          : undefined;
    if (!kind) continue;
    crossings++;
    console.log(
      `crossing ${crossings} at tick ${tick}: ${kind}, lap word ${cpu.ramRead(0x408, 2)}, ` +
        (fading ? `none started (the last fade runs), step ${step()}` : `step ${step()} fades ${phase()}`) +
        `, cloud bit ${cpu.ramRead(0x494, 2) & 1}`,
    );
  }
  console.log(`goal after ${crossings} crossings, lap word ${cpu.ramRead(0x408, 2)}, phase ${phase()}`);
}

const s16 = (v: number) => (v << 16) >> 16;

/** A picture of M 0x30000's table: its sizes, each half the one before, the largest first. */
function picture(main: Uint8Array, n: number) {
  const word = (a: number) => (main[a]! << 8) | main[a + 1]!;
  const table = (word(0x30000) << 16) | word(0x30002);
  const at = table + word(table + 2 * n);
  const sizes = Array.from({ length: word(at) + 1 }, (_, k) => `${word(at + 4 + 8 * k)}x${word(at + 6 + 8 * k)}`);
  return `picture ${n.toString(16)} (width ${word(at + 2)}; ${sizes.join(' ')})`;
}

/** Each roadside type word alone in a slot on a level straight, through the object step. */
function objects(main: Uint8Array, depth: number) {
  const word = (a: number) => (main[a]! << 8) | main[a + 1]!;
  // The roadside list: an offset an 8192-position block from 0xB010, records of position, lateral and type.
  const types = new Map<number, number>();
  for (let block = 0; block * 0x2000 < LAP; block++)
    for (let a = 0xb008 + word(0xb010 + 2 * block); !(word(a) & 0x8000); a += 6)
      if (!types.has(word(a + 4))) types.set(word(a + 4), s16(word(a + 2)));
  const each = (type: number, lateral: number, z: number, height: number) => {
    const { cpu, run } = mainCpu(main);
    // A level straight: each depth step's road centre, its rows above the screen's bottom and its clip (M 0x820A).
    for (let k = -2; k < 114; k++) {
      cpu.ramWrite(0x24e2 + 0x120 + 2 * k, 2, 0xe48);
      cpu.ramWrite(0x25e2 + 0x120 + 2 * k, 2, Math.max(0, 112 - k));
      cpu.ramWrite(0x8e2 + 0x120 + 2 * k, 2, Math.max(0, 112 - k));
    }
    const slot = 0x2840;
    cpu.ramWrite(slot, 1, type & 0xff);
    cpu.ramWrite(slot + 1, 1, type >> 8);
    cpu.ramWrite(slot + 2, 2, lateral & 0xffff);
    cpu.ramWrite(slot + 4, 2, height & 0xffff);
    cpu.ramWrite(slot + 6, 2, z);
    run(0x8058);
    const lines: string[] = [];
    for (let i = 0; i < 63; i++) {
      const s = 0x2800 + 0x40 * i;
      if (!cpu.ramRead(s, 1)) continue;
      const sprite = [0, 2, 4, 6, 8, 10].map((o) => cpu.ramRead(0x3800 + 0x10 * i + o, 2));
      const shown = sprite[1]
        ? `rows ${sprite[1] & 0xff}-${sprite[1] >> 8}, x ${sprite[2]! & 0x1ff}, ${(sprite[3]! & 0xff) * 8} wide, shrink ${sprite[5]! >> 8} down, ${sprite[5]! & 0xff} across`
        : 'not drawn';
      lines.push(
        `  ${picture(main, cpu.ramRead(s + 8, 2))} lateral ${s16(cpu.ramRead(s + 2, 2))} height ${s16(cpu.ramRead(s + 4, 2))}: ${shown}`,
      );
    }
    return lines;
  };
  for (const [type, lateral] of types)
    console.log(`type ${type.toString(16)}\n${each(type, lateral, depth, 0).join('\n')}`);
  // The player's car: its depth and height (M 0x9122), drawn at its full size.
  console.log(`player's car\n${each(2, 0, 0x60, -24).join('\n')}`);
}

/** The background's step over two laps at top speed. */
function background(main: Uint8Array, cloud: number) {
  const { cpu, run, shared } = mainCpu(main);
  cpu.ramWrite(0x494, 2, 0x80 | cloud);
  const position = (p: number) => new DataView(shared.bytes.buffer).setUint32(0x12788a - 0x124000, p);
  position(0);
  run(0x4842);
  const layers = { near: 0x52, farTop: 0x96, farBottom: 0x96 + 18 };
  const read = () => Object.values(layers).map((a) => s16(cpu.ramRead(a, 2)));
  let last = read();
  const turned = [0, 0, 0];
  for (let p = 0, lap = 0; lap < 2;) {
    const next = (p + TOP_ADVANCE) % LAP;
    position(next);
    run(0x4906);
    const now = read();
    now.forEach((v, i) => (turned[i]! += s16(v - last[i]!)));
    last = now;
    if (next < p)
      console.log(`lap ${++lap}: near ${turned[0]} px, far top ${turned[1]} px, far bottom ${turned[2]} px`);
    p = next;
  }
}

const [zip, command, ...args] = process.argv.slice(2);
if (!zip || !command)
  throw new Error('usage: wec-le-mans-study.ts <zip> speed|rows|colors|objects|background [arguments]');
const { main, sub } = await programs(zip);
const n = (i: number, fallback: number) => (args[i] === undefined ? fallback : Number(args[i]));
if (command === 'speed') speed(main, n(0, 255), n(1, 1));
else if (command === 'rows') rows(sub, n(0, 0x2000), n(1, 0), n(2, 0));
else if (command === 'colors') colors(main, n(0, 0), n(1, TOP_ADVANCE));
else if (command === 'objects') objects(main, n(0, 0x400));
else if (command === 'background') background(main, n(0, 0));
else throw new Error(`unknown command ${command}`);
