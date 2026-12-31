// The full IKEA catalogue: thousands of models kept in cloud storage. Only a small index is
// fetched up front; a model and its pictures are fetched when it is first used.
import { CATALOG, registerIkea } from './catalog.js';
import { forgetModel } from './models3d.js';
import { fmtDims, fmtLen } from './units.js';

const RECENT = 'browsercad.ikea.recent';
let loading = null, tries = 0;

const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) ?? []; } catch { return []; } };
/** Lower case, without accents or punctuation, so "poang" finds POÄNG and "billy," finds BILLY. */
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9.+-]+/g, ' ').trim();

/** Fetch the index once and make every model in it placeable. Resolves to the rows, or [] where there is none. */
export function loadIkea() {
  loading ??= fetch(new URL('lib/ikea-index.json', document.baseURI)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((rows) => {
    const index = rows.map(([no, name, cat, sub, w, d, h, turn]) => ({ no, name, cat, sub, w, d, h, turn, type: 'm_ikea_' + no, key: plain(name), text: plain(`${name} ${cat} ${sub}`) + ' ' + no }));
    for (const m of index) {
      // A project opened before the index arrived may hold this model unturned.
      if (m.turn && CATALOG[m.type]?.stub) forgetModel('ikea_' + m.no);
      registerIkea(m);
    }
    for (const type of recent()) if (CATALOG[type]) CATALOG[type].hidden = false;
    return index;
  }).catch(() => { loading = null; return []; });
  return loading;
}

/** At start-up: load the index, trying again a few times if the connection drops. */
export async function startIkea() {
  for (;;) {
    const rows = await loadIkea();
    if (rows.length || ++tries > 3) return rows;
    await new Promise((ok) => setTimeout(ok, 6000 * tries));
  }
}

/** Remember a model that was picked, so it is listed in the main library from now on. */
export function useIkea(type) {
  if (CATALOG[type]) CATALOG[type].hidden = false;
  try { localStorage.setItem(RECENT, JSON.stringify([type, ...recent().filter((t) => t !== type)].slice(0, 40))); } catch { /* private browsing */ }
}

// One window, built once; `open` holds what the current showing needs.
let dlg = null, open = null;

function build() {
  dlg = document.createElement('dialog');
  dlg.id = 'ikea-dlg';
  dlg.innerHTML = `<header><h2>IKEA catalogue</h2><input type="search" placeholder="Search by name, type, colour or article number" aria-label="Search the IKEA catalogue"><button class="close" aria-label="Close">✕</button></header>
    <div class="body"><nav aria-label="Categories"></nav><section><div class="chips subs"></div><p class="count"><span></span><label><input type="checkbox" checked> Hide small parts and accessories</label></p><div class="lib grid"></div><div class="more"></div></section></div>`;
  document.body.appendChild(dlg);
  const search = dlg.querySelector('header input');
  dlg.querySelector('.close').addEventListener('click', () => dlg.close());
  // Close on a click that both starts and ends on the backdrop (not a drag out of the search box).
  let downOnBackdrop = false;
  dlg.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && downOnBackdrop) dlg.close(); });
  // Esc first clears a search, then closes.
  dlg.addEventListener('cancel', (e) => { if (search.value) { e.preventDefault(); search.value = ''; open?.render(); } });
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { e.preventDefault(); search.value = ''; open?.render(); } });
  search.addEventListener('input', () => open?.render());
  search.addEventListener('search', () => open?.render());
  dlg.querySelector('.count input').addEventListener('change', () => open?.render());
  new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) open?.grow(); }, { root: dlg.querySelector('section'), rootMargin: '600px' }).observe(dlg.querySelector('.more'));
}

/** The catalogue window. `pick(type)` is called with the chosen model; `query` starts the search. */
export async function showIkea(pick, query = '') {
  if (!dlg) build();
  const $ = (s) => dlg.querySelector(s);
  const grid = $('.grid'), nav = $('nav'), subs = $('.subs'), search = $('header input'), count = $('.count span'), small = $('.count input'), more = $('.more');
  open = null;
  grid.textContent = ''; nav.textContent = ''; subs.textContent = ''; search.value = query; small.checked = true;
  count.textContent = 'Loading the catalogue…';
  if (!dlg.open) dlg.showModal();
  search.focus();
  const rows = await loadIkea();
  if (!rows.length) { count.textContent = 'The catalogue could not be loaded. Check the connection, close this window and try again.'; return; }

  const state = { cat: '', sub: '', shown: 0, list: [] };
  const tally = (items, key) => { const m = new Map(); for (const r of items) m.set(r[key], (m.get(r[key]) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const card = (m) => {
    const b = document.createElement('button');
    b.title = `${m.name} · ${m.no.replace(/^(\d{3})(\d{3})(\d\d)$/, '$1.$2.$3')} · ${fmtDims(m.w, m.d)}, ${fmtLen(m.h)} high`;
    const pic = Object.assign(document.createElement('div'), { className: 'pic' });
    const img = Object.assign(document.createElement('img'), { loading: 'lazy', alt: '', draggable: false });
    const src = new URL(`lib/ikea_${m.no}.thumb.webp`, document.baseURI).href;
    // A picture that fails is tried once more, then left out rather than shown broken.
    img.addEventListener('error', () => { if (img.dataset.again) img.remove(); else { img.dataset.again = 1; setTimeout(() => { img.src = src + '?r=1'; }, 1500); } });
    img.src = src;
    pic.appendChild(img);
    const cap = Object.assign(document.createElement('div'), { className: 'cap', textContent: m.name.replace(/^IKEA /, '') });
    cap.appendChild(Object.assign(document.createElement('small'), { textContent: fmtDims(m.w, m.d) }));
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
    // An article number can be typed with its dots.
    const words = plain(search.value).split(' ').filter(Boolean).map((w) => (/^[\d.]+$/.test(w) ? w.replace(/\./g, '') : w));
    const digits = words.every((w) => /^\d+$/.test(w)) ? words.join('') : '';
    // Fittings, boxes and the like are under 30 cm in every direction; a search still finds them.
    small.disabled = words.length > 0;
    small.parentElement.classList.toggle('off', small.disabled);
    const base = small.checked && !words.length ? rows.filter((r) => Math.max(r.w, r.d, r.h) >= 0.3) : rows;
    let found = base;
    if (words.length) {
      found = base.filter((r) => words.every((w) => r.text.includes(w)) || (digits.length >= 5 && r.no.includes(digits)));
      // Names that match come before models found only through their category.
      const inName = (r) => (words.every((w) => r.key.includes(w)) ? 0 : 1);
      found = found.map((r, i) => [inName(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
    }
    // A category the search has emptied gives way to everything.
    if (state.cat && !found.some((r) => r.cat === state.cat)) { state.cat = ''; state.sub = ''; }
    nav.textContent = '';
    for (const [name, n] of [['', found.length], ...tally(found, 'cat')]) {
      const b = Object.assign(document.createElement('button'), { className: name === state.cat ? 'active' : '' });
      b.append(name || 'Everything', Object.assign(document.createElement('small'), { textContent: n.toLocaleString() }));
      b.addEventListener('click', () => { state.cat = name; state.sub = ''; render(); });
      nav.appendChild(b);
    }
    const inCat = state.cat ? found.filter((r) => r.cat === state.cat) : found;
    if (state.sub && !inCat.some((r) => r.sub === state.sub)) state.sub = '';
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
    const n = state.list.length;
    count.textContent = n ? `${n.toLocaleString()} model${n === 1 ? '' : 's'} · choose one, then click the plan to place it` : 'Nothing matches. Try fewer or different words.';
    grow();
  };
  open = { render, grow };
  render();
}
