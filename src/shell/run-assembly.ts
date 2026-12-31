import { halveRgb555Pixels } from '../image/rgb555.js';
import { UNWRITTEN, type SoftwareSurface } from '../view/software-surface.js';
import type { CourseIndex } from '../content/course-index.js';
import type { ContentDelivery } from '../content/content-delivery.js';
import { STEPS_PER_SECOND } from '../race/fixed-step.js';
import { createVehicleSprites } from '../view/vehicle-sprites.js';
import type { PageSpriteSets } from './page-sprite-sets.js';
import type { BrowserDrivingShell } from './driving-shell.js';
import { recordingId } from '../audio/recordings.js';
import { readMp4Audio } from '../content/mp4-audio.js';
import { SILENT } from './recording-player.js';
import { mountRunDevControls } from './run-controls.js';
import { createCrowd } from '../view/crowd.js';
import { createDrivingLifecycle } from './driving-lifecycle.js';
import { RUN_RULE_LIMITS } from '../course/run-rules.js';
import { createCameraRig, RENDER_FAR_DEPTH_METERS, type CameraState } from '../view/camera.js';
import { loadDeliveredCourse } from '../content/load-delivered-course.js';
import type { loadVehicleDefinitions } from '../content/vehicle-catalog.js';
import { createCourseRace } from '../race/course-race.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import { runResult } from './run-result.js';
import { writeHud } from './run-hud.js';
import type { RunSetup } from '../race/run-setup.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { drawRivalMarker, markerWord } from '../view/rival-marker.js';
import type { createCoursePerformanceHud } from './course-performance-hud.js';
import { prepareRun } from '../race/run-preparation.js';
import { courseOffer, type loadSeriesCatalog, type SeriesClass } from '../content/series-catalog.js';
import type { RunVehicle } from '../content/run-vehicle.js';
import type { RunRequest } from './run-request.js';
import type { RunSettings } from './run-settings.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import { createCourseScene } from '../view/course-scene.js';
import { createRenderMeasurements, type RenderMeasurements } from '../view/renderer.js';
import type { RunFrame, RunScreenState } from './run-screen.js';
import { drawVehicleLeanDebug } from './debug/vehicle-lean-debug.js';
import type { loadSurfaceMaterials } from '../content/surface-material-catalog.js';
import { alonePlan, planRun } from '../race/run-plan.js';
import { requireLoaded } from '../content/content-load-error.js';
import type { createRaceSprites, DrawnVehicle } from '../view/race-sprites.js';
import type { CompiledPuffs } from '../content/puff-catalog.js';
import { createPuffs } from '../view/puffs.js';
import { createWeather } from '../view/weather.js';
import type { CourseSprite } from '../view/course-sprite.js';
import type { PlayerRecord } from './player-record.js';
import { createRunMessages } from './run-messages.js';
import type { MusicCatalog } from '../content/recording-catalog.js';
import { createRunMusic } from './run-music.js';
import { createRunEffects } from './run-effects.js';
import type { WorkSlices } from '../core/work-slices.js';
import { createContactExplosionSprites, explosionShowsVehicle } from '../view/contact-explosion-sprites.js';
import type { ContactExplosion } from '../content/contact-explosion-pictures.js';
import { contactResponseStopped } from '../race/contact-response.js';
import type { RaceStatus } from '../race/race-judgement.js';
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

/** A played run belongs to its screen. Only the screen can request a HUD, RESULT or QUIT. */
export interface Run extends RunFrame {
  dispose(): void;
}

/** The director chooses a camera after the step and says whether it cut to a new shot. */
interface Director {
  step(sight: RunSight): boolean;
  /** Null for CHASE, the player's own camera. */
  readonly camera: CameraState | null;
}

/** A reel holds its course and draws the race into its film's frame. */
export interface WatchedRun {
  readonly course: CompiledCourse;
  tick(director: Director): boolean;
  draw(frame: SoftwareSurface, camera: CameraState | null): void;
  dispose(): void;
}

/** The page-lifetime objects a run is assembled from and drives; the composition root supplies them. */
export interface RunPage extends RunSettings {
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
  readonly shell: BrowserDrivingShell;
  /** The DEV performance HUD; null without DEV. */
  readonly performanceHud: ReturnType<typeof createCoursePerformanceHud> | null;
  /** `dev=1`: the run builds its DEV controls and draws the bike lean indicator. */
  readonly dev: boolean;
  /** The player record, whose settings the run is driven and drawn by. */
  readonly player: PlayerRecord;
  /** A new run seed; only the composition root draws randomness. */
  drawSeed(): number;
  /** New slices for a run's loading work, which yield to the page's frame loop between them. */
  workSlices(): WorkSlices;
}

/** What a run's assembly reports while it loads: the PRE-RACE card's progress and facts. */
export interface RunAssemblyReport {
  /** The share of the run's loading done, 0 to 1. */
  progress(fraction: number): void;
  /** The run is known: the player's start slot and field. */
  prepared(facts: { readonly field: number; readonly bikes: boolean; readonly slot: number }): void;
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
 * sounds and shows nothing, and an onlooker chooses the camera it is drawn through.
 */
export type WatchedCourses = ReturnType<typeof createWatchedCourses>;

/** Shares of a run's loading: its course's files, then the course compiled, then its run prepared. */
const LOADING_SHARES = Object.freeze({ files: 0.7, compiled: 0.8, prepared: 0.9 });

/** Admit the class and its course before starting a load or borrowing a compilation. */
function requestedClass(page: RunPage, request: RunRequest) {
  const named = page.series.seriesClass(request.seriesId, request.classId);
  if (!named) throw new RangeError(`Unknown class ${request.classId} of series ${request.seriesId}`);
  courseOffer(named, request.courseId);
  return named;
}

/** Read the plan's products and the sprite sets of every vehicle it may draw, once per request. */
async function loadRun(page: RunPage, request: RunRequest, named: SeriesClass, course: CompiledCourse) {
  const { content, vehicles, driving } = page;
  const { vehicleId, color } = request;
  // Even a silent run admits its request. MUSIC OFF names no track.
  const track = request.track === null ? null : page.music.find((t) => t.id === request.track);
  if (track === undefined) throw new RangeError(`Unknown track ${request.track}`);
  const document = content.files.series.get(named.series.id)!;
  const plan = requireLoaded(planRun({ runClass: named, vehicleId, color }, course, vehicles, document.path));
  const prepared = await prepareRun(content, { vehicles, driving }, plan);
  await page.spriteSets.read(
    plan.vehicleIds.map((id) => vehicles.find((v) => v.compiledVehicle.id === id)!.spriteSet.id),
  );
  return { prepared, track };
}

/**
 * A watched run owns one hold, from the start of loading until its reel leaves. The director alone keeps the shot:
 * the puffs use it after the step and the film draws through it as often as needed.
 */
export async function assembleWatchedRun(
  page: RunPage,
  request: RunRequest,
  state: Pick<RunScreenState, 'finish'>,
  courses: WatchedCourses,
): Promise<WatchedRun> {
  const named = requestedClass(page, request);
  const held = courses.hold(request.courseId, () =>
    loadDeliveredCourse(page.content, request.courseId, page.materials, undefined, { slices: page.workSlices() }),
  );
  try {
    const course = await held.compiling;
    const { prepared } = await loadRun(page, request, named, course);
    const setup = prepared.resolve(page.drawSeed());
    // The director can look back, so the scene keeps the drawing depth behind the field.
    const drive = createDrive(page, setup, true);
    const pictures = createRunPictures(page, setup);
    const { race, scene } = drive;
    return Object.freeze({
      course,
      tick(director: Director) {
        // Null hands the player to its run driver.
        const { player, rivals } = drive.advance(null);
        const cut = director.step({
          status: race.outcome.status,
          shown: player,
          next: race.player.progress.next,
          rearmost: Math.min(player.course.s, ...rivals.map((rival) => rival.course.s)),
          world: scene.world,
          retainedFrom: scene.runtime.route.occurrences[0]!.start,
        });
        drive.animate(director.camera);
        drive.finishIfDue(state);
        return cut;
      },
      draw(frame: SoftwareSurface, camera: CameraState | null) {
        pictures(drive, frame, camera);
      },
      dispose: held.release,
    });
  } catch (error) {
    held.release();
    throw error;
  }
}

/**
 * PRE-RACE follows the request until the screen can take the run. Only a played run reads input, makes sound,
 * writes the HUD or mounts controls.
 */
export async function assemblePlayedRun(
  page: RunPage,
  request: RunRequest,
  state: RunScreenState,
  report: RunAssemblyReport,
): Promise<Run> {
  const named = requestedClass(page, request);
  const course = await loadDeliveredCourse(
    page.content,
    request.courseId,
    page.materials,
    (bytes, total) => report.progress((LOADING_SHARES.files * bytes) / total),
    {
      slices: page.workSlices(),
      compiled: (fraction) =>
        report.progress(LOADING_SHARES.files + (LOADING_SHARES.compiled - LOADING_SHARES.files) * fraction),
    },
  );
  report.progress(LOADING_SHARES.compiled);
  const { prepared, track } = await loadRun(page, request, named, course);
  const { jingles } = page.courses.find((entry) => entry.id === course.id)!;
  // The signal waits for the course's start jingle, as long as its recording is.
  const lead = jingles.start
    ? readMp4Audio(await page.content.bytes('recording', recordingId('jingles', jingles.start))).durationSeconds
    : 0;
  const { plan, vehicle } = prepared;
  const { shell } = page;

  // A fresh seed and Route for every start, including a rebuild. A tuned vehicle has no delivered identity:
  // it drives alone to the plan's laps, without traffic or time budgets.
  function build(tuned?: RunVehicle) {
    const setup = prepared.resolve(page.drawSeed(), tuned && { vehicle: tuned, plan: alonePlan(plan, page.vehicles) });
    const drive = createDrive(page, setup, false, lead);
    return { setup, drive, messages: createRunMessages(setup.entries) };
  }

  let active = build();
  report.progress(LOADING_SHARES.prepared);
  // The player's color, the page's devices and the run's sound handles survive a tuning rebuild.
  const pictures = createRunPictures(page, active.setup);
  const performanceHud = page.performanceHud?.({
    id: course.id,
    maxActiveStrips: Math.max(
      ...course.sections.flatMap((section) =>
        [section.appearance.color, ...section.appearance.under.map((band) => band.color)].map(
          (ground) => ground.metrics.maxActiveStrips,
        ),
      ),
    ),
  });
  const measurements = page.dev ? createRenderMeasurements() : null;
  const music = createRunMusic(shell, track);
  // A jingle of the course's own sounds in place of the game's effect; only a course has one for the start.
  for (const name of Object.values(jingles)) shell.prepareRecording(recordingId('jingles', name));
  const effects = createRunEffects((effect) => {
    const jingle = jingles[effect];
    if (jingle) return shell.playRecording(recordingId('jingles', jingle), 'effects');
    return effect === 'start' ? SILENT : shell.playRecording(recordingId('effects', effect), 'effects');
  });
  const { entries } = active.setup;
  report.prepared({
    field: entries.length,
    bikes: entries.every((e) => e.vehicle.vehicleDefinition.listing.form === 'bike'),
    slot: plan.grid.indexOf(entries[0]!.slot!) + 1,
  });
  // Mount last, after all fallible work. The screen host suspends input until the screen is live.
  const devControls = page.dev
    ? mountRunDevControls(vehicle, {
        canRecover: () => state.live && active.drive.race.outcome.status === 'RUNNING',
        recover: () => {
          active.drive.race.recoverPlayer();
          active.drive.lifecycle.reset();
        },
        rebuildRun(tuned) {
          active = build(tuned);
          state.restart();
        },
      })
    : null;

  return {
    tick() {
      const started = performanceHud ? performance.now() : 0;
      const { drive, messages } = active;
      if (drive.unseen) return drive.animate(null);
      const { race } = drive;
      const { player } = drive.advance(shell.inputManager.sample());
      drive.animate(null);
      messages.step(race.presenceEvents);
      effects.step(race, race, player.contactResponse.sequence);
      // Each contact of the player's that began in the step sounds once, as it begins.
      if (!contactResponseStopped(player.contactResponse))
        for (const start of race.playerContacts.starts) shell.playImpact(start.counterpart, start.work);
      performanceHud?.step(performance.now() - started);
      drive.finishIfDue(state);
    },
    draw(dim) {
      const started = performanceHud ? performance.now() : 0;
      const { drive, setup, messages } = active;
      const { race, lifecycle } = drive;
      const opponent = race.opponent;
      const layer = shell.sceneLayer();
      const { player, others, marked, renderMilliseconds } = pictures(drive, layer, null, measurements, opponent?.id);
      // Dim only the scene. The screen writes the HUD and menus at full brightness before presenting.
      if (dim) halveRgb555Pixels(layer.pixels);
      shell.framebuffer.clear(UNWRITTEN);
      return {
        writeHud(text, menu) {
          if (marked && opponent)
            drawRivalMarker(shell.framebuffer, text, marked, markerWord(race.standing, opponent.rank));
          writeHud(
            {
              race,
              player,
              camera: lifecycle.camera,
              run: hudRun(page, setup),
              message: messages.shown,
            },
            text,
            menu,
          );
        },
        present() {
          shell.updateAudio(player, others, drive.lifecycle.listener);
          music.update(race, race.outcome.status, state.live);
          shell.present(
            measurements && player.form === 'bike'
              ? (ctx) => drawVehicleLeanDebug(ctx, measurements.playerScreenX, measurements.playerScreenY, player)
              : undefined,
          );
          if (performanceHud && measurements)
            performanceHud.frame(started, measurements.stripGround, renderMilliseconds, drive.puffs.count);
        },
      };
    },
    result: () => runResult(active.drive.race),
    dispose() {
      music.stop();
      effects.stop();
      devControls?.dispose();
    },
  };
}

/** The HUD reads the current setup, including a rebuilt run's tuned vehicle. */
function hudRun(page: RunPage, { course, entries }: RunSetup) {
  const { vehicleDefinition } = entries[0]!.vehicle;
  return {
    courseName: page.courses.find((entry) => entry.id === course.id)!.name,
    redlineRpm: vehicleDefinition.compiledVehicle.powertrain.redlineRpm,
    steeringPicture: vehicleDefinition.steeringPicture,
    gearNames: vehicleDefinition.listing.visuals.gearNames,
    slowDown: page.player.settings.slowDown,
  };
}

/** Seconds from GOAL, or from its crowd's gathering, or GAME OVER to RESULT, counted in fixed steps while the loop, the field and sound continue. */
const RESULT_DELAY_SECONDS = 3;

/** One race on one Route. Its camera follows even while the director uses a different view. */
function createDrive(page: RunPage, setup: RunSetup, looksBack: boolean, lead = 0) {
  const { course, entries } = setup;
  const { settings } = page.player;
  const { form } = entries[0]!.vehicle.vehicleDefinition.listing;
  const scene = createCourseScene(
    course.sections[0],
    course.gates,
    page.vehicles,
    setup.plan.laps,
    looksBack,
    settings.coursePictures,
  );
  const race = createCourseRace({
    setup,
    runtime: scene.runtime,
    playerSteering: settings.steering[form],
  });
  const lifecycle = createDrivingLifecycle(createCameraRig(), {
    world: () => scene.world,
    cameraDefinition: page.cameraDefinition,
    observation: () => race.observe().player,
    finishAhead: () => race.finishAhead,
    yawSource: settings.cameras[form],
  });
  const puffs = createPuffs(page.puffs, page.vehicles, page.puffRecords);
  const weather = createWeather();
  const { crowd: gathering } = course.sections.at(-1)!.appearance;
  const crowd = gathering && createCrowd(gathering);
  // Puffs and explosions see exactly these vehicles, even on a frame before the first step or after RECOVER.
  const actors: CompetitorObservation[] = [];
  function vehicles() {
    const { player, rivals, traffic } = race.observe();
    actors.length = 0;
    actors.push(player, ...rivals, ...traffic);
    return actors;
  }
  // Every drive starts in READY, its signal after `lead` seconds. Only its owner can advance it.
  race.start(lead);
  let afterEndingSteps = 0;
  return {
    scene,
    race,
    lifecycle,
    puffs,
    weather,
    crowd,
    vehicles,
    /**
     * The player has driven so far on from the finish that the camera standing there sees none of the live window about
     * it: the race has nothing left to show, and stands, while the scene goes on.
     */
    get unseen() {
      const finish = race.finishAhead;
      return finish !== null && -finish.ahead > RUN_RULE_LIMITS.liveWindow + RENDER_FAR_DEPTH_METERS;
    },
    advance(input: DrivingInput | null) {
      const step = race.advance(input);
      lifecycle.update(step.recovered);
      return race.observe();
    },
    // The step's camera is known only after its vehicles have moved.
    animate(camera: CameraState | null) {
      puffs.advance(vehicles(), camera ?? lifecycle.camera, scene);
      weather.advance();
      crowd?.advance(race.crowdComes);
      scene.advance();
    },
    // Count from the ending step itself (zero), or once the crowd has gathered where one comes.
    finishIfDue(state: Pick<RunScreenState, 'finish'>) {
      const { status } = race.outcome;
      if (status !== 'GOAL' && status !== 'GAME_OVER') return;
      if (status === 'GOAL' && crowd && !crowd.gathered) return;
      if (afterEndingSteps >= RESULT_DELAY_SECONDS * STEPS_PER_SECOND) state.finish();
      else afterEndingSteps++;
    },
  };
}

/** Bind the player's color once. Reuse the frame's vehicle and picture lists, including after a rebuild. */
function createRunPictures(page: RunPage, setup: RunSetup) {
  const { vehicle, color } = setup.entries[0]!;
  const sprites = createVehicleSprites(page.spriteSets.of(vehicle.vehicleDefinition.spriteSet.id), color);
  const explosions = createContactExplosionSprites(page.explosion);
  const others: CompetitorObservation[] = [];
  const drawn: DrawnVehicle[] = [];
  const pictures: CourseSprite[] = [];
  return (
    drive: ReturnType<typeof createDrive>,
    frame: SoftwareSurface,
    onlooker: CameraState | null,
    measurements: RenderMeasurements | null = null,
    opponent: string | null = null,
  ) => {
    const { race, scene, lifecycle, puffs, weather, crowd } = drive;
    const { player, rivals, traffic, crossings, knocked } = race.observe();
    const camera = onlooker ?? lifecycle.camera;
    // Only rivals and traffic are voiced with the player. Crossing cars are drawn, never voiced or exploding.
    others.length = 0;
    others.push(...rivals, ...traffic);
    drawn.length = 0;
    // The player the camera has left at the finish is drawn as any other vehicle, behind a crest too.
    const left = onlooker !== null || camera.follows !== player.course.s;
    if (left) drawn.push(player);
    drawn.push(...others, ...crossings);
    const vehicles = page.raceSprites(drawn, camera, scene.world);
    pictures.length = 0;
    pictures.push(...puffs.sprites(scene.world.coordinates));
    pictures.push(...weather.sprites(camera, scene));
    if (crowd) pictures.push(...crowd.sprites(player.course, scene.world));
    pictures.push(...explosions(drive.vehicles(), scene.world.coordinates));
    // The renderer reads no clock. DEV times only the scene render.
    const started = measurements ? performance.now() : 0;
    const marked = scene.render(
      frame,
      left || !explosionShowsVehicle(page.explosion.script, player.contactResponse)
        ? null
        : { vehicle: player, set: player.brakeLampOn ? sprites.on : sprites.off },
      camera,
      vehicles,
      pictures,
      knocked,
      measurements,
      opponent,
    );
    const renderMilliseconds = measurements ? performance.now() - started : 0;
    return { player, others, marked, renderMilliseconds };
  };
}
