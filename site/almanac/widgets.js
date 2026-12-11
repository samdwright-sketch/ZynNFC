/* Evan's Almanac widgets: diagram points, pump cards, the pump-rate wheel,
   interactive charts, calculators, the converter and the saved logs. Plain browser JS.
   Needs calc.js (CALCS, UNITS, convert) loaded first. */
(() => {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v) => typeof v !== 'number' ? v : !isFinite(v) ? 'n/a'
    : v.toLocaleString('en-CA', { maximumFractionDigits: Math.abs(v) < 10 ? 3 : Math.abs(v) < 100 ? 2 : 0 });
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const $$ = (el, sel) => [...el.querySelectorAll(sel)];

  // Entry text: lists, tables, paragraphs, **bold**.
  function md(t) {
    let h = '', list = null, rows = [];
    const end = () => {
      if (list) { h += `</${list}>`; list = null; }
      if (rows.length) { h += '<table>' + rows.map((r, i) => '<tr>' + r.map((c) => i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`).join('') + '</tr>').join('') + '</table>'; rows = []; }
    };
    for (const l of String(t || '').split('\n')) {
      let m;
      if (l.startsWith('|')) { if (!/^\|[-| ]+\|$/.test(l)) rows.push(l.slice(1, -1).split('|').map((x) => x.trim())); continue; }
      if ((m = l.match(/^(- |\d+\. )(.*)/))) {
        const k = m[1] === '- ' ? 'ul' : 'ol';
        if (list !== k) { end(); h += `<${k}>`; list = k; }
        h += `<li>${inline(m[2])}</li>`; continue;
      }
      end(); if (l.trim()) h += `<p>${inline(l)}</p>`;
    }
    end(); return h;
  }

  // ---------- Diagram with points ----------
  function hotspots(el, e) {
    const d = e.data;
    el.innerHTML = `<div class="stage" style="aspect-ratio:${d.w}/${d.h}"><img src="${esc(d.img)}" alt="${esc(e.title)}" loading="lazy">${
      d.spots.map((s, i) => `<button type="button" class="spot" style="left:${s.x}%;top:${s.y}%" data-i="${i}" aria-pressed="false" aria-label="${esc(s.title)}">${s.n}</button>`).join('')}</div>
      <ul class="chips">${d.spots.map((s, i) => `<li><button type="button" data-i="${i}" aria-pressed="false"><b>${s.n}</b>${esc(s.title)}</button></li>`).join('')}</ul>
      <div class="info hidden"></div>`;
    const info = el.querySelector('.info');
    let cur = -1;
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-i]'); if (!b) return;
      const i = +b.dataset.i; cur = cur === i ? -1 : i;
      $$(el, '[data-i]').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.i === cur)));
      info.classList.toggle('hidden', cur < 0);
      if (cur >= 0) info.innerHTML = `<b>${d.spots[cur].n}. ${esc(d.spots[cur].title)}</b><p>${esc(d.spots[cur].text)}</p>`;
    });
  }

  // ---------- Pump cards ----------
  function pumpcards(el, e) {
    const cards = e.data.cards;
    const shape = (c) => {
      const pts = c.outline.map(([x, y]) => `${(8 + x * 84).toFixed(1)},${(8 + (1 - y) * 50).toFixed(1)}`).join(' ');
      return `<svg viewBox="0 0 100 66" aria-hidden="true"><rect x="8" y="8" width="84" height="50" fill="none" style="stroke:var(--line)" stroke-dasharray="3 3"/>
        <polygon points="${pts}" style="fill:var(--brass);fill-opacity:.25;stroke:var(--brass)" stroke-width="2" stroke-linejoin="round"/></svg>`;
    };
    el.innerHTML = `<div class="cards">${cards.map((c, i) => `<button type="button" data-i="${i}" aria-pressed="false">${shape(c)}<span>${esc(c.name)}</span></button>`).join('')}</div><div class="info hidden"></div>`;
    const info = el.querySelector('.info'); let cur = -1;
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-i]'); if (!b) return;
      const i = +b.dataset.i; cur = cur === i ? -1 : i;
      $$(el, '[data-i]').forEach((x) => x.setAttribute('aria-pressed', String(+x.dataset.i === cur)));
      info.classList.toggle('hidden', cur < 0);
      if (cur >= 0) info.innerHTML = `<b>${esc(cards[cur].name)}</b><p>${esc(cards[cur].meaning)}</p><p><strong>Check:</strong> ${esc(cards[cur].check)}</p>`;
    });
  }

  // ---------- Pump-rate wheel ----------
  function wheel(el, e) {
    el.innerHTML = `<div class="fields"><label class="f">Plunger (mm)<input id="wd" type="number" step="any" value="44.45"></label>
      <label class="f">Downhole stroke (m)<input id="ws" type="number" step="any" value="2.5"></label>
      <label class="f">Strokes per minute<input id="wn" type="number" step="any" value="8"></label></div>
      <div class="out" id="wr"></div><br>
      <div class="wheel"><img src="${esc(e.data.fixed)}" alt="Wheel, fixed ring"><img src="${esc(e.data.dial)}" alt="Wheel, turning dial"></div>`;
    const dial = el.querySelector('.wheel img + img');
    const run = () => {
      const [d, s, n] = ['wd', 'ws', 'wn'].map((id) => +el.querySelector('#' + id).value);
      const k = Math.PI / 4 * (d / 1000) ** 2 * 1440 * s;
      if (!(k > 0)) return;
      el.querySelector('#wr').innerHTML = `K = <b>${fmt(k)}</b> m³/d per SPM. At <b>${fmt(n)} SPM</b>: <b>${fmt(k * n)} m³/d</b> at 100% efficiency.`;
      dial.style.transform = `rotate(${120 * Math.log10(k)}deg)`;
    };
    el.addEventListener('input', run); run();
  }

  // ---------- Charts ----------
  const NS = { c1: 'var(--brass)', c2: 'var(--sapphire)', c3: 'var(--emerald-hi)', c4: 'var(--rose)' };
  // Plot frame: returns helpers for an svg of W x H with margins.
  function frame(W, H, m, xmax, ymax, xt, yt, xl, yl) {
    const px = (x) => m.l + x / xmax * (W - m.l - m.r), py = (y) => H - m.b - y / ymax * (H - m.t - m.b);
    let g = '';
    xt.forEach((t) => { g += `<line x1="${px(t)}" y1="${m.t}" x2="${px(t)}" y2="${H - m.b}" style="stroke:var(--line)"/><text x="${px(t)}" y="${H - m.b + 16}" text-anchor="middle">${t.toLocaleString('en-CA')}</text>`; });
    yt.forEach((t) => { g += `<line x1="${m.l}" y1="${py(t)}" x2="${W - m.r}" y2="${py(t)}" style="stroke:var(--line)"/><text x="${m.l - 6}" y="${py(t) + 4}" text-anchor="end">${t.toLocaleString('en-CA')}</text>`; });
    g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 4}" text-anchor="middle">${esc(xl)}</text>`;
    g += `<text x="12" y="${(m.t + H - m.b) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(m.t + H - m.b) / 2})">${esc(yl)}</text>`;
    return { px, py, grid: g };
  }

  function pressure(el) {
    const W = 600, H = 320, m = { l: 48, r: 52, t: 14, b: 36 };
    const f = frame(W, H, m, 40, 5, [0, 10, 20, 30, 40], [0, 1, 2, 3, 4, 5], 'Depth (m)', 'Pressure (ata)');
    const pr = (v) => H - m.b - v / 100 * (H - m.t - m.b);
    const line = (fn, col) => `<polyline fill="none" stroke-width="2.5" style="stroke:${col}" points="${Array.from({ length: 41 }, (_, d) => `${f.px(d)},${fn(d)}`).join(' ')}"/>`;
    el.innerHTML = `<div class="chart"><svg viewBox="0 0 ${W} ${H}">${f.grid}
      ${[0, 50, 100].map((t) => `<text x="${W - m.r + 6}" y="${pr(t) + 4}">${t}%</text>`).join('')}
      <text x="${W - 6}" y="${(m.t + H - m.b) / 2}" text-anchor="middle" transform="rotate(90 ${W - 6} ${(m.t + H - m.b) / 2})">Gas volume (% of surface)</text>
      ${line((d) => f.py(d / 10 + 1), NS.c1)}${line((d) => pr(100 / (d / 10 + 1)), NS.c2)}
      <line id="mk" y1="${m.t}" y2="${H - m.b}" style="stroke:var(--ink)" stroke-dasharray="4 3"/><circle id="m1" r="5" style="fill:var(--brass)"/><circle id="m2" r="5" style="fill:var(--sapphire)"/></svg></div>
      <label class="f" style="margin-top:10px">Depth: <b id="dv"></b> m<input id="ds" type="range" min="0" max="40" step="1" value="18"></label>
      <div class="out" id="dr"></div>
      <ul class="legend"><li><span><i style="background:var(--brass)"></i>Pressure (ata)</span></li><li><span><i style="background:var(--sapphire)"></i>Gas volume</span></li></ul>`;
    const run = () => {
      const d = +el.querySelector('#ds').value, ata = d / 10 + 1, x = f.px(d);
      el.querySelector('#dv').textContent = d;
      const mk = el.querySelector('#mk'); mk.setAttribute('x1', x); mk.setAttribute('x2', x);
      el.querySelector('#m1').setAttribute('cx', x); el.querySelector('#m1').setAttribute('cy', f.py(ata));
      el.querySelector('#m2').setAttribute('cx', x); el.querySelector('#m2').setAttribute('cy', pr(100 / ata));
      el.querySelector('#dr').innerHTML = `At <b>${d} m</b>: <b>${fmt(ata)} ata</b>. A breath of gas is <b>${fmt(100 / ata)}%</b> of its surface volume, and you use gas <b>${fmt(ata)}x</b> as fast as at the surface.`;
    };
    el.addEventListener('input', run); run();
  }

  function hydro(el, e) {
    const dens = e.data.densities, cols = [NS.c2, NS.c1, NS.c3, NS.c4];
    const W = 600, H = 320, m = { l: 62, r: 14, t: 14, b: 36 };
    const f = frame(W, H, m, 3000, 60000, [0, 500, 1000, 1500, 2000, 2500, 3000], [0, 10000, 20000, 30000, 40000, 50000, 60000], 'True vertical depth (m)', 'kPa');
    const on = dens.map(() => true);
    el.innerHTML = `<div class="chart"><svg viewBox="0 0 ${W} ${H}">${f.grid}
      ${dens.map((r, i) => `<line class="ln" data-i="${i}" x1="${f.px(0)}" y1="${f.py(0)}" x2="${f.px(3000)}" y2="${f.py(0.00981 * r * 3000)}" stroke-width="2.5" style="stroke:${cols[i]}"/>`).join('')}
      <line id="mk" y1="${m.t}" y2="${H - m.b}" style="stroke:var(--ink)" stroke-dasharray="4 3"/>
      ${dens.map((r, i) => `<circle class="dot" data-i="${i}" r="5" style="fill:${cols[i]}"/>`).join('')}</svg></div>
      <ul class="legend">${dens.map((r, i) => `<li><button type="button" data-i="${i}" aria-pressed="true"><i style="background:${cols[i]}"></i>${r} kg/m³</button></li>`).join('')}</ul>
      <label class="f" style="margin-top:10px">Depth: <b id="dv"></b> m<input id="ds" type="range" min="0" max="3000" step="50" value="1500"></label>
      <div class="out" id="dr"></div>`;
    const run = () => {
      const d = +el.querySelector('#ds').value, x = f.px(d);
      el.querySelector('#dv').textContent = d.toLocaleString('en-CA');
      const mk = el.querySelector('#mk'); mk.setAttribute('x1', x); mk.setAttribute('x2', x);
      let out = '';
      dens.forEach((r, i) => {
        const p = 0.00981 * r * d, line = el.querySelector(`.ln[data-i="${i}"]`), dot = el.querySelector(`.dot[data-i="${i}"]`);
        line.style.display = dot.style.display = on[i] ? '' : 'none';
        dot.setAttribute('cx', x); dot.setAttribute('cy', f.py(p));
        if (on[i]) out += `<div>${r} kg/m³: <b>${fmt(p)} kPa</b> (${fmt(p * 0.145038)} psi)</div>`;
      });
      el.querySelector('#dr').innerHTML = out || '<span class="empty">Turn a density back on.</span>';
    };
    el.addEventListener('input', run);
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('.legend button'); if (!b) return;
      const i = +b.dataset.i; on[i] = !on[i]; b.setAttribute('aria-pressed', String(on[i])); run();
    });
    run();
  }

  // Horizontal range bars (lactose). Slider marks rows entirely under, crossing, or over a limit.
  function lactose(el, e) {
    const rows = e.data.rows, max = 15;
    el.innerHTML = `<label class="f">Limit: <b id="lv"></b> g per 100 g<input id="ls" type="range" min="0" max="15" step="0.5" value="2"></label>
      <ul class="bars">${rows.map(([n, lo, hi], i) => `<li><button type="button" data-i="${i}" aria-pressed="false"><div class="l"><span>${esc(n)}</span><span>${lo} to ${hi} g</span></div>
        <div class="tr"><i class="solid" style="width:${lo / max * 100}%"></i><i class="rng" style="left:${lo / max * 100}%;width:${(hi - lo) / max * 100}%"></i><i class="lim"></i></div></button></li>`).join('')}</ul>
      <ul class="legend"><li><span><i style="background:var(--emerald-hi)"></i>all under limit</span></li><li><span><i style="background:var(--brass)"></i>range crosses limit</span></li><li><span><i style="background:var(--rose)"></i>all over limit</span></li></ul>
      <div class="out" id="lr">Tap a row.</div>`;
    const run = () => {
      const lim = +el.querySelector('#ls').value;
      el.querySelector('#lv').textContent = lim;
      $$(el, '.bars li').forEach((li, i) => {
        const [, lo, hi] = rows[i];
        li.className = hi <= lim ? 'k-ok' : lo > lim ? 'k-no' : 'k-mid';
        li.querySelector('.lim').style.left = lim / max * 100 + '%';
      });
    };
    el.addEventListener('input', run);
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('.bars button'); if (!b) return;
      $$(el, '.bars button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const [n, lo, hi] = rows[+b.dataset.i];
      el.querySelector('#lr').innerHTML = `<b>${esc(n)}</b>: ${lo} to ${hi} g of lactose per 100 g.`;
    });
    run();
  }

  // Temperature ladder with a probe reading.
  function ladder(el, e) {
    const rows = e.data.rows, lo = 120, hi = 210;
    el.innerHTML = `<label class="f">Probe reading: <b id="pv"></b> °F (<span id="pc"></span> °C)<input id="ps" type="range" min="${lo}" max="${hi}" step="1" value="150"></label>
      <ul class="bars">${rows.map(([n, t], i) => `<li><button type="button" data-i="${i}"><div class="l"><span>${esc(n)}</span><span>${t} °F</span></div>
        <div class="tr"><i class="solid" style="width:${(t - lo) / (hi - lo) * 100}%"></i></div></button></li>`).join('')}</ul>
      <div class="out" id="pr"></div>`;
    const run = () => {
      const p = +el.querySelector('#ps').value;
      el.querySelector('#pv').textContent = p; el.querySelector('#pc').textContent = fmt((p - 32) * 5 / 9);
      $$(el, '.bars li').forEach((li, i) => { li.className = p >= rows[i][1] ? 'k-ok' : 'k-mid'; });
      const reached = rows.filter((r) => p >= r[1]).map((r) => r[0]);
      el.querySelector('#pr').innerHTML = reached.length ? `Reached: <b>${esc(reached.join(', '))}</b>.` : 'Nothing reached yet.';
    };
    el.addEventListener('input', run); run();
  }

  // Tap drill picker with hole sizes drawn to scale.
  function tapdrill(el, e) {
    const rows = e.data.rows, big = Math.max(...rows.map((r) => r[2]));
    el.innerHTML = `<div class="tap">${rows.map(([t], i) => `<button type="button" data-i="${i}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
      <div class="chart" style="margin-top:10px"><svg viewBox="0 0 600 130"><g>${rows.map(([, , d], i) => {
        const cx = 60 + i * 80, r = d / big * 50;
        return `<circle class="hole" data-i="${i}" cx="${cx}" cy="62" r="${r}" fill="none" stroke-width="2" style="stroke:var(--brass)"/><text x="${cx}" y="126" text-anchor="middle">${d}</text>`;
      }).join('')}</g></svg></div><div class="out" id="tr">Pick a thread.</div>`;
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('.tap button'); if (!b) return;
      const i = +b.dataset.i, [t, pitch, drill] = rows[i];
      $$(el, '.tap button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $$(el, '.hole').forEach((h) => { const on = +h.dataset.i === i; h.style.fill = on ? 'var(--brass)' : 'none'; h.style.fillOpacity = on ? .35 : 0; });
      el.querySelector('#tr').innerHTML = `<b>${esc(t)}</b>: pitch ${pitch} mm, tap drill <b>${drill} mm</b>.`;
    });
  }

  const CHARTS = { pressure, hydro, lactose, ladder, tapdrill };

  // ---------- Calculators and converter ----------
  function calc(el, c) {
    el.innerHTML = `<div class="fields">${c.i.map((i) => `<label class="f">${esc(i.label)}${i.unit ? ' (' + esc(i.unit) + ')' : ''}<input type="number" step="any" data-k="${i.k}" value="${i.def}"></label>`).join('')}</div><div class="out"></div>`;
    const run = () => {
      const v = {}; $$(el, 'input').forEach((i) => { v[i.dataset.k] = parseFloat(i.value); });
      el.querySelector('.out').innerHTML = c.run(v).map((r) => `<div>${esc(r[0])}: <b>${esc(fmt(r[1]))}</b> ${esc(r[2])}</div>`).join('');
    };
    el.addEventListener('input', run); run();
  }

  function converter(el) {
    el.innerHTML = `<div class="row"><label class="f">Kind<select id="cc">${Object.keys(UNITS).map((k) => `<option>${esc(k)}</option>`).join('')}</select></label>
      <label class="f">Value<input id="cv" type="number" step="any" value="100"></label>
      <label class="f">From<select id="cf"></select></label><label class="f">To<select id="ct"></select></label></div>
      <div class="out" id="cr"></div>`;
    const $ = (id) => el.querySelector('#' + id);
    const conv = () => { $('cr').innerHTML = `<b>${esc(fmt(convert($('cc').value, parseFloat($('cv').value), $('cf').value, $('ct').value)))}</b> ${esc($('ct').value)}`; };
    const units = () => { const k = Object.keys(UNITS[$('cc').value]); [['cf', 0], ['ct', 1]].forEach(([id, i]) => { $(id).innerHTML = k.map((u, n) => `<option${n === i ? ' selected' : ''}>${esc(u)}</option>`).join(''); }); conv(); };
    el.addEventListener('input', (ev) => { if (ev.target.id === 'cc') units(); else conv(); });
    units();
  }


  // ---------- Logs: rows saved per account in the database ----------
  const NUMERIC = /\b(m|kg|bar|in|km|cost|score|putts|minutes|hours|spm|carry|total|weight|girth|length)\b/i;
  const LONG = /^(notes?|what happened|fix|action|verdict)$/i;
  const today = () => new Date().toLocaleDateString('en-CA');
  const csvCell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  function log(el, e) {
    const fields = (e.data && e.data.fields) || [];
    let rows = [], editing = null;
    el.innerHTML = `<div class="row logbar"><button type="button" class="btn" data-a="add">Add row</button><button type="button" class="btn" data-a="csv">Export CSV</button><span class="note" data-n></span></div>
      <form class="panel logform hidden" autocomplete="off"><div class="fields">${fields.map((f, i) => `<label class="f${LONG.test(f) ? ' wide' : ''}">${esc(f)}${LONG.test(f)
        ? `<textarea data-i="${i}" rows="2"></textarea>`
        : `<input data-i="${i}" type="${/^date$/i.test(f) ? 'date' : 'text'}"${NUMERIC.test(f) ? ' inputmode="decimal"' : ''}>`}</label>`).join('')}</div>
        <div class="row" style="margin-top:10px"><button type="submit" class="btn">Save</button><button type="button" class="btn ghost" data-a="cancel">Cancel</button><span class="note" data-m></span></div></form>
      <div class="loglist"><p class="empty">Loading...</p></div>`;
    const form = el.querySelector('form'), list = el.querySelector('.loglist'), count = el.querySelector('[data-n]'), fmsg = el.querySelector('[data-m]');
    const input = (i) => form.querySelector(`[data-i="${i}"]`);
    const draw = () => {
      count.textContent = rows.length ? rows.length + (rows.length === 1 ? ' row' : ' rows') : '';
      list.innerHTML = rows.length ? rows.map((r) => `<div class="logrow" data-id="${esc(r.id)}">
        ${fields.map((f) => { const v = (r.row || {})[f]; return v ? `<div><span class="lk">${esc(f)}</span> ${esc(v)}</div>` : ''; }).join('') || '<div class="empty">(empty)</div>'}
        <div class="row logact"><button type="button" class="btn ghost" data-a="edit">Edit</button><button type="button" class="btn ghost" data-a="del">Delete</button></div></div>`).join('')
        : '<p class="empty">Nothing logged yet.</p>';
    };
    const open = (r) => {
      editing = r ? r.id : null; fmsg.textContent = '';
      fields.forEach((f, i) => { input(i).value = r ? ((r.row || {})[f] || '') : (/^date$/i.test(f) ? today() : ''); });
      form.classList.remove('hidden'); if (fields.length) input(0).focus();
    };
    const close = () => { form.classList.add('hidden'); editing = null; };
    const load = async () => {
      try { rows = (await Samdw.rpc('almanac_log_list', { p_entry: e.id })) || []; draw(); }
      catch { list.innerHTML = '<p class="empty">Could not load this log. Close and reopen to retry.</p>'; }
    };
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const row = {}; fields.forEach((f, i) => { const v = input(i).value.trim(); if (v) row[f] = v; });
      if (!Object.keys(row).length) { fmsg.textContent = 'Fill in at least one field.'; return; }
      fmsg.textContent = 'Saving...';
      try {
        const r = await Samdw.rpc('almanac_log_save', { p_entry: e.id, p_id: editing, p_row: row });
        if (r && r.error) { fmsg.textContent = r.error; return; }
        close(); await load();
      } catch { fmsg.textContent = "Couldn't save. Try again."; }
    });
    el.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-a]'); if (!b) return;
      const a = b.dataset.a, id = b.closest('.logrow') && b.closest('.logrow').dataset.id, r = rows.find((x) => x.id === id);
      if (a === 'add') open(null);
      else if (a === 'cancel') close();
      else if (a === 'edit' && r) { open(r); form.scrollIntoView({ block: 'nearest' }); }
      else if (a === 'del' && r) {
        if (!confirm('Delete this row?')) return;
        try { await Samdw.rpc('almanac_log_delete', { p_id: id }); if (editing === id) close(); await load(); }
        catch { count.textContent = "Couldn't delete. Try again."; }
      } else if (a === 'csv') {
        if (!rows.length) { count.textContent = 'Nothing to export.'; return; }
        const text = [fields.map(csvCell).join(',')].concat(rows.map((x) => fields.map((f) => csvCell((x.row || {})[f])).join(','))).join('\r\n');
        const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
        const link = Object.assign(document.createElement('a'), { href: url, download: e.id.replace(/^[a-z]+-log-/, '') + '.csv' });
        document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });
    load();
  }

  // Mount the right widget for a diagram or log entry.
  function mount(el, e) {
    const d = e.data || {};
    if (e.type === 'log') log(el, e);
    else if (d.kind === 'hotspots') hotspots(el, e);
    else if (d.kind === 'pumpcards') pumpcards(el, e);
    else if (d.kind === 'wheel') wheel(el, e);
    else if (d.kind === 'chart' && CHARTS[d.chart]) CHARTS[d.chart](el, e);
    else el.innerHTML = '<p class="empty">No preview for this one.</p>';
  }

  window.AW = { esc, md, inline, fmt, mount, calc, converter };
})();
