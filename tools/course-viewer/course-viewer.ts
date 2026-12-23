import { mustGet, takeNumber } from '../../src/shell/dom.js';
import { loadContentManifest } from '../../src/content/content-delivery.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { loadCourseIndex } from '../../src/content/course-index.js';
import { readCourseDocumentBytes, type CourseDocument } from '../../src/course/course-document.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../../src/view/display-scale.js';
import { backgroundYawX, type SkyBackground } from '../../src/view/tile-background.js';
import { newLineCount } from '../../src/view/line-thinning.js';
import { transformPlanarPoint } from '../../src/core/planar-transform.js';
import { expandRgb555Pixels } from '../../src/image/rgb555.js';
import {
  createViewerGl,
  SHADOW_SIZE,
  type GpuBoards,
  type GpuMesh,
  type GpuSky,
  type GpuTerrain,
  type Light,
  type SkyImage,
  type ViewParameters,
} from './viewer-gl.js';
import type { GpuHoldings } from './gpu-holdings.js';
import {
  attachFlyControls,
  cameraBasis,
  clampPitch,
  eachFrame,
  focalPixels,
  INITIAL_SPEED,
  moveCamera,
  screenRay,
  viewParameters,
  type FlyCamera,
} from './viewer-camera.js';
import {
  layOutCourse,
  routeLength,
  routeOccurrenceAt,
  sectionPosition,
  sectionHeading,
  sectionPoint,
  type CourseLayout,
  type PlacedSection,
} from './viewer-layout.js';
import { buildGround, materialColor } from './viewer-surfaces.js';
import {
  BOARD_FORMS,
  BOARD_LAYERS,
  buildBoards,
  FRAME_TABLE_WIDTH,
  LYING_MESHES,
  STANDING_MESHES,
  type BoardMeshes,
  type BoardRecord,
  type PictureMesh,
} from './viewer-boards.js';
import {
  buildBoundaries,
  buildCentreline,
  buildGates,
  buildGrid,
  buildLanes,
  buildLimitCurtains,
  buildObjectLines,
  buildPlan,
  buildProfile,
  buildSectionEnds,
  GRADE_LEGEND,
  gradeColor,
  type Label,
  type LineLayer,
} from './viewer-overlays.js';
import { pickBoard } from './viewer-pick.js';
import { createDrive, type Car, type CarPose, type Drive } from './viewer-drive.js';
import { solveCourseMap, type CourseMap } from './course-map.js';
import { placeOf, placeParameters, stationOf, type CoursePlace } from './course-place.js';

/**
 * The course viewer: every course of the build's delivery, drawn in true perspective from the same functions the game
 * and its physics read, with nothing to edit. [Development](../../docs/guide/development.md#course-viewer) owns its
 * rules.
 */

type LayerKey =
  | 'materials'
  | 'outside'
  | 'clearance'
  | 'unclear'
  | 'centreline'
  | 'lanes'
  | 'boundaries'
  | 'plan'
  | 'profile'
  | 'limits'
  | 'standing'
  | 'lying'
  | 'shadows'
  | 'bands'
  | 'movable'
  | 'objects'
  | 'anchors'
  | 'outlines'
  | 'sections'
  | 'gates'
  | 'grid'
  | 'sky'
  | 'form';

interface LayerDefinition {
  readonly key: LayerKey;
  readonly label: string;
  readonly group: string;
  /** Shown at first: what the game shows. */
  readonly initial: boolean;
  /** Colors and what they mean. */
  readonly legend?: readonly { readonly color: readonly number[]; readonly text: string }[];
}

const LAYERS: readonly LayerDefinition[] = [
  { key: 'materials', label: 'Materials, not colors', group: 'Ground', initial: false },
  { key: 'outside', label: 'Beyond the course limits', group: 'Ground', initial: true },
  { key: 'clearance', label: 'Clearance line', group: 'Ground', initial: false },
  {
    key: 'unclear',
    label: 'Ground beyond the clearance',
    group: 'Ground',
    initial: false,
    legend: [{ color: [255, 0, 200], text: 'not one-to-one' }],
  },
  { key: 'centreline', label: 'Centreline and distances', group: 'Road', initial: false },
  { key: 'lanes', label: 'Lanes', group: 'Road', initial: false },
  { key: 'boundaries', label: 'Boundaries', group: 'Road', initial: false },
  {
    key: 'plan',
    label: 'Plan: straights, arcs, radii',
    group: 'Road',
    initial: false,
    legend: [
      { color: [230, 230, 230], text: 'straight' },
      { color: [90, 160, 255], text: 'arc left' },
      { color: [255, 90, 90], text: 'arc right' },
    ],
  },
  {
    key: 'profile',
    label: 'Profile: PVIs, vertical curves, grade',
    group: 'Road',
    initial: false,
    legend: [
      ...GRADE_LEGEND.map(({ text, grade }) => ({ color: gradeColor(grade), text })),
      { color: [255, 0, 255], text: 'vertical curve ends' },
    ],
  },
  {
    key: 'limits',
    label: 'Course limits',
    group: 'Limits',
    initial: false,
    legend: [{ color: [255, 60, 60], text: 'curtain' }],
  },
  { key: 'standing', label: 'Standing rows', group: 'Boards', initial: true },
  { key: 'lying', label: 'Lying rows', group: 'Boards', initial: true },
  { key: 'bands', label: 'Boards repeating sideways', group: 'Boards', initial: true },
  { key: 'movable', label: 'Movable objects', group: 'Boards', initial: true },
  { key: 'objects', label: 'Contact lines', group: 'Boards', initial: false },
  { key: 'anchors', label: 'Base points', group: 'Boards', initial: false },
  {
    key: 'outlines',
    label: 'Outlines and folds',
    group: 'Boards',
    initial: false,
    legend: [
      { color: [0, 255, 255], text: 'outline' },
      { color: [255, 0, 255], text: 'fold' },
    ],
  },
  { key: 'shadows', label: 'Shadow pictures', group: 'Shadows', initial: true },
  { key: 'sections', label: 'Section ends', group: 'Marks', initial: false },
  { key: 'gates', label: 'Start, checkpoints, finish', group: 'Marks', initial: false },
  { key: 'grid', label: 'Grid', group: 'Marks', initial: false },
  { key: 'sky', label: 'Sky', group: 'Sky', initial: true },
  {
    key: 'form',
    label: 'Boards by how they are written',
    group: 'Data',
    initial: false,
    legend: Object.values(BOARD_FORMS),
  },
];

/** The line layers read from the compiled course, each built when first shown. */
const LINE_LAYERS: Partial<Record<LayerKey, (layout: CourseLayout) => LineLayer>> = {
  centreline: buildCentreline,
  lanes: buildLanes,
  boundaries: buildBoundaries,
  plan: buildPlan,
  profile: buildProfile,
  objects: buildObjectLines,
  sections: buildSectionEnds,
  gates: buildGates,
  grid: buildGrid,
};

/** Metres the ground is drawn beyond each course limit at first, and the slider's most. */
const INITIAL_DISPLAY_WIDTH = 20;
const MAXIMUM_DISPLAY_WIDTH = 1000;
/** Metres before a picture "Look here" puts the eye. */
const LOOK_HERE_METERS = 20;
/** CSS pixels: the width the viewer's lines are drawn at. */
const LINE_WIDTH = 2;
/** The terrain's color without stripes. */
const TERRAIN_COLOR = [118, 128, 96];

/**
 * The course map's settings: its grid's spacing and margin (metres), the terrain's t, λ and walls' cost μ, the ground's
 * height scale and the stripes.
 */
const mapSettings = {
  spacing: 2,
  margin: 100,
  tension: 0.3,
  lambda: 1,
  wall: 1,
  heightScale: 1,
  stripes: true,
};

/**
 * The light, the viewer's own: whether it shades and casts shadows, the sun's azimuth (degrees from +z, Top's up, toward +x, Top's right,
 * as the camera's yaw turns) and elevation, and the share it gives everywhere. At first it comes from Top's upper left
 * at 45°, as a map's relief is lit.
 */
const lightSettings = { shade: false, cast: true, azimuth: 315, elevation: 45, ambient: 0.25 };

/** The frame's light, or none when shading is off. */
function frameLight(): Light | null {
  if (!lightSettings.shade) return null;
  const azimuth = (lightSettings.azimuth * Math.PI) / 180,
    elevation = (lightSettings.elevation * Math.PI) / 180;
  return {
    direction: [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)],
    ambient: lightSettings.ambient,
  };
}
let mapMode = false;

const canvas = mustGet<HTMLCanvasElement>('view');
const labelCanvas = mustGet<HTMLCanvasElement>('labels');
const status = mustGet<HTMLElement>('status');
const courseSelect = mustGet<HTMLSelectElement>('course');
const slider = mustGet<HTMLInputElement>('s');
const sValue = mustGet<HTMLOutputElement>('s-value');
const layersPanel = mustGet<HTMLElement>('layers');
const layersButton = mustGet<HTMLButtonElement>('layers-button');
const projectionButton = mustGet<HTMLButtonElement>('projection');
const speedOutput = mustGet<HTMLOutputElement>('speed');
const mapButton = mustGet<HTMLButtonElement>('map');
const driveButton = mustGet<HTMLButtonElement>('drive');
const info = mustGet<HTMLElement>('info');
const infoList = mustGet<HTMLElement>('info-list');

const gpu = createViewerGl(canvas);
const shown = new Map<LayerKey, boolean>(LAYERS.map((layer) => [layer.key, layer.initial]));
let displayWidth = INITIAL_DISPLAY_WIDTH;
const camera: FlyCamera = {
  position: [0, 300, 0],
  yaw: 0,
  pitch: Math.PI / 2,
  perspective: true,
  distance: 300,
  speed: INITIAL_SPEED,
};

/** The ground and the boards, whose bands reach the ground's edge: replaced together. */
interface Surfaces {
  readonly ground: {
    readonly colors: GpuMesh;
    /** In its materials' colors, once shown. */
    readonly materials: GpuMesh | null;
    readonly unclear: GpuMesh;
    readonly clearance: GpuMesh;
  };
  readonly boards: {
    readonly meshes: Record<keyof BoardMeshes, GpuBoards>;
    readonly outlines: Record<PictureMesh, GpuMesh>;
    readonly anchors: GpuMesh;
    readonly records: readonly BoardRecord[];
  };
}

/**
 * The sky at the focus: the road's yaw, its maps (the one in force, then the one a change replaces), each its picture's
 * or its one color's (`of`), and the share of lines already the first's.
 */
interface Sky {
  readonly road: number;
  readonly maps: readonly {
    readonly of: object | number;
    readonly picture: GpuSky;
    readonly yawX: number;
    readonly horizonY: number;
  }[];
  readonly newLines: number;
}

/**
 * The station on the Route the page is at, the occurrence it is in and its station there. The slider shows it and sets it
 * by hand, rounded to its step; everything else reads the focus.
 */
interface Focus {
  readonly placed: PlacedSection;
  readonly s: number;
  readonly routeS: number;
}

/** The course the page shows and everything of it: made whole (`prepareCourse`), then shown in place of the last. */
interface Loaded {
  readonly layout: CourseLayout;
  /** The course's document as delivered, which is as written: for how its elements are written. */
  readonly document: CourseDocument;
  /** Everything of it on the GPU, by the part it is drawn as: what the fields below draw. */
  readonly held: GpuHoldings;
  surfaces: Surfaces;
  readonly lines: Map<LayerKey, { mesh: GpuMesh; labels: Label[] }>;
  limits: GpuMesh | null;
  focus: Focus;
  sky: Sky;
  /** The board a tap chose, whose data the page shows. */
  selected: BoardRecord | null;
  /** Its map, solved or being solved for the page's settings; a solved one is kept while the page does not show it. */
  map: CourseMap | null;
  terrain: GpuTerrain | null;
  /** The car the camera rides on, along the Route. */
  readonly drive: Drive;
  /** What the page last had to say of it, after its description: an export's result, an address it has no place for. */
  notice: string;
}
let loaded: Loaded | null = null;

// The viewer's place, which its address names.
const place = placeOf(location.search);
let addressing: ReturnType<typeof setTimeout> | undefined;
function address(at: CoursePlace) {
  clearTimeout(addressing);
  addressing = setTimeout(() => history.replaceState(null, '', `?${new URLSearchParams(placeParameters(at))}`), 300);
}

// The build's delivery as the game reads it, its materials with their colors, its courses and their display names.
const content = await loadContentManifest(new URL('../../delivery/', location.href)).catch((error: unknown) => {
  status.textContent = `The build's delivery did not open: ${String(error)}`;
  throw error;
});
const materials = await loadSurfaceMaterials(content);
const materialColors = new Map(materials.source.materials.map((material, i) => [material.id, materialColor(i)]));
const courseIndex = await loadCourseIndex(content);
const courses = [...content.files.course.keys()];
courseSelect.replaceChildren(...courses.map((id) => new Option(id, id)));

function buildLayers() {
  layersPanel.replaceChildren();
  let group = '';
  for (const layer of LAYERS) {
    if (layer.group !== group) {
      group = layer.group;
      const heading = document.createElement('h2');
      heading.textContent = group;
      layersPanel.append(heading);
    }
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = shown.get(layer.key)!;
    // In the course map, the terrain takes the place of the ground beyond the limits.
    box.disabled = mapMode && layer.key === 'outside';
    box.addEventListener('change', () => {
      const on = box.checked;
      take(
        () => {
          shown.set(layer.key, on);
          layerChanged(layer.key);
        },
        () => shown.set(layer.key, !on),
      );
      box.checked = shown.get(layer.key)!;
    });
    label.append(box, layer.label);
    layersPanel.append(label);
    if (layer.legend) {
      const legend = document.createElement('div');
      for (const item of layer.legend) {
        const swatch = document.createElement('span');
        swatch.className = 'legend';
        swatch.style.background = `rgb(${item.color[0]} ${item.color[1]} ${item.color[2]})`;
        legend.append(swatch, ` ${item.text} `);
      }
      layersPanel.append(legend);
    }
  }
  const heading = document.createElement('h2');
  heading.textContent = 'Display width beyond the limits';
  const width = document.createElement('label');
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = String(MAXIMUM_DISPLAY_WIDTH);
  range.step = '10';
  range.disabled = mapMode;
  const value = document.createElement('output');
  const show = () => {
    range.value = String(displayWidth);
    value.textContent = `${displayWidth} m`;
  };
  range.addEventListener('input', () => (value.textContent = `${range.value} m`));
  range.addEventListener('change', () => {
    const before = displayWidth;
    take(
      () => {
        displayWidth = range.valueAsNumber;
        rebuildSurfaces();
      },
      () => (displayWidth = before),
    );
    show();
  });
  show();
  width.append(range, value);
  layersPanel.append(heading, width);
  buildLightSettings();
  buildMapSettings();
  buildDriveSettings();
  buildExportSettings();
  offerCourse();
}

/** What acts on the course shown (the class `on-course`), offered only while there is one. */
function offerCourse() {
  for (const control of document.querySelectorAll<HTMLFieldSetElement | HTMLInputElement>('.on-course'))
    control.disabled = !loaded;
}

/**
 * A number the page is set by, from `min` to `max`: `change` takes another one a person gives, and the field then shows
 * the one kept (`takeNumber`).
 */
function numberField(
  text: string,
  [min, max, step]: readonly [number, number, number],
  kept: () => number,
  change: (value: number) => void,
) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  Object.assign(input, { type: 'number', min: String(min), max: String(max), step: String(step) });
  const show = () => (input.value = String(Math.round(kept() * 1000) / 1000));
  input.addEventListener('change', () =>
    takeNumber(
      input,
      (value) => {
        if (value < min || value > max) throw new RangeError(`${text} is from ${min} to ${max}`);
        if (value !== kept()) change(value);
      },
      show,
    ),
  );
  show();
  label.append(text, input);
  return label;
}

/** The light's settings, which only redraw. */
function buildLightSettings() {
  const heading = document.createElement('h2');
  heading.textContent = 'Light';
  layersPanel.append(heading);
  for (const [key, label] of [
    ['shade', 'Shading'],
    ['cast', 'Cast shadows'],
  ] as const) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = lightSettings[key];
    box.addEventListener('change', () => {
      lightSettings[key] = box.checked;
      requestDraw();
    });
    row.append(box, label);
    layersPanel.append(row);
  }
  for (const [key, label, min, max, step] of [
    ['azimuth', 'Sun azimuth (°)', 0, 360, 5],
    ['elevation', 'Sun elevation (°)', 0, 90, 5],
    ['ambient', 'Ambient', 0, 1, 0.05],
  ] as const)
    layersPanel.append(
      numberField(
        label,
        [min, max, step],
        () => lightSettings[key],
        (value) => {
          lightSettings[key] = value;
          requestDraw();
        },
      ),
    );
}

/** The course map's settings, which solve it again when changed (the height scale only redraws). */
function buildMapSettings() {
  const heading = document.createElement('h2');
  heading.textContent = 'Course map';
  layersPanel.append(heading);
  for (const [key, label, min, max, step] of [
    ['spacing', 'Grid (m)', 0.5, 50, 0.5],
    ['margin', 'Margin (m)', 0, 2000, 10],
    ['tension', 'Tension t', 0, 1, 0.05],
    ['lambda', 'λ (per m)', 0, 1000, 0.1],
    ['wall', 'Wall cost μ', 0, 1000, 0.1],
    ['heightScale', 'Height scale', 0.1, 20, 0.1],
  ] as const)
    layersPanel.append(
      numberField(
        label,
        [min, max, step],
        () => mapSettings[key],
        (value) => {
          const set = () => (mapSettings[key] = value);
          if (key === 'heightScale') return keepOnRoad(set);
          set();
          solveMap();
        },
      ),
    );
  const row = document.createElement('label');
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = mapSettings.stripes;
  box.addEventListener('change', () => {
    mapSettings.stripes = box.checked;
    // A map solved with its stripes is drawn without them; one solved without has none to draw.
    if (box.checked && !loaded?.map?.striped) solveMap();
    else requestDraw();
  });
  row.append(box, 'Stripes');
  layersPanel.append(row);
}

/** How much the ground's heights are stretched: the course map's height scale, else none. */
const heightScale = () => (mapMode ? mapSettings.heightScale : 1);

/**
 * The road's frame at the focus: its centreline point (its height stretched), its heading and its grade's angle (nose
 * up positive), as stretched.
 */
function roadFrame() {
  const { placed, s } = loaded!.focus;
  const p: number[] = [];
  sectionPoint(loaded!.layout, placed, s, 0, 0, p);
  const k = heightScale();
  const grade = Math.atan(k * placed.section.height.sampleDifferential(s).dYdS);
  return { x: p[0]!, y: p[1]! * k, z: p[2]!, heading: sectionHeading(placed, s), grade };
}

/**
 * `change` (a new focus or height scale) with the camera kept where it stands relative to the road at the focus: its
 * place along and across the road and above it, and its yaw and pitch against the road's heading and grade.
 */
function keepOnRoad(change: () => void) {
  if (!loaded) return change();
  const before = roadFrame();
  const dx = camera.position[0] - before.x,
    dz = camera.position[2] - before.z;
  const along = dx * Math.sin(before.heading) + dz * Math.cos(before.heading),
    across = dx * Math.cos(before.heading) - dz * Math.sin(before.heading),
    up = camera.position[1] - before.y;
  const yaw = camera.yaw - before.heading,
    pitch = camera.pitch + before.grade;
  change();
  const after = roadFrame();
  camera.position = [
    after.x + along * Math.sin(after.heading) + across * Math.cos(after.heading),
    after.y + up,
    after.z + along * Math.cos(after.heading) - across * Math.sin(after.heading),
  ];
  camera.yaw = after.heading + yaw;
  camera.pitch = pitch - after.grade;
  requestDraw();
}

/** The export's settings: the picture's width in pixels, what lies behind the course and the solid color. */
const exportSettings: { width: number; background: Background; color: string } = {
  width: 4096,
  background: 'sky',
  color: '#000000',
};

function buildExportSettings() {
  const heading = document.createElement('h2');
  heading.textContent = 'Export';
  const width = numberField(
    'Width (px)',
    [256, gpu.largestOffscreen, 256],
    () => exportSettings.width,
    (value) => (exportSettings.width = Math.round(value)),
  );
  const background = document.createElement('label');
  const select = document.createElement('select');
  for (const [value, text] of [
    ['sky', 'Sky'],
    ['solid', 'Solid color'],
    ['transparent', 'Transparent'],
  ])
    select.add(new Option(text, value));
  select.value = exportSettings.background;
  select.addEventListener('change', () => (exportSettings.background = select.value as Background));
  const color = document.createElement('input');
  color.type = 'color';
  color.value = exportSettings.color;
  color.addEventListener('input', () => (exportSettings.color = color.value));
  background.append('Background', select, color);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'on-course';
  button.textContent = 'Export PNG';
  button.addEventListener('click', () => void (loaded && exportPicture(loaded)));
  layersPanel.append(heading, width, background, button);
}

/** Texels a side of the export's shadow maps at most: four of them hold 256 MB. */
const LARGEST_SHADOW_SIZE = 4096;

/**
 * The current view drawn again as a picture `exportSettings.width` pixels wide, of the screen's shape, with its lines
 * and labels as wide against it as on the screen, saved as a PNG file named by what is drawn. What came of it is told of
 * the course drawn, whatever the page shows by then.
 */
async function exportPicture(course: Loaded) {
  try {
    tell(course, `exported ${await savePicture(`${course.layout.course.id}-${mapMode ? 'map' : 'view'}`)}`);
  } catch (error) {
    tell(course, messageOf(error));
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `notice` said of `course`, in place of the last. */
function tell(course: Loaded, notice: string) {
  course.notice = notice;
  showStatus();
}

/**
 * What a person asks for, apart from what is shown: `change` sets it and makes what it draws, which takes the shown one's
 * place once all of it is made. Where that fails, `undo` sets it back, what was shown stays, and the page says why.
 */
function take(change: () => void, undo: () => void) {
  let notice = '';
  try {
    change();
  } catch (error) {
    undo();
    console.error(error);
    notice = `not drawn as asked: ${messageOf(error)}`;
  }
  if (loaded) tell(loaded, notice);
  requestDraw();
}

/** The current view drawn and saved as `name` and its size; the file's name. */
async function savePicture(name: string): Promise<string> {
  const { width } = exportSettings;
  const height = Math.max(1, Math.round((width * canvas.clientHeight) / canvas.clientWidth));
  const ratio = width / canvas.clientWidth;
  const hex = exportSettings.color;
  const color = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  let view!: ViewParameters;
  let pixels: Uint8ClampedArray<ArrayBuffer>;
  try {
    pixels = gpu.renderOffscreen(width, height, () => {
      // Its shadows as fine against its pixels as the screen's against the screen's, as far as the GPU holds them.
      const shadowSize = Math.min(
        gpu.largestTexture,
        LARGEST_SHADOW_SIZE,
        2 ** Math.ceil(Math.log2((SHADOW_SIZE * width) / Math.max(1, canvas.width))),
      );
      view = render(width, height, ratio, exportSettings.background, color, Math.max(SHADOW_SIZE, shadowSize));
    });
  } finally {
    // However it went, the screen is drawn again, with shadow maps of its own size.
    requestDraw();
  }
  const picture = document.createElement('canvas');
  picture.width = width;
  picture.height = height;
  const context = picture.getContext('2d')!;
  context.putImageData(new ImageData(pixels, width, height), 0, 0);
  drawLabels(context, view, ratio);
  const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The picture could not be made');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name}-${width}x${height}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return link.download;
}

/** The course map on or off: its ground ends at the course limits, where its terrain begins. */
function setMapMode(on: boolean) {
  keepOnRoad(() =>
    take(
      () => {
        mapMode = on;
        rebuildSurfaces();
      },
      () => (mapMode = !on),
    ),
  );
  mapButton.setAttribute('aria-pressed', String(mapMode));
  buildLayers();
  // A solved map is kept for the next look; an unfinished one ends.
  if (!loaded?.map?.solved) solveMap();
  showStatus();
}

/**
 * The open course's map solved for the page's settings, if the page shows it: a solve under way ends, and the terrain
 * drawn stays until the new one is.
 */
function solveMap() {
  if (!loaded) return;
  const course = loaded;
  course.map?.end();
  course.map = mapMode
    ? solveCourseMap(
        course.layout,
        mapSettings,
        ({ grid, heights, walls, stripes, pairColors }) => {
          course.terrain = course.held.renew('terrain', (part) =>
            gpu.terrainFrom(part, grid, heights, walls, stripes, pairColors),
          );
          requestDraw();
        },
        showStatus,
      )
    : null;
  showStatus();
  requestDraw();
}

/** Whether the GPU held the light's shadow maps when last asked. */
let shadowsHeld = true;

function showStatus() {
  if (!loaded || opening) return;
  status.textContent =
    describe(loaded) +
    (mapMode && loaded.map ? `; course map: ${loaded.map.status}` : '') +
    (shadowsHeld ? '' : '; no shadows: the GPU cannot hold their maps') +
    (loaded.notice && `; ${loaded.notice}`);
}

/** What a layer shown or hidden draws, made where it is not yet. */
function layerChanged(key: LayerKey) {
  if (!loaded) return;
  if (key === 'outside' || (key === 'materials' && !loaded.surfaces.ground.materials)) rebuildSurfaces();
  else ensureLayer(loaded, key);
}

/** Build a line layer or curtain of `course` the first time it is shown. */
function ensureLayer(course: Loaded, key: LayerKey) {
  if (!shown.get(key)) return;
  const { layout, held, lines } = course;
  const build = LINE_LAYERS[key];
  if (build && !lines.has(key)) {
    const layer = build(layout);
    lines.set(key, { mesh: held.renew(key, (part) => gpu.linesFrom(part, layer.lines)), labels: layer.labels });
  }
  if (key === 'limits' && !course.limits)
    course.limits = held.renew(key, (part) => gpu.meshFrom(part, buildLimitCurtains(layout)));
}

/** The line layers of `course` shown, in the layers' own order, whichever was built first. */
const shownLines = (course: Loaded) =>
  LAYERS.flatMap(({ key }) => {
    const layer = shown.get(key) && course.lines.get(key);
    return layer ? [{ key, ...layer }] : [];
  });

/** The drawn ground's width beyond each course limit: none in the course map, whose terrain lies beyond them. */
const drawnWidth = () => (!mapMode && shown.get('outside') ? displayWidth : 0);

/** The ground, its marks beyond the clearance and the clearance lines, and the boards, whose bands reach its edge. */
function makeSurfaces({ layout, document, held }: Pick<Loaded, 'layout' | 'document' | 'held'>): Surfaces {
  const width = drawnWidth();
  const built = buildGround(layout, width, null);
  const { textures, meshes, outlines, anchors, records } = buildBoards(layout, document, width);
  return held.renew('surfaces', (part) => {
    const atlas = gpu.atlasFrom(
      part,
      textures.size,
      textures.pages,
      textures.frames,
      FRAME_TABLE_WIDTH,
      textures.palettes,
    );
    return {
      ground: {
        colors: gpu.meshFrom(part, built.ground),
        materials: shown.get('materials')
          ? gpu.meshFrom(part, buildGround(layout, width, materialColors).ground)
          : null,
        unclear: gpu.meshFrom(part, built.unclear),
        clearance: gpu.linesFrom(part, built.clearance),
      },
      boards: {
        meshes: Object.fromEntries(
          Object.entries(meshes).map(([key, builder]) => [key, gpu.boardsFrom(part, builder, atlas)]),
        ) as Record<keyof BoardMeshes, GpuBoards>,
        outlines: Object.fromEntries(
          Object.entries(outlines).map(([key, builder]) => [key, gpu.linesFrom(part, builder)]),
        ) as Record<PictureMesh, GpuMesh>,
        anchors: gpu.linesFrom(part, anchors),
        records,
      },
    };
  });
}

function rebuildSurfaces() {
  if (!loaded) return;
  loaded.surfaces = makeSurfaces(loaded);
}

/** Free what a course holds: its map's worker and everything of it on the GPU. */
function release(course: Loaded) {
  course.map?.end();
  course.held.end();
}

// A course's display name is the course index's.
const nameOf = (id: string) => courseIndex.find((entry) => entry.id === id)!.name;
const describe = (course: Loaded) =>
  `${nameOf(course.layout.course.id)} (${course.layout.course.type}), ${course.layout.sections.length} Sections`;

/**
 * A course made whole, its focus at route station `at`, with every layer shown; where anything of it fails, nothing of it
 * is left.
 */
function prepareCourse(layout: CourseLayout, document: CourseDocument, at: number): Loaded {
  const held = gpu.holdings();
  try {
    const focus = focusOf(layout, at);
    const prepared: Loaded = {
      layout,
      document,
      held,
      surfaces: makeSurfaces({ layout, document, held }),
      lines: new Map(),
      limits: null,
      focus,
      sky: skyOf(layout, held, focus, null),
      selected: null,
      map: null,
      terrain: null,
      drive: createDrive(layout.course, layout.route),
      notice: '',
    };
    for (const layer of LAYERS) ensureLayer(prepared, layer.key);
    return prepared;
  } catch (error) {
    held.end();
    throw error;
  }
}

/** Whether a course is opening: the status line is its progress, and no other can be chosen. */
let opening = false;
/** Open a course: at `at`, in the game's camera there, or where it is no place of this course, at its start from above. */
async function openCourse(id: string, at: CoursePlace | null = null) {
  opening = true;
  status.textContent = `Opening ${id}…`;
  courseSelect.disabled = true;
  try {
    const course = await loadDeliveredCourse(content, id, materials, (bytes, total) => {
      status.textContent = `Opening ${id}: ${Math.floor((bytes / total) * 100)}% of its files`;
    });
    const written = requireLoaded(readCourseDocumentBytes(await content.bytes('course', id)));
    status.textContent = `Laying out ${id}…`;
    await new Promise((resolve) => setTimeout(resolve));
    const layout = layOutCourse(course);
    const station = at && stationOf(layout, at);
    const prepared = prepareCourse(layout, written, station ?? 0);
    if (at && station === null && (at.section !== null || at.course !== id))
      prepared.notice = `the address names no such place: ${at.course}${at.section === null ? '' : `, ${at.section}, ${at.s} m`}`;
    // A drive and a lane chosen belong to the course they were on.
    setDriving(false);
    driveSettings.lane = null;
    if (loaded) release(loaded);
    loaded = prepared;
    offerCourse();
    info.hidden = true;
    const length = routeLength(layout.route);
    slider.max = String(length);
    slider.step = String(Math.max(0.1, length / 4000));
    showFocus(prepared);
    refreshLanes();
    if (station === null) viewTop();
    else viewGame();
  } catch (error) {
    // The course drawn, if any, stays, and stays the one chosen.
    if (loaded) courseSelect.value = loaded.layout.course.id;
    status.textContent = `${id} did not open: ${messageOf(error)}`;
    throw error;
  } finally {
    opening = false;
    courseSelect.disabled = false;
  }
  showStatus();
  solveMap();
}

function focusOf(layout: CourseLayout, s: number): Focus {
  const occurrence = routeOccurrenceAt(layout.route, s);
  const placed = layout.sections.find((p) => p.occurrence === occurrence)!;
  return {
    placed,
    s: Math.min(sectionPosition(occurrence, s, 0).s, placed.section.coordinates.domain.end),
    routeS: s,
  };
}

function focusAt(s: number) {
  const course = loaded!;
  try {
    const focus = focusOf(course.layout, s);
    const sky = skyOf(course.layout, course.held, focus, course.sky);
    Object.assign(course, { focus, sky });
  } catch (error) {
    tell(course, `not at ${s.toFixed(1)} m: ${messageOf(error)}`);
  }
  showFocus(course);
}

/** The focus on the slider, beside it and in the address. */
function showFocus({ layout, focus }: Loaded) {
  const section = focus.placed.section.id;
  slider.value = String(focus.routeS);
  sValue.textContent = `${focus.routeS.toFixed(1)} m · ${section} ${focus.s.toFixed(1)} m`;
  address({ course: layout.course.id, section, s: focus.s });
  requestDraw();
}

/**
 * The sky at the focus, as the game's is the one at the point its camera follows: the game's own sky along the Route
 * (`createRoadSky`), its maps by their yaw origins and, within a change, the share of lines already the new map's.
 */
function skyOf(layout: CourseLayout, held: GpuHoldings, focus: Focus, before: Sky | null): Sky {
  const sky = layout.sky.skyAt(focus.routeS);
  const backgrounds = sky.from ? [sky.to, sky.from] : [sky.to];
  const of = backgrounds.map((background) => ('color' in background ? background.color : background.image));
  // The pictures stay while the maps are the same.
  const pictures =
    before?.maps.length === of.length && of.every((each, i) => each === before.maps[i]!.of)
      ? before.maps.map((map) => map.picture)
      : held.renew('sky', (part) => backgrounds.map((background) => gpu.skyFrom(part, skyImage(background))));
  return {
    road: layout.sky.skyYawAt(focus.routeS, sectionHeading(focus.placed, focus.s)),
    maps: backgrounds.map((background, i) => ({
      of: of[i]!,
      picture: pictures[i]!,
      ...('color' in background
        ? { yawX: 0, horizonY: 0 }
        : {
            yawX: backgroundYawX(background, 0, CAMERA_DEFINITION.focalLength) + CAMERA_DEFINITION.centerX,
            horizonY: background.imageHorizonY,
          }),
    })),
    newLines: sky.from ? newLineCount(LOGICAL_HEIGHT, sky.p) : LOGICAL_HEIGHT,
  };
}

/** A sky's pixels as the game presents them: RGB555 painted row by row, expanded to RGBA; one color is one pixel. */
function skyImage(background: SkyBackground): SkyImage {
  let pixels: Uint16Array, width: number, height: number;
  if ('color' in background) [pixels, width, height] = [Uint16Array.of(background.color), 1, 1];
  else {
    const image = background.image;
    [pixels, width, height] = [new Uint16Array(image.width * image.height), image.width, image.height];
    for (let y = 0; y < height; y++) image.paintRow(pixels, y * width, 0, y, width);
  }
  const rgba = new Uint32Array(pixels.length);
  expandRgb555Pixels(pixels, rgba);
  return { width, height, rgba: new Uint8Array(rgba.buffer) };
}

function setPerspective(perspective: boolean) {
  camera.perspective = perspective;
  projectionButton.setAttribute('aria-pressed', String(perspective));
  projectionButton.textContent = perspective ? 'Perspective' : 'Parallel';
  showMotion();
}

/** The eye's speed, or a parallel view's scale, where the page shows it. */
function showMotion() {
  speedOutput.textContent = camera.perspective
    ? `${camera.speed < 10 ? camera.speed.toFixed(1) : Math.round(camera.speed)} m/s`
    : `scale ${Math.round(camera.distance)} m`;
}

/** Straight down from as high as shows the whole course (as large in a parallel view). */
function viewTop() {
  const { bounds } = loaded!.layout;
  const focal = viewFocal(canvas.clientWidth, canvas.clientHeight);
  const extent = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 100);
  const height = ((extent / 2) * focal * 1.1) / (Math.min(canvas.clientWidth, canvas.clientHeight) / 2);
  camera.position = [
    (bounds.minX + bounds.maxX) / 2 - loaded!.layout.origin.x,
    roadFrame().y + height,
    (bounds.minZ + bounds.maxZ) / 2 - loaded!.layout.origin.z,
  ];
  camera.yaw = 0;
  camera.pitch = Math.PI / 2;
  camera.distance = height;
  showMotion();
  requestDraw();
}

/** Metres from the road the side view stands, and how high above it. */
const SIDE_DISTANCE = 200;
const SIDE_HEIGHT = 20;

/** From the right of the road at the focus, looking across at it. */
function viewSide() {
  const frame = roadFrame();
  camera.position = [
    frame.x + SIDE_DISTANCE * Math.cos(frame.heading),
    frame.y + SIDE_HEIGHT,
    frame.z - SIDE_DISTANCE * Math.sin(frame.heading),
  ];
  camera.yaw = frame.heading - Math.PI / 2;
  camera.pitch = Math.atan(SIDE_HEIGHT / SIDE_DISTANCE);
  camera.distance = SIDE_DISTANCE;
  showMotion();
  requestDraw();
}

/**
 * The game's camera behind a car standing in the chosen lane at the focus, facing along it and pitched to the road's
 * grade there (the lying plane's), as the camera is fixed to the body: `updateCamera` with the camera definition,
 * carried to the world by the occurrence.
 */
function viewGame() {
  if (!loaded) return;
  const pose = loaded.drive.pose(loaded.drive.car(loaded.focus.routeS, chosenLane(), driveSettings.speed / 3.6));
  const { occurrence } = pose;
  const coordinates = occurrence.section.coordinates;
  const vehicle = {
    x: 0,
    z: 0,
    yaw: pose.heading - occurrence.rotation,
    course: { s: pose.s, l: pose.l },
    renderY: pose.y,
    // Nose-up positive, the grade's angle.
    sprungPitch: Math.atan(pose.grade),
    longitudinalSpeed: 0,
    lateralSpeed: 0,
  };
  const game = updateCamera(createCameraRig(), { coordinates }, vehicle, CAMERA_DEFINITION, 'FACING');
  const world = transformPlanarPoint(occurrence.worldFromSection, game);
  // The camera stands as high above the stretched road as above the road.
  camera.position = [
    world.x - loaded.layout.origin.x,
    game.y + (heightScale() - 1) * vehicle.renderY,
    world.z - loaded.layout.origin.z,
  ];
  setPerspective(true);
  camera.yaw = game.yaw + occurrence.rotation;
  camera.pitch = game.pitch;
  requestDraw();
}

/** The drive's settings: the lane (an index at the focus, or the one nearest the centreline) and the speed, km/h. */
const driveSettings: { lane: number | null; speed: number } = { lane: null, speed: 120 };
let laneSelect: HTMLSelectElement | null = null;

/** The lane the car takes at the focus: the chosen one where it is there, else the one nearest the centreline. */
function chosenLane(): number {
  const drive = loaded!.drive;
  const s = loaded!.focus.routeS;
  const lanes = drive.lanesAt(s);
  return driveSettings.lane !== null && driveSettings.lane < lanes.length ? driveSettings.lane : drive.nearestLane(s);
}

/** The lanes at the focus, left to right, in the drive's lane menu. */
function refreshLanes() {
  if (!laneSelect || !loaded) return;
  const s = loaded.focus.routeS;
  const chosen = chosenLane();
  laneSelect.replaceChildren(
    ...loaded.drive
      .lanesAt(s)
      .map(
        (lane) =>
          new Option(`${lane.index + 1}: ${lane.l.toFixed(1)} m, ${lane.width.toFixed(1)} m wide`, String(lane.index)),
      ),
  );
  laneSelect.value = String(chosen);
}

function buildDriveSettings() {
  const heading = document.createElement('h2');
  heading.textContent = 'Drive';
  const lane = document.createElement('label');
  laneSelect = document.createElement('select');
  laneSelect.addEventListener('change', () => (driveSettings.lane = Number(laneSelect!.value)));
  lane.append('Lane', laneSelect);
  const speed = numberField(
    'Speed (km/h)',
    [0, 400, 10],
    () => driveSettings.speed,
    (value) => (driveSettings.speed = value),
  );
  layersPanel.append(heading, lane, speed);
  refreshLanes();
}

/**
 * The camera on the car: where it stands and how it looks in the car's frame (along the car's heading pitched to the
 * road's grade, both as stretched), kept as the car goes and changed only by hand.
 */
interface Rig {
  readonly at: readonly number[];
  readonly yaw: number;
  readonly pitch: number;
}

/** The car's frame as drawn: its point (relative to the layout's origin, its height stretched) and its axes. */
function carFrame(pose: CarPose) {
  const k = heightScale();
  const pitch = Math.atan(k * pose.grade);
  const forward = [Math.sin(pose.heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(pose.heading) * Math.cos(pitch)];
  const right = [Math.cos(pose.heading), 0, -Math.sin(pose.heading)];
  const up = [
    forward[1]! * right[2]! - forward[2]! * right[1]!,
    forward[2]! * right[0]! - forward[0]! * right[2]!,
    forward[0]! * right[1]! - forward[1]! * right[0]!,
  ];
  const origin = [pose.x - loaded!.layout.origin.x, pose.y * k, pose.z - loaded!.layout.origin.z];
  return { origin, axes: [forward, right, up], heading: pose.heading, pitch };
}

function rigOf(pose: CarPose): Rig {
  const frame = carFrame(pose);
  const d = camera.position.map((p, i) => p - frame.origin[i]!);
  const at = frame.axes.map((axis) => axis[0]! * d[0]! + axis[1]! * d[1]! + axis[2]! * d[2]!);
  return { at, yaw: camera.yaw - frame.heading, pitch: camera.pitch + frame.pitch };
}

function ride(pose: CarPose, rig: Rig) {
  const frame = carFrame(pose);
  camera.position = [0, 1, 2].map(
    (i) => frame.origin[i]! + frame.axes.reduce((sum, axis, a) => sum + axis[i]! * rig.at[a]!, 0),
  ) as [number, number, number];
  camera.yaw = frame.heading + rig.yaw;
  camera.pitch = clampPitch(rig.pitch - frame.pitch);
}

/** The drive under way: its car, the camera's rig on it, which a hand moves, and what ends its frames. */
interface Driving {
  readonly car: Car;
  rig: Rig;
  readonly stop: () => void;
}
let driving: Driving | null = null;

/** A drive begun at the focus, or the one under way ended, as a view or place chosen (`look`) ends it. */
function setDriving(on: boolean) {
  if (driving) {
    driving.stop();
    driving = null;
    refreshLanes();
  }
  driveButton.setAttribute('aria-pressed', String(on));
  if (!on || !loaded) return;
  const { drive, layout, focus } = loaded;
  const car = drive.car(focus.routeS, chosenLane(), driveSettings.speed / 3.6);
  const begun: Driving = {
    car,
    rig: rigOf(drive.pose(car)),
    // Each frame, the car on by the time since the last, the camera with it, the slider following.
    stop: eachFrame((seconds) => {
      const going = drive.advance(car, (driveSettings.speed / 3.6) * seconds);
      // The car's occurrence drawn where the layout lays its Section, on any lap.
      const pose = drive.pose(car);
      ride(pose, begun.rig);
      focusAt(Math.min(pose.routeS, routeLength(layout.route)));
      if (!going) setDriving(false);
      return going;
    }),
  };
  driving = begun;
}

/** Every view or place chosen goes through here: `place` the camera, the drive under way ended. */
function look(place: () => void) {
  setDriving(false);
  place();
  showMotion();
  requestDraw();
}

let drawPending = false;
function requestDraw() {
  if (drawPending) return;
  drawPending = true;
  requestAnimationFrame(draw);
}

const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);
/** The focal length of the view, in pixels of a `width` by `height` view: the game's frame fitted to it. */
const viewFocal = (width: number, height: number) =>
  focalPixels(width, height, CAMERA_DEFINITION.focalLength, LOGICAL_WIDTH, LOGICAL_HEIGHT);

function draw() {
  drawPending = false;
  const ratio = pixelRatio();
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio)),
    height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const view = render(width, height, ratio, 'sky');
  if (labelCanvas.width !== width || labelCanvas.height !== height) {
    labelCanvas.width = width;
    labelCanvas.height = height;
  }
  const context = labelCanvas.getContext('2d')!;
  context.clearRect(0, 0, width, height);
  drawLabels(context, view, ratio);
}

/** Whether a mesh of the pictures shows: every layer it is of. */
const boardShown = (mesh: PictureMesh) => BOARD_LAYERS[mesh].every((layer) => shown.get(layer));

/** What lies behind the course: the sky (where its layer is shown), a solid color, or nothing. */
type Background = 'sky' | 'solid' | 'transparent';
/** The screen's color behind the sky. */
const SCREEN_COLOR = [0.05, 0.05, 0.08];

/** The shown layers in a `width` by `height` view at `ratio` device pixels to a CSS pixel; its parameters. */
function render(
  width: number,
  height: number,
  ratio: number,
  background: Background,
  color = SCREEN_COLOR,
  shadowSize = SHADOW_SIZE,
) {
  const focal = viewFocal(width, height);
  const view = viewParameters(camera, width, height, ratio, focal, heightScale());
  const light = frameLight();
  gpu.begin(view, background === 'transparent' ? [0, 0, 0, 0] : color, light);
  if (!loaded) return view;
  const {
    surfaces: { ground, boards },
    sky,
    terrain,
  } = loaded;
  if (background === 'sky' && shown.get('sky'))
    gpu.drawSky(view.rayFromScreen, CAMERA_DEFINITION.focalLength, sky.road, sky.maps, sky.newLines);
  const surface = (shown.get('materials') && ground.materials) || ground.colors;
  const mapped = mapMode ? terrain : null;
  const tint = shown.get('form') ? 0.6 : 0;
  if (light && lightSettings.cast) {
    const standing = STANDING_MESHES.filter(boardShown).map((mesh) => boards.meshes[mesh]);
    const held = gpu.drawShadowMaps(view, [surface], mapped, standing, shadowSize);
    if (held !== shadowsHeld) {
      shadowsHeld = held;
      showStatus();
    }
  }
  gpu.drawMesh(surface, view, 'ground');
  if (mapped) gpu.drawTerrain(mapped, view, TERRAIN_COLOR, mapSettings.stripes);
  // What lies on the ground draws onto it: the shadows halve it first, then the lying rows cover it.
  if (shown.get('shadows')) gpu.drawShadows(boards.meshes.shadows, view, view.eye);
  for (const mesh of LYING_MESHES.filter(boardShown)) gpu.drawBoards(boards.meshes[mesh], view, view.eye, true, tint);
  if (shown.get('unclear')) gpu.drawMesh(ground.unclear, view, 'translucent');
  if (shown.get('clearance')) gpu.drawLines(ground.clearance, view, LINE_WIDTH, true);
  for (const { key, mesh } of shownLines(loaded)) if (key !== 'objects') gpu.drawLines(mesh, view, LINE_WIDTH, true);
  for (const mesh of STANDING_MESHES.filter(boardShown))
    gpu.drawBoards(boards.meshes[mesh], view, view.eye, false, tint);
  if (shown.get('objects')) gpu.drawLines(loaded.lines.get('objects')?.mesh ?? null, view, LINE_WIDTH, true);
  if (shown.get('outlines'))
    for (const mesh of [...LYING_MESHES, ...STANDING_MESHES].filter(boardShown))
      gpu.drawLines(boards.outlines[mesh], view, LINE_WIDTH / 2, true);
  if (shown.get('anchors')) gpu.drawLines(boards.anchors, view, LINE_WIDTH, true);
  if (shown.get('limits')) gpu.drawMesh(loaded.limits, view, 'translucent');
  return view;
}

/** The shown layers' labels into `context`, nearest first, none over another. */
function drawLabels(context: CanvasRenderingContext2D, view: ViewParameters, ratio: number) {
  if (!loaded) return;
  const placed: { x: number; y: number; depth: number; label: Label }[] = [];
  const v = view.view,
    p = view.projection;
  for (const { labels } of shownLines(loaded))
    for (const label of labels) {
      const [x, unscaled, z] = label.at as [number, number, number];
      const y = unscaled * view.heightScale;
      const ex = v[0]! * x + v[4]! * y + v[8]! * z + v[12]!,
        ey = v[1]! * x + v[5]! * y + v[9]! * z + v[13]!,
        ez = v[2]! * x + v[6]! * y + v[10]! * z + v[14]!;
      if (view.perspective && ez > -0.1) continue;
      const w = view.perspective ? -ez : 1;
      const sx = ((p[0]! * ex) / w + 1) * 0.5 * view.width,
        sy = (1 - (p[5]! * ey) / w) * 0.5 * view.height;
      if (sx < -50 || sy < -20 || sx > view.width + 50 || sy > view.height + 20) continue;
      placed.push({ x: sx, y: sy, depth: -ez, label });
    }
  placed.sort((a, b) => a.depth - b.depth);
  context.font = `${12 * ratio}px system-ui, sans-serif`;
  context.textBaseline = 'bottom';
  const taken: number[][] = [];
  for (const item of placed) {
    if (taken.length >= 300) break;
    const w = context.measureText(item.label.text).width + 6 * ratio,
      h = 16 * ratio;
    const box = [item.x, item.y - h, item.x + w, item.y];
    if (taken.some((t) => box[0]! < t[2]! && box[2]! > t[0]! && box[1]! < t[3]! && box[3]! > t[1]!)) continue;
    taken.push(box);
    context.fillStyle = 'rgb(0 0 0 / 60%)';
    context.fillRect(box[0]!, box[1]!, w, h);
    context.fillStyle = item.label.color;
    context.fillText(item.label.text, item.x + 3 * ratio, item.y - 2 * ratio);
  }
}

/** The board a tap chose shown: its data, and a button to look at it; or none. */
function select(hit: { readonly record: BoardRecord; readonly lying: boolean } | null) {
  if (!loaded) return;
  loaded.selected = hit && hit.record;
  info.hidden = !hit;
  if (!hit) return;
  const { record, lying } = hit;
  const leaf = record.leaf;
  const kind = [
    lying ? 'lying rows' : 'standing rows',
    record.movable
      ? 'movable object'
      : record.placed.section.appearance.objectPictures.includes(record.index)
        ? 'solid fixed object'
        : 'scenery',
    record.image.extend
      ? `continuing ${Object.entries(record.image.extend)
          .map(([side, texels]) => `${side} by ${texels}`)
          .join(' and ')}`
      : '',
  ];
  const rows: [string, string][] = [
    ['Kind', kind.filter(Boolean).join(', ')],
    ['Image', record.image.name],
    ['Palette', record.palette],
    ['Section', record.placed.section.id],
    ['s', `${record.s.toFixed(3)} m (course ${(record.placed.routeStart + record.s).toFixed(1)} m)`],
    ['l', `${record.l.toFixed(3)} m`],
    ['Height', `${record.base[1]!.toFixed(3)} m, ground offset ${record.groundOffset} m`],
    ['Placement', `${record.index} of the Section's sprites`],
    [
      'Written',
      `${leaf.path}${leaf.copies.length ? `, ${leaf.copies.map((copy) => `copy ${copy.index} of ${copy.path}`).join(', ')}` : ', not repeated'}`,
    ],
    [
      'Size',
      `${record.image.width} × ${record.image.height} texels, anchor (${record.image.anchorX}, ${record.image.anchorY})`,
    ],
  ];
  infoList.replaceChildren(
    ...rows.flatMap(([term, value]) => {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd');
      dt.textContent = term;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

/** A tap that did not turn the view picks the nearest shown board under it. */
function attachPicking() {
  let down: { x: number; y: number; time: number; id: number } | null = null;
  // The pointers held, by id: one released anywhere, or lost, is no longer held.
  const held = new Set<number>();
  canvas.addEventListener('pointerdown', (event) => {
    held.add(event.pointerId);
    down =
      held.size === 1 ? { x: event.clientX, y: event.clientY, time: performance.now(), id: event.pointerId } : null;
  });
  const end = (event: PointerEvent) => {
    if (!held.delete(event.pointerId)) return;
    const start = down;
    down = null;
    if (!start || start.id !== event.pointerId || event.type !== 'pointerup' || !loaded) return;
    // With the pointer held, the mouse only looks.
    if (document.pointerLockElement === canvas) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 || performance.now() - start.time > 600)
      return;
    const rect = canvas.getBoundingClientRect();
    const ray = screenRay(
      camera,
      event.clientX - rect.left,
      event.clientY - rect.top,
      rect.width,
      rect.height,
      viewFocal(rect.width, rect.height),
    );
    const hit = pickBoard(loaded.surfaces.boards.records, ray.origin, ray.direction, heightScale(), (quad) =>
      boardShown(quad.mesh),
    );
    select(hit);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);
}

attachFlyControls(
  canvas,
  camera,
  (motion) => {
    moveCamera(camera, motion);
    // On the car, a move by hand is the camera's new place on it.
    if (driving && loaded) driving.rig = rigOf(loaded.drive.pose(driving.car));
    showMotion();
    requestDraw();
  },
  () => {
    showMotion();
    requestDraw();
  },
);
attachPicking();
window.addEventListener('resize', requestDraw);
courseSelect.addEventListener('change', () => void openCourse(courseSelect.value));
slider.addEventListener('input', () => {
  look(() => keepOnRoad(() => focusAt(Number(slider.value))));
  refreshLanes();
});
driveButton.addEventListener('click', () => setDriving(!driving));
layersButton.addEventListener('click', () => {
  const open = layersPanel.hidden;
  layersPanel.hidden = !open;
  layersButton.setAttribute('aria-expanded', String(open));
});
mustGet('view-top').addEventListener('click', () => look(viewTop));
mustGet('view-side').addEventListener('click', () => look(viewSide));
mustGet('view-game').addEventListener('click', () => look(viewGame));
mapButton.addEventListener('click', () => setMapMode(!mapMode));
projectionButton.addEventListener('click', () => {
  setPerspective(!camera.perspective);
  requestDraw();
});
mustGet('info-close').addEventListener('click', () => select(null));
mustGet('info-focus').addEventListener('click', () => {
  if (!loaded?.selected) return;
  const { placed, s, base, road } = loaded.selected;
  look(() => {
    focusAt(placed.routeStart + s);
    // The picture at the middle of the view, the eye as it looks, 20 m before it.
    const { forward } = cameraBasis(camera);
    const at = [base[0]!, base[1]! + (heightScale() - 1) * road, base[2]!];
    camera.position = [0, 1, 2].map((i) => at[i]! - forward[i]! * LOOK_HERE_METERS) as [number, number, number];
  });
  refreshLanes();
});

buildLayers();
const first = courses.find((id) => id === place?.course) ?? courses[0]!;
courseSelect.value = first;
await openCourse(first, place);
