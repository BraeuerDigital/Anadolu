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

  // Alle Koordinaten in Prozent der Bühne. Die unterste Lage bleibt
  // auf dem Brett, jede weitere hebt die darüberliegenden Zutaten an.
  const stage = hero.querySelector('[data-oven]');
  const plates = new Map();
  let prevBase;
  const make = (key, file) => {
    const node = document.createElement('div'), pic = new Image();
    node.className = 'food-layer';
    node.dataset.food = key;
    pic.alt = '';
    pic.src = 'assets/hero/ofen/' + file + '.webp';
    node.append(pic);
    stage.append(node);
    plates.set(key,node);
    return node;
  };
  function land(node, delay, leaving = false) {
    const img = node.firstChild;
    img.getAnimations().forEach(a=>a.cancel());
    if (reduced) return;
    const turn = Math.random()*12 - 6;
    const fall = Math.max(105,stage.clientHeight*.55);
    img.animate(leaving ? [
      {opacity:1,transform:'none'},
      {opacity:0,transform:'translate(8%,-60%) rotate(-7deg)'}
    ] : [
      {opacity:0,transform:'translate(0,-'+fall+'px) rotate('+turn+'deg)',easing:'ease-in'},
      {opacity:1,offset:.36},
      {transform:'translateY(4%)',offset:.76,easing:'ease-out'},
      {transform:'translateY(-4%)',offset:.9},
      {transform:'none',opacity:1}
    ],{duration:leaving?230:510,delay,fill:'backwards'}).finished.then(()=>{
      if(leaving) {node.remove();plates.delete(node.dataset.food);}
    }).catch(()=>{});
  }
  function syncPhoto(){
    const s=read(), wrap=s.base==='duerum', switched=prevBase!==s.base;
    const seen=new Set();
    let z=1, delay=0, adding=false;
    const layer=(key,file,x,y,w,h,angle=0,moving=true)=>{
      const old=plates.get(key), el=old || make(key,file);
      seen.add(key);
      const appear=!old || el.classList.contains('leaving') || switched;
      el.classList.remove('leaving');
      Object.assign(el.style,{left:x+'%',bottom:y+'%',width:w+'%',height:h+'%',rotate:angle+'deg',zIndex:z++});
      if(appear && moving){
        land(el,delay);
        adding=true;
        if(switched || !prevBase) delay+=72;
      }
    };
    if(wrap) layer('wrap','yufka',5,17,90,35,-2,false);
    else layer('bread','boden',10,16,80,22,1,false);
    let at = wrap ? 25 : 23;
    const green = (key,y,w,h,turn,dx=0) => {
      if(!s.veg.includes(key) && !s.extras.includes(key)) return;
      layer(key,key,(100-w)/2+dx,at+y,w,h,turn);
      at += wrap?2.45:3.05;
    };
    green('salat',-1,86,17,-2);
    green('weisskraut',-1,77,14,2,-2);
    green('rotkraut',0,78,13,-3,3);
    const falafel=s.meat==='falafel';
    layer(s.meat,s.meat,wrap?12:9,at,wrap?76:82,falafel?22:18,wrap?-2:1);
    at+=falafel?9:7;
    green('zwiebel',-1,70,13,3,2);
    green('tomate',0,73,14,-3,-1);
    green('kaese',-1,67,13,1,-2);
    green('peperoni',0,57,12,-4,4);
    s.sauces.forEach((sauce,i)=>{
      layer(sauce,sauce,13+4*i,at-2+i*2.6,72-i*5,12,[-1,3,-4][i]);
    });
    if(wrap){
      layer('lip','yufka',5,17,90,35,-2,false);
    }else{
      const cover=Math.min(53,at+5+s.sauces.length*1.35);
      layer('lid','deckel',10,cover,80,36,-2,false);
      const lid=plates.get('lid');
      if(!reduced && adding && prevBase && !switched){
        lid.getAnimations().filter(a=>a instanceof Animation && a.effect?.target===lid && a.id==='open').forEach(a=>a.cancel());
        lid.animate([{transform:'none'},{transform:'translateY(-24%) rotate(-4deg)',offset:.28},{transform:'translateY(-20%) rotate(-3deg)',offset:.58},{transform:'none'}],{id:'open',duration:650,easing:'ease-in-out'});
      }
    }
    for(const [key,el] of plates){
      if(seen.has(key)||el.classList.contains('leaving'))continue;
      if(reduced || switched || !el.firstChild.complete){el.remove();plates.delete(key);continue;}
      el.classList.add('leaving');land(el,0,true);
    }
    prevBase=s.base;
  }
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

  document.addEventListener('anadolu:closed',()=>setDone(false));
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
