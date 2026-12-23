import { GpuHoldings, GpuRefusal, makePart, type GpuPart } from './gpu-holdings.js';
import type { Stripes } from './map-stripes.js';
import type { MapGrid } from './map-terrain.js';
import type { WallMesh } from './map-walls.js';

/**
 * The course viewer's GPU drawing: a true perspective (or parallel) projection with a depth buffer. Depth is written
 * per fragment on a logarithmic scale of the distance along the view, so one buffer holds the whole course and the
 * ground at one's feet; what lies on the ground (a fold, a lying board, a shadow, a line) is drawn with a bias toward
 * the eye that grows with the surface's depth slope, so it never flickers against the ground it lies on.
 */

export interface ViewParameters {
  /** Column-major world-to-view matrix (the eye at the view's origin, looking down −z). */
  readonly view: Float32Array;
  readonly projection: Float32Array;
  readonly perspective: boolean;
  /** Parallel projection: the depth range along the view, metres. */
  readonly near: number;
  readonly far: number;
  /** Viewport in device pixels. */
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  /** How much the ground's heights are stretched: every height above it stays as it is. */
  readonly heightScale: number;
}

const DEPTH_GLSL = `
uniform float uPerspective;
uniform float uNear;
uniform float uFar;
uniform float uBias;
in float vDistance;
in float vBeyond;
float viewDepth() {
  float d = vDistance;
  float depth;
  if (uPerspective > 0.5) {
    if (uBias > 0.5) d = (d - 0.01) * (1.0 - 1e-4);
    depth = log(max(d, 1e-4) / uNear) / log(uFar / uNear);
  } else {
    if (uBias > 0.5) d -= 0.01 + (uFar - uNear) * 2e-7;
    depth = (d - uNear) / (uFar - uNear);
  }
  float slope = fwidth(depth);
  if (uBias > 0.5) depth -= 1.5 * slope + 1e-7;
  // Ground beyond its course limits gives way to ground nearer its own course where two lie at one place.
  if (vBeyond > 0.0) depth += vBeyond * (uPerspective > 0.5 ? 2e-6 / log(uFar / uNear) : 1e-9) + (1.0 + vBeyond / 50.0) * slope;
  return clamp(depth, 0.0, 1.0);
}`;

const MESH_VERTEX = `#version 300 es
uniform mat4 uView;
uniform mat4 uProjection;
uniform float uHeightScale;
// At fixed places, so that the shadow maps' programs read the same vertex arrays.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aColor;
layout(location = 2) in float aBeyond;
layout(location = 3) in float aGround;
out vec4 vColor;
out float vDistance;
out float vBeyond;
out vec3 vWorld;
void main() {
  vec3 position = vec3(aPosition.x, aGround * uHeightScale + aPosition.y - aGround, aPosition.z);
  vec4 eye = uView * vec4(position, 1.0);
  vDistance = -eye.z;
  vColor = aColor;
  vBeyond = aBeyond;
  vWorld = position;
  gl_Position = uProjection * eye;
}`;

/**
 * The viewer's light: from the direction `l` (toward the light), the share a it gives everywhere. Lit, a surface's
 * color is multiplied by `a + (1 − a) · max(n · l, 0)` for its facet's normal n.
 */
export interface Light {
  /** A unit vector toward the light. */
  readonly direction: readonly [number, number, number];
  readonly ambient: number;
}

/** Shadow maps a frame holds at most: the cascades, nearest first. */
const CASCADES = 4;

/**
 * With `uShade`, the color lit by `uLight` (the light's direction and its share everywhere) and, with `uCast`, by how
 * much of the light reaches it (`visibility`, from the shadow maps).
 */
const SHADE_GLSL = `
uniform float uShade;
uniform vec4 uLight;
uniform float uCast;
uniform highp sampler2DArrayShadow uShadowMap;
uniform mat4 uShadowMatrix[${CASCADES}];
// Each cascade's far end along the view, and its texel's size in metres and in the map's depth.
uniform vec4 uCascadeEnd;
uniform vec4 uTexelMetres;
uniform vec4 uTexelDepth;
uniform int uCascades;
uniform float uShadowSize;
in vec3 vWorld;
// The light reaching a point of cascade c: the point moved a texel and a half along \`away\` (so a lit surface does not
// shadow itself), compared with the map over 3 by 3 texels, each a bilinear compare.
float reaching(int c, vec3 away) {
  vec4 p = uShadowMatrix[c] * vec4(vWorld + away * 1.5 * uTexelMetres[c], 1.0);
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float sum = 0.0;
  for (int dy = -1; dy <= 1; dy++)
    for (int dx = -1; dx <= 1; dx++)
      sum += texture(uShadowMap, vec4(p.xy + vec2(dx, dy) / uShadowSize, float(c), p.z - uTexelDepth[c]));
  return sum / 9.0;
}
// The light reaching this point: from the nearest cascade that holds it, blended into the next over its last tenth.
float visibility(vec3 away) {
  if (uCast < 0.5) return 1.0;
  int c = 0;
  while (c + 1 < uCascades && vDistance > uCascadeEnd[c]) c++;
  float v = reaching(c, away);
  float start = c > 0 ? uCascadeEnd[c - 1] : 0.0, end = uCascadeEnd[c];
  float blend = (vDistance - end + 0.1 * (end - start)) / (0.1 * (end - start));
  if (c + 1 < uCascades && blend > 0.0) v = mix(v, reaching(c + 1, away), clamp(blend, 0.0, 1.0));
  return v;
}
// The color lit as a surface of normal \`normal\`, the light reaching it read off the maps from \`away\`.
vec4 lit(vec4 color, vec3 normal, vec3 away) {
  if (uShade < 0.5) return color;
  float facing = max(dot(normal, uLight.xyz), 0.0);
  float light = uLight.w + (1.0 - uLight.w) * facing * (facing > 0.0 ? visibility(away) : 1.0);
  return vec4(color.rgb * light, color.a);
}
vec4 shaded(vec4 color) {
  // The facet's normal toward the eye; one seen from below turned up, an upright one (its y lost in rounding) kept.
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (normal.y < -0.05) normal = -normal;
  return lit(color, normal, normal);
}`;

/** The shadow maps' depth: only where a caster lies, nothing drawn. */
const DEPTH_ONLY_FRAGMENT = `#version 300 es
precision highp float;
void main() {}`;

const MESH_FRAGMENT = `#version 300 es
precision highp float;
${DEPTH_GLSL}
${SHADE_GLSL}
in vec4 vColor;
out vec4 outColor;
void main() {
  outColor = shaded(vColor);
  gl_FragDepth = viewDepth();
}`;

/** Texels a row of the terrain's height texture holds. */
const HEIGHTS_WIDTH = 2048;

/**
 * The course map's terrain: a grid of heights (`uHeights`, row after row, wrapped at `HEIGHTS_WIDTH` texels), each
 * cell of every `uStride`th node two triangles drawn from `gl_VertexID` alone, behind the ribbons where it meets them;
 * at full detail the cells a wall cuts (`uCut`) are left to their pieces (`TERRAIN_PIECES_VERTEX`). With stripes, each
 * node's ψ and ω (`uStripes`) give each triangle's phase at its corners by the stripe patterns' interpolation: from its
 * first corner's `arg ψ`, along each edge by ω and the turn left to the other corner's ψ; the phase runs linearly
 * between them. Each corner's two largest pairs and their shares (`uPairs`) pass to the whole triangle.
 */
const TERRAIN_COMMON = `
uniform mat4 uView;
uniform mat4 uProjection;
uniform highp sampler2D uHeights;
uniform highp sampler2D uStripes;
uniform highp sampler2D uPairs;
uniform float uHasStripes;
uniform int uColumns;
uniform int uRows;
uniform vec3 uGrid;
uniform float uBehind;
uniform float uHeightScale;
out float vDistance;
out float vBeyond;
out vec3 vWorld;
out float vPhase;
out vec3 vWeights;
out float vWall;
flat out vec4 vPairs[3];
const int CORNER_X[6] = int[6](0, 1, 0, 1, 1, 0);
const int CORNER_Z[6] = int[6](0, 0, 1, 0, 1, 1);
ivec2 texel(int k) {
  return ivec2(k % ${HEIGHTS_WIDTH}, k / ${HEIGHTS_WIDTH});
}
float angleOf(vec2 v) {
  return dot(v, v) > 0.0 ? atan(v.y, v.x) : 0.0;
}
// A triangle's phase at its corner own.
float phaseAt(ivec2 nodes[3], int keys[3], int own) {
  vec4 a = texelFetch(uStripes, texel(keys[0]), 0);
  float start = angleOf(a.xy);
  if (own == 0) return start;
  vec4 m = texelFetch(uStripes, texel(keys[own]), 0);
  // Where the two corners' directions disagree, the other's phase runs the other way.
  float sign = dot(a.zw, m.zw) < 0.0 ? -1.0 : 1.0;
  vec2 step = vec2(nodes[own] - nodes[0]) * uGrid.z;
  float turn = 0.5 * dot(a.zw + sign * m.zw, step);
  vec2 other = vec2(m.x, sign * m.y);
  vec2 expected = vec2(cos(start + turn), sin(start + turn));
  return start + turn + angleOf(vec2(dot(other, expected), expected.x * other.y - expected.y * other.x));
}
void place(vec3 world) {
  vec4 eye = uView * vec4(world, 1.0);
  vDistance = -eye.z;
  vBeyond = uBehind;
  vWorld = world;
  gl_Position = uProjection * eye;
}`;

const TERRAIN_VERTEX = `#version 300 es
${TERRAIN_COMMON}
uniform int uStride;
uniform highp usampler2D uCut;
void main() {
  int cell = gl_VertexID / 6, corner = gl_VertexID - cell * 6;
  int cells = (uColumns - 2) / uStride + 1;
  int first = corner < 3 ? 0 : 3, own = corner - first;
  ivec2 nodes[3];
  int keys[3];
  for (int t = 0; t < 3; t++) {
    nodes[t] = ivec2(
      min((cell % cells + CORNER_X[first + t]) * uStride, uColumns - 1),
      min((cell / cells + CORNER_Z[first + t]) * uStride, uRows - 1));
    keys[t] = nodes[t].y * uColumns + nodes[t].x;
  }
  vWall = 0.0;
  int origin = (cell / cells) * uStride * uColumns + (cell % cells) * uStride;
  if (uStride == 1 && texelFetch(uCut, texel(origin), 0).r != 0u) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float height = texelFetch(uHeights, texel(keys[own]), 0).r * uHeightScale;
  vWeights = vec3(own == 0 ? 1.0 : 0.0, own == 1 ? 1.0 : 0.0, own == 2 ? 1.0 : 0.0);
  vPhase = 0.0;
  for (int t = 0; t < 3; t++) vPairs[t] = vec4(0.0);
  if (uHasStripes > 0.5) {
    vPhase = phaseAt(nodes, keys, own);
    for (int t = 0; t < 3; t++) vPairs[t] = texelFetch(uPairs, texel(keys[t]), 0);
  }
  place(vec3(uGrid.x + float(nodes[own].x) * uGrid.z, height, uGrid.y + float(nodes[own].y) * uGrid.z));
}`;

/**
 * The pieces of the cells a wall cuts (`buildWallMesh`): each vertex in a cell's triangle (`aTriangle`, `2k` or
 * `2k + 1`) by its weights on the triangle's corners, at its own height, its phase and pairs the triangle's.
 */
const TERRAIN_PIECES_VERTEX = `#version 300 es
${TERRAIN_COMMON}
layout(location = 0) in int aTriangle;
layout(location = 1) in vec3 aWeights;
layout(location = 2) in float aHeight;
layout(location = 3) in float aWall;
void main() {
  int k = aTriangle / 2, first = (aTriangle % 2) * 3;
  ivec2 nodes[3];
  int keys[3];
  vec2 at = vec2(0.0);
  for (int t = 0; t < 3; t++) {
    nodes[t] = ivec2(k % uColumns + CORNER_X[first + t], k / uColumns + CORNER_Z[first + t]);
    keys[t] = nodes[t].y * uColumns + nodes[t].x;
    at += aWeights[t] * vec2(nodes[t]);
  }
  vWeights = aWeights;
  vWall = aWall;
  vPhase = 0.0;
  for (int t = 0; t < 3; t++) vPairs[t] = vec4(0.0);
  if (uHasStripes > 0.5) {
    for (int t = 0; t < 3; t++) {
      vPhase += aWeights[t] * phaseAt(nodes, keys, t);
      vPairs[t] = texelFetch(uPairs, texel(keys[t]), 0);
    }
  }
  place(vec3(uGrid.x + at.x * uGrid.z, aHeight * uHeightScale, uGrid.y + at.y * uGrid.z));
}`;

/**
 * The terrain's color: its pair's brighter color where `cos θ > 0` and the darker elsewhere (blending to their mean
 * where a stripe is narrower than a pixel), a wall's always the darker; without stripes, one color. The pair is the
 * one whose share, linear across the triangle from its corners' (a pair a corner does not keep has none there), is
 * largest.
 */
const TERRAIN_FRAGMENT = `#version 300 es
precision highp float;
${DEPTH_GLSL}
${SHADE_GLSL}
uniform vec4 uColor;
uniform float uHasStripes;
uniform sampler2D uPairColors;
in float vPhase;
in vec3 vWeights;
in float vWall;
flat in vec4 vPairs[3];
out vec4 outColor;
float shareOf(float pair) {
  float share = 0.0;
  for (int t = 0; t < 3; t++)
    share += vWeights[t] * (vPairs[t].x == pair ? vPairs[t].z : vPairs[t].y == pair ? vPairs[t].w : 0.0);
  return share;
}
void main() {
  vec4 color = uColor;
  if (uHasStripes > 0.5) {
    float pair = vPairs[0].x, most = -1.0;
    for (int t = 0; t < 3; t++)
      for (int c = 0; c < 2; c++) {
        float candidate = c == 0 ? vPairs[t].x : vPairs[t].y;
        float share = shareOf(candidate);
        if (share > most) {
          most = share;
          pair = candidate;
        }
      }
    vec4 bright = texelFetch(uPairColors, ivec2(0, int(pair + 0.5)), 0);
    vec4 dark = texelFetch(uPairColors, ivec2(1, int(pair + 0.5)), 0);
    vec4 mean = mix(bright, dark, 0.5);
    float blur = clamp(fwidth(vPhase) / 3.14159 - 0.5, 0.0, 1.0);
    color = vWall > 0.5 ? dark : mix(cos(vPhase) > 0.0 ? bright : dark, mean, blur);
  }
  outColor = shaded(color);
  gl_FragDepth = viewDepth();
}`;

/** The walls' cut cells' pieces on the GPU: their vertex array and vertex count. */
interface TerrainPieces {
  readonly vao: WebGLVertexArrayObject;
  readonly count: number;
}

/** Rows of the terrain's cells drawn or skipped together, by whether their box meets the view: a power of two. */
const TERRAIN_BLOCK_ROWS = 32;
/**
 * The most cells the terrain draws at once, or one for every two pixels of a larger view: beyond it, every second node
 * (or fourth, …) is drawn instead.
 */
const TERRAIN_CELLS = 1 << 20;
/** The terrain gives way to the ribbons as ground this far beyond its course limit would. */
const TERRAIN_BEHIND = 200;

/** Lines a few pixels wide: each segment a quad widened across the screen. */
const LINE_VERTEX = `#version 300 es
uniform mat4 uView;
uniform mat4 uProjection;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uHeightScale;
in vec4 aPosition;
in vec4 aOther;
in float aSide;
in vec4 aColor;
out vec4 vColor;
out float vDistance;
out float vBeyond;
out vec3 vWorld;
void main() {
  vBeyond = 0.0;
  // Each end's ground is stretched, and its own height above it kept.
  vWorld = aPosition.xyz + vec3(0.0, (uHeightScale - 1.0) * aPosition.w, 0.0);
  vec4 eye = uView * vec4(vWorld, 1.0);
  vec4 otherEye = uView * vec4(aOther.xyz + vec3(0.0, (uHeightScale - 1.0) * aOther.w, 0.0), 1.0);
  // Clip the segment at the near plane so its screen direction stays defined.
  float near = 0.02;
  if (eye.z > -near && otherEye.z < -near) eye = mix(otherEye, eye, (otherEye.z + near) / (otherEye.z - eye.z));
  if (otherEye.z > -near && eye.z < -near) otherEye = mix(eye, otherEye, (eye.z + near) / (eye.z - otherEye.z));
  vec4 a = uProjection * eye;
  vec4 b = uProjection * otherEye;
  vec2 sa = a.xy / a.w * uViewport, sb = b.xy / b.w * uViewport;
  vec2 direction = sb - sa;
  vec2 across = length(direction) > 1e-6 ? normalize(vec2(-direction.y, direction.x)) : vec2(1.0, 0.0);
  a.xy += across * aSide * uWidth / uViewport * a.w;
  vDistance = -eye.z;
  vColor = aColor;
  gl_Position = a;
}`;

const SKY_VERTEX = `#version 300 es
out vec2 vScreen;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vScreen = corner * 2.0 - 1.0;
  gl_Position = vec4(vScreen, 1.0, 1.0);
}`;

/**
 * The sky at infinity, as the game's: a direction's yaw continued from the road's (`uRoad`) within half a turn; within
 * a change the frame's 240 lines ranked by their numbers' 8 bits reversed, the first `uNewLines` from the new map
 * (slot 0) and the rest from the old (slot 1), each map by its own yaw and horizon.
 */
const SKY_FRAGMENT = `#version 300 es
precision highp float;
uniform mat3 uRayFromScreen;
uniform sampler2D uSky0;
uniform sampler2D uSky1;
uniform vec2 uSkySize0;
uniform vec2 uSkySize1;
uniform float uYawX0;
uniform float uYawX1;
uniform float uHorizonY0;
uniform float uHorizonY1;
uniform float uFocal;
uniform float uRoad;
uniform int uNewLines;
in vec2 vScreen;
out vec4 outColor;
vec4 skyColor(sampler2D map, vec2 size, float yawX, float horizonY, float yaw, float elevation) {
  float x = mod(floor(uFocal * yaw + yawX), size.x);
  float y = clamp(floor(horizonY - uFocal * tan(clamp(elevation, -1.55, 1.55)) + 0.5), 0.0, size.y - 1.0);
  return texelFetch(map, ivec2(int(x), int(y)), 0);
}
void main() {
  vec3 ray = normalize(uRayFromScreen * vec3(vScreen, 1.0));
  float turn = atan(ray.x, ray.z) - uRoad;
  float yaw = uRoad + turn - 6.283185307179586 * floor(turn / 6.283185307179586 + 0.5);
  float elevation = asin(clamp(ray.y, -1.0, 1.0));
  int line = clamp(int(floor((1.0 - vScreen.y) * 120.0)), 0, 239);
  int reversed = 0;
  for (int b = 0; b < 8; b++) reversed |= ((line >> b) & 1) << (7 - b);
  if (reversed - reversed / 16 < uNewLines)
    outColor = skyColor(uSky0, uSkySize0, uYawX0, uHorizonY0, yaw, elevation);
  else
    outColor = skyColor(uSky1, uSkySize1, uYawX1, uHorizonY1, yaw, elevation);
}`;

/**
 * Boards: each board draws its picture at its full size; each fragment reads its texel's palette index from the
 * picture's frame in the atlas (0 is cut away) and its color from the picture's palette. Seen from behind, a board shows
 * its mirror image, darker.
 */
const BOARD_VERTEX = `#version 300 es
precision highp usampler2D;
uniform mat4 uView;
uniform mat4 uProjection;
uniform vec3 uEye;
uniform usampler2D uFrameTable;
uniform float uHeightScale;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in float aGround;
layout(location = 2) in vec2 aTexel;
layout(location = 3) in vec2 aIds;
layout(location = 4) in vec3 aFacing;
layout(location = 5) in vec4 aTint;
layout(location = 6) in vec3 aLie;
out vec2 vTexel;
out vec3 vWorld;
out vec3 vLie;
flat out ivec4 vFrame;
// Its atlas page and palette row, and how many columns it repeats beyond its left and its right.
flat out ivec4 vPicture;
out float vFacing;
out vec4 vTint;
out float vDistance;
out float vBeyond;
void main() {
  vBeyond = 0.0;
  vec3 position = vec3(aPosition.x, aGround * uHeightScale + aPosition.y - aGround, aPosition.z);
  vec4 eye = uView * vec4(position, 1.0);
  vDistance = -eye.z;
  uvec4 place = texelFetch(uFrameTable, ivec2(0, int(aIds.x)), 0);
  uvec4 size = texelFetch(uFrameTable, ivec2(1, int(aIds.x)), 0);
  vTexel = aTexel;
  vFrame = ivec4(place.xy, size.xy);
  vPicture = ivec4(int(place.z), int(aIds.y), size.zw);
  vFacing = dot(aFacing, uEye - position);
  vTint = aTint;
  vWorld = position;
  vLie = aLie;
  gl_Position = uProjection * eye;
}`;

/**
 * The palette index of a board's picture at this point: its column as it continues sideways (`extendedColumn`), its
 * outermost columns repeated beyond a side that does, held within the picture elsewhere.
 */
const PICTURE_GLSL = `
uniform usampler2DArray uAtlas;
in vec2 vTexel;
flat in ivec4 vFrame;
flat in ivec4 vPicture;
uint pictureIndex() {
  ivec2 size = vFrame.zw, texel = ivec2(floor(vTexel));
  int left = vPicture.z, right = vPicture.w;
  if (texel.x < 0 && left > 0) texel.x = left - 1 - (-1 - texel.x) % left;
  if (texel.x >= size.x && right > 0) texel.x = size.x - right + (texel.x - size.x) % right;
  return texelFetch(uAtlas, ivec3(vFrame.xy + clamp(texel, ivec2(0), size - 1), vPicture.x), 0).r;
}`;

const BOARD_FRAGMENT = `#version 300 es
precision highp float;
precision highp usampler2DArray;
${DEPTH_GLSL}
${SHADE_GLSL}
${PICTURE_GLSL}
uniform sampler2D uPalettes;
uniform float uTint;
in float vFacing;
in vec4 vTint;
in vec3 vLie;
out vec4 outColor;
void main() {
  uint index = pictureIndex();
  if (index == 0u) discard;
  vec4 color = texelFetch(uPalettes, ivec2(int(index), vPicture.y), 0);
  if (vFacing < 0.0) color.rgb *= 0.55;
  color.rgb = mix(color.rgb, vTint.rgb, vTint.a * uTint);
  // Lit as its lying plane is, the light reaching it read off the maps from toward the sun (off its own board).
  outColor = lit(color, vLie, uLight.xyz);
  gl_FragDepth = viewDepth();
}`;

/** A standing board in the shadow maps: its picture's shape, palette index 0 cut away. */
const BOARD_DEPTH_FRAGMENT = `#version 300 es
precision highp float;
precision highp usampler2DArray;
${PICTURE_GLSL}
void main() {
  if (pictureIndex() == 0u) discard;
}`;

/** A shadow: it halves the ground beneath its outline, once, wherever the ground shows. */
const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
precision highp usampler2DArray;
${DEPTH_GLSL}
${PICTURE_GLSL}
in float vFacing;
in vec4 vTint;
out vec4 outColor;
void main() {
  if (pictureIndex() == 0u) discard;
  outColor = vec4(0.5, 0.5, 0.5, 1.0);
  gl_FragDepth = viewDepth();
}`;

type Program = { readonly program: WebGLProgram; readonly uniforms: Map<string, WebGLUniformLocation> };

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader failed');
    return s;
  };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Link failed');
  const uniforms = new Map<string, WebGLUniformLocation>();
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(program, i)!.name;
    uniforms.set(name, gl.getUniformLocation(program, name)!);
  }
  return { program, uniforms };
}

/** A growable typed array. */
class Grow<T extends Float32Array | Uint8Array> {
  #data: T;
  length = 0;
  constructor(readonly make: (n: number) => T) {
    this.#data = make(1024);
  }
  push(value: number) {
    if (this.length === this.#data.length) {
      const grown = this.make(this.#data.length * 2);
      grown.set(this.#data);
      this.#data = grown;
    }
    this.#data[this.length++] = value;
  }
  get data(): T {
    return this.#data.subarray(0, this.length) as T;
  }
}

/** Vertices a chunk holds at most: a range drawn or skipped whole, by whether its box meets the view. */
const CHUNK_VERTICES = 12000;

/** A range of a mesh's vertices and the box holding them. */
export interface Chunk {
  readonly first: number;
  count: number;
  readonly min: [number, number, number];
  readonly max: [number, number, number];
}

/** Chunks of whole triangles as vertices are added. */
class Chunks {
  readonly list: Chunk[] = [];
  /** Note a vertex at `p`, the `index`th; a new chunk begins at a triangle's first vertex once the last is full. */
  add(index: number, x: number, y: number, z: number) {
    let chunk = this.list.at(-1);
    if (!chunk || (chunk.count >= CHUNK_VERTICES && index % 3 === 0)) {
      chunk = { first: index, count: 0, min: [x, y, z], max: [x, y, z] };
      this.list.push(chunk);
    }
    chunk.count++;
    const p = [x, y, z];
    for (let c = 0; c < 3; c++) {
      chunk.min[c] = Math.min(chunk.min[c]!, p[c]!);
      chunk.max[c] = Math.max(chunk.max[c]!, p[c]!);
    }
  }
}

/**
 * Triangles of one color each vertex: positions (3 floats), RGBA bytes, for the ground how far beyond its course limit a
 * vertex lies (0 within), and the ground's height under it (its own height unless given), which the height scale
 * stretches.
 */
export class MeshBuilder {
  readonly chunks = new Chunks();
  readonly positions = new Grow((n) => new Float32Array(n));
  readonly colors = new Grow((n) => new Uint8Array(n));
  readonly beyond = new Grow((n) => new Float32Array(n));
  readonly grounds = new Grow((n) => new Float32Array(n));
  /** One triangle. */
  triangle(
    p: readonly number[],
    a: number,
    b: number,
    c: number,
    color: readonly number[],
    beyond?: readonly number[],
    grounds?: readonly number[],
  ) {
    for (const i of [a, b, c]) {
      this.chunks.add(this.vertexCount, p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
      this.positions.push(p[3 * i]!);
      this.positions.push(p[3 * i + 1]!);
      this.positions.push(p[3 * i + 2]!);
      for (let k = 0; k < 4; k++) this.colors.push(color[k]!);
      this.beyond.push(beyond?.[i] ?? 0);
      this.grounds.push(grounds?.[i] ?? p[3 * i + 1]!);
    }
  }
  /** A quad of corners 0, 1 (one side) and 2, 3 (the other), as two triangles. */
  quad(p: readonly number[], color: readonly number[], beyond?: readonly number[], grounds?: readonly number[]) {
    this.triangle(p, 0, 1, 2, color, beyond, grounds);
    this.triangle(p, 2, 1, 3, color, beyond, grounds);
  }
  get vertexCount() {
    return this.positions.length / 3;
  }
}

/** Segments, each two points with a color. */
export class LineBuilder {
  /** Each point's place and the ground's height under it (4 values), two points a segment. */
  points: number[] = [];
  colors: number[] = [];
  /** A segment, each end over ground of its own height: at first its own, a line on the ground. */
  segment(
    a: readonly number[],
    b: readonly number[],
    color: readonly number[],
    groundA: number = a[1]!,
    groundB: number = b[1]!,
  ) {
    this.points.push(a[0]!, a[1]!, a[2]!, groundA, b[0]!, b[1]!, b[2]!, groundB);
    this.colors.push(...color, ...color);
  }
  /** A polyline through `p` (3 values a point), on the ground or over ground of one height. */
  polyline(p: readonly number[], color: readonly number[], ground?: number) {
    for (let i = 0; i + 5 < p.length; i += 3)
      this.segment(p.slice(i, i + 3), p.slice(i + 3, i + 6), color, ground, ground);
  }
}

/**
 * One board vertex: position, the ground's height under it (which the height scale stretches), texel, its picture's
 * frame table row, its palette row, facing, tint and the normal of its picture's lying plane, by which it is lit.
 */
export class BoardBuilder {
  readonly chunks = new Chunks();
  readonly values = new Grow((n) => new Float32Array(n));
  vertex(
    p: readonly number[],
    ground: number,
    u: number,
    v: number,
    table: number,
    palette: number,
    facing: readonly number[],
    tint: readonly number[],
    lie: readonly number[],
  ) {
    this.chunks.add(this.vertexCount, p[0]!, p[1]!, p[2]!);
    for (const value of [p[0]!, p[1]!, p[2]!, ground, u, v, table, palette, facing[0]!, facing[1]!, facing[2]!])
      this.values.push(value);
    for (let k = 0; k < 4; k++) this.values.push(tint[k]! / 255);
    for (let k = 0; k < 3; k++) this.values.push(lie[k]!);
  }
  get vertexCount() {
    return this.values.length / BOARD_STRIDE;
  }
}
const BOARD_STRIDE = 18;

export interface GpuMesh {
  readonly vao: WebGLVertexArrayObject;
  readonly count: number;
  /** Its vertex ranges and their boxes, or one range of everything. */
  readonly chunks: readonly Chunk[] | null;
}

/** The boards' pictures: their atlas pages (palette indices), frame table and palette rows. */
export interface GpuAtlas {
  readonly pages: WebGLTexture;
  readonly frames: WebGLTexture;
  readonly palettes: WebGLTexture;
}

/** Boards, with the atlas their vertices name. */
export interface GpuBoards extends GpuMesh {
  readonly atlas: GpuAtlas;
}

/** A sky's picture. */
export interface GpuSky {
  readonly texture: WebGLTexture;
  readonly width: number;
  readonly height: number;
}

/** A course map's terrain: its grid, the textures of its nodes' values, its blocks of rows and its walls' pieces. */
export interface GpuTerrain {
  readonly grid: MapGrid;
  readonly textures: readonly WebGLTexture[];
  readonly striped: boolean;
  /** Blocks of rows of cells, each with the box of its heights. */
  readonly blocks: readonly { readonly rows: number; readonly box: Chunk }[];
  readonly pieces: TerrainPieces | null;
}

/** The view's six clip planes, from its projection and view: a box wholly outside one is not drawn. */
function frustumPlanes(view: ViewParameters): number[][] {
  const m = new Array<number>(16).fill(0);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += view.projection[k * 4 + r]! * view.view[c * 4 + k]!;
      m[c * 4 + r] = sum;
    }
  const row = (r: number) => [m[r]!, m[4 + r]!, m[8 + r]!, m[12 + r]!];
  const w = row(3);
  return [0, 1, 2].flatMap((r) => {
    const v = row(r);
    return [w.map((x, i) => x + v[i]!), w.map((x, i) => x - v[i]!)];
  });
}

/**
 * Metres: the most a vertex stands above the ground under it, which the height scale leaves as it is (a wall's or a
 * board's top), so a box stretched by it still holds them.
 */
const STANDING_METERS = 100;

/** Whether a box (its heights stretched by `heightScale`, what stands on its ground kept) meets the view. */
function boxVisible(
  planes: readonly number[][],
  chunk: Chunk,
  heightScale: number,
  standing = STANDING_METERS,
): boolean {
  const low = heightScale * chunk.min[1] - Math.max(0, heightScale - 1) * standing,
    high = heightScale * chunk.max[1] + Math.max(0, 1 - heightScale) * standing;
  for (const p of planes) {
    const x = p[0]! >= 0 ? chunk.max[0] : chunk.min[0],
      y = p[1]! >= 0 ? high : low,
      z = p[2]! >= 0 ? chunk.max[2] : chunk.min[2];
    if (p[0]! * x + p[1]! * y + p[2]! * z + p[3]! < 0) return false;
  }
  return true;
}

/** The texture unit the shadow maps are read from. */
const SHADOW_UNIT = 7;
/** Texels a side of the screen's shadow maps. */
export const SHADOW_SIZE = 2048;
/** Metres: the nearest a cascade begins. */
const SHADOW_NEAREST = 1;
/** How far the cascades' splits lean from even toward geometric. */
const SHADOW_SPLIT = 0.8;

/** The light's shadow maps: a depth texture of a layer for each cascade, and its side. */
interface ShadowMaps {
  readonly size: number;
  readonly texture: WebGLTexture;
  readonly framebuffers: WebGLFramebuffer[];
}

/** A frame's cascades: each one's world-to-map matrix, its far end along the view, and its texel in metres and depth. */
interface ShadowFrame {
  readonly count: number;
  readonly matrices: Float32Array;
  readonly ends: Float32Array;
  readonly texelMetres: Float32Array;
  readonly texelDepth: Float32Array;
}

/** A cascade: the light's view and projection, as a view's are given, for drawing its map. */
interface Cascade {
  readonly view: Float32Array;
  readonly projection: Float32Array;
}

/** A box's eight corners, its heights stretched as `boxVisible` stretches them. */
function boxCorners(chunk: Chunk, heightScale: number): number[][] {
  const low = heightScale * chunk.min[1] - Math.max(0, heightScale - 1) * STANDING_METERS,
    high = heightScale * chunk.max[1] + Math.max(0, 1 - heightScale) * STANDING_METERS;
  const corners: number[][] = [];
  for (const x of [chunk.min[0], chunk.max[0]])
    for (const y of [low, high]) for (const z of [chunk.min[2], chunk.max[2]]) corners.push([x, y, z]);
  return corners;
}

/**
 * The light's cascades for a view: its depth from the nearest to the farthest shown box of `receivers` cut into
 * `CASCADES` (one for a parallel view, its scale the same throughout), each split leaning toward geometric and kept to a
 * step of 2^(1/4) so it holds still as the view moves. Each cascade's map covers the sphere about its piece of the view
 * (its centre held to whole texels, its radius to steps of 2^(1/8)), from toward the light as far as any of
 * `casters` lies, so what lies outside the view casts into it.
 */
function lightCascades(
  view: ViewParameters,
  light: Light,
  receivers: readonly Chunk[],
  casters: readonly Chunk[],
  size: number,
): { frame: ShadowFrame; cascades: Cascade[] } | null {
  const m = view.view;
  const depthOf = (p: number[]) => -(m[2]! * p[0]! + m[6]! * p[1]! + m[10]! * p[2]! + m[14]!);
  const planes = frustumPlanes(view);
  let near = Infinity,
    far = -Infinity;
  for (const chunk of receivers) {
    if (!boxVisible(planes, chunk, view.heightScale)) continue;
    for (const corner of boxCorners(chunk, view.heightScale)) {
      const depth = depthOf(corner);
      near = Math.min(near, depth);
      far = Math.max(far, depth);
    }
  }
  if (!(far > 0)) return null;
  const step = (d: number, up: boolean) => 2 ** ((up ? Math.ceil : Math.floor)(Math.log2(d) * 4) / 4);
  near = step(Math.max(near, view.perspective ? SHADOW_NEAREST : near), false);
  far = step(Math.max(far, near * 1.01), true);
  const count = view.perspective ? CASCADES : 1;
  const ends: number[] = [];
  for (let i = 1; i <= count; i++) {
    const even = near + ((far - near) * i) / count,
      geometric = near * (far / near) ** (i / count);
    ends.push(i === count ? far : step(SHADOW_SPLIT * geometric + (1 - SHADOW_SPLIT) * even, true));
  }
  // The light's frame: x and y across it, z toward the light.
  const z = light.direction;
  const helper = Math.abs(z[1]) < 0.99 ? [0, 1, 0] : [0, 0, 1];
  const x = normalize(cross(helper, z)),
    y = cross(z, x);
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  // How far toward the light any caster lies.
  let lightward = -Infinity;
  for (const chunk of casters)
    for (const corner of boxCorners(chunk, view.heightScale)) lightward = Math.max(lightward, dot(corner, z));
  // The view's world point at view coordinates (u, v, −depth).
  const world = (u: number, v: number, depth: number) =>
    [0, 1, 2].map((c) => m[c * 4]! * (u - m[12]!) + m[c * 4 + 1]! * (v - m[13]!) + m[c * 4 + 2]! * (-depth - m[14]!));
  const tanX = 1 / view.projection[0]!,
    tanY = 1 / view.projection[5]!;
  const matrices = new Float32Array(16 * CASCADES),
    texelMetres = new Float32Array(4),
    texelDepth = new Float32Array(4);
  const cascades: Cascade[] = [];
  let start = near;
  ends.forEach((end, c) => {
    // The sphere about the view's piece from `start` to `end`.
    let centre: number, radius: number;
    if (view.perspective) {
      const k = tanX * tanX + tanY * tanY;
      centre = Math.min(end, ((1 + k) * (start + end)) / 2);
      radius = Math.sqrt((end - centre) ** 2 + k * end * end);
    } else {
      centre = (start + end) / 2;
      radius = Math.sqrt(tanX * tanX + tanY * tanY + ((end - start) / 2) ** 2);
    }
    radius = 2 ** (Math.ceil(Math.log2(radius) * 8) / 8);
    const texel = (2 * radius) / size;
    const middle = world(0, 0, centre);
    const cx = Math.round(dot(middle, x) / texel) * texel,
      cy = Math.round(dot(middle, y) / texel) * texel;
    // Depth from the light: from the farthest caster toward it to the sphere's far side.
    const front = -Math.max(lightward, dot(middle, z) + radius) - 1,
      back = -dot(middle, z) + radius;
    const lightView = new Float32Array(16);
    for (let r = 0; r < 3; r++) {
      const row = [x, y, z][r]!;
      for (let col = 0; col < 3; col++) lightView[col * 4 + r] = row[col]!;
    }
    lightView[15] = 1;
    const projection = new Float32Array(16);
    projection[0] = 1 / radius;
    projection[5] = 1 / radius;
    projection[10] = -2 / (back - front);
    projection[12] = -cx / radius;
    projection[13] = -cy / radius;
    projection[14] = -(back + front) / (back - front);
    projection[15] = 1;
    cascades.push({ view: lightView, projection });
    // World to the map's [0, 1] cube: the projection's, halved and moved.
    const both = multiply(projection, lightView);
    const toMap = multiply(Float32Array.from([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]), both);
    matrices.set(toMap, 16 * c);
    texelMetres[c] = texel;
    texelDepth[c] = (0.5 * texel) / (back - front);
    start = end;
  });
  return {
    frame: {
      count,
      matrices,
      ends: Float32Array.from({ length: 4 }, (_, i) => ends[i] ?? far),
      texelMetres,
      texelDepth,
    },
    cascades,
  };
}

const cross = (a: readonly number[], b: readonly number[]) => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const normalize = (a: readonly number[]) => {
  const length = Math.hypot(a[0]!, a[1]!, a[2]!);
  return a.map((v) => v / length);
};
/** `a b` of column-major 4 × 4 matrices. */
function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
      out[c * 4 + r] = sum;
    }
  return out;
}

export interface SkyImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/**
 * The most pixels a picture drawn off the screen has, 8192 by 8192: multisampled four times with its depth, some 36
 * bytes each on the GPU and 8 more read back.
 */
const LARGEST_PICTURE = 2 ** 26;

/**
 * The viewer's drawing on `canvas`. It holds its programs and the light's shadow maps; everything drawn is made into a
 * part its own owner holds (`GpuHoldings`) and handed back to be drawn.
 */
export function createViewerGl(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: true, stencil: true, depth: true, alpha: false });
  if (!gl) throw new Error('This browser has no WebGL 2');
  const mesh = compile(gl, MESH_VERTEX, MESH_FRAGMENT);
  const line = compile(gl, LINE_VERTEX, MESH_FRAGMENT);
  const sky = compile(gl, SKY_VERTEX, SKY_FRAGMENT);
  const board = compile(gl, BOARD_VERTEX, BOARD_FRAGMENT);
  const shadow = compile(gl, BOARD_VERTEX, SHADOW_FRAGMENT);
  const terrain = compile(gl, TERRAIN_VERTEX, TERRAIN_FRAGMENT);
  const pieces = compile(gl, TERRAIN_PIECES_VERTEX, TERRAIN_FRAGMENT);
  // The same shapes drawn into the shadow maps.
  const meshDepth = compile(gl, MESH_VERTEX, DEPTH_ONLY_FRAGMENT);
  const terrainDepth = compile(gl, TERRAIN_VERTEX, DEPTH_ONLY_FRAGMENT);
  const piecesDepth = compile(gl, TERRAIN_PIECES_VERTEX, DEPTH_ONLY_FRAGMENT);
  const boardDepth = compile(gl, BOARD_VERTEX, BOARD_DEPTH_FRAGMENT);
  // Every lit program reads the shadow maps from their own unit.
  for (const p of [mesh, line, terrain, pieces, board]) {
    gl.useProgram(p.program);
    gl.uniform1i(p.uniforms.get('uShadowMap')!, SHADOW_UNIT);
  }
  const own = new GpuHoldings(gl);
  const emptyVao = own.renew('empty', (part) => part.vertexArray());

  const buffer = (part: GpuPart, data: ArrayBufferView) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  };
  const vertexArray = (part: GpuPart) => {
    const vao = part.vertexArray();
    gl.bindVertexArray(vao);
    return vao;
  };
  const attribute = (
    program: Program,
    name: string,
    size: number,
    type: number,
    normalized: boolean,
    stride = 0,
    offset = 0,
  ) => {
    const at = gl.getAttribLocation(program.program, name);
    if (at < 0) return;
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, type, normalized, stride, offset);
  };
  /** The pictures boards are drawn from, their palettes where the program reads colors. */
  const bindAtlas = (p: Program, atlas: GpuAtlas) => {
    const bind = (unit: number, target: number, texture: WebGLTexture, name: string) => {
      const at = p.uniforms.get(name);
      if (!at) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, texture);
      gl.uniform1i(at, unit);
    };
    bind(0, gl.TEXTURE_2D_ARRAY, atlas.pages, 'uAtlas');
    bind(1, gl.TEXTURE_2D, atlas.palettes, 'uPalettes');
    bind(2, gl.TEXTURE_2D, atlas.frames, 'uFrameTable');
  };
  /** Draw a mesh's chunks that meet the view. */
  const drawChunks = (m: GpuMesh, view: ViewParameters) => {
    gl.bindVertexArray(m.vao);
    if (!m.chunks) return gl.drawArrays(gl.TRIANGLES, 0, m.count);
    const planes = frustumPlanes(view);
    for (const chunk of m.chunks)
      if (boxVisible(planes, chunk, view.heightScale)) gl.drawArrays(gl.TRIANGLES, chunk.first, chunk.count);
  };
  // The frame's light, or none: each lit drawing reads it, and its shadow maps where it casts shadows.
  let light: Light | null = null;
  let shadows: ShadowMaps | null = null;
  let shadowsAsked = 0;
  let shadowsDrawn: ShadowFrame | null = null;
  const setLight = (p: Program, shade: boolean) => {
    gl.uniform1f(p.uniforms.get('uShade')!, shade && light ? 1 : 0);
    if (!light) return;
    gl.uniform4f(p.uniforms.get('uLight')!, ...light.direction, light.ambient);
    const frame = shadowsDrawn;
    gl.uniform1f(p.uniforms.get('uCast')!, frame ? 1 : 0);
    if (!frame || !shadows) return;
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, shadows.texture);
    gl.uniformMatrix4fv(p.uniforms.get('uShadowMatrix[0]')!, false, frame.matrices);
    gl.uniform4fv(p.uniforms.get('uCascadeEnd')!, frame.ends);
    gl.uniform4fv(p.uniforms.get('uTexelMetres')!, frame.texelMetres);
    gl.uniform4fv(p.uniforms.get('uTexelDepth')!, frame.texelDepth);
    gl.uniform1i(p.uniforms.get('uCascades')!, frame.count);
    gl.uniform1f(p.uniforms.get('uShadowSize')!, shadows.size);
  };
  /**
   * Shadow maps of `size` texels a side, made (or made again) as asked: halved while the GPU cannot hold them or cannot
   * draw into them, down to 512; none below that.
   */
  const shadowMaps = (size: number): ShadowMaps | null => {
    if (shadowsAsked === size) return shadows;
    shadowsAsked = size;
    shadows = null;
    // The last maps end first: the GPU need not hold both.
    own.end('shadows');
    for (let side = size; !shadows && side >= 512; side /= 2)
      try {
        shadows = own.renew('shadows', (part) => {
          const texture = part.texture();
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
          gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT32F, side, side, CASCADES);
          for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.LINEAR);
          for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
          const framebuffers = Array.from({ length: CASCADES }, (_, layer) => {
            const framebuffer = part.framebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
            gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, texture, 0, layer);
            return framebuffer;
          });
          // Every layer is the same texture: the last one bound speaks for all.
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
            throw new GpuRefusal('the GPU cannot draw into its shadow maps');
          return { size: side, texture, framebuffers };
        });
      } catch (error) {
        if (!(error instanceof GpuRefusal)) throw error;
      }
    return shadows;
  };
  /**
   * The terrain's cells every `stride`th node that meet `within`'s view (and at full detail its cut cells' pieces) with
   * `programs` (the grid's and the pieces'), each set up by `setUp` after the grid's own uniforms.
   */
  const drawTerrainIn = (
    { grid, textures, blocks, pieces: cut }: GpuTerrain,
    within: ViewParameters,
    view: ViewParameters,
    stride: number,
    programs: readonly [Program, Program],
    setUp: (program: Program) => void,
  ) => {
    const uniforms = (program: Program) => {
      gl.useProgram(program.program);
      gl.uniform1f(program.uniforms.get('uBehind')!, TERRAIN_BEHIND);
      gl.uniform1i(program.uniforms.get('uColumns')!, grid.nx);
      gl.uniform1i(program.uniforms.get('uRows')!, grid.nz);
      gl.uniform3f(program.uniforms.get('uGrid')!, grid.x0, grid.z0, grid.spacing);
      ['uHeights', 'uStripes', 'uPairs', 'uPairColors', 'uCut'].forEach((name, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, textures[unit]!);
        const at = program.uniforms.get(name);
        if (at) gl.uniform1i(at, unit);
      });
      setUp(program);
    };
    uniforms(programs[0]);
    gl.bindVertexArray(emptyVao);
    const planes = frustumPlanes(within);
    gl.uniform1i(programs[0].uniforms.get('uStride')!, stride);
    const cells = Math.floor((grid.nx - 2) / stride) + 1;
    const rows = Math.floor((grid.nz - 2) / stride) + 1;
    for (const { box } of blocks) {
      if (!boxVisible(planes, box, view.heightScale, 0)) continue;
      const first = box.first / stride,
        last = Math.min(rows, (box.first + TERRAIN_BLOCK_ROWS) / stride);
      gl.drawArrays(gl.TRIANGLES, first * cells * 6, (last - first) * cells * 6);
    }
    // At full detail, the cut cells' pieces and the walls.
    if (stride === 1 && cut) {
      uniforms(programs[1]);
      gl.bindVertexArray(cut.vao);
      gl.drawArrays(gl.TRIANGLES, 0, cut.count);
    }
  };
  /** The terrain's detail for a view: one stride for the whole of it, so neighbouring blocks meet without a crack. */
  const terrainStride = ({ grid, blocks }: GpuTerrain, view: ViewParameters) => {
    const planes = frustumPlanes(view);
    const shown =
      blocks.reduce((sum, block) => sum + (boxVisible(planes, block.box, view.heightScale, 0) ? block.rows : 0), 0) *
      (grid.nx - 1);
    let stride = 1;
    const budget = Math.max(TERRAIN_CELLS, (view.width * view.height) / 2);
    while (shown / (stride * stride) > budget && stride < TERRAIN_BLOCK_ROWS) stride *= 2;
    return stride;
  };
  const setDepthUniforms = (p: Program, view: ViewParameters, bias: boolean) => {
    gl.uniformMatrix4fv(p.uniforms.get('uView')!, false, view.view);
    gl.uniformMatrix4fv(p.uniforms.get('uProjection')!, false, view.projection);
    gl.uniform1f(p.uniforms.get('uPerspective')!, view.perspective ? 1 : 0);
    gl.uniform1f(p.uniforms.get('uNear')!, view.near);
    gl.uniform1f(p.uniforms.get('uFar')!, view.far);
    gl.uniform1f(p.uniforms.get('uBias')!, bias ? 1 : 0);
    gl.uniform1f(p.uniforms.get('uHeightScale')!, view.heightScale);
  };

  /** Refuse a texture the GPU holds none of the size of, before anything is made for it. */
  const requireSize = (width: number, height: number, layers = 1) => {
    const side = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      most = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number;
    if (width > side || height > side || layers > most)
      throw new RangeError(
        `it needs a texture of ${width} × ${height} × ${layers}; this GPU holds ${side} × ${side} × ${most}`,
      );
  };
  /** A 2D texture of `data`, read by nearest texel. */
  const texture = (
    part: GpuPart,
    format: number,
    layout: number,
    type: number,
    width: number,
    height: number,
    data: ArrayBufferView,
  ) => {
    requireSize(width, height);
    const made = part.texture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, layout, type, data);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    return made;
  };

  return {
    /** Holdings for an owner of what is drawn here. */
    holdings: () => new GpuHoldings(gl),
    meshFrom(part: GpuPart, builder: MeshBuilder): GpuMesh {
      const vao = vertexArray(part);
      buffer(part, builder.positions.data);
      attribute(mesh, 'aPosition', 3, gl.FLOAT, false);
      buffer(part, builder.colors.data);
      attribute(mesh, 'aColor', 4, gl.UNSIGNED_BYTE, true);
      buffer(part, builder.beyond.data);
      attribute(mesh, 'aBeyond', 1, gl.FLOAT, false);
      buffer(part, builder.grounds.data);
      attribute(mesh, 'aGround', 1, gl.FLOAT, false);
      gl.bindVertexArray(null);
      return { vao, count: builder.vertexCount, chunks: builder.chunks.list };
    },
    linesFrom(part: GpuPart, builder: LineBuilder): GpuMesh {
      // Each segment a quad of two triangles: its own end, the other end and the side.
      const n = builder.points.length / 8;
      const positions = new Float32Array(n * 6 * 4),
        others = new Float32Array(n * 6 * 4),
        sides = new Float32Array(n * 6),
        colors = new Uint8Array(n * 6 * 4);
      const corners = [
        [0, -1],
        [1, 1],
        [0, 1],
        [0, -1],
        [1, -1],
        [1, 1],
      ] as const;
      for (let i = 0; i < n; i++)
        corners.forEach(([end, side], k) => {
          const v = i * 6 + k,
            own = end === 0 ? 0 : 4,
            other = end === 0 ? 4 : 0;
          for (let c = 0; c < 4; c++) {
            positions[4 * v + c] = builder.points[8 * i + own + c]!;
            others[4 * v + c] = builder.points[8 * i + other + c]!;
          }
          // The far end's side is mirrored so both ends widen to the same side of the segment.
          sides[v] = end === 0 ? side : -side;
          for (let c = 0; c < 4; c++) colors[4 * v + c] = builder.colors[8 * i + (end === 0 ? 0 : 4) + c]!;
        });
      const vao = vertexArray(part);
      buffer(part, positions);
      attribute(line, 'aPosition', 4, gl.FLOAT, false);
      buffer(part, others);
      attribute(line, 'aOther', 4, gl.FLOAT, false);
      buffer(part, sides);
      attribute(line, 'aSide', 1, gl.FLOAT, false);
      buffer(part, colors);
      attribute(line, 'aColor', 4, gl.UNSIGNED_BYTE, true);
      gl.bindVertexArray(null);
      return { vao, count: n * 6, chunks: null };
    },
    boardsFrom(part: GpuPart, builder: BoardBuilder, atlas: GpuAtlas): GpuBoards {
      const vao = vertexArray(part);
      buffer(part, builder.values.data);
      const stride = BOARD_STRIDE * 4;
      attribute(board, 'aPosition', 3, gl.FLOAT, false, stride, 0);
      attribute(board, 'aGround', 1, gl.FLOAT, false, stride, 12);
      attribute(board, 'aTexel', 2, gl.FLOAT, false, stride, 16);
      attribute(board, 'aIds', 2, gl.FLOAT, false, stride, 24);
      attribute(board, 'aFacing', 3, gl.FLOAT, false, stride, 32);
      attribute(board, 'aTint', 4, gl.FLOAT, false, stride, 44);
      attribute(board, 'aLie', 3, gl.FLOAT, false, stride, 60);
      gl.bindVertexArray(null);
      return { vao, count: builder.vertexCount, chunks: builder.chunks.list, atlas };
    },
    skyFrom(part: GpuPart, { width, height, rgba }: SkyImage): GpuSky {
      return { texture: texture(part, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, width, height, rgba), width, height };
    },
    /**
     * The boards' atlas pages (palette indices), frame table (`tableWidth` RGBA16UI texels a row) and palette rows (16
     * RGBA colors each).
     */
    atlasFrom(
      part: GpuPart,
      size: number,
      pages: readonly Uint8Array[],
      table: Uint16Array,
      tableWidth: number,
      paletteRows: Uint8Array,
    ): GpuAtlas {
      requireSize(size, size, pages.length);
      const array = part.texture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, array);
      gl.texImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        gl.R8UI,
        size,
        size,
        Math.max(1, pages.length),
        0,
        gl.RED_INTEGER,
        gl.UNSIGNED_BYTE,
        null,
      );
      pages.forEach((page, i) =>
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, page),
      );
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.NEAREST);
      return {
        pages: array,
        frames: texture(
          part,
          gl.RGBA16UI,
          gl.RGBA_INTEGER,
          gl.UNSIGNED_SHORT,
          tableWidth,
          Math.max(1, table.length / (4 * tableWidth)),
          table.length ? table : new Uint16Array(4 * tableWidth),
        ),
        palettes: texture(
          part,
          gl.RGBA8,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          16,
          Math.max(1, paletteRows.length / 64),
          paletteRows.length ? paletteRows : new Uint8Array(64),
        ),
      };
    },
    /**
     * The course map's terrain: `heights` at `grid`'s nodes (`x0`, `z0` relative to the layout's origin), its walls'
     * cut cells and their pieces, and its stripes with each pair's brighter and darker RGBA colors, or none.
     */
    terrainFrom(
      part: GpuPart,
      grid: MapGrid,
      heights: Float32Array,
      walls: WallMesh,
      stripes: Stripes | null,
      pairColors: Uint8Array,
    ): GpuTerrain {
      const rows = Math.ceil(heights.length / HEIGHTS_WIDTH);
      /** A value (or `width` values) for each node, row after row, padded to whole rows of the texture. */
      const nodes = <T extends Float32Array | Uint8Array>(values: T, width: number, make: (n: number) => T) => {
        const data = make(rows * HEIGHTS_WIDTH * width);
        data.set(values);
        return data;
      };
      const textures = [
        texture(
          part,
          gl.R32F,
          gl.RED,
          gl.FLOAT,
          HEIGHTS_WIDTH,
          rows,
          nodes(heights, 1, (n) => new Float32Array(n)),
        ),
      ];
      if (stripes) {
        // ψ and ω side by side at each node.
        const values = new Float32Array(4 * heights.length);
        for (let k = 0; k < heights.length; k++) {
          values[4 * k] = stripes.psi[2 * k]!;
          values[4 * k + 1] = stripes.psi[2 * k + 1]!;
          values[4 * k + 2] = stripes.omega[2 * k]!;
          values[4 * k + 3] = stripes.omega[2 * k + 1]!;
        }
        textures.push(
          texture(
            part,
            gl.RGBA32F,
            gl.RGBA,
            gl.FLOAT,
            HEIGHTS_WIDTH,
            rows,
            nodes(values, 4, (n) => new Float32Array(n)),
          ),
          texture(
            part,
            gl.RGBA32F,
            gl.RGBA,
            gl.FLOAT,
            HEIGHTS_WIDTH,
            rows,
            nodes(stripes.pairs, 4, (n) => new Float32Array(n)),
          ),
          texture(part, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 2, pairColors.length / 8, pairColors),
        );
      } else
        // Without stripes, a texel of each kind the shaders' samplers take.
        textures.push(
          texture(part, gl.RGBA32F, gl.RGBA, gl.FLOAT, 1, 1, new Float32Array(4)),
          texture(part, gl.RGBA32F, gl.RGBA, gl.FLOAT, 1, 1, new Float32Array(4)),
          texture(part, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 1, 1, new Uint8Array(4)),
        );
      textures.push(
        texture(
          part,
          gl.R8UI,
          gl.RED_INTEGER,
          gl.UNSIGNED_BYTE,
          HEIGHTS_WIDTH,
          rows,
          nodes(walls.cut, 1, (n) => new Uint8Array(n)),
        ),
      );
      let cut: TerrainPieces | null = null;
      if (walls.heights.length) {
        const vao = vertexArray(part);
        buffer(part, walls.triangles);
        const at = gl.getAttribLocation(pieces.program, 'aTriangle');
        gl.enableVertexAttribArray(at);
        gl.vertexAttribIPointer(at, 1, gl.INT, 0, 0);
        buffer(part, walls.weights);
        attribute(pieces, 'aWeights', 3, gl.FLOAT, false);
        buffer(part, walls.heights);
        attribute(pieces, 'aHeight', 1, gl.FLOAT, false);
        buffer(part, Float32Array.from(walls.walls));
        attribute(pieces, 'aWall', 1, gl.FLOAT, false);
        gl.bindVertexArray(null);
        cut = { vao, count: walls.heights.length };
      }
      // Blocks of rows of cells, each with the box of its heights.
      const blocks: { rows: number; box: Chunk }[] = [];
      const cells = grid.nx - 1;
      for (let j0 = 0; j0 + 1 < grid.nz; j0 += TERRAIN_BLOCK_ROWS) {
        const j1 = Math.min(grid.nz - 1, j0 + TERRAIN_BLOCK_ROWS);
        let low = Infinity,
          high = -Infinity;
        for (let k = j0 * grid.nx; k < (j1 + 1) * grid.nx; k++) {
          low = Math.min(low, heights[k]!);
          high = Math.max(high, heights[k]!);
        }
        blocks.push({
          rows: j1 - j0,
          box: {
            first: j0,
            count: j1 - j0,
            min: [grid.x0, low, grid.z0 + j0 * grid.spacing],
            max: [grid.x0 + cells * grid.spacing, high, grid.z0 + j1 * grid.spacing],
          },
        });
      }
      return { grid, textures, striped: !!stripes, blocks, pieces: cut };
    },
    /**
     * Clear to `background` (RGB, or RGBA where it is to be see-through) and set the state every drawing starts from,
     * and the frame's light (none: unlit).
     */
    begin(view: ViewParameters, background: readonly number[], frameLight: Light | null = null) {
      light = frameLight;
      shadowsDrawn = null;
      gl.viewport(0, 0, view.width, view.height);
      gl.clearColor(background[0]!, background[1]!, background[2]!, background[3] ?? 1);
      gl.clearDepth(1);
      gl.clearStencil(0);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.disable(gl.STENCIL_TEST);
    },
    /**
     * The sky at infinity: `rayFromScreen` maps (x, y, 1) in clip units to a world ray; `road` the road's yaw continued
     * along the Route; each map's picture, `yawX` and `horizonY`, and how many of the 240 lines show the first (all outside a
     * change).
     */
    drawSky(
      rayFromScreen: Float32Array,
      focal: number,
      road: number,
      maps: readonly { readonly picture: GpuSky; readonly yawX: number; readonly horizonY: number }[],
      newLines: number,
    ) {
      gl.useProgram(sky.program);
      gl.depthMask(false);
      gl.disable(gl.DEPTH_TEST);
      gl.uniformMatrix3fv(sky.uniforms.get('uRayFromScreen')!, false, rayFromScreen);
      for (const slot of [0, 1] as const) {
        const map = maps[slot] ?? maps[0]!;
        gl.activeTexture(slot === 0 ? gl.TEXTURE0 : gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, map.picture.texture);
        gl.uniform1i(sky.uniforms.get(`uSky${slot}`)!, slot);
        gl.uniform2f(sky.uniforms.get(`uSkySize${slot}`)!, map.picture.width, map.picture.height);
        gl.uniform1f(sky.uniforms.get(`uYawX${slot}`)!, map.yawX);
        gl.uniform1f(sky.uniforms.get(`uHorizonY${slot}`)!, map.horizonY);
      }
      gl.uniform1f(sky.uniforms.get('uFocal')!, focal);
      gl.uniform1f(sky.uniforms.get('uRoad')!, road);
      gl.uniform1i(sky.uniforms.get('uNewLines')!, newLines);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
    },
    /**
     * Opaque or translucent triangles. `ground` marks the stencil where they show (for the shadows) and lights them by
     * the frame's light; `translucent` blends them onto the ground without writing depth.
     */
    drawMesh(m: GpuMesh | null, view: ViewParameters, kind: 'ground' | 'translucent') {
      if (!m || !m.count) return;
      gl.useProgram(mesh.program);
      setDepthUniforms(mesh, view, kind === 'translucent');
      setLight(mesh, kind === 'ground');
      if (kind === 'ground') {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      }
      if (kind === 'translucent') {
        gl.enable(gl.BLEND);
        // The picture's own share grows as what is laid on it covers it, so an opaque one stays opaque.
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      }
      drawChunks(m, view);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    },
    /**
     * The terrain, in its stripes' colors or, without `stripes` or having none, in `color`, lit by the frame's light, marking the ground's stencil (for the shadows) as the ground does.
     */
    drawTerrain(terrainShown: GpuTerrain, view: ViewParameters, color: readonly number[], stripes: boolean) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.ALWAYS, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      drawTerrainIn(terrainShown, view, view, terrainStride(terrainShown, view), [terrain, pieces], (program) => {
        setDepthUniforms(program, view, false);
        setLight(program, true);
        gl.uniform4f(program.uniforms.get('uColor')!, color[0]! / 255, color[1]! / 255, color[2]! / 255, 1);
        gl.uniform1f(program.uniforms.get('uHasStripes')!, stripes && terrainShown.striped ? 1 : 0);
      });
      gl.disable(gl.STENCIL_TEST);
    },
    /**
     * The light's shadow maps for this frame, `size` texels a side: the cascades over the view (`lightCascades`), each
     * drawn from the light with the shown ground, walls (`meshes`), the course map's terrain at the view's own detail and
     * the standing boards (`boards`). Without a light, none. False where the GPU cannot hold any maps, so none are drawn.
     */
    drawShadowMaps(
      view: ViewParameters,
      meshes: readonly (GpuMesh | null)[],
      ground: GpuTerrain | null,
      boards: readonly GpuBoards[],
      size: number,
    ): boolean {
      shadowsDrawn = null;
      if (!light) return true;
      const casters = [...meshes, ...boards].flatMap((m) => (m?.count ? (m.chunks ?? []) : []));
      if (ground) casters.push(...ground.blocks.map((block) => block.box));
      const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      const maps = shadowMaps(size);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
      if (!maps) return false;
      const found = lightCascades(view, light, casters, casters, maps.size);
      if (!found) return true;
      const stride = ground ? terrainStride(ground, view) : 1;
      gl.viewport(0, 0, maps.size, maps.size);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.BLEND);
      found.cascades.forEach((cascade, c) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, maps.framebuffers[c]!);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const lightView = { ...view, view: cascade.view, projection: cascade.projection, perspective: false };
        gl.useProgram(meshDepth.program);
        gl.uniformMatrix4fv(meshDepth.uniforms.get('uView')!, false, cascade.view);
        gl.uniformMatrix4fv(meshDepth.uniforms.get('uProjection')!, false, cascade.projection);
        gl.uniform1f(meshDepth.uniforms.get('uHeightScale')!, view.heightScale);
        for (const m of meshes) if (m?.count) drawChunks(m, lightView);
        if (ground)
          drawTerrainIn(ground, lightView, view, stride, [terrainDepth, piecesDepth], (program) => {
            gl.uniformMatrix4fv(program.uniforms.get('uView')!, false, cascade.view);
            gl.uniformMatrix4fv(program.uniforms.get('uProjection')!, false, cascade.projection);
            gl.uniform1f(program.uniforms.get('uHeightScale')!, view.heightScale);
            gl.uniform1f(program.uniforms.get('uHasStripes')!, 0);
          });
        gl.useProgram(boardDepth.program);
        gl.uniformMatrix4fv(boardDepth.uniforms.get('uView')!, false, cascade.view);
        gl.uniformMatrix4fv(boardDepth.uniforms.get('uProjection')!, false, cascade.projection);
        gl.uniform1f(boardDepth.uniforms.get('uHeightScale')!, view.heightScale);
        for (const m of boards) {
          bindAtlas(boardDepth, m.atlas);
          drawChunks(m, lightView);
        }
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
      gl.viewport(0, 0, view.width, view.height);
      gl.depthFunc(gl.LEQUAL);
      shadowsDrawn = found.frame;
      return true;
    },
    /** The largest texture's side the GPU holds. */
    get largestTexture(): number {
      return gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    },
    /** The largest picture `renderOffscreen` can draw along either side. */
    get largestOffscreen(): number {
      const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
      return Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, viewport[0]!, viewport[1]!);
    },
    /**
     * `draw` into a `width` by `height` picture of its own, multisampled as the screen is, and its RGBA pixels, top row
     * first, a see-through one's color its own, not weighed by its share. One larger than the GPU draws along either side, or than `LARGEST_PICTURE`, is refused before anything is
     * made for it (`RangeError`); however it ends, drawing goes to the screen again.
     */
    renderOffscreen(width: number, height: number, draw: () => void): Uint8ClampedArray<ArrayBuffer> {
      const side = this.largestOffscreen;
      if (!(width >= 1 && height >= 1 && width <= side && height <= side && width * height <= LARGEST_PICTURE))
        throw new RangeError(
          `A picture of ${width} × ${height} is too large: at most ${side} a side and ${LARGEST_PICTURE} pixels`,
        );
      const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
      const refused = (cause?: unknown) =>
        new Error(`The GPU cannot draw a picture of ${width} × ${height}`, { cause });
      /** A framebuffer bound, a buffer of each format at its attachment; one the GPU cannot draw into is refused. */
      const target = (
        part: GpuPart,
        samples: number,
        buffers: readonly (readonly [attachment: number, format: number])[],
      ) => {
        const framebuffer = part.framebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        for (const [attachment, format] of buffers) {
          const storage = part.renderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, storage);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, storage);
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw refused();
        return framebuffer;
      };
      let targets: { part: GpuPart; made: { resolved: WebGLFramebuffer; drawn: WebGLFramebuffer } } | null = null;
      try {
        targets = makePart(gl, (part) => ({
          resolved: target(part, 0, [[gl.COLOR_ATTACHMENT0, gl.RGBA8]]),
          drawn: target(part, samples, [
            [gl.COLOR_ATTACHMENT0, gl.RGBA8],
            [gl.DEPTH_STENCIL_ATTACHMENT, gl.DEPTH24_STENCIL8],
          ]),
        }));
        const { resolved, drawn } = targets.made;
        draw();
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawn);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolved);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, resolved);
        const rows = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rows);
        // What the GPU could not draw is told here, once for all of it.
        if (gl.getError() !== gl.NO_ERROR) throw refused();
        // The GPU's first row is the bottom one.
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++)
          pixels.set(rows.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
        // Drawn over nothing, a color is weighed by its share.
        for (let k = 0; k < pixels.length; k += 4) {
          const share = pixels[k + 3]! / 255;
          if (share > 0 && share < 1) for (let c = k; c < k + 3; c++) pixels[c] = pixels[c]! / share;
        }
        return pixels;
      } catch (error) {
        throw error instanceof GpuRefusal ? refused(error) : error;
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        targets?.part.end();
      }
    },
    drawLines(m: GpuMesh | null, view: ViewParameters, width: number, onGround: boolean) {
      if (!m || !m.count) return;
      gl.useProgram(line.program);
      setDepthUniforms(line, view, onGround);
      gl.uniform2f(line.uniforms.get('uViewport')!, view.width / 2, view.height / 2);
      gl.uniform1f(line.uniforms.get('uWidth')!, (width * view.pixelRatio) / 2);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    },
    /**
     * Boards, lit as their lying planes by the frame's light; `eye` decides which side shows (in a parallel view, a point
     * far back along the view).
     */
    drawBoards(m: GpuBoards, view: ViewParameters, eye: readonly number[], lying: boolean, tint: number) {
      if (!m.count) return;
      gl.useProgram(board.program);
      setDepthUniforms(board, view, lying);
      setLight(board, true);
      gl.uniform3f(board.uniforms.get('uEye')!, eye[0]!, eye[1]!, eye[2]!);
      gl.uniform1f(board.uniforms.get('uTint')!, tint);
      bindAtlas(board, m.atlas);
      drawChunks(m, view);
    },
    /** Shadows halve the ground beneath them once: only where the ground's stencil is 1, which they then raise. */
    drawShadows(m: GpuBoards, view: ViewParameters, eye: readonly number[]) {
      if (!m.count) return;
      gl.useProgram(shadow.program);
      setDepthUniforms(shadow, view, true);
      gl.uniform3f(shadow.uniforms.get('uEye')!, eye[0]!, eye[1]!, eye[2]!);
      bindAtlas(shadow, m.atlas);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      gl.depthMask(false);
      drawChunks(m, view);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    },
  };
}
