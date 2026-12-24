import type { RollingSettings, UnifiedSettings } from './audio-settings.js';
import { TireUnifiedSynthesis } from './tire-unified-model.js';
import { UNIFIED_SYNTHESIS } from './tire-unified-acoustics.js';
import { TIRE_SOUND_INPUT_KEYS, TIRE_CONTROL_RANGES, type TireSoundObservation } from './tire-sound-transport.js';
import type { SurfaceSound } from './surface-sounds.js';
import { ProcessingMeter } from './processing-meter.js';
import { WorkletRest } from './worklet-rest.js';
declare const sampleRate: number;
declare const AudioWorkletProcessor: { new (): { readonly port: MessagePort } };
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

/** What the voice installs: admitted settings and surfaces, and the time its inputs follow over. */
export interface TireConfiguration {
  readonly unified: UnifiedSettings;
  readonly rolling: RollingSettings;
  readonly surfaces: readonly SurfaceSound[];
  readonly observationSeconds: number;
}

class TireProcessor extends AudioWorkletProcessor {
  /** The kernels of the last configuration; null before the first and once stopped. */
  private pair: { readonly front: TireUnifiedSynthesis; readonly rear: TireUnifiedSynthesis } | null = null;
  private running = true;
  private surfaceCount = 0;
  private readonly frontObservation = Object.fromEntries(TIRE_SOUND_INPUT_KEYS.map((key) => [key, 0])) as {
    -readonly [K in keyof TireSoundObservation]: number;
  };
  private readonly rearObservation = { ...this.frontObservation };
  private readonly meter = new ProcessingMeter(this.port, sampleRate);
  private readonly rest = new WorkletRest();
  static get parameterDescriptors() {
    return ['front', 'rear'].flatMap((axle) =>
      Object.entries(TIRE_CONTROL_RANGES).map(([key, range]) => ({
        name: `${axle}_${key}`,
        ...range,
        automationRate: 'k-rate',
      })),
    );
  }
  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      if (this.meter.receive(data) || this.rest.receive(data)) return;
      if (data === 'stop') {
        this.running = false;
        this.pair = null;
      } else this.configure(data);
    };
  }
  /** The voice sends an admitted configuration once it is silent, used as given; the kernels start from silence. */
  private configure(configuration: TireConfiguration): void {
    const { unified, rolling, surfaces, observationSeconds } = configuration;
    const kernel = (seed: number) =>
      new TireUnifiedSynthesis(sampleRate, surfaces, seed, unified, rolling, observationSeconds);
    this.pair = { front: kernel(UNIFIED_SYNTHESIS.frontSeed), rear: kernel(UNIFIED_SYNTHESIS.rearSeed) };
    this.surfaceCount = surfaces.length;
  }
  // The voice validated these values once; the descriptors' ranges let Web Audio clamp automation.
  private read(p: Record<string, Float32Array>, axle: string, key: keyof typeof TIRE_CONTROL_RANGES): number {
    return p[`${axle}_${key}`]![0]!;
  }
  private updateObserved(
    p: Record<string, Float32Array>,
    axle: string,
    observation: typeof this.frontObservation,
    kernel: TireUnifiedSynthesis,
  ): void {
    for (const key of TIRE_SOUND_INPUT_KEYS) observation[key] = this.read(p, axle, `tire_${key}`);
    // Numerical stability only: float transport must still name a surface record.
    const surface = Math.round(this.read(p, axle, 'tire_surfaceIndex'));
    if (surface >= 0 && surface < this.surfaceCount) kernel.update(observation, surface);
    else {
      for (const key of TIRE_SOUND_INPUT_KEYS) observation[key] = 0;
      kernel.update(observation, 0); // Release only this axle; preserve finite tails and later recovery.
    }
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][], p: Record<string, Float32Array>): boolean {
    if (!this.running) return false;
    const output = outputs[0]?.[0],
      pair = this.pair;
    if (!output) return true;
    if (!pair) {
      output.fill(0);
      return true;
    }
    const started = this.meter.begin();
    if (this.rest.resting) {
      output.fill(0);
      this.meter.end(started, output.length);
      return true;
    }
    this.updateObserved(p, 'front', this.frontObservation, pair.front);
    this.updateObserved(p, 'rear', this.rearObservation, pair.rear);
    for (let i = 0; i < output.length; i++) {
      pair.front.sample();
      pair.rear.sample();
      output[i] =
        pair.front.rollingOutput + pair.front.frictionOutput + (pair.rear.rollingOutput + pair.rear.frictionOutput);
    }
    this.meter.end(started, output.length);
    return true;
  }
}
registerProcessor('vehicle-tires', TireProcessor);
