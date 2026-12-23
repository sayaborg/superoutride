import { createRunVehicle, runVehicleSha256 } from '../content/run-vehicle.js';
import { createCountedReading, type ContentDelivery } from '../content/content-delivery.js';
import { CONTROLS_PICTURE, loadScreenPicture, mainPicture } from '../content/screen-picture-catalog.js';
import { loadTextTiles } from '../content/text-tiles-catalog.js';
import { createWorkSlices } from '../core/work-slices.js';
import { explosionShowsVehicle } from '../view/contact-explosion-sprites.js';
import { createRaceSprites } from '../view/race-sprites.js';
import { createTextLayer } from '../view/text-layer.js';
import { attractSeries, createAttractDemo, createDemoRandom } from './attract-demo.js';
import { createAudioLifecycle } from './audio-lifecycle.js';
import { browserContent } from './browser-content.js';
import { createCardFaces } from './card-face.js';
import { createDemoReel } from './demo-director.js';
import { createDevPage } from './dev-page.js';
import { mustGet } from './dom.js';
import { createBrowserDevices } from './driving-shell.js';
import { createLoadFailedScreen, createLoadingScreen } from './loading-screen.js';
import { createMenuMusic } from './menu-music.js';
import { createPageSpriteSets } from './page-sprite-sets.js';
import { createPlayedRuns } from './played-runs.js';
import { browserStorage, openPlayerRecord } from './player-record.js';
import { assembleWatchedRun, createWatchedCourses, type RunPage } from './run-assembly.js';
import { playTrack } from './run-music.js';
import { handOver } from './run-owner.js';
import { readUrlRunRequest } from './run-request.js';
import { createRunScreenState } from './run-screen.js';
import { mountRunSettings, productRunSettings } from './run-settings.js';
import { createScreenHost } from './screen-host.js';
import { createSelectionFlow } from './selection-flow.js';
import { startFailure } from './start-failure.js';
import { readStartupCatalogs, startupFiles } from './startup-content.js';

/**
 * Milliseconds of loading work between yields to the frame loop, so a run loading never stops frames
 * ([Browser](../../docs/specifications/browser.md#display-and-scheduling)).
 */
const LOADING_SLICE_MILLISECONDS = 8;

/** Yield to the event loop for one task: the frame loop and input run before the work goes on. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

const workSlices = () => createWorkSlices(LOADING_SLICE_MILLISECONDS, () => performance.now(), nextTask);

/*
 * The one composition root. The page's startup has two parts: the frame, which can then write text, and the game shown
 * in it, which assembles one run at a time. Everything here is created once and lives as long as the page.
 */

type PageFrame = Awaited<ReturnType<typeof openFrame>>;

/** Open the frame and input, on black: they stand as soon as the text tiles are read. */
async function openFrame(content: ContentDelivery) {
  // The startup's one counted reading: its files are decided from the manifest before reading starts, and its work
  // runs in slices, so the frame loop and input run between them.
  const slices = workSlices();
  const reading = createCountedReading(content, startupFiles(content.files), slices);
  const textTiles = await reading.read(loadTextTiles);
  const devices = createBrowserDevices();
  const player = openPlayerRecord(browserStorage());
  devices.followResolution(() => player.settings.resolution);
  // The one owner of the current screen; it runs the frame loop while the page is visible.
  const host = createScreenHost(window, document, devices, { live: false, tick() {}, command() {}, render() {} });
  return { slices, reading, textTiles, text: createTextLayer(textTiles), devices, player, host };
}

/** Read the game in `frame` under LOADING, then show TITLE, or the run the URL names. */
async function openGame(content: ContentDelivery, frame: PageFrame): Promise<void> {
  const { slices, reading, textTiles, text, devices, player, host } = frame;
  const present = () => devices.present();
  // The URL is read here only; selections inside the page never rewrite it.
  const parameters = new URLSearchParams(location.search);
  const dev = parameters.get('dev') === '1' ? await createDevPage(mustGet<HTMLCanvasElement>('game')) : null;

  // LOADING stands at once, without brightening, on the picture of the controls.
  const controls = await reading.read((delivery) => loadScreenPicture(delivery, CONTROLS_PICTURE.id));
  const loading = createLoadingScreen(devices.framebuffer, text, present, controls, reading.share);
  host.cut(loading.screen);
  reading.fetchAll();
  const catalogs = await readStartupCatalogs(reading, slices);
  const { materials, vehicles, driving, courses, screenPictures, music, series, explosion, puffs } = catalogs;

  const spriteSets = createPageSpriteSets(content, workSlices);
  const shell = devices.joinAudio(
    createAudioLifecycle(
      vehicles,
      {
        materialIds: catalogs.materialIds,
        surfaces: catalogs.surfaceSounds,
        engines: catalogs.engineSounds,
        engineDocument: (id) => content.json('engine-sound', id),
        engineLoudness: catalogs.engineLoudness,
      },
      catalogs.audioSettings,
      player,
      (id) => content.bytes('recording', id),
    ),
  );
  const vehicleSha256 = new Map<string, string>();
  for (const vehicle of vehicles)
    vehicleSha256.set(vehicle.compiledVehicle.id, await runVehicleSha256(createRunVehicle(vehicle, driving)));
  const page: RunPage = {
    content,
    materials,
    series,
    courses,
    music,
    vehicles,
    driving,
    spriteSets,
    // A stopped vehicle is drawn on the frames its explosion's script draws it standing.
    raceSprites: createRaceSprites(vehicles, spriteSets.of, (response) =>
      explosionShowsVehicle(explosion.script, response),
    ),
    puffs,
    explosion,
    shell,
    dev: dev !== null,
    performanceHud: dev?.mountHuds(shell.audioTiming) ?? null,
    ...(dev ? mountRunSettings(puffs) : productRunSettings(puffs)),
    player,
    vehicleSha256,
    drawSeed: () => crypto.getRandomValues(new Uint32Array(1))[0]!,
    workSlices,
  };

  // The attract demo behind TITLE: at most the shown and the next series' watched runs, each holding its course's
  // compilation, which the classes of one course share. Its one random source is seeded by the start time (K,
  // 2026-11-14).
  const watchedCourses = createWatchedCourses();
  const demo = createAttractDemo(
    attractSeries(series.series),
    vehicles,
    courses,
    createDemoRandom(Date.now()),
    (next, words, random) => {
      const state = createRunScreenState(() => {});
      // The reel takes the watched run, and releases it with itself.
      return handOver(assembleWatchedRun(page, next, state, watchedCourses), (run) =>
        createDemoReel(
          run,
          () => state.finished,
          vehicles,
          page.cameraDefinition(),
          player.settings.coursePictures,
          words,
          random,
        ),
      );
    },
    shell.sceneLayer,
  );
  window.addEventListener('pagehide', () => demo.dispose());

  // The selection requests runs, and a run returns to the selection.
  const menuMusic = createMenuMusic(shell);
  const runs = createPlayedRuns(page, { host, text, menuMusic, status: dev?.status ?? null, selection: () => flow });
  const flow = createSelectionFlow(
    {
      courses,
      series,
      frontEnd: catalogs.frontEnd,
      vehicles,
      spriteSets,
      driving,
      music,
      player,
      dev: page.dev,
      mainPicture: mainPicture(screenPictures),
      controlsPicture: controls,
    },
    {
      frame: shell.framebuffer,
      text,
      faces: createCardFaces(textTiles),
      present,
      show: (screen) => host.show(screen),
      activate: () => shell.activate(),
      demo,
      engine: (engine) => shell.updateAudio(engine, []),
      setVolume: (name, percent) => shell.setVolume(name, percent),
      audition(track) {
        const audition = playTrack(shell, track);
        return () => audition.stop();
      },
      music: menuMusic,
      run: (next, back) => void runs.request(next, back),
    },
  );

  // LOADING leaves once it has shown 100%, by line thinning. A run the URL names starts directly, for development and
  // tests; one it names wrongly fails as an assembly does.
  await loading.completed;
  const start = () => {
    try {
      const named = readUrlRunRequest(parameters, series, vehicles, player);
      if (named) void runs.request(named, undefined, true);
      else flow.title();
    } catch (error) {
      runs.fail(error, start);
    }
  };
  start();
}

async function startPage(): Promise<void> {
  // What the page itself says until the frame can write text, with its Retry (index.html).
  const opening = mustGet('opening');
  let content: ContentDelivery, frame: PageFrame;
  try {
    content = await browserContent();
    frame = await openFrame(content);
  } catch (error) {
    console.error('Course could not start', error);
    opening.querySelector('span')!.textContent = startFailure(error);
    return;
  }
  opening.remove();
  try {
    await openGame(content, frame);
  } catch (error) {
    // From here the frame says it: LOAD FAILED, whose RETRY and BACK reload.
    console.error('Course could not start', error);
    const { host, devices, text } = frame;
    const reload = () => location.reload();
    host.show(
      createLoadFailedScreen(devices.framebuffer, text, () => devices.present(), { retry: reload, back: reload }),
    );
  }
}

await startPage();
