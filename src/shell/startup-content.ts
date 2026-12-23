import { loadAudioSettings } from '../content/audio-catalog.js';
import { loadContactExplosion } from '../content/contact-explosion-pictures.js';
import type { CountedReading } from '../content/content-delivery.js';
import type { ContentKind } from '../content/content-load-error.js';
import type { ContentEntry, ContentFiles } from '../content/content-manifest.js';
import { loadCourseIndex } from '../content/course-index.js';
import { loadEngineLoudness } from '../content/engine-loudness.js';
import { loadEngineSounds } from '../content/engine-sound-catalog.js';
import { loadFrontEndSelection } from '../content/front-end-selection.js';
import { loadPuffs } from '../content/puff-catalog.js';
import { loadMusic } from '../content/recording-catalog.js';
import { loadScreenPictures } from '../content/screen-picture-catalog.js';
import { loadSeriesCatalog } from '../content/series-catalog.js';
import { loadSurfaceMaterials } from '../content/surface-material-catalog.js';
import { loadSurfaceSounds } from '../content/surface-sound-catalog.js';
import { TEXT_TILES_ID } from '../content/text-tiles-catalog.js';
import { loadVehicleDefinitions } from '../content/vehicle-catalog.js';
import type { WorkSlices } from '../core/work-slices.js';
import { TEXT_COLUMNS } from '../view/text-layer.js';

/**
 * The kinds the page reads whole at startup, in the order it reads them; courses, their products, the vehicle sprite
 * sets and the recordings are read after it, when needed.
 */
const STARTUP_KINDS: readonly ContentKind[] = [
  'material',
  'engine-sound',
  'vehicle-sprite-index',
  'driving',
  'vehicle',
  'vehicle-listing',
  'course-index',
  'screen-picture',
  'music',
  'series',
  'front-end',
  'explosion',
  'explosion-picture',
  'puffs',
  'audio',
  'surface-sound',
  'engine-loudness',
];

/**
 * The files the page reads at startup, decided from the manifest before reading starts, in the order it reads them: the
 * text tiles, then every file of the startup's kinds
 * ([Browser](../../docs/specifications/browser.md#display-and-scheduling)). Fetched in this order, the files a loader
 * takes come before those the loaders after it take.
 */
export const startupFiles = (files: ContentFiles): readonly ContentEntry[] => [
  ...[files.image.get(TEXT_TILES_ID)].filter((entry) => entry !== undefined),
  ...STARTUP_KINDS.flatMap((kind) => [...files[kind].values()]),
];

/**
 * Read the page's catalogs from its startup files, one after another in their order, each admitted against those before
 * it; the text tiles are read first, by the frame. It ends the reading.
 */
export async function readStartupCatalogs(reading: CountedReading, slices: WorkSlices) {
  const materials = await reading.read(loadSurfaceMaterials);
  const materialIds = materials.source.materials.map((material) => material.id);
  const engineSounds = await reading.read(loadEngineSounds);
  // The vehicles are admitted against the sprite index; each sprite set is read when a run or a card first needs it.
  const { vehicles, driving } = await reading.read((delivery) => loadVehicleDefinitions(delivery, engineSounds));
  const courses = await reading.read(loadCourseIndex);
  const screenPictures = await reading.read((delivery) => loadScreenPictures(delivery, slices));
  const music = await reading.read((delivery) => loadMusic(delivery, TEXT_COLUMNS));
  const series = await reading.read((delivery) => loadSeriesCatalog(delivery, vehicles, screenPictures, music));
  const frontEnd = await reading.read((delivery) => loadFrontEndSelection(delivery, series, screenPictures, music));
  const explosion = await reading.read((delivery) => loadContactExplosion(delivery, slices));
  const puffs = await reading.read((delivery) => loadPuffs(delivery, materialIds, slices));
  const audioSettings = await reading.read(loadAudioSettings);
  const surfaceSounds = await reading.read(loadSurfaceSounds);
  const engineLoudness = await reading.read((delivery) =>
    loadEngineLoudness(delivery, vehicles, audioSettings.control),
  );
  reading.finish();
  return Object.freeze({
    materials,
    materialIds,
    engineSounds,
    vehicles,
    driving,
    courses,
    screenPictures,
    music,
    series,
    frontEnd,
    explosion,
    puffs,
    audioSettings,
    surfaceSounds,
    engineLoudness,
  });
}
