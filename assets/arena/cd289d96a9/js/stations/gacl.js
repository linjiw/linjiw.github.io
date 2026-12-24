import { boxGeom, smooth } from './space.js';
import { Print } from './marks.js';
const OPEN = [0.90, 0.76, 0.62], MOVE = 0.5, SPEED = 0.75;
export default function gacl(guide, stop) {
  const gates = OPEN.map((want, i) => {
    const l = guide.things.get(`gate-${i + 1}-l`), r = guide.things.get(`gate-${i + 1}-r`), [x, y0] = l.box.center_xy, y1 = r.box.center_xy[1], [depth, half] = l.box.half_xy;
    return { l, r, x, y: (y0 + y1) / 2, sign: Math.sign(y0 - y1), depth, half, want, wide: OPEN[0], open: OPEN[0], move: null, from: 0, inside: null };
  }), me = { id: 'gacl', gates, passes: 0, get open() { return gates.map((g) => g.open); } };
  const put = (g, open) => { g.open = open; for (const [t, k] of [[g.l, g.sign], [g.r, -g.sign]]) guide.change(t.id, { x: g.x, y: g.y + k * (open / 2 + g.half) }); };
  const set = (g, open) => { if (g.wide !== open) { g.wide = open; g.move = { a: g.open, b: open, t: 0 }; } };
  let again = false, words = null;
  return Object.assign(me, {
    enter() { for (const g of gates) { g.inside = null; g.from = 0; } },
    step(dt) {
      const [rx, ry] = guide.robot;
      if (again) { again = false; me.passes = 0; for (const g of gates) set(g, OPEN[0]); }
      gates.forEach((g, i) => {
        const u = rx - g.x, mid = Math.abs(ry - g.y) < g.open / 2;
        if (!g.inside && mid && Math.abs(u) < g.depth && g.from) g.inside = { from: g.from, clean: true };
        if (g.inside && Math.abs(u) < g.depth + 0.4 && guide.body && guide.body.hits(guide.now, [boxGeom(g.l.box), boxGeom(g.r.box)]).deep > 0.005) g.inside.clean = false;
        if (Math.abs(u) > g.depth + 0.05) g.from = mid || Math.abs(u) > 0.6 ? Math.sign(u) : 0;
        if (g.inside && Math.abs(u) > g.depth + 0.08) { if (u > 0 && g.inside.from < 0 && g.inside.clean) { me.passes++; if (gates[i + 1]) set(gates[i + 1], gates[i + 1].want); } g.inside = null; }
        if (g.move && guide.clear(g.l.box) && guide.clear(g.r.box)) { g.move.t += dt / MOVE; put(g, g.move.a + (g.move.b - g.move.a) * smooth(g.move.t)); if (g.move.t >= 1) g.move = null; }
      });
    },
    route: (legs) => [...legs.slice(0, -1), ...gates.map((g) => ({ to: [g.x, g.y], speed: SPEED, pass: 0.3 })), { ...legs.at(-1), speed: SPEED }],
    controls: () => [{ name: 'again', type: 'button', label: 'Go again' }],
    control() { again = true; guide.go('gacl'); },
    busy: () => gates.some((g) => g.move),
    readout: () => `Gates ${gates.map((g) => g.open.toFixed(2)).join(', ')} m wide`,
    mount(stage) {
      words = gates.map((g) => {
        const type = (w) => new Print(stage, [{ kind: 'text', text: `${w.toFixed(2)} m`, x: 0, y: 0, em: 0.17, font: 'text', color: 'body' }], { x: g.x + g.depth - 0.02, y: g.y - 0.26 });
        const old = [g.l, g.r].map((t) => { const [cx, cy] = t.box.center_xy; return { kind: 'shape', half: 0.007, color: 'small', contours: stage.outline(t.id).map((c) => c.map((p) => [cx + p[0], cy + p[1]])) }; });
        return { was: type(OPEN[0]), now: g.want === OPEN[0] ? null : type(g.want), old: new Print(stage, old) };
      });
    },
    draw() { gates.forEach((g, i) => { const w = words?.[i], k = g.want === OPEN[0] ? 0 : (OPEN[0] - g.open) / (OPEN[0] - g.want); if (!w) return; w.was.show(k < 0.5); w.now?.show(k >= 0.5); w.old.show(k > 0.02); }); },
  });
}
