import * as THREE from '../../lib/three/three.module.min.js';
export const INK = {
  paper: '#fcfbf8', desk: '#e8e3d7', ink: '#1a1a2e', body: '#4a4a5a', plan: '#1e5ba8', deep: '#16477f', tint: '#cbd9ea', small: '#686a78', goal: '#f4d758',
  goalSide: '#dcb93c', side: '#eeeae0',
};
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export const COLOR = Object.fromEntries(Object.entries(INK).map(([k, v]) => [k, rgb(v)]));
export const ORDER = { floor: -20, print: -19, contact: -18, path: -17, feet: -16 };
const VERT =  `#include <common>
#include <shadowmap_pars_vertex>
attribute vec3 ink;
#ifdef GROW
attribute vec3 grow;
uniform float uWhole;
#endif
#ifdef PATH
attribute vec3 along;
varying vec3 vAlong;
#endif
varying vec3 vInk, vWorld, vSide;
varying float vUp;
void main() {
  vec3 p = position;
  #ifdef GROW
  p.xy = grow.xy + (p.xy - grow.xy) * (1.0 + grow.z * uWhole);
  #endif
  vec4 worldPosition = modelMatrix * vec4(p, 1.0);
  vec3 n = normal.z > 0.5 ? vec3(0.0, 0.0, 1.0) : normalize(vec3((modelMatrix * vec4(normal.xy, 0.0, 0.0)).xy, 1e-5));
  vec3 transformedNormal = normalize((viewMatrix * vec4(n, 0.0)).xyz);
  vInk = ink; vWorld = worldPosition.xyz; vSide = n; vUp = normal.z;
  #ifdef PATH
  vAlong = along;
  #endif
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #include <shadowmap_vertex>
}`;
const FRAG_HEAD =  `#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
uniform vec3 uShade;
uniform vec3 uSun;
varying vec3 vInk, vWorld, vSide;
varying float vUp;
float lit() {
  #if NUM_DIR_LIGHT_SHADOWS > 0
  if (!receiveShadow) return 1.0;
  vec3 q = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; q.z += directionalLightShadows[0].shadowBias;
  vec2 size = directionalLightShadows[0].shadowMapSize, e = min(q.xy, 1.0 - q.xy); float rim = min(e.x, e.y);
  if (rim <= 0.0 || q.z > 1.0) return 1.0;
  vec2 t = q.xy * size - 0.5, i = floor(t), f = t - i; float sum = 0.0, all = 0.0;
  for (int y = -2; y <= 3; y++) for (int x = -2; x <= 3; x++) {
    vec2 o = vec2(float(x), float(y)), w = max(3.0 - abs(o - f), 0.0); float k = w.x * w.y;
    sum += k * texture2DCompare(directionalShadowMap[0], (i + o + 0.5) / size, q.z); all += k;
  }
  return mix(1.0, sum / all, smoothstep(0.0, 0.03, rim));
  #else
  return 1.0;
  #endif
}
vec3 shaded(vec3 c, float light) { return c * mix(uShade, vec3(1.0), light); }
`;
const FLOOR =  `uniform vec4 uSheet;
uniform vec3 uPaper, uDesk;
uniform sampler2D uGrain;
float sheet(vec2 p, vec2 off) { vec2 c = 0.5 * (uSheet.xy + uSheet.zw), h = 0.5 * (uSheet.zw - uSheet.xy), q = abs(p - c - off) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
void main() {
  vec2 p = vWorld.xy;
  float d = sheet(p, vec2(0.0)), w = max(fwidth(d), 1e-4), on = clamp(0.5 - d / w, 0.0, 1.0);
  float fibre = texture2D(uGrain, p * 1.1).r + texture2D(uGrain, p.yx * 0.83).r - 1.0;
  vec3 paper = uPaper * (1.0 + 0.011 * fibre) * (1.0 - 0.012 * smoothstep(-0.9, 0.0, d));
  float drop = 0.17 * exp(-max(sheet(p, vec2(0.015, 0.02)), 0.0) * 20.0) + 0.13 * exp(-max(sheet(p, vec2(0.06, 0.10)), 0.0) * 3.4);
  vec3 desk = uDesk * (1.0 + 0.010 * fibre) * (1.0 - drop * vec3(0.92, 0.96, 1.0));
  gl_FragColor = vec4(shaded(mix(desk, paper, on), lit()), 1.0);
}`;
const PRINT =  `uniform float uAlpha;
uniform float uTrim, uFold;
#ifdef PATH
varying vec3 vAlong;
#endif
void main() {
  float light = lit(), a = uAlpha * (1.0 - uFold);
  vec3 c = vInk;
  if (vUp < 0.5) {
    float k = dot(vSide.xy / (length(vSide.xy) + 1e-3), uSun.xy);
    light = min(light, smoothstep(-0.25, 0.45, k));
    c *= mix(0.90, 1.0, smoothstep(0.0, 0.30, vWorld.z)) * (0.965 + 0.035 * k);
  }
  #ifdef PATH
  a *= smoothstep(uTrim, uTrim + 0.012, vAlong.x) * smoothstep(0.05, 0.40, vAlong.y);
  float t = abs(fract(vAlong.x / 0.26) - 0.5) * 0.26, w = fwidth(vAlong.x) * 0.7;
  a *= mix(1.0, 1.0 - smoothstep(0.078 - w, 0.078 + w, t), vAlong.z);
  if (a < 0.004) discard;
  #endif
  gl_FragColor = vec4(shaded(c, light), a);
}`;
export class Printer {
  constructor(layout, sun) {
    this.sheet = new THREE.Vector4(...layout.paper);
    this.shared = { uShade: { value: new THREE.Vector3(0.835, 0.815, 0.800) }, uSun: { value: new THREE.Vector3(...sun) } };
    this.grain = grainTexture(); this.fold = { value: 0 };
    this.floor = this.material(FLOOR, { uSheet: { value: this.sheet }, uPaper: { value: new THREE.Vector3(...COLOR.paper) }, uDesk: { value: new THREE.Vector3(...COLOR.desk) }, uGrain: { value: this.grain } }, { depthWrite: false, depthTest: false });
    this.flat = this.material(PRINT, {}, { depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    this.type = this.material(PRINT, { uWhole: { value: 0 } }, { depthWrite: false, depthTest: false, side: THREE.DoubleSide, defines: { GROW: 1 } });
    this.standing = this.material(PRINT, {}, {}); this.slab = this.material(PRINT, {}, { transparent: true });
    this.see = this.material(PRINT, {}, { transparent: true, side: THREE.DoubleSide });
    const lay = { depthWrite: false, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide };
    this.path = this.material(PRINT, {}, { ...lay, defines: { PATH: 1 } });
    this.mark = this.material(PRINT, {}, lay);
  }
  material(fragment, uniforms, o) {
    return new THREE.ShaderMaterial({ lights: true, vertexShader: VERT, fragmentShader: FRAG_HEAD + fragment, toneMapped: false, ...o,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...this.shared, uAlpha: { value: 1 }, uTrim: { value: 0 }, uFold: { value: 0 }, ...uniforms } });
  }
  own(material) { const m = material.clone(); m.uniforms.uSun = this.shared.uSun; m.uniforms.uShade = this.shared.uShade; return m; }
  passing(material) { const m = this.own(material); m.uniforms.uFold = this.fold; return m; }
  dispose() { for (const m of [this.floor, this.flat, this.type, this.standing, this.slab, this.see, this.path, this.mark]) m.dispose(); this.grain.dispose(); }
}
function grainTexture(n = 256) {
  const px = new Uint8Array(n * n * 4); let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, layer = (k) => { const g = Float32Array.from({ length: k * k }, rnd); return (x, y) => { const u = x / n * k, v = y / n * k, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), at = (p, q) => g[(q % k) * k + (p % k)]; return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; }; };
  const a = layer(128), b = layer(24);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 255 * (0.55 * a(x, y) + 0.45 * b(x, y)), i = 4 * (y * n + x); px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
  const t = new THREE.DataTexture(px, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export const GROW = 0.4;
const NONE = [0, 0, 0];
class Builder {
  constructor() { this.pos = []; this.nor = []; this.ink = []; this.idx = []; this.grow = []; this.pivot = null; }
  vert(x, y, z, nx, ny, nz, c) { this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.ink.push(c[0], c[1], c[2]); this.grow.push(...(this.pivot ?? NONE)); return this.pos.length / 3 - 1; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  rect(x0, y0, x1, y1, z, c) { const v = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => this.vert(p[0], p[1], z, 0, 0, 1, c)); this.quad(...v); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('ink', new THREE.Float32BufferAttribute(this.ink, 3));
    if (this.grow.some((v) => v)) g.setAttribute('grow', new THREE.Float32BufferAttribute(this.grow, 3));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}
export function printGeometry(layout, glyphs) {
  const b = new Builder();
  for (const p of layout.print) {
    const c = COLOR[p.color]; b.pivot = p.grow ? [...p.grow, GROW] : null;
    if (p.kind === 'shape') { for (const k of p.contours) stroke(b, k, p.half, c); continue; }
    if (p.kind === 'bar') { b.rect(p.x0, p.y0, p.x1, p.y1, 0, c); continue; }
    if (p.kind === 'ring') { stroke(b, Array.from({ length: 72 }, (_, i) => [p.x + p.r * Math.cos(i * Math.PI / 36), p.y + p.r * Math.sin(i * Math.PI / 36)]), p.half, c); continue; }
    const tol = Math.min(0.004, 0.0009 / p.em), line = glyphs.line(p.font, p.text, p.tracking, p.space), y0 = p.y - line.x0 * p.em;
    for (const { char, x } of line.glyphs) {
      const put = (q) => [p.x - q[1] * p.em, y0 + (x + q[0]) * p.em];
      if (p.outline) { for (const k of glyphs.contours(p.font, char, tol)) stroke(b, k.map(put), p.outline, c); continue; }
      const { points, faces } = glyphs.faces(p.font, char, tol), base = b.pos.length / 3;
      for (const q of points) { const [X, Y] = put(q); b.vert(X, Y, 0, 0, 0, 1, c); }
      for (const f of faces) b.tri(base + f[0], base + f[1], base + f[2]);
    }
  }
  return b.geometry();
}
function stroke(b, pts, half, c) {
  const n = pts.length, base = b.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], q = pts[i], r = pts[(i + 1) % n], a = unit(q[0] - p[0], q[1] - p[1]), d = unit(r[0] - q[0], r[1] - q[1]), m = unit(a[1] + d[1], -a[0] - d[0]), k = half / Math.max(0.35, m[0] * a[1] - m[1] * a[0]);
    b.vert(q[0] + m[0] * k, q[1] + m[1] * k, 0, 0, 0, 1, c); b.vert(q[0] - m[0] * k, q[1] - m[1] * k, 0, 0, 0, 1, c);
  }
  for (let i = 0; i < n; i++) { const u = base + 2 * i, v = base + 2 * ((i + 1) % n); b.quad(u, v, v + 1, u + 1); }
}
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
export function footprint(s, glyphs) {
  const [hx, hy] = s.box.half_xy;
  if (s.kind !== 'type') { const c = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]; c.hole = false; return { contours: [c], points: c, faces: [[0, 1, 2], [0, 2, 3]] }; }
  const l = glyphs.line('block', s.char), w = l.x1 - l.x0, h = l.y1 - l.y0, k = Math.min(2 * hx / h, 2 * hy / w), letter = /[A-Za-z0-9@]/.test(s.char);
  const sx = letter ? k : 2 * hx / h, sy = letter ? k : 2 * hy / w, put = (p) => [-(p[1] - (l.y0 + l.y1) / 2) * sx, (p[0] - (l.x0 + l.x1) / 2) * sy];
  const { points, faces } = glyphs.faces('block', s.char, 0.0012);
  return { contours: glyphs.contours('block', s.char, 0.0012).map((c) => Object.assign(c.map(put), { hole: c.hole })), points: points.map(put), faces };
}
export function standingGeometry(s, glyphs, shape = footprint(s, glyphs)) {
  const b = new Builder(), top = COLOR[s.color ?? 'ink'], side = COLOR.side;
  for (const p of shape.points) b.vert(p[0], p[1], 1, 0, 0, 1, top);
  for (const f of shape.faces) b.tri(...f);
  if (s.box.z_bottom > 0) { const base = b.pos.length / 3; for (const p of shape.points) b.vert(p[0], p[1], 0, 0, 0, -1, side); for (const f of shape.faces) b.tri(base + f[0], base + f[2], base + f[1]); }
  for (const c of shape.contours) {
    const n = c.length, normals = c.map((p, i) => { const q = c[(i + 1) % n]; return unit(q[1] - p[1], p[0] - q[0]); });
    for (let i = 0; i < n; i++) {
      const p = c[i], q = c[(i + 1) % n], f = normals[i], round = (g) => (f[0] * g[0] + f[1] * g[1] > 0.86 ? unit(f[0] + g[0], f[1] + g[1]) : f), a = round(normals[(i + n - 1) % n]), d = round(normals[(i + 1) % n]);
      b.quad(b.vert(p[0], p[1], 0, a[0], a[1], 0, side), b.vert(q[0], q[1], 0, d[0], d[1], 0, side), b.vert(q[0], q[1], 1, d[0], d[1], 0, side), b.vert(p[0], p[1], 1, a[0], a[1], 0, side));
    }
  }
  return b.geometry();
}
export function edgeGeometry(hx, hy, h, t = 0.009) {
  const b = new Builder(), beam = (x0, y0, z0, x1, y1, z1) => { const v = [], c = COLOR.ink; for (const [i, j] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) for (const z of [z0 - t, z1 + t]) v.push([i, j, z]);
    const at = (k) => b.vert(...v[k], 0, 0, 1, c), face = (p, q, r, s) => b.quad(at(p), at(q), at(r), at(s)); face(1, 3, 5, 7); face(0, 6, 4, 2); for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; face(2 * k, 2 * n, 2 * n + 1, 2 * k + 1); } };
  for (const k of [-1, 1]) { beam(k * hx - t, -hy - t, h, k * hx + t, hy + t, h); beam(-hx - t, k * hy - t, h, hx + t, k * hy + t, h); }
  return b.geometry();
}
const CELL = 128, GRID = 8, MARGIN = 0.34;
export class Contacts {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = CELL * GRID;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.NoColorSpace; this.texture.flipY = false;
    this.material = new THREE.ShaderMaterial({ depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, side: THREE.DoubleSide, toneMapped: false, uniforms: { uMap: { value: this.texture } },
      vertexShader: 'attribute float strength; varying vec2 vUv; varying float vS; void main() { vUv = uv; vS = strength; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying float vS; void main() { float a = texture2D(uMap, vUv).r * vS; gl_FragColor = vec4(mix(vec3(1.0), vec3(0.55, 0.53, 0.54), a), 1.0); }' });
    const N = GRID * GRID, g = this.geometry = new THREE.BufferGeometry(), idx = [];
    for (let i = 0; i < N; i++) idx.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 8), 2)); g.setAttribute('strength', new THREE.BufferAttribute(new Float32Array(N * 4), 1));
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = ORDER.contact;
    this.clear();
  }
  clear() { this.count = 0; this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.fillStyle = '#000'; this.ctx.fillRect(0, 0, CELL * GRID, CELL * GRID); this.geometry.attributes.strength.array.fill(0); this.geometry.setDrawRange(0, 0); }
  add(contours, hx, hy, wide = 0.16) {
    const i = this.count++, ox = (i % GRID) * CELL, oy = Math.floor(i / GRID) * CELL, W = hx + MARGIN, H = hy + MARGIN, sx = CELL / (2 * W), sy = CELL / (2 * H), c = this.ctx, far = 4 * CELL * GRID;
    if (i >= GRID * GRID) throw new Error('too many structures');
    c.save(); c.beginPath(); c.rect(ox, oy, CELL, CELL); c.clip();
    for (const [blur, alpha] of [[wide, 0.62], [0.035, 0.5]]) {
      c.shadowColor = `rgba(255,255,255,${alpha})`; c.shadowBlur = 2 * blur * Math.sqrt(sx * sy); c.shadowOffsetX = far; c.fillStyle = '#fff'; c.beginPath();
      for (const k of contours) { k.forEach((p, n) => c[n ? 'lineTo' : 'moveTo'](ox + CELL / 2 + p[0] * sx - far, oy + CELL / 2 + p[1] * sy)); c.closePath(); }
      c.fill('nonzero');
    }
    c.restore(); this.texture.needsUpdate = true;
    const e = 1 / GRID, u = ox / (CELL * GRID), v = oy / (CELL * GRID), m = 0.5 / (CELL * GRID), a = this.geometry.attributes.uv;
    [[u + m, v + m], [u + e - m, v + m], [u + e - m, v + e - m], [u + m, v + e - m]].forEach((q, k) => a.setXY(4 * i + k, q[0], q[1])); a.needsUpdate = true;
    this.geometry.setDrawRange(0, 6 * this.count);
    return i;
  }
  place(i, x, y, yaw, hx, hy, strength) {
    const p = this.geometry.attributes.position, s = this.geometry.attributes.strength, c = Math.cos(yaw), d = Math.sin(yaw), W = hx + MARGIN, H = hy + MARGIN;
    for (let k = 0; k < 4; k++) { const a = k === 1 || k === 2 ? W : -W, b = k > 1 ? H : -H; p.setXYZ(4 * i + k, x + c * a - d * b, y + d * a + c * b, 0.002); s.setX(4 * i + k, strength); }
    p.needsUpdate = s.needsUpdate = true;
  }
  dispose() { this.geometry.dispose(); this.material.dispose(); this.texture.dispose(); }
}
const MODE = { walk: 0, duck: 1, squeeze: 2, sidestep: 2 };
export class PathLine {
  constructor(material, max = 1024) {
    this.max = max; const g = this.geometry = new THREE.BufferGeometry(), idx = new Uint32Array(6 * max);
    for (let i = 0; i < max; i++) idx.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 2, 4 * i + 1, 4 * i + 3], 6 * i);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    for (const [n, k] of [['position', 3], ['along', 3], ['ink', 3], ['normal', 3]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(4 * max * k), k));
    for (let i = 0; i < 4 * max; i++) { g.attributes.ink.setXYZ(i, ...COLOR.plan); g.attributes.normal.setXYZ(i, 0, 0, 1); }
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = ORDER.path; this.mesh.receiveShadow = true;
  }
  set(points, modes) {
    const n = points ? Math.min(points.length, this.max) : 0, P = this.geometry.attributes.position, A = this.geometry.attributes.along;
    if (n < 2) { this.geometry.setDrawRange(0, 0); return; }
    const X = this.x ??= new Float64Array(this.max), Y = this.y ??= new Float64Array(this.max);
    for (let i = 0; i < n; i++) { X[i] = points[i][0]; Y[i] = points[i][1]; }
    for (let k = 0; k < 10; k++) for (let i = 1, px = X[0], py = Y[0]; i < n - 1; i++) { const cx = X[i], cy = Y[i]; if (Math.hypot(X[i + 1] - px, Y[i + 1] - py) < 0.8) { X[i] = (px + 2 * cx + X[i + 1]) / 4; Y[i] = (py + 2 * cy + Y[i + 1]) / 4; } px = cx; py = cy; }
    let total = 0, L = 0, seg = 0;
    for (let i = 1; i < n; i++) total += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
    let ox = 0, oy = 0;
    for (let i = 1; i < n; i++) {
      const ax = X[i - 1], ay = Y[i - 1], bx = X[i], by = Y[i], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      const nx = -dy / l, ny = dx / l; if (!seg) { ox = nx; oy = ny; }
      let ex = nx, ey = ny;
      for (let j = i + 1; j < n; j++) { const u = X[j] - bx, v = Y[j] - by, m = Math.hypot(u, v); if (m < 1e-6) continue; const mx = nx - v / m, my = ny + u / m, k = Math.max(0.5, (mx * mx + my * my) / 2); ex = mx / k; ey = my / k; break; }
      const mode = MODE[modes?.[i]] ?? 0, h = mode === 2 ? 0.0095 : 0.0225, dash = mode === 1 ? 1 : 0, v = 4 * seg++;
      P.setXYZ(v, ax + ox * h, ay + oy * h, 0.003); P.setXYZ(v + 1, ax - ox * h, ay - oy * h, 0.003); P.setXYZ(v + 2, bx + ex * h, by + ey * h, 0.003); P.setXYZ(v + 3, bx - ex * h, by - ey * h, 0.003);
      A.setXYZ(v, total - L, L, dash); A.setXYZ(v + 1, total - L, L, dash); L += l; A.setXYZ(v + 2, total - L, L, dash); A.setXYZ(v + 3, total - L, L, dash);
      ox = ex; oy = ey;
    }
    P.needsUpdate = A.needsUpdate = true; this.geometry.setDrawRange(0, 6 * seg);
  }
  dispose() { this.geometry.dispose(); }
}
const ARC = 5, RING = 2 * (ARC + 1) + 2;
export class Hoops {
  constructor(material, max = 64) {
    this.max = max; const g = this.geometry = new THREE.BufferGeometry(), idx = [];
    for (let h = 0; h < max; h++) for (let i = 0; i < RING - 1; i++) for (let k = 0; k < 4; k++) { const o = 8 * (h * RING), a = o + 8 * i + 2 * k, b = a + 1, c = a + 8, d = b + 8; idx.push(a, c, b, b, c, d); }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    for (const n of ['position', 'normal', 'ink']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3 * 8 * RING * max), 3));
    for (let i = 0; i < 8 * RING * max; i++) g.attributes.ink.setXYZ(i, ...COLOR.plan);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
  }
  set(list) {
    const n = list ? Math.min(list.length, this.max) : 0, P = this.geometry.attributes.position, N = this.geometry.attributes.normal, t = 0.0068; let v = 0;
    for (let h = 0; h < n; h++) {
      const { x, y, yaw, halfWidth: w, top } = list[h], fx = Math.cos(yaw), fy = Math.sin(yaw), r = Math.min(0.13, 0.6 * w);
      for (let i = 0; i < RING; i++) {
        let s, z, ns, nz;
        if (i === 0 || i === RING - 1) { ns = i ? 1 : -1; nz = 0; s = ns * w; z = 0; }
        else { const right = i > ARC + 1, a = Math.PI * (right ? 0.5 - 0.5 * (i - ARC - 2) / ARC : 1 - 0.5 * (i - 1) / ARC); ns = Math.cos(a); nz = Math.sin(a); s = (right ? w - r : r - w) + r * ns; z = top - r + r * nz; }
        for (let k = 0; k < 4; k++) for (let e = 0; e < 2; e++) {
          const q = (k + e) % 4, o = q === 0 || q === 3 ? t : -t, f = q === 0 || q === 1 ? t : -t, m = k === 3 ? 1 : k === 1 ? -1 : 0, a = k === 0 ? 1 : k === 2 ? -1 : 0;
          const S = s + ns * o; P.setXYZ(v, x + fx * f - fy * S, y + fy * f + fx * S, z + nz * o); N.setXYZ(v, fx * a - fy * ns * m, fy * a + fx * ns * m, 0); v++;
        }
      }
    }
    P.needsUpdate = N.needsUpdate = true; this.geometry.setDrawRange(0, n * (RING - 1) * 24);
  }
  dispose() { this.geometry.dispose(); }
}
