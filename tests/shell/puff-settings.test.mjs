import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compilePuffDocument, loadPuffs } from '../../src/content/puff-catalog.js';
import { mountPuffSettings } from '../../src/shell/controls/puff-settings-controls.js';

// The few elements the group builds, each holding its children, value and listeners.
class Element {
  constructor(tag) {
    Object.assign(this, { tag, children: [], options: [], listeners: new Map(), attributes: {}, value: '' });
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
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  append(...children) {
    for (const child of children) {
      this.children.push(child);
      if (child instanceof Option) {
        this.options.push(child);
        if (this.options.length === 1) this.value = child.value;
      }
    }
  }
  replaceChildren(...children) {
    this.children = children;
  }
  /** What a browser reads of a number field: no number while it is empty. */
  get valueAsNumber() {
    return this.value === '' ? NaN : Number(this.value);
  }
  /** The value chosen as a person chooses it: set, then changed. */
  choose(value) {
    this.value = value;
    for (const listener of this.listeners.get('change') ?? []) listener();
  }
  find(label) {
    if (this.attributes['aria-label'] === label) return this;
    for (const child of this.children) {
      const found = child instanceof Element ? child.find(label) : null;
      if (found) return found;
    }
    return null;
  }
}
class Option {
  constructor(text, value) {
    Object.assign(this, { text, value });
  }
}
globalThis.document = { createElement: (tag) => new Element(tag) };
globalThis.Option = Option;

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const materialIds = materials.source.materials.map((material) => material.id);
const puffs = await loadPuffs(content, materialIds);

test("PUFFS: once every surface is hard, a surface turned soft takes the delivered first soft surface's mass", () => {
  const host = new Element('div');
  const settings = mountPuffSettings(host, puffs);
  const surface = host.find('PUFFS surface'),
    kind = host.find('Surface kind');
  for (const { value } of surface.options) {
    surface.choose(value);
    kind.choose('');
  }
  const [first] = surface.options;
  surface.choose(first.value);
  const soft = kind.options.find(({ value }) => value !== '').value;
  kind.choose(soft);
  const delivered = Object.values(puffs.source.surfaces).find((record) => record !== null);
  assert.deepEqual(settings.read().surfaces[first.value], {
    kind: soft,
    joulesPerPuff: puffs.source.sides.tire.joulesPerPuff,
    kilogramsPerPuff: delivered.kilogramsPerPuff,
  });
  settings.dispose();
});

test('PUFFS: a kind named hard is chosen as any other, apart from the choice of no kind', () => {
  const [ground] = Object.keys(puffs.source.kinds).filter((name) => puffs.source.kinds[name].color === undefined);
  const named = {
    source: { ...puffs.source, kinds: { ...puffs.source.kinds, hard: puffs.source.kinds[ground] } },
  };
  const host = new Element('div');
  const settings = mountPuffSettings(host, named);
  const id = host.find('PUFFS surface').value;
  const kind = host.find('Surface kind');
  const values = kind.options.map(({ value }) => value);
  assert.equal(new Set(values).size, values.length);
  kind.choose('hard');
  assert.equal(settings.read().surfaces[id].kind, 'hard');
  kind.choose(kind.options.find(({ text, value }) => text === 'hard' && value !== 'hard').value);
  assert.equal(settings.read().surfaces[id], null);
  settings.dispose();
});

test('PUFFS: an emptied field and a refused number change nothing, and the value kept is shown again', () => {
  const host = new Element('div');
  const settings = mountPuffSettings(host, puffs);
  const initial = settings.read();
  // Zero lies within Ground toward white's range, so only the reading of an empty field can refuse it.
  for (const label of ['Ground toward white', 'Rise', 'Surface work', 'Surface mass', 'Side work']) {
    const field = host.find(label);
    const shown = field.value;
    for (const typed of ['', '-1e9']) {
      field.choose(typed);
      assert.equal(settings.read(), initial, `${label} ${typed}`);
      assert.equal(field.value, shown, `${label} ${typed}`);
    }
  }
  host.find('Ground toward white').choose('0');
  assert.equal(settings.read().groundTowardWhite, 0);
  settings.dispose();
});

test('PUFFS: whatever is asked, in any order, the document kept and exported is one the game loads', () => {
  const longer = { smoke: 12, dust: 15 };
  const host = new Element('div');
  const orders = [Object.keys(longer), Object.keys(longer).reverse()];
  for (const order of orders) {
    const settings = mountPuffSettings(host, puffs);
    const kept = [];
    for (const name of order) {
      host.find('PUFFS kind').choose(name);
      host.find('Life').choose(String(longer[name]));
      const document = JSON.parse(JSON.stringify(settings.read()));
      assert.ok(compilePuffDocument(document, 'export', materialIds).ok);
      kept.push(document.kinds[name].lifeSeconds === longer[name]);
      assert.equal(host.find('Life').value, String(document.kinds[name].lifeSeconds));
    }
    // Each fits alone, and both together pass the limit on what the thrown kinds' pictures hold.
    assert.deepEqual(kept, [true, false]);
    settings.dispose();
  }
});
