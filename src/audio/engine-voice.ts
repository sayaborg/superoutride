import { clamp } from '../core/math.js';
import { fadeToSilence, follow } from './audio-parameter.js';
import type { ControlSettings } from './audio-settings.js';
import type { ExhaustConfiguration } from './exhaust-processor.js';
import type { VehicleEngineSound } from './vehicle-engine-sound.js';
import type { VehicleAudioObservation } from './vehicle-audio-observation.js';
import type { ProcessingReport } from './processing-meter.js';
import { watchProcessor } from './processor-failure.js';

/**
 * A locked downshift's rev-matching blip, the owner's values (no derivation; chosen by listening): an opening peak and
 * its exponential decay time, combined with the effective opening by `max`. The physical shift is instantaneous.
 */
export const DOWNSHIFT_BLIP = Object.freeze({ opening: 1, decaySeconds: 0.25 });

/**
 * One reusable exhaust worklet, sounding one source at a time: a competitor's engine sound at its gain. Whatever ends a
 * source (`silence()`, another competitor, or a change of its sound, gain or `observationSeconds`) ends it whole: it
 * fades to silence, what was scheduled of it is dropped, and its kernel goes as soon as it is silent. The time it is
 * silent is set once, when it ends; the first update from then on starts whichever source it is given on a new kernel.
 * Settings are admitted ones, used as given, and `gain` is the engine's (`engineGain`).
 */
export function createEngineVoice(context: BaseAudioContext, destination: AudioNode, initialControl: ControlSettings) {
  let control = initialControl;
  const output = context.createGain();
  output.gain.value = 0;
  output.connect(destination);
  const exhaust = new AudioWorkletNode(context, 'vehicle-exhaust', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  exhaust.connect(output);
  const requireProcessor = watchProcessor(exhaust, 'engine sound');
  const parameter = (name: string) => exhaust.parameters.get(name)!;
  // The source sounding, with the last shift and afterfire sequences heard of it, null before its first; and the time
  // the one before it is silent.
  let active: (ExhaustConfiguration & { id: string; shift: number | null; afterfire: number | null }) | null = null;
  let silentAt = 0;
  const end = () => {
    if (!active) return;
    active = null;
    const now = context.currentTime,
      blip = parameter('blip');
    silentAt = fadeToSilence(output.gain, now, control.fadeSeconds);
    exhaust.port.postMessage({ endAt: silentAt });
    blip.cancelScheduledValues(now);
    blip.setValueAtTime(0, now);
  };
  return {
    /** Sound competitor `id`'s engine as observed; false while the source before it still fades. */
    update(
      id: string,
      state: VehicleAudioObservation,
      sound: VehicleEngineSound,
      gain: number,
      distanceGain = 1,
    ): boolean {
      requireProcessor();
      const now = context.currentTime,
        { observationSeconds } = control;
      if (
        active &&
        !(
          active.id === id &&
          active.sound === sound &&
          active.gain === gain &&
          active.observationSeconds === observationSeconds
        )
      )
        end();
      if (!active) {
        if (now < silentAt) return false;
        const configuration: ExhaustConfiguration = { sound, gain, observationSeconds };
        exhaust.port.postMessage(configuration);
        active = { ...configuration, id, shift: null, afterfire: null };
      }
      const { shift, afterfire } = state;
      if (
        active.shift !== null &&
        shift.sequence !== active.shift &&
        shift.direction === 'DOWN' &&
        shift.toRpm > shift.fromRpm
      ) {
        const blip = parameter('blip');
        blip.cancelScheduledValues(now);
        blip.setValueAtTime(DOWNSHIFT_BLIP.opening, now);
        blip.setTargetAtTime(0, now, DOWNSHIFT_BLIP.decaySeconds);
      }
      active.shift = shift.sequence;
      // Each afterfire not yet heard sends the kernel one.
      if (active.afterfire !== null)
        for (let sequence = active.afterfire; sequence < afterfire; sequence++) exhaust.port.postMessage('afterfire');
      active.afterfire = afterfire;
      // The kernel is the only smoothing authority for its observations.
      parameter('rpm').value = state.rpm;
      parameter('load').value = clamp(state.effectiveOpening, 0, 1);
      parameter('fuelCut').value = state.fuelCut ? 1 : 0;
      follow(output.gain, clamp(distanceGain, 0, 1), now, control.gainSeconds);
      return true;
    },
    setControl(value: ControlSettings): void {
      control = value;
    },
    /** Rest the worklet from context time `at` (its kernels stop and it renders silence), or wake it with null. */
    rest(at: number | null): void {
      exhaust.port.postMessage({ restAt: at });
    },
    /** DEV: report the worklet's processing to `listener`, or stop with null. */
    measureProcessing(listener: ((report: ProcessingReport) => void) | null): void {
      exhaust.port.onmessage = listener && (({ data }) => listener(data as ProcessingReport));
      exhaust.port.postMessage({ measure: listener !== null });
    },
    /** The source ends; what the next one did before it is first heard does not sound. */
    silence: end,
    dispose(): void {
      exhaust.port.postMessage('stop');
      exhaust.port.close();
      exhaust.disconnect();
      output.disconnect();
    },
  };
}
