// Speisekarte: Sprungleiste mit aktiver Kategorie, Suche, Filter Vegetarisch, Kennzeichnung ein-/ausblenden.

import { onScroll } from './core.js';

export function initKarte() {
  const root = document.querySelector('[data-karte]');
  if (!root) return;
  const chips = [...document.querySelectorAll('[data-chip]')];
  const cats = [...root.querySelectorAll('[data-cat]')];
  const search = document.querySelector('[data-search]');
  const veg = document.querySelector('[data-veg]');
  const codes = document.querySelector('[data-codes]');
  const empty = root.querySelector('[data-none]');
  const count = document.querySelector('[data-hits]');
  const bar = document.querySelector('[data-chips]');

  // aktive Kategorie hervorheben und Chip in Sicht schieben
  let active = '';
  onScroll(() => {
    const y = innerHeight * 0.3;
    let cur = cats[0]?.dataset.cat;
    for (const c of cats) { if (!c.hidden && c.getBoundingClientRect().top < y) cur = c.dataset.cat; }
    if (cur === active) return;
    active = cur;
    for (const ch of chips) {
      const on = ch.dataset.chip === cur;
      ch.classList.toggle('is-active', on);
      if (on) {
        ch.setAttribute('aria-current', 'true');
        const r = ch.getBoundingClientRect(), br = bar.getBoundingClientRect();
        if (r.left < br.left || r.right > br.right) bar.scrollTo({ left: ch.offsetLeft - 16, behavior: 'smooth' });
      } else ch.removeAttribute('aria-current');
    }
  });

  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
  function filter() {
    const q = norm(search?.value.trim() || '');
    const onlyVeg = !!veg?.checked;
    let hits = 0;
    for (const c of cats) {
      let n = 0;
      for (const d of c.querySelectorAll('.dish')) {
        const ok = (!q || norm(d.dataset.search).includes(q) || d.dataset.no === q.replace(/^0+/, '') || d.dataset.no === q) && (!onlyVeg || d.hasAttribute('data-veg'));
        d.hidden = !ok;
        if (ok) n++;
      }
      c.hidden = n === 0;
      hits += n;
      const chip = chips.find((ch) => ch.dataset.chip === c.dataset.cat);
      if (chip) { chip.hidden = n === 0; chip.querySelector('[data-chip-n]').textContent = n; }
    }
    if (empty) empty.hidden = hits > 0;
    if (count) count.textContent = q || onlyVeg ? `${hits} ${hits === 1 ? 'Treffer' : 'Treffer'}` : '';
  }
  search?.addEventListener('input', filter);
  veg?.addEventListener('change', filter);
  codes?.addEventListener('change', () => root.classList.toggle('show-codes', codes.checked));
  root.classList.toggle('show-codes', !!codes?.checked);

  // Sprung per Chip: weich, Fokus auf Überschrift
  for (const ch of chips) {
    ch.addEventListener('click', (e) => {
      const t = document.getElementById(ch.dataset.chip);
      if (!t) return;
      e.preventDefault();
      t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      history.replaceState(null, '', `#${ch.dataset.chip}`);
      t.querySelector('h2')?.focus({ preventScroll: true });
    });
  }
  // Sprung auf ein Gericht (z. B. aus dem Food Builder): kurz hervorheben
  const hl = () => {
    const el = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (el?.classList.contains('dish')) { el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash'); }
  };
  addEventListener('hashchange', hl);
  setTimeout(hl, 500);
}
