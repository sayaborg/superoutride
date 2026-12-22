interface DepthItem {
  d: number;
}

/**
 * Merge two far->near lists without allocating a combined sort buffer: every terrain item and the sprites before
 * `spriteEnd`, each drawn with its place in its list, a sprite also with the place of the first terrain item not yet
 * drawn. Painter tie rule: when d is equal, terrain is drawn before sprite.
 */
export function mergeTerrainAndSprites<TTerrain extends DepthItem, TSprite extends DepthItem>(
  terrain: readonly TTerrain[],
  sprites: readonly TSprite[],
  drawTerrain: (item: TTerrain, index: number) => void,
  drawSprite: (item: TSprite, index: number, nextTerrain: number) => void,
  spriteEnd: number = sprites.length,
): void {
  let ti = 0;
  let si = 0;

  while (ti < terrain.length || si < spriteEnd) {
    // Equal depth intentionally chooses terrain first.
    if (si >= spriteEnd || (ti < terrain.length && terrain[ti]!.d >= sprites[si]!.d)) {
      drawTerrain(terrain[ti]!, ti);
      ti += 1;
    } else {
      drawSprite(sprites[si]!, si, ti);
      si += 1;
    }
  }
}
