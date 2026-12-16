// Hero: 3D Food Builder. Verbindet Bedienfeld, Szene, Zeiger, Scroll und Sichtbarkeit.
// Ohne WebGL2 bleibt das Foto stehen, das Bedienfeld stellt trotzdem zusammen (ohne 3D).

import { reduced, clamp, onScroll, watchVisible, money, escapeHtml } from './core.js';

const DEFAULT = { base: 'doener', meat: 'hack', veg: ['salat', 'tomate', 'zwiebel', 'rotkraut'], extras: [], sauces: ['knoblauch'] };
const LABEL = {
  doener: 'Döner', duerum: 'Dürüm',
  hack: 'Hackfleisch-Drehspieß', haehnchen: 'Puten-Hähnchen', falafel: 'Falafel',
  salat: 'Salat', tomate: 'Tomate', zwiebel: 'Zwiebel', rotkraut: 'Rotkraut', weisskraut: 'Weißkraut',
  kaese: 'Edamer', peperoni: 'Peperoni',
  knoblauch: 'Knoblauch', joghurt: 'Joghurt-Kräuter', cocktail: 'Cocktail', scharf: 'Scharf',
};

/** Passendes Gericht der Karte (Nummer) zur Auswahl */
function matchDish(s) {
  const cheese = s.extras.includes('kaese');
  if (s.meat === 'falafel') return s.base === 'doener' ? (cheese ? '48' : '47') : (cheese ? '50' : '49');
  return s.base === 'doener' ? (cheese ? '26' : '25') : (cheese ? '37' : '36');
}

export async function initHero() {
  const hero = document.querySelector('[data-hero]');
  if (!hero) return;
  const form = hero.querySelector('[data-builder]');
  const canvas = hero.querySelector('[data-canvas]');
  const done = hero.querySelector('[data-done]');
  const completeBtn = hero.querySelector('[data-complete]');
  const live = hero.querySelector('[data-builder-live]');
  const root = document.documentElement;

  // ---------- Zustand aus dem Formular ----------
  const read = () => {
    const fd = new FormData(form);
    return { base: fd.get('base') || 'doener', meat: fd.get('meat') || 'hack', veg: fd.getAll('veg'), extras: fd.getAll('extra'), sauces: fd.getAll('sauce') };
  };
  const write = (s) => {
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.name === 'base') el.checked = el.value === s.base;
      if (el.name === 'meat') el.checked = el.value === s.meat;
      if (el.name === 'veg') el.checked = s.veg.includes(el.value);
      if (el.name === 'extra') el.checked = s.extras.includes(el.value);
      if (el.name === 'sauce') el.checked = s.sauces.includes(el.value);
    }
  };

  let menu = null;
  fetch(new URL('../data/menu.json', import.meta.url)).then((r) => r.json()).then((d) => {
    menu = new Map();
    for (const c of d.categories) for (const it of c.items) menu.set(String(it.no), { ...it, cat: c.name, catId: c.id });
    summary();
  }).catch(() => {});

  function summary() {
    const s = read();
    const parts = [LABEL[s.meat], ...s.veg.map((v) => LABEL[v]), ...s.extras.map((v) => LABEL[v])];
    const sauces = s.sauces.length ? s.sauces.map((v) => LABEL[v]).join(', ') + (s.sauces.length > 1 ? ' (Soßen)' : ' (Soße)') : 'ohne Soße';
    hero.querySelectorAll('[data-sum-title]').forEach((el) => { el.textContent = `Dein ${LABEL[s.base]}`; });
    hero.querySelectorAll('[data-sum-text]').forEach((el) => { el.textContent = `${parts.join(', ')} · ${sauces}`; });
    const no = matchDish(s);
    const d = menu?.get(no);
    hero.querySelectorAll('[data-sum-match]').forEach((el) => {
      if (!d) { el.innerHTML = ''; return; }
      el.innerHTML = `<span class="match__label">Auf der Karte</span><span class="match__name">Nr.&nbsp;${escapeHtml(d.no)} ${escapeHtml(d.name)}</span><span class="match__price">${money.format(d.price)}</span>`;
    });
    hero.querySelectorAll('[data-sum-link]').forEach((a) => { a.href = `${a.dataset.base}#nr-${no}`; });
  }

  let scene = null;
  let started = false;
  // ---------- Echtes Bild: Video vom fertigen Döner, solange die Auswahl genau dazu passt ----------
  const photo = hero.querySelector('[data-photo]');
  let pcfg = null;
  try { pcfg = photo ? JSON.parse(photo.dataset.photo) : null; } catch { pcfg = null; }
  const stack = photo?.querySelector('[data-stack]');
  let photoT = 0;
  let pSmall = null;
  const isDoener = () => read().base === 'doener';

  // freie Fläche neben Text und Bedienfeld (für Foto und 3D gleich)
  const copy = hero.querySelector('.hero__copy');
  const card = form.querySelector('.builder__card');
  const freeArea = () => {
    const w = hero.clientWidth, h = hero.clientHeight;
    const hr = hero.getBoundingClientRect();
    const showDone = hero.classList.contains('is-done') && !done.hidden;
    const br = (showDone ? done : card).getBoundingClientRect();
    // rechte Kante der tatsächlichen Texte, nicht des ganzen Textblocks
    const textRight = Math.max(...[...copy.children].map((el) => el.getBoundingClientRect().right));
    const cr = copy.getBoundingClientRect();
    let x0 = 0, x1 = w, y0 = 0, y1 = h, wide = false;
    if (w > 1000 && w > h) {
      wide = true;
      x0 = Math.max(textRight, br.right) - hr.left + 24;
      y0 = 64;
    } else if (w > 760) {
      y0 = cr.bottom - hr.top; y1 = h;
      x1 = br.left - hr.left;
      if (x1 < w * 0.55) { x1 = w; y1 = br.top - hr.top; }
    } else {
      y0 = cr.bottom - hr.top + 4;
      y1 = br.top - hr.top - 4;
    }
    return { w, h, x0, x1, y0, y1, wide, cx: x0 + (x1 - x0) * (wide ? 0.47 : 0.5), cy: (y0 + y1) / 2 - (wide ? h * 0.04 : 0) };
  };

  // ---------- Foto-Konfigurator: Basis je Füllung, darüber freigestellte Zutaten als Ebenen ----------
  const els = { base: {}, layer: {} };
  let built = false;
  const SAUCE = new Set(['knoblauch', 'joghurt', 'scharf', 'cocktail']);
  const src = (name) => `${pcfg.dir}${name}${pSmall ? '-s' : ''}.webp`;
  const buildStack = () => {
    if (built || !stack || !pcfg) return;
    built = true;
    const add = (cls, name, box) => {
      const img = new Image();
      img.className = cls; img.alt = ''; img.decoding = 'async';
      if (box) { img.style.setProperty('--x', box[0]); img.style.setProperty('--y', box[1]); img.style.setProperty('--w', box[2]); img.style.setProperty('--h', box[3]); }
      img.src = src(name);
      stack.append(img);
      return img;
    };
    for (const m of pcfg.bases) els.base[m] = add('stack__base', 'basis-' + m);
    pcfg.order.forEach((k, i) => { const el = add('stack__l' + (SAUCE.has(k) ? ' is-sauce' : ''), k, pcfg.layers[k]); el.style.zIndex = 5 + i; els.layer[k] = el; });
    const g = add('stack__glut', 'glut'); g.style.setProperty('--gh', pcfg.glut[3]); g.style.zIndex = 30;
    // erst wenn alles da ist, das Standbild ausblenden: kein Aufbauen sichtbar
    Promise.all([...stack.querySelectorAll('img:not(.stack__poster)')].map((im) => im.decode().catch(() => {}))).then(() => { applyStack(); stack.classList.add('is-live'); });
  };
  function applyStack() {
    if (!built) return;
    const sel = read();
    for (const [m, el] of Object.entries(els.base)) el.classList.toggle('is-on', sel.meat === m);
    const on = new Set([...sel.veg, ...sel.extras, ...sel.sauces]);
    let i = 0;
    for (const k of pcfg.order) {
      const el = els.layer[k];
      const want = on.has(k);
      if (want && !el.classList.contains('is-on')) el.style.transitionDelay = `${(i++) * 60}ms`;
      else if (!want) el.style.transitionDelay = '0ms';
      el.classList.toggle('is-on', want);
    }
  }

  // Foto so setzen, dass der Döner die freie Fläche füllt
  const placePhoto = () => {
    if (!photo || !pcfg) return;
    const f = freeArea();
    const fw = Math.max(120, f.x1 - f.x0), fh = Math.max(120, f.y1 - f.y0);
    const [fx, fy, dw, dh] = pcfg.focus;
    const k = Math.min((fw * (f.wide ? 0.98 : 1.06)) / (dw * pcfg.w), (fh * 0.95) / (dh * pcfg.h));
    const bw = pcfg.w * k, bh = pcfg.h * k;
    photo.style.setProperty('--pw', `${bw.toFixed(1)}px`);
    photo.style.setProperty('--ph', `${bh.toFixed(1)}px`);
    photo.style.setProperty('--px', `${(f.cx - fx * bw).toFixed(1)}px`);
    photo.style.setProperty('--py', `${(f.cy - fy * bh).toFixed(1)}px`);
    const small = bw * Math.min(2, devicePixelRatio || 1) < 820;
    if (pSmall === null) {
      pSmall = small;
      // Ebenen erst nach dem Laden der Seite holen: das Standbild steht schon
      const go = () => buildStack();
      if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
    }
    photo.classList.add('is-placed');
  };
  function syncPhoto() {
    if (!photo || !pcfg) return;
    // Döner: immer das Foto (Ebenen); Dürüm: 3D
    const on = isDoener() || !scene || !started;
    if (on !== hero.classList.contains('is-photo')) photoT = performance.now();
    hero.classList.toggle('is-photo', on);
    applyStack();
  }
  // leichte Kamerabewegung mit der Maus (nur Feinzeiger)
  if (stack && matchMedia('(pointer: fine)').matches && !reduced) {
    hero.addEventListener('pointermove', (e) => {
      if (!hero.classList.contains('is-photo')) return;
      const r = hero.getBoundingClientRect();
      stack.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      stack.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
  }
  placePhoto();
  syncPhoto();

  // ---------- 3D ----------
  const low = matchMedia('(max-width: 760px), (pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4;
  try {
    if (!canvas || !window.WebGL2RenderingContext) throw new Error('kein WebGL2');
    const { FoodScene } = await import('./hero/scene.js');
    scene = new FoodScene(canvas, { low, reduced });
  } catch (err) {
    console.warn('[anadolu] 3D nicht verfügbar, Foto bleibt stehen.', err);
    hero.classList.add('is-static');
  }

  // Bildausschnitt: Gericht mittig in die freie Fläche neben Text und Bedienfeld setzen (wie das Foto)
  const layout = () => {
    placePhoto();
    if (!scene) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const { x0, x1, y0, y1, cx, cy } = freeArea();
    const br = (hero.classList.contains('is-done') && !done.hidden ? done : card).getBoundingClientRect();
    scene.shift = [(2 * cx) / w - 1, 1 - (2 * cy) / h];
    // passend zoomen: freie Fläche im Verhältnis zur Bildschirmfläche
    const ref = w > 760 ? 0.62 : 0.55;
    scene.zoom = Math.max(0.42, Math.min(1, Math.min((x1 - x0) / w / ref, (y1 - y0) / h / ref)));
    hero.style.setProperty('--sheet', `${Math.round(br.height)}px`);
    scene.resize();
  };

  // Ablauf beim Laden: optional Video (Spieß), sonst Spieß in 3D; dann Brot, Fleisch, Gemüse, Soße nacheinander
  const s0 = read();
  let touched = false;
  if (scene) {
    layout();
    scene.apply({ ...s0, meat: null, veg: [], extras: [], sauces: [] }, { instant: true });
    for (const g of scene.groups.values()) g.p = 0;
    scene.intro = 0; scene.introT = 0;
    (async () => {
      // erst zeigen, wenn Modelle und Texturen da sind (höchstens 7 s warten, sonst prozedural)
      await Promise.race([scene.ready, new Promise((r) => setTimeout(r, 7000))]);
      scene.introT = 0;
      if (isDoener() || touched || reduced) {
        // Das echte Bild steht schon: 3D direkt im Endzustand bereithalten (kein Spieß-Einstieg)
        scene.introT = 99;
        scene.apply(read(), { instant: true });
      } else if (touched || reduced) {
        scene.introT = reduced ? 99 : 0;
        scene.apply(read(), { instant: true });
      } else {
        const o = scene.skipSpit ? -2300 : 0;
        const steps = [
          [2500 + o, { ...s0, meat: null, veg: [], extras: [], sauces: [] }],
          [3200 + o, { ...s0, veg: [], extras: [], sauces: [] }],
          [4000 + o, { ...s0, veg: s0.veg.slice(0, 1), sauces: [] }],
          [4400 + o, { ...s0, veg: s0.veg.slice(0, 3), sauces: [] }],
          [4800 + o, { ...s0, sauces: [] }],
          [5200 + o, s0],
        ];
        steps.forEach(([t, st]) => setTimeout(() => { if (!touched) scene.apply(st, { quiet: true }); }, Math.max(0, t)));
      }
      started = true;
      hero.classList.add('is-3d');
      syncPhoto();
      wake();
    })();
  }
  summary();

  // ---------- Bedienung ----------
  form.addEventListener('change', (e) => {
    touched = true;
    const s = read();
    // höchstens drei Soßen
    if (e.target.name === 'sauce' && s.sauces.length > 3) { e.target.checked = false; s.sauces = read().sauces; live.textContent = 'Höchstens drei Soßen.'; }
    scene?.apply(s);
    syncPhoto();
    setDone(false);
    summary();
    const el = e.target;
    const what = LABEL[el.value] || el.value;
    if (el.type === 'checkbox') live.textContent = `${what} ${el.checked ? 'dazu' : 'weg'}.`;
    else live.textContent = `${what} gewählt.`;
    wake();
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); });
  // Bestellen: passendes Gericht der Karte mit der Zusammenstellung als Wunsch in den Warenkorb legen
  const wish = (s) => {
    const meat = s.meat === 'falafel' ? [] : [LABEL[s.meat]];
    const extras = s.extras.filter((x) => x !== 'kaese').map((v) => LABEL[v]);
    const inside = [...s.veg.map((v) => LABEL[v]), ...extras];
    const parts = [...meat, inside.length ? inside.join(', ') : 'ohne Salat', s.sauces.length ? 'Soße: ' + s.sauces.map((v) => LABEL[v]).join(', ') : 'ohne Soße'];
    return parts.join(' · ');
  };
  completeBtn.addEventListener('click', () => {
    touched = true;
    const s = read();
    const no = matchDish(s);
    const note = wish(s);
    document.dispatchEvent(new CustomEvent('anadolu:add', { detail: {
      no, note, key: `${no}|${note}`, el: completeBtn,
      done: (ok) => {
        if (!ok) { document.querySelector('.top__order')?.click(); return; }
        scene?.complete(true);
        setDone(true, true);
        wake();
      },
    } }));
  });
  // Handy: Zutaten einklappen, damit das Gericht mehr Platz hat
  hero.querySelector('[data-collapse]')?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    const on = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', String(!on));
    form.classList.toggle('is-collapsed', on);
    requestAnimationFrame(() => { layout(); wake(); });
  });
  hero.querySelector('[data-reset]')?.addEventListener('click', () => {
    touched = true;
    write(DEFAULT);
    scene?.apply(read());
    syncPhoto();
    setDone(false);
    summary();
    live.textContent = 'Zurückgesetzt.';
    wake();
  });
  hero.querySelectorAll('[data-again]').forEach((b) => b.addEventListener('click', () => {
    scene?.complete(false);
    setDone(false);
    form.querySelector('input:checked')?.focus();
    wake();
  }));

  let doneT;
  function setDone(on, announce) {
    clearTimeout(doneT);
    hero.classList.toggle('is-done', on);
    // Foto: beim Fertigstellen etwas näher, mehr Dampf
    stack?.style.setProperty('--hot', on && isDoener() ? 1 : 0);
    if (!on) { done.hidden = true; done.classList.remove('is-in'); requestAnimationFrame(() => { layout(); wake(); }); return; }
    // Karte erscheint, wenn die Animation steht
    const wait = reduced || !scene ? 0 : (read().base === 'duerum' ? 2900 : 900);
    doneT = setTimeout(() => {
      done.hidden = false;
      requestAnimationFrame(() => { done.classList.add('is-in'); layout(); wake(); });
      if (announce) live.textContent = `${read().base === 'duerum' ? 'Dürüm' : 'Döner'} liegt im Warenkorb.`;
    }, wait);
  }

  // Reiter auf dem Handy
  const tabs = [...hero.querySelectorAll('[data-tab]')];
  const panels = [...hero.querySelectorAll('[data-panel]')];
  const selectTab = (id, focus) => {
    tabs.forEach((t) => {
      const on = t.dataset.tab === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    panels.forEach((p) => p.classList.toggle('is-active', p.dataset.panel === id));
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t.dataset.tab));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      selectTab(tabs[(i + d + tabs.length) % tabs.length].dataset.tab, true);
    });
  });
  if (tabs.length) selectTab(tabs[0].dataset.tab);

  // Zutaten-Reihen als Slider (Handy): Fortschrittsbalken und ausgeblendeter Rand zeigen, dass es weitergeht
  hero.querySelectorAll('.chips').forEach((row) => {
    const bar = document.createElement('div');
    bar.className = 'chips__bar';
    bar.setAttribute('aria-hidden', 'true');
    bar.append(document.createElement('i'));
    row.after(bar);
    const upd = () => {
      const max = row.scrollWidth - row.clientWidth;
      bar.classList.toggle('is-off', max < 4);
      row.classList.toggle('is-end', max < 4 || row.scrollLeft > max - 4);
      bar.style.setProperty('--w', (row.clientWidth / Math.max(row.scrollWidth, 1)).toFixed(3));
      bar.style.setProperty('--p', max > 0 ? (row.scrollLeft / max).toFixed(3) : '0');
    };
    row.addEventListener('scroll', upd, { passive: true });
    new ResizeObserver(upd).observe(row);
    tabs.forEach((t) => t.addEventListener('click', () => requestAnimationFrame(upd)));
    upd();
  });

  if (!scene) return;

  // ---------- Drehen per Maus / Finger ----------
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, type: e.pointerType };
    if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId);
    hero.classList.add('is-dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    // Drehen geht nur in 3D: vom Foto weich in die 3D-Ansicht wechseln
    // auf dem Handy nur waagerecht drehen, senkrecht scrollt die Seite
    scene.drag(dx, drag.type === 'touch' ? 0 : dy);
    drag.moved = true;
    hero.classList.add('has-turned');
    wake();
  });
  const end = () => { drag = null; hero.classList.remove('is-dragging'); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, -25], ArrowDown: [0, 25] }[e.key];
    if (!k) return;
    e.preventDefault();
    scene.drag(k[0], k[1]);
    wake();
  });

  // ---------- Scroll: Perspektive ändert sich beim Verlassen ----------
  onScroll(() => {
    const r = hero.getBoundingClientRect();
    scene.scroll = clamp(-r.top / Math.max(1, r.height));
    hero.style.setProperty('--out', scene.scroll.toFixed(3));
    wake();
  });

  // ---------- Takt: nur rendern, wenn sichtbar; Qualität passt sich an ----------
  let visible = true;
  let raf = 0;
  let last = performance.now();
  let slow = 0, fast = 0;
  let idleFrames = 0;
  function frame(now) {
    raf = 0;
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    scene.update(dt);
    scene.render();
    // langsame Geräte: Auflösung senken, schnelle wieder anheben
    if (dt > 0.034) { slow++; fast = 0; } else if (dt < 0.019) { fast++; slow = Math.max(0, slow - 1); }
    if (slow > 20 && scene.quality > 0.55) { scene.quality = Math.max(0.55, scene.quality - 0.15); scene.resize(); slow = 0; }
    if (fast > 240 && scene.quality < 1) { scene.quality = Math.min(1, scene.quality + 0.1); scene.resize(); fast = 0; }
    // Ruhe: Feuer und Rauch laufen weiter, aber mit halber Rate
    idleFrames = scene.isAnimating() || drag ? 0 : idleFrames + 1;
    if (!visible || document.hidden || halted) return;
    // Foto steht: 3D nicht weiterrechnen (Akku), außer während der Überblendung
    if (hero.classList.contains('is-photo') && now - photoT > 1400) return;
    if (reduced && idleFrames > 2) return;
    if (idleFrames > 90) { setTimeout(() => { if (!raf) raf = requestAnimationFrame(frame); }, 33); return; }
    raf = requestAnimationFrame(frame);
  }
  // ohne 3D (kein WebGL) rufen die Bedienelemente wake() trotzdem auf: dann nichts tun
  function wake() { if (!scene) return; if (!raf && visible && !halted && started) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  // Für automatische Tests: Zeit vorspulen und anhalten
  let halted = false;
  window.__anadoluHero = { scene, halt(seconds = 0) { halted = true; cancelAnimationFrame(raf); raf = 0; for (let i = 0; i < seconds * 20; i++) scene.update(0.05); scene.render(); }, resume() { halted = false; wake(); } };
  watchVisible(hero, (v) => { visible = v; syncPhoto(); if (v) wake(); }, '0px');
  document.addEventListener('visibilitychange', () => { syncPhoto(); wake(); });
  new ResizeObserver(() => { layout(); wake(); }).observe(canvas);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); hero.classList.add('is-static'); visible = false; });
  wake();
  requestAnimationFrame(() => root.classList.add('hero-ready'));
}
