import { honesty, hints, stations as listed } from '../content/stations.js';
import extra from '../extras.js';
import { UI } from './ui/index.js';
const stations = extra ? [...extra.stations, ...listed] : listed;
const root = document.getElementById('arena'), canvas = document.getElementById('stage'), ui = new UI(root, { stations, honesty });
const small = matchMedia('(max-width: 44.9375em)'), narrow = small.matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, finger = matchMedia('(pointer: coarse)').matches;
const HERE = { mouse: 'Click the page to steer again.', whole: `${finger ? 'Tap' : 'Click'} a section to go there.`, calm: 'Click the page. The robot plans a way there.' };
const SLEEP = 60, INTRO = 0.3, OUT = 0.16, BACK = 0.24;
const text = document.getElementById('resume'), near = () => { text.dataset.near = ''; };
let gone = false, slow = 0;
const poster = document.querySelector('.poster img'), shown = new Promise((ok) => { const soon = () => requestAnimationFrame(() => setTimeout(ok)); if (document.hidden) ok(); else if (poster.complete) soon(); else { poster.onload = poster.onerror = soon; setTimeout(ok, 2000); } });
new IntersectionObserver((list, me) => { if (list.at(-1).isIntersecting) { near(); me.disconnect(); } }, { rootMargin: '-2px' }).observe(text);
if (navigator.connection?.saveData) ui.fail('saver');
else shown.then(() => { if (!canDraw()) return ui.fail('webgl'); document.head.append(document.getElementById('ahead').content); return start(); })
  .catch((e) => { gone = true; clearTimeout(slow); console.error(e); ui.fail(e?.message?.includes('WebGL') ? 'webgl' : 'load'); });
function canDraw() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } }
async function start() {
  ui.setBusy(true); slow = setTimeout(() => { ui.setHint('Loading the robot'); slow = setTimeout(() => ui.setHint('Still loading. Everything is written out below.'), 20000); }, 700);
  let early = null; const keep = (e) => { const b = canvas.getBoundingClientRect(); early = [e.clientX - b.left, e.clientY - b.top]; }; canvas.addEventListener('click', keep);
  const data = new URL('../data/', import.meta.url), motion = import('./motion/index.js'), db = motion.then((m) => m.loadMotion(data)); db.catch(() => {});
  const [{ Stage }, { Walker }, { Guide, DT, behaviours }, { makeLayout }] = await Promise.all([import('./stage/index.js'), motion, import('./stations/index.js'), import('./world/layout.js')]);
  const layout = makeLayout(extra, { column: narrow }); let up = false;
  const halt = (why) => { clearTimeout(slow); if (up && whole) setWhole(false); gone = true; ui.fail(why); };
  const resume = () => { gone = false; if (!up) return; ui.setReady(); told = ''; ui.setStation(guide.station); wake(); };
  const stage = new Stage(canvas, { layout, reducedMotion: calm, onLost: (what) => { if (what === 'restored') resume(); else halt('lost'); }, onSlow: () => halt('slow') });
  const [library] = await Promise.all([db, stage.load()]);
  const walker = new Walker(library, stage.bodies), guide = new Guide({ walker, layout, behaviours: { ...behaviours, ...extra?.behaviours }, bodies: stage.bodies, points: library.points });
  const parts = [...guide.behaviours.values()]; for (const b of parts) b.mount?.(stage);
  clearTimeout(slow); canvas.removeEventListener('click', keep);
  const q = new Float64Array(36), g = new Float64Array(36), shown = new Set(); let raf = 0, last = 0, fling = 0, left = 0, paused = false, plan = false, whole = false, fade = null, came = null, seen = true, awake = 0, live = 0, steps = 0, drawn = -1, world = -1;
  function sync(t) {
    for (const id of guide.changed) { const s = guide.things.get(id), b = s.box; stage.setStructure(id, { xy: b.center_xy, z: b.z_bottom, yaw: b.yaw, progress: s.progress }); } guide.changed.clear();
    stage.setPose(guide.pose(t, q));
    for (const [name, k] of guide.ghosts) { if (k.on) { stage.setGhost(name, mix(k, t), k.options); shown.add(name); } else if (shown.delete(name)) stage.setGhost(name, null); }
    stage.setGoal(guide.goal, { held: guide.held && (!guide.heading || !!guide.legs) });
    for (const b of parts) b.draw?.(stage);
    if (drawn === steps && world === guide.world) return; drawn = steps; world = guide.world;
    const ahead = guide.behaviours.get('clutter')?.preview, s = guide.state, going = !guide.standing || guide.legs, path = ahead ? ahead.points : going && guide.goal && s.path.length > 1 ? s.path : null, modes = ahead ? null : s.modes;
    stage.setPath(path, { modes }); stage.setHoops(path && !ahead ? hoops(path, modes, guide.geoms, plan) : null);
  }
  const mix = (k, t) => guide.constructor.blend(k.a, k.b, t, g);
  let framed = null;
  function look() {
    if (guide.mode === 'show' && guide.leg === 0 && guide.wait > 0 || !guide.touched) return;
    const r = guide.robot, d = guide.goal, own = guide.mode !== 'cursor' && guide.mode !== 'held', id = guide.mode === 'show' || guide.mode === 'rest' ? stations[0].id : guide.station, box = own && id ? guide.frame(id) : null, heads = box && [...guide.heads(id), ...(guide.heading ? [] : layout.opening.walk.slice(-1)), ...(came && guide.legs && !guide.leg ? [came] : [])];
    const out = box ? Math.max(box[0] - r[0], r[0] - box[2], box[1] - r[1], r[1] - box[3]) : 9; framed = box && out < (framed === id ? 1.2 : 0.3) ? id : null;
    const low = own && !calm && guide.ducking(); if (framed) { stage.follow({ robot: r, frame: box, heads, low }); return; }
    if (!d || calm) { stage.follow({ robot: r, goal: r, low }); return; }
    const l = Math.hypot(d[0] - r[0], d[1] - r[1]), k = Math.min(1, (narrow ? 2.6 : 5) / (l || 1)); stage.follow({ robot: r, goal: [r[0] + k * (d[0] - r[0]), r[1] + k * (d[1] - r[1])], low });
  }
  function frame(now) {
    raf = 0; const real = (now - last) / 1000, most = stage.patient ? 0.25 : 0.1, dt = Math.min(real, most); last = now; if (gone) return;
    if (!paused) { left += dt; if (left > most + 0.02) left = most + 0.02; while (left >= DT) { guide.step(DT); steps++; left -= DT; } }
    if (fade) dissolve(dt);
    if (fling && whole) { if (!stage.pan(fling * dt) || Math.abs(fling *= Math.exp(-3 * dt)) < 12) fling = 0; }
    look(); sync(paused ? 1 : left / DT); words(dt); stage.render(dt, real);
    awake = guide.idle && !guide.drag ? awake + dt : 0;
    if (seen && !document.hidden && awake < SLEEP && !gone) raf = requestAnimationFrame(frame);
  }
  function wake() { awake = 0; if (!raf && seen && !document.hidden && !gone) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function visit(id) {
    guide.touched = true; ui.setToggle('tour', false); if (paused) { paused = false; ui.setToggle('pause', false); } if (whole) setWhole(false);
    const at = guide.entry(id); came = at && [at.x, at.y]; if (!at) { fade = null; canvas.style.opacity = ''; guide.go(id); return; }
    guide.setStation(id); ui.setGoing(id); if (calm) { guide.reset(at); guide.go(id); stage.cut(); return; }
    fade = { id, at, t: 0, back: false };
  }
  function dissolve(dt) {
    fade.t += dt; if (!fade.back) { canvas.style.opacity = Math.max(0, 1 - fade.t / OUT); if (fade.t < OUT) return; guide.reset(fade.at); if (fade.tour) guide.tour(true); else guide.go(fade.id); stage.cut(); fade.back = true; fade.t = 0; return; }
    const k = Math.min(1, fade.t / BACK); canvas.style.opacity = k < 1 ? k : ''; if (k === 1) fade = null;
  }
  function setWhole(on) { whole = on; fling = 0; const fill = on && (narrow || stage.long()); if (root.classList.toggle('fill', fill)) ui.el.close.focus({ preventScroll: true }); else if (document.activeElement === ui.el.close) root.querySelector('[data-toggle="whole"]').focus({ preventScroll: true }); stage.resize(); stage.whole(on); ui.setToggle('whole', on); canvas.style.cursor = on ? 'pointer' : ''; hint.whole = on ? 3.5 : 0; }
  const hint = { intro: 0, done: false, steer: 0, moved: 0, whole: 0 }; let told = '', tick = 0;
  function beside() { const [a, b] = guide.goal ?? guide.robot, y = stage.project(a, b)[1], x = stage.project(a, b + layout.dot.r)[0], w = canvas.clientWidth, h = canvas.clientHeight; return [Math.max(16, Math.min(w - (narrow ? 210 : 400), x + 12)), Math.max(16, Math.min(h - 64, y - 20))]; }
  function words(dt) {
    live += dt; hint.steer -= dt; hint.whole -= dt;
    if (!hint.done && guide.mode === 'rest') hint.intro += dt;
    if (guide.heading || (guide.steered !== undefined && live - guide.steered > 2)) hint.done = true;
    const first = hint.intro > INTRO && !hint.done && !whole, here = (!finger || narrow) && !calm;
    if (guide.blocked) ui.setHint(hints.blocked, here ? beside() : null);
    else if (hint.whole > 0 && whole) ui.setHint(HERE.whole, root.classList.contains('fill') ? null : [8, canvas.clientHeight - 56]);
    else if (hint.steer > 0 && !whole) ui.setHint(HERE.mouse);
    else if (first) ui.setHint(finger ? hints.touch : calm ? HERE.calm : hints.cursor, here ? beside() : null);
    else ui.setHint('');
    if ((tick += dt) < 0.12) return; tick = 0;
    const b = guide.behaviours.get(guide.station), list = b?.controls?.() ?? [], key = guide.station + JSON.stringify(list); if (key !== told) { told = key; ui.setControls(guide.station, list); }
    ui.setReadout(whole ? '' : [b?.readout?.(), plan && planned()].filter(Boolean).join('\n'));
  }
  function planned() {
    const s = guide.state, c = guide.room(...guide.robot), say = { walk: 'walk', duck: 'duck', sidestep: 'arms in', stand: 'stand' }[s.mode] ?? s.mode, f = walker.s?.frame, k = walker.clipOf?.[Math.round(f)];
    return [`Posture    ${say}, head at ${s.top.toFixed(2)} m`, `Clearance  ${c > 2 ? 'over 2 m' : `${c.toFixed(2)} m`}`, Number.isInteger(k) && s.mode !== 'stand' ? `Recording  ${k + 1} of ${library.clips.length - 1}, at ${((f - library.clips[k]) / 25).toFixed(1).padStart(4)} s` : 'Recording  none, standing'].join('\n');
  }
  guide.on.station = (id) => { told = ''; ui.setStation(id); };
  guide.on.mode = (m) => { if (m === 'cursor' || m === 'held' || m === 'rest') ui.setGoing(null); ui.setToggle('tour', m === 'tour'); };
  guide.on.arrive = (id) => { ui.setGoing(null); hint.told = 0; if (id && guide.mode !== 'tour') ui.say(['The robot has arrived.', guide.behaviours.get(id)?.readout?.()].filter(Boolean).join(' ')); };
  ui.on('go', (id) => { visit(id); wake(); });
  ui.on('whole', (on) => { setWhole(on); wake(); });
  ui.on('plan', (on) => { plan = on; drawn = -1; wake(); });
  ui.on('pause', (on) => { paused = on; wake(); });
  ui.on('anyway', () => { stage.patient = true; resume(); });
  ui.on('tour', (on) => { if (!on) { if (fade) fade.tour = false; guide.tour(false); wake(); return; } const id = stations[0].id; visit(id); if (fade) fade.tour = true; else guide.tour(true); ui.setToggle('tour', true); wake(); });
  ui.on('control', (id, name, value) => { if (paused) { paused = false; ui.setToggle('pause', false); } if (whole) setWhole(false); guide.touched = true; guide.behaviours.get(id)?.control?.(name, value); told = ''; wake(); });
  let down = null, filled = false, shut = -1e9; const on = (type, fn, o) => canvas.addEventListener(type, fn, o), letter = (p) => p?.structure && guide.things.get(p.structure)?.movable ? p.structure : null;
  const steered = () => { guide.steered ??= live; guide.touched = true; };
  on('pointermove', (e) => {
    if (whole && down) { const dy = e.clientY - down.last, t = performance.now(); down.last = e.clientY; if (dy) { wake(); down.speed = 0.7 * (down.speed || 0) + 0.3 * 1000 * dy / Math.max(4, t - down.when); down.when = t; stage.pan(dy); } return; }
    if (e.pointerType === 'touch' && !guide.drag) return; wake();
    const p = stage.pick(e.clientX, e.clientY); if (!p || whole || fade) return;
    if (guide.drag) { const d = down.floor; guide.dragTo(d.x + (p.x - d.x) * 0.93, d.y + (p.y - d.y) * 0.93); return; }
    const over = letter(p); canvas.style.cursor = over ? 'grab' : ''; if (down || over) return;
    hint.moved += Math.hypot(e.movementX, e.movementY); if (hint.moved < 12) return;
    if (calm || paused) return;
    if (guide.point(p.x, p.y)) steered(); else if (!guide.legs && guide.mode !== 'tour' && hint.moved > 160) { hint.moved = 20; if (!hint.told || live - hint.told > 20) { hint.told = live; hint.steer = 4; } }
  });
  on('pointerdown', (e) => {
    filled = root.classList.contains('fill'); if (e.button) return; wake(); const p = stage.pick(e.clientX, e.clientY); if (!p) return; fling = 0; canvas.setPointerCapture(e.pointerId); down = { x: e.clientX, y: e.clientY, last: e.clientY, when: performance.now(), floor: p, t: performance.now() }; const id = !whole && !fade && letter(p); if (!id) return;
    if (paused) { paused = false; ui.setToggle('pause', false); } guide.grab(id, p.x, p.y); canvas.style.cursor = 'grabbing'; guide.touched = true;
  });
  const released = (e) => {
    const d = down; down = null; if (guide.drag) { guide.drop(); canvas.style.cursor = ''; wake(); return; } if (!d || e.type === 'pointercancel') return;
    if (whole && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) { fling = performance.now() - d.when < 60 ? d.speed : 0; wake(); return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 700) return; wake(); const p = stage.pick(e.clientX, e.clientY); if (!p || fade) return;
    if (whole) { const id = guide.section(p.x, p.y); if (id) visit(id); else setWhole(false); return; }
    if (paused) { paused = false; ui.setToggle('pause', false); } hint.steer = 0; steered(); guide.click(p.x, p.y, calm || e.pointerType === 'touch');
  };
  on('pointerup', released); on('pointercancel', released); on('lostpointercapture', (e) => { if (down) released({ type: 'pointercancel', pointerType: e.pointerType }); });
  on('touchstart', (e) => { const t = e.touches[0]; if (e.touches.length === 1 && !whole && letter(stage.pick(t.clientX, t.clientY))) e.preventDefault(); }, { passive: false });
  on('touchend', (e) => { if (filled && e.cancelable) e.preventDefault(); if (filled && !whole) shut = performance.now(); }, { passive: false });
  document.addEventListener('click', (e) => { if (e.detail && performance.now() - shut < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
  on('wheel', (e) => { if (whole && stage.pan(-e.deltaY)) { e.preventDefault(); wake(); } }, { passive: false });
  on('contextmenu', (e) => { if (finger) e.preventDefault(); });
  new ResizeObserver(() => { stage.resize(); wake(); }).observe(canvas);
  new IntersectionObserver((list) => { seen = list.at(-1).isIntersecting; if (seen) wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake); addEventListener('keydown', wake); addEventListener('pageshow', wake);
  const KEY = 'arena-stop'; let turn = 0;
  small.addEventListener('change', () => { clearTimeout(turn); turn = setTimeout(() => { if (small.matches === narrow || gone) return; try { sessionStorage.setItem(KEY, guide.station ?? ''); } catch {   } location.reload(); }, 500); });
  const kept = () => { try { const id = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return stations.some((s) => s.id === id) ? id : null; } catch { return null; } };
  if (small.matches !== narrow) { location.reload(); return; }
  sync(1); stage.render(0); await new Promise((ok) => requestAnimationFrame(ok));
  up = true; near(); if (!gone) ui.setReady(); canvas.setAttribute('data-live', '1'); const back = kept();
  if (!calm) guide.show(layout.opening.walk, layout.opening.invite);
  guide.touched = !calm; if (back) visit(back); else if (early) { const b = canvas.getBoundingClientRect(), p = stage.pick(early[0] + b.left, early[1] + b.top); if (p) { steered(); guide.click(p.x, p.y, true); } } wake();
  globalThis.arena = { guide, stage, ui, walker };
}
function hoops(path, modes, geoms, all) {
  const out = []; let since = 9, way = 0;
  for (let i = 1; i < path.length - 1 && out.length < 60; i++) {
    const [x, y] = path[i], [ax, ay] = path[i - 1], [bx, by] = path[Math.min(path.length - 1, i + 2)], l = Math.hypot(x - ax, y - ay), m = modes?.[i] ?? 'walk'; since += l; way += l;
    if (way < 0.45 || (m === 'walk' && !all) || since < (m === 'walk' ? 0.6 : 0.3)) continue; if (!all && way > 5) break; since = 0;
    let under = 9; if (m === 'duck') for (const g of geoms) if (g.over && Math.hypot(g.x - x, g.y - y) < g.r + 1) under = Math.min(under, g.z0);
    out.push({ x, y, yaw: Math.atan2(by - ay, bx - ax), halfWidth: m === 'sidestep' ? 0.27 : 0.36, top: Math.min(1.34, under - 0.04) });
  }
  return out;
}
