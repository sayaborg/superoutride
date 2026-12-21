import {
  compileVehicleDefinitions,
  spriteFactsOf,
  type VehicleDefinitions,
  type VehicleSpriteSets,
} from '../../src/content/vehicle-catalog.js';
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
import { completeVehicleMechanics } from './vehicle-tunes.js';
import { compilePuffs } from '../../src/content/puff-catalog.js';
import { readCourseImage } from '../../src/image/sprite.js';
import {
  readVehicleSpriteSetDocument,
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
import { VEHICLE_SPRITE_INDEX_ID, vehicleSpriteIndexDocument } from '../../src/content/vehicle-sprite-index.js';
import { COURSE_TEXTS_PATH, courseTextsOf, readCourseTexts } from '../../src/content/course-texts.js';
import { COURSE_SOUNDS_DIRECTORY, courseRaceTracks, readCourseSounds } from '../../src/content/course-sounds.js';
import { compileFrontEndSelectionSources, FRONT_END_DIRECTORY } from '../../src/content/front-end-selection.js';
import { RECORDING_GROUPS, recordingId } from '../../src/audio/recordings.js';
import { compileMusicCatalog, compileRecordings, type RecordingSource } from '../../src/content/recording-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { compileCourseImages } from './compile-course-images.js';
import { readCourseImages } from './read-course-images.js';
import { courseFileSha256 } from './course-file-id.js';
import { createRunVehicle, runVehicleSha256 } from '../../src/content/run-vehicle.js';
import { readCourseTimeBudgets } from '../../src/content/course-time-budgets.js';
import { procedureSha256 } from './procedure.js';
import { referenceProcedure } from './reference-run.js';
import { RACING_LINE_PROCEDURE } from './racing-line.js';
import { courseReferenceTimesProduct } from './course-reference.js';
import {
  measuredCourses,
  racingLinePath,
  readSavedRacingLines,
  racingLineVehicles,
  readSavedReferenceTimes,
  crossingVehicleIds,
  referenceTimes,
  referenceTimesPath,
  staleMeasurement,
  type SavedReferenceTimes,
} from './measured-products.js';
import type { ContentStore } from './content-store.js';
import { explosionPath, imagePath, readContentPlaces } from './content-places.js';
import { createStageRunner, type CompileStage, type CompileStages } from './compile-stages.js';

/** One delivered file: its manifest kind and ID and its exact bytes, which callers read and never modify. */
export interface DeliveredFile {
  readonly kind: ContentKind;
  readonly id: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/** The delivered files in delivery order, with the compiled products later stages and tools consume. */
export interface CompiledContent {
  /** Each kind and ID once: courses share their images, and a name is one file. */
  readonly files: readonly DeliveredFile[];
  /** The vehicle sprite sets: admitted, and each set's admitted document by name. */
  readonly sprites: {
    readonly sets: VehicleSpriteSets;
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

export type { CompileStages } from './compile-stages.js';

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
 * Each stage, and each course on its own, reads the store through a record of what it read (`createStageRunner`).
 * Given a `previous` compilation, a stage whose record is unchanged takes its earlier result instead of running again,
 * so the products equal those of a compile without it; reused products are shared between the compilations.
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
  const stages = createStageRunner(previous?.stages, store);
  try {
    const value = await compile(measured, stages.run, courses ?? null);
    return Object.freeze({ ok: true as const, value, stages: stages.stages() });
  } catch (error) {
    if (error instanceof ContentLoadError)
      return Object.freeze({ ok: false as const, diagnostics: error.diagnostics, stages: stages.stages() });
    if (error instanceof CourseAssetError)
      return Object.freeze({ ...courseFailures([error]), stages: stages.stages() });
    throw error;
  }
}

type Stage = ReturnType<typeof createStageRunner>['run'];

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

/**
 * `files` with each kind and ID once, in the order first named: a file named again with the same bytes (an image two
 * courses show) is the same file; named again with other bytes, the compile fails.
 */
function eachOnce(files: readonly DeliveredFile[]): readonly DeliveredFile[] {
  const byName = new Map<string, DeliveredFile>();
  const conflicts: ContentLoadDiagnostic[] = [];
  for (const file of files) {
    const name = `${file.kind} ${file.id}`,
      first = byName.get(name);
    if (!first) byName.set(name, file);
    else if (!sameBytes(first.bytes, file.bytes))
      conflicts.push(
        Object.freeze({
          kind: 'input' as const,
          code: 'invalid_value',
          document: name,
          path: '',
          message: `${name} is compiled twice with different bytes`,
        }),
      );
  }
  if (conflicts.length) throw new ContentLoadError(conflicts);
  return Object.freeze([...byName.values()]);
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

async function compile(measured: boolean, stage: Stage, only: readonly string[] | null): Promise<CompiledContent> {
  // The files of a directory with an extension in a stage's store: each one's name, its path under `content/` and its
  // bytes.
  const read = async (from: ContentStore, directory: string, extension = '.json') => {
    const files = [];
    for (const name of await from.list(directory))
      if (name.endsWith(extension))
        files.push({
          name,
          id: name.slice(0, name.length - extension.length),
          bytes: await from.read(`${directory}/${name}`),
        });
    return files;
  };
  type Read = Awaited<ReturnType<typeof read>>;
  // Where each course and image lies: in its hand-made place or the originals', a stage of its own whose listings decide
  // it; a stage that reads a course or an image at its place reads this stage.
  const places = await stage('places', (from) => readContentPlaces(from));
  // Each document's file name is its manifest identity; catalogs admit these sources as delivery does.
  const sources = async (directory: string, files: Read) => {
    const result: DocumentSource[] = [];
    for (const file of files) {
      const document = `content/${directory}/${file.name}`;
      result.push(await authoredDocumentSource(file.id, document, parseJson(file.bytes, document)));
    }
    return result;
  };
  // The admitted documents of a directory, delivered as authored.
  const documents = async (from: ContentStore, directory: string) => sources(directory, await read(from, directory));
  const delivered = (kind: ContentKind, documents: readonly DocumentSource[]) =>
    documents.map((source) => deliveredFile(kind, source.id, encodeContentJson(source.value)));

  // The vehicle sprite sets, one document each, each admitted on its own and delivered as authored, and their facts
  // delivered in one index, which the game reads in their place until it draws a set.
  const sprites = await stage('sprites', async (from) => {
    const diagnostics: AdmissionDiagnostic<string>[] = [];
    const sets: Record<string, VehicleSpriteSet> = {},
      documents: Record<string, VehicleSpriteSetDocument> = {};
    const files: DeliveredFile[] = [];
    for (const file of await read(from, 'sprites')) {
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
    files.push(
      deliveredFile(
        'vehicle-sprite-index',
        VEHICLE_SPRITE_INDEX_ID,
        encodeContentJson(vehicleSpriteIndexDocument(sets)),
      ),
    );
    return {
      sprites: Object.freeze({
        sets: Object.freeze(sets),
        documents: Object.freeze(documents),
      }),
      files,
    };
  });

  // The text tiles are delivered as authored once admitted.
  const textTiles = await stage('text-tiles', async (from) => {
    const value = parseJson(await from.read('text-tiles/default.json'), 'content/text-tiles/default.json');
    requireLoaded(admit('content/text-tiles/default.json', () => compileTextTiles(value)));
    return [deliveredFile('image', TEXT_TILES_ID, encodeContentJson(value))];
  });

  // The screen pictures are delivered as authored once admitted; series name their images among them.
  const screenPictures = await stage('screen-pictures', async (from) => {
    const read = await documents(from, SCREEN_PICTURES_DIRECTORY);
    return { catalog: requireLoaded(compileScreenPictures(read)), files: delivered('screen-picture', read) };
  });

  const materials = await stage('materials', async (from) => {
    const read = await documents(from, 'materials');
    return { catalog: requireLoaded(compileSurfaceMaterials(read)), files: delivered('material', read) };
  });
  const materialIds = () => materials.value.catalog.source.materials.map((material) => material.id);

  // A catalog material without a surface sound and a surface sound for an unknown material are rejected here.
  const surfaceSounds = await stage('surface-sounds', async (from) => {
    const read = await documents(from, 'surface-sounds');
    resolveSurfaceSoundRecords(requireLoaded(compileSurfaceSounds(read)), materialIds());
    return delivered('surface-sound', read);
  });

  // The puffs, admitted against the material catalog; their pictures are baked when the game loads.
  const puffs = await stage('puffs', async (from) => {
    const read = await documents(from, 'puffs');
    requireLoaded(compilePuffs(read, materialIds()));
    return delivered('puffs', read);
  });

  // The contact explosion: its script, an original's, and the pictures it names, each admitted as delivered.
  const explosions = await stage('contact-explosion', async (from) => {
    const scriptPath = explosionPath(CONTACT_EXPLOSION_SCRIPT),
      scriptValue = parseJson(await from.read(scriptPath), `content/${scriptPath}`),
      script = requireLoaded(admit(`content/${scriptPath}`, () => readExplosionScript(scriptValue)));
    const files = [deliveredFile('explosion', CONTACT_EXPLOSION_SCRIPT, encodeContentJson(scriptValue))];
    for (const name of explosionPictureNames(script)) {
      const path = imagePath(places.value, name),
        value = parseJson(await from.read(path), `content/${path}`);
      requireLoaded(admit(`content/${path}`, () => readCourseImage(value)));
      files.push(deliveredFile('explosion-picture', name, encodeContentJson(value)));
    }
    return files;
  });

  const audio = await stage('audio', async (from) => {
    const read = await documents(from, 'audio');
    return { settings: requireLoaded(compileAudioSettings(read)), files: delivered('audio', read) };
  });

  // Recordings are delivered as their authored bytes once admitted; music documents are admitted against them, with
  // titles that fit one line of the text grid.
  const recordings = await stage('recordings', async (from) => {
    const recordingSources: RecordingSource[] = [];
    for (const group of RECORDING_GROUPS)
      for (const name of await from.list(group)) {
        if (group === 'music' && name.endsWith('.json')) continue;
        recordingSources.push({
          id: recordingId(group, name.replace(/\.[^.]*$/, '')),
          path: `content/${group}/${name}`,
          bytes: await from.read(`${group}/${name}`),
        });
      }
    const admitted = requireLoaded(compileRecordings(recordingSources));
    const music = await documents(from, 'music');
    return {
      tracks: requireLoaded(compileMusicCatalog(music, TEXT_COLUMNS, admitted)),
      files: [
        ...recordingSources.map((source) => deliveredFile('recording', source.id, source.bytes)),
        ...delivered('music', music),
      ],
    };
  });

  const sounds = await stage('engine-sounds', async (from) => {
    const read = await documents(from, 'engine-sounds');
    return { catalog: requireLoaded(compileEngineSounds(read)), files: delivered('engine-sound', read) };
  });

  const definitions = await stage('definitions', async (from) => {
    // A tune is made complete here: the catalog and delivery see complete mechanics alone.
    const vehicles = requireLoaded(await completeVehicleMechanics(await documents(from, 'vehicles'))),
      listings = await documents(from, 'vehicle-listings'),
      driving = await documents(from, 'driving');
    const value = requireLoaded(
      compileVehicleDefinitions(
        spriteFactsOf(sprites.value.sprites.sets),
        sounds.value.catalog,
        driving,
        vehicles,
        listings,
      ),
    );
    return {
      definitions: value,
      files: [
        ...delivered('vehicle', vehicles),
        ...delivered('vehicle-listing', listings),
        ...delivered('driving', driving),
      ],
    };
  });

  // Each course is its own stage: its document, the images it reads and the materials. A course and its images are
  // delivered only once the course compiles.
  const courses: CompileStage<{ compiled: CompiledCourse; files: DeliveredFile[] }>[] = [];
  for (const [id, file] of places.value.courses) {
    if (only && !only.includes(id)) continue;
    courses.push(
      await stage(`course:${file}`, async (from) => {
        const path = `content/${file}`;
        const document = requireLoaded(readCourseDocumentBytes(await from.read(file), path));
        const prepared = await compileCourseImages(
          document,
          await readCourseImages(courseImageNames(document), (name) =>
            from.read(imagePath(places.value, name.slice(0, -'.json'.length))),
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
  // The compiled courses, read where they are used, so a stage that reads them records each.
  const compiledCourses = () => courses.map((course) => course.value.compiled);
  // A measurement job's selection stops here: it reads the definitions, the materials, the audio and its courses.
  if (only)
    return Object.freeze({
      files: Object.freeze([]),
      sprites: sprites.value.sprites,
      materials: materials.value.catalog,
      definitions: definitions.value.definitions,
      audio: audio.value.settings,
      courses: Object.freeze(compiledCourses()),
      unraisedCourseTexts: 0,
      unpicturedSeries: 0,
      seriesClasses: Object.freeze([]),
    });
  // The index takes each course's name and description from the course texts, which every course has an entry in, and
  // its race tracks from the course sounds naming it.
  const courseIndex = await stage('course-index', async (from) => {
    const document = `content/${COURSE_TEXTS_PATH}`;
    const value = parseJson(await from.read(COURSE_TEXTS_PATH), document);
    const texts = requireLoaded(
      admit(document, () =>
        courseTextsOf(
          readCourseTexts(value),
          compiledCourses().map((course) => course.id),
        ),
      ),
    );
    const trackIds = recordings.value.tracks.map((track) => track.id);
    const courseSounds = (await read(from, COURSE_SOUNDS_DIRECTORY)).map((file) => {
      const path = `content/${COURSE_SOUNDS_DIRECTORY}/${file.name}`;
      const parsed = parseJson(file.bytes, path);
      return requireLoaded(admit(path, () => readCourseSounds(parsed, trackIds)));
    });
    const raceTracks = requireLoaded(
      admit(`content/${COURSE_SOUNDS_DIRECTORY}`, () =>
        courseRaceTracks(
          courseSounds,
          compiledCourses().map((course) => course.id),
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
              texts.ordered.map((id) => compiledCourses().find((course) => course.id === id)!),
              texts.byCourse,
              raceTracks,
            ),
          ),
        ),
      ],
    };
  });

  // Every class is admitted against its compiled course.
  const series = await stage('series', async (from) => {
    const documents = await sources('series', await read(from, 'series', '.series.json'));
    const catalog = requireLoaded(
      compileSeriesCatalog(
        documents,
        compiledCourses().map((course) => course.id),
        definitions.value.definitions.vehicles,
        screenPictures.value.catalog,
        recordings.value.tracks,
      ),
    );
    const { vehicles } = definitions.value.definitions;
    // Every course is admitted against the vehicle catalog: its crossing cars' vehicles and colors.
    for (const course of compiledCourses())
      requireLoaded(admitCourseVehicles(course, vehicles, `content/${places.value.courses.get(course.id)!}`));
    // Every run the selection offers is admitted as a run admits it: each class on each course it offers (its own,
    // or every course), with each vehicle it offers (`classVehicles`) in each color the player may choose, in RACE
    // and, on a class of its own courses, TIME ATTACK. Each class on each course is published with every vehicle it
    // offers there.
    const seriesClasses = catalog.series.flatMap((series) => {
      const source = documents.find((s) => s.id === series.id)!;
      return series.classes.flatMap((named, index) => {
        const roads = runsAnyCourse(named)
          ? compiledCourses()
          : named.courses.map((road) => compiledCourses().find((c) => c.id === road.course)!);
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
  });

  // The front end's selection is admitted against the series, the screen pictures, the tracks and the courses.
  const frontEnd = await stage('front-end', async (from) => {
    const read = await documents(from, FRONT_END_DIRECTORY);
    const selection = requireLoaded(
      compileFrontEndSelectionSources(
        read,
        series.value.catalog,
        screenPictures.value.catalog,
        recordings.value.tracks,
      ),
    );
    return { unpictured: selection.unpictured, files: delivered('front-end', read) };
  });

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
    const products = await stage('measured', (from) =>
      measuredFiles(
        from,
        definitions.value.definitions,
        audio.value.settings,
        series.value.seriesClasses,
        compiledCourses(),
      ),
    );
    files.push(...products.value);
  }
  return Object.freeze({
    files: eachOnce(files),
    sprites: sprites.value.sprites,
    materials: materials.value.catalog,
    definitions: definitions.value.definitions,
    audio: audio.value.settings,
    courses: Object.freeze(compiledCourses()),
    unraisedCourseTexts: courseIndex.value.unraised,
    unpicturedSeries: frontEnd.value.unpictured,
    seriesClasses: series.value.seriesClasses,
  });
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
    vehicleSha256.set(entry.compiledVehicle.id, await runVehicleSha256(createRunVehicle(entry, definitions.driving)));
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
    const identities = (ids: readonly string[]) =>
      ids.map((vehicleId) => ({ vehicleId, vehicleSha256: vehicleSha256.get(vehicleId)! }));
    const saved = readSavedReferenceTimes(
      course,
      referenceSha256,
      identities(crossingVehicleIds(course)),
      identities(vehicles),
      await savedJson(path),
      `content/${path}`,
    );
    times.set(course.id, requireLoaded(saved.whole));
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
