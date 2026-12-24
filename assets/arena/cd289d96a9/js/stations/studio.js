import { Forecast, clamp, far } from './space.js';
export const AHEAD = 1.0;
export default function studio(guide, stop) {
  const f = new Forecast(AHEAD, 12); let epoch = 0, seen = 0; const me = { id: 'studio', apart: 0 };
  return Object.assign(me, {
    step(dt) {
      const on = guide.station === 'studio' && far(guide.robot, stop.stand) < 7.5 && !guide.drag;
      if (!on || epoch !== guide.epoch) { f.clear(); epoch = guide.epoch; if (!on) { seen = 0; guide.ghost('ahead', null); return; } }
      if (guide.standing && seen <= 0) { f.clear(); guide.ghost('ahead', null); me.apart = 0; return; }
      const q = f.step(guide.walker, dt); me.apart = far(q, guide.now); seen = clamp(seen + (me.apart > 0.22 ? dt : -dt) / 0.3, 0, 1);
      guide.ghost('ahead', seen > 0 ? q : null, { color: '#1e5ba8', opacity: 0.34 * seen });
    },
    readout: () => (seen > 0.5 ? `The blue copy is ${AHEAD.toFixed(0)} s ahead` : ''),
  });
}
