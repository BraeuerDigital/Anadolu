// Lokaler Merkzettel. Keine automatische Übermittlung.
import { testing } from './testmode.js';
import { includedDrinks, lineDeposit, drinkSummary } from './drinks.js';
import { offersFor, changeBurger } from './pairings.js?v=beilage1';
import { pickup } from './pickup.js?v=test1';
import { statusText } from './hours.js?v=test1';
import { reduced, money, escapeHtml } from './core.js';

const KEY = testing ? 'anadolu-testbestellung' : 'anadolu-bestellung';
const TTL = 6 * 60 * 60 * 1000;
const STEPS = { 1: 'Weiter zu den Details', 2: 'Bestellzettel ansehen', 3: '' };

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
  if (['13','14','15','16','17','18'].includes(it.no)) return `Nr. ${it.no} ${it.name} · ${it.desc}`;
  if (Number(it.no) >= 126 && Number(it.no) <= 131) return `Nr. ${it.no} Menü · ${it.name}`;
  if (/^g/.test(String(it.no))) return `${it.name} ${it.desc}`.trim();
  const sz = size ? ` (${size})` : '';
  return `Nr. ${it.no} ${it.name}${sz}`;
};

async function loadCatalog() {
  const url = new URL('../data/menu.json?v=pfand1', import.meta.url);
  const res = await fetch(url);
  const data = await res.json();
  const map = new Map();
  for (const c of data.categories) {
    for (const it of c.items) {
      const entry = { ...it, no:String(it.no), cat:c.name, category:c.id, pfand:it.pfand || 0 };
      map.set(entry.no, {...entry, label:labelOf(it, it.family != null ? '30 cm' : '')});
      if (it.family != null) {
        const no = entry.no + '-40';
        map.set(no, {...entry, no, label:labelOf(it,'Familie 40 cm'), price:it.family});
      }
    }
  }
  for (const dip of data.upsell.dips) {
    map.set(dip.no, {...dip, label:dip.name + ' (Portion)', category:'dips', cat:'Dips', pfand:0});
  }
  return { map, upsell:data.upsell };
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
  const nextBtn = $('[data-next]');
  const backBtn = $('[data-back]');
  const sendBtn = $('[data-send]');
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
  let inlineHost = null, inlineKey = '';

  let catalog = new Map();
  let upsell;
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
  const pfandSum = () => state.items.reduce((n,it) => n + lineDeposit(it,catalog),0);
  const totalSum = () => state.items.reduce((n,it) => n + it.qty * (priceOf(it) || 0),pfandSum());
  const missingDrink = () => state.items.some(it => includedDrinks(it,catalog).includes(null));
  const openPrices = () => state.items.filter((it) => priceOf(it) == null).reduce((n, it) => n + it.qty, 0);
  const persist = () => storage.write({ items: state.items, name: state.name, note: state.note });
  const lineSum = (it) => (priceOf(it) == null ? 'Preis folgt' : money.format(it.qty * priceOf(it)));

  // Wunschfeld wächst mit dem Text (lange Zusammenstellungen aus der Hero)
  const fit = (ta) => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };

  /* ---------- Hinzufügen ---------- */
  async function add(no, fromEl, { note = '', key = '' } = {}) {
    await ready;
    if(!lock()) return false;
    const d = dish(no);
    if (!d) return false;
    const k = key || d.no;
    const found = state.items.find((it) => keyOf(it) === k);
    if (found) found.qty += 1;
    else state.items.push({ no: d.no, qty: 1, note: note.slice(0, 160), ...(key ? { key } : {}) });
    persist();
    sync();
    const n = totalQty();
    live.textContent = `${d.label} hinzugefügt. ${n} Artikel im Korb.`;
    if (fromEl) {
      fromEl.classList.remove('is-pop');
      void fromEl.offsetWidth;
      fromEl.classList.add('is-pop');
      fly(fromEl);
      revealExtras(fromEl.closest('.dish') || document.querySelector('[data-done]'), k);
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
  const delivery = () => $('[name=service]:checked').value === 'delivery';
  const place = $('[data-place]');
  const method = () => delivery() ? 'Lieferanfrage' : 'Abholwunsch';
  const slotsForOrder = () => delivery() ? [] : pickup();
  let available = null;
  const cartButtons = [...document.querySelectorAll('[data-order-open],[data-add],[data-complete]')];
  function lock() {
    const st = statusText();
    if(available !== st.open){
      available = st.open;
      root.classList.toggle('cart-closed',!available);
      for(const b of cartButtons) {
        b.disabled = !available;
        if(!available) b.title = st.text;
        else b.removeAttribute('title');
      }
      const cta = document.querySelector('[data-complete] span');
      if(cta) cta.textContent = available ? 'In den Korb' : 'Geschlossen';
      const hint=document.querySelector('[data-menu-intro]');
      if(hint) hint.textContent = available ? 'Tippe auf das Plus, um ein Gericht in den Korb zu legen. Passende Extras kannst du direkt darunter auswählen.' : 'Schau dich gern um. Der Warenkorb ist während der Öffnungszeiten verfügbar.';
      if(!available) {
        if(dlg.open) { dlg.classList.remove('is-open'); dlg.close(); root.classList.remove('is-locked','order-open'); }
        document.dispatchEvent(new Event('anadolu:closed'));
      }
      sync();
    }
    closedEl.hidden = available;
    closedEl.querySelector('p').textContent = st.text;
    nextBtn.disabled = !available || (state.step === 1 && !state.items.length);
    sendBtn.hidden = testing || !available || state.step !== 3;
    return available;
  }
  // Den Tageswechsel, die nächste volle Minute und die Rückkehr aus dem
  // Hintergrund berücksichtigen. Vor jeder Aktion erneut prüfen.
  function tick() {
    lock();
    setTimeout(tick, 60020 - Date.now()%60000);
  }
  window.addEventListener('pageshow', lock);
  document.addEventListener('visibilitychange', lock);
  dlg.addEventListener('click',e=>{
    if(!statusText().open) {e.preventDefault(); e.stopImmediatePropagation();lock();}
  },true);
  function serviceChanged() {
    $('[data-service-info]').textContent = testing ? 'Testmodus · 13 Uhr simuliert. Bitte verwende nur Beispieldaten.' : delivery()
      ? 'Lieferung auf Anfrage. Gebiet, Zeit, Mindestbestellwert und mögliche Lieferkosten bitte telefonisch klären.'
      : 'Abholung in der Wilhelm-Schussen-Straße 20. Zeit bitte telefonisch bestätigen lassen.';
    $('[data-delivery]').hidden = !delivery();
    timeEl.closest('.field').hidden = delivery();
    $('.order__total span').textContent = delivery() ? 'Warenwert' : 'Summe';
    sync();
  }
  dlg.querySelectorAll('[name=service]').forEach(x => x.addEventListener('change',serviceChanged));
  /* ---------- Anzeige außerhalb des Dialogs ---------- */
  function sync() {
    const n = totalQty();
    const sum = money.format(totalSum());
    for (const el of counts) { el.textContent = n; if (el.classList.contains('top__count')) el.hidden = n === 0; }
    for (const el of sums) el.textContent = sum + (openPrices() || missingDrink() ? ' +' : '');
    if (pill) pill.hidden = !available || n === 0 || dlg.open;
    root.classList.toggle('has-order', !!available && n > 0);
    const per = perDish();
    document.querySelectorAll('[data-add]').forEach((btn) => {
      if (!btn.querySelector('.dish__count')) return;
      const q = per.get(btn.dataset.add) || 0;
      btn.classList.toggle('is-in', q > 0);
      const c = btn.querySelector('.dish__count');
      if (c) c.textContent = q || '';
    });
    const notes = [];
    if (delivery()) notes.push('Zuzüglich möglicher Lieferkosten nach Rücksprache.');
    if (missingDrink()) notes.push('Bitte pro Menü ein Getränk wählen. Je nach Auswahl kommen 0,25 € Pfand hinzu.');
    if (pfandSum()) notes.push(`Inklusive ${money.format(pfandSum())} Pfand.`);
    if (openPrices()) notes.push(`Dazu ${openPrices() === 1 ? 'ein Gericht' : `${openPrices()} Gerichte`} mit „Preis folgt“. Den Preis bestätigen wir dir.`);
    openNote.hidden = !notes.length;
    openNote.textContent = notes.join(' ');
    refreshInline();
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
            <p class="line__name">${escapeHtml(d.label)} <small>${escapeHtml(d.cat)}${d.pfand ? ` · zzgl. ${money.format(d.pfand)} Pfand je Stück` : d.category === 'getraenke' ? ' · pfandfrei' : ''}</small></p>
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
      showExtras(li, it, i === 0);
    });
    const empty = state.items.length === 0;
    emptyEl.hidden = !empty;
    linesEl.hidden = empty;
    if (state.step === 1) nextBtn.disabled = empty;
  }

  /* Die Karte, der Konfigurator und jede Korbzeile verwenden dieselben Angebote. */
  function showDrinks(host, item) {
    const slots = item && available ? includedDrinks(item, catalog) : [];
    let list = host.querySelector('.menu-drinks');
    if (!slots.length) { list?.remove(); return; }
    if (!list) {
      list = document.createElement('div');
      list.className = 'menu-drinks';
      host.append(list);
    }
    list.dataset.source = keyOf(item);
    const drinks = [...catalog.values()].filter(d => d.category === 'getraenke');
    while (list.children.length > slots.length) list.lastElementChild.remove();
    slots.forEach((drink, i) => {
      let row = list.children[i];
      if (!row) {
        row = document.createElement('label');
        row.innerHTML = '<span></span><select data-drink="' + i + '" required>' +
          '<option value="">Getränk wählen</option>' +
          drinks.map(d => '<option value="' + escapeHtml(d.no) + '">' + escapeHtml(d.label) +
            (d.pfand ? ' · +' + money.format(d.pfand) + ' Pfand' : ' · pfandfrei') + '</option>').join('') +
          '</select>';
        list.append(row);
      }
      row.querySelector('span').textContent = (slots.length > 1 ? 'Menü ' + (i+1) + ' · ' : '') + 'Getränk inklusive';
      const select = row.querySelector('select');
      select.value = drink?.no || '';
      select.setAttribute('aria-label', 'Getränk zu ' + dish(item.no).label + ', Menü ' + (i+1));
    });
  }

  document.addEventListener('change', e => {
    const select = e.target.closest('[data-drink]');
    if (!select || !lock()) return;
    const source = select.closest('.menu-drinks').dataset.source;
    const item = state.items.find(it => keyOf(it) === source);
    if (!item || dish(item.no).category !== 'menue') return;
    item.drinks ??= [];
    item.drinks[Number(select.dataset.drink)] = select.value;
    persist();
    sync();
  });


  function showExtras(host, item, expanded = false) {
    if (!host) return;
    showDrinks(host, item);
    let box = host.querySelector('.pairing');
    const d = item && dish(item.no);
    if (!available || !d || !upsell) { box?.remove(); return; }
    const options = offersFor(d, catalog, upsell);
    const original = item.original && dish(item.original);
    if (!options.length && !original) { box?.remove(); return; }
    if (!box) {
      box = document.createElement('details');
      box.className = 'pairing';
      box.innerHTML = '<summary></summary><div class="pairing__choices"></div>';
      if (host.matches('[data-done]')) host.querySelector('.done__actions').before(box);
      else host.append(box);
      box.open = expanded;
    }
    box.dataset.source = keyOf(item);
    const qty = perDish();
    const summary = box.querySelector('summary');
    const title = original ? 'Mit Pommes · Nr. ' + d.no : d.category === 'nuggets' || ['32','33'].includes(d.no)
      ? 'Was darf dazu?' : d.category === 'menue' ? 'Noch etwas dazu?' : 'Passt gut dazu';
    summary.textContent = title;
    summary.setAttribute('aria-label', title + ' · ' + d.label);
    const choices = box.querySelector('.pairing__choices');
    let html = '';
    if (original) {
      html += '<button type="button" class="pairing__undo" data-extra="undo">Zurück zu Nr. ' +
        escapeHtml(original.no) + ' ohne Pommes · −' + money.format(d.price - original.price) + '</button>';
    }
    for (const {item:extra, name, swap, price, picture} of options) {
      const count = swap ? 0 : (qty.get(extra.no) || 0);
      const detail = swap ? 'Wechsel zu Nr. ' + extra.no :
        extra.category === 'getraenke' ? extra.desc : extra.no === '148' ? '2 Stück' : '';
      const cost = '+' + money.format(price);
      const deposit = extra.pfand ? ' + ' + money.format(extra.pfand) + ' Pfand' : extra.category === 'getraenke' ? 'pfandfrei' : '';
      const label = [swap ? 'Einen Burger wechseln' : 'Hinzufügen', name, detail, cost + deposit,
        count ? count + ' im Korb' : ''].filter(Boolean).join(' · ');
      html += `<button class="pairing__choice${count ? ' is-selected' : ''}" type="button"
        data-extra="${escapeHtml(extra.no)}" aria-label="${escapeHtml(label)}">
        <span class="pairing__pic" aria-hidden="true" style="background-position:${picture%4*100/3}% ${Math.floor(picture/4)*50}%"></span>
        <span><strong>${escapeHtml(name)}</strong>${detail ? '<small>' + escapeHtml(detail) + '</small>' : ''}
        <span class="pairing__cost">${cost}${deposit ? '<small>' + deposit + '</small>' : ''}</span></span>
        <span class="pairing__plus" aria-hidden="true">${count ? count + '×' : swap ? '⇄' : '+'}</span>
      </button>`;
    }
    if (box._rendered !== html) {
      const focused = choices.contains(document.activeElement) && document.activeElement.dataset.extra;
      choices.innerHTML = html;
      box._rendered = html;
      if (focused) (choices.querySelector('[data-extra="' + CSS.escape(focused) + '"]') || summary).focus({preventScroll:true});
    }
  }

  function refreshInline() {
    if (!inlineHost) return;
    const item = state.items.find(it => keyOf(it) === inlineKey);
    showExtras(inlineHost, item, true);
    if (!available || !item) inlineHost = null;
  }

  function revealExtras(host, key) {
    if (inlineHost && inlineHost !== host) {
      inlineHost.querySelector('.pairing')?.remove();
      inlineHost.querySelector('.menu-drinks')?.remove();
    }
    inlineHost = host;
    inlineKey = key;
    refreshInline();
    const box = host?.querySelector('.pairing');
    if (!box) return;
    box.open = true;
    if (host.matches('.dish')) requestAnimationFrame(() => {
      const bottom = box.getBoundingClientRect().bottom;
      if (bottom > innerHeight - 98) window.scrollBy({top:bottom - innerHeight + 105, behavior:reduced?'instant':'smooth'});
    });
  }

  document.addEventListener('click', async e => {
    const button = e.target.closest('[data-extra]');
    if (!button || !lock()) return;
    const box = button.closest('.pairing');
    const line = state.items.find(it => keyOf(it) === box.dataset.source);
    if (!line) return;
    const id = button.dataset.extra;
    const undo = id === 'undo';
    if (undo || upsell.burgerWithFries[line.no] === id) {
      const target = changeBurger(state.items, line, upsell, undo);
      if (!target) return;
      if (inlineKey === keyOf(line)) inlineKey = keyOf(target);
      persist(); sync();
      live.textContent = 'Gewechselt zu ' + dish(target.no).label;
      const panel = dlg.open ? linesEl.querySelector('[data-key="' + CSS.escape(keyOf(target)) + '"] .pairing')
        : inlineHost?.querySelector('.pairing');
      if (panel) { panel.open = true; panel.querySelector('summary').focus({preventScroll:true}); }
    } else {
      await add(id);
    }
  });

  linesEl.addEventListener('click', (e) => {
    if (e.target.closest('.pairing')) return;
    const li = e.target.closest('.line');
    if (!li) return;
    const it = state.items.find((x) => keyOf(x) === li.dataset.key);
    const q = e.target.closest('[data-q]');
    if (q) {
      it.qty += Number(q.dataset.q);
      if (it.drinks && it.drinks.length > it.qty) it.drinks.length = it.qty;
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
    if (!e.target.matches('textarea')) return;
    const li = e.target.closest('.line');
    const it = li && state.items.find((x) => keyOf(x) === li.dataset.key);
    if (!it) return;
    it.note = e.target.value.replace(/\n/g, ' ').slice(0, 160);
    fit(e.target);
    persist();
  });

  function fillTimes() {
    const prev = timeEl.value;
    const planned = slotsForOrder();
    const slots = planned.length ? planned : [{value:'ask',label:'Telefonisch vereinbaren'}];
    timeEl.innerHTML = slots.map((s) => `<option value="${s.value}">${s.label}</option>`).join('');
    if (slots.some((s) => s.value === prev)) timeEl.value = prev;
    timeEl.disabled = slots.length === 0;
    timeHint.textContent = testing ? 'Beispielzeiten ab 13 Uhr. Es wird nichts reserviert.' : planned.length ? 'Bitte lass dir die Zeit telefonisch bestätigen.' : 'Zurzeit gibt es keine festen Zeitfenster.';
    timeHint.hidden = !timeHint.textContent;
  }

  function message() {
    const slot = slotsForOrder().find((s) => s.value === timeEl.value);
    const rows = state.items.map((it) => {
      const d = dish(it.no);
      const drinks = drinkSummary(it,catalog);
      const line = `${it.qty} × ${d.label} – ${lineSum(it)}` + (drinks ? '\n    Inklusive: ' + drinks : '');
      return it.note.trim() ? `${line}\n    Wunsch: ${it.note.trim()}` : line;
    });
    const op = openPrices();
    return [
      ...(testing ? ['TEST – keine Bestellung', ''] : []),
      `🥙 *Anadolu Kebap · ${method()}*`,
      `Merkzettel ${state.number}`,
      '',
      ...rows,
      '',
      ...(pfandSum() ? [`Pfand: ${money.format(pfandSum())}`] : []),
      `*${delivery() ? "Warenwert" : "Summe"}: ${money.format(totalSum())}*${[pfandSum() ? 'inkl. Pfand' : '', op ? `zzgl. ${op === 1 ? '1 Gericht' : `${op} Gerichte`} mit „Preis folgt“` : ''].filter(Boolean).map((x, i) => (i ? `, ${x}` : ` (${x}`)).join('')}${pfandSum() || op ? ')' : ''}`,
      '',
      delivery() ? `Lieferort: ${place.value.trim()} · Kosten und Zeit bitte bestätigen` : `Abholung: ${slot ? slot.text : 'bitte absprechen'}`,
      `Name: ${state.name.trim()}`,
      ...(state.note.trim() ? [`Anmerkung: ${state.note.trim()}`] : []),
    ].join('\n');
  }

  function renderTicket() {
    const slot = slotsForOrder().find((s) => s.value === timeEl.value);
    const r = dlg.dataset.root || '';
    $('[data-service-note]').textContent = testing ? 'Testmodus · Keine Bestellung und kein Anruf.' : delivery() ? 'Lieferanfrage · Warenwert ohne mögliche Lieferkosten. Verfügbarkeit offen.' : 'Abholwunsch · Zeit bitte telefonisch bestätigen lassen.';
    ticketEl.innerHTML = `
      <div class="ticket__head">
        <img class="ticket__logo" src="${r}assets/img/logo-480.webp" width="480" height="157" alt="Anadolu Kebap">
        <span>Wilhelm-Schussen-Straße 20 · Bad Schussenried</span><span>Merkzettel ${state.number}</span>
      </div>
      <ul class="ticket__rows">${state.items.map((it) => `
        <li><span>${it.qty} ×</span><span>${escapeHtml(dish(it.no).label)}${drinkSummary(it,catalog) ? `<small>Inklusive: ${escapeHtml(drinkSummary(it,catalog))}</small>` : ''}${it.note.trim() ? `<small>Wunsch: ${escapeHtml(it.note.trim())}</small>` : ''}</span><b>${lineSum(it)}</b></li>`).join('')}
      </ul>
      ${pfandSum() ? `<p class="ticket__pfand"><span>Pfand</span><b>${money.format(pfandSum())}</b></p>` : ''}
      <p class="ticket__sum"><span>${delivery() ? "Warenwert" : "Summe"}${pfandSum() ? ' inkl. Pfand' : ''}</span><b>${money.format(totalSum())}</b></p>
      ${openPrices() ? '<p class="ticket__tbd">Zzgl. Gerichte mit „Preis folgt“. Den Preis bestätigen wir dir.</p>' : ''}
      <dl class="ticket__meta">
        <div><dt>${delivery() ? "Lieferort" : "Abholung"}</dt><dd>${escapeHtml(delivery() ? place.value.trim() : slot ? slot.label : 'bitte absprechen')}</dd></div>
        <div><dt>Name</dt><dd>${escapeHtml(state.name.trim())}</dd></div>
        ${state.note.trim() ? `<div><dt>Anmerkung</dt><dd>${escapeHtml(state.note.trim())}</dd></div>` : ''}
      </dl>`;
    if (!testing) sendBtn.href = 'tel:' + phone.replace(/\D/g,'').replace(/^0/,'+49');
  }

  function goto(step) {
    if (!lock()) return;
    if (step > 1 && (state.items.length === 0)) step = 1;
    if (step > 1 && missingDrink()) {
      if (state.step !== 1) goto(1);
      const select = [...linesEl.querySelectorAll('[data-drink]')].find(el => !el.value);
      select?.focus();
      select?.reportValidity();
      return;
    }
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
      if (delivery() && place.value.trim().length < 2) {
        place.setCustomValidity('Bitte gib einen Ort oder eine PLZ an.');
        place.reportValidity(); place.focus(); return;
      }
      if (!delivery() && timeEl.value !== 'ask' && !slotsForOrder().some(s=>s.value===timeEl.value)) {
        fillTimes(); timeHint.hidden=false; timeHint.textContent='Bitte wähle deine Zeit noch einmal.'; return;
      }
      nameErr.hidden = true;
      nameEl.removeAttribute('aria-invalid');
      state.number = `${testing ? 'TEST' : 'A'}-${Math.floor(1000 + Math.random() * 9000)}`;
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
    nextBtn.hidden = step === 3;
    nextBtn.textContent = STEPS[step];
    nextBtn.disabled = (step === 1 && state.items.length === 0);
    backBtn.hidden = step !== 2;
    editBtn.hidden = step !== 3;
    sendBtn.hidden = testing || step !== 3 || !statusText().open;
    copyBtn.hidden = step !== 3;
    $('.order__body').scrollTop = 0;
    (step === 2 ? (delivery() ? place : timeEl) : step === 3 ? (sendBtn.hidden ? copyBtn : sendBtn) : null)?.focus({ preventScroll: true });
  }

  place.addEventListener('input',()=>place.setCustomValidity(''));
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
    if (testing || !statusText().open) { e.preventDefault(); return; }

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
    if(!confirm('Bestellzettel wirklich leeren?')) return;
    state.items = []; place.value = ''; state.name = ''; nameEl.value = '';
    state.note = '';
    noteEl.value = '';
    persist(); sync(); goto(1); close();
  });

  let opener = null;
  async function open() {
    opener = document.activeElement;
    await ready;
    if(!lock()) return;
    serviceChanged();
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
  tick();
  return { open, close, add };
}
