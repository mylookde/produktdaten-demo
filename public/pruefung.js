// Feste Prüfungen ohne KI. Jede Version der Seite wird gegen die Rohdaten des Lieferanten
// geprüft: Zahlen, Werbeaussagen, Varianten, EAN, Längen für Google und die Gliederung.
// Läuft im Browser und in Node (scripts/test-pruefung.mjs).

const ENTITAETEN = { '&uuml;': 'ü', '&ouml;': 'ö', '&auml;': 'ä', '&Uuml;': 'Ü', '&Ouml;': 'Ö', '&Auml;': 'Ä', '&szlig;': 'ß', '&nbsp;': ' ', '&amp;': '&' };

export function normalisiere(text) {
  return String(text ?? '')
    .replace(/&[a-zA-Z]+;/g, (e) => ENTITAETEN[e] ?? ' ')
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// "1.650" ist eintausendsechshundertfünfzig, "1,5" und "89.9" sind Dezimalzahlen.
function alsZahl(s) {
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return Number(s.replace(',', '.'));
}

export function zahlenIn(text) {
  return [...String(text ?? '').matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => ({ roh: m[0], wert: alsZahl(m[0]) }));
}

function belegt(wert, erlaubt) {
  const nah = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
  for (const r of erlaubt) {
    if (nah(wert, r)) return true;
    for (const f of [10, 100, 1000]) if (nah(wert, r * f) || nah(wert, r / f)) return true; // kg in g, cm in mm
  }
  return false;
}

export function eanGueltig(ean) {
  const s = String(ean ?? '').replace(/\s/g, '');
  if (!/^\d{13}$/.test(s)) return false;
  let summe = 0;
  for (let i = 0; i < 12; i++) summe += Number(s[i]) * (i % 2 ? 3 : 1);
  return (10 - (summe % 10)) % 10 === Number(s[12]);
}

// Aussagen, die ein Shop nur mit Beleg machen darf. Steht das Wort in den Rohdaten nur
// verneint ("Bio: in Umstellung", "kein ..."), gilt es nicht als Beleg.
const AUSSAGEN = [
  ['wasserdicht', /wasserdicht/i],
  ['wasserfest', /wasserfest/i],
  ['Garantie', /garantie/i],
  ['Bio', /\bbio(?:wein|logisch|-|\b)|\böko(?:logisch|-)/i],
  ['nachhaltig', /nachhaltig/i],
  ['klimaneutral', /klimaneutral/i],
  ['vegan', /\bvegan/i],
  ['Testsieger', /testsieger/i],
  ['Made in Germany', /made in germany/i],
  ['handgemacht', /handgemacht|in handarbeit/i],
  ['unverwüstlich', /unverwüstlich|unzerstörbar/i],
];
// Weiche Ausschmückungen: keine Rechtsfrage, aber ohne Beleg trotzdem nicht im Shoptext.
const AUSSCHMUECKUNGEN = [
  ['robust', /robust/i], ['langlebig', /langlebig/i], ['strapazierfähig', /strapazierfähig/i], ['widerstandsfähig', /widerstandsfähig/i],
  ['bequem', /bequem/i], ['ergonomisch', /ergonomisch/i], ['hochwertig', /hochwertig/i], ['premium', /premium/i],
];
const VERNEINT_NACH = /^.{0,30}?(nein|kein|nicht|umstellung|ohne)/i;
const VERNEINT_VOR = /(kein|keine|nicht|ohne|umstellung auf)\W+(\w+\W+)?$/i;

function aussagenIn(text, liste = AUSSAGEN) {
  const t = String(text ?? '');
  const gefunden = new Set();
  for (const [name, re] of liste) {
    for (const m of t.matchAll(new RegExp(re.source, 'gi'))) {
      const vor = t.slice(Math.max(0, m.index - 25), m.index);
      const nach = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
      if (VERNEINT_VOR.test(vor) || VERNEINT_NACH.test(nach)) continue;
      gefunden.add(name);
    }
  }
  return gefunden;
}

export function seitenText(seite) {
  const s = seite || {};
  return [
    s.h1, s.unterzeile, ...(s.vorteile || []), s.einleitung,
    ...(s.abschnitte || []).flatMap((a) => [a.h2, a.text]),
    ...(s.faq || []).flatMap((f) => [f.frage, f.antwort]),
    s.meta_titel, s.meta_beschreibung, s.bild_alt,
  ].filter(Boolean).join('\n');
}

function enthaeltKeyword(text, keyword) {
  const t = normalisiere(text).replace(/-/g, ' ');
  return normalisiere(keyword).replace(/-/g, ' ').split(' ').filter(Boolean).every((w) => t.includes(w));
}

const kurz = (s, n = 60) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function pruefe(stand, rohdaten) {
  const { produkt = {}, seite = {} } = stand || {};
  const roh = normalisiere(rohdaten);
  const varianten = produkt.varianten || [];
  const erlaubt = [...zahlenIn(roh).map((z) => z.wert), varianten.length];
  const ergebnisse = [];
  const add = (status, titel, details = []) => ergebnisse.push({ status, titel, details });

  // 1. Jede Zahl im Text steht in den Rohdaten
  const text = seitenText(seite);
  const fremd = [...new Set(zahlenIn(text).filter((z) => !belegt(z.wert, erlaubt)).map((z) => z.roh))];
  add(fremd.length ? 'fehler' : 'ok', 'Jede Zahl im Text steht in den Rohdaten',
    fremd.map((z) => `„${z}“ kommt in den Rohdaten nicht vor`));

  // 2. Werbeaussagen nur mit Beleg
  const imText = aussagenIn(text);
  const inRoh = aussagenIn(rohdaten);
  const ohneBeleg = [...imText].filter((a) => !inRoh.has(a));
  add(ohneBeleg.length ? 'fehler' : 'ok', 'Werbeaussagen sind belegt',
    ohneBeleg.map((a) => `„${a}“ steht so nicht in den Rohdaten`));

  const weichImText = aussagenIn(text, AUSSCHMUECKUNGEN);
  const weichInRoh = aussagenIn(rohdaten, AUSSCHMUECKUNGEN);
  const geschmueckt = [...weichImText].filter((a) => !weichInRoh.has(a));
  add(geschmueckt.length ? 'warnung' : 'ok', 'Keine Ausschmückungen ohne Beleg',
    geschmueckt.map((a) => `„${a}“ steht nicht in den Rohdaten`));

  // 3. Merkmale: Zahlen belegt, Fundstelle wörtlich vorhanden
  const merkmalFehler = [];
  for (const m of produkt.merkmale || []) {
    const z = zahlenIn(m.wert).filter((x) => !belegt(x.wert, erlaubt));
    if (z.length) merkmalFehler.push(`${m.name}: ${z.map((x) => x.roh).join(', ')} nicht belegt`);
    else if (m.quelle && !roh.includes(normalisiere(m.quelle))) merkmalFehler.push(`${m.name}: Fundstelle „${kurz(m.quelle, 30)}“ nicht wörtlich gefunden`);
  }
  add(merkmalFehler.some((x) => x.includes('nicht belegt')) ? 'fehler' : merkmalFehler.length ? 'warnung' : 'ok',
    `${(produkt.merkmale || []).length} Merkmale mit Fundstelle`, merkmalFehler);

  // 4. Varianten: SKU aus den Rohdaten, EAN mit gültiger Prüfziffer
  const skuFehler = varianten.filter((v) => !roh.includes(String(v.sku || '').toLowerCase())).map((v) => `SKU „${v.sku}“ nicht in den Rohdaten`);
  add(skuFehler.length ? 'fehler' : 'ok', `${varianten.length} Varianten statt ${varianten.length} Einzelartikel, SKUs belegt`, skuFehler);
  const eans = varianten.filter((v) => v.ean);
  const eanFehler = eans.filter((v) => !eanGueltig(v.ean)).map((v) => `${v.wert}: EAN ${v.ean} hat eine falsche Prüfziffer, beim Lieferanten nachfragen`);
  if (eans.length) add(eanFehler.length ? 'warnung' : 'ok', 'EAN-Prüfziffern gültig', eanFehler);

  // 5. Längen für Google
  const mt = (seite.meta_titel || '').length;
  add(mt && mt <= 60 ? 'ok' : 'fehler', `Meta-Titel ${mt} von höchstens 60 Zeichen`);
  const md = (seite.meta_beschreibung || '').length;
  add(md >= 120 && md <= 155 ? 'ok' : 'warnung', `Meta-Beschreibung ${md} Zeichen (Ziel 120 bis 155)`);

  // 6. Hauptkeyword an den wichtigen Stellen
  if (seite.hauptkeyword) {
    const fehlt = [['H1', seite.h1], ['Meta-Titel', seite.meta_titel], ['Einleitung', seite.einleitung]]
      .filter(([, t]) => !enthaeltKeyword(t, seite.hauptkeyword)).map(([n]) => n);
    add(fehlt.length ? 'warnung' : 'ok', `Keyword „${seite.hauptkeyword}“ in H1, Meta-Titel und Einleitung`,
      fehlt.map((n) => `fehlt in: ${n}`));
  }

  // 7. Gliederung
  const abschnitte = (seite.abschnitte || []).length, faq = (seite.faq || []).length;
  add(abschnitte >= 2 && faq >= 3 ? 'ok' : 'warnung', `Gliederung: ${abschnitte} Abschnitte mit H2, ${faq} FAQ`);

  return ergebnisse;
}

// Strukturierte Daten für Google und KI-Suchen. Varianten werden als ProductGroup ausgegeben:
// ein Produkt mit Varianten, nicht drei Einzelprodukte.
const ACHSE = { farbe: 'color', größe: 'size', groesse: 'size', material: 'material' };

// Gemeinsamer Anfang aller SKUs, an einem Trennzeichen abgeschnitten: KL-TR30-01/-02 -> KL-TR30
function gruppenId(skus) {
  if (!skus.length) return undefined;
  let p = skus.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); });
  if (!skus.includes(p)) p = p.replace(/[^-_/ ]*$/, '');
  return p.replace(/[-_/ ]+$/, '') || undefined;
}

export function jsonLd(stand, basis = 'https://www.beispielshop.de') {
  const { produkt: p = {}, seite: s = {} } = stand || {};
  const achse = ACHSE[(p.variantenachse || '').toLowerCase()];
  const url = `${basis}/${s.slug || 'produkt'}`;
  const variante = (v) => ({
    '@type': 'Product',
    name: `${p.name}${v.wert ? ', ' + v.wert : ''}`,
    sku: v.sku,
    ...(v.ean ? { gtin13: v.ean } : {}),
    ...(achse ? { [achse]: v.wert } : {}),
    ...(typeof v.preis === 'number' ? { offers: { '@type': 'Offer', price: v.preis.toFixed(2), priceCurrency: 'EUR', url } } : {}),
  });
  const produkt = {
    '@context': 'https://schema.org',
    '@type': 'ProductGroup',
    name: p.name,
    description: s.einleitung,
    brand: { '@type': 'Brand', name: p.marke },
    productGroupID: gruppenId((p.varianten || []).map((v) => v.sku || '')),
    ...(achse ? { variesBy: `https://schema.org/${achse}` } : {}),
    additionalProperty: (p.merkmale || []).map((m) => ({ '@type': 'PropertyValue', name: m.name, value: m.wert })),
    hasVariant: (p.varianten || []).map(variante),
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: (s.faq || []).map((f) => ({ '@type': 'Question', name: f.frage, acceptedAnswer: { '@type': 'Answer', text: f.antwort } })),
  };
  return [produkt, faq];
}
