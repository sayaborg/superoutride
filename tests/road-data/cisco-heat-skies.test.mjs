import assert from 'node:assert/strict';
import test from 'node:test';
import { scenePicture, sceneWidth } from '../../tools/road-data/jaleco/ms1-skies.ts';
import { ciscoHeatSkies } from '../../tools/road-data/cisco-heat/cisco-heat-backgrounds.ts';

test('a scene whose columns are 0xFFFFFFFF clears its plane: no band', () => {
  const scene = {
    plane: 1,
    start: 0,
    from: 0xffffffff,
    to: 0xffffffff,
    stride: 0,
    rows: 1,
    top: 0,
    y: 0,
    palette: 0,
    entries: 0,
  };
  assert.equal(sceneWidth(scene), null);
  assert.equal(scenePicture(new Uint8Array(0), ciscoHeatSkies(), new Uint8Array(0), scene), null);
});
