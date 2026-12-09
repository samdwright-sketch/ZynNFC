// Fizix: smooth fixed curves (tracks, ramps, bowls). A curve runs from end A
// to end B and its shape comes from a formula; solids (anything with r) touch
// it like the ground, from either side, with the curve's material.
//   c = { kind, A: [x, y], B: [x, y], k, e, expr, mat, half, layer }
// Screen y points down, so "sag" k > 0 dips downward.

const N = 240; // samples: smooth enough that a ball can't feel the corners

export const CURVES = {
  line: { label: 'Straight ramp', note: 'A to B' },
  parabola: { label: 'Parabola', note: 'sag k cm at the middle', k: 10 },
  arc: { label: 'Circular arc', note: 'bulge k cm at the middle', k: 8 },
  cycloid: { label: 'Brachistochrone (cycloid)', note: 'the fastest slide from A down to B; drops straight down from A' },
  catenary: { label: 'Catenary (hanging chain)', note: 'k cm: tightness (bigger is flatter); negative k makes an arch', k: 15 },
  hyperbola: { label: 'Hyperbola', note: 'depth k cm, vertex radius e cm', k: 10, e: 3 },
  sine: { label: 'Sine wave', note: 'height k cm, e half-waves', k: 3, e: 4 },
  formula: { label: 'Formula y = f(x)', note: 'x and y in cm from A, y up; Math names work (sin, cosh, sqrt, PI)', expr: '-0.02 * x * x' },
};

const lerp = (a, b, t) => a + (b - a) * t;
function bisect(f, lo, hi, n = 80) { for (let i = 0; i < n; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; }

const fnCache = new Map();
export function formulaFn(expr) {
  if (!fnCache.has(expr)) {
    let f = null;
    try { const g = new Function('x', `with (Math) { return (${expr}); }`); g(1); f = g; } catch { f = null; }
    fnCache.set(expr, f);
  }
  return fnCache.get(expr);
}

function build(c) {
  const [ax, ay] = c.A, [bx, by] = c.B, dx = bx - ax, dy = by - ay, k = c.k ?? CURVES[c.kind]?.k ?? 0, e = c.e ?? CURVES[c.kind]?.e ?? 1;
  const pts = [];
  const push = (x, y) => { if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]); };
  switch (c.kind) {
    case 'parabola': for (let s = 0; s <= N; s++) { const t = s / N; push(lerp(ax, bx, t), lerp(ay, by, t) + 4 * k * t * (1 - t)); } break;
    case 'arc': {
      const L = Math.hypot(dx, dy) || 1e-6, h = Math.abs(k) < 1e-6 ? 1e-6 : k, R = (L * L / 4 + h * h) / (2 * Math.abs(h));
      const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -dy / L, ny = dx / L, sg = Math.sign(h); // normal to the chord, bulge side
      const cx = mx - nx * sg * (R - Math.abs(h)), cy = my - ny * sg * (R - Math.abs(h));
      let a0 = Math.atan2(ay - cy, ax - cx), a1 = Math.atan2(by - cy, bx - cx), am = Math.atan2(my + ny * sg * Math.abs(h) - cy, mx + nx * sg * Math.abs(h) - cx);
      // go the way round that passes the bulge
      const within = (a, lo, hi) => { const w = (x) => ((x - lo) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); return w(a) <= w(hi); };
      if (!within(am, a0, a1)) { if (a1 > a0) a1 -= 2 * Math.PI; } else if (a1 < a0) a1 += 2 * Math.PI;
      for (let s = 0; s <= N; s++) { const a = lerp(a0, a1, s / N); push(cx + R * Math.cos(a), cy + R * Math.sin(a)); }
      break;
    }
    case 'cycloid': { // x = R(θ - sin θ), y = R(1 - cos θ) from A, through B
      if (dy <= 0.01 || Math.abs(dx) < 0.01) { push(ax, ay); push(bx, by); break; }
      const ratio = Math.abs(dx) / dy, th = bisect((t) => (t - Math.sin(t)) / (1 - Math.cos(t)) - ratio, 1e-4, 2 * Math.PI - 1e-4);
      const R = dy / (1 - Math.cos(th)), sx = Math.sign(dx);
      for (let s = 0; s <= N; s++) { const t = th * s / N; push(ax + sx * R * (t - Math.sin(t)), ay + R * (1 - Math.cos(t))); }
      break;
    }
    case 'catenary': { // y = c ∓ a cosh((x - x0)/a): hangs for k > 0, arches for k < 0
      const a = Math.max(Math.abs(k), 0.5), sg = k >= 0 ? -1 : 1;
      if (Math.abs(dx) < 0.01) { push(ax, ay); push(bx, by); break; }
      const g = (x0) => sg * a * (Math.cosh((bx - x0) / a) - Math.cosh((ax - x0) / a)) - dy;
      const span = Math.abs(dx) + 50 * a, x0 = bisect((x) => (dx > 0 ? -sg : sg) * g(x), Math.min(ax, bx) - span, Math.max(ax, bx) + span);
      const cc = ay - sg * a * Math.cosh((ax - x0) / a);
      for (let s = 0; s <= N; s++) { const x = lerp(ax, bx, s / N); push(x, cc + sg * a * Math.cosh((x - x0) / a)); }
      break;
    }
    case 'hyperbola': { // a bowl: straight-ish arms, rounded vertex of radius about e
      const w = Math.abs(dx) / 2 || 1e-6, ee = Math.max(e, 0.05), top = Math.sqrt(ee * ee + w * w) - ee;
      for (let s = 0; s <= N; s++) { const t = s / N, u = (t - 0.5) * 2 * w; push(lerp(ax, bx, t), lerp(ay, by, t) + k * (1 - (Math.sqrt(ee * ee + u * u) - ee) / top)); }
      break;
    }
    case 'sine': for (let s = 0; s <= N; s++) { const t = s / N; push(lerp(ax, bx, t), lerp(ay, by, t) - k * Math.sin(Math.PI * e * t)); } break;
    case 'formula': {
      const f = formulaFn(c.expr ?? CURVES.formula.expr);
      if (!f) { push(ax, ay); push(bx, by); break; }
      for (let s = 0; s <= N; s++) { const x = lerp(0, dx, s / N); let y; try { y = +f(x); } catch { y = NaN; } push(ax + x, ay - y); }
      break;
    }
    default: push(ax, ay); push(bx, by);
  }
  if (pts.length < 2) { pts.length = 0; pts.push([ax, ay], [bx, by]); }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { pts, box: [x0, y0, x1, y1] };
}

const cache = new WeakMap();
export function curveGeom(c) {
  const key = JSON.stringify([c.kind, c.A, c.B, c.k, c.e, c.expr]);
  const hit = cache.get(c);
  if (hit && hit.key === key) return hit.g;
  const g = build(c); cache.set(c, { key, g }); return g;
}

// Nearest point on the curve to (x, y): distance and the unit normal from the curve to the point.
export function curveNearest(c, x, y, reach = Infinity) {
  const { pts, box } = curveGeom(c);
  if (x < box[0] - reach || x > box[2] + reach || y < box[1] - reach || y > box[3] + reach) return null;
  let best = Infinity, bx = 0, by = 0, bt = 0, bk = 0;
  for (let s = 1; s < pts.length; s++) {
    const [x0, y0] = pts[s - 1], [x1, y1] = pts[s], dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L2)), cx = x0 + t * dx, cy = y0 + t * dy, d2 = (x - cx) ** 2 + (y - cy) ** 2;
    if (d2 < best) { best = d2; bx = cx; by = cy; bt = t; bk = s; }
  }
  const d = Math.sqrt(best);
  let nx, ny;
  if (d > 1e-6) { nx = (x - bx) / d; ny = (y - by) / d; }
  else { const [x0, y0] = pts[bk - 1], [x1, y1] = pts[bk], L = Math.hypot(x1 - x0, y1 - y0) || 1; nx = -(y1 - y0) / L; ny = (x1 - x0) / L; if (ny > 0) { nx = -nx; ny = -ny; } }
  return { d, nx, ny, x: bx, y: by, s: bk - 1 + bt };
}

// A point a little way along the curve (u from 0 to 1), with the normal that points up.
export function curveAt(c, u) {
  const { pts } = curveGeom(c), f = Math.max(0, Math.min(pts.length - 1.001, u * (pts.length - 1))), s = Math.floor(f), t = f - s;
  const [x0, y0] = pts[s], [x1, y1] = pts[s + 1], L = Math.hypot(x1 - x0, y1 - y0) || 1;
  let nx = -(y1 - y0) / L, ny = (x1 - x0) / L; if (ny > 0) { nx = -nx; ny = -ny; }
  return { x: lerp(x0, x1, t), y: lerp(y0, y1, t), nx, ny };
}
