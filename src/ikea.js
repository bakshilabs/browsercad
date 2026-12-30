// The full IKEA catalogue: thousands of models kept in cloud storage. Only a small index is
// fetched up front; a model and its pictures are fetched when it is first used.
import { CATALOG, registerIkea } from './catalog.js';

const RECENT = 'browsercad.ikea.recent';
let index = null, loading = null;

const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) ?? []; } catch { return []; } };

/** Fetch the index once and make every model in it placeable. Resolves to the rows, or [] where there is none. */
export function loadIkea() {
  loading ??= fetch(new URL('lib/ikea-index.json', document.baseURI)).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((rows) => {
    index = rows.map(([no, name, cat, sub, w, d, h]) => ({ no, name, cat, sub, w, d, h, type: 'm_ikea_' + no, text: `${name} ${cat} ${sub} ${no}`.toLowerCase() }));
    for (const m of index) registerIkea(m);
    for (const type of recent()) if (CATALOG[type]) CATALOG[type].hidden = false;
    return index;
  });
  return loading;
}

/** Remember a model that was picked, so it is listed in the main library from now on. */
export function useIkea(type) {
  if (CATALOG[type]) CATALOG[type].hidden = false;
  try { localStorage.setItem(RECENT, JSON.stringify([type, ...recent().filter((t) => t !== type)].slice(0, 40))); } catch { /* private browsing */ }
}

/** The catalogue window. `pick(type)` is called with the chosen model. */
export async function showIkea(pick) {
  let dlg = document.getElementById('ikea-dlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'ikea-dlg';
    dlg.innerHTML = `<header><h2>IKEA catalogue</h2><input type="search" placeholder="Search by name, type, colour or article number" aria-label="Search the IKEA catalogue"><button class="close" aria-label="Close">✕</button></header>
      <div class="body"><nav aria-label="Categories"></nav><section><div class="chips subs"></div><p class="count"><span></span><label><input type="checkbox" checked> Hide small parts and accessories</label></p><div class="lib grid"></div><div class="more"></div></section></div>`;
    document.body.appendChild(dlg);
    dlg.querySelector('.close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  const $ = (s) => dlg.querySelector(s);
  const grid = $('.grid'), nav = $('nav'), subs = $('.subs'), search = $('header input'), count = $('.count span'), small = $('.count input'), more = $('.more');
  grid.textContent = ''; nav.textContent = ''; subs.textContent = ''; search.value = '';
  count.textContent = 'Loading the catalogue…';
  if (!dlg.open) dlg.showModal();
  const rows = await loadIkea();
  if (!rows.length) { count.textContent = 'The catalogue could not be loaded. Check the connection and try again.'; loading = null; return; }

  const state = { cat: '', sub: '', shown: 0, list: [] };
  const tally = (items, key) => { const m = new Map(); for (const r of items) m.set(r[key], (m.get(r[key]) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const card = (m) => {
    const b = document.createElement('button');
    b.title = `${m.name} · ${m.no} · ${m.w} × ${m.d} m, ${m.h} m high`;
    const pic = Object.assign(document.createElement('div'), { className: 'pic' });
    const img = Object.assign(document.createElement('img'), { loading: 'lazy', alt: '', draggable: false });
    img.src = new URL(`lib/ikea_${m.no}.thumb.webp`, document.baseURI).href;
    pic.appendChild(img);
    const cap = Object.assign(document.createElement('div'), { className: 'cap', textContent: m.name.replace(/^IKEA /, '') });
    cap.appendChild(Object.assign(document.createElement('small'), { textContent: `${m.w.toFixed(2)} × ${m.d.toFixed(2)} m` }));
    b.append(pic, cap);
    b.addEventListener('click', () => { useIkea(m.type); dlg.close(); pick(m.type); });
    return b;
  };
  const grow = () => {
    const next = state.list.slice(state.shown, state.shown + 60);
    grid.append(...next.map(card));
    state.shown += next.length;
    more.hidden = state.shown >= state.list.length;
  };
  const render = () => {
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    // Fittings, boxes and the like are under 30 cm in every direction; a search still finds them.
    const base = small.checked && !words.length ? rows.filter((r) => Math.max(r.w, r.d, r.h) >= 0.3) : rows;
    const found = words.length ? base.filter((r) => words.every((w) => r.text.includes(w))) : base;
    nav.textContent = '';
    for (const [name, n] of [['', found.length], ...tally(found, 'cat')]) {
      const b = Object.assign(document.createElement('button'), { className: name === state.cat ? 'active' : '' });
      b.append(name || 'Everything', Object.assign(document.createElement('small'), { textContent: n.toLocaleString() }));
      b.addEventListener('click', () => { state.cat = name; state.sub = ''; render(); });
      nav.appendChild(b);
    }
    const inCat = state.cat ? found.filter((r) => r.cat === state.cat) : found;
    subs.textContent = '';
    if (state.cat) for (const [name, n] of [['', inCat.length], ...tally(inCat, 'sub')]) {
      const b = Object.assign(document.createElement('button'), { className: name === state.sub ? 'active' : '', textContent: `${name || 'All'} ${n}` });
      b.addEventListener('click', () => { state.sub = name; render(); });
      subs.appendChild(b);
    }
    state.list = state.sub ? inCat.filter((r) => r.sub === state.sub) : inCat;
    state.shown = 0;
    grid.textContent = '';
    grid.parentElement.scrollTop = 0;
    count.textContent = state.list.length ? `${state.list.length.toLocaleString()} models · choose one, then click the plan to place it` : 'Nothing matches. Try fewer or different words.';
    grow();
  };
  search.oninput = render;
  small.onchange = render;
  new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) grow(); }, { root: grid.parentElement, rootMargin: '600px' }).observe(more);
  render();
  search.focus();
}
