import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { includedDrinks, lineDeposit, drinkSummary } from '../assets/js/drinks.js';
import { statusText } from '../assets/js/hours.js';
import { pickup } from '../assets/js/pickup.js';

const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const {categories} = JSON.parse(read('assets/data/menu.json'));
const catalog = new Map(categories.flatMap(c => c.items.map(it => [it.no, {...it,category:c.id,label:it.name}])));
const drinks = categories.find(c=>c.id==='getraenke').items;
assert.equal(drinks.length,8);
for (const drink of drinks) {
  const deposit = drink.no === 'g7' ? 0 : .25;
  assert.equal(lineDeposit({no:drink.no,qty:3},catalog),3*deposit);
  for (let n=126;n<=131;n++) {
    const menu={no:String(n),qty:1,drinks:[drink.no]};
    assert.equal(includedDrinks(menu,catalog)[0].name,drink.name);
    assert.equal(lineDeposit(menu,catalog),deposit);
  }
}
const combo={no:'128',qty:3,drinks:['g7','g8','g7']};
assert.equal(lineDeposit(combo,catalog),.25);
assert.equal(drinkSummary(combo,catalog),'2 × Ayran, 1 × Red Bull');
combo.qty=1;
assert.equal(lineDeposit(combo,catalog),0);
combo.drinks=['32'];
assert.equal(includedDrinks(combo,catalog)[0],null);
const html=read('speisekarte/index.html');
assert.match(html,/id="nr-g7"[^]*?pfandfrei<\/small>/);
const {hours,closedDates}=JSON.parse(read('assets/data/site.json'));
assert.ok(html.includes('data-closed-dates="'+closedDates.join(' ')+'"'));
globalThis.document = {
  querySelector:()=>({dataset:{closedDates:closedDates.join(' ')}}),
  querySelectorAll:()=>hours.map(dataset=>({dataset}))
};
const NativeDate=Date;
let now;
globalThis.Date=class extends NativeDate {
  constructor(...args){super(...(args.length?args:[now]));}
};
for(const [date,expected] of [
  ['2026-12-23T21:59',true],['2026-12-23T22:00',false],
  ['2026-12-24T00:01',false],['2026-12-24T13:00',false],
  ['2026-12-25T16:00',false],['2026-12-26T10:59',false],
  ['2026-12-26T11:00',true],['2027-12-24T11:00',true]
]) {
  now=date+':00+01:00';
  const state=statusText();
  assert.equal(state.open,expected,date);
  if (!expected) {
    assert.equal(pickup().length,0);
    assert.equal(state.next.weekday,6);
    assert.equal(state.next.open,660);
  }
}
globalThis.Date=NativeDate;
console.log('8 Einzelgetränke, 48 Menükombinationen, gemischte Mengen, Feiertage und Wiederöffnung geprüft.');
