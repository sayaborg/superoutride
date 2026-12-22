import { ReadonlyMapView } from './admission.js';
import { contentDigest } from './content-digest.js';

/**
 * The SHA-256 of a value's data, the identity of a product by what it holds, in its canonical form: its primitives,
 * arrays and typed arrays in order, maps (a Map or its read-only view alike) by their entries in the order of their
 * keys' encodings, and objects' own enumerable properties in the order of their names. An object met again counts as
 * its value again, so a value shared or copied has one identity, and neither the order its properties were written in
 * nor a map's insertion order counts. Functions are behaviour, not data, and are left out: a reader whose answers count
 * keeps what it reads as data beside its methods. All of a value counts: its owner hands over what its identity holds, no
 * more. A value that holds itself has no canonical form: `names` holds the objects it refers to, each counting as its
 * name wherever it is met.
 */
export function dataDigest(value: unknown, names: ReadonlyMap<object, string> = new Map()) {
  // How often each object is met, so that an object met more than once is encoded once and its encoding repeated.
  const met = new Map<object, number>();
  const count = (item: unknown): void => {
    if (item === null || typeof item !== 'object' || names.has(item)) return;
    const times = met.get(item) ?? 0;
    met.set(item, times + 1);
    if (times > 0 || ArrayBuffer.isView(item)) return;
    if (Array.isArray(item)) for (const element of item) count(element);
    else if (item instanceof Map || item instanceof ReadonlyMapView)
      for (const [key, element] of item) {
        count(key);
        count(element);
      }
    else for (const [, element] of properties(item)) count(element);
  };
  count(value);
  // The encoding of each object met more than once, kept once its first encoding is done.
  const encoded = new Map<object, string>();
  const open = new Set<object>();
  const parts: string[] = [];
  const visit = (item: unknown): void => {
    if (typeof item === 'function') return void parts.push('f');
    if (item === null || typeof item !== 'object') {
      parts.push(item === undefined ? 'u' : typeof item === 'bigint' ? `${item}n` : JSON.stringify(item));
      return;
    }
    const name = names.get(item);
    if (name !== undefined) return void parts.push(`#${JSON.stringify(name)}`);
    const known = encoded.get(item);
    if (known !== undefined) return void parts.push(known);
    if (open.has(item)) throw new Error('A value that holds itself has no canonical digest: name what it refers to');
    open.add(item);
    const start = parts.length;
    if (ArrayBuffer.isView(item)) {
      const bytes = new Uint8Array(item.buffer, item.byteOffset, item.byteLength);
      parts.push(`${item.constructor.name}(${bytes.join(',')})`);
    } else if (Array.isArray(item)) {
      parts.push('[');
      for (const element of item) {
        visit(element);
        parts.push(',');
      }
      parts.push(']');
    } else if (item instanceof Map || item instanceof ReadonlyMapView) {
      // Each entry encoded apart, then in the order of its key's encoding.
      const apart = (value: unknown) => {
        const mark = parts.length;
        visit(value);
        return parts.splice(mark).join('');
      };
      const entries = [...item].map(([key, element]) => [apart(key), apart(element)] as const);
      parts.push('M{');
      for (const [key, element] of entries.sort(([a], [b]) => order(a, b))) parts.push(key, ':', element, ',');
      parts.push('}');
    } else {
      parts.push('{');
      for (const [key, element] of properties(item).sort(([a], [b]) => order(a, b))) {
        parts.push(JSON.stringify(key), ':');
        visit(element);
        parts.push(',');
      }
      parts.push('}');
    }
    open.delete(item);
    if (met.get(item)! > 1) encoded.set(item, parts.slice(start).join(''));
  };
  visit(value);
  return contentDigest(new TextEncoder().encode(parts.join('')));
}

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** An object's own enumerable properties that are data: its methods are left out. */
const properties = (item: object) =>
  Object.entries(item).filter(([, element]) => typeof element !== 'function') as [string, unknown][];
