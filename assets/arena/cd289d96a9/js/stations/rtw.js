import { clamp, far, smooth } from './space.js';
const PAST = 0.94, TIME = 0.55;
export default function rtw(guide, stop) {
  const a = stop.via.at(-1), b = stop.stand, L = far(a, b), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, along = (x, y) => (x - a[0]) * ux + (y - a[1]) * uy, off = (x, y) => Math.abs(-(x - a[0]) * uy + (y - a[1]) * ux);
  const rails = [...guide.things.values()].filter((t) => t.group === 'rtw').map((t) => ({ t, s: along(...t.box.center_xy), up: true, v: 1, been: false })); let again = false; const me = { id: 'rtw', rails };
  return Object.assign(me, {
    step(dt) {
      const [x, y] = guide.robot, s = along(x, y), lane = off(x, y) < 0.42, away = rails.every((r) => far(guide.robot, r.t.box.center_xy) > 3.5);
      for (const r of rails) {
        if (lane && Math.abs(s - r.s) < 0.44) r.been = true; else if (!lane && Math.abs(s - r.s) < 0.44 || s < r.s - 0.44) r.been = false;
        if (r.up && r.been && s > r.s + PAST) { r.up = false; r.been = false; }
        if (!r.up && (away || again)) r.up = true;
        const want = r.up ? 1 : 0; if (r.v !== want && (r.v > want || guide.clear(r.t.box))) { r.v = clamp(r.v + Math.sign(want - r.v) * dt / TIME, 0, 1); guide.change(r.t.id, { progress: smooth(r.v) }); }
      }
      again = false;
    },
    route: (legs) => [...legs.slice(0, -1), ...[...new Set(rails.map((r) => +r.s.toFixed(2)))].sort((p, q) => p - q).map((s, i) => ({ to: [a[0] + ux * (i ? s : s - 0.35), a[1] + uy * (i ? s : s - 0.35)], pass: 0.28 })), legs.at(-1)],
    controls: () => [{ name: 'again', type: 'button', label: 'Again' }],
    control() { again = true; guide.go('rtw'); },
    busy: () => rails.some((r) => r.v !== (r.up ? 1 : 0)),
    readout() { const n = rails.filter((r) => r.up).length / 2; return `Rails still up ${n} of ${rails.length / 2}`; },
  });
}
