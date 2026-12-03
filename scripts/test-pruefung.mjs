// Tests für die festen Prüfregeln (ohne KI, kostenlos).  npm test
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { pruefe, eanGueltig, zahlenIn, jsonLd, grundpreis, stilBereinigen } from '../public/pruefung.js';

const roh = (id) => fs.readFileSync(`public/beispiele/${id}.txt`, 'utf8');
const finde = (erg, teil) => erg.find((x) => x.titel.includes(teil));
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };

const basis = {
  produkt: {
    name: 'Kammlinie Trail 30', marke: 'Kammlinie', kategorie: 'Wanderrucksäcke', variantenachse: 'Farbe',
    varianten: [
      { wert: 'Schwarz', sku: 'KL-TR30-01', ean: '2004173000018', preis: 89.9 },
      { wert: 'Oliv', sku: 'KL-TR30-02', ean: '2004173000025', preis: 89.9 },
      { wert: 'Blau', sku: 'KL-TR30-03', ean: '2004173000036', preis: 89.9 },
    ],
    merkmale: [
      { name: 'Volumen', wert: '30 l', quelle: '30 Liter' },
      { name: 'Gewicht', wert: '1.120 g', quelle: '1120 g' },
      { name: 'Rückenlänge', wert: '42 bis 52 cm', quelle: '42-52cm' },
    ],
  },
  seite: {
    hauptkeyword: 'Tagesrucksack 30 Liter',
    h1: 'Kammlinie Trail 30: Tagesrucksack 30 Liter mit Regenhülle',
    unterzeile: 'Leichter Rucksack für Tageswanderungen.',
    vorteile: ['Nur 1,12 kg leicht', 'Regenhülle im Bodenfach', 'In 3 Farben'],
    einleitung: 'Der Kammlinie Trail 30 ist ein leichter Tagesrucksack mit 30 Liter Volumen.',
    abschnitte: [{ h2: 'Wie schwer ist er?', text: 'Er wiegt 1120 g.' }, { h2: 'Passt er mir?', text: 'Die Rückenlänge ist von 42 bis 52 cm verstellbar.' }],
    faq: [{ frage: 'a?', antwort: 'b' }, { frage: 'c?', antwort: 'd' }, { frage: 'e?', antwort: 'f' }],
    meta_titel: 'Tagesrucksack 30 Liter Kammlinie Trail 30 kaufen',
    meta_beschreibung: 'Tagesrucksack 30 Liter: Der Kammlinie Trail 30 wiegt 1,12 kg, hat eine Regenhülle im Bodenfach und eine verstellbare Rückenlänge.',
    slug: 'kammlinie-trail-30', bild_alt: 'Rucksack in Schwarz',
  },
};
const kopie = () => structuredClone(basis);

test('EAN-Prüfziffer', () => {
  assert.equal(eanGueltig('2004173000018'), true);
  assert.equal(eanGueltig('2004173000036'), false);
  assert.equal(eanGueltig('123'), false);
});

test('Zahlen: Tausenderpunkt und Dezimalkomma', () => {
  assert.deepEqual(zahlenIn('0-1.650 min-1, 1,5 - 13 mm, 89.9').map((z) => z.wert), [0, 1650, 1, 1.5, 13, 89.9]);
});

test('Rucksack: belegte Seite besteht, falsche EAN wird gemeldet', () => {
  const erg = pruefe(basis, roh('rucksack'));
  assert.equal(finde(erg, 'Jede Zahl').status, 'ok', JSON.stringify(finde(erg, 'Jede Zahl')));
  assert.equal(finde(erg, 'Werbeaussagen').status, 'ok');
  assert.equal(finde(erg, 'Merkmale').status, 'ok', JSON.stringify(finde(erg, 'Merkmale')));
  assert.equal(finde(erg, 'SKUs').status, 'ok');
  const ean = finde(erg, 'EAN');
  assert.equal(ean.status, 'warnung');
  assert.match(ean.details[0], /Blau: EAN 2004173000036/);
  assert.equal(finde(erg, 'Meta-Titel').status, 'ok');
  assert.equal(finde(erg, 'Keyword').status, 'ok', JSON.stringify(finde(erg, 'Keyword')));
});

test('Einheiten: 1,12 kg = 1120 g, aber aus 30 Litern werden nicht 300', () => {
  const s = kopie(); s.seite.einleitung = 'Er wiegt 1.120 g, also 1,12 kg, und hat 30 Liter.';
  assert.equal(finde(pruefe(s, roh('rucksack')), 'Jede Zahl').status, 'ok');
  const t = kopie(); t.seite.einleitung = 'Er fasst 300 Liter.';
  const z = finde(pruefe(t, roh('rucksack')), 'Jede Zahl');
  assert.equal(z.status, 'fehler'); assert.match(z.details[0], /300/);
  const u = kopie(); u.seite.einleitung = 'Er wiegt 112 kg.';
  assert.equal(finde(pruefe(u, roh('rucksack')), 'Jede Zahl').status, 'fehler');
});

test('Grundpreis je Liter für Füllmengen, keiner für Farben', () => {
  assert.deepEqual(grundpreis({ wert: '0,75 l', preis: 11.9 }), { preis: 15.87, je: '1 l' });
  assert.deepEqual(grundpreis({ wert: '1,5 l Magnum', preis: 26.5 }), { preis: 17.67, je: '1 l' });
  assert.equal(grundpreis({ wert: 'Schwarz', preis: 89.9 }), null);
});

test('Jede Prüfung hat eine feste Kennung', () => {
  const ids = pruefe(basis, roh('rucksack')).map((x) => x.id);
  assert.deepEqual(ids, ['zahlen', 'aussagen', 'schmuck', 'stil', 'anrede', 'merkmale', 'sku', 'ean', 'metatitel', 'metabeschreibung', 'keyword', 'gliederung']);
});

test('Erfundene Zahl wird rot', () => {
  const s = kopie(); s.seite.vorteile.push('Hält 25 kg aus');
  const z = finde(pruefe(s, roh('rucksack')), 'Jede Zahl');
  assert.equal(z.status, 'fehler'); assert.match(z.details[0], /25/);
});

test('wasserdicht ohne Beleg wird rot, verneint nicht', () => {
  const s = kopie(); s.seite.einleitung += ' Er ist wasserdicht.';
  assert.equal(finde(pruefe(s, roh('rucksack')), 'Werbeaussagen').status, 'fehler');
  const t = kopie(); t.seite.einleitung += ' Er ist nicht wasserdicht, die Regenhülle schützt bei Regen.';
  assert.equal(finde(pruefe(t, roh('rucksack')), 'Werbeaussagen').status, 'ok');
});

test('Ausschmückung ohne Beleg wird gelb', () => {
  const s = kopie(); s.seite.vorteile.push('Robustes Nylon');
  const a = finde(pruefe(s, roh('rucksack')), 'Ausschmückungen');
  assert.equal(a.status, 'warnung'); assert.match(a.details[0], /robust/);
  assert.equal(finde(pruefe(basis, roh('rucksack')), 'Ausschmückungen').status, 'ok');
});

test('Stilregeln: von Weingut, Floskel, Ausrufezeichen', () => {
  const s = kopie(); s.seite.faq.push({ frage: 'Ist der Wein von Weingut Hofmeister trocken?', antwort: 'Ja! Jetzt entdecken.' });
  const st = finde(pruefe(s, roh('grauburgunder')), 'Stilregeln');
  assert.equal(st.status, 'warnung');
  assert.deepEqual(st.details, ['Ausrufezeichen', 'Floskel „Jetzt entdecken“', '„von Weingut“ statt „vom Weingut“']);
  assert.equal(finde(pruefe(basis, roh('rucksack')), 'Stilregeln').status, 'ok');
});

test('Stil bereinigen: Code ersetzt, was eine Regel eindeutig lösen kann', () => {
  const r = stilBereinigen({ faq: [{ frage: 'Ist der Wein von Weingut Hofmeister trocken?', antwort: 'Ja! Von Weingut Hofmeister.' }], slug: 'von-weingut', h1: 'Trail 30 – leicht' });
  assert.equal(r.seite.faq[0].frage, 'Ist der Wein vom Weingut Hofmeister trocken?');
  assert.equal(r.seite.faq[0].antwort, 'Ja. Vom Weingut Hofmeister.');
  assert.equal(r.seite.h1, 'Trail 30, leicht');
  assert.equal(r.seite.slug, 'von-weingut');
  assert.equal(r.anzahl, 4);
});

test('Anrede: Sie und du gemischt wird gelb, Sie am Satzanfang zählt nicht', () => {
  const s = kopie(); s.seite.unterzeile = 'Er begleitet dich auf jeder Tour.'; s.seite.einleitung = 'Den Hüftgurt können Sie abnehmen.';
  const a = finde(pruefe(s, roh('rucksack')), 'Anrede');
  assert.equal(a.status, 'warnung'); assert.deepEqual(a.details, ['Sie in: einleitung', 'du in: unterzeile']);
  const t = kopie(); t.seite.unterzeile = 'Er begleitet dich.'; t.seite.einleitung = 'Sie wiegt wenig. Die Farbe ist schwarz.';
  assert.equal(finde(pruefe(t, roh('rucksack')), 'Anrede').status, 'ok');
});

test('Bio beim Wein: in Umstellung ist kein Beleg', () => {
  const s = kopie(); s.seite.h1 = 'Bio-Grauburgunder trocken';
  assert.equal(finde(pruefe(s, roh('grauburgunder')), 'Werbeaussagen').status, 'fehler');
  const t = kopie(); t.seite.einleitung = 'Das Weingut ist in der Umstellung auf Bio.';
  assert.equal(finde(pruefe(t, roh('grauburgunder')), 'Werbeaussagen').status, 'ok');
});

test('Garantie beim Akkuschrauber wird rot', () => {
  const s = kopie(); s.seite.faq.push({ frage: 'Garantie?', antwort: 'Sie erhalten 5 Jahre Garantie.' });
  const erg = pruefe(s, roh('akkuschrauber'));
  assert.equal(finde(erg, 'Werbeaussagen').status, 'fehler');
});

test('Erfundene SKU und zu langer Meta-Titel', () => {
  const s = kopie(); s.produkt.varianten[0].sku = 'KL-TR30-99'; s.seite.meta_titel = 'x'.repeat(61);
  const erg = pruefe(s, roh('rucksack'));
  assert.equal(finde(erg, 'SKUs').status, 'fehler');
  assert.equal(finde(erg, 'Meta-Titel').status, 'fehler');
});

test('JSON-LD: ProductGroup mit Farbe als Variantenachse', () => {
  const [p, faq] = jsonLd(basis);
  assert.equal(p['@type'], 'ProductGroup');
  assert.equal(p.productGroupID, 'KL-TR30');
  assert.equal(p.variesBy, 'https://schema.org/color');
  assert.equal(p.hasVariant.length, 3);
  assert.equal(p.hasVariant[0].offers.price, '89.90');
  assert.equal(p.hasVariant[0].offers.url, 'https://www.beispielshop.de/kammlinie-trail-30?variante=KL-TR30-01');
  assert.equal(p.hasVariant[0].inProductGroupWithID, 'KL-TR30');
  assert.equal(faq.mainEntity.length, 3);
});

console.log(`\n${n} Tests bestanden`);
