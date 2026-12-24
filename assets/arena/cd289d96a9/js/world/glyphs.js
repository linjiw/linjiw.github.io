import { ShapeUtils, Vector2 } from '../../lib/three/three.module.min.js';
export async function loadGlyphs(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return new Glyphs(await r.json());
}
const area = (c) => { let a = 0; for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += c[j][0] * c[i][1] - c[i][0] * c[j][1]; return a / 2; };
const inside = (p, c) => {
  let on = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > p[1]) !== (c[j][1] > p[1]) && p[0] < (c[j][0] - c[i][0]) * (p[1] - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) on = !on;
  return on;
};
export class Glyphs {
  constructor(data) { this.data = data; this.cache = new Map(); }
  contours(font, char, tol = 0.0006) {
    const key = `${font}|${char}|${tol}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const f = this.data[font], g = f && f.g[char];
    if (!g) throw new Error(`no outline for "${char}" in ${font}`);
    const out = [];
    for (let n = 1; n < g.length; n++) {
      const raw = g[n], pts = [];
      let x = 0, y = 0;
      for (let i = 0; i < raw.length; i += 2) { const on = raw[i] & 1; x += (raw[i] - on) / 2; y += raw[i + 1]; pts.push([x / f.upm, y / f.upm, on]); }
      const full = [];
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; full.push(a); if (!a[2] && !b[2]) full.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1]); }
      const s = full.findIndex((p) => p[2]), poly = [], N = full.length;
      for (let i = 0; i < N; i++) {
        const p = full[(s + i) % N];
        if (p[2]) { poly.push([p[0], p[1]]); continue; }
        const a = full[(s + i - 1) % N], b = full[(s + i + 1) % N], sag = Math.hypot(a[0] - 2 * p[0] + b[0], a[1] - 2 * p[1] + b[1]) / 4, k = Math.max(2, Math.ceil(Math.sqrt(sag / tol)));
        for (let j = 1; j < k; j++) { const t = j / k, u = 1 - t; poly.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]); }
      }
      out.push(poly);
    }
    for (const c of out) { const hole = out.filter((d) => d !== c && inside(c[0], d)).length % 2 === 1; if (area(c) > 0 === hole) c.reverse(); c.hole = hole; }
    this.cache.set(key, out);
    return out;
  }
  line(font, text, tracking = 0, space = 0) {
    const f = this.data[font], glyphs = [];
    let x = 0, prev = '', x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const char of text) {
      if (!f.g[char]) throw new Error(`no outline for "${char}" in ${font}`);
      x += (f.k[prev + char] || 0) / f.upm;
      glyphs.push({ char, x });
      for (const c of this.contours(font, char)) for (const p of c) { x0 = Math.min(x0, x + p[0]); x1 = Math.max(x1, x + p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      x += f.g[char][0] / f.upm + tracking + (char === ' ' ? space : 0); prev = char;
    }
    return { glyphs, advance: x - tracking, x0, x1, y0, y1 };
  }
  faces(font, char, tol) {
    const key = `f${font}|${char}|${tol}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const all = this.contours(font, char, tol), points = [], faces = [];
    for (const outer of all.filter((c) => !c.hole)) {
      const holes = all.filter((c) => c.hole && inside(c[0], outer)), v = (c) => c.map((p) => new Vector2(p[0], p[1]));
      const base = points.length;
      for (const t of ShapeUtils.triangulateShape(v(outer), holes.map(v))) {
        const P = [outer, ...holes].flat(), [a, b, c] = t, s = (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[c][0] - P[a][0]) * (P[b][1] - P[a][1]);
        faces.push(s > 0 ? [base + a, base + b, base + c] : [base + a, base + c, base + b]);
      }
      points.push(...outer, ...holes.flat());
    }
    const r = { points, faces };
    this.cache.set(key, r);
    return r;
  }
  dot(font = 'display') {
    const c = this.contours(font, 'i').reduce((a, b) => (Math.max(...a.map((p) => p[1])) > Math.max(...b.map((p) => p[1])) ? a : b));
    const x = c.map((p) => p[0]), y = c.map((p) => p[1]), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: (x1 - x0 + y1 - y0) / 4 };
  }
}
