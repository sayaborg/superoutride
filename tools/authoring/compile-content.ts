import { compileVehicleDefinitions, type VehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { compileEngineSounds } from '../../src/content/engine-sound-catalog.js';
import {
  ContentLoadError,
  requireLoaded,
  type ContentKind,
  type ContentLoadDiagnostic,
} from '../../src/content/content-load-error.js';
import { authoredDocumentSource, type DocumentSource } from '../../src/content/document-catalog.js';
import { encodeContentJson } from '../../src/content/content-manifest.js';
import { compileCourseDocument, type CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import {
  admitSeriesClass,
  classOnCourse,
  classVehicles,
  compileSeriesCatalog,
  runsAnyCourse,
  type CourseClass,
  type SeriesClass,
} from '../../src/content/series-catalog.js';
import { admitCourseVehicles } from '../../src/content/course-vehicles.js';
import { compileRunConfiguration } from '../../src/race/run-configuration.js';
import type { CompiledVehicleDefinition } from '../../src/vehicle/definition-document.js';
import { courseImageNames, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { CourseAssetError, courseFailures } from '../../src/course/course-diagnostics.js';
import type { SurfaceMaterialCatalog } from '../../src/course/surface-material.js';
import { compileSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { resolveSurfaceSoundRecords } from '../../src/audio/surface-sounds.js';
import { compileSurfaceSounds } from '../../src/content/surface-sound-catalog.js';
import { compileAudioSettings } from '../../src/content/audio-catalog.js';
import type { CompiledAudioSettings } from '../../src/audio/audio-document.js';
import { ENGINE_LOUDNESS_ID, engineLoudnessSources, readEngineLoudness } from '../../src/content/engine-loudness.js';
import { ENGINE_LOUDNESS_PATH, engineLoudnessProcedureSha256 } from './engine-loudness.js';
import { compilePuffs } from '../../src/content/puff-catalog.js';
import { readCourseImage } from '../../src/image/sprite.js';
import {
  readVehicleSpriteSetDocument,
  type SpriteAssets,
  type VehicleSpriteSetDocument,
} from '../../src/vehicle/vehicle-sprite-library.js';
import { spriteSetColors, type VehicleSpriteSet } from '../../src/vehicle/vehicle-sprite-set.js';
import type { AdmissionDiagnostic } from '../../src/core/admission.js';
import {
  CONTACT_EXPLOSION_SCRIPT,
  explosionPictureNames,
  readExplosionScript,
} from '../../src/content/contact-explosion-pictures.js';
import { admit, requireAdmission } from '../../src/core/admission.js';
import { compileTextTiles } from '../../src/image/text-tiles.js';
import { TEXT_TILES_ID } from '../../src/content/text-tiles-catalog.js';
import { compileScreenPictures, SCREEN_PICTURES_DIRECTORY } from '../../src/content/screen-picture-catalog.js';
import { COURSE_INDEX_ID, courseIndexDocument } from '../../src/content/course-index.js';
import { COURSE_TEXTS_PATH, courseTextsOf, readCourseTexts } from '../../src/content/course-texts.js';
import { COURSE_SOUNDS_DIRECTORY, courseRaceTracks, readCourseSounds } from '../../src/content/course-sounds.js';
import { compileFrontEndSelectionSources, FRONT_END_DIRECTORY } from '../../src/content/front-end-selection.js';
import { RECORDING_GROUPS, recordingId } from '../../src/audio/recordings.js';
import { compileMusicCatalog, compileRecordings, type RecordingSource } from '../../src/content/recording-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { compileCourseImages } from '../course/compile-course-images.js';
import { readCourseImages } from '../course/read-course-images.js';
import { courseFileSha256 } from '../course/course-file-id.js';
import { createRunVehicle, runVehicleSha256 } from '../../src/content/run-vehicle.js';
import { readCourseTimeBudgets } from '../../src/content/course-time-budgets.js';
import { procedureSha256 } from '../course/procedure.js';
import { referenceProcedure } from '../course/reference-run.js';
import { RACING_LINE_PROCEDURE } from '../course/racing-line.js';
import { courseReferenceTimesProduct } from '../course/course-reference.js';
import {
  measuredCourses,
  racingLinePath,
  readSavedRacingLines,
  racingLineVehicles,
  readSavedReferenceTimes,
  referenceTimes,
  referenceTimesPath,
  staleMeasurement,
  type SavedReferenceTimes,
} from '../course/measured-products.js';
import { contentDigest } from '../../src/core/content-digest.js';
import type { ContentStore } from './content-store.js';
import { explosionPath, imagePath, readContentPlaces } from './content-places.js';

/** One delivered file: its manifest kind and ID and its exact bytes, which callers read and never modify. */
export interface DeliveredFile {
  readonly kind: ContentKind;
  readonly id: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/** The delivered files in delivery order, with the compiled products later stages and tools consume. */
export interface CompiledContent {
  readonly files: readonly DeliveredFile[];
  /** The vehicle sprite sets: admitted, and each set's admitted document by name. */
  readonly sprites: {
    readonly assets: SpriteAssets;
    readonly documents: Readonly<Record<string, VehicleSpriteSetDocument>>;
  };
  readonly materials: SurfaceMaterialCatalog;
  readonly definitions: VehicleDefinitions;
  /** The game-wide sound settings, which the engine loudness is measured with. */
  readonly audio: CompiledAudioSettings;
  readonly courses: readonly CompiledCourse[];
  /** How many course texts name a course not yet raised. */
  readonly unraisedCourseTexts: number;
  /** How many series the front end lists have no picture yet. */
  readonly unpicturedSeries: number;
  /** Each series course with its admitted series settings. */
  readonly seriesClasses: readonly { readonly course: CompiledCourse; readonly settings: CourseClass }[];
}

/** Each stage's result with the key of its inputs, which a later compile may reuse. */
export type CompileStages = ReadonlyMap<string, { readonly key: string; readonly value: unknown }>;

export type ContentCompilation = (
  | { readonly ok: true; readonly value: CompiledContent }
  | { readonly ok: false; readonly diagnostics: readonly ContentLoadDiagnostic[] }
) & {
  /** The stages that completed, for `previous`. */
  readonly stages: CompileStages;
};

/**
 * The authoring core: compile the authored documents of `store` into every delivered file, in dependency order and in
 * one pass: vehicle sprite sets, text tiles, materials, surface sounds, puffs, audio settings, recordings and
 * music, FREE PLAY rules, engine sounds, vehicle and driving definitions, courses (their walls' sounds admitted against
 * the wall sounds) and their images, the course index, series, the front end's selection, then the measured
 * products: each course's racing lines and each series course's time budgets from the saved
 * measurements, which must be current.
 * Each stage receives earlier products directly and admits its documents as delivery does. With `measured: false` it
 * stops before the measured products, for tools that produce them or do not use them. With `courses`, a measurement
 * job's selection, it compiles only those of the courses and stops after them: its content holds the stages before the
 * courses and those courses, and no delivered file, course index, series or front end. An expected content error ends
 * compilation with its diagnostics and no product; other failures, store reads included, propagate.
 *
 * Each stage, and each course on its own, is keyed by the SHA-256 of what it reads: its documents' bytes and the keys
 * of the earlier stages it uses. Given a `previous` compilation, a stage whose key is unchanged takes its earlier
 * result instead of running again, so the products equal those of a compile without it; reused products are shared
 * between the compilations.
 */
export async function compileContent(
  store: ContentStore,
  {
    measured = true,
    previous,
    courses,
  }: {
    readonly measured?: boolean;
    readonly previous?: ContentCompilation;
    readonly courses?: readonly string[];
  } = {},
): Promise<ContentCompilation> {
  const stages = new Map<string, { readonly key: string; readonly value: unknown }>();
  const done = () => Object.freeze(new Map(stages));
  try {
    const value = await compile(store, measured, createStageRunner(previous?.stages, stages), courses ?? null);
    return Object.freeze({ ok: true as const, value, stages: done() });
  } catch (error) {
    if (error instanceof ContentLoadError)
      return Object.freeze({ ok: false as const, diagnostics: error.diagnostics, stages: done() });
    if (error instanceof CourseAssetError) return Object.freeze({ ...courseFailures([error]), stages: done() });
    throw error;
  }
}

/** One input of a stage: a file's bytes, or the key of an earlier stage or another identifying text. */
type StageInput = Uint8Array<ArrayBuffer> | string;

function createStageRunner(
  previous: CompileStages | undefined,
  next: Map<string, { readonly key: string; readonly value: unknown }>,
) {
  return async <T>(name: string, inputs: readonly StageInput[], run: () => Promise<T> | T) => {
    const parts = [name];
    for (const input of inputs) parts.push(typeof input === 'string' ? input : await contentDigest(input));
    const key = await contentDigest(new TextEncoder().encode(JSON.stringify(parts)));
    const earlier = previous?.get(name);
    const value = earlier?.key === key ? (earlier.value as T) : await run();
    next.set(name, Object.freeze({ key, value }));
    return { key, value };
  };
}
type Stage = ReturnType<typeof createStageRunner>;

/** The JSON value of a saved document's bytes; bytes that are not UTF-8 JSON are an input error of that document. */
function parseJson(bytes: Uint8Array, document: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
    throw new ContentLoadError([
      Object.freeze({ kind: 'input' as const, code: 'parse_failure', document, path: '', message: error.message }),
    ]);
  }
}

const deliveredFile = (kind: ContentKind, id: string, bytes: Uint8Array<ArrayBuffer>): DeliveredFile =>
  Object.freeze({ kind, id, bytes });

async function compile(
  store: ContentStore,
  measured: boolean,
  stage: Stage,
  only: readonly string[] | null,
): Promise<CompiledContent> {
  // The files of a directory with an extension: each one's name, its path under `content/` and its bytes.
  const read = async (directory: string, extension = '.json') => {
    const files = [];
    for (const name of await store.list(directory))
      if (name.endsWith(extension))
        files.push({
          name,
          id: name.slice(0, name.length - extension.length),
          bytes: await store.read(`${directory}/${name}`),
        });
    return files;
  };
  type Read = Awaited<ReturnType<typeof read>>;
  // Where each course and image lies: in its hand-made place or the originals'.
  const places = await readContentPlaces(store);
  const inputs = (files: Read) => files.flatMap((file) => [file.name, file.bytes]);
  // Each document's file name is its manifest identity; catalogs admit these sources as delivery does.
  const sources = async (directory: string, files: Read) => {
    const result: DocumentSource[] = [];
    for (const file of files) {
      const document = `content/${directory}/${file.name}`;
      result.push(await authoredDocumentSource(file.id, document, parseJson(file.bytes, document)));
    }
    return result;
  };
  // Admitted documents are delivered as authored.
  const delivered = (kind: ContentKind, documents: readonly DocumentSource[]) =>
    documents.map((source) => deliveredFile(kind, source.id, encodeContentJson(source.value)));

  // The vehicle sprite sets, one document each, each admitted on its own and delivered as authored.
  const spriteFiles = await read('sprites');
  const sprites = await stage('sprites', inputs(spriteFiles), () => {
    const diagnostics: AdmissionDiagnostic<string>[] = [];
    const sets: Record<string, VehicleSpriteSet> = {},
      documents: Record<string, VehicleSpriteSetDocument> = {};
    const files: DeliveredFile[] = [];
    for (const file of spriteFiles) {
      const document = `content/sprites/${file.name}`,
        value = parseJson(file.bytes, document);
      const admitted = admit(document, () => readVehicleSpriteSetDocument(value, file.id));
      if (!admitted.ok) {
        diagnostics.push(...admitted.diagnostics);
        continue;
      }
      sets[file.id] = admitted.value.set;
      documents[file.id] = admitted.value.document;
      files.push(deliveredFile('vehicle-sprite-set', file.id, encodeContentJson(value)));
    }
    if (diagnostics.length) throw new ContentLoadError(diagnostics);
    return {
      sprites: Object.freeze({
        assets: Object.freeze({ sets: Object.freeze(sets) }),
        documents: Object.freeze(documents),
      }),
      files,
    };
  });

  // The text tiles are delivered as authored once admitted.
  const textTileBytes = await store.read('text-tiles/default.json');
  const textTiles = await stage('text-tiles', [textTileBytes], () => {
    const value = parseJson(textTileBytes, 'content/text-tiles/default.json');
    requireLoaded(admit('content/text-tiles/default.json', () => compileTextTiles(value)));
    return [deliveredFile('image', TEXT_TILES_ID, encodeContentJson(value))];
  });

  // The screen pictures are delivered as authored once admitted; series name their images among them.
  const screenPictureFiles = await read(SCREEN_PICTURES_DIRECTORY);
  const screenPictures = await stage('screen-pictures', inputs(screenPictureFiles), async () => {
    const documents = await sources(SCREEN_PICTURES_DIRECTORY, screenPictureFiles);
    return { catalog: requireLoaded(compileScreenPictures(documents)), files: delivered('screen-picture', documents) };
  });

  const materialFiles = await read('materials');
  const materials = await stage('materials', inputs(materialFiles), async () => {
    const documents = await sources('materials', materialFiles);
    return { catalog: requireLoaded(compileSurfaceMaterials(documents)), files: delivered('material', documents) };
  });

  // A catalog material without a surface sound and a surface sound for an unknown material are rejected here.
  const surfaceSoundFiles = await read('surface-sounds');
  const surfaceSounds = await stage('surface-sounds', [materials.key, ...inputs(surfaceSoundFiles)], async () => {
    const documents = await sources('surface-sounds', surfaceSoundFiles);
    resolveSurfaceSoundRecords(
      requireLoaded(compileSurfaceSounds(documents)),
      materials.value.catalog.source.materials.map((material) => material.id),
    );
    return delivered('surface-sound', documents);
  });

  // The puffs, admitted against the material catalog; their pictures are baked when the game loads.
  const puffFiles = await read('puffs');
  const puffs = await stage('puffs', [materials.key, ...inputs(puffFiles)], async () => {
    const documents = await sources('puffs', puffFiles);
    requireLoaded(
      compilePuffs(
        documents,
        materials.value.catalog.source.materials.map((material) => material.id),
      ),
    );
    return delivered('puffs', documents);
  });

  // The contact explosion: its script, an original's, and the pictures it names, each admitted as delivered.
  const scriptPath = explosionPath(CONTACT_EXPLOSION_SCRIPT),
    scriptBytes = await store.read(scriptPath),
    scriptValue = parseJson(scriptBytes, `content/${scriptPath}`),
    script = requireLoaded(admit(`content/${scriptPath}`, () => readExplosionScript(scriptValue)));
  const explosionSources = await Promise.all(
    explosionPictureNames(script).map(async (name) => ({ name, bytes: await store.read(imagePath(places, name)) })),
  );
  const explosions = await stage(
    'contact-explosion',
    [CONTACT_EXPLOSION_SCRIPT, scriptBytes, ...explosionSources.flatMap(({ name, bytes }) => [name, bytes])],
    () => [
      deliveredFile('explosion', CONTACT_EXPLOSION_SCRIPT, encodeContentJson(scriptValue)),
      ...explosionSources.map(({ name, bytes }) => {
        const document = `content/${imagePath(places, name)}`,
          value = parseJson(bytes, document);
        requireLoaded(admit(document, () => readCourseImage(value)));
        return deliveredFile('explosion-picture', name, encodeContentJson(value));
      }),
    ],
  );

  const audioFiles = await read('audio');
  const audio = await stage('audio', inputs(audioFiles), async () => {
    const documents = await sources('audio', audioFiles);
    return { settings: requireLoaded(compileAudioSettings(documents)), files: delivered('audio', documents) };
  });

  // Recordings are delivered as their authored bytes once admitted; music documents are admitted against them, with
  // titles that fit one line of the text grid.
  const recordingSources: RecordingSource[] = [];
  for (const group of RECORDING_GROUPS)
    for (const name of await store.list(group)) {
      if (group === 'music' && name.endsWith('.json')) continue;
      recordingSources.push({
        id: recordingId(group, name.replace(/\.[^.]*$/, '')),
        path: `content/${group}/${name}`,
        bytes: await store.read(`${group}/${name}`),
      });
    }
  const musicFiles = await read('music');
  const recordings = await stage(
    'recordings',
    [...recordingSources.flatMap((source) => [source.path, source.bytes]), ...inputs(musicFiles)],
    async () => {
      const admitted = requireLoaded(compileRecordings(recordingSources));
      const documents = await sources('music', musicFiles);
      return {
        tracks: requireLoaded(compileMusicCatalog(documents, TEXT_COLUMNS, admitted)),
        files: [
          ...recordingSources.map((source) => deliveredFile('recording', source.id, source.bytes)),
          ...delivered('music', documents),
        ],
      };
    },
  );

  const soundFiles = await read('engine-sounds');
  const sounds = await stage('engine-sounds', inputs(soundFiles), async () => {
    const documents = await sources('engine-sounds', soundFiles);
    return { catalog: requireLoaded(compileEngineSounds(documents)), files: delivered('engine-sound', documents) };
  });

  const vehicleFiles = await read('vehicles'),
    listingFiles = await read('vehicle-listings'),
    drivingFiles = await read('driving');
  const definitions = await stage(
    'definitions',
    [sprites.key, sounds.key, ...inputs(vehicleFiles), ...inputs(listingFiles), ...inputs(drivingFiles)],
    async () => {
      const vehicles = await sources('vehicles', vehicleFiles),
        listings = await sources('vehicle-listings', listingFiles),
        driving = await sources('driving', drivingFiles);
      const value = requireLoaded(
        compileVehicleDefinitions(sprites.value.sprites.assets, sounds.value.catalog, driving, vehicles, listings),
      );
      return {
        definitions: value,
        files: [
          ...delivered('vehicle', vehicles),
          ...delivered('vehicle-listing', listings),
          ...delivered('driving', driving),
        ],
      };
    },
  );

  // Each course is its own stage: its document, the images it names, the materials and the wall sounds. A course and
  // its images are delivered only once the course compiles.
  const courses: { readonly key: string; readonly value: { compiled: CompiledCourse; files: DeliveredFile[] } }[] = [];
  for (const [id, file] of places.courses) {
    if (only && !only.includes(id)) continue;
    const path = `content/${file}`,
      bytes = await store.read(file);
    const imageBytes = [];
    for (const image of namedImages(bytes))
      imageBytes.push(image, await store.read(imagePath(places, image)).catch(() => image));
    courses.push(
      await stage(`course:${file}`, [materials.key, bytes, ...imageBytes], async () => {
        const document = requireLoaded(readCourseDocumentBytes(bytes, path));
        const prepared = await compileCourseImages(
          document,
          await readCourseImages(courseImageNames(document), (name) =>
            store.read(imagePath(places, name.slice(0, -'.json'.length))),
          ),
        );
        const compiled = requireLoaded(
          await compileCourseDocument(
            prepared.document,
            id,
            await courseFileSha256(prepared.document),
            prepared.images,
            materials.value.catalog,
            path,
          ),
        );
        return {
          compiled,
          files: [
            deliveredFile('course', id, encodeContentJson(prepared.document)),
            ...prepared.images.map((image) => deliveredFile('image', image.name, new Uint8Array(image.bytes))),
          ],
        };
      }),
    );
  }
  const compiledCourses = courses.map((course) => course.value.compiled);
  // A measurement job's selection stops here: it reads the definitions, the materials, the audio and its courses.
  if (only)
    return Object.freeze({
      files: Object.freeze([]),
      sprites: sprites.value.sprites,
      materials: materials.value.catalog,
      definitions: definitions.value.definitions,
      audio: audio.value.settings,
      courses: Object.freeze(compiledCourses),
      unraisedCourseTexts: 0,
      unpicturedSeries: 0,
      seriesClasses: Object.freeze([]),
    });
  const courseKeys = courses.map((course) => course.key);
  // The index takes each course's name and description from the course texts, which every course has an entry in, and
  // its race tracks from the course sounds naming it.
  const textBytes = await store.read(COURSE_TEXTS_PATH);
  const courseSoundFiles = await read(COURSE_SOUNDS_DIRECTORY);
  const courseIndex = await stage(
    'course-index',
    [...courseKeys, textBytes, recordings.key, ...inputs(soundFiles)],
    () => {
      const document = `content/${COURSE_TEXTS_PATH}`;
      const value = parseJson(textBytes, document);
      const texts = requireLoaded(
        admit(document, () =>
          courseTextsOf(
            readCourseTexts(value),
            compiledCourses.map((course) => course.id),
          ),
        ),
      );
      const trackIds = recordings.value.tracks.map((track) => track.id);
      const courseSounds = courseSoundFiles.map((file) => {
        const path = `content/${COURSE_SOUNDS_DIRECTORY}/${file.name}`;
        const parsed = parseJson(file.bytes, path);
        return requireLoaded(admit(path, () => readCourseSounds(parsed, trackIds)));
      });
      const raceTracks = requireLoaded(
        admit(`content/${COURSE_SOUNDS_DIRECTORY}`, () =>
          courseRaceTracks(
            courseSounds,
            compiledCourses.map((course) => course.id),
          ),
        ),
      );
      return {
        unraised: texts.unraised,
        files: [
          deliveredFile(
            'course-index',
            COURSE_INDEX_ID,
            encodeContentJson(
              courseIndexDocument(
                texts.ordered.map((id) => compiledCourses.find((course) => course.id === id)!),
                texts.byCourse,
                raceTracks,
              ),
            ),
          ),
        ],
      };
    },
  );

  // Every class is admitted against its compiled course.
  const seriesFiles = await read('series', '.series.json');
  const series = await stage(
    'series',
    [definitions.key, screenPictures.key, recordings.key, ...courseKeys, ...inputs(seriesFiles)],
    async () => {
      const documents = await sources('series', seriesFiles);
      const catalog = requireLoaded(
        compileSeriesCatalog(
          documents,
          compiledCourses.map((course) => course.id),
          definitions.value.definitions.vehicles,
          screenPictures.value.catalog,
          recordings.value.tracks,
        ),
      );
      const { vehicles } = definitions.value.definitions;
      // Every course is admitted against the vehicle catalog: its crossing cars' vehicles and colors.
      for (const course of compiledCourses)
        requireLoaded(admitCourseVehicles(course, vehicles, `content/${places.courses.get(course.id)!}`));
      // Every run the selection offers is admitted as a run admits it: each class on each course it offers (its own,
      // or every course), with each vehicle it offers (`classVehicles`) in each color the player may choose, in RACE
      // and, on a class of its own courses, TIME ATTACK. Each class on each course is published with every vehicle it
      // offers there.
      const seriesClasses = catalog.series.flatMap((series) => {
        const source = documents.find((s) => s.id === series.id)!;
        return series.classes.flatMap((named, index) => {
          const roads = runsAnyCourse(named)
            ? compiledCourses
            : named.courses.map((road) => compiledCourses.find((c) => c.id === road.course)!);
          return roads.map((course) => {
            const offered = classVehicles(named, vehicles);
            const [settings] = offered.map((vehicle) =>
              admitOfferedRuns(named, index, course, vehicle, vehicles, source.path),
            );
            const ids = Object.freeze(offered.map((vehicle) => vehicle.compiledVehicle.id));
            return Object.freeze({ course, settings: Object.freeze({ ...settings!, vehicles: ids }) });
          });
        });
      });
      return { catalog, seriesClasses: Object.freeze(seriesClasses), files: delivered('series', documents) };
    },
  );

  // The front end's selection is admitted against the series, the screen pictures, the tracks and the courses.
  const frontEndFiles = await read(FRONT_END_DIRECTORY);
  const frontEnd = await stage(
    'front-end',
    [series.key, screenPictures.key, recordings.key, ...inputs(frontEndFiles)],
    async () => {
      const documents = await sources(FRONT_END_DIRECTORY, frontEndFiles);
      const selection = requireLoaded(
        compileFrontEndSelectionSources(
          documents,
          series.value.catalog,
          screenPictures.value.catalog,
          recordings.value.tracks,
        ),
      );
      return { unpictured: selection.unpictured, files: delivered('front-end', documents) };
    },
  );

  const files: DeliveredFile[] = [
    ...sprites.value.files,
    ...textTiles.value,
    ...screenPictures.value.files,
    ...materials.value.files,
    ...surfaceSounds.value,
    ...puffs.value,
    ...explosions.value,
    ...audio.value.files,
    ...recordings.value.files,
    ...sounds.value.files,
    ...definitions.value.files,
    ...courses.flatMap((course) => course.value.files),
    ...courseIndex.value.files,
    ...series.value.files,
    ...frontEnd.value.files,
  ];
  if (measured) {
    const timeFiles = await read('reference-times', ''),
      lineFiles = await read('racing-lines', ''),
      loudnessFiles = await read('engine-loudness', '');
    const products = await stage(
      'measured',
      [
        definitions.key,
        materials.key,
        audio.key,
        series.key,
        ...courses.map((course) => course.key),
        ...inputs(timeFiles),
        ...inputs(lineFiles),
        ...inputs(loudnessFiles),
      ],
      () =>
        measuredFiles(
          store,
          definitions.value.definitions,
          materials.value.catalog,
          audio.value.settings,
          series.value.seriesClasses,
          compiledCourses,
        ),
    );
    files.push(...products.value);
  }
  return Object.freeze({
    files: Object.freeze(files),
    sprites: sprites.value.sprites,
    materials: materials.value.catalog,
    definitions: definitions.value.definitions,
    audio: audio.value.settings,
    courses: Object.freeze(compiledCourses),
    unraisedCourseTexts: courseIndex.value.unraised,
    unpicturedSeries: frontEnd.value.unpictured,
    seriesClasses: series.value.seriesClasses,
  });
}

/** The image names a course document's bytes use, read leniently: only to key the course's stage. */
function namedImages(bytes: Uint8Array): string[] {
  const names = new Set<string>();
  const visit = (value: unknown, key: string) => {
    if (typeof value === 'string' && ['image', 'airborne', 'landed'].includes(key)) names.add(value);
    else if (Array.isArray(value)) for (const item of value) visit(item, '');
    else if (value && typeof value === 'object') for (const [k, item] of Object.entries(value)) visit(item, k);
  };
  try {
    visit(parseJson(bytes, ''), '');
  } catch {
    return [];
  }
  return [...names].filter((name) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name));
}

/**
 * The runs of class `named` (the `index`-th of its series) on `course` in `vehicle`, admitted as run assembly admits a
 * request (`classOnCourse`, `admitSeriesClass`, `compileRunConfiguration`): in each color the player may choose (its
 * entry's in a class of fixed colors, else every color of its sprite set), in RACE and, on a class of its own courses,
 * TIME ATTACK. Its class on the course with that vehicle.
 */
function admitOfferedRuns(
  named: SeriesClass,
  index: number,
  course: CompiledCourse,
  vehicle: CompiledVehicleDefinition,
  vehicles: readonly CompiledVehicleDefinition[],
  document: string,
): CourseClass {
  const vehicleId = vehicle.compiledVehicle.id;
  const runClass = requireLoaded(
    admitSeriesClass(classOnCourse(named, course, vehicleId, vehicles), course, vehicles, document),
  );
  const colors = named.fixedColors ? [null] : spriteSetColors(vehicle.spriteSet);
  const modes = runsAnyCourse(named) ? (['RACE'] as const) : (['RACE', 'TIME_ATTACK'] as const);
  for (const color of colors)
    for (const mode of modes)
      requireLoaded(
        admit(document, () => {
          try {
            compileRunConfiguration({ mode, vehicleId, color }, course, runClass, { vehicles });
          } catch (error) {
            if (!(error instanceof RangeError)) throw error;
            const run = `${course.id} in ${vehicleId}${color === null ? '' : ` ${color}`}, ${mode}`;
            requireAdmission(false, 'invalid_value', `/classes/${index}`, `${run}: ${error.message}`);
          }
        }),
      );
  return runClass;
}

/**
 * The measured products: each course's racing lines and, for each course a class runs, the reference times of each
 * vehicle a class runs there, from the saved measurements, each delivered once, and the engine loudness, delivered as
 * saved. Every saved file must be current and owned. A run applies its class's margin to the delivered times.
 */
async function measuredFiles(
  store: ContentStore,
  definitions: VehicleDefinitions,
  materials: SurfaceMaterialCatalog,
  audio: CompiledAudioSettings,
  seriesClasses: CompiledContent['seriesClasses'],
  compiledCourses: readonly CompiledCourse[],
): Promise<DeliveredFile[]> {
  const files: DeliveredFile[] = [];
  const add = (kind: ContentKind, id: string, bytes: Uint8Array<ArrayBuffer>) =>
    files.push(Object.freeze({ kind, id, bytes }));
  const json = async (path: string) => parseJson(await store.read(path), `content/${path}`);
  // Reference runs drive the racing lines, so their procedure holds the lines' procedure.
  const referenceSha256 = await procedureSha256(referenceProcedure(RACING_LINE_PROCEDURE));
  const vehicleSha256 = new Map<string, string>();
  for (const entry of definitions.vehicles)
    vehicleSha256.set(
      entry.compiledVehicle.id,
      await runVehicleSha256(createRunVehicle(entry, definitions.driving), materials),
    );
  // Reference times serve the classes with a clock.
  const courses = measuredCourses(
    seriesClasses.filter(({ settings }) => settings.timeMargin !== null),
    definitions.vehicles.map((entry) => entry.compiledVehicle.id),
  );
  // Every saved measurement belongs to a course, and each course has its own.
  const owned = new Set([
    ...courses.map(({ course }) => referenceTimesPath(course.id)),
    ...compiledCourses.map((course) => racingLinePath(course.id)),
    ENGINE_LOUDNESS_PATH,
  ]);
  const saved = new Set<string>();
  for (const directory of ['reference-times', 'racing-lines', 'engine-loudness'])
    for (const name of await store.list(directory)) saved.add(`${directory}/${name}`);
  for (const path of saved)
    if (!owned.has(path))
      requireLoaded(admit(`content/${path}`, () => staleMeasurement('', 'Nothing measured owns it')));
  const savedJson = async (path: string) => {
    if (!saved.has(path)) requireLoaded(admit(`content/${path}`, () => staleMeasurement('', 'It is absent')));
    return json(path);
  };
  const loudness = await savedJson(ENGINE_LOUDNESS_PATH);
  requireLoaded(
    readEngineLoudness(
      loudness,
      engineLoudnessSources(definitions.vehicles, audio.sha256),
      `content/${ENGINE_LOUDNESS_PATH}`,
      {
        procedureSha256: await engineLoudnessProcedureSha256(),
        mismatch: staleMeasurement,
      },
    ),
  );
  add('engine-loudness', ENGINE_LOUDNESS_ID, encodeContentJson(loudness));
  const lineSha256 = await procedureSha256(RACING_LINE_PROCEDURE);
  const catalog = definitions.vehicles.map((entry) => entry.compiledVehicle.id);
  for (const course of compiledCourses) {
    const path = racingLinePath(course.id);
    const timing = racingLineVehicles(course.id, seriesClasses, catalog).map((vehicleId) => ({
      vehicleId,
      vehicleSha256: vehicleSha256.get(vehicleId)!,
    }));
    const lines = requireLoaded(
      readSavedRacingLines(course, lineSha256, timing, await savedJson(path), `content/${path}`),
    );
    add('racing-line', course.id, encodeContentJson(lines));
  }
  const times = new Map<string, SavedReferenceTimes>();
  for (const { course, vehicles } of courses) {
    const path = referenceTimesPath(course.id);
    const candidates = vehicles.map((vehicleId) => ({
      vehicleId,
      vehicleSha256: vehicleSha256.get(vehicleId)!,
    }));
    times.set(
      course.id,
      requireLoaded(
        readSavedReferenceTimes(course, candidates, referenceSha256, await savedJson(path), `content/${path}`),
      ),
    );
  }
  for (const entry of definitions.vehicles) {
    const id = entry.compiledVehicle.id,
      sha256 = vehicleSha256.get(id)!;
    for (const { course } of courses) {
      const vehicle = times.get(course.id)!.vehicles.find((candidate) => candidate.vehicleId === id);
      if (!vehicle) continue;
      const product = courseReferenceTimesProduct(course, sha256, referenceTimes(vehicle));
      // The delivered times admit as a run admits them, here with no margin.
      requireLoaded(readCourseTimeBudgets(course, sha256, 1, product, `reference-times/${course.id}/${id}.json`));
      add('reference-times', `${course.id}/${id}`, encodeContentJson(product));
    }
  }
  return files;
}
