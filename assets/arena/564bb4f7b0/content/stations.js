const SITE = 'https://linjiw.github.io';
const FACE_READER = 0;
const links = {
  resume: { label: 'Resume', href: `${SITE}/assets/pdf/resume.pdf` },
  papers: { label: 'Papers', href: `${SITE}/publications/` },
  classic: { label: 'Classic site', href: `${SITE}/classic/` },
  email: { label: 'Email', href: 'mailto:joewwang@outlook.com' },
  github: { label: 'GitHub', href: 'https://github.com/linjiw' },
  scholar: { label: 'Google Scholar', href: 'https://scholar.google.com/citations?user=VURUgFMAAAAJ' },
  linkedin: { label: 'LinkedIn', href: 'https://linkedin.com/in/linjiw' },
};
export const profile = {
  name: 'Linji (Joey) Wang',
  role: 'AI robotics engineer and Ph.D. researcher, George Mason University',
  tagline: 'Training that adapts to the robot.',
  now: 'Computer Science Ph.D., expected May 2027. Advisor: Xuesu Xiao.',
  summary: 'I build training methods that adapt to the robot, from off-road vehicles and quadrupeds to humanoids. '
    + 'Two IROS 2025 papers, one as first author and one as co-first author. SDE intern at AWS, summers 2025 and 2026.',
  more: 'LUCID (preprint, 2026) paces how hard the training of a humanoid gets. Under a 60 ms delay it never saw in training, '
    + 'simulated completion is 73.8% vs 54.6% for DORAEMON, an earlier curriculum method.',
  reach: [{ ...links.resume, label: 'Resume (PDF)' }, { ...links.email, label: 'joewwang@outlook.com' }],
  links: [links.resume, links.papers, links.classic, links.email],
};
export const honesty = 'Live in your browser: route planning, motion selection, standing, small steps, and adjustments to path, arms, posture and feet. '
  + 'All other motion was recorded in simulation from a learned planner and controller. '
  + 'No physics runs here, and no real robot is shown.';
export const hints = {
  cursor: 'Move your cursor. The robot plans a way there.',
  touch: 'Tap to send the robot.',
  blocked: 'No way through. Move a block.',
};
const TOY = 'The robot shows a toy version, not the experiment.';
export const stations = [
  {
    id: 'lucid', n: 1, name: 'LUCID', short: 'LUCID',
    title: 'How hard should training be?',
    status: 'Preprint, 2026',
    lead: 'LUCID sets randomization strength from the gap between commanded and measured joint motion.',
    facts: [{
      label: 'Simulated completion',
      pairs: [
        { before: 'under full randomization,', ours: '88.9%', word: 'vs', base: '79.8%', after: 'for DORAEMON', share: [0.889, 0.798] },
        { before: 'under an unseen 60 ms delay,', ours: '73.8%', word: 'vs', base: '54.6%', share: [0.738, 0.546] },
      ],
    }],
    note: `The page pushes firmly while the robot keeps to the line, gently when it does not. ${TOY}`,
    links: [{ label: 'Read about LUCID', href: `${SITE}/research/#lucid` }],
    via: [[6.75, -0.35]], stand: [9.25, 0.3], yaw: FACE_READER,
  },
  {
    id: 'gacl', n: 2, name: 'GACL', short: 'GACL',
    title: 'What should the robot practice next?',
    status: 'First author, IROS 2025',
    lead: "A teacher creates tasks that fit the robot's current ability and grounds them in the target tasks.",
    facts: [{
      label: 'Simulated success',
      pairs: [
        { before: 'navigation', ours: '81.9%', word: 'vs', base: '76.7%', after: 'for CLUTR', share: [0.819, 0.767] },
        { before: 'quadruped', ours: '79.2%', word: 'vs', base: '74.7%', share: [0.792, 0.747] },
      ],
    }],
    note: TOY,
    links: [{ label: 'GACL paper', href: 'https://arxiv.org/abs/2508.02988' }],
    via: [[6.6, 5.2]], stand: [11.85, 5.2], yaw: FACE_READER,
  },
  {
    id: 'rtw', n: 3, name: 'Reward Training Wheels', short: 'Training Wheels',
    title: 'Take the training wheels off.',
    status: 'Co-first author with Tong Xu, IROS 2025',
    lead: 'A teacher adapts auxiliary reward weights.',
    facts: [
      { label: 'Off-road success in simulation', pairs: [{ ours: '76.7%', word: 'vs', base: '34.4%', after: 'for fixed expert-designed rewards', share: [0.767, 0.344] }] },
      { label: 'On a 1/10-scale vehicle', pairs: [{ ours: '5 of 5', word: 'trials vs', base: '2 of 5', after: 'for the same fixed rewards', share: [1, 0.4] }] },
    ],
    note: TOY,
    links: [{ label: 'Reward Training Wheels paper', href: 'https://arxiv.org/abs/2503.15724' }],
    via: [[12.95, 5.85]], stand: [12.95, -0.1], yaw: -Math.PI / 2,
  },
  {
    id: 'clutter', n: 4, name: 'Moving Through Clutter', short: 'Clutter',
    title: 'Moving Through Clutter',
    status: 'Co-author, arXiv 2026',
    lead: 'Human motion captured in VR and retargeted to a humanoid: 348 trajectories, 145 scenes.',
    facts: [{ label: 'BARN Challenge 2025', text: '(a separate navigation project): team 2nd place, both phases.' }],
    note: '',
    links: [{ label: 'Moving Through Clutter paper', href: 'https://arxiv.org/abs/2603.05993' }],
    via: [[11.28, -0.2]], stand: [11.28, -6.05], yaw: FACE_READER,
  },
  {
    id: 'studio', n: 5, name: 'G1 Deploy Studio', short: 'Studio',
    title: 'Rehearse first.',
    status: 'Open source',
    lead: 'G1 Deploy Studio is a browser cockpit for rehearsing navigation policies in simulation before a robot runs them.',
    facts: [],
    note: '',
    links: [],
    via: [], stand: [14.6, -1.2], yaw: FACE_READER,
  },
  {
    id: 'aws', n: 6, name: 'AWS', short: 'AWS',
    title: 'AWS',
    status: 'SDE intern, summers 2025 and 2026',
    lead: '2026: extended Adaptive Join, in C, to more join types in Aurora PostgreSQL. 2025: performance regression tooling for RDS Proxy.',
    facts: [],
    note: '',
    links: [],
    via: [], stand: [14.9, 3.2], yaw: FACE_READER,
  },
  {
    id: 'education', n: 7, name: 'Education', short: 'Education',
    title: 'Education',
    status: '',
    lead: '',
    facts: [
      { label: '2027', text: 'Ph.D. in Computer Science, George Mason, expected May; advisor Xuesu Xiao.' },
      { label: '2023', text: 'M.S. in Mechanical Engineering, Carnegie Mellon; research on AR scene inpainting with GANs and point clouds.' },
      { label: '2021', text: 'B.S. in Mechanical Engineering, Cincinnati.' },
    ],
    note: '',
    links: [],
    via: [], stand: [15.45, -1.5], yaw: FACE_READER,
  },
  {
    id: 'contact', n: 8, name: 'Contact', short: 'Contact',
    title: 'Say hello.',
    status: '',
    lead: '',
    facts: [],
    note: '',
    links: [{ label: 'joewwang@outlook.com', href: links.email.href }, links.github, links.scholar, links.linkedin, links.resume],
    via: [], stand: [16.6, 4.9], yaw: FACE_READER,
  },
];
