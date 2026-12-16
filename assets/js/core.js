// Kleine Helfer, die alle Module teilen. Keine Abhängigkeiten.

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeIn = (t) => t * t * t;

/* ---------- ein gemeinsamer Scroll-Takt ---------- */
const scrollers = new Set();
let queued = false;
let lastY = window.scrollY;
export let velocity = 0;
function runScroll() {
  queued = false;
  const y = window.scrollY;
  velocity = y - lastY;
  lastY = y;
  for (const fn of scrollers) fn(y);
}
function queue() {
  if (!queued) { queued = true; requestAnimationFrame(runScroll); }
}
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
/** fn(scrollY) läuft bei jedem Scroll-Frame und einmal sofort */
export function onScroll(fn) {
  scrollers.add(fn);
  queue();
  return () => scrollers.delete(fn);
}

/* ---------- ein gemeinsamer Animations-Takt ---------- */
const tickers = new Set();
let running = false;
let last = 0;
function tick(t) {
  const dt = Math.min(64, t - (last || t));
  last = t;
  for (const fn of tickers) fn(t, dt);
  if (tickers.size) requestAnimationFrame(tick);
  else { running = false; last = 0; }
}
/** fn(time, dt) läuft jeden Frame, bis die zurückgegebene Funktion aufgerufen wird */
export function onFrame(fn) {
  tickers.add(fn);
  if (!running) { running = true; requestAnimationFrame(tick); }
  return () => tickers.delete(fn);
}

/** Fortschritt 0…1 eines hohen Abschnitts mit klebendem Inhalt */
export function progress(el) {
  const r = el.getBoundingClientRect();
  const span = r.height - innerHeight;
  return span > 0 ? clamp(-r.top / span) : 0;
}

/** Einmal auslösen, sobald sichtbar */
export function onceVisible(els, cb, opts = { rootMargin: '0px 0px -12% 0px', threshold: 0.12 }) {
  if (!('IntersectionObserver' in window)) { els.forEach(cb); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { io.unobserve(e.target); cb(e.target); }
    }
  }, opts);
  els.forEach((el) => io.observe(el));
}

/** Sichtbarkeit verfolgen (für Szenen, die außerhalb pausieren) */
export function watchVisible(el, cb, margin = '100px') {
  if (!('IntersectionObserver' in window)) { cb(true); return; }
  new IntersectionObserver(([e]) => cb(e.isIntersecting), { rootMargin: margin }).observe(el);
}

/** Text in Wörter und Buchstaben zerlegen (für [data-split]) */
export function split(el) {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = '1';
  el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
  let i = 0;
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(' '); return; }
          const wd = document.createElement('span');
          wd.className = 'wd';
          wd.setAttribute('aria-hidden', 'true');
          for (const ch of part) {
            const c = document.createElement('span');
            c.className = 'ch';
            c.style.setProperty('--i', i++);
            c.textContent = ch;
            wd.append(c);
          }
          frag.append(wd);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === 1) walk(child);
    }
  };
  walk(el);
  el.classList.add('split');
}

export const money = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
