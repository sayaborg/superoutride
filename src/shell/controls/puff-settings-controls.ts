import {
  checkPuffMotion,
  checkPuffWork,
  PUFF_SIDES,
  type CompiledPuffs,
  type PuffDocument,
  type PuffKindRecord,
  type PuffMotion,
  type PuffSide,
  type PuffThrowRecord,
} from '../../content/puff-catalog.js';
import { rgb555ToRgba, rgba, rgbaToRgb555, unpackRgba } from '../../image/rgb555.js';

const MOTION_FIELDS: readonly (readonly [label: string, key: keyof PuffMotion, unit: string])[] = [
  ['Release', 'releaseDegrees', '°'],
  ['Response', 'responseSeconds', 's'],
  ['Rise', 'riseMps', 'm/s'],
  ['Start diameter', 'startDiameterMeters', 'm'],
  ['Growth', 'growthMps', 'm/s'],
  ['Life', 'lifeSeconds', 's'],
];

/** The choice of a hard surface: nothing of it flies. */
const HARD = 'hard';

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
 * DEV's PUFFS group, the puff document's values as number fields, choices and a color: a chosen kind's six motion
 * values and its own color (a kind without one takes the ground's); a chosen surface, hard or the kind its soft ground
 * throws and its work per puff; a chosen touching side's kind and work per puff; and the exhaust's kind. A kind's
 * particles and dot size are shown, not changed: its pictures are drawn from them by `npm run puff-pictures`.
 * `checkPuffMotion` and `checkPuffWork` are the values' one check; the ground throws only kinds without a color of their
 * own and the sides and the exhaust only kinds with one; a value refused keeps the previous one. The group starts from,
 * and its reset returns to, the delivered document; `read` returns the same object until a value changes. A change
 * applies to the puffs thrown after it.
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
  const select = (label: string, options: readonly string[]) => {
    const element = document.createElement('select');
    element.setAttribute('aria-label', label);
    for (const option of options) element.append(new Option(option, option));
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

  // A kind: its motion and its own color.
  const kindChoice = select('PUFFS kind', kindNames);
  const setKind = (kind: PuffKindRecord) => {
    current = { ...current, kinds: { ...current.kinds, [kindChoice.value]: kind } };
  };
  const motionInputs = MOTION_FIELDS.map(([label, field, unit]) => {
    const element = input(label, 'number');
    listen(element, 'change', () => {
      const kind: PuffKindRecord = { ...current.kinds[kindChoice.value]!, [field]: Number(element.value) };
      try {
        checkPuffMotion(kind);
      } catch {
        // The kind's value check refused it: keep the previous value.
        element.value = String(current.kinds[kindChoice.value]![field]);
        return;
      }
      setKind(kind);
    });
    return { element, field, row: labelled(label, element, unit) };
  });
  const color = input('Color', 'color');
  const colorRow = labelled('Color', color, '');
  listen(color, 'change', () => setKind({ ...current.kinds[kindChoice.value]!, color: rgb555Of(color.value) }));
  const pictures = document.createElement('p');
  const showKind = () => {
    const kind = current.kinds[kindChoice.value]!;
    for (const { element, field } of motionInputs) element.value = String(kind[field]);
    colorRow.hidden = kind.color === undefined;
    if (kind.color !== undefined) color.value = hexOf(kind.color);
    pictures.textContent = `Pictures: ${kind.particles} particles, ${kind.dotTexels}-texel dots (npm run puff-pictures)`;
  };

  // What wears and throws: a kind and its work per puff, the choice's `kinds`.
  const thrower = (label: string, kinds: readonly string[]) => {
    const kind = select(`${label} kind`, kinds);
    const work = input(`${label} work`, 'number');
    return { kind, work, rows: [labelled('Kind', kind, ''), labelled('Work', work, 'J per puff')] };
  };
  const showThrower = (record: PuffThrowRecord | null, fields: ReturnType<typeof thrower>) => {
    fields.kind.value = record?.kind ?? HARD;
    fields.work.disabled = record === null;
    fields.work.value = record === null ? '' : String(record.joulesPerPuff);
  };
  // A work refused keeps the previous record.
  const checked = (record: PuffThrowRecord) => {
    try {
      checkPuffWork(record);
      return true;
    } catch {
      return false;
    }
  };

  const surfaceChoice = select('PUFFS surface', Object.keys(initial.surfaces));
  const surface = thrower('Surface', [HARD, ...grounds]);
  const setSurface = (record: PuffThrowRecord | null) => {
    current = { ...current, surfaces: { ...current.surfaces, [surfaceChoice.value]: record } };
  };
  const showSurface = () => showThrower(current.surfaces[surfaceChoice.value]!, surface);
  // A hard surface turned soft starts from the first touching side's work.
  listen(surface.kind, 'change', () => {
    const record = current.surfaces[surfaceChoice.value]!;
    setSurface(
      surface.kind.value === HARD
        ? null
        : { kind: surface.kind.value, joulesPerPuff: (record ?? current.sides.tire).joulesPerPuff },
    );
    showSurface();
  });
  listen(surface.work, 'change', () => {
    const record = { ...current.surfaces[surfaceChoice.value]!, joulesPerPuff: Number(surface.work.value) };
    if (checked(record)) setSurface(record);
    showSurface();
  });

  const sideChoice = select('PUFFS side', PUFF_SIDES);
  const side = thrower('Side', colored);
  const setSide = (record: PuffThrowRecord) => {
    current = { ...current, sides: { ...current.sides, [sideChoice.value as PuffSide]: record } };
  };
  const showSide = () => showThrower(current.sides[sideChoice.value as PuffSide], side);
  listen(side.kind, 'change', () => setSide({ ...current.sides[sideChoice.value as PuffSide], kind: side.kind.value }));
  listen(side.work, 'change', () => {
    const record = { ...current.sides[sideChoice.value as PuffSide], joulesPerPuff: Number(side.work.value) };
    if (checked(record)) setSide(record);
    showSide();
  });

  const exhaust = select('Exhaust kind', colored);
  listen(exhaust, 'change', () => {
    current = { ...current, events: { ...current.events, exhaust: { kind: exhaust.value } } };
  });
  const showEvents = () => {
    exhaust.value = current.events.exhaust.kind;
  };

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'selector-button';
  reset.textContent = 'Reset PUFFS to defaults';
  const showAll = () => {
    showKind();
    showSurface();
    showSide();
    showEvents();
  };
  listen(reset, 'click', () => {
    current = initial;
    showAll();
  });
  listen(kindChoice, 'change', showKind);
  listen(surfaceChoice, 'change', showSurface);
  listen(sideChoice, 'change', showSide);
  showAll();
  fieldset.replaceChildren(
    legend,
    note,
    kindChoice,
    ...motionInputs.map(({ row }) => row),
    colorRow,
    pictures,
    surfaceChoice,
    ...surface.rows,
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
