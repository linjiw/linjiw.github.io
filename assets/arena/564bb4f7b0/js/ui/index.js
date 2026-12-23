import { labelHTML, idleHTML, stopHTML, sectionHTML } from './copy.js';
const TOGGLES = { whole: ['Whole page'], plan: ['Show the plan'], pause: ['Pause', 'Play'], tour: ['Take the tour', 'Stop the tour'] };
const FAILED = {
  webgl: 'This browser cannot draw the 3D page. Everything is written out below.',
  saver: 'Data saver is on, so the 3D page stays off. Everything is written out below.',
  lost: 'The 3D page stopped. Reload to start it again. Everything is written out below.',
  slow: 'This device draws the 3D page slowly. Everything is written out below.',
  other: 'The 3D page could not load. Everything is written out below.',
};
const typing = (el) => !!el?.closest?.('input, textarea, select, [contenteditable]');
export class UI {
  constructor(root, { profile, stations, honesty }) {
    this.root = root; this.doc = root.ownerDocument || root; this.stations = stations; this.profile = profile;
    this.handlers = {}; this.on_ = { whole: false, plan: false, pause: false, tour: false };
    this.station = undefined; this.ready = false; this.controls = []; this.controlKey = '';
    const $ = (s) => this.doc.querySelector(s);
    this.el = { stops: $('.stops ol'), copy: $('.slip .copy'), controls: $('.side .controls'), honesty: $('.side .honesty'), hint: $('.hint'),
      readout: $('.readout'), buttons: $('.buttons'), next: $('.next'), close: $('.close'), anyway: $('.anyway'), aloud: $('.aloud'), view: $('.view'), slip: $('.slip'), sections: $('.stations'), poster: $('.poster') };
    this.el.honesty.textContent = honesty;
    this.fillStations();
    this.setStation(null);
    this.listen();
    this.fit(); this.doc.fonts?.ready?.then(() => this.fit());
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  emit(name, ...args) { for (const fn of this.handlers[name] || []) fn(...args); }
  fillStations() {
    const { stops, sections } = this.el, ids = this.stations.map((s) => s.id).join();
    if ([...stops.querySelectorAll('a')].map((a) => a.dataset.id).join() !== ids) stops.innerHTML = this.stations.map(stopHTML).join('');
    if ([...sections.querySelectorAll('section')].map((e) => e.id).join() !== ids) sections.innerHTML = this.stations.map(sectionHTML).join('\n');
    this.stops = new Map([...stops.querySelectorAll('a')].map((a) => [a.dataset.id, a]));
  }
  listen() {
    const { stops, sections, buttons, next } = this.el;
    stops.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a || !this.ready || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); this.go(a.dataset.id);
    });
    sections.addEventListener('click', (e) => {
      const b = e.target.closest('.send'); if (!b || !this.ready) return;
      this.root.scrollIntoView({ block: 'start' }); this.go(b.dataset.id);
      this.stops.get(b.dataset.id)?.focus({ preventScroll: true });
    });
    buttons.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-toggle]'); if (b) this.flip(b.dataset.toggle);
    });
    next.addEventListener('click', () => this.step(1));
    this.el.close.addEventListener('click', () => this.flip('whole'));
    this.el.anyway.addEventListener('click', () => this.emit('anyway'));
    this.onKey = (e) => this.key(e);
    this.doc.addEventListener('keydown', this.onKey); this.doc.defaultView.addEventListener('resize', () => this.fit());
  }
  go(id) { this.say(''); this.reveal(); this.setGoing(id); this.emit('go', id); }
  reveal() { const b = this.el.view.getBoundingClientRect(), top = this.doc.querySelector('.bar').getBoundingClientRect(); if (b.top < Math.max(0, top.bottom) - 1 || b.bottom > this.doc.defaultView.innerHeight + 1) this.root.scrollIntoView({ block: 'start' }); }
  setGoing(id) { this.pending = id ?? undefined; this.markStops(); }
  step(by) {
    const n = this.stations.length, at = this.stations.findIndex((s) => s.id === (this.pending ?? this.last));
    this.go(this.stations[at < 0 ? (by > 0 ? 0 : n - 1) : (at + by + n) % n].id);
  }
  flip(name) { this.setToggle(name, !this.on_[name]); this.emit(name, this.on_[name]); }
  key(e) {
    if (!this.ready || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    const view = this.doc.defaultView, box = this.root.getBoundingClientRect();
    if (box.bottom < 0.4 * view.innerHeight) return;
    if (e.key === 'Escape') {
      const open = ['whole', 'tour', 'plan'].find((k) => this.on_[k]);
      if (open) { e.preventDefault(); this.flip(open); }
    } else if (/^[0-9]$/.test(e.key)) {
      const s = this.stations[(+e.key + 9) % 10];
      if (s) { e.preventDefault(); this.go(s.id); }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault(); this.step(e.key === 'ArrowRight' ? 1 : -1);
    }
  }
  setStation(id) {
    id ??= null; if (id === this.station) return;
    const first = this.station === undefined; this.station = id;
    if (first && id === null && this.el.copy.textContent.includes(this.profile.tagline)) return this.markStops();
    if (id !== null) { this.last = id; if (this.pending === id) this.pending = undefined; }
    const s = this.stations.find((q) => q.id === id), copy = this.el.copy;
    copy.innerHTML = s ? labelHTML(s) : idleHTML(this.profile);
    copy.classList.remove('fresh'); void copy.offsetWidth; copy.classList.add('fresh');
    this.setControls(id, []); this.markStops();
  }
  markStops() {
    for (const [id, a] of this.stops) {
      if (id === this.station) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      a.classList.toggle('pending', id === this.pending && id !== this.station);
    }
    const at = this.stations.findIndex((s) => s.id === (this.pending ?? this.last)), n = this.stations[(at + 1) % this.stations.length];
    this.el.next.setAttribute('aria-label', `Next: ${n.name}`);
  }
  setHint(text = '', at = null) {
    const e = this.el.hint; this.text(e, text || ''); const to = text && at ? `translate(${Math.round(at[0])}px, ${Math.round(at[1])}px)` : '';
    if (e.style.transform !== to) { e.style.transform = to; e.classList.toggle('there', !!to); }
  }
  setReadout(text = '') { this.text(this.el.readout, text || ''); }
  say(text = '') { this.text(this.el.aloud, text); }
  text(el, t) { if (el.textContent !== t) el.textContent = t; }
  setControls(id, list = []) {
    const box = this.el.controls, key = [id, ...list.map((c) => `${c.name}:${c.type}`)].join('|');
    if (key !== this.controlKey) {
      this.controlKey = key; box.textContent = '';
      this.controls = list.map((c) => this.makeControl(id, c)); box.append(...this.controls.map((c) => c.node));
      box.hidden = !list.length; this.fit();
    }
    list.forEach((c, i) => this.controls[i].update(c));
  }
  fit() {
    const { slip, copy, readout, controls } = this.el, side = slip.parentElement, over = () => copy.offsetHeight > slip.clientHeight - 4 - (controls.hidden || readout.textContent ? 0 : 48);
    side.classList.remove('tight', 'short'); if (over()) { side.classList.add('tight'); if (over()) side.classList.add('short'); }
  }
  makeControl(id, { name, type }) {
    const make = (tag, cls) => { const e = this.doc.createElement(tag); if (cls) e.className = cls; return e; };
    if (type === 'range') {
      const node = make('label', 'slide'), say = make('span'), input = make('input'), out = make('output'); input.type = 'range';
      const show = () => { out.textContent = input.value; };
      input.addEventListener('input', () => { show(); this.emit('control', id, name, +input.value); });
      node.append(say, input, out);
      return { node, update: (c) => {
        this.text(say, c.label);
        for (const k of ['min', 'max', 'step']) if (c[k] !== undefined && input.getAttribute(k) !== String(c[k])) input.setAttribute(k, c[k]);
        if (c.value !== undefined && +input.value !== +c.value && !input.matches(':active')) input.value = c.value;
        show();
      } };
    }
    const node = make('button'); node.type = 'button'; let on = false;
    node.addEventListener('click', () => {
      if (type === 'toggle') { on = !on; node.setAttribute('aria-pressed', on); }
      this.emit('control', id, name, type === 'toggle' ? on : true);
    });
    return { node, update: (c) => {
      this.text(node, c.label);
      if (type === 'toggle') { on = !!c.value; if (node.getAttribute('aria-pressed') !== String(on)) node.setAttribute('aria-pressed', on); }
    } };
  }
  setToggle(name, on) {
    this.on_[name] = on = !!on;
    const b = this.el.buttons.querySelector(`[data-toggle="${name}"]`), [off, other] = TOGGLES[name];
    if (other) this.text(b, on ? other : off); else b.setAttribute('aria-pressed', on);
  }
  setBusy(on) { this.root.setAttribute('aria-busy', !!on); }
  setReady() {
    if (this.ready) return; this.ready = true;
    this.root.classList.remove('failed'); this.root.classList.add('ready'); this.setBusy(false); this.showControls(true); this.el.anyway.hidden = true; this.setHint('');
  }
  fail(reason) {
    this.ready = false; this.root.classList.remove('ready'); this.root.classList.add('failed'); this.setBusy(false); this.showControls(false);
    this.pending = undefined; this.setStation(null); this.setReadout('');
    this.setHint(FAILED[reason] || FAILED.other); this.el.anyway.hidden = reason !== 'slow';
  }
  showControls(on) {
    this.el.buttons.hidden = !on;
    for (const b of this.el.sections.querySelectorAll('.send')) b.hidden = !on;
  }
  dispose() { this.doc.removeEventListener('keydown', this.onKey); this.handlers = {}; }
}
