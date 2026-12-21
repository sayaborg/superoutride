import { halveRgb555Pixels } from '../image/rgb555.js';
import { UNWRITTEN } from '../view/software-surface.js';
import type { CourseIndex } from '../content/course-index.js';
import { courseRouteLinks } from '../course/compiler/course-routes.js';
import type { ContentDelivery } from '../content/content-delivery.js';
import type { CameraDefinition, CameraState } from '../view/camera.js';
import { STEPS_PER_SECOND } from '../race/fixed-step.js';
import type { SlowDownUtilizations } from '../race/slow-down.js';
import { createVehicleSprites } from '../view/vehicle-sprites.js';
import type { PageSpriteSets } from './page-sprite-sets.js';
import type { BrowserDrivingShell } from './driving-shell.js';
import { mountRunDevControls } from './run-controls.js';
import { createDrivingLifecycle } from './driving-lifecycle.js';
import { createCameraRig } from '../view/camera.js';
import { loadDeliveredCourse } from '../content/load-delivered-course.js';
import type { loadVehicleDefinitions } from '../content/vehicle-catalog.js';
import { createCourseRace } from '../race/course-race.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import { runResult } from './run-result.js';
import { writeHud } from './run-hud.js';
import type { TextLayer } from '../view/text-layer.js';
import { drawRivalMarker, markerWord } from '../view/rival-marker.js';
import type { createCoursePerformanceHud } from './course-performance-hud.js';
import { prepareRun } from '../race/run-preparation.js';
import {
  courseOffer,
  classOnCourse,
  loadSeriesClass,
  type CourseClass,
  type loadSeriesCatalog,
  type SeriesClass,
} from '../content/series-catalog.js';
import type { RunVehicle } from '../content/run-vehicle.js';
import { rulesRequest, SESSION_NAMES, type RunRequest } from './run-request.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import { createCourseScene } from '../view/course-scene.js';
import { createRenderMeasurements } from '../view/renderer.js';
import type { RunFrame, RunScreenState } from './run-screen.js';
import { drawVehicleLeanDebug } from './debug/vehicle-lean-debug.js';
import type { loadSurfaceMaterials } from '../content/surface-material-catalog.js';
import { compileRunConfiguration, type RunConfiguration } from '../race/run-configuration.js';
import { aloneClass } from '../race/run-setup.js';
import type { createRaceSprites, DrawnVehicle } from '../view/race-sprites.js';
import type { CompiledPuffs, PuffDocument } from '../content/puff-catalog.js';
import { createPuffs } from '../view/puffs.js';
import { createWeather } from '../view/weather.js';
import type { CourseSprite } from '../view/course-sprite.js';
import type { PlayerRecord } from './player-record.js';
import { createRunRecords, type RecordSelection } from './run-records.js';
import { createRunMessages } from './run-messages.js';
import type { MusicCatalog } from '../content/recording-catalog.js';
import { createRunMusic } from './run-music.js';
import { createRunEffects } from './run-effects.js';
import type { WorkSlices } from '../core/work-slices.js';
import { createContactExplosionSprites, explosionShowsVehicle } from '../view/contact-explosion-sprites.js';
import type { ContactExplosion } from '../content/contact-explosion-pictures.js';
import { contactResponseStopped } from '../race/contact-response.js';
import type { RaceStatus } from '../race/course-race.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';

/** What an onlooker of a watched run sees after each of its steps. */
export interface RunSight {
  readonly status: RaceStatus;
  /** The player's vehicle, which its run driver drives. */
  readonly shown: { readonly course: { readonly s: number; readonly l: number } };
  /** The race line the player crosses next, and whether it finishes there; null when none is left. */
  readonly next: { readonly s: number; readonly finish: boolean } | null;
  /** The rearmost competitor's route station. */
  readonly rearmost: number;
  /** The run's world, and the first route station resident in it. */
  readonly world: { readonly coordinates: PlanCoordinateReader; readonly height: ProfileReader };
  readonly retainedFrom: number;
}
/**
 * An onlooker's choice, after each step, of the camera the run is seen through: a camera of its own, from which the
 * player is drawn as any other vehicle is, or null for the player's camera, which draws the player as a played run does.
 */
export type RunLook = (sight: RunSight) => CameraState | null;

/** The one run the page drives: its fixed step, its frame, its result and its disposal. */
export interface Run extends RunFrame {
  /** One fixed step; a watched run's onlooker `look`s after it. */
  tick(look?: RunLook): void;
  /** The course the run is on. */
  readonly course: CompiledCourse;
  dispose(): void;
}
/** The page-lifetime objects a run is assembled from and drives; the composition root supplies them. */
export interface RunPage {
  readonly content: ContentDelivery;
  readonly materials: Awaited<ReturnType<typeof loadSurfaceMaterials>>;
  readonly series: Awaited<ReturnType<typeof loadSeriesCatalog>>;
  /** The course index, whose display names the HUD shows. */
  readonly courses: CourseIndex;
  /** The delivered tracks; a run plays its request's. */
  readonly music: MusicCatalog;
  readonly vehicles: Awaited<ReturnType<typeof loadVehicleDefinitions>>['vehicles'];
  readonly driving: Awaited<ReturnType<typeof loadVehicleDefinitions>>['driving'];
  /** The vehicles' sprite sets, by set ID: a run reads its vehicles' before it is built, and its pictures draw them. */
  readonly spriteSets: Pick<PageSpriteSets, 'of' | 'read'>;
  readonly raceSprites: ReturnType<typeof createRaceSprites>;
  /** The puffs' document and pictures, loaded once. */
  readonly puffs: CompiledPuffs;
  /** The contact explosion's script and pictures, loaded once. */
  readonly explosion: ContactExplosion;
  /** The puff records new puffs are thrown with: the delivered document's until DEV's PUFFS changes them. */
  puffRecords(): PuffDocument;
  readonly shell: BrowserDrivingShell;
  /** The DEV performance HUD; null without DEV. */
  readonly performanceHud: ReturnType<typeof createCoursePerformanceHud> | null;
  /** `dev=1`: the run builds its DEV controls and draws the bike lean indicator. */
  readonly dev: boolean;
  /** The player record, which a TIME ATTACK run's records update. */
  readonly player: PlayerRecord;
  /** Each catalog vehicle's identity (`runVehicleSha256`), which records are kept against. */
  readonly vehicleSha256: ReadonlyMap<string, string>;
  /** The camera definition in use. */
  cameraDefinition(): CameraDefinition;
  /** The DEV RESULT delay in use. */
  resultDelaySeconds(): number;
  /** The SLOW DOWN stages' utilizations in use: the owner's until DEV changes them. */
  slowDownUtilizations(): SlowDownUtilizations;
  /** The safety net's progress count in seconds: the owner's until DEV changes it. */
  progressSeconds(): number;
  /** A new run seed; only the composition root draws randomness. */
  drawSeed(): number;
  /** New slices for a run's loading work, which yield to the page's frame loop between them. */
  workSlices(): WorkSlices;
}

/** What a run's assembly reports while it loads: the PRE-RACE card's progress and facts. */
export interface RunAssemblyReport {
  /** The share of the run's loading done, 0 to 1. */
  progress(fraction: number): void;
  /** The run is known: the player's start slot and field, and READY's record. */
  prepared(facts: {
    readonly field: number;
    readonly bikes: boolean;
    readonly slot: number;
    /** READY's record in milliseconds; null when none yet, undefined when the run keeps none (all but TIME ATTACK). */
    readonly best: number | null | undefined;
  }): void;
}

/**
 * The watched runs' compiled courses: a watched run holds its course's compilation while it lives, so the runs of one
 * course compile it once, and a course no held run uses is released. A course that failed to load is loaded again by
 * the next run that asks for it.
 */
export function createWatchedCourses() {
  const courses = new Map<string, { readonly compiling: Promise<CompiledCourse>; holders: number }>();
  return Object.freeze({
    /** Hold the course `id`, compiled by `load` unless a held run's compilation is shared; release it once. */
    hold(id: string, load: () => Promise<CompiledCourse>) {
      let entry = courses.get(id);
      if (!entry) {
        const created = { compiling: load(), holders: 0 };
        courses.set(id, created);
        created.compiling.catch(() => {
          if (courses.get(id) === created) courses.delete(id);
        });
        entry = created;
      }
      entry.holders++;
      let released = false;
      const held = entry;
      return Object.freeze({
        compiling: held.compiling,
        release() {
          if (released) return;
          released = true;
          if (--held.holders === 0 && courses.get(id) === held) courses.delete(id);
        },
      });
    },
  });
}
/**
 * The watched runs' courses, when a run is watched: no player input reaches it (the player's run driver drives), it
 * sounds, shows and records nothing, and an onlooker chooses the camera it is drawn through.
 */
export type WatchedCourses = ReturnType<typeof createWatchedCourses>;

/** Shares of a run's loading: its course's files, then the course compiled, then its run prepared. */
const LOADING_SHARES = Object.freeze({ files: 0.7, compiled: 0.8, prepared: 0.9 });

/**
 * Assemble the player's run for `request`, started at once: the run lifetime of the course, its run settings, field,
 * products and scene, the player's sprites and camera, and the run's DEV controls. `state` is its run screen's state,
 * which the run's DEV controls and race end change; `report` follows its loading. The run belongs to its requester
 * until handed over (`handOver`); a failed assembly holds nothing.
 */
export function assemblePlayedRun(
  page: RunPage,
  request: RunRequest,
  state: RunScreenState,
  report: RunAssemblyReport,
): Promise<Run> {
  return assembleRun(page, request, state, report, null);
}

/**
 * Assemble a watched run for `request` (the attract demo's), started at once, holding its course among `courses`
 * while it lives; as `assemblePlayedRun` otherwise.
 */
export function assembleWatchedRun(
  page: RunPage,
  request: RunRequest,
  state: RunScreenState,
  courses: WatchedCourses,
): Promise<Run> {
  return assembleRun(page, request, state, null, courses);
}

/** A played run reports its loading; a watched one holds its course among the watched runs' courses. */
async function assembleRun(
  page: RunPage,
  request: RunRequest,
  state: RunScreenState,
  report: RunAssemblyReport | null,
  watched: WatchedCourses | null,
): Promise<Run> {
  const { content, materials, series } = page;
  // A run drives its class on the course it names: one of the class's, or any for a class of any course.
  const named = series.seriesClass(request.seriesId, request.classId);
  if (!named) throw new RangeError(`Unknown class ${request.classId} of series ${request.seriesId}`);
  const courseId = request.courseId;
  courseOffer(named, courseId);
  const load = () =>
    loadDeliveredCourse(
      content,
      courseId,
      materials,
      (bytes, total) => report?.progress((LOADING_SHARES.files * bytes) / total),
      {
        slices: page.workSlices(),
        compiled: (fraction) =>
          report?.progress(LOADING_SHARES.files + (LOADING_SHARES.compiled - LOADING_SHARES.files) * fraction),
      },
    );
  // A watched run holds its course while it lives.
  const held = watched?.hold(courseId, load) ?? null;
  try {
    const run = await assembleCourseRun(page, request, state, report, held?.compiling ?? load(), named, held !== null);
    if (!held) return run;
    return Object.freeze({
      ...run,
      dispose() {
        run.dispose();
        held.release();
      },
    });
  } catch (error) {
    held?.release();
    throw error;
  }
}

/** The rest of `assembleRun` once its course is compiling: the run on that course. */
async function assembleCourseRun(
  page: RunPage,
  request: RunRequest,
  state: RunScreenState,
  report: RunAssemblyReport | null,
  compiling: Promise<CompiledCourse>,
  named: SeriesClass,
  watched: boolean,
): Promise<Run> {
  const { content, vehicles, driving, raceSprites, shell } = page;
  // A watched run touches no page state: it reads no driving input and reports to no DEV display.
  const performanceHud = watched ? null : page.performanceHud;
  const course = await compiling;
  report?.progress(LOADING_SHARES.compiled);
  const runClass = loadSeriesClass(
    content,
    classOnCourse(named, course, request.vehicleId, vehicles),
    course,
    vehicles,
  );
  // The run's track, which the request names among the delivered tracks; MUSIC OFF has none.
  const track = request.track === null ? null : page.music.find((t) => t.id === request.track);
  if (track === undefined) throw new RangeError(`Unknown track ${request.track}`);
  // The one path from a request to a run: its admission and the products it needs, loaded once.
  const prepared = await prepareRun(content, { vehicles, driving }, course, runClass, rulesRequest(request));
  const settings = prepared.configuration;
  const { vehicle } = prepared;
  const entry = vehicle.vehicleDefinition;
  // What a TIME ATTACK run records against: its class on its course; other runs record nothing.
  const selection: RecordSelection | null =
    settings.mode === 'TIME_ATTACK' && !watched
      ? {
          seriesId: runClass!.series.id,
          classId: runClass!.id,
          courseId: course.id,
          courseSha256: course.identity.buildSha256,
          vehicleSha256: page.vehicleSha256,
          goals: course.gates.intervals.flatMap((interval) => (interval.finish ? [interval.finish.id] : [])),
          vehicleId: settings.vehicleId,
          circuit: course.type === 'CIRCUIT',
        }
      : null;
  /**
   * The one assembly of a run, its scene (with a new Route runtime) and its race. The run's start and every
   * DEV tuning rebuild pass through it; the page's devices persist.
   */
  const build = (
    tuned: {
      readonly vehicle: RunVehicle;
      readonly runClass: CourseClass;
      readonly configuration: RunConfiguration;
    } | null,
  ) => {
    // The composition root alone draws randomness: every assembly, a DEV rebuild included, takes a new seed from it.
    const setup = prepared.resolve(page.drawSeed(), tuned);
    // A watched run's onlooker also looks back, so its window keeps the drawing depth behind the field. Its course
    // pictures are drawn by the player's COURSE PICTURES, read once as the camera is.
    const scene = createCourseScene(course.entry, course.gates, vehicles, watched, page.player.settings.coursePictures);
    // The player drives by its own steering rule for the vehicle's form, read once as the camera's is.
    const race = createCourseRace({
      setup,
      runtime: scene.runtime,
      playerSteering: page.player.settings.steering[entry.listing.form],
      slowDownUtilizations: page.slowDownUtilizations(),
      progressSeconds: page.progressSeconds(),
    });
    // The run's records; a DEV-tuned run compares with and records nothing.
    const records = selection && !tuned ? createRunRecords(page.player, selection) : null;
    const messages = createRunMessages(setup.entries);
    // The observer's puffs on this run's Route.
    const puffs = createPuffs(page.puffs, vehicles, page.puffRecords);
    // The weather's particles on this run's Route.
    const weather = createWeather();
    return { setup, scene, race, records, messages, puffs, weather };
  };
  // The sprite sets of every vehicle the run may draw.
  await page.spriteSets.read(
    prepared.vehicleIds.map((id) => vehicles.find((v) => v.compiledVehicle.id === id)!.spriteSet.id),
  );
  let active = build(null);
  report?.progress(LOADING_SHARES.prepared);
  // The player's color is resolved with the run; a DEV rebuild keeps it.
  const sprites = createVehicleSprites(page.spriteSets.of(entry.spriteSet.id), active.setup.entries[0]!.color);
  const lifecycle = createDrivingLifecycle(createCameraRig(), {
    world: () => active.scene.world,
    cameraDefinition: page.cameraDefinition,
    observation: () => active.race.observe().player,
    yawSource: page.player.settings.cameras[entry.listing.form],
  });
  // The onlooker's camera of the latest step; null for the player's, as a played run is always seen.
  let onlooker: CameraState | null = null;
  // Every run shares the compiled course's ground, so its maximum is derived once.
  performanceHud?.setCourse({
    maxActiveStrips: Math.max(
      ...course.sections.flatMap((section) =>
        [section.appearance.color, ...section.appearance.under.map((band) => band.color)].map(
          (ground) => ground.metrics.maxActiveStrips,
        ),
      ),
    ),
  });
  // Fixed steps since the run's ending, which RESULT waits on.
  let afterEndingSteps = 0;
  const music = createRunMusic(shell, track);
  const effects = createRunEffects((effect) => shell.playRecording(`effects/${effect}`, 'effects'));
  // The goal the course's route reaches: the last FINISH along it. The records read it when they need it.
  const finishes = new Map(
    course.gates.intervals.flatMap((interval) => (interval.finish ? [[interval.section, interval.finish.id]] : [])),
  );
  const goal = [course.entry, ...courseRouteLinks(course.entry, course.type).map((link) => link.to.section)].reduce<
    string | null
  >((found, section) => finishes.get(section) ?? found, null);
  const routeGoal = (): string | null => goal;
  // The PRE-RACE card's facts: the field, the player's slot on its grid and the record READY shows.
  if (report) {
    const { entries } = active.setup;
    const slot = entries[0]!.slot!;
    const grid = course.gates.bikeGrid?.includes(slot) ? course.gates.bikeGrid : course.gates.grid;
    report.prepared({
      field: entries.length,
      bikes: entries.every((e) => e.vehicle.vehicleDefinition.listing.form === 'bike'),
      slot: grid.indexOf(slot) + 1,
      best: active.records ? (active.records.shown?.timeMs ?? null) : undefined,
    });
  }
  // DEV only: the frame's render measurements and the performance HUD's timings; the product path takes neither.
  const measurements = page.dev ? createRenderMeasurements() : null;
  // Every vehicle of a step, reused step to step.
  const stepVehicles: CompetitorObservation[] = [];
  const tick = (look?: RunLook) => {
    const started = performanceHud ? performance.now() : 0;
    const { race } = active;
    // A watched run takes no input: the player's run driver drives, and nothing sounds or is recorded.
    const step = race.advance(watched ? null : shell.inputManager.sample());
    lifecycle.update(step.recovered);
    // Every vehicle within the drawing depth throws its puffs, as the camera of this step sees it.
    const observed = race.observe();
    stepVehicles.length = 0;
    stepVehicles.push(observed.player, ...observed.rivals, ...observed.traffic);
    onlooker =
      look?.({
        status: race.outcome.status,
        shown: observed.player,
        next: race.player.progress.next,
        rearmost: Math.min(observed.player.course.s, ...observed.rivals.map((rival) => rival.course.s)),
        world: active.scene.world,
        retainedFrom: active.scene.runtime.window.occurrences[0]!.start,
      }) ?? null;
    active.puffs.advance(stepVehicles, onlooker ?? lifecycle.camera, active.scene);
    active.weather.advance();
    // A lap that set a record sounds NEW RECORD as it completes.
    if (active.records?.step(race.events, race.player.id, routeGoal)) effects.newRecord();
    active.messages.step(race.presenceEvents);
    if (!watched) {
      effects.step(race, race, observed.player.contactResponse.sequence);
      // Each contact of the player's that began in the step sounds once, as it begins.
      if (!contactResponseStopped(observed.player.contactResponse))
        for (const start of race.playerContacts.starts) shell.playImpact(start.counterpart, start.work);
      performanceHud?.step(performance.now() - started);
    }
    if (race.outcome.status === 'GOAL' || race.outcome.status === 'GAME_OVER') {
      if (afterEndingSteps >= Math.round(page.resultDelaySeconds() * STEPS_PER_SECOND)) {
        state.finish();
        if (!watched) effects.result(active.records?.outcome().newRecord ?? false);
      } else afterEndingSteps += 1;
    }
  };
  // The scene is drawn first; presenting follows the run screen's text.
  // The course's display name from the course index and the name of its rules, which the HUD shows during READY, and
  // the player vehicle's tachometer scale, steering picture and gear names from its definitions; a DEV rebuild's run
  // gives its own rules and tuned definition.
  const hudRun = ({
    configuration,
    entries,
  }: {
    readonly configuration: RunConfiguration;
    readonly entries: readonly { readonly vehicle: RunVehicle }[];
  }) => {
    const { vehicle } = entries[0]!;
    const { vehicleDefinition } = vehicle;
    const { redlineRpm } = vehicleDefinition.compiledVehicle.powertrain;
    return {
      courseName: page.courses.find((entry) => entry.id === course.id)!.name,
      rules: SESSION_NAMES[configuration.mode],
      redlineRpm,
      steeringPicture: vehicleDefinition.steeringPicture,
      gearNames: vehicleDefinition.listing.visuals.gearNames,
      slowDown: page.player.settings.slowDown,
    };
  };
  // Rivals and traffic are drawn and voiced by the same rules: one reused list of their observations per frame. Every
  // vehicle, the player included, casts its picture's shadow by one rule.
  const otherVehicles: CompetitorObservation[] = [];
  const drawnVehicles: DrawnVehicle[] = [];
  const explosionSprites = createContactExplosionSprites(page.explosion);
  // The other vehicles' pictures and the puffs' and the weather's, reused frame to frame.
  const others: CourseSprite[] = [],
    puffSprites: CourseSprite[] = [];
  const draw = (dim: boolean) => {
    const { scene, race, puffs, weather } = active;
    const started = performanceHud ? performance.now() : 0,
      observations = race.observe();
    // An onlooker's own camera draws the player as any other vehicle, from where it stands.
    const camera = onlooker ?? lifecycle.camera,
      playerAsOther = onlooker !== null;
    otherVehicles.length = 0;
    otherVehicles.push(...observations.rivals, ...observations.traffic);
    // The crossing cars are drawn with them, neither voiced nor exploding.
    drawnVehicles.length = 0;
    if (playerAsOther) drawnVehicles.push(observations.player);
    drawnVehicles.push(...otherVehicles, ...observations.crossings);
    others.length = 0;
    others.push(...raceSprites(drawnVehicles, camera, scene.world));
    puffSprites.length = 0;
    puffSprites.push(...puffs.sprites(scene.world.coordinates));
    puffSprites.push(...weather.sprites(camera, scene));
    puffSprites.push(...explosionSprites([observations.player, ...otherVehicles], scene.world.coordinates));
    // The renderer reads no clock; with DEV its caller times the scene render for the performance HUD.
    const renderStarted = performanceHud ? performance.now() : 0;
    // The opponent's picture where the frame shows it, which the HUD marks; an onlooker's frame has no HUD.
    const opponent = playerAsOther ? null : race.opponent;
    const layer = shell.sceneLayer();
    const marked = scene.render(
      layer,
      playerAsOther || !explosionShowsVehicle(page.explosion.script, observations.player.contactResponse)
        ? null
        : {
            vehicle: observations.player,
            set: observations.player.brakeLampOn ? sprites.on : sprites.off,
          },
      camera,
      others,
      puffSprites,
      observations.knocked,
      measurements,
      opponent?.id ?? null,
    );
    const renderMilliseconds = performanceHud ? performance.now() - renderStarted : 0;
    // A dimmed scene sits at half brightness under the logical layer, which it shows through wherever that is unwritten.
    if (dim) halveRgb555Pixels(layer.pixels);
    shell.framebuffer.clear(UNWRITTEN);
    return {
      writeHud: (text: TextLayer, menu: boolean) => {
        if (marked) drawRivalMarker(shell.framebuffer, text, marked, markerWord(race.standing, opponent!.rank));
        writeHud(
          {
            race,
            player: observations.player,
            camera: lifecycle.camera,
            run: hudRun(active.setup),
            recordMs: active.records?.shown?.timeMs ?? null,
            split: active.records?.split ?? null,
            message: active.messages.shown,
          },
          text,
          menu,
        );
      },
      present() {
        const { player } = observations;
        shell.updateAudio(player, otherVehicles);
        music.update(race, race.outcome.status, state.live);
        // With DEV, the bike lean indicator is drawn over the frame at the player's screen point.
        shell.present(
          measurements && player.form === 'bike'
            ? (ctx) => drawVehicleLeanDebug(ctx, measurements.playerScreenX, measurements.playerScreenY, player)
            : undefined,
        );
        if (performanceHud && measurements)
          performanceHud.frame(started, measurements.stripGround, renderMilliseconds, active.puffs.count);
      },
    };
  };
  // A run starts at once: the camera is reset and the race enters READY. Driving input is the page's: it is neutral
  // until the run screen is live, as the screen host suspends it on every other route.
  const start = () => {
    lifecycle.reset();
    active.race.start();
  };
  start();
  // The run's DEV controls, only with DEV and never in a watched run: mounted last, as nothing after can fail, and
  // removed with the run.
  const devControls =
    page.dev && !watched
      ? mountRunDevControls(vehicle, {
          canRecover: () => state.live && active.race.outcome.status === 'RUNNING',
          recover: () => {
            active.race.recoverPlayer();
            lifecycle.reset();
          },
          // Tuned definitions have no delivered identity, so the rebuilt run has no time budgets, rivals, traffic or
          // time limit: the player alone in its class (`aloneClass`), to the class's laps. It starts from the grid at
          // once, unpaused; a new run restores the product run and the delivered definitions.
          rebuildRun: (tunedVehicle) => {
            const alone = aloneClass(runClass, settings.vehicleId);
            active = build({
              vehicle: tunedVehicle,
              runClass: alone,
              configuration: compileRunConfiguration(
                { mode: 'RACE', vehicleId: settings.vehicleId, color: settings.color },
                course,
                alone,
                { vehicles },
              ),
            });
            lifecycle.update(true);
            afterEndingSteps = 0;
            start();
            state.restart();
          },
        })
      : null;
  return {
    tick,
    draw,
    course,
    result: () => runResult(active.race, active.records?.outcome() ?? null),
    end() {
      // A watched run is never ended so; it takes no menu commands.
      if (watched || !active.race.endable) return false;
      active.race.end();
      return true;
    },
    dispose() {
      music.stop();
      effects.stop();
      devControls?.dispose();
    },
  };
}
