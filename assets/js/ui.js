// Gemeinsame Oberfläche: Kopfzeile, Navigation, Einblenden, Neigen, Magnet, Cursor, Scroll-Geschichte, Seitenwechsel.

import { reduced, fine, clamp, onScroll, onFrame, progress, onceVisible, split, lerp } from './core.js';

export function initHeader() {
  const top = document.querySelector('[data-top]');
  if (!top) return;
  let lastY = scrollY;
  onScroll((y) => {
    top.classList.toggle('is-scrolled', y > 24);
    const down = y > lastY + 4 && y > 220;
    const up = y < lastY - 4;
    if (down) top.classList.add('is-hidden');
    if (up || y < 220) top.classList.remove('is-hidden');
    lastY = y;
  });
  top.addEventListener('focusin', () => top.classList.remove('is-hidden'));
}

export function initNavi() {
  const btn = document.querySelector('[data-navi-toggle]');
  const navi = document.querySelector('[data-navi]');
  if (!btn || !navi) return;
  const root = document.documentElement;
  let opener = null;
  const set = (open) => {
    btn.setAttribute('aria-expanded', String(open));
    btn.querySelector('.top__burger-label').textContent = open ? 'Schließen' : 'Menü';
    root.classList.toggle('navi-open', open);
    if (open) {
      opener = document.activeElement;
      navi.hidden = false;
      requestAnimationFrame(() => navi.classList.add('is-open'));
      navi.querySelector('a')?.focus({ preventScroll: true });
    } else {
      navi.classList.remove('is-open');
      setTimeout(() => { if (!navi.classList.contains('is-open')) navi.hidden = true; }, reduced ? 0 : 520);
      opener?.focus?.({ preventScroll: true });
    }
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  navi.addEventListener('click', (e) => { if (e.target.closest('a, [data-order-open]')) set(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') set(false);
    // Fokus im offenen Menü halten
    if (e.key === 'Tab' && btn.getAttribute('aria-expanded') === 'true') {
      const f = [btn, ...navi.querySelectorAll('a, button')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
}

export function initReveal() {
  document.querySelectorAll('[data-split]').forEach(split);
  const els = [...document.querySelectorAll('[data-reveal], [data-split]')];
  if (reduced) { els.forEach((el) => el.classList.add('is-in')); return; }
  onceVisible(els, (el) => el.classList.add('is-in'));
}

export function initTilt() {
  if (!fine || reduced) return;
  document.querySelectorAll('[data-tilt]').forEach((card) => {
    let raf = 0, tx = 0, ty = 0;
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width;
      ty = (e.clientY - r.top) / r.height;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        card.style.setProperty('--ry', `${((tx - 0.5) * 12).toFixed(2)}deg`);
        card.style.setProperty('--rx', `${((0.5 - ty) * 10).toFixed(2)}deg`);
        card.style.setProperty('--gx', `${(tx * 100).toFixed(1)}%`);
        card.style.setProperty('--gy', `${(ty * 100).toFixed(1)}%`);
      });
    });
    card.addEventListener('pointerleave', () => { ['--rx', '--ry'].forEach((p) => card.style.removeProperty(p)); });
  });
}

export function initMagnet() {
  if (!fine || reduced) return;
  document.querySelectorAll('[data-magnet]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${((e.clientX - r.left - r.width / 2) * 0.22).toFixed(1)}px`);
      el.style.setProperty('--my', `${((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1)}px`);
    });
    el.addEventListener('pointerleave', () => { el.style.removeProperty('--mx'); el.style.removeProperty('--my'); });
  });
}

/** Glimmender Punkt als Cursor-Begleiter, wird über Bedienelementen größer */
export function initCursor() {
  if (!fine || reduced) return;
  const dot = document.createElement('div');
  dot.className = 'ember';
  dot.setAttribute('aria-hidden', 'true');
  document.body.append(dot);
  let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y, on = false;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY;
    if (!on) { on = true; cx = x; cy = y; dot.classList.add('is-on'); }
    const t = e.target.closest?.('a, button, label, [data-canvas], input, select, textarea');
    dot.classList.toggle('is-hot', !!t && !t.matches('[data-canvas]'));
    dot.classList.toggle('is-grab', !!t && t.matches('[data-canvas]'));
  }, { passive: true });
  document.addEventListener('pointerleave', () => { on = false; dot.classList.remove('is-on'); });
  onFrame(() => {
    cx = lerp(cx, x, 0.22); cy = lerp(cy, y, 0.22);
    dot.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
  });
}

/** Klebende Scroll-Geschichte: Zeilen leuchten Wort für Wort auf, Bild zoomt */
export function initStory() {
  const el = document.querySelector('[data-story]');
  if (!el) return;
  const words = [...el.querySelectorAll('[data-story-text] .wd')];
  const media = el.querySelector('[data-story-media]');
  const steps = [...el.querySelectorAll('[data-story-step]')];
  if (reduced) { el.classList.add('is-static'); words.forEach((w) => w.classList.add('is-lit')); return; }
  onScroll(() => {
    const p = progress(el);
    const n = Math.floor(clamp(p / 0.8) * words.length);
    words.forEach((w, i) => w.classList.toggle('is-lit', i < n));
    el.style.setProperty('--p', p.toFixed(4));
    if (media) media.style.setProperty('--z', (1.18 - p * 0.18).toFixed(4));
    steps.forEach((s, i) => s.classList.toggle('is-on', p > (i + 0.5) / (steps.length + 1)));
  });
}

/** Horizontale Galerie: vertikales Scrollen schiebt die Karten seitwärts, mit Perspektive */
export function initRail() {
  const el = document.querySelector('[data-rail]');
  if (!el) return;
  const track = el.querySelector('[data-rail-track]');
  if (reduced || matchMedia('(max-width: 760px)').matches) { el.classList.add('is-static'); return; }
  const cards = [...track.children];
  onScroll(() => {
    const p = progress(el);
    const max = track.scrollWidth - innerWidth + 80;
    track.style.transform = `translate3d(${(-p * max).toFixed(1)}px, 0, 0)`;
    const mid = innerWidth / 2;
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      const d = clamp((r.left + r.width / 2 - mid) / innerWidth, -1, 1);
      c.style.setProperty('--d', d.toFixed(3));
    }
  });
}

/** Seitenwechsel: Glut wischt über den Bildschirm */
export function initTransitions() {
  const veil = document.querySelector('[data-veil]');
  if (!veil || reduced) { veil?.remove(); return; }
  document.documentElement.classList.add('is-entering');
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('is-entering')));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
    if (/^(tel|mailto):/.test(a.href)) return;
    e.preventDefault();
    document.documentElement.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, 420);
  });
  addEventListener('pageshow', (e) => { if (e.persisted) document.documentElement.classList.remove('is-leaving'); });
}
