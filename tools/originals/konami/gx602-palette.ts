/**
 * A palette word of KONAMI's WEC LE MANS 24 board ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-colours)) as this repository's color: xxxxBBBBGGGGRRRR,
 * four bits a channel, each made five by repeating its highest bit and put in RGB555's places (red in bits 10–14, green
 * 5–9, blue 0–4), so that nothing past it reads the board's order.
 */
const five = (four: number) => (four << 1) | (four >> 3);

export const rgb555Of = (word: number): number =>
  (five(word & 0xf) << 10) | (five((word >> 4) & 0xf) << 5) | five((word >> 8) & 0xf);
