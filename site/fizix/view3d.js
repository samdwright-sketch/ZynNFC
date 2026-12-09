// Views: which way you're looking at the sheet, and so which way gravity points.
// front: the usual side view, gravity down the page. back: the same, from behind (mirrored).
// top: looking down on a table, gravity into the screen. bottom: looking up through it (mirrored).
// Switching animates a camera swing through a lattice of 10 cm cubes that flattens back into the grid.
export const VIEWS = {
  front:  { label: 'Front', tip: 'Side on. Gravity pulls down the page.', flat: false, mirror: false, q: [1, 0, 0, 0] },
  back:   { label: 'Back', tip: 'Side on, from behind. Mirrored.', flat: false, mirror: true, q: axisQ([0, 1, 0], Math.PI) },
  top:    { label: 'Top', tip: 'Looking down on a table. Gravity points into the screen.', flat: true, mirror: false, q: axisQ([1, 0, 0], Math.PI / 2) },
  bottom: { label: 'Bottom', tip: 'Looking up through the table. Mirrored.', flat: true, mirror: true, q: mul(axisQ([0, 1, 0], Math.PI), axisQ([1, 0, 0], Math.PI / 2)) },
};

function axisQ([x, y, z], a) { const s = Math.sin(a / 2), n = Math.hypot(x, y, z); return [Math.cos(a / 2), x / n * s, y / n * s, z / n * s]; }
function mul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map((v) => -v); d = -d; }
  if (d > 0.9995) { const r = a.map((v, i) => v + (b[i] - v) * t), n = Math.hypot(...r); return r.map((v) => v / n); }
  const th = Math.acos(d), s = Math.sin(th);
  return a.map((v, i) => (Math.sin((1 - t) * th) * v + Math.sin(t * th) * b[i]) / s);
}
// Rotate a world vector into camera space (x right, y down the screen, z into the screen).
export function rot(q, [x, y, z]) {
  const [w, a, b, c] = q, ix = w * x + b * z - c * y, iy = w * y + c * x - a * z, iz = w * z + a * y - b * x, iw = -a * x - b * y - c * z;
  return [ix * w + iw * -a + iy * -c - iz * -b, iy * w + iw * -b + iz * -a - ix * -c, iz * w + iw * -c + ix * -b - iy * -a];
}
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

// The camera partway from one view to another, with a little loop on the way for show.
export function camAt(from, to, t) {
  const e = ease(t), base = slerp(VIEWS[from].q, VIEWS[to].q, e), loop = Math.sin(Math.PI * e);
  return mul(axisQ([1, 1, 0.4], 0.55 * loop), base);
}

// Draw the cube lattice for camera q. cell: screen pixels per 10 cm; (ox, oy): screen position of a grid
// corner so the lattice lands on the 2D grid lines when flat. depth: 0 (flat, orthographic) to 1.
export function drawLattice(ctx, w, h, q, cell, ox, oy, depth) {
  const n = Math.max(2, Math.min(6, Math.ceil(Math.max(w, h) / cell / 2) + 1)), cx = w / 2, cy = h / 2, D = Math.max(w, h) * 1.4;
  const cx0 = ox + Math.round((cx - ox) / cell) * cell, cy0 = oy + Math.round((cy - oy) / cell) * cell; // a lattice point near the middle
  const P = (i, j, k) => {
    const v = rot(q, [i * cell + cx0 - cx, j * cell + cy0 - cy, k * cell]), f = 1 / (1 + depth * v[2] / D);
    return [cx + v[0] * f, cy + v[1] * f, v[2]];
  };
  ctx.lineWidth = 1;
  const seg = (a, b) => { const z = (a[2] + b[2]) / 2, al = Math.max(0.05, Math.min(0.45, 0.28 - z / (D * 1.2))) * (0.35 + 0.65 * depth); ctx.strokeStyle = `rgba(160,200,240,${al.toFixed(3)})`; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  const K = depth > 0.02 ? 2 : 0; // a slab of cubes, front to back; flat, just the sheet
  for (let k = -K; k <= K; k++) for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const a = P(i, j, k);
    if (i < n) seg(a, P(i + 1, j, k));
    if (j < n) seg(a, P(i, j + 1, k));
    if (k < K) seg(a, P(i, j, k + 1));
  }
}

// The gyroscope: three rings and the gravity arrow, as the camera sees them. Returns its hit circle.
export function drawGyro(ctx, x, y, r, q, gravityOn, label) {
  ctx.save();
  ctx.fillStyle = 'rgba(11,35,64,.85)'; ctx.strokeStyle = '#2d5680'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.fill(); ctx.stroke();
  const ring = (axis, col) => { // a unit circle in the plane normal to axis
    const u = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const a = norm(cross(axis, u)), b = cross(axis, a);
    ctx.strokeStyle = col; ctx.beginPath();
    for (let s = 0; s <= 48; s++) { const t = s / 48 * Math.PI * 2, v = rot(q, [a[0] * Math.cos(t) + b[0] * Math.sin(t), a[1] * Math.cos(t) + b[1] * Math.sin(t), a[2] * Math.cos(t) + b[2] * Math.sin(t)]); s ? ctx.lineTo(x + v[0] * r, y + v[1] * r) : ctx.moveTo(x + v[0] * r, y + v[1] * r); }
    ctx.stroke();
  };
  ring([1, 0, 0], 'rgba(125,156,192,.7)'); ring([0, 1, 0], 'rgba(125,156,192,.7)'); ring([0, 0, 1], 'rgba(125,156,192,.45)');
  const g = rot(q, [0, 1, 0]), col = gravityOn ? '#ffd166' : 'rgba(255,209,102,.35)', L = Math.hypot(g[0], g[1]);
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2;
  if (L > 0.25) { // the arrow, shortened as it tips toward or away from you
    const ex = x + g[0] * r * 0.85, ey = y + g[1] * r * 0.85, ux = g[0] / L, uy = g[1] / L;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * 6 - uy * 4, ey - uy * 6 + ux * 4); ctx.lineTo(ex - ux * 6 + uy * 4, ey - uy * 6 - ux * 4); ctx.fill();
  }
  if (L < 0.6) { // nearly end-on: into the screen ⊗, out of it ⊙
    const s = 6; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.stroke();
    if (g[2] > 0) { ctx.beginPath(); ctx.moveTo(x - s * 0.7, y - s * 0.7); ctx.lineTo(x + s * 0.7, y + s * 0.7); ctx.moveTo(x + s * 0.7, y - s * 0.7); ctx.lineTo(x - s * 0.7, y + s * 0.7); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill(); }
  }
  ctx.fillStyle = '#7d9cc0'; ctx.font = '9px Silkscreen, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(label, x, y + r + 9);
  ctx.restore();
  return { x, y, r: r + 6 };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
