import { NoiseBand, SmoothRandom, deriveNoiseSeed, NOISE_BAND_DOMAIN } from './noise.js';
import { ROLLING_SYNTHESIS as S } from './tire-rolling-acoustics.js';
import type { RollingSettings } from './audio-settings.js';
import type { SurfaceSound } from './surface-sounds.js';
import type { TireSoundObservation } from './tire-sound-transport.js';

const saturate = (value: number, half: number): number => value / (value + half);
type Material = { -readonly [K in keyof SurfaceSound['rolling']]: number };
const MATERIAL_KEYS: readonly (keyof Material)[] = ['low', 'high', 'textureLengthMeters', 'textureDepth'];

/** Rotation-driven R, shared by composition without constructing or processing friction voices. */
export class TireRollingSynthesis {
  private readonly bands: NoiseBand[];
  private readonly texture: SmoothRandom;
  // The material heard, which follows the one touched; the first touched is heard from its start.
  private readonly material: Material = { low: 0, high: 0, textureLengthMeters: 0, textureDepth: 0 };
  private targetMaterial: Readonly<Material> | null = null;
  private readonly attack: number;
  private readonly release: number;
  private readonly tone: number;
  private readonly dcPole: number;
  private readonly outputFollow: number;
  private readonly orders: readonly number[];
  private previous = 0;
  private highpass = 0;
  private filtered = 0;
  private lowpass = 0;
  private supported = false;
  private wheelSpeed = 0;
  private wheelAngularSpeed = 0;
  private wheelFrequency = 0;
  private targetLevel = 0;
  private level = 0;
  private modulation = 1;
  private clock: number;

  /** `surfaces` are numbered in material catalog order. */
  constructor(
    private readonly rate: number,
    private readonly surfaces: readonly SurfaceSound[],
    seed: number,
    private readonly settings: RollingSettings,
  ) {
    this.orders = [this.settings.lowOrder, this.settings.highOrder];
    this.bands = S.bandStreams.map((stream) => new NoiseBand(rate, deriveNoiseSeed(seed, stream)));
    this.texture = new SmoothRandom(deriveNoiseSeed(seed, S.textureStream));
    this.attack = 1 - Math.exp(-1 / (rate * this.settings.attackSeconds));
    this.release = 1 - Math.exp(-1 / (rate * this.settings.releaseSeconds));
    this.tone = 1 - Math.exp(-1 / (S.controlHz * this.settings.toneSeconds));
    this.dcPole = Math.exp((-2 * Math.PI * this.settings.dcHz) / rate);
    this.outputFollow = 1 - Math.exp((-2 * Math.PI * this.settings.outputHz) / rate);
    this.clock = rate;
  }

  /** Reads a trusted observation; the voice's tireSoundParameters validates and bounds it once. */
  update(value: TireSoundObservation, surfaceIndex: number): void {
    this.supported = value.load > 0;
    if (!this.supported) {
      this.releaseContact();
      return;
    }
    const touched = this.surfaces[surfaceIndex]!.rolling;
    if (!this.targetMaterial) Object.assign(this.material, touched);
    this.targetMaterial = touched;
    // Copy the controls: callers reuse their completed observation objects.
    this.wheelSpeed = value.wheelSpeed;
    this.wheelAngularSpeed = value.wheelAngularSpeed;
    this.targetLevel =
      value.wheelAngularSpeed !== 0
        ? Math.sqrt(saturate(value.load, this.settings.loadHalfNewtons)) *
          saturate(Math.abs(value.wheelSpeed), this.settings.speedHalfMps) ** this.settings.speedExponent
        : 0;
  }

  private releaseContact(): void {
    this.supported = false;
    this.level = this.targetLevel = 0;
  }

  private control(): void {
    if (!this.supported || !this.targetMaterial) return;
    const settings = this.settings;
    for (const key of MATERIAL_KEYS) this.material[key] += this.tone * (this.targetMaterial[key] - this.material[key]);
    this.wheelFrequency += this.tone * (Math.abs(this.wheelAngularSpeed) / (2 * Math.PI) - this.wheelFrequency);
    // Speed/length is Hz; the saturation and texture length are authored acoustic choices.
    const textureRate =
      settings.textureMaximumHz *
      saturate(Math.abs(this.wheelSpeed), settings.textureMaximumHz * this.material.textureLengthMeters);
    this.modulation =
      1 +
      Math.max(this.material.textureDepth, settings.textureMinimumDepth) *
        this.texture.step(this.wheelAngularSpeed === 0 ? 0 : textureRate / S.controlHz);
    for (let i = 0; i < this.bands.length; i++) {
      // The band's centre stays inside the noise band's numerical domain at any wheel speed.
      const hz = Math.min(
        NOISE_BAND_DOMAIN.maximumFrequencyRateFraction * this.rate,
        Math.max(settings.minimumHz, this.orders[i]! * this.wheelFrequency),
      );
      // The bandwidth stays inside the noise band's numerical domain for every setting.
      const bandwidth = Math.min(
        NOISE_BAND_DOMAIN.maximumBandwidthHz,
        Math.max(NOISE_BAND_DOMAIN.minimumBandwidthHz, hz * settings.bandwidthRatio),
      );
      this.bands[i]!.configure(hz, bandwidth);
    }
  }

  sample(): number {
    if (this.supported)
      this.level += (this.targetLevel > this.level ? this.attack : this.release) * (this.targetLevel - this.level);
    if (this.clock >= this.rate) {
      this.clock -= this.rate;
      this.control();
    }
    this.clock += S.controlHz;
    let value = 0;
    for (let i = 0; i < this.bands.length; i++)
      value += this.bands[i]!.sample(
        this.level * this.settings.gain * (i === 0 ? this.material.low : this.material.high) * this.modulation,
      );
    const hp = value - this.previous + this.dcPole * this.highpass;
    this.previous = value;
    this.highpass = hp;
    this.filtered += this.outputFollow * (hp - this.filtered);
    this.lowpass += this.outputFollow * (this.filtered - this.lowpass);
    return this.lowpass;
  }
}
