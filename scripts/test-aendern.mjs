// Spielt Zurufe nacheinander gegen die erste Fassung eines Beispiels durch, wie in der Oberfläche
// (kostet API-Guthaben, mit Haiku 5.5 unter 0,2 Cent je Zuruf).
//   node scripts/test-aendern.mjs rucksack 0 3 5     Zurufe nach Nummer, ohne Nummern alle
//   STUFE=schnell node scripts/test-aendern.mjs ...   mit Haiku statt Sonnet
import './env.mjs';
import fs from 'node:fs';
import { kosten } from './env.mjs';
const { aendernGeprueft: aendern, FELDER } = await import('../lib/ki.js');
const { pruefe } = await import('../public/pruefung.js');

const [id, ...nr] = process.argv.slice(2);
const beispiel = JSON.parse(fs.readFileSync('public/beispiele/beispiele.json', 'utf8')).find((b) => b.id === id);
const rohdaten = fs.readFileSync(`public/beispiele/${id}.txt`, 'utf8');
let stand = JSON.parse(fs.readFileSync(`public/beispiele/${id}.v1.json`, 'utf8')).daten;
const zurufe = nr.length ? nr.map((n) => beispiel.zurufe[Number(n)]) : beispiel.zurufe;
let summe = 0;
const out = [];
for (const z of zurufe) {
  const r = await aendern({ rohdaten, stand, wunsch: z.text, von: z.von, stufe: process.env.STUFE || 'genau' });
  const k = kosten(r.modell, r.usage); summe += k;
  const seite = { ...stand.seite }; const geaendert = [];
  for (const f of FELDER) { const neu = r.daten.aenderungen[f]; if (neu !== null && JSON.stringify(neu) !== JSON.stringify(seite[f])) { seite[f] = neu; geaendert.push(f); } }
  stand = { ...stand, seite, offene_fragen: [...stand.offene_fragen, ...r.daten.offene_fragen_neu] };
  const fehler = pruefe(stand, rohdaten).filter((p) => p.status !== 'ok' && !p.titel.startsWith('EAN'));
  out.push(`\n== ${id} | ${z.von}: ${z.text}\n  ${(r.ms / 1000).toFixed(1)} s, ${r.usage.output_tokens} Tokens aus, ${(k * 100).toFixed(2)} Cent | geändert: ${geaendert.join(', ') || 'nichts'}\n  Zusammenfassung: ${r.daten.zusammenfassung}${r.korrektur ? `\n  Korrektur (${(r.korrektur.ms / 1000).toFixed(1)} s, ${r.korrektur.behoben ? 'behoben' : 'NICHT behoben'}): ${r.korrektur.punkte.join(' / ')}` : ''}\n  Hinweis: ${r.daten.hinweis}\n  Neue Fragen: ${r.daten.offene_fragen_neu.join(' / ')}\n  Prüfung: ${fehler.map((p) => p.status + ' ' + p.titel + ' ' + p.details.join(' | ')).join(' ; ') || 'alles ok'}`
    + geaendert.filter((f) => ['h1', 'unterzeile', 'einleitung', 'meta_titel', 'hauptkeyword'].includes(f)).map((f) => `\n  ${f}: ${seite[f]}`).join(''));
}
console.log(out.join('\n') + `\n\n${id}: zusammen ${(summe * 100).toFixed(2)} Cent`);
