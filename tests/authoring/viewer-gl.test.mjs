import assert from 'node:assert/strict';
import test from 'node:test';
import { createViewerGl, BoardBuilder, LineBuilder, MeshBuilder } from '../../tools/course-viewer/viewer-gl.ts';

/** A GPU that draws nothing: it counts what is made and not deleted, holds `side` along a side and fails as `state` says. */
function fakeGpu(side) {
  const alive = new Set();
  const state = { alive, made: 0, screen: true, error: 0, incomplete: false };
  const known = {
    getParameter: (name) => (name === 'MAX_VIEWPORT_DIMS' ? [side, side] : side),
    getShaderParameter: () => true,
    getProgramParameter: (_, name) => (name === 'LINK_STATUS' ? true : 0),
    getError: () => state.error,
    NO_ERROR: 0,
    checkFramebufferStatus: () => (state.incomplete ? 'INCOMPLETE' : 'FRAMEBUFFER_COMPLETE'),
    blitFramebuffer: () => state.incomplete && (state.error = 1),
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
  const make = () => {
    const part = held.renew('ground');
    gpu.meshFrom(part, new MeshBuilder());
    gpu.linesFrom(part, new LineBuilder());
    gpu.boardsFrom(
      part,
      new BoardBuilder(),
      gpu.atlasFrom(part, 1, [new Uint8Array(1)], new Uint16Array(4), 1, new Uint8Array(64)),
    );
    gpu.skyFrom(held.renew('sky'), { width: 1, height: 1, rgba: new Uint8Array(4) });
    const walls = {
      triangles: Int32Array.of(0, 0, 0),
      weights: new Float32Array(9),
      heights: new Float32Array(3),
      walls: new Uint8Array(3),
      cut: new Uint8Array(4),
    };
    const grid = { x0: 0, z0: 0, spacing: 1, nx: 2, nz: 2 };
    gpu.terrainFrom(held.renew('terrain'), grid, new Float32Array(4), walls, null, new Uint8Array(0));
  };
  make();
  const once = state.alive.size;
  assert.ok(once > before);
  make();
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
  const failures = {
    'the drawing': () => gpu.renderOffscreen(4, 2, () => assert.fail('drawn')),
    'the GPU': () => gpu.renderOffscreen(4, 2, () => (state.error = 1)),
    'its framebuffer': () => {
      state.incomplete = true;
      gpu.renderOffscreen(4, 2, () => assert.fail('drawn'));
    },
  };
  for (const [name, fail] of Object.entries(failures)) {
    state.error = 0;
    assert.throws(fail, Error, name);
    assert.ok(state.screen, name);
    assert.equal(state.alive.size, held, name);
  }
  Object.assign(state, { error: 0, incomplete: false });
  assert.equal(gpu.renderOffscreen(4, 2, () => {}).length, 32);
  assert.ok(state.screen);
  assert.equal(state.alive.size, held);
});
