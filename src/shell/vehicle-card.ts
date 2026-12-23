import { TEXT_MARKS, TEXT_PALETTES, TEXT_TILE_SIZE } from '../image/text-tiles.js';
import {
  createCompetitorObservation,
  writeCompetitorPowertrain,
  type CompetitorObservation,
} from '../race/competitor-observation.js';
import { SIM_DT } from '../race/fixed-step.js';
import type { CompiledDrivingDefinition } from '../vehicle/compiled-driving-definition.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { fuelCutRpm, sampleEngineTorque } from '../vehicle/physics/automatic-powertrain.js';
import { drivenWheels } from '../vehicle/physics/vehicle-definitions.js';
import { createVehicleModel } from '../vehicle/physics/vehicle-model.js';
import { createHeldVehicle, updateHeldVehicle } from '../vehicle/physics/vehicle-physics.js';
import {
  createVehiclePaletteVariant,
  selectVehicleSprite,
  type VehicleSpriteImages,
  type VehicleSpriteSet,
} from '../vehicle/vehicle-sprite-set.js';
import { PLAYER_DEPTH_PIXELS_PER_METER } from '../view/display-scale.js';
import { drawScaledSprite, scaledSpriteBounds } from '../view/sprite.js';
import type { SoftwareSurface } from '../view/software-surface.js';
import { CARD, CARD_GROUND, type CardPage, type PageCanvas, type PixelBox } from './card-face.js';
import { createPageText, SHEET, smallWidth, unitOf } from './page-sheet.js';

const { margin, row, width } = SHEET;
const HALF = width / 2;
/** Where the card's parts stand: the picture over the chart at the right, and the table under the facts at the left. */
const PICTURE: PixelBox = Object.freeze({ x: margin + HALF + 4, y: 2 * row, width: HALF - 4, height: 36 });
const CHART: PixelBox = Object.freeze({ ...PICTURE, y: PICTURE.y + PICTURE.height });
const TABLE = Object.freeze({ x: margin, y: 11 * row, front: 36, rear: 64 });
/** The choice's text row. */
const CHOICE_ROW = 20;
/** A picture too large for its box shrinks from the player depth by this factor until every yaw image fits. */
const PICTURE_SCALE_STEP = 0.99;
/** The still card's picture: the yaw image 40 of a turn's 64, the vehicle seen from ahead and its right. */
const REST_TURN = 40 / 64;
/** At rest in focus the picture turns a yaw image every this many fixed steps (64 images in 6.4 s). */
const YAW_IMAGE_STEPS = 6;
/**
 * The free-revving engine at rest in focus, as on the catalog's ENGINE page: its throttle from each entry's fixed step
 * to the next one's, idle for 1.5 s, full for 1 s, closed for 1.5 s and full to the end of `steps`, again and again.
 */
const FREE_REV = Object.freeze({
  steps: 360,
  throttle: Object.freeze([
    Object.freeze({ step: 0, throttle: 0 }),
    Object.freeze({ step: 90, throttle: 1 }),
    Object.freeze({ step: 150, throttle: 0 }),
    Object.freeze({ step: 240, throttle: 1 }),
  ]),
});
/** The engine speed's marks on the curves: squares this many pixels about each crossing. */
const MARK_REACH = 1;
/**
 * The graph in its box: 20 % to 110 % of redline across it and 0 to each curve's maximum up it, `clear` pixels clear of
 * the box's edges, with grid lines every 10 % of redline and every quarter of the height.
 */
const GRAPH = Object.freeze({ clear: 3, first: 0.2, last: 1.1, grid: 0.1, levels: 4 });
/** The pictures stand this many pixels clear of their box's edges. */
const PICTURE_CLEAR = 2;
/** A lighter grey than DARK, for the graph's axes (RGB555 22, 22, 22). */
const GREY = 22 | (22 << 5) | (22 << 10);
const integer = (value: number) => Math.round(value).toString();
/** Power or torque: an integer from 10 up, one decimal below. */
const quantity = (value: number) => (Math.round(value * 10) >= 100 ? integer(value) : value.toFixed(1));

/** The curve's maximum torque and maximum power (kW), with their RPM: points C and D of the admitted curve. */
function enginePeaks(vehicle: CompiledVehicleDefinition) {
  const powertrain = vehicle.compiledVehicle.powertrain;
  const { peakTorqueRpm, peakPowerRpm } = powertrain;
  return {
    torque: sampleEngineTorque(powertrain, peakTorqueRpm),
    torqueRpm: peakTorqueRpm,
    power: (sampleEngineTorque(powertrain, peakPowerRpm) * peakPowerRpm * 2 * Math.PI) / 60 / 1000,
    powerRpm: peakPowerRpm,
  };
}

/**
 * The pictures' one scale, the largest from the player depth down at which every yaw image, each standing at the same
 * anchor, fits the pictures' box, and the anchor that centres them in it.
 */
function pictureFit(images: VehicleSpriteImages, box: PixelBox) {
  const assets = Array.from(
    { length: images.yawVariants },
    (_, i) => selectVehicleSprite(images, (i * Math.PI * 2) / images.yawVariants).asset,
  );
  for (let scale = PLAYER_DEPTH_PIXELS_PER_METER; ; scale *= PICTURE_SCALE_STEP) {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const asset of assets) {
      const bounds = scaledSpriteBounds(asset, scale);
      [left, top] = [Math.min(left, bounds.left), Math.min(top, bounds.top)];
      [right, bottom] = [Math.max(right, bounds.right), Math.max(bottom, bounds.bottom)];
    }
    if (right - left <= box.width - 2 * PICTURE_CLEAR && bottom - top <= box.height - 2 * PICTURE_CLEAR)
      return {
        scale,
        x: box.x + box.width / 2 - (left + right) / 2,
        y: box.y + box.height / 2 - (top + bottom) / 2,
      };
  }
}

/**
 * The graph of `vehicle`'s engine in `box`: its edges, x and y by engine speed and share of a curve's maximum, and the
 * power and torque curves' shares, each of its maximum, by engine speed.
 */
function graphOf(vehicle: CompiledVehicleDefinition, box: PixelBox) {
  const powertrain = vehicle.compiledVehicle.powertrain,
    redline = powertrain.redlineRpm,
    peaks = enginePeaks(vehicle),
    left = box.x + GRAPH.clear,
    right = box.x + box.width - 1 - GRAPH.clear,
    top = box.y + GRAPH.clear,
    bottom = box.y + box.height - 1 - GRAPH.clear,
    perRedline = (right - left) / (GRAPH.last - GRAPH.first);
  return Object.freeze({
    redline,
    left,
    right,
    top,
    bottom,
    xOf: (rpm: number) => left + (rpm / redline - GRAPH.first) * perRedline,
    rpmOf: (x: number) => (GRAPH.first + (x - left) / perRedline) * redline,
    yOf: (share: number) => bottom - Math.round(Math.min(1, share) * (bottom - top)),
    power: (rpm: number) => (sampleEngineTorque(powertrain, rpm) * rpm * 2 * Math.PI) / 60 / (peaks.power * 1000),
    torque: (rpm: number) => sampleEngineTorque(powertrain, rpm) / peaks.torque,
  });
}

/**
 * The graph: DARK grid lines, lighter axes, the redline dashed RED, and the power (RED) and torque (YELLOW) curves, each
 * scaled so its maximum touches the top, a pixel wide and joined vertically between columns, from the larger of idle
 * and 20 % of redline to the fuel cut's entry.
 */
function drawGraph(
  canvas: PageCanvas,
  vehicle: CompiledVehicleDefinition,
  graph: ReturnType<typeof graphOf>,
  fuelCutEnterRedlineRatio: number,
) {
  const { surface } = canvas,
    powertrain = vehicle.compiledVehicle.powertrain;
  const grid = canvas.mainColor(TEXT_PALETTES.DARK);
  for (let k = 1; k <= GRAPH.levels; k++) surface.fillSpan(graph.yOf(k / GRAPH.levels), graph.left, graph.right, grid);
  for (let share = GRAPH.first + GRAPH.grid; share < GRAPH.last + 1e-9; share += GRAPH.grid) {
    const x = Math.round(graph.xOf(share * graph.redline));
    for (let y = graph.top; y < graph.bottom; y++) surface.setPixel(x, y, grid);
  }
  surface.fillSpan(graph.bottom, graph.left, graph.right, GREY);
  for (let y = graph.top; y <= graph.bottom; y++) surface.setPixel(graph.left, y, GREY);
  const red = canvas.mainColor(TEXT_PALETTES.RED),
    yellow = canvas.mainColor(TEXT_PALETTES.YELLOW);
  for (let y = graph.top; y < graph.bottom; y += 2) surface.setPixel(Math.round(graph.xOf(graph.redline)), y, red);
  const first = Math.ceil(graph.xOf(Math.max(powertrain.idleRpm, GRAPH.first * graph.redline))),
    last = Math.min(graph.right, Math.floor(graph.xOf(fuelCutRpm(graph.redline, fuelCutEnterRedlineRatio))));
  const curve = (share: (rpm: number) => number, color: number) => {
    let previous: number | null = null;
    for (let x = first; x <= last; x++) {
      const y = graph.yOf(share(graph.rpmOf(x))),
        from = previous ?? y;
      for (let row = Math.min(from, y); row <= Math.max(from, y); row++) surface.setPixel(x, row, color);
      previous = y;
    }
  };
  curve(graph.power, red);
  curve(graph.torque, yellow);
}

/**
 * The engine at the end of each fixed step of its free revving, its actuators, controls and powertrain as an observation
 * copies them: its model, as a run builds it, held and revved by `FREE_REV` from idle for two of its turns; the second repeats
 * from then on.
 */
function freeRevs(vehicle: CompiledVehicleDefinition, driving: CompiledDrivingDefinition) {
  const model = createVehicleModel({ vehicleDefinition: vehicle, drivingDefinition: driving }, SIM_DT);
  const engine = createHeldVehicle(model);
  return Array.from({ length: 2 * FREE_REV.steps }, (_, step) => {
    let throttle = 0;
    for (const entry of FREE_REV.throttle) if (entry.step <= step % FREE_REV.steps) throttle = entry.throttle;
    updateHeldVehicle(engine, model, { steering: 0, throttle, brake: 0 });
    const { powertrain } = engine;
    return Object.freeze({
      actuator: { ...engine.actuator },
      control: { ...engine.control },
      powertrain: { ...powertrain, afterfire: { ...powertrain.afterfire } },
    });
  });
}
/** The free revving's step `steps` after its start: the second turn repeats. */
const freeRevStep = (steps: number) => (steps < FREE_REV.steps ? steps : FREE_REV.steps + (steps % FREE_REV.steps));

/** How the card shows the vehicle's color: its name, and whether UP and DOWN may change it. */
export interface VehicleCardColor {
  readonly color: string;
  readonly changes: boolean;
}

/** A quantity of a vehicle's definition as its card writes it: to four significant figures, without trailing zeros. */
const figure = (value: number) => String(Number(value.toPrecision(4)));

/** What a vehicle's drive is called. */
const DRIVE_NAMES = Object.freeze({ front: 'FWD', rear: 'RWD', all: 'AWD' });

/**
 * What a vehicle's card says of it (K, 2026-11-12 and 2026-11-20), the same in every series and in FREE PLAY: the quantities its definition holds, in its units, and nothing worked
 * out from them but its engine's peaks, whose labels are the chart's legend. Along the title's foot its model year,
 * official label and engine with its kind; beside the picture its engine and its body's size and mass; a table of its
 * front and rear values; and its gears, final drive, centre of mass's height, inertias and drag.
 */
function vehicleFacts(vehicle: CompiledVehicleDefinition) {
  const { metadata } = vehicle.listing,
    peaks = enginePeaks(vehicle),
    m = vehicle.mechanics,
    p = m.powertrain,
    driven = drivenWheels(m),
    front = Math.round(m.frontDriveTorqueFraction * 100);
  const pair = (label: string, values: readonly [number, number], unit = '') => ({
    label,
    values: [figure(values[0]), figure(values[1])] as const,
    unit,
  });
  return {
    line: [
      { label: 'YEAR', value: metadata.physicsAnchor.modelYear.toUpperCase() },
      { label: 'TYPE', value: metadata.officialLabel?.toUpperCase() || '-' },
      { label: 'ENGINE', value: `${metadata.engine} ${metadata.engineKind}`.toUpperCase() },
    ],
    beside: [
      { label: 'DISP', value: figure(p.displacementCc), unit: 'CC' },
      { label: 'COMP', value: `${figure(p.compressionRatio)}:1` },
      { label: 'IDLE', value: integer(p.idleRpm), unit: 'RPM' },
      { label: 'REDLINE', value: integer(p.redlineRpm), unit: 'RPM' },
      {
        label: 'POWER',
        value: quantity(peaks.power),
        unit: 'KW',
        note: `/${integer(peaks.powerRpm)}`,
        ink: TEXT_PALETTES.RED,
        main: true,
      },
      {
        label: 'TORQUE',
        value: quantity(peaks.torque),
        unit: 'NM',
        note: `/${integer(peaks.torqueRpm)}`,
        ink: TEXT_PALETTES.YELLOW,
        main: true,
      },
      { label: 'DRIVE', value: DRIVE_NAMES[driven], ...(driven === 'all' && { note: `${front}/${100 - front}` }) },
      {
        label: 'L/W/H',
        value: [m.overallLength, m.overallWidth, m.overallHeight].map(figure).join('/'),
        unit: 'M',
      },
      { label: 'MASS', value: figure(m.mass), unit: 'KG' },
    ],
    table: [
      pair('TRACK', [m.frontTrack, m.rearTrack], 'M'),
      pair('CG-AXLE', [m.frontAxle, m.rearAxle], 'M'),
      pair('RIDE', [m.frontRideFrequency, m.rearRideFrequency], 'HZ'),
      pair('DAMPING', [m.frontDampingRatio, m.rearDampingRatio]),
      pair('TRAVEL', [m.frontQTravel, m.rearQTravel], 'M'),
      pair('WHL R', [m.frontWheelRadius, m.rearWheelRadius], 'M'),
      pair('WHL I', [m.frontWheelInertia, m.rearWheelInertia], 'KGM2'),
      pair('BRAKE', [m.frontBrakeTorqueMax, m.rearBrakeTorqueMax], 'NM'),
    ],
    rest: [
      { label: 'GEARS', value: p.gearRatios.map(figure).join(' ') },
      { label: 'FINAL', value: figure(p.finalDriveRatio) },
      { label: 'CG HT', value: figure(m.desiredCgHeight), unit: 'M' },
      { label: 'YAW I', value: figure(m.yawInertia), unit: 'KGM2' },
      { label: 'PITCH I', value: figure(m.pitchInertia), unit: 'KGM2' },
      { label: 'DRAG', value: figure(m.quadraticDrag), unit: 'KG/M' },
    ],
  };
}

/** The front and rear values: their columns' heads, and a row each of a label, two values and their unit. */
function paintTable(canvas: PageCanvas, rows: ReturnType<typeof vehicleFacts>['table']) {
  const { x, y, front, rear } = TABLE;
  canvas.small(x + front, y, 'FRONT', SHEET.dim);
  canvas.small(x + rear, y, 'REAR', SHEET.dim);
  rows.forEach(({ label, values, unit }, i) => {
    const top = y + (i + 1) * row;
    canvas.small(x, top, label, SHEET.dim);
    canvas.small(x + front, top, values[0], SHEET.value);
    canvas.small(x + rear, top, `${values[1]}${unitOf(unit)}`, SHEET.value);
  });
}

/**
 * The color's line: its label in the small print, and its name YELLOW from the second tile after it, between marks if
 * it changes: in the normal font when the line then ends a tile inside the card, else in the small print (K,
 * 2026-11-19).
 */
function paintColor(canvas: PageCanvas, name: string, changes: boolean) {
  const label = 'COLOR',
    y = CHOICE_ROW * row;
  canvas.small(margin, y, label, SHEET.dim);
  const column = Math.ceil((margin + smallWidth(label)) / TEXT_TILE_SIZE) + 1,
    start = column + (changes ? 2 : 0),
    fits = start + name.length - 1 + (changes ? 2 : 0) <= CARD.columns - 2,
    columns = fits ? name.length : Math.ceil(smallWidth(name) / TEXT_TILE_SIZE);
  if (fits) canvas.write(start, CHOICE_ROW, name, TEXT_PALETTES.YELLOW);
  else canvas.small(start * TEXT_TILE_SIZE, y, name, canvas.mainColor(TEXT_PALETTES.YELLOW));
  if (!changes) return;
  canvas.write(column, CHOICE_ROW, TEXT_MARKS.up);
  canvas.write(start + columns + 1, CHOICE_ROW, TEXT_MARKS.down);
}

/**
 * A vehicle's card (SELECT VEHICLE; K, 2026-11-12: the same card wherever it appears), in each color and with or
 * without its picture: what it says (`vehicleFacts`); its picture, from its sprite set `set` (none while the set is not
 * read), in its color, still at the yaw image 40 of 64; its engine's power (RED) and torque (YELLOW) over 20 % to 110 %
 * of its redline; and its color, between `▲` and `▼` when UP and DOWN change it. At rest in focus its picture turns and
 * its engine revs, and is heard (K, 2026-11-12). The free revving is the vehicle's, computed once, when first needed,
 * for all its pages.
 */
export function createVehicleCard(vehicle: CompiledVehicleDefinition, driving: CompiledDrivingDefinition) {
  let revs: ReturnType<typeof freeRevs> | null = null;
  const revAt = (steps: number) => (revs ??= freeRevs(vehicle, driving))[freeRevStep(steps)]!;
  return (set: VehicleSpriteSet | null, shown: VehicleCardColor): CardPage =>
    vehiclePage(vehicle, driving.compiledDriving.powertrain.fuelCutEnterRedlineRatio, revAt, set, shown);
}

function vehiclePage(
  vehicle: CompiledVehicleDefinition,
  fuelCutEnterRedlineRatio: number,
  revAt: (steps: number) => ReturnType<typeof freeRevs>[number],
  set: VehicleSpriteSet | null,
  shown: VehicleCardColor,
): CardPage {
  const { metadata, visuals } = vehicle.listing,
    { line, beside, table, rest } = vehicleFacts(vehicle),
    title = `${metadata.manufacturer} ${metadata.model}`.toUpperCase();
  const text = createPageText({
    title,
    line,
    columns: [
      { facts: beside, x: margin, y: 2 * row, width: HALF, label: 32, rows: 9 },
      { facts: rest, x: margin + HALF, y: TABLE.y, width: HALF, label: 40, rows: 9 },
    ],
  });
  const graph = graphOf(vehicle, CHART);
  // The pictures in the shown color and their fit, made when first needed; and, once painted, the live card's inks.
  let images: VehicleSpriteImages | null = null,
    fitted: ReturnType<typeof pictureFit> | null = null,
    heard: CompetitorObservation | null = null;
  let inks: { readonly line: number; readonly power: number; readonly torque: number } | null = null;
  const pictures = () => (images ??= createVehiclePaletteVariant(set!, shown.color));
  const drawPicture = (target: SoftwareSurface, x: number, y: number, turn: number) => {
    const fit = (fitted ??= pictureFit(pictures(), PICTURE));
    drawScaledSprite(
      target,
      selectVehicleSprite(pictures(), turn * 2 * Math.PI).asset,
      x + fit.x,
      y + fit.y,
      fit.scale,
    );
  };
  return Object.freeze({
    title,
    faces: text.faces,
    paint(canvas: PageCanvas, face: number) {
      text.paint(canvas, face);
      paintTable(canvas, table);
      paintColor(canvas, visuals.colorNames[shown.color] ?? shown.color, shown.changes);
      if (set) drawPicture(canvas.surface, 0, 0, REST_TURN);
      drawGraph(canvas, vehicle, graph, fuelCutEnterRedlineRatio);
      inks = {
        line: canvas.mainColor(TEXT_PALETTES.WHITE),
        power: canvas.mainColor(TEXT_PALETTES.RED),
        torque: canvas.mainColor(TEXT_PALETTES.YELLOW),
      };
    },
    // At rest in focus, over the painted face, the picture turns from the still one and the engine revs: its speed a
    // WHITE upright line on the graph with a mark on each curve in the curve's color.
    live(target: SoftwareSurface, x: number, y: number, steps: number) {
      if (!inks) throw new Error('A vehicle card moves only once painted');
      if (set) {
        const count = pictures().yawVariants;
        for (let y0 = PICTURE.y; y0 < PICTURE.y + PICTURE.height; y0++)
          target.fillSpan(y + y0, x + PICTURE.x, x + PICTURE.x + PICTURE.width - 1, CARD_GROUND);
        const image = Math.round(REST_TURN * count) + Math.floor(steps / YAW_IMAGE_STEPS);
        drawPicture(target, x, y, (image % count) / count);
      }
      const rpm = revAt(steps).powertrain.engineRpm,
        at = Math.round(graph.xOf(rpm));
      if (rpm < GRAPH.first * graph.redline || at > graph.right) return;
      for (let row = graph.top; row <= graph.bottom; row++) target.setPixel(x + at, y + row, inks.line);
      for (const [share, color] of [
        [graph.power, inks.power],
        [graph.torque, inks.torque],
      ] as const) {
        const mark = graph.yOf(share(rpm));
        for (let row = mark - MARK_REACH; row <= mark + MARK_REACH; row++)
          target.fillSpan(y + row, x + at - MARK_REACH, x + at + MARK_REACH, color);
      }
    },
    // The revving engine's observation, in the player's place, at rest but for its controls and powertrain.
    sound(steps: number) {
      heard ??= createCompetitorObservation('PLAYER', vehicle.compiledVehicle.id, shown.color, vehicle.listing.form);
      writeCompetitorPowertrain(heard, revAt(steps), (steps + 1) * SIM_DT);
      return heard;
    },
  });
}
