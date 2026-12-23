import type { VehicleEngineSound } from './vehicle-engine-sound.js';

/**
 * The exhaust kernel's gas: burned gas everywhere within, a perfect gas. Assumptions, none chosen by listening; the
 * speed of the tubes' waves makes a centimetre of tube a sample at 48 kHz, and stands for gas at about 330 C.
 */
const GAS = Object.freeze({
  /** The ratio of specific heats. */
  gamma: 4 / 3,
  /** J/(kg K). */
  gasConstant: 287,
  prandtl: 0.71,
  /** The outside's pressure, Pa. */
  pressure: 101325,
  /** The speed of the tubes' waves, m/s. */
  waveSpeed: 480,
  /** The charge a cylinder draws, and lets out unburned. */
  intakeKelvin: 293.15,
  /** The cylinder's gas as its exhaust valve opens; petrol engines typically 1000 to 1300 K. */
  burnedKelvin: 1100,
});
/** The temperature of the gas in the tubes, from the speed of their waves. */
const TUBE_KELVIN = GAS.waveSpeed ** 2 / (GAS.gamma * GAS.gasConstant);
/** The outside, into which the mouths breathe: still air at the charge's temperature. */
const AIR = Object.freeze({
  /** The speed of sound, m/s. */
  waveSpeed: Math.sqrt(1.4 * GAS.gasConstant * GAS.intakeKelvin),
  /** The density, over the tubes' gas's. */
  density: TUBE_KELVIN / GAS.intakeKelvin,
});
/** The flow of a throat at the speed of sound, over its still gas's density times its speed of sound. */
const CHOKED = (2 / (GAS.gamma + 1)) ** ((GAS.gamma + 1) / (2 * (GAS.gamma - 1)));

/** The engine, as far as its exhaust hears it: assumptions too. */
const ENGINE = Object.freeze({
  /** A valve's flow coefficient; measured exhaust valves 0.6 to 0.7 at working lift. */
  discharge: 0.65,
  /** The share of a full charge a cylinder draws with the throttle shut. */
  closedCharge: 0.3,
});

/** The two values chosen by listening (K, 2026-11-20 and 11-23). */
const LISTENED = Object.freeze({
  /** How far a charge varies from one to the next, of a full charge. */
  chargeVariation: 0.03,
  /** How long an afterfire burns, s. */
  afterfireSeconds: 0.0015,
});

/**
 * A tube's wall (Kirchhoff): the boundary layer of a still gas takes kappa sqrt(f) nepers of a wave passing a tube,
 * kappa = WALL length / radius, with the gas's viscosity Sutherland's at the tubes' temperature.
 */
const WALL = (() => {
  const viscosity = (1.716e-5 * (TUBE_KELVIN / 273) ** 1.5 * (273 + 111)) / (TUBE_KELVIN + 111);
  const density = GAS.pressure / (GAS.gasConstant * TUBE_KELVIN);
  return (Math.sqrt((Math.PI * viscosity) / density) / GAS.waveSpeed) * (1 + (GAS.gamma - 1) / Math.sqrt(GAS.prandtl));
})();
/**
 * The root of the frequency is followed by a stair of first-order shelves, their corners `ratio` apart: the shelf at
 * corner f is kappa sqrt(f) sqrt(2) ln(ratio) / pi nepers deep, and the lowest also carries the shelves below it.
 * The kernel's rate is above twice the highest corner.
 */
const SHELVES = Object.freeze({ cornersHz: Object.freeze([20, 160, 1280, 10240]), ratio: 8 });
/** The slowest rate the kernel runs at: above twice its highest shelf's corner. */
const SLOWEST_RATE = 2 * SHELVES.cornersHz[SHELVES.cornersHz.length - 1]!;
/**
 * A tube's flow rubs on its wall (Darcy): FRICTION (length / diameter) m |m| / 2 of pressure along the tube. The
 * friction factor of a commercial steel pipe in turbulent flow at the exhaust's Reynolds numbers: an assumption.
 */
const FRICTION = 0.02;

/**
 * The size of the flow m through what takes K m^2 / 2 of pressure, driven by `drive`, the stopped pressure across it,
 * when its two sides give way by `give` to a flow of one: give m + K m^2 / 2 = drive. A tube gives way by 1.
 */
const through = (drive: number, K: number, give: number): number =>
  (2 * drive) / (give + Math.sqrt(give * give + 2 * K * drive));

/** A shelf's corner at `rate`, as the tangent its filter is written in. */
const corner = (hz: number, rate: number): number => Math.tan((Math.PI * hz) / rate);
/** Each shelf's `[b0, b1]` for one pass of a tube: y = b0 x + s, then s = b1 x - a1 y, with `shelfPoles`' a1. */
function shelves(length: number, diameter: number, rate: number): number[] {
  const kappa = (WALL * length) / (diameter / 2);
  const { cornersHz, ratio } = SHELVES;
  return cornersHz.flatMap((hz, k) => {
    const depth =
      kappa *
      Math.sqrt(hz) *
      ((Math.SQRT2 * Math.log(ratio)) / Math.PI) *
      (k === 0 ? Math.sqrt(ratio) / (Math.sqrt(ratio) - 1) : 1);
    // The shelf falls from 1 to `floor` = exp(-depth): its pole at the corner, its zero the depth above it, written by
    // `floor` so that it stays finite however deep, a shelf too deep for a number passing nothing.
    const pole = corner(hz, rate),
      floor = Math.exp(-depth);
    return [(floor + pole) / (1 + pole), (pole - floor) / (1 + pole)];
  });
}
const shelfPoles = (rate: number): number[] =>
  SHELVES.cornersHz.map((hz) => (corner(hz, rate) - 1) / (corner(hz, rate) + 1));

/**
 * The exhaust kernel (K, 2026-11-23): one gas, in tubes of one width that have only a length, between valves,
 * junctions and mouths: an engine sound's exhaust as it is written (`ExhaustDefinition`), cylinder i's tube tube i.
 * A sound fades in four ways: in a wall's boundary layer, in a flow's friction on its wall, in a valve's jet, and out
 * of a mouth.
 *
 * Pressures are over the tubes' rho c^2 and flows are Mach numbers. A tube carries two waves; its pressure is their
 * sum and its flow their difference.
 *
 *   A tube delays its two waves by its length, and its wall takes of them what a still gas's boundary layer does:
 *     a loss that grows as the root of the frequency (`WALL`).
 *   A junction is one pressure where its n tubes meet, and keeps no gas: p = (2 / n) sum(arriving), and each tube's
 *     wave leaves as p - arriving.
 *   A mouth is a sphere of the bore's area breathing into the outside's air (`AIR`): its flow's changes raise its
 *     pressure by the air's density over the gas's, and it fades at twice the air's c / radius
 *     (p' + (2 c / a) p = density m'); a flow drawn in loses its head, density m^2 / 2. Far away is heard the sphere's
 *     pressure, times its diameter: all that leaves the tubes and does not return.
 *   A valve is a throat, a of the bore, between its tube and a cylinder: a still space that holds its gas at
 *     (gas / volume)^gamma while its piston moves its volume. The gas speeds up into the throat without thinning, and
 *     its jet's head is lost beyond it, but not its heat: what leaves the cylinder is as hot outside as within it, and
 *     the cylinder's pressure times its volume falls by gamma times the volume let out (enthalpy). With d the tube's
 *     stopped pressure above the cylinder's and m the flow from the tube into the cylinder,
 *       g m + K m^2 / 2 = |d|,  K = 1 / a^2 - 1 into the cylinder, (1 + (1 / a - 1)^2) let out / within out of it,
 *     the gas's densities let out and within, with g the tube's giving way, 1, and the cylinder's, its pressure's move
 *     to a flow of one in a sample; and no faster than sound in the throat (`CHOKED`). Shut, the valve is its tube's
 *     closed end.
 *   A tube's flow rubs on its wall, FRICTION (length / diameter) m |m| / 2 of pressure, all of it taken at the tube's
 *     middle: the valve's law again, between the tube's two halves, each giving way by 1,
 *       2 m + K m^2 / 2 = |d|,  K = FRICTION length / diameter,  d twice the down wave less the up wave there.
 *     It keeps the gas: the waves go on from the middle as up + m and down - m.
 *   An afterfire is a charge that left its cylinder unburned: its heat swells the gas at its valve as the valve shuts.
 *
 * A cylinder's charge is the engine's swept volume of the outside's air, as far as the throttle opens (`ENGINE`), at the
 * burned gas's temperature when its valve opens; the valve opens over the middle of the exhaust stroke. Two values
 * were chosen by listening (`LISTENED`): how far a charge varies, and how long an afterfire burns.
 *
 * A sample is a step of time: a length is its whole number of samples, and a valve's flow is solved once a step.
 * Nothing allocates while rendering. The kernel refuses a rate not above twice its highest shelf's corner (`SHELVES`).
 */
export class Exhaust {
  private readonly sound: VehicleEngineSound;
  // Each tube's two waves, down and then up: tube t's are lines t and tubes + t. A line's cells are a ring.
  private readonly cells: Float64Array;
  private readonly first: Int32Array;
  private readonly end: Int32Array;
  private readonly cell: Int32Array;
  private readonly arriving: Float64Array;
  private readonly leaving: Float64Array;
  // The wall's loss: its shelves' poles, the same for every line, and each line's shelves and their states.
  private readonly poles: Float64Array;
  private readonly shelves: Float64Array;
  private readonly states: Float64Array;
  // Friction: the tubes long enough to have a middle, each one's K, and the cell of each of its two lines that is at
  // its middle now.
  private readonly rubbed: Int32Array;
  private readonly friction: Float64Array;
  private readonly middle: Int32Array;
  // Junctions' lines, junction by junction: junction j's are portStart[j] .. portStart[j + 1] - 1.
  private readonly portStart: Int32Array;
  private readonly portLine: Int32Array;
  private readonly pressure: Float64Array;
  // Mouths: what each keeps of its sphere's pressure and flow from the sample before, and how much of a pressure fades
  // in a sample.
  private readonly kept: Float64Array;
  private readonly mouth: number;
  // Cylinders: the gas each holds (its volume at the outside's pressure) and that gas's density there over the tubes'.
  private readonly gas: Float64Array;
  private readonly density: Float64Array;
  /** How far, in cycles, the crank has turned since each cylinder's valve opened. */
  private readonly since: Float64Array;
  private readonly clearance: number;
  /** The crank's angle at the middle of a valve's opening, and its turn over a cycle. */
  private readonly centre: number;
  private readonly turn: number;
  /** A valve's throat at full lift, of the bore. */
  private readonly throatMost: number;
  /** The volume a flow of Mach 1 carries along a tube in a sample. */
  private readonly perSample: number;
  // Afterfires: the swelling a cylinder's unburned charge will make, the swelling burning at its valve, and how long.
  private readonly unburned: Float64Array;
  private readonly burning: Float64Array;
  private readonly burnt: Float64Array;
  private readonly burnSamples: number;
  /** The afterfires asked for and not yet burning: each takes the next charge in turn. */
  private afterfires = 0;
  private readonly smoothing: number;
  private readonly cycleSamples: number;
  private phase = 0;
  private rpm = 1000;
  private opening = 0;
  private chargeSeed = 123456789;

  constructor(sound: VehicleEngineSound, rate: number, observationSeconds: number) {
    if (!(rate > SLOWEST_RATE))
      throw new RangeError(`The exhaust kernel runs above ${SLOWEST_RATE} Hz, twice its wall's highest corner`);
    this.sound = sound;
    const { tubes, diameter } = sound.exhaust;
    // Junctions are numbered from 0 with none missing.
    const junctions = tubes.reduce((count, { from, to }) => Math.max(count, (from ?? -1) + 1, (to ?? -1) + 1), 0);
    const lines = 2 * tubes.length;
    this.first = new Int32Array(lines);
    this.end = new Int32Array(lines);
    let cells = 0;
    for (let l = 0; l < lines; l++) {
      this.first[l] = cells;
      cells += Math.max(1, Math.round((tubes[l % tubes.length]!.length * rate) / GAS.waveSpeed));
      this.end[l] = cells;
    }
    this.cells = new Float64Array(cells);
    this.cell = this.first.slice();
    this.arriving = new Float64Array(lines);
    this.leaving = new Float64Array(lines);
    this.poles = Float64Array.from(shelfPoles(rate));
    this.shelves = Float64Array.from(tubes.concat(tubes).flatMap(({ length }) => shelves(length, diameter, rate)));
    this.states = new Float64Array(4 * lines);
    // A wave is at its tube's middle half the tube's cells after it left, the down wave the lesser half.
    this.rubbed = Int32Array.from(tubes.flatMap((_, t) => (this.end[t]! - this.first[t]! < 2 ? [] : [t])));
    this.friction = Float64Array.from(tubes, ({ length }) => (FRICTION * length) / diameter);
    this.middle = Int32Array.from({ length: lines }, (_, l) => {
      const size = this.end[l]! - this.first[l]!;
      return this.first[l]! + (l < tubes.length ? size - Math.floor(size / 2) : Math.floor(size / 2));
    });
    // A tube's wave arrives at its `to` on its down line and at its `from` on its up line.
    const ports = tubes
      .flatMap(({ from, to }, t) => [
        { junction: to, line: t },
        { junction: from, line: tubes.length + t },
      ])
      .filter((port): port is { junction: number; line: number } => port.junction !== null)
      .sort((a, b) => a.junction - b.junction);
    this.portStart = new Int32Array(junctions + 1);
    for (const { junction } of ports) this.portStart[junction + 1]!++;
    for (let j = 0; j < junctions; j++) this.portStart[j + 1]! += this.portStart[j]!;
    this.portLine = Int32Array.from(ports, ({ line }) => line);
    this.pressure = new Float64Array(junctions);
    this.kept = new Float64Array(tubes.length);
    // Half of 2 c / radius over a sample, as the bilinear rule takes it: exact in what it returns and radiates together.
    this.mouth = (2 * AIR.waveSpeed) / (diameter * rate);
    this.clearance = sound.sweptVolume / (sound.compressionRatio - 1);
    this.centre = sound.cycleRevolutions === 2 ? 1.5 * Math.PI : Math.PI;
    this.turn = sound.cycleRevolutions * 2 * Math.PI;
    this.throatMost = ENGINE.discharge * (sound.exhaust.valve.diameter / diameter) ** 2;
    this.perSample = (Math.PI * GAS.waveSpeed * diameter * diameter) / (4 * rate);
    // As it begins, every cylinder holds the outside's air.
    this.gas = Float64Array.from(sound.firingPhases, (opens) => this.volume((1 - opens) % 1));
    this.density = Float64Array.from(sound.firingPhases, () => TUBE_KELVIN / GAS.intakeKelvin);
    this.since = new Float64Array(sound.firingPhases.length);
    this.unburned = new Float64Array(sound.firingPhases.length);
    this.burning = new Float64Array(sound.firingPhases.length);
    this.burnt = new Float64Array(sound.firingPhases.length);
    this.burnSamples = LISTENED.afterfireSeconds * rate;
    this.smoothing = 1 - Math.exp(-1 / (observationSeconds * rate));
    this.cycleSamples = 60 * sound.cycleRevolutions * rate;
  }

  /** A cylinder's volume `since` its valve opened, in cycles. */
  private volume(since: number): number {
    return (
      this.clearance +
      (this.sound.sweptVolume * (1 - Math.cos(this.centre + (since - this.sound.exhaust.valve.open / 2) * this.turn))) /
        2
    );
  }

  /**
   * One more charge leaves its cylinder unburned and burns in the pipe: the next not yet taken by an earlier afterfire,
   * consumed even when the fuel is cut. When is the game's to say.
   */
  afterfire(): void {
    this.afterfires++;
  }

  /**
   * Renders `count` samples from `offset`: `rpm` and `opening` are each sample's targets; `burns` false cuts the fuel.
   * A sample is three steps, each reading only what the one before decided: its inputs (`follow`), its events
   * (`fire`) and its sound (the waves through valves, junctions, mouths, friction and wall).
   */
  render(
    out: Float64Array,
    offset: number,
    count: number,
    rpm: ArrayLike<number>,
    opening: ArrayLike<number>,
    burns: boolean,
  ): void {
    const { cells, cell, arriving } = this;
    const { diameter } = this.sound.exhaust;
    const lines = 2 * this.sound.exhaust.tubes.length;
    for (let k = 0; k < count; k++) {
      const previous = this.phase;
      this.follow(rpm[k]!, opening[k]!);
      this.fire(previous, burns);
      // A line's cell holds the wave that left its length ago.
      for (let l = 0; l < lines; l++) arriving[l] = cells[cell[l]!]!;
      this.meet();
      this.breathe();
      const heard = this.leave();
      this.rub();
      this.pass();
      out[offset + k] = diameter * heard;
    }
  }

  /** The sample's inputs: the engine's speed and the throttle follow their targets, and the crank turns. */
  private follow(rpm: number, opening: number): void {
    this.rpm += this.smoothing * (rpm - this.rpm);
    this.opening += this.smoothing * (opening - this.opening);
    this.phase = (this.phase + this.rpm / this.cycleSamples) % 1;
  }

  /**
   * The sample's events, from the crank's turn since `previous`: a valve that opened takes a new charge, and a valve
   * shut lights the charge it let out unburned.
   */
  private fire(previous: number, burns: boolean): void {
    const { sound, phase, since, unburned } = this;
    const { open } = sound.exhaust.valve;
    for (let i = 0; i < since.length; i++) {
      const opens = sound.firingPhases[i]!;
      const turned = phase - opens + 1;
      since[i] = turned >= 1 ? turned - 1 : turned;
      if (phase >= previous ? opens > previous && opens <= phase : opens > previous || opens <= phase)
        this.charge(i, burns);
      if (since[i]! >= open && unburned[i]! > 0) {
        this.burning[i] = unburned[i]!;
        this.burnt[i] = 0;
        unburned[i] = 0;
      }
    }
  }

  /** Cylinder i's new charge, as its valve opens: burned, unburned to afterfire, or the outside's air with the fuel cut. */
  private charge(i: number, burns: boolean): void {
    const { sound } = this;
    const volume = this.volume(this.since[i]!);
    this.chargeSeed ^= this.chargeSeed << 13;
    this.chargeSeed ^= this.chargeSeed >>> 17;
    this.chargeSeed ^= this.chargeSeed << 5;
    const charge =
      ENGINE.closedCharge +
      (1 - ENGINE.closedCharge) * this.opening +
      LISTENED.chargeVariation * (this.chargeSeed / 2147483648);
    const inPipe = burns && this.afterfires > 0;
    this.afterfires = Math.max(0, this.afterfires - 1);
    // The heat it did not get in the cylinder, as the swelling it makes at the outside's pressure.
    if (inPipe)
      this.unburned[i] =
        (charge *
          sound.sweptVolume *
          (GAS.burnedKelvin - GAS.intakeKelvin) *
          (volume / this.clearance) ** (GAS.gamma - 1)) /
        (GAS.gamma * GAS.intakeKelvin);
    const kelvin = burns && !inPipe ? GAS.burnedKelvin : GAS.intakeKelvin;
    const opened = (charge * (kelvin / GAS.intakeKelvin) * sound.sweptVolume) / volume;
    this.gas[i] = volume * opened ** (1 / GAS.gamma);
    this.density[i] = (TUBE_KELVIN / kelvin) * opened ** ((GAS.gamma - 1) / GAS.gamma);
  }

  /** Junctions: each one's pressure, from the waves arriving at it. */
  private meet(): void {
    const { pressure, portStart, portLine, arriving } = this;
    for (let j = 0; j < pressure.length; j++) {
      let sum = 0;
      for (let port = portStart[j]!; port < portStart[j + 1]!; port++) sum += arriving[portLine[port]!]!;
      pressure[j] = (2 * sum) / (portStart[j + 1]! - portStart[j]!);
    }
  }

  /** Valves: each cylinder's tube's wave leaving its valve, less the flow into the valve and the afterfire's. */
  private breathe(): void {
    const { sound, since, arriving, leaving, gas, density, burning, burnt, throatMost, perSample, burnSamples } = this;
    const { valve, tubes } = sound.exhaust;
    for (let i = 0; i < since.length; i++) {
      const back = arriving[tubes.length + i]!;
      // The flow from the tube's end into the valve.
      let flow = 0;
      if (since[i]! < valve.open) {
        const volume = this.volume(since[i]!);
        const position = since[i]! / valve.open;
        const lift = 4 * position * (1 - position);
        const throat = Math.min(1, throatMost * lift * lift);
        if (throat > 0) {
          const fill = gas[i]! / volume,
            root = Math.cbrt(fill);
          const full = fill * root;
          const d = 2 * back - (full - 1) / GAS.gamma;
          const size = Math.abs(d);
          // The cylinder's gas once let out, its heat kept, `full` times thinner than within.
          const letOut = density[i]! / root;
          const K = d > 0 ? 1 / (throat * throat) - 1 : ((1 + (1 / throat - 1) ** 2) * letOut) / full;
          const g = 1 + perSample / volume;
          const most = d > 0 ? CHOKED * throat : (CHOKED * throat * full) / Math.sqrt(letOut);
          const m = size === 0 ? 0 : Math.min(through(size, K, g), most);
          flow = d > 0 ? m : -m;
          // Its pressure moves by gamma times the flow's share of its volume; it lets out no more in a sample than it holds.
          const left = full + (GAS.gamma * perSample * flow) / volume;
          if (left <= 0) flow = (-full * volume) / (GAS.gamma * perSample);
          gas[i] = left > 0 ? volume * left ** (1 / GAS.gamma) : 0;
        }
      }
      if (burning[i]! > 0) {
        flow -=
          (burning[i]! * (1 - Math.cos((2 * Math.PI * (burnt[i]! + 0.5)) / burnSamples))) / (burnSamples * perSample);
        if (++burnt[i]! >= burnSamples) burning[i] = 0;
      }
      leaving[i] = back - flow;
    }
  }

  /** Junctions' tubes take their junction's pressure, and mouths breathe: the sum of their spheres' pressures. */
  private leave(): number {
    const { tubes } = this.sound.exhaust;
    const { pressure, arriving, leaving, kept, mouth } = this;
    const up = tubes.length;
    // The sphere's pressure is give (m + kept), so it gives way to its flow by `give`, the tube by 1.
    const give = AIR.density / (1 + mouth);
    let heard = 0;
    for (let t = 0; t < up; t++) {
      const { from, to } = tubes[t]!;
      if (from !== null) leaving[t] = pressure[from]! - arriving[up + t]!;
      if (to !== null) {
        leaving[up + t] = pressure[to]! - arriving[t]!;
        continue;
      }
      const d = 2 * arriving[t]! - give * kept[t]!;
      const m = d > 0 ? d / (1 + give) : -through(-d, AIR.density, 1 + give);
      const sphere = give * (m + kept[t]!);
      kept[t] = ((1 - mouth) * sphere) / AIR.density - m;
      leaving[up + t] = arriving[t]! - m;
      heard += sphere;
    }
    return heard;
  }

  /** Friction: the two waves passing each tube's middle. */
  private rub(): void {
    const { cells, first, end, rubbed, friction, middle } = this;
    const up = this.sound.exhaust.tubes.length;
    for (let r = 0; r < rubbed.length; r++) {
      const t = rubbed[r]!;
      const down = middle[t]!,
        back = middle[up + t]!;
      const above = cells[down]!,
        below = cells[back]!;
      const d = 2 * (above - below);
      const m = d > 0 ? through(d, friction[t]!, 2) : -through(-d, friction[t]!, 2);
      cells[down] = below + m;
      cells[back] = above - m;
      if (++middle[t]! === end[t]!) middle[t] = first[t]!;
      if (++middle[up + t]! === end[up + t]!) middle[up + t] = first[up + t]!;
    }
  }

  /** Each wave leaving takes its line's cell, less what the wall takes: the four shelves, one after another. */
  private pass(): void {
    const { cells, first, end, cell, leaving, poles, shelves, states } = this;
    const p0 = poles[0]!,
      p1 = poles[1]!,
      p2 = poles[2]!,
      p3 = poles[3]!;
    for (let l = 0; l < leaving.length; l++) {
      const w0 = leaving[l]!,
        q = 4 * l,
        s = 8 * l;
      const w1 = shelves[s]! * w0 + states[q]!;
      states[q] = shelves[s + 1]! * w0 - p0 * w1;
      const w2 = shelves[s + 2]! * w1 + states[q + 1]!;
      states[q + 1] = shelves[s + 3]! * w1 - p1 * w2;
      const w3 = shelves[s + 4]! * w2 + states[q + 2]!;
      states[q + 2] = shelves[s + 5]! * w2 - p2 * w3;
      const w4 = shelves[s + 6]! * w3 + states[q + 3]!;
      states[q + 3] = shelves[s + 7]! * w3 - p3 * w4;
      cells[cell[l]!] = w4;
      if (++cell[l]! === end[l]!) cell[l] = first[l]!;
    }
  }
}
