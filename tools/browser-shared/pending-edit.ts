/**
 * The one shape of an edit in progress, for fields and drags alike: until the author confirms, the pending value is the
 * screen's alone (shown, never stored); confirming commits it once, which a module turns into one `replace`, one step
 * of the history, carrying the revision of the document the edit began from; cancelling drops it. Modules hold no
 * other in-progress state.
 */

/**
 * A field confirmed with Enter or by leaving it. Its text is the pending value; a text `parse` rejects (null) stays in
 * the field, marked invalid, and commits nothing. `drawn` names what the field's shown value was drawn from (the
 * document and the revision it was read at), and the edit is made from that, not from a later reading: typing does not
 * move it on, only this page's own edits do (`drawField`), so a value typed over a field another page has changed since
 * is refused. Leaving the field unchanged
 * calls `redraw`, which draws it again from the latest reading.
 */
export function confirmField<T, S = void>(
  input: HTMLInputElement | HTMLSelectElement,
  parse: (text: string) => T | null,
  commit: (value: T, from: S) => void,
  drawn: () => S = () => undefined as S,
  redraw: () => void = () => {},
) {
  let changed = false;
  input.addEventListener('keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Enter') input.blur();
  });
  input.addEventListener('focus', () => (changed = false));
  input.addEventListener('change', () => {
    changed = true;
    const value = parse(input.value);
    input.classList.toggle('invalid', value === null);
    if (value !== null) commit(value, drawn());
  });
  input.addEventListener('blur', () => {
    if (!changed) redraw();
  });
}

/**
 * Draw a field from `reading`: an unfocused field shows `text` and holds the reading its edit is made from; the focused
 * one keeps its text, and moves its held reading on only when `follows` says the new one follows it by this page's own
 * edits (`EditorContext.follows`), since then what it shows is still the page's own.
 */
export function drawField<R>(
  input: HTMLInputElement | HTMLSelectElement,
  text: string,
  reading: R | null,
  drawn: Map<HTMLElement, R | null>,
  follows: (held: R, next: R) => boolean,
) {
  if (document.activeElement !== input) {
    input.value = text;
    drawn.set(input, reading);
    return;
  }
  const held = drawn.get(input);
  if (held && reading && follows(held, reading)) drawn.set(input, reading);
}

/** A number field's text as a finite number, else null. */
export const finiteNumber = (text: string) =>
  text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : null;

/**
 * One press on `target`, of one pointer: the first pointer down that `down` takes (true) is captured and followed alone,
 * every other pointer's press, movement and release ignored until it ends. It ends released (`up`), or cancelled
 * (`cancel`): the browser cancels it, it loses its capture, or Escape is pressed. Every screen press that edits or
 * moves a view goes through it.
 */
export function pointerPress(
  target: HTMLElement,
  press: {
    down(event: PointerEvent): boolean;
    move(event: PointerEvent): void;
    up(event: PointerEvent): void;
    cancel(): void;
  },
) {
  let held: number | null = null;
  const ended = (event: { pointerId: number }) => {
    if (event.pointerId !== held) return false;
    held = null;
    return true;
  };
  target.addEventListener('pointerdown', (event) => {
    if (held !== null || !press.down(event)) return;
    held = event.pointerId;
    target.setPointerCapture(event.pointerId);
  });
  target.addEventListener('pointermove', (event) => {
    if (event.pointerId === held) press.move(event);
  });
  target.addEventListener('pointerup', (event) => {
    if (ended(event)) press.up(event);
  });
  for (const type of ['pointercancel', 'lostpointercapture'] as const)
    target.addEventListener(type, (event) => {
      if (ended(event)) press.cancel();
    });
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || held === null) return;
    const pointerId = held;
    held = null;
    press.cancel();
    target.releasePointerCapture(pointerId);
  });
}

/**
 * A pointer drag on `target` (`pointerPress`): `start` makes the pending value from the press (null ignores it), `move`
 * the next from each movement, `show` draws it (null when the drag ends), and the release commits it once. A cancelled
 * press drops it.
 */
export function pointerDrag<T>(
  target: HTMLElement,
  drag: {
    start(event: PointerEvent): T | null;
    move(pending: T, event: PointerEvent): T;
    show(pending: T | null): void;
    commit(pending: T): void;
  },
) {
  let pending: T | null = null;
  const end = (commit: boolean) => {
    const value = pending;
    pending = null;
    drag.show(null);
    if (commit && value !== null) drag.commit(value);
  };
  pointerPress(target, {
    down(event) {
      pending = drag.start(event);
      if (pending !== null) drag.show(pending);
      return pending !== null;
    },
    move(event) {
      pending = drag.move(pending!, event);
      drag.show(pending);
    },
    up: () => end(true),
    cancel: () => end(false),
  });
}
