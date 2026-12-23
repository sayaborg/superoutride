import { readArray, readBoolean, readEnum, readNumber, readRecord } from '../../src/core/admission.js';
import type { VehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import type { Rgb } from './vehicle-picture-recipe.js';
import type { Point3, ProceduralVehicleSolid } from './procedural-vehicle-solid.js';

/**
 * The road bike shape: a period road motorcycle with an anonymous rider, drawn from boxes, ellipsoids, cylinders and
 * wheels about its axles. What one machine has that another has not, and every size that differs, is its recipe's
 * (`shape` of a [shape recipe](../../docs/specifications/image-assets.md#shape-solids)); the rest is the shape's own.
 * Details and rider poses are visual estimates, not measured drawings.
 */

/** The shape's materials, by the names a recipe gives them; `paint` is the body, which each color replaces. */
const MATERIALS = {
  black: [18, 19, 22],
  dark: [55, 58, 62],
  metal: [145, 148, 153],
  silver: [200, 203, 206],
  white: [245, 245, 240],
  amber: [240, 140, 20],
  red: [210, 28, 32],
  blue: [28, 62, 160],
} as const satisfies Record<string, Rgb>;
type Material = keyof typeof MATERIALS;
const MATERIAL_NAMES = Object.keys(MATERIALS) as Material[];
const paint: Rgb = [180, 180, 180];

/** One wheel: its tyre's width (m), its rim's diameter (inches) and its brake disc's radius (m). */
interface RoadBikeWheel {
  readonly width: number;
  readonly rimInches: number;
  readonly disc: number;
}

export interface RoadBikeShape {
  readonly kind: 'road-bike';
  /** The seat's height (m). */
  readonly seat: number;
  /** The rider's shoulders' height, the head's station and the handlebar's height (m), and the torso's half depth. */
  readonly rider: {
    readonly shoulder: number;
    readonly headZ: number;
    readonly handleY: number;
    readonly torso: number;
  };
  readonly wheels: {
    readonly rim: Material;
    readonly spokes: number;
    readonly front: RoadBikeWheel;
    readonly rear: RoadBikeWheel;
    /** Covers over the rear hub's two sides. */
    readonly rearCovers: boolean;
  };
  /** The fork tubes' radius, and anti-dive housings on them. */
  readonly fork: { readonly radius: number; readonly antiDive: boolean };
  /** The swinging arm's radius on the left and on the right, and its material. */
  readonly swingArm: { readonly radii: readonly [number, number]; readonly material: Material };
  readonly twinShocks: boolean;
  readonly frame: { readonly radius: number; readonly material: Material };
  readonly drive: 'chain' | 'shaft';
  /** The block's material and the engine above it: a V4's two banks, or an inline four's cover and its fins. */
  readonly engine:
    | { readonly kind: 'v4'; readonly block: Material }
    | { readonly kind: 'inline-four'; readonly block: Material; readonly cover: Material; readonly fins: boolean };
  /** The radiator's centre height and half height and its lowest fin's height (m), or none. */
  readonly radiator: { readonly y: number; readonly height: number; readonly finsFrom: number } | null;
  /** The silencers' outlets, on the right alone or both sides, their radius and material. */
  readonly exhaust: { readonly outlets: 'right' | 'both'; readonly radius: number; readonly material: Material };
  /** The tank's half width and the stripe along its sides. */
  readonly tank: { readonly width: number; readonly stripe: boolean };
  /** The tail's material: the body's paint, or a material. */
  readonly tail: Material | 'paint';
  readonly sideRails: boolean;
  /** The seat's material, and behind 0.44 m aft of the base point the pillion's. */
  readonly seatCover: { readonly material: Material; readonly pillion: Material };
  /** What faces forward: a nose cowl, a full fairing with its stripe and headlamp, or a bare headlamp's shell. */
  readonly front:
    | { readonly kind: 'nose' }
    | {
        readonly kind: 'fairing';
        readonly stripe: { readonly y: number; readonly material: Material };
        readonly nose: Material | 'paint';
        readonly headlamp: 'rectangle' | 'twin-round';
      }
    | { readonly kind: 'naked'; readonly shell: Material };
  /** The mirrors' heads' and glasses' half sizes (m). */
  readonly mirrors: { readonly head: Point3; readonly glass: Point3 };
}

const LENGTH = { min: 0.001, max: 2 };
const length = (v: unknown, at: string) => readNumber(v, at, LENGTH);
const material = (v: unknown, at: string) => readEnum(v, MATERIAL_NAMES, at);
const materialOrPaint = (v: unknown, at: string) => readEnum(v, [...MATERIAL_NAMES, 'paint' as const], at);
const halfSize = (v: unknown, at: string) => {
  const [x, y, z] = readArray(v, at, length, { length: 3 });
  return [x!, y!, z!] as const;
};

/** Admit a road bike shape's fields, at `path`. */
export function readRoadBikeShape(value: unknown, path: string): RoadBikeShape {
  const s = readRecord(value, path, [
    'kind',
    'seat',
    'rider',
    'wheels',
    'fork',
    'swingArm',
    'twinShocks',
    'frame',
    'drive',
    'engine',
    'radiator',
    'exhaust',
    'tank',
    'tail',
    'sideRails',
    'seatCover',
    'front',
    'mirrors',
  ]);
  const at = (field: string) => `${path}/${field}`;
  const rider = readRecord(s.rider, at('rider'), ['shoulder', 'headZ', 'handleY', 'torso']);
  const wheels = readRecord(s.wheels, at('wheels'), ['rim', 'spokes', 'front', 'rear', 'rearCovers']);
  const wheel = (v: unknown, where: string): RoadBikeWheel => {
    const w = readRecord(v, where, ['width', 'rimInches', 'disc']);
    return Object.freeze({
      width: length(w.width, `${where}/width`),
      rimInches: readNumber(w.rimInches, `${where}/rimInches`, { min: 10, max: 23 }),
      disc: length(w.disc, `${where}/disc`),
    });
  };
  const fork = readRecord(s.fork, at('fork'), ['radius', 'antiDive']);
  const swingArm = readRecord(s.swingArm, at('swingArm'), ['radii', 'material']);
  const frame = readRecord(s.frame, at('frame'), ['radius', 'material']);
  const engineKind = readEnum(
    readRecord(s.engine, at('engine'), [], ['kind', 'block', 'cover', 'fins']).kind,
    ['v4', 'inline-four'] as const,
    `${at('engine')}/kind`,
  );
  const engine = readRecord(
    s.engine,
    at('engine'),
    engineKind === 'v4' ? ['kind', 'block'] : ['kind', 'block', 'cover', 'fins'],
  );
  const radiator = s.radiator === null ? null : readRecord(s.radiator, at('radiator'), ['y', 'height', 'finsFrom']);
  const exhaust = readRecord(s.exhaust, at('exhaust'), ['outlets', 'radius', 'material']);
  const tank = readRecord(s.tank, at('tank'), ['width', 'stripe']);
  const seatCover = readRecord(s.seatCover, at('seatCover'), ['material', 'pillion']);
  const frontKind = readEnum(
    readRecord(s.front, at('front'), [], ['kind', 'stripe', 'nose', 'headlamp', 'shell']).kind,
    ['nose', 'fairing', 'naked'] as const,
    `${at('front')}/kind`,
  );
  const front = readRecord(
    s.front,
    at('front'),
    frontKind === 'nose'
      ? ['kind']
      : frontKind === 'fairing'
        ? ['kind', 'stripe', 'nose', 'headlamp']
        : ['kind', 'shell'],
  );
  const stripe = frontKind === 'fairing' ? readRecord(front.stripe, `${at('front')}/stripe`, ['y', 'material']) : null;
  const mirrors = readRecord(s.mirrors, at('mirrors'), ['head', 'glass']);
  const [left, right] = readArray(swingArm.radii, `${at('swingArm')}/radii`, length, { length: 2 });
  return Object.freeze({
    kind: 'road-bike',
    seat: length(s.seat, at('seat')),
    rider: Object.freeze({
      shoulder: length(rider.shoulder, `${at('rider')}/shoulder`),
      headZ: readNumber(rider.headZ, `${at('rider')}/headZ`, { min: -2, max: 2 }),
      handleY: length(rider.handleY, `${at('rider')}/handleY`),
      torso: length(rider.torso, `${at('rider')}/torso`),
    }),
    wheels: Object.freeze({
      rim: material(wheels.rim, `${at('wheels')}/rim`),
      spokes: readNumber(wheels.spokes, `${at('wheels')}/spokes`, { min: 1, max: 12, integer: true }),
      front: wheel(wheels.front, `${at('wheels')}/front`),
      rear: wheel(wheels.rear, `${at('wheels')}/rear`),
      rearCovers: readBoolean(wheels.rearCovers, `${at('wheels')}/rearCovers`),
    }),
    fork: Object.freeze({
      radius: length(fork.radius, `${at('fork')}/radius`),
      antiDive: readBoolean(fork.antiDive, `${at('fork')}/antiDive`),
    }),
    swingArm: Object.freeze({
      radii: Object.freeze([left!, right!] as const),
      material: material(swingArm.material, `${at('swingArm')}/material`),
    }),
    twinShocks: readBoolean(s.twinShocks, at('twinShocks')),
    frame: Object.freeze({
      radius: length(frame.radius, `${at('frame')}/radius`),
      material: material(frame.material, `${at('frame')}/material`),
    }),
    drive: readEnum(s.drive, ['chain', 'shaft'] as const, at('drive')),
    engine: Object.freeze(
      engineKind === 'v4'
        ? { kind: 'v4', block: material(engine.block, `${at('engine')}/block`) }
        : {
            kind: 'inline-four',
            block: material(engine.block, `${at('engine')}/block`),
            cover: material(engine.cover, `${at('engine')}/cover`),
            fins: readBoolean(engine.fins, `${at('engine')}/fins`),
          },
    ),
    radiator:
      radiator &&
      Object.freeze({
        y: length(radiator.y, `${at('radiator')}/y`),
        height: length(radiator.height, `${at('radiator')}/height`),
        finsFrom: length(radiator.finsFrom, `${at('radiator')}/finsFrom`),
      }),
    exhaust: Object.freeze({
      outlets: readEnum(exhaust.outlets, ['right', 'both'] as const, `${at('exhaust')}/outlets`),
      radius: length(exhaust.radius, `${at('exhaust')}/radius`),
      material: material(exhaust.material, `${at('exhaust')}/material`),
    }),
    tank: Object.freeze({
      width: length(tank.width, `${at('tank')}/width`),
      stripe: readBoolean(tank.stripe, `${at('tank')}/stripe`),
    }),
    tail: materialOrPaint(s.tail, at('tail')),
    sideRails: readBoolean(s.sideRails, at('sideRails')),
    seatCover: Object.freeze({
      material: material(seatCover.material, `${at('seatCover')}/material`),
      pillion: material(seatCover.pillion, `${at('seatCover')}/pillion`),
    }),
    front: Object.freeze(
      frontKind === 'nose'
        ? { kind: 'nose' }
        : frontKind === 'fairing'
          ? {
              kind: 'fairing',
              stripe: Object.freeze({
                y: length(stripe!.y, `${at('front')}/stripe/y`),
                material: material(stripe!.material, `${at('front')}/stripe/material`),
              }),
              nose: materialOrPaint(front.nose, `${at('front')}/nose`),
              headlamp: readEnum(front.headlamp, ['rectangle', 'twin-round'] as const, `${at('front')}/headlamp`),
            }
          : { kind: 'naked', shell: material(front.shell, `${at('front')}/shell`) },
    ),
    mirrors: Object.freeze({
      head: halfSize(mirrors.head, `${at('mirrors')}/head`),
      glass: halfSize(mirrors.glass, `${at('mirrors')}/glass`),
    }),
  });
}

/** A road bike shape's surfaces about the mechanics document's axles, wheels and width, in `s`. */
export function drawRoadBike(s: ProceduralVehicleSolid, shape: RoadBikeShape, m: VehicleMechanicsDocument) {
  const { black, dark, metal, silver, white, amber, red } = MATERIALS;
  const color = (name: Material) => MATERIALS[name];
  const { seat, rider, wheels, front: face, engine, radiator, exhaust } = shape;
  const front = m.frontAxle,
    rear = -m.rearAxle,
    frontRadius = m.frontWheelRadius,
    rearRadius = m.rearWheelRadius,
    end = rear - 0.22,
    shoulder = rider.shoulder,
    headZ = rider.headZ,
    handleY = rider.handleY,
    handleZ = front - 0.32,
    frontWidth = wheels.front.width,
    rearWidth = wheels.rear.width,
    frontRim = (wheels.front.rimInches * 0.0254) / 2,
    rearRim = (wheels.rear.rimInches * 0.0254) / 2,
    spokes = wheels.spokes;
  const tube = (points: readonly Point3[], radius: number, surface: Rgb) => {
    for (let i = 1; i < points.length; i++) s.cylinder(points[i - 1]!, points[i]!, radius, surface);
  };
  s.wheel([0, frontRadius, front], frontRadius, frontWidth, color(wheels.rim), spokes, frontRim);
  s.wheel([0, rearRadius, rear], rearRadius, rearWidth, color(wheels.rim), spokes, rearRim);
  s.cylinder(
    [rearWidth / 2 + 0.008, rearRadius, rear],
    [rearWidth / 2 + 0.014, rearRadius, rear],
    wheels.rear.disc,
    metal,
  );
  if (wheels.rearCovers)
    for (const side of [-1, 1])
      s.cylinder(
        [side * (rearWidth / 2 + 0.002), rearRadius, rear],
        [side * (rearWidth / 2 + 0.006), rearRadius, rear],
        rearRim,
        (p) => (Math.hypot(p[1] - rearRadius, p[2] - rear) > rearRim - 0.02 ? silver : dark),
      );
  // Narrow curved fenders leave both wheels readable from the side and follow the authored wheel radii.
  for (const [z, radius, width] of [
    [front, frontRadius, frontWidth],
    [rear, rearRadius, rearWidth],
  ] as const)
    for (let angle = -0.75; angle <= 0.75; angle += 0.08) {
      const center: Point3 = [0, radius + (radius + 0.025) * Math.cos(angle), z + (radius + 0.025) * Math.sin(angle)];
      s.cylinder([-width * 0.6, center[1], center[2]], [width * 0.6, center[1], center[2]], 0.014, paint, 'paint');
    }
  // Forks, brake discs and steering head. Anti-dive housings are visual parts, not a suspension model.
  for (const side of [-1, 1]) {
    s.cylinder([side * 0.085, handleY, handleZ + 0.04], [side * 0.085, frontRadius, front], shape.fork.radius, silver);
    s.cylinder([side * 0.085, frontRadius + 0.25, front - 0.1], [side * 0.085, frontRadius, front], 0.027, metal);
    s.cylinder(
      [side * (frontWidth / 2 + 0.008), frontRadius, front],
      [side * (frontWidth / 2 + 0.014), frontRadius, front],
      wheels.front.disc,
      metal,
    );
    if (shape.fork.antiDive) s.box([side * 0.085, frontRadius + 0.1, front + 0.015], [0.032, 0.047, 0.032], dark);
    const swing: Point3 = [side * 0.11, 0.43, -0.16];
    s.cylinder(
      swing,
      [side * 0.11, rearRadius, rear],
      shape.swingArm.radii[side < 0 ? 0 : 1],
      color(shape.swingArm.material),
    );
    if (shape.twinShocks) {
      s.cylinder([side * 0.16, seat - 0.03, rear + 0.16], [side * 0.16, rearRadius + 0.02, rear + 0.03], 0.032, silver);
      for (let i = 0; i < 8; i++)
        s.ellipsoid([side * 0.16, rearRadius + 0.11 + i * 0.03, rear + 0.07 + i * 0.009], [0.039, 0.009, 0.039], dark);
    }
    tube(
      [
        [side * 0.16, 0.42, -0.18],
        [side * 0.18, 0.72, 0.25],
        [side * 0.1, 0.83, front - 0.28],
      ],
      shape.frame.radius,
      color(shape.frame.material),
    );
  }
  // Left-side chain and sprocket, or a shaft housing and final-drive case on that side.
  if (shape.drive === 'shaft') {
    s.cylinder([-0.12, 0.38, -0.15], [-0.12, rearRadius, rear], 0.045, metal);
    s.cylinder([-0.135, rearRadius, rear], [-0.075, rearRadius, rear], 0.105, metal);
  } else {
    s.cylinder([-rearWidth / 2 - 0.015, rearRadius, rear], [-rearWidth / 2 - 0.025, rearRadius, rear], 0.105, metal);
    for (const y of [rearRadius - 0.085, rearRadius + 0.085])
      s.cylinder([-rearWidth / 2 - 0.026, y, rear], [-0.13, 0.42 + (y - rearRadius) * 0.5, -0.13], 0.009, dark);
  }
  // The crankcase; a V4's two fore/aft banks and large intake-look side covers, or an inline four's cylinders.
  s.ellipsoid([0, 0.37, -0.03], [0.23, 0.16, 0.23], color(engine.block));
  if (engine.kind === 'v4') {
    for (const z of [-0.09, 0.15]) {
      s.box([0, 0.51, z], [0.2, 0.12, 0.08], dark);
      for (let y = 0.43; y < 0.64; y += 0.035) s.box([0, y, z], [0.215, 0.007, 0.09], metal);
    }
    for (const side of [-1, 1]) {
      s.ellipsoid([side * 0.22, 0.77, 0.1], [0.09, 0.13, 0.19], silver);
      s.box([side * 0.268, 0.78, 0.17], [0.025, 0.08, 0.065], dark);
      for (let i = 0; i < 4; i++)
        s.box([side * 0.2, 0.64 - i * 0.035, -0.34 + i * 0.013], [0.025, 0.015, 0.14 - i * 0.025], silver);
    }
  } else {
    s.box([0, 0.53, 0.06], [0.25, 0.13, 0.16], color(engine.cover));
    if (engine.fins) for (let y = 0.42; y < 0.67; y += 0.035) s.box([0, y, 0.06], [0.26, 0.008, 0.17], dark);
  }
  if (radiator) {
    s.box([0, radiator.y, 0.37], [0.23, radiator.height, 0.025], dark);
    for (let y = radiator.finsFrom; y < 0.64; y += 0.025) s.cylinder([-0.22, y, 0.398], [0.22, y, 0.398], 0.006, metal);
  }
  // Stock headers and silencers: their outlets on the right alone, or one on each side.
  const right = exhaust.outlets === 'right';
  for (const x of [-0.18, -0.06, 0.06, 0.18])
    tube(
      [
        [x, 0.54, 0.23],
        [x, 0.31, 0.3],
        [right ? 0.13 : Math.sign(x) * 0.14, 0.25, -0.13],
      ],
      0.018,
      metal,
    );
  for (const side of right ? [1] : [-1, 1]) {
    tube(
      [
        [side * 0.14, 0.25, -0.13],
        [side * 0.25, 0.31, -0.34],
        [side * 0.26, 0.36, rear - 0.13],
      ],
      exhaust.radius,
      color(exhaust.material),
    );
    s.cylinder([side * 0.26, 0.36, rear - 0.12], [side * 0.26, 0.36, rear - 0.15], 0.027, black);
  }
  // Tank, seat and tail.
  const stripe = (p: Point3, n: Point3) =>
    shape.tank.stripe && Math.abs(n[0]) > 0.35 && Math.abs(p[1] - (seat + 0.07)) < 0.03;
  s.ellipsoid(
    [0, seat + 0.05, 0.03],
    [shape.tank.width, 0.16, 0.32],
    (p, n) => (stripe(p, n) ? (p[1] > seat + 0.07 ? amber : red) : paint),
    (p, n) => (stripe(p, n) ? 'plain' : 'paint'),
  );
  s.ellipsoid(
    [0, seat - 0.035, rear + 0.12],
    [0.22, 0.1, 0.29],
    shape.tail === 'paint' ? paint : color(shape.tail),
    shape.tail === 'paint' ? 'paint' : 'plain',
  );
  if (shape.sideRails)
    for (const side of [-1, 1])
      s.cylinder([side * 0.18, seat - 0.045, rear - 0.07], [side * 0.2, seat - 0.045, rear + 0.29], 0.014, red);
  s.ellipsoid([0, seat + 0.01, -0.39], [0.205, 0.055, 0.32], (p) =>
    p[2] < -0.44 ? color(shape.seatCover.pillion) : color(shape.seatCover.material),
  );
  s.box([0, seat - 0.1, end + 0.015], [0.12, 0.045, 0.027], black);
  s.box([0, seat - 0.1, end - 0.015], [0.1, 0.033, 0.012], red, 'lamp');
  s.box([0, seat - 0.22, end + 0.02], [0.09, 0.065, 0.012], black);
  s.box([0, seat - 0.23, end + 0.005], [0.075, 0.04, 0.006], white);
  if (face.kind === 'nose') {
    s.box([0, 0.88, front - 0.16], [0.22, 0.115, 0.16], paint, 'paint');
    s.ellipsoid([0, 1.025, front - 0.29], [0.18, 0.13, 0.1], dark, 'glass');
    s.box([0, 0.92, front + 0.006], [0.135, 0.065, 0.015], white);
  } else if (face.kind === 'fairing') {
    // Side slabs keep the steering wheel opening clear and distinguish the full fairing from a nose cowl.
    for (const side of [-1, 1]) {
      s.ellipsoid([side * 0.21, 0.52, 0.2], [0.045, 0.24, 0.38], paint, 'paint');
      s.box([side * 0.252, face.stripe.y, 0.2], [0.008, 0.055, 0.32], color(face.stripe.material));
      s.box([side * 0.252, 0.66, 0.04], [0.01, 0.05, 0.1], dark);
    }
    s.ellipsoid(
      [0, 0.88, front - 0.2],
      [0.25, 0.16, 0.23],
      face.nose === 'paint' ? paint : color(face.nose),
      face.nose === 'paint' ? 'paint' : 'plain',
    );
    s.ellipsoid([0, 1.05, front - 0.31], [0.19, 0.15, 0.15], dark, 'glass');
    if (face.headlamp === 'rectangle') s.box([0, 0.91, front + 0.025], [0.15, 0.06, 0.018], white);
    else
      for (const side of [-1, 1]) {
        s.cylinder([side * 0.108, 0.91, front + 0.015], [side * 0.108, 0.91, front + 0.035], 0.087, black);
        s.cylinder([side * 0.108, 0.91, front + 0.035], [side * 0.108, 0.91, front + 0.042], 0.073, white);
      }
  } else {
    s.cylinder([0, 0.96, front - 0.22], [0, 0.96, front - 0.08], 0.105, color(face.shell));
    s.cylinder([0, 0.96, front - 0.08], [0, 0.96, front - 0.065], 0.09, white);
  }
  // Stock mirrors and amber indicators. Turn signals are fixed appearance, not new game controls.
  for (const side of [-1, 1]) {
    tube(
      [
        [side * 0.18, handleY, handleZ],
        [side * 0.31, handleY + 0.13, handleZ + 0.01],
        [side * (m.overallWidth / 2 - 0.03), handleY + 0.17, handleZ],
      ],
      0.012,
      black,
    );
    s.ellipsoid([side * (m.overallWidth / 2 - 0.03), handleY + 0.17, handleZ], shape.mirrors.head, dark);
    s.ellipsoid([side * (m.overallWidth / 2 - 0.03), handleY + 0.17, handleZ - 0.024], shape.mirrors.glass, silver);
    for (const [z, y] of [
      [front - 0.08, 0.84],
      [end + 0.03, seat - 0.11],
    ] as const) {
      s.cylinder([side * 0.13, y, z], [side * 0.27, y, z], 0.012, black);
      s.box([side * 0.27, y, z], [0.035, 0.025, 0.025], amber);
    }
    s.cylinder([side * 0.1, handleY, handleZ], [side * 0.29, handleY + 0.015, handleZ], 0.015, black);
  }
  // The anonymous period road rider.
  s.ellipsoid([0, shoulder - 0.13, -0.17], [0.18, 0.24, rider.torso], dark);
  for (const side of [-1, 1]) {
    tube(
      [
        [side * 0.14, shoulder, -0.12],
        [side * 0.25, handleY + 0.02, 0.02],
        [side * 0.28, handleY + 0.025, handleZ],
      ],
      0.055,
      dark,
    );
    tube(
      [
        [side * 0.15, seat + 0.03, -0.4],
        [side * 0.26, 0.56, -0.03],
        [side * 0.21, 0.39, -0.32],
      ],
      0.065,
      dark,
    );
    s.ellipsoid([side * 0.21, 0.36, -0.28], [0.06, 0.06, 0.13], black);
  }
  const headY = shoulder + 0.22;
  s.ellipsoid([0, headY, headZ], [0.13, 0.15, 0.15], (p, n) =>
    n[2] > 0.4 && p[1] > headY - 0.035 && p[1] < headY + 0.055 ? black : white,
  );
}
