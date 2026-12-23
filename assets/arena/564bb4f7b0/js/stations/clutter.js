import { far } from './space.js';
export default function clutter(guide, stop) {
  const ends = [stop.via[0], stop.stand], going = () => !!guide.legs || (!!guide.goal && far(guide.robot, guide.goal) > 0.5), letters = [...guide.things.values()].filter((t) => t.group === 'clutter'); let home = false; const me = { id: 'clutter', preview: null };
  const other = () => (far(guide.robot, ends[0]) > far(guide.robot, ends[1]) ? ends[0] : ends[1]), near = () => ends.some((e) => far(guide.robot, e) < 0.8) && !going();
  const across = () => { const to = other(); guide.start([{ to, yaw: stop.yaw }]); guide.heading = 'clutter'; guide.setStation('clutter'); };
  return Object.assign(me, {
    step(dt) {
      const d = guide.drag; me.preview = d && letters.some((t) => t.id === d.id) && near() ? guide.plan(guide.robot, other()) : null;
      if (home) { home = false; for (const t of letters) if (far(t.home, t.box.center_xy) > 1e-3) { guide.slide(t.id, ...t.home, 2.2 * dt); home = true; } }
    },
    drop(id) { if (letters.some((t) => t.id === id) && near()) across(); },
    controls: () => [{ name: 'back', type: 'button', label: 'Walk back through' }, ...(letters.some((t) => far(t.home, t.box.center_xy) > 0.05) ? [{ name: 'home', type: 'button', label: 'Put the letters back' }] : [])],
    control(name) { if (name === 'home') home = true; else across(); },
    busy: () => home,
    readout: () => (guide.drag ? (guide.drag.waits > 0.15 ? 'The letter waits for room' : guide.blocked ? 'Still no way through' : me.preview || going() ? 'The route redraws as you drag' : 'The next route goes around it') : 'Drag a letter to change the route'),
  });
}
