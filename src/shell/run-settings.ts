import type { CompiledPuffs, PuffDocument } from '../content/puff-catalog.js';
import { PUFFS_ID } from '../content/puff-catalog.js';
import type { CameraDefinition } from '../view/camera.js';
import { CAMERA_DEFINITION } from '../view/camera-definition.js';
import { mountCameraControls } from './camera-controls.js';
import { mountPuffSettings } from './controls/puff-settings-controls.js';
import { downloadDefinition } from './definition-export.js';
import { mustGet } from './dom.js';

/** The values in use that DEV changes for the page's runs: each its owner's until then, and again after a reload. */
export interface RunSettings {
  /** The puff records new puffs are thrown with. */
  puffRecords(): PuffDocument;
  cameraDefinition(): CameraDefinition;
}

/** The product's settings, without DEV. */
export const productRunSettings = (puffs: CompiledPuffs): RunSettings =>
  Object.freeze({
    puffRecords: () => puffs.source,
    cameraDefinition: () => CAMERA_DEFINITION,
  });

/** The settings the DEV panel's controls change, mounted in it for the page's lifetime. */
export function mountRunSettings(puffs: CompiledPuffs): RunSettings {
  let cameraDefinition: CameraDefinition = CAMERA_DEFINITION;
  const puffSettings = mountPuffSettings(mustGet('puff-settings'), puffs);
  mustGet('export-puffs-button').addEventListener('click', () =>
    downloadDefinition(`${PUFFS_ID}.json`, puffSettings.read()),
  );
  mountCameraControls((definition) => (cameraDefinition = definition));
  return Object.freeze({
    puffRecords: () => puffSettings.read(),
    cameraDefinition: () => cameraDefinition,
  });
}
