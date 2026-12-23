import {
  compilePuffDocument,
  PUFF_SIDES,
  type CompiledPuffs,
  type PuffDocument,
  type PuffGroundRecord,
  type PuffLook,
  type PuffMotion,
  type PuffSide,
  type PuffThrowRecord,
} from '../../content/puff-catalog.js';
import { rgb555ToRgba, rgba, rgbaToRgb555, unpackRgba } from '../../image/rgb555.js';

const KIND_FIELDS: readonly (readonly [label: string, key: keyof PuffMotion | keyof PuffLook, unit: string])[] = [
  ['Release', 'releaseDegrees', '°'],
  ['Response', 'responseSeconds', 's'],
  ['Rise', 'riseMps', 'm/s'],
  ['Start diameter', 'startDiameterMeters', 'm'],
  ['Growth', 'growthMps', 'm/s'],
  ['Life', 'lifeSeconds', 's'],
  ['Particles', 'particles', ''],
  ['Dot', 'dotTexels', 'texels'],
];

/** The choice of a hard surface, nothing of which flies: its value is empty, as no kind's name is. */
const HARD = { value: '', text: 'hard' };

/** An RGB555 color as `#rrggbb`, and back to its nearest RGB555 color. */
const hexOf = (rgb555: number) => {
  const { r, g, b } = unpackRgba(rgb555ToRgba(rgb555));
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
};
const rgb555Of = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgbaToRgb555(rgba(value >> 16, (value >> 8) & 255, value & 255));
};

/**
 * DEV's PUFFS group, the puff document's values as number fields, choices and a color: how far flying ground's color
 * goes toward white; a chosen kind's six motion values, its particles and dot size and its own color (a kind without
 * one takes the ground's); a chosen surface, hard or the kind its soft ground throws, its work per puff and its mass per
 * puff; a chosen touching side's kind and work per puff; and the exhaust's kind. A kind's changed shape bakes its
 * pictures anew. Every change is one candidate document, admitted whole by the reader the build and the game use
 * (`compilePuffDocument`): one refused, an empty field's too, keeps the document before it and says why. The ground is
 * offered only kinds without a color of their own and the sides and the exhaust only kinds with one. The group starts from, and its reset returns to, the delivered document; `read` returns
 * the same object until a value changes. A change applies to the puffs thrown after it.
 */
export function mountPuffSettings(host: HTMLElement, puffs: CompiledPuffs) {
  const initial = puffs.source;
  let current: PuffDocument = initial;
  const kindNames = Object.keys(initial.kinds);
  const colored = kindNames.filter((name) => initial.kinds[name]!.color !== undefined),
    grounds = kindNames.filter((name) => initial.kinds[name]!.color === undefined);
  const fieldset = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'PUFFS · smoke, spray, dust, flame and sparks';
  const note = document.createElement('p');
  note.textContent =
    'Starting values without a measured basis. Initial values come from the puff document. Reloading restores them.';
  // Keys typed here belong to the group, not to driving.
  const key = (event: Event): void => event.stopPropagation();
  const listeners: { readonly element: HTMLElement; readonly type: string; readonly listener: () => void }[] = [];
  const listen = (element: HTMLElement, type: string, listener: () => void) => {
    element.addEventListener(type, listener);
    listeners.push({ element, type, listener });
  };
  const inputs: HTMLElement[] = [];
  const select = (label: string, names: readonly string[], none: typeof HARD | null = null) => {
    const element = document.createElement('select');
    element.setAttribute('aria-label', label);
    if (none) element.append(new Option(none.text, none.value));
    for (const name of names) element.append(new Option(name, name));
    element.addEventListener('keydown', key);
    inputs.push(element);
    return element;
  };
  const labelled = (label: string, input: HTMLElement, unit: string) => {
    const wrapper = document.createElement('label');
    wrapper.className = 'range-control';
    wrapper.append(`${label} `, input, unit ? ` ${unit}` : '');
    return wrapper;
  };
  const input = (label: string, type: 'number' | 'color') => {
    const element = document.createElement('input');
    element.type = type;
    if (type === 'number') element.step = 'any';
    element.setAttribute('aria-label', label);
    element.addEventListener('keydown', key);
    inputs.push(element);
    return element;
  };

  // The one way a value changes: every field then shows the document kept.
  const refusal = document.createElement('p');
  refusal.setAttribute('role', 'status');
  const adopt = (change: Partial<PuffDocument>) => {
    const admitted = compilePuffDocument({ ...current, ...change }, 'DEV PUFFS', Object.keys(initial.surfaces));
    if (admitted.ok) current = admitted.value.source;
    refusal.textContent = admitted.ok ? '' : `Not taken: ${admitted.diagnostics[0]!.message}`;
    showAll();
  };

  // A kind: its motion and its own color.
  const kindChoice = select('PUFFS kind', kindNames);
  const setKind = (change: object) => {
    const name = kindChoice.value;
    adopt({ kinds: { ...current.kinds, [name]: { ...current.kinds[name]!, ...change } } });
  };
  const kindInputs = KIND_FIELDS.map(([label, field, unit]) => {
    const element = input(label, 'number');
    listen(element, 'change', () => setKind({ [field]: element.valueAsNumber }));
    return { element, field, row: labelled(label, element, unit) };
  });
  const color = input('Color', 'color');
  const colorRow = labelled('Color', color, '');
  listen(color, 'change', () => setKind({ color: rgb555Of(color.value) }));
  const showKind = () => {
    const kind = current.kinds[kindChoice.value]!;
    for (const { element, field } of kindInputs) element.value = String(kind[field]);
    colorRow.hidden = kind.color === undefined;
    if (kind.color !== undefined) color.value = hexOf(kind.color);
  };

  // What wears and throws: a kind and its work per puff, the choice's `kinds`, or `none`.
  const thrower = (label: string, kinds: readonly string[], none: typeof HARD | null = null) => {
    const kind = select(`${label} kind`, kinds, none);
    const work = input(`${label} work`, 'number');
    return { kind, work, rows: [labelled('Kind', kind, ''), labelled('Work', work, 'J per puff')] };
  };
  const showThrower = (record: PuffThrowRecord | null, fields: ReturnType<typeof thrower>) => {
    fields.kind.value = record?.kind ?? HARD.value;
    fields.work.disabled = record === null;
    fields.work.value = record === null ? '' : String(record.joulesPerPuff);
  };

  const surfaceChoice = select('PUFFS surface', Object.keys(initial.surfaces));
  // The delivered document's first soft surface, which a surface turned soft takes its mass from; without one, every
  // surface stays hard.
  const soft = Object.values(initial.surfaces).find((entry) => entry !== null);
  const surface = thrower('Surface', soft ? grounds : [], HARD);
  const mass = input('Surface mass', 'number');
  // A hard surface turned soft starts from the tire's touching work and the delivered first soft surface's mass.
  const setSurface = (change: Partial<PuffGroundRecord> | null) => {
    const id = surfaceChoice.value;
    const from = current.surfaces[id] ?? {
      joulesPerPuff: current.sides.tire.joulesPerPuff,
      kilogramsPerPuff: soft!.kilogramsPerPuff,
    };
    adopt({ surfaces: { ...current.surfaces, [id]: change && ({ ...from, ...change } as PuffGroundRecord) } });
  };
  const showSurface = () => {
    const record = current.surfaces[surfaceChoice.value]!;
    showThrower(record, surface);
    mass.disabled = record === null;
    mass.value = record === null ? '' : String(record.kilogramsPerPuff);
  };
  listen(surface.kind, 'change', () =>
    setSurface(surface.kind.value === HARD.value ? null : { kind: surface.kind.value }),
  );
  listen(surface.work, 'change', () => setSurface({ joulesPerPuff: surface.work.valueAsNumber }));
  listen(mass, 'change', () => setSurface({ kilogramsPerPuff: mass.valueAsNumber }));

  const sideChoice = select('PUFFS side', PUFF_SIDES);
  const side = thrower('Side', colored);
  const setSide = (change: Partial<PuffThrowRecord>) => {
    const name = sideChoice.value as PuffSide;
    adopt({ sides: { ...current.sides, [name]: { ...current.sides[name], ...change } } });
  };
  const showSide = () => showThrower(current.sides[sideChoice.value as PuffSide], side);
  listen(side.kind, 'change', () => setSide({ kind: side.kind.value }));
  listen(side.work, 'change', () => setSide({ joulesPerPuff: side.work.valueAsNumber }));

  const exhaust = select('Exhaust kind', colored);
  listen(exhaust, 'change', () => adopt({ events: { ...current.events, exhaust: { kind: exhaust.value } } }));
  const showEvents = () => {
    exhaust.value = current.events.exhaust.kind;
  };

  // How far flying ground's color goes toward white.
  const white = input('Ground toward white', 'number');
  listen(white, 'change', () => adopt({ groundTowardWhite: white.valueAsNumber }));
  const showWhite = () => {
    white.value = String(current.groundTowardWhite);
  };

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'selector-button';
  reset.textContent = 'Reset PUFFS to defaults';
  const showAll = () => {
    showWhite();
    showKind();
    showSurface();
    showSide();
    showEvents();
  };
  listen(reset, 'click', () => adopt(initial));
  listen(kindChoice, 'change', showKind);
  listen(surfaceChoice, 'change', showSurface);
  listen(sideChoice, 'change', showSide);
  showAll();
  fieldset.replaceChildren(
    legend,
    note,
    refusal,
    labelled('Ground toward white', white, ''),
    kindChoice,
    ...kindInputs.map(({ row }) => row),
    colorRow,
    surfaceChoice,
    ...surface.rows,
    labelled('Mass', mass, 'kg per puff'),
    sideChoice,
    ...side.rows,
    labelled('Exhaust', exhaust, ''),
    reset,
  );
  host.replaceChildren(fieldset);
  return {
    /** The current puff document: what the run's puffs are thrown with and the export saves. */
    read: (): PuffDocument => current,
    dispose(): void {
      for (const { element, type, listener } of listeners) element.removeEventListener(type, listener);
      for (const element of inputs) element.removeEventListener('keydown', key);
      host.replaceChildren();
    },
  };
}
