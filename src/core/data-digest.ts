import { ReadonlyMapView } from './admission.js';
import { contentDigest } from './content-digest.js';

/**
 * The SHA-256 of a value's data, the identity of a compiled product by what it holds: its primitives, arrays, typed
 * arrays, maps (a Map or its read-only view alike) and objects' own enumerable properties, in order; an object met again counts as a reference to its first
 * place, so shared and cyclic graphs have one encoding. Functions are behaviour, not data, and are left out: a reader
 * whose answers count keeps what it reads as data beside its methods. `leave(owner, key)` leaves out a property of an
 * object that its owner does not count.
 */
export function dataDigest(value: unknown, leave: (owner: object, key: string) => boolean = () => false) {
  const parts: string[] = [];
  const seen = new Map<object, number>();
  const visit = (item: unknown): void => {
    if (typeof item === 'function') return void parts.push('f');
    if (item === null || typeof item !== 'object') {
      parts.push(item === undefined ? 'u' : typeof item === 'bigint' ? `${item}n` : JSON.stringify(item));
      return;
    }
    const first = seen.get(item);
    if (first !== undefined) return void parts.push(`@${first}`);
    seen.set(item, seen.size);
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
      parts.push('M{');
      for (const [key, element] of item) {
        visit(key);
        parts.push(':');
        visit(element);
        parts.push(',');
      }
      parts.push('}');
    } else {
      parts.push('{');
      for (const [key, element] of Object.entries(item)) {
        if (typeof element === 'function' || leave(item, key)) continue;
        parts.push(JSON.stringify(key), ':');
        visit(element);
        parts.push(',');
      }
      parts.push('}');
    }
  };
  visit(value);
  return contentDigest(new TextEncoder().encode(parts.join('')));
}
