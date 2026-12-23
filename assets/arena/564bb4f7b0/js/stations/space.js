import { boxDist, boxGeom, LIMITS } from '../motion/route.js';
import { Skeleton } from '../motion/kin.js';
export { boxDist, boxGeom };
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const copyBox = (b) => ({ ...b, center_xy: [...b.center_xy], half_xy: [...b.half_xy] });
export function clearance(geoms, x, y, n = [0, 0]) {
  let d = 9; const t = [0, 0]; n[0] = n[1] = 0;
  for (const g of geoms) { if (!g.wall) continue; const e = boxDist(g, x, y, t); if (e < d) { d = e; n[0] = t[0]; n[1] = t[1]; } }
  return d;
}
const ROOM = 0.40, EXIT = 0.55;
export function settleGoal(geoms, bounds, x, y) {
  const [x0, y0, x1, y1] = bounds, inside = () => { x = clamp(x, x0, x1); y = clamp(y, y0, y1); }; inside();
  for (const g of geoms) {
    if (!g.over) continue;
    const dx = x - g.x, dy = y - g.y, u = g.c * dx + g.s * dy, v = -g.s * dx + g.c * dy, flat = g.hx <= g.hy, a = flat ? u : v, b = flat ? v : u, ha = flat ? g.hx : g.hy, hb = flat ? g.hy : g.hx;
    if (Math.abs(a) >= ha + EXIT || Math.abs(b) >= hb + 0.2) continue;
    const s = (a < 0 ? -1 : 1) * (ha + EXIT), U = flat ? s : b, V = flat ? b : s; x = g.x + g.c * U - g.s * V; y = g.y + g.s * U + g.c * V;
  }
  const n = [0, 0]; let best = -9, bx = x, by = y;
  for (let k = 0; k < 24; k++) {
    const c = clearance(geoms, x, y, n); if (c > best) { best = c; bx = x; by = y; } if (c >= ROOM) break;
    x += n[0] * (ROOM - c + 1e-3) * (k < 6 ? 1 : 0.5); y += n[1] * (ROOM - c + 1e-3) * (k < 6 ? 1 : 0.5); inside();
  }
  return [bx, by];
}
export function close(a, b, gap = 0) {
  if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + gap) return false;
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const u = (i / 4 - 1) * p.hx, v = (j / 4 - 1) * p.hy; if (boxDist(q, p.x + p.c * u - p.s * v, p.y + p.s * u + p.c * v) < gap) return true;
  }
  return false;
}
export function along(points, x, y) {
  let best = 1e9, at = 0, side = 0, L = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay, l = Math.hypot(dx, dy) || 1e-9, u = clamp(((x - ax) * dx + (y - ay) * dy) / (l * l), 0, 1), ex = x - ax - u * dx, ey = y - ay - u * dy, d = Math.hypot(ex, ey);
    if (d < best) { best = d; at = L + u * l; side = (dx * ey - dy * ex) / l; } L += l;
  }
  return [best, at, side];
}
export function pointAt(points, d) {
  for (let i = 1; i < points.length; i++) { const [ax, ay] = points[i - 1], [bx, by] = points[i], l = far(points[i - 1], points[i]); if (d <= l || i === points.length - 1) { const u = clamp(d / (l || 1e-9), 0, 1); return [ax + u * (bx - ax), ay + u * (by - ay), (bx - ax) / (l || 1), (by - ay) / (l || 1)]; } d -= l; }
  return [...points[0], 1, 0];
}
export class Body {
  constructor(bodies, points) { this.sk = new Skeleton(bodies); this.points = points; }
  hits(q, geoms) {
    const o = [0, 0, 0], r = { deep: 0, high: 0, count: 0 }, near = geoms.filter((g) => Math.hypot(g.x - q[0], g.y - q[1]) < g.r + 1); if (!near.length) return r;
    this.sk.forward(q);
    for (const [b, x, y, z] of this.points) { this.sk.point(b, x, y, z, o); for (const g of near) if (o[2] > g.z0) { const e = -boxDist(g, o[0], o[1]); if (e > 0) { r.high = Math.max(r.high, o[2] - g.z0); if (o[2] < g.z1) { r.count++; r.deep = Math.max(r.deep, e); } } } }
    return r;
  }
}
export function blend(a, b, t, out) {
  if (t >= 1) { out.set(b); return out; }
  let dot = 0; for (let i = 3; i < 7; i++) dot += a[i] * b[i]; const s = dot < 0 ? -1 : 1;
  for (let i = 0; i < 36; i++) out[i] = a[i] + t * ((i > 2 && i < 7 ? s * b[i] : b[i]) - a[i]);
  const l = Math.hypot(out[3], out[4], out[5], out[6]) || 1; for (let i = 3; i < 7; i++) out[i] /= l;
  return out;
}
export class Forecast {
  constructor(lead, rate = 15) { this.lead = lead; this.every = 1 / rate; this.out = new Float64Array(36); this.clear(); }
  clear() { this.a = this.b = null; this.t = 0; }
  step(walker, dt) {
    this.t += dt;
    if (!this.b || this.t >= this.every) { this.t = this.b ? this.t - this.every : 0; this.a = this.b ?? walker.forecast(this.lead); this.b = walker.forecast(this.lead + this.every); }
    return blend(this.a, this.b, clamp(this.t / this.every, 0, 1), this.out);
  }
}
export const barsAbove = (geoms, x, y, pad = 0.6) => geoms.some((g) => g.over && boxDist(g, x, y) < pad);
export const STAND = LIMITS.stand;
