/**
 * Writes a program's big-endian words: `put` from an address, `long` one of 32 bits. A word past the program's end is a
 * mistake of the test's, never lost.
 */
export const writer = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    put: (at, words) => words.forEach((word, i) => view.setUint16(at + 2 * i, word)),
    long: (at, value) => view.setUint32(at, value),
  };
};
