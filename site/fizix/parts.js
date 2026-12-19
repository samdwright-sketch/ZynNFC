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

import { curveAt } from './curves.js';
import { MATERIALS } from './materials.js';

// Office band sizes: flat length L (cm), width w and thickness t (mm).
export const BANDS = {
  '16': { L: 6.35, w: 1.59, t: 0.76 }, '19': { L: 8.9, w: 1.59, t: 0.76 }, '32': { L: 7.6, w: 3.2, t: 0.76 },
  '33': { L: 8.9, w: 3.2, t: 0.76 }, '64': { L: 8.9, w: 6.35, t: 0.76 }, '117B': { L: 17.8, w: 3.2, t: 0.76 },
  loop4: { L: 5.1, w: 1.59, t: 0.76, label: '4 in loop' },
};
export const RUBBER_G = 0.5; // MPa, shear modulus of band rubber (neo-Hookean)
export const BAND_BREAK = 6;  // stretch ratio where a band lets go

export const LINK_TYPES = {
  rod:     { label: 'Rod',     k: 4000, tensionOnly: false, color: '#dcecff', width: 3, mat: 'steel' },
  rope:    { label: 'Rope',    k: 3000, tensionOnly: true,  color: '#ffd166', width: 1.5 },
  elastic: { label: 'Elastic', k: 40,   tensionOnly: true,  color: '#ff9fd2', width: 2, dash: [5, 4] },
  spring:  { label: 'Spring',  k: 120,  tensionOnly: false, color: '#9cf0a8', width: 1.5, zigzag: true },
  // Building stock. rigid: collides like a rod. thick: drawn width in cm.
  // kgcm: weight per cm of length. breakAt: snaps above this many N in Play.
  spar:    { label: 'Spar',    k: 2500, rigid: true, color: '#e8d3a8', thick: 0.5, kgcm: 0.004, breakAt: 250, mat: 'wood' },
  board:   { label: 'Board',   k: 4000, rigid: true, color: '#d9b27a', thick: 1.2, kgcm: 0.02, breakAt: 600, grain: true, mat: 'wood' },
  beam:    { label: 'I-beam',  k: 9000, rigid: true, color: '#9fb4c8', thick: 2, kgcm: 0.06, breakAt: 3000, ibeam: true, mat: 'steel' },
  pipe:    { label: 'Pipe',    k: 6000, rigid: true, color: '#b8c4cf', thick: 1.5, kgcm: 0.02, breakAt: 1500, hollow: true, mat: 'steel' },
  // Rubber band loops: rest is the band's flat length, not the drawn length, so a
  // station further back pre-stretches it. Force follows rubber, not Hooke.
  band:    { label: 'Band',    k: 40, tensionOnly: true, band: true, color: '#ffb347', width: 1.5 },
  cable:   { label: 'Cable',   k: 8000, tensionOnly: true, color: '#c9d1d9', width: 1.5, breakAt: 2000, mat: 'steel' },
  // A limit, not a member: nothing until stretched past max (its drawn length) or
  // squeezed under min. Hinge stops, slack straps, chains, end-of-travel bumpers.
  limit:   { label: 'Stop',    k: 4000, stop: true, color: '#ff8c42', width: 1.2, dash: [2, 4] },
  // The edges of a solid body (see solid()). half: collision half-thickness, cm.
  hull:    { label: 'Body edge', k: 2000, rigid: true, color: '#c9b8ff', width: 1.5, half: 0.05, mat: 'pla', noTool: true },
  // A printed flat spring, built by leaf(): short stiff segments that collide,
  // with a bend spring at every joint between them. Drawn to its thickness.
  leaf:    { label: 'Flat spring', k: 2000, rigid: true, color: '#ff9fd2', width: 2, mat: 'pla', leafy: true, noTool: true },
  // A bend spring (torsion): path [arm, hinge, arm]. Resists the angle at the
  // hinge changing from its drawn angle; kt in N·cm per radian. Living hinges,
  // torsion springs, and the joints inside a flat spring.
  flex:    { label: 'Bend spring', kt: 5, torsion: true, color: '#9cf0a8', width: 1.5, noTool: true },
};
LINK_TYPES.rod.rigid = true;

// Tool rail, in groups. Tips are the only words the tools show.
export const TOOLS = [
  [
    { id: 'select', key: 'v', tip: 'Select · V\nDrag empty space to box-select, Shift adds.\nDrag a joint onto another joint, a member, or a wheel or gear to join them.\nDouble-click a joint: welded, hinged, set free, fixed in place, fixed on a pivot.\nRight-click or hold for options.' },
    { id: 'text', tip: 'Text\nTap to write a note (no physics). Tap a note to edit it, drag to move it.\nRight-click a note: size, delete.' },
    { id: 'pan', key: 'h', tip: 'Pan · H\nOr drag with the middle button.' },
    { id: 'erase', key: 'x', tip: 'Erase · X' },
  ],
  [
    { id: 'node', key: 'n', tip: 'Joint · N' },
    { id: 'rod', key: 'r', tip: 'Rod · R\nRigid, pushes and pulls.' },
    { id: 'spar', key: 'c', tip: 'Spar · C\nThin wooden stick. Light, snaps at 250 N.' },
    { id: 'board', key: 'd', tip: 'Board · D\nWooden plank. Walkable, snaps at 600 N.' },
    { id: 'beam', key: 'i', tip: 'I-beam\nSteel. Heavy, stiff, 3000 N.' },
    { id: 'pipe', tip: 'Pipe\nSteel tube. 1500 N.' },
    { id: 'cable', tip: 'Cable\nSteel wire rope. Pulls only, 2000 N.' },
    { id: 'rope', key: 'o', tip: 'Rope · O\nTap nodes in order; middle nodes are pulleys.\nTap the last node again (or Enter) to finish.' },
    { id: 'band', tip: 'Rubber band\nTap pegs in order; middle ones are pulleys.\nReal rubber curve. Right-click: size, loops.\nRest length is the band\'s own, so where you anchor it sets the pre-stretch.' },
    { id: 'elastic', key: 'e', tip: 'Elastic · E\nStretchy, pulls only.' },
    { id: 'spring', key: 's', tip: 'Spring · S\nPushes and pulls.' },
    { id: 'leaf', tip: 'Flat spring\nDrag from the root to the tip. A printed strip that bends:\ncantilever snaps, spoon catapults, flexure arms.\nThe root is clamped if it lands on a pin. Right-click: thickness, width, material.' },
    { id: 'flex', tip: 'Bend spring\nTap a joint with two members: it resists that angle changing.\nLiving hinges, torsion springs, return springs on levers.' },
    { id: 'limit', tip: 'Stop\nA limit, not a member: slack until pulled past its drawn length.\nRight-click to set a shortest length too, for a hinge that swings between two stops.' },
    { id: 'shape', tip: 'Shape\nDrag out a box: circle, polygon, ring, arrow, star…\nPick the shape when you choose the tool, or tap the tool again.\nA solid like any other: tumbles, stacks, takes a material.' },
    { id: 'body', tip: 'Solid\nTap corners, tap the first again (or Enter) to close.\nUndo (Ctrl Z) takes back the last corner.\nA rigid shape that tumbles, stacks and snags: a bolt, a candy, a gate.\nMass from its area, 1 cm deep, in its material. Right-click to change.' },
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
    { id: 'wheel', key: 'q', tip: 'Wheel · Q\nDrag out the radius. Tap a joint to make it a hub.\nPinned: an axle. Free: it rolls. Draw onto the disc for a crank point.' },
    { id: 'gear', key: 'j', tip: 'Gear · J\nDrag out the radius. Touching gears mesh by themselves.' },
    { id: 'belt', key: 't', tip: 'Belt or rack · T\nTap two wheels: a belt, same direction, ratio by radius.\nTap a wheel, then a sliding joint: rack and pinion.' },
    { id: 'motor', key: 'y', tip: 'Motor · Y\nTap a wheel: clockwise, anticlockwise, off.' },
  ],
  [
    { id: 'person', key: 'u', tip: 'SAM · U\nSubject for Anomaly Modeling: the human element\nof stupidity and squishiness. Tap: 21 cm tall; drag up: as tall as you drag.\nRight-click (or hold) him to walk, run or resize.\nOff by default: add him when you want a test dummy.' },
    { id: 'anvil', key: 'a', tip: 'Anvil · A\n30 kg. Waits for Play.' },
    { id: 'boulder', key: 'b', tip: 'Boulder · B\n60 kg, rolls. Waits for Play.' },
  ],
];

// ---------- Builders ----------
// A square wheel: hub, four rubber corners, rim and spokes (triangulated, so it's one stiff piece).
function squareWheel(m, x, y, a, r = 0.3, half) {
  const hub = m.n(x, y, { kg: 0.05 }), c = [[-a, -a], [a, -a], [a, a], [-a, a]].map(([dx, dy]) => m.n(x + dx, y + dy, { r, kg: 0.05, mat: 'rubber' }));
  for (let i = 0; i < 4; i++) { m.l('rod', [c[i], c[(i + 1) % 4]], half ? { half, mat: 'rubber' } : {}); m.l('rod', [hub, c[i]]); }
  return { hub, spoke: c[0] };
}

function model(ground = null, groundMat) {
  const m = { nodes: [], links: [], ground, figs: {}, meshes: [], belts: [], racks: [], ...(groundMat ? { groundMat } : {}) };
  m.n = (x, y, o = {}) => (m.nodes.push({ x, y, ...o }), m.nodes.length - 1);
  m.l = (type, path, o = {}) => (m.links.push({ type, path, ...o }), m.links[m.links.length - 1]);
  return m;
}

// SAM, the Subject for Anomaly Modeling: a stick person who adds the human
// element of stupidity and squishiness. Feet standing on y. Bones are rods; hidden springs keep
// them upright until something hits hard enough to snap one.
export function stickman(m, x, y, walk = 0, size = 1) {
  let id = 0; while (m.figs['f' + id]) id++;
  const fig = 'f' + id, k = size; // size 1 is 21 cm tall; everything scales, mass by volume
  m.figs[fig] = { walk: walk * Math.sqrt(k), ko: false, ...(k !== 1 ? { size: k } : {}) };
  const o = (role, r, mass, extra = {}) => ({ fig, role, r: r * k, mass: +(mass * k ** 3).toFixed(4), ...extra });
  const y0 = y - 1.6 * k, P = (dx, dy, ...a) => m.n(x + dx * k, y0 + dy * k, o(...a));
  const fl = P(-3, 0, 'footL', 1, 0.6, { foot: true });
  const fr = P(3, 0, 'footR', 1, 0.6, { foot: true });
  const hip = P(0, -9, 'hip', 1, 1.5);
  const neck = P(0, -16, 'neck', 0, 1);
  const head = P(0, -19.5, 'head', 2.5, 0.8, { head: true });
  const hl = P(-4, -10, 'handL', 0.8, 0.3);
  const hr = P(4, -10, 'handR', 0.8, 0.3);
  const bone = { bone: true };
  for (const [a, b] of [[hip, fl], [hip, fr], [hip, neck], [neck, head], [neck, hl], [neck, hr]]) m.l('rod', [a, b], bone);
  const post = { hidden: true, breakAt: +(400 * k ** 3).toFixed(1), k: +(120 * k ** 2).toFixed(2) }; // a hard landing knocks SAM out, not these
  for (const [a, b] of [[head, fl], [head, fr], [neck, fl], [neck, fr], [fl, fr]]) m.l('spring', [a, b], post);
  for (const [a, b] of [[hl, hip], [hr, hip]]) m.l('elastic', [a, b], { hidden: true, k: +(20 * k ** 2).toFixed(2) });
  return fig;
}
export const anvil = (m, x, y) => m.n(x, y, { r: 3, mass: 30, shape: 'anvil', prop: true });
export const boulder = (m, x, y) => m.n(x, y, { r: 6, mass: 60, shape: 'boulder', prop: true, wheel: { R: 6, ang: 0, w: 0 } });
// A solid body: corners joined by stiff edges that collide, braced through a
// core node. The core carries 2/3 of the mass so it turns like a plate
// (a rectangle's inertia comes out m(w^2+h^2)/12). Edges are stiff for the
// mass they carry, about as stiff as a contact, so a 1 g part doesn't
// force a tiny step. em: the share of the whole body a corner brings to a
// contact, so a light corner still lands with the body's weight behind it.
// depth: cm into the screen, for the mass.
export const BODY_K = 2000; // N per cm, any edge length
// Stiffness per kg for light things: contacts and edges on a part under a few
// grams get K = KMASS x mass (a 0.06 g corner: 120 N/cm, still rigid under
// its own weight), so the step stays near 20 us instead of shrinking with it.
export const KMASS = 2e6;
export function solid(m, pts, o = {}) {
  const { mat = 'pla', depth = 1, kg } = o;
  let n = 0; while (m.nodes.some((p) => p.body === 'b' + n)) n++;
  const id = 'b' + n;
  let A = 0, cx = 0, cy = 0;
  pts.forEach(([x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; });
  A /= 2; cx /= 6 * A; cy /= 6 * A;
  const mass = kg ?? Math.max(1e-4, Math.abs(A) * depth * MATERIALS[mat].rho / 1000);
  const v = pts.map(([x, y]) => m.n(x, y, { body: id, group: id, r: 0.1, kg: mass / 3 / pts.length, em: mass / pts.length, mat, ...(pts.length > 8 ? { kc: +(8 / pts.length).toFixed(3) } : {}) })); // kc: many corners share a landing, each softer
  const core = m.n(cx, cy, { body: id, group: id, core: true, kg: mass * 2 / 3 });
  // every corner is braced to every other, so many corners add up: soften each brace to keep the sum steady
  const K = Math.min(BODY_K, KMASS * mass / 3 / pts.length) * Math.min(1, 6 / Math.min(pts.length, 8));
  const k = (a, b) => +(K * Math.hypot(m.nodes[a].x - m.nodes[b].x, m.nodes[a].y - m.nodes[b].y) / 10).toFixed(2);
  v.forEach((a, i) => { const b = v[(i + 1) % v.length]; m.l('hull', [a, b], { body: id, k: k(a, b), ...(mat !== 'pla' ? { mat } : {}) }); });
  const nv = v.length, pairs = new Set(), soft = (x) => nv > 8 ? +Math.min(x, K * 0.25).toFixed(2) : x; // big outlines: braces no stiffer than a short edge, so the step can stay long
  if (nv <= 8) { for (let i = 0; i < nv; i++) for (let j = i + 2; j < nv; j++) if (!(i === 0 && j === nv - 1)) pairs.add(i + ',' + j); }
  else for (let i = 0; i < nv; i++) for (const s of [2, Math.round(nv / 4), Math.floor(nv / 2)]) { const j = (i + s) % nv, a = Math.min(i, j), b = Math.max(i, j); if (b - a > 1 && !(a === 0 && b === nv - 1)) pairs.add(a + ',' + b); } // big outlines: a sparse truss, still rigid
  for (const ab of pairs) { const [a, b] = ab.split(',').map(Number); m.l('hull', [v[a], v[b]], { body: id, hidden: true, ghost: true, k: soft(k(v[a], v[b])) }); }
  for (const a of v) m.l('hull', [a, core], { body: id, hidden: true, ghost: true, k: soft(k(a, core)) });
  return { id, corners: v, core };
}
// Shapes for solid(), centred on 0,0, pointing +x.
export const SHAPES = {
  box: (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
  bolt: (L, d) => [[-L / 2, -d / 2], [L / 2 - d, -d / 2], [L / 2, 0], [L / 2 - d, d / 2], [-L / 2, d / 2]],
  disc: (r, n = 8) => Array.from({ length: n }, (_, i) => [r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)]),
};
const at = (pts, x, y, deg = 0) => { const a = deg * Math.PI / 180; return pts.map(([u, w]) => [x + u * Math.cos(a) - w * Math.sin(a), y + u * Math.sin(a) + w * Math.cos(a)]); };

// A flat spring from (x0, y0) to (x1, y1): a strip t mm thick, w mm wide,
// cut into segments about ds cm long. Each joint gets a bend spring of
// E·I / ds (I = w t³ / 12), so it bends like the real strip. clamp: the root
// is built in (pinned and held at its angle). Returns the joint indexes, root first.
export function leaf(m, x0, y0, x1, y1, o = {}) {
  const { t = 1.2, w = 10, mat = 'pla', clamp = true, ds = 1.2 } = o;
  let k = 0; while (m.nodes.some((p) => p.leaf === 'lf' + k)) k++;
  const id = 'lf' + k, L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(L / ds)), js = [];
  for (let i = 0; i <= n; i++) js.push(m.n(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, { leaf: id, group: id, ...(i === 0 && clamp ? { pin: true } : {}) }));
  for (let i = 1; i <= n; i++) m.l('leaf', [js[i - 1], js[i]], { leaf: id, t, w, mat, half: t / 20 });
  for (let i = 1; i < n; i++) m.l('flex', [js[i - 1], js[i], js[i + 1]], { leaf: id, hidden: true });
  if (clamp) { const g = m.n(x0 - (x1 - x0) / n, y0 - (y1 - y0) / n, { leaf: id, group: id, pin: true, hide: true }); m.l('flex', [g, js[0], js[1]], { leaf: id, hidden: true }); }
  tuneLeaf(m, id);
  return js;
}
// Masses and stiffnesses of a flat spring from its t, w and material.
export function tuneLeaf(m, id) {
  const segs = m.links.filter((l) => l.leaf === id && l.type === 'leaf'); if (!segs.length) return;
  const { t, w, mat } = segs[0], M = MATERIALS[mat] || MATERIALS.pla, tc = t / 10, wc = w / 10;
  const len = (l) => Math.hypot(m.nodes[l.path[1]].x - m.nodes[l.path[0]].x, m.nodes[l.path[1]].y - m.nodes[l.path[0]].y);
  const ds = segs.reduce((a, l) => a + len(l), 0) / segs.length, kg = Math.max(1e-5, tc * wc * ds * M.rho / 1000);
  for (const p of m.nodes) if (p.leaf === id && !p.hide) p.kg = +kg.toFixed(7);
  const K = Math.min(BODY_K, KMASS * kg);
  for (const l of segs) { l.k = +(K * len(l) / 10).toFixed(3); l.half = tc / 2; }
  // hinges sit at the joints, not mid-segment: stiffen them so a tip load bends the strip by F L³ / 3EI
  const n = segs.length, kt = +(M.E * wc * tc ** 3 / 12 / ds * (n + 1) * (2 * n + 1) / (2 * n * n)).toFixed(4);
  for (const l of m.links) if (l.leaf === id && l.type === 'flex') l.kt = kt;
}
// A cam: a solid outline (absolute points) fixed to a hub at (x, y) that
// turns on a pin. Its corners ride the hub like crank points, so it is exactly
// rigid and anything it pushes turns it back. Motor it from the hub's menu.
export function cam(m, x, y, pts, o = {}) {
  const { mass = 0.02, mat = 'pla', ...rest } = o;
  const R = Math.max(...pts.map(([u, v]) => Math.hypot(u - x, v - y)));
  const hub = wheel(m, x, y, +R.toFixed(2), { pin: true, mass, solid: false, ...rest });
  m.nodes[hub].wheel.cam = true;
  let k = 0; while (m.nodes.some((p) => p.body === 'b' + k)) k++;
  const id = 'b' + k;
  m.nodes[hub].group = id;
  const v = pts.map(([u, w]) => m.n(u, w, { body: id, group: id, mat, on: { hub, rr: Math.hypot(u - x, w - y), phi: Math.atan2(w - y, u - x) } }));
  v.forEach((a, i) => m.l('hull', [a, v[(i + 1) % v.length]], { body: id, k: 1, ...(mat !== 'pla' ? { mat } : {}) }));
  return { hub, corners: v, id };
}
// Rack and pinion between a wheel hub and a joint sliding on a track (degrees).
// R: pitch radius if not the wheel's own. oneWay: a pawl drive (forward strokes only).
export function rack(m, hub, j, o = {}) {
  const h = m.nodes[hub], p = m.nodes[j], a = (p.track ?? (p.rail ? 90 : 0)) * Math.PI / 180, u = [Math.cos(a), Math.sin(a)];
  const along = (p.x - h.x) * u[0] + (p.y - h.y) * u[1], nx = p.x - h.x - along * u[0], ny = p.y - h.y - along * u[1];
  const g = { hub, rack: j, u: [+u[0].toFixed(6), +u[1].toFixed(6)], sig: Math.sign(nx * u[1] - ny * u[0]) || 1, d0: +along.toFixed(4), ...o };
  (m.racks ||= []).push(g); return g;
}
// A wheel on a hub node. solid: it collides and rolls; gears and pulleys don't.
export function wheel(m, x, y, R, o = {}) {
  const { gear = false, solid = !gear && !o.pin, mass = 1, motor = 0, rpm, tmax, fric, ...rest } = o;
  return m.n(x, y, { mass, r: solid ? R : 0, ...rest, wheel: { R, ang: 0, w: 0, gear, motor, ...(rpm ? { rpm } : {}), ...(tmax ? { tmax } : {}), ...(fric ? { fric } : {}) } });
}
// A joint riding a wheel's rim at angle phi (radians, clockwise from +x).
export const rim = (m, hub, rr, phi) => { const h = m.nodes[hub]; return m.n(h.x + rr * Math.cos(phi), h.y + rr * Math.sin(phi), { on: { hub, rr, phi } }); };

// Weld the corner at j between members to a and b: it holds its angle (one stiff piece).
function weldAt(m, j, a, b) { m.l('flex', [a, j, b], { kt: 5000, hidden: true, weld: true }); }
// A walled rink, w by h half-sizes, pinned rods on layer 0.
function rink(m, w, h, layers = [0]) {
  for (const layer of layers) { // a wall on each layer: it stands taller than anything on them
    const c = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => m.n(x, y, { pin: true, ...(layer ? { layer } : {}) }));
    c.forEach((a, i) => m.l('rod', [a, c[(i + 1) % 4]]));
  }
}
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
  // Start here: small, one-idea machines to poke at. Each runs on Play.
  { group: 'Start here', id: 'seesaw', name: 'Seesaw launch', make() {
    // A 3 kg ball drops on one end; the 0.3 kg ball on the other end goes up.
    const m = model(0);
    const piv = m.n(0, -6, { pin: true }), a = m.n(-20, -1.2), b = m.n(20, -10.8); m.l('board', [a, piv]); m.l('board', [piv, b]);
    m.n(-18, -4, { r: 1.5, mass: 0.3, mat: 'rubber', trace: true });
    m.n(18, -45, { r: 2.5, mass: 3, mat: 'steel' });
    weldAt(m, piv, a, b); return m; } },
  { group: 'Start here', id: 'atwood', name: 'Counterweight pulley', make() {
    // 3 kg against 2 kg over one pulley: the heavy side wins, slowly. a = g·(3-2)/(3+2) = 2 m/s².
    const m = model();
    const top = wheel(m, 0, -30, 3, { pin: true, mass: 0.1 });
    const a = m.n(-3, 0, { mass: 3, trace: true }), b = m.n(3, -10, { mass: 2 });
    m.l('rope', [a, top, b]); return m; } },
  { group: 'Start here', id: 'lift', name: 'Pulley lift', make() {
    // A motor drum hauls rope over a top pulley and down to a moving pulley: the 10 kg load rises at half the rope speed.
    const m = model(0);
    const drum = wheel(m, -25, -5, 2.5, { pin: true, motor: 1, rpm: 60, tmax: 600 });
    const top = wheel(m, 0, -50, 3, { pin: true, mass: 0.3 }), anchor = m.n(6, -50, { pin: true });
    const low = wheel(m, 3, -15, 3, { mass: 0.3 }), load = m.n(3, -5, { mass: 10 });
    m.l('rope', [drum, top, low, anchor]); m.l('rod', [low, load]); return m; } },
  { group: 'Start here', id: 'simplecart', name: 'Simple cart', make() {
    // Two wheels and a frame. A push for a quarter second, then it coasts until rolling losses stop it.
    const m = model(0);
    const w1 = wheel(m, -6, -3, 3, { mass: 0.5 }), w2 = wheel(m, 6, -3, 3, { mass: 0.5 }), top = m.n(0, -8, { mass: 2, force: [15, 0], pushFor: 0.25, trace: true });
    m.l('rod', [w1, w2]); m.l('rod', [w1, top]); m.l('rod', [w2, top]); return m; } },
  { group: 'Start here', id: 'motorcar', name: 'Motor car up a hill', make() {
    // Rear-wheel drive on rubber tyres. Steeper than about 30° and the wheels spin.
    const m = model(0);
    const r0 = m.n(10, 0, { pin: true }), r1 = m.n(70, -20, { pin: true }), r2 = m.n(110, -20, { pin: true }); m.l('board', [r0, r1]); m.l('board', [r1, r2]);
    const w1 = wheel(m, -20, -3, 3, { mass: 0.5, motor: 1, rpm: 120, tmax: 60 }), w2 = wheel(m, -6, -3, 3, { mass: 0.5 }), top = m.n(-13, -9, { mass: 2, trace: true });
    m.l('rod', [w1, w2]); m.l('rod', [w1, top]); m.l('rod', [w2, top]); return m; } },
  { group: 'Start here', id: 'pendulum', name: 'Pendulum', make() {
    // 25 cm long: one swing there and back takes 2π√(L/g) ≈ 1 s.
    const m = model();
    const p = m.n(0, -25, { pin: true }), bob = m.n(25 * Math.sin(0.6), -25 + 25 * Math.cos(0.6), { r: 1.5, mass: 1, mat: 'steel', trace: true });
    m.l('rod', [p, bob]); return m; } },
  { group: 'Start here', id: 'double', name: 'Double pendulum (chaos)', make() {
    // Two arms, one hinge each. Nudge the start by a millimetre and the path is different every time.
    const m = model();
    const p = m.n(0, -30, { pin: true }), a = m.n(15, -30, { mass: 1 }), b = m.n(30, -32, { r: 1.2, mass: 1, trace: true });
    m.l('rod', [p, a]); m.l('rod', [a, b]); return m; } },
  { group: 'Start here', id: 'cradle', name: "Newton's cradle", make() {
    // Five steel balls touching. Lift one, let go: one flies out the far side.
    const m = model();
    for (let k = 0; k < 5; k++) {
      const x = (k - 2) * 4, p = m.n(x, -30, { pin: true });
      const ball = k === 0 ? m.n(x - 15 * Math.sin(0.7), -30 + 15 * Math.cos(0.7), { r: 2, mass: 0.2, mat: 'steel', bounce: 1 }) : m.n(x, -15, { r: 2, mass: 0.2, mat: 'steel', bounce: 1 });
      m.l('rope', [p, ball]);
    }
    return m; } },
  { group: 'Start here', id: 'bouncer', name: 'Spring and weight', make() {
    // A 1 kg weight hangs 10 cm down a spring of about 1 N/cm; pulled 5 cm further, it bobs √(k/m)/2π ≈ 1.6 times a second.
    const m = model();
    const top = m.n(0, -30, { pin: true, mass: 1 }), w = m.n(0, 5, { mass: 1, trace: true });
    m.l('spring', [top, w], { k: 2, rest: 20 }); return m; } },
  { group: 'Start here', id: 'dominoes', name: 'Dominoes', make() {
    // Eight wooden dominoes, the first already leaning.
    const m = model(0);
    solid(m, at(SHAPES.box(2, 10), 0.6, -5.3, 12), { mat: 'wood', kg: 0.1 }); // the first one, already tipping
    for (let k = 1; k < 8; k++) solid(m, at(SHAPES.box(2, 10), 6 * k, -5.1), { mat: 'wood', kg: 0.1 });
    return m; } },
  { group: 'Start here', id: 'wrecking', name: 'Wrecking ball', make() {
    // A 4 kg ball on a 30 cm rope swings into a stack of wooden blocks.
    const m = model(0);
    const p = m.n(0, -50, { pin: true }), ball = m.n(-30 * Math.sin(1.1), -50 + 30 * Math.cos(1.1), { r: 3, mass: 4, mat: 'steel' });
    m.l('rope', [p, ball]);
    for (let k = 0; k < 4; k++) solid(m, at(SHAPES.box(5, 5), 6, -2.6 - 5.2 * k), { mat: 'wood', kg: 0.3 });
    return m; } },
  { group: 'Start here', id: 'bowling', name: 'Bowling', make() {
    // A ball rolls down a ramp and into six pins.
    const m = model(0);
    const r0 = m.n(-60, -25, { pin: true }), r1 = m.n(-25, 0, { pin: true }); m.l('board', [r0, r1]);
    m.n(-57, -28.5, { r: 2, mass: 1, mat: 'rubber', trace: true });
    for (let k = 0; k < 6; k++) solid(m, at(SHAPES.box(2, 8), 5 + 4 * k, -4.1), { mat: 'wood', kg: 0.1 });
    return m; } },
  { group: 'Start here', id: 'weldvs', name: 'Welded vs hinged', make() {
    // Same L off the same welded mount, same weight. Left: the corner is a plain joint, so it folds. Right: welded.
    const m = model();
    for (const [x, w] of [[-15, false], [10, true]]) {
      const wall = m.n(x, -30, { pin: true }), piv = m.n(x, -20, { pin: true }), c = m.n(x, -5), t = m.n(x + 10, -5, { mass: 1 });
      m.l('rod', [wall, piv]); weldAt(m, piv, wall, c); m.l('rod', [piv, c]); m.l('rod', [c, t]); if (w) weldAt(m, c, piv, t);
    }
    return m; } },
  // Bearings: a joint where one member turns against another, with a motor or a brake. Wheels don't have to be round.
  { group: 'Bearings', id: 'squarecart', name: 'Reinventing the wheel', make() {
    // Square wheels on flat ground. The rear bearing's motor turns one spoke against the frame; the ride is lumpy.
    const m = model(0); const hubs = [];
    for (const x of [-8, 8]) hubs.push(squareWheel(m, x, -3.3, 3));
    const top = m.n(0, -11, { mass: 1 });
    m.l('rod', [hubs[0].hub, hubs[1].hub]); m.l('rod', [hubs[0].hub, top]); m.l('rod', [hubs[1].hub, top]);
    m.nodes[hubs[0].hub].bear = { rot: hubs[0].spoke, sta: hubs[1].hub, motor: 1, rpm: 30, tmax: 60 };
    m.nodes[hubs[0].hub].trace = true;
    return m; } },
  // Curves: smooth fixed tracks from a formula. Drag their ends; tap one for its shape and numbers.
  { group: 'Curves', id: 'brachisto', name: 'Race to the bottom (brachistochrone)', make() {
    // Three frictionless pucks from the same start to the same finish. The straight ramp is shortest;
    // the cycloid drops steeply first, dips below the finish and still wins. Each track is on its own layer.
    const m = model(null); m.curves = [];
    const A = [-25, -25], B = [25, 0];
    ['line', 'parabola', 'cycloid'].forEach((kind, L) => {
      m.curves.push({ kind, A, B, mat: 'ice', half: 0.2, ...(kind === 'parabola' ? { k: 8 } : {}), ...(L ? { layer: L } : {}) });
      m.curves.push({ kind: 'line', A: B, B: [45, 0], mat: 'ice', half: 0.2, ...(L ? { layer: L } : {}) }, { kind: 'arc', A: [45, 0], B: [50, -5], k: 1.5, mat: 'wood', half: 0.2, ...(L ? { layer: L } : {}) });
      const s = curveAt(m.curves[m.curves.length - 3], 0.004);
      m.n(s.x + s.nx * 1.2, s.y + s.ny * 1.2, { r: 1, kg: 0.05, mat: 'teflon', trace: true, ...(L ? { layer: L } : {}) });
    });
    return m; } },
  { group: 'Curves', id: 'tautochrone', name: 'All in good time (tautochrone)', make() {
    // A cycloid bowl: let go from any height and you reach the bottom in the same time, π·√(R/g).
    // Three frictionless pucks start high, middling and low (each on its own layer) and arrive together.
    const m = model(null); m.curves = [];
    const H = 20, W = Math.PI / 2 * H; // half a cycloid arch: its bottom is flat at (0, 0)
    [0.02, 0.3, 0.6].forEach((u, L) => {
      const lay = L ? { layer: L } : {};
      m.curves.push({ kind: 'cycloid', A: [-W, -H], B: [0, 0], mat: 'ice', half: 0.2, ...lay }, { kind: 'cycloid', A: [W, -H], B: [0, 0], mat: 'ice', half: 0.2, ...lay });
      const s = curveAt(m.curves[m.curves.length - 2], u);
      m.n(s.x + s.nx * 1.2, s.y + s.ny * 1.2, { r: 1, kg: 0.05, mat: 'teflon', trace: true, ...lay });
    });
    return m; } },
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
    // An arm with a magnet in its tip (N facing down) held by a fixed magnet (S facing up) against a spring.
    nodes: [n(0, -20, { pin: true }), n(0, 10, { magnet: 1 }), n(0, 10.8, { pin: true, magnet: -1 }), n(-20, 10, { pin: true })],
    links: [l('rod', 0, 1), l('spring', 1, 3)] },
  { group: 'Springs & magnets', id: 'magrepel', name: 'Mag levitation',
    nodes: [n(0, 10, { pin: true, magnet: 1 }), n(0, 8, { rail: true, magnet: -1, mass: 0.5 })], links: [] },
  { group: 'Structures', id: 'cantilever', name: 'Cantilever',
    nodes: [n(-20, -10, { pin: true }), n(-20, 10, { pin: true }), n(10, -10, { mass: 8 })],
    links: [l('rod', 0, 2), l('rod', 1, 2)] },
  { group: 'Structures', id: 'warren', name: 'Warren truss',
    nodes: [n(-40, 0, { pin: true }), n(-20, 0, { mass: 5 }), n(0, 0, { mass: 5 }), n(20, 0, { mass: 5 }), n(40, 0, { roller: true }),
      n(-30, -17), n(-10, -17), n(10, -17), n(30, -17)],
    links: [l('rod', 0, 1), l('rod', 1, 2), l('rod', 2, 3), l('rod', 3, 4), l('rod', 5, 6), l('rod', 6, 7), l('rod', 7, 8),
      l('rod', 0, 5), l('rod', 5, 1), l('rod', 1, 6), l('rod', 6, 2), l('rod', 2, 7), l('rod', 7, 3), l('rod', 3, 8), l('rod', 8, 4)] },
  { group: 'Rotating', id: 'realtackle', name: 'Tackle with real pulleys', make() {
    const m = model();
    const a = m.n(-12, -35, { pin: true }), top = wheel(m, 0, -35, 3, { pin: true, mass: 0.5 }), low = wheel(m, -6, 0, 3, { mass: 0.5 });
    const load = m.n(-6, 12, { mass: 10 }), hand = m.n(15, 5, { force: [0, 54] }); // a bit over half: the ropes lean
    m.l('rope', [a, low, top, hand]); m.l('rod', [low, load]); return m; } },
  { group: 'Rotating', id: 'winch', name: 'Motor winch', make() {
    const m = model();
    const drum = wheel(m, -30, 0, 3, { pin: true, motor: 1, rpm: 30, tmax: 60 }), top = wheel(m, 20, -30, 3, { pin: true, mass: 0.3 });
    const load = m.n(20, 15, { mass: 5 });
    m.l('rope', [drum, top, load]); return m; } },
  { group: 'Rotating', id: 'crank', name: 'Crank and slider', make() {
    const m = model();
    const hub = wheel(m, -20, 0, 8, { pin: true, mass: 2, motor: 1, rpm: 40, tmax: 500 });
    const c = rim(m, hub, 7, 0), slider = m.n(20, 0, { roller: true, mass: 0.5 }), wall = m.n(40, 0, { pin: true });
    m.l('rod', [c, slider]); m.l('spring', [slider, wall], { k: 10 }); return m; } },
  { group: 'Rotating', id: 'geartrain', name: 'Gear train lift', make() {
    const m = model();
    const small = wheel(m, 0, 0, 3, { pin: true, gear: true, mass: 0.2, motor: 1, rpm: 60, tmax: 300 });
    const big = wheel(m, 12, 0, 9, { pin: true, gear: true, mass: 1 });
    m.meshes.push({ a: small, b: big });
    const load = m.n(21, 30, { mass: 6 }); m.l('rope', [big, load], { endSgn: [-1, 1] }); return m; } },
  { group: 'Rotating', id: 'beltdrive', name: 'Belt drive', make() {
    const m = model();
    const a = wheel(m, -20, 0, 3, { pin: true, motor: 1, rpm: 90, tmax: 200, mass: 0.3 }), b = wheel(m, 20, 0, 8, { pin: true, mass: 3 });
    m.belts.push({ a, b });
    const c = rim(m, b, 7, -Math.PI / 2), arm = m.n(20, -25, { mass: 0.5 }); m.l('rod', [c, arm]); m.l('rod', [b, arm]); return m; } },
  { group: 'Rotating', id: 'cart', name: 'Cart down a ramp', make() {
    const m = model(0);
    const r0 = m.n(-90, -40, { pin: true }), r1 = m.n(-20, 0, { pin: true }); m.l('rod', [r0, r1]);
    const w1 = wheel(m, -86, -47, 3), w2 = wheel(m, -74, -40, 3), top = m.n(-78, -50, { mass: 4 });
    m.l('rod', [w1, w2]); m.l('rod', [w1, top]); m.l('rod', [w2, top]); return m; } },
  { group: 'Friction', id: 'ramp', name: 'Ramp test', make() {
    // tan 26.6° = 0.5: blocks with grip over 0.5 on wood stay put.
    const m = model(0); const a = m.n(-60, -30, { pin: true }), b = m.n(0, 0, { pin: true }); m.l('board', [a, b]);
    ['rubber', 'tpu', 'wood', 'pla', 'ice'].forEach((mat, i) => m.n(-52 + i * 9, -26 + i * 4.5 - 2.4, { r: 1.2, mass: 1, mat }));
    return m; } },
  { group: 'Friction', id: 'iceskate', name: 'SAM on ice', make() {
    const m = model(0, 'ice'); stickman(m, -40, 0, 25); return m; } },
  { group: 'Friction', id: 'wheelspin', name: 'Hill climb, ice vs concrete', make() {
    // 0.3 slope: rubber on concrete grips, rubber on ice (0.17) spins and slides back.
    const m = model(70); const yAt = (y0, x) => y0 - 0.3 * (x + 80);
    const cart = (y0, mat) => {
      const f0 = m.n(-80, y0, { pin: true }), f1 = m.n(60, yAt(y0, 60), { pin: true }); m.l(mat === 'ice' ? 'board' : 'beam', [f0, f1], { mat });
      const w1 = wheel(m, -60, yAt(y0, -60) - 4, 3, { motor: 1, rpm: 60, tmax: 300 }), w2 = wheel(m, -48, yAt(y0, -48) - 4, 3), top = m.n(-54, yAt(y0, -54) - 11, { mass: 3 });
      m.l('rod', [w1, w2]); m.l('rod', [w1, top]); m.l('rod', [w2, top]); };
    cart(-10, 'ice'); cart(40, 'concrete'); return m; } },
  { group: 'Launchers', id: 'bandlaunch', name: 'Band launcher (example)', make() {
    // A carriage on a track, pulled by two #16 loops folded round a muzzle pulley,
    // held by a catch, throws a 1 g slug off its face. Carriage 15 g: watch where the energy goes.
    const m = model(120);
    const floor0 = m.n(-14, 0, { pin: true }), floor1 = m.n(4, 0, { pin: true }); m.l('spar', [floor0, floor1], { mat: 'pla' });
    const ct = m.n(-10, -1.6, { roller: true, kg: 0.008 }), cb = m.n(-10, 1.2, { roller: true, kg: 0.007 }); m.l('rod', [ct, cb]);
    m.n(-9.2, -1.0, { r: 0.4, kg: 0.001, mat: 'pla', trace: true, cd: 0.8 }); // the slug, resting on the floor
    const pulley = wheel(m, 4, 2.4, 0.5, { pin: true, mass: 0.005 }), station = m.n(-4, 2.4, { pin: true });
    m.l('band', [cb, pulley, station], { size: '16', loops: 2 });
    const bump = m.n(1.5, 1.8, { pin: true, r: 0.3, mat: 'tpu' });
    const sear = m.n(-12, 1.2, { pin: true }); m.l('rod', [cb, sear], { latch: true });
    return m; } },
  { group: 'Bodies', id: 'tumble', name: 'Bolt off a ramp', make() {
    // An 8 cm PLA bolt slides down a 32° wooden ramp (μ 0.42 < tan 32°) and tumbles off the end.
    const m = model(0);
    const a = m.n(-60, -45, { pin: true }), b = m.n(-20, -20, { pin: true }); m.l('board', [a, b]);
    const ang = Math.atan2(25, 40) * 180 / Math.PI, nx = Math.sin(ang * Math.PI / 180), ny = -Math.cos(ang * Math.PI / 180);
    solid(m, at(SHAPES.bolt(8, 0.8), -50 + nx * 1.15, -38.75 + ny * 1.15, ang), { kg: 0.004 });
    return m; } },
  { group: 'Bodies', id: 'hopper', name: 'Candy hopper jam test', make() {
    // Pez-sized bricks (1.6 × 0.9 cm, 0.7 g) poured into a funnel with a 3 cm throat. Some runs flow, some bridge.
    const m = model(0);
    // the spars are 1.2 cm thick, so a 3 cm throat leaves 1.8 cm: a brick passes end-on, not crossways
    const l0 = m.n(-10, -30, { pin: true }), l1 = m.n(-1.5, -18, { pin: true }), r0 = m.n(10, -30, { pin: true }), r1 = m.n(1.5, -18, { pin: true });
    m.l('spar', [l0, l1], { mat: 'pla' }); m.l('spar', [r0, r1], { mat: 'pla' });
    for (let i = 0; i < 6; i++) solid(m, at(SHAPES.box(1.6, 0.9), -3 + (i % 3) * 3, -34 - Math.floor(i / 3) * 2.5, i * 37), { kg: 0.0007 });
    return m; } },
  { group: 'Bodies', id: 'trapdoor', name: 'Trapdoor with a stop', make() {
    // A 12 cm gate hinged at its left corner, held shut by a catch. At 0.3 s the catch
    // lets go, the gate swings down until its stop pulls tight at 60°, and the candy slides off.
    const m = model(0);
    const g = solid(m, [[0, -20], [12, -20], [12, -19], [0, -19]], { mat: 'pla' });
    m.nodes[g.corners[0]].pin = true;
    const tip = g.corners[1], hold = m.n(12, -21, { pin: true });
    m.l('limit', [tip, hold], { max: 2 * 12 * Math.sin(Math.PI / 6) });
    m.l('rod', [g.corners[2], m.n(12, -16, { pin: true })], { latch: true });
    solid(m, at(SHAPES.box(1.6, 0.9), 8, -20.6), { kg: 0.0007 });
    return m; } },
  { group: 'Mechanisms', id: 'cantilever-leaf', name: 'Flat spring, tip load', make() {
    // A 10 cm PLA strip, 1.5 × 10 mm, built in at the left, 20 g on the tip:
    // theory says it dips F L³ / 3EI = 0.196 × 1000 / (3 × 98.4) = 0.66 cm.
    const m = model(); const js = leaf(m, -5, 0, 5, 0, { t: 1.5, w: 10 });
    m.nodes[js[js.length - 1]].kg = 0.02; return m; } },
  { group: 'Off the print bed', id: 'pezgate', name: 'Pez gate (magnet trapdoor)', make() {
    // Sam's sketch: two L-arms on pivots, magnet tips meeting under the Pez, springs pulling the tops outward
    // so it rests shut. A thumb (let go at 0.5 s) pushes the Pez down: the magnets part, the legs swing
    // down and the uprights fold in onto the Pez's sides, holding it cocked.
    const m = model(null);
    const arm = (sx) => { // sx -1 left, +1 right
      const piv = m.n(3 * sx, 0, { pin: true }), top = m.n(3 * sx, -5, { kg: 0.001 }), tip = m.n(0.3 * sx, 0, { kg: 0.001, r: 0.3, magnet: 0.15 * sx, mat: 'pla' });
      m.l('rod', [piv, top], { mat: 'pla', half: 0.15 }); m.l('rod', [piv, tip], { mat: 'pla', half: 0.15 }); m.l('flex', [top, piv, tip], { kt: 2000, hidden: true }); // the L is one stiff piece
      const anchor = m.n(7 * sx, -5, { pin: true }); m.l('spring', [top, anchor], { k: 0.1, rest: 2 });
      m.n(3.6 * sx, -4.5, { pin: true, r: 0.4, mat: 'pla' }); // the frame the arm rests against when shut
    };
    arm(-1); arm(1);
    solid(m, at(SHAPES.box(2.6, 4), 0, -2.45), { mat: 'pla', kg: 0.0015 });
    const thumb = m.n(0, -6, { r: 0.6, kg: 0.03, track: 90, force: [0, 12], mat: 'flesh' }), hold = m.n(0, -9, { pin: true });
    m.l('rod', [thumb, hold], { latch: true, fireAt: 0.5 });
    m.l('limit', [thumb, hold], { max: 6.2 }); // a thumb only goes so far: 2 cm past the Pez's top
    return m; } },
  // From above: these run in the top view, where gravity presses parts onto the table.
  { group: 'From above', id: 'puck', name: 'Air hockey', make() {
    // A puck flicked across a floating (frictionless) table. Change the table to felt and it stops.
    const m = model(); m.view = 'top'; m.table = 'float';
    rink(m, 15, 8);
    m.n(-12.2, 0, { r: 1.5, kg: 0.02, mat: 'teflon', bounce: 0.9, trace: true, force: [0.46, -0.2], pushFor: 0.05 });
    return m; } },
  { group: 'From above', id: 'crankslide', name: 'Crank and slider on the bed', make() {
    // A motor crank drags a PLA block back and forth across wood. The table's friction is what the motor fights.
    const m = model(); m.view = 'top'; m.table = 'wood';
    const hub = wheel(m, 0, 0, 2, { pin: true, mass: 0.05, motor: 1, rpm: 30, tmax: 50 });
    const c = rim(m, hub, 2, 0), b = m.n(9, 0, { track: 0, r: 0.8, kg: 0.05, mat: 'pla', trace: true });
    m.l('rod', [c, b]); return m; } },
  { group: 'From above', id: 'overpass', name: 'Over and under', make() {
    // Two pucks, two layers. The bridge (layer 1) stops the top puck; the bottom puck slides under it to the wall.
    const m = model(); m.view = 'top'; m.table = 'float';
    rink(m, 15, 8, [0, 1]);
    const a = m.n(2, -8, { pin: true, layer: 1 }), b = m.n(2, 8, { pin: true, layer: 1 }); m.l('rod', [a, b]);
    m.n(-12.2, -3, { r: 1.2, kg: 0.02, mat: 'teflon', bounce: 0.9, trace: true, force: [0.4, 0], pushFor: 0.05 });
    m.n(-12.2, 3, { r: 1.2, kg: 0.02, mat: 'teflon', layer: 1, bounce: 0.9, trace: true, force: [0.4, 0], pushFor: 0.05 });
    return m; } },
  { group: 'Mechanisms', id: 'rackpinion', name: 'Rack and pinion lift', make() {
    // A motor turns a 1.5 cm pinion; the rack rides a vertical rail and lifts 200 g.
    const m = model();
    const pin = wheel(m, 0, 0, 1.5, { pin: true, gear: true, mass: 0.1, motor: -1, rpm: 15, tmax: 200 });
    const r = m.n(1.5, 0, { rail: true, kg: 0.01 }), load = m.n(1.5, 8, { mass: 0.2 });
    m.l('rod', [r, load]); m.nodes[load].rail = true;
    rack(m, pin, r); return m; } },
  { group: 'Mechanisms', id: 'camfollow', name: 'Cam and follower', make() {
    // An egg cam on a motor lifts a spring-loaded follower 1.5 cm once a turn.
    const m = model();
    const pts = Array.from({ length: 16 }, (_, i) => { const a = i / 16 * 2 * Math.PI, r = 2 + 1.5 * Math.max(0, Math.cos(a + Math.PI / 2)) ** 2; return [r * Math.cos(a), r * Math.sin(a)]; });
    const c = cam(m, 0, 0, pts, { kg: 0.01, motor: 1, rpm: 30, tmax: 100 });
    const f = m.n(0, -3.8, { rail: true, r: 0.3, kg: 0.005, mat: 'pla', trace: true }), top = m.n(0, -12, { pin: true });
    m.l('spring', [f, top], { k: 0.5, rest: 10 }); // squeezed 1.8 cm: it presses the follower onto the cam
    return m; } },
  { group: 'Mechanisms', id: 'ratchetdrop', name: 'Ratchet holds a load', make() {
    // A drum with a pawl: the weight can't unwind it. Turn the pawl off from the drum's menu and it falls.
    const m = model();
    const d = wheel(m, 0, 0, 2, { pin: true, mass: 0.2 }); m.nodes[d].wheel.ratchet = 1;
    const load = m.n(2, 15, { mass: 0.5 }); m.l('rope', [d, load], { endSgn: [1, 1] });
    return m; } },
  { group: 'Off the print bed', id: 'spoon', name: 'Spoon catapult', make() {
    // Lid module from Doo(dle)dad: a PLA strip, 1.6 × 12 mm and 9.6 cm long, built into the lid,
    // with a cup on the tip. A catch holds it pulled down 2.5 cm; at 0.3 s (or Fire) it flicks a Pez.
    const m = model(0);
    const lid0 = m.n(-3, -1.5, { pin: true }), lid1 = m.n(12, -1.5, { pin: true }); m.l('board', [lid0, lid1], { mat: 'pla' });
    // the arm points back over the lid so the throw goes forward, to the right
    const ang = -160 * Math.PI / 180, L = 9.6, x0 = 9, y0 = -2.5, ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux; // n: up off the strip
    const js = leaf(m, x0, y0, x0 + L * ux, y0 + L * uy, { t: 1.6, w: 12, ds: 1.2 });
    const n = js.length - 1, tip = js[n], P = (j) => m.nodes[j];
    m.l('rod', [js[n - 2], tip], { hidden: true, ghost: true }); // the cup end doesn't bend
    const lipF = m.n(P(tip).x + nx * 0.9, P(tip).y + ny * 0.9, { group: P(tip).group, kg: 0.0003 }), lipB = m.n(P(js[n - 2]).x + nx * 0.6, P(js[n - 2]).y + ny * 0.6, { group: P(tip).group, kg: 0.0003 });
    m.l('spar', [tip, lipF], { mat: 'pla', half: 0.1 }); m.l('rod', [js[n - 1], lipF], { hidden: true, ghost: true });
    m.l('spar', [js[n - 2], lipB], { mat: 'pla', half: 0.1 }); m.l('rod', [js[n - 1], lipB], { hidden: true, ghost: true });
    const c = [P(js[n - 1]).x + nx * 0.6, P(js[n - 1]).y + ny * 0.6];
    const pez = solid(m, at(SHAPES.box(1.6, 0.9), c[0], c[1], ang * 180 / Math.PI), { kg: 0.0007 });
    m.nodes[pez.corners[0]].trace = true; m.nodes[pez.corners[0]].cd = 1.05;
    const hook = m.n(P(tip).x, P(tip).y + 3.2, { pin: true });
    m.l('rod', [tip, hook], { latch: true, rest: 0.7, k: 2 }); // a short, soft catch: it pulls the tip down to it
    return m; } },
  { group: 'Off the print bed', id: 'magblock', name: 'Magnetic catapult block', make() {
    // Test block: a carriage on a 25° track with a magnet whose N faces the N of a fixed one behind it.
    // Pulled back (the tab) and held by a click lock; at 0.3 s (or Fire) the magnets
    // throw it 4 cm up the track into its stop, and the Pez carries on.
    const m = model(0);
    const a = -25, r = a * Math.PI / 180, u = [Math.cos(r), Math.sin(r)], nv = [u[1], -u[0]], O = [-6, -3];
    const at2 = (s, h = 0) => [O[0] + u[0] * s + nv[0] * h, O[1] + u[1] * s + nv[1] * h];
    const base0 = m.n(...at2(-2, -0.8), { pin: true }), base1 = m.n(...at2(11, -0.8), { pin: true }); m.l('board', [base0, base1], { mat: 'pla' });
    m.n(...at2(0), { pin: true, magnet: 0.8, mang: r }); // the fixed magnet, N facing up the track
    const R = m.n(...at2(1.5), { track: a, magnet: 0.8, mang: r + Math.PI, kg: 0.004 }), F = m.n(...at2(5), { track: a, kg: 0.002 });
    const lip = m.n(...at2(1.5, 1.6), { kg: 0.0004 }); // taller than the Pez, so it pushes the whole back face
    m.l('spar', [R, F], { mat: 'pla', half: 0.12 }); m.l('spar', [R, lip], { mat: 'pla', half: 0.12 }); m.l('rod', [F, lip], { hidden: true, ghost: true });
    const pez = solid(m, at(SHAPES.box(1.6, 0.9), ...at2(2.6, 0.6), a), { kg: 0.0007 });
    m.nodes[pez.corners[0]].trace = true;
    m.l('rod', [R, m.n(...at2(-1), { pin: true })], { latch: true }); // click lock
    m.l('limit', [R, m.n(...at2(9.5), { pin: true })], { min: 4 }); // end of travel: 4 cm
    return m; } },
  { group: 'Off the print bed', id: 'pezcannon', name: 'Lever-action Pez cannon (firing stroke)', make() {
    // Cocked and loaded: the bottom Pez sits in the breech, three more wait in the magazine.
    // A #16 band pulls the plunger; the sear lets go at 0.3 s (or Fire). The plunger stops
    // 1.2 cm into the barrel and the Pez flies on. Then the magazine drops the next one onto the plunger.
    const m = model(6);
    const P = (x, y, o) => m.n(x, y, { pin: true, ...o }), wall = (a, b) => m.l('spar', [P(...a), P(...b)], { mat: 'pla', half: 0.15 });
    // a solid's corners are 1 mm round, so a 9 mm Pez needs about 11 mm plus the walls
    wall([-7, 1], [13, 1]); // barrel floor
    wall([2.05, -0.6], [13, -0.6]); // barrel roof, from the magazine forward
    wall([-7, -0.6], [-0.35, -0.6]); // roof over the plunger
    wall([-0.35, -0.6], [-0.35, -6]); wall([2.05, -0.6], [2.05, -6]); // magazine
    for (let i = 0; i < 4; i++) { const b = solid(m, SHAPES.box(1.6, 0.9).map(([x, y]) => [x + 0.85, y + 0.25 - i * 1.15]), { kg: 0.0007 }); if (!i) { m.nodes[b.corners[0]].trace = true; m.nodes[b.corners[0]].cd = 1.05; } }
    const pt = m.n(-0.45, 0.05, { roller: true, kg: 0.002 }), pb = m.n(-0.45, 0.7, { roller: true, kg: 0.002 }), tail = m.n(-3, 0.4, { roller: true, kg: 0.002 });
    m.l('spar', [pt, pb], { mat: 'pla', half: 0.12 }); m.l('rod', [pt, tail], { ghost: true }); m.l('rod', [pb, tail], { ghost: true });
    const pul = wheel(m, 6, 2, 0.4, { pin: true, mass: 0.005 }); m.l('band', [tail, pul, P(2, 2)], { size: '16', loops: 1 }); // about 2x stretched
    m.l('rod', [tail, P(-5, 0.4)], { latch: true }); // sear
    m.l('limit', [pb, P(5, 0.7)], { min: 4.25 }); // plunger stop, 1.2 cm into the barrel
    return m; } },
  { group: 'Off the print bed', id: 'pezdrum', name: 'Pez shooter v2 (drum feed)', make() {
    // One trigger pull: a rack under the drum turns it a third of a turn,
    // carrying the Pez at the top of the magazine round and down into the barrel chute.
    // A ratchet stops the drum running back. The finger is a 2 N pull, held until 0.3 s.
    const m = model(8);
    const pts = []; // three pockets 1.3 cm wide, 1.2 cm deep, in a 2 cm drum, Pez end-on
    for (let k = 0; k < 3; k++) {
      const c = -Math.PI / 2 + k * 2 * Math.PI / 3, ar = Math.asin(0.65 / 2), af = Math.asin(0.65 / 0.8);
      pts.push([2 * Math.cos(c - ar), 2 * Math.sin(c - ar)], [0.8 * Math.cos(c - af), 0.8 * Math.sin(c - af)], [0.8 * Math.cos(c + af), 0.8 * Math.sin(c + af)], [2 * Math.cos(c + ar), 2 * Math.sin(c + ar)]);
      for (const t of [0.33, 0.66]) { const a = c + ar + t * (2 * Math.PI / 3 - 2 * ar); pts.push([2 * Math.cos(a), 2 * Math.sin(a)]); }
    }
    const d = cam(m, 0, 0, pts, { kg: 0.005, fric: 0.3 }); m.nodes[d.hub].wheel.ratchet = 1;
    const P = (x, y) => m.n(x, y, { pin: true }), wall = (a, b) => m.l('spar', [P(...a), P(...b)], { mat: 'pla', half: 0.1 });
    wall([-0.8, -2.1], [-0.8, -7.5]); wall([0.8, -2.1], [0.8, -7.5]); // magazine over the top pocket
    wall([-2.25, -2.1], [-2.25, 2.3]); wall([-2.25, 2.3], [7, 5]); // housing, left, and the chute floor
    wall([2.25, -2.1], [2.25, -0.2]); wall([2.25, -0.2], [7, 1.6]); // housing, right, and the chute roof
    for (let i = 0; i < 4; i++) solid(m, SHAPES.box(0.9, 0.9).map(([x, y]) => [x, y - 1.5 - i * 1.15]), { kg: 0.0007 });
    // the pinion: 1 cm pitch radius on the drum's shaft, behind it; its rack runs under the hub
    const t = m.n(0, 1, { track: 0, kg: 0.004, force: [-2, 0] }); // the trigger, finger pulling it back
    rack(m, d.hub, t, { R: 1 }); // locked through the stroke; the pawl slips on the way back (not run here)
    m.l('rod', [t, P(2, 1)], { latch: true, ghost: true });
    m.l('limit', [t, P(-4, 1)], { min: 4 - 2 * Math.PI / 3 }); // a pull of one pocket
    return m; } },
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

// Office-style shapes for the Shape tool: outlines in a unit box (-0.5..0.5), scaled to the dragged box.
const ring = (n, r, a0 = 0, a1 = 2 * Math.PI, ry = r) => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / (n - 1); return [r * Math.cos(a), ry * Math.sin(a)]; });
const ngon = (n) => Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return [0.5 * Math.cos(a), 0.5 * Math.sin(a)]; });
const starP = (n, inner) => Array.from({ length: 2 * n }, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / n, r = i % 2 ? inner : 0.5; return [r * Math.cos(a), r * Math.sin(a)]; });
const E = 0.06; // the slit that lets a ring be one outline
export const SHAPE_KINDS = {
  circle: { label: 'Circle', square: true, pts: () => ring(12, 0.5, 0, 2 * Math.PI * 11 / 12) },
  oval: { label: 'Oval', pts: () => ring(12, 0.5, 0, 2 * Math.PI * 11 / 12) },
  rect: { label: 'Rectangle', pts: () => [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
  rounded: { label: 'Rounded rectangle', pts: () => [[0.3, -0.3], [0.3, 0.3], [-0.3, 0.3], [-0.3, -0.3]].flatMap(([cx, cy], q) => ring(4, 0.2, (q - 1) * Math.PI / 2, q * Math.PI / 2).map(([x, y]) => [cx + x, cy + y])) },
  tri: { label: 'Triangle', pts: () => [[0, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
  right: { label: 'Right triangle', pts: () => [[-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
  ...Object.fromEntries([4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [`poly${n}`, { label: `${['', '', '', '', 'Square (4)', 'Pentagon', 'Hexagon', 'Heptagon', 'Octagon', 'Nonagon', 'Decagon', 'Hendecagon', 'Dodecagon'][n]}${n > 4 ? ` (${n})` : ''}`, square: true, pts: () => n === 4 ? [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] : ngon(n) }])),
  diamond: { label: 'Diamond', pts: () => [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]] },
  para: { label: 'Parallelogram', pts: () => [[-0.25, -0.5], [0.5, -0.5], [0.25, 0.5], [-0.5, 0.5]] },
  trap: { label: 'Trapezoid', pts: () => [[-0.25, -0.5], [0.25, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
  semi: { label: 'Semicircle', pts: () => ring(14, 0.5, Math.PI, 2 * Math.PI, 1).map(([x, y]) => [x, 0.5 + y]) },
  chord: { label: 'Circle chord', pts: () => ring(16, 0.5, Math.PI * 0.75, Math.PI * 2.25) },
  pie: { label: 'Pie (three quarters)', pts: () => [[0, 0], ...ring(16, 0.5, Math.PI / 2, Math.PI * 2)] },
  torus: { label: 'Torus (ring)', pts: () => [...ring(11, 0.5, E, 2 * Math.PI - E), ...ring(9, 0.3, 2 * Math.PI - E * 1.6, E * 1.6)] },
  arch: { label: 'Semi-torus (arch)', pts: () => [...ring(12, 0.5, Math.PI, 2 * Math.PI, 1), ...ring(12, 0.25, 2 * Math.PI, Math.PI, 0.5)].map(([x, y]) => [x, 0.5 + y]) },
  moon: { label: 'Moon', pts: () => [...ring(14, 0.5, Math.PI / 2, Math.PI * 1.5), ...ring(12, 0.2, Math.PI * 1.5, Math.PI / 2, 0.5)] },
  arrow: { label: 'Giant arrow', pts: () => [[-0.5, -0.2], [0.1, -0.2], [0.1, -0.5], [0.5, 0], [0.1, 0.5], [0.1, 0.2], [-0.5, 0.2]] },
  arrow2: { label: 'Double arrow', pts: () => [[-0.5, 0], [-0.2, -0.5], [-0.2, -0.2], [0.2, -0.2], [0.2, -0.5], [0.5, 0], [0.2, 0.5], [0.2, 0.2], [-0.2, 0.2], [-0.2, 0.5]] },
  chevron: { label: 'Chevron', pts: () => [[-0.5, -0.5], [0.1, -0.5], [0.5, 0], [0.1, 0.5], [-0.5, 0.5], [-0.1, 0]] },
  star5: { label: 'Star (5)', square: true, pts: () => starP(5, 0.2) },
  star6: { label: 'Star (6)', square: true, pts: () => starP(6, 0.27) },
  plus: { label: 'Cross', pts: () => [[-0.17, -0.5], [0.17, -0.5], [0.17, -0.17], [0.5, -0.17], [0.5, 0.17], [0.17, 0.17], [0.17, 0.5], [-0.17, 0.5], [-0.17, 0.17], [-0.5, 0.17], [-0.5, -0.17], [-0.17, -0.17]] },
  ell: { label: 'L-shape', pts: () => [[-0.5, -0.5], [-0.15, -0.5], [-0.15, 0.15], [0.5, 0.15], [0.5, 0.5], [-0.5, 0.5]] },
  heart: { label: 'Heart', pts: () => Array.from({ length: 14 }, (_, i) => { const t = 2 * Math.PI * i / 14; return [16 * Math.sin(t) ** 3 / 34, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 34 - 0.05]; }) },
  drop: { label: 'Teardrop', pts: () => [[0.5, -0.5], ...ring(16, 0.5, 0, Math.PI * 1.5)] },
};
// The outline for a kind in the box (x0, y0)-(x1, y1), corners de-duplicated.
export function shapeIn(kind, x0, y0, x1, y1) {
  const d = SHAPE_KINDS[kind]; let w = x1 - x0, h = y1 - y0;
  if (d.square) { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; }
  const cx = x0 + w / 2, cy = y0 + h / 2, out = [];
  for (const [u, v] of d.pts()) { const p = [+(cx + u * Math.abs(w)).toFixed(2), +(cy + v * Math.abs(h)).toFixed(2)]; const q = out[out.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05) out.push(p); }
  if (out.length > 2 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) < 0.05) out.pop();
  return out;
}
