// Moment of Truth: the parts library and preset machines.
// A model is nodes (points with optional pin / roller / weight / magnet / push)
// plus links between them. Every link is a spring with its own rules:
//   rod      stiff both ways (struts, beams, lever arms, frames)
//   rope     stiff in tension only; may pass over any number of nodes, which
//            then act as pulleys (one tension along the whole run)
//   elastic  soft, tension only (bands, bungees, tendons)
//   spring   soft both ways (coil springs, compliant flexures)
// Units: 1 grid square = 1 cm, forces in N, weights in kg (g = 9.81).

export const LINK_TYPES = {
  rod:     { label: 'Rod',     k: 4000, tensionOnly: false, color: '#c9d1d9', width: 6 },
  rope:    { label: 'Rope',    k: 3000, tensionOnly: true,  color: '#e3b341', width: 2 },
  elastic: { label: 'Elastic', k: 40,   tensionOnly: true,  color: '#f778ba', width: 3, dash: [6, 4] },
  spring:  { label: 'Spring',  k: 120,  tensionOnly: false, color: '#7ee787', width: 3, zigzag: true },
};

// Palette groups, shown in this order.
export const TOOLS = [
  { group: 'Edit', items: [
    { id: 'move', label: 'Move', icon: '✋', tip: 'Drag nodes. Drag empty space to pan.' },
    { id: 'node', label: 'Node', icon: '•', tip: 'Tap to drop a free joint.' },
    { id: 'erase', label: 'Erase', icon: '🧽', tip: 'Tap a node or link to delete it.' },
    { id: 'inspect', label: 'Inspect', icon: '🔍', tip: 'Tap anything to edit its numbers.' },
  ] },
  { group: 'Supports', items: [
    { id: 'pin', label: 'Pivot', icon: '📌', tip: 'Fixed pin. Lever fulcrums, hinges, wall mounts. Shows its reaction.' },
    { id: 'roller', label: 'Roller', icon: '🛞', tip: 'Slides sideways, holds vertical. Bridge ends, sliders.' },
    { id: 'slider', label: 'Rail', icon: '↕️', tip: 'Slides vertically, holds sideways. Pistons, plungers.' },
  ] },
  { group: 'Members', items: [
    { id: 'rod', label: 'Rod', icon: '━', tip: 'Drag node to node. Beams, lever arms, linkages.' },
    { id: 'rope', label: 'Rope', icon: '〰', tip: 'Tap nodes in order; every middle node is a pulley. Tap the last node twice to finish.' },
    { id: 'elastic', label: 'Elastic', icon: '➰', tip: 'Drag node to node. Tension only, stretchy.' },
    { id: 'spring', label: 'Spring', icon: '🌀', tip: 'Drag node to node. Pushes and pulls.' },
  ] },
  { group: 'Loads', items: [
    { id: 'weight', label: 'Weight', icon: '🏋️', tip: 'Tap a node to hang a mass on it (tap again for more).' },
    { id: 'force', label: 'Force', icon: '➡️', tip: 'Drag from a node to draw a push. Length = newtons.' },
    { id: 'magnet', label: 'Magnet', icon: '🧲', tip: 'Tap a node to make it N; again for S; again to clear. Opposites attract.' },
  ] },
];

// Helpers for presets: n(x, y, extra) and l(type, ...nodeIndexes).
const n = (x, y, o = {}) => ({ x, y, ...o });
const l = (type, ...path) => ({ type, path });

// Every machine here is built from the same handful of parts, so they double
// as worked examples. Coordinates in cm, y down.
export const PRESETS = [
  { id: 'lever1', name: 'Class 1 lever (seesaw)', note: 'Fulcrum between load and effort. 3 kg at 20 cm balances 6 kg at 10 cm.',
    nodes: [n(-20, 0, { mass: 3 }), n(0, 0), n(10, 0, { mass: 6 }), n(0, 8, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 1, 3), l('rod', 0, 3), l('rod', 2, 3)] },
  { id: 'lever2', name: 'Class 2 lever (wheelbarrow)', note: 'Load between fulcrum and effort. The handle force is less than the load.',
    nodes: [n(-25, 0, { pin: true }), n(-10, 0, { mass: 10 }), n(25, 0, { force: [0, -29.4] })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 0, 2)] },
  { id: 'lever3', name: 'Class 3 lever (forearm)', note: 'Effort between fulcrum and load. The bicep works way harder than the hand.',
    nodes: [n(-20, 0, { pin: true }), n(-14, 0), n(20, 0, { mass: 2 }), n(-14, -30, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 0, 2), l('elastic', 1, 3)] },
  { id: 'pulley1', name: 'Single fixed pulley', note: 'Changes direction only. Tension is the same both sides.',
    nodes: [n(0, -30, { pin: true }), n(-8, 10, { mass: 5 }), n(8, 10, { force: [0, 49] })],
    links: [l('rope', 1, 0, 2)] },
  { id: 'tackle2', name: 'Block and tackle 2:1', note: 'Rope runs over a moving pulley. Half the pull lifts the load.',
    nodes: [n(-10, -35, { pin: true }), n(0, -35, { pin: true }), n(-5, 0), n(-5, 12, { mass: 10 }), n(15, 5, { force: [0, 49] })],
    links: [l('rope', 0, 2, 1, 4), l('rod', 2, 3)] },
  { id: 'tackle4', name: 'Block and tackle 4:1', note: 'Four rope runs hold the moving block. A quarter of the weight to hold it.',
    nodes: [n(-12, -40, { pin: true }), n(-4, -40, { pin: true }), n(4, -40, { pin: true }), n(-8, -5), n(0, -5), n(-4, 10, { mass: 20 }), n(20, 0, { force: [0, 49] })],
    links: [l('rope', 0, 3, 1, 4, 2, 6), l('rod', 3, 4), l('rod', 3, 5), l('rod', 4, 5)] },
  { id: 'catapult', name: 'Elastic catapult arm', note: 'Hold the arm down with the push, then erase the push node force and watch it fire.',
    nodes: [n(0, 0, { pin: true }), n(-30, -6, { mass: 0.2 }), n(10, -3, { force: [0, 30] }), n(-10, -30, { pin: true }), n(-6, -2)],
    links: [l('rod', 0, 1), l('rod', 0, 2), l('rod', 1, 2), l('rod', 0, 4), l('rod', 4, 1), l('elastic', 4, 3)] },
  { id: 'maglatch', name: 'Magnet latch', note: 'A sprung door held shut by a magnet pair. Drag the door to feel the snap.',
    nodes: [n(0, -20, { pin: true }), n(0, 10), n(-1, 12, { magnet: 1 }), n(4, 12, { pin: true, magnet: -1 }), n(-20, 10, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 0, 2), l('spring', 1, 4)] },
  { id: 'magrepel', name: 'Magnetic levitation stack', note: 'Like poles facing: the top magnet floats on the push.',
    nodes: [n(0, 10, { pin: true, magnet: 1 }), n(0, -4, { slider: true, magnet: 1, mass: 0.5 })], links: [] },
  { id: 'cantilever', name: 'Cantilever shelf', note: 'Wall bracket with a diagonal strut. Top rod pulls, strut pushes.',
    nodes: [n(-20, -10, { pin: true }), n(-20, 10, { pin: true }), n(10, -10, { mass: 8 })],
    links: [l('rod', 0, 2), l('rod', 1, 2)] },
  { id: 'warren', name: 'Warren truss bridge', note: 'Starter for Bridge-builder fans. Red is squeezed, blue is stretched.',
    nodes: [n(-40, 0, { pin: true }), n(-20, 0, { mass: 5 }), n(0, 0, { mass: 5 }), n(20, 0, { mass: 5 }), n(40, 0, { roller: true }),
      n(-30, -17), n(-10, -17), n(10, -17), n(30, -17)],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 2, 3), l('rod', 3, 4), l('rod', 5, 6), l('rod', 6, 7), l('rod', 7, 8),
      l('rod', 0, 5), l('rod', 5, 1), l('rod', 1, 6), l('rod', 6, 2), l('rod', 2, 7), l('rod', 7, 3), l('rod', 3, 8), l('rod', 8, 4)] },
  { id: 'crane', name: 'Jib crane with winch', note: 'Rope from a winch over a pulley at the tip. Watch the boom compress.',
    nodes: [n(-30, 20, { pin: true }), n(-30, -20, { pin: true }), n(25, -10), n(25, 15, { mass: 6 }), n(-30, 0, { pin: true })],
    links: [l('rod', 0, 2), l('rope', 1, 2), l('rope', 4, 2, 3)] },
  { id: 'toggle', name: 'Toggle clamp', note: 'Two links almost straight: a small push makes a huge squeeze.',
    nodes: [n(-20, 0, { pin: true }), n(0, -2, { force: [0, 20] }), n(20, 0, { roller: true }), n(30, 0, { pin: true })],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('spring', 2, 3)] },
  { id: 'sling', name: 'Two-rope sling', note: 'A hanging load on two ropes. Flatter ropes = way more tension.',
    nodes: [n(-30, -20, { pin: true }), n(30, -20, { pin: true }), n(0, -5, { mass: 4 })],
    links: [l('rope', 0, 2), l('rope', 1, 2)] },
];
