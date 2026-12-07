// Moment of Truth: the solver. Damped relaxation of a spring network: every
// step adds up the forces on each node and nudges it, until nothing moves.
// What is left in each link is its internal force; what a support has to
// push back with is its reaction. Good enough to see where load goes; not FEA.

import { LINK_TYPES } from './parts.js';

export const G = 9.81;
const NODE_MASS = 0.05;   // every joint weighs a little so it can move
const MAG_K = 900;        // magnet strength, N*cm^2 per unit pole squared
const MAG_SOFT = 4;       // cm, keeps the force finite when poles touch

export function linkLength(m, link) {
  let L = 0;
  for (let i = 1; i < link.path.length; i++) {
    const a = m.nodes[link.path[i - 1]], b = m.nodes[link.path[i]];
    L += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return L;
}

// Force (N) currently carried by a link: + tension, - compression.
export function linkForce(m, link) {
  const t = LINK_TYPES[link.type];
  const k = link.k ?? t.k;
  const stretch = linkLength(m, link) - link.rest;
  if (t.tensionOnly && stretch < 0) return 0;
  return k * stretch / Math.max(link.rest, 1) * 10; // k is per 10 cm of length
}

// One relaxation step. Returns the largest node speed, for "settled" checks.
export function step(m, dt, { gravity = true, damping = 0.9 } = {}) {
  const N = m.nodes.length;
  const fx = new Float64Array(N), fy = new Float64Array(N);

  for (let i = 0; i < N; i++) {
    const p = m.nodes[i];
    if (gravity && p.mass) fy[i] += p.mass * G;
    if (p.force) { fx[i] += p.force[0]; fy[i] += p.force[1]; }
  }

  for (const link of m.links) {
    const F = linkForce(m, link);
    if (!F) continue;
    // A rope pulls each node along both of its neighbouring segments, so a
    // pulley node gets the vector sum: that is the whole pulley model.
    for (let s = 1; s < link.path.length; s++) {
      const ia = link.path[s - 1], ib = link.path[s];
      const a = m.nodes[ia], b = m.nodes[ib];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
      const ux = dx / d, uy = dy / d;
      fx[ia] += F * ux; fy[ia] += F * uy;
      fx[ib] -= F * ux; fy[ib] -= F * uy;
    }
  }

  const mags = [];
  for (let i = 0; i < N; i++) if (m.nodes[i].magnet) mags.push(i);
  for (let a = 0; a < mags.length; a++) for (let b = a + 1; b < mags.length; b++) {
    const i = mags[a], j = mags[b], p = m.nodes[i], q = m.nodes[j];
    const dx = q.x - p.x, dy = q.y - p.y, r2 = dx * dx + dy * dy + MAG_SOFT * MAG_SOFT, r = Math.sqrt(r2);
    // Like poles (same sign) push apart: force on q along +d.
    const F = MAG_K * p.magnet * q.magnet / r2;
    fx[i] -= F * dx / r; fy[i] -= F * dy / r;
    fx[j] += F * dx / r; fy[j] += F * dy / r;
  }

  let vmax = 0;
  for (let i = 0; i < N; i++) {
    const p = m.nodes[i];
    // Reaction: whatever a support soaks up is the opposite of the net force.
    p.rx = 0; p.ry = 0;
    if (p.pin) { p.rx = -fx[i]; p.ry = -fy[i]; p.vx = p.vy = 0; continue; }
    if (p.roller) { p.ry = -fy[i]; fy[i] = 0; p.vy = 0; }
    if (p.slider) { p.rx = -fx[i]; fx[i] = 0; p.vx = 0; }
    const mass = NODE_MASS + (p.mass || 0);
    p.vx = ((p.vx || 0) + fx[i] / mass * dt) * damping;
    p.vy = ((p.vy || 0) + fy[i] / mass * dt) * damping;
    p.x += p.vx * dt; p.y += p.vy * dt;
    vmax = Math.max(vmax, Math.hypot(p.vx, p.vy));
  }
  m.net = { fx, fy };
  return vmax;
}

// Mass-scaled steps keep stiff rods stable: the step is sized to the
// lightest node attached to the stiffest link.
export function stableDt(m) {
  let kmax = 1;
  for (const link of m.links) {
    const k = (link.k ?? LINK_TYPES[link.type].k) * 10 / Math.max(link.rest, 1);
    kmax = Math.max(kmax, k * 2);
  }
  return 0.5 * Math.sqrt(NODE_MASS / kmax);
}

// Fresh rest lengths from the drawing: what you draw is unloaded.
export function setRest(m, link) { link.rest = linkLength(m, link); }
