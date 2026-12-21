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
  classVehicles,
  compileSeriesCatalog,
  runsAnyCourse,
  type CompiledSeries,
  type SeriesClass,
} from '../../src/content/series-catalog.js';
import { admitCourseVehicles } from '../../src/content/course-vehicles.js';
import { classSessions, planRun, type Session } from '../../src/race/run-plan.js';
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
import type { VehicleSpriteSet } from '../../src/vehicle/vehicle-sprite-set.js';
import type { AdmissionDiagnostic } from '../../src/core/admission.js';
import {
  CONTACT_EXPLOSION_SCRIPT,
  explosionPictureNames,
  readExplosionScript,
} from '../../src/content/contact-explosion-pictures.js';
import { admit } from '../../src/core/admission.js';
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
import { REFERENCE_RUN } from './reference-run.js';
import { RACING_LINE_PROCEDURE } from './racing-line.js';
import { courseReferenceTimesProduct } from './course-reference.js';
import { racingLinesSha256 } from '../../src/content/racing-line.js';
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
import { explosionPath, imagePath, readContentPlaces, type ContentPlaces } from './content-places.js';
import { createStageRunner, type CompileStage, type CompileStages } from './compile-stages.js';

/** One delivered file: its manifest kind and ID and its exact bytes, which callers read and never modify. */
export interface DeliveredFile {
  readonly kind: ContentKind;
  readonly id: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/** What a run reads, and a measurement measures with: the materials, the vehicles, the sound settings and courses. */
export interface RunInputs {
  readonly materials: SurfaceMaterialCatalog;
  readonly definitions: VehicleDefinitions;
  /** The game-wide sound settings, which the engine loudness is measured with. */
  readonly audio: CompiledAudioSettings;
  readonly courses: readonly CompiledCourse[];
}

/**
 * The content compiled short of its measured products: every course, the series and the front end admitted, and every
 * delivered file but the measured products. Tools that make the measured products, or do not read them, work on it; the
 * game cannot run on its files alone until the measured products join them (`DeliveredContent`).
 */
export interface CompiledContent extends RunInputs {
  /** Every delivered file but the measured products, each kind and ID once: courses share their images. */
  readonly files: readonly DeliveredFile[];
  /** The vehicle sprite sets: admitted, and each set's admitted document by name. */
  readonly sprites: {
    readonly sets: VehicleSpriteSets;
    readonly documents: Readonly<Record<string, VehicleSpriteSetDocument>>;
  };
  /** How many course texts name a course not yet raised. */
  readonly unraisedCourseTexts: number;
  /** Each class on each course it offers, with what its RACE plans there and the vehicles it offers. */
  readonly seriesClasses: readonly { readonly course: CompiledCourse; readonly settings: OfferedRuns }[];
}

/** The content as delivered: compiled, and every delivered file in delivery order, the saved measured products' too. */
export interface DeliveredContent {
  readonly content: CompiledContent;
  readonly files: readonly DeliveredFile[];
}

export type { CompileStages } from './compile-stages.js';

/** A class's runs on a course: its series and ID, its laps and clock there, and the sessions and vehicles it offers. */
export interface OfferedRuns {
  readonly series: CompiledSeries;
  readonly classId: string;
  readonly sessions: readonly Session[];
  readonly laps: number;
  readonly timeMargin: number | null;
  readonly vehicles: readonly string[];
}

/** A compile's product or the diagnostics that ended it, with the stages that completed, for `previous`. */
export type Compilation<T> = (
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly diagnostics: readonly ContentLoadDiagnostic[] }
) & { readonly stages: CompileStages };

/** A delivery's compile; one its measured products ended still holds the content compiled short of them. */
export type DeliveryCompilation = Compilation<DeliveredContent> & { readonly content: CompiledContent | null };

/**
 * A compile's stages: given a `previous` compilation, a stage whose record is unchanged takes its earlier result
 * instead of running again, so the products equal those of a compile without it; reused products are shared between
 * the compilations.
 */
export interface CompileOptions {
  readonly previous?: { readonly stages: CompileStages };
}

/**
 * The authoring core. Each step admits its documents as delivery does and takes only the earlier products it reads:
 *
 * 1. what a run reads (`compileRunInputs`): the vehicle sprite sets, the materials, the audio settings, the engine
 *    sounds, the vehicle and driving definitions, and courses with their images;
 * 2. the content (`compileContent`): besides, the text tiles, screen pictures, surface sounds, puffs, the contact
 *    explosion, recordings and music, every course, the course index, the series and the front end's selection;
 * 3. its delivery (`deliverContent`): besides, the measured products, from the saved measurements, which must be
 *    current.
 *
 * Each stage, and each course on its own, reads the store through a record of what it read (`createStageRunner`), and
 * a later compile reuses what is unchanged (`CompileOptions`). An expected content error ends compilation with its
 * diagnostics and no product; other failures, store reads included, propagate.
 */
export async function compileContent(store: ContentStore, { previous }: CompileOptions = {}) {
  return compiling(store, previous, async (stage) => (await contentSteps(stage)).content);
}

/** What a run of `courses` reads, the vehicles' catalogs with them; a measurement job compiles only this. */
export async function compileRunInputs(store: ContentStore, courses: readonly string[]) {
  return compiling(store, undefined, async (stage): Promise<RunInputs> => {
    const run = await runSteps(stage, courses);
    return Object.freeze({
      materials: run.materials.value.catalog,
      definitions: run.definitions.value.definitions,
      audio: run.audio.value.settings,
      courses: Object.freeze(run.courses.map((course) => course.value.compiled)),
    });
  });
}

/** The content and its delivered files, the saved measured products' included. */
export async function deliverContent(
  store: ContentStore,
  { previous }: CompileOptions = {},
): Promise<DeliveryCompilation> {
  // Set once the content compiles, and so held by a delivery its measured products end.
  let content = null as CompiledContent | null;
  const delivery = await compiling(store, previous, async (stage): Promise<DeliveredContent> => {
    const { run, offered, content: compiled } = await contentSteps(stage);
    content = compiled;
    // Read through the stages, so that the measured products' stage records those it reads.
    const measured = await stage('measured', (from) =>
      measuredFiles(
        from,
        run.definitions.value.definitions,
        run.audio.value.settings,
        offered.series.value.seriesClasses,
        run.courses.map((course) => course.value.compiled),
      ),
    );
    return Object.freeze({ content: compiled, files: eachOnce([...compiled.files, ...measured.value]) });
  });
  return Object.freeze({ ...delivery, content });
}

type Stage = ReturnType<typeof createStageRunner>['run'];

/** `steps` run on the stages of one compile; an expected content error is its diagnostics. */
async function compiling<T>(
  store: ContentStore,
  previous: CompileOptions['previous'],
  steps: (stage: Stage) => Promise<T>,
): Promise<Compilation<T>> {
  const stages = createStageRunner(previous?.stages, store);
  try {
    return Object.freeze({ ok: true as const, value: await steps(stages.run), stages: stages.stages() });
  } catch (error) {
    if (error instanceof ContentLoadError)
      return Object.freeze({ ok: false as const, diagnostics: error.diagnostics, stages: stages.stages() });
    if (error instanceof CourseAssetError)
      return Object.freeze({ ...courseFailures([error]), stages: stages.stages() });
    throw error;
  }
}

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

/** The files of a directory with an extension: each one's name, its ID (the name without it) and its bytes. */
async function read(from: ContentStore, directory: string, extension = '.json') {
  const files = [];
  for (const name of await from.list(directory))
    if (name.endsWith(extension))
      files.push({
        name,
        id: name.slice(0, name.length - extension.length),
        bytes: await from.read(`${directory}/${name}`),
      });
  return files;
}

/** Each document's file name is its manifest identity; catalogs admit these sources as delivery does. */
async function sources(directory: string, files: Awaited<ReturnType<typeof read>>) {
  const result: DocumentSource[] = [];
  for (const file of files) {
    const document = `content/${directory}/${file.name}`;
    result.push(await authoredDocumentSource(file.id, document, parseJson(file.bytes, document)));
  }
  return result;
}

/** The admitted documents of a directory. */
const documents = async (from: ContentStore, directory: string) => sources(directory, await read(from, directory));

/** Documents delivered as authored. */
const delivered = (kind: ContentKind, documents: readonly DocumentSource[]) =>
  documents.map((source) => deliveredFile(kind, source.id, encodeContentJson(source.value)));

/** What a run of the courses `only` (null: every course) reads, each a stage of its own. */
async function runSteps(stage: Stage, only: readonly string[] | null) {
  // Where each course and image lies: in its hand-made place or the originals', a stage of its own whose listings decide
  // it; a stage that reads a course or an image at its place reads this stage.
  const places = await stage('places', (from) => readContentPlaces(from));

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
      sprites: Object.freeze({ sets: Object.freeze(sets), documents: Object.freeze(documents) }),
      files,
    };
  });

  const materials = await stage('materials', async (from) => {
    const read = await documents(from, 'materials');
    return { catalog: requireLoaded(compileSurfaceMaterials(read)), files: delivered('material', read) };
  });

  const audio = await stage('audio', async (from) => {
    const read = await documents(from, 'audio');
    return { settings: requireLoaded(compileAudioSettings(read)), files: delivered('audio', read) };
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
  return { places, sprites, materials, audio, sounds, definitions, courses };
}

/**
 * What the game shows and plays beside a run, admitted against the materials: the text tiles, the screen pictures,
 * the surface sounds, the puffs, the contact explosion, and the recordings and music.
 */
async function presentationSteps(
  stage: Stage,
  places: CompileStage<ContentPlaces>,
  materials: CompileStage<{ catalog: SurfaceMaterialCatalog }>,
) {
  const materialIds = () => materials.value.catalog.source.materials.map((material) => material.id);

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
  return { textTiles, screenPictures, surfaceSounds, puffs, explosions, recordings };
}

/**
 * What the front end offers, over the compiled courses: the course index, the series with every run they offer
 * admitted, and the front end's selection.
 */
async function selectionSteps(
  stage: Stage,
  { places, definitions, courses }: Awaited<ReturnType<typeof runSteps>>,
  { screenPictures, recordings }: Awaited<ReturnType<typeof presentationSteps>>,
) {
  // The compiled courses, read where they are used, so a stage that reads them records each.
  const compiledCourses = () => courses.map((course) => course.value.compiled);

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
    // Every run the selection offers is planned as a run plans it (`planRun`): each class on each course it offers
    // (its own, or every course), with each vehicle it offers (`classVehicles`), in RACE and, on a class of its own
    // courses, TIME ATTACK. Each class on each course is published with what its RACE plans and the vehicles it offers.
    const seriesClasses = catalog.series.flatMap((series) => {
      const source = documents.find((s) => s.id === series.id)!;
      return series.classes.flatMap((named) => {
        const roads = runsAnyCourse(named)
          ? compiledCourses()
          : named.courses.map((road) => compiledCourses().find((c) => c.id === road.course)!);
        return roads.map((course) => {
          const offered = classVehicles(named, vehicles).map((vehicle) => vehicle.compiledVehicle.id);
          const [plan] = offered.map((vehicleId) => planOfferedRuns(named, course, vehicleId, vehicles, source.path));
          const settings: OfferedRuns = Object.freeze({
            series,
            classId: named.id,
            sessions: classSessions(named),
            laps: plan!.laps!,
            timeMargin: plan!.timeMargin,
            vehicles: Object.freeze(offered),
          });
          return Object.freeze({ course, settings });
        });
      });
    });
    return { catalog, seriesClasses: Object.freeze(seriesClasses), files: delivered('series', documents) };
  });

  // The front end's selection is admitted against the series, the screen pictures, the tracks and the courses.
  const frontEnd = await stage('front-end', async (from) => {
    const read = await documents(from, FRONT_END_DIRECTORY);
    requireLoaded(
      compileFrontEndSelectionSources(
        read,
        series.value.catalog,
        screenPictures.value.catalog,
        recordings.value.tracks,
      ),
    );
    return { files: delivered('front-end', read) };
  });
  return { courseIndex, series, frontEnd };
}

/**
 * The content, short of its measured products: a run's inputs for every course, its presentation and selection; with
 * the stages of the run's inputs and the selection, which the measured products read.
 */
async function contentSteps(stage: Stage) {
  const run = await runSteps(stage, null);
  const shown = await presentationSteps(stage, run.places, run.materials);
  const offered = await selectionSteps(stage, run, shown);
  const content: CompiledContent = Object.freeze({
    files: eachOnce([
      ...run.sprites.value.files,
      ...shown.textTiles.value,
      ...shown.screenPictures.value.files,
      ...run.materials.value.files,
      ...shown.surfaceSounds.value,
      ...shown.puffs.value,
      ...shown.explosions.value,
      ...run.audio.value.files,
      ...shown.recordings.value.files,
      ...run.sounds.value.files,
      ...run.definitions.value.files,
      ...run.courses.flatMap((course) => course.value.files),
      ...offered.courseIndex.value.files,
      ...offered.series.value.files,
      ...offered.frontEnd.value.files,
    ]),
    sprites: run.sprites.value.sprites,
    materials: run.materials.value.catalog,
    definitions: run.definitions.value.definitions,
    audio: run.audio.value.settings,
    courses: Object.freeze(run.courses.map((course) => course.value.compiled)),
    unraisedCourseTexts: offered.courseIndex.value.unraised,
    seriesClasses: offered.series.value.seriesClasses,
  });
  return { run, offered, content };
}

/**
 * The runs of class `named` on `course` in `vehicleId` (`planRun`), in RACE and, on a class of its own courses, TIME
 * ATTACK, each in the run's own color: the player's color is a choice of the run's vehicle's colors, which no plan
 * reads otherwise. Its RACE plan.
 */
function planOfferedRuns(
  named: SeriesClass,
  course: CompiledCourse,
  vehicleId: string,
  vehicles: readonly CompiledVehicleDefinition[],
  document: string,
) {
  const [race] = classSessions(named).map((session) =>
    requireLoaded(planRun({ runClass: named, session, vehicleId, color: null }, course, vehicles, document)),
  );
  return race!;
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
  const referenceSha256 = await procedureSha256(REFERENCE_RUN);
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
      await engineLoudnessSources(definitions.vehicles, audio.control),
      `content/${ENGINE_LOUDNESS_PATH}`,
      {
        procedureSha256: await engineLoudnessProcedureSha256(),
        mismatch: staleMeasurement,
      },
    ).whole,
  );
  add('engine-loudness', ENGINE_LOUDNESS_ID, encodeContentJson(loudness));
  const lineSha256 = await procedureSha256(RACING_LINE_PROCEDURE);
  const catalog = definitions.vehicles.map((entry) => entry.compiledVehicle.id);
  // The identity of each course's racing lines, which its reference runs drove.
  const linesSha256 = new Map<CompiledCourse, string>();
  for (const course of compiledCourses) {
    const path = racingLinePath(course.id);
    const timing = racingLineVehicles(course.id, seriesClasses, catalog).map((vehicleId) => ({
      vehicleId,
      vehicleSha256: vehicleSha256.get(vehicleId)!,
    }));
    const lines = requireLoaded(
      readSavedRacingLines(course, lineSha256, timing, await savedJson(path), `content/${path}`),
    );
    linesSha256.set(course, await racingLinesSha256(lines));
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
      linesSha256.get(course)!,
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
