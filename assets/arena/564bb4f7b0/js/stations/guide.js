import { Body, along, barsAbove, blend, boxDist, boxGeom, clamp, clearance, close, copyBox, far, settleGoal } from './space.js';
import { Router } from '../motion/route.js';
export const DT = 1 / 60;
const PASS = 0.45;
const REPLAN = 0.25, OFTEN = 0.125, STILL = 0.15;
const KEEP = 0.5, HAND = 3.0;
const JUMP = 6, WALKIN = 2;
const DWELL = 6;
export class Guide {
  constructor({ walker, layout, behaviours = {}, speed = 0.9, bodies, points }) {
    this.body = new Body(bodies, points);
    this.walker = walker; this.layout = layout; this.speed = speed; this.t = 0; this.mode = 'rest'; this.goal = null; this.station = null; this.legs = null; this.epoch = 0;
    this.things = new Map(layout.structures.map((s) => [s.id, { id: s.id, group: s.group, movable: s.movable, box: copyBox(s.box), h: s.box.z_top - s.box.z_bottom, progress: 1, home: [...s.box.center_xy], moved: false }]));
    this.stops = layout.stations; this.ghosts = new Map(); this.changed = new Set(); this.on = {};
    this.now = new Float64Array(36); this.before = new Float64Array(36); this.dirty = true; this.sent = null; this.want = null; this.zone = { id: null, t: 0 }; this.lost = 0;
    this.areas = areas(layout);
    this.behaviours = new Map(); for (const s of this.stops) if (behaviours[s.id]) this.behaviours.set(s.id, behaviours[s.id](this, s));
    this.refresh(); this.reset(layout.start);
  }
  emit(name, ...a) { this.on[name]?.(...a); }
  reset({ x, y, yaw = 0 }) { this.walker.reset({ x, y, yaw }); this.now.set(this.walker.step(DT)); this.before.set(this.now); this.state = this.walker.state; this.sent = null; this.quiet = 1; this.epoch++; for (const b of this.behaviours.values()) b.enter?.(); }
  get boxes() { return [...this.things.values()].map((s) => (s.progress < 1 ? { ...s.box, z_top: s.box.z_bottom + s.h * s.progress } : s.box)); }
  refresh() { this.geoms = this.boxes.map(boxGeom).filter((g) => !g.skip); this.walker.setWorld({ boxes: this.boxes, bounds: this.layout.bounds }); this.routerOld = true; this.dirty = false; this.world = (this.world || 0) + 1; }
  plan(from, to) {
    const r = this.router ??= new Router(); if (this.routerOld) { r.setWorld({ boxes: this.boxes, bounds: this.layout.bounds }); this.routerOld = false; }
    return r.plan(from[0], from[1], to[0], to[1]);
  }
  change(id, { x, y, z, yaw, progress }) {
    const s = this.things.get(id), b = s.box; if (x !== undefined) b.center_xy = [x, y]; if (yaw !== undefined) b.yaw = yaw;
    if (z !== undefined) { b.z_top = z + s.h; b.z_bottom = z; } if (progress !== undefined) s.progress = clamp(progress, 0, 1);
    this.changed.add(id); this.dirty = true;
  }
  clear(box, keep = KEEP) { return boxDist(boxGeom(box), this.now[0], this.now[1]) >= keep; }
  get robot() { return [this.now[0], this.now[1]]; }
  grab(id, x, y) { const s = this.things.get(id); if (!s?.movable) return false; this.drag = { id, dx: s.box.center_xy[0] - x, dy: s.box.center_xy[1] - y, x: s.box.center_xy[0], y: s.box.center_xy[1], from: [...s.box.center_xy], waits: 0 }; if (this.mode === 'show' || (this.mode === 'cursor' && this.standing)) this.rest(); return true; }
  dragTo(x, y) { if (this.drag) { this.drag.x = x + this.drag.dx; this.drag.y = y + this.drag.dy; } }
  drop() { const d = this.drag; this.drag = null; if (!d) return; const s = this.things.get(d.id); if (far(d.from, s.box.center_xy) > 0.05) for (const b of this.behaviours.values()) b.drop?.(d.id); }
  slide(id, x, y, step) {
    const s = this.things.get(id), [px, py] = s.box.center_xy, [x0, y0, x1, y1] = this.layout.bounds, others = [...this.things.values()].filter((o) => o !== s && o.box.z_bottom < 0.5 && o.progress > 0.05).map((o) => boxGeom(o.box));
    x = clamp(x, x0 + 0.1, x1 - 0.1); y = clamp(y, y0 + 0.1, y1 - 0.1); const l = Math.hypot(x - px, y - py), k = Math.min(1, step / (l || 1)), dx = (x - px) * k, dy = (y - py) * k; if (l < 1e-4) return true;
    const was = this.robotGap(s.box);
    for (const [a, b] of [[dx, dy], [dx, 0], [0, dy]]) {
      if (Math.abs(a) + Math.abs(b) < 1e-5) continue; const box = { ...s.box, center_xy: [px + a, py + b] }, g = boxGeom(box), gap = this.robotGap(box);
      if ((gap < KEEP && gap < was) || others.some((o) => close(g, o, 0.03) && Math.hypot(g.x - o.x, g.y - o.y) < Math.hypot(px - o.x, py - o.y))) continue;
      this.change(id, { x: px + a, y: py + b }); return a === dx && b === dy;
    }
    return false;
  }
  robotGap(box) { return boxDist(boxGeom(box), this.now[0], this.now[1]); }
  get steerable() { return !this.drag && (this.mode === 'rest' || this.mode === 'show' || this.mode === 'cursor'); }
  get held() { return this.mode === 'held' || this.mode === 'route'; }
  rest() { this.setMode('rest'); this.legs = null; this.goal = null; this.want = null; this.sent = null; this.walker.setTarget(null); }
  setMode(m) { if (m === this.mode) return; const was = this.mode; this.mode = m; if (m !== 'route' && m !== 'tour') this.heading = null; if (was === 'tour') this.emit('tour', false); this.emit('mode', m); }
  point(x, y) { if (this.steerable) this.steer(x, y, 'cursor'); return this.steerable; }
  steer(x, y, mode) { this.setMode(mode); this.legs = null; this.raw = [x, y]; this.want = settleGoal(this.geoms, this.layout.bounds, x, y); this.goal = this.want; this.wantAt = this.t; }
  click(x, y, touch = false) { const hold = touch || this.steerable; this.steer(x, y, hold ? 'held' : 'cursor'); this.wantAt = -9; return hold; }
  show(points, invite = null) { this.setMode('show'); this.invite = invite; this.legs = points.map((p) => ({ to: p })); this.leg = 0; this.wait = 0.7; }
  stop(id) { return this.stops.find((s) => s.id === id); }
  legsFor(s) { const plain = [...s.via.map((p) => ({ to: p })), { to: s.stand, yaw: s.yaw }]; return this.behaviours.get(s.id)?.route?.(plain, s) ?? plain; }
  go(id, mode = 'route') { const s = this.stop(id); if (!s) return; this.start(this.legsFor(s), mode); this.heading = id; this.setStation(id); }
  start(legs, mode = 'route') { this.setMode(mode); this.legs = legs; this.leg = 0; this.wait = 0; this.want = null; this.aimAt(); }
  tour(on, from = 0) { if (!on) { if (this.mode === 'tour') this.rest(); return; } this.at = from; this.leisure = Math.max(0.1, (DWELL - Math.max(0, this.stops.length - 8) * 2.5) / this.stops.length); this.go(this.stops[from].id, 'tour'); this.emit('tour', true); }
  entry(id) {
    const s = this.stop(id), first = s.via[0] ?? s.stand, from = this.robot, P = this.plan(from, first).points; let L = 0; for (let i = 1; i < P.length; i++) L += far(P[i - 1], P[i]);
    if (L < JUMP) return null;
    for (const back of [WALKIN, 1.6, 2.4, 1.2, 2.9, 0.8]) {
      let left = back, i = P.length - 1; while (i > 0 && left > far(P[i - 1], P[i])) left -= far(P[i - 1], P[i--]); if (i < 1) continue;
      const [x, y] = P[i]; if (!barsAbove(this.geoms, x, y) && this.geoms.every((g) => !g.wall || boxDist(g, x, y) > 0.5)) { const q = P[Math.min(P.length - 1, i + 3)]; return { x, y, yaw: Math.atan2(q[1] - y, q[0] - x) }; }
    }
    return { x: first[0], y: first[1], yaw: s.yaw };
  }
  aimAt() {
    const l = this.legs?.[this.leg]; if (!l || !l.to) { l?.begin?.(); return; }
    this.goal = l.to; this.walker.setTarget({ x: l.to[0], y: l.to[1] }, { speed: l.speed ?? this.speed, ...(l.yaw !== undefined ? { yaw: l.yaw } : {}) }); this.sent = l.to; this.legT = 0; this.legD = 1e9;
  }
  walkLegs(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.aimAt(); return; }
    const l = this.legs[this.leg], s = this.state, last = this.leg === this.legs.length - 1; let done;
    if (l.run) done = l.run(dt);
    else {
      const d = far(this.robot, l.to); this.legT += dt; if (d < this.legD - 0.05) { this.legD = d; this.legT = 0; }
      const flow = last && this.mode === 'tour' && this.stops.length > 8 && this.at < this.stops.length - 1;
      done = !flow && (last || l.stop) ? s.arrived && (d < 0.3 || !s.reachable) : d < (flow ? 0.3 : l.pass ?? PASS); if (this.legT > 8) done = true;
    }
    if (!done) return;
    if (!last) { this.leg++; this.aimAt(); return; }
    this.legs = null; this.finished = this.t;
    if (this.mode === 'show') { this.setMode('rest'); if (this.invite) this.goal = this.invite; } else if (this.mode === 'tour') this.dwell = this.leisure; this.emit('arrive', this.heading);
  }
  step(dt = DT) {
    this.t += dt;
    if (this.drag) { const d = this.drag; d.waits = this.slide(d.id, d.x, d.y, HAND * dt) ? 0 : d.waits + dt; }
    for (const b of this.behaviours.values()) b.step?.(dt);
    if (this.dirty) { this.refresh(); if (this.want) { this.want = settleGoal(this.geoms, this.layout.bounds, ...this.raw); this.goal = this.want; } }
    if (this.legs) this.walkLegs(dt);
    else if (this.mode === 'tour') { if ((this.dwell -= dt) <= 0) { if (++this.at < this.stops.length) this.go(this.stops[this.at].id, 'tour'); else { this.setMode('route'); } } }
    else if (this.want) {
      const d = this.sent ? far(this.want, this.sent) : 9;
      if ((d >= REPLAN && this.t - (this.sentAt ?? -9) >= OFTEN) || (d > 0.01 && this.t - this.wantAt > STILL)) { this.walker.setTarget({ x: this.want[0], y: this.want[1] }, { speed: this.speed }); this.sent = this.want; this.sentAt = this.t; }
    }
    this.before.set(this.now); this.now.set(this.walker.step(dt)); this.state = this.walker.state;
    const P = this.state.path, end = P[P.length - 1], short = this.goal && this.sent && !this.state.reachable && far(end, this.sent) > 0.6; this.lost = short ? this.lost + dt : 0;
    this.quiet = far(end, this.robot) < 0.12 && this.state.speed < 0.1 ? this.quiet + dt : 0;
    this.place(dt);
    return this.now;
  }
  get blocked() { return this.lost > 0.35; }
  get standing() { return this.quiet > 0.2; }
  get idle() { return this.standing && !this.legs && !this.drag && !this.dirty && this.mode !== 'tour' && this.mode !== 'show' && (!this.want || !this.sent || far(this.want, this.sent) < 0.02) && ![...this.behaviours.values()].some((b) => b.busy?.()); }
  place(dt) {
    if (this.heading || this.mode === 'show' || this.mode === 'rest') return;
    const [x, y] = this.robot; let id = null, best = 1;
    for (const s of this.stops) { const line = [...s.via.slice(-1), s.stand], d = Math.min(line.length > 1 ? along(line, x, y)[0] / 0.9 : far([x, y], s.stand) / 0.9, this.areas[s.id] ? outside(this.areas[s.id], x, y) / 0.35 : 9); if (d < best) { best = d; id = s.id; } }
    if (id !== this.zone.id) this.zone = { id, t: 0 }; else this.zone.t += dt;
    if (id && this.zone.t > 0.35) this.setStation(id);
  }
  setStation(id) { if (id !== this.station) { this.station = id; this.emit('station', id); } }
  section(x, y) { let id = null, best = 1.2; for (const s of this.stops) { const a = this.areas[s.id]; const d = a ? outside(a, x, y) : far([x, y], s.stand); if (d < best) { best = d; id = s.id; } } return id; }
  frame(id) { const s = this.stop(id), v = this.behaviours.get(id)?.view, p = this.areas[id], a = p && v ? [Math.min(p[0], v[0]), Math.min(p[1], v[1]), Math.max(p[2], v[2]), Math.max(p[3], v[3])] : v ?? p; if (!s) return null; const all = [...s.via.slice(-1), s.stand], x = all.map((p) => p[0]), y = all.flatMap((p) => [p[1] - 0.35, p[1] + 0.35]); return [Math.min(a?.[0] ?? 99, ...x) - 0.1, Math.min(a?.[1] ?? 99, ...y) - 0.1, Math.max(a?.[2] ?? -99, ...x) + 0.15, Math.max(a?.[3] ?? -99, ...y) + 0.1]; }
  heads(id) { const s = this.stop(id); return s ? [...s.via.slice(-1).map(([x, y]) => [x - 0.3, y]), s.stand] : []; }
  ducking(ahead = 1.7) {
    const s = this.state; if (s.mode === 'duck') return true; if (this.standing || !s.modes) return false;
    for (let i = 1, l = 0; i < s.path.length && l < ahead; i++) { l += far(s.path[i - 1], s.path[i]); if (s.modes[i] === 'duck') return true; }
    return false;
  }
  room(x, y) { return clearance(this.geoms, x, y); }
  static blend = blend;
  pose(t, out) { return blend(this.before, this.now, t, out); }
  ghost(name, q, options) {
    let g = this.ghosts.get(name); if (!q) { if (g) g.on = false; return; }
    if (!g) this.ghosts.set(name, g = { a: new Float64Array(36), b: new Float64Array(36), on: false });
    if (g.on && g.epoch === this.epoch) g.a.set(g.b); else g.a.set(q); g.b.set(q); g.on = true; g.epoch = this.epoch; g.options = options;
  }
}
function areas(layout) {
  const out = {}, put = (id, x0, y0, x1, y1) => { const a = out[id] ??= [9e9, 9e9, -9e9, -9e9]; a[0] = Math.min(a[0], x0); a[1] = Math.min(a[1], y0); a[2] = Math.max(a[2], x1); a[3] = Math.max(a[3], y1); };
  for (const p of layout.print) { if (p.big) continue; if (p.kind === 'bar') put(p.group, p.x0, p.y0, p.x1, p.y1); else if (p.kind === 'text') put(p.group, p.x - 0.75 * p.em, p.y, p.x + 0.2 * p.em, p.y + 0.5 * p.em * p.text.length); }
  for (const s of layout.structures) { const [x, y] = s.box.center_xy, [a, b] = s.box.half_xy; put(s.group, x - a, y - b, x + a, y + b); }
  return out;
}
const outside = ([x0, y0, x1, y1], x, y) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
