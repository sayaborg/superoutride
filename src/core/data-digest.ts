import { ReadonlyMapView } from './admission.js';
import { contentDigest } from './content-digest.js';

/**
 * The SHA-256 of a value's data, the identity of a product by what it holds, in its canonical form: a table of each
 * distinct array, map and object it holds, numbered in the order they are first completed, and the value itself. Each is
 * written once, its parts by their numbers: primitives, arrays and typed arrays in order, maps (a Map or its read-only
 * view alike) by their entries in the order of their keys, and objects' own enumerable properties in the order of their
 * names. So a value shared or copied has one identity and is written once, and neither the order its properties were
 * written in nor a map's insertion order counts. Functions are behaviour, not data, and are left out: a reader whose
 * answers count keeps what it reads as data beside its methods. All of a value counts: its owner hands over what its
 * identity holds, no more. A value that holds itself has no canonical form: `names` holds the objects it refers to, each
 * counting as its name wherever it is met.
 */
export function dataDigest(value: unknown, names: ReadonlyMap<object, string> = new Map()) {
  // The number of each distinct encoding, and of each object met: null while its parts are being written.
  const table = new Map<string, number>();
  const numbers = new Map<object, number | null>();
  const encode = (item: unknown): string => {
    if (typeof item === 'function') return 'f';
    if (item === undefined) return 'u';
    if (typeof item === 'bigint') return `${item}n`;
    if (item === null || typeof item !== 'object') return JSON.stringify(item);
    const name = names.get(item);
    if (name !== undefined) return `#${JSON.stringify(name)}`;
    let number = numbers.get(item);
    if (number === null) throw new Error('A value that holds itself has no canonical digest: name what it refers to');
    if (number === undefined) {
      numbers.set(item, null);
      const text = parts(item);
      number = table.get(text) ?? table.size;
      table.set(text, number);
      numbers.set(item, number);
    }
    return `@${number}`;
  };
  // The keys are put in order before what they hold is numbered, so its numbers follow that order.
  const entries = (list: readonly (readonly [string, unknown])[]) =>
    [...list]
      .sort(([a], [b]) => order(a, b))
      .map(([key, element]) => `${key}:${encode(element)}`)
      .join(',');
  const parts = (item: object): string => {
    if (ArrayBuffer.isView(item))
      return `${item.constructor.name}(${new Uint8Array(item.buffer, item.byteOffset, item.byteLength).join(',')})`;
    if (Array.isArray(item)) return `[${Array.from(item, encode).join(',')}]`;
    if (item instanceof Map || item instanceof ReadonlyMapView)
      return `M{${entries([...item].map(([key, element]) => [mapKey(key), element]))}}`;
    return `{${entries(properties(item).map(([key, element]) => [JSON.stringify(key), element]))}}`;
  };
  // A map's key is a primitive or named: another object's number would follow the order the map was filled in.
  const mapKey = (key: unknown) => {
    if (key !== null && typeof key === 'object' && !names.has(key))
      throw new Error('A map whose key is an unnamed object has no canonical digest');
    return encode(key);
  };
  const whole = encode(value);
  return contentDigest(new TextEncoder().encode([...table.keys(), whole].join('\n')));
}

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** An object's own enumerable properties that are data: its methods are left out. */
const properties = (item: object) =>
  Object.entries(item).filter(([, element]) => typeof element !== 'function') as [string, unknown][];
