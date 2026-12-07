// Fizix: the solver. One spring network, two modes:
//   edit   heavy damping, so it relaxes to the static answer (link forces and
//          support reactions) while you draw; props (anvils, boulders) wait
//   play   real time and real inertia, with contacts, friction, breaking
//          links and walking people
// Positions are cm, masses kg, forces N. In play, accelerations are scaled
// x100 so 9.81 m/s^2 is 981 cm/s^2. Good for seeing where load goes; not FEA.

import { LINK_TYPES } from './parts.js';

export const G = 9.81;
const NODE_MASS = 0.05;   // every joint weighs a little so it can move
const MAG_K = 900;        // magnet strength, N*cm^2 per unit pole squared
const MAG_SOFT = 4;       // cm, keeps the force finite when poles touch
const CONTACT_K = 2000;   // N per cm of overlap
const MU = 0.6;           // friction between anything and anything, for now
const THICK = 0.6;        // half-thickness of a rod for collisions, cm

export const massOf = (p) => NODE_MASS + (p.mass || 0);
const kOf = (l) => l.k ?? LINK_TYPES[l.type].k;
const keff = (l) => kOf(l) * 10 / Math.max(l.rest, 1); // k is per 10 cm of length

export function linkLength(m, link, pos = m.nodes) {
  let L = 0;
  for (let i = 1; i < link.path.length; i++) {
    const a = pos[link.path[i - 1]], b = pos[link.path[i]];
    L += Math.hypot((b.x ?? b[0]) - (a.x ?? a[0]), (b.y ?? b[1]) - (a.y ?? a[1]));
  }
  return L;
}

// Force (N) a link carries: + tension, - compression. Spring part only.
export function linkForce(m, link) {
  const stretch = linkLength(m, link) - link.rest;
  if (LINK_TYPES[link.type].tensionOnly && stretch < 0) return 0;
  return keff(link) * stretch;
}

// One step. Returns the largest node speed.
export function step(m, dt, { gravity = true, damping = 0.9, scale = 1, dynamic = false } = {}) {
  const nodes = m.nodes, N = nodes.length, figs = m.figs || {};
  const fx = new Float64Array(N), fy = new Float64Array(N);
  const frozen = (p) => p.held || (!dynamic && p.prop);

  for (let i = 0; i < N; i++) {
    const p = nodes[i];
    p.contact = false;
    if (gravity && p.mass) fy[i] += p.mass * G;
    if (p.force) { fx[i] += p.force[0]; fy[i] += p.force[1]; }
  }

  // Links. A rope pulls each node along both neighbouring segments, so a
  // pulley node gets the vector sum: that is the whole pulley model.
  const broken = [];
  for (let li = 0; li < m.links.length; li++) {
    const link = m.links[li];
    let F = linkForce(m, link);
    if (dynamic && !(LINK_TYPES[link.type].tensionOnly && F === 0)) {
      let Ldot = 0, mmin = Infinity;
      for (let s = 1; s < link.path.length; s++) {
        const a = nodes[link.path[s - 1]], b = nodes[link.path[s]];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
        Ldot += ((b.vx || 0) - (a.vx || 0)) * dx / d + ((b.vy || 0) - (a.vy || 0)) * dy / d;
        mmin = Math.min(mmin, massOf(a), massOf(b));
      }
      F += 0.6 * Math.sqrt(keff(link) * mmin / scale) * Ldot;
    }
    if (dynamic && link.breakAt && Math.abs(F) > link.breakAt) { broken.push(li); continue; }
    if (!F) continue;
    for (let s = 1; s < link.path.length; s++) {
      const ia = link.path[s - 1], ib = link.path[s], a = nodes[ia], b = nodes[ib];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
      fx[ia] += F * dx / d; fy[ia] += F * dy / d;
      fx[ib] -= F * dx / d; fy[ib] -= F * dy / d;
    }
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
  // person on a bridge loads the bridge.
  const cols = [];
  for (let i = 0; i < N; i++) if (nodes[i].r > 0 && !(!dynamic && nodes[i].prop)) cols.push(i);
  const walking = (p) => p.fig && figs[p.fig] && figs[p.fig].walk && !figs[p.fig].ko;
  function contact(i, nx, ny, pen, other) {
    const p = nodes[i], mi = massOf(p);
    let ox = 0, oy = 0;
    if (other?.seg) { const [a, b, t] = other.seg; ox = (1 - t) * (nodes[a].vx || 0) + t * (nodes[b].vx || 0); oy = (1 - t) * (nodes[a].vy || 0) + t * (nodes[b].vy || 0); }
    else if (other?.node != null) { ox = nodes[other.node].vx || 0; oy = nodes[other.node].vy || 0; }
    const rvx = (p.vx || 0) - ox, rvy = (p.vy || 0) - oy, vn = rvx * nx + rvy * ny;
    const Fn = Math.max(0, CONTACT_K * pen - 1.2 * Math.sqrt(CONTACT_K * mi / scale) * vn);
    const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
    const slip = p.roll || (p.foot && (walking(p) || figs[p.fig]?.ko)); // knocked-out feet splay
    const Ft = slip || !dt ? 0 : -Math.sign(vt) * Math.min(MU * Fn, Math.abs(vt) * mi / (dt * scale) * 0.5);
    const Fx = Fn * nx + Ft * tx, Fy = Fn * ny + Ft * ty;
    fx[i] += Fx; fy[i] += Fy;
    if (other?.seg) { const [a, b, t] = other.seg; fx[a] -= (1 - t) * Fx; fy[a] -= (1 - t) * Fy; fx[b] -= t * Fx; fy[b] -= t * Fy; }
    else if (other?.node != null) { fx[other.node] -= Fx; fy[other.node] -= Fy; }
    p.contact = true;
    return vn;
  }
  for (const i of cols) {
    const p = nodes[i];
    if (m.ground != null) { const pen = p.y + p.r - m.ground; if (pen > 0) contact(i, 0, -1, pen); }
    for (const link of m.links) {
      if (link.type !== 'rod' || link.bone || link.ghost || link.path.length !== 2) continue; // ghost: beside the path, not in it
      const [a, b] = link.path;
      if (a === i || b === i) continue;
      const A = nodes[a], B = nodes[b];
      if (p.fig && (A.fig === p.fig || B.fig === p.fig)) continue;
      const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / L2));
      const cx = A.x + t * dx, cy = A.y + t * dy, ex = p.x - cx, ey = p.y - cy, d = Math.hypot(ex, ey);
      if (d < p.r + THICK && d > 1e-6) contact(i, ex / d, ey / d, p.r + THICK - d, { seg: [a, b, t] });
    }
  }
  for (let a = 0; a < cols.length; a++) for (let b = a + 1; b < cols.length; b++) {
    const i = cols[a], j = cols[b], p = nodes[i], q = nodes[j];
    if (p.fig && p.fig === q.fig) continue;
    const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
    if (d >= p.r + q.r || d < 1e-6) continue;
    const vn = -contact(i, dx / d, dy / d, p.r + q.r - d, { node: j });
    // A hard hit on the head is lights out.
    if (dynamic && vn > 250) for (const h of [p, q]) if (h.head && figs[h.fig]) figs[h.fig].ko = true;
  }

  // Walking: drive the whole body toward its speed while a foot is down.
  if (dynamic) {
    const down = {};
    for (const p of nodes) if (p.foot && p.contact) down[p.fig] = true;
    for (let i = 0; i < N; i++) {
      const p = nodes[i];
      if (walking(p) && down[p.fig]) fx[i] += (figs[p.fig].walk - (p.vx || 0)) * massOf(p) * 8 / scale;
    }
  }

  let vmax = 0;
  for (let i = 0; i < N; i++) {
    const p = nodes[i];
    p.rx = 0; p.ry = 0;
    if (p.pin) { p.rx = -fx[i]; p.ry = -fy[i]; p.vx = p.vy = 0; continue; }
    if (frozen(p)) { p.vx = p.vy = 0; continue; }
    if (p.roller) { p.ry = -fy[i]; fy[i] = 0; p.vy = 0; }
    if (p.rail) { p.rx = -fx[i]; fx[i] = 0; p.vx = 0; }
    const mi = massOf(p);
    p.vx = ((p.vx || 0) + fx[i] / mi * dt * scale) * damping;
    p.vy = ((p.vy || 0) + fy[i] / mi * dt * scale) * damping;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.roll) p.ang = (p.ang || 0) + p.vx * dt / p.r;
    vmax = Math.max(vmax, Math.hypot(p.vx, p.vy));
  }
  m.time = (m.time || 0) + dt;
  return vmax;
}

// Step size for stability: the lightest node on the stiffest spring.
export function stableDt(m, scale = 1) {
  let kmax = CONTACT_K;
  for (const l of m.links) kmax = Math.max(kmax, keff(l) * 2);
  return 0.4 * Math.sqrt(NODE_MASS / (kmax * scale));
}
