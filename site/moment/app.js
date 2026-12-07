// Moment of Truth: canvas, tools and rendering. Model shape is in parts.js,
// physics in sim.js. The drawn model is the unloaded shape; "Unload" puts
// every node back where you drew it.

import { LINK_TYPES, TOOLS, PRESETS } from './parts.js';
import { step, stableDt, setRest, linkForce } from './sim.js';

const $ = (id) => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const STORE = 'moment-of-truth:v1';

let model = { nodes: [], links: [] };
let drawn = null;            // snapshot of positions as drawn
let tool = 'move', running = true, gravity = true, showLabels = true;
let view = { x: 0, y: 0, s: 8 };   // s = px per cm, x/y = world point at canvas centre
let drag = null, ropePath = null, selected = null, hover = null;

// ---------- Model edits ----------
function addNode(x, y, o = {}) { model.nodes.push({ x, y, vx: 0, vy: 0, ...o }); return model.nodes.length - 1; }
function addLink(type, path) { const link = { type, path }; setRest(model, link); model.links.push(link); snapshot(); return link; }
function removeNode(i) {
  model.nodes.splice(i, 1);
  model.links = model.links
    .map((l) => ({ ...l, path: l.path.filter((j) => j !== i).map((j) => (j > i ? j - 1 : j)) }))
    .filter((l) => l.path.length > 1);
  model.links.forEach((l) => setRest(model, l));
  snapshot();
}
function snapshot() { drawn = model.nodes.map((p) => [p.x, p.y]); }
function unload() {
  model.nodes.forEach((p, i) => { if (drawn[i]) { p.x = drawn[i][0]; p.y = drawn[i][1]; } p.vx = p.vy = 0; });
}
function load(data) {
  model = { nodes: data.nodes.map((p) => ({ vx: 0, vy: 0, ...p })), links: [] };
  for (const l of data.links) { const link = { ...l, path: [...l.path] }; if (link.rest == null) setRest(model, link); model.links.push(link); }
  snapshot(); selected = null; renderInspector();
}
function serialize() {
  return { nodes: model.nodes.map(({ vx, vy, rx, ry, ...p }, i) => ({ ...p, x: drawn[i][0], y: drawn[i][1] })),
    links: model.links.map((l) => ({ type: l.type, path: l.path, rest: l.rest, ...(l.k ? { k: l.k } : {}) })) };
}

// ---------- View ----------
function resize() {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0);
}
const W = () => cv.clientWidth, H = () => cv.clientHeight;
const toScreen = (x, y) => [(x - view.x) * view.s + W() / 2, (y - view.y) * view.s + H() / 2];
const toWorld = (sx, sy) => [(sx - W() / 2) / view.s + view.x, (sy - H() / 2) / view.s + view.y];
const snap = (v) => Math.round(v);

function nodeAt(sx, sy) {
  let best = -1, bd = 14;
  model.nodes.forEach((p, i) => { const [x, y] = toScreen(p.x, p.y); const d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = i; } });
  return best;
}
function linkAt(sx, sy) {
  for (let k = model.links.length - 1; k >= 0; k--) {
    const l = model.links[k];
    for (let s = 1; s < l.path.length; s++) {
      const [ax, ay] = toScreen(model.nodes[l.path[s - 1]].x, model.nodes[l.path[s - 1]].y);
      const [bx, by] = toScreen(model.nodes[l.path[s]].x, model.nodes[l.path[s]].y);
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(ax + t * dx - sx, ay + t * dy - sy) < 8) return k;
    }
  }
  return -1;
}

// ---------- Input ----------
function pos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function nodeOrNew(sx, sy) {
  const i = nodeAt(sx, sy); if (i >= 0) return i;
  const [x, y] = toWorld(sx, sy); const j = addNode(snap(x), snap(y)); snapshot(); return j;
}

cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  const [sx, sy] = pos(e), i = nodeAt(sx, sy);
  const T = tool;
  if (T === 'move') {
    drag = i >= 0 ? { kind: 'node', i } : { kind: 'pan', sx, sy, vx: view.x, vy: view.y };
  } else if (T === 'node') {
    if (i < 0) { const [x, y] = toWorld(sx, sy); addNode(snap(x), snap(y)); snapshot(); }
  } else if (T === 'erase') {
    if (i >= 0) removeNode(i);
    else { const k = linkAt(sx, sy); if (k >= 0) { model.links.splice(k, 1); } }
    selected = null; renderInspector();
  } else if (T === 'inspect') {
    const k = i >= 0 ? -1 : linkAt(sx, sy);
    selected = i >= 0 ? { kind: 'node', i } : k >= 0 ? { kind: 'link', k } : null;
    renderInspector();
  } else if (T === 'pin' || T === 'roller' || T === 'slider') {
    const j = nodeOrNew(sx, sy), p = model.nodes[j];
    const was = p[T]; p.pin = p.roller = p.slider = false; p[T] = !was;
  } else if (T === 'weight') {
    const j = nodeOrNew(sx, sy), p = model.nodes[j];
    p.mass = +((p.mass || 0) + 1).toFixed(2);
  } else if (T === 'magnet') {
    const j = nodeOrNew(sx, sy), p = model.nodes[j];
    p.magnet = p.magnet === 1 ? -1 : p.magnet === -1 ? 0 : 1;
  } else if (T === 'force') {
    const j = nodeOrNew(sx, sy); drag = { kind: 'force', i: j };
  } else if (T === 'rope') {
    const j = nodeOrNew(sx, sy);
    if (!ropePath) ropePath = [j];
    else if (ropePath[ropePath.length - 1] === j) { if (ropePath.length > 1) addLink('rope', ropePath); ropePath = null; }
    else ropePath.push(j);
  } else if (LINK_TYPES[T]) {
    drag = { kind: 'link', type: T, a: nodeOrNew(sx, sy), sx, sy };
  }
  drag && (drag.cur = [sx, sy]);
});

cv.addEventListener('pointermove', (e) => {
  const [sx, sy] = pos(e); hover = [sx, sy];
  if (!drag) return;
  drag.cur = [sx, sy];
  if (drag.kind === 'pan') { view.x = drag.vx - (sx - drag.sx) / view.s; view.y = drag.vy - (sy - drag.sy) / view.s; }
  if (drag.kind === 'node') {
    const p = model.nodes[drag.i], [x, y] = toWorld(sx, sy);
    p.x = x; p.y = y; p.vx = p.vy = 0;
    if (!running || p.pin) { drawn[drag.i] = [snap(x), snap(y)]; p.x = snap(x); p.y = snap(y); }
  }
});

cv.addEventListener('pointerup', (e) => {
  const [sx, sy] = pos(e);
  if (drag?.kind === 'link') {
    const b = nodeOrNew(sx, sy);
    if (b !== drag.a) addLink(drag.type, [drag.a, b]);
  } else if (drag?.kind === 'force') {
    const p = model.nodes[drag.i], [x, y] = toWorld(sx, sy);
    const fx = x - p.x, fy = y - p.y, mag = Math.hypot(fx, fy);
    // 1 cm of arrow = 2 N; a short tap clears the push.
    p.force = mag < 1 ? null : [+(fx * 2).toFixed(1), +(fy * 2).toFixed(1)];
  } else if (drag?.kind === 'node') {
    if (!running) model.links.forEach((l) => setRest(model, l));
  }
  drag = null;
});

cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [sx, sy] = pos(e), [wx, wy] = toWorld(sx, sy);
  view.s = Math.max(2, Math.min(40, view.s * Math.exp(-e.deltaY * 0.0015)));
  const [nx, ny] = toWorld(sx, sy); view.x += wx - nx; view.y += wy - ny;
}, { passive: false });

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape' || e.key === 'Enter') { if (ropePath && ropePath.length > 1 && e.key === 'Enter') addLink('rope', ropePath); ropePath = null; }
  if (e.key === ' ') { e.preventDefault(); setRunning(!running); }
});

// ---------- Inspector ----------
function renderInspector() {
  const el = $('insp');
  if (!selected) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const num = (key, val, step = 0.1) => `<input type=number step=${step} data-k="${key}" value="${val ?? 0}">`;
  if (selected.kind === 'node') {
    const p = model.nodes[selected.i]; if (!p) { selected = null; return renderInspector(); }
    el.innerHTML = `<h3>Node ${selected.i}</h3>
      <label>Mass kg ${num('mass', p.mass)}</label>
      <label>Push x N ${num('fx', p.force?.[0])}</label>
      <label>Push y N ${num('fy', p.force?.[1])}</label>
      <label>Magnet (+1 N, -1 S) ${num('magnet', p.magnet, 0.5)}</label>
      <label class=ro>Reaction <span id=rx>-</span></label>`;
  } else {
    const l = model.links[selected.k]; if (!l) { selected = null; return renderInspector(); }
    el.innerHTML = `<h3>${LINK_TYPES[l.type].label}${l.path.length > 2 ? ` · ${l.path.length - 2} pulley${l.path.length > 3 ? 's' : ''}` : ''}</h3>
      <label>Stiffness ${num('k', l.k ?? LINK_TYPES[l.type].k, 10)}</label>
      <label>Rest length cm ${num('rest', l.rest.toFixed(1))}</label>
      <label class=ro>Force <span id=lf>-</span></label>`;
  }
  el.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
    const v = parseFloat(inp.value) || 0, k = inp.dataset.k;
    if (selected.kind === 'node') {
      const p = model.nodes[selected.i];
      if (k === 'fx' || k === 'fy') { p.force = p.force || [0, 0]; p.force[k === 'fx' ? 0 : 1] = v; if (!p.force[0] && !p.force[1]) p.force = null; }
      else p[k] = v;
    } else model.links[selected.k][k] = v;
  }));
}
function updateInspectorLive() {
  if (!selected) return;
  if (selected.kind === 'node') {
    const p = model.nodes[selected.i], el = $('rx');
    if (p && el) el.textContent = p.pin || p.roller || p.slider ? `${Math.hypot(p.rx || 0, p.ry || 0).toFixed(1)} N` : 'free';
  } else {
    const l = model.links[selected.k], el = $('lf');
    if (l && el) { const F = linkForce(model, l); el.textContent = `${Math.abs(F).toFixed(1)} N ${F > 0.05 ? 'pull' : F < -0.05 ? 'push' : ''}`; }
  }
}

// ---------- Drawing ----------
function forceColor(F, alpha = 1) {
  const t = Math.min(1, Math.abs(F) / 150);
  if (Math.abs(F) < 0.05) return null;
  return F > 0 ? `rgba(88,166,255,${0.35 + 0.65 * t * alpha})` : `rgba(255,123,114,${0.35 + 0.65 * t * alpha})`;
}
function arrow(x1, y1, x2, y2, color, w = 2) {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 7 + w;
  ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * h * 0.6, y2 - Math.sin(a) * h * 0.6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - h * Math.cos(a - 0.4), y2 - h * Math.sin(a - 0.4));
  ctx.lineTo(x2 - h * Math.cos(a + 0.4), y2 - h * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill();
}
function label(x, y, text, color = '#e6edf3') {
  ctx.font = '11px "Space Mono", monospace'; const w = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(13,17,23,.8)'; ctx.fillRect(x - w / 2 - 3, y - 8, w + 6, 15);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
}
function zigzag(ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay), n = Math.max(4, Math.floor(d / 8)), ux = (bx - ax) / d, uy = (by - ay) / d;
  ctx.beginPath(); ctx.moveTo(ax, ay);
  for (let i = 1; i < n; i++) { const t = i / n, s = i % 2 ? 5 : -5; ctx.lineTo(ax + ux * d * t - uy * s, ay + uy * d * t + ux * s); }
  ctx.lineTo(bx, by); ctx.stroke();
}

function draw() {
  const w = W(), h = H();
  ctx.clearRect(0, 0, w, h);
  // grid: 1 cm minor, 10 cm major
  const [x0, y0] = toWorld(0, 0), [x1, y1] = toWorld(w, h);
  for (const [stepCm, col] of [[1, '#161b22'], [10, '#21262d']]) {
    if (stepCm * view.s < 5) continue;
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = Math.floor(x0 / stepCm) * stepCm; x <= x1; x += stepCm) { const [sx] = toScreen(x, 0); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); }
    for (let y = Math.floor(y0 / stepCm) * stepCm; y <= y1; y += stepCm) { const [, sy] = toScreen(0, y); ctx.moveTo(0, sy); ctx.lineTo(w, sy); }
    ctx.stroke();
  }

  // links
  for (const l of model.links) {
    const T = LINK_TYPES[l.type], F = linkForce(model, l);
    const col = (showLabels && forceColor(F)) || T.color;
    ctx.strokeStyle = col; ctx.lineCap = 'round';
    ctx.lineWidth = T.width + (showLabels ? Math.min(6, Math.abs(F) / 40) : 0);
    ctx.setLineDash(T.dash || []);
    const pts = l.path.map((j) => toScreen(model.nodes[j].x, model.nodes[j].y));
    for (let s = 1; s < pts.length; s++) {
      if (T.zigzag) zigzag(...pts[s - 1], ...pts[s]);
      else { ctx.beginPath(); ctx.moveTo(...pts[s - 1]); ctx.lineTo(...pts[s]); ctx.stroke(); }
    }
    ctx.setLineDash([]);
    // pulley wheels on every middle node of a rope
    for (let s = 1; s < pts.length - 1; s++) {
      ctx.strokeStyle = '#e3b341'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(...pts[s], Math.max(6, view.s * 1.2), 0, Math.PI * 2); ctx.stroke();
    }
    if (showLabels && Math.abs(F) > 0.05) {
      const mid = Math.floor((pts.length - 1) / 2), a = pts[mid], b = pts[mid + 1];
      label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, `${Math.abs(F).toFixed(F > 99 || F < -99 ? 0 : 1)}N`, F > 0 ? '#79c0ff' : '#ffa198');
    }
  }

  // nodes
  model.nodes.forEach((p, i) => {
    const [x, y] = toScreen(p.x, p.y);
    if (p.pin) { ctx.fillStyle = '#6e7681'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 10, y + 14); ctx.lineTo(x + 10, y + 14); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6e7681'; ctx.beginPath(); for (let k = -12; k <= 8; k += 5) { ctx.moveTo(x + k, y + 18); ctx.lineTo(x + k + 4, y + 14); } ctx.stroke(); }
    if (p.roller) { ctx.strokeStyle = '#6e7681'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x - 5, y + 9, 4, 0, 7); ctx.arc(x + 5, y + 9, 4, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 12, y + 14); ctx.lineTo(x + 12, y + 14); ctx.stroke(); }
    if (p.slider) { ctx.strokeStyle = '#6e7681'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 9, y - 14); ctx.lineTo(x - 9, y + 14); ctx.moveTo(x + 9, y - 14); ctx.lineTo(x + 9, y + 14); ctx.stroke(); }
    if (p.magnet) {
      ctx.fillStyle = p.magnet > 0 ? '#da3633' : '#1f6feb'; ctx.fillRect(x - 8, y - 6, 16, 12);
      ctx.fillStyle = '#fff'; ctx.font = '10px "Silkscreen", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.magnet > 0 ? 'N' : 'S', x, y + 1);
    }
    if (p.mass) {
      const s = 8 + Math.min(14, Math.sqrt(p.mass) * 4);
      ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 10); ctx.stroke();
      ctx.fillStyle = '#484f58'; ctx.fillRect(x - s / 2, y + 10, s, s);
      ctx.fillStyle = '#e6edf3'; ctx.font = '10px "Space Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(`${p.mass}kg`, x, y + 12 + s);
    }
    ctx.fillStyle = selected?.kind === 'node' && selected.i === i ? '#f6c453' : '#e6edf3';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
    if (p.force) { const sc = 0.5; arrow(x, y, x + p.force[0] * sc * view.s / 2, y + p.force[1] * sc * view.s / 2, '#f6c453', 2);
      if (showLabels) label(x + p.force[0] * view.s / 4, y + p.force[1] * view.s / 4 - 12, `${Math.hypot(...p.force).toFixed(1)}N`, '#f6c453'); }
    if (showLabels && (p.pin || p.roller || p.slider)) {
      const R = Math.hypot(p.rx || 0, p.ry || 0);
      if (R > 0.05) {
        const sc = Math.min(60, 10 + R * 0.4) / R;
        arrow(x - p.rx * sc, y - p.ry * sc, x, y, '#3fb950', 2);
        label(x - p.rx * sc, y - p.ry * sc + (p.ry > 0 ? -10 : 10), `${R.toFixed(1)}N`, '#56d364');
      }
    }
  });

  // in-progress gestures
  if (drag?.kind === 'link' && drag.cur) { const p = model.nodes[drag.a], [ax, ay] = toScreen(p.x, p.y);
    ctx.strokeStyle = LINK_TYPES[drag.type].color; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(...drag.cur); ctx.stroke(); ctx.setLineDash([]); }
  if (drag?.kind === 'force' && drag.cur) { const p = model.nodes[drag.i], [ax, ay] = toScreen(p.x, p.y); arrow(ax, ay, ...drag.cur, '#f6c453', 2);
    const [x, y] = toWorld(...drag.cur); label(drag.cur[0], drag.cur[1] - 14, `${(Math.hypot(x - p.x, y - p.y) * 2).toFixed(1)}N`, '#f6c453'); }
  if (ropePath) {
    ctx.strokeStyle = '#e3b341'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath();
    ropePath.forEach((j, k) => { const [x, y] = toScreen(model.nodes[j].x, model.nodes[j].y); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    if (hover) ctx.lineTo(...hover); ctx.stroke(); ctx.setLineDash([]);
  }
}

// ---------- Loop ----------
let last = performance.now();
function frame(now) {
  const budget = Math.min(30, now - last); last = now;
  if (running && model.nodes.length) {
    const dt = stableDt(model), t0 = performance.now();
    for (let i = 0; i < 2000 && performance.now() - t0 < budget * 0.6; i++) {
      // the dragged node is held by your finger
      step(model, dt, { gravity });
      if (drag?.kind === 'node') { const p = model.nodes[drag.i], [x, y] = toWorld(...drag.cur); p.x = x; p.y = y; p.vx = p.vy = 0; }
    }
  } else if (model.nodes.length) step(model, 0, { gravity }); // still compute reactions when paused
  draw(); updateInspectorLive();
  requestAnimationFrame(frame);
}

// ---------- Chrome ----------
function setTool(id) {
  tool = id; ropePath = null;
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === id));
  const t = TOOLS.flatMap((g) => g.items).find((x) => x.id === id);
  $('tip').textContent = t?.tip || '';
}
function setRunning(v) { running = v; $('play').textContent = v ? '⏸ Pause' : '▶ Run'; if (!v) model.links.forEach((l) => l.rest ?? setRest(model, l)); }

$('tools').innerHTML = TOOLS.map((g) => `<div class="grp"><span class="gl">${g.group}</span>${g.items.map((t) =>
  `<button data-tool="${t.id}" title="${t.tip}"><span class="ic">${t.icon}</span>${t.label}</button>`).join('')}</div>`).join('');
$('tools').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); });
$('presets').innerHTML += PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
$('presets').addEventListener('change', (e) => {
  const p = PRESETS.find((x) => x.id === e.target.value); e.target.value = ''; if (!p) return;
  load(p); view = { x: 0, y: 0, s: Math.min(W(), H()) / 100 };
  $('note').innerHTML = `<b>${p.name}</b><br>${p.note}`; $('note').style.display = 'block';
});
$('note').addEventListener('click', () => { $('note').style.display = 'none'; });
$('play').onclick = () => setRunning(!running);
$('grav').onclick = (e) => { gravity = !gravity; e.currentTarget.classList.toggle('on', gravity); };
$('labels').onclick = (e) => { showLabels = !showLabels; e.currentTarget.classList.toggle('on', showLabels); };
$('reset').onclick = unload;
$('clear').onclick = () => { if (confirm('Clear the drawing?')) { load({ nodes: [], links: [] }); $('note').style.display = 'none'; } };
$('save').onclick = () => { localStorage.setItem(STORE, JSON.stringify(serialize())); $('tip').textContent = 'Saved on this device.'; };
$('load').onclick = () => { const s = localStorage.getItem(STORE); if (s) load(JSON.parse(s)); else $('tip').textContent = 'Nothing saved yet.'; };
$('export').onclick = async () => {
  const json = JSON.stringify(serialize());
  try { await navigator.clipboard.writeText(json); $('tip').textContent = 'Copied. Paste it to a friend, or back here with ⧉ while holding Shift.'; }
  catch { prompt('Copy this:', json); }
};
$('export').addEventListener('click', (e) => { if (e.shiftKey) { const s = prompt('Paste a model:'); if (s) try { load(JSON.parse(s)); } catch { alert('That is not a model.'); } } });

addEventListener('resize', resize);
resize(); setTool('move');
const saved = localStorage.getItem(STORE);
if (saved) load(JSON.parse(saved));
else { const p = PRESETS.find((x) => x.id === 'tackle2'); load(p); view.s = Math.min(W(), H()) / 100;
  $('note').innerHTML = `<b>${p.name}</b><br>${p.note}<br><br>Pick a machine below, or draw your own: Pivot, Rod, Rope, Weight. Tap to close.`; $('note').style.display = 'block'; }
requestAnimationFrame(frame);
