// Fotokonfigurator für beide Brote. Positionen relativ zum Food-Foto.
import { reduced, money, escapeHtml } from './core.js';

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

  const done = hero.querySelector('[data-done]');
  const completeBtn = hero.querySelector('[data-complete]');
  const live = hero.querySelector('[data-builder-live]');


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
    const basePrice = menu?.get(matchDish({...s, extras:[]}))?.price;
    const cheesePrice = menu?.get(matchDish({...s, extras:['kaese']}))?.price;
    const cheese = form.querySelector('label[for=b-extra-kaese]');
    if (cheese && cheesePrice > basePrice) {
      let delta = cheese.querySelector('small');
      if(!delta) { delta=document.createElement('small'); cheese.append(delta); }
      delta.textContent = '+' + money.format(cheesePrice-basePrice);
    }
    form.querySelector('[data-price]').textContent = d ? money.format(d.price) : '';
    form.querySelector('[data-tab="sossen"]').textContent = 'Soßen ' + s.sauces.length + '/3';
    form.querySelectorAll('input[name=sauce]').forEach(x=> x.disabled = !x.checked && s.sauces.length >= 3);
    hero.querySelectorAll('[data-sum-match]').forEach((el) => {
      if (!d) { el.innerHTML = ''; return; }
      el.innerHTML = `<span class="match__label">Auf der Karte</span><span class="match__name">Nr.&nbsp;${escapeHtml(d.no)} ${escapeHtml(d.name)}</span><span class="match__price">${money.format(d.price)}</span>`;
    });
    hero.querySelectorAll('[data-sum-link]').forEach((a) => { a.href = `${a.dataset.base}#nr-${no}`; });
  }

  const photo = hero.querySelector('[data-photo]');
  const pcfg = JSON.parse(photo.dataset.photo);
  const stack = photo.querySelector('[data-stack]');
  const pSmall = matchMedia('(max-width:760px)').matches;
  const els = { base: {}, layer: {} };
  const make = (cls, src) => {
    const img = new Image();
    img.className = cls;
    img.alt = '';
    img.src = pcfg.dir + src;
    stack.append(img);
    return img;
  };
  const imgFile = k => k + (pSmall ? '-s' : '') + '.webp';
  let wrap, filling;
  const buildWrap = () => {
    if (wrap) return;
    wrap = make('wrap-bread','yufka.jpg');
    filling = document.createElement('div');
    filling.className = 'wrap-fill';
    stack.append(filling);
    const meat = make('wrap-strip','fuellungen.png');
    filling.append(meat);
  };
  for (const m of pcfg.bases) els.base[m] = make('stack__base',imgFile('basis-'+m));
  pcfg.order.forEach((k,i)=>{
    const el = make('stack__l',imgFile(k));
    el.style.zIndex = i+5;
    els.layer[k] = el;
  });
  const hot = make('stack__glut',imgFile('glut'));
  hot.style.setProperty('--gh',pcfg.glut[3]);
  let last = null;
  function fall(el, delay = 0, out = false) {
    if (reduced) return;
    el.getAnimations().forEach(a => a.cancel());
    const drop = Math.max(100,stack.clientHeight * .65);
    const angle = Math.random()*14 - 7;
    const frames = out ? [
      {transform:'none',opacity:1},{transform:'translate(4%,-48%) rotate(5deg)',opacity:0}
    ] : [
      {transform:'translate(2%,-'+drop+'px) rotate('+angle+'deg)',opacity:0, easing:'cubic-bezier(.36,0,.8,.55)'},
      {transform:'translateY(4%)',opacity:1,offset:.74,easing:'ease-out'},
      {transform:'translateY(-3%)',offset:.87}, {transform:'none',opacity:1}
    ];
    el.animate(frames,{duration:out?250:480,delay,fill:'backwards'});
  }
  function syncPhoto() {
    const s = read();
    const roll = s.base === 'duerum';
    const meatChange = last && s.meat !== last.meat;
    if (roll || meatChange) buildWrap();
    const swap = last && last.base !== s.base;
    stack.classList.toggle('is-wrap',roll);
    const active = new Set([...s.veg,...s.extras,...s.sauces]);
    const fullness = Math.min(1,(s.veg.length+s.extras.length*1.15+s.sauces.length*.4)/8);
    stack.style.setProperty('--full',fullness);
    for(const [m,img] of Object.entries(els.base)) img.classList.toggle('is-on',!roll && s.meat===m);
    if(roll || meatChange) {
      filling.firstChild.style.top = ({hack:'0%',haehnchen:'-100%',falafel:'-200%'})[s.meat];
      if (swap || meatChange) {
        fall(filling);
        // Das Brot-Foto enthält die fertige Füllung. Das fallende Stück
        // verschwindet beim Auftreffen hinter den vorderen Zutaten.
        if (!roll && !reduced) filling.animate([
          {opacity:1},{opacity:1,offset:.60},{opacity:0}
        ],{duration:480});
      }
    }
    let count = 0;
    for(const k of pcfg.order) {
      const el = els.layer[k], want = active.has(k), prev = el.classList.contains('is-on');
      const [x,y,w,h] = pcfg.layers[k];
      const lift = fullness * (roll ? .105 : .063) * (1-y);
      const box = roll ? [.09+x*.85, .26+y*.57-lift,w*.85,h*.57] : [x,y+.026-lift,w,h];
      box.forEach((v,i)=>el.style.setProperty('--'+'xywh'[i],v));
      el.classList.toggle('is-on',want);
      if (want && (!prev || swap)) fall(el, (swap || !last) ? 160 + count++ * 85 : 0);
      else if (!want && prev) fall(el,0,true);
    }
    last = s;
  }
  hero.classList.add('is-photo');
  photo.classList.add('is-placed');
  stack.classList.add('is-live');
  syncPhoto();
  summary();
  // ---------- Bedienung ----------
  form.addEventListener('change', (e) => {

    const s = read();
    // höchstens drei Soßen
    if (e.target.name === 'sauce' && s.sauces.length > 3) { e.target.checked = false; s.sauces = read().sauces; live.textContent = 'Höchstens drei Soßen.'; }

    syncPhoto();
    setDone(false);
    summary();
    const el = e.target;
    const what = LABEL[el.value] || el.value;
    if (el.type === 'checkbox') live.textContent = `${what} ${el.checked ? 'dazu' : 'weg'}.`;
    else live.textContent = `${what} gewählt.`;

  });
  form.addEventListener('submit', (e) => { e.preventDefault(); });
  // Bestellen: passendes Gericht der Karte mit der Zusammenstellung als Wunsch in den Warenkorb legen
  const wish = (s) => {
    const meat = s.meat === 'falafel' ? [] : [LABEL[s.meat]];
    const extras = s.extras.filter((x) => x !== 'kaese').map((v) => LABEL[v]);
    const inside = [...s.veg.map((v) => LABEL[v]), ...extras];
    const parts = [...meat, s.veg.length ? inside.join(', ') : ['ohne Gemüse', ...extras].join(', '), s.sauces.length ? 'Soße: ' + s.sauces.map((v) => LABEL[v]).join(', ') : 'ohne Soße'];
    return parts.join(' · ');
  };
  completeBtn.addEventListener('click', () => {

    const s = read();
    const no = matchDish(s);
    const note = wish(s);
    document.dispatchEvent(new CustomEvent('anadolu:add', { detail: {
      no, note, key: `${no}|${note}`, el: completeBtn,
      done: (ok) => {
        if (!ok) { document.querySelector('.top__order')?.click(); return; }

        setDone(true, true);

      },
    } }));
  });
  // Handy: Zutaten einklappen, damit das Gericht mehr Platz hat
  hero.querySelector('[data-collapse]')?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    const on = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', String(!on));
    form.classList.toggle('is-collapsed', on);

  });
  hero.querySelector('[data-reset]')?.addEventListener('click', () => {

    write(DEFAULT); selectTab(tabs[0].dataset.tab);

    syncPhoto();
    setDone(false);
    summary();
    live.textContent = 'Zurückgesetzt.';

  });
  hero.querySelectorAll('[data-again]').forEach((b) => b.addEventListener('click', () => {

    setDone(false);
    form.querySelector('input:checked')?.focus();

  }));

  let doneT;
  function setDone(on, announce) {
    clearTimeout(doneT);
    form.inert = on; hero.classList.toggle('is-done', on);


    if (!on) { done.hidden = true; done.classList.remove('is-in');  return; }

    const wait = 0;
    doneT = setTimeout(() => {
      done.hidden = false;
      requestAnimationFrame(() => { done.classList.add('is-in'); done.querySelector("button")?.focus({preventScroll:true}); });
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

}
