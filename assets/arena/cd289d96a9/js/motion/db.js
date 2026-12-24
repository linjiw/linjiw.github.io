import { Skeleton, wrap } from './kin.js';
export const NC = 35;
export const AHEAD = [8, 18, 25];
export const TAIL = 25;
async function bytes(base, name, gz) {
  const url = new URL(name, base);
  if (url.protocol === 'file:') {
    const fs = await import(  'node:fs');
    const b = fs.readFileSync(url);
    if (!gz) return new Uint8Array(b);
    const zlib = await import(  'node:zlib');
    return new Uint8Array(zlib.gunzipSync(b));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const raw = new Uint8Array(await r.arrayBuffer());
  if (!gz || raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
export async function loadMotion(baseUrl = './app/data/') {
  let base = String(baseUrl); if (!base.endsWith('/')) base += '/';
  const here = typeof document !== 'undefined' ? document.baseURI : typeof process !== 'undefined' && process.versions?.node ? new URL(`file://${process.cwd()}/`) : self.location.href;
  base = new URL(base, here);
  const meta = JSON.parse(new TextDecoder().decode(await bytes(base, 'motion.json', false)));
  return unpack(meta, await bytes(base, `${meta.file}`, true));
}
export function unpack(meta, raw) {
  const n = meta.frames, X = new Float32Array(n * NC), lo = 0, hi = n * NC;
  for (let c = 0; c < NC; c++) {
    const s = meta.scale[c];
    for (let k = 0; k + 1 < meta.clips.length; k++) {
      let v = 0, d = 0;
      for (let i = meta.clips[k], e = meta.clips[k + 1], first = i; i < e; i++) {
        const z = raw[lo + c * n + i] | (raw[hi + c * n + i] << 8), r = (z >>> 1) ^ -(z & 1);
        if (i === first) v = r; else { d = i === first + 1 ? r : d + r; v += d; }
        X[i * NC + c] = v * s;
      }
    }
  }
  return { meta, n, X, contact: raw.slice(2 * n * NC, 2 * n * NC + n), clips: meta.clips, points: meta.points, mirror: meta.mirror, fps: meta.fps };
}
export const ND = 27;
const W = { foot: 1.0, footv: 0.9, vel: 1.2, turn: 0.7, pos: [1.5, 1.7, 1.7], face: [0.9, 1.3, 1.5] };
export function features(db, bodies) {
  const n = db.n, X = db.X, sk = new Skeleton(bodies), F = new Float32Array(n * ND), top = new Float32Array(n * 3), half = new Float32Array(n * 2), style = new Float32Array(n).fill(1e6);
  const q = new Float64Array(36), feet = new Float64Array(n * 6), T = new Float32Array(n), H = new Float32Array(n), px = new Float64Array(n), py = new Float64Array(n), ya = new Float64Array(n);
  const name = (s) => bodies.findIndex((b) => b.name === s), o = [0, 0, 0];
  const tips = db.points.filter((p) => p[0] === name('torso_link') && p[3] > 0.36).map((p) => p);
  const sides = ['left_shoulder_roll_link', 'left_elbow_link', 'left_wrist_yaw_link', 'right_shoulder_roll_link', 'right_elbow_link', 'right_wrist_yaw_link', 'left_knee_link', 'right_knee_link'].map(name);
  const hands = [name('left_wrist_yaw_link'), name('right_wrist_yaw_link')], elbows = [name('left_elbow_link'), name('right_elbow_link')], torso = name('torso_link');
  const lat = new Float32Array(n * 2), rest = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * NC; q[0] = 0; q[1] = 0; q[2] = X[a + 3];
    const cp = Math.cos(X[a + 4] / 2), sp = Math.sin(X[a + 4] / 2), cr = Math.cos(X[a + 5] / 2), sr = Math.sin(X[a + 5] / 2);
    q[3] = cp * cr; q[4] = cp * sr; q[5] = sp * cr; q[6] = -sp * sr;
    for (let k = 0; k < 29; k++) q[7 + k] = X[a + 6 + k];
    sk.forward(q); const P = sk.P;
    for (let f = 0; f < 2; f++) for (let k = 0; k < 3; k++) feet[6 * i + 3 * f + k] = P[3 * sk.feet[f] + k];
    let t = 0; for (const p of tips) { sk.point(p[0], p[1], p[2], p[3], o); if (o[2] > t) t = o[2]; }
    for (const h of hands) t = Math.max(t, P[3 * h + 2] + 0.09); T[i] = t;
    let y = 0, x = 0; for (const s of sides) { y = Math.max(y, Math.abs(P[3 * s + 1])); x = Math.max(x, Math.abs(P[3 * s])); } lat[2 * i] = y + 0.06; lat[2 * i + 1] = Math.min(x + 0.05, 0.42);
    const Q = sk.Q, w = 4 * torso, up = 1 - 2 * (Q[w + 1] ** 2 + Q[w + 2] ** 2);
    let r = 4 * Math.max(0, 0.745 - X[a + 3]) ** 2 * 6 + 5 * Math.max(0, 0.985 - up);
    for (let f = 0; f < 2; f++) {
      r += 2.5 * Math.max(0, P[3 * hands[f] + 2] - P[2] - 0.12) ** 2 + 2.5 * Math.max(0, Math.abs(P[3 * hands[f] + 1]) - 0.3) ** 2 + 3 * Math.max(0, Math.abs(P[3 * elbows[f] + 1]) - 0.24) ** 2;
      r += 2.5 * Math.max(0, (f ? -1 : 1) * -P[3 * sk.feet[f] + 1]) ** 2 + 2 * Math.max(0, Math.abs(P[3 * sk.feet[f] + 1]) - 0.2) ** 2;
    }
    rest[i] = r;
  }
  for (let k = 0; k + 1 < db.clips.length; k++) {
    const s = db.clips[k], e = db.clips[k + 1];
    for (let i = s; i + 1 < e; i++) { const a = i * NC, c = Math.cos(ya[i]), d = Math.sin(ya[i]); px[i + 1] = px[i] + c * X[a] - d * X[a + 1]; py[i + 1] = py[i] + d * X[a] + c * X[a + 1]; ya[i + 1] = ya[i] + X[a + 2]; }
    for (let i = s; i < e - TAIL; i++) {
      const b = i * ND, c = Math.cos(ya[i]), d = Math.sin(ya[i]), i0 = Math.max(s, i - 1), i1 = i0 + 2, a = Math.max(s, i - 4), z = a + 8;
      const loc = (u, v, k) => { F[k] = c * u + d * v; F[k + 1] = -d * u + c * v; };
      for (let f = 0; f < 2; f++) {
        const g = 3 * f; F[b + g] = feet[6 * i + g] * 1; F[b + g + 1] = feet[6 * i + g + 1]; F[b + g + 2] = feet[6 * i + g + 2];
        const wx = (j) => px[j] + Math.cos(ya[j]) * feet[6 * j + g] - Math.sin(ya[j]) * feet[6 * j + g + 1], wy = (j) => py[j] + Math.sin(ya[j]) * feet[6 * j + g] + Math.cos(ya[j]) * feet[6 * j + g + 1];
        loc((wx(i1) - wx(i0)) * 12.5, (wy(i1) - wy(i0)) * 12.5, b + 6 + g); F[b + 8 + g] = (feet[6 * i1 + g + 2] - feet[6 * i0 + g + 2]) * 12.5;
      }
      loc((px[z] - px[a]) * 25 / 8, (py[z] - py[a]) * 25 / 8, b + 12); F[b + 14] = (ya[z] - ya[a]) * 25 / 8;
      for (let m = 0; m < 3; m++) { const j = i + AHEAD[m]; loc(px[j] - px[i], py[j] - py[i], b + 15 + 4 * m); const r = ya[j] - ya[i]; F[b + 17 + 4 * m] = Math.cos(r); F[b + 18 + 4 * m] = Math.sin(r); }
      const mx = (A, u, v) => { let r = 0; for (let j = i + u; j <= i + v; j += 2) r = Math.max(r, A[j]); return r; };
      const wid = (j) => { const u = Math.max(s, j - 5), v = Math.min(e - 1, j + 5), dx = px[v] - px[u], dy = py[v] - py[u], l = Math.hypot(dx, dy); if (l < 0.08) return lat[2 * j]; const g = Math.abs(Math.sin(Math.atan2(dy, dx) - ya[j])), h = Math.sqrt(1 - g * g); return h * lat[2 * j] + g * lat[2 * j + 1]; };
      top[3 * i] = mx(T, 0, 6); top[3 * i + 1] = mx(T, 7, 13); top[3 * i + 2] = mx(T, 14, 21);
      half[2 * i] = Math.max(wid(i), wid(i + 5)); half[2 * i + 1] = Math.max(wid(i + 9), wid(i + 14));
      let r = 0; for (let j = i; j < i + 20; j += 2) r += rest[j]; style[i] = r / 10;
    }
  }
  const con = db.contact; for (let k = 0; k + 1 < db.clips.length; k++) for (let i = db.clips[k], e = db.clips[k + 1]; i < e; i++) if (!con[i]) {
    let j = i; while (j < e && !con[j]) j++; const a = i > db.clips[k] ? con[i - 1] : con[j] || 3, b = j < e ? con[j] : a, low = (h) => (feet[6 * h + 2] <= feet[6 * h + 5] ? 1 : 2);
    for (let h = i; h < j; h++) { const c = h < (i + j) / 2 ? a : b; con[h] = c === 3 ? low(h) : c; } i = j;
  }
  const group = [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11], [12, 13], [14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26]];
  const wt = [W.foot, W.footv, W.vel, W.turn, W.pos[0], W.face[0], W.pos[1], W.face[1], W.pos[2], W.face[2]], mul = new Float64Array(ND);
  const ok = []; for (let k = 0; k + 1 < db.clips.length; k++) for (let i = db.clips[k]; i < db.clips[k + 1] - TAIL - 10; i++) ok.push(i);
  group.forEach((g, k) => {
    let v = 0; for (const c of g) { let m = 0, s = 0; for (const i of ok) m += F[i * ND + c]; m /= ok.length; for (const i of ok) s += (F[i * ND + c] - m) ** 2; v += s / ok.length; }
    const f = wt[k] / Math.sqrt(v / g.length) / Math.sqrt(g.length); for (const c of g) mul[c] = f;
  });
  for (const i of ok) for (let c = 0; c < ND; c++) F[i * ND + c] *= mul[c];
  return { F, top, half, style, mul, ok: Int32Array.from(ok), T };
}
export function mirrorQuery(q, o) {
  for (let f = 0; f < 2; f++) for (let k = 0; k < 3; k++) { const s = k === 1 ? -1 : 1; o[3 * f + k] = s * q[3 * (1 - f) + k]; o[6 + 3 * f + k] = s * q[6 + 3 * (1 - f) + k]; }
  o[12] = q[12]; o[13] = -q[13]; o[14] = -q[14];
  for (let m = 0; m < 3; m++) { const b = 15 + 4 * m; o[b] = q[b]; o[b + 1] = -q[b + 1]; o[b + 2] = q[b + 2]; o[b + 3] = -q[b + 3]; }
  return o;
}
export { wrap };
