// Bestellung per WhatsApp: Gerichte sammeln (auf jeder Seite), Abholzeit und Vorname angeben,
// Bestellzettel prüfen, dann öffnet sich WhatsApp mit fertigem Text. Ein Server ist nicht beteiligt.
//
// Gerichte und Preise kommen aus assets/data/menu.json, die WhatsApp-Nummer aus dem <dialog data-whatsapp>
// (erzeugt aus assets/data/site.json). Gerichte ohne Preis (price: null) lassen sich bestellen,
// sie stehen als „Preis folgt“ im Text und zählen nicht zur Summe.
// Pfand (pfand in menu.json, je Stück) wird getrennt ausgewiesen und in der Summe mitgerechnet.
// Bestellt werden kann nur während der Öffnungszeiten (bis 15 Minuten vor Ladenschluss). Sonst sind alle
// Plus-Knöpfe und das Absenden gesperrt; das prüft die Seite alle 30 Sekunden neu.
// Im ersten Schritt schlägt der Dialog Getränke und Beilagen vor (upsell in menu.json).
// Die Auswahl liegt nur im Session Storage dieses Tabs (siehe Datenschutzerklärung).

import { pickup, canOrder } from './pickup.js';
import { statusText } from './hours.js';
import { reduced, money, escapeHtml } from './core.js';

const KEY = 'anadolu-bestellung';
const TTL = 6 * 60 * 60 * 1000;
const STEPS = { 1: 'Weiter zur Abholzeit', 2: 'Bestellzettel ansehen', 3: '' };

const storage = {
  read() {
    try {
      const data = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      return data && Date.now() - data.ts < TTL ? data : null;
    } catch { return null; }
  },
  write(data) {
    try {
      if (data.items.length || data.name || data.note) sessionStorage.setItem(KEY, JSON.stringify({ ...data, ts: Date.now() }));
      else sessionStorage.removeItem(KEY);
    } catch { /* privater Modus: dann ohne Speichern */ }
  },
};

// Mülleimer für Menge 1: Deckel hebt sich beim Zeigen leicht an (CSS .line__minus.is-trash)
const TRASH = '<svg class="i-trash" viewBox="0 0 24 24" aria-hidden="true"><g class="i-trash__lid"><path d="M4 6.5h16"/><path d="M9.5 6.5V4.8c0-.7.5-1.2 1.2-1.2h2.6c.7 0 1.2.5 1.2 1.2v1.7"/></g><path d="M6.2 6.5l.9 12.2c.1 1 .9 1.8 1.9 1.8h6c1 0 1.8-.8 1.9-1.8l.9-12.2"/><path d="M10.2 10.5v6M13.8 10.5v6"/></svg>';

// Bezeichnung mit Nummer wie auf der Karte, Getränke mit Größe
const labelOf = (it, size) => {
  if (/^g/.test(String(it.no))) return `${it.name} ${it.desc}`.trim();
  const sz = size ? ` (${size})` : '';
  return `Nr. ${it.no} ${it.name}${sz}`;
};

async function loadCatalog() {
  const url = new URL('../data/menu.json', import.meta.url);
  const res = await fetch(url);
  const data = await res.json();
  const map = new Map();
  for (const c of data.categories) {
    for (const it of c.items) {
      if (it.family != null) {
        map.set(String(it.no), { no: String(it.no), label: labelOf(it, '30 cm'), price: it.price, pfand: 0, cat: c.name });
        map.set(`${it.no}-40`, { no: `${it.no}-40`, label: labelOf(it, 'Familie 40 cm'), price: it.family, pfand: 0, cat: c.name });
      } else map.set(String(it.no), { no: String(it.no), label: labelOf(it), price: it.price, pfand: it.pfand || 0, cat: c.name });
    }
  }
  const up = data.upsell || {};
  return { map, upsell: { drinks: (up.drinks || []).map(String), extras: (up.extras || []).map(String) } };
}

export function initOrder() {
  const dlg = document.querySelector('[data-order]');
  if (!dlg || typeof dlg.showModal !== 'function') return null;
  const root = document.documentElement;
  const $ = (s) => dlg.querySelector(s);
  const linesEl = $('[data-lines]');
  const emptyEl = $('[data-empty]');
  const timeEl = $('[data-time]');
  const timeHint = $('[data-time-hint]');
  const nameEl = $('[data-name]');
  const nameErr = $('[data-name-error]');
  const noteEl = $('[data-note]');
  const ticketEl = $('[data-ticket]');
  const sentEl = $('[data-sent]');
  const nextBtn = $('[data-next]');
  const backBtn = $('[data-back]');
  const sendBtn = $('[data-send]');
  const retryBtn = $('[data-retry]');
  const copyBtn = $('[data-copy]');
  const openNote = $('[data-open-note]');
  const panels = [...dlg.querySelectorAll('[data-panel]')];
  const dots = [...dlg.querySelectorAll('[data-dot]')];
  const live = document.querySelector('[data-order-live]');
  const pill = document.querySelector('.cartpill');
  const counts = [...document.querySelectorAll('[data-order-count]')];
  const sums = [...document.querySelectorAll('[data-order-sum]')];
  const phone = dlg.dataset.phone || '';
  const editBtn = $('[data-edit]');
  const closedEl = $('[data-closed]');
  const upsellEl = $('[data-upsell]');

  let catalog = new Map();
  let upsell = { drinks: [], extras: [] };
  const ready = loadCatalog().then((d) => { catalog = d.map; upsell = d.upsell; state.items = state.items.filter((it) => catalog.has(it.no)); sync(); }).catch(() => { /* ohne Katalog keine Bestellung */ });

  const saved = storage.read();
  const state = { items: saved?.items || [], name: saved?.name || '', note: saved?.note || '', step: 1, number: '' };
  nameEl.value = state.name;
  noteEl.value = state.note;

  const dish = (no) => catalog.get(String(no));
  // Zeilen-Schlüssel: normal die Nummer; zusammengestellte Gerichte (Hero) haben eigene Schlüssel je Zusammenstellung
  const keyOf = (it) => it.key || it.no;
  const perDish = () => { const m = new Map(); for (const it of state.items) m.set(it.no, (m.get(it.no) || 0) + it.qty); return m; };
  const priceOf = (it) => dish(it.no)?.price;
  const totalQty = () => state.items.reduce((n, it) => n + it.qty, 0);
  const pfandOf = (it) => dish(it.no)?.pfand || 0;
  const pfandSum = () => state.items.reduce((n, it) => n + it.qty * pfandOf(it), 0);
  const totalSum = () => state.items.reduce((n, it) => n + it.qty * ((priceOf(it) || 0) + pfandOf(it)), 0);
  const openPrices = () => state.items.filter((it) => priceOf(it) == null).reduce((n, it) => n + it.qty, 0);
  const persist = () => storage.write({ items: state.items, name: state.name, note: state.note });
  const lineSum = (it) => (priceOf(it) == null ? 'Preis folgt' : money.format(it.qty * priceOf(it)));

  // Wunschfeld wächst mit dem Text (lange Zusammenstellungen aus der Hero)
  const fit = (ta) => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };

  /* ---------- Hinzufügen ---------- */
  async function add(no, fromEl, { note = '', key = '' } = {}) {
    await ready;
    const d = dish(no);
    if (!d || locked) return false;
    const k = key || d.no;
    const found = state.items.find((it) => keyOf(it) === k);
    if (found) found.qty += 1;
    else state.items.push({ no: d.no, qty: 1, note: note.slice(0, 160), ...(key ? { key } : {}) });
    persist();
    sync();
    const n = totalQty();
    live.textContent = `${d.label} hinzugefügt. ${n} ${n === 1 ? 'Gericht' : 'Gerichte'} im Korb.`;
    if (fromEl) {
      fromEl.classList.remove('is-pop');
      void fromEl.offsetWidth;
      fromEl.classList.add('is-pop');
      fly(fromEl);
    }
    return true;
  }
  // Zusammenstellung aus der Hero: document.dispatchEvent(new CustomEvent('anadolu:add', { detail: { no, note, key, el } }))
  document.addEventListener('anadolu:add', (e) => {
    const { no, note, key, el, done } = e.detail || {};
    add(no, el, { note, key }).then((ok) => done?.(ok));
  });

  /** Ein Funke fliegt vom Plus zum Korb */
  function fly(fromEl) {
    const target = (pill && !pill.hidden && pill.offsetParent ? pill : null) || document.querySelector('.top__order');
    const bump = () => { target?.classList.remove('is-bump'); void target?.offsetWidth; target?.classList.add('is-bump'); };
    if (!target || reduced) { bump(); return; }
    const a = fromEl.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const x0 = a.left + a.width / 2;
    const y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2;
    const y1 = b.top + b.height / 2;
    const cx = (x0 + x1) / 2 + (x1 > x0 ? -60 : 60);
    const cy = Math.min(y0, y1) - 160;
    const frames = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1;
      const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1;
      frames.push({ transform: `translate(${x - 8}px, ${y - 9}px) rotate(${t * 240}deg) scale(${1.2 - t * 0.6})`, opacity: t > 0.92 ? 0 : 1 });
    }
    const spark = document.createElement('span');
    spark.className = 'fly';
    document.body.append(spark);
    spark.animate(frames, { duration: 700, easing: 'cubic-bezier(.45,0,.6,1)' }).finished.then(() => { spark.remove(); bump(); });
  }

  document.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) { e.preventDefault(); add(addBtn.dataset.add, addBtn); return; }
    if (e.target.closest('[data-order-open]')) { e.preventDefault(); open(); }
  });

  /* ---------- Sperre außerhalb der Öffnungszeiten ---------- */
  let locked = false;
  function lock() {
    locked = !canOrder();
    root.classList.toggle('is-closed', locked);
    document.querySelectorAll('[data-add]').forEach((b) => {
      b.disabled = locked;
      if (locked) b.title = 'Gerade geschlossen, Bestellen ist zu den Öffnungszeiten möglich';
      else b.removeAttribute('title');
    });
    closedEl.hidden = !locked;
    if (locked) {
      const st = statusText();
      const p = closedEl.querySelector('p');
      p.innerHTML = st.open
        ? `<b>Für heute nehmen wir keine Bestellungen mehr an.</b> Über die Website geht das bis 15 Minuten vor Ladenschluss. Ruf gern an: <a href="tel:${escapeHtml(phone.replace(/\D/g, '').replace(/^0/, '+49'))}">${escapeHtml(phone)}</a>`
        : `<b>Wir haben gerade geschlossen.</b> Bestellen kannst du wieder ${escapeHtml(st.text.replace(/^Gerade geschlossen,?\s*/, '') || 'zu den Öffnungszeiten')}.`;
    }
    nextBtn.disabled = locked || (state.step === 1 && state.items.length === 0);
    sendBtn.classList.toggle('is-locked', locked);
    sendBtn.setAttribute('aria-disabled', String(locked));
    if (locked && state.step > 1 && dlg.open) goto(1);
  }

  /* ---------- Anzeige außerhalb des Dialogs ---------- */
  function sync() {
    const n = totalQty();
    const sum = money.format(totalSum());
    for (const el of counts) { el.textContent = n; if (el.classList.contains('top__count')) el.hidden = n === 0; }
    for (const el of sums) el.textContent = sum + (openPrices() ? ' +' : '');
    if (pill) pill.hidden = n === 0 || dlg.open;
    root.classList.toggle('has-order', n > 0);
    const per = perDish();
    document.querySelectorAll('[data-add]').forEach((btn) => {
      if (!btn.querySelector('.dish__count')) return;
      const q = per.get(btn.dataset.add) || 0;
      btn.classList.toggle('is-in', q > 0);
      const c = btn.querySelector('.dish__count');
      if (c) c.textContent = q || '';
    });
    const notes = [];
    if (pfandSum()) notes.push(`Inklusive ${money.format(pfandSum())} Pfand.`);
    if (openPrices()) notes.push(`Dazu ${openPrices() === 1 ? 'ein Gericht' : `${openPrices()} Gerichte`} mit „Preis folgt“. Den Preis bestätigen wir dir.`);
    openNote.hidden = !notes.length;
    openNote.textContent = notes.join(' ');
    if (dlg.open) renderLines();
  }

  /* ---------- Dialog ---------- */
  function renderLines() {
    const keys = new Set(state.items.map(keyOf));
    for (const li of [...linesEl.children]) if (!keys.has(li.dataset.key)) li.remove();
    state.items.forEach((it, i) => {
      let li = linesEl.querySelector(`[data-key="${CSS.escape(keyOf(it))}"]`);
      const d = dish(it.no);
      if (!li) {
        li = document.createElement('li');
        li.className = 'line';
        li.dataset.key = keyOf(it);
        li.innerHTML = `
          <div class="line__main">
            <p class="line__name">${escapeHtml(d.label)} <small>${escapeHtml(d.cat)}${d.pfand ? ` · zzgl. ${money.format(d.pfand)} Pfand je Stück` : ''}</small></p>
            <button class="line__wish" type="button">Wunsch hinzufügen</button>
            <label class="line__note" hidden><span class="visually-hidden">Wunsch zu ${escapeHtml(d.label)}</span><textarea rows="1" maxlength="160" placeholder="z. B. ohne Zwiebeln"></textarea></label>
          </div>
          <div class="line__qty">
            <button type="button" data-q="-1" class="line__minus"></button>
            <output aria-live="off"></output>
            <button type="button" data-q="1" aria-label="Eins mehr: ${escapeHtml(d.label)}">+</button>
          </div>
          <b class="line__sum"></b>`;
        const input = li.querySelector('textarea');
        input.value = it.note;
        requestAnimationFrame(() => fit(input));
        if (it.note) { li.querySelector('.line__note').hidden = false; li.querySelector('.line__wish').hidden = true; }
        linesEl.append(li);
      }
      if (linesEl.children[i] !== li) linesEl.insertBefore(li, linesEl.children[i]);
      li.querySelector('output').textContent = it.qty;
      // Bei Menge 1 wird aus dem Minus ein Mülleimer
      const minus = li.querySelector('[data-q="-1"]');
      const trash = it.qty === 1;
      if (minus.dataset.mode !== String(trash)) {
        minus.dataset.mode = String(trash);
        minus.classList.toggle('is-trash', trash);
        minus.innerHTML = trash ? TRASH : '<span aria-hidden="true">−</span>';
      }
      minus.setAttribute('aria-label', `${trash ? 'Entfernen' : 'Eins weniger'}: ${d.label}`);
      const s = li.querySelector('.line__sum');
      s.textContent = lineSum(it);
      s.classList.toggle('is-tbd', priceOf(it) == null);
    });
    const empty = state.items.length === 0;
    emptyEl.hidden = !empty;
    linesEl.hidden = empty;
    if (state.step === 1) nextBtn.disabled = empty || locked;
    renderUpsell();
  }

  /* ---------- Vorschläge: Getränke, Pommes, Süßes ---------- */
  function renderUpsell() {
    const qty = perDish();
    const hasDrink = upsell.drinks.some((no) => qty.has(no));
    if (!state.items.length || locked || (!upsell.drinks.length && !upsell.extras.length)) { upsellEl.hidden = true; return; }
    const group = (title, nos) => {
      const items = nos.map((no) => dish(no)).filter(Boolean);
      if (!items.length) return '';
      return `<div class="upsell__group"><p class="upsell__title">${title}</p><ul class="upsell__list">${items.map((d) => {
        const q = qty.get(d.no) || 0;
        return `<li><button type="button" class="upsell__item${q ? ' is-in' : ''}" data-up="${d.no}" aria-label="${escapeHtml(d.label)} dazu${q ? `, schon ${q} drin` : ''}">`
          + `<span class="upsell__name">${escapeHtml(d.label)}</span><span class="upsell__price">${d.price == null ? 'Preis folgt' : money.format(d.price)}${d.pfand ? ' + Pfand' : ''}</span>`
          + `<span class="upsell__plus" aria-hidden="true">${q ? `${q}×` : '+'}</span></button></li>`;
      }).join('')}</ul></div>`;
    };
    upsellEl.innerHTML = group(hasDrink ? 'Noch ein Getränk?' : 'Was zu trinken dazu?', upsell.drinks) + group('Pommes oder was Süßes?', upsell.extras);
    upsellEl.classList.toggle('has-drink', hasDrink);
    upsellEl.hidden = false;
  }
  upsellEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-up]');
    if (!b) return;
    const no = b.dataset.up;
    await add(no);
    upsellEl.querySelector(`[data-up="${CSS.escape(no)}"]`)?.focus();
  });

  linesEl.addEventListener('click', (e) => {
    const li = e.target.closest('.line');
    if (!li) return;
    const it = state.items.find((x) => keyOf(x) === li.dataset.key);
    const q = e.target.closest('[data-q]');
    if (q) {
      it.qty += Number(q.dataset.q);
      if (it.qty <= 0) {
        state.items.splice(state.items.indexOf(it), 1);
        live.textContent = `${dish(it.no).label} entfernt.`;
        const next = li.nextElementSibling || li.previousElementSibling;
        persist(); sync(); renderLines();
        (next?.querySelector('[data-q="1"]') || emptyEl.querySelector('a'))?.focus();
        return;
      }
      persist(); sync();
      return;
    }
    if (e.target.closest('.line__wish')) {
      e.target.closest('.line__wish').hidden = true;
      const label = li.querySelector('.line__note');
      label.hidden = false;
      label.querySelector('textarea').focus();
    }
  });
  linesEl.addEventListener('input', (e) => {
    const li = e.target.closest('.line');
    const it = li && state.items.find((x) => keyOf(x) === li.dataset.key);
    if (!it) return;
    it.note = e.target.value.replace(/\n/g, ' ').slice(0, 160);
    fit(e.target);
    persist();
  });

  function fillTimes() {
    const prev = timeEl.value;
    const slots = pickup();
    timeEl.innerHTML = slots.map((s) => `<option value="${s.value}">${s.label}</option>`).join('');
    if (slots.some((s) => s.value === prev)) timeEl.value = prev;
    timeEl.disabled = slots.length === 0;
    const st = statusText();
    timeHint.textContent = slots.length === 0 ? `Gerade sind keine Abholzeiten möglich. Ruf uns an: ${phone}.` : st.open ? '' : '';
    timeHint.hidden = !timeHint.textContent;
  }

  function message() {
    const slot = pickup().find((s) => s.value === timeEl.value);
    const rows = state.items.map((it) => {
      const d = dish(it.no);
      const line = `${it.qty} × ${d.label} – ${lineSum(it)}`;
      return it.note.trim() ? `${line}\n    Wunsch: ${it.note.trim()}` : line;
    });
    const op = openPrices();
    return [
      '🥙 *Bestellung bei Anadolu Kebap*',
      `Bestell-Nr. ${state.number}`,
      '',
      ...rows,
      '',
      ...(pfandSum() ? [`Pfand: ${money.format(pfandSum())}`] : []),
      `*Summe: ${money.format(totalSum())}*${[pfandSum() ? 'inkl. Pfand' : '', op ? `zzgl. ${op === 1 ? '1 Gericht' : `${op} Gerichte`} mit „Preis folgt“` : ''].filter(Boolean).map((x, i) => (i ? `, ${x}` : ` (${x}`)).join('')}${pfandSum() || op ? ')' : ''}`,
      '',
      `Abholung: ${slot ? slot.text : 'bitte absprechen'}`,
      `Name: ${state.name.trim()}`,
      ...(state.note.trim() ? [`Anmerkung: ${state.note.trim()}`] : []),
    ].join('\n');
  }

  function renderTicket() {
    const slot = pickup().find((s) => s.value === timeEl.value);
    const r = dlg.dataset.root || '';
    ticketEl.innerHTML = `
      <div class="ticket__head">
        <img class="ticket__logo" src="${r}assets/img/logo-480.webp" width="480" height="157" alt="Anadolu Kebap">
        <span>Wilhelm-Schussen-Straße 20 · Bad Schussenried</span><span>Bestell-Nr. ${state.number}</span>
      </div>
      <ul class="ticket__rows">${state.items.map((it) => `
        <li><span>${it.qty} ×</span><span>${escapeHtml(dish(it.no).label)}${it.note.trim() ? `<small>Wunsch: ${escapeHtml(it.note.trim())}</small>` : ''}</span><b>${lineSum(it)}</b></li>`).join('')}
      </ul>
      ${pfandSum() ? `<p class="ticket__pfand"><span>Pfand</span><b>${money.format(pfandSum())}</b></p>` : ''}
      <p class="ticket__sum"><span>Summe${pfandSum() ? ' inkl. Pfand' : ''}</span><b>${money.format(totalSum())}</b></p>
      ${openPrices() ? '<p class="ticket__tbd">Zzgl. Gerichte mit „Preis folgt“. Den Preis bestätigen wir dir.</p>' : ''}
      <dl class="ticket__meta">
        <div><dt>Abholung</dt><dd>${escapeHtml(slot ? slot.label : 'bitte absprechen')}</dd></div>
        <div><dt>Name</dt><dd>${escapeHtml(state.name.trim())}</dd></div>
        ${state.note.trim() ? `<div><dt>Anmerkung</dt><dd>${escapeHtml(state.note.trim())}</dd></div>` : ''}
      </dl>`;
    const nr = (dlg.dataset.whatsapp || '').replace(/\D/g, '');
    const href = `https://wa.me/${nr}?text=${encodeURIComponent(message())}`;
    sendBtn.href = href;
    retryBtn.href = href;
  }

  function goto(step) {
    if (step > 1 && (state.items.length === 0 || locked)) step = 1;
    if (step === 3) {
      state.name = nameEl.value;
      state.note = noteEl.value;
      persist();
      if (state.name.trim().length < 2) {
        nameErr.hidden = false;
        nameEl.setAttribute('aria-invalid', 'true');
        nameEl.focus();
        return;
      }
      if (timeEl.disabled) return;
      nameErr.hidden = true;
      nameEl.removeAttribute('aria-invalid');
      state.number = `A-${Math.floor(1000 + Math.random() * 9000)}`;
      renderTicket();
    }
    state.step = step;
    panels.forEach((p) => { p.hidden = Number(p.dataset.panel) !== step; });
    dots.forEach((d) => {
      const n = Number(d.dataset.dot);
      d.classList.toggle('is-done', n < step);
      if (n === step) d.setAttribute('aria-current', 'step');
      else d.removeAttribute('aria-current');
    });
    if (step === 2) fillTimes();
    sentEl.hidden = true;
    nextBtn.hidden = step === 3;
    nextBtn.textContent = STEPS[step];
    nextBtn.disabled = locked || (step === 1 && state.items.length === 0);
    backBtn.hidden = step !== 2;
    editBtn.hidden = step !== 3;
    sendBtn.hidden = step !== 3;
    copyBtn.hidden = step !== 3;
    $('.order__body').scrollTop = 0;
    (step === 2 ? timeEl : step === 3 ? sendBtn : null)?.focus({ preventScroll: true });
  }

  nextBtn.addEventListener('click', () => goto(state.step + 1));
  // „Ändern“ auf dem Bestellzettel: zurück zur Auswahl, Name, Zeit und Anmerkung bleiben erhalten
  editBtn.addEventListener('click', () => goto(1));
  backBtn.addEventListener('click', () => goto(state.step - 1));
  nameEl.addEventListener('input', () => {
    state.name = nameEl.value;
    if (nameEl.value.trim().length >= 2) { nameErr.hidden = true; nameEl.removeAttribute('aria-invalid'); }
    persist();
  });
  noteEl.addEventListener('input', () => { state.note = noteEl.value; persist(); });
  dlg.querySelector('form')?.addEventListener('submit', (e) => { e.preventDefault(); goto(3); });
  sendBtn.addEventListener('click', (e) => {
    lock();
    if (locked) { e.preventDefault(); return; }
    setTimeout(() => { sentEl.hidden = false; sentEl.querySelector('h3')?.focus(); }, 400);
  });
  copyBtn.addEventListener('click', async () => {
    const text = message();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0';
      dlg.append(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    copyBtn.textContent = ok ? 'Text kopiert' : 'Kopieren hat nicht geklappt';
    setTimeout(() => { copyBtn.textContent = 'Text kopieren'; }, 2400);
  });
  dlg.querySelector('[data-reset]')?.addEventListener('click', () => {
    state.items = [];
    state.note = '';
    noteEl.value = '';
    persist(); sync(); goto(1); close();
  });

  let opener = null;
  async function open() {
    opener = document.activeElement;
    await ready;
    lock();
    renderLines();
    goto(1);
    if (!dlg.open) dlg.showModal();
    root.classList.add('is-locked', 'order-open');
    if (pill) pill.hidden = true;
    requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add('is-open')));
  }
  function close() {
    dlg.classList.remove('is-open');
    root.classList.remove('is-locked', 'order-open');
    const done = () => { if (!dlg.classList.contains('is-open')) { dlg.close(); sync(); } };
    if (reduced) done(); else setTimeout(done, 420);
    opener?.focus?.({ preventScroll: true });
  }
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-order-close]')) { if (e.target.closest('a[href]')) return; close(); }
  });
  // Link „Zur Speisekarte“ im leeren Korb: auf der Speisekarte nur schließen
  emptyEl.querySelector('a')?.addEventListener('click', (e) => {
    if (root.dataset.page === 'speisekarte') { e.preventDefault(); close(); }
  });

  sync();
  ready.then(lock);
  lock();
  setInterval(lock, 30000);
  return { open, close, add };
}
