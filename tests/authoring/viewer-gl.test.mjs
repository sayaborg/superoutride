import assert from 'node:assert/strict';
import test from 'node:test';
import { createViewerGl, BoardBuilder, LineBuilder, MeshBuilder } from '../../tools/course-viewer/viewer-gl.ts';

/** A GPU that draws nothing: it counts what is made and not deleted, holds `side` along a side and fails as `state` says (`errors`: those it keeps; `complete`: how many framebuffers more it can draw into), its one pixel's share of a picture blended as it is set to. */
function fakeGpu(side) {
  const alive = new Set();
  const state = { alive, made: 0, screen: true, errors: [], complete: Infinity, calls: [], share: 1, row: null };
  let blend = [];
  const known = {
    getParameter: (name) => (name === 'MAX_VIEWPORT_DIMS' ? [side, side] : side),
    getShaderParameter: () => true,
    getProgramParameter: (_, name) => (name === 'LINK_STATUS' ? true : 0),
    getError: () => state.errors.shift() ?? 0,
    blendFunc: (...factors) => (blend = factors),
    blendFuncSeparate: (_, __, ...factors) => (blend = factors),
    // Every drawing covers the pixel by `state.covers`.
    drawArrays: () => {
      const weight = { ONE: 1, ZERO: 0, SRC_ALPHA: state.covers, ONE_MINUS_SRC_ALPHA: 1 - state.covers };
      state.share = state.covers * weight[blend[0]] + state.share * weight[blend[1]];
    },
    NO_ERROR: 0,
    checkFramebufferStatus: () => (state.complete-- > 0 ? 'FRAMEBUFFER_COMPLETE' : 'INCOMPLETE'),
    blitFramebuffer: () => state.calls.push('blitFramebuffer'),
    readPixels: (...[, , , , , , rows]) => {
      state.calls.push('readPixels');
      if (state.row) rows.set(state.row);
    },
    bindFramebuffer: (_, framebuffer) => (state.screen = framebuffer === null),
  };
  const gl = new Proxy(known, {
    get(target, name) {
      if (name in target) return target[name];
      const [, verb, kind] = /^(create|delete)(Texture|Buffer|VertexArray|Framebuffer|Renderbuffer)$/.exec(name) ?? [];
      if (verb === 'create')
        return () => {
          const made = { kind };
          alive.add(made);
          state.made++;
          return made;
        };
      if (verb === 'delete') return (made) => assert.ok(alive.delete(made), `${kind} deleted twice`);
      return /^[A-Z]/.test(name) ? name : () => ({});
    },
  });
  return { gpu: createViewerGl({ getContext: () => gl }), state };
}

test('a part made anew or ended leaves nothing of itself on the GPU, whatever was made into it', () => {
  const { gpu, state } = fakeGpu(4096);
  const before = state.alive.size;
  const held = gpu.holdings();
  const atlas = (part, pages) =>
    gpu.atlasFrom(part, 1, Array(pages).fill(new Uint8Array(1)), new Uint16Array(4), 1, new Uint8Array(64));
  const make = () => {
    held.renew('ground', (part) => {
      gpu.meshFrom(part, new MeshBuilder());
      gpu.linesFrom(part, new LineBuilder());
      gpu.boardsFrom(part, new BoardBuilder(), atlas(part, 1));
    });
    held.renew('sky', (part) => gpu.skyFrom(part, { width: 1, height: 1, rgba: new Uint8Array(4) }));
    const walls = {
      triangles: Int32Array.of(0, 0, 0),
      weights: new Float32Array(9),
      heights: new Float32Array(3),
      walls: new Uint8Array(3),
      cut: new Uint8Array(4),
    };
    const grid = { x0: 0, z0: 0, spacing: 1, nx: 2, nz: 2 };
    held.renew('terrain', (part) => gpu.terrainFrom(part, grid, new Float32Array(4), walls, null, new Uint8Array(0)));
  };
  make();
  const once = state.alive.size;
  assert.ok(once > before);
  make();
  assert.equal(state.alive.size, once);
  // One that cannot be made leaves what it was to take the place of, and nothing of itself.
  const drawn = [...state.alive];
  const failing = (part) => {
    gpu.meshFrom(part, new MeshBuilder());
    atlas(part, 4097);
  };
  assert.throws(() => held.renew('ground', failing), RangeError);
  assert.deepEqual([...state.alive], drawn);
  // Nor does one the GPU says it could not make, or one past the texture it holds; an error from before is not its.
  const sky = (width) => held.renew('sky', (part) => gpu.skyFrom(part, { width, height: 1, rgba: new Uint8Array(4) }));
  const outOfMemory = (part) => {
    gpu.meshFrom(part, new MeshBuilder());
    state.errors.push('INVALID_VALUE', 'OUT_OF_MEMORY');
  };
  assert.throws(() => held.renew('ground', outOfMemory), /no memory/);
  assert.throws(() => sky(4097), RangeError);
  assert.deepEqual([...state.alive], drawn);
  state.errors.push('INVALID_VALUE', 'INVALID_OPERATION');
  sky(1);
  assert.equal(state.alive.size, once);
  held.end('terrain');
  assert.ok(state.alive.size < once);
  held.end();
  assert.equal(state.alive.size, before);
});

test('a picture too large along either side or in all makes nothing; one that fails leaves the screen and nothing else', () => {
  const { gpu, state } = fakeGpu(16384);
  const before = state.made;
  for (const [width, height] of [
    [16385, 1],
    [1, 16385],
    [16384, 16384],
    [NaN, 1],
    [100, Infinity],
  ])
    assert.throws(() => gpu.renderOffscreen(width, height, () => assert.fail('drawn')), RangeError);
  assert.equal(state.made, before);
  const held = state.alive.size;
  const refused = /^The GPU cannot draw a picture of 4 × 2$/;
  /** One picture asked for, `draw` its drawing: how far it went before it failed as `why`. */
  const failed = (why, draw) => {
    state.calls.length = 0;
    assert.throws(() => gpu.renderOffscreen(4, 2, draw), { message: why });
    assert.ok(state.screen, `${why}`);
    assert.equal(state.alive.size, held, `${why}`);
    return state.calls.join(' ');
  };
  const failing = () => {
    throw new Error('the drawing');
  };
  assert.equal(failed('the drawing', failing), '');
  assert.equal(
    failed(refused, () => state.errors.push(1)),
    'blitFramebuffer readPixels',
  );
  // A framebuffer the GPU cannot draw into, the first or the second, is drawn into, copied and read by nothing.
  for (const complete of [0, 1]) {
    state.complete = complete;
    assert.equal(
      failed(refused, () => state.calls.push('drawn')),
      '',
    );
  }
  // Nor is one the GPU had no memory for; an error of the screen's own drawing is not the picture's.
  state.complete = Infinity;
  assert.equal(gpu.renderOffscreen(4, 2, () => {}).length, 32);
  state.errors.push(1, 2);
  assert.equal(gpu.renderOffscreen(4, 2, () => {}).length, 32);
  assert.ok(state.screen);
  assert.equal(state.alive.size, held);
});

test('an opaque picture stays opaque under what is translucent, and a see-through one keeps its colors', () => {
  const { gpu, state } = fakeGpu(4096);
  const mesh = new MeshBuilder();
  mesh.quad([0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1], [255, 60, 60, 90]);
  const drawn = gpu.holdings().renew('limits', (part) => ({ ...gpu.meshFrom(part, mesh), chunks: null }));
  const none = new Float32Array(16);
  const view = { view: none, projection: none, perspective: true, near: 1, far: 2, heightScale: 1 };
  state.covers = 90 / 255;
  for (let i = 0; i < 2; i++) gpu.drawMesh(drawn, view, 'translucent');
  assert.ok(Math.abs(state.share - 1) < 1e-12, `${state.share}`);
  // Over nothing, a color is weighed by its share as it is drawn, and given back whole.
  state.share = 0;
  gpu.drawMesh(drawn, view, 'translucent');
  assert.ok(Math.abs(state.share - state.covers) < 1e-12, `${state.share}`);
  state.row = [85, 20, 20, 85, 10, 20, 30, 255, 0, 0, 0, 0];
  assert.deepEqual([...gpu.renderOffscreen(3, 1, () => {})], [255, 60, 60, 85, 10, 20, 30, 255, 0, 0, 0, 0]);
});
