import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offersFor, changeBurger } from '../assets/js/pairings.js';
const {categories,upsell} = JSON.parse(readFileSync(new URL('../assets/data/menu.json',import.meta.url)));
const menu = new Map();
for (const c of categories) {
  for (const item of c.items) {
    menu.set(item.no, {...item,category:c.id});
    if (item.family != null) menu.set(item.no+'-40',{...item,no:item.no+'-40',price:item.family,category:c.id});
  }
}
for (const dip of upsell.dips) menu.set(dip.no,{...dip,category:'dips'});
const offers = no => offersFor(menu.get(no),menu,upsell);
const ids = no => offers(no).map(o=>o.item.no);
let count = 0;
for (const d of menu.values()) {
  const options = offers(d.no);
  if (['getraenke','dips'].includes(d.category)) { assert.equal(options.length,0); continue; }
  count++;
  assert(options.length && options.length<=4,d.no);
  assert.equal(new Set(ids(d.no)).size,options.length);
  assert(!ids(d.no).includes(d.no));
  if (/pommes/i.test(d.name+' '+d.desc)) assert(!ids(d.no).includes('32'),d.no);
  if (d.category==='menue') assert(!options.some(o=>o.item.category==='getraenke'));
  for (const o of options) {
    assert(o.picture>=0 && o.picture<12 && Number.isFinite(o.price) && o.price>0,d.no);
    if (!o.swap) assert.equal(o.price,o.item.price);
  }
  if (d.no.endsWith('-40')) assert.deepEqual(ids(d.no),ids(d.no.split('-')[0]));
}
for (const n of ['13','16']) assert.deepEqual(ids(n),['32','dip-k','dip-m','g1']);
for (const n of ['14','15','17','18']) assert.deepEqual(ids(n),['dip-k','dip-m','g1']);
for (const [no,price] of [['19',3],['21',3.5],['23',3.5]]) {
  const burger={no,qty:2,note:'ohne Zwiebel'};
  const basket=[burger];
  const option=offers(no)[0];
  assert(option.swap && option.price===price);
  const target=changeBurger(basket,burger,upsell);
  assert.equal(target.no,option.item.no);
  assert.equal(target.note,burger.note);
  assert.equal(burger.qty,1);
  changeBurger(basket,target,upsell,true);
  assert.deepEqual(basket,[{no,qty:2,note:'ohne Zwiebel'}]);
}
const sum = nums => nums.map(no=>menu.get(no)).reduce((acc,d)=>acc+d.price+(d.pfand||0),0);
assert.equal(sum(['13','32','dip-k']),11.5);
assert.equal(sum(['13','32','dip-k','dip-m','g1']),14.75);
assert.equal(sum(['14','dip-k','dip-k']),7.5);
console.log(count+' Speisen und Größen geprüft. Preise, Pfand, Burgerwechsel und Rückwechsel stimmen.');
