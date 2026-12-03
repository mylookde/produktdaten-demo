// POST { rohdaten, keyword? } -> { daten: { produkt, offene_fragen, seite }, ms, modell }
import { aufbereitenGeprueft, MAX_ROHDATEN } from '../lib/ki.js';
import { gebremst, lesBody, sende, meldung } from '../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sende(res, 405, { fehler: 'Nur POST' });
  if (gebremst(req, 'aufbereiten', 8)) return sende(res, 429, { fehler: 'Zu viele Anfragen. Bitte in ein paar Minuten noch einmal versuchen.' });
  try {
    const { rohdaten, keyword } = await lesBody(req);
    if (typeof rohdaten !== 'string' || rohdaten.trim().length < 20) throw new Error('Die Rohdaten sind leer oder zu kurz.');
    if (rohdaten.length > MAX_ROHDATEN) throw new Error(`Die Rohdaten sind zu lang (höchstens ${MAX_ROHDATEN} Zeichen).`);
    const kw = typeof keyword === 'string' ? keyword.trim().slice(0, 60) : '';
    const { daten, ms, modell, usage, korrektur } = await aufbereitenGeprueft({ rohdaten, keyword: kw });
    console.log('aufbereiten', ms, 'ms', modell, JSON.stringify(usage), korrektur ? 'korrigiert' : '');
    sende(res, 200, { daten, ms, modell, korrektur });
  } catch (e) {
    console.error(e);
    sende(res, e?.status === 429 ? 429 : 500, { fehler: meldung(e) });
  }
}
