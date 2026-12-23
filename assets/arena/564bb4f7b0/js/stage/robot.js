import * as THREE from '../../lib/three/three.module.min.js';
import { Skeleton as Kinematics } from '../motion/kin.js';
const SHELL = [0.80, 0.79, 0.775], DARK = [0.028, 0.029, 0.036];
const turn = (q, x, y, z) => { const [w, a, b, c] = q, u = b * z - c * y + w * x, v = c * x - a * z + w * y, t = a * y - b * x + w * z; return [x + 2 * (b * t - c * v), y + 2 * (c * u - a * t), z + 2 * (a * v - b * u)]; };
const VISOR = { at: [0.012, 0, 0.392], r: [0.052, 0.06, 0.078], long: 16, high: 10 };
function* visor() {
  const { at, r, long, high } = VISOR, p = (i, j) => { const a = 2 * Math.PI * i / long, b = Math.PI * j / high, u = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)], v = u.map((x, k) => x / r[k]), l = Math.hypot(...v); return [u.map((x, k) => at[k] + r[k] * x), v.map((x) => x / l)]; };
  for (let j = 0; j < high; j++) for (let i = 0; i < long; i++) { const a = p(i, j), b = p(i, j + 1), c = p(i + 1, j + 1), d = p(i + 1, j); if (j < high - 1) yield* [a, b, c]; if (j) yield* [a, c, d]; }
}
export function unpack({ meshes, packed }, blob) {
  const list = Object.values(meshes), sum = (k) => list.reduce((a, d) => a + d[k], 0), nv = sum('nv'), nf = sum('nf'), b = new Uint8Array(blob), out = new ArrayBuffer(Math.max(...list.map((d) => Math.max(d.v + 6 * d.nv, d.f + 6 * d.nf)))), EDGE = [[1, 0], [2, 1], [0, 2]]; let at = nf, i = 0;
  const table = (n) => { const lo = at, hi = at + n; let k = 0; at += 2 * n; return () => { const v = b[lo + k] | (b[hi + k] << 8); k++; return v; }; };
  const step = [table(nv), table(nv), table(nv)], corner = packed.map(table), p = [0, 0, 0];
  for (const d of list) {
    const v = new Int16Array(out, d.v, 3 * d.nv), f = new Uint16Array(out, d.f, 3 * d.nf); let n = 0; p.fill(0);
    for (let k = 0; k < d.nf; k++) {
      const e = b[i++], o = 3 * k; if (e) { f[o] = f[o - 3 + EDGE[e - 1][0]]; f[o + 1] = f[o - 3 + EDGE[e - 1][1]]; }
      for (let c = e ? 2 : 0; c < 3; c++) {
        const ago = corner[c](); if (ago) { f[o + c] = n - ago; continue; }
        for (let a = 0; a < 3; a++) { const z = step[a](); p[a] = (p[a] + ((z >>> 1) ^ -(z & 1))) & 65535; v[3 * n + a] = p[a] - 32768; }
        f[o + c] = n++;
      }
    }
  }
  return out;
}
export function robotGeometry(lite, blob, torso = -1) {
  const { geoms, meshes } = lite; if (lite.packed) blob = unpack(lite, blob);
  const glass = torso < 0 ? [] : [...visor()];
  let n = glass.length; for (const g of geoms) n += meshes[g.mesh].nf * 3;
  const pos = new Float32Array(3 * n), nor = new Int8Array(4 * n), col = new Uint8Array(4 * n), link = new Uint8Array(4 * n), weight = new Uint8Array(4 * n), out = [0, 0, 0]; let k = 0;
  for (const g of geoms) {
    const d = meshes[g.mesh], qv = new Int16Array(blob, d.v, 3 * d.nv), f = new Uint16Array(blob, d.f, 3 * d.nf), v = new Float32Array(3 * d.nv), key = new Map(), same = new Uint32Array(d.nv);
    for (let i = 0; i < d.nv; i++) {
      v.set(turn(g.quat, ...[0, 1, 2].map((a) => d.lo[a] + (qv[3 * i + a] + 32768) * d.scale[a])).map((x, a) => x + g.pos[a]), 3 * i);
      const id = `${qv[3 * i]},${qv[3 * i + 1]},${qv[3 * i + 2]}`; if (!key.has(id)) key.set(id, i); same[i] = key.get(id);
    }
    const face = new Float32Array(3 * d.nf), size = new Float32Array(d.nf), at = Array.from({ length: d.nv }, () => []);
    for (let i = 0; i < d.nf; i++) {
      const [a, b, c] = [3 * f[3 * i], 3 * f[3 * i + 1], 3 * f[3 * i + 2]], ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1; face[3 * i] = x / l; face[3 * i + 1] = y / l; face[3 * i + 2] = z / l; size[i] = l;
      for (let j = 0; j < 3; j++) at[same[f[3 * i + j]]].push(i);
    }
    const c = g.rgba[0] > 0.45 ? SHELL : DARK;
    for (let i = 0; i < d.nf; i++) for (let j = 0; j < 3; j++) {
      const p = f[3 * i + j]; out[0] = out[1] = out[2] = 0;
      for (const m of at[same[p]]) if (face[3 * m] * face[3 * i] + face[3 * m + 1] * face[3 * i + 1] + face[3 * m + 2] * face[3 * i + 2] > 0.79) { out[0] += face[3 * m] * size[m]; out[1] += face[3 * m + 1] * size[m]; out[2] += face[3 * m + 2] * size[m]; }
      const l = Math.hypot(...out) || 1;
      pos.set(v.subarray(3 * p, 3 * p + 3), 3 * k); for (let a = 0; a < 3; a++) { nor[4 * k + a] = Math.round(127 * out[a] / l); col[4 * k + a] = Math.round(255 * c[a]); }
      link[4 * k] = g.body; weight[4 * k] = 255; k++;
    }
  }
  for (const [at, normal] of glass) {
    pos.set(at, 3 * k); for (let a = 0; a < 3; a++) { nor[4 * k + a] = Math.round(127 * normal[a]); col[4 * k + a] = Math.round(255 * DARK[a]); }
    link[4 * k] = torso; weight[4 * k] = 255; k++;
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); G.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  G.setAttribute('skinIndex', new THREE.BufferAttribute(link, 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  return G;
}
export class Robot {
  constructor(bodies, geometry, materials) {
    this.kin = new Kinematics(bodies); this.q = new Float64Array(36); this.group = new THREE.Group(); this.group.visible = false;
    const n = bodies.length, skeleton = this.skeleton = new THREE.Skeleton(Array.from({ length: n }, () => new THREE.Bone()), Array.from({ length: n }, () => new THREE.Matrix4()));
    skeleton.computeBoneTexture(); skeleton.update = () => {};
    this.meshes = materials.map((m) => { const s = new THREE.SkinnedMesh(geometry, m); s.frustumCulled = false; s.bind(skeleton, new THREE.Matrix4()); this.group.add(s); return s; });
    this.feet = this.kin.feet;
  }
  pose(q) {
    let same = this.group.visible; for (let i = 0; i < 36; i++) if (this.q[i] !== q[i]) { same = false; this.q[i] = q[i]; }
    if (same) return false;
    const { P, Q, n } = this.kin.forward(this.q), M = this.skeleton.boneMatrices;
    for (let i = 0; i < n; i++) {
      const w = Q[4 * i], x = Q[4 * i + 1], y = Q[4 * i + 2], z = Q[4 * i + 3], o = 16 * i;
      M[o] = 1 - 2 * (y * y + z * z); M[o + 1] = 2 * (x * y + w * z); M[o + 2] = 2 * (x * z - w * y); M[o + 3] = 0;
      M[o + 4] = 2 * (x * y - w * z); M[o + 5] = 1 - 2 * (x * x + z * z); M[o + 6] = 2 * (y * z + w * x); M[o + 7] = 0;
      M[o + 8] = 2 * (x * z + w * y); M[o + 9] = 2 * (y * z - w * x); M[o + 10] = 1 - 2 * (x * x + y * y); M[o + 11] = 0;
      M[o + 12] = P[3 * i]; M[o + 13] = P[3 * i + 1]; M[o + 14] = P[3 * i + 2]; M[o + 15] = 1;
    }
    this.skeleton.boneTexture.needsUpdate = true; this.group.visible = true;
    return true;
  }
  dispose() { this.skeleton.dispose(); }
}
export function robotMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.34, 0.52, smoothstep(0.1, 0.5, diffuseColor.g));'); };
  return m;
}
export function ghostMaterials() {
  const vertexShader = `#include <common>
#include <skinning_pars_vertex>
varying vec3 vN, vV;
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 p = viewMatrix * modelMatrix * vec4(transformed, 1.0); vN = (viewMatrix * vec4(objectNormal, 0.0)).xyz; vV = -p.xyz; gl_Position = projectionMatrix * p;
}`;
  const tint = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false, vertexShader, uniforms: { uColor: { value: new THREE.Vector3() }, uAlpha: { value: 0.4 } },
    fragmentShader: 'uniform vec3 uColor; uniform float uAlpha; varying vec3 vN, vV; void main() { float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0); gl_FragColor = vec4(uColor * (1.0 - 0.10 * f), uAlpha * (0.78 + 0.55 * smoothstep(0.25, 0.85, f)) ); }' });
  const depth = new THREE.ShaderMaterial({ colorWrite: false, transparent: true, vertexShader, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }' });
  return [depth, tint];
}
export function studio(renderer) {
  const room = new THREE.Scene(), shell = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; void main() { vec3 n = normalize(d); float up = n.z;
      vec3 c = mix(vec3(0.42, 0.41, 0.42), vec3(0.95, 0.95, 0.98), smoothstep(-0.05, 0.95, up)); c = mix(c, vec3(0.62, 0.58, 0.52), smoothstep(0.05, -0.35, up));
      c += 3.2 * smoothstep(0.80, 0.93, dot(n, normalize(vec3(0.35, -0.80, 0.65)))); c += 1.6 * smoothstep(0.90, 0.97, dot(n, normalize(vec3(-0.75, 0.55, 0.45))));
      gl_FragColor = vec4(c, 1.0); }` }));
  room.add(shell);
  const p = new THREE.PMREMGenerator(renderer), target = p.fromScene(room, 0.02, 0.1, 50);
  p.dispose(); shell.geometry.dispose(); shell.material.dispose();
  return target;
}
