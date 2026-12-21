/**
 * The few things of a browser page the editors' controls use, enough to drive them in Node: elements that hold their
 * children, attributes, text and listeners, and the window's own listeners. `dispatch` calls an element's listeners as
 * the browser would.
 */
export class FakeElement {
  constructor(tag) {
    Object.assign(this, { tag, children: [], attributes: {}, listeners: new Map(), textContent: '', value: '' });
    this.classList = { toggle() {}, add() {}, remove() {} };
  }
  addEventListener(type, listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type, listener) {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((entry) => entry !== listener),
    );
  }
  dispatch(type, event = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener({ type, target: this, ...event });
  }
  setPointerCapture(pointerId) {
    this.captured = pointerId;
  }
  releasePointerCapture(pointerId) {
    if (this.captured !== pointerId) return;
    this.captured = undefined;
    this.dispatch('lostpointercapture', { pointerId });
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  append(...children) {
    this.children.push(...children);
  }
  replaceChildren(...children) {
    this.children = children;
  }
  /** The first element, this or inside it, that `match` takes. */
  find(match) {
    if (match(this)) return this;
    for (const child of this.children) {
      const found = child instanceof FakeElement ? child.find(match) : null;
      if (found) return found;
    }
    return null;
  }
}

/** Install the fake page: `document` and the window's listeners, which `dispatchWindow` calls. */
export function installFakePage() {
  const windowListeners = new Map();
  globalThis.document = { createElement: (tag) => new FakeElement(tag), activeElement: null };
  globalThis.addEventListener = (type, listener) =>
    windowListeners.set(type, [...(windowListeners.get(type) ?? []), listener]);
  return {
    dispatchWindow(type, event = {}) {
      for (const listener of windowListeners.get(type) ?? []) listener({ type, ...event });
    },
  };
}
