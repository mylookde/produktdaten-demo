// POST { rohdaten, stand: { produkt, seite }, wunsch, von? } -> { daten: { hinweis, aenderungen, ... }, ms, modell, korrektur }
import { aendernGeprueft, MAX_ROHDATEN, MAX_WUNSCH } from '../lib/ki.js';
import { gebremst, lesBody, sende, meldung } from '../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sende(res, 405, { fehler: 'Nur POST' });
  if (gebremst(req, 'aendern', 30)) return sende(res, 429, { fehler: 'Zu viele Änderungen in kurzer Zeit. Bitte in ein paar Minuten weitermachen.' });
  try {
    const { rohdaten, stand, wunsch, von, stufe } = await lesBody(req);
    if (typeof wunsch !== 'string' || !wunsch.trim()) throw new Error('Der Wunsch ist leer.');
    if (wunsch.length > MAX_WUNSCH) throw new Error(`Der Wunsch ist zu lang (höchstens ${MAX_WUNSCH} Zeichen).`);
    if (typeof rohdaten !== 'string' || rohdaten.length > MAX_ROHDATEN) throw new Error('Die Rohdaten fehlen oder sind zu lang.');
    if (!stand?.produkt || !stand?.seite || JSON.stringify(stand).length > 30000) throw new Error('Der Stand der Seite fehlt oder ist zu lang.');
    const { daten, ms, modell, usage, korrektur } = await aendernGeprueft({ rohdaten, stand, wunsch: wunsch.trim(), von: typeof von === 'string' ? von.slice(0, 40) : '', stufe: stufe === 'schnell' ? 'schnell' : 'genau' });
    console.log('aendern', ms, 'ms', modell, JSON.stringify(usage), korrektur ? 'korrigiert' : '');
    sende(res, 200, { daten, ms, modell, korrektur });
  } catch (e) {
    console.error(e);
    sende(res, e?.status === 429 ? 429 : 500, { fehler: meldung(e) });
  }
}
