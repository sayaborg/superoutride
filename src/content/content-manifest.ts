import { SHA256_TEXT } from '../core/content-digest.js';
import {
  admit,
  readArray,
  readDocument,
  readEnum,
  readNumber,
  readRecord,
  readString,
  readonlyMap,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import { CONTENT_KINDS, type ContentKind } from './content-load-error.js';

/**
 * The content manifest's saved format: its entries, its admission and the delivered JSON encoding. It knows no
 * transport; delivery (`content-delivery.ts`) fetches and verifies what it indexes.
 */
export interface ContentEntry {
  readonly kind: ContentKind;
  readonly id: string;
  readonly path: string;
  readonly sha256: string;
  /** The delivered file's length in bytes, by which progress counts what is read. */
  readonly size: number;
}
/** The files a manifest indexes: by kind, every kind there, then by ID, in the manifest's order. */
export type ContentFiles = Readonly<Record<ContentKind, ReadonlyMap<string, ContentEntry>>>;
export const CONTENT_MANIFEST_FORMAT = Object.freeze({
  format: 'superoutride.content-manifest',
  version: 2,
} as const);

const RELATIVE_PATH = {
  pattern: /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/,
  patternMessage: 'Expected a relative path of safe segments',
};

/** Admit the delivery index: each kind and ID and each path once. */
export function readContentManifest(value: unknown): AdmissionResult<ContentFiles> {
  return admit('manifest.json', () => {
    const root = readDocument(
      value,
      ['format', 'version', 'files'],
      CONTENT_MANIFEST_FORMAT.format,
      CONTENT_MANIFEST_FORMAT.version,
    );
    const files = new Map(CONTENT_KINDS.map((kind) => [kind, new Map<string, ContentEntry>()])),
      paths = new Set<string>();
    readArray(root.files, '/files', (item, at) => {
      const entry = readRecord(item, at, ['kind', 'id', 'path', 'sha256', 'size']);
      const kind = readEnum(entry.kind, CONTENT_KINDS, `${at}/kind`);
      const id = readString(entry.id, `${at}/id`);
      const path = readString(entry.path, `${at}/path`, RELATIVE_PATH);
      const sha256 = readString(entry.sha256, `${at}/sha256`, SHA256_TEXT);
      const size = readNumber(entry.size, `${at}/size`, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true });
      const ofKind = files.get(kind)!;
      requireAdmission(!ofKind.has(id), 'duplicate_id', `${at}/id`, `Duplicate manifest entry ${kind} ${id}`);
      requireAdmission(!paths.has(path), 'duplicate_id', `${at}/path`, `Duplicate manifest path ${path}`);
      paths.add(path);
      ofKind.set(id, Object.freeze({ kind, id, path, sha256, size }));
    });
    return Object.freeze(
      Object.fromEntries([...files].map(([kind, ofKind]) => [kind, readonlyMap(ofKind)])),
    ) as ContentFiles;
  });
}

/** The JSON value of a delivered JSON content file's bytes, which must be UTF-8. */
export const decodeContentJson = (bytes: Uint8Array): unknown =>
  JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;

/** The delivered encoding of every JSON content file: compact JSON followed by a newline. */
export function encodeContentJson(value: unknown): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(value) + '\n');
}
