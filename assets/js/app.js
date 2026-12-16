// Einstieg. Gemeinsame Bausteine für alle Seiten, Szenen je Seite werden erst bei Bedarf geladen.

import { initTransitions, initHeader, initNavi, initReveal, initTilt, initMagnet, initCursor, initStory, initRail } from './ui.js';
import { initHours } from './hours.js';
import { initOrder } from './order.js?v=studio2';

const page = document.documentElement.dataset.page;
const safe = (name, fn) => { try { fn(); } catch (err) { console.error(`[anadolu] ${name}`, err); } };

safe('transition', initTransitions);
safe('header', initHeader);
safe('navi', initNavi);
safe('hours', initHours);
safe('order', initOrder);
safe('reveal', initReveal);
safe('tilt', initTilt);
safe('magnet', initMagnet);
safe('cursor', initCursor);

if (page === 'start') {
  import('./hero.js?v=studio2').then((m) => m.initHero()).catch((e) => console.error('[anadolu] hero', e));
  safe('story', initStory);
  safe('rail', initRail);
}
if (page === 'speisekarte') import('./karte.js').then((m) => safe('karte', m.initKarte));
