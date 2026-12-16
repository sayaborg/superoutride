/** A deterministic pseudo-random sequence in [0, 1) from `seed` (xorshift32), for placing repeated details. */
export function sequence(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}
