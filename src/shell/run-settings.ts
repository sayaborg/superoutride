import type { CompiledPuffs, PuffDocument } from '../content/puff-catalog.js';
import { PUFFS_ID } from '../content/puff-catalog.js';
import { PLANNED_DRIVER } from '../race/planned-driver.js';
import { SLOW_DOWN, type SlowDownUtilizations } from '../race/slow-down.js';
import type { CameraDefinition } from '../view/camera.js';
import { CAMERA_DEFINITION } from '../view/camera-definition.js';
import { mountCameraControls } from './camera-controls.js';
import { mountPuffSettings } from './controls/puff-settings-controls.js';
import { downloadDefinition } from './definition-export.js';
import { mustGet } from './dom.js';
import { DEFAULT_RESULT_DELAY_SECONDS, mountResultDelayControls } from './result-delay-controls.js';
import { mountSafetyNetControls } from './safety-net-controls.js';
import { mountSlowDownControls } from './slow-down-controls.js';

/** The values in use that DEV changes for the page's runs: each its owner's until then, and again after a reload. */
export interface RunSettings {
  /** The puff records new puffs are thrown with. */
  puffRecords(): PuffDocument;
  cameraDefinition(): CameraDefinition;
  /** Seconds from GOAL or GAME OVER to RESULT, counted in fixed steps while the loop, the field and sound continue. */
  resultDelaySeconds(): number;
  /** The SLOW DOWN stages' utilizations; a run takes them as it starts. */
  slowDownUtilizations(): SlowDownUtilizations;
  /** The safety net's progress count in seconds; a run takes it as it starts. */
  progressSeconds(): number;
}

/** The product's settings, without DEV. */
export const productRunSettings = (puffs: CompiledPuffs): RunSettings =>
  Object.freeze({
    puffRecords: () => puffs.source,
    cameraDefinition: () => CAMERA_DEFINITION,
    resultDelaySeconds: () => DEFAULT_RESULT_DELAY_SECONDS,
    slowDownUtilizations: () => SLOW_DOWN.utilizations,
    progressSeconds: () => PLANNED_DRIVER.progressSeconds,
  });

/** The settings the DEV panel's controls change, mounted in it for the page's lifetime. */
export function mountRunSettings(puffs: CompiledPuffs): RunSettings {
  let cameraDefinition: CameraDefinition = CAMERA_DEFINITION,
    resultDelaySeconds: number = DEFAULT_RESULT_DELAY_SECONDS,
    slowDownUtilizations: SlowDownUtilizations = SLOW_DOWN.utilizations,
    progressSeconds: number = PLANNED_DRIVER.progressSeconds;
  const puffSettings = mountPuffSettings(mustGet('puff-settings'), puffs);
  mustGet('export-puffs-button').addEventListener('click', () =>
    downloadDefinition(`${PUFFS_ID}.json`, puffSettings.read()),
  );
  mountResultDelayControls(resultDelaySeconds, (seconds) => (resultDelaySeconds = seconds));
  mountSlowDownControls((utilizations) => (slowDownUtilizations = utilizations));
  mountSafetyNetControls((seconds) => (progressSeconds = seconds));
  mountCameraControls((definition) => (cameraDefinition = definition));
  return Object.freeze({
    puffRecords: () => puffSettings.read(),
    cameraDefinition: () => cameraDefinition,
    resultDelaySeconds: () => resultDelaySeconds,
    slowDownUtilizations: () => slowDownUtilizations,
    progressSeconds: () => progressSeconds,
  });
}
