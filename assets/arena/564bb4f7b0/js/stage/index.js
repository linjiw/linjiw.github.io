import * as THREE from '../../lib/three/three.module.min.js';
import { loadGlyphs } from '../world/glyphs.js';
import { COLOR, Contacts, Hoops, INK, ORDER, PathLine, Printer, edgeGeometry, footprint, printGeometry, standingGeometry } from '../world/paper.js';
import { Robot, ghostMaterials, robotGeometry, robotMaterial, studio } from './robot.js';
const RAD = Math.PI / 180, FOV = 26, TAN = Math.tan(FOV / 2 * RAD);
const USUAL = 40 * RAD, DIP = 28 * RAD, HIGH = 90 * RAD;
const WALK = 11.5, NEAR = 8.6, CLOSE = 10.2;
const GLIDE = 0.42;
const GLASS = 0.7, VEIL = 0.72, FADE = 0.2;
const HEAD = 1.4;
const SMALL = 330;
const SLOW = 0.024, CRAWL = 0.08, PATIENCE = 3;
const SUN = [0.18, -0.62, 0.763];
const RISE = 1.4, HOP = 0.55;
const STEPS = [1.5, 1.25, 1, 0.75];
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
const settle = (half, dt) => 1 - Math.pow(0.5, dt / half);
const middle = (list) => { const v = [...list].sort((a, b) => a - b); return v[v.length >> 1]; };
const spring = (s, k, to, half, dt) => { const y = 2 * Math.LN2 / half, e = Math.exp(-y * dt), a = s[k] - to, b = (s[k + '_'] ?? 0) + a * y; s[k] = to + e * (a + b * dt); s[k + '_'] = e * ((s[k + '_'] ?? 0) - b * y * dt); return Math.abs(a) + 0.3 * Math.abs(s[k + '_']); };
export class Stage {
  constructor(canvas, { layout, reducedMotion = false, onLost = null, onSlow = null, assets = new URL('../../assets/', import.meta.url), maxDpr = 2 }) {
    this.canvas = canvas; this.layout = layout; this.still = reducedMotion; this.onLost = onLost; this.onSlow = onSlow; this.assets = assets;
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.setClearColor(INK.desk); renderer.info.autoReset = true;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 200); this.camera.matrixAutoUpdate = false;
    this.sun = new THREE.DirectionalLight('#fffaf0', 2.3); this.sun.castShadow = true;
    Object.assign(this.sun.shadow, { bias: -0.0005, normalBias: 0.022, radius: 3.2 });
    this.scene.add(this.sun, this.sun.target);
    this.top = Math.min(maxDpr, globalThis.devicePixelRatio || 1); this.steps = [this.top, ...STEPS.filter((s) => s < this.top)]; this.level = 0; this.watch = { sum: 0, n: 0, rest: 0.5, before: 0, done: false };
    this.robot = [layout.start.x, layout.start.y]; this.goal = null;
    this.view = { x: layout.opening.x, y: layout.opening.y, d: layout.opening.d, low: 0, whole: 0, on: false, opening: true, mid: null }; this.look = { frame: null, heads: null, low: false };
    const [, y0, , y1] = layout.paper, slim = this.slim = y1 - y0 < 8; this.side = slim ? 0 : 4.4; this.first = slim ? 7.0 : 2.6; this.az = (slim ? -6 : -12) * RAD;
    this.ball = { x: layout.dot.x, y: layout.dot.y, z: 0, fx: 0, fy: 0, tx: layout.dot.x, ty: layout.dot.y, t: 1, home: true, held: false, ring: 0 };
    this.standing = new Map(); this.ghosts = new Map(); this.dirty = true; this.lost = false; this.hoopFade = 0;
    this.tmp = { m: new THREE.Matrix4(), r: new THREE.Vector3(), u: new THREE.Vector3(), b: new THREE.Vector3(), p: new THREE.Vector3(), foot: [0, 0, 0] };
    this.onLoss = (e) => { e.preventDefault(); this.lost = true; this.onLost?.('lost'); };
    this.onBack = () => { this.lost = false; this.light(); this.dirty = true; this.onLost?.('restored'); };
    canvas.addEventListener('webglcontextlost', this.onLoss); canvas.addEventListener('webglcontextrestored', this.onBack);
    this.applyLevel(); this.resize();
  }
  async load(onProgress = () => {}) {
    const at = (name) => new URL(name, this.assets), json = async (name) => { const r = await fetch(at(name)); if (!r.ok) throw new Error(`${r.status} ${name}`); return r.json(); };
    const raw = async (name) => { const r = await fetch(at(name)); if (!r.ok) throw new Error(`${r.status} ${name}`); return r.arrayBuffer(); };
    const [glyphs, skeleton, lite, blob] = await Promise.all([loadGlyphs(at('glyphs.json')), json('robot.json'), json('g1-lite.json'), raw('g1-lite.bin')]); onProgress(0.8);
    this.glyphs = glyphs; this.bodies = skeleton.bodies;
    const { layout, scene } = this, printer = this.printer = new Printer(layout, SUN), [x0, y0, x1, y1] = layout.paper;
    const add = (geometry, material, order = 0, o = {}) => { const m = new THREE.Mesh(geometry, material); m.renderOrder = order; m.receiveShadow = true; Object.assign(m, o); scene.add(m); return m; };
    const floor = new THREE.PlaneGeometry(160, 160); floor.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); floor.setAttribute('ink', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    this.floor = add(floor, printer.floor, ORDER.floor);
    this.print = add(printGeometry({ print: layout.print.filter((p) => !p.hush && !p.big) }, glyphs), printer.type, ORDER.print);
    this.big = add(printGeometry({ print: layout.print.filter((p) => p.big) }, glyphs), printer.own(printer.mark), ORDER.print, { visible: false });
    this.hush = add(printGeometry({ print: layout.print.filter((p) => p.hush) }, glyphs), printer.own(printer.mark), ORDER.print);
    this.contacts = new Contacts(); scene.add(this.contacts.mesh);
    this.line = new PathLine(printer.path); this.line.mesh.material.uniforms.uTrim.value = layout.dot.r + 0.05; scene.add(this.line.mesh);
    this.hoops = new Hoops(printer.see); scene.add(this.hoops.mesh); this.hoops.mesh.receiveShadow = false; this.hoops.mesh.visible = false;
    const { r } = layout.dot;
    const disc = new THREE.CylinderGeometry(r, r, 1, 48).toNonIndexed(); disc.rotateX(Math.PI / 2); disc.translate(0, 0, 0.5);
    const n = disc.attributes.normal, ink = new Float32Array(3 * n.count); for (let i = 0; i < n.count; i++) ink.set(n.getZ(i) > 0.5 ? COLOR.goal : COLOR.goalSide, 3 * i); disc.setAttribute('ink', new THREE.BufferAttribute(ink, 3));
    this.dot = add(disc, printer.standing, 0, { castShadow: true });
    const circle = (r0, r1) => { const g = new THREE.RingGeometry(r0, r1, 64); g.setAttribute('ink', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => COLOR.plan).flat(), 3)); return add(g, printer.own(printer.mark), ORDER.path, { visible: false }); };
    this.ring = circle(r * 1.42, r * 1.42 + 0.024); this.spot = circle(0.42, 0.47);
    this.geometry = robotGeometry(lite, blob, skeleton.bodies.findIndex((b) => b.name === 'torso_link')); this.material = robotMaterial();
    this.hero = new Robot(this.bodies, this.geometry, [this.material]); this.hero.meshes[0].castShadow = this.hero.meshes[0].receiveShadow = true; scene.add(this.hero.group);
    this.light(); this.setBoxes(layout.structures);
    onProgress(0.9); this.jump = true; this.place(0); this.aim();
    if (this.renderer.compileAsync) await this.renderer.compileAsync(scene, this.camera);
    this.ready = this.dirty = true; onProgress(1);
    return this;
  }
  light() { this.env?.dispose(); this.env = studio(this.renderer); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.62; }
  setBoxes(structures) {
    for (const s of this.standing.values()) for (const m of [s.mesh, s.edge]) if (m) { this.scene.remove(m); m.geometry.dispose(); if (m.material !== this.printer.standing) m.material.dispose(); }
    this.standing.clear(); this.contacts.clear();
    for (let i = 0; i < 2; i++) this.contacts.add([Array.from({ length: 24 }, (_, k) => [0.11 * Math.cos(k * Math.PI / 12), 0.045 * Math.sin(k * Math.PI / 12)])], 0.11, 0.045, 0.06);
    const { r } = this.layout.dot; this.contacts.add([Array.from({ length: 32 }, (_, k) => [r * Math.cos(k * Math.PI / 16), r * Math.sin(k * Math.PI / 16)])], r, r, 0.05);
    for (const s of structures) {
      const b = s.box, grounded = b.z_bottom < 0.05, shape = footprint(s, this.glyphs), mesh = new THREE.Mesh(standingGeometry(s, this.glyphs, shape), grounded ? this.printer.standing : this.printer.own(this.printer.slab));
      mesh.castShadow = mesh.receiveShadow = true; this.scene.add(mesh); let edge = null;
      if (!grounded) { mesh.renderOrder = 30; edge = new THREE.Mesh(edgeGeometry(...b.half_xy, b.z_top - b.z_bottom), this.printer.own(this.printer.slab)); edge.renderOrder = 31; edge.visible = false; this.scene.add(edge); }
      this.standing.set(s.id, { id: s.id, movable: s.movable, mesh, shape: shape.contours, sinks: !!s.sinks, wide: s.wide ?? 0, x: b.center_xy[0], y: b.center_xy[1], hx: b.half_xy[0], hy: b.half_xy[1], yaw: b.yaw || 0, z: b.z_bottom, h: b.z_top - b.z_bottom, progress: 1, up: -1, moved: true, edge, veil: 0, line: s.line ?? null,
        cell: grounded ? this.contacts.add(shape.contours, b.half_xy[0], b.half_xy[1]) : -1 });
    }
    this.dirty = true;
  }
  outline(id) { return this.standing.get(id).shape; }
  setStructure(id, { xy, z, yaw, progress } = {}) {
    const s = this.standing.get(id); if (!s) return;
    if (xy) { s.x = xy[0]; s.y = xy[1]; } if (z !== undefined) s.z = z; if (yaw !== undefined) s.yaw = yaw; if (progress !== undefined) s.progress = clamp(progress, 0, 1);
    s.moved = this.dirty = true;
  }
  setPose(q) { if (this.hero?.pose(q)) { this.robot[0] = q[0]; this.robot[1] = q[1]; this.dirty = true; } }
  setGhost(name, q, { color = INK.plan, opacity = 0.35 } = {}) {
    let g = this.ghosts.get(name);
    if (!q) { if (g?.group.visible) { g.group.visible = false; this.dirty = true; } return; }
    if (!g) { g = new Robot(this.bodies, this.geometry, ghostMaterials()); g.tint = g.meshes[1].material.uniforms; const o = 10 + 2 * this.ghosts.size; g.meshes[0].renderOrder = o; g.meshes[1].renderOrder = o + 1; this.ghosts.set(name, g); this.scene.add(g.group); }
    if (g.color !== color || g.opacity !== opacity) { g.color = color; g.opacity = opacity; g.tint.uColor.value.set(...hex(color)); g.tint.uAlpha.value = opacity; this.dirty = true; }
    if (g.pose(q)) this.dirty = true;
  }
  setGoal(xy, { held = false } = {}) {
    const b = this.ball, home = !xy, x = home ? this.layout.dot.x : xy[0], y = home ? this.layout.dot.y : xy[1];
    if (x === b.tx && y === b.ty && held === b.held && home === b.home) return;
    if (Math.hypot(x - b.tx, y - b.ty) > 1.0 || home !== b.home) { b.fx = b.x; b.fy = b.y; b.t = this.still ? 1 : 0; b.span = Math.hypot(x - b.x, y - b.y); }
    b.tx = x; b.ty = y; b.home = home; b.held = held && !home; this.dirty = true;
  }
  setPath(points, { modes = null } = {}) { if (!points && !this.hasPath) return; this.hasPath = !!points; this.line.set(points, modes); this.dirty = true; }
  setHoops(list) { const on = !!list?.length; if (!on && !this.hasHoops) return; this.hasHoops = on; if (on) this.hoops.set(list); this.dirty = true; }
  follow({ robot, goal, frame = null, heads = null, low = false } = {}) { this.view.opening = !robot; this.goal = goal ?? null; if (robot) this.lead = robot; this.look.frame = frame; this.look.heads = heads; this.look.low = low; }
  whole(on) { if (this.view.on !== !!on) { this.view.on = !!on; if (on) this.view.mid = null; this.dirty = true; } if (this.still) this.view.whole = on ? 1 : 0; }
  cut() { this.jump = this.dirty = true; }
  pan(pixels) { const p = this.page; if (!p?.strip) return false; const was = p.mid; this.view.mid = clamp(p.mid - pixels * 2 * p.reach / this.height, p.first, p.last); p.mid = this.view.mid; this.dirty = true; return p.mid !== was; }
  axes(room = 0.93) {
    const el = USUAL, { az } = this, b = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)], r = [-Math.sin(az), Math.cos(az), 0], u = [b[1] * r[2] - b[2] * r[1], b[2] * r[0] - b[0] * r[2], b[0] * r[1] - b[1] * r[0]];
    return { b, r, u, kv: TAN * room, kh: TAN * room * this.width / this.height, dot: (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] };
  }
  corners([x0, y0, x1, y1], heads = null) { return [[x0, y0], [x0, y1], [x1, y0], [x1, y1], ...(heads ?? []).map(([x, y]) => [x, y, HEAD])]; }
  fit(see, least = 0) {
    const points = Array.isArray(see[0]) ? see : this.corners(see), { b, r, u, kv, kh, dot } = this.axes(); let h0 = Infinity, h1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y, z = 0] of points) { const p = [x, y, z]; const U = dot(p, r), V = dot(p, u), W = dot(p, b); h0 = Math.min(h0, U - kh * W); h1 = Math.max(h1, U + kh * W); v0 = Math.min(v0, V - kv * W); v1 = Math.max(v1, V + kv * W); }
    const cu = (h0 + h1) / 2, cv = (v0 + v1) / 2, rise = cv * u[2] / b[2], D = Math.max((h1 - h0) / (2 * kh), (v1 - v0) / (2 * kv), least - rise), d = D + rise;
    return { x: cu * r[0] + cv * u[0] + (D - d) * b[0], y: cu * r[1] + cv * u[1] + (D - d) * b[1], d };
  }
  above(view, points) {
    const { b, r, u, kv, kh, dot } = this.axes(0.97), end = this.layout.paper[2] + 0.3, x = end - view.d * (Math.cos(USUAL) - Math.sin(USUAL) / Math.tan(USUAL + FOV / 2 * RAD)); if (x >= view.x) return view;
    const seen = (x) => points.every((p) => { const v = [p[0] - x, p[1] - view.y, p[2] ?? 0], w = view.d - dot(v, b); return Math.abs(dot(v, r)) < kh * w && Math.abs(dot(v, u)) < kv * w; });
    for (let k = 0; k < 1; k += 0.05) { const at = mix(x, view.x, k); if (seen(at)) return { ...view, x: at }; }
    return view;
  }
  pick(clientX, clientY) {
    const b = this.canvas.getBoundingClientRect(), a = this.width / this.height, m = this.camera.matrixWorld.elements;
    const u = (((clientX - b.left) / b.width) * 2 - 1) * TAN * a, v = (1 - ((clientY - b.top) / b.height) * 2) * TAN;
    const dx = m[0] * u + m[4] * v - m[8], dy = m[1] * u + m[5] * v - m[9], dz = m[2] * u + m[6] * v - m[10], ox = m[12], oy = m[13], oz = m[14];
    if (dz > -1e-3) return null;
    let near = -oz / dz, structure = null;
    for (const s of this.standing.values()) {
      if (s.up < 0.02) continue;
      const c = Math.cos(s.yaw), d = Math.sin(s.yaw), px = ox - s.x, py = oy - s.y;
      const O = [c * px + d * py, -d * px + c * py, oz], D = [c * dx + d * dy, -d * dx + c * dy, dz], lo = [-s.hx, -s.hy, s.z * s.up], hi = [s.hx, s.hy, (s.z + s.h) * s.up]; let t0 = 0, t1 = near;
      for (let k = 0; k < 3; k++) { const i = 1 / (Math.abs(D[k]) < 1e-9 ? 1e-9 : D[k]), p = (lo[k] - O[k]) * i, q = (hi[k] - O[k]) * i; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
      if (t0 < t1) { near = t0; structure = s.id; }
    }
    const t = -oz / dz;
    return { x: ox + dx * t, y: oy + dy * t, structure };
  }
  project(x, y, z = 0) {
    const p = this.tmp.p.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse), a = this.width / this.height;
    return [(p.x / (-p.z * TAN * a) + 1) / 2 * this.width, (1 - p.y / (-p.z * TAN)) / 2 * this.height];
  }
  resize() {
    const w = Math.max(1, this.canvas.clientWidth || this.canvas.width), h = Math.max(1, this.canvas.clientHeight || this.canvas.height);
    if (w === this.width && h === this.height && this.dpr === this.renderer.getPixelRatio()) return;
    if (w !== this.width || h !== this.height) this.jump = true;
    this.width = w; this.height = h;
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false); this.dirty = true;
  }
  applyLevel() {
    this.dpr = this.steps[this.level];
    const m = this.sun.shadow, map = this.level < 2 ? 2048 : 1024; if (m.mapSize.x !== map) { m.mapSize.set(map, map); m.map?.dispose(); m.map = null; }
    this.dirty = true;
  }
  render(dt = 1 / 60, real = dt) {
    if (!this.ready || this.lost) return false;
    const step = Math.min(dt, 0.1), busy = this.place(step);
    if (!busy && !this.dirty) { this.watch.sum = this.watch.n = 0; this.live = false; return false; }
    this.dirty = false; this.aim();
    this.renderer.render(this.scene, this.camera);
    if (this.live) this.pace(real); this.live = true;
    return true;
  }
  place(dt) {
    const v = this.view, L = this.layout, still = this.still || this.jump; let busy = false;
    const W = v.on ? 1 : 0; if (v.whole !== W) { v.whole = this.still ? W : clamp(v.whole + Math.sign(W - v.whole) * dt / RISE, 0, 1); busy = true; }
    const T = this.wanted();
    if (still) { if (Math.abs(v.x - T.x) + Math.abs(v.y - T.y) + Math.abs(v.d - T.d) + Math.abs(v.low - T.low) > 1e-6) busy = true; Object.assign(v, T, { x_: 0, y_: 0, d_: 0, low_: 0 }); this.jump = false; }
    else { const far = spring(v, 'x', T.x, GLIDE, dt) + spring(v, 'y', T.y, GLIDE, dt) + 0.3 * spring(v, 'd', T.d, 1.3 * GLIDE, dt) + 3 * spring(v, 'low', T.low, 1.1 * GLIDE, dt); if (far > 3e-3) busy = true; }
    for (const s of this.standing.values()) {
      const lag = 0.35 * Math.min(1, Math.abs(s.x - v.x) / 9), up = s.progress * (1 - ease((v.whole - 0.05 - lag) / 0.55));
      if (s.edge) { const G = this.under(s) && v.whole === 0 ? 1 : 0; if (s.veil !== G) { s.veil = this.still ? G : clamp(s.veil + Math.sign(G - s.veil) * dt / FADE, 0, 1); s.moved = true; } }
      if (up === s.up && !s.moved && !(s.sinks && v.whole !== s.seen)) continue; s.seen = v.whole;
      s.up = up; s.moved = false; busy = true;
      if (s.edge) { const m = s.mesh.material, k = ease(s.veil); m.uniforms.uAlpha.value = 1 - VEIL * k; m.depthWrite = k === 0; s.edge.visible = k > 0; s.edge.material.uniforms.uAlpha.value = k; s.edge.position.set(s.x, s.y, s.z); s.edge.rotation.z = s.yaw; }
      const line = s.line ? 1 - (s.progress ? up / s.progress : 1) : 0, X = mix(s.x, s.line?.[0] ?? 0, line), Y = mix(s.y, s.line?.[1] ?? 0, line), yaw = s.yaw * (1 - line);
      const size = s.sinks ? 1 - ease((v.whole - 0.45) / 0.5) : 1, long = s.wide ? mix(1, s.wide / s.hy, line) : 1;
      s.mesh.position.set(X, Y, s.z * up); s.mesh.rotation.z = yaw; s.mesh.scale.set(size, size * long, Math.max(s.h * up, 5e-4)); s.mesh.visible = size > 0; s.mesh.castShadow = up > 0.01;
      if (s.cell >= 0) this.contacts.place(s.cell, X, Y, yaw, s.hx, s.hy, Math.min(1, s.h * up / 0.12));
    }
    const b = this.ball;
    if (b.t < 1) { b.t = Math.min(1, b.t + dt / HOP); const e = ease(b.t); b.x = mix(b.fx, b.tx, e); b.y = mix(b.fy, b.ty, e); b.z = Math.min(1.1, 0.35 + 0.16 * b.span) * 4 * b.t * (1 - b.t); busy = true; }
    else if (b.x !== b.tx || b.y !== b.ty) { const k = settle(0.03, dt); b.x += (b.tx - b.x) * k; b.y += (b.ty - b.y) * k; b.z = 0; if (Math.abs(b.x - b.tx) + Math.abs(b.y - b.ty) < 1e-3 || this.still) { b.x = b.tx; b.y = b.ty; } busy = true; }
    const flat = b.t === 1 ? (b.home ? 0 : clamp((Math.hypot(b.x - this.robot[0], b.y - this.robot[1]) - 0.35) / 0.4, 0, 1)) : 1;
    const back = ease((v.whole - 0.2) / 0.7), bx = mix(b.x, L.dot.x, back), by = mix(b.y, L.dot.y, back);
    this.dot.position.set(bx, by, b.z); this.dot.scale.z = 0.003 + 0.027 * flat * (1 - back);
    this.contacts.place(2, bx, by, 0, L.dot.r, L.dot.r, 0.8 * flat * (1 - back) * clamp(1 - b.z / 0.4, 0, 1));
    const R = b.held ? 1 : 0; if (b.ring !== R) { b.ring = this.still ? R : clamp(b.ring + Math.sign(R - b.ring) * dt / 0.15, 0, 1); busy = true; }
    this.ring.visible = b.ring > 0 && back < 1; if (this.ring.visible) { this.ring.position.set(b.x, b.y, 0.003); this.ring.scale.setScalar(1.25 - 0.25 * b.ring); this.ring.scale.z = 1; this.ring.material.uniforms.uAlpha.value = b.ring * (1 - back); }
    const H = this.hasHoops ? 1 : 0; if (this.hoopFade !== H) { this.hoopFade = this.still ? H : clamp(this.hoopFade + Math.sign(H - this.hoopFade) * dt / 0.2, 0, 1); busy = true; }
    this.hoops.mesh.visible = this.hoopFade > 0; this.printer.see.uniforms.uAlpha.value = this.hoopFade * (1 - ease(v.whole * 1.6));
    const flatness = ease((v.whole - 0.3) / 0.7); if (flatness !== this.flatness) { this.flatness = flatness; this.printer.type.uniforms.uWhole.value = this.slim ? 0 : flatness; this.hush.material.uniforms.uAlpha.value = this.slim ? 1 : 1 - flatness; this.hush.visible = this.slim || flatness < 1; this.big.material.uniforms.uAlpha.value = flatness; this.big.visible = flatness > 0; this.printer.fold.value = flatness; this.spot.material.uniforms.uAlpha.value = flatness; this.spot.visible = flatness > 0; this.hero.meshes[0].castShadow = flatness < 0.5; }
    this.spot.position.set(this.robot[0], this.robot[1], 0.004);
    this.shoes();
    return busy;
  }
  wanted() {
    const L = this.layout, r = this.lead ?? this.robot, g = this.goal ?? r, { frame, low } = this.look, { slim } = this, band = slim ? this.fit([-1.8, -2.75, 1.6, 2.75], WALK) : null;
    if (this.view.opening) { const o = L.opening, f = this.fit(o.see); return f.d > o.d ? { ...f, low: 0 } : { x: o.x, y: o.y, d: o.d, low: 0 }; }
    if (low && !this.still) return { x: r[0] + 0.35, y: slim ? 0.7 * r[1] : r[1], d: slim ? 0.8 * band.d : NEAR, low: 1 };
    if (frame) { const see = this.corners(slim ? [frame[0], -2.75, frame[2], 2.75] : frame, this.look.heads); return { ...this.above(this.fit(see, slim ? band.d : CLOSE), see), low: 0 }; }
    const x = clamp(0.65 * r[0] + 0.35 * g[0], this.first, L.paper[2] - 2.2);
    return slim ? { x, y: band.y, d: band.d, low: 0 } : { x, y: clamp(0.65 * r[1] + 0.35 * g[1], -this.side, this.side), d: Math.max(WALK, this.fit([-2, -3, 2, 3]).d), low: 0 };
  }
  under(s) {
    const near = (x, y) => { const c = Math.cos(s.yaw), d = Math.sin(s.yaw), p = x - s.x, q = y - s.y; return Math.hypot(Math.max(0, Math.abs(c * p + d * q) - s.hx), Math.max(0, Math.abs(-d * p + c * q) - s.hy)) < GLASS; };
    if (near(this.robot[0], this.robot[1])) return true;
    for (const g of this.ghosts.values()) if (g.group.visible && near(g.q[0], g.q[1])) return true;
    return false;
  }
  shoes() {
    if (!this.hero.group.visible) return;
    const k = this.hero.kin, o = this.tmp.foot;
    for (let i = 0; i < 2; i++) {
      const f = this.hero.feet[i]; k.point(f, 0.035, 0, -0.03, o); const x = o[0], y = o[1], z = o[2]; k.point(f, 0.135, 0, -0.03, o);
      this.contacts.place(i, x, y, Math.atan2(o[1] - y, o[0] - x), 0.11, 0.045, 1.15 * clamp(1 - (z - 0.005) / 0.09, 0, 1));
    }
  }
  long() { const [x0, y0, x1, y1] = this.layout.paper, wide = (y1 - y0) / (x1 - x0) / 1.06 * this.height; return wide < SMALL && wide < 0.8 * this.width; }
  aim() {
    const v = this.view, L = this.layout, w = this.width, h = this.height, a = w / h, e = ease(v.whole), { r, u, b, m } = this.tmp, [x0, y0, x1, y1] = L.paper;
    const long = (x1 - x0) * 1.06 / (2 * TAN), across = (y1 - y0) * 1.06 / (2 * TAN * a);
    const strip = this.long(), page = strip ? 1.03 * across : Math.max(long, across), reach = page * TAN, first = x0 + reach - 0.5, last = x1 - reach + 0.5, mid = strip ? clamp(v.mid ?? first, first, last) : (x0 + x1) / 2;
    this.page = { strip, reach, first, last, mid };
    const x = mix(v.x, mid, e), y = mix(v.y, (y0 + y1) / 2, e), d = v.d * Math.pow(page / v.d, e), el = mix(mix(USUAL, DIP, v.low), HIGH, e), az = mix(this.az, 0, e);
    b.set(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)); r.set(-Math.sin(az), Math.cos(az), 0); u.crossVectors(b, r);
    m.makeBasis(r, u, b).setPosition(x + d * b.x, y + d * b.y, d * b.z); this.camera.matrix.copy(m); this.camera.matrixWorldNeedsUpdate = true;
    if (this.camera.aspect !== a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); } this.camera.updateMatrixWorld(true);
    const cam = this.sun.shadow.camera, half = clamp(0.62 * v.d * Math.max(0.75, Math.min(1.15, a)), 7, 11), size = this.sun.shadow.mapSize.x, texel = 2 * half / size;
    if (cam.right !== half) { cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.near = 1; cam.far = 40; cam.updateProjectionMatrix(); this.sun.shadow.radius = 3.2 * (size / 2048) * (8 / half); }
    const s = SUN, X = v.x - 0.4, Y = v.y, n = Math.hypot(s[0], s[1]), ax = -s[1] / n, ay = s[0] / n, bx = -s[2] * ay, by = s[2] * ax;
    const p = Math.round((ax * X + ay * Y) / texel) * texel, q = Math.round((bx * X + by * Y) / texel) * texel, D = ax * by - ay * bx, gx = (p * by - q * ay) / D, gy = (q * ax - p * bx) / D;
    this.sun.target.position.set(gx, gy, 0); this.sun.position.set(gx + 20 * s[0], gy + 20 * s[1], 20 * s[2]);
  }
  pace(t) {
    const w = this.watch, last = this.steps.length - 1, set = (level) => { this.level = level; w.rest = 0.5; this.applyLevel(); this.resize(); }; if (w.done || t > 2) return;
    if (w.rest > 0) { w.rest -= t; return; }
    (w.list ??= []).push(t); w.sum += t; w.n++; const crawls = w.n >= 6 && middle(w.list) > CRAWL; if (w.n < 40 && !crawls) return;
    const took = w.sum; t = middle(w.list); w.sum = w.n = w.list.length = 0; this.frame = t;
    if (crawls) {
      if (this.level < last) { w.climb = this.level; w.before = 0; set(last); return; }
      if ((w.crawl = (w.crawl ?? 0) + took) > PATIENCE && !this.patient) { w.crawl = 0; this.onSlow?.(); } return;
    }
    w.crawl = 0;
    if (w.climb !== undefined) {
      if (w.up && t > SLOW) { set(this.level + 1); w.done = true; } else if (t < SLOW - 0.004 && this.level > w.climb) { w.up = true; set(this.level - 1); } return;
    }
    if (w.before) { if (t > 0.93 * w.before) { if (++w.vain > 1) { set(w.from); w.done = true; return; } } else w.from = this.level; w.before = 0; }
    if (t > SLOW && this.level < last) { w.vain ??= 0; w.from ??= this.level; w.before = t; set(this.level + 1); }
  }
  stats() { const r = this.renderer.info.render; return { calls: r.calls, triangles: r.triangles, dpr: this.dpr, level: this.level, shadow: this.sun.shadow.mapSize.x, frameMs: this.frame ? 1000 * this.frame : null }; }
  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.onLoss); this.canvas.removeEventListener('webglcontextrestored', this.onBack);
    this.ready = false; this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const g of this.ghosts.values()) { g.dispose(); g.meshes.forEach((m) => m.material.dispose()); }
    this.hero?.dispose(); this.contacts?.dispose(); this.printer?.dispose(); this.material?.dispose(); for (const m of [this.ring, this.spot, this.hush, this.big]) m?.material.dispose(); for (const s of this.standing.values()) if (s.edge) { s.mesh.material.dispose(); s.edge.material.dispose(); } this.env?.dispose(); this.sun.shadow.map?.dispose(); this.renderer.dispose();
  }
}
const hex = (c) => { const n = typeof c === 'number' ? c : parseInt(c.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
