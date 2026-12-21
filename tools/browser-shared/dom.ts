/** The page's element of `id`. */
export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing workbench element: ${id}`);
  return found as T;
}

/** Set a button's state and its accessible text. */
export function labelled(button: HTMLButtonElement, disabled: boolean, title: string) {
  button.disabled = disabled;
  button.title = title;
}

/** A new element with text and attributes. */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  attributes: Readonly<Record<string, string>> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

/** The canvas pixel under a mouse event, however the page scales the canvas. */
export function canvasPoint(canvas: HTMLCanvasElement, event: MouseEvent): { x: number; y: number } {
  const box = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) / box.width) * canvas.width,
    y: ((event.clientY - box.top) / box.height) * canvas.height,
  };
}

/**
 * Offer `texts` in `select` with the one at `chosen` selected, or the first. Its options are made again only when a
 * text differs, so an open list stays open.
 */
export function offer(select: HTMLSelectElement, texts: readonly string[], chosen: number) {
  if (texts.length !== select.options.length || texts.some((text, i) => select.options[i]!.textContent !== text))
    select.replaceChildren(...texts.map((text) => make('option', text)));
  select.selectedIndex = texts.length ? Math.max(0, chosen) : -1;
}
