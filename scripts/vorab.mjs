// Erzeugt die erste Fassung der Beispiele vorab (kostet API-Guthaben, etwa 3 bis 4 Cent je Beispiel).
//   node scripts/vorab.mjs [id ...]          schreibt public/beispiele/<id>.v1.json
//   MODELL_AUFBEREITEN=claude-haiku-5-5 node scripts/vorab.mjs rucksack --probe   nur anzeigen, nichts schreiben
import './env.mjs';
import fs from 'node:fs';
import { kosten } from './env.mjs';
const { aufbereitenGeprueft: aufbereiten } = await import('../lib/ki.js');
const { pruefe } = await import('../public/pruefung.js');

const args = process.argv.slice(2);
const probe = args.includes('--probe');
const ids = args.filter((a) => !a.startsWith('--'));
const alle = JSON.parse(fs.readFileSync('public/beispiele/beispiele.json', 'utf8')).map((b) => b.id);
let summe = 0;
for (const id of ids.length ? ids : alle) {
  const rohdaten = fs.readFileSync(`public/beispiele/${id}.txt`, 'utf8');
  const r = await aufbereiten({ rohdaten });
  const k = kosten(r.modell, r.usage) + (r.usageKorrektur ? kosten(r.usageKorrektur.modell, r.usageKorrektur) : 0); summe += k;
  console.log(`\n== ${id}: ${(r.ms / 1000).toFixed(1)} s, ${r.modell}, ${r.usage.input_tokens} ein / ${r.usage.output_tokens} aus, ${(k * 100).toFixed(2)} Cent`);
  if (r.korrektur) console.log(`  Korrektur (${(r.korrektur.ms / 1000).toFixed(1)} s, ${r.korrektur.behoben ? 'behoben' : 'NICHT behoben'}): ${r.korrektur.punkte.join(' / ')}`);
  for (const p of pruefe(r.daten, rohdaten)) console.log(`  ${p.status.padEnd(7)} ${p.titel}${p.details.length ? '  -> ' + p.details.join(' | ') : ''}`);
  if (probe) console.log(JSON.stringify(r.daten, null, 1).slice(0, 6000));
  else fs.writeFileSync(`public/beispiele/${id}.v1.json`, JSON.stringify({ daten: r.daten, ms: r.ms, modell: r.modell, korrektur: r.korrektur, erzeugt: new Date().toISOString() }, null, 1));
}
console.log(`\nzusammen etwa ${(summe * 100).toFixed(2)} Cent (US-Dollar)`);
