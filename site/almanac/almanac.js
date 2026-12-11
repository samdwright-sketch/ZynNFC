/* Evan's Almanac: signed-in check, data load, hash-routed pages, search.
   Routes: #/  home, #/s/<section>, #/s/<section>/<category>, and
   #/s/<section>/<category>/<entry> (opens and scrolls to that entry). */
(() => {
  'use strict';
  const { esc, md, mount, calc, converter } = window.AW;
  const $ = (id) => document.getElementById(id);
  const show = (el, on) => el.classList.toggle('hidden', !on);

  const CATS = [
    { id: 'diagrams', label: 'Diagrams and charts', icon: '📐' },
    { id: 'guides', label: 'Guides', icon: '📘' },
    { id: 'rules', label: 'Rules of thumb', icon: '📏' },
    { id: 'calcs', label: 'Calculators', icon: '🧮' },
    { id: 'logs', label: 'Logs', icon: '📓' },
    { id: 'glossary', label: 'Glossary', icon: '🔤' },
  ];
  const PINNED = [
    { icon: '📈', name: 'Pump cards', to: 's/patch/diagrams/patch-diagram-pump-cards' },
    { icon: '🎡', name: 'Pump-rate wheel', to: 's/patch/diagrams/patch-diagram-pump-wheel' },
    { icon: '🌡️', name: 'Temperature ladder', to: 's/grill/diagrams/grill-diagram-temp-ladder' },
  ];
  const TYPE_CAT = { diagram: 'diagrams', guide: 'guides', rule: 'rules', glossary: 'glossary', log: 'logs' };

  let sections = [];
  const secById = (id) => sections.find((s) => s.id === id);
  const catItems = (s, cat) => cat === 'calcs'
    ? CALCS.filter((c) => c.s === s.id)
    : s.entries.filter((e) => TYPE_CAT[e.type] === cat);
  const catsOf = (s) => CATS.map((c) => ({ ...c, n: catItems(s, c.id).length })).filter((c) => c.n);

  // ---------- Pieces ----------
  const tile = (href, icon, name, count) => `<a class="t" href="#/${href}"><span class="ic">${esc(icon)}</span><span class="tn">${esc(name)}</span>${count ? `<span class="tc">${count}</span>` : ''}</a>`;
  const src = (e) => e.source_url ? `<div class="src"><a href="${esc(e.source_url)}" target="_blank" rel="noopener">Source</a>${e.checked_on ? `, checked ${esc(e.checked_on)}` : ''}</div>` : '';

  function homeView() {
    return `<details class="item"><summary>Converter</summary><div class="c" id="conv"></div></details>
      <h3 class="grp">Pinned</h3><div class="grid">${PINNED.map((p) => tile(p.to, p.icon, p.name)).join('')}</div>
      <h3 class="grp">Sections</h3><div class="grid">${sections.map((s) => tile('s/' + s.id, s.icon, s.title, catsOf(s).reduce((a, c) => a + c.n, 0))).join('')}</div>`;
  }

  function sectionView(s) {
    return (s.banner ? `<p class="banner">${esc(s.banner)}</p>` : '') + (s.blurb ? `<p class="blurb">${esc(s.blurb)}</p>` : '') +
      `<div class="grid">${catsOf(s).map((c) => tile(`s/${s.id}/${c.id}`, c.icon, c.label, c.n)).join('')}</div>`;
  }

  function itemHtml(e, cat) {
    if (cat === 'guides') return `<details class="item" data-eid="${esc(e.id)}"><summary>${esc(e.title)}</summary><div class="c">${md(e.body)}${src(e)}</div></details>`;
    if (cat === 'glossary') return `<details class="item" data-eid="${esc(e.id)}"><summary>${esc(e.title)}</summary><div class="c">${md(e.body)}${src(e)}</div></details>`;
    if (cat === 'diagrams') return `<details class="item" data-eid="${esc(e.id)}" data-mount><summary>${esc(e.title)}</summary><div class="c">${e.body ? `<p class="note" style="margin-bottom:10px">${esc(e.body)}</p>` : ''}<div class="w"></div>${src(e)}</div></details>`;
    if (cat === 'logs') return `<details class="item" data-eid="${esc(e.id)}" data-mount><summary>${esc(e.title)}</summary><div class="c"><div class="w"></div></div></details>`;
    return '';
  }

  function categoryView(s, cat) {
    const banner = s.banner ? `<p class="banner">${esc(s.banner)}</p>` : '';
    if (cat === 'rules') return banner + `<div class="win"><ul class="rules">${catItems(s, 'rules').map((e) => `<li data-eid="${esc(e.id)}">${AW.inline(e.title)}</li>`).join('')}</ul></div>`;
    if (cat === 'calcs') return banner + catItems(s, 'calcs').map((c) => `<details class="item" data-eid="calc-${esc(c.id)}" data-calc="${esc(c.id)}"><summary>${esc(c.title)}</summary><div class="c"><div class="w"></div></div></details>`).join('');
    return banner + catItems(s, cat).map((e) => itemHtml(e, cat)).join('');
  }

  // Build a widget the first time its panel opens.
  function wire(view) {
    view.addEventListener('toggle', (ev) => {
      const d = ev.target; if (!d.open || d.dataset.ready) return;
      d.dataset.ready = '1';
      const w = d.querySelector('.w');
      if (d.dataset.calc) calc(w, CALCS.find((c) => c.id === d.dataset.calc));
      else if ('mount' in d.dataset) { const e = allEntries.find((x) => x.id === d.dataset.eid); mount(w, e); }
      else if (d.querySelector('#conv')) converter(d.querySelector('#conv'));
    }, true);
  }

  // ---------- Search ----------
  let allEntries = [], index = [];
  function buildIndex() {
    allEntries = sections.flatMap((s) => s.entries);
    index = [];
    for (const s of sections) {
      for (const e of s.entries) {
        const cat = TYPE_CAT[e.type]; if (!cat) continue;
        const cl = CATS.find((c) => c.id === cat).label;
        index.push({ to: `s/${s.id}/${cat}/${e.id}`, title: e.title, sub: `${cl} · ${s.title}`,
          hay: [e.title, e.body, (e.tags || []).join(' '), s.title, cl].join(' ').toLowerCase() });
      }
      for (const c of CALCS.filter((x) => x.s === s.id)) {
        index.push({ to: `s/${s.id}/calcs/calc-${c.id}`, title: c.title, sub: `Calculators · ${s.title}`,
          hay: [c.title, c.i.map((i) => i.label).join(' '), 'calculator', s.title].join(' ').toLowerCase() });
      }
    }
    index.push({ to: '', title: 'Converter', sub: 'Home', hay: 'converter units convert ' + Object.keys(UNITS).join(' ').toLowerCase() });
  }
  function search(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return index.filter((r) => words.every((w) => r.hay.includes(w))).slice(0, 30);
  }
  function renderResults() {
    const q = $('q').value.trim(), box = $('results');
    if (!q) return show(box, false);
    const hits = search(q);
    box.innerHTML = hits.length ? hits.map((r) => `<a href="#/${esc(r.to)}">${esc(r.title)}<small>${esc(r.sub)}</small></a>`).join('') : '<div class="none">No matches.</div>';
    show(box, true);
  }

  // ---------- Routing ----------
  let upTo = null;
  function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    const view = $('view');
    $('q').value = ''; show($('results'), false);
    let html = '', crumb = '', all = false;
    if (parts[0] === 's' && secById(parts[1])) {
      const s = secById(parts[1]), cat = CATS.find((c) => c.id === parts[2]) && catItems(s, parts[2]).length ? parts[2] : null;
      if (!cat) { html = sectionView(s); crumb = s.title; upTo = ''; }
      else { html = categoryView(s, cat); crumb = `<small>${esc(s.title)} /</small> ${esc(CATS.find((c) => c.id === cat).label)}`; upTo = 's/' + s.id; all = cat !== 'rules'; }
    } else { html = homeView(); crumb = "Evan's Almanac"; upTo = null; }
    view.innerHTML = html; $('crumb').innerHTML = crumb;
    show($('fabAll'), all);
    // Deep link or a lone panel: open and scroll to it.
    const target = parts[3] && view.querySelector(`[data-eid="${CSS.escape(parts[3])}"]`);
    const items = view.querySelectorAll('details.item');
    if (target) {
      if (target.tagName === 'DETAILS') target.open = true;
      target.classList.add('hit'); target.scrollIntoView({ block: 'center' });
    } else if (items.length === 1 && parts[0] === 's') items[0].open = true;
    window.scrollTo(0, 0);
    if (target) target.scrollIntoView({ block: 'center' });
  }

  $('up').addEventListener('click', () => { if (upTo == null) location.href = '../hub/'; else location.hash = '#/' + upTo; });
  $('q').addEventListener('input', renderResults);
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('q').value = ''; renderResults(); } });
  document.addEventListener('click', (e) => { if (!e.target.closest('#results, #q')) show($('results'), false); });
  $('results').addEventListener('click', (e) => { if (e.target.closest('a')) setTimeout(() => { $('q').value = ''; show($('results'), false); }, 0); });
  $('fabTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  $('fabAll').addEventListener('click', () => {
    const ds = [...$('view').querySelectorAll('details.item')], anyClosed = ds.some((d) => !d.open);
    ds.forEach((d) => { d.open = anyClosed; });
  });
  window.addEventListener('scroll', () => show($('fabTop'), window.scrollY > 500 && !$('nav').classList.contains('hidden')), { passive: true });
  window.addEventListener('hashchange', route);

  const say = (t) => { $('statusMsg').textContent = t; show($('status'), true); show($('view'), false); show($('nav'), false); };

  (async () => {
    // Signed-in only: anyone else signs in on the hub and comes back here.
    if (!(await Samdw.online)) return say("Can't connect right now. Try again in a moment.");
    if (!(await Samdw.session())) return location.replace('../hub/?next=' + encodeURIComponent(location.href));
    let data = null;
    try { data = await Samdw.rpc('almanac_get', {}, 20000); }
    catch (e) { return say(/404/.test(e.message) ? 'Not set up yet.' : "Couldn't load. Try again in a moment."); }
    if (!data) return say('This page is private.');
    sections = data.sections || [];
    buildIndex();
    show($('status'), false); show($('nav'), true); show($('view'), true);
    wire($('view'));
    route();
  })();
})();
