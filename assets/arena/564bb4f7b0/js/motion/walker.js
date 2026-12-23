import { Skeleton, wrap, clamp, eulerQuat, footQuat } from './kin.js';
import { NC, ND, AHEAD, TAIL, features, mirrorQuery } from './db.js';
import { Router, LIMITS, boxDist } from './route.js';
import { solveLeg } from './legs.js';
const FPS = 25, LN2 = Math.LN2;
export const TUNE = {
  speed: 0.9, top: 1.0, gain: 1.06, accel: 1.0, search: 0.1, blend: 0.13,
  topW: 90, halfW: 14, styleW: 0.9, stay: 0.12,
  walkTop: 1.27, calm: 0.62, swing: 0.32, settle: 0.3, leave: 0.42,
  turn: 2.6, turnFix: 1.0, stretch: 0.18, twist: 0.9, ahead: 0.16, redo: 0.2, swingBack: 0.08, pivot: 0.35, wait: 0.15, kneel: 0.12, dip: 0.8, apart: 0.12, legSpeed: 22,
};
const TUCK = [0.3, -0.1, -0.25, -0.1, 0, 0, 0, 0.3, 0.1, 0.25, -0.1, 0, 0, 0];
const HAND = [[0.03, 0, 0, 0.03], [0.09, -0.01, 0.005, 0.038], [0.145, -0.01, 0.005, 0.034]];
const STAND = [-0.312, 0, 0, 0.669, -0.363, 0, -0.312, 0, 0, 0.669, -0.363, 0, 0, 0, 0, 0.2, 0.17, 0, 0.62, 0, 0, 0, 0.2, -0.17, 0, 0.62, 0, 0, 0];
function decay(x, v, i, half, dt) { const y = 2 * LN2 / half, j = v[i] + x[i] * y, e = Math.exp(-y * dt); x[i] = e * (x[i] + j * dt); v[i] = e * (v[i] - j * y * dt); }
const ease = (half, dt) => 1 - Math.exp(-LN2 * dt / half);
const headingOf = (A, i) => Math.atan2(2 * (A[i] * A[i + 3] - A[i + 1] * A[i + 2]), 1 - 2 * (A[i + 1] ** 2 + A[i + 3] ** 2));
const pitchOf = (A, i) => Math.atan2(2 * (A[i] * A[i + 2] - A[i + 3] * A[i + 1]), 1 - 2 * (A[i + 1] ** 2 + A[i + 2] ** 2));
const copyState = (s) => { const o = {}; for (const k in s) { const v = s[k]; o[k] = ArrayBuffer.isView(v) ? v.slice() : Array.isArray(v) ? v.map((e) => (e && typeof e === 'object' && !Array.isArray(e) ? { ...e } : e)) : v; } return o; };
export class Walker {
  constructor(db, bodies) {
    this.db = db; this.bodies = bodies; this.sk = new Skeleton(bodies); this.router = new Router();
    if (!db.features) db.features = features(db, bodies);
    this.f = db.features;
    this.msrc = db.mirror.src; this.msgn = db.mirror.sign;
    this.clipOf = new Int32Array(db.n); for (let k = 0; k + 1 < db.clips.length; k++) this.clipOf.fill(k, db.clips[k], db.clips[k + 1]);
    this.pts = db.points; this.W = new Float64Array(this.pts.length * 3); this.sole = this.sk.feet.map((f) => [...db.meta.sole, ...this.pts.filter((p) => p[0] === f && p[3] < -0.015).map((p) => p.slice(1))]); this.pb = Int32Array.from(this.pts, (p) => p[0]);
    this.C = new Float64Array(NC); this.B = new Float64Array(NC); this.V = new Float64Array(NC); this.ref = new Float64Array(36);
    this.qf = new Float64Array(ND); this.qm = new Float64Array(ND); this.need = new Float64Array(5); this.tg = new Float64Array(7); this.A = new Float64Array(14);
    this.stand = new Float64Array(NC); this.stand[3] = 0.79; for (let k = 0; k < 29; k++) this.stand[6 + k] = STAND[k];
    const q = this.ref; q.fill(0); q[2] = 0; q[3] = 1; for (let k = 0; k < 29; k++) q[7 + k] = STAND[k];
    this.sk.forward(q); this.ankle = 0.0355;
    this.place = this.sk.feet.map((f) => [this.sk.P[3 * f], this.sk.P[3 * f + 1]]); this.stand[3] = this.ankle - Math.min(...this.sk.feet.map((f) => this.sk.P[3 * f + 2]));
    const hip = this.sk.legs[0][0]; q[10] = 0.16; this.sk.forward(q); const a = 3 * this.sk.feet[0], b = 3 * hip; this.reach = Math.hypot(this.sk.P[a] - this.sk.P[b], this.sk.P[a + 1] - this.sk.P[b + 1], this.sk.P[a + 2] - this.sk.P[b + 2]);
    const id = (n) => bodies.findIndex((b) => b.name === n); this.hips = [[0, 0, 0.02, -0.09, 0, -0.02, -0.09, 0.066]];
    for (const m of ['left', 'right']) this.hips.push([id(`${m}_hip_roll_link`), 0.027, 0, 0.0, 0.027, 0, -0.1, 0.055], [id(`${m}_hip_yaw_link`), 0, 0, -0.02, -0.07, 0, -0.18, 0.052]);
    this.arm = ['left', 'right'].map((m) => { const link = ['shoulder_pitch', 'shoulder_roll', 'elbow'].map((n) => id(`${m}_${n}_link`)); return { first: link[0], link, adr: link.map((l) => bodies[l].joint.adr) }; });
    this.tmp = [0, 0, 0]; this.searches = 0; this.plans = 0; this.reset({ x: 0, y: 0, yaw: 0 });
  }
  reset({ x = 0, y = 0, yaw = 0 } = {}) {
    this.s = {
      t: 0, x, y, yaw, vx: 0, vy: 0, vw: 0, mode: 'stand', frame: 0, mir: 0, rate: 1, next: 0, urgent: false,
      O: new Float64Array(NC), OV: new Float64Array(NC), prev: this.stand.slice(), prevV: new Float64Array(NC),
      off: new Float64Array(8), offV: new Float64Array(8), slow: 1, sag: 0, far: [0, 0], side: [0, 0], miss: 0, lock: new Float64Array(6), held: [0, 0], rise: [0, 0], press: [1, 1], redo: [0, 0],
      guard: new Float64Array(6), seen: [], pace: 0, pdx: 0, pdy: 0, quiet: 1, fresh: true,
      feet: [this.footAt(x, y, yaw, 0), this.footAt(x, y, yaw, 1)], step: [{ on: 0 }], stance: new Float64Array([x, y, yaw]),
      cx: 0, cy: 0, cw: 0, ux: 0, uy: 0, uw: 0, lift: 0, liftV: 0, drop: 0, tuck: 0, calm: 0, px: 0, py: 0, limit: 9, idle: 0, fx: 0, face: null, squat: 0, hold: 1, lx: x, ly: y,
      target: null, speed: TUNE.speed, goal: new Float64Array([x, y]), reachable: true, path: [[x, y]], len: new Float64Array(1), cap: new Float64Array([1]), hi: new Float64Array([9]), wide: new Float64Array([1]),
      dirty: false, planned: -1, asked: new Float64Array([x, y]), at: 0, out: new Float64Array(36), top: 1.32,
    };
    this.pose(this.s, 1e-3); this.s.prevV.fill(0); if (this.router.bars.length) for (let i = 0; i < 30; i++) this.pose(this.s, 1 / 30); return this;
  }
  footAt(x, y, yaw, i) { const [u, v] = this.place[i], c = Math.cos(yaw), d = Math.sin(yaw); return { x: x + c * u - d * v, y: y + d * u + c * v, yaw, z: 0, p: 0, r: 0 }; }
  setWorld(world) {
    const old = this.router.bars, now = this.s.t; this.router.setWorld(world);
    for (const g of this.router.bars) {
      let o = null, d = 0.15; for (const b of old) { const e = Math.hypot(b.x - g.x, b.y - g.y) + Math.abs(b.hx - g.hx) + Math.abs(b.hy - g.hy); if (e < d) { d = e; o = b; } }
      const dt = o ? now - o.at : 0; g.at = now; g.fall = !o || dt > 0.3 ? 0 : dt > 0 ? o.fall + ease(0.03, dt) * (clamp((o.z0 - g.z0) / dt, 0, 2.5) - o.fall) : o.fall;
    }
    this.s.dirty = true; return this;
  }
  setTarget(t, opts = {}) {
    const s = this.s; s.speed = clamp(opts.speed || TUNE.speed, 0.4, TUNE.top); s.face = Number.isFinite(opts.yaw) ? opts.yaw : null;
    if (!t) {
      if (s.target === null) return this;
      s.target = null; s.seen = []; s.pace = 0; const v = Math.hypot(s.vx, s.vy), d = s.mode === 'stand' ? 0 : Math.min(0.45, 0.4 * v);
      const x = s.mode === 'stand' ? s.stance[0] : s.x + (v > 0.05 ? s.vx / v * d : 0), y = s.mode === 'stand' ? s.stance[1] : s.y + (v > 0.05 ? s.vy / v * d : 0);
      s.asked[0] = x; s.asked[1] = y; s.dirty = true; return this;
    }
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) return this;
    const jump = !s.target || Math.hypot(t.x - s.asked[0], t.y - s.asked[1]);
    s.target = { x: t.x, y: t.y }; this.watch(s, t.x, t.y);
    if (s.mode === 'stand' && s.pace === 0 && jump < 0.05 && Math.hypot(s.stance[0] - s.goal[0], s.stance[1] - s.goal[1]) < 0.01 && !s.step[0].on) return this;
    if (jump === true || jump > 0.015) { s.asked[0] = t.x; s.asked[1] = t.y; s.dirty = true; if (jump === true || jump > 0.8) s.urgent = true; }
    return this;
  }
  push(dx, dy) { const s = this.s; s.px = clamp(s.px + dx, -0.6, 0.6); s.py = clamp(s.py + dy, -0.6, 0.6); return this; }
  watch(s, x, y) {
    const S = s.seen, l = S[S.length - 1]; if (l && Math.hypot(x - l[1], y - l[2]) < 1e-3) return;
    if (l && Math.hypot(x - l[1], y - l[2]) > 0.8) S.length = 0;
    S.push([s.t, x, y]); while (S.length > 3 && s.t - S[0][0] > 0.5 && s.t - S[S.length - 3][0] < 0.5) S.shift(); if (S.length > 90) S.shift();
  }
  track(s, dt) {
    const S = s.seen, n = S.length, a = S[0], b = S[n - 1]; let vx = 0, vy = 0;
    if (n > 2 && b[0] - a[0] > 0.08 && b[0] - a[0] < 2.2 && s.t - b[0] < Math.max(0.12, 1.7 * (b[0] - a[0]) / (n - 1))) { vx = (b[1] - a[1]) / (b[0] - a[0]); vy = (b[2] - a[2]) / (b[0] - a[0]); }
    const v = Math.hypot(vx, vy); let dx = s.goal[0] - s.x, dy = s.goal[1] - s.y; const l = Math.hypot(dx, dy) || 1; let g = 0;
    if (v > 0.1 && s.reachable) g = Math.min(v, 1.2) * clamp((vx * dx + vy * dy) / (v * l) * 1.4, 0, 1);
    s.pace += ease(g > s.pace ? 0.1 : 0.07, dt) * (g - s.pace); if (s.pace < 0.02 && g === 0) s.pace = 0; if (v > 0) { s.pdx = vx / v; s.pdy = vy / v; }
  }
  get state() {
    const s = this.s, near = Math.hypot(s.x - s.goal[0], s.y - s.goal[1]);
    const mode = s.limit < 1.3 && s.top < 1.27 ? 'duck' : s.quiet > 0.35 ? 'stand' : s.tuck > 0.5 ? 'sidestep' : 'walk';
    const from = Math.min(s.path.length - 1, this.index(s) + 1), modes = []; for (let i = from; i < s.path.length; i++) modes.push(s.hi[i] < 1.3 ? 'duck' : s.wide[i] < 0.36 ? 'sidestep' : 'walk');
    return { x: s.x, y: s.y, yaw: wrap(s.yaw), speed: Math.hypot(s.vx, s.vy), mode, top: s.top, path: [[s.x, s.y], ...s.path.slice(from)], modes: [modes[0], ...modes], target: s.target && { ...s.target }, reachable: s.reachable, arrived: s.mode === 'stand' && near < 0.12 && !s.step[0].on && s.pace === 0 };
  }
  forecast(seconds) {
    const keep = this.s, W = this.W; this.s = copyState(keep); this.W = W.slice(); let left = clamp(seconds, 0, 3);
    while (left > 1e-6) { const d = Math.min(left, 1 / 30); this.advance(d); left -= d; }
    const out = this.s.out.slice(); this.s = keep; this.W = W; return out;
  }
  step(dt) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    const n = Math.max(1, Math.ceil(dt / 0.034)); for (let i = 0; i < n; i++) if (dt > 0) this.advance(dt / n);
    return this.s.out;
  }
  replan(s) {
    this.plans++; const r = this.router.plan(s.x, s.y, s.asked[0], s.asked[1]), P = r.points, n = P.length;
    s.path = P; s.goal[0] = r.goal[0]; s.goal[1] = r.goal[1]; s.reachable = r.reachable; s.dirty = false; s.planned = s.t; s.at = 0;
    const L = s.len = new Float64Array(n), cap = s.cap = new Float64Array(n), hi = s.hi = new Float64Array(n), wide = s.wide = new Float64Array(n);
    for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    for (let i = 0; i < n; i++) {
      hi[i] = this.router.ceiling(P[i][0], P[i][1], 0.2); wide[i] = this.router.clearance(P[i][0], P[i][1]);
      let v = 9; if (hi[i] < 1.3) v = 1.0; if (hi[i] < 1.16) v = 0.85; if (wide[i] < 0.38) v = Math.min(v, 0.85); if (wide[i] < 0.3) v = Math.min(v, 0.7);
      if (i > 0 && i < n - 1) { const a = P[Math.max(0, i - 3)], b = P[Math.min(n - 1, i + 3)], t = Math.abs(wrap(Math.atan2(b[1] - P[i][1], b[0] - P[i][0]) - Math.atan2(P[i][1] - a[1], P[i][0] - a[0]))); v = Math.min(v, 1.6 - 0.9 * Math.min(1, t)); }
      cap[i] = v;
    }
    for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] ** 2 + 2 * TUNE.accel * (L[i + 1] - L[i])));
  }
  index(s) { let i = 0; while (i < s.len.length - 1 && s.len[i + 1] <= s.at) i++; return i; }
  project(s) {
    const P = s.path, L = s.len; let bd = 1e9, ba = s.at, off = 0;
    for (let i = 0; i + 1 < P.length; i++) {
      if (L[i + 1] < s.at - 0.3 || L[i] > s.at + 1.2) continue;
      const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l2 = dx * dx + dy * dy || 1e-9, u = clamp(((s.x - P[i][0]) * dx + (s.y - P[i][1]) * dy) / l2, 0, 1);
      const ex = s.x - P[i][0] - u * dx, ey = s.y - P[i][1] - u * dy, d = Math.hypot(ex, ey);
      if (d < bd - 1e-9) { bd = d; ba = L[i] + u * (L[i + 1] - L[i]); off = (dx * ey - dy * ex) / Math.sqrt(l2); }
    }
    s.at = ba; this.side = off; this.gap = bd; return bd;
  }
  onPath(s, d, o) {
    const P = s.path, L = s.len, n = P.length; let i = Math.min(this.pi || 0, n - 1); if (L[i] > d) i = 0; while (i < n - 2 && L[i + 1] < d) i++; this.pi = i;
    if (n < 2) { o[0] = P[0][0]; o[1] = P[0][1]; return; }
    const u = clamp((d - L[i]) / (L[i + 1] - L[i] || 1e-9), 0, 1); o[0] = P[i][0] + u * (P[i + 1][0] - P[i][0]); o[1] = P[i][1] + u * (P[i + 1][1] - P[i][1]); o[2] = s.cap[i] + u * (s.cap[i + 1] - s.cap[i]);
  }
  aim(s) {
    const w = this.want || (this.want = new Float64Array(9)), o = [0, 0, 0], end = s.len[s.len.length - 1]; this.project(s);
    const follow = clamp((s.pace - 0.1) / 0.2, 0, 1); let ext = 0; if (follow > 0) { ext = 0.35 + 0.5 * s.pace; const gx = s.goal[0] + ext * s.pdx, gy = s.goal[1] + ext * s.pdy; if (this.router.clearance(gx, gy) < 0.4) ext = 0; }
    const total = end + ext, along = (d) => { if (d <= end || !ext) this.onPath(s, d, o); else { o[0] = s.goal[0] + (d - end) * s.pdx; o[1] = s.goal[1] + (d - end) * s.pdy; o[2] = s.cap[s.cap.length - 1]; } };
    let x = s.x, y = s.y, yaw = s.yaw, vx = s.vx, vy = s.vy, d = s.at; const h = 0.04, c = Math.cos(s.yaw), e = Math.sin(s.yaw);
    for (let k = 1, m = 0; k <= 25; k++) {
      const v0 = Math.hypot(vx, vy), rest = end + s.pace * h * k - d; along(d); let cap = Math.min(s.speed * TUNE.gain, o[2], Math.sqrt(s.pace * s.pace + 2 * TUNE.accel * Math.max(0, rest)));
      if (follow > 0) cap += follow * (Math.min(cap, Math.max(0, s.pace + 1.5 * (rest - 0.35))) - cap); cap *= s.hold; along(Math.min(total, d + 0.22 + 0.25 * v0));
      const dx = o[0] - x, dy = o[1] - y, l = Math.hypot(dx, dy) || 1e-9, v = Math.min(cap, l / 0.12), a = ease(0.13, h);
      vx += a * (v * dx / l - vx); vy += a * (v * dy / l - vy); x += vx * h; y += vy * h; d = Math.min(total, d + Math.max(0, (vx * dx + vy * dy) / l) * h);
      if (total - d > 0.3 || l > 0.35) { const turn = wrap(Math.atan2(dy, dx) - yaw); yaw += clamp(turn * ease(0.12, h), -TUNE.turn * h, TUNE.turn * h); }
      if (k === AHEAD[m]) { w[3 * m] = c * (x - s.x) + e * (y - s.y); w[3 * m + 1] = -e * (x - s.x) + c * (y - s.y); w[3 * m + 2] = yaw - s.yaw; m++; }
    }
    const v = Math.max(0.5, Math.hypot(s.vx, s.vy)), N = this.need;
    const low = (a, b) => { let r = 9; for (let i = 0; i < s.len.length; i++) if (s.len[i] >= s.at + a && s.len[i] <= s.at + b) r = Math.min(r, s.hi[i]); return r - 0.035; };
    const slim = (a, b) => { let r = 9; for (let i = 0; i < s.len.length; i++) if (s.len[i] >= s.at + a && s.len[i] <= s.at + b) r = Math.min(r, s.wide[i]); return r - 0.03; };
    N[0] = low(-0.2, 0.3 * v); N[1] = low(0.2 * v, 0.5 * v + 0.1); N[2] = low(0.5 * v, 0.85 * v + 0.1); N[3] = slim(-0.15, 0.35 * v); N[4] = slim(0.35 * v, 0.7 * v + 0.1);
  }
  query(s) {
    const q = this.qf, F = this.f.F, mul = this.f.mul, w = this.want;
    if (s.mode === 'stand') {
      q.fill(0); for (let f = 0; f < 2; f++) { q[3 * f] = this.place[f][0]; q[3 * f + 1] = this.place[f][1]; q[3 * f + 2] = this.ankle; }
      for (let k = 0; k < 15; k++) q[k] *= mul[k];
    } else {
      const i = this.valid(s.frame), b = i * ND; for (let k = 0; k < 15; k++) q[k] = F[b + k];
      if (s.mir) { mirrorQuery(q, this.qm); for (let k = 0; k < 15; k++) q[k] = this.qm[k]; }
    }
    for (let m = 0; m < 3; m++) { const b = 15 + 4 * m; q[b] = w[3 * m] * mul[b]; q[b + 1] = w[3 * m + 1] * mul[b + 1]; q[b + 2] = Math.cos(w[3 * m + 2]) * mul[b + 2]; q[b + 3] = Math.sin(w[3 * m + 2]) * mul[b + 3]; }
    return mirrorQuery(q, this.qm);
  }
  valid(f) { const i = Math.round(f), k = this.clipOf[clamp(i, 0, this.db.n - 1)]; return clamp(i, this.db.clips[k], this.db.clips[k + 1] - TAIL - 1); }
  extra(i) {
    const { top, half, style } = this.f, N = this.need, a = top[3 * i] - N[0], b = top[3 * i + 1] - N[1], c = top[3 * i + 2] - N[2], d = half[2 * i] - N[3], e = half[2 * i + 1] - N[4]; let r = TUNE.styleW * style[i];
    if (a > 0) r += 0.6 * TUNE.topW * a * a; if (b > 0) r += TUNE.topW * b * b; if (c > 0) r += TUNE.topW * c * c; if (d > 0) r += TUNE.halfW * d * d; if (e > 0) r += TUNE.halfW * e * e; return r;
  }
  cost(i, Q) { const F = this.f.F, b = i * ND; let r = this.extra(i); for (let k = 0; k < ND; k++) { const d = F[b + k] - Q[k]; r += d * d; } return r; }
  search(s) {
    this.searches++; this.query(s); const { F, ok } = this.f, n = ok.length; let best = 1e18, bi = -1, bm = 0;
    for (let m = 0; m < 2; m++) {
      const Q = m ? this.qm : this.qf;
      for (let j = 0; j < n; j++) {
        const i = ok[j], b = i * ND; let r = TUNE.styleW * this.f.style[i];
        for (let k = 26; k >= 15; k--) { const d = F[b + k] - Q[k]; r += d * d; }
        if (r >= best) continue;
        for (let k = 0; k < 15; k++) { const d = F[b + k] - Q[k]; r += d * d; }
        if (r >= best) continue;
        r += this.extra(i) - TUNE.styleW * this.f.style[i]; if (r < best) { best = r; bi = i; bm = m; }
      }
    }
    if (s.mode === 'walk') {
      const f = Math.round(s.frame), k = this.clipOf[clamp(f, 0, this.db.n - 1)];
      if (f < this.db.clips[k + 1] - TAIL) { const now = this.cost(f, s.mir ? this.qm : this.qf); if (best > now - TUNE.stay || (bm === s.mir && Math.abs(bi - f) < 5)) return false; }
    }
    s.frame = bi; s.mir = bm; return true;
  }
  sample(f, mir, o) {
    const { X, clips } = this.db, k = this.clipOf[clamp(Math.floor(f), 0, this.db.n - 1)], a = clips[k], e = clips[k + 1] - 1, i = clamp(Math.floor(f), a, e), u = clamp(f - i, 0, 1);
    const p = Math.max(a, i - 1) * NC, q = i * NC, r = Math.min(e, i + 1) * NC, t = Math.min(e, i + 2) * NC, u2 = u * u, u3 = u2 * u;
    const w0 = -0.5 * u3 + u2 - 0.5 * u, w1 = 1.5 * u3 - 2.5 * u2 + 1, w2 = -1.5 * u3 + 2 * u2 + 0.5 * u, w3 = 0.5 * (u3 - u2), g = (c) => w0 * X[p + c] + w1 * X[q + c] + w2 * X[r + c] + w3 * X[t + c];
    if (!mir) { for (let c = 0; c < NC; c++) o[c] = g(c); } else { o[0] = g(0); o[1] = -g(1); o[2] = -g(2); o[3] = g(3); o[4] = g(4); o[5] = -g(5); for (let j = 0; j < 29; j++) o[6 + j] = this.msgn[j] * g(6 + this.msrc[j]); }
    o[0] *= FPS; o[1] *= FPS; o[2] *= FPS; return o;
  }
  source(s, o) {
    if (s.mode !== 'stand') { this.sample(s.frame, s.mir, o); return o; }
    o.set(this.stand); const b = Math.sin(s.idle * 1.5), a = Math.sin(s.idle * 0.73); o[0] = o[1] = o[2] = 0; o[3] += 0.0025 * b - 0.004; o[20] += 0.012 * b; o[21] += 0.02 * a; o[23] += 0.015 * b; o[30] += 0.015 * b; o[24] += 0.012 * b; o[31] -= 0.012 * b; o[18] += 0.03 * a; return o;
  }
  cut(s, change) {
    const B = this.B, V = this.V; change(); this.source(s, B);
    if (s.mode !== 'stand') { this.sample(s.frame + 0.5, s.mir, V); for (let c = 3; c < NC; c++) V[c] = (V[c] - B[c]) * 2 * FPS * s.rate; } else V.fill(0);
    for (let c = 0; c < NC; c++) { s.O[c] = s.prev[c] - B[c]; s.OV[c] = c < 3 ? 0 : clamp(s.prevV[c] - V[c], -12, 12); }
  }
  advance(dt) {
    const s = this.s; s.t += dt; s.idle += dt;
    if (s.dirty && s.t - s.planned > (s.urgent ? 0 : 0.06)) this.replan(s);
    this.router.now = s.t; this.track(s, dt); const total = s.len[s.len.length - 1]; this.project(s); let left = total - s.at + this.gap;
    if (this.gap > 0.45 && s.mode === 'walk' && s.t - s.planned > 0.4) { s.dirty = true; }
    if (s.mode === 'stand') {
      s.stance[0] = s.goal[0]; s.stance[1] = s.goal[1]; if (s.face !== null) s.stance[2] = s.face;
      if (left > TUNE.leave + (s.pace > 0 && s.pace < 0.3 ? 0.2 : 0)) { this.aim(s); this.cut(s, () => { this.search(s); s.mode = 'walk'; s.rate = 1; }); s.next = s.t + TUNE.search; s.urgent = false; }
    } else {
      const v = Math.hypot(s.vx, s.vy);
      if ((left < 0.1 && s.pace < 0.6) || (left < TUNE.settle && v < 0.75 && s.pace < 0.25)) this.settle(s);
      else {
        this.aim(s); const f = s.frame, k = this.clipOf[clamp(Math.round(f), 0, this.db.n - 1)], end = f > this.db.clips[k + 1] - TAIL - 2;
        if (s.t >= s.next || ((s.urgent || end) && s.t >= s.next - TUNE.search + 0.045)) { const keep = [s.frame, s.mir]; if (this.search(s)) { const nf = s.frame, nm = s.mir; [s.frame, s.mir] = keep; this.cut(s, () => { s.frame = nf; s.mir = nm; }); } s.next = s.t + TUNE.search; s.urgent = false; }
        this.steer(s, dt);
        s.frame += dt * FPS * s.rate * s.slow;
      }
    }
    s.quiet = s.mode === 'stand' && !s.step[0].on && s.pace < 0.08 ? s.quiet + dt : 0;
    this.pose(s, dt);
  }
  steer(s, dt) {
    const F = this.f.F, mul = this.f.mul, i = this.valid(s.frame), b = i * ND + 15, m = s.mir ? -1 : 1, w = this.want, v = Math.hypot(s.vx, s.vy);
    const fx = F[b] / mul[15], fy = m * F[b + 1] / mul[16], fw = m * Math.atan2(F[b + 3] / mul[18], F[b + 2] / mul[17]), fv = Math.hypot(F[i * ND + 12] / mul[12], F[i * ND + 13] / mul[13]);
    const tight = clamp((0.4 - Math.min(this.need[3], this.need[4])) / 0.1, 0, 1), lim = 0.12 + 0.35 * v + 0.15 * tight, a = ease(0.06, dt);
    let cx = 0.8 * (w[0] - fx) / 0.32, cy = 0.8 * (w[1] - fy) / 0.32; const l = Math.hypot(cx, cy); if (l > lim) { cx *= lim / l; cy *= lim / l; }
    if (tight > 0) {
      const o = [0, 0, 0], p = [0, 0, 0], end = s.len[s.len.length - 1]; this.onPath(s, Math.max(0, s.at - 0.1), o); this.onPath(s, Math.min(end, s.at + 0.15), p); const tx = p[0] - o[0], ty = p[1] - o[1], tl = Math.hypot(tx, ty);
      if (tl > 0.02) { const k = tight * clamp(-4 * this.side, -0.4, 0.4), nx = -ty / tl * k, ny = tx / tl * k, c = Math.cos(s.yaw), e = Math.sin(s.yaw); cx += c * nx + e * ny; cy += -e * nx + c * ny; }
    }
    s.cx += a * (cx - s.cx); s.cy += a * (cy - s.cy); s.cw += a * (clamp(0.8 * wrap(w[2] - fw) / 0.32, -TUNE.turnFix, TUNE.turnFix) - s.cw);
    const want = Math.hypot(w[0], w[1]) / 0.32; s.rate += ease(0.1, dt) * (clamp(want / Math.max(fv, 0.25), 0.85, 1.2) - s.rate);
  }
  settle(s) {
    for (let f = 0; f < 2; f++) { const e = s.feet[f]; e.z = s.held[f] ? 0 : Math.max(0, e.h || 0); }
    this.cut(s, () => { s.mode = 'stand'; }); s.O[0] = s.O[1] = s.O[2] = 0; s.stance[0] = s.goal[0]; s.stance[1] = s.goal[1]; s.stance[2] = s.yaw + clamp(s.vw * 0.12, -0.3, 0.3); s.step = [{ on: 0 }]; s.held[0] = s.held[1] = 0; s.cx = s.cy = s.cw = 0;
  }
  shuffle(s, dt) {
    const st = s.step[0], T = s.stance, implied = (feet) => { let x = 0, y = 0, a = 0, b = 0; for (let f = 0; f < 2; f++) { const e = feet[f], [u, v] = this.place[f], c = Math.cos(e.yaw), d = Math.sin(e.yaw); x += (e.x - c * u + d * v) / 2; y += (e.y - d * u - c * v) / 2; a += c; b += d; } return [x, y, Math.atan2(b, a)]; };
    if (st.on) {
      st.t += dt; const u = Math.min(1, st.t / st.T), h = clamp((u - 0.12) / 0.76, 0, 1), k = h * h * (3 - 2 * h), e = s.feet[st.f];
      e.x = st.x0 + k * (st.x1 - st.x0); e.y = st.y0 + k * (st.y1 - st.y0); e.yaw = st.a0 + k * wrap(st.a1 - st.a0); e.z = st.z0 * (1 - u) * (1 - u) + st.up * 4 * u * (1 - u) * (1 - 0.4 * u);
      if (u >= 1) { st.on = 0; e.z = 0; st.rest = 0.05; }
    } else if (st.rest > 0) st.rest -= dt;
    else {
      const m = implied(s.feet); let dx = T[0] - m[0], dy = T[1] - m[1], da = wrap(T[2] - m[2]); const l = Math.hypot(dx, dy), g = Math.min(1, 0.26 / (l || 1), 0.7 / (Math.abs(da) || 1));
      const go = [0, 1].map((f) => this.footAt(m[0] + g * dx, m[1] + g * dy, m[2] + g * da, f)), er = go.map((e, f) => Math.hypot(e.x - s.feet[f].x, e.y - s.feet[f].y) + 0.25 * Math.abs(wrap(e.yaw - s.feet[f].yaw)) + 8 * s.feet[f].z);
      const side = -Math.sin(m[2]) * dx + Math.cos(m[2]) * dy; er[0] += 0.3 * side + 0.02 * Math.sign(da); er[1] -= 0.3 * side + 0.02 * Math.sign(da);
      const f = er[0] >= er[1] ? 0 : 1, e = s.feet[f], d = Math.hypot(go[f].x - e.x, go[f].y - e.y), a = Math.abs(wrap(go[f].yaw - e.yaw));
      if (d > 0.035 || a > 0.12 || e.z > 0.002) Object.assign(st, { on: 1, f, t: 0, T: 0.3 + 0.35 * Math.min(d, 0.3), x0: e.x, y0: e.y, z0: e.z, a0: e.yaw, x1: go[f].x, y1: go[f].y, a1: go[f].yaw, up: 0.03 + 0.1 * Math.min(d + 0.1 * a, 0.3) });
      else if (s.feet[1 - f].z > 0.002) s.feet[1 - f].z = 0;
    }
    const plan = st.on ? s.feet.map((e, f) => (f === st.f ? { x: st.x1, y: st.y1, yaw: st.a1 } : e)) : s.feet, m = implied(plan); let bx = m[0], by = m[1];
    if (st.on) { const o = s.feet[1 - st.f], u = st.t / st.T, k = 0.3 * Math.sin(Math.PI * Math.min(1, u)); bx += k * (o.x - bx); by += k * (o.y - by); }
    const spring = (x, v, g, half) => { const y = 2 * LN2 / half, j = v + (x - g) * y, e = Math.exp(-y * dt); return [e * (x - g + j * dt) + g, e * (v - j * y * dt)]; };
    [s.x, s.vx] = spring(s.x, s.vx, bx, 0.16); [s.y, s.vy] = spring(s.y, s.vy, by, 0.16); const r = spring(s.yaw, s.vw, s.yaw + wrap(m[2] - s.yaw), 0.16); s.yaw = r[0]; s.vw = r[1];
  }
  pose(s, dt) {
    const sk = this.sk, C = this.C, B = this.B, q = this.ref, A = this.A, db = this.db; this.source(s, B);
    for (let c = 0; c < NC; c++) { decay(s.O, s.OV, c, c < 3 ? 0.1 : TUNE.blend, dt); C[c] = B[c] + s.O[c]; if (c > 2) s.prevV[c] += 0.5 * ((C[c] - s.prev[c]) / dt - s.prevV[c]); s.prev[c] = C[c]; }
    if (s.mode === 'stand') this.shuffle(s, dt);
    else {
      const c = Math.cos(s.yaw), e = Math.sin(s.yaw), [ux, uy, uw] = this.leash(s, s.cx, s.cy, s.cw), g = s.rate * s.slow, fx = C[0] * g + ux, fy = C[1] * g + uy, vx = c * fx - e * fy, vy = e * fx + c * fy;
      s.yaw += dt * (C[2] * g + uw); s.x += dt * vx; s.y += dt * vy; const k = ease(0.05, dt); s.vx += k * (vx - s.vx); s.vy += k * (vy - s.vy); s.vw += k * (C[2] * g + uw - s.vw); s.ux = c * ux - e * uy; s.uy = e * ux + c * uy; s.uw = uw;
    }
    s.x += s.px * dt; s.y += s.py * dt; s.px *= Math.exp(-6 * dt); s.py *= Math.exp(-6 * dt);
    this.barrier(s, dt);
    s.calm += ease(0.15, dt) * ((s.mode === 'stand' ? 0 : TUNE.calm) - s.calm);
    const slim = s.mode === 'stand' ? this.router.clearance(s.x, s.y) : Math.min(this.need[3], this.need[4]) + 0.03, tk = Math.max(clamp((0.44 - slim) / 0.1, 0, 1), clamp((0.13 - this.arms) / 0.09, 0, 1)); s.tuck += ease(0.1, dt) * (tk - s.tuck);
    q[0] = s.x; q[1] = s.y; q[2] = C[3]; for (let k = 0; k < 29; k++) q[7 + k] = C[6 + k];
    const calm = s.calm, tilt = 1 - 0.4 * calm, sw = TUNE.swing * calm / TUNE.calm * s.fx; q[20] *= tilt; q[21] *= tilt;
    for (let k = 0; k < 14; k++) { const j = 22 + k; let v = q[j]; v += calm * (STAND[15 + k] - v); if (k === 0) v += sw; else if (k === 7) v -= sw; v += s.tuck * (TUCK[k] - v); q[j] = v; }
    s.squat += ease(0.1, dt) * ((s.mode === 'stand' ? clamp(-s.lift - 0.06, 0, 0.3) : 0) - s.squat);
    q[0] -= 0.35 * s.squat * Math.cos(s.yaw); q[1] -= 0.35 * s.squat * Math.sin(s.yaw); q[21] = Math.min(0.5, q[21] + 1.2 * s.squat);
    eulerQuat(s.yaw, C[4] + 1.0 * s.squat, C[5], q, 3); sk.root(q);
    for (let f = 0; f < 2; f++) { for (const l of sk.legs[f]) sk.link(l, q); const a = 3 * sk.feet[f], b = 4 * sk.feet[f]; for (let k = 0; k < 3; k++) A[7 * f + k] = sk.P[a + k]; for (let k = 0; k < 4; k++) A[7 * f + 3 + k] = sk.Q[b + k]; }
    s.fx = Math.cos(s.yaw) * (A[0] - A[7]) + Math.sin(s.yaw) * (A[1] - A[8]);
    const flags = s.mode === 'stand' ? 3 : db.contact[clamp(Math.round(s.frame + 0.6), 0, db.n - 1)];
    if (s.mode === 'stand') for (let f = 0; f < 2; f++) { const a = 7 * f, o = 4 * f, e = s.feet[f]; s.off[o] = e.x - A[a]; s.off[o + 1] = e.y - A[a + 1]; s.off[o + 2] = e.z + this.ankle - A[a + 2]; s.off[o + 3] = wrap(e.yaw - headingOf(A, a + 3)); s.held[f] = s.redo[f] = 0; }
    else this.plant(s, flags, dt);
    const T = this.tall || (this.tall = [0, 0]);
    for (let f = 0; f < 2; f++) {
      const a = 7 * f, w = A[a + 3], x = A[a + 4], yy = A[a + 5], zz = A[a + 6], load = s.mode === 'stand' ? (s.step[0].on && s.step[0].f === f ? 0 : 1) : s.held[f]; s.press[f] += ease(0.02, dt) * (load - s.press[f]);
      T[f] = A[a + 2] + s.off[4 * f + 2]; if (s.mode === 'stand') { const e = s.feet[f], k = Math.exp(-LN2 * dt / 0.07); e.p *= k; e.r *= k; T[f] -= Math.max(0, e.z) * s.press[f]; if (s.press[f] > 0.9 && !s.step[0].on) e.z = 0; continue; }
      let low = 9; for (const p of this.sole[f]) { const u = T[f] + 2 * (x * zz - w * yy) * p[0] + 2 * (yy * zz + w * x) * p[1] + (1 - 2 * (x * x + yy * yy)) * p[2]; if (u < low) low = u; }
      T[f] -= low < 0 ? low : low * s.press[f];
    }
    const near = s.mode === 'stand' ? this.router.ceiling(s.x, s.y, 0.45) - 0.035 : Math.min(this.need[0], this.need[1]); s.limit = near;
    const under = near < TUNE.walkTop, i0 = clamp(Math.round(s.frame), 0, db.n - 1), base = s.mode === 'stand' ? 1.32 : (under ? this.f.top[3 * this.valid(s.frame)] : this.f.T[i0]) + s.O[3];
    const goal = clamp(Math.min(s.mode === 'stand' ? 1.32 : TUNE.walkTop, near) - base, -0.42, under ? 0.03 : 0.1) - s.drop;
    const y = 2 * LN2 / 0.13, j = s.liftV + (s.lift - goal) * y, ex = Math.exp(-y * dt); s.lift = ex * (s.lift - goal + j * dt) + goal; s.liftV = ex * (s.liftV - j * y * dt);
    s.sag = Math.min(0.12, s.sag * Math.exp(-LN2 * dt / 0.12) + Math.min(s.miss, 0.03) * ease(0.02, dt)); s.miss = 0; let z = C[3] + s.lift - s.sag; sk.P[2] = z; q[2] = z;
    for (let f = 0; f < 2; f++) {
      sk.link(sk.legs[f][0], q); const h = 3 * sk.legs[f][0], a = 7 * f, dx = A[a] + s.off[4 * f] - sk.P[h], dy = A[a + 1] + s.off[4 * f + 1] - sk.P[h + 1], r2 = this.reach ** 2 - dx * dx - dy * dy, over = sk.P[h + 2] - T[f] - Math.sqrt(Math.max(r2, 0.04));
      s.far[f] = 0;
      if (over <= 0 || (s.mode !== 'stand' && s.held[f] === 0)) continue;
      const room = s.mode === 'stand' ? 1 : Math.max(0, z - Math.min(C[3], C[3] + goal) + TUNE.kneel), dip = Math.min(over, TUNE.dip * dt, room); if (over > room + 0.03) s.far[f] = 1;
      z -= dip; s.lift -= dip; s.liftV = Math.min(s.liftV, 0); q[2] = z; sk.P[2] = z;
    }
    q[2] = z; sk.root(q);
    for (let f = 0; f < 2; f++) {
      const a = 7 * f, o = 4 * f, t = this.tg, h = s.off[o + 3] / 2, cw = Math.cos(h), sw = Math.sin(h), w = A[a + 3], x = A[a + 4], yy = A[a + 5], zz = A[a + 6];
      t[0] = A[a] + s.off[o]; t[1] = A[a + 1] + s.off[o + 1]; t[2] = T[f]; t[3] = cw * w - sw * zz; t[4] = cw * x - sw * yy; t[5] = cw * yy + sw * x; t[6] = cw * zz + sw * w;
      if (s.mode === 'stand') { const e = s.feet[f]; footQuat(e.yaw, e.p + e.z * 1.2, e.r, t, 3); }
      if (s.mode !== 'stand' && !s.held[f]) {
        const g = f ? -1 : 1, c = Math.cos(s.yaw), d = Math.sin(s.yaw), b = 7 * (1 - f), px = t[0] - A[b] - s.off[4 * (1 - f)], py = t[1] - A[b + 1] - s.off[4 * (1 - f) + 1], side = g * (-d * px + c * py), ahead = c * px + d * py, m = TUNE.apart * clamp(1.6 - Math.abs(ahead) / 0.2, 0, 1) - side;
        s.side[f] += ease(0.03, dt) * (Math.max(0, Math.min(m, 0.15)) - s.side[f]);
      } else s.side[f] *= Math.exp(-LN2 * dt / 0.03);
      if (s.side[f] > 1e-3) { const g = (f ? -1 : 1) * s.side[f] * (1 - s.press[f]); t[0] -= g * Math.sin(s.yaw); t[1] += g * Math.cos(s.yaw); }
      const n = this.wn || (this.wn = [0, 0]), hx = 1 - 2 * (t[5] ** 2 + t[6] ** 2), hy = 2 * (t[4] * t[5] + t[3] * t[6]);
      if (this.router.walls.length) for (let k = 0; k < 2; k++) for (const u of [0.1, -0.03]) { const d = this.router.clearance(t[0] + u * hx, t[1] + u * hy, n); if (d < 0.06) { t[0] += (0.06 - d) * n[0]; t[1] += (0.06 - d) * n[1]; } }
      if (s.mode === 'stand') s.rise[f] = 0; else t[2] += Math.max(0, s.rise[f] - Math.max(0, s.feet[f].z));
      let low = 9; for (const p of this.sole[f]) { const u = t[2] + 2 * (t[4] * t[6] - t[3] * t[5]) * p[0] + 2 * (t[5] * t[6] + t[3] * t[4]) * p[1] + (1 - 2 * (t[4] ** 2 + t[5] ** 2)) * p[2]; if (u < low) low = u; }
      if (low < 0 || s.mode === 'stand') t[2] -= low < 0 ? low : low * s.press[f]; s.feet[f].h = t[2] - this.ankle;
      for (let k = 0; k < 8; k++) {
        const h = 3 * sk.legs[f][0], dx = t[0] - sk.P[h], dy = t[1] - sk.P[h + 1], far = Math.hypot(dx, dy), most = Math.sqrt(Math.max(1e-4, this.reach ** 2 - (t[2] - sk.P[h + 2]) ** 2));
        if (far > most) { t[0] -= dx * (1 - most / far); t[1] -= dy * (1 - most / far); }
        solveLeg(sk, q, f, t, f === 1, 12); low = 9; for (const p of this.sole[f]) { sk.point(sk.feet[f], p[0], p[1], p[2], this.tmp); if (this.tmp[2] < low) low = this.tmp[2]; }
        if (low > -0.001 && (low < 0.002 || s.press[f] < 0.97)) break; t[2] -= low;
      }
      if (s.press[f] > 0.9 && low > 0.002) s.miss = Math.max(s.miss, low);
    }
    if (!s.fresh) { const m = TUNE.legSpeed * dt; for (let f = 0; f < 2; f++) {
        const L = this.keep || (this.keep = new Float64Array(6)), b = 7 + 6 * f; let hit = 0; for (let j = 0; j < 6; j++) { const d = q[b + j] - s.out[b + j]; L[j] = q[b + j]; if (d > m || d < -m) { q[b + j] = s.out[b + j] + (d > 0 ? m : -m); hit = 1; } } if (!hit) continue;
        const M = this.most || (this.most = new Float64Array(6)); for (let j = 0; j < 6; j++) M[j] = q[b + j];
        const low = (u) => { let z = 9; for (let j = 0; j < 6; j++) q[b + j] = M[j] + u * (L[j] - M[j]); for (const l of sk.legs[f]) sk.link(l, q); for (const p of this.sole[f]) { sk.point(sk.feet[f], p[0], p[1], p[2], this.tmp); if (this.tmp[2] < z) z = this.tmp[2]; } return z; };
        if (low(0) < -0.012) { let u = 0, v = 1; for (let i = 0; i < 5; i++) { const c = (u + v) / 2; if (low(c) < -0.012) u = c; else v = c; } low(v); }
      } } s.fresh = false;
    for (let i = 13; i < sk.n; i++) sk.link(i, q); this.guard(s, q, dt);
    s.out.set(q); this.measure(s, dt);
  }
  guard(s, q, dt) {
    const sk = this.sk, P = sk.P, G = s.guard, k = Math.exp(-LN2 * dt / 0.18), h = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0], J = [0, 0, 0], wt = [1, 1 - 0.85 * s.tuck, 1];
    for (let m = 0; m < 2; m++) {
      const arm = this.arm[m], g = 3 * m; for (let i = 0; i < 3; i++) { G[g + i] *= k; q[arm.adr[i]] += G[g + i]; } for (let i = arm.first; i < arm.first + 7; i++) sk.link(i, q);
      for (let it = 0; it < 3; it++) {
        let worst = 0, nx = 0, ny = 0, nz = 0, hx = 0, hy = 0, hz = 0;
        for (const p of HAND) {
          sk.point(arm.first + 6, p[0], p[1] * (m ? -1 : 1), p[2], h);
          for (const c of this.hips) {
            sk.point(c[0], c[1], c[2], c[3], u); sk.point(c[0], c[4], c[5], c[6], v); const dx = v[0] - u[0], dy = v[1] - u[1], dz = v[2] - u[2], t = clamp(((h[0] - u[0]) * dx + (h[1] - u[1]) * dy + (h[2] - u[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
            const ex = h[0] - u[0] - t * dx, ey = h[1] - u[1] - t * dy, ez = h[2] - u[2] - t * dz, l = Math.hypot(ex, ey, ez) || 1e-9, d = p[3] + c[7] + 0.012 - l; if (d > worst) { worst = d; nx = ex / l; ny = ey / l; nz = ez / l; hx = h[0]; hy = h[1]; hz = h[2]; }
          }
        }
        if (worst < 1e-4) break; let den = 2e-3;
        for (let i = 0; i < 3; i++) {
          const l = arm.link[i], b = 4 * l, Q = sk.Q, w = Q[b], x = Q[b + 1], y = Q[b + 2], z = Q[b + 3], ax = i === 1 ? 1 - 2 * (y * y + z * z) : 2 * (x * y - w * z), ay = i === 1 ? 2 * (x * y + w * z) : 1 - 2 * (x * x + z * z), az = i === 1 ? 2 * (x * z - w * y) : 2 * (y * z + w * x);
          const rx = hx - P[3 * l], ry = hy - P[3 * l + 1], rz = hz - P[3 * l + 2]; J[i] = nx * (ay * rz - az * ry) + ny * (az * rx - ax * rz) + nz * (ax * ry - ay * rx); den += wt[i] * J[i] * J[i];
        }
        for (let i = 0; i < 3; i++) { const d = clamp(wt[i] * J[i] * worst / den, -0.4, 0.4); G[g + i] += d; q[arm.adr[i]] += d; }
        for (let i = arm.first; i < arm.first + 7; i++) sk.link(i, q);
      }
    }
  }
  plant(s, flags, dt) {
    const A = this.A, off = s.off, down = [0, 1].map((f) => (flags >> (s.mir ? 1 - f : f)) & 1), yaw = [headingOf(A, 3), headingOf(A, 10)], carries = (f) => s.held[f] && s.press[f] > 0.75;
    const lock = (f) => { const a = 7 * f, o = 4 * f, L = 3 * f; s.held[f] = 1; s.redo[f] = 0; s.lock[L] = A[a] + off[o]; s.lock[L + 1] = A[a + 1] + off[o + 1]; s.lock[L + 2] = yaw[f] + off[o + 3]; };
    const wide = (f) => Math.max(Math.hypot(off[4 * f], off[4 * f + 1]) / TUNE.stretch, Math.abs(off[4 * f + 3]) / TUNE.twist, s.far[f] ? 2 : 0);
    for (let f = 0; f < 2; f++) {
      const o = 4 * f, L = 3 * f, a = 7 * f; if (!s.held[f]) continue;
      const e = s.feet[f], p = pitchOf(A, a + 3), t = clamp(p / 0.12, 0, 1), h = clamp(-p / 0.12, 0, 1), u = 0.03 + 0.08 * t - 0.07 * h, d = u * (Math.cos(e.p) - Math.cos(p)) - this.ankle * (Math.sin(e.p) - Math.sin(p));
      s.lock[L] += d * Math.cos(s.lock[L + 2]); s.lock[L + 1] += d * Math.sin(s.lock[L + 2]);
      let w = wrap(s.lock[L + 2] - yaw[f]); const m = TUNE.pivot, more = Math.abs(w) - m; if (more > 0) { const z = -Math.sign(w) * more * ease(0.03, dt), c = s.lock[L + 2]; s.lock[L] += 0.06 * (Math.cos(c) - Math.cos(c + z)); s.lock[L + 1] += 0.06 * (Math.sin(c) - Math.sin(c + z)); s.lock[L + 2] += z; w += z; }
      const x = s.lock[L] - A[a], y = s.lock[L + 1] - A[a + 1], g = ease(0.03, dt), V = s.offV;
      V[o] += g * ((x - off[o]) / dt - V[o]); V[o + 1] += g * ((y - off[o + 1]) / dt - V[o + 1]); V[o + 3] += g * ((w - off[o + 3]) / dt - V[o + 3]); off[o] = x; off[o + 1] = y; off[o + 3] = w;
    }
    for (let f = 0; f < 2; f++) if (!s.held[f]) { if (s.redo[f] > 0) s.redo[f] -= dt; if (down[f] && (s.redo[f] <= 0 || (s.redo[f] < TUNE.redo - 0.08 && wide(f) < (down[1 - f] ? 0.25 : 0.7)))) lock(f); }
    for (let f = 0; f < 2; f++) if (s.held[f]) { if (s.redo[f] < 0) s.redo[f] = Math.min(0, s.redo[f] + dt); else if (!down[f] && carries(1 - f)) s.held[f] = 0; }
    if (s.held[0] && s.held[1]) { const f = wide(0) > wide(1) ? 0 : 1; if (wide(f) > 1 && (down[1 - f] || s.far[f]) && carries(1 - f)) { s.held[f] = 0; s.redo[f] = TUNE.redo; } }
    for (let f = 0; f < 2; f++) if (s.held[f] && !s.held[1 - f] && s.redo[1 - f] <= 0 && wide(f) > 1.4 && wide(1 - f) < Math.max(0.7, 0.5 * wide(f))) { lock(1 - f); s.redo[1 - f] = -0.15; break; }
    if (!s.held[0] && !s.held[1]) lock(A[2] + off[2] < A[9] + off[6] ? 0 : 1);
    let wait = 0; for (let f = 0; f < 2; f++) if (s.held[f] && !down[f] && !carries(1 - f)) wait = 1; s.slow += ease(0.03, dt) * ((wait ? TUNE.wait : 1) - s.slow);
    const k = Math.exp(-LN2 * dt / 0.06), y = 2 * LN2 / TUNE.swingBack, ex = Math.exp(-y * dt);
    for (let f = 0; f < 2; f++) {
      const a = 7 * f, o = 4 * f, e = s.feet[f];
      if (!s.held[f]) { const g = TUNE.ahead; for (const [i, w] of [[0, s.ux * g], [1, s.uy * g], [3, s.uw * g]]) { const x = off[o + i] - w, v = clamp(s.offV[o + i], -4, 4), j = v + x * y; off[o + i] = w + ex * (x + j * dt); s.offV[o + i] = ex * (v - j * y * dt); } } off[o + 2] *= k;
      const go = Math.hypot(A[a] + off[o] - e.x, A[a + 1] + off[o + 1] - e.y) / dt, up = s.held[f] ? 0 : clamp((go - 0.15) * 0.05, 0, 0.032); s.rise[f] += ease(up > s.rise[f] ? 0.02 : 0.03, dt) * (up - s.rise[f]);
      e.x = A[a] + off[o]; e.y = A[a + 1] + off[o + 1]; e.z = A[a + 2] + off[o + 2] - this.ankle; e.yaw = yaw[f] + off[o + 3]; e.p = pitchOf(A, a + 3); e.r = Math.asin(clamp(2 * (A[a + 5] * A[a + 6] + A[a + 3] * A[a + 4]), -1, 1));
    }
  }
  leash(s, cx, cy, cw) {
    let c = Math.cos(s.yaw), e = Math.sin(s.yaw), x = c * cx - e * cy, y = e * cx + c * cy;
    for (let f = 0; f < 2; f++) if (s.held[f]) {
      const o = 4 * f, l = Math.hypot(s.off[o], s.off[o + 1]); if (l > 0.02) { const nx = -s.off[o] / l, ny = -s.off[o + 1] / l, g = x * nx + y * ny; if (g > 0) { const k = 1 - clamp((TUNE.stretch - l) / 0.08, 0, 1); x -= k * g * nx; y -= k * g * ny; } }
      if (cw * s.off[o + 3] < 0) cw *= clamp((TUNE.twist - Math.abs(s.off[o + 3])) / 0.25, 0, 1);
    }
    return [c * x + e * y, -e * x + c * y, cw];
  }
  measure(s, dt) {
    const W = this.W, p = this.pts, sk = this.sk; let top = 0; for (let i = 0; i < p.length; i++) { sk.point(p[i][0], p[i][1], p[i][2], p[i][3], W, 3 * i); if (W[3 * i + 2] > top) top = W[3 * i + 2]; } s.top = top;
    let over = 0; for (const g of this.router.bars) { if (Math.hypot(g.x - s.x, g.y - s.y) > g.r + 0.8) continue; for (let i = 0; i < p.length; i++) if (W[3 * i + 2] > g.z0 - 0.03 && W[3 * i + 2] < g.z1 + 0.2 && boxDist(g, W[3 * i], W[3 * i + 1]) < 0.12) over = Math.max(over, W[3 * i + 2] - g.z0 + 0.03); }
    if (over > 0) s.drop = Math.min(0.3, s.drop + Math.min(over, 6 * dt * over + 0.1 * dt)); else s.drop *= Math.exp(-2.5 * dt);
  }
  barrier(s, dt) {
    const W = this.W, n = this.pts.length, dx = s.x - s.lx, dy = s.y - s.ly, N = [0, 0]; let px = 0, py = 0, hold = 1; this.arms = 9;
    for (const g of this.router.boxes) {
      if (Math.hypot(g.x - s.x, g.y - s.y) > g.r + 0.9) continue;
      const inside = g.over && boxDist(g, s.x, s.y) < 0.02; if (inside) continue;
      let d = 9, bx = 0, by = 0;
      for (let i = 0; i < n; i++) { const z = W[3 * i + 2]; if (z < g.z0 - 0.005 || z > g.z1 + 0.03) continue; const e = boxDist(g, W[3 * i] + dx, W[3 * i + 1] + dy, N); if (g.wall && this.pb[i] > 15 && e < this.arms) this.arms = e; if (e < d) { d = e; bx = N[0]; by = N[1]; } }
      const m = g.over ? 0.03 : 0.045; if (d < m) {
        if (g.wall && s.mode !== 'stand' && this.dir) { const [tx, ty] = this.dir, b = bx * tx + by * ty; if (b < 0) { const nx = bx - b * tx, ny = by - b * ty, l = Math.hypot(nx, ny); if (l > 0.25) { bx = nx / l; by = ny / l; } } }
        const k = d < 0.01 ? (0.01 - d) + (m - 0.01) * (1 - Math.exp(-6 * dt)) : (m - d) * (1 - Math.exp(-6 * dt)); px += bx * k; py += by * k; }
      if (g.over && d < 0.25) hold = Math.min(hold, clamp((d - 0.02) / 0.2, 0.1, 1));
    }
    const l = Math.hypot(px, py), cap = 1.2 * dt; if (l > cap) { px *= cap / l; py *= cap / l; }
    s.x += px; s.y += py; s.lx = s.x; s.ly = s.y; s.hold += ease(0.05, dt) * (hold - s.hold);
  }
}
