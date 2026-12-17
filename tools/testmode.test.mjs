import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const {hours, closedDates} = JSON.parse(readFileSync(new URL('../assets/data/site.json',import.meta.url)));
globalThis.location = {search:'?test=1'};
globalThis.document = {
  querySelector:()=>({dataset:{closedDates:closedDates.join(' ')}}),
  querySelectorAll:()=>hours.map(dataset=>({dataset}))
};
const {statusText,berlinNow}=await import('../assets/js/hours.js?v=test1');
const {pickup}=await import('../assets/js/pickup.js?v=test1');
assert.equal(berlinNow().min,780);
assert.equal(statusText().open,true);
assert.match(statusText().text,/Testmodus/);
assert.equal(pickup()[1].label,'Heute, 13:30 Uhr');
console.log('Testmodus und Beispielzeiten aktiv.');
