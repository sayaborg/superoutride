import { TIRE_SOUND_INPUT_KEYS, tireSoundParameters } from './tire-sound-transport.js';
import { fadeToSilence, follow } from './audio-parameter.js';
import type { ControlSettings } from './audio-settings.js';
import type { TireConfiguration } from './tire-processor.js';
import { TIRE_COMPONENTS, type TireComponents } from './tire-sound-components.js';
import type { VehicleAudioObservation } from './vehicle-audio-observation.js';
import type { ProcessingReport } from './processing-meter.js';
import { watchProcessor } from './processor-failure.js';

/** What the tires sound with: the kernels' settings and surfaces, and the TIMING they are followed and faded over. */
export type TireVoiceSettings = Pick<TireConfiguration, 'unified' | 'rolling' | 'surfaces'> & {
  readonly control: ControlSettings;
};

/**
 * One reusable worklet, the player's tires. Its configuration is what its kernels read; `configure` alone decides, by
 * value, whether it changed, and a changed one fades out, is installed on new kernels once silent and fades in, while
 * the worklet, engines and driving continue. Surface numbers are positions in `materialIds`; the worklet receives the
 * records at the same numbers. Settings and surfaces are admitted ones, used as given.
 */
export function createTireVoice(
  context: BaseAudioContext,
  destination: AudioNode,
  materialIds: readonly string[],
  initial: TireVoiceSettings,
) {
  const node = new AudioWorkletNode(context, 'vehicle-tires', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  const output = context.createGain();
  output.gain.value = 0;
  node.connect(output).connect(destination);
  const identified = ({ unified, rolling, surfaces, control }: TireVoiceSettings) => {
    const { observationSeconds, componentSeconds } = control;
    const configuration: TireConfiguration = { unified, rolling, surfaces, observationSeconds, componentSeconds };
    return { configuration, identity: JSON.stringify(configuration) };
  };
  let { control } = initial;
  // The configuration asked for and the one the kernels sound, null before the first; and, while that one fades out for
  // another, the time it is silent, set once.
  let wanted = identified(initial);
  let active: typeof wanted | null = null;
  let silentAt: number | null = null;
  let disposed = false;
  const requireProcessor = watchProcessor(node, 'tire sound');
  return {
    configure(value: TireVoiceSettings): void {
      control = value.control;
      const next = identified(value);
      wanted = next.identity === active?.identity ? active : next;
    },
    setComponents(value: TireComponents): void {
      if (disposed) return;
      for (const key of TIRE_COMPONENTS)
        if (typeof value[key] !== 'boolean') throw new RangeError('invalid tire component state');
      for (const key of TIRE_COMPONENTS) node.parameters.get(`mix_${key}`)!.value = value[key] ? 1 : 0;
    },
    update(state: VehicleAudioObservation): void {
      if (disposed) return;
      requireProcessor();
      const now = context.currentTime;
      for (const axle of ['front', 'rear'] as const) {
        const controls = tireSoundParameters(state[axle], materialIds);
        for (const key of TIRE_SOUND_INPUT_KEYS) node.parameters.get(`${axle}_tire_${key}`)!.value = controls[key];
        node.parameters.get(`${axle}_tire_surfaceIndex`)!.value = controls.surfaceIndex;
      }
      if (active === wanted) {
        // Asked back before it was replaced: it sounds on.
        if (silentAt !== null) follow(output.gain, 1, now, control.gainSeconds);
      } else {
        if (active) silentAt ??= fadeToSilence(output.gain, now, control.fadeSeconds);
        if (silentAt !== null && now < silentAt) return;
        node.port.postMessage(wanted.configuration);
        active = wanted;
        follow(output.gain, 1, now, control.gainSeconds);
      }
      silentAt = null;
    },
    /** Rest the worklet from context time `at` (its kernels stop and it renders silence), or wake it with null. */
    rest(at: number | null): void {
      if (disposed) return;
      node.port.postMessage({ restAt: at });
    },
    /** DEV: report the worklet's processing to `listener`, or stop with null. */
    measureProcessing(listener: ((report: ProcessingReport) => void) | null): void {
      if (disposed) return;
      node.port.onmessage = listener && (({ data }) => listener(data as ProcessingReport));
      node.port.postMessage({ measure: listener !== null });
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      try {
        node.port.postMessage('stop');
      } finally {
        node.port.close();
        node.disconnect();
        output.disconnect();
      }
    },
  };
}
