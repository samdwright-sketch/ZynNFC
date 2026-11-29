/* The map: an original, hand-drawn-looking chart of Zamonia "as Bluebear
   remembers it". It is a fan's sketch in the playful spirit of Walter Moers'
   own drawings, not a copy of the map in his book (go and look at that one,
   it is better). Built as SVG at runtime: seeded wobble so every line looks
   inked by hand, watercolour washes from turbulence filters, and a doodle
   per place. Places past the reader's life are hidden under fog. */
window.BBMap = (function () {
  const W = 1000, H = 1300;

  // Seeded random so the map is the same on every load.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const jit = (a) => (rnd() - 0.5) * 2 * a;
  const f = (n) => Math.round(n * 10) / 10;

  // Smooth closed path through points (Catmull-Rom -> cubic Bezier).
  function smooth(pts, closed = true) {
    const n = pts.length; let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
    const P = (i) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
    }
    return closed ? d + 'Z' : d;
  }
  // Wobbly blob around a centre.
  function blob(cx, cy, rx, ry, wob = 0.18, n = 14) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, k = 1 + jit(wob);
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return smooth(pts);
  }
  // Subdivide a coarse outline and jiggle it, for coastlines.
  function coast(pts, depth = 2, amt = 26) {
    let p = pts;
    for (let d = 0; d < depth; d++) {
      const q = [];
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length];
        q.push(a, [(a[0] + b[0]) / 2 + jit(amt), (a[1] + b[1]) / 2 + jit(amt)]);
      }
      p = q; amt *= 0.5;
    }
    return smooth(p);
  }
  // Hand-drawn stroke: a slightly wobbly line between points.
  const line = (pts) => smooth(pts.map(([x, y]) => [x + jit(1.5), y + jit(1.5)]), false);

  const INK = '#2b2233';

  // ---------- Doodles (each centred on 0,0) ----------
  const D = {
    malmstrom() {
      const pts = []; for (let t = 0; t < 26; t += 0.35) { const r = 6 + t * 3.4; pts.push([Math.cos(t) * r * 1.35, Math.sin(t) * r * 0.8]); }
      return `<ellipse rx="96" ry="58" fill="#3f6f8f" opacity=".35" filter="url(#wash)"/>
        <path d="${smooth(pts, false)}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="${smooth(pts.map(([x, y]) => [x * .8 + 4, y * .8 + 2]), false)}" fill="none" stroke="#fff" stroke-width="1.4" opacity=".7"/>
        <g transform="translate(58,-24) rotate(-25)">${D.walnut()}</g>`;
    },
    walnut() {
      return `<path d="M-14,0 C-14,10 14,10 14,0 Z" fill="#a9763f" stroke="${INK}" stroke-width="1.6"/>
        <path d="M-9,4 Q0,8 9,4" fill="none" stroke="${INK}" stroke-width=".8"/>
        <circle cy="-5" r="5.5" fill="#4c7fd1" stroke="${INK}" stroke-width="1.4"/>
        <circle cx="-4" cy="-10" r="2" fill="#4c7fd1" stroke="${INK}" stroke-width="1"/><circle cx="4" cy="-10" r="2" fill="#4c7fd1" stroke="${INK}" stroke-width="1"/>
        <circle cx="-1.6" cy="-5.5" r=".9" fill="${INK}"/><circle cx="1.8" cy="-5.5" r=".9" fill="${INK}"/>`;
    },
    miniship() {
      return `<path d="${line([[-22, 0], [-16, 10], [16, 10], [24, -1]])}Z" fill="#7a4b2a" stroke="${INK}" stroke-width="1.8"/>
        <path d="M0,10 L0,-30" stroke="${INK}" stroke-width="1.8"/>
        <path d="M2,-28 Q18,-18 2,-6 Z" fill="#fff8e6" stroke="${INK}" stroke-width="1.4"/>
        <path d="M0,-30 L-12,-34 L0,-38" fill="#1d1b22"/>
        <circle cx="-3" cy="-36" r="1.6" fill="#fff"/>
        ${[-13, -6, 8].map((x) => `<g transform="translate(${x},2)"><circle r="2.6" fill="#f1c9a0" stroke="${INK}" stroke-width=".9"/><path d="M-3,-1.5 L3,-1.5 L0,-5Z" fill="#c2304f"/></g>`).join('')}
        ${wavelets(-34, 16, 70)}`;
    },
    island(rx, ry, fill) {
      return `<path d="${blob(0, 0, rx + 10, ry + 8, .2)}" fill="#e7d6a6" stroke="${INK}" stroke-width="2.2"/>
        <path d="${blob(0, -2, rx, ry, .25)}" fill="${fill}" filter="url(#wash)" opacity=".9"/>`;
    },
    hobgoblin() {
      let trees = '';
      for (let i = 0; i < 9; i++) { const x = -50 + i * 12 + jit(4), y = -6 + jit(10), h = 26 + jit(8);
        trees += `<path d="M${f(x)},${f(y + 8)} L${f(x - 9)},${f(y + 8)} L${f(x)},${f(y - h)} L${f(x + 9)},${f(y + 8)}Z" fill="#2f3a3a" stroke="${INK}" stroke-width="1.2"/>`; }
      const ghost = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})"><path d="M-8,10 C-10,-2 -8,-14 0,-14 C8,-14 10,-2 8,10 L5,6 L2,11 L-1,6 L-4,11Z" fill="#eef7ff" stroke="${INK}" stroke-width="1.3" opacity=".92"/><circle cx="-3" cy="-6" r="1.5" fill="${INK}"/><circle cx="3" cy="-6" r="1.5" fill="${INK}"/><path d="M-3,0 Q0,3 3,0" fill="none" stroke="${INK}" stroke-width="1"/></g>`;
      return D.island(70, 40, '#7d8f74') + trees + ghost(-48, -30, 1.1) + ghost(46, -24, .9) + ghost(0, -44, .8) +
        `<g transform="translate(14,14)"><circle r="6" fill="#4c7fd1" stroke="${INK}" stroke-width="1.3"/><path d="M-2,1 Q-2,8 -3,12 M2,1 Q3,8 3,12" stroke="#7fc4ff" stroke-width="1.6" fill="none"/></g>`;
    },
    moloch() {
      return `<g filter="url(#ink)">
        <path d="${line([[-90, 0], [-74, 34], [80, 34], [104, -6]])}Z" fill="#26222b" stroke="${INK}" stroke-width="2.4"/>
        <rect x="-60" y="-28" width="110" height="30" fill="#3a3540" stroke="${INK}" stroke-width="2"/>
        ${[-48, -22, 4, 30].map((x) => `<rect x="${x}" y="-62" width="14" height="36" fill="#4a3a32" stroke="${INK}" stroke-width="1.8"/>`).join('')}
        ${[-41, -15, 11, 37].map((x, i) => `<path d="M${x},-64 C${x - 12},-84 ${x + 18},-92 ${x + 4},-112 C${x - 8},-128 ${x + 30},-130 ${x + 22},-150" fill="none" stroke="#5a5560" stroke-width="${7 - i}" stroke-linecap="round" opacity=".55"/>`).join('')}
        ${[-66, -48, -30, -12, 6, 24, 42, 60].map((x) => `<circle cx="${x}" cy="16" r="3.4" fill="#f6c453"/>`).join('')}
        </g>${wavelets(-110, 40, 230)}`;
    },
    rex() {
      return `<path d="M-80,0 C-60,-38 40,-44 74,-10 C88,4 96,-8 108,-26 C108,-6 100,12 86,18 C60,34 -50,36 -80,0Z" fill="#1f2630" stroke="${INK}" stroke-width="2.2"/>
        <path d="M-74,4 C-40,22 30,24 70,10" fill="none" stroke="#5b6b7a" stroke-width="2"/>
        <circle cx="-52" cy="-8" r="7" fill="#fff8e6" stroke="${INK}" stroke-width="1.6"/><circle cx="-50" cy="-8" r="3.2" fill="#c2304f"/>
        <path d="M-80,2 L-62,6 L-74,12" fill="none" stroke="#fff" stroke-width="1.4"/>
        ${[[-10, -36, -14], [14, -38, 8], [36, -30, 26]].map(([x, y, a]) => `<g transform="translate(${x},${y}) rotate(${a})"><path d="M0,10 L0,-22" stroke="#8a6b44" stroke-width="2.2"/><path d="M-4,-18 L0,-28 L4,-18Z" fill="#9aa3ad" stroke="${INK}" stroke-width="1"/></g>`).join('')}
        <path d="M-58,-30 q2,-18 -4,-30 M-54,-30 q8,-14 6,-28" fill="none" stroke="#8fd0ff" stroke-width="2.4" stroke-linecap="round"/>
        ${wavelets(-100, 28, 210)}`;
    },
    gourmet() {
      const fruit = (x, y, c, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${INK}" stroke-width="1.3"/><circle cx="${x - r / 3}" cy="${y - r / 3}" r="${r / 3.5}" fill="#fff" opacity=".6"/>`;
      return D.island(80, 56, '#9fcf6d') +
        `<path d="${blob(-26, 14, 24, 11, .2)}" fill="#6b3b23" opacity=".85" stroke="${INK}" stroke-width="1.2"/>
        <g transform="translate(26,-6)"><path d="M-6,28 C-8,10 -6,0 0,-2 C6,0 8,10 6,28Z" fill="#fff3d9" stroke="${INK}" stroke-width="1.6"/>
          <path d="M-34,0 C-30,-34 30,-34 34,0 Z" fill="#d9483b" stroke="${INK}" stroke-width="2"/>
          ${[[-18, -10, 5], [2, -18, 6], [18, -8, 4], [-4, -6, 3]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff8e6"/>`).join('')}</g>
        ${fruit(-48, -18, '#f6a63a', 8)}${fruit(-34, -30, '#c2304f', 6)}${fruit(60, 22, '#8e5bd1', 7)}
        <g transform="translate(-58,24) rotate(-20)"><path d="M0,0 C6,-6 16,-6 20,0 C16,6 6,6 0,0Z" fill="#e2503a" stroke="${INK}" stroke-width="1.2"/><path d="M20,0 l8,-5 M20,0 l8,5" stroke="${INK}" stroke-width="1.2"/></g>
        <g opacity=".85"><path d="M-70,-40 C-90,-60 -60,-74 -54,-52" fill="none" stroke="#3f8f3a" stroke-width="3"/><path d="M-56,-54 l-6,-10 l10,4 l-2,-12 l8,10Z" fill="#3f8f3a" stroke="${INK}" stroke-width="1"/></g>`;
    },
    mountains(n, w, h, fill, snow = true) {
      let s = '';
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + .5) * (w / n) + jit(8), hh = h * (0.7 + rnd() * 0.5), b = w / n * 0.9;
        s += `<path d="M${f(x - b)},20 L${f(x - b * .2 + jit(4))},${f(20 - hh * .7)} L${f(x)},${f(20 - hh)} L${f(x + b * .3)},${f(20 - hh * .6)} L${f(x + b)},20Z" fill="${fill}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`;
        s += `<path d="M${f(x)},${f(20 - hh)} L${f(x + b * .2)},${f(20 - hh * .35)} L${f(x + b * .55)},18" fill="none" stroke="${INK}" stroke-width=".9" opacity=".6"/>`;
        if (snow) s += `<path d="M${f(x - b * .25)},${f(20 - hh * .72)} L${f(x)},${f(20 - hh)} L${f(x + b * .22)},${f(20 - hh * .7)} L${f(x + 3)},${f(20 - hh * .78)}Z" fill="#fff"/>`;
      }
      return s;
    },
    academy() {
      return D.mountains(5, 210, 110, '#8e86a6') +
        `<g transform="translate(6,-58)"><rect x="-10" y="-36" width="20" height="54" fill="#5a4f73" stroke="${INK}" stroke-width="1.8"/>
          <path d="M-14,-36 L0,-62 L14,-36Z" fill="#3a2f55" stroke="${INK}" stroke-width="1.8"/>
          <rect x="-4" y="-24" width="8" height="10" fill="#f6d36a" stroke="${INK}" stroke-width="1"/></g>
        <path d="M58,-110 a18,18 0 1 0 14,30 a14,14 0 1 1 -14,-30Z" fill="#fff3b0" stroke="${INK}" stroke-width="1.4"/>
        ${[[-70, -110], [-40, -130], [30, -140], [90, -70]].map(([x, y]) => `<path d="M${x},${y - 5} L${x + 1.5},${y - 1.5} L${x + 5},${y} L${x + 1.5},${y + 1.5} L${x},${y + 5} L${x - 1.5},${y + 1.5} L${x - 5},${y} L${x - 1.5},${y - 1.5}Z" fill="#fff3b0"/>`).join('')}
        <g transform="translate(-48,-58)"><circle r="9" fill="#d9a65a" stroke="${INK}" stroke-width="1.4"/>${[-4, 0, 4].map((x) => `<circle cx="${x}" cy="-9" r="3" fill="#f2c4d9" stroke="${INK}" stroke-width=".8"/>`).join('')}<circle cx="-3" cy="0" r="2.2" fill="#fff"/><circle cx="3" cy="0" r="2.2" fill="#fff"/><circle cx="-3" cy="0" r="1" fill="${INK}"/><circle cx="3" cy="0" r="1" fill="${INK}"/></g>`;
    },
    tree(x, y, s) {
      return `<g transform="translate(${f(x)},${f(y)}) scale(${f(s)})"><path d="M-2,18 L-2,4 L2,4 L2,18Z" fill="#6b4a2c"/><path d="${blob(0, -6, 15, 14, .3, 9)}" fill="#4f8a3e" stroke="${INK}" stroke-width="1.4"/><path d="${blob(-4, -10, 6, 5, .3, 7)}" fill="#7fbf5a"/></g>`;
    },
    forest() {
      let s = `<path d="${blob(0, 0, 130, 96, .22)}" fill="#6fa858" opacity=".55" filter="url(#wash)"/>`;
      const ts = []; for (let i = 0; i < 34; i++) ts.push([jit(118), jit(82), .8 + rnd() * .6]);
      ts.sort((a, b) => a[1] - b[1]).forEach(([x, y, k]) => { if (Math.hypot(x - 30, (y + 6) * 1.4) > 34) s += D.tree(x, y, k); });
      // a web and its owner, lurking
      let web = '';
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; web += `<path d="M30,-6 L${f(30 + Math.cos(a) * 30)},${f(-6 + Math.sin(a) * 24)}" stroke="#fff" stroke-width=".9"/>`; }
      for (let r = 8; r <= 28; r += 7) web += `<ellipse cx="30" cy="-6" rx="${r}" ry="${r * .8}" fill="none" stroke="#fff" stroke-width=".8"/>`;
      return s + `<g opacity=".95">${web}</g><g transform="translate(30,-8)"><ellipse rx="7" ry="6" fill="#1d1b22"/>${[-1, 1].map((m) => [0, 1, 2, 3].map((i) => `<path d="M${m * 5},${i * 2 - 3} q${m * 9},${-6 + i * 3} ${m * 13},${2 + i * 4}" fill="none" stroke="#1d1b22" stroke-width="1.6"/>`).join('')).join('')}<circle cx="-2" cy="-1" r="1.2" fill="#c2304f"/><circle cx="2" cy="-1" r="1.2" fill="#c2304f"/></g>
        <g transform="translate(-60,34)"><path d="M-14,12 L-14,-2 L0,-14 L14,-2 L14,12Z" fill="#f2d7a6" stroke="${INK}" stroke-width="1.4" stroke-dasharray="3 3"/><path d="M-18,-1 L0,-17 L18,-1" fill="none" stroke="#c2304f" stroke-width="2" stroke-dasharray="3 3"/></g>`;
    },
    hiatus() {
      let s = '';
      for (let i = 0; i < 6; i++) s += `<ellipse rx="${40 - i * 6}" ry="${26 - i * 4}" transform="rotate(${i * 18})" fill="none" stroke="${['#8e5bd1', '#4c7fd1', '#2bb3a3', '#f6c453', '#e2503a', '#d94fa0'][i]}" stroke-width="2.4" opacity=".85"/>`;
      return `<ellipse rx="44" ry="30" fill="#1d1b22" opacity=".85"/>${s}<circle r="4" fill="#fff"/>
        ${[[-50, -30], [48, -24], [-40, 34], [52, 30]].map(([x, y]) => `<path d="M${x - 4},${y} L${x + 4},${y} M${x},${y - 4} L${x},${y + 4}" stroke="#d9ccff" stroke-width="1.6"/>`).join('')}`;
    },
    demon() {
      let s = '';
      for (let i = 0; i < 6; i++) { const x = -70 + i * 28 + jit(6), h = 60 + rnd() * 50;
        s += `<path d="M${f(x - 16)},22 L${f(x - 4)},${f(22 - h * .6)} L${f(x)},${f(22 - h)} L${f(x + 5)},${f(22 - h * .5)} L${f(x + 16)},22Z" fill="#7a5a6a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`; }
      return s + `<g transform="translate(40,-70)"><path d="M0,-8 L-10,-30 C-30,-40 -40,-20 -26,-12 C-40,-6 -30,10 -14,4Z" fill="#7aa36a" stroke="${INK}" stroke-width="1.6"/><path d="M0,-8 C14,-4 22,4 30,2" fill="none" stroke="${INK}" stroke-width="1.6"/><circle cx="-4" cy="-12" r="2" fill="${INK}"/></g>
        <g transform="translate(66,-44)"><circle r="4" fill="#f1c9a0" stroke="${INK}" stroke-width="1"/><path d="M0,4 L0,14 M-6,8 L6,6 M0,14 L-5,22 M0,14 L5,21" stroke="${INK}" stroke-width="1.4"/></g>`;
    },
    farm() {
      const pup = (x, y) => `<g transform="translate(${x},${y})"><ellipse rx="7" ry="5" fill="#c99a62" stroke="${INK}" stroke-width="1.2"/><circle cx="7" cy="-4" r="4" fill="#c99a62" stroke="${INK}" stroke-width="1.2"/><path d="M6,-8 l-1,-5 l3,4 M9,-8 l1,-5 l1,5" stroke="${INK}" stroke-width="1.2" fill="#f2e6cf"/><circle cx="8.5" cy="-4" r=".9" fill="${INK}"/></g>`;
      return `<path d="${blob(0, 4, 54, 26, .15)}" fill="#cfe39a" opacity=".8" filter="url(#wash)"/>
        <g transform="translate(-20,-6)"><rect x="-16" y="-14" width="32" height="24" fill="#c2304f" stroke="${INK}" stroke-width="1.6"/><path d="M-20,-14 L0,-30 L20,-14Z" fill="#7a3a2a" stroke="${INK}" stroke-width="1.6"/><path d="M-6,10 L-6,-2 L6,-2 L6,10" fill="#fff8e6" stroke="${INK}" stroke-width="1.2"/></g>
        ${pup(18, 6)}${pup(34, -4)}${pup(30, 16)}
        <path d="M-60,14 L60,14" stroke="#8a6b44" stroke-width="1.4" stroke-dasharray="2 5"/>`;
    },
    desert() {
      let s = `<path d="${blob(0, 0, 160, 92, .2)}" fill="#f2d48b" opacity=".85" filter="url(#wash)"/>`;
      for (let i = 0; i < 8; i++) { const x = -120 + i * 34 + jit(10), y = -40 + (i % 3) * 30 + jit(8), w = 30 + rnd() * 20;
        s += `<path d="M${f(x - w)},${f(y)} Q${f(x)},${f(y - 16 - rnd() * 8)} ${f(x + w)},${f(y)}" fill="none" stroke="#b9873a" stroke-width="1.8"/>`;
        s += `<path d="M${f(x - w * .4)},${f(y - 4)} Q${f(x)},${f(y - 12)} ${f(x + w * .5)},${f(y - 3)}" fill="none" stroke="#fff6dc" stroke-width="1.2"/>`; }
      // mirage city, dotted, hovering
      s += `<g transform="translate(-30,-66)" stroke="#4c7fd1" stroke-width="1.6" fill="none" stroke-dasharray="3 3" opacity=".9">
        <path d="M-40,20 L-40,-6 L-30,-16 L-20,-6 L-20,20 M-16,20 L-16,-24 L-6,-34 L4,-24 L4,20 M8,20 L8,-2 L22,-2 L22,20 M26,20 L26,-14 a8,8 0 0 1 16,0 L42,20"/>
        <path d="M-50,26 C-20,20 20,32 52,24" stroke-dasharray="none" opacity=".5"/></g>`;
      // a mugg caravan
      const mugg = (x, y) => `<g transform="translate(${x},${y})"><ellipse rx="6" ry="8" fill="#a77b4d" stroke="${INK}" stroke-width="1.1"/><circle cy="-10" r="4.5" fill="#a77b4d" stroke="${INK}" stroke-width="1.1"/><path d="M-6,-12 L6,-12 L0,-22Z" fill="#e2503a" stroke="${INK}" stroke-width="1"/></g>`;
      return s + mugg(30, 30) + mugg(46, 36) + mugg(62, 30) + mugg(78, 38) +
        `<path d="M20,46 C40,54 80,54 96,46" fill="none" stroke="#b9873a" stroke-width="1" stroke-dasharray="2 4"/>`;
    },
    tornado() {
      let s = '';
      for (let i = 0; i < 9; i++) { const y = -110 + i * 15, w = 58 - i * 5.6, dx = Math.sin(i * .7) * 10;
        s += `<path d="M${f(dx - w)},${f(y)} C${f(dx - w * .6)},${f(y + 8)} ${f(dx + w * .6)},${f(y + 8)} ${f(dx + w)},${f(y)}" fill="none" stroke="${INK}" stroke-width="${f(2.4 - i * .12)}" stroke-linecap="round"/>`; }
      const junk = [[-40, -90, 'chair'], [36, -70, 'coin'], [-18, -52, 'boot'], [22, -110, 'coin']].map(([x, y, k]) =>
        k === 'coin' ? `<circle cx="${x}" cy="${y}" r="5" fill="#f6c453" stroke="${INK}" stroke-width="1.1"/>` :
        k === 'boot' ? `<path d="M${x},${y} l0,-10 l6,0 l0,6 l8,2 l0,4Z" fill="#6b4a2c" stroke="${INK}" stroke-width="1"/>` :
        `<path d="M${x},${y} l0,-14 M${x},${y - 6} l10,0 l0,10 M${x + 10},${y - 6} l0,-0" stroke="#8a6b44" stroke-width="2" fill="none"/>`).join('');
      return `<path d="M-64,-118 C-40,-60 -8,0 -2,20 C10,0 40,-60 66,-118 Z" fill="#c9c3d6" opacity=".55" filter="url(#wash)"/>${s}${junk}
        <g transform="translate(-6,-30)"><circle r="5" fill="#fff" stroke="${INK}" stroke-width="1.1"/><path d="M-3,3 Q0,10 3,3" fill="#fff" stroke="${INK}" stroke-width=".8"/></g>`;
    },
    head() {
      return `<path d="M-80,30 C-90,-40 -50,-80 0,-80 C50,-80 90,-40 80,30 Z" fill="#c9a88a" stroke="${INK}" stroke-width="2.4"/>
        <path d="M-70,28 C-60,-10 -30,-40 -6,-46" fill="none" stroke="#e8cdb2" stroke-width="5" opacity=".7"/>
        <path d="M-32,-24 C-20,-36 20,-36 32,-24 C20,-14 -20,-14 -32,-24Z" fill="#fff8e6" stroke="${INK}" stroke-width="1.8"/>
        <path d="M-30,-22 C-14,-12 14,-12 30,-22" fill="none" stroke="${INK}" stroke-width="2"/>
        ${[-24, -14, -4, 6, 16, 26].map((x) => `<path d="M${x},-26 l-2,-6" stroke="${INK}" stroke-width="1.2"/>`).join('')}
        <path d="M-6,-4 C-8,4 6,4 4,-4" fill="none" stroke="${INK}" stroke-width="1.4"/>
        <path d="M-30,14 C-10,22 10,22 30,14" fill="none" stroke="${INK}" stroke-width="1.6"/>
        <path d="M-40,-80 l-4,-12 M-20,-84 l2,-12 M10,-84 l0,-14 M36,-80 l6,-10" stroke="#6b4a2c" stroke-width="2.2"/>
        <text x="40" y="-62" font-family="Patrick Hand, cursive" font-size="22" fill="#4c7fd1">z</text><text x="56" y="-80" font-family="Patrick Hand, cursive" font-size="16" fill="#4c7fd1">z</text>
        <rect x="-8" y="24" width="16" height="10" fill="#1d1b22" rx="2"/>
        <g transform="translate(-62,24)"><path d="${blob(0, 0, 16, 6, .2, 8)}" fill="#e7c34a" stroke="${INK}" stroke-width="1"/></g>`;
    },
    atlantis() {
      let s = `<path d="${blob(0, 8, 96, 46, .14)}" fill="#e9d9b8" stroke="${INK}" stroke-width="2"/>`;
      const towers = [[-70, 40, 'dome'], [-50, 66, 'spire'], [-28, 52, 'block'], [-8, 92, 'spire'], [14, 60, 'dome'], [34, 74, 'spire'], [56, 46, 'block'], [72, 58, 'spire']];
      towers.forEach(([x, h, k], i) => {
        const c = ['#f2c4d9', '#d9ccff', '#bfe6fb', '#d6f5e4', '#fff2c2'][i % 5], w = 14;
        s += `<rect x="${x - w / 2}" y="${10 - h}" width="${w}" height="${h}" fill="${c}" stroke="${INK}" stroke-width="1.6"/>`;
        s += k === 'dome' ? `<path d="M${x - w / 2},${10 - h} a${w / 2},${w / 2} 0 0 1 ${w},0Z" fill="#f6c453" stroke="${INK}" stroke-width="1.4"/>` :
             k === 'spire' ? `<path d="M${x - w / 2 - 2},${10 - h} L${x},${10 - h - 22} L${x + w / 2 + 2},${10 - h}Z" fill="#c2304f" stroke="${INK}" stroke-width="1.4"/>` :
             `<path d="M${x - w / 2 - 2},${10 - h} l${w + 4},0" stroke="${INK}" stroke-width="2"/>`;
        for (let wy = 14 - h; wy < 4; wy += 10) s += `<rect x="${x - 2}" y="${wy}" width="4" height="5" fill="#f6d36a"/>`;
      });
      return s + `<path d="M-100,24 C-60,34 60,34 100,24" fill="none" stroke="${INK}" stroke-width="1.6"/>
        <path d="M60,-60 q14,-8 22,4 q-8,-2 -14,4" fill="#fff" stroke="${INK}" stroke-width="1.2"/>`;
    },
  };

  function wavelets(x0, y, w) {
    let s = '';
    for (let x = x0; x < x0 + w; x += 18) s += `<path d="M${x},${y} q4.5,-5 9,0 q4.5,5 9,0" fill="none" stroke="#2f5d78" stroke-width="1.2" opacity=".6"/>`;
    return s;
  }

  // Sea ripples scattered on the ocean.
  function seaTexture() {
    let s = '';
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * H;
      s += `<path d="M${f(x)},${f(y)} q6,-6 12,0 q6,6 12,0" fill="none" stroke="#2f5d78" stroke-width="1.1" opacity=".35"/>`;
    }
    return s;
  }

  function compass() {
    return `<g transform="translate(880,1190)">
      <circle r="52" fill="#fff8e6" stroke="${INK}" stroke-width="2"/><circle r="44" fill="none" stroke="${INK}" stroke-width=".8" stroke-dasharray="2 3"/>
      <path d="M0,-58 L10,0 L0,58 L-10,0Z" fill="#c2304f" stroke="${INK}" stroke-width="1.4"/>
      <path d="M-58,0 L0,10 L58,0 L0,-10Z" fill="#4c7fd1" stroke="${INK}" stroke-width="1.4"/>
      <circle r="5" fill="#f6c453" stroke="${INK}" stroke-width="1.2"/>
      <text y="-64" text-anchor="middle" class="lbl" font-size="20">N</text>
      <text x="0" y="82" text-anchor="middle" class="lbl" font-size="13">(roughly)</text></g>`;
  }

  function seaMonster() { // decorative, Moers-ish sea serpent in the empty corner
    return `<g transform="translate(860,980)">
      <path d="M-60,10 C-50,-30 -30,-30 -20,10 M-6,10 C4,-36 30,-36 40,10" fill="none" stroke="#2f7a5f" stroke-width="12" stroke-linecap="round"/>
      <path d="M-60,10 C-50,-30 -30,-30 -20,10 M-6,10 C4,-36 30,-36 40,10" fill="none" stroke="${INK}" stroke-width="1.4"/>
      <path d="M40,10 C48,-30 70,-40 84,-28 C90,-22 86,-12 76,-12 C70,-12 64,-16 62,-8" fill="#2f7a5f" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="78" cy="-24" r="3" fill="#fff8e6" stroke="${INK}" stroke-width=".8"/><circle cx="79" cy="-24" r="1.4" fill="${INK}"/>
      <path d="M86,-18 l10,2 l-8,4" fill="#c2304f"/>
      ${wavelets(-80, 14, 180)}</g>`;
  }

  function fog(x, y, i) {
    const puff = (dx, dy, r) => `<circle cx="${f(x + dx)}" cy="${f(y + dy)}" r="${r}"/>`;
    return `<g class="fog" filter="url(#cloud)">${puff(-40, 6, 38)}${puff(0, -14, 46)}${puff(42, 4, 40)}${puff(-6, 22, 40)}${puff(60, 26, 26)}${puff(-62, 28, 24)}</g>
      <text x="${x}" y="${y + 8}" text-anchor="middle" class="lbl fogq" font-size="44">?</text>`;
  }


  // ---------- New landmarks (other Moers books) ----------
  Object.assign(D, {
    icebergs() {
      const berg = (x, y, k) => `<g transform="translate(${x},${y}) scale(${k})"><path d="M-30,10 L-18,-22 L-6,-8 L4,-34 L18,-4 L30,10Z" fill="#f4fbff" stroke="${INK}" stroke-width="1.8"/><path d="M4,-34 L8,-6 L18,-4" fill="#cfe6f3"/><path d="M-36,12 L36,12" stroke="#2f5d78" stroke-width="1.2"/></g>`;
      return berg(-60, 0, 1) + berg(10, -12, .8) + berg(70, 6, 1.1) + `<g transform="translate(-8,22)"><ellipse rx="10" ry="6" fill="#fff" stroke="${INK}" stroke-width="1.2"/><circle cx="8" cy="-5" r="4" fill="#fff" stroke="${INK}" stroke-width="1.2"/><circle cx="9" cy="-6" r=".9" fill="${INK}"/></g>`;
    },
    murkholm() {
      let s = '';
      [[-40, 30], [-20, 44], [0, 26], [22, 40], [40, 34]].forEach(([x, h]) => {
        s += `<path d="M${x - 9},14 L${x - 9},${14 - h} L${x},${4 - h} L${x + 9},${14 - h} L${x + 9},14Z" fill="#6a6f86" stroke="${INK}" stroke-width="1.5"/><rect x="${x - 2}" y="${20 - h}" width="4" height="5" fill="#f6d36a"/>`; });
      s += `<g transform="translate(58,-10)"><path d="M-6,24 L-4,-30 L4,-30 L6,24Z" fill="#fff" stroke="${INK}" stroke-width="1.5"/><path d="M-4,-14 L4,-14 M-5,4 L5,4" stroke="#c2304f" stroke-width="5"/><rect x="-6" y="-40" width="12" height="10" fill="#f6d36a" stroke="${INK}" stroke-width="1.3"/><path d="M6,-35 L40,-44 L40,-26Z" fill="#fff3b0" opacity=".6"/></g>`;
      return s + `<g fill="#e9eef3" opacity=".78" filter="url(#cloud)"><ellipse cx="-20" cy="16" rx="60" ry="12"/><ellipse cx="30" cy="8" rx="44" ry="10"/></g>
        <g transform="translate(-8,10)"><circle cx="-6" cy="0" r="2.6" fill="${INK}"/><circle cx="6" cy="0" r="2.6" fill="${INK}"/></g>`;
    },
    hel() {
      return `<path d="M-60,-14 C-30,-4 30,-4 60,-14" fill="none" stroke="${INK}" stroke-width="1.4" stroke-dasharray="4 4"/>
        <path d="M-50,-10 C-50,30 50,30 50,-10 Z" fill="#3a2430" opacity=".8" stroke="${INK}" stroke-width="1.5"/>
        ${[-28, -10, 8, 26].map((x, i) => `<path d="M${x - 6},16 L${x - 6},${2 - i % 2 * 6} L${x},${-4 - i % 2 * 6} L${x + 6},${2 - i % 2 * 6} L${x + 6},16Z" fill="#c2304f" stroke="${INK}" stroke-width="1"/>`).join('')}
        <path d="M-40,18 q6,-8 12,0 q6,-8 12,0 q6,-8 12,0 q6,-8 12,0 q6,-8 12,0 q6,-8 12,0" fill="none" stroke="#f6a63a" stroke-width="2"/>
        <path d="M0,-30 L0,-16 M-4,-20 L0,-14 L4,-20" stroke="${INK}" stroke-width="1.6" fill="none"/>`;
    },
    lindworm() {
      return `<path d="${blob(-50, 26, 44, 18, .2)}" fill="#5f9fc0" stroke="${INK}" stroke-width="1.6"/>
        <path d="M-62,24 q4,-6 8,0 q4,-6 8,0" fill="none" stroke="#fff" stroke-width="1.2"/>
        <path d="M-10,30 L10,-40 L24,-24 L34,-52 L60,30Z" fill="#8a7a6a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
        ${[[14, -10], [30, -30], [36, 6], [22, 14], [44, -6]].map(([x, y]) => `<path d="M${x - 3},${y + 5} L${x - 3},${y} a3,3 0 0 1 6,0 L${x + 3},${y + 5}Z" fill="#f6d36a" stroke="${INK}" stroke-width=".9"/>`).join('')}
        <path d="M34,-52 L34,-66 L46,-62 L34,-58" fill="#c2304f" stroke="${INK}" stroke-width="1"/>
        <g transform="translate(-50,20)"><path d="M-10,0 C-6,-14 6,-14 8,-4 C10,-14 20,-10 16,-2" fill="none" stroke="#2f7a5f" stroke-width="4" stroke-linecap="round"/><circle cx="16" cy="-4" r="1.4" fill="${INK}"/></g>`;
    },
    bookholm() {
      let s = `<path d="${blob(0, 10, 70, 30, .12)}" fill="#e2c98d" stroke="${INK}" stroke-width="1.6"/>`;
      [[-48, 30], [-30, 52], [-12, 38], [6, 64], [24, 44], [42, 34], [58, 24]].forEach(([x, h], i) => {
        s += `<path d="M${x - 8},20 L${x - 8},${20 - h} L${x - 4},${14 - h} L${x + 4},${16 - h} L${x + 8},${20 - h} L${x + 8},20Z" fill="${['#c99a62', '#e8d3a0', '#a77b4d', '#d9a65a'][i % 4]}" stroke="${INK}" stroke-width="1.3"/>`;
        for (let y = 26 - h; y < 16; y += 9) s += `<rect x="${x - 3}" y="${y}" width="6" height="4" fill="#f6d36a"/>`; });
      // books flying out of the chimneys, and catacombs below
      s += `<g transform="translate(14,-58) rotate(-18)"><path d="M-8,0 L0,-4 L8,0 L8,10 L0,6 L-8,10Z" fill="#c2304f" stroke="${INK}" stroke-width="1"/></g>
        <g transform="translate(-34,-40) rotate(14)"><path d="M-6,0 L0,-3 L6,0 L6,8 L0,5 L-6,8Z" fill="#4c7fd1" stroke="${INK}" stroke-width="1"/></g>
        <path d="M-50,30 C-30,40 -10,34 0,42 C14,50 34,40 52,46" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="3 4"/>`;
      return s;
    },
    ingot() {
      return `<g transform="translate(0,6)"><rect x="-44" y="-26" width="88" height="34" fill="#8a6b5a" stroke="${INK}" stroke-width="1.8"/>
        ${[-36, -18, 14, 30].map((x, i) => `<rect x="${x}" y="${-48 - i % 2 * 10}" width="10" height="${24 + i % 2 * 10}" fill="#6b5a52" stroke="${INK}" stroke-width="1.4"/><path d="M${x + 5},${-50 - i % 2 * 10} q-8,-10 2,-20" fill="none" stroke="#5a5560" stroke-width="4" opacity=".5"/>`).join('')}
        <circle cx="0" cy="-10" r="12" fill="#b87333" stroke="${INK}" stroke-width="1.6"/>${[0, 45, 90, 135].map((a) => `<path d="M0,-10 l${f(Math.cos(a * Math.PI / 180) * 15)},${f(Math.sin(a * Math.PI / 180) * 15)}" stroke="${INK}" stroke-width="2"/>`).join('')}
        ${[-30, -10, 10, 30].map((x) => `<circle cx="${x}" cy="12" r="7" fill="#4a4a52" stroke="${INK}" stroke-width="1.4"/>`).join('')}
        <path d="M54,6 l12,0 m-6,-6 l6,6 l-6,6" stroke="${INK}" stroke-width="1.6" fill="none"/></g>`;
    },
    malaisea() {
      let s = `<path d="${blob(0, 10, 86, 40, .25)}" fill="#7f9a6a" opacity=".75" filter="url(#wash)"/>`;
      for (let i = 0; i < 14; i++) { const x = -70 + rnd() * 140, y = -12 + rnd() * 44;
        s += `<path d="M${f(x)},${f(y)} l-2,-12 M${f(x)},${f(y)} l2,-14 M${f(x)},${f(y)} l6,-10" stroke="#3f5a3a" stroke-width="1.4"/>`;
        if (i % 3 === 0) s += `<ellipse cx="${f(x + 10)}" cy="${f(y + 4)}" rx="10" ry="3" fill="#4f7f86" opacity=".7"/>`; }
      s += `<g transform="translate(8,-6)">${[-14, 0, 14].map((x, i) => `<path d="M${x - 7},10 L${x - 7},-6 L${x},${-14 - i * 3} L${x + 7},-6 L${x + 7},10Z" fill="#b9b2a0" stroke="${INK}" stroke-width="1.3"/>`).join('')}
        <path d="M-2,-30 q-10,-10 0,-20 q10,-10 0,-20" fill="none" stroke="#9ed36a" stroke-width="3" opacity=".7"/></g>`;
      return s;
    },
    hackonia() {
      return `<path d="M60,-60 L50,-30 L64,-6 L46,20 L58,46 L44,70" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
        <path d="M60,-60 L50,-30 L64,-6 L46,20 L58,46 L44,70" fill="none" stroke="#2b2233" stroke-width="2" transform="translate(5,0)"/>
        ${D.tree(-30, -6, .9)}${D.tree(-10, 10, .8)}${D.tree(-44, 16, .7)}
        <g transform="translate(8,-24)"><path d="M-12,14 L-12,0 L0,-10 L12,0 L12,14Z" fill="#d9a65a" stroke="${INK}" stroke-width="1.3"/><rect x="-3" y="4" width="6" height="10" fill="#6b4a2c"/></g>
        <g transform="translate(-20,36)"><circle r="4" fill="#f1c9a0" stroke="${INK}" stroke-width="1"/><path d="M-4,-2 L0,-12 L4,-2Z" fill="#c2304f" stroke="${INK}" stroke-width=".8"/><path d="M-3,3 q3,6 6,0" fill="#fff" stroke="${INK}" stroke-width=".8"/></g>`;
    },
    impic() {
      return D.mountains(6, 230, 96, '#a9b7c4') + `<g transform="translate(-60,-30)"><ellipse rx="9" ry="10" fill="#8a6b4c" stroke="${INK}" stroke-width="1.2"/>${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${-8 + i * 3},-8 l-2,-6" stroke="#8a6b4c" stroke-width="1.6"/>`).join('')}<circle cx="-3" cy="-2" r="1.5" fill="#fff"/><circle cx="3" cy="-2" r="1.5" fill="#fff"/></g>`;
    },
    nairland() {
      return `<path d="${blob(0, 16, 80, 26, .2)}" fill="#d9b98a" opacity=".7" filter="url(#wash)"/>
        <path d="M-40,24 C-30,-10 -12,-30 0,-30 C12,-30 30,-10 40,24Z" fill="#8a5a3c" stroke="${INK}" stroke-width="2"/>
        <path d="M-12,-26 C-6,-34 6,-34 12,-26" fill="#e2503a" stroke="${INK}" stroke-width="1.4"/>
        <path d="M-4,-34 q-12,-14 0,-26 q12,-12 2,-26" fill="none" stroke="#6a6470" stroke-width="5" opacity=".55" stroke-linecap="round"/>
        <path d="M-20,0 q4,4 8,0 M8,6 q4,4 8,0" fill="none" stroke="${INK}" stroke-width="1"/>
        <g transform="translate(52,8)"><ellipse rx="9" ry="6" fill="#3a3540"/><path d="M6,-2 l6,-2 M6,2 l6,2" stroke="#f1c9a0" stroke-width="1.4"/></g>`;
    },
    roaming() {
      return `<path d="${blob(0, 0, 66, 30, .3)}" fill="#4a4048" stroke="${INK}" stroke-width="2"/>
        <path d="${blob(-6, -8, 40, 16, .3, 10)}" fill="#6a5a62"/>
        <g transform="translate(12,-28)"><ellipse rx="10" ry="16" fill="#7a6a5a" stroke="${INK}" stroke-width="1.4"/><circle cy="-6" r="6" fill="#fff8e6" stroke="${INK}" stroke-width="1.2"/><circle cy="-6" r="3" fill="#c2304f"/></g>
        <path d="M-70,10 C-90,6 -100,18 -116,14" fill="none" stroke="#2f5d78" stroke-width="2" stroke-dasharray="4 5"/>
        <path d="M-120,10 l6,4 l-6,4" fill="none" stroke="#2f5d78" stroke-width="2"/>${wavelets(-80, 34, 160)}`;
    },
  });

  D.minis = D.miniship; D.molochsea = D.moloch;

  // Scenery: hills, grass tufts, rivers, fish, gulls.
  function scenery() {
    let s = '';
    const hills = [[350, 610], [560, 760], [900, 640], [1080, 520], [620, 380], [260, 640], [1180, 470], [880, 330]];
    hills.forEach(([x, y]) => { const w = 20 + rnd() * 14;
      s += `<path d="M${f(x - w)},${y} Q${f(x)},${f(y - w * .9)} ${f(x + w)},${y}" fill="#e2c98d" stroke="${INK}" stroke-width="1.4"/>`; });
    for (let i = 0; i < 70; i++) { const x = 200 + rnd() * 1000, y = 200 + rnd() * 600;
      s += `<path d="M${f(x)},${f(y)} l-3,-7 M${f(x)},${f(y)} l0,-9 M${f(x)},${f(y)} l3,-7" stroke="#6f8f4a" stroke-width="1.1" opacity=".6"/>`; }
    [[[600, 300], [580, 380], [620, 450], [560, 540], [600, 620], [560, 700], [600, 830]],
     [[840, 300], [900, 360], [1000, 420], [1120, 430], [1250, 430]],
     [[1100, 560], [1180, 640], [1250, 680]]].forEach((r) => {
      const d = smooth(r.map(([x, y]) => [x + jit(6), y + jit(6)]), false);
      s += `<path d="${d}" fill="none" stroke="#5f9fc0" stroke-width="6" stroke-linecap="round" opacity=".85"/>`; });
    [[90, 230, 1], [560, 40, -1], [1350, 560, -1], [60, 980, 1], [1100, 940, 1], [1340, 330, -1], [220, 120, 1]].forEach(([x, y, d]) => {
      s += `<g transform="translate(${x},${y}) scale(${d},1)"><path d="M-10,0 C-4,-7 6,-7 10,0 C6,7 -4,7 -10,0Z M10,0 L17,-6 L17,6Z" fill="#f6a63a" stroke="${INK}" stroke-width="1.2"/><circle cx="-4" cy="-1" r="1.2" fill="${INK}"/></g>`; });
    [[640, 30], [680, 50], [250, 300], [1300, 420], [180, 880], [1200, 880]].forEach(([x, y]) => {
      s += `<path d="M${x - 10},${y} q5,-7 10,0 q5,-7 10,0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`; });
    return s;
  }
  function hatching(land) {
    return `<clipPath id="landclip"><path d="${land}"/></clipPath>
      <path d="${land}" fill="none" stroke="#b99a5c" stroke-width="22" opacity=".35" clip-path="url(#landclip)"/>
      <path d="${land}" fill="none" stroke="${INK}" stroke-width="16" stroke-dasharray="1 5" opacity=".35" clip-path="url(#landclip)"/>`;
  }
  // Climate washes, clipped to the land.
  function climates() {
    const z = (cx, cy, rx, ry, c, o = .55) => `<path d="${blob(cx, cy, rx, ry, .25, 16)}" fill="${c}" opacity="${o}" filter="url(#wash)"/>`;
    return `<g clip-path="url(#landclip)">
      ${z(500, 170, 420, 110, '#eef4f6', .8)}${z(840, 260, 190, 110, '#6fa858')}${z(590, 260, 130, 90, '#9a8fb8', .4)}
      ${z(760, 500, 230, 140, '#f2d48b', .85)}${z(1150, 600, 150, 110, '#7f9a6a', .5)}${z(780, 800, 260, 90, '#c9d4de', .5)}
      ${z(320, 470, 160, 160, '#cfe39a', .45)}${z(1000, 760, 140, 80, '#d9b98a', .5)}${z(330, 760, 120, 90, '#9fcf6d', .45)}</g>`;
  }
  // Bluebear's voyage, in life order, only as far as the reader has got.
  const ROUTE = [['malmstrom', 1], ['minis', 1], ['hobgoblin', 2], ['molochsea', 3], ['rex', 3], ['gourmet', 4], ['demon', 5], ['farm', 5], ['academy', 6], ['forest', 7], ['desert', 9], ['tornado', 9], ['head', 11], ['atlantis', 12], ['molochsea', 13]];
  function voyage(progress) {
    const P = window.BB.PLACES, pts = [];
    for (const [id, life] of ROUTE) { if (life > progress) break; const p = P.find((q) => q.id === id); pts.push([p.x + jit(14), p.y + 44 + jit(10)]); }
    if (pts.length < 2) return '';
    const d = smooth(pts, false), end = pts[pts.length - 1];
    return `<g class="voyage"><path d="${d}" fill="none" stroke="#fff8e6" stroke-width="7" stroke-linecap="round" opacity=".7"/>
      <path d="${d}" fill="none" stroke="#c2304f" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
      <g transform="translate(${f(end[0])},${f(end[1])})"><path d="M-9,-9 L9,9 M9,-9 L-9,9" stroke="#c2304f" stroke-width="4" stroke-linecap="round"/></g></g>`;
  }

  const SCALE = { malmstrom: .9, molochsea: .7, rex: .75, gourmet: .75, hobgoblin: .8, academy: .75, forest: .9, desert: 1, tornado: .7, head: .55, atlantis: .75, demon: .7, farm: .8, hiatus: .7, minis: .9 };
  const W2 = 1400, H2 = 1000;

  function render(progress) {
    seed = 11;
    const P = window.BB.PLACES;
    const land = coast([[250, 220], [380, 170], [560, 150], [720, 140], [880, 160], [1020, 190], [1150, 210], [1240, 230], [1200, 300],
      [1240, 380], [1290, 470], [1270, 580], [1230, 680], [1130, 720], [1060, 800], [980, 840], [900, 830], [820, 860], [700, 860],
      [580, 840], [470, 860], [390, 830], [300, 840], [230, 790], [200, 700], [240, 620], [190, 560], [230, 480], [170, 430],
      [120, 360], [70, 300], [110, 250], [180, 270]], 3, 46);
    const isle = (cx, cy, rx, ry) => `<path d="${blob(cx, cy, rx, ry, .3)}" fill="#ecd9a8" stroke="${INK}" stroke-width="2"/>`;

    let places = '';
    P.forEach((p) => {
      const k = SCALE[p.id] || .75, off = { desert: 108, forest: 96, impic: 40, academy: 44, malaisea: 62, hel: 40 }[p.id] || 56;
      places += `<g class="place" data-id="${p.id}" tabindex="0" role="button" aria-label="${p.name}">
        <g class="art" filter="url(#ink)" transform="translate(${p.x},${p.y}) scale(${k})">${D[p.id]()}</g>
        <text x="${p.x}" y="${p.y + off}" text-anchor="middle" class="lbl plabel">${p.name}</text>
        <circle cx="${p.x}" cy="${p.y}" r="52" fill="transparent"/></g>`;
    });

    return `<svg viewBox="0 0 ${W2} ${H2}" xmlns="http://www.w3.org/2000/svg" class="map" role="img" aria-label="Hand-drawn map of Zamonia">
      <defs>
        <filter id="wash" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="3"/><feDisplacementMap in="SourceGraphic" scale="14"/><feGaussianBlur stdDeviation="1.2"/></filter>
        <filter id="ink"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="5"/><feDisplacementMap in="SourceGraphic" scale="2.4"/></filter>
        <filter id="cloud" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="3" seed="9"/><feDisplacementMap in="SourceGraphic" scale="18"/><feGaussianBlur stdDeviation="1.5"/></filter>
        <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="1"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .35  0 0 0 0 .2  0 0 0 .09 0"/></filter>
        <radialGradient id="sea" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#b9dde6"/><stop offset=".7" stop-color="#8fc0d2"/><stop offset="1" stop-color="#6c9fb8"/></radialGradient>
        <radialGradient id="landg" cx="50%" cy="50%" r="65%"><stop offset="0" stop-color="#f7ebc6"/><stop offset="1" stop-color="#e8d3a0"/></radialGradient>
      </defs>
      <rect width="${W2}" height="${H2}" fill="url(#sea)"/>
      <g filter="url(#ink)">${(() => { let t = ''; for (let i = 0; i < 120; i++) { const x = rnd() * W2, y = rnd() * H2; t += `<path d="M${f(x)},${f(y)} q6,-6 12,0 q6,6 12,0" fill="none" stroke="#2f5d78" stroke-width="1.1" opacity=".35"/>`; } return t; })()}</g>
      ${isle(90, 560, 70, 44)}${isle(330, 920, 80, 50)}
      <path d="${land}" fill="#2f5d78" opacity=".25" transform="translate(8,10)"/>
      <path d="${land}" fill="url(#landg)" stroke="${INK}" stroke-width="3" filter="url(#ink)"/>
      ${hatching(land)}${climates()}<g filter="url(#ink)">${scenery()}</g>
      <text x="860" y="700" text-anchor="middle" class="lbl region" font-size="50" transform="rotate(-4 860 700)">Z A M O N I A</text>
      <text x="40" y="200" class="lbl region" font-size="24" transform="rotate(-6 40 200)">North Zamonian Sea</text>
      <text x="1050" y="960" class="lbl region" font-size="24">Zamonian Sea</text>
      ${[['North', 700, 205], ['West', 205, 450], ['East', 1240, 520], ['South', 640, 845]].map(([t, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle" class="lbl compasslbl" font-size="15">${t}</text>`).join('')}
      <g transform="translate(1310,880) scale(.8)">${compass().replace('translate(880,1190)', 'translate(0,0)')}</g>
      <g transform="translate(1270,960) scale(.7)">${''}</g>
      ${voyage(progress)}${places}
      <g class="cartouche" transform="translate(20,20)"><path d="${blob(140, 46, 150, 50, .06, 18)}" fill="#fff8e6" stroke="${INK}" stroke-width="2"/>
        <text x="140" y="38" text-anchor="middle" class="lbl" font-size="22">Zamonia &amp; Environs</text>
        <text x="140" y="60" text-anchor="middle" class="lbl" font-size="12">a fan sketch after Walter Moers</text>
        <text x="140" y="78" text-anchor="middle" class="lbl" font-size="11">positions approximate, not to scale</text></g>
      <rect width="${W2}" height="${H2}" filter="url(#paper)" pointer-events="none"/>
    </svg>`;
  }

  // Zamonia in the world. Real coastlines (Natural Earth, world-land.js) with
  // Moers' lost continents placed in the ocean gaps where his sketch "Zamonia
  // in relation to the world" puts them. Equirectangular, lon -180..180,
  // lat 84..-60 onto 1000 x 400.
  function world() {
    seed = 23;
    const X = (lon) => (lon + 180) / 360 * 1000, Y = (lat) => (84 - lat) / 144 * 400;
    const LOST = [ // name, lon, lat, rx, ry (px), label dy
      ['Zamonia', -42, 36, 52, 26, 0, true], ['Lesser Trollia', -27, 55, 15, 10, -16], ['Greater Trollia', -6, 68, 17, 10, -16],
      ['Murkia', -30, 18, 25, 15, 0], ['Cataclysmia', -15, -32, 40, 26, 0], ['Uria', -125, 5, 44, 34, 0],
      ['Pernia', -120, -45, 50, 16, 0], ['Yhôll', 80, -20, 42, 32, 0], ['Zomeia', 50, -42, 22, 16, 0],
      ['Unland', 150, -52, 30, 11, 0], ['Fridgia', 120, 82.5, 70, 5, 16]];
    let s = '';
    LOST.forEach(([n, lon, lat, rx, ry, dy, home]) => {
      const x = X(lon), y = Y(lat);
      s += `<path d="${blob(x, y, rx, ry, .2, 14)}" fill="${home ? '#f2d48b' : '#efe2c4'}" stroke="${INK}" stroke-width="${home ? 2.4 : 1.3}" ${home ? '' : 'stroke-dasharray="4 3"'}/>
        <text x="${f(x)}" y="${f(y + 5 + dy)}" text-anchor="middle" class="lbl" font-size="${home ? 19 : 12}" font-style="italic">${n}</text>`; });
    const real = [['North America', -100, 45], ['South America', -60, -15], ['Europe', 15, 52], ['Africa', 20, 5], ['Asia', 95, 50], ['Australia', 134, -25], ['Greenland', -41, 73]];
    const reals = real.map(([n, lon, lat]) => `<text x="${f(X(lon))}" y="${f(Y(lat))}" text-anchor="middle" class="lbl reallbl" font-size="14">${n}</text>`).join('');
    const at = [X(-26), Y(41)];
    return `<svg viewBox="0 0 1000 430" class="map" role="img" aria-label="Zamonia in relation to the world">
      <rect width="1000" height="430" fill="#9fc9d8"/>
      <path d="${window.BB_WORLD_LAND || ''}" fill="#d6e3c2" stroke="${INK}" stroke-width=".8" stroke-linejoin="round"/>
      ${reals}
      <path d="M0,392 C200,384 400,398 600,388 C800,380 900,394 1000,388 L1000,400 L0,400Z" fill="#efe2c4" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 3"/>
      <text x="500" y="397" text-anchor="middle" class="lbl" font-size="11" font-style="italic">Antarchæa</text>
      ${s}
      <g transform="translate(${f(at[0])},${f(at[1])})"><circle r="4.5" fill="#c2304f" stroke="${INK}" stroke-width="1.2"/><text x="7" y="-5" class="lbl" font-size="12">Atlantis</text></g>
      <g transform="translate(14,410)"><rect width="14" height="10" fill="#efe2c4" stroke="${INK}" stroke-dasharray="3 2"/><text x="20" y="9" class="lbl" font-size="13">dashed = Moers' lost continents, sunk long ago &middot; coastlines: Natural Earth</text></g>
    </svg>`;
  }

  return { render, world };
})();
