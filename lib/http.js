// Kleine Helfer für die beiden Vercel-Funktionen.
const zugriffe = new Map(); // einfache Bremse pro IP (gilt nur innerhalb einer Instanz)

export function gebremst(req, art, limit, fensterMs = 10 * 60 * 1000) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const schluessel = `${art}:${ip}`;
  const jetzt = Date.now();
  const liste = (zugriffe.get(schluessel) || []).filter((t) => jetzt - t < fensterMs);
  if (liste.length >= limit) return true;
  liste.push(jetzt);
  zugriffe.set(schluessel, liste);
  return false;
}

export async function lesBody(req, max = 40000) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  let roh = '';
  for await (const teil of req) { roh += teil; if (roh.length > max) throw new Error('Anfrage zu groß'); }
  return JSON.parse(roh || '{}');
}

export function sende(res, status, daten) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(daten));
}

export function meldung(e) {
  const t = String(e?.message || e);
  if (/ANTHROPIC_API_KEY/.test(t)) return 'Auf dem Server ist kein API-Schlüssel hinterlegt.';
  if (/leer|zu lang|zu groß|fehlt/.test(t)) return t;
  if (e?.status === 429 || e?.status === 529) return 'Claude ist gerade ausgelastet. Bitte gleich noch einmal versuchen.';
  return 'Das hat nicht geklappt. Bitte noch einmal versuchen.';
}
