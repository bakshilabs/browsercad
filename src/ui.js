// Small interface helpers: toasts, tooltips, context menus and a confirm dialog.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** Brief message at the bottom of the screen; action = [label, fn] adds a button (e.g. Undo). */
export function toast(msg, { action, ms = 3200, kind = '' } = {}) {
  const host = document.querySelector('#toasts');
  while (host.children.length >= 3) host.firstChild.remove();
  const t = el('div', 'toast ' + kind);
  t.append(el('span', '', msg));
  const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 180); };
  if (action) {
    const b = el('button', '', action[0]);
    b.addEventListener('click', () => { action[1](); close(); });
    t.append(b);
  }
  host.append(t);
  setTimeout(close, action ? Math.max(ms, 5000) : ms);
}

/** Remove every toast at once (a new tool or an undo makes the old messages stale). */
export function clearToasts() { document.querySelector('#toasts').replaceChildren(); }

/** Styled tooltips: every [title] becomes a tooltip with its "(X)" shortcut shown as a key cap. */
export function initTooltips() {
  const tip = document.querySelector('#tooltip');
  let timer = 0;
  const adopt = (node) => {
    const t = node.getAttribute('title');
    if (!t) return;
    node.dataset.tip = t;
    if (!node.getAttribute('aria-label') && !node.textContent.trim()) node.setAttribute('aria-label', t.replace(/\s*\([^)]*\)\s*$/, ''));
    node.removeAttribute('title');
  };
  document.querySelectorAll('[title]').forEach(adopt);
  let quietUntil = 0; // after a click the tip stays away, even if the control is redrawn under the pointer
  const hide = (e) => { clearTimeout(timer); tip.hidden = true; if (e?.type === 'pointerdown') quietUntil = performance.now() + 1200; };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const node = e.target.closest?.('[title], [data-tip]');
    if (!node || performance.now() < quietUntil) return hide();
    adopt(node);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const m = node.dataset.tip.match(/^(.*?)\s*\(([^)]{1,14})\)\s*$/);
      tip.textContent = '';
      tip.append(el('span', '', m ? m[1] : node.dataset.tip));
      if (m) for (const k of m[2].split('+')) tip.append(el('kbd', '', k.trim()));
      tip.hidden = false;
      const r = node.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      let x, y;
      if (node.closest('#rail, .levels')) { x = r.right + 8; y = r.top + r.height / 2 - h / 2; }
      else { x = r.left + r.width / 2 - w / 2; y = r.bottom + 8; if (y + h > innerHeight - 4) y = r.top - h - 8; }
      tip.style.left = Math.max(6, Math.min(x, innerWidth - w - 6)) + 'px';
      tip.style.top = Math.max(6, y) + 'px';
    }, 350);
  });
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'blur']) addEventListener(ev, hide, true);
}

/** Context menu at screen position; items = [label, fn, cls] or null for a divider. */
export function contextMenu(x, y, items) {
  const m = document.querySelector('#ctx');
  m.textContent = '';
  for (const it of items) {
    if (!it) { m.append(el('hr')); continue; }
    const b = el('button', it[2] || '', it[0]);
    if (it[3]) b.append(el('kbd', '', it[3]));
    b.addEventListener('click', () => { closeContextMenu(); it[1](); });
    m.append(b);
  }
  m.hidden = false;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px';
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px';
}
export function closeContextMenu() { document.querySelector('#ctx').hidden = true; }

/** Styled replacement for confirm(); resolves true when the action is confirmed. */
export function confirmDialog(title, text, okLabel = 'Delete') {
  const d = document.querySelector('#confirm');
  d.querySelector('.c-title').textContent = title;
  d.querySelector('.c-text').textContent = text;
  const ok = d.querySelector('.c-ok');
  ok.textContent = okLabel;
  return new Promise((resolve) => {
    const done = (v) => { d.close(); ok.onclick = null; d.querySelector('.c-cancel').onclick = null; d.oncancel = null; resolve(v); };
    ok.onclick = () => done(true);
    d.querySelector('.c-cancel').onclick = () => done(false);
    d.oncancel = () => done(false);
    d.showModal();
  });
}
