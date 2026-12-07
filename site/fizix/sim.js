// Fizix: the solver. One spring network plus rigid wheels, two modes:
//   edit   heavy damping, so it relaxes to the static answer (link forces and
//          support reactions) while you draw; props (anvils, boulders) wait
//   play   real time and real inertia, with contacts, friction, breaking
//          links, motors and walking people
// Positions are cm, masses kg, forces N, torques N*cm. In play, accelerations
// are scaled x100 so 9.81 m/s^2 is 981 cm/s^2. Good for seeing where load
// goes; not FEA.
//
// Wheels live on their hub node: p.wheel = { R, ang, w, motor, rpm, tmax,
// fric, gear }. Angle grows clockwise on screen. A joint with p.on = { hub,
// rr, phi } rides on that wheel's rim (cranks). m.meshes and m.belts couple
// two hubs. A rope passing over (or ending at) a wheel grips it: the rope is
// split into spans there, each with its own tension, and turning the wheel
// pays rope from one span to the next.

import { LINK_TYPES, BANDS, RUBBER_G, BAND_BREAK, KMASS } from './parts.js';
import { MATERIALS, muOf, nodeMat } from './materials.js';

export const G = 9.81;
const NODE_MASS = 0.05;   // every joint weighs a little so it can move
const MAG_K = 900;        // magnet strength, N*cm^2 per unit pole squared
const MAG_SOFT = 4;       // cm, keeps the force finite when poles touch
const CONTACT_K = 2000;   // N per cm of overlap
const GEAR_K = 2000;      // N per cm of mesh slip at the pitch circle
const THICK = 0.6;        // half-thickness of a rod for collisions, cm
// SAM's hardiness: approach speeds (cm/s) that knock him out. A free fall of
// h cm lands at sqrt(2*981*h): 300 is about 46 cm, so he walks away from 2x
// his 21 cm height and not much more. Heads are softer.
const KO_BODY = 300, KO_HEAD = 250;

// kg: an exact mass for small parts (a 0.7 g Pez). Otherwise a joint is 50 g plus any weight hung on it.
export const massOf = (p) => p.kg != null ? Math.max(p.kg, 1e-5) : NODE_MASS + (p.mass || 0);
export const inertiaOf = (p) => Math.max(0.5 * Math.max(p.mass || 0, 0.2) * p.wheel.R ** 2, 0.01);
const kOf = (l) => l.k ?? LINK_TYPES[l.type].k;
const kFor = (l, rest) => kOf(l) * 10 / Math.max(rest, 1); // k is per 10 cm of length
// Band: loops x 2 strands, neo-Hookean F = A G (lam - 1/lam^2), lam = length / flat length.
const bandOf = (l) => BANDS[l.size || '16'] || BANDS['16'];
const bandA = (l) => { const b = bandOf(l); return (l.loops || 1) * 2 * b.w * b.t * RUBBER_G; }; // N per unit of the curve
export const bandRest = (l) => bandOf(l).L;
const keff = (l) => LINK_TYPES[l.type].band ? bandA(l) * 3 / Math.max(l.rest, 0.5) : kFor(l, l.rest); // steepest slope, for damping and step size
export const isRigid = (l) => !!LINK_TYPES[l.type].rigid;
const X = (pos, j) => pos[j].x ?? pos[j][0], Y = (pos, j) => pos[j].y ?? pos[j][1];

export function linkLength(m, link, pos = m.nodes) {
  let L = 0;
  for (let i = 1; i < link.path.length; i++) L += Math.hypot(X(pos, link.path[i]) - X(pos, link.path[i - 1]), Y(pos, link.path[i]) - Y(pos, link.path[i - 1]));
  return L;
}

// Split a rope at its wheels. Rest length is shared out in proportion to the
// drawn spans, with every wheel at angle 0.
export function prepRope(m, link, pos = m.nodes) {
  const P = link.path, cuts = [0];
  for (let i = 1; i < P.length - 1; i++) if (m.nodes[P[i]]?.wheel) cuts.push(i);
  cuts.push(P.length - 1);
  const seg = (a, b) => { let L = 0; for (let i = a + 1; i <= b; i++) L += Math.hypot(X(pos, P[i]) - X(pos, P[i - 1]), Y(pos, P[i]) - Y(pos, P[i - 1])); return L; };
  const lens = cuts.slice(0, -1).map((c, k) => seg(c, cuts[k + 1])), total = lens.reduce((a, b) => a + b, 0) || 1;
  link.spans = lens.map((L, k) => ({ a: cuts[k], b: cuts[k + 1], rest: L * link.rest / total }));
  link.wraps = [];
  cuts.forEach((pi) => {
    if (!m.nodes[P[pi]]?.wheel) return;
    let sgn = 1;
    if (pi > 0 && pi < P.length - 1) {
      const ax = X(pos, P[pi - 1]), ay = Y(pos, P[pi - 1]), hx = X(pos, P[pi]), hy = Y(pos, P[pi]), bx = X(pos, P[pi + 1]), by = Y(pos, P[pi + 1]);
      sgn = (hx - ax) * (by - hy) - (hy - ay) * (bx - hx) > 0 ? 1 : -1;
    } else sgn = link.endSgn?.[pi ? 1 : 0] ?? 1;
    link.wraps.push({ pi, sgn });
  });
}
// Current rest length of each span, and how it changes per radian of each wheel.
function spanRests(m, link) {
  if (!link.spans) prepRope(m, link);
  const rests = link.spans.map((s) => s.rest);
  for (const { pi, sgn } of link.wraps) {
    const w = m.nodes[link.path[pi]].wheel; if (!w) continue;
    link.spans.forEach((s, k) => { if (s.b === pi) rests[k] += sgn * w.R * w.ang; if (s.a === pi) rests[k] -= sgn * w.R * w.ang; });
  }
  return rests.map((r) => Math.max(r, 0.2));
}
function spanLen(m, link, s) { let L = 0; const P = link.path; for (let i = s.a + 1; i <= s.b; i++) L += Math.hypot(m.nodes[P[i]].x - m.nodes[P[i - 1]].x, m.nodes[P[i]].y - m.nodes[P[i - 1]].y); return L; }

// Tension in each span of a rope (spring part), for drawing and readouts.
export function ropeTensions(m, link) {
  const rests = spanRests(m, link);
  return link.spans.map((s, k) => ({ ...s, T: Math.max(0, kFor(link, s.rest) * (spanLen(m, link, s) - rests[k])) }));
}

// Force (N) a link carries: + tension, - compression. Spring part only; a
// rope reports its tightest span.
export function linkForce(m, link) {
  if (link.type === 'rope') return Math.max(0, ...ropeTensions(m, link).map((s) => s.T));
  if (LINK_TYPES[link.type].stop) { const L = linkLength(m, link), hi = link.max ?? link.rest, lo = link.min ?? 0; return L > hi ? keff(link) * (L - hi) : L < lo ? keff(link) * (L - lo) : 0; }
  const stretch = linkLength(m, link) - link.rest;
  if (LINK_TYPES[link.type].band) { const lam = 1 + stretch / link.rest; return lam > 1 ? bandA(link) * (lam - 1 / (lam * lam)) : 0; }
  if (LINK_TYPES[link.type].tensionOnly && stretch < 0) return 0;
  return keff(link) * stretch;
}

// One step. Returns the largest node speed.
// Energy now (J): stored in springs, elastics, bands and ropes; moving (kinetic).
export function energy(m) {
  let stored = 0, moving = 0;
  for (const l of m.links) {
    if (l.hidden || l.bone) continue;
    if (l.type === 'rope') { const rs = spanRests(m, l); l.spans.forEach((s, k) => { const x = spanLen(m, l, s) - rs[k]; if (x > 0) stored += 0.5 * kFor(l, s.rest) * x * x; }); continue; }
    if (LINK_TYPES[l.type].stop) { const F = linkForce(m, l); stored += 0.5 * F * F / keff(l); continue; }
    const x = linkLength(m, l) - l.rest;
    if (LINK_TYPES[l.type].band) { const lam = 1 + x / l.rest; if (lam > 1) stored += bandA(l) * l.rest * (lam * lam / 2 + 1 / lam - 1.5); }
    else if (!(LINK_TYPES[l.type].tensionOnly && x < 0)) stored += 0.5 * keff(l) * x * x;
  }
  for (const p of m.nodes) { if (p.fig) continue; moving += 0.5 * massOf(p) * ((p.vx || 0) ** 2 + (p.vy || 0) ** 2) / 1e4; if (p.wheel) moving += 0.5 * inertiaOf(p) * p.wheel.w ** 2 / 1e4; }
  return { stored: stored / 100, moving }; // N*cm to J; kg*cm^2/s^2 to J
}
export const keOf = (p) => 0.5 * massOf(p) * ((p.vx || 0) ** 2 + (p.vy || 0) ** 2) / 1e4;

export function step(m, dt, { gravity = true, damping = 0.9, scale = 1, dynamic = false, air = false } = {}) {
  const nodes = m.nodes, N = nodes.length, figs = m.figs || {};
  const fx = new Float64Array(N), fy = new Float64Array(N), tq = new Float64Array(N);
  const frozen = (p) => p.held || (!dynamic && p.prop);

  // Rim joints ride their wheel.
  for (const p of nodes) {
    if (!p.on) continue;
    const h = nodes[p.on.hub]; if (!h?.wheel) { delete p.on; continue; }
    const a = h.wheel.ang + p.on.phi, rx = p.on.rr * Math.cos(a), ry = p.on.rr * Math.sin(a);
    p.x = h.x + rx; p.y = h.y + ry;
    p.vx = (h.vx || 0) - h.wheel.w * ry; p.vy = (h.vy || 0) + h.wheel.w * rx;
  }

  for (let i = 0; i < N; i++) {
    const p = nodes[i];
    p.contact = false; p.cmu = 0;
    const wkg = p.kg ?? p.mass; if (gravity && wkg) fy[i] += wkg * G;
    if (p.force) { fx[i] += p.force[0]; fy[i] += p.force[1]; }
  }

  if (gravity) for (const l of m.links) { // members weigh something
    const T = LINK_TYPES[l.type]; let kg = T.kgcm; if (!kg) continue;
    if (l.mat && T.mat && l.mat !== T.mat) kg *= MATERIALS[l.mat].rho / MATERIALS[T.mat].rho; // same section, other stuff
    const W = kg * l.rest * G / l.path.length; for (const j of l.path) fy[j] += W;
  }
  const pull = (ia, ib, F) => {
    const a = nodes[ia], b = nodes[ib], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
    fx[ia] += F * dx / d; fy[ia] += F * dy / d; fx[ib] -= F * dx / d; fy[ib] -= F * dy / d;
  };
  const rate = (P, a, b) => { // how fast this run of path is getting longer
    let Ldot = 0;
    for (let s = a + 1; s <= b; s++) {
      const A = nodes[P[s - 1]], B = nodes[P[s]], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1e-6;
      Ldot += ((B.vx || 0) - (A.vx || 0)) * dx / d + ((B.vy || 0) - (A.vy || 0)) * dy / d;
    }
    return Ldot;
  };
  const mminOf = (P) => Math.min(...P.map((j) => massOf(nodes[j])));

  // Links. Within a span a rope pulls each node along both neighbouring
  // segments, so an ideal pulley node gets the vector sum.
  const broken = [];
  // Catches let go at their time, or all at once when fired (Enter).
  if (dynamic && m.links.some((l) => l.latch && (m.fire || (m.time || 0) >= (l.fireAt ?? 0.3)))) {
    m.links = m.links.filter((l) => !(l.latch && (m.fire || (m.time || 0) >= (l.fireAt ?? 0.3))));
    if (m.firedAt == null) m.firedAt = m.time || 0;
  }
  m.fire = false;
  for (let li = 0; li < m.links.length; li++) {
    const link = m.links[li], P = link.path;
    if (link.type === 'rope') {
      const rests = spanRests(m, link), Ts = [];
      let worst = 0;
      link.spans.forEach((s, k) => {
        // stiffness as drawn, so a reeling winch stays stable
        const kk = kFor(link, s.rest), stretch = spanLen(m, link, s) - rests[k];
        let T = stretch > 0 ? kk * stretch : 0;
        if (dynamic && T > 0) {
          let paid = 0; // rope paid in or out by the wheels at this span's ends
          for (const { pi, sgn } of link.wraps) { const w = nodes[P[pi]].wheel; if (s.b === pi) paid += sgn * w.R * w.w; if (s.a === pi) paid -= sgn * w.R * w.w; }
          T = Math.max(0, T + 0.6 * Math.sqrt(kk * mminOf(P.slice(s.a, s.b + 1)) / scale) * (rate(P, s.a, s.b) - paid));
        }
        Ts.push(T); worst = Math.max(worst, T);
      });
      const limit = link.breakAt ?? LINK_TYPES[link.type].breakAt;
      if (dynamic && limit && worst > limit) { broken.push(li); continue; }
      link.spans.forEach((s, k) => { if (Ts[k]) for (let i = s.a + 1; i <= s.b; i++) pull(P[i - 1], P[i], Ts[k]); });
      for (const { pi, sgn } of link.wraps) { // gripping torque on each wheel
        const w = nodes[P[pi]].wheel;
        link.spans.forEach((s, k) => { if (s.b === pi) tq[P[pi]] += Ts[k] * sgn * w.R; if (s.a === pi) tq[P[pi]] -= Ts[k] * sgn * w.R; });
      }
      continue;
    }
    let F = linkForce(m, link);
    if (dynamic && !((LINK_TYPES[link.type].tensionOnly || LINK_TYPES[link.type].stop) && F === 0)) F += 0.6 * Math.sqrt(keff(link) * mminOf(P) / scale) * rate(P, 0, P.length - 1);
    const limit = link.breakAt ?? LINK_TYPES[link.type].breakAt;
    if (dynamic && limit && Math.abs(F) > limit) { broken.push(li); continue; }
    if (dynamic && LINK_TYPES[link.type].band && linkLength(m, link) > BAND_BREAK * link.rest) { broken.push(li); continue; }
    if (F) for (let s = 1; s < P.length; s++) pull(P[s - 1], P[s], F);
  }
  if (broken.length) {
    for (let k = broken.length - 1; k >= 0; k--) {
      const [link] = m.links.splice(broken[k], 1);
      const f = nodes[link.path[0]].fig;
      if (link.hidden && f && figs[f]) figs[f].ko = true;
      m.snaps = (m.snaps || 0) + 1;
    }
  }
  // Knocked out: posture springs go, the bones fall where they fall.
  if (Object.values(figs).some((f) => f.ko && !f.limp)) {
    m.links = m.links.filter((l) => !(l.hidden && figs[nodes[l.path[0]].fig]?.ko));
    for (const [id, f] of Object.entries(figs)) if (f.ko && !f.limp) {
      f.limp = true;
      for (const p of nodes) if (p.fig === id && (p.head || p.role === 'neck')) p.vx = (p.vx || 0) + (Math.random() < 0.5 ? -40 : 40); // and over they go
    }
  }

  // Gears (opposite turn) and belts (same turn): stiff coupling at the rim.
  for (const [list, sign] of [[m.meshes || [], 1], [m.belts || [], -1]]) for (const g of list) {
    const A = nodes[g.a], B = nodes[g.b]; if (!A?.wheel || !B?.wheel) continue;
    const a = A.wheel, b = B.wheel;
    const e = a.R * a.ang + sign * b.R * b.ang, edot = a.R * a.w + sign * b.R * b.w;
    const meff = Math.min(inertiaOf(A) / a.R ** 2, inertiaOf(B) / b.R ** 2);
    const F = GEAR_K * e + (dynamic ? 0.8 * Math.sqrt(GEAR_K * meff / scale) * edot : 0);
    tq[g.a] -= F * a.R; tq[g.b] -= sign * F * b.R;
    if (sign > 0) { // tooth force pushes the hubs sideways too
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, tx = -dy / d, ty = dx / d;
      fx[g.a] -= F * tx; fy[g.a] -= F * ty; fx[g.b] += F * tx; fy[g.b] += F * ty;
    }
  }

  // Air: quadratic drag on anything with a size (r) or a drag figure (cd).
  // F = 1/2 rho Cd A v^2, rho 1.2 kg/m^3; A from r unless set (cm^2).
  if (air) for (let i = 0; i < N; i++) {
    const p = nodes[i]; if (!(p.r > 0 || p.cd) || p.pin || p.on) continue;
    const v = Math.hypot(p.vx || 0, p.vy || 0); if (v < 1e-3) continue;
    const A = p.area ?? Math.PI * Math.max(p.r || 0.5, 0.1) ** 2, F = 0.5 * 1.2 * (p.cd ?? 0.5) * A * 1e-4 * (v / 100) ** 2;
    fx[i] -= F * p.vx / v; fy[i] -= F * p.vy / v;
  }

  // Magnets: like poles (same sign) push apart.
  const mags = [];
  for (let i = 0; i < N; i++) if (nodes[i].magnet) mags.push(i);
  for (let a = 0; a < mags.length; a++) for (let b = a + 1; b < mags.length; b++) {
    const i = mags[a], j = mags[b], p = nodes[i], q = nodes[j];
    const dx = q.x - p.x, dy = q.y - p.y, r2 = dx * dx + dy * dy + MAG_SOFT * MAG_SOFT, r = Math.sqrt(r2);
    const F = MAG_K * p.magnet * q.magnet / r2;
    fx[i] -= F * dx / r; fy[i] -= F * dy / r;
    fx[j] += F * dx / r; fy[j] += F * dy / r;
  }

  // Contacts: penalty springs between colliders (nodes with r) and the
  // ground, rods, and each other. The other side feels the same push, so a
  // person on a bridge loads the bridge. A wheel's contact point moves with
  // its spin, so friction there turns it: that is rolling.
  const cols = [];
  for (let i = 0; i < N; i++) if (nodes[i].r > 0 && !(!dynamic && nodes[i].prop)) cols.push(i);
  const walking = (p) => p.fig && figs[p.fig] && figs[p.fig].walk && !figs[p.fig].ko;
  function contact(i, nx, ny, pen, other, mu) {
    const p = nodes[i], mi = p.em ?? massOf(p); // a solid's corner hits with its share of the body
    // softer for light parts (see KMASS): the lightest node in the touch sets it
    const touched = other?.seg ? [other.seg[0], other.seg[1]] : other?.node != null ? [other.node] : [];
    const Kc = Math.min(CONTACT_K, KMASS * Math.min(massOf(p), ...touched.map((j) => massOf(nodes[j]))));
    p.cmu = Math.max(p.cmu || 0, mu);
    let ox = 0, oy = 0;
    if (other?.seg) { const [a, b, t] = other.seg; ox = (1 - t) * (nodes[a].vx || 0) + t * (nodes[b].vx || 0); oy = (1 - t) * (nodes[a].vy || 0) + t * (nodes[b].vy || 0); }
    else if (other?.node != null) { const q = nodes[other.node]; ox = q.vx || 0; oy = q.vy || 0; if (q.wheel) { ox += q.wheel.w * q.r * ny; oy -= q.wheel.w * q.r * nx; } }
    const rvx = (p.vx || 0) - ox, rvy = (p.vy || 0) - oy, vn = rvx * nx + rvy * ny;
    const Fn = Math.max(0, Kc * pen - 1.2 * Math.sqrt(Kc * mi / scale) * vn);
    const tx = -ny, ty = nx;
    let vt = rvx * tx + rvy * ty, meff = mi;
    if (p.wheel) { vt -= p.wheel.w * p.r; meff = 1 / (1 / mi + p.r ** 2 / inertiaOf(p)); }
    const slip = (p.roll && !p.wheel) || (p.foot && (walking(p) || figs[p.fig]?.ko)); // knocked-out feet splay
    const Ft = slip || !dt ? 0 : -Math.sign(vt) * Math.min(mu * Fn, Math.abs(vt) * meff / (dt * scale) * 0.5);
    const Fx = Fn * nx + Ft * tx, Fy = Fn * ny + Ft * ty;
    fx[i] += Fx; fy[i] += Fy;
    if (p.wheel) tq[i] -= p.r * Ft;
    if (other?.seg) { const [a, b, t] = other.seg; fx[a] -= (1 - t) * Fx; fy[a] -= (1 - t) * Fy; fx[b] -= t * Fx; fy[b] -= t * Fy; }
    else if (other?.node != null) { fx[other.node] -= Fx; fy[other.node] -= Fy; if (nodes[other.node].wheel) tq[other.node] -= nodes[other.node].r * Ft; }
    p.contact = true;
    if (dynamic && p.fig && figs[p.fig] && -vn > (p.head ? KO_HEAD : KO_BODY) * Math.sqrt(figs[p.fig].size || 1)) figs[p.fig].ko = true; // bigger SAM, same fall in his heights
    return vn;
  }
  for (const i of cols) {
    const p = nodes[i];
    if (m.ground != null) { const pen = p.y + p.r - m.ground; if (pen > 0) contact(i, 0, -1, pen, null, muOf(nodeMat(p), m.groundMat || 'concrete')); }
    for (const link of m.links) {
      if (!LINK_TYPES[link.type].rigid || link.bone || link.ghost || link.path.length !== 2) continue; // ghost: beside the path, not in it
      const [a, b] = link.path;
      if (a === i || b === i) continue;
      const A = nodes[a], B = nodes[b];
      if (p.fig && (A.fig === p.fig || B.fig === p.fig)) continue;
      if (p.body && A.body === p.body) continue; // a solid doesn't hit itself
      if (A.on?.hub === i || B.on?.hub === i) continue; // a wheel's own crank rods
      const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / L2));
      const cx = A.x + t * dx, cy = A.y + t * dy, ex = p.x - cx, ey = p.y - cy, d = Math.hypot(ex, ey);
      const th = LINK_TYPES[link.type].half ?? THICK;
      if (d < p.r + th && d > 1e-6) contact(i, ex / d, ey / d, p.r + th - d, { seg: [a, b, t] }, muOf(nodeMat(p), link.mat || LINK_TYPES[link.type].mat));
    }
  }
  for (let a = 0; a < cols.length; a++) for (let b = a + 1; b < cols.length; b++) {
    const i = cols[a], j = cols[b], p = nodes[i], q = nodes[j];
    if (p.fig && p.fig === q.fig) continue;
    if (p.body && p.body === q.body) continue;
    if (p.on?.hub === j || q.on?.hub === i) continue;
    const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
    if (d >= p.r + q.r || d < 1e-6) continue;
    const vn = -contact(i, dx / d, dy / d, p.r + q.r - d, { node: j }, muOf(nodeMat(p), nodeMat(q)));
    if (dynamic && q.fig && figs[q.fig] && vn > (q.head ? KO_HEAD : KO_BODY) * Math.sqrt(figs[q.fig].size || 1)) figs[q.fig].ko = true; // the other side of the hit
  }

  // Walking: drive the whole body toward its speed while a foot is down.
  if (dynamic) {
    const down = {};
    for (const p of nodes) if (p.foot && p.contact) down[p.fig] = Math.max(down[p.fig] || 0, p.cmu);
    for (let i = 0; i < N; i++) {
      const p = nodes[i];
      if (walking(p) && down[p.fig]) { // shoes push off at most a share of what the surface grips: ice gives little
        const mi = massOf(p), cap = down[p.fig] * mi * G * 0.3;
        fx[i] += Math.max(-cap, Math.min(cap, (figs[p.fig].walk * Math.min(1, down[p.fig] / 0.4) - (p.vx || 0)) * mi * 8 / scale)); } // and shuffles slowly
    }
  }

  // Rim joints hand their force to the wheel: a push on the hub and a turn.
  for (let i = 0; i < N; i++) {
    const p = nodes[i]; if (!p.on) continue;
    const h = p.on.hub, rx = p.x - nodes[h].x, ry = p.y - nodes[h].y;
    fx[h] += fx[i]; fy[h] += fy[i]; tq[h] += rx * fy[i] - ry * fx[i];
    fx[i] = fy[i] = 0;
  }

  let vmax = 0;
  for (let i = 0; i < N; i++) {
    const p = nodes[i];
    p.rx = 0; p.ry = 0;
    if (p.wheel) spin(p, i);
    if (p.on) continue;
    if (p.pin) { p.rx = -fx[i]; p.ry = -fy[i]; p.vx = p.vy = 0; continue; }
    if (frozen(p)) { p.vx = p.vy = 0; continue; }
    if (p.roller) { p.ry = -fy[i]; fy[i] = 0; p.vy = 0; }
    if (p.rail) { p.rx = -fx[i]; fx[i] = 0; p.vx = 0; }
    if (p.track != null) { // slides along a line at p.track degrees (clockwise from +x)
      const ux = Math.cos(p.track * Math.PI / 180), uy = Math.sin(p.track * Math.PI / 180), fa = fx[i] * ux + fy[i] * uy, va = (p.vx || 0) * ux + (p.vy || 0) * uy;
      p.rx = -(fx[i] - fa * ux); p.ry = -(fy[i] - fa * uy); fx[i] = fa * ux; fy[i] = fa * uy; p.vx = va * ux; p.vy = va * uy;
    }
    const mi = massOf(p);
    p.vx = ((p.vx || 0) + fx[i] / mi * dt * scale) * damping;
    p.vy = ((p.vy || 0) + fy[i] / mi * dt * scale) * damping;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.roll && !p.wheel) p.ang = (p.ang || 0) + p.vx * dt / p.r;
    vmax = Math.max(vmax, Math.hypot(p.vx, p.vy));
  }
  function spin(p, i) {
    const w = p.wheel, I = inertiaOf(p);
    if (frozen(p)) { w.w = 0; return; }
    let T = tq[i];
    if (!dynamic && w.motor) { w.w = 0; w.torque = T; return; } // in edit, a motor holds: T is what it must resist
    if (dynamic && w.motor) { const target = w.motor * (w.rpm ?? 60) * Math.PI / 30, tmax = w.tmax ?? 300; T += Math.max(-tmax, Math.min(tmax, (target - w.w) * tmax)); }
    if (w.fric && dt) T -= Math.sign(w.w) * Math.min(w.fric, Math.abs(w.w) * I / (dt * scale));
    w.w = (w.w + T / I * dt * scale) * damping;
    w.ang += w.w * dt;
    w.torque = T;
  }
  m.time = (m.time || 0) + dt;
  return vmax;
}

// Step size for stability: the lightest thing on the stiffest spring.
export function stableDt(m, scale = 1) {
  // Smallest of sqrt(m / k) over every spring, using the masses it actually joins.
  let r = NODE_MASS / Math.max(CONTACT_K, GEAR_K * 2);
  for (const l of m.links) {
    const k = l.type === 'rope' && l.spans ? Math.max(...l.spans.map((s) => kFor(l, s.rest))) : keff(l);
    const mm = Math.min(...l.path.map((j) => m.nodes[j]?.on ? NODE_MASS : massOf(m.nodes[j] || {})));
    r = Math.min(r, mm / (k * 2));
  }
  for (const p of m.nodes) if (p.r > 0) r = Math.min(r, massOf(p) / (Math.min(CONTACT_K, KMASS * massOf(p)) * 2));
  return 0.4 * Math.sqrt(r / scale);
}
