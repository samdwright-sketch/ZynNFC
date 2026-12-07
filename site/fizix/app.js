// Fizix: canvas, tools and rendering. Model shape and presets are in
// parts.js, physics in sim.js, icons in icons.js.
// Edit mode: what you draw is the unloaded shape (kept in `drawn`) and the
// solver shows the static answer live. Play: real time; Stop restores.

import { LINK_TYPES, TOOLS, PRESETS, stickman, anvil, boulder } from './parts.js';
import { step, stableDt, linkForce, linkLength } from './sim.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const STORE = 'fizix:v1';
const GROUND_Y = 40;
const COL = { tension: '#7fd4ff', compress: '#ff8a7a', react: '#9cff8a', push: '#ffd166', ink: '#dcecff', muted: '#7d9cc0', sel: '#ffd166' };

let model = blank(), drawn = [];
let tool = 'select', playing = false, playSave = null, gravity = true, showForces = true, snapOn = true;
let view = { x: 0, y: 0, s: 8 };
let sel = new Set(), selLink = -1, drag = null, ropePath = null, hover = null, hoverTg = null, clip = null, mods = {};
const groupPick = TOOLS.map((g) => g[0].id); // the tool each rail flyout shows

function blank() { return { nodes: [], links: [], ground: null, figs: {} }; }
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- Model ----------
function snapshot() { drawn = model.nodes.map((p) => [p.x, p.y]); }
const restOf = (l) => linkLength(model, l, drawn);
function addNode(x, y, o = {}) { model.nodes.push({ x, y, vx: 0, vy: 0, ...o }); drawn.push([x, y]); return model.nodes.length - 1; }
function addLink(type, path, o = {}) { const l = { type, path, ...o }; l.rest = restOf(l); model.links.push(l); return l; }
function load(data) {
  model = { nodes: data.nodes.map((p) => ({ vx: 0, vy: 0, ...p })), links: data.links.map((l) => ({ ...l, path: [...l.path] })),
    ground: data.ground ?? null, figs: clone(data.figs || {}) };
  for (const p of model.nodes) if (p.slider) { p.rail = true; delete p.slider; }
  snapshot();
  for (const l of model.links) if (l.rest == null) l.rest = restOf(l);
  sel.clear(); selLink = -1; ropePath = null; renderInspector(); syncChrome();
}
function serialize() {
  return {
    nodes: model.nodes.map(({ vx, vy, rx, ry, contact, held, ang, ...p }, i) => ({ ...p, x: +drawn[i][0].toFixed(2), y: +drawn[i][1].toFixed(2) })),
    links: model.links.map((l) => ({ ...l, rest: +l.rest.toFixed(2) })), ground: model.ground, figs: model.figs,
  };
}
function unload() { model.nodes.forEach((p, i) => { p.x = drawn[i][0]; p.y = drawn[i][1]; p.vx = p.vy = 0; }); }

// Everything that moves together: a group, or a whole person.
function family(i) {
  const p = model.nodes[i], out = new Set([i]);
  if (p.group || p.fig) model.nodes.forEach((q, j) => { if ((p.group && q.group === p.group) || (p.fig && q.fig === p.fig)) out.add(j); });
  return out;
}
function removeNodes(set) {
  const all = new Set(); set.forEach((i) => family(i).forEach((j) => all.add(j)));
  const map = []; let k = 0;
  model.nodes.forEach((_, i) => { map[i] = all.has(i) ? -1 : k++; });
  model.nodes = model.nodes.filter((_, i) => !all.has(i)); drawn = drawn.filter((_, i) => !all.has(i));
  model.links = model.links.map((l) => ({ ...l, path: l.path.filter((j) => map[j] >= 0).map((j) => map[j]) })).filter((l) => l.path.length > 1);
  for (const f of Object.keys(model.figs)) if (!model.nodes.some((p) => p.fig === f)) delete model.figs[f];
  sel.clear(); selLink = -1; renderInspector();
}
function splitLink(k, s, x, y) {
  const l = model.links[k], j = addNode(x, y);
  if (l.type === 'rope' || l.path.length > 2) l.path.splice(s, 0, j); // a new pulley; rope length unchanged
  else { const b = l.path[1]; l.path = [l.path[0], j]; l.rest = restOf(l); addLink(l.type, [j, b], { ...(l.k ? { k: l.k } : {}), ...(l.breakAt ? { breakAt: l.breakAt } : {}) }); }
  return j;
}
function copySel() {
  if (!sel.size) return;
  const idx = [...sel], map = new Map(idx.map((i, k) => [i, k]));
  clip = { nodes: idx.map((i) => ({ ...clone(model.nodes[i]), x: drawn[i][0], y: drawn[i][1] })),
    links: model.links.filter((l) => l.path.every((j) => map.has(j))).map((l) => ({ ...clone(l), path: l.path.map((j) => map.get(j)) })) };
}
function pasteClip(dx = 5, dy = 5) {
  if (!clip) return;
  const base = model.nodes.length, figMap = {};
  sel.clear();
  for (const p of clip.nodes) {
    const q = { ...clone(p) };
    if (q.fig) { if (!figMap[q.fig]) { let n = 0; while (model.figs['f' + n] || Object.values(figMap).includes('f' + n)) n++; figMap[q.fig] = 'f' + n;
      model.figs[figMap[q.fig]] = { walk: 0, ko: false }; } q.fig = figMap[q.fig]; }
    sel.add(addNode(p.x + dx, p.y + dy, q)); model.nodes[model.nodes.length - 1].x = p.x + dx; model.nodes[model.nodes.length - 1].y = p.y + dy;
  }
  for (const l of clip.links) model.links.push({ ...clone(l), path: l.path.map((j) => j + base) });
}

// ---------- View ----------
function resize() { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
const W = () => cv.clientWidth, H = () => cv.clientHeight;
const toS = (x, y) => [(x - view.x) * view.s + W() / 2, (y - view.y) * view.s + H() / 2];
const toW = (sx, sy) => [(sx - W() / 2) / view.s + view.x, (sy - H() / 2) / view.s + view.y];
function fit() {
  if (!model.nodes.length) { view = { x: 0, y: 0, s: 8 }; return; }
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of model.nodes) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); }
  view.x = (a + c) / 2; view.y = (b + d) / 2;
  view.s = Math.max(2, Math.min(30, Math.min(W() / (c - a + 30), H() / (d - b + 30))));
}

function nodeAt(sx, sy, skip = -1) {
  let best = -1, bd = 13;
  model.nodes.forEach((p, i) => { if (i === skip) return; const [x, y] = toS(p.x, p.y); const d = Math.hypot(x - sx, y - sy) - (p.r || 0) * view.s * 0.5; if (d < bd) { bd = d; best = i; } });
  return best;
}
function linkAt(sx, sy) {
  for (let k = model.links.length - 1; k >= 0; k--) {
    const l = model.links[k]; if (l.hidden) continue;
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
  const lk = linkAt(sx, sy); if (lk) return { kind: 'link', ...lk };
  let [x, y] = toW(sx, sy);
  if (mods.shift && from >= 0) {
    const o = model.nodes[from], a = Math.round(Math.atan2(y - o.y, x - o.x) / (Math.PI / 12)) * Math.PI / 12, r = Math.hypot(x - o.x, y - o.y);
    x = o.x + r * Math.cos(a); y = o.y + r * Math.sin(a);
    if (snapOn && !mods.alt) { const rr = Math.round(r); x = o.x + rr * Math.cos(a); y = o.y + rr * Math.sin(a); }
  } else if (snapOn && !mods.alt) { x = Math.round(x); y = Math.round(y); }
  return { kind: 'point', x, y };
}
function resolve(tg) { return tg.kind === 'node' ? tg.i : tg.kind === 'link' ? splitLink(tg.k, tg.s, tg.x, tg.y) : addNode(tg.x, tg.y); }

// ---------- Pointer ----------
const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
let press = null;
const editing = () => !playing;

cv.addEventListener('pointerdown', (e) => {
  hideMenus(); mods = { shift: e.shiftKey, alt: e.altKey };
  if (e.button === 2) return;
  cv.setPointerCapture(e.pointerId);
  const [sx, sy] = pos(e);
  press = { sx, sy, t: Date.now(), moved: false, timer: e.pointerType !== 'mouse' ? setTimeout(() => { if (press && !press.moved) { drag = null; openMenu(e.clientX, e.clientY, sx, sy); press = null; } }, 500) : 0 };
  if (e.button === 1 || tool === 'pan') { drag = { kind: 'pan', sx, sy, vx: view.x, vy: view.y }; return; }
  const i = nodeAt(sx, sy), T = tool;
  if (T === 'select') {
    if (i >= 0) {
      if (!sel.has(i)) { if (!e.shiftKey) sel.clear(); family(i).forEach((j) => sel.add(j)); selLink = -1; }
      startMove(sx, sy);
    } else {
      const lk = linkAt(sx, sy);
      if (lk) { if (!e.shiftKey) sel.clear(); selLink = lk.k; model.links[lk.k].path.forEach((j) => family(j).forEach((q) => sel.add(q))); startMove(sx, sy); }
      else { if (!e.shiftKey) { sel.clear(); selLink = -1; } drag = { kind: 'box', sx, sy, add: e.shiftKey }; }
    }
    renderInspector(); return;
  }
  if (!editing()) return;
  if (T === 'erase') { if (i >= 0) removeNodes(new Set([i])); else { const lk = linkAt(sx, sy); if (lk) model.links.splice(lk.k, 1); } return; }
  if (T === 'node') { if (i < 0) resolve(target(sx, sy)); return; }
  if (T === 'pin' || T === 'roller' || T === 'rail') { const p = model.nodes[resolve(target(sx, sy))], was = p[T]; p.pin = p.roller = p.rail = false; p[T] = !was; return; }
  if (T === 'weight') { const p = model.nodes[resolve(target(sx, sy))]; p.mass = +((p.mass || 0) + 1).toFixed(2); return; }
  if (T === 'magnet') { const p = model.nodes[resolve(target(sx, sy))]; p.magnet = p.magnet === 1 ? -1 : p.magnet === -1 ? 0 : 1; return; }
  if (T === 'person' || T === 'anvil' || T === 'boulder') {
    const tg = target(sx, sy); const [x, y] = tg.kind === 'point' ? [tg.x, tg.y] : toW(sx, sy);
    const m = { figs: model.figs, n: (x, y, o) => addNode(x, y, o), l: (type, path, o) => addLink(type, path, o) };
    if (T === 'person') stickman(m, x, y); else if (T === 'anvil') anvil(m, x, y); else boulder(m, x, y - 6);
    return;
  }
  if (T === 'force') { drag = { kind: 'force', i: resolve(target(sx, sy)), cur: [sx, sy] }; return; }
  if (T === 'rope') {
    const tg = target(sx, sy, ropePath ? ropePath[ropePath.length - 1] : -1);
    if (ropePath && tg.kind === 'node' && tg.i === ropePath[ropePath.length - 1]) { finishRope(); return; }
    const j = resolve(tg); (ropePath ||= []).push(j); return;
  }
  if (LINK_TYPES[T]) { drag = { kind: 'link', type: T, a: resolve(target(sx, sy)), cur: [sx, sy] }; }
});
function startMove(sx, sy) {
  if (editing()) unload();
  drag = { kind: 'move', sx, sy, orig: new Map([...sel].map((i) => [i, [...drawn[i]]])), anchor: [...sel][0] };
  if (playing) sel.forEach((i) => { model.nodes[i].held = true; });
}
function finishRope() { if (ropePath && ropePath.length > 1) addLink('rope', ropePath); ropePath = null; }

cv.addEventListener('pointermove', (e) => {
  const [sx, sy] = pos(e); hover = [sx, sy]; mods = { shift: e.shiftKey, alt: e.altKey };
  if (press && Math.hypot(sx - press.sx, sy - press.sy) > 6) { press.moved = true; clearTimeout(press.timer); }
  const [wx, wy] = toW(sx, sy); $('coords').textContent = `${wx.toFixed(1)}, ${wy.toFixed(1)}`;
  const drawing = LINK_TYPES[tool] || ['node', 'pin', 'roller', 'rail', 'weight', 'magnet', 'force'].includes(tool);
  hoverTg = drawing && editing() ? target(sx, sy, drag?.a ?? (ropePath ? ropePath[ropePath.length - 1] : -1)) : null;
  if (!drag) return;
  drag.cur = [sx, sy];
  if (drag.kind === 'pan') { view.x = drag.vx - (sx - drag.sx) / view.s; view.y = drag.vy - (sy - drag.sy) / view.s; }
  if (drag.kind === 'move') {
    let dx = (sx - drag.sx) / view.s, dy = (sy - drag.sy) / view.s;
    if (snapOn && !e.altKey && editing()) { const o = drag.orig.get(drag.anchor); dx = Math.round(o[0] + dx) - o[0]; dy = Math.round(o[1] + dy) - o[1]; }
    drag.delta = [dx, dy];
    if (editing()) {
      for (const [i, o] of drag.orig) { drawn[i] = [o[0] + dx, o[1] + dy]; }
      for (const l of model.links) if (l.path.some((j) => drag.orig.has(j))) l.rest = restOf(l);
    }
  }
});
cv.addEventListener('pointerup', (e) => {
  const [sx, sy] = pos(e);
  if (press) clearTimeout(press.timer); press = null;
  if (drag?.kind === 'link') {
    const tg = target(sx, sy, drag.a);
    if (!(tg.kind === 'node' && tg.i === drag.a)) { const b = resolve(tg); if (b !== drag.a) addLink(drag.type, [drag.a, b]); }
  } else if (drag?.kind === 'force') {
    const p = model.nodes[drag.i], [x, y] = toW(sx, sy), fx = x - p.x, fy = y - p.y;
    p.force = Math.hypot(fx, fy) < 1 ? null : [+(fx * 2).toFixed(1), +(fy * 2).toFixed(1)];
  } else if (drag?.kind === 'box') {
    const [x0, y0] = toW(Math.min(sx, drag.sx), Math.min(sy, drag.sy)), [x1, y1] = toW(Math.max(sx, drag.sx), Math.max(sy, drag.sy));
    model.nodes.forEach((p, i) => { if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) family(i).forEach((j) => sel.add(j)); });
    renderInspector();
  } else if (drag?.kind === 'move' && playing) sel.forEach((i) => { model.nodes[i].held = false; });
  drag = null;
});
cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const [sx, sy] = pos(e); openMenu(e.clientX, e.clientY, sx, sy); });
cv.addEventListener('pointerleave', () => { hover = null; hoverTg = null; });
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [sx, sy] = pos(e), [wx, wy] = toW(sx, sy);
  view.s = Math.max(2, Math.min(40, view.s * Math.exp(-e.deltaY * 0.0015)));
  const [nx, ny] = toW(sx, sy); view.x += wx - nx; view.y += wy - ny;
}, { passive: false });

// ---------- Keyboard ----------
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === 's') { e.preventDefault(); save(); return; }
  if (ctrl && k === 'c') { copySel(); return; }
  if (ctrl && k === 'v' && editing()) { pasteClip(); return; }
  if (ctrl && k === 'd' && editing()) { e.preventDefault(); copySel(); pasteClip(); return; }
  if (ctrl && k === 'g') { e.preventDefault(); groupSel(!e.shiftKey); return; }
  if (ctrl && k === 'a') { e.preventDefault(); model.nodes.forEach((_, i) => sel.add(i)); return; }
  if (ctrl) return;
  if (k === ' ') { e.preventDefault(); togglePlay(); return; }
  if (k === 'escape') { ropePath = null; sel.clear(); selLink = -1; hideMenus(); renderInspector(); return; }
  if (k === 'enter') { finishRope(); return; }
  if ((k === 'delete' || k === 'backspace') && editing()) { if (sel.size) removeNodes(sel); else if (selLink >= 0) { model.links.splice(selLink, 1); selLink = -1; } return; }
  if (k === 'g') { snapOn = !snapOn; syncChrome(); return; }
  if (k === 'z') { fit(); return; }
  const t = TOOLS.flat().find((x) => x.key === k); if (t) setTool(t.id);
});
addEventListener('keyup', (e) => { mods = { shift: e.shiftKey, alt: e.altKey }; });

// ---------- Context menus ----------
function hideMenus() { for (const id of ['menu', 'fly', 'lib']) $(id).style.display = 'none'; }
function showPop(el, x, y, display = 'block') {
  el.style.display = display; const r = el.getBoundingClientRect();
  el.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; el.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
}
function groupSel(on) {
  if (!sel.size) return;
  const g = on ? 'g' + Date.now().toString(36) : undefined;
  sel.forEach((i) => { if (on) model.nodes[i].group = g; else delete model.nodes[i].group; });
}
function nodeItems(i) {
  const p = model.nodes[i], set = (k) => () => { p.pin = p.roller = p.rail = false; if (k) p[k] = true; };
  const items = [];
  if (p.fig) {
    const f = model.figs[p.fig];
    items.push({ hd: 'Person' },
      { ic: 'walk', t: 'Walk →', fn: () => { f.walk = 25; } }, { ic: 'walk', t: 'Walk ←', fn: () => { f.walk = -25; } },
      { ic: 'walk', t: 'Run →', fn: () => { f.walk = 70; } }, { ic: 'walk', t: 'Run ←', fn: () => { f.walk = -70; } },
      { ic: 'stop', t: 'Stand', fn: () => { f.walk = 0; } });
    return items;
  }
  items.push({ hd: 'Joint' },
    { ic: 'pin', t: 'Pivot', k: 'P', fn: set('pin'), on: p.pin }, { ic: 'roller', t: 'Roller', k: 'L', fn: set('roller'), on: p.roller },
    { ic: 'rail', t: 'Rail', k: 'K', fn: set('rail'), on: p.rail }, { ic: 'node', t: 'Free', fn: set(null) }, { sep: 1 },
    { ic: 'weight', t: '+1 kg', fn: () => { p.mass = (p.mass || 0) + 1; } });
  if (p.mass) items.push({ ic: 'weight', t: 'No weight', fn: () => { delete p.mass; } });
  items.push({ ic: 'magnet', t: p.magnet ? 'Flip pole' : 'Magnet N', fn: () => { p.magnet = p.magnet ? -p.magnet : 1; } });
  if (p.magnet) items.push({ ic: 'magnet', t: 'No magnet', fn: () => { delete p.magnet; } });
  if (p.force) items.push({ ic: 'force', t: 'No push', fn: () => { p.force = null; } });
  items.push({ ic: 'boulder', t: p.r ? 'Not solid' : 'Solid (collides)', fn: () => { p.r = p.r ? 0 : 1; } });
  return items;
}
function linkItems(k) {
  const l = model.links[k], conv = (t) => () => { l.type = t; if (t !== 'rope' && l.path.length > 2) l.path = [l.path[0], l.path[l.path.length - 1]]; l.rest = restOf(l); delete l.k; };
  return [{ hd: LINK_TYPES[l.type].label },
    ...['rod', 'rope', 'elastic', 'spring'].filter((t) => t !== l.type).map((t) => ({ ic: t === 'elastic' ? 'elastic' : t, t: `→ ${LINK_TYPES[t].label}`, fn: conv(t) })),
    { sep: 1 },
    { ic: 'node', t: l.type === 'rope' ? 'Add pulley here' : 'Split here', fn: (lk) => lk && splitLink(k, lk.s, lk.x, lk.y) },
    ...(l.type === 'rod' ? [{ ic: 'walk', t: l.ghost ? 'Make solid' : 'Make pass-through', fn: () => { if (l.ghost) delete l.ghost; else l.ghost = true; } }] : []),
    { ic: 'bridge', t: l.breakAt ? `Strength ${l.breakAt} N…` : 'Set strength…', fn: () => { const v = prompt('Snaps above (N), blank for unbreakable', l.breakAt || ''); if (v !== null) { if (+v > 0) l.breakAt = +v; else delete l.breakAt; } } },
    { ic: 'clear', t: 'Delete', k: 'Del', fn: () => { model.links.splice(k, 1); selLink = -1; } }];
}
function selItems() {
  return [{ hd: `${sel.size} selected` },
    { ic: 'copy', t: 'Duplicate', k: 'Ctrl D', fn: () => { copySel(); pasteClip(); } },
    { ic: 'copy', t: 'Copy', k: 'Ctrl C', fn: copySel },
    { ic: 'library', t: 'Group', k: 'Ctrl G', fn: () => groupSel(true) }, { ic: 'library', t: 'Ungroup', k: 'Ctrl ⇧ G', fn: () => groupSel(false) },
    { sep: 1 },
    { ic: 'pin', t: 'Pin all', fn: () => sel.forEach((i) => { model.nodes[i].pin = true; }) },
    { ic: 'node', t: 'Free all', fn: () => sel.forEach((i) => { const p = model.nodes[i]; p.pin = p.roller = p.rail = false; }) },
    { ic: 'rod', t: 'Brace (rods between neighbours)', fn: brace },
    { ic: 'bridge', t: 'Set strength…', fn: () => { const v = prompt('Snaps above (N), blank for unbreakable'); if (v === null) return;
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
    { ic: 'person', t: 'Person here', fn: () => placePerson(x, y) },
    { ic: 'library', t: 'Machines…', fn: () => openLib() },
    { ic: 'fit', t: 'Fit view', k: 'Z', fn: fit },
    { ic: 'ground', t: model.ground == null ? 'Add ground' : 'Remove ground', fn: toggleGround }];
}
function placePerson(x, y) {
  stickman({ figs: model.figs, n: (a, b, o) => addNode(a, b, o), l: (t, p, o) => addLink(t, p, o) }, Math.round(x), Math.round(y));
}
function openMenu(cx, cy, sx, sy) {
  const i = nodeAt(sx, sy), lk = i < 0 ? linkAt(sx, sy) : null;
  let items;
  if (i >= 0) {
    if (!sel.has(i)) { sel.clear(); family(i).forEach((j) => sel.add(j)); }
    items = sel.size > 1 && !model.nodes[i].fig ? selItems() : [...nodeItems(i), ...(model.nodes[i].fig ? [{ sep: 1 }, { ic: 'clear', t: 'Delete', fn: () => removeNodes(new Set([i])) }] :
      [{ sep: 1 }, { ic: 'copy', t: 'Duplicate', fn: () => { copySel(); pasteClip(); } }, { ic: 'clear', t: 'Delete', k: 'Del', fn: () => removeNodes(new Set([i])) }])];
  } else if (lk) { selLink = lk.k; items = linkItems(lk.k); items.ctx = lk; }
  else if (sel.size > 1) items = selItems();
  else items = emptyItems(sx, sy);
  if (playing) items = items.filter((it) => it.hd || it.ic === 'walk' || it.ic === 'stop' || it.ic === 'fit');
  const el = $('menu');
  el.innerHTML = items.map((it, n) => it.hd ? `<div class="hd">${it.hd}</div>` : it.sep ? '<hr>' :
    `<div class="it" data-n="${n}">${icon(it.ic, 16)}<span>${it.t}${it.on ? ' ✓' : ''}</span>${it.k ? `<span class="k">${it.k}</span>` : ''}</div>`).join('');
  el.onclick = (e) => { const d = e.target.closest('[data-n]'); if (!d) return; hideMenus(); items[+d.dataset.n].fn(items.ctx); renderInspector(); };
  renderInspector(); showPop(el, cx, cy);
}

// ---------- Rail with flyouts ----------
function renderRail() {
  $('rail').innerHTML = TOOLS.map((g, gi) => {
    const t = g.find((x) => x.id === groupPick[gi]);
    return `<button class="ib${g.some((x) => x.id === tool) ? ' on' : ''}" data-g="${gi}" data-tip="${t.tip}${g.length > 1 ? '\\nHold or right-click for more.' : ''}">${icon(t.id)}${g.length > 1 ? '<i class="more"></i>' : ''}</button>`;
  }).join('<span class="sep"></span>');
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
  showPop(el, r.right + 4, r.top, 'flex');
}
function setTool(id) {
  tool = id; ropePath = null;
  const gi = TOOLS.findIndex((g) => g.some((t) => t.id === id)); if (gi >= 0) groupPick[gi] = id;
  renderRail();
}

// ---------- Tooltips ----------
const tt = $('tt');
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest('[data-tip]'); if (!el || e.pointerType === 'touch') return;
  const [first, ...rest] = el.dataset.tip.split('\\n');
  tt.innerHTML = `<b>${first}</b>${rest.length ? '\n' + rest.join('\n') : ''}`; tt.style.display = 'block';
  const r = el.getBoundingClientRect(), w = tt.getBoundingClientRect();
  const side = el.closest('.rail, #fly');
  tt.style.left = Math.min(innerWidth - w.width - 4, side ? r.right + 8 : r.left) + 'px';
  tt.style.top = Math.max(4, side ? r.top + 4 : el.closest('.foot') ? r.top - w.height - 6 : r.bottom + 6) + 'px';
});
document.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) tt.style.display = 'none'; });
document.addEventListener('pointerdown', (e) => { tt.style.display = 'none'; if (!e.target.closest('.pop') && !e.target.closest('#rail')) hideMenus(); });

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
    el.innerHTML = `<label>${icon('node', 14)}<span class=v id=rx></span></label>
      <label>m kg ${num('mass', p.mass)}</label><label>Fx N ${num('fx', p.force?.[0])}</label><label>Fy N ${num('fy', p.force?.[1])}</label>
      <label>pole ${num('magnet', p.magnet, 1)}</label><label>r cm ${num('r', p.r, 0.5)}</label>`;
  } else { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
    const v = parseFloat(inp.value) || 0, k = inp.dataset.k;
    if (link >= 0 && el.querySelector('#lf')) { const l = model.links[link]; if (k === 'breakAt' && !v) delete l.breakAt; else l[k] = v; return; }
    const p = model.nodes[node];
    if (k === 'fx' || k === 'fy') { p.force = p.force || [0, 0]; p.force[k === 'fx' ? 0 : 1] = v; if (!p.force[0] && !p.force[1]) p.force = null; }
    else p[k] = v;
  }));
}
function inspectorLive() {
  const lf = $('lf'), rx = $('rx');
  if (lf && model.links[selLink]) { const F = linkForce(model, model.links[selLink]); lf.textContent = `${Math.abs(F).toFixed(1)} N ${F > 0.05 ? 'pull' : F < -0.05 ? 'push' : ''}`; }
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
function zigzag(ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay) || 1, n = Math.max(4, Math.floor(d / 7)), ux = (bx - ax) / d, uy = (by - ay) / d;
  ctx.beginPath(); ctx.moveTo(ax, ay);
  for (let i = 1; i < n; i++) { const t = i / n, s = i % 2 ? 4 : -4; ctx.lineTo(ax + ux * d * t - uy * s, ay + uy * d * t + ux * s); }
  ctx.lineTo(bx, by); ctx.stroke();
}
function grid(w, h) {
  const [x0, y0] = toW(0, 0), [x1, y1] = toW(w, h);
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
function drawGround(w) {
  if (model.ground == null) return;
  const [, gy] = toS(0, model.ground);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(220,236,255,.4)'; ctx.beginPath();
  for (let x = -((gy * 0) % 12); x < w + 12; x += 12) { ctx.moveTo(x, gy + 1); ctx.lineTo(x - 8, gy + 9); }
  ctx.stroke();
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

function draw() {
  const w = W(), h = H();
  ctx.clearRect(0, 0, w, h);
  grid(w, h); drawGround(w);

  model.links.forEach((l, k) => {
    if (l.hidden || l.bone) return;
    const T = LINK_TYPES[l.type], F = linkForce(model, l);
    const col = (showForces && forceColor(F)) || T.color;
    ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = T.width + (showForces ? Math.min(5, Math.abs(F) / 50) : 0);
    ctx.setLineDash(l.ghost ? [6, 3] : T.dash || []);
    const pts = l.path.map((j) => toS(model.nodes[j].x, model.nodes[j].y));
    for (let s = 1; s < pts.length; s++) {
      if (T.zigzag) zigzag(...pts[s - 1], ...pts[s]);
      else { ctx.beginPath(); ctx.moveTo(...pts[s - 1]); ctx.lineTo(...pts[s]); ctx.stroke(); }
    }
    ctx.setLineDash([]);
    if (k === selLink) { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); pts.forEach((p, n) => n ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.stroke(); ctx.setLineDash([]); }
    for (let s = 1; s < pts.length - 1; s++) { // pulley wheels
      const rr = Math.max(5, view.s * 1.2); ctx.strokeStyle = LINK_TYPES.rope.color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(...pts[s], rr, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(...pts[s], 1.5, 0, 7); ctx.stroke();
    }
    if (l.breakAt && showForces && Math.abs(F) > l.breakAt * 0.7) { const m = pts[Math.floor(pts.length / 2)]; label(m[0], m[1] - 10, '!', COL.compress); }
    if (showForces && Math.abs(F) > 0.3) {
      const mid = Math.floor((pts.length - 1) / 2), a = pts[mid], b = pts[mid + 1];
      label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, `${Math.abs(F).toFixed(Math.abs(F) > 99 ? 0 : 1)}`, F > 0 ? COL.tension : COL.compress);
    }
  });

  for (const [fig, f] of Object.entries(model.figs)) drawFigure(fig, f);

  model.nodes.forEach((p, i) => {
    const [x, y] = toS(p.x, p.y);
    if (p.shape) { drawProp(p); }
    else if (!p.fig) {
      supportGlyph(p, x, y);
      if (p.magnet) { ctx.fillStyle = p.magnet > 0 ? '#e5534b' : '#4f8fe8'; ctx.fillRect(x - 7, y - 5, 14, 10);
        ctx.fillStyle = '#fff'; ctx.font = '9px "Silkscreen", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.magnet > 0 ? 'N' : 'S', x, y + 0.5); }
      if (p.mass) {
        const s = 8 + Math.min(12, Math.sqrt(p.mass) * 3.5);
        ctx.strokeStyle = COL.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 8); ctx.stroke();
        ctx.fillStyle = '#16395f'; ctx.strokeStyle = COL.ink; ctx.fillRect(x - s / 2, y + 8, s, s); ctx.strokeRect(x - s / 2, y + 8, s, s);
        ctx.fillStyle = COL.ink; ctx.font = '9px "Space Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(`${p.mass}kg`, x, y + 10 + s);
      }
      if (p.r && !p.shape) { ctx.strokeStyle = COL.muted; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.arc(x, y, p.r * view.s, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = '#0f2d4d'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); ctx.stroke();
    }
    if (p.force) {
      const [ex, ey] = toS(p.x + p.force[0] / 2, p.y + p.force[1] / 2); arrow(x, y, ex, ey, COL.push, 1.5);
      if (showForces) label(ex, ey - 10, `${Math.hypot(...p.force).toFixed(1)}`, COL.push);
    }
    if (showForces && (p.pin || p.roller || p.rail)) {
      const R = Math.hypot(p.rx || 0, p.ry || 0);
      if (R > 0.05) { const sc = Math.min(55, 10 + R * 0.35) / R; arrow(x - p.rx * sc, y - p.ry * sc, x, y, COL.react, 1.5); label(x - p.rx * sc, y - p.ry * sc + (p.ry > 0 ? -9 : 9), R.toFixed(1), COL.react); }
    }
    if (sel.has(i)) { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1; ctx.strokeRect(x - 5.5, y - 5.5, 11, 11); }
  });

  // gestures
  if (hoverTg && hover) {
    const [x, y] = hoverTg.kind === 'node' ? toS(model.nodes[hoverTg.i].x, model.nodes[hoverTg.i].y) : toS(hoverTg.x, hoverTg.y);
    ctx.strokeStyle = COL.sel; ctx.lineWidth = 1;
    if (hoverTg.kind === 'node') { ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.stroke(); }
    else if (hoverTg.kind === 'link') { ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.stroke(); }
  }
  const tgPt = () => hoverTg ? (hoverTg.kind === 'node' ? toS(model.nodes[hoverTg.i].x, model.nodes[hoverTg.i].y) : toS(hoverTg.x, hoverTg.y)) : drag.cur;
  if (drag?.kind === 'link') { const p = model.nodes[drag.a]; ctx.strokeStyle = LINK_TYPES[drag.type].color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(...toS(p.x, p.y)); ctx.lineTo(...tgPt()); ctx.stroke(); ctx.setLineDash([]);
    const [ax, ay] = toS(p.x, p.y), [bx, by] = tgPt(); label((ax + bx) / 2, (ay + by) / 2 - 10, `${(Math.hypot(bx - ax, by - ay) / view.s).toFixed(1)} cm`, COL.muted); }
  if (drag?.kind === 'force') { const p = model.nodes[drag.i], [ax, ay] = toS(p.x, p.y); arrow(ax, ay, ...drag.cur, COL.push); const [x, y] = toW(...drag.cur); label(drag.cur[0], drag.cur[1] - 12, `${(Math.hypot(x - p.x, y - p.y) * 2).toFixed(1)} N`, COL.push); }
  if (drag?.kind === 'box') { ctx.strokeStyle = COL.sel; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(drag.sx, drag.sy, drag.cur ? drag.cur[0] - drag.sx : 0, drag.cur ? drag.cur[1] - drag.sy : 0); ctx.setLineDash([]); }
  if (ropePath) {
    ctx.strokeStyle = LINK_TYPES.rope.color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath();
    ropePath.forEach((j, k) => { const [x, y] = toS(model.nodes[j].x, model.nodes[j].y); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    if (hover) ctx.lineTo(...(hoverTg ? tgPt() : hover)); ctx.stroke(); ctx.setLineDash([]);
  }
}

// ---------- Loop ----------
let last = performance.now();
function hold() {
  if (drag?.kind !== 'move') return;
  if (playing) { if (!drag.delta) return; for (const [i, o] of drag.orig) { const p = model.nodes[i]; p.x = o[0] + drag.delta[0]; p.y = o[1] + drag.delta[1]; p.vx = p.vy = 0; } }
  else for (const i of drag.orig.keys()) { const p = model.nodes[i]; p.x = drawn[i][0]; p.y = drawn[i][1]; p.vx = p.vy = 0; }
}
function frame(now) {
  const real = Math.min(1 / 30, (now - last) / 1000); last = now;
  if (model.nodes.length) {
    const t0 = performance.now();
    if (playing) {
      const dt = stableDt(model, 100); let simT = 0;
      while (simT < real && performance.now() - t0 < 12) { step(model, dt, { gravity, damping: 0.99995, scale: 100, dynamic: true }); hold(); simT += dt; }
    } else {
      const dt = stableDt(model, 1);
      for (let i = 0; i < 4000 && performance.now() - t0 < 8; i++) { step(model, dt, { gravity, damping: 0.9 }); hold(); }
    }
  }
  draw(); inspectorLive();
  $('clock').textContent = playing ? `${(model.time || 0).toFixed(2)} s` : '';
  requestAnimationFrame(frame);
}

// ---------- Chrome ----------
function togglePlay() {
  if (!playing) {
    if (drag) return;
    playSave = { model: clone(model), drawn: clone(drawn) };
    model.time = 0; model.nodes.forEach((p) => { p.vx = p.vy = 0; });
    playing = true;
  } else {
    playing = false; model = playSave.model; drawn = playSave.drawn; model.time = 0;
    for (const f of Object.values(model.figs)) { f.ko = false; delete f.limp; }
    sel.clear(); selLink = -1;
  }
  hideMenus(); renderInspector(); syncChrome();
}
function toggleGround() { model.ground = model.ground == null ? GROUND_Y : null; syncChrome(); }
function syncChrome() {
  $('play').innerHTML = icon(playing ? 'stop' : 'play'); $('play').classList.toggle('on', playing);
  $('grav').classList.toggle('on', gravity); $('forces').classList.toggle('on', showForces); $('snap').classList.toggle('on', snapOn);
  $('groundBtn').classList.toggle('on', model.ground != null);
  for (const id of ['save', 'open', 'pasteJson', 'clear', 'unload', 'libBtn']) $(id).disabled = playing;
}
function save() { localStorage.setItem(STORE, JSON.stringify(serialize())); flash('save'); }
function flash(id) { const b = $(id); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 400); }
function openLib() {
  const el = $('lib'), groups = [...new Set(PRESETS.map((p) => p.group))];
  el.innerHTML = groups.map((g) => `<div class="hd">${g}</div><div class="grid">${PRESETS.filter((p) => p.group === g).map((p) => `<button data-p="${p.id}">${p.name}</button>`).join('')}</div>`).join('');
  el.onclick = (e) => { const b = e.target.closest('[data-p]'); if (!b) return; const p = PRESETS.find((x) => x.id === b.dataset.p); load(p.make ? p.make() : p); fit(); hideMenus(); };
  const r = $('libBtn').getBoundingClientRect(); showPop(el, r.right - 280, r.bottom + 4);
}

const icons = { libBtn: 'library', save: 'save', open: 'open', copyJson: 'copy', pasteJson: 'paste', clear: 'clear', grav: 'gravity', forces: 'forces', snap: 'snap', groundBtn: 'ground', unload: 'unload', fit: 'fit' };
for (const [id, ic] of Object.entries(icons)) $(id).innerHTML = icon(ic);
$('libBtn').onclick = (e) => { e.stopPropagation(); $('lib').style.display === 'block' ? hideMenus() : openLib(); };
$('play').onclick = togglePlay;
$('grav').onclick = () => { gravity = !gravity; syncChrome(); };
$('forces').onclick = () => { showForces = !showForces; syncChrome(); };
$('snap').onclick = () => { snapOn = !snapOn; syncChrome(); };
$('groundBtn').onclick = toggleGround;
$('unload').onclick = unload;
$('fit').onclick = fit;
$('save').onclick = save;
$('open').onclick = () => { const s = localStorage.getItem(STORE); if (s) { load(JSON.parse(s)); fit(); flash('open'); } };
$('clear').onclick = () => { if (confirm('Clear the sheet?')) load(blank()); };
$('copyJson').onclick = async () => { const json = JSON.stringify(serialize()); try { await navigator.clipboard.writeText(json); flash('copyJson'); } catch { prompt('Copy:', json); } };
$('pasteJson').onclick = async () => {
  let s = ''; try { s = await navigator.clipboard.readText(); } catch { /* fall through to prompt */ }
  if (!s || !s.trim().startsWith('{')) s = prompt('Paste a drawing:') || '';
  try { if (s) { load(JSON.parse(s)); fit(); } } catch { flash('pasteJson'); }
};

addEventListener('resize', resize);
resize(); renderRail(); syncChrome();
const saved = localStorage.getItem(STORE);
if (saved) { try { load(JSON.parse(saved)); } catch { load(blank()); } }
else { const p = PRESETS.find((x) => x.id === 'walkbridge'); load(p.make()); }
fit();
requestAnimationFrame(frame);
