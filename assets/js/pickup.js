// Abholzeiten aus den Öffnungszeiten.
// Bestellt werden kann nur, solange geöffnet ist: frühestens LEAD Minuten ab jetzt, im Raster von STEP Minuten,
// letzte Abholung LAST Minuten vor Ladenschluss (auch nach Mitternacht). Ist geschlossen, gibt es keine Zeiten
// und die Bestellung ist gesperrt (siehe order.js).

import { berlinNow, windows, slotLabel } from './hours.js?v=pfand1';

const LEAD = 20;
const STEP = 15;
const LAST = 15;

export function pickup() {
  const { min } = berlinNow();
  const w = windows().find((x) => min >= x.start && min < x.end - LAST);
  if (!w) return [];
  const out = [{ value: 'asap', label: 'So schnell wie möglich', text: 'so schnell wie möglich' }];
  for (let m = Math.max(w.start, Math.ceil((min + LEAD) / STEP) * STEP); m <= w.end - LAST; m += STEP) {
    const { label, text } = slotLabel(m, w);
    out.push({ value: `t${m}`, label, text });
  }
  return out;
}

/** Kann gerade bestellt werden? */
export const canOrder = () => pickup().length > 0;
