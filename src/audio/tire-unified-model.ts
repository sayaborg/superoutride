import type { RollingSettings, UnifiedSettings } from './audio-settings.js';
import { FrictionSynthesis } from './friction-synthesis.js';
import { TireRollingSynthesis } from './tire-rolling-model.js';
import type { SurfaceSound } from './surface-sounds.js';
import type { TireSoundObservation } from './tire-sound-transport.js';

/** R plus ONE stochastic friction system Q, from rubbing through self-excited squeal. */
export class TireUnifiedSynthesis {
  private readonly rolling: TireRollingSynthesis;
  private readonly friction: FrictionSynthesis;
  rollingOutput = 0;
  frictionOutput = 0;

  constructor(
    rate: number,
    private readonly surfaces: readonly SurfaceSound[],
    seed: number,
    settings: UnifiedSettings,
    rolling: RollingSettings,
    observationSeconds: number,
  ) {
    this.friction = new FrictionSynthesis(rate, settings, observationSeconds, seed);
    this.rolling = new TireRollingSynthesis(rate, surfaces, seed, rolling);
  }

  /** The tire's slip, friction power and load on its surface excite Q; an unsupported tire releases it. */
  update(value: TireSoundObservation, surfaceIndex: number): void {
    this.rolling.update(value, surfaceIndex);
    const slip = Math.hypot(value.wheelSpeed - value.longitudinalVelocity, value.lateralVelocity);
    const power = value.longitudinalPower + value.lateralPower;
    this.friction.update(slip, power, value.load, this.surfaces[surfaceIndex]!.friction);
  }

  sample(): number {
    this.frictionOutput = this.friction.sample();
    this.rollingOutput = this.rolling.sample();
    return this.rollingOutput + this.frictionOutput;
  }
}
