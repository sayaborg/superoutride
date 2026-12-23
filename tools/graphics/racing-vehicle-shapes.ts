import { readEnum, readRecord, readString } from '../../src/core/admission.js';
import type { VehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import type { Rgb } from './vehicle-picture-recipe.js';
import type { Point3, ProceduralVehicleSolid, SurfaceColor } from './procedural-vehicle-solid.js';

/**
 * The racing shapes, original provisional geometry whose every fraction is an author estimate (documented in
 * their vehicles' pages): a formula car, its proportions those of the mechanics document's length, width and height, and
 * a racing motorcycle with a tucked rider. What one car has that another has not is its recipe's `shape`
 * ([Shape solids](../../docs/specifications/image-assets.md#shape-solids)); the rest is the shape's own.
 */

/** The shapes' materials, by the names a recipe gives them. */
const MATERIALS = {
  black: [16, 16, 18],
  dark: [55, 55, 60],
  metal: [145, 148, 153],
  white: [245, 245, 240],
  red: [225, 30, 24],
  blue: [25, 45, 150],
  gold: [185, 140, 45],
  yellow: [245, 215, 35],
} as const satisfies Record<string, Rgb>;
type Material = keyof typeof MATERIALS;
const MATERIAL_NAMES = Object.keys(MATERIALS) as Material[];

const digits: Record<string, readonly string[]> = {
  '1': ['010', '110', '010', '010', '111'],
  '2': ['110', '001', '010', '100', '111'],
  '3': ['110', '001', '010', '001', '110'],
  '5': ['111', '100', '110', '001', '110'],
  '7': ['111', '001', '010', '010', '010'],
};
function numberAt(value: string, u: number, v: number, width: number, height: number): boolean {
  const column = Math.floor((u / width) * (value.length * 4 - 1)),
    row = Math.floor((v / height) * 5);
  if (column < 0 || column >= value.length * 4 - 1 || row < 0 || row >= 5) return false;
  return digits[value[Math.floor(column / 4)]!]![row]![column % 4] === '1';
}

/** A formula car's livery and the parts that differ between cars. */
export interface FormulaCarShape {
  readonly kind: 'formula-car';
  /** The racing number, of the digits the shape draws. */
  readonly number: string;
  readonly body: Material;
  /** The front wing's end plates. */
  readonly trim: Material;
  /** The number on the body's sides. */
  readonly numerals: Material;
  /** Two pinstripes round the body, a stripe along the sidepods' sills, and one along the rear wing, or none. */
  readonly stripes: Material | null;
  /** The body above 0.32 of its height and aft of 0.1 m behind the base point, or none. */
  readonly topRear: Material | null;
  readonly frontWing: Material;
  readonly rims: Material;
  /** The cockpit's surround. */
  readonly cockpit: Material;
  /** The helmet below and above 0.79 of the height. */
  readonly helmet: { readonly lower: Material; readonly upper: Material };
  /** Behind the driver: an airbox over a tall cover with its intake, or a deck or a hump under a roll hoop. */
  readonly engine:
    | { readonly kind: 'airbox'; readonly cover: Material; readonly intake: Material }
    | { readonly kind: 'deck' | 'hump'; readonly cover: Material; readonly hoop: Material };
  /** The rear wing, its end plates and their numerals. */
  readonly rearWing: { readonly wing: Material; readonly plates: Material; readonly numerals: Material };
}

/** A racing motorcycle's number and its main color. */
export interface RacingBikeShape {
  readonly kind: 'racing-bike';
  readonly number: string;
  readonly main: Material;
}

const material = (v: unknown, at: string) => readEnum(v, MATERIAL_NAMES, at);
const orNone = (v: unknown, at: string) => (v === null ? null : material(v, at));
/** A number is one or two of the digits the shapes draw, and the diagnostic names them. */
const DRAWN_DIGITS = Object.keys(digits).sort();
const NUMBER = new RegExp(`^[${DRAWN_DIGITS.join('')}]{1,2}$`);
const number = (v: unknown, at: string) =>
  readString(v, at, {
    pattern: NUMBER,
    patternMessage: `Expected one or two of the digits ${DRAWN_DIGITS.slice(0, -1).join(', ')} and ${DRAWN_DIGITS.at(-1)}`,
  });

/** Admit a formula car shape's fields, at `path`. */
export function readFormulaCarShape(value: unknown, path: string): FormulaCarShape {
  const s = readRecord(value, path, [
    'kind',
    'number',
    'body',
    'trim',
    'numerals',
    'stripes',
    'topRear',
    'frontWing',
    'rims',
    'cockpit',
    'helmet',
    'engine',
    'rearWing',
  ]);
  const at = (field: string) => `${path}/${field}`;
  const helmet = readRecord(s.helmet, at('helmet'), ['lower', 'upper']);
  const engineKind = readEnum(
    readRecord(s.engine, at('engine'), [], ['kind', 'cover', 'intake', 'hoop']).kind,
    ['airbox', 'deck', 'hump'] as const,
    `${at('engine')}/kind`,
  );
  const engine = readRecord(s.engine, at('engine'), ['kind', 'cover', engineKind === 'airbox' ? 'intake' : 'hoop']);
  const rearWing = readRecord(s.rearWing, at('rearWing'), ['wing', 'plates', 'numerals']);
  return Object.freeze({
    kind: 'formula-car',
    number: number(s.number, at('number')),
    body: material(s.body, at('body')),
    trim: material(s.trim, at('trim')),
    numerals: material(s.numerals, at('numerals')),
    stripes: orNone(s.stripes, at('stripes')),
    topRear: orNone(s.topRear, at('topRear')),
    frontWing: material(s.frontWing, at('frontWing')),
    rims: material(s.rims, at('rims')),
    cockpit: material(s.cockpit, at('cockpit')),
    helmet: Object.freeze({
      lower: material(helmet.lower, `${at('helmet')}/lower`),
      upper: material(helmet.upper, `${at('helmet')}/upper`),
    }),
    engine: Object.freeze(
      engineKind === 'airbox'
        ? {
            kind: engineKind,
            cover: material(engine.cover, `${at('engine')}/cover`),
            intake: material(engine.intake, `${at('engine')}/intake`),
          }
        : {
            kind: engineKind,
            cover: material(engine.cover, `${at('engine')}/cover`),
            hoop: material(engine.hoop, `${at('engine')}/hoop`),
          },
    ),
    rearWing: Object.freeze({
      wing: material(rearWing.wing, `${at('rearWing')}/wing`),
      plates: material(rearWing.plates, `${at('rearWing')}/plates`),
      numerals: material(rearWing.numerals, `${at('rearWing')}/numerals`),
    }),
  });
}

/** Admit a racing motorcycle shape's fields, at `path`. */
export function readRacingBikeShape(value: unknown, path: string): RacingBikeShape {
  const s = readRecord(value, path, ['kind', 'number', 'main']);
  return Object.freeze({
    kind: 'racing-bike',
    number: number(s.number, `${path}/number`),
    main: material(s.main, `${path}/main`),
  });
}

/** A formula car's surfaces, its proportions the mechanics document's, in `s`. */
export function drawFormulaCar(s: ProceduralVehicleSolid, shape: FormulaCarShape, m: VehicleMechanicsDocument) {
  const { black, metal } = MATERIALS;
  const color = (name: Material) => MATERIALS[name];
  const { number, stripes } = shape;
  const body = color(shape.body),
    trim = color(shape.trim);
  const x = m.overallWidth / 2,
    z = m.overallLength / 2,
    h = m.overallHeight;
  const bodyColor: SurfaceColor = (p, n) => {
    if (Math.abs(n[0]) > 0.5 && numberAt(number, p[0] > 0 ? p[2] - 0.04 : 0.29 - p[2], 0.6 * h - p[1], 0.25, 0.25 * h))
      return color(shape.numerals);
    if (stripes && (Math.abs(p[1] - 0.39 * h) < 0.018 || Math.abs(p[1] - 0.17 * h) < 0.013)) return color(stripes);
    if (shape.topRear && p[1] > 0.32 * h && p[2] < -0.1) return color(shape.topRear);
    return body;
  };
  // Long narrow nose and low tub. The cockpit is a dark opening, with a separate seated driver.
  s.ellipsoid([0, 0.36 * h, 0.2 * z], [0.26, 0.19 * h, 0.78 * z], bodyColor);
  s.box([0, 0.17 * h, 0.88 * z], [0.82 * x, 0.035 * h, 0.13 * z], color(shape.frontWing));
  for (const side of [-1, 1]) {
    s.box([side * 0.77 * x, 0.2 * h, 0.88 * z], [0.025, 0.12 * h, 0.14 * z], trim);
    s.box([side * 0.53 * x, 0.29 * h, -0.18 * z], [0.26 * x, 0.19 * h, 0.43 * z], bodyColor);
    if (stripes) s.box([side * 0.8 * x, 0.13 * h, -0.18 * z], [0.018, 0.095 * h, 0.43 * z], color(stripes));
    // Inlets ahead of the sidepods; dry open wheels and exposed wishbones at both axles.
    s.box([side * 0.52 * x, 0.34 * h, 0.26 * z], [0.18 * x, 0.1 * h, 0.006], black);
    for (const [axle, track, radius, width] of [
      [m.frontAxle, m.frontTrack, m.frontWheelRadius, 0.27],
      [-m.rearAxle, m.rearTrack, m.rearWheelRadius, 0.42],
    ]) {
      s.wheel([(side * track!) / 2, radius!, axle!], radius!, width!, color(shape.rims), 5);
      for (const offset of [-0.17, 0.17])
        s.cylinder([side * 0.2, 0.25 * h, axle! + offset], [(side * track!) / 2, 0.25 * h, axle!], 0.018, metal);
    }
    // Tailpipes remain visible below the rear wing.
    s.cylinder([side * 0.27, 0.29 * h, -0.48 * z], [side * 0.34, 0.26 * h, -0.87 * z], 0.035, metal);
  }
  s.ellipsoid([0, 0.49 * h, 0.12 * z], [0.25, 0.05 * h, 0.34], black);
  s.ellipsoid([0, 0.57 * h, 0.08 * z], [0.16, 0.15 * h, 0.21], color(shape.cockpit));
  const helmet: SurfaceColor = (p, n) =>
    p[1] < 0.73 * h && p[2] > 0.16 * z && n[2] > 0.3
      ? black
      : p[1] > 0.79 * h
        ? color(shape.helmet.upper)
        : color(shape.helmet.lower);
  s.ellipsoid([0, 0.73 * h, 0.17 * z], [0.125, 0.14 * h, 0.13], helmet);
  const { engine } = shape;
  if (engine.kind === 'airbox') {
    s.ellipsoid([0, 0.65 * h, -0.2 * z], [0.16, 0.34 * h, 0.4 * z], color(engine.cover));
    s.ellipsoid([0, 0.88 * h, -0.03 * z], [0.115, 0.09 * h, 0.025], color(engine.intake));
  } else if (engine.kind === 'deck') {
    s.box([0, 0.56 * h, -0.32 * z], [0.24, 0.16 * h, 0.3 * z], color(engine.cover));
    s.cylinder([-0.13, 0.62 * h, -0.1 * z], [0, 0.94 * h, -0.12 * z], 0.023, color(engine.hoop));
    s.cylinder([0, 0.94 * h, -0.12 * z], [0.13, 0.62 * h, -0.1 * z], 0.023, color(engine.hoop));
  } else {
    s.ellipsoid([0, 0.49 * h, -0.4 * z], [0.28, 0.18 * h, 0.42 * z], color(engine.cover));
    s.cylinder([-0.14, 0.52 * h, -0.05 * z], [0, 0.86 * h, -0.1 * z], 0.025, color(engine.hoop));
    s.cylinder([0, 0.86 * h, -0.1 * z], [0.14, 0.52 * h, -0.05 * z], 0.025, color(engine.hoop));
  }
  // Distinct high rear wing, stays and numbered end plates. No rear lamps.
  const { rearWing } = shape;
  for (const side of [-1, 1]) {
    s.box([side * 0.22, 0.57 * h, -0.8 * z], [0.025, 0.25 * h, 0.05], metal);
    s.box([side * 0.77 * x, 0.78 * h, -0.81 * z], [0.02, 0.2 * h, 0.16 * z], (p) =>
      numberAt(number, p[0] > 0 ? 0.25 + p[2] + 0.67 * z : -p[2] - 0.67 * z, 0.94 * h - p[1], 0.25, 0.24 * h)
        ? color(rearWing.numerals)
        : color(rearWing.plates),
    );
  }
  s.box([0, 0.9 * h, -0.81 * z], [0.77 * x, 0.045 * h, 0.16 * z], color(rearWing.wing));
  if (stripes) s.box([0, 0.95 * h, -0.81 * z], [0.7 * x, 0.004, 0.012], color(stripes));
}

/** A racing motorcycle's surfaces and its tucked rider about the mechanics document's axles, in `s`. */
export function drawRacingBike(s: ProceduralVehicleSolid, shape: RacingBikeShape, m: VehicleMechanicsDocument) {
  const { black, dark, metal, white, red, yellow } = MATERIALS;
  const main = MATERIALS[shape.main];
  const front = m.frontAxle,
    rear = -m.rearAxle,
    h = m.overallHeight,
    w = m.overallWidth;
  const { number } = shape;
  const fairing: SurfaceColor = (p, n) => {
    const plate = Math.abs(n[0]) > 0.5 && p[2] > 0.12 && p[2] < 0.53 && p[1] > 0.39 && p[1] < 0.7;
    if (plate) return numberAt(number, p[0] > 0 ? p[2] - 0.25 : 0.47 - p[2], 0.66 - p[1], 0.22, 0.24) ? black : yellow;
    if (n[2] > 0.55 && p[1] > 0.56 && p[1] < 0.83)
      return numberAt(number, 0.1 - p[0], 0.8 - p[1], 0.2, 0.22) ? black : yellow;
    if (p[1] < 0.31 || p[1] > 0.68) return white;
    return main;
  };
  s.wheel([0, m.frontWheelRadius, front], m.frontWheelRadius, 0.12, red, 3);
  s.wheel([0, m.rearWheelRadius, rear], m.rearWheelRadius, 0.18, red, 3);
  s.ellipsoid([0, 0.49, 0.28], [w * 0.4, 0.31, 0.57], fairing);
  s.ellipsoid([0, 0.69, -0.03], [w * 0.29, 0.18, 0.31], white);
  s.ellipsoid([0, 0.7, rear + 0.03], [w * 0.26, 0.14, 0.26], (p, n) =>
    Math.abs(n[0]) > 0.4 && p[1] > 0.65 ? yellow : main,
  );
  s.box([0, 0.72, -0.25], [w * 0.23, 0.035, 0.2], black);
  s.ellipsoid([0, 0.82, 0.43], [w * 0.22, 0.13, 0.18], [145, 175, 185]);
  for (const side of [-1, 1]) {
    s.cylinder([side * 0.11, 0.74, 0.45], [side * 0.08, m.frontWheelRadius, front], 0.025, metal);
    s.cylinder([side * 0.16, 0.62, 0.02], [side * 0.13, 0.38, -0.34], 0.035, metal);
    // The right arm arches above the front pair's exhaust, unlike the nearly straight left arm.
    const a: Point3 = [side * 0.13, 0.38, -0.24],
      b: Point3 = [side * 0.13, m.rearWheelRadius, rear];
    if (side === 1) {
      const arch: Point3 = [0.13, 0.52, -0.46];
      s.cylinder(a, arch, 0.025, metal);
      s.cylinder(arch, b, 0.025, metal);
    } else s.cylinder(a, b, 0.025, metal);
  }
  // Each side is authored: the lower pipes cross beneath the engine and both exit on the right.
  const routes: readonly (readonly Point3[])[] = [
    [
      [-0.12, 0.29, 0.35],
      [0.12, 0.17, 0.03],
      [0.24, 0.22, -0.34],
      [0.23, 0.36, -0.75],
    ],
    [
      [0.12, 0.32, 0.35],
      [-0.08, 0.15, 0.08],
      [0.18, 0.16, -0.32],
      [0.2, 0.28, -0.77],
    ],
    [
      [-0.1, 0.53, -0.08],
      [-0.21, 0.54, -0.39],
      [-0.19, 0.64, -0.87],
    ],
    [
      [0.1, 0.53, -0.08],
      [0.21, 0.55, -0.38],
      [0.18, 0.67, -0.87],
    ],
  ];
  const clearance = (p: Point3): Point3 => [p[0], Math.abs(p[0]) > 0.15 ? Math.max(0.36, p[1]) : p[1], p[2]];
  for (const route of routes)
    for (let i = 1; i < route.length; i++)
      s.cylinder(clearance(route[i - 1]!), clearance(route[i]!), i === 2 ? 0.045 : 0.025, dark);
  // Tucked rider, bent arms, thighs and boots move with every bank; helmet has a front visor.
  s.ellipsoid([0, 0.83, -0.12], [0.19, 0.14, 0.3], main);
  for (const side of [-1, 1]) {
    s.cylinder([side * 0.14, 0.83, 0.02], [side * 0.24, 0.68, 0.11], 0.065, white);
    s.cylinder([side * 0.24, 0.68, 0.11], [side * 0.16, 0.75, 0.38], 0.045, main);
    s.cylinder([side * 0.16, 0.75, -0.29], [side * 0.25, 0.48, -0.08], 0.075, white);
    s.cylinder([side * 0.25, 0.48, -0.08], [side * 0.2, 0.35, -0.38], 0.055, main);
    s.ellipsoid([side * 0.2, 0.32, -0.36], [0.065, 0.06, 0.12], black);
  }
  s.ellipsoid([0, h - 0.13, 0.23], [0.14, 0.13, 0.16], (p, n) =>
    n[2] > 0.45 && p[1] > h - 0.16 && p[1] < h - 0.08 ? black : p[1] > h - 0.07 ? red : main,
  );
}
