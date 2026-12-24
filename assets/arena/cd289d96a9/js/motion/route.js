export const LIMITS = {
  stand: 1.37,
  duck: 1.05,
  body: 0.235,
  free: 0.36,
  roomy: 0.55,
  overhang: 0.16,
};
const INF = 1e9;
export function boxGeom(b) {
  const yaw = b.yaw || 0;
  const g = { x: b.center_xy[0], y: b.center_xy[1], hx: b.half_xy[0], hy: b.half_xy[1], c: Math.cos(yaw), s: Math.sin(yaw), z0: b.z_bottom, z1: b.z_top };
  g.r = Math.hypot(g.hx, g.hy);
  g.over = g.z0 >= LIMITS.duck;
  g.skip = g.z0 >= LIMITS.stand || g.z1 < 0.03;
  g.wall = !g.over && !g.skip;
  return g;
}
export function boxDist(g, x, y, n) {
  const dx = x - g.x, dy = y - g.y, u = g.c * dx + g.s * dy, v = -g.s * dx + g.c * dy, a = Math.abs(u) - g.hx, b = Math.abs(v) - g.hy;
  const su = u < 0 ? -1 : 1, sv = v < 0 ? -1 : 1;
  let d, nu, nv;
  if (a > 0 && b > 0) { d = Math.hypot(a, b); nu = su * a / d; nv = sv * b / d; }
  else if (a > b) { d = a; nu = su; nv = 0; }
  else { d = b; nu = 0; nv = sv; }
  if (n) { n[0] = g.c * nu - g.s * nv; n[1] = g.s * nu + g.c * nv; }
  return d;
}
export class Router {
  constructor() { this.now = 0; this.setWorld({ boxes: [], bounds: [-8, -8, 8, 8] }); }
  setWorld({ boxes = [], bounds }) {
    this.boxes = boxes.map(boxGeom).filter((g) => !g.skip);
    this.walls = this.boxes.filter((g) => g.wall);
    this.bars = this.boxes.filter((g) => g.over);
    if (bounds) this.bounds = bounds.slice();
    const [x0, y0, x1, y1] = this.bounds;
    const res = this.res = Math.max(0.1, Math.sqrt((x1 - x0) * (y1 - y0) / 60000));
    const W = this.W = Math.max(2, Math.round((x1 - x0) / res)), H = this.H = Math.max(2, Math.round((y1 - y0) / res)), N = W * H;
    if (!this.N || this.N < N) {
      this.N = N;
      this.sub = new Float32Array(N * 9); this.clear = new Float32Array(N); this.ceil = new Float32Array(N); this.nx = new Float32Array(N); this.ny = new Float32Array(N);
      this.cost = new Float32Array(N); this.comp = new Int32Array(N); this.g = new Float32Array(N); this.from = new Int32Array(N); this.stamp = new Uint32Array(N); this.done = new Uint32Array(N);
      this.heap = new Int32Array(N * 4); this.key = new Float32Array(N * 4); this.tick = 0;
    }
    const { sub, clear, ceil, nx, ny, cost, comp } = this, R = LIMITS.roomy, o = res / 3;
    sub.fill(INF, 0, N * 9); ceil.fill(INF, 0, N);
    const cells = (g, m, f) => {
      const ex = Math.abs(g.c) * g.hx + Math.abs(g.s) * g.hy + m, ey = Math.abs(g.s) * g.hx + Math.abs(g.c) * g.hy + m;
      const i0 = Math.max(0, Math.floor((g.x - ex - x0) / res)), i1 = Math.min(W - 1, Math.floor((g.x + ex - x0) / res));
      const j0 = Math.max(0, Math.floor((g.y - ey - y0) / res)), j1 = Math.min(H - 1, Math.floor((g.y + ey - y0) / res));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * W + i, x0 + (i + 0.5) * res, y0 + (j + 0.5) * res);
    };
    for (const g of this.walls) cells(g, R + res, (n, x, y) => {
      const mid = boxDist(g, x, y);
      if (mid > R + res) return;
      for (let k = 0; k < 9; k++) {
        const d = k === 4 ? mid : boxDist(g, x + (k % 3 - 1) * o, y + ((k / 3 | 0) - 1) * o);
        if (d < sub[9 * n + k]) sub[9 * n + k] = d;
      }
    });
    for (const g of this.bars) cells(g, LIMITS.overhang, (n, x, y) => { if (g.z0 < ceil[n] && boxDist(g, x, y) < LIMITS.overhang) ceil[n] = g.z0; });
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
      let k = 4, c = sub[9 * n + 4];
      if (c < LIMITS.free) for (let m = 0; m < 9; m++) if (sub[9 * n + m] > c + 1e-6) { c = sub[9 * n + m]; k = m; }
      const x = x0 + (i + 0.5) * res + (k % 3 - 1) * o, y = y0 + (j + 0.5) * res + ((k / 3 | 0) - 1) * o;
      const edge = Math.min(x - x0, x1 - x, y - y0, y1 - y) + 0.12;
      if (edge < c) c = edge;
      clear[n] = c; nx[n] = x; ny[n] = y;
      if (c < LIMITS.body) { cost[n] = 0; continue; }
      let w = 1;
      if (c < LIMITS.roomy) w += 0.5 * (LIMITS.roomy - c) / (LIMITS.roomy - LIMITS.free);
      if (c < LIMITS.free) w += 1.2 * (LIMITS.free - c) / (LIMITS.free - LIMITS.body);
      if (ceil[n] < INF) w += 0.4 + 2 * (LIMITS.stand - ceil[n]);
      cost[n] = w;
    }
    comp.fill(0, 0, N);
    const st = this.heap; let id = 0;
    for (let s = 0; s < N; s++) {
      if (!cost[s] || comp[s]) continue;
      let top = 0; st[top++] = s; comp[s] = ++id;
      while (top) {
        const n = st[--top], i = n % W;
        if (i > 0 && cost[n - 1] && !comp[n - 1]) { comp[n - 1] = id; st[top++] = n - 1; }
        if (i < W - 1 && cost[n + 1] && !comp[n + 1]) { comp[n + 1] = id; st[top++] = n + 1; }
        if (n >= W && cost[n - W] && !comp[n - W]) { comp[n - W] = id; st[top++] = n - W; }
        if (n < N - W && cost[n + W] && !comp[n + W]) { comp[n + W] = id; st[top++] = n + W; }
      }
    }
    return this;
  }
  cell(x, y) {
    const i = Math.floor((x - this.bounds[0]) / this.res), j = Math.floor((y - this.bounds[1]) / this.res);
    return Math.max(0, Math.min(this.H - 1, j)) * this.W + Math.max(0, Math.min(this.W - 1, i));
  }
  clearance(x, y, n) {
    let d = LIMITS.roomy; const t = this._n || (this._n = [0, 0]);
    if (n) { n[0] = 0; n[1] = 0; }
    for (const g of this.walls) {
      const dx = x - g.x, dy = y - g.y, m = g.r + d;
      if (dx * dx + dy * dy > m * m) continue;
      const e = boxDist(g, x, y, n && t);
      if (e < d) { d = e; if (n) { n[0] = t[0]; n[1] = t[1]; } }
    }
    return d;
  }
  under(g) { const v = this.now - g.at < 0.12 && g.fall > 0.05 ? 0.32 * g.fall : 0; return v ? Math.max(Math.min(g.z0, LIMITS.duck + 0.01), g.z0 - v) : g.z0; }
  ceiling(x, y, pad = LIMITS.overhang) {
    let h = INF;
    for (const g of this.bars) if (g.z0 < h + 0.7 && boxDist(g, x, y) < pad) h = Math.min(h, this.under(g));
    return h;
  }
  nearest(x, y, comp, room) {
    let best = -1, bd = INF; const { W, H, nx, ny, cost, clear, res } = this;
    const ci = Math.max(0, Math.min(W - 1, Math.floor((x - this.bounds[0]) / res))), cj = Math.max(0, Math.min(H - 1, Math.floor((y - this.bounds[1]) / res)));
    for (let r = 0; r < Math.max(W, H); r++) {
      if (best >= 0 && (r - 1) * res > bd) break;
      for (let j = cj - r; j <= cj + r; j++) {
        if (j < 0 || j >= H) continue;
        const step = j === cj - r || j === cj + r ? 1 : 2 * r;
        for (let i = ci - r; i <= ci + r; i += step || 1) {
          if (i < 0 || i >= W) continue;
          const n = j * W + i;
          if (!cost[n] || (comp && this.comp[n] !== comp)) continue;
          const d = Math.hypot(nx[n] - x, ny[n] - y) + (room ? 1.5 * Math.max(0, LIMITS.free - clear[n]) : 0);
          if (d < bd) { bd = d; best = n; }
        }
      }
    }
    return best;
  }
  plan(sx, sy, tx, ty) {
    const { W, H, N, nx, ny, cost, g, from, stamp, done, heap, key, comp } = this;
    let s = this.cell(sx, sy); if (!cost[s]) s = this.nearest(sx, sy, 0, false);
    if (s < 0) return { points: [[sx, sy]], reachable: false, goal: [sx, sy] };
    let t = this.cell(tx, ty), gx = tx, gy = ty, reachable = true;
    const [x0, y0, x1, y1] = this.bounds, inside = tx > x0 && tx < x1 && ty > y0 && ty < y1;
    if (!inside || comp[t] !== comp[s] || this.clearance(tx, ty) < LIMITS.free - 0.02) {
      t = this.nearest(tx, ty, comp[s], true); gx = nx[t]; gy = ny[t]; reachable = Math.hypot(gx - tx, gy - ty) < 0.15;
    }
    if (s === t) return { points: [[sx, sy], [gx, gy]], reachable, goal: [gx, gy] };
    const k = ++this.tick, ti = t % W, tj = (t / W) | 0; let size = 0;
    const push = (n, f) => {
      if (size >= heap.length) return;
      let i = size++; while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= f) break; key[i] = key[p]; heap[i] = heap[p]; i = p; } key[i] = f; heap[i] = n;
    };
    const pop = () => {
      const top = heap[0], n = heap[--size], f = key[size]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && key[c + 1] < key[c]) c++; if (key[c] >= f) break; key[i] = key[c]; heap[i] = heap[c]; i = c; }
      key[i] = f; heap[i] = n; return top;
    };
    const h = (n) => { const a = Math.abs(n % W - ti), b = Math.abs(((n / W) | 0) - tj); return (a > b ? a + 0.4142 * b : b + 0.4142 * a) * 1.0001; };
    g[s] = 0; stamp[s] = k; from[s] = -1; push(s, h(s));
    while (size) {
      const n = pop(); if (done[n] === k) continue; done[n] = k; if (n === t) break;
      const i = n % W, j = (n / W) | 0, cn = cost[n];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= H) continue;
        const m = b * W + a, cm = cost[m]; if (!cm || done[m] === k) continue;
        if (di && dj && (!cost[n + di] || !cost[n + dj * W])) continue;
        const e = g[n] + (di && dj ? 1.4142 : 1) * 0.5 * (cn + cm);
        if (stamp[m] !== k || e < g[m]) { g[m] = e; stamp[m] = k; from[m] = n; push(m, e + h(m)); }
      }
    }
    const P = [[gx, gy]]; for (let n = from[t]; n >= 0 && n !== s; n = from[n]) P.push([nx[n], ny[n]]);
    P.push([sx, sy]); P.reverse();
    return { points: this.tighten(P), reachable, goal: [gx, gy] };
  }
  tighten(P) {
    const n = P.length, C = P.map((p) => this.clearance(p[0], p[1])), Z = P.map((p) => (this.ceiling(p[0], p[1]) < INF ? 1 : 0));
    const line = (a, b) => {
      let need = LIMITS.roomy, low = 0; for (let i = a; i <= b; i++) { if (i > a && i < b || i === b) need = Math.min(need, C[i]); low += Z[i]; }
      need = Math.min(0.42, need) - 0.01;
      const [x, y] = P[a], dx = P[b][0] - x, dy = P[b][1] - y, L = Math.hypot(dx, dy), m = Math.max(1, Math.ceil(L / 0.08)); let hit = 0;
      for (let i = 1; i < m; i++) {
        const px = x + dx * i / m, py = y + dy * i / m;
        if (this.clearance(px, py) < need) return false;
        if (!low && this.ceiling(px, py) < INF && ++hit) return false;
      }
      return true;
    };
    const K = [P[0]];
    for (let a = 0; a < n - 1;) {
      let step = 1, b = a + 1; while (b + step < n && line(a, b + step)) { b += step; step *= 2; }
      while (step >= 1) { if (b + step < n && line(a, b + step)) b += step; else step >>= 1; if (!step) break; }
      K.push(P[b]); a = b;
    }
    const S = [K[0].slice()];
    for (let i = 1; i < K.length; i++) { const [x, y] = K[i - 1], dx = K[i][0] - x, dy = K[i][1] - y, m = Math.max(1, Math.round(Math.hypot(dx, dy) / 0.1)); for (let j = 1; j <= m; j++) S.push([x + dx * j / m, y + dy * j / m]); }
    const v = [0, 0];
    if (S.length > 3) for (let it = 0; it < 24; it++) for (let i = 1; i < S.length - 1; i++) {
      const p = S[i], a = S[i - 1], b = S[i + 1]; let x = p[0] + 0.45 * ((a[0] + b[0]) / 2 - p[0]), y = p[1] + 0.45 * ((a[1] + b[1]) / 2 - p[1]);
      const c = this.clearance(x, y, v); if (c < 0.44) { const m = Math.min(0.02, 0.5 * (0.44 - c)); x += v[0] * m; y += v[1] * m; }
      p[0] = x; p[1] = y;
    }
    return S;
  }
}
