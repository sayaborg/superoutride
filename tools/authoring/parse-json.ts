import { ContentLoadError } from '../../src/content/content-load-error.js';

/** The value a saved JSON file holds; bytes that are no UTF-8 JSON are refused by the file's name, `document`. */
export function parseJson(bytes: Uint8Array, document: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
    throw new ContentLoadError([
      Object.freeze({ kind: 'input' as const, code: 'parse_failure', document, path: '', message: error.message }),
    ]);
  }
}
