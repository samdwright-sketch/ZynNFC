// Fizix: canvas, tools and rendering. Model shape and presets are in
// parts.js, physics in sim.js, icons in icons.js.
// Edit mode: what you draw is the unloaded shape (kept in `drawn`) and the
// solver shows the static answer live. Play: real time; Stop restores.

import { LINK_TYPES, TOOLS, PRESETS, BANDS, BODY_K, KMASS, stickman, anvil, boulder, solid, leaf, tuneLeaf, SHAPE_KINDS, shapeIn } from './parts.js';
import { MATERIALS, nodeMat } from './materials.js';
import { step, stableDt, linkForce, linkLength, prepRope, ropeTensions, energy, keOf, bandRest, bendAngle, bendTorque, magAxis } from './sim.js';
import { icon } from './icons.js';
import { CURVES, curveGeom, curveNearest, formulaFn } from './curves.js';

import { VIEWS, camAt, drawLattice, drawGyro } from './view3d.js';
const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const STORE = 'fizix:v1';
const GROUND_Y = 25;
const COL = { tension: '#7fd4ff', compress: '#ff8a7a', react: '#9cff8a', push: '#ffd166', ink: '#dcecff', muted: '#7d9cc0', sel: '#ffd166' };

let model = blank(), drawn = [];
let tool = 'select', playing = false, playSave = null, gravity = true, showForces = true, snapOn = true, air = false;
let view = { x: 0, y: 0, s: 8 };
let turn = null, gyroHit = null; // a view change in progress: { from, to, t0 }
const TURN_MS = 1600;
const SPEEDS = [1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4, 8];
let speed = 1, rate = 1; // the speed asked for, and the one running (eases toward it)
const vw = () => VIEWS[model.view || 'front'], isFlat = () => vw().flat, mir = () => vw().mirror ? -1 : 1;
let shapeKind = 'circle'; // the Shape tool's current outline
let selCurve = -1; // the curve picked, by index into model.curves
let sel = new Set(), selLink = -1, drag = null, ropePath = null, bodyPts = null, hover = null, hoverTg = null, clip = null, mods = {};
const groupPick = TOOLS.map((g) => g[0].id); // the tool each rail flyout shows

function blank() { return { nodes: [], links: [], ground: GROUND_Y, figs: {}, meshes: [], belts: [], racks: [] }; }
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- Model ----------
function snapshot() { drawn = model.nodes.map((p) => [p.x, p.y]); }
function restOf(l) { if (LINK_TYPES[l.type].torsion) l.a0 = bendAngle(model, l, drawn); if (LINK_TYPES[l.type].band) { delete l.spans; return bandRest(l); } const L = linkLength(model, l, drawn); if (l.type === 'rope') { l.rest = L; prepRope(model, l, drawn); } else { delete l.spans; delete l.wraps; } return L; }
const reprep = () => model.links.forEach((l) => { if (l.type === 'rope') prepRope(model, l, drawn); });
function addNode(x, y, o = {}) { model.nodes.push({ x, y, vx: 0, vy: 0, ...o }); drawn.push([x, y]); return model.nodes.length - 1; }
function addLink(type, path, o = {}) { const l = { type, path, ...o }; l.rest = restOf(l); model.links.push(l); return l; }
// The m.n / m.l interface the part builders in parts.js draw through.
const builder = () => ({ nodes: model.nodes, links: model.links, figs: model.figs, n: (x, y, o) => addNode(x, y, o), l: (t, p, o) => addLink(t, p, o) });
function load(data) {
  model = { nodes: data.nodes.map((p) => ({ vx: 0, vy: 0, ...p })), links: data.links.map((l) => ({ ...l, path: [...l.path] })),
    ...(data.view ? { view: data.view } : {}), ...(data.table ? { table: data.table } : {}), ground: data.ground ?? null, ...(data.groundMat ? { groundMat: data.groundMat } : {}), figs: clone(data.figs || {}), curves: clone(data.curves || []), notes: clone(data.notes || []), meshes: clone(data.meshes || []), belts: clone(data.belts || []), racks: clone(data.racks || []).map(({ slip, ...g }) => g) };
  for (const p of model.nodes) if (p.wheel) { p.wheel = { ...p.wheel, ang: 0, w: 0 }; }
  for (const p of model.nodes) if (p.slider) { p.rail = true; delete p.slider; }
  snapshot();
  for (const l of model.links) { if (l.rest == null) l.rest = restOf(l); else if (l.type === 'rope') prepRope(model, l, drawn); }
  sel.clear(); selLink = -1; selCurve = -1; ropePath = null; traces = new Map(); renderInspector(); syncChrome();
}
function serialize() {
  return {
    nodes: model.nodes.map(({ vx, vy, rx, ry, contact, held, ang, idle, ...p }, i) => ({ ...p, ...(p.wheel ? { wheel: { ...p.wheel, ang: 0, w: 0, torque: undefined } } : {}), x: +drawn[i][0].toFixed(2), y: +drawn[i][1].toFixed(2) })),
    links: model.links.map(({ spans, wraps, ...l }) => ({ ...l, rest: +l.rest.toFixed(2) })), ground: model.ground, groundMat: model.groundMat, view: model.view, table: model.table, figs: model.figs, curves: model.curves, ...(model.notes?.length ? { notes: model.notes } : {}),
    meshes: model.meshes, belts: model.belts, racks: (model.racks || []).map(({ slip, ...g }) => g),
  };
}
function unload() { for (const g of model.racks || []) delete g.slip; model.nodes.forEach((p, i) => { p.x = drawn[i][0]; p.y = drawn[i][1]; p.vx = p.vy = 0; delete p.mang; delete p.mw; if (p.wheel) { p.wheel.ang = 0; p.wheel.w = 0; } }); }

// Everything that moves together: a group, or a whole person.
function family(i) {
  const p = model.nodes[i], out = new Set([i]);
  if (p.group || p.fig) model.nodes.forEach((q, j) => { if ((p.group && q.group === p.group) || (p.fig && q.fig === p.fig)) out.add(j); });
  for (const j of [...out]) model.nodes.forEach((q, k) => { if (q.on?.hub === j) out.add(k); }); // a wheel takes its crank points
  return out;
}
function removeNodes(set) {
  const all = new Set(); set.forEach((i) => family(i).forEach((j) => all.add(j)));
  removeExact(all);
}
// Fold joint src into dst: everything attached to src now hangs on dst.
function mergeNode(src, dst) {
  for (const l of model.links) l.path = l.path.map((j) => j === src ? dst : j);
  for (const p of model.nodes) if (p.on?.hub === src) p.on.hub = dst;
  for (const p of model.nodes) if (p.bear) { if (p.bear.rot === src) p.bear.rot = dst; if (p.bear.sta === src) p.bear.sta = dst; }
  removeExact(new Set([src]));
}
function removeExact(all) {
  const map = []; let k = 0;
  model.nodes.forEach((_, i) => { map[i] = all.has(i) ? -1 : k++; });
  model.nodes = model.nodes.filter((_, i) => !all.has(i)); drawn = drawn.filter((_, i) => !all.has(i));
  model.links = model.links.map((l) => ({ ...l, path: l.path.filter((j) => map[j] >= 0).map((j) => map[j]) })).filter((l) => l.path.length > (LINK_TYPES[l.type].torsion ? 2 : 1));
  for (const p of model.nodes) if (p.on) p.on.hub = map[p.on.hub];
  for (const p of model.nodes) if (p.bear) { // a bearing goes with its rotor; losing its frame leaves it on the world only if pinned
    const b = p.bear; b.rot = map[b.rot]; b.sta = b.sta == null ? null : map[b.sta] >= 0 ? map[b.sta] : null;
    if (b.rot < 0 || (b.sta == null && !p.pin)) delete p.bear; }
  for (const k of ['meshes', 'belts']) model[k] = (model[k] || []).filter((g) => map[g.a] >= 0 && map[g.b] >= 0).map((g) => ({ a: map[g.a], b: map[g.b] }));
  model.racks = (model.racks || []).filter((g) => map[g.hub] >= 0 && map[g.rack] >= 0).map((g) => ({ ...g, hub: map[g.hub], rack: map[g.rack] }));
  reprep();
  for (const f of Object.keys(model.figs)) if (!model.nodes.some((p) => p.fig === f)) delete model.figs[f];
  sel.clear(); selLink = -1; renderInspector();
}
function splitLink(k, s, x, y) {
  const l = model.links[k], j = addNode(x, y);
  if (l.type === 'rope' || l.path.length > 2) { l.path.splice(s, 0, j); if (l.type === 'rope') prepRope(model, l, drawn); } // a new pulley; rope length unchanged
  else { const b = l.path[1]; l.path = [l.path[0], j]; l.rest = restOf(l); addLink(l.type, [j, b], { ...(l.k ? { k: l.k } : {}), ...(l.breakAt ? { breakAt: l.breakAt } : {}) }); }
  return j;
}
function copySel() {
  if (!sel.size) return;
  const idx = [...sel], map = new Map(idx.map((i, k) => [i, k]));
  clip = { nodes: idx.map((i) => { const q = { ...clone(model.nodes[i]), x: drawn[i][0], y: drawn[i][1] }; if (q.on) { if (map.has(q.on.hub)) q.on.hub = map.get(q.on.hub); else delete q.on; } return q; }),
    links: model.links.filter((l) => l.path.every((j) => map.has(j))).map((l) => ({ ...clone(l), path: l.path.map((j) => map.get(j)) })),
    meshes: (model.meshes || []).filter((g) => map.has(g.a) && map.has(g.b)).map((g) => ({ a: map.get(g.a), b: map.get(g.b) })),
    belts: (model.belts || []).filter((g) => map.has(g.a) && map.has(g.b)).map((g) => ({ a: map.get(g.a), b: map.get(g.b) })),
    racks: (model.racks || []).filter((g) => map.has(g.hub) && map.has(g.rack)).map(({ slip, ...g }) => ({ ...g, hub: map.get(g.hub), rack: map.get(g.rack) })) };
}
function pasteClip(dx = 5, dy = 5) {
  if (!clip) return;
  const base = model.nodes.length, figMap = {};
  sel.clear();
  const bodyMap = {}, newBody = () => { let n = 0; while (model.nodes.some((p) => p.body === 'b' + n) || Object.values(bodyMap).includes('b' + n)) n++; return 'b' + n; };
  for (const p of clip.nodes) {
    const q = { ...clone(p) };
    if (q.body) { bodyMap[q.body] ||= newBody(); q.body = q.group = bodyMap[q.body]; }
    if (q.leaf) { bodyMap[q.leaf] ||= 'lf' + Date.now().toString(36) + Object.keys(bodyMap).length; q.leaf = q.group = bodyMap[q.leaf]; }
    if (q.fig) { if (!figMap[q.fig]) { let n = 0; while (model.figs['f' + n] || Object.values(figMap).includes('f' + n)) n++; figMap[q.fig] = 'f' + n;
      model.figs[figMap[q.fig]] = { walk: 0, ko: false }; } q.fig = figMap[q.fig]; }
    sel.add(addNode(p.x + dx, p.y + dy, q)); model.nodes[model.nodes.length - 1].x = p.x + dx; model.nodes[model.nodes.length - 1].y = p.y + dy;
  }
  for (let k = base; k < model.nodes.length; k++) if (model.nodes[k].on) model.nodes[k].on.hub += base;
  for (const l of clip.links) { const c = { ...clone(l), path: l.path.map((j) => j + base) }; if (c.body) c.body = bodyMap[c.body]; if (c.leaf) c.leaf = bodyMap[c.leaf]; model.links.push(c); if (c.type === 'rope') prepRope(model, c, drawn); }
  for (const k of ['meshes', 'belts']) for (const g of clip[k] || []) model[k].push({ a: g.a + base, b: g.b + base });
  for (const g of clip.racks || []) (model.racks ||= []).push({ ...clone(g), hub: g.hub + base, rack: g.rack + base });
}

// ---------- Undo ----------
const past = [], future = [];
function state() { return JSON.stringify({ m: serialize(), v: null }); }
function record() { past.push(state()); if (past.length > 80) past.shift(); future.length = 0; }
function restore(s) { const keep = { ...view }; load(JSON.parse(s).m); view = keep; }
function undo() { if (playing || !past.length) return;
  for (const k of ['bodyPts', 'ropePath']) { const a = k === 'bodyPts' ? bodyPts : ropePath; if (a?.length) a.pop(); } // half-drawn: back one corner
  if (bodyPts && !bodyPts.length) bodyPts = null; if (ropePath && !ropePath.length) ropePath = null; future.push(state()); restore(past.pop()); }
function redo() { if (playing || !future.length) return; past.push(state()); restore(future.pop()); }

// A small in-page prompt (the artifact viewer blocks the browser's own).
function ask(text, value = '') {
  return new Promise((done) => {
    const el = $('menu');
    el.innerHTML = `<div class="hd">${text}</div><div style="display:flex;gap:4px;padding:4px"><input id="askIn" style="width:120px;font:inherit;background:var(--bg);color:var(--ink);border:1px solid var(--line);padding:4px" value="${value}"><button class="ib" id="askOk">${icon('save', 16)}</button></div>`;
    const r = cv.getBoundingClientRect(); showPop(el, r.left + r.width / 2 - 80, r.top + 60);
    const inp = $('askIn'); inp.focus(); inp.select();
    const finish = (v) => { el.style.display = 'none'; el.onclick = null; done(v); };
    $('askOk').onclick = () => finish(inp.value);
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(inp.value); if (e.key === 'Escape') finish(null); };
  });
}

// ---------- View ----------
function resize() { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
const W = () => cv.clientWidth, H = () => cv.clientHeight;
const toS = (x, y) => [(x - view.x) * view.s * mir() + W() / 2, (y - view.y) * view.s + H() / 2];
const toW = (sx, sy) => [(sx - W() / 2) / view.s * mir() + view.x, (sy - H() / 2) / view.s + view.y];
function fit() {
  if (!model.nodes.length && !model.curves?.length && !model.notes?.length) { view = { x: 0, y: 0, s: 8 }; return; }
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of model.nodes) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
  for (const cv of model.curves || []) { const [x0, y0, x1, y1] = curveGeom(cv).box; a = Math.min(a, x0); b = Math.min(b, y0); c = Math.max(c, x1); d = Math.max(d, y1); }
  for (const n of model.notes || []) { a = Math.min(a, n.x); b = Math.min(b, n.y - n.s); c = Math.max(c, n.x + n.t.length * n.s * 0.6); d = Math.max(d, n.y); }
  view.x = (a + c) / 2; view.y = (b + d) / 2;
  const pad = Math.max(4, 0.25 * Math.max(c - a, d - b)); // small mechanisms fill the sheet too
  view.s = Math.max(2, Math.min(60, Math.min(W() / (c - a + 2 * pad), H() / (d - b + 2 * pad))));
}

function nodeAt(sx, sy, skip = -1) {
  let best = -1, bd = 13;
  model.nodes.forEach((p, i) => { if (i === skip || p.hide) return; const [x, y] = toS(p.x, p.y); const d = Math.hypot(x - sx, y - sy) - (p.r || 0) * view.s * 0.5; if (d < bd) { bd = d; best = i; } });
  return best;
}
// Curves: the end handles first (A and B), then the line itself.
function curveEndAt(sx, sy) {
  for (let k = (model.curves || []).length - 1; k >= 0; k--) for (const end of ['A', 'B']) {
    const [x, y] = toS(...model.curves[k][end]); if (Math.hypot(x - sx, y - sy) < 9) return { k, end };
  }
  return null;
}
function curveAt(sx, sy) {
  const [wx, wy] = toW(sx, sy);
  for (let k = (model.curves || []).length - 1; k >= 0; k--) {
    const c = model.curves[k], h = curveNearest(c, wx, wy, 12 / view.s);
    if (h && h.d * view.s < 7 + (c.half ?? 0.3) * view.s) return k;
  }
  return -1;
}
function linkAt(sx, sy) {
  for (let k = model.links.length - 1; k >= 0; k--) {
    const l = model.links[k]; if (l.hidden || LINK_TYPES[l.type].torsion) continue;
    for (let s = 1; s < l.path.length; s++) {
      const A = model.nodes[l.path[s - 1]], B = model.nodes[l.path[s]];
      const [ax, ay] = toS(A.x, A.y), [bx, by] = toS(B.x, B.y), dx = bx - ax, dy = by - ay;
      const t = Math.max(0.08, Math.min(0.92, ((sx - ax) * dx + (sy - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(ax + t * dx - sx, ay + t * dy - sy) < 7) { const [x, y] = toW(ax + t * dx, ay + t * dy); return { k, s, x, y }; }
    }
  }
  return null;
}
// Smart connections: a joint, else a point on a member (splits it), else
// a grid point (or freeform with Alt), with 15° angle snap from `from` on Shift.
function target(sx, sy, from = -1) {
  const i = nodeAt(sx, sy, from); if (i >= 0) return { kind: 'node', i };
  let [x, y] = toW(sx, sy);
  const hub = model.nodes.findIndex((p) => p.wheel && Math.hypot(x - p.x, y - p.y) < p.wheel.R - 0.3 && Math.hypot(x - p.x, y - p.y) > 0.8);
  if (hub >= 0) { const h = model.nodes[hub], d = Math.hypot(x - h.x, y - h.y), rr = snapOn && !mods.alt ? Math.max(1, Math.round(d * 2) / 2) : d, a = Math.atan2(y - h.y, x - h.x); return { kind: 'rim', hub, rr, phi: a - h.wheel.ang, x: h.x + rr * Math.cos(a), y: h.y + rr * Math.sin(a) }; }
  const lk = linkAt(sx, sy); if (lk) return { kind: 'link', ...lk };
  if (mods.shift && from >= 0) {
    const o = model.nodes[from], a = Math.round(Math.atan2(y - o.y, x - o.x) / (Math.PI / 12)) * Math.PI / 12, r = Math.hypot(x - o.x, y - o.y);
    x = o.x + r * Math.cos(a); y = o.y + r * Math.sin(a);
    if (snapOn && !mods.alt) { const rr = Math.round(r); x = o.x + rr * Math.cos(a); y = o.y + rr * Math.sin(a); }
  } else if (snapOn && !mods.alt) { x = Math.round(x); y = Math.round(y); }
  return { kind: 'point', x, y };
}
function resolve(tg) {
  if (tg.kind === 'rim') { const h = drawn[tg.hub], j = addNode(h[0] + tg.rr * Math.cos(tg.phi), h[1] + tg.rr * Math.sin(tg.phi), { on: { hub: tg.hub, rr: tg.rr, phi: tg.phi } }); return j; }
  return tg.kind === 'node' ? tg.i : tg.kind === 'link' ? splitLink(tg.k, tg.s, tg.x, tg.y) : addNode(tg.x, tg.y);
}

// ---------- Pointer ----------
const onGyro = (sx, sy) => gyroHit && Math.hypot(sx - gyroHit.x, sy - gyroHit.y) <= gyroHit.r;
const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
let press = null, lastTap = null; // lastTap: a double-click on a joint cycles how it's held
const editing = () => !playing;

// Two fingers on the sketch: pinch to zoom, drag to pan. Whatever the first finger started is dropped.
const touches = new Map(); let pinch = null, pinched = false;
const pinchMid = () => { const [a, b] = [...touches.values()]; return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
cv.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  touches.set(e.pointerId, pos(e));
  if (touches.size >= 2) {
    if (press) clearTimeout(press.timer); press = null; drag = null; hoverTg = null;
    const { mid, d } = pinchMid(); pinch = { d0: d, s0: view.s, w: toW(...mid) }; pinched = true;
    e.stopImmediatePropagation();
  }
}, true);
cv.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, pos(e));
  if (pinch && touches.size >= 2) {
    const { mid, d } = pinchMid();
    view.s = Math.max(2, Math.min(120, pinch.s0 * d / pinch.d0));
    const [nx, ny] = toW(...mid); view.x += pinch.w[0] - nx; view.y += pinch.w[1] - ny;
    e.stopImmediatePropagation();
  } else if (pinched) e.stopImmediatePropagation();
}, true);
const touchEnd = (e) => {
  if (!touches.delete(e.pointerId)) return;
  if (touches.size < 2) pinch = null;
  if (pinched) { e.stopImmediatePropagation(); drag = null; if (!touches.size) pinched = false; }
};
cv.addEventListener('pointerup', touchEnd, true);
cv.addEventListener('pointercancel', touchEnd, true);
cv.addEventListener('pointerdown', (e) => {
  hideMenus(); mods = { shift: e.shiftKey, alt: e.altKey };
  if (e.button === 2) return;
  const [sx, sy] = pos(e);
  if (onGyro(sx, sy)) { const cx = e.clientX, cy = e.clientY; setTimeout(() => showItems(viewItems(), cx - 200, cy - 260)); return; }
  cv.setPointerCapture(e.pointerId);
  press = { sx, sy, t: Date.now(), moved: false, timer: e.pointerType !== 'mouse' ? setTimeout(() => { if (press && !press.moved) { drag = null; openMenu(e.clientX, e.clientY, sx, sy); press = null; } }, 500) : 0 };
  if (e.button === 1 || tool === 'pan') { drag = { kind: 'pan', sx, sy, vx: view.x, vy: view.y }; return; }
  const i = nodeAt(sx, sy), T = tool;
  if (T === 'select') {
    const ce = i < 0 && editing() ? curveEndAt(sx, sy) : null, ck = i < 0 && !ce && editing() && linkAt(sx, sy) == null ? curveAt(sx, sy) : -1;
    if (ce || ck >= 0) { // grab a curve's end, or the whole curve
      record(); sel.clear(); selLink = -1; selCurve = ce ? ce.k : ck; const c = model.curves[selCurve];
      drag = ce ? { kind: 'curveEnd', ...ce } : { kind: 'curveMove', k: ck, sx, sy, A: [...c.A], B: [...c.B] };
      renderInspector(); return;
    }
    selCurve = -1;
    if (i >= 0 && editing() && lastTap && lastTap.i === i && Date.now() - lastTap.t < 380) { lastTap = null; record(); cycleJoint(i); renderInspector(); return; }
    lastTap = i >= 0 ? { i, t: Date.now() } : null;
    if (i >= 0) {
      if (!sel.has(i)) { if (!e.shiftKey) sel.clear(); family(i).forEach((j) => sel.add(j)); selLink = -1; }
      startMove(sx, sy);
    } else {
      const lk = linkAt(sx, sy);
      const bd = lk ? null : bodyAt(sx, sy);
      if (bd) { if (!e.shiftKey) sel.clear(); selLink = -1; bodyNodes(bd).forEach(([, j]) => family(j).forEach((q) => sel.add(q))); startMove(sx, sy); }
      else if (lk) { if (!e.shiftKey) sel.clear(); selLink = lk.k; model.links[lk.k].path.forEach((j) => family(j).forEach((q) => sel.add(q))); startMove(sx, sy); }
      else { if (!e.shiftKey) { sel.clear(); selLink = -1; } drag = { kind: 'box', sx, sy, add: e.shiftKey }; }
    }
    renderInspector(); return;
  }
  if (!editing()) return;
  record();
  if (T === 'wheel' || T === 'gear') { const j = i >= 0 ? i : resolve(target(sx, sy)); drag = { kind: 'wheel', i: j, gear: T === 'gear', cur: [sx, sy] }; return; }
  if (T === 'belt') {
    if (beltFrom >= 0 && i >= 0 && !model.nodes[i].wheel) { makeRack(beltFrom, i); beltFrom = -1; return; }
    const w = wheelAt(sx, sy); if (w < 0) { beltFrom = -1; return; }
    if (beltFrom >= 0 && beltFrom !== w) { model.belts.push({ a: beltFrom, b: w }); beltFrom = -1; } else beltFrom = w;
    return;
  }
  if (T === 'motor') { const w = wheelAt(sx, sy); if (w >= 0) { const q = model.nodes[w].wheel; q.motor = q.motor === 1 ? -1 : q.motor === -1 ? 0 : 1; } return; }
  if (T === 'erase') { if (i >= 0) removeNodes(new Set([i])); else { const lk = linkAt(sx, sy); if (lk) model.links.splice(lk.k, 1); } return; }
  if (T === 'node') { if (i < 0) resolve(target(sx, sy)); return; }
  if (T === 'flex') { if (i >= 0) addBend(i); return; }
  if (T === 'leaf') { const tg = target(sx, sy); drag = { kind: 'leaf', a: tg.kind === 'node' ? tg.i : -1, from: tg.kind === 'node' ? [model.nodes[tg.i].x, model.nodes[tg.i].y] : [tg.x ?? toW(sx, sy)[0], tg.y ?? toW(sx, sy)[1]], cur: [sx, sy] }; return; }
  if (T === 'pin' || T === 'roller' || T === 'rail') { const p = model.nodes[resolve(target(sx, sy))], was = p[T]; p.pin = p.roller = p.rail = false; p[T] = !was; return; }
  if (T === 'weight') { const p = model.nodes[resolve(target(sx, sy))]; p.mass = +((p.mass || 0) + 1).toFixed(2); return; }
  if (T === 'magnet') { const p = model.nodes[resolve(target(sx, sy))]; p.magnet = p.magnet === 1 ? -1 : p.magnet === -1 ? 0 : 1; return; }
  if (T === 'person' || T === 'anvil' || T === 'boulder') {
    const tg = target(sx, sy); const [x, y] = tg.kind === 'point' ? [tg.x, tg.y] : toW(sx, sy);
    const m = { figs: model.figs, n: (x, y, o) => addNode(x, y, o), l: (type, path, o) => addLink(type, path, o) };
    if (T === 'person') { drag = { kind: 'sam', x, y, cur: [sx, sy] }; return; } // drag up to set his height
    if (T === 'anvil') anvil(m, x, y); else boulder(m, x, y - 6);
    return;
  }
  if (T === 'force') { drag = { kind: 'force', i: resolve(target(sx, sy)), cur: [sx, sy] }; return; }
  if (T === 'rope' || T === 'band') {
    const tg = target(sx, sy, ropePath ? ropePath[ropePath.length - 1] : -1);
    if (ropePath && tg.kind === 'node' && tg.i === ropePath[ropePath.length - 1]) { finishRope(); return; }
    const j = resolve(tg); (ropePath ||= []).push(j); return;
  }
  if (T === 'shape') { const tg = target(sx, sy); drag = { kind: 'shape', from: tg.kind === 'point' ? [tg.x, tg.y] : toW(sx, sy), cur: [sx, sy] }; return; }
  if (T === 'text') {
    const k = noteAt(sx, sy);
    if (k >= 0) { const n = model.notes[k]; drag = { kind: 'note', k, sx, sy, o: [n.x, n.y] }; return; }
    const [x, y] = toW(sx, sy); setTimeout(() => ask('Note text', '').then((t) => { if (t?.trim()) (model.notes ||= []).push({ x: +x.toFixed(1), y: +y.toFixed(1), t: t.trim(), s: 2 }); else past.pop(); }), 0); // after the sheet's own tap closes menus
    return;
  }
  if (T === 'body') { // corners in world space; tap the first again to close
    if (bodyPts?.length >= 3) { const [fx, fy] = toS(...bodyPts[0]); if (Math.hypot(sx - fx, sy - fy) < 16) { finishBody(); return; } }
    const tg = target(sx, sy), q = tg.kind === 'node' ? model.nodes[tg.i] : tg;
    (bodyPts ||= []).push(tg.kind === 'node' || tg.kind === 'point' ? [q.x, q.y] : toW(sx, sy)); return;
  }
  if (LINK_TYPES[T]) { drag = { kind: 'link', type: T, a: resolve(target(sx, sy)), cur: [sx, sy] }; }
});
// The solid whose outline holds this screen point, if any (topmost last drawn).
function bodyAt(sx, sy) {
  const [x, y] = toW(sx, sy), polys = {};
  for (const l of model.links) if (l.type === 'hull' && !l.hidden) (polys[l.body] ||= []).push(model.nodes[l.path[0]]);
  let hit = null;
  for (const [id, vs] of Object.entries(polys)) {
    let inside = false;
    for (let a = 0, b = vs.length - 1; a < vs.length; b = a++) if ((vs[a].y > y) !== (vs[b].y > y) && x < (vs[b].x - vs[a].x) * (y - vs[a].y) / (vs[b].y - vs[a].y) + vs[a].x) inside = !inside;
    if (inside) hit = id;
  }
  return hit;
}
function finishBody() {
  if (bodyPts?.length >= 3) { record(); solid({ nodes: model.nodes, n: (x, y, o) => addNode(x, y, o), l: (type, path, o) => addLink(type, path, o) }, bodyPts); }
  bodyPts = null;
}
// A solid's mass: corners carry a third, the core two thirds; edge stiffness follows (see solid()).
const bodyNodes = (id) => model.nodes.map((p, i) => [p, i]).filter(([p]) => p.body === id);
const bodyMass = (id) => bodyNodes(id).reduce((s, [p]) => s + (p.kg || 0), 0);
function setBodyMass(id, M) {
  const ns = bodyNodes(id), corners = ns.filter(([p]) => !p.core), n = corners.length;
  for (const [p] of ns) { if (p.core) p.kg = +(M * 2 / 3).toFixed(7); else { p.kg = +(M / 3 / n).toFixed(7); p.em = +(M / n).toFixed(7); } }
  const K = Math.min(BODY_K, KMASS * M / 3 / n);
  for (const l of model.links) if (l.body === id) l.k = +(K * l.rest / 10).toFixed(2);
}
function bodyItems(id) {
  const M = bodyMass(id), mat = bodyNodes(id).find(([p]) => !p.core)?.[0].mat || 'pla';
  return [{ hd: `Solid · ${(M * 1000).toPrecision(3)} g` },
    { ic: 'material', t: `${matLabel(mat)}…`, fn: () => matItems(mat, (m2) => {
      for (const [p] of bodyNodes(id)) if (!p.core) p.mat = m2;
      for (const l of model.links) if (l.body === id && !l.hidden) { if (m2 === 'pla') delete l.mat; else l.mat = m2; }
      setBodyMass(id, M * MATERIALS[m2].rho / MATERIALS[mat].rho); }) },
    { ic: 'mass', t: 'Mass (g)…', fn: async () => { const v = await ask('Mass of the whole solid (g)', +(M * 1000).toPrecision(3)); if (v !== null && +v > 0) setBodyMass(id, +v / 1000); } },
    { ic: 'clear', t: 'Delete', k: 'Del', fn: () => removeNodes(new Set(bodyNodes(id).map(([, i]) => i))) }];
}
function wheelAt(sx, sy) {
  const [x, y] = toW(sx, sy); let best = -1, bd = Infinity;
  model.nodes.forEach((p, i) => { if (!p.wheel) return; const d = Math.hypot(x - p.x, y - p.y); if (d < p.wheel.R + 1 && d < bd) { bd = d; best = i; } });
  return best;
}
let beltFrom = -1;
// Rack and pinion: the joint slides along its track (or level, if it has none)
// as the wheel turns. Which way depends on which side of the hub it sits.
function makeRack(hub, j) {
  const h = model.nodes[hub], p = model.nodes[j], a = (p.track ?? (p.rail ? 90 : 0)) * Math.PI / 180, u = [Math.cos(a), Math.sin(a)];
  if (p.track == null && !p.roller && !p.rail) p.track = 0;
  const nx = p.x - h.x - ((p.x - h.x) * u[0] + (p.y - h.y) * u[1]) * u[0], ny = p.y - h.y - ((p.x - h.x) * u[0] + (p.y - h.y) * u[1]) * u[1];
  const sig = Math.sign(nx * u[1] - ny * u[0]) || 1;
  (model.racks ||= []).push({ hub, rack: j, u: [+u[0].toFixed(6), +u[1].toFixed(6)], sig, d0: +((drawn[j][0] - drawn[hub][0]) * u[0] + (drawn[j][1] - drawn[hub][1]) * u[1]).toFixed(4) });
}
// A bend spring at joint i, between the first two members that meet there.
// Drop a lone joint onto something and it joins it: another joint, a member (splits it), a wheel or gear (a crank point).
function joinDrop(i, sx, sy) {
  const p = model.nodes[i]; if (!p || p.fig || p.body || p.wheel) return;
  const tg = target(sx, sy, i);
  if (tg.kind === 'node' && tg.i !== i && !model.nodes[tg.i].fig) { mergeNode(i, tg.i); const d = tg.i > i ? tg.i - 1 : tg.i; fixRest(d); return showTip2(d, 'Joined'); }
  if (tg.kind === 'rim' && tg.hub !== i && !model.links.some((l) => l.path.includes(i) && l.path.includes(tg.hub) && l.path.length === 2 && !l.hidden)) {
    p.on = { hub: tg.hub, rr: tg.rr, phi: tg.phi }; drawn[i] = [tg.x, tg.y]; p.x = tg.x; p.y = tg.y; fixRest(i); reprep(); return showTip2(i, `On the ${model.nodes[tg.hub].wheel.gear ? 'gear' : 'wheel'}`); }
  if (tg.kind === 'link' && !model.links[tg.k].path.includes(i)) { const j = splitLink(tg.k, tg.s, tg.x, tg.y); mergeNode(i, j); fixRest(j - 1); return showTip2(j - 1, 'Joined'); }
}
// How a joint is held, cycled by double-click: welded to its members, hinged, set free (each member its own end),
// fixed in place (no turning), fixed on a pivot. Steps that make no sense here are skipped.
const JOINT_MODES = ['weld', 'pivot', 'free', 'pinRigid', 'pinPivot'];
const JOINT_NAMES = { weld: 'Welded to its members', pivot: 'Hinged to its members', free: 'Set free', pinRigid: 'Fixed in place (rigid)', pinPivot: 'Fixed on a pivot' };
const membersAt = (i) => model.links.filter((l) => !l.hidden && LINK_TYPES[l.type].rigid && l.path.length === 2 && l.path.includes(i));
const endsAt = (i) => model.links.filter((l) => !l.hidden && !LINK_TYPES[l.type].torsion && (l.path[0] === i || l.path[l.path.length - 1] === i));
function jointMode(i) {
  const p = model.nodes[i];
  if (p.pin) return p.wheel?.lock || model.links.some((l) => l.lock && l.path[1] === i) ? 'pinRigid' : 'pinPivot';
  return model.links.some((l) => l.weld && l.path[1] === i) ? 'weld' : 'pivot';
}
function cycleJoint(i) {
  const p = model.nodes[i]; if (p.fig || p.on) return;
  const ok = { weld: membersAt(i).length >= 2, pivot: true, free: endsAt(i).length >= 2 && !p.wheel, pinRigid: !!p.wheel || membersAt(i).length >= 1, pinPivot: true };
  let k = JOINT_MODES.indexOf(jointMode(i)), next;
  do { k = (k + 1) % JOINT_MODES.length; next = JOINT_MODES[k]; } while (!ok[next]);
  // undo whatever held it before
  p.pin = p.roller = p.rail = false; if (p.wheel) delete p.wheel.lock;
  const anchors = model.links.filter((l) => l.lock && l.path[1] === i).map((l) => l.path[0]);
  model.links = model.links.filter((l) => !((l.weld || l.lock) && l.path[1] === i));
  if (anchors.length) { removeExact(new Set(anchors)); i -= anchors.filter((j) => j < i).length; }
  const q = model.nodes[i];
  if (next === 'weld') weld(i);
  if (next === 'free') endsAt(i).slice(1).forEach((l) => { const j = addNode(drawn[i][0], drawn[i][1]); if (l.path[0] === i) l.path[0] = j; else l.path[l.path.length - 1] = j; });
  if (next === 'pinRigid' || next === 'pinPivot') q.pin = true;
  if (next === 'pinRigid') {
    if (q.wheel) q.wheel.lock = true;
    for (const l of membersAt(i)) { const o = l.path[0] === i ? l.path[1] : l.path[0], d = drawn[i], u = drawn[o], L = Math.hypot(u[0] - d[0], u[1] - d[1]) || 1;
      const g = addNode(d[0] - (u[0] - d[0]) / L, d[1] - (u[1] - d[1]) / L, { pin: true, hide: true }); addLink('flex', [g, i, o], { kt: 5000, hidden: true, lock: true }); }
  }
  reprep(); sel.clear(); sel.add(i); showTip2(i, next === 'pivot' && !membersAt(i).length ? 'Free' : JOINT_NAMES[next]);
}
const fixRest = (j) => model.links.forEach((l) => { if (l.path.includes(j) && !LINK_TYPES[l.type].torsion && l.type !== 'rope') l.rest = restOf(l); });
// ---------- Parts list ----------
// Everything in the sketch, one line each (members by kind). Picking one selects it and brings it into view.
function partItems() {
  const N = model.nodes, out = [], pick = (idx, note) => () => { sel.clear(); selLink = -1; selCurve = -1; idx.forEach((j) => family(j).forEach((q) => sel.add(q)));
    const xs = [...sel].map((j) => N[j].x), ys = [...sel].map((j) => N[j].y); if (xs.length) { view.x = (Math.min(...xs) + Math.max(...xs)) / 2; view.y = (Math.min(...ys) + Math.max(...ys)) / 2; } };
  const figs = Object.keys(model.figs || {});
  if (figs.length) out.push({ hd: 'People' }, ...figs.map((f) => ({ ic: 'person', t: `SAM ×${model.figs[f].size || 1}${model.figs[f].walk ? ' (walking)' : ''}`, fn: pick(N.map((p, i) => p.fig === f ? i : -1).filter((i) => i >= 0)) })));
  const wheels = N.map((p, i) => [p, i]).filter(([p]) => p.wheel && !p.wheel.cam);
  if (wheels.length) out.push({ hd: 'Wheels and gears' }, ...wheels.map(([p, i]) => ({ ic: p.wheel.gear ? 'gear' : 'wheel',
    t: `${p.wheel.gear ? 'Gear' : 'Wheel'} r ${p.wheel.R} cm${p.wheel.motor ? ` · motor ${+(p.wheel.rpm ?? 60).toFixed(0)} rpm` : ''}${p.pin ? ' · axle' : ''}${p.wheel.lock ? ' · locked' : ''}`, fn: pick([i]) })));
  const bodies = [...new Set(N.filter((p) => p.body && !p.on).map((p) => p.body))];
  if (bodies.length) out.push({ hd: 'Solids' }, ...bodies.map((b) => { const vs = bodyNodes(b), kg = vs.reduce((s, [p]) => s + (p.kg || 0), 0), mat = vs[0][0].mat || 'pla';
    return { ic: 'body', t: `Solid · ${vs.filter(([p]) => !p.core).length} corners · ${matLabel(mat)} · ${(kg * 1000).toPrecision(3)} g`, fn: pick(vs.map(([, i]) => i)) }; }));
  const kinds = {}; model.links.forEach((l) => { if (l.hidden || l.body || l.bone || l.leaf) return; (kinds[l.type] ||= new Set()); l.path.forEach((j) => kinds[l.type].add(j)); kinds[l.type].n = (kinds[l.type].n || 0) + 1; });
  const leaves = [...new Set(N.filter((p) => p.leaf).map((p) => p.leaf))];
  if (Object.keys(kinds).length || leaves.length) out.push({ hd: 'Members' }, ...Object.entries(kinds).map(([t, js]) => ({ ic: t, t: `${(TOOLS.flat().find((x) => x.id === t)?.tip || t).split('\n')[0].split(' · ')[0]} ×${js.n}`, fn: pick([...js]) })),
    ...leaves.map((f) => ({ ic: 'leaf', t: 'Flat spring', fn: pick(N.map((p, i) => p.leaf === f ? i : -1).filter((i) => i >= 0)) })));
  const loose = N.map((p, i) => [p, i]).filter(([p]) => !p.fig && !p.body && !p.leaf && !p.hide && (p.mass || p.magnet || p.force || p.pin || p.roller || p.rail || p.bear));
  if (loose.length) out.push({ hd: 'Joints' }, ...loose.map(([p, i]) => ({ ic: p.magnet ? 'magnet' : p.mass ? 'weight' : p.force ? 'force' : p.bear ? 'motor' : p.pin ? 'pin' : p.roller ? 'roller' : 'rail',
    t: [p.mass ? `${p.mass} kg weight` : '', p.magnet ? `magnet ${p.magnet > 0 ? 'N' : 'S'}` : '', p.force ? `push ${Math.hypot(...p.force).toFixed(1)} N` : '', p.bear ? 'bearing' : '', p.pin ? 'pivot' : p.roller ? 'roller' : p.rail ? 'rail' : ''].filter(Boolean).join(' · '), fn: pick([i]) })));
  if (model.curves?.length) out.push({ hd: 'Curves' }, ...model.curves.map((c, k) => ({ ic: 'flex', t: CURVES[c.kind].label, fn: () => { sel.clear(); selCurve = k; const [x0, y0, x1, y1] = curveGeom(c).box; view.x = (x0 + x1) / 2; view.y = (y0 + y1) / 2; } })));
  if (model.notes?.length) out.push({ hd: 'Notes' }, ...model.notes.map((n) => ({ ic: 'text', t: n.t.length > 28 ? n.t.slice(0, 27) + '…' : n.t, fn: () => { view.x = n.x; view.y = n.y; } })));
  if (!out.length) out.push({ hd: 'Nothing here yet: pick a tool on the left and draw' });
  out.view = true; // picking only selects: nothing to undo
  if (out.length > 22) out.cols = innerWidth > 640 ? 2 : 1;
  return out;
}
$('partsBtn').onclick = (e) => { e.stopPropagation(); const r = $('partsBtn').getBoundingClientRect(); showItems(partItems(), r.left, r.bottom + 4); };
let tip2 = null; // a short note by a joint after a change
function showTip2(i, text) { tip2 = { i, text, t: performance.now() }; }
// Weld: every pair of members meeting here holds its angle, so an L or a T is one stiff piece.
function weld(i) {
  const ends = model.links.filter((l) => !l.hidden && LINK_TYPES[l.type].rigid && l.path.length === 2 && l.path.includes(i)).map((l) => l.path[0] === i ? l.path[1] : l.path[0]);
  for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) addLink('flex', [ends[a], i, ends[b]], { kt: 5000, hidden: true, weld: true });
}
function addBend(i) {
  const arms = [];
  for (const l of model.links) { if (l.hidden || LINK_TYPES[l.type].torsion || !l.path.includes(i)) continue; const k = l.path.indexOf(i), o = l.path[k > 0 ? k - 1 : k + 1]; if (o != null && !arms.includes(o)) arms.push(o); }
  if (arms.length < 2) return false;
  addLink('flex', [arms[0], i, arms[1]], { kt: LINK_TYPES.flex.kt });
  return true;
}
const bendsAt = (i) => model.links.filter((l) => LINK_TYPES[l.type].torsion && !l.hidden && l.path[1] === i);
// A flat spring's menu: the strip's thickness, width and material set its stiffness.
function leafItems(id) {
  const segs = model.links.filter((l) => l.type === 'leaf' && l.leaf === id); if (!segs.length) return [];
  const L = segs.reduce((a, l) => a + linkLength(model, l, drawn), 0), s0 = segs[0], set = (k, v) => { for (const l of segs) l[k] = v; tuneLeaf(builder(), id); };
  const ktip = (MATERIALS[s0.mat]?.E || 3.5e5) * (s0.w / 10) * (s0.t / 10) ** 3 / 4 / L ** 3; // 3EI/L³
  return [{ hd: `Flat spring · ${L.toFixed(1)} cm · ${ktip.toFixed(2)} N/cm at the tip` },
    { ic: 'leaf', t: `Thickness ${s0.t} mm…`, fn: async () => { const v = await ask('Thickness (mm)', s0.t); if (v !== null && +v > 0) set('t', +v); } },
    { ic: 'leaf', t: `Width ${s0.w} mm…`, fn: async () => { const v = await ask('Width, into the screen (mm)', s0.w); if (v !== null && +v > 0) set('w', +v); } },
    { ic: 'material', t: `${matLabel(s0.mat)}…`, fn: () => matItems(s0.mat, (m2) => set('mat', m2)) },
    { ic: 'clear', t: 'Delete', k: 'Del', fn: () => removeNodes(new Set(model.nodes.map((p, i) => p.leaf === id ? i : -1).filter((i) => i >= 0))) }];
}
// Make a node a wheel; a gear that lands on another gear's rim meshes with it.
function makeWheel(i, R, gear) {
  const p = model.nodes[i];
  p.wheel = { R, ang: 0, w: 0, gear, motor: p.wheel?.motor || 0 };
  if (p.mass == null) p.mass = gear ? 0.3 : 1;
  p.r = gear ? 0 : R;
  if (!gear) return;
  model.meshes = model.meshes.filter((g) => g.a !== i && g.b !== i);
  model.nodes.forEach((q, j) => {
    if (j === i || !q.wheel?.gear) return;
    const d = Math.hypot(drawn[i][0] - drawn[j][0], drawn[i][1] - drawn[j][1]);
    if (Math.abs(d - R - q.wheel.R) < 2.5) { p.wheel.R = Math.max(0.5, +(d - q.wheel.R).toFixed(2)); model.meshes.push({ a: j, b: i }); }
  });
}
function startMove(sx, sy) {
  const pre = editing() ? state() : null; if (editing()) unload(); // pre: saved for undo once it really moves
  drag = { kind: 'move', pre, sx, sy, orig: new Map([...sel].map((i) => [i, [...drawn[i]]])), anchor: [...sel][0] };
  if (playing) sel.forEach((i) => { model.nodes[i].held = true; });
}
function finishRope() { if (ropePath && ropePath.length > 1) addLink(tool === 'band' ? 'band' : 'rope', ropePath, tool === 'band' ? { size: '16', loops: 1 } : {}); ropePath = null; }

cv.addEventListener('pointermove', (e) => {
  const [sx, sy] = pos(e); hover = [sx, sy]; mods = { shift: e.shiftKey, alt: e.altKey };
  if (press && Math.hypot(sx - press.sx, sy - press.sy) > 6) { press.moved = true; clearTimeout(press.timer); }
  const [wx, wy] = toW(sx, sy); $('coords').textContent = `${wx.toFixed(1)}, ${wy.toFixed(1)}`;
  const drawing = LINK_TYPES[tool] || ['body', 'leaf', 'flex', 'node', 'pin', 'roller', 'rail', 'weight', 'magnet', 'force', 'wheel', 'gear'].includes(tool);
  hoverTg = drawing && editing() ? target(sx, sy, drag?.a ?? (ropePath ? ropePath[ropePath.length - 1] : -1)) : null;
  if (!drag) return;
  drag.cur = [sx, sy];
  if (drag.kind === 'curveEnd' || drag.kind === 'curveMove') {
    const c = model.curves[drag.k], snap = (v) => snapOn && !e.altKey ? Math.round(v) : +v.toFixed(2);
    if (drag.kind === 'curveEnd') { const [x, y] = toW(sx, sy); c[drag.end] = [snap(x), snap(y)]; }
    else { const dx = snap((sx - drag.sx) / view.s * mir()), dy = snap((sy - drag.sy) / view.s); c.A = [drag.A[0] + dx, drag.A[1] + dy]; c.B = [drag.B[0] + dx, drag.B[1] + dy]; }
  }
  if (drag.kind === 'note') { const n = model.notes[drag.k], d = (v) => snapOn && !e.altKey ? Math.round(v) : +v.toFixed(1);
    if (Math.hypot(sx - drag.sx, sy - drag.sy) > 4) drag.moved = true;
    if (drag.moved) { n.x = d(drag.o[0] + (sx - drag.sx) / view.s * mir()); n.y = d(drag.o[1] + (sy - drag.sy) / view.s); } }
  if (drag.kind === 'pan') { view.x = drag.vx - (sx - drag.sx) / view.s * mir(); view.y = drag.vy - (sy - drag.sy) / view.s; }
  if (drag.kind === 'move') {
    let dx = (sx - drag.sx) / view.s * mir(), dy = (sy - drag.sy) / view.s;
    if (snapOn && !e.altKey && editing()) { const o = drag.orig.get(drag.anchor); dx = Math.round(o[0] + dx) - o[0]; dy = Math.round(o[1] + dy) - o[1]; }
    drag.delta = [dx, dy];
    if (drag.pre && (dx || dy)) { past.push(drag.pre); if (past.length > 80) past.shift(); future.length = 0; drag.pre = null; }
    if (editing()) {
      for (const [i, o] of drag.orig) { drawn[i] = [o[0] + dx, o[1] + dy]; }
      for (const i of drag.orig.keys()) { const p = model.nodes[i]; if (p.on && !drag.orig.has(p.on.hub)) { const h = drawn[p.on.hub], d = drawn[i]; p.on.rr = Math.max(0.5, Math.hypot(d[0] - h[0], d[1] - h[1])); p.on.phi = Math.atan2(d[1] - h[1], d[0] - h[0]); } }
      for (const l of model.links) if (l.path.some((j) => drag.orig.has(j))) l.rest = restOf(l);
    }
  }
});
cv.addEventListener('pointerup', (e) => {
  const [sx, sy] = pos(e);
  if (press) clearTimeout(press.timer); press = null;
  if (drag?.kind === 'wheel') {
    const p = model.nodes[drag.i], [x, y] = toW(sx, sy), d = Math.hypot(x - p.x, y - p.y);
    makeWheel(drag.i, d < 1 ? (drag.gear ? 3 : 4) : snapOn && !e.altKey ? Math.max(1, Math.round(d * 2) / 2) : +d.toFixed(2), drag.gear); reprep();
  } else if (drag?.kind === 'link') {
    const tg = target(sx, sy, drag.a);
    if (!(tg.kind === 'node' && tg.i === drag.a)) { const b = resolve(tg); if (b !== drag.a) addLink(drag.type, [drag.a, b]); }
  } else if (drag?.kind === 'leaf') {
    const tg = target(sx, sy), [x1, y1] = tg.kind === 'node' ? [model.nodes[tg.i].x, model.nodes[tg.i].y] : tg.kind === 'point' ? [tg.x, tg.y] : toW(sx, sy);
    const [x0, y0] = drag.from;
    if (Math.hypot(x1 - x0, y1 - y0) > 1.5) {
      const root = drag.a >= 0 ? model.nodes[drag.a] : null, clamp = !root || !!root.pin;
      const js = leaf(builder(), x0, y0, x1, y1, { clamp });
      // drawn from or to a joint: that joint becomes the end of the strip
      if (tg.kind === 'node') mergeNode(js[js.length - 1], tg.i);
      if (root) mergeNode(js[0], drag.a);
    }
  } else if (drag?.kind === 'shape') { // a tap: 10 cm; a drag: the box
    let [x0, y0] = drag.from, [x1, y1] = toW(sx, sy); const snap = (v) => snapOn && !e.altKey ? Math.round(v) : v; x1 = snap(x1); y1 = snap(y1);
    if (Math.abs(x1 - x0) < 1 && Math.abs(y1 - y0) < 1) { x0 -= 5; y0 -= 5; x1 = x0 + 10; y1 = y0 + 10; }
    const pts = shapeIn(shapeKind, x0, y0, x1, y1); if (pts.length >= 3) solid(builder(), pts);
  } else if (drag?.kind === 'note') { if (!drag.moved) { const k = drag.k, n = model.notes[k]; ask('Note text (empty deletes)', n.t).then((t) => { if (t === null) return; if (t.trim()) n.t = t.trim(); else model.notes.splice(k, 1); }); }
  } else if (drag?.kind === 'sam') { // a tap: standard 21 cm SAM; a drag up: that tall
    const h = drag.y - toW(sx, sy)[1], size = h > 2 ? Math.max(0.1, +(h / 21).toFixed(2)) : 1;
    stickman({ figs: model.figs, n: (x, y, o) => addNode(x, y, o), l: (t, p, o) => addLink(t, p, o) }, Math.round(drag.x), Math.round(drag.y), 0, size);
  } else if (drag?.kind === 'force') {
    const p = model.nodes[drag.i], [x, y] = toW(sx, sy), fx = x - p.x, fy = y - p.y;
    p.force = Math.hypot(fx, fy) < 1 ? null : [+(fx * 2).toFixed(1), +(fy * 2).toFixed(1)];
  } else if (drag?.kind === 'box') {
    const [x0, y0] = toW(Math.min(sx, drag.sx), Math.min(sy, drag.sy)), [x1, y1] = toW(Math.max(sx, drag.sx), Math.max(sy, drag.sy));
    model.nodes.forEach((p, i) => { if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) family(i).forEach((j) => sel.add(j)); });
    renderInspector();
  } else if (drag?.kind === 'move' && playing) sel.forEach((i) => { model.nodes[i].held = false; });
  else if (drag?.kind === 'move' && drag.delta && drag.orig.size === 1) joinDrop([...drag.orig.keys()][0], sx, sy);
  drag = null;
});
cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const [sx, sy] = pos(e); openMenu(e.clientX, e.clientY, sx, sy); });
cv.addEventListener('pointerleave', () => { hover = null; hoverTg = null; });
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [sx, sy] = pos(e), [wx, wy] = toW(sx, sy);
  view.s = Math.max(2, Math.min(120, view.s * Math.exp(-e.deltaY * 0.0015)));
  const [nx, ny] = toW(sx, sy); view.x += wx - nx; view.y += wy - ny;
}, { passive: false });

// ---------- Keyboard ----------
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === 's') { e.preventDefault(); save(); return; }
  if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (ctrl && k === 'z') { e.preventDefault(); undo(); return; }
  if (ctrl && k === 'c') { copySel(); return; }
  if (ctrl && k === 'v' && editing()) { record(); pasteClip(); return; }
  if (ctrl && k === 'd' && editing()) { e.preventDefault(); record(); copySel(); pasteClip(); return; }
  if (ctrl && k === 'g') { e.preventDefault(); record(); groupSel(!e.shiftKey); return; }
  if (ctrl && k === 'a') { e.preventDefault(); model.nodes.forEach((_, i) => sel.add(i)); return; }
  if (ctrl) return;
  if (k === ' ') { e.preventDefault(); togglePlay(); return; }
  if (k === 'enter' && playing) { model.fire = true; return; }
  if (k === 'escape') { ropePath = null; bodyPts = null; sel.clear(); selLink = -1; hideMenus(); renderInspector(); return; }
  if (k === 'enter') { finishRope(); finishBody(); return; }
  if ((k === 'delete' || k === 'backspace') && editing()) { record(); if (selCurve >= 0) { model.curves.splice(selCurve, 1); selCurve = -1; return; } if (sel.size) removeNodes(sel); else if (selLink >= 0) { model.links.splice(selLink, 1); selLink = -1; } return; }
  if (k === 'g') { snapOn = !snapOn; syncChrome(); return; }
  if (k === 'z') { fit(); return; }
  if ((k === 'pageup' || k === 'pagedown') && editing() && sel.size) { e.preventDefault(); record(); shiftLayer(sel, k === 'pageup' ? 1 : -1); return; }
  if (k === '[' || k === ',') { nudgeSpeed(-1); return; }
  if (k === ']' || k === '.') { nudgeSpeed(1); return; }
  if (k === '\\') { setSpeed(1); return; }
  if (k === 'tab') { e.preventDefault(); if (turn) return; const ks = ['front', 'top', 'back', 'bottom']; setView(ks[(ks.indexOf(model.view || 'front') + (e.shiftKey ? 3 : 1)) % 4]); return; }
  const t = TOOLS.flat().find((x) => x.key === k); if (t) setTool(t.id);
});
addEventListener('keyup', (e) => { mods = { shift: e.shiftKey, alt: e.altKey }; });

// ---------- Context menus ----------
function hideMenus() { for (const id of ['menu', 'fly', 'lib']) $(id).style.display = 'none'; }
function showPop(el, x, y, display = 'block') {
  el.style.display = display; const r = el.getBoundingClientRect();
  el.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; el.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
}
function groupSel(on) {
  if (!sel.size) return;
  const g = on ? 'g' + Date.now().toString(36) : undefined;
  sel.forEach((i) => { if (on) model.nodes[i].group = g; else delete model.nodes[i].group; });
}
function nodeItems(i) {
  const p = model.nodes[i], set = (k) => () => { p.pin = p.roller = p.rail = false; if (k) p[k] = true; };
  const items = [];
  if (p.body && p.on) return nodeItems(p.on.hub); // a cam's corner: the cam
  if (p.body) items.push(...bodyItems(p.body), { sep: 1 }, { hd: 'This corner' });
  if (p.leaf) items.push(...leafItems(p.leaf), { sep: 1 }, { hd: 'This joint' });
  for (const l of bendsAt(i)) items.push({ hd: `Bend spring · ${bendTorque(model, l).toFixed(1)} N·cm` },
    { ic: 'flex', t: `Stiffness ${l.kt ?? LINK_TYPES.flex.kt} N·cm/rad…`, fn: async () => { const v = await ask('Torque per radian of bend (N·cm/rad)', l.kt ?? LINK_TYPES.flex.kt); if (v !== null && +v > 0) l.kt = +v; } },
    { ic: 'flex', t: 'Relax at this angle', fn: () => { l.a0 = bendAngle(model, l); } },
    { ic: 'clear', t: 'Remove bend spring', fn: () => { model.links.splice(model.links.indexOf(l), 1); } }, { sep: 1 });
  if (p.fig) {
    const f = model.figs[p.fig];
    items.push({ hd: 'SAM' },
      { ic: 'walk', t: 'Walk →', fn: () => { f.walk = 25; } }, { ic: 'walk', t: 'Walk ←', fn: () => { f.walk = -25; } },
      { ic: 'walk', t: 'Run →', fn: () => { f.walk = 70; } }, { ic: 'walk', t: 'Run ←', fn: () => { f.walk = -70; } },
      { ic: 'stop', t: 'Stand', fn: () => { f.walk = 0; } },
      { ic: 'person', t: `Size ×${f.size || 1}…`, fn: async () => { const v = await ask('Size (1 = 21 cm tall)', f.size || 1); if (v !== null && +v > 0) resizeSam(p.fig, +v); } });
    return items;
  }
  if (p.wheel) {
    const w = p.wheel;
    items.push({ hd: w.cam ? 'Cam' : w.gear ? 'Gear' : 'Wheel' },
      { ic: 'motor', t: 'Motor clockwise', fn: () => { w.motor = 1; }, on: w.motor === 1 }, { ic: 'motor', t: 'Motor anticlockwise', fn: () => { w.motor = -1; }, on: w.motor === -1 },
      ...(w.motor ? [{ ic: 'motor', t: 'Motor off', fn: () => { w.motor = 0; } }, { ic: 'motor', t: `Speed ${+(w.rpm ?? 60).toFixed(1)} rpm…`, fn: async () => { const v = await ask('Motor speed (rpm)', w.rpm ?? 60); if (v !== null && +v > 0) w.rpm = +v; } },
        { ic: 'motor', t: `Torque ${w.tmax ?? 300} N·cm max…`, fn: async () => { const v = await ask('Most the motor can push (N·cm)', w.tmax ?? 300); if (v !== null && +v > 0) w.tmax = +v; } }] : []),
      { ic: 'wheel', t: w.fric ? 'Free bearing' : 'Stiff bearing', fn: () => { if (w.fric) delete w.fric; else w.fric = 20; } },
      { ic: 'ratchet', t: 'Ratchet: clockwise only', on: w.ratchet === 1, fn: () => { w.ratchet = w.ratchet === 1 ? 0 : 1; } },
      { ic: 'ratchet', t: 'Ratchet: anticlockwise only', on: w.ratchet === -1, fn: () => { w.ratchet = w.ratchet === -1 ? 0 : -1; } },
      ...(model.racks || []).filter((g) => g.hub === i).map((g) => ({ ic: 'belt', t: g.oneWay ? 'Rack drives both ways' : 'Rack drives one way (pawl)', fn: () => { g.oneWay = g.oneWay ? 0 : 1; } })),
      ...(w.cam ? [] : [{ ic: 'boulder', t: p.r ? 'Pass-through disc' : 'Solid disc (rolls)', fn: () => { p.r = p.r ? 0 : w.R; } }]),
      ...(p.r ? [matItem(p)] : []),
      ...(w.cam ? [] : [{ ic: 'node', t: 'Remove wheel', fn: () => { delete p.wheel; p.r = 0; model.nodes.forEach((q) => { if (q.on?.hub === i) delete q.on; }); for (const k of ['meshes', 'belts']) model[k] = model[k].filter((g) => g.a !== i && g.b !== i); model.racks = (model.racks || []).filter((g) => g.hub !== i); reprep(); } }]),
      { sep: 1 });
  }
  { // Bearing: one member turns against another (or the world, if pinned), with a motor or a brake
    const nb = model.links.filter((l) => !l.hidden && LINK_TYPES[l.type].rigid && l.path.length === 2 && l.path.includes(i)).map((l) => l.path[0] === i ? l.path[1] : l.path[0]);
    const b = p.bear;
    if (b) items.push({ hd: `Bearing${playing ? ` · ${((b.w || 0) * 30 / Math.PI).toFixed(0)} rpm` : b.motor ? ` · hold ${Math.abs(b.torque || 0).toFixed(0)} N·cm` : ''}` },
      { ic: 'motor', t: 'Motor clockwise', fn: () => { b.motor = 1; }, on: b.motor === 1 }, { ic: 'motor', t: 'Motor anticlockwise', fn: () => { b.motor = -1; }, on: b.motor === -1 },
      ...(b.motor ? [{ ic: 'motor', t: 'Motor off', fn: () => { b.motor = 0; } },
        { ic: 'motor', t: `Speed ${+(b.rpm ?? 60).toFixed(1)} rpm…`, fn: async () => { const v = await ask('Motor speed (rpm)', b.rpm ?? 60); if (v !== null && +v > 0) b.rpm = +v; } },
        { ic: 'motor', t: `Torque ${b.tmax ?? 300} N·cm max…`, fn: async () => { const v = await ask('Most the motor can push (N·cm)', b.tmax ?? 300); if (v !== null && +v > 0) b.tmax = +v; } }] : []),
      { ic: 'wheel', t: b.fric ? `Brake ${b.fric} N·cm…` : 'Add friction…', fn: async () => { const v = await ask('Bearing friction (N·cm, 0: free)', b.fric || 20); if (v !== null) { if (+v > 0) b.fric = +v; else delete b.fric; } } },
      ...(b.sta != null ? [{ ic: 'rod', t: 'Swap rotor and frame', fn: () => { [b.rot, b.sta] = [b.sta, b.rot]; } }] : []),
      { ic: 'clear', t: 'Remove bearing', fn: () => { delete p.bear; } }, { sep: 1 });
    else if (!p.wheel && (p.pin ? nb.length >= 1 : nb.length >= 2))
      items.push({ ic: 'wheel', t: 'Bearing (motor, brake)', fn: () => { p.bear = { rot: nb[nb.length - 1], sta: p.pin ? null : nb[0], motor: 0 }; } }, { sep: 1 });
  }
  items.push({ hd: 'Joint' },
    { ic: 'pin', t: 'Pivot', k: 'P', fn: set('pin'), on: p.pin }, { ic: 'roller', t: 'Roller', k: 'L', fn: set('roller'), on: p.roller },
    { ic: 'rail', t: 'Rail', k: 'K', fn: set('rail'), on: p.rail }, { ic: 'node', t: 'Free', fn: set(null) }, { sep: 1 },
    { ic: 'weight', t: '+1 kg', fn: () => { p.mass = (p.mass || 0) + 1; } });
  if (p.mass) items.push({ ic: 'weight', t: 'No weight', fn: () => { delete p.mass; } });
  items.push({ ic: 'magnet', t: p.magnet ? 'Flip pole' : 'Magnet N', fn: () => { p.magnet = p.magnet ? -p.magnet : 1; } });
  if (p.magnet) items.push({ ic: 'magnet', t: 'No magnet', fn: () => { delete p.magnet; } });
  if (p.force) items.push({ ic: 'force', t: 'No push', fn: () => { p.force = null; delete p.pushFor; delete p.pushAt; } },
    { ic: 'force', t: p.pushFor != null ? `Push ${p.pushFor} s from ${p.pushAt || 0} s…` : 'Push for a moment…', fn: async () => {
      const v = await ask('Push lasts (s, blank: all the time)', p.pushFor ?? 0.2); if (v === null) return;
      if (v === '') { delete p.pushFor; delete p.pushAt; return; } p.pushFor = Math.max(0.001, +v);
      const a = await ask('Push starts at (s into Play)', p.pushAt || 0); if (a !== null && +a >= 0) { if (+a) p.pushAt = +a; else delete p.pushAt; } } });
  { const welds = model.links.filter((l) => l.weld && l.path[1] === i), members = model.links.filter((l) => !l.hidden && LINK_TYPES[l.type].rigid && l.path.length === 2 && l.path.includes(i));
    if (welds.length) items.push({ ic: 'rod', t: 'Unweld (hinge again)', fn: () => { model.links = model.links.filter((l) => !(l.weld && l.path[1] === i)); } });
    else if (members.length >= 2) items.push({ ic: 'rod', t: 'Weld (one stiff piece)', fn: () => weld(i) }); }
  items.push({ ic: 'boulder', t: p.r ? 'Not solid' : 'Solid (collides)', fn: () => { p.r = p.r ? 0 : 1; } });
  if (p.r) items.push(matItem(p));
  items.push({ sep: 1 },
    { ic: 'mass', t: p.kg != null ? `Mass ${+(p.kg * 1000).toFixed(2)} g…` : 'Exact mass…', fn: async () => { const v = await ask('Mass in grams (blank: a plain joint)', p.kg != null ? +(p.kg * 1000).toFixed(3) : ''); if (v === null) return; if (v === '' ) delete p.kg; else if (+v > 0) { p.kg = +v / 1000; delete p.mass; } } },
    ...layerItems(family(i), p.layer || 0), { sep: 1 },
    ...(isFlat() ? [{ ic: 'air', t: 'Floats (no table friction)', on: !!p.float, fn: () => { if (p.float) delete p.float; else p.float = true; } }] : []),
    { ic: 'trace', t: p.trace ? 'Stop tracing' : 'Trace path', fn: () => { if (p.trace) delete p.trace; else p.trace = true; } },
    ...(p.r ? [{ ic: 'air', t: `Drag Cd ${p.cd ?? 0.5}…`, fn: async () => { const v = await ask('Drag coefficient Cd (sphere 0.47, cube 1.05, bolt 0.3)', p.cd ?? 0.5); if (v !== null && +v >= 0) p.cd = +v; } }] : []),
    { ic: 'track', t: p.track != null ? `Slides at ${p.track}°…` : 'Slide along a line…', fn: async () => { const v = await ask('Track angle in degrees, clockwise from right (blank: none)', p.track ?? 0); if (v === null) return; p.pin = p.roller = p.rail = false; if (v === '') delete p.track; else p.track = +v; } });
  return items;
}
// Material list for a menu. pick(key) sets it; only ground surfaces for the ground.
function curveKinds(pick, cur) {
  return [{ hd: 'Curve shape' }, ...Object.keys(CURVES).map((k) => ({ ic: 'flex', t: CURVES[k].label, on: k === cur, fn: () => pick(k) }))];
}
function curveItems(k) {
  const c = model.curves[k], d = CURVES[c.kind], num = async (key, text) => { const v = await ask(text, c[key] ?? d[key]); if (v !== null && v !== '' && Number.isFinite(+v)) c[key] = +v; };
  const pt = (end) => async () => { const v = await ask(`End ${end}: x, y (cm)`, c[end].join(', ')); if (v === null) return; const [x, y] = v.split(/[ ,]+/).map(Number); if (Number.isFinite(x) && Number.isFinite(y)) c[end] = [x, y]; };
  return [{ hd: `${d.label}` }, { hd: d.note },
    { ic: 'flex', t: 'Shape…', fn: () => curveKinds((kind) => { c.kind = kind; delete c.k; delete c.e; }, c.kind) },
    ...(d.k != null ? [{ ic: 'flex', t: `k = ${c.k ?? d.k} cm…`, fn: () => num('k', d.note) }] : []),
    ...(d.e != null ? [{ ic: 'flex', t: `e = ${c.e ?? d.e}…`, fn: () => num('e', d.note) }] : []),
    ...(c.kind === 'formula' ? [{ ic: 'flex', t: `y = ${c.expr ?? d.expr}…`, fn: async () => { const v = await ask('y = f(x), cm from A, y up', c.expr ?? d.expr); if (v === null) return; if (formulaFn(v)) c.expr = v; else flash('coords'); } }] : []),
    { ic: 'node', t: `End A ${c.A.join(', ')}…`, fn: pt('A') }, { ic: 'node', t: `End B ${c.B.join(', ')}…`, fn: pt('B') },
    { ic: 'undo', t: 'Swap ends', fn: () => { [c.A, c.B] = [c.B, c.A]; } },
    { ic: 'material', t: `${matLabel(c.mat || 'wood')}…`, fn: () => matItems(c.mat || 'wood', (mt) => { c.mat = mt; }) },
    { ic: 'board', t: `Thickness ${Math.round((c.half ?? 0.3) * 20)} mm…`, fn: async () => { const v = await ask('Thickness (mm)', Math.round((c.half ?? 0.3) * 20)); if (v !== null && +v > 0) c.half = +v / 20; } },
    { ic: 'body', t: `Layer ${c.layer || 0}…`, fn: async () => { const v = await ask('Layer (parts only touch curves on their own layer)', c.layer || 0); if (v !== null && Number.isInteger(+v)) { if (+v) c.layer = +v; else delete c.layer; } } },
    { sep: 1 }, { ic: 'clear', t: 'Delete', k: 'Del', fn: () => { model.curves.splice(k, 1); selCurve = -1; } }];
}
function matItems(cur, pick, groundOnly) {
  const ks = Object.keys(MATERIALS).filter((k) => groundOnly ? MATERIALS[k].ground : k !== 'flesh');
  return [{ hd: groundOnly ? 'Ground' : 'Material' }, ...ks.map((k) => ({ sw: MATERIALS[k].color, t: MATERIALS[k].label, k: 'μ ' + MATERIALS[k].mu, on: k === cur, fn: () => pick(k) }))];
}
const matLabel = (k) => MATERIALS[k]?.label || k;
function linkItems(k) {
  if (model.links[k].body) return bodyItems(model.links[k].body);
  if (model.links[k].leaf) return leafItems(model.links[k].leaf);
  const l = model.links[k], conv = (t) => () => { l.type = t; if (t !== 'rope' && t !== 'cable' && l.path.length > 2) l.path = [l.path[0], l.path[l.path.length - 1]]; l.rest = restOf(l); delete l.k; };
  return [{ hd: LINK_TYPES[l.type].label },
    ...Object.keys(LINK_TYPES).filter((t) => t !== l.type && !LINK_TYPES[t].noTool).map((t) => ({ ic: t, t: `→ ${LINK_TYPES[t].label}`, fn: conv(t) })),
    { sep: 1 },
    { ic: 'node', t: l.type === 'rope' ? 'Add pulley here' : 'Split here', fn: (lk) => lk && splitLink(k, lk.s, lk.x, lk.y) },
    ...(LINK_TYPES[l.type].mat && l.type !== 'rod' ? [{ ic: 'material', t: `${matLabel(l.mat || LINK_TYPES[l.type].mat)}…`, fn: () => matItems(l.mat || LINK_TYPES[l.type].mat, (m) => { if (m === LINK_TYPES[l.type].mat) delete l.mat; else l.mat = m; }) }] : []),
    ...(LINK_TYPES[l.type].rigid && !l.body ? [{ ic: 'rod', t: `Thickness ${(20 * (l.half ?? LINK_TYPES[l.type].half ?? 0.6)).toFixed(0)} mm…`, fn: async () => { const v = await ask('How thick it is, for what it bumps into (mm)', +(20 * (l.half ?? LINK_TYPES[l.type].half ?? 0.6)).toFixed(1)); if (v !== null && +v > 0) l.half = +v / 20; } }] : []),
    ...(LINK_TYPES[l.type].rigid ? [{ ic: 'walk', t: l.ghost ? 'Make solid' : 'Make pass-through', fn: () => { if (l.ghost) delete l.ghost; else l.ghost = true; } }] : []),
    ...(LINK_TYPES[l.type].stop ? [
      { ic: 'limit', t: `Longest ${(l.max ?? l.rest).toFixed(1)} cm…`, fn: async () => { const v = await ask('Pulls tight past (cm)', +(l.max ?? l.rest).toFixed(2)); if (v !== null && +v > 0) l.max = +v; } },
      { ic: 'limit', t: l.min ? `Shortest ${l.min.toFixed(1)} cm…` : 'Shortest…', fn: async () => { const v = await ask('Pushes back under (cm, 0 = never)', l.min || 0); if (v !== null && +v >= 0) { if (+v > 0) l.min = +v; else delete l.min; } } }] : []),
    { ic: 'bridge', t: l.breakAt ? `Strength ${l.breakAt} N…` : 'Set strength…', fn: async () => { const v = await ask('Snaps above N (0 = never)', l.breakAt || 0); if (v !== null) { if (+v > 0) l.breakAt = +v; else delete l.breakAt; } } },
    ...(LINK_TYPES[l.type].band ? [
      { ic: 'band', t: `Size ${BANDS[l.size || '16'].label || '#' + (l.size || '16')}…`, fn: () => [{ hd: 'Band size' }, ...Object.entries(BANDS).map(([key, b]) => ({ ic: 'band', t: b.label || '#' + key, k: `${(b.L * 10).toFixed(0)}×${b.w} mm`, on: key === (l.size || '16'), fn: () => { l.size = key; l.rest = bandRest(l); } }))] },
      { ic: 'band', t: `Loops ×${l.loops || 1}…`, fn: async () => { const v = await ask('Loops side by side', l.loops || 1); if (v !== null && +v >= 1) l.loops = Math.round(+v); } }] :
      [{ ic: 'latch', t: l.latch ? 'Not a catch' : 'Catch (lets go on fire)', fn: () => { if (l.latch) { delete l.latch; delete l.fireAt; } else l.latch = true; } },
       ...(l.latch ? [{ ic: 'latch', t: `Lets go at ${l.fireAt ?? 0.3} s…`, fn: async () => { const v = await ask('Lets go this long into Play (s)', l.fireAt ?? 0.3); if (v !== null && +v >= 0) l.fireAt = +v; } }] : [])]),
    { ic: 'clear', t: 'Delete', k: 'Del', fn: () => { model.links.splice(k, 1); selLink = -1; } }];
}
const matItem = (p) => ({ ic: 'material', t: `${matLabel(nodeMat(p))}…`, fn: () => matItems(nodeMat(p), (m) => { p.mat = m; }) });
function selItems() {
  return [{ hd: `${sel.size} selected` },
    { ic: 'copy', t: 'Duplicate', k: 'Ctrl D', fn: () => { copySel(); pasteClip(); } },
    { ic: 'copy', t: 'Copy', k: 'Ctrl C', fn: copySel },
    { ic: 'library', t: 'Group', k: 'Ctrl G', fn: () => groupSel(true) }, { ic: 'library', t: 'Ungroup', k: 'Ctrl ⇧ G', fn: () => groupSel(false) },
    { sep: 1 },
    { ic: 'pin', t: 'Pin all', fn: () => sel.forEach((i) => { model.nodes[i].pin = true; }) },
    { ic: 'node', t: 'Free all', fn: () => sel.forEach((i) => { const p = model.nodes[i]; p.pin = p.roller = p.rail = false; }) },
    { ic: 'rod', t: 'Brace (rods between neighbours)', fn: brace },
    ...layerItems(sel, model.nodes[[...sel][0]]?.layer || 0),
    { ic: 'material', t: 'Material…', fn: () => matItems(null, (m) => { sel.forEach((i) => { if (model.nodes[i].r && !model.nodes[i].fig) model.nodes[i].mat = m; });
      for (const l of model.links) if (l.path.every((j) => sel.has(j)) && LINK_TYPES[l.type].mat && l.type !== 'rod') { if (m === LINK_TYPES[l.type].mat) delete l.mat; else l.mat = m; } }) },
    { ic: 'bridge', t: 'Set strength…', fn: async () => { const v = await ask('Snaps above N (0 = never)', 0); if (v === null) return;
      for (const l of model.links) if (l.path.every((j) => sel.has(j)) && !l.bone && !l.hidden) { if (+v > 0) l.breakAt = +v; else delete l.breakAt; } } },
    { sep: 1 }, { ic: 'clear', t: 'Delete', k: 'Del', fn: () => removeNodes(sel) }];
}
// Rods between every pair of selected joints closer than 1.6x the nearest gap.
function brace() {
  const idx = [...sel].filter((i) => !model.nodes[i].fig), has = (a, b) => model.links.some((l) => l.path.length === 2 && l.path.includes(a) && l.path.includes(b));
  for (const a of idx) {
    const near = idx.filter((b) => b !== a).map((b) => [b, Math.hypot(drawn[a][0] - drawn[b][0], drawn[a][1] - drawn[b][1])]).sort((x, y) => x[1] - y[1]);
    if (!near.length) continue;
    for (const [b, d] of near) if (d <= near[0][1] * 1.6 && a < b && !has(a, b)) addLink('rod', [a, b]);
  }
}
function emptyItems(sx, sy) {
  const [x, y] = toW(sx, sy);
  return [{ hd: 'Sheet' },
    ...(clip ? [{ ic: 'paste', t: 'Paste here', k: 'Ctrl V', fn: () => { const c = clip.nodes[0]; pasteClip(Math.round(x - c.x), Math.round(y - c.y)); } }] : []),
    { ic: 'person', t: 'SAM here', fn: () => placePerson(x, y) },
    { ic: 'flex', t: 'Curve here…', fn: () => curveKinds((kind) => { (model.curves ||= []).push({ kind, A: [Math.round(x - 15), Math.round(y - 10)], B: [Math.round(x + 15), Math.round(y + 10)], mat: 'wood' }); selCurve = model.curves.length - 1; }) },
    { ic: 'library', t: 'Machines…', fn: () => openLib() },
    { ic: 'fit', t: 'Fit view', k: 'Z', fn: fit },
    { ic: 'gravity', t: `View: ${vw().label}…`, k: 'Tab', fn: () => viewItems() },
    ...(isFlat() ? [] : [{ ic: 'ground', t: model.ground == null ? 'Add ground' : 'Remove ground', fn: toggleGround },
    ...(model.ground != null ? [{ ic: 'material', t: `${matLabel(model.groundMat || 'concrete')}…`, fn: () => matItems(model.groundMat || 'concrete', (m) => { if (m === 'concrete') delete model.groundMat; else model.groundMat = m; }, true) }] : [])])];
}
// Rebuild SAM at a new size where his feet are, keeping his walk.
function resizeSam(fig, size) {
  const feet = model.nodes.filter((q) => q.fig === fig && q.foot), x = (feet[0].x + feet[1].x) / 2, y = Math.max(feet[0].y, feet[1].y) + feet[0].r;
  const walk = model.figs[fig].walk / Math.sqrt(model.figs[fig].size || 1);
  removeNodes(new Set(model.nodes.map((q, i) => q.fig === fig ? i : -1).filter((i) => i >= 0)));
  delete model.figs[fig];
  stickman({ figs: model.figs, n: (a, b, o) => addNode(a, b, o), l: (t, p, o) => addLink(t, p, o) }, Math.round(x), Math.round(y), walk, size);
}
function placePerson(x, y) {
  stickman({ figs: model.figs, n: (a, b, o) => addNode(a, b, o), l: (t, p, o) => addLink(t, p, o) }, Math.round(x), Math.round(y));
}
function openMenu(cx, cy, sx, sy) {
  const i = nodeAt(sx, sy), lk = i < 0 ? linkAt(sx, sy) : null, bd = i < 0 && !lk ? bodyAt(sx, sy) : null;
  let items;
  if (bd) { sel.clear(); bodyNodes(bd).forEach(([, j]) => family(j).forEach((q) => sel.add(q))); const c = bodyNodes(bd)[0][0]; items = c.on ? nodeItems(c.on.hub) : bodyItems(bd); }
  else if (i >= 0) {
    if (!sel.has(i)) { sel.clear(); family(i).forEach((j) => sel.add(j)); }
    items = sel.size > 1 && !model.nodes[i].fig ? selItems() : [...nodeItems(i), ...(model.nodes[i].fig ? [{ sep: 1 }, { ic: 'clear', t: 'Delete', fn: () => removeNodes(new Set([i])) }] :
      [{ sep: 1 }, { ic: 'copy', t: 'Duplicate', fn: () => { copySel(); pasteClip(); } }, { ic: 'clear', t: 'Delete', k: 'Del', fn: () => removeNodes(new Set([i])) }])];
  } else if (lk) { selLink = lk.k; items = linkItems(lk.k); items.ctx = lk; }
  else if (noteAt(sx, sy) >= 0) items = noteItems(noteAt(sx, sy));
  else if (curveAt(sx, sy) >= 0 || curveEndAt(sx, sy)) { selCurve = curveEndAt(sx, sy)?.k ?? curveAt(sx, sy); sel.clear(); items = curveItems(selCurve); }
  else if (sel.size > 1) items = selItems();
  else items = emptyItems(sx, sy);
  if (playing) items = items.filter((it) => it.hd || it.ic === 'walk' || it.ic === 'stop' || it.ic === 'fit');
  renderInspector(); showItems(items, cx, cy);
}
function showItems(items, cx, cy) {
  const el = $('menu'); el.style.columns = items.cols || '';
  el.innerHTML = items.map((it, n) => it.hd ? `<div class="hd">${it.hd}</div>` : it.sep ? '<hr>' :
    `<div class="it" data-n="${n}">${it.sw ? `<i style="width:16px;height:16px;background:${it.sw};border:1px solid var(--line)"></i>` : icon(it.ic, 16)}<span>${it.t}${it.on ? ' ✓' : ''}</span>${it.k ? `<span class="k">${it.k}</span>` : ''}</div>`).join('');
  el.onclick = async (e) => {
    const d = e.target.closest('[data-n]'); if (!d) return; hideMenus();
    const it = items[+d.dataset.n], picker = it.ic === 'material'; // opening a list changes nothing yet
    if (editing() && !picker && !items.view) record();
    const next = await it.fn(items.ctx);
    if (Array.isArray(next)) return showItems(next, cx, cy);
    renderInspector();
  };
  showPop(el, cx, cy);
}

// ---------- Rail with flyouts ----------
function renderRail() {
  $('rail').innerHTML = TOOLS.map((g, gi) => {
    const t = g.find((x) => x.id === groupPick[gi]);
    return `<button class="ib${g.some((x) => x.id === tool) ? ' on' : ''}" data-g="${gi}" data-tip="${t.tip}${g.length > 1 ? '\\nHold or right-click for more.' : ''}">${icon(t.id)}${g.length > 1 ? '<i class="more"></i>' : ''}</button>`;
  }).join('<span class="sep"></span>');
  addLabels($('rail'));
}
// Names under the buttons (shown on touch screens): the tip's first line, or data-lb.
function addLabels(root) {
  root.querySelectorAll('.ib[data-tip]').forEach((b) => {
    if (b.querySelector('.lb') || 'nolb' in b.dataset) return;
    const name = b.dataset.lb || b.dataset.tip.split(/\\n|\n/)[0].split(' · ')[0].trim();
    b.insertAdjacentHTML('beforeend', `<span class="lb">${name}</span>`);
  });
}
let railPress = null;
$('rail').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-g]'); if (!b) return;
  railPress = setTimeout(() => { railPress = 'fly'; openFly(+b.dataset.g, b); }, 380);
});
$('rail').addEventListener('pointerup', (e) => {
  const b = e.target.closest('[data-g]'); if (!b) return;
  if (railPress === 'fly') { railPress = null; return; }
  clearTimeout(railPress); railPress = null;
  setTool(groupPick[+b.dataset.g]);
});
$('rail').addEventListener('contextmenu', (e) => { e.preventDefault(); const b = e.target.closest('[data-g]'); if (b) { clearTimeout(railPress); railPress = 'fly'; openFly(+b.dataset.g, b); } });
function openFly(gi, b) {
  const el = $('fly'), r = b.getBoundingClientRect();
  el.innerHTML = TOOLS[gi].map((t) => `<button class="ib${t.id === tool ? ' on' : ''}" data-t="${t.id}" data-tip="${t.tip}">${icon(t.id)}</button>`).join('');
  el.onclick = (e) => { const d = e.target.closest('[data-t]'); if (d) { setTool(d.dataset.t); hideMenus(); } };
  addLabels(el); showPop(el, r.right + 4, r.top, 'flex');
}
function setTool(id) {
  tool = id; ropePath = null; bodyPts = null; beltFrom = -1;
  if (id === 'shape') setTimeout(shapeMenu, 0);
  const gi = TOOLS.findIndex((g) => g.some((t) => t.id === id)); if (gi >= 0) groupPick[gi] = id;
  renderRail();
}

// ---------- Tooltips ----------
const tt = $('tt');
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest('[data-tip]'); if (!el || e.pointerType === 'touch') return;
  showTip(el);
});
// Touch: press and hold a button (not a rail group, which holds for more tools) to read its tip.
let tipHold = null, tipShown = false;
document.addEventListener('pointerdown', (e) => {
  clearTimeout(tipHold); tipShown = false;
  const el = e.target.closest('[data-tip]'); if (!el || e.pointerType !== 'touch' || el.dataset.g) return;
  tipHold = setTimeout(() => { tipShown = true; showTip(el); }, 450);
}, true);
document.addEventListener('pointerup', () => { clearTimeout(tipHold); if (tipShown) setTimeout(() => { tt.style.display = 'none'; }, 1800); }, true);
document.addEventListener('click', (e) => { if (tipShown && e.target.closest('[data-tip]')) { e.stopPropagation(); e.preventDefault(); tipShown = false; } }, true); // reading isn't pressing
document.addEventListener('gesturestart', (e) => e.preventDefault()); // iOS: no page zoom
function showTip(el) {
  const [first, ...rest] = el.dataset.tip.split(/\\n|\n/);
  tt.innerHTML = `<b>${first}</b>${rest.length ? '\n' + rest.join('\n') : ''}`; tt.style.display = 'block';
  const r = el.getBoundingClientRect(), w = tt.getBoundingClientRect();
  const side = el.closest('.rail, #fly');
  tt.style.left = Math.min(innerWidth - w.width - 4, side ? r.right + 8 : r.left) + 'px';
  tt.style.top = Math.max(4, side ? r.top + 4 : el.closest('.foot') ? r.top - w.height - 6 : r.bottom + 6) + 'px';
}
document.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) tt.style.display = 'none'; });
document.addEventListener('pointerdown', (e) => { if (!tipShown) tt.style.display = 'none'; if (!e.target.closest('.pop') && !e.target.closest('#rail')) hideMenus(); });

// ---------- Inspector ----------
function renderInspector() {
  const el = $('insp'), node = sel.size === 1 ? [...sel][0] : -1, link = selLink >= 0 && model.links[selLink] ? selLink : -1;
  if ((node < 0 && link < 0) || playing && node < 0 && link < 0) { el.style.display = 'none'; return; }
  const num = (key, val, step = 0.1) => `<input type=number step=${step} data-k="${key}" value="${val ?? 0}">`;
  if (link >= 0 && (node < 0 || sel.size > 1 || selLink >= 0)) {
    const l = model.links[link];
    el.innerHTML = `<label>${icon(l.type === 'elastic' ? 'elastic' : l.type, 14)}<span class=v id=lf></span></label>
      <label>k ${num('k', l.k ?? LINK_TYPES[l.type].k, 10)}</label><label>L₀ cm ${num('rest', l.rest.toFixed(1))}</label>
      <label>snap N ${num('breakAt', l.breakAt || 0, 10)}</label>${l.path.length > 2 ? `<label>pulleys <span class=v>${l.path.length - 2}</span></label>` : ''}`;
  } else if (node >= 0) {
    const p = model.nodes[node];
    if (p.fig) { el.style.display = 'none'; return; }
    const w = p.wheel;
    el.innerHTML = (w ? `<label>${icon(w.gear ? 'gear' : 'wheel', 14)}<span class=v id=wt></span></label><label>R cm ${num('w.R', w.R, 0.5)}</label>
      <label>rpm ${num('w.rpm', w.rpm ?? 60, 5)}</label><label>max N·cm ${num('w.tmax', w.tmax ?? 300, 10)}</label><label>drag N·cm ${num('w.fric', w.fric || 0, 1)}</label>` : '') + `<label>${icon('node', 14)}<span class=v id=rx></span></label>
      <label>m kg ${num('mass', p.mass)}</label><label>Fx N ${num('fx', p.force?.[0])}</label><label>Fy N ${num('fy', p.force?.[1])}</label>
      <label>pole ${num('magnet', p.magnet, 1)}</label><label>r cm ${num('r', p.r, 0.5)}</label>`;
  } else { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.querySelectorAll('input').forEach((inp) => inp.addEventListener('focus', () => { if (editing()) record(); }));
  el.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
    const v = parseFloat(inp.value) || 0, k = inp.dataset.k;
    if (link >= 0 && el.querySelector('#lf')) { const l = model.links[link]; if (k === 'breakAt' && !v) delete l.breakAt; else l[k] = v; return; }
    const p = model.nodes[node];
    if (k.startsWith('w.')) { p.wheel[k.slice(2)] = v; if (k === 'w.R') { p.wheel.R = Math.max(0.5, v); if (p.r) p.r = p.wheel.R; reprep(); } return; }
    if (k === 'fx' || k === 'fy') { p.force = p.force || [0, 0]; p.force[k === 'fx' ? 0 : 1] = v; if (!p.force[0] && !p.force[1]) p.force = null; }
    else p[k] = v;
  }));
}
function inspectorLive() {
  const lf = $('lf'), rx = $('rx');
  if (lf && model.links[selLink]) { const F = linkForce(model, model.links[selLink]); lf.textContent = `${Math.abs(F).toFixed(1)} N ${F > 0.05 ? 'pull' : F < -0.05 ? 'push' : ''}`; }
  const wt = $('wt');
  if (wt && sel.size === 1) { const w = model.nodes[[...sel][0]]?.wheel; if (w) wt.textContent = playing ? `${(w.w * 30 / Math.PI).toFixed(0)} rpm` : w.motor ? `hold ${Math.abs(w.torque || 0).toFixed(0)} N·cm` : ''; }
  if (rx && sel.size === 1) { const p = model.nodes[[...sel][0]]; if (p) rx.textContent = p.pin || p.roller || p.rail ? `R ${Math.hypot(p.rx || 0, p.ry || 0).toFixed(1)} N` : ''; }
}

// ---------- Drawing ----------
function forceColor(F) { if (Math.abs(F) < 0.05) return null; const t = Math.min(1, Math.abs(F) / 150); return F > 0 ? `rgba(127,212,255,${0.45 + 0.55 * t})` : `rgba(255,138,122,${0.45 + 0.55 * t})`; }
function arrow(x1, y1, x2, y2, color, w = 1.5) {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 8;
  ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * h * 0.7, y2 - Math.sin(a) * h * 0.7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - h * Math.cos(a - 0.35), y2 - h * Math.sin(a - 0.35)); ctx.lineTo(x2 - h * Math.cos(a + 0.35), y2 - h * Math.sin(a + 0.35)); ctx.closePath(); ctx.fill();
}
function label(x, y, text, color = COL.ink) {
  ctx.font = '10px "Space Mono", monospace'; const w = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(15,45,77,.85)'; ctx.fillRect(x - w / 2 - 2, y - 7, w + 4, 13);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
}
// Spars, boards, beams and pipes drawn to width, like an as-built drawing.
function stock(T, a, b, tint, ghost) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  const h = Math.max(1.2, T.thick * view.s / 2), nx = -uy * h, ny = ux * h;
  const quad = () => { ctx.beginPath(); ctx.moveTo(a[0] + nx, a[1] + ny); ctx.lineTo(b[0] + nx, b[1] + ny); ctx.lineTo(b[0] - nx, b[1] - ny); ctx.lineTo(a[0] - nx, a[1] - ny); ctx.closePath(); };
  ctx.save(); ctx.lineCap = 'butt'; ctx.setLineDash(ghost ? [6, 3] : []);
  ctx.globalAlpha = 0.85; ctx.fillStyle = tint || (T.hollow ? 'rgba(15,45,77,.9)' : T.color); quad(); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = tint || T.color; ctx.lineWidth = 1; quad(); ctx.stroke();
  ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(15,45,77,.55)';
  if (T.ibeam && h > 3) { ctx.beginPath(); for (const f of [0.55, -0.55]) { ctx.moveTo(a[0] + nx * f, a[1] + ny * f); ctx.lineTo(b[0] + nx * f, b[1] + ny * f); } ctx.stroke(); }
  if (T.grain && h > 2.5) { ctx.beginPath(); for (let t = 0.1; t < 0.95; t += 0.22) { const f = Math.sin(t * 9) * 0.4; ctx.moveTo(a[0] + dx * t + nx * f, a[1] + dy * t + ny * f); ctx.lineTo(a[0] + dx * (t + 0.12) + nx * f, a[1] + dy * (t + 0.12) + ny * f); } ctx.stroke(); }
  if (T.hollow) { ctx.strokeStyle = tint || T.color; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
  ctx.restore();
}
// A bend spring: a coiled arc in the angle at its hinge, with the torque it holds.
function drawBend(l) {
  const [A, B, C] = l.path.map((j) => model.nodes[j]), [x, y] = toS(B.x, B.y), r = Math.max(7, view.s * 0.9);
  const a1 = Math.atan2(A.y - B.y, A.x - B.x), a2 = Math.atan2(C.y - B.y, C.x - B.x);
  let d = a2 - a1; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
  ctx.strokeStyle = LINK_TYPES.flex.color; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let k = 0; k <= 24; k++) { const t = k / 24, a = a1 + d * t, rr = r + Math.sin(t * Math.PI * 6) * 1.6; ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
  ctx.stroke();
  const T = bendTorque(model, l);
  if (showForces && Math.abs(T) > 0.05) { const a = a1 + d / 2; label(x + (r + 12) * Math.cos(a), y + (r + 12) * Math.sin(a), `${Math.abs(T).toFixed(1)} N·cm`, LINK_TYPES.flex.color); }
}
function zigzag(ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay) || 1, n = Math.max(4, Math.floor(d / 7)), ux = (bx - ax) / d, uy = (by - ay) / d;
  ctx.beginPath(); ctx.moveTo(ax, ay);
  for (let i = 1; i < n; i++) { const t = i / n, s = i % 2 ? 4 : -4; ctx.lineTo(ax + ux * d * t - uy * s, ay + uy * d * t + ux * s); }
  ctx.lineTo(bx, by); ctx.stroke();
}
function grid(w, h) {
  const [gx0, y0] = toW(0, 0), [gx1, y1] = toW(w, h), x0 = Math.min(gx0, gx1), x1 = Math.max(gx0, gx1); // mirrored views run right to left
  if (view.s >= 5) {
    ctx.fillStyle = 'rgba(160,200,240,.22)';
    for (let x = Math.floor(x0); x <= x1; x++) for (let y = Math.floor(y0); y <= y1; y++) { if (x % 10 === 0 || y % 10 === 0) continue; const [sx, sy] = toS(x, y); ctx.fillRect(sx - 0.6, sy - 0.6, 1.2, 1.2); }
  }
  ctx.strokeStyle = 'rgba(160,200,240,.28)'; ctx.lineWidth = 1; ctx.setLineDash([1, 3]); ctx.beginPath();
  for (let x = Math.floor(x0 / 10) * 10; x <= x1; x += 10) { const [sx] = toS(x, 0); ctx.moveTo(Math.round(sx) + 0.5, 0); ctx.lineTo(Math.round(sx) + 0.5, h); }
  for (let y = Math.floor(y0 / 10) * 10; y <= y1; y += 10) { const [, sy] = toS(0, y); ctx.moveTo(0, Math.round(sy) + 0.5); ctx.lineTo(w, Math.round(sy) + 0.5); }
  ctx.stroke(); ctx.setLineDash([]);
  // scale bar
  const [bx, by] = [12, h - 14], L = 10 * view.s;
  ctx.strokeStyle = COL.muted; ctx.beginPath(); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by); ctx.lineTo(bx + L, by); ctx.lineTo(bx + L, by - 4); ctx.stroke();
  ctx.fillStyle = COL.muted; ctx.font = '10px "Space Mono", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('10 cm', bx + L + 6, by + 2);
}
// Notes: words on the sheet, no physics. s is the letter height in cm.
const noteFont = (n) => `${Math.max(7, n.s * view.s)}px "Space Mono", monospace`;
function drawNotes() {
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  (model.notes || []).forEach((n) => { const [x, y] = toS(n.x, n.y); ctx.font = noteFont(n); ctx.fillStyle = n.c || COL.ink;
    n.t.split('\n').forEach((line, i) => ctx.fillText(line, x, y + i * Math.max(7, n.s * view.s) * 1.25)); });
}
function noteAt(sx, sy) {
  for (let k = (model.notes || []).length - 1; k >= 0; k--) { const n = model.notes[k], [x, y] = toS(n.x, n.y), h = Math.max(7, n.s * view.s), lines = n.t.split('\n');
    ctx.font = noteFont(n); const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (sx > x - 4 && sx < x + w + 4 && sy > y - h - 2 && sy < y + h * 1.25 * (lines.length - 1) + 4) return k; }
  return -1;
}
function noteItems(k) {
  const n = model.notes[k];
  return [{ hd: 'Note' },
    { ic: 'text', t: 'Edit…', fn: async () => { const t = await ask('Note text (empty deletes)', n.t); if (t === null) return; if (t.trim()) n.t = t.trim(); else model.notes.splice(k, 1); } },
    { ic: 'fit', t: `Size ${n.s} cm…`, fn: async () => { const v = await ask('Letter height (cm)', n.s); if (v !== null && +v > 0) n.s = +v; } },
    { ic: 'material', t: 'Colour…', fn: () => ['#dcecff', '#ffd166', '#7fd4ff', '#ff8a7a', '#9cff8a', '#7d9cc0'].map((c) => ({ sw: c, t: c === '#dcecff' ? 'Ink' : c, fn: () => { if (c === '#dcecff') delete n.c; else n.c = c; } })) },
    { sep: 1 }, { ic: 'clear', t: 'Delete', fn: () => { model.notes.splice(k, 1); } }];
}
function shapeMenu() {
  const r = $('rail').getBoundingClientRect();
  const items = Object.keys(SHAPE_KINDS).map((k) => ({ ic: 'shape', t: SHAPE_KINDS[k].label, on: k === shapeKind, fn: () => { shapeKind = k; } }));
  items.cols = innerWidth > 640 ? 3 : 2; showItems(items, r.right + 4, r.top + 8);
}
function drawCurves() {
  (model.curves || []).forEach((c, k) => {
    const { pts } = curveGeom(c), mt = MATERIALS[c.mat || 'wood'];
    ctx.globalAlpha = fadeOf(c.layer); ctx.strokeStyle = mt?.color || COL.ink; ctx.lineWidth = Math.max(2, 2 * (c.half ?? 0.3) * view.s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach(([x, y], s) => { const [X, Y] = toS(x, y); if (s) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.stroke();
    if (k === selCurve && editing()) { // end handles
      ctx.globalAlpha = 1; ctx.font = '9px "Silkscreen", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const end of ['A', 'B']) { const [X, Y] = toS(...c[end]); ctx.fillStyle = COL.sel; ctx.fillRect(X - 6, Y - 6, 12, 12); ctx.fillStyle = '#0d2340'; ctx.fillText(end, X, Y + 0.5); }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  });
}
function drawGround(w) {
  if (model.ground == null || isFlat()) return;
  const [, gy] = toS(0, model.ground);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
  const gm = MATERIALS[model.groundMat || 'concrete'];
  ctx.lineWidth = 1; ctx.strokeStyle = model.groundMat ? gm.color : 'rgba(220,236,255,.4)'; ctx.globalAlpha = model.groundMat ? 0.6 : 1; ctx.beginPath();
  for (let x = -((gy * 0) % 12); x < w + 12; x += 12) { ctx.moveTo(x, gy + 1); ctx.lineTo(x - 8, gy + 9); }
  ctx.stroke(); ctx.globalAlpha = 1;
}
function drawFigure(fig, f) {
  const r = {}; model.nodes.forEach((p) => { if (p.fig === fig) r[p.role] = p; });
  if (!r.head) return;
  const S = (p) => toS(p.x, p.y), lw = Math.max(1.5, view.s * 0.35);
  ctx.strokeStyle = f.ko ? '#b9c7d8' : '#fff'; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const dir = Math.sign(f.walk || 1), ph = (model.time || 0) * Math.abs(f.walk || 0) * 0.35;
  const leg = (foot, phase) => {
    const [hx, hy] = S(r.hip), [fx, fy] = S(foot), mx = (hx + fx) / 2, my = (hy + fy) / 2, d = Math.hypot(fx - hx, fy - hy) || 1;
    const bend = (f.walk && !f.ko && playing ? 0.18 + 0.12 * Math.sin(ph + phase) : 0.08) * d * dir;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(mx + bend, my); ctx.lineTo(fx, fy); ctx.stroke();
  };
  leg(r.footL, 0); leg(r.footR, Math.PI);
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...S(a)); ctx.lineTo(...S(b)); ctx.stroke(); };
  line(r.hip, r.neck); line(r.neck, r.handL); line(r.neck, r.handR);
  const [hx, hy] = S(r.head), hr = r.head.r * view.s;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.stroke();
  const ex = hx + dir * hr * 0.35, ey = hy - hr * 0.1, e = Math.max(1, hr * 0.18);
  if (f.ko) { ctx.lineWidth = 1.2; for (const o of [-e * 1.6, e * 1.6]) { ctx.beginPath(); ctx.moveTo(ex + o - e, ey - e); ctx.lineTo(ex + o + e, ey + e); ctx.moveTo(ex + o + e, ey - e); ctx.lineTo(ex + o - e, ey + e); ctx.stroke(); } }
  else for (const o of [-e * 1.6, e * 1.6]) { ctx.beginPath(); ctx.arc(ex + o, ey, e * 0.7, 0, 7); ctx.fill(); }
}
function drawProp(p) {
  const [x, y] = toS(p.x, p.y), s = p.r * view.s;
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.fillStyle = '#16395f';
  if (p.shape === 'anvil') {
    const u = s / 3; ctx.beginPath();
    ctx.moveTo(x - 4 * u, y - 2 * u); ctx.lineTo(x + 3 * u, y - 2 * u); ctx.lineTo(x + 4.2 * u, y - 2 * u); ctx.quadraticCurveTo(x + 3 * u, y, x + u, y);
    ctx.lineTo(x + u, y + 1.2 * u); ctx.lineTo(x + 2.5 * u, y + 1.6 * u); ctx.lineTo(x + 2.5 * u, y + 3 * u); ctx.lineTo(x - 2.5 * u, y + 3 * u);
    ctx.lineTo(x - 2.5 * u, y + 1.6 * u); ctx.lineTo(x - u, y + 1.2 * u); ctx.lineTo(x - u, y); ctx.quadraticCurveTo(x - 3 * u, y, x - 4 * u, y - 2 * u);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (view.s > 4) label(x, y - 2 * u - 9, `${p.mass}kg`, COL.muted);
  } else {
    ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); ctx.stroke();
    const a = p.ang || 0; ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(220,236,255,.5)'; ctx.beginPath();
    for (let k = 0; k < 3; k++) { const t = a + k * 2.1; ctx.moveTo(x + Math.cos(t) * s * 0.25, y + Math.sin(t) * s * 0.25); ctx.lineTo(x + Math.cos(t) * s * 0.75, y + Math.sin(t) * s * 0.75); }
    ctx.stroke();
  }
}
function supportGlyph(p, x, y) {
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.2;
  if (p.pin && p.leaf) { // built in: a clamp block
    ctx.strokeRect(x - 5, y - 6, 6, 12); ctx.beginPath(); for (let k = -6; k < 6; k += 3) { ctx.moveTo(x - 5, y + k + 3); ctx.lineTo(x - 2, y + k); } ctx.stroke(); return;
  }
  if (p.pin) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 8, y + 12); ctx.lineTo(x + 8, y + 12); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 11, y + 12); ctx.lineTo(x + 11, y + 12); for (let k = -10; k <= 8; k += 4) { ctx.moveTo(x + k, y + 16); ctx.lineTo(x + k + 3, y + 12); } ctx.stroke();
  }
  if (p.roller) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 9); ctx.lineTo(x + 7, y + 9); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x - 4, y + 12, 2.5, 0, 7); ctx.moveTo(x + 6.5, y + 12); ctx.arc(x + 4, y + 12, 2.5, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 11, y + 15); ctx.lineTo(x + 11, y + 15); ctx.stroke();
  }
  if (p.rail) { ctx.beginPath(); ctx.moveTo(x - 7, y - 12); ctx.lineTo(x - 7, y + 12); ctx.moveTo(x + 7, y - 12); ctx.lineTo(x + 7, y + 12); ctx.stroke(); }
}

// Where a rope leaves a wheel: on the outside of its bend, R from the hub.
function ropePoints(l) {
  const P = l.path, n = P.length;
  return P.map((j, k) => {
    const p = model.nodes[j], w = p.wheel; if (!w) return [[p.x, p.y], [p.x, p.y]];
    const pr = model.nodes[P[Math.max(0, k - 1)]], nx = model.nodes[P[Math.min(n - 1, k + 1)]];
    const tan = (from, to, side) => { const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1; return [-dy / d * side, dx / d * side]; };
    if (k > 0 && k < n - 1) {
      const ux = (p.x - pr.x), uy = (p.y - pr.y), vx = (nx.x - p.x), vy = (nx.y - p.y), cr = ux * vy - uy * vx > 0 ? 1 : -1;
      const a = tan(pr, p, -cr), b = tan(p, nx, -cr);
      return [[p.x + a[0] * w.R, p.y + a[1] * w.R], [p.x + b[0] * w.R, p.y + b[1] * w.R]];
    }
    const sg = l.endSgn?.[k ? 1 : 0] ?? 1, o = k ? tan(pr, p, sg) : tan(p, nx, -sg);
    return [[p.x + o[0] * w.R, p.y + o[1] * w.R], [p.x + o[0] * w.R, p.y + o[1] * w.R]];
  });
}
function drawWheel(p) {
  const w = p.wheel, [x, y] = toS(p.x, p.y), R = w.R * view.s;
  ctx.lineWidth = 1.5; ctx.strokeStyle = COL.ink; ctx.fillStyle = 'rgba(22,57,95,.75)';
  if (w.ratchet) { // a pawl on the rim, pointing the way it lets the wheel go
    const a = -Math.PI / 2, ex = x + Math.cos(a) * (R + 2), ey = y + Math.sin(a) * (R + 2), d = w.ratchet;
    ctx.strokeStyle = '#ff8c42'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ex - d * 10, ey - 7); ctx.lineTo(ex, ey); ctx.lineTo(ex - d * 2, ey - 8); ctx.stroke();
    ctx.beginPath(); ctx.arc(ex - d * 10, ey - 7, 2, 0, 7); ctx.stroke(); ctx.strokeStyle = COL.ink;
  }
  if (w.cam) { // the outline is drawn as a solid; here just the shaft
    ctx.beginPath(); ctx.arc(x, y, Math.max(3, 0.25 * view.s), 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(w.ang) * Math.max(3, 0.25 * view.s), y + Math.sin(w.ang) * Math.max(3, 0.25 * view.s)); ctx.stroke();
  } else if (w.gear) {
    const n = Math.max(8, Math.round(2 * Math.PI * w.R / 1.3)), a0 = w.ang, h = Math.min(0.6, w.R * 0.15) * view.s;
    ctx.beginPath();
    for (let k = 0; k < n * 4; k++) { const a = a0 + k * Math.PI / (2 * n), r = (k % 4 < 2 ? R + h : R - h); ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.setLineDash([2, 3]); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  } else {
    ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill(); ctx.stroke();
    if (R > 6) { ctx.beginPath(); ctx.arc(x, y, R - 2.5, 0, 7); ctx.lineWidth = 0.8; ctx.stroke(); }
  }
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(220,236,255,.6)'; ctx.beginPath();
  const sp = w.cam ? 0 : w.gear ? 4 : R > 12 ? 6 : 3;
  for (let k = 0; k < sp; k++) { const a = w.ang + k * 2 * Math.PI / sp; ctx.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3); ctx.lineTo(x + Math.cos(a) * (R - 3), y + Math.sin(a) * (R - 3)); }
  ctx.stroke();
  if (w.motor) { // motor: an arc arrow round the hub
    const r = Math.max(7, Math.min(R * 0.55, 14)), a1 = -2.4 * w.motor, a2 = 0.5 * w.motor;
    ctx.strokeStyle = COL.push; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, Math.min(a1, a2), Math.max(a1, a2)); ctx.stroke();
    const ex = x + r * Math.cos(a2), ey = y + r * Math.sin(a2), tx = -Math.sin(a2) * w.motor, ty = Math.cos(a2) * w.motor;
    ctx.fillStyle = COL.push; ctx.beginPath(); ctx.moveTo(ex + tx * 5, ey + ty * 5); ctx.lineTo(ex - ty * 3.5, ey + tx * 3.5); ctx.lineTo(ex + ty * 3.5, ey - tx * 3.5); ctx.fill();
  }
}
// A rack: a toothed bar through its joint, along the way it slides, on the pinion's pitch line.
function drawRack(g) {
  const H = model.nodes[g.hub], P = model.nodes[g.rack]; if (!H?.wheel || !P) return;
  const [ux, uy] = g.u, R = g.R ?? H.wheel.R, half = Math.max(3, R * 1.6), nx = -uy, ny = ux;
  const off = ((P.x - H.x) * nx + (P.y - H.y) * ny) > 0 ? 1 : -1, tooth = 0.35;
  ctx.strokeStyle = '#c9d1d9'; ctx.fillStyle = 'rgba(22,57,95,.75)'; ctx.lineWidth = 1.2; ctx.beginPath();
  const n = Math.round(2 * half / 0.65);
  for (let k = 0; k <= n; k++) {
    const t = -half + 2 * half * k / n, h = k % 2 ? 0 : -tooth * off;
    ctx.lineTo(...toS(P.x + ux * t + nx * h, P.y + uy * t + ny * h));
  }
  for (let k = n; k >= 0; k--) { const t = -half + 2 * half * k / n; ctx.lineTo(...toS(P.x + ux * t + nx * off * 0.7, P.y + uy * t + ny * off * 0.7)); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  if (g.oneWay) { const [x, y] = toS(P.x, P.y); label(x, y + off * 14, 'pawl', COL.muted); }
}
function drawBelt(g) {
  const A = model.nodes[g.a], B = model.nodes[g.b]; if (!A?.wheel || !B?.wheel) return;
  const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy); if (d < 0.1) return;
  const base = Math.atan2(dy, dx), off = Math.acos(Math.max(-1, Math.min(1, (A.wheel.R - B.wheel.R) / d)));
  ctx.strokeStyle = '#c8a46a'; ctx.lineWidth = 2; ctx.beginPath();
  for (const s of [1, -1]) { const a = base + s * off; ctx.moveTo(...toS(A.x + A.wheel.R * Math.cos(a), A.y + A.wheel.R * Math.sin(a))); ctx.lineTo(...toS(B.x + B.wheel.R * Math.cos(a), B.y + B.wheel.R * Math.sin(a))); }
  ctx.stroke();
}

// Fixed scenery: a pin whose members all end on pins too (walls, frames, chutes).
// It carries nothing worth reading, so it draws as a plain anchor with no reaction.
function sceneryPins() {
  const out = new Set(), bad = new Set();
  for (const l of model.links) { if (l.hidden || LINK_TYPES[l.type].torsion) continue; const allPinned = l.path.every((j) => model.nodes[j].pin); for (const j of l.path) (allPinned ? out : bad).add(j); }
  for (const j of bad) out.delete(j);
  return out;
}
function draw() {
  const w = W(), h = H(), scenery = sceneryPins();
  ctx.clearRect(0, 0, w, h);
  const tt = turn ? Math.min(1, (performance.now() - turn.t0) / TURN_MS) : 0;
  if (turn && tt >= 1) turn = null;
  const q = turn ? camAt(turn.from, turn.to, tt) : vw().q;
  if (isFlat() && model.table !== 'float') { ctx.fillStyle = MATERIALS[model.table || 'wood'].color; ctx.globalAlpha = 0.06; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
  if (turn) { // the swing: cubes rise out of the grid, the camera loops round, and they flatten back into squares
    const [ox, oy] = toS(Math.floor(view.x / 10) * 10, Math.floor(view.y / 10) * 10);
    drawLattice(ctx, w, h, q, 10 * view.s, ox, oy, Math.sin(Math.PI * tt));
    ctx.globalAlpha = Math.max(0, Math.abs(1 - 2 * tt) * 1.6 - 0.6); // the drawing fades out and back in
  } else grid(w, h);
  drawGround(w);
  drawCurves(); drawNotes();
  for (const p of model.nodes) if (p.wheel && !p.shape) drawWheel(p);
  for (const g of model.belts || []) drawBelt(g);
  for (const g of model.racks || []) drawRack(g);
  drawTraces();
  const polys = {}; // solids: fill each outline in its material
  for (const l of model.links) if (l.type === 'hull' && !l.hidden) (polys[l.body] ||= []).push(l.path[0]);
  for (const vs of Object.values(polys)) {
    ctx.fillStyle = (MATERIALS[model.nodes[vs[0]].mat]?.color || LINK_TYPES.hull.color) + '55';
    ctx.beginPath(); vs.forEach((j, n) => { const [x, y] = toS(model.nodes[j].x, model.nodes[j].y); n ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill();
  }

  layerScan(); const baseA = ctx.globalAlpha;
  model.links.forEach((l, k) => {
    if (l.hidden || l.bone) return;
    ctx.globalAlpha = baseA * fadeOf(model.nodes[l.path[0]].layer);
    if (LINK_TYPES[l.type].torsion) { drawBend(l); return; }
    if (LINK_TYPES[l.type].leafy) { stock({ ...LINK_TYPES.leaf, thick: Math.max(0.05, (l.t || 1.2) / 10), color: MATERIALS[l.mat]?.color || LINK_TYPES.leaf.color }, toS(model.nodes[l.path[0]].x, model.nodes[l.path[0]].y), toS(model.nodes[l.path[1]].x, model.nodes[l.path[1]].y)); return; }
    const T0 = LINK_TYPES[l.type], T = l.mat && l.mat !== T0.mat ? { ...T0, color: MATERIALS[l.mat].color } : T0, F = linkForce(model, l);
    const showF = showForces && !l.body; // a solid's edges are internal; its contacts tell the story
    const col = (showF && forceColor(F)) || T.color;
    ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = (l.half ? Math.max(1.5, 2 * l.half * view.s) : T.width) + (showF ? Math.min(5, Math.abs(F) / 50) : 0); // a set thickness draws to scale
    ctx.setLineDash(l.ghost ? [6, 3] : l.latch ? [2, 2] : T.dash || []);
    if (l.latch && !(showF && forceColor(F))) ctx.strokeStyle = '#ff6b6b';
    const pts = l.path.map((j) => toS(model.nodes[j].x, model.nodes[j].y));
    if (l.type === 'rope' && l.path.some((j) => model.nodes[j].wheel)) {
      const rp = ropePoints(l);
      for (let s = 1; s < rp.length; s++) { ctx.beginPath(); ctx.moveTo(...toS(...rp[s - 1][1])); ctx.lineTo(...toS(...rp[s][0])); ctx.stroke(); }
      if (showF) for (const sp of ropeTensions(model, l)) if (sp.T > 0.3) {
        const a = toS(...rp[sp.a][1]), b = toS(...rp[sp.a + 1][0]); label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, sp.T.toFixed(sp.T > 99 ? 0 : 1), COL.tension);
      }
      return;
    }
    for (let s = 1; s < pts.length; s++) {
      if (T.thick) stock(T, pts[s - 1], pts[s], col !== T.color ? col : null, l.ghost);
      else if (T.zigzag) zigzag(...pts[s - 1], ...pts[s]);
      else { ctx.beginPath(); ctx.moveTo(...pts[s - 1]); ctx.lineTo(...pts[s]); ctx.stroke(); }
    }
    ctx.setLineDash([]);
    if (k === selLink) { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); pts.forEach((p, n) => n ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.stroke(); ctx.setLineDash([]); }
    for (let s = 1; s < pts.length - 1; s++) if (!model.nodes[l.path[s]].wheel) { // ideal pulleys
      const rr = Math.max(5, view.s * 1.2); ctx.strokeStyle = LINK_TYPES.rope.color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(...pts[s], rr, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(...pts[s], 1.5, 0, 7); ctx.stroke();
    }
    if (l.breakAt && showF && Math.abs(F) > l.breakAt * 0.7) { const m = pts[Math.floor(pts.length / 2)]; label(m[0], m[1] - 10, '!', COL.compress); }
    if (showF && Math.abs(F) > 0.3) {
      const mid = Math.floor((pts.length - 1) / 2), a = pts[mid], b = pts[mid + 1];
      label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, `${Math.abs(F).toFixed(Math.abs(F) > 99 ? 0 : 1)}`, F > 0 ? COL.tension : COL.compress);
    }
  });

  ctx.globalAlpha = baseA;
  for (const [fig, f] of Object.entries(model.figs)) drawFigure(fig, f);

  model.nodes.forEach((p, i) => {
    const [x, y] = toS(p.x, p.y);
    if (p.hide) return;
    ctx.globalAlpha = baseA * fadeOf(p.layer);
    if (p.shape) { drawProp(p); }
    else if (p.leaf && !p.pin && !p.magnet && !p.mass) { if (sel.has(i)) { ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7); ctx.fill(); } }
    else if (p.body) { if (!p.core) { supportGlyph(p, x, y); ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 7); ctx.fill(); } }
    else if (scenery.has(i) && !p.magnet && !p.force) { ctx.fillStyle = COL.muted; ctx.fillRect(x - 2, y - 2, 4, 4); }
    else if (!p.fig) {
      supportGlyph(p, x, y);
      if (p.bear) { // a bearing: a ring, with the motor's turn arrow
        ctx.strokeStyle = p.bear.motor ? COL.push : COL.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.stroke();
        if (p.bear.motor) { const d = p.bear.motor * mir(); ctx.beginPath(); ctx.arc(x, y, 10, -2.2, 0.4, d < 0); ctx.stroke(); const e = d > 0 ? 0.4 : -2.2, ex = x + 10 * Math.cos(e), ey = y + 10 * Math.sin(e);
          ctx.beginPath(); ctx.moveTo(ex - 3, ey - 3 * d); ctx.lineTo(ex, ey); ctx.lineTo(ex + 3, ey - 3 * d); ctx.stroke(); } }
      if (p.magnet) { // a bar magnet: the outward half shows its pole
        const { ax, ay } = magAxis(model, i), [ex, ey] = toS(p.x + ax, p.y + ay), u = Math.atan2(ey - y, ex - x);
        ctx.save(); ctx.translate(x, y); ctx.rotate(u);
        const hl = Math.max(9, Math.min(p.r || 0.4, 0.4) * view.s), hw = Math.max(4, hl * 0.6); // to scale: an 8 mm magnet
        const out = p.magnet > 0 ? ['#e5534b', 'N'] : ['#4f8fe8', 'S'], inn = p.magnet > 0 ? ['#4f8fe8', 'S'] : ['#e5534b', 'N'];
        ctx.font = '7px "Silkscreen", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const [c, t, s] of [[...out, 1], [...inn, -1]]) {
          ctx.fillStyle = c; ctx.fillRect(s > 0 ? 0 : -hl, -hw, hl, 2 * hw);
          ctx.save(); ctx.translate(s * hl / 2, 0.5); ctx.rotate(-u); ctx.fillStyle = '#fff'; ctx.fillText(t, 0, 0); ctx.restore();
        }
        ctx.restore(); }
      if (p.mass && !p.wheel) {
        const s = 8 + Math.min(12, Math.sqrt(p.mass) * 3.5);
        ctx.strokeStyle = COL.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 8); ctx.stroke();
        ctx.fillStyle = '#16395f'; ctx.strokeStyle = COL.ink; ctx.fillRect(x - s / 2, y + 8, s, s); ctx.strokeRect(x - s / 2, y + 8, s, s);
        ctx.fillStyle = COL.ink; ctx.font = '9px "Space Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(`${p.mass}kg`, x, y + 10 + s);
      }
      if (p.r && !p.shape) { ctx.strokeStyle = p.mat ? MATERIALS[p.mat].color : COL.muted; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.arc(x, y, p.r * view.s, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = '#0f2d4d'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); ctx.stroke();
    }
    if (p.force) {
      const [ex, ey] = toS(p.x + p.force[0] / 2, p.y + p.force[1] / 2); arrow(x, y, ex, ey, COL.push, 1.5);
      if (showForces) label(ex, ey - 10, `${Math.hypot(...p.force).toFixed(1)}`, COL.push);
    }
    if (showForces && (p.pin || p.roller || p.rail) && !scenery.has(i)) {
      const R = Math.hypot(p.rx || 0, p.ry || 0);
      if (R > 0.05) { const sc = Math.min(55, 10 + R * 0.35) / R; arrow(x - p.rx * sc, y - p.ry * sc, x, y, COL.react, 1.5); label(x - p.rx * sc, y - p.ry * sc + (p.ry > 0 ? -9 : 9), R.toFixed(1), COL.react); }
    }
    if (sel.has(i)) { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1; ctx.strokeRect(x - 5.5, y - 5.5, 11, 11); }
    if (p.layer && !p.body && !p.pin && view.s > 3) label(x + 10, y + 10, `L${p.layer}`, COL.muted); // which layer it rides on
    else if (p.layer && p.core) label(x, y, `L${p.layer}`, COL.muted);
  });
  ctx.globalAlpha = baseA;

  // gestures
  if (beltFrom >= 0 && model.nodes[beltFrom]) { const p = model.nodes[beltFrom], [x, y] = toS(p.x, p.y); ctx.strokeStyle = COL.sel; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, p.wheel.R * view.s + 4, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (tip2?.i < 0) { if (performance.now() - tip2.t > 4000) tip2 = null; else label(cv.clientWidth / 2, 20, tip2.text, COL.compress); }
  else if (tip2) { const p = model.nodes[tip2.i]; if (!p || performance.now() - tip2.t > 1600) tip2 = null; else { const [x, y] = toS(p.x, p.y); label(x, y - 18, tip2.text, COL.sel); } }
  if (drag?.kind === 'shape' && drag.cur) { const [x1, y1] = toW(...drag.cur), pts = shapeIn(shapeKind, ...drag.from, x1, y1);
    ctx.strokeStyle = LINK_TYPES.hull.color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); pts.forEach((q, k) => { const [x, y] = toS(...q); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    label(...drag.cur.map((v, i) => v + (i ? 14 : 0)), `${SHAPE_KINDS[shapeKind].label} ${Math.abs(x1 - drag.from[0]).toFixed(0)}×${Math.abs(y1 - drag.from[1]).toFixed(0)} cm`, COL.muted); }
  if (drag?.kind === 'sam' && drag.cur) { const [x, y] = toS(drag.x, drag.y), h = Math.max(0, y - drag.cur[1]), cm = h / view.s;
    ctx.strokeStyle = COL.sel; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.moveTo(x - 6, y - h); ctx.lineTo(x + 6, y - h); ctx.stroke(); ctx.setLineDash([]);
    label(x + 30, y - h / 2, cm > 2 ? `${cm.toFixed(0)} cm (×${(cm / 21).toFixed(2)})` : 'tap: 21 cm', COL.muted); }
  if (drag?.kind === 'wheel' && drag.cur) { const p = model.nodes[drag.i], [x, y] = toS(p.x, p.y), r = Math.hypot(drag.cur[0] - x, drag.cur[1] - y);
    ctx.strokeStyle = COL.sel; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.setLineDash([]); label(x, y - r - 10, `R ${(r / view.s).toFixed(1)} cm`, COL.muted); }
  if (hoverTg && hover) {
    const [x, y] = hoverTg.kind === 'node' ? toS(model.nodes[hoverTg.i].x, model.nodes[hoverTg.i].y) : toS(hoverTg.x, hoverTg.y);
    ctx.strokeStyle = COL.sel; ctx.lineWidth = 1;
    if (hoverTg.kind === 'node') { ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.stroke(); }
    else if (hoverTg.kind === 'rim') { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y); ctx.stroke(); }
    else if (hoverTg.kind === 'link') { ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.stroke(); }
  }
  const tgPt = () => hoverTg ? (hoverTg.kind === 'node' ? toS(model.nodes[hoverTg.i].x, model.nodes[hoverTg.i].y) : toS(hoverTg.x, hoverTg.y)) : drag.cur;
  if (drag?.kind === 'link') { const p = model.nodes[drag.a]; ctx.strokeStyle = LINK_TYPES[drag.type].color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(...toS(p.x, p.y)); ctx.lineTo(...tgPt()); ctx.stroke(); ctx.setLineDash([]);
    const [ax, ay] = toS(p.x, p.y), [bx, by] = tgPt(); label((ax + bx) / 2, (ay + by) / 2 - 10, `${(Math.hypot(bx - ax, by - ay) / view.s).toFixed(1)} cm`, COL.muted); }
  if (drag?.kind === 'leaf') { const [ax, ay] = toS(...drag.from), [bx, by] = tgPt(); ctx.strokeStyle = LINK_TYPES.leaf.color; ctx.lineWidth = 3; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    label((ax + bx) / 2, (ay + by) / 2 - 10, `${(Math.hypot(bx - ax, by - ay) / view.s).toFixed(1)} cm`, COL.muted); }
  if (drag?.kind === 'force') { const p = model.nodes[drag.i], [ax, ay] = toS(p.x, p.y); arrow(ax, ay, ...drag.cur, COL.push); const [x, y] = toW(...drag.cur); label(drag.cur[0], drag.cur[1] - 12, `${(Math.hypot(x - p.x, y - p.y) * 2).toFixed(1)} N`, COL.push); }
  if (drag?.kind === 'box') { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(drag.sx, drag.sy, drag.cur ? drag.cur[0] - drag.sx : 0, drag.cur ? drag.cur[1] - drag.sy : 0); ctx.setLineDash([]); }
  if (bodyPts) {
    ctx.strokeStyle = LINK_TYPES.hull.color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath();
    bodyPts.forEach(([wx, wy], k) => { const [x, y] = toS(wx, wy); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    if (hover) ctx.lineTo(...(hoverTg ? tgPt() : hover)); ctx.stroke(); ctx.setLineDash([]);
    const [fx, fy] = toS(...bodyPts[0]); ctx.beginPath(); ctx.arc(fx, fy, 6, 0, 7); ctx.stroke();
  }
  if (ropePath) {
    ctx.strokeStyle = LINK_TYPES.rope.color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath();
    ropePath.forEach((j, k) => { const [x, y] = toS(model.nodes[j].x, model.nodes[j].y); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    if (hover) ctx.lineTo(...(hoverTg ? tgPt() : hover)); ctx.stroke(); ctx.setLineDash([]);
  }
}

function drawOverlay() {
  ctx.globalAlpha = 1;
  const q = turn ? camAt(turn.from, turn.to, Math.min(1, (performance.now() - turn.t0) / TURN_MS)) : vw().q;
  gyroHit = drawGyro(ctx, W() - 34, H() - 44, 18, q, gravity, (turn ? VIEWS[turn.to] : vw()).label.toUpperCase());
}
// Change view. The drawing swaps at the midpoint of the swing, mirrored or not.
function setView(v) {
  const from = model.view || 'front'; if (v === from || turn) return;
  turn = { from, to: v, t0: performance.now() };
  setTimeout(() => { if (v === 'front') delete model.view; else model.view = v; syncChrome(); }, TURN_MS / 2);
}
// Layers: parts on different layers don't touch; one passes over or under the other.
// Seen from the top or front, higher layers are nearer you; from the bottom or back, lower ones are.
const facing = () => vw().mirror ? -1 : 1;
let nearLayer = 0, anyLayers = false;
function layerScan() { let hi = -Infinity; anyLayers = false; for (const p of [...model.nodes, ...(model.curves || [])]) { const L = (p.layer || 0) * facing(); if (p.layer) anyLayers = true; if (L > hi) hi = L; } nearLayer = hi === -Infinity ? 0 : hi; }
const fadeOf = (L) => anyLayers ? Math.max(0.3, 1 - 0.3 * (nearLayer - (L || 0) * facing())) : 1;
function withBodies(set) { const out = new Set(set); for (const i of set) { const b = model.nodes[i]?.body; if (b) model.nodes.forEach((q, j) => { if (q.body === b) out.add(j); }); } return out; }
function shiftLayer(set, d) { for (const i of withBodies(set)) { const p = model.nodes[i], L = (p.layer || 0) + d; if (L) p.layer = L; else delete p.layer; } }
const layerItems = (set, L) => [{ hd: `Layer ${L}` },
  { ic: 'board', t: 'Up a layer', k: 'PgUp', fn: () => shiftLayer(set, 1) }, { ic: 'board', t: 'Down a layer', k: 'PgDn', fn: () => shiftLayer(set, -1) }];
function viewItems() {
  const cur = model.view || 'front';
  return [{ hd: 'Look from' }, ...Object.entries(VIEWS).map(([k, v]) => ({ ic: 'fit', t: v.label, k: v.flat ? 'table' : 'side', on: k === cur, fn: () => setView(k) })),
    ...(isFlat() ? [{ sep: 1 }, { hd: 'Table' },
      { ic: 'air', t: 'Floating (no friction)', on: model.table === 'float', fn: () => { model.table = 'float'; } },
      { ic: 'material', t: `On ${matLabel(model.table && model.table !== 'float' ? model.table : 'wood')}…`, on: model.table !== 'float', fn: () => matItems(model.table && model.table !== 'float' ? model.table : 'wood', (m) => { model.table = m; }, true) }] : [])];
}
function speedLabel(s) { return s >= 1 ? `${s}×` : `1/${Math.round(1 / s)}×`; }
function setSpeed(s) { speed = s; $('speed').textContent = speedLabel(s); }
function nudgeSpeed(d) { const i = SPEEDS.indexOf(speed); setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + d))]); }

// ---------- Loop ----------
let last = performance.now();
function hold() {
  if (drag?.kind !== 'move') return;
  if (playing) { if (!drag.delta) return; for (const [i, o] of drag.orig) { const p = model.nodes[i]; p.x = o[0] + drag.delta[0]; p.y = o[1] + drag.delta[1]; p.vx = p.vy = 0; } }
  else for (const i of drag.orig.keys()) { const p = model.nodes[i]; p.x = drawn[i][0]; p.y = drawn[i][1]; p.vx = p.vy = 0; }
}
let traces = new Map(), E0 = 0;
const fmtJ = (j) => j < 1 ? `${(j * 1000).toFixed(0)} mJ` : `${j.toFixed(2)} J`;
const fmtL = (cm) => Math.abs(cm) >= 100 ? `${(cm / 100).toFixed(2)} m` : `${cm.toFixed(1)} cm`;
// Traced paths: the line, its top, and how far, how fast, and what share of the stored energy it got.
function drawTraces() {
  for (const [i, t] of traces) {
    if (t.pts.length < 2) continue;
    ctx.strokeStyle = COL.accent || '#ffd166'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath();
    t.pts.forEach((q, n) => { const s = toS(q[0], q[1]); n ? ctx.lineTo(...s) : ctx.moveTo(...s); }); ctx.stroke(); ctx.setLineDash([]);
    const top = t.pts.reduce((a, q) => q[1] < a[1] ? q : a), [tx, ty] = toS(...top);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(tx, ty, 2.5, 0, 7); ctx.fill();
    const end = t.pts[t.pts.length - 1], [ex, ey] = toS(...end);
    const share = E0 > 1e-4 ? ` · ${(100 * t.kemax / E0).toFixed(1)}% of ${fmtJ(E0)}` : '';
    const txt = isFlat() ? `${(t.vmax / 100).toFixed(2)} m/s top · ${fmtL(t.pts.reduce((d, q, n) => n ? d + Math.hypot(q[0] - t.pts[n - 1][0], q[1] - t.pts[n - 1][1]) : 0, 0))} travelled${share}` // from above: no up, no landing
      : `${(t.vmax / 100).toFixed(2)} m/s · ↔ ${fmtL(t.land ?? end[0] - t.x0)}${t.land != null ? ' landed' : ''} · ↑ ${fmtL(t.y0 - t.ymin)}${share}`;
    ctx.font = '10px "Space Mono", monospace'; const tw = ctx.measureText(txt).width;
    label(Math.max(tw / 2 + 4, Math.min(cv.clientWidth - tw / 2 - 4, ex)), ey - 12, txt, '#ffd166');
  }
}
// In edit, only what is held up (pinned, on a rail or roller, or joined to something that is) settles under its load.
// Anything loose would just fall away from where it was drawn, so it waits for Play like the anvil.
function markIdle() {
  const N = model.nodes.length, up = new Uint8Array(N), adj = Array.from({ length: N }, () => []);
  const join = (a, b) => { if (a >= 0 && b >= 0 && a < N && b < N) { adj[a].push(b); adj[b].push(a); } };
  for (const l of model.links) for (let k = 1; k < l.path.length; k++) join(l.path[k - 1], l.path[k]);
  model.nodes.forEach((p, i) => { if (p.on) join(i, p.on.hub); if (p.bear) { join(i, p.bear.rot); if (p.bear.sta != null) join(i, p.bear.sta); } });
  for (const g of [...(model.meshes || []), ...(model.belts || [])]) join(g.a, g.b);
  for (const g of model.racks || []) join(g.hub, g.rack);
  const stack = []; model.nodes.forEach((p, i) => { if (p.pin || p.roller || p.rail) { up[i] = 1; stack.push(i); } });
  while (stack.length) { const i = stack.pop(); for (const j of adj[i]) if (!up[j]) { up[j] = 1; stack.push(j); } }
  model.nodes.forEach((p, i) => { if (up[i]) delete p.idle; else p.idle = true; });
}
function frame(now) {
  const wall = Math.min(1 / 30, (now - last) / 1000); last = now;
  rate += (speed - rate) * Math.min(1, wall * 6); if (Math.abs(rate - speed) < speed * 0.01) rate = speed; // ease between speeds
  const real = wall * (playing ? rate : 1);
  if (model.nodes.length) {
    const t0 = performance.now();
    if (playing) {
      const dt = stableDt(model, 100); let simT = 0;
      while (simT < real && performance.now() - t0 < 12) { step(model, dt, { gravity, damping: 1, scale: 100, dynamic: true, air, flat: isFlat() }); hold(); simT += dt; }
      if (model.nodes.some((q) => !Number.isFinite(q.x + q.y) || Math.abs(q.x) + Math.abs(q.y) > 1e5)) { // blew up: stop rather than hang on nonsense numbers
        togglePlay(); showTip2(-1, 'Stopped: something moved impossibly fast. Try stiffer joints, less force or a lighter part.'); }
    } else {
      const dt = stableDt(model, 1);
      markIdle();
      for (let i = 0; i < 4000 && performance.now() - t0 < 8; i++) { step(model, dt, { gravity, damping: 0.9, flat: isFlat() }); hold(); }
      if (model.nodes.some((q) => !Number.isFinite(q.x + q.y))) model.nodes.forEach((q, i) => { q.x = drawn[i][0]; q.y = drawn[i][1]; q.vx = q.vy = 0; if (q.wheel) q.wheel.w = 0; }); // settling went wrong: back to the drawing
    }
  }
  if (playing) for (const [i, t] of traces) {
    const p = model.nodes[i]; if (!p) continue;
    const last = t.pts[t.pts.length - 1]; if (Math.hypot(p.x - last[0], p.y - last[1]) > 0.2) t.pts.push([p.x, p.y]);
    if (!p.contact) t.airT = (t.airT || 0) + real; else if (t.airT > 0.05 && t.land == null) t.land = p.x - t.x0; // first touchdown after flight
    t.ymin = Math.min(t.ymin, p.y); t.vmax = Math.max(t.vmax, Math.hypot(p.vx || 0, p.vy || 0)); t.kemax = Math.max(t.kemax, keOf(p));
  }
  draw(); drawOverlay(); inspectorLive();
  const en = model.nodes.length ? energy(model) : null;
  $('energy').textContent = en ? `${fmtJ(en.stored)} stored${playing ? ` · ${fmtJ(en.moving)} moving` : ''}` : '';
  $('clock').textContent = playing ? `${(model.time || 0).toFixed(2)} s${rate !== 1 ? ` · ${rate < 1 ? (1 / rate).toFixed(rate > 0.2 ? 1 : 0) + '× slow' : rate.toFixed(1) + '× fast'}` : ''}` : '';
  requestAnimationFrame(frame);
}

// ---------- Chrome ----------
function togglePlay() {
  if (!playing) {
    if (drag) return;
    playSave = { model: clone(model), drawn: clone(drawn) };
    model.time = 0; model.nodes.forEach((p) => { p.vx = p.vy = 0; });
    traces = new Map(); model.nodes.forEach((p, i) => { if (p.trace) traces.set(i, { pts: [[p.x, p.y]], x0: p.x, y0: p.y, ymin: p.y, vmax: 0, kemax: 0 }); });
    E0 = energy(model).stored; playing = true;
  } else {
    playing = false; model = playSave.model; drawn = playSave.drawn; model.time = 0;
    for (const f of Object.values(model.figs)) { f.ko = false; delete f.limp; }
    sel.clear(); selLink = -1;
  }
  hideMenus(); renderInspector(); syncChrome();
}
function toggleGround() { model.ground = model.ground == null ? GROUND_Y : null; syncChrome(); }
function syncChrome() {
  $('viewBtn').textContent = vw().label.toUpperCase();
  $('play').innerHTML = icon(playing ? 'stop' : 'play') + `<span class="lb">${playing ? 'Stop' : 'Play'}</span>`; $('play').classList.toggle('on', playing);
  $('grav').classList.toggle('on', gravity); $('forces').classList.toggle('on', showForces); $('snap').classList.toggle('on', snapOn);
  $('groundBtn').classList.toggle('on', model.ground != null);
  for (const id of ['save', 'open', 'pasteJson', 'clear', 'unload', 'libBtn', 'undoBtn', 'redoBtn']) $(id).disabled = playing;
}
// Let a freshly opened machine find its loaded shape before it's shown (a cocked spring, a dropped candy).
function settle(ms = 250) {
  const t0 = performance.now(), dt = stableDt(model, 1);
  while (performance.now() - t0 < ms) for (let i = 0; i < 200; i++) step(model, dt, { gravity, damping: 0.9, flat: isFlat() });
}
function save() { localStorage.setItem(STORE, JSON.stringify(serialize())); flash('save'); }
function flash(id) { const b = $(id); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 400); }
function openLib() {
  const el = $('lib'), groups = [...new Set(PRESETS.map((p) => p.group))];
  el.innerHTML = groups.map((g) => `<div class="hd">${g}</div><div class="grid">${PRESETS.filter((p) => p.group === g).map((p) => `<button data-p="${p.id}">${p.name}</button>`).join('')}</div>`).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-p]'); if (!b) return; const p = PRESETS.find((x) => x.id === b.dataset.p); record(); load(p.make ? p.make() : p); settle(); fit(); hideMenus(); };
  const r = $('libBtn').getBoundingClientRect(); showPop(el, r.right - 280, r.bottom + 4);
}

const icons = { partsBtn: 'library', fire: 'fire', air: 'air', undoBtn: 'undo', redoBtn: 'redo', libBtn: 'library', save: 'save', open: 'open', copyJson: 'copy', pasteJson: 'paste', clear: 'clear', grav: 'gravity', forces: 'forces', snap: 'snap', groundBtn: 'ground', unload: 'unload', fit: 'fit' };
for (const [id, ic] of Object.entries(icons)) $(id).innerHTML = icon(ic);
addLabels(document);
$('libBtn').onclick = (e) => { e.stopPropagation(); $('lib').style.display === 'block' ? hideMenus() : openLib(); };
$('play').onclick = togglePlay;
$('undoBtn').onclick = undo;
$('redoBtn').onclick = redo;
$('grav').onclick = () => { gravity = !gravity; syncChrome(); };
$('forces').onclick = () => { showForces = !showForces; syncChrome(); };
$('snap').onclick = () => { snapOn = !snapOn; syncChrome(); };
$('fire').onclick = () => { if (playing) model.fire = true; };
$('air').onclick = () => { air = !air; $('air').classList.toggle('on', air); };
$('groundBtn').onclick = toggleGround;
$('unload').onclick = unload;
$('fit').onclick = fit;
$('speed').onclick = (e) => { e.stopPropagation(); const r = $('speed').getBoundingClientRect();
  showItems([{ hd: 'Play speed' }, ...SPEEDS.slice().reverse().map((s) => ({ ic: 'play', t: speedLabel(s), k: s === 1 ? 'real time' : '', on: s === speed, fn: () => setSpeed(s) }))], r.left, r.top - 330); };
$('viewBtn').onclick = (e) => { e.stopPropagation(); const r = $('viewBtn').getBoundingClientRect(); showItems(viewItems(), r.left, r.top - 260); };
$('save').onclick = save;
$('open').onclick = () => { const s = localStorage.getItem(STORE); if (s) { load(JSON.parse(s)); fit(); flash('open'); } };
$('clear').onclick = () => { record(); load(blank()); };
$('copyJson').onclick = async () => { const json = JSON.stringify(serialize()); try { await navigator.clipboard.writeText(json); flash('copyJson'); } catch { ask('Copy this', json.replace(/"/g, '&quot;')); } };
$('pasteJson').onclick = async () => {
  let s = ''; try { s = await navigator.clipboard.readText(); } catch { /* fall through to prompt */ }
  if (!s || !s.trim().startsWith('{')) s = (await ask('Paste a drawing', '')) || '';
  try { if (s) { const d = JSON.parse(s); record(); load(d); fit(); } } catch { flash('pasteJson'); }
};

addEventListener('resize', resize);
new ResizeObserver(resize).observe($('stage')); // the stage changes size with the chrome, not just the window
resize(); renderRail(); syncChrome();
load(blank()); // everyone starts on a clean sheet; Open brings back their saved drawing
fit();
requestAnimationFrame(frame);

// For tests and the console: the live sketch.
globalThis.fizix = { get model() { return model; }, get drawn() { return drawn; }, get past() { return past.length; }, toS: (x, y) => toS(x, y) };
