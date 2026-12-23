export const PERCENT = 1 / 25, PERCENT_COLUMN = 1 / 20;
const FACE = 0;
const box = (x, y, hx, hy, z0, z1, yaw = 0) => ({ center_xy: [x, y], half_xy: [hx, hy], yaw, z_bottom: z0, z_top: z1 });
const text = (group, x, y, em, str, o = {}) => ({ group, kind: 'text', text: str, x, y, em, font: 'text', color: 'ink', ...o });
const small = (group, x, y, em, str, grow = [x - 0.75 * em, y]) => text(group, x, y, em, str, { color: 'body', grow });
export function result(group, b, y, unit, title, bars, standing, k = 1, percent = PERCENT, { aside = 2.62, label: em = 0.145, beside = false } = {}) {
  const out = [
    text(group, b, y, k, `${bars[0][0]}%`, { font: 'display', color: 'plan' }),
    ...unit.map((t, i) => small(group, b - 0.27 * (unit.length - 1 - i) * k, y + aside * k, 0.21 * k, t, [b - 0.1 * k, y + aside * k])),
    text(group, b + 0.46 * k, y, 0.32 * k, title),
  ];
  bars.forEach(([value, label], i) => {
    const x = b + (0.68 + 0.26 * i) * k;
    out.push({ group, kind: 'bar', x0: x, x1: x + 0.21 * k, y0: y, y1: y + value * percent, color: i ? 'tint' : 'plan' });
    out.push(text(group, x + 0.154 * k, y + (i && beside ? value * percent : 0) + 0.09 * k, em * k, `${value}% ${label}`, { font: 'mono', color: i ? 'deep' : 'paper', hush: true }));
    if (i) out.push(text(group, x + 0.2 * k, y + value * percent + 0.12, 0.26 * k, `${value}% ${label}`, { color: 'body', big: true }));
  });
  out.push(small(group, b + 1.42 * k, y, 0.2 * k, standing));
  return out;
}
const lucid = (b, y, k, p) => result('lucid', b, y, ['simulated', 'completion, full', 'randomization'], 'LUCID', [[88.9, 'LUCID'], [79.8, 'DORAEMON']], 'Preprint, 2026', k, p);
const gacl = (b, y, k, p) => result('gacl', b, y, ['simulated', 'navigation', 'success'], 'GACL', [[81.9, 'GACL'], [76.7, 'CLUTR']], 'First author, IROS 2025', k, p);
const rtw = (b, y, k, p) => result('rtw', b, y, ['simulated', 'off-road', 'success'], 'Reward Training Wheels', [[76.7, 'adaptive reward weights'], [34.4, 'expert-designed rewards']], 'Co-first author, IROS 2025', k, p, { beside: true });
const rule = (x, half, flat = null, wide = 0) => [
  { id: 'rule', group: 'rule', kind: 'slab', box: box(x, 0, 0.06, half, 1.15, 1.25), ...(flat && { line: [flat, 0], wide }) },
  ...[-1, 1].map((side) => ({ id: side < 0 ? 'post-l' : 'post-r', group: 'rule', kind: 'post', box: box(x, side * (half - 0.05), 0.05, 0.05, 0, 1.15), ...(flat && { line: [flat, side * (wide - 0.05)] }) })),
];
const GAP = 0.90;
const gates = (y, list) => list.flatMap((x, i) => ['[', ']'].map((char, k) => ({ id: `gate-${i + 1}-${k ? 'r' : 'l'}`, group: 'gacl', kind: 'type', char, sinks: true, box: box(x, y + (k ? 1 : -1) * (GAP / 2 + 0.09), 0.275, 0.09, 0, 0.7) })));
const rails = (xs, y) => [0.30, 0.22, 0.14, 0.06].flatMap((h, i) => xs.map((x, k) => ({ id: `rail-${i + 1}-${k ? 'b' : 'a'}`, group: 'rtw', kind: 'slab', sinks: true, box: box(x, y - 0.96 * i, 0.025, 0.44, 0, h) })));
const letters = (list, x0, y0, pitch) => list.map(([char, x, y, yaw], i) => ({ id: `letter-${i + 1}`, group: 'clutter', kind: 'type', char, movable: true, line: [x0, y0 + pitch * i], box: box(x, y, 0.26, 0.26, 0, 0.90, yaw) }));
const years = (x, y, pitch) => [['2021', 'B.S.', 'Cincinnati'], ['2023', 'M.S.', 'Carnegie Mellon'], ['2027', 'Ph.D., expected May', 'George Mason', 'Advisor: Xuesu Xiao']].flatMap(([year, ...lines], i) =>
  [text('education', x, y + pitch * i, 0.68, year, { outline: i === 2 ? 0.0095 : 0 }), ...lines.map((line, k) => small('education', x + 0.30 + 0.22 * k, y + pitch * i, 0.16, line, [x + 0.15, y + pitch * i]))]);
function sheet(tagline) {
  const LEFT = -5.9, RIGHT = 0.5;
  return {
    paper: [0, -6.8, 17.6, 6.8], bounds: [0.4, -6.4, 17.2, 6.4],
    start: { x: 3.0, y: -1.45, yaw: 0 }, opening: { x: 5.4, y: -1.45, d: 15.9, see: [[0.6, LEFT], [2.9, LEFT], [0.6, 4.6], [2.9, 4.6], [8.1, LEFT], [8.1, -2.4]], walk: [[6.9, -0.35]], invite: [8.9, -5.3] },
    dot: { x: 0.8177, y: -2.0063, r: 0.1704 },
    structures: [
      ...rule(6.1, 3.6, 4.85, 5.9), ...gates(5.2, [7.7, 9.3, 10.9]), ...rails([12.5, 13.4], 4.88),
      ...letters([['C', 10.5, -5.6, 0.1], ['L', 12.05, -4.9, -0.12], ['U', 10.72, -4.1, 0.2], ['T', 11.88, -3.35, 0.05], ['T', 10.7, -2.55, -0.2], ['E', 12.05, -1.75, 0.15], ['R', 10.5, -1.0, -0.08]], 11.6, -5.64, 0.6),
    ],
    print: [
      text('name', 2.20, LEFT, 2.37, 'Linj\u0131 Wang', { font: 'display', space: 0.17 }),
      small('name', 3.04, LEFT, 0.205, 'Ph.D. expected May 2027, George Mason'),
      text('name', 3.56, LEFT, 0.42, tagline ?? 'Training that adapts to the robot.', { color: 'plan' }),
      ...lucid(7.0, LEFT), ...gacl(7.0, RIGHT), ...rtw(10.9, RIGHT),
      text('clutter', 13.2, LEFT, 0.32, 'Moving Through Clutter'), small('clutter', 13.5, LEFT, 0.22, '348 trajectories, 145 scenes'), small('clutter', 13.76, LEFT, 0.22, 'Co-author, arXiv 2026', [13.4, LEFT]),
      text('studio', 14.55, LEFT, 0.42, 'G1 Deploy Studio'), small('studio', 14.87, LEFT, 0.22, 'Open source'),
      text('aws', 14.55, RIGHT, 0.42, 'AWS'), small('aws', 14.87, RIGHT, 0.22, 'SDE intern, summers 2025 and 2026'),
      ...years(16.35, LEFT, 1.95),
      text('contact', 16.35, RIGHT, 0.32, 'Say hello.'), small('contact', 16.65, RIGHT, 0.22, 'joewwang@outlook.com', null), text('contact', 17.05, 4.0, 2.05, '@', { font: 'block', color: 'goal' }),
    ],
    stations: [
      { id: 'lucid', via: [[6.75, -0.35]], stand: [9.25, 0.3], yaw: FACE }, { id: 'gacl', via: [[6.6, 5.2]], stand: [11.85, 5.2], yaw: FACE },
      { id: 'rtw', via: [[12.95, 5.85]], stand: [12.95, -0.1], yaw: -Math.PI / 2 }, { id: 'clutter', via: [[11.28, -0.2]], stand: [11.28, -6.05], yaw: FACE },
      { id: 'studio', via: [], stand: [14.6, -1.2], yaw: FACE }, { id: 'aws', via: [], stand: [14.9, 3.2], yaw: FACE },
      { id: 'education', via: [], stand: [15.45, -1.5], yaw: FACE }, { id: 'contact', via: [], stand: [16.6, 4.9], yaw: FACE },
    ],
  };
}
function column(tagline) {
  const LEFT = -2.7, K = 1.08, P = PERCENT_COLUMN;
  return {
    paper: [0, -3.3, 41.0, 3.3], bounds: [0.4, -3.0, 40.6, 3.0],
    start: { x: 6.7, y: 2.15, yaw: 0 }, opening: { x: 5.7, y: 0.27, d: 15.1, see: [0.4, -2.75, 8.7, 2.75], walk: [[9.6, 2.35]], invite: [12.5, -2.2] },
    dot: { x: 0.6585, y: 1.0789, r: 0.1653 },
    structures: [
      ...rule(8.6, 2.7), ...gates(0, [18.9, 20.5, 22.1]), ...rails([26.2, 27.1], 1.44),
      ...letters([['C', 29.2, -2.2, 0.1], ['L', 30.75, -1.45, -0.12], ['U', 29.42, -0.75, 0.2], ['T', 30.58, 0.05, 0.05], ['T', 29.4, 0.75, -0.2], ['E', 30.75, 1.55, 0.15], ['R', 29.2, 2.2, -0.08]], 30.2, -2.37, 0.72),
    ],
    print: [
      text('name', 2.0, LEFT, 2.3, 'Linj\u0131', { font: 'display' }), text('name', 4.05, LEFT, 2.3, 'Wang', { font: 'display' }),
      small('name', 5.06, LEFT, 0.26, 'Ph.D. expected May 2027, George Mason'),
      ...(tagline ?? ['Training that adapts', 'to the robot.']).map((t, i) => text('name', 5.70 + 0.58 * i, LEFT, 0.47, t, { color: 'plan' })),
      ...lucid(10.5, LEFT, K, P), ...gacl(16.2, LEFT, K, P), ...rtw(24.5, LEFT, K, P),
      text('clutter', 31.9, LEFT, 0.42, 'Moving Through Clutter'), small('clutter', 32.28, LEFT, 0.28, '348 trajectories, 145 scenes'), small('clutter', 32.62, LEFT, 0.28, 'Co-author, arXiv 2026'),
      text('studio', 33.75, LEFT, 0.5, 'G1 Deploy Studio'), small('studio', 34.15, LEFT, 0.28, 'Open source'),
      text('aws', 35.6, LEFT, 0.5, 'AWS'), small('aws', 36.0, LEFT, 0.28, 'SDE intern, summers 2025 and 2026'),
      ...years(37.5, LEFT, 1.88),
      text('contact', 39.8, LEFT, 0.42, 'Say hello.'), small('contact', 40.2, LEFT, 0.28, 'joewwang@outlook.com'), text('contact', 40.45, 1.0, 2.05, '@', { font: 'block', color: 'goal' }),
    ].filter((p) => !p.big).map(({ grow, ...p }) => p),
    stations: [
      { id: 'lucid', via: [[12.1, 0.5]], stand: [14.9, -0.7], yaw: FACE }, { id: 'gacl', via: [[17.8, 0]], stand: [23.05, 0], yaw: FACE },
      { id: 'rtw', via: [[26.65, 2.55]], stand: [26.65, -2.5], yaw: -Math.PI / 2 }, { id: 'clutter', via: [[29.98, -2.7]], stand: [29.98, 2.7], yaw: FACE },
      { id: 'studio', via: [], stand: [33.7, 2.2], yaw: FACE }, { id: 'aws', via: [], stand: [35.4, 2.2], yaw: FACE },
      { id: 'education', via: [], stand: [36.8, 2.45], yaw: FACE }, { id: 'contact', via: [], stand: [40.0, 1.85], yaw: FACE },
    ],
  };
}
export function makeLayout(extra = null, { column: narrow = false } = {}) {
  if (extra && narrow) extra = extra.column ?? null;
  const at = extra?.at ?? Infinity, by = extra?.by ?? 0, down = (x) => (x > at ? x + by : x);
  const { paper, bounds, start, opening, dot, structures, print, stations } = (narrow ? column : sheet)(extra?.tagline);
  for (const s of structures) { s.box.center_xy[0] = down(s.box.center_xy[0]); if (s.line) s.line[0] = down(s.line[0]); s.movable = !!s.movable; }
  for (const p of print) if (p.kind === 'bar') { p.x0 = down(p.x0); p.x1 = down(p.x1); } else { p.x = down(p.x); if (p.grow) p.grow = [down(p.grow[0]), p.grow[1]]; }
  for (const s of stations) for (const p of [...s.via, s.stand]) p[0] = down(p[0]);
  const flat = new Set(extra?.flat ?? []);
  for (const s of structures) if (flat.has(s.id) && s.kind === 'slab') { const { center_xy: c, half_xy: h } = s.box, x = extra.flatAt ?? c[0], half = s.wide || h[1]; print.push({ group: s.group, kind: 'bar', x0: x - h[0], x1: x + h[0], y0: c[1] - half, y1: c[1] + half, color: 'ink' }); }
  print.push({ group: 'name', kind: 'ring', x: dot.x, y: dot.y, r: dot.r - 0.012, half: 0.011, color: 'ink' });
  return {
    paper: [paper[0], paper[1], paper[2] + by, paper[3]], bounds: [bounds[0], bounds[1], bounds[2] + by, bounds[3]], start, dot,
    opening: { ...opening, walk: extra?.walk ?? opening.walk, invite: extra?.invite ?? opening.invite },
    structures: [...structures.filter((s) => !flat.has(s.id)), ...(extra?.structures ?? [])],
    print: [...print, ...(extra?.print ?? [])],
    stations: [...(extra?.stations ?? []), ...stations],
  };
}
