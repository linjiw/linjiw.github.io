import { along, clamp, far, pointAt } from './space.js';
import { COLOR, Dashes, Shape } from './marks.js';
const SPEED = 0.6, LEAD = 0.45;
const WEAK = 0.2, MOST = 0.56, FAR = 0.16, LONG = 0.8;
const AHEAD = 0.26;
const NEAR = 0.065, OFF = 0.12;
export default function lucid(guide, stop) {
  const from = stop.via.at(-1), side = Math.sign(stop.stand[1] - from[1]) || -1;
  const to = [stop.stand[0], from[1]], line = Array.from({ length: 31 }, (_, i) => [from[0] + (to[0] - from[0]) * i / 30, from[1]]), total = far(from, to);
  let on = false, at = 0, push = null, last = 0, marks = null; const me = { id: 'lucid', line, gap: 0, log: [], worst: 0 };
  const due = () => (me.log.length % 2 ? me.gap > OFF && guide.t - last > 0.55 : me.gap < NEAR && at > 0.2 && guide.t - last > 0.9);
  const run = {
    begin() { on = true; at = 0; push = null; last = guide.t - 9; me.log.length = me.worst = 0; },
    run(dt) {
      const [x, y] = guide.robot, [d, m] = along(line, x, y), p = pointAt(line, Math.min(total, m + LEAD)); me.gap = d; me.worst = Math.max(me.worst, d); at = Math.max(at, m);
      guide.goal = guide.sent = [p[0], p[1]]; guide.walker.setTarget({ x: p[0], y: p[1] }, { speed: SPEED });
      if (!push && me.log.length < 4 && at < total - (me.log.length % 2 ? 0.3 : 0.75) && due()) { const level = clamp(1 - d / WEAK, 0.12, 1); push = { level, t: 0 }; last = guide.t; me.log.push({ gap: d, level, x: x + AHEAD, y, t: guide.t }); }
      if (push) { push.t += dt; if (push.level > 0.5 ? d < FAR && push.t < LONG : push.t < 0.17) { const v = MOST * push.level, k = 1 - Math.exp(-6 * dt); guide.walker.push(0, side * v * k * (push.t < 0.05 ? 6 : 1.6)); } else push = null; }
      if (at < total - 0.25) return false;
      on = false; return true;
    },
  };
  return Object.assign(me, {
    view: [from[0] - 0.6, from[1] - 1.1, to[0], from[1] + 1.1],
    enter() { on = false; push = null; },
    route: (legs) => [...legs.slice(0, -1).map((l, i, a) => (i === a.length - 1 ? { ...l, pass: 0.22 } : l)), run, legs.at(-1)],
    step() { if (on && guide.heading !== 'lucid') on = false; },
    controls: () => [{ name: 'again', type: 'button', label: 'Walk it again' }],
    control() { guide.go('lucid'); },
    busy: () => on,
    readout() { const n = me.log.at(-1); return !n || guide.station !== 'lucid' ? '' : `Gap ${(100 * n.gap).toFixed(0)} cm: ${n.level > 0.5 ? 'firm' : 'gentle'} push`; },
    mount(stage) { new Dashes(stage).set(line); marks = { live: new Shape(stage, COLOR.plan), list: Array.from({ length: 4 }, () => [new Shape(stage, COLOR.plan), new Shape(stage, COLOR.ink)]) }; },
    draw() {
      if (!marks) return; const [x, y] = guide.robot, y0 = from[1];
      if (on && me.gap > 0.03) marks.live.bar([x + AHEAD, y0], [x + AHEAD, y], 0.03, clamp((me.gap - 0.03) / 0.03, 0, 1)); else marks.live.hide();
      marks.list.forEach(([bar, arrow], i) => {
        const n = me.log[i]; if (!n) { bar.hide(); arrow.hide(); return; }
        const a = clamp((guide.t - n.t) / 0.12, 0, 1), tip = y0 - side * 0.34, len = 0.16 + 0.62 * n.level, w = 0.022 + 0.03 * n.level;
        if (n.shown === a) return; n.shown = a; bar.bar([n.x, y0], [n.x, y0 + side * Math.max(0.03, n.gap)], 0.045, a); arrow.arrow([n.x, tip - side * len * a], [n.x, tip], w, 0.1 + 0.1 * n.level, 2.6 * w, a * (0.42 + 0.58 * n.level));
      });
    },
  });
}
