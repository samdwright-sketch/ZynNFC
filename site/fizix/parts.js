// Fizix: the parts library and preset machines.
// A model is nodes (points with optional pin / roller / rail / weight /
// magnet / push / collider radius) plus links between them. Every link is a
// spring with its own rules:
//   rod      stiff both ways (struts, beams, lever arms, frames); bodies collide
//            with rods unless ghost (pass-through: beside the path, not in it)
//   rope     stiff in tension only; may pass over any number of nodes, which
//            then act as ideal pulleys (one tension along the whole run)
//   elastic  soft, tension only (bands, bungees, tendons)
//   spring   soft both ways (coil springs, compliant flexures)
// Links can carry breakAt (N): past that, in Play, they snap.
// Units: 1 grid square = 1 cm, forces in N, masses in kg (g = 9.81).

export const LINK_TYPES = {
  rod:     { label: 'Rod',     k: 4000, tensionOnly: false, color: '#dcecff', width: 3 },
  rope:    { label: 'Rope',    k: 3000, tensionOnly: true,  color: '#ffd166', width: 1.5 },
  elastic: { label: 'Elastic', k: 40,   tensionOnly: true,  color: '#ff9fd2', width: 2, dash: [5, 4] },
  spring:  { label: 'Spring',  k: 120,  tensionOnly: false, color: '#9cf0a8', width: 1.5, zigzag: true },
};

// Tool rail, in groups. Tips are the only words the tools show.
export const TOOLS = [
  [
    { id: 'select', key: 'v', tip: 'Select · V\nDrag empty space to box-select, Shift adds.\nRight-click or hold for options.' },
    { id: 'pan', key: 'h', tip: 'Pan · H\nOr drag with the middle button.' },
    { id: 'erase', key: 'x', tip: 'Erase · X' },
  ],
  [
    { id: 'node', key: 'n', tip: 'Joint · N' },
    { id: 'rod', key: 'r', tip: 'Rod · R\nRigid, pushes and pulls.' },
    { id: 'rope', key: 'o', tip: 'Rope · O\nTap nodes in order; middle nodes are pulleys.\nTap the last node again (or Enter) to finish.' },
    { id: 'elastic', key: 'e', tip: 'Elastic · E\nStretchy, pulls only.' },
    { id: 'spring', key: 's', tip: 'Spring · S\nPushes and pulls.' },
  ],
  [
    { id: 'pin', key: 'p', tip: 'Pivot · P\nFixed pin. Shows its reaction.' },
    { id: 'roller', key: 'l', tip: 'Roller · L\nHolds vertical, slides sideways.' },
    { id: 'rail', key: 'k', tip: 'Rail · K\nHolds sideways, slides vertical.' },
  ],
  [
    { id: 'weight', key: 'w', tip: 'Weight · W\n+1 kg per tap.' },
    { id: 'force', key: 'f', tip: 'Push · F\nDrag from a node. 1 cm = 2 N.' },
    { id: 'magnet', key: 'm', tip: 'Magnet · M\nTap: N, S, off.' },
  ],
  [
    { id: 'person', key: 'u', tip: 'SAM · U\nSubject for Anomaly Modeling: the human element\nof stupidity and squishiness. Right-click to walk or run.' },
    { id: 'anvil', key: 'a', tip: 'Anvil · A\n30 kg. Waits for Play.' },
    { id: 'boulder', key: 'b', tip: 'Boulder · B\n60 kg, rolls. Waits for Play.' },
  ],
];

// ---------- Builders ----------
function model(ground = null) {
  const m = { nodes: [], links: [], ground, figs: {} };
  m.n = (x, y, o = {}) => (m.nodes.push({ x, y, ...o }), m.nodes.length - 1);
  m.l = (type, path, o = {}) => (m.links.push({ type, path, ...o }), m.links[m.links.length - 1]);
  return m;
}

// SAM, the Subject for Anomaly Modeling: a stick person who adds the human
// element of stupidity and squishiness. Feet standing on y. Bones are rods; hidden springs keep
// them upright until something hits hard enough to snap one.
export function stickman(m, x, y, walk = 0) {
  let id = 0; while (m.figs['f' + id]) id++;
  const fig = 'f' + id;
  m.figs[fig] = { walk, ko: false };
  const o = (role, r, mass, extra = {}) => ({ fig, role, r, mass, ...extra });
  const y0 = y - 1.6;
  const fl = m.n(x - 3, y0, o('footL', 1, 0.6, { foot: true }));
  const fr = m.n(x + 3, y0, o('footR', 1, 0.6, { foot: true }));
  const hip = m.n(x, y0 - 9, o('hip', 1, 1.5));
  const neck = m.n(x, y0 - 16, o('neck', 0, 1));
  const head = m.n(x, y0 - 19.5, o('head', 2.5, 0.8, { head: true }));
  const hl = m.n(x - 4, y0 - 10, o('handL', 0.8, 0.3));
  const hr = m.n(x + 4, y0 - 10, o('handR', 0.8, 0.3));
  const bone = { bone: true };
  for (const [a, b] of [[hip, fl], [hip, fr], [hip, neck], [neck, head], [neck, hl], [neck, hr]]) m.l('rod', [a, b], bone);
  const post = { hidden: true, breakAt: 90 };
  for (const [a, b] of [[head, fl], [head, fr], [neck, fl], [neck, fr], [fl, fr]]) m.l('spring', [a, b], post);
  for (const [a, b] of [[hl, hip], [hr, hip]]) m.l('elastic', [a, b], { hidden: true, k: 20 });
  return fig;
}
export const anvil = (m, x, y) => m.n(x, y, { r: 3, mass: 30, shape: 'anvil', prop: true });
export const boulder = (m, x, y) => m.n(x, y, { r: 6, mass: 60, shape: 'boulder', prop: true, roll: true });

// Bridge with approach decks, pins at both banks. breakAt makes it a test.
function bridgeOver(m, span, panels, breakAt) {
  const half = span / 2, w = span / panels, h = w * 0.85, deck = [], top = [];
  for (let i = 0; i <= panels; i++) deck.push(m.n(-half + i * w, 0, i === 0 ? { pin: true } : i === panels ? { roller: true } : {}));
  for (let i = 0; i < panels; i++) top.push(m.n(-half + (i + 0.5) * w, -h));
  // The truss stands beside the deck (it's two trusses in 3D), so people walk through it.
  const o = breakAt ? { breakAt } : {}, side = { ...o, ghost: true };
  for (let i = 0; i < panels; i++) { m.l('rod', [deck[i], deck[i + 1]], o); m.l('rod', [deck[i], top[i]], side); m.l('rod', [top[i], deck[i + 1]], side); }
  for (let i = 0; i < panels - 1; i++) m.l('rod', [top[i], top[i + 1]], side);
  const a = m.n(-half - 40, 0, { pin: true }), b = m.n(half + 40, 0, { pin: true });
  m.l('rod', [a, deck[0]]); m.l('rod', [deck[panels], b]);
  return { deck, top };
}

// Helpers for plain presets: n(x, y, extra) and l(type, ...nodeIndexes).
const n = (x, y, o = {}) => ({ x, y, ...o });
const l = (type, ...path) => ({ type, path });

// Coordinates in cm, y down. Either data or make() returning a model.
export const PRESETS = [
  { group: 'Levers', id: 'lever1', name: 'Class 1 lever',
    nodes: [n(-20, 0, { mass: 3 }), n(0, 0), n(10, 0, { mass: 6 }), n(0, 8, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 1, 3), l('rod', 0, 3), l('rod', 2, 3)] },
  { group: 'Levers', id: 'lever2', name: 'Class 2 lever',
    nodes: [n(-25, 0, { pin: true }), n(-10, 0, { mass: 10 }), n(25, 0, { force: [0, -29.4] })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 0, 2)] },
  { group: 'Levers', id: 'lever3', name: 'Class 3 lever',
    nodes: [n(-20, 0, { pin: true }), n(-14, 0), n(20, 0, { mass: 2 }), n(-14, -30, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 0, 2), l('elastic', 1, 3)] },
  { group: 'Levers', id: 'toggle', name: 'Toggle clamp',
    nodes: [n(-20, 0, { pin: true }), n(0, -2, { force: [0, 20] }), n(20, 0, { roller: true }), n(30, 0, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('spring', 2, 3)] },
  { group: 'Pulleys', id: 'pulley1', name: 'Fixed pulley',
    nodes: [n(0, -30, { pin: true }), n(-8, 10, { mass: 5 }), n(8, 10, { force: [0, 49] })],
    links: [l('rope', 1, 0, 2)] },
  { group: 'Pulleys', id: 'tackle2', name: 'Tackle 2:1',
    nodes: [n(-10, -35, { pin: true }), n(0, -35, { pin: true }), n(-5, 0), n(-5, 12, { mass: 10 }), n(15, 5, { force: [0, 49] })],
    links: [l('rope', 0, 2, 1, 4), l('rod', 2, 3)] },
  { group: 'Pulleys', id: 'tackle4', name: 'Tackle 4:1',
    nodes: [n(-12, -40, { pin: true }), n(-4, -40, { pin: true }), n(4, -40, { pin: true }), n(-8, -5), n(0, -5), n(-4, 10, { mass: 20 }), n(20, 0, { force: [0, 49] })],
    links: [l('rope', 0, 3, 1, 4, 2, 6), l('rod', 3, 4), l('rod', 3, 5), l('rod', 4, 5)] },
  { group: 'Pulleys', id: 'crane', name: 'Jib crane',
    nodes: [n(-30, 20, { pin: true }), n(-30, -20, { pin: true }), n(25, -10), n(25, 15, { mass: 6 }), n(-30, 0, { pin: true })],
    links: [l('rod', 0, 2), l('rope', 1, 2), l('rope', 4, 2, 3)] },
  { group: 'Pulleys', id: 'sling', name: 'Two-rope sling',
    nodes: [n(-30, -20, { pin: true }), n(30, -20, { pin: true }), n(0, -5, { mass: 4 })],
    links: [l('rope', 0, 2), l('rope', 1, 2)] },
  { group: 'Springs & magnets', id: 'catapult', name: 'Elastic catapult',
    nodes: [n(0, 0, { pin: true }), n(-30, -6, { mass: 0.2 }), n(10, -3, { force: [0, 30] }), n(-10, -30, { pin: true }), n(-6, -2)],
    links: [l('rod', 0, 1), l('rod', 0, 2), l('rod', 1, 2), l('rod', 0, 4), l('rod', 4, 1), l('elastic', 4, 3)] },
  { group: 'Springs & magnets', id: 'maglatch', name: 'Magnet latch',
    nodes: [n(0, -20, { pin: true }), n(0, 10), n(-1, 12, { magnet: 1 }), n(4, 12, { pin: true, magnet: -1 }), n(-20, 10, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 0, 2), l('spring', 1, 4)] },
  { group: 'Springs & magnets', id: 'magrepel', name: 'Mag levitation',
    nodes: [n(0, 10, { pin: true, magnet: 1 }), n(0, -4, { rail: true, magnet: 1, mass: 0.5 })], links: [] },
  { group: 'Structures', id: 'cantilever', name: 'Cantilever',
    nodes: [n(-20, -10, { pin: true }), n(-20, 10, { pin: true }), n(10, -10, { mass: 8 })],
    links: [l('rod', 0, 2), l('rod', 1, 2)] },
  { group: 'Structures', id: 'warren', name: 'Warren truss',
    nodes: [n(-40, 0, { pin: true }), n(-20, 0, { mass: 5 }), n(0, 0, { mass: 5 }), n(20, 0, { mass: 5 }), n(40, 0, { roller: true }),
      n(-30, -17), n(-10, -17), n(10, -17), n(30, -17)],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 2, 3), l('rod', 3, 4), l('rod', 5, 6), l('rod', 6, 7), l('rod', 7, 8),
      l('rod', 0, 5), l('rod', 5, 1), l('rod', 1, 6), l('rod', 6, 2), l('rod', 2, 7), l('rod', 7, 3), l('rod', 3, 8), l('rod', 8, 4)] },
  { group: 'Stunts', id: 'anvil', name: 'Anvil drop', make() {
    const m = model(0); stickman(m, 0, 0); anvil(m, 0, -70); return m; } },
  { group: 'Stunts', id: 'boulder', name: 'Boulder run', make() {
    const m = model(0);
    const a = m.n(-120, -60, { pin: true }), b = m.n(-50, 0, { pin: true }); m.l('rod', [a, b]);
    boulder(m, -112, -71); stickman(m, -30, 0, 70); return m; } },
  { group: 'Stunts', id: 'walkbridge', name: 'Bridge crossing', make() {
    const m = model(60); bridgeOver(m, 80, 4); stickman(m, -72, 0, 25); return m; } },
  { group: 'Stunts', id: 'rickety', name: 'Rickety bridge', make() {
    const m = model(60); bridgeOver(m, 80, 4, 30); stickman(m, -74, 0, 25); stickman(m, -58, 0, 25); return m; } },
];
