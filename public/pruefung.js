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

// Einheiten, die ineinander umgerechnet werden dürfen: 1,12 kg = 1120 g, 42 cm = 420 mm.
const EINHEITEN = {
  kg: ['masse', 1000], kilogramm: ['masse', 1000], g: ['masse', 1], gramm: ['masse', 1], mg: ['masse', 0.001],
  l: ['volumen', 1000], liter: ['volumen', 1000], litern: ['volumen', 1000], cl: ['volumen', 10], ml: ['volumen', 1],
  m: ['laenge', 1000], meter: ['laenge', 1000], cm: ['laenge', 10], zentimeter: ['laenge', 10], mm: ['laenge', 1], millimeter: ['laenge', 1],
};
const ZAHL_MIT_EINHEIT = /(\d+(?:[.,]\d+)*)(?:\s*(kilogramm|kg|gramm|mg|g|litern|liter|cl|ml|l|meter|zentimeter|millimeter|cm|mm|m)(?![a-zäöüß]))?/gi;

// Jede Zahl mit ihrer Einheit, falls eine dransteht. basis = Wert in g, ml oder mm.
export function zahlenIn(text) {
  return [...String(text ?? '').matchAll(ZAHL_MIT_EINHEIT)].map((m) => {
    const wert = alsZahl(m[1]);
    const e = m[2] && EINHEITEN[m[2].toLowerCase()];
    return { roh: m[0].trim(), wert, ...(e ? { art: e[0], basis: wert * e[1] } : {}) };
  });
}

const nah = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

// Belegt ist eine Zahl, wenn sie so in den Rohdaten steht oder mit Einheit umgerechnet
// denselben Wert hat. Ohne Einheit wird nichts umgerechnet: aus 30 darf nicht 300 werden.
function belegt(z, roh, extra = []) {
  if (roh.some((r) => nah(z.wert, r.wert)) || extra.some((x) => nah(z.wert, x))) return true;
  return !!z.art && roh.some((r) => r.art === z.art && nah(z.basis, r.basis));
}

// Grundpreis nach Preisangabenverordnung: Preis je 1 l oder 1 kg, wenn die Variante eine Menge ist.
export function grundpreis(variante) {
  const m = String(variante?.wert ?? '').match(/(\d+(?:[.,]\d+)?)\s*(kg|g|l|cl|ml)(?![a-zäöüß])/i);
  if (!m || typeof variante.preis !== 'number') return null;
  const e = EINHEITEN[m[2].toLowerCase()];
  const menge = (alsZahl(m[1]) * e[1]) / 1000; // in kg oder l
  if (!menge) return null;
  return { preis: Math.round((variante.preis / menge) * 100) / 100, je: e[0] === 'masse' ? '1 kg' : '1 l' };
}

// Rohtext lesbar machen (HTML-Entitäten), ohne ihn sonst zu verändern
export function dekodiere(text) {
  return String(text ?? '').replace(/&[a-zA-Z]+;/g, (e) => ENTITAETEN[e] ?? e);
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
// Stilregeln, wie sie in einem Styleguide stehen würden
const STIL = [
  [/[–—]/g, () => 'Gedankenstrich'],
  [/!/g, () => 'Ausrufezeichen'],
  [/\b(perfekt|ideal für jeden|jetzt entdecken|ein absolutes muss|ein muss)\b/gi, (m) => `Floskel „${m}“`],
  [/\bvon (weingut|weinhaus|gut|hof)\b/gi, (m) => `„${m}“ statt „vom ${m.split(' ')[1]}“`],
  [/laut (lieferant|hersteller|datenblatt)/gi, (m) => `„${m}“ im Kundentext`],
];

// Was eine Regel eindeutig lösen kann, löst der Code selbst, ohne KI.
const ERSETZUNGEN = [
  [/\b([Vv])on (Weingut|Weinhaus|Gut|Hof)\b/g, (m, v, w) => `${v}om ${w}`, '„von Weingut“ wird „vom Weingut“'],
  [/\s[–—]\s/g, () => ', ', 'Gedankenstrich wird Komma'],
  [/!/g, () => '.', 'Ausrufezeichen wird Punkt'],
];

export function stilBereinigen(seite) {
  let anzahl = 0;
  const felder = new Set(), regeln = new Set();
  const fix = (wert, feld) => {
    if (typeof wert === 'string') {
      let x = wert;
      for (const [re, ersetze, name] of ERSETZUNGEN) x = x.replace(re, (...a) => { anzahl++; felder.add(feld); regeln.add(name); return ersetze(...a); });
      return x;
    }
    if (Array.isArray(wert)) return wert.map((w) => fix(w, feld));
    if (wert && typeof wert === 'object') return Object.fromEntries(Object.entries(wert).map(([k, w]) => [k, fix(w, feld)]));
    return wert;
  };
  const neu = Object.fromEntries(Object.entries(seite || {}).map(([f, w]) => [f, f === 'slug' ? w : fix(w, f)]));
  return { seite: neu, anzahl, felder: [...felder], regeln: [...regeln] };
}

// Anrede: du-Formen und förmliches Sie (groß geschrieben mitten im Satz) dürfen nicht gemischt sein
const DU = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines)\b/gi;
const SIE = /(?<![.!?:]\s)(?<!^)\b(Sie|Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres)\b/g;

function felderTexte(seite) {
  const s = seite || {};
  return {
    h1: s.h1, unterzeile: s.unterzeile, vorteile: (s.vorteile || []).join('. '), einleitung: s.einleitung,
    abschnitte: (s.abschnitte || []).map((a) => `${a.h2}. ${a.text}`).join(' '),
    faq: (s.faq || []).map((f) => `${f.frage} ${f.antwort}`).join(' '),
    meta_titel: s.meta_titel, meta_beschreibung: s.meta_beschreibung,
  };
}

export function anrede(seite) {
  const du = [], sie = [];
  for (const [feld, t] of Object.entries(felderTexte(seite))) {
    const satz = String(t ?? '').split(/(?<=[.!?:])\s+/);
    if (satz.some((x) => DU.test(x))) du.push(feld);
    DU.lastIndex = 0;
    if (satz.some((x) => { SIE.lastIndex = 0; return SIE.test(x); })) sie.push(feld);
  }
  return { du, sie };
}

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
  const rohZahlen = zahlenIn(roh);
  const ergebnisse = [];
  const add = (id, status, titel, details = []) => ergebnisse.push({ id, status, titel, details });

  // 1. Jede Zahl im Text steht in den Rohdaten
  const text = seitenText(seite);
  const fremd = [...new Set(zahlenIn(text).filter((z) => !belegt(z, rohZahlen, [varianten.length])).map((z) => z.roh))];
  add('zahlen', fremd.length ? 'fehler' : 'ok', 'Jede Zahl im Text steht in den Rohdaten',
    fremd.map((z) => `„${z}“ kommt in den Rohdaten nicht vor`));

  // 2. Werbeaussagen nur mit Beleg
  const imText = aussagenIn(text);
  const inRoh = aussagenIn(rohdaten);
  const ohneBeleg = [...imText].filter((a) => !inRoh.has(a));
  add('aussagen', ohneBeleg.length ? 'fehler' : 'ok', 'Werbeaussagen sind belegt',
    ohneBeleg.map((a) => `„${a}“ steht so nicht in den Rohdaten`));

  const weichImText = aussagenIn(text, AUSSCHMUECKUNGEN);
  const weichInRoh = aussagenIn(rohdaten, AUSSCHMUECKUNGEN);
  const geschmueckt = [...weichImText].filter((a) => !weichInRoh.has(a));
  add('schmuck', geschmueckt.length ? 'warnung' : 'ok', 'Keine Ausschmückungen ohne Beleg',
    geschmueckt.map((a) => `„${a}“ steht nicht in den Rohdaten`));

  const stil = [...new Set(STIL.flatMap(([re, meldung]) => [...text.matchAll(re)].map((m) => meldung(m[0]))))];
  add('stil', stil.length ? 'warnung' : 'ok', 'Stilregeln eingehalten', stil);

  const an = anrede(seite);
  add('anrede', an.du.length && an.sie.length ? 'warnung' : 'ok', 'Anrede einheitlich',
    an.du.length && an.sie.length ? [`Sie in: ${an.sie.join(', ')}`, `du in: ${an.du.join(', ')}`] : []);

  // 3. Merkmale: Zahlen belegt, Fundstelle wörtlich vorhanden
  const merkmalFehler = [];
  for (const m of produkt.merkmale || []) {
    const z = zahlenIn(m.wert).filter((x) => !belegt(x, rohZahlen));
    if (z.length) merkmalFehler.push(`${m.name}: ${z.map((x) => x.roh).join(', ')} nicht belegt`);
    else if (m.quelle && !roh.includes(normalisiere(m.quelle))) merkmalFehler.push(`${m.name}: Fundstelle „${kurz(m.quelle, 30)}“ nicht wörtlich gefunden`);
  }
  add('merkmale', merkmalFehler.some((x) => x.includes('nicht belegt')) ? 'fehler' : merkmalFehler.length ? 'warnung' : 'ok',
    `${(produkt.merkmale || []).length} Merkmale mit Fundstelle`, merkmalFehler);

  // 4. Varianten: SKU aus den Rohdaten, EAN mit gültiger Prüfziffer
  const skuFehler = varianten.filter((v) => !roh.includes(String(v.sku || '').toLowerCase())).map((v) => `SKU „${v.sku}“ nicht in den Rohdaten`);
  add('sku', skuFehler.length ? 'fehler' : 'ok', `${varianten.length} Varianten statt ${varianten.length} Einzelartikel, SKUs belegt`, skuFehler);
  const eans = varianten.filter((v) => v.ean);
  const eanFehler = eans.filter((v) => !eanGueltig(v.ean)).map((v) => `${v.wert}: EAN ${v.ean} hat eine falsche Prüfziffer, beim Lieferanten nachfragen`);
  if (eans.length) add('ean', eanFehler.length ? 'warnung' : 'ok', 'EAN-Prüfziffern gültig', eanFehler);

  // 5. Längen für Google
  const mt = (seite.meta_titel || '').length;
  add('metatitel', mt && mt <= 60 ? 'ok' : 'fehler', `Meta-Titel ${mt} von höchstens 60 Zeichen`);
  const md = (seite.meta_beschreibung || '').length;
  add('metabeschreibung', md >= 120 && md <= 155 ? 'ok' : 'warnung', `Meta-Beschreibung ${md} Zeichen (Ziel 120 bis 155)`);

  // 6. Hauptkeyword an den wichtigen Stellen
  if (seite.hauptkeyword) {
    const fehlt = [['H1', seite.h1], ['Meta-Titel', seite.meta_titel], ['Einleitung', seite.einleitung]]
      .filter(([, t]) => !enthaeltKeyword(t, seite.hauptkeyword)).map(([n]) => n);
    add('keyword', fehlt.length ? 'warnung' : 'ok', `Keyword „${seite.hauptkeyword}“ in H1, Meta-Titel und Einleitung`,
      fehlt.map((n) => `fehlt in: ${n}`));
  }

  // 7. Gliederung
  const abschnitte = (seite.abschnitte || []).length, faq = (seite.faq || []).length;
  add('gliederung', abschnitte >= 2 && faq >= 3 ? 'ok' : 'warnung', `Gliederung: ${abschnitte} Abschnitte mit H2, ${faq} FAQ`);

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
  const gruppe = gruppenId((p.varianten || []).map((v) => v.sku || ''));
  const variante = (v) => ({
    '@type': 'Product',
    name: `${p.name}${v.wert ? ', ' + v.wert : ''}`,
    sku: v.sku,
    ...(v.ean ? { gtin13: v.ean } : {}),
    ...(achse ? { [achse]: v.wert } : {}),
    inProductGroupWithID: gruppe,
    ...(typeof v.preis === 'number' ? { offers: { '@type': 'Offer', price: v.preis.toFixed(2), priceCurrency: 'EUR', itemCondition: 'https://schema.org/NewCondition', url: `${url}?variante=${encodeURIComponent(v.sku)}` } } : {}),
  });
  const produkt = {
    '@context': 'https://schema.org',
    '@type': 'ProductGroup',
    name: p.name,
    description: s.einleitung,
    brand: { '@type': 'Brand', name: p.marke },
    productGroupID: gruppe,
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
