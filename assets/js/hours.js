// Öffnungszeiten, „Jetzt geöffnet“ und Zeitfenster für die Abholung.
// Quelle ist die Liste [data-hours] in der Fußzeile jeder Seite (erzeugt aus assets/data/site.json).
// Ist die Schließzeit kleiner als die Öffnungszeit (z. B. 11:00–02:00), geht das Fenster über Mitternacht.

import { testing } from './testmode.js';

const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** "11:00" → "11 Uhr", "11:30" → "11:30 Uhr", "00:00" → "Mitternacht" */
export const nice = (hhmm) => (hhmm === '00:00' ? 'Mitternacht' : `${hhmm.replace(/^0(?=\d)/, '').replace(/:00$/, '')} Uhr`);
export const clock = (min) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

/** Wochentag und Minute in Bad Schussenried, egal wo das Gerät steht */
export function berlinNow() {
  // Festes Beispiel während der Öffnungszeit, unabhängig von Schließtagen und Gerätezeit.
  if (testing) return {day:4, date:Date.UTC(2026,11,17), min:13*60};
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', weekday: 'short', year:'numeric', month:'2-digit', day:'2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  // UTC dient nur zum Addieren von Kalendertagen, auch beim Wechsel der Sommerzeit.
  const date = Date.UTC(+get('year'), +get('month') - 1, +get('day'));
  return { day, date, min: (Number(get('hour')) % 24) * 60 + Number(get('minute')) };
}

/** { Wochentag: { open, close, openText, closeText } }, close ggf. > 1440 */
export function schedule() {
  const out = {};
  for (const li of document.querySelectorAll('[data-hours] > li')) {
    if (!li.dataset.open) continue;
    const open = toMin(li.dataset.open);
    let close = toMin(li.dataset.close);
    if (close <= open) close += 1440;
    out[li.dataset.day] = { open, close, openText: nice(li.dataset.open), closeText: nice(li.dataset.close) };
  }
  return out;
}

/**
 * Öffnungsfenster rund um heute, in Minuten ab heute 0 Uhr.
 * Gestern wird mitgenommen, weil dessen Fenster bis in die Nacht reichen kann.
 */
const isoDay = (date, offset = 0) => new Date(date + offset * 86400000).toISOString().slice(0,10);

export function windows(now = berlinNow()) {
  const days = schedule();
  const { day, date } = now;
  const closed = new Set((document.querySelector('[data-hours]')?.dataset.closedDates || '').split(' '));
  const out = [];
  for (let d = -1; d <= 7; d++) {
    if (closed.has(isoDay(date, d))) continue;
    const wd = (((day + d) % 7) + 7) % 7;
    const s = days[wd];
    if (!s) continue;
    const close = closed.has(isoDay(date, d+1)) ? Math.min(s.close,1440) : s.close;
    out.push({ ...s, start:d*1440+s.open, end:d*1440+close, offset:d, weekday:wd,
      close, closeText:close===1440 ? 'Mitternacht' : s.closeText });
  }
  return out;
}

export function statusText() {
  const now = berlinNow();
  const { min } = now;
  const ws = windows(now);
  if (testing) return {open:true, text:'Testmodus · simulierte Uhrzeit 13 Uhr', window:ws.find(w => min >= w.start && min < w.end) || {offset:0}};
  const cur = ws.find((w) => min >= w.start && min < w.end);
  if (cur) {
    const left = cur.end - min;
    if (left <= 45) return { open: true, text: `Geöffnet, schließt um ${cur.closeText.replace('Mitternacht', '24 Uhr')}`, window: cur };
    return { open: true, text: `Jetzt geöffnet bis ${cur.closeText}`, window: cur };
  }
  const next = ws.find((w) => w.start > min);
  if (!next) return { open: false, text: 'Gerade geschlossen' };
  const when = next.start < 1440 ? `heute ab ${next.openText}` : next.start < 2880 ? `morgen ab ${next.openText}` : `${WEEKDAYS[next.weekday]} ab ${next.openText}`;
  return { open: false, text: `Gerade geschlossen, ${when}`, next };
}

/** Bezeichnung einer Abholzeit (Minute ab heute 0 Uhr) aus Sicht von jetzt */
export function slotLabel(m, w) {
  const off = Math.floor(m / 1440);
  const t = `${clock(m)} Uhr`;
  if (off <= 0) return { label: `Heute, ${t}`, text: `heute, ${t}` };
  if (off === 1 && w.offset === 0) return { label: `Heute Nacht, ${t}`, text: `heute Nacht, ${t}` };
  if (off === 1) return { label: `Morgen, ${t}`, text: `morgen, ${t}` };
  if (off === 2 && w.offset === 1) return { label: `Morgen Nacht, ${t}`, text: `morgen Nacht, ${t}` };
  return { label: `${WEEKDAYS[w.weekday]}, ${t}`, text: `${WEEKDAYS[w.weekday]}, ${t}` };
}

export function initHours() {
  const targets = document.querySelectorAll('[data-status]');
  function refresh() {
    const { open, text } = statusText();
    const { day, date } = berlinNow();
    for (const note of document.querySelectorAll('[data-closure-end]')) {
      note.hidden = testing || isoDay(date) > note.dataset.closureEnd;
    }
    for (const el of targets) {
      el.textContent = text;
      el.classList.toggle('is-open', open);
    }
    // „Heute“ markieren. Nach Mitternacht im Fenster von gestern zählt noch gestern.
    const st = statusText();
    const today = st.open && st.window.offset === -1 ? (day + 6) % 7 : day;
    for (const li of document.querySelectorAll('[data-hours] > li, .hours-table tr')) {
      li.classList.toggle('is-today', Number(li.dataset.day) === today);
    }
  }
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  function tick() { refresh(); setTimeout(tick,60020-Date.now()%60000); }
  tick();
}
