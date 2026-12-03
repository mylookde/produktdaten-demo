// Die beiden Aufrufe an Claude. Beide liefern festes JSON (Structured Outputs), damit die Seite
// ohne Nacharbeit gerendert und vom Code geprüft werden kann.
//  - aufbereiten: Rohdaten -> Produkt mit Varianten, Merkmale mit Fundstelle, Seiteninhalt
//  - aendern:     aktueller Stand + Wunsch aus dem Workshop -> nur die geänderten Felder
//    Weil nur die Änderung zurückkommt, ist eine Runde in wenigen Sekunden fertig.
import Anthropic from '@anthropic-ai/sdk';
import { pruefe, stilBereinigen } from '../public/pruefung.js';

export const MODELL_AUFBEREITEN = process.env.MODELL_AUFBEREITEN || 'claude-sonnet-5-5';
// Für Änderungen gibt es zwei Stufen. Genau: weniger Nachbesserung, sauberere Sprache, etwa
// 6 Sekunden und 2 Cent. Schnell: etwa 3 Sekunden und 0,1 Cent, braucht öfter die Gegenprüfung.
export const MODELLE = { genau: 'claude-sonnet-5-5', schnell: 'claude-haiku-5-5' };
export const MODELL_AENDERN = process.env.MODELL_AENDERN || MODELLE.genau;
const modellFuer = (stufe) => MODELLE[stufe] || MODELL_AENDERN;
export const MAX_ROHDATEN = 6000;
export const MAX_WUNSCH = 300;

let kunde;
function client() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY fehlt');
  kunde ||= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 55_000 });
  return kunde;
}

// Für Tempo ohne Nachdenken vor der Antwort. Sonnet 5.5 schaltet das mit "between_tools" ab.
function ohneDenken(modell) {
  if (modell.startsWith('claude-sonnet-5-5')) return { type: 'between_tools' };
  if (modell.startsWith('claude-haiku-5-5') || modell.startsWith('claude-sonnet-5') || modell.startsWith('claude-opus-5')) return { type: 'disabled' };
  return undefined;
}

// ---------- Schemas ----------
const str = { type: 'string' };
const oderNull = (t) => ({ anyOf: [t, { type: 'null' }] });
const objekt = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const liste = (items) => ({ type: 'array', items });

const ABSCHNITT = objekt({ h2: str, text: str });
const FAQ = objekt({ frage: str, antwort: str });

const SEITE_FELDER = {
  hauptkeyword: str, h1: str, unterzeile: str, vorteile: liste(str), einleitung: str,
  abschnitte: liste(ABSCHNITT), faq: liste(FAQ), meta_titel: str, meta_beschreibung: str, slug: str, bild_alt: str,
};
export const FELDER = Object.keys(SEITE_FELDER);

const PRODUKT = objekt({
  name: str,
  marke: str,
  kategorie: str,
  variantenachse: str,
  varianten: liste(objekt({ wert: str, sku: str, ean: oderNull(str), preis: oderNull({ type: 'number' }) })),
  merkmale: liste(objekt({ name: str, wert: str, quelle: str })),
});

const SCHEMA_AUFBEREITEN = objekt({ produkt: PRODUKT, offene_fragen: liste(str), seite: objekt(SEITE_FELDER) });

const SCHEMA_AENDERN = objekt({
  hinweis: oderNull(str),
  aenderungen: objekt(Object.fromEntries(Object.entries(SEITE_FELDER).map(([k, t]) => [k, oderNull(t)]))),
  offene_fragen_neu: liste(str),
  zusammenfassung: str,
});

// ---------- Anweisungen ----------
const TEXTREGELN = `Texte
- Der Kundentext nennt keine Preise, keine Datenlücken und keine Formulierungen wie "laut Lieferant". Was unklar ist, steht nur in den offenen Fragen.
- Deutsch, sachlich, konkret und gut lesbar. Keine Floskeln wie "perfekt" oder "ideal für jeden", keine Gedankenstriche, keine Emojis, keine Ausrufezeichen.
- Grammatik genau prüfen, besonders Artikel und Fälle: "Den Bohrschrauber gibt es solo", "vom Weingut Hofmeister".
- Marken und Namen in normaler Groß- und Kleinschreibung (Drehmo statt DREHMO), auch wenn die Rohdaten sie groß schreiben. Abkürzungen schreibst du aus oder ersetzt sie durch den heute üblichen Begriff (RZ wird Restzucker, QbA wird Qualitätswein). Drehzahlen als min⁻¹, Bereiche als "0 bis 450".
- hauptkeyword: der Suchbegriff, mit dem Käufer dieses Produkt suchen (2 bis 4 Wörter).
- h1: Produktname mit Hauptkeyword, höchstens 70 Zeichen. unterzeile: ein Satz, worum es geht.
- vorteile: 3 bis 4 kurze Punkte, je höchstens 60 Zeichen, nur belegte Fakten.
- einleitung: 2 bis 3 Sätze, der erste Satz enthält das Hauptkeyword wörtlich.
- abschnitte: 3 Abschnitte. Jede h2 ist eine Frage oder ein Thema, nach dem Käufer suchen. text: 2 bis 4 Sätze.
- faq: 3 bis 4 Fragen, die Käufer wirklich stellen und die die Rohdaten beantworten. Jede Antwort ist für sich allein verständlich und nennt das Produkt beim Namen, damit KI-Suchen sie zitieren können, aber kurz (etwa "der Trail 30" statt jedes Mal des vollen Namens).
- meta_titel: höchstens 60 Zeichen, mit Hauptkeyword. meta_beschreibung: 120 bis 155 Zeichen, mit Hauptkeyword und einem konkreten Nutzen.
- slug: klein geschrieben, Wörter mit Bindestrich, Umlaute als ae, oe, ue, ss.
- bild_alt: ein Satz, der das Produktbild beschreibt.`;

const SYSTEM_AUFBEREITEN = `Du bist Produktdaten- und SEO-Redakteur in einer E-Commerce-Agentur. Du bekommst Rohdaten eines Lieferanten, so wie sie in der Praxis ankommen: Großbuchstaben, HTML-Reste, gemischte Einheiten, Varianten als eigene Zeilen, Lücken und Widersprüche. Daraus machst du ein sauberes Produkt mit Varianten und den Inhalt einer Produktdetailseite.

Fakten
- Jede Angabe stammt aus den Rohdaten. Erfinde keine Zahl, keine Eigenschaft, kein Siegel, keine Garantie und keine Werbeaussage.
- Was fehlt, unklar ist oder sich widerspricht, schreibst du als konkrete Frage an den Lieferanten in offene_fragen (3 bis 6 Fragen).
- Einheiten schreibst du einheitlich (kg, l, mm, Nm), die Zahl bleibt die aus den Rohdaten.
- Zeilen desselben Produkts teilen sich Material, Ausstattung und Gewicht. Steht so eine Angabe nur bei einer Variante, gilt sie für das ganze Produkt, und du lässt sie dir in offene_fragen für die übrigen Varianten bestätigen.

Varianten
- Angaben, die sich nur in Farbe, Größe, Ausführung oder Füllmenge unterscheiden, sind Varianten eines Produkts, keine eigenen Produkte. variantenachse nennt die Achse (Farbe, Größe, Ausführung oder Füllmenge).
- Je Variante: wert in normaler Schreibweise (Schwarz, Oliv, Solo), sku und ean genau wie in den Rohdaten, preis als Zahl in Euro. Fehlt etwas, null.

Merkmale
- 6 bis 10 Merkmale, die Käufer vergleichen. name kurz (Volumen, Gewicht, Material). wert normalisiert mit Einheit. quelle: die Stelle in den Rohdaten, Zeichen für Zeichen kopiert, höchstens 40 Zeichen.
- Gilt eine Angabe nur für eine Variante oder einen Zustand, steht das im wert (zum Beispiel "1,3 kg ohne Akku").
- Pflichtangaben der Warengruppe stehen immer in den Merkmalen, auch über 10 hinaus: bei Wein und Lebensmitteln Alkoholgehalt, Allergene und Abfüller oder Hersteller. Fehlt eine davon oder ist sie unvollständig (etwa die Anschrift), kommt das in offene_fragen.

Die Seite spricht Kunden mit Sie an.

${TEXTREGELN}`;

const SYSTEM_AENDERN = `Du überarbeitest eine bestehende Produktdetailseite live in einem Workshop. Jemand aus der Runde äußert einen Wunsch, du setzt ihn sofort um.

- Ändere nur die Felder, die der Wunsch betrifft. Jedes Feld, das gleich bleibt, gibst du als null zurück. Ein geändertes Feld gibst du vollständig zurück, bei Listen die ganze Liste.
- Behalte Anrede und Ton der aktuellen Seite bei, außer der Wunsch ändert sie. Ändert sich die Anrede, ändere sie in allen Feldern. Ändert sich das Hauptkeyword, passe h1, einleitung, meta_titel, meta_beschreibung und slug an.
- Fakten weiterhin nur aus den Rohdaten. Verlangt der Wunsch eine Aussage, die die Rohdaten nicht belegen (ein Siegel, eine Garantie, eine Eigenschaft), setzt du diesen Teil nicht um: erkläre das in hinweis in einem Satz und schreib die Frage an den Lieferanten in offene_fragen_neu. Den Rest des Wunsches setzt du trotzdem um. Sonst ist hinweis null und offene_fragen_neu leer.
- h1, meta_titel, meta_beschreibung und slug zählen für Google. Du änderst sie nur, wenn der Wunsch Keyword, Anrede oder genau diese Felder betrifft. Nach jeder Änderung steht das Hauptkeyword weiter wörtlich in h1, meta_titel und im ersten Satz der einleitung.
- Dichte nichts dazu, auch keine weichen Eigenschaften wie "bequem" oder "robust", wenn die Rohdaten sie nicht nennen.
- Merkmale und Varianten kommen direkt aus den Daten und werden hier nicht geändert.
- zusammenfassung: ein kurzer Satz, was du geändert hast.

${TEXTREGELN}`;

// ---------- Aufrufe ----------
async function frage({ modell, system, inhalt, schema, maxTokens }) {
  const start = Date.now();
  const antwort = await client().messages.create({
    model: modell,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: inhalt }],
    thinking: ohneDenken(modell),
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
  });
  if (antwort.stop_reason === 'refusal') throw new Error('Claude hat die Anfrage abgelehnt.');
  if (antwort.stop_reason === 'max_tokens') throw new Error('Die Antwort war zu lang.');
  const text = antwort.content.find((b) => b.type === 'text')?.text;
  return { daten: JSON.parse(text), ms: Date.now() - start, modell: antwort.model, usage: antwort.usage };
}

export async function aufbereiten({ rohdaten, keyword }) {
  const inhalt = `<rohdaten>\n${rohdaten}\n</rohdaten>` + (keyword ? `\n<hauptkeyword>${keyword}</hauptkeyword>` : '');
  return frage({ modell: MODELL_AUFBEREITEN, system: SYSTEM_AUFBEREITEN, inhalt, schema: SCHEMA_AUFBEREITEN, maxTokens: 6000 });
}

export async function aendern({ rohdaten, stand, wunsch, von, stufe }) {
  const { produkt, seite } = stand;
  const inhalt = `<rohdaten>\n${rohdaten}\n</rohdaten>
<produkt>${JSON.stringify({ name: produkt.name, marke: produkt.marke, variantenachse: produkt.variantenachse, varianten: produkt.varianten, merkmale: produkt.merkmale })}</produkt>
<aktuelle_seite>${JSON.stringify(seite)}</aktuelle_seite>
<wunsch${von ? ` von="${String(von).replace(/[<>"]/g, '')}"` : ''}>${wunsch}</wunsch>`;
  return frage({ modell: modellFuer(stufe), system: SYSTEM_AENDERN, inhalt, schema: SCHEMA_AENDERN, maxTokens: 4000 });
}

// Änderung mit Gegenprüfung: Findet der feste Code nach der Änderung ein Problem, das vorher
// nicht da war (erfundene Zahl, Ausschmückung, Keyword fehlt, Meta-Text zu lang), geht genau
// dieser Befund einmal an Claude zurück. Datenfehler des Lieferanten (EAN) bleiben unberührt.
const KORRIGIERBAR = ['zahlen', 'aussagen', 'schmuck', 'stil', 'anrede', 'metatitel', 'metabeschreibung', 'keyword', 'gliederung'];
const RANG = { ok: 0, warnung: 1, fehler: 2 };

function wende(seite, aenderungen) {
  const neu = { ...seite };
  for (const f of FELDER) if (aenderungen[f] !== null && aenderungen[f] !== undefined) neu[f] = aenderungen[f];
  return neu;
}

// vorher = Stand vor der Änderung; ohne vorher zählt jeder Befund (nach dem Aufbereiten)
function neueProbleme(vorher, stand, seite, rohdaten) {
  const alt = vorher ? Object.fromEntries(pruefe(vorher, rohdaten).map((p) => [p.id, p.status])) : {};
  return pruefe({ ...stand, seite }, rohdaten)
    .filter((p) => KORRIGIERBAR.includes(p.id) && RANG[p.status] > RANG[alt[p.id] ?? 'ok']);
}

// Befunde als Arbeitsauftrag. Bei Längen nennt der Auftrag die genaue Zahl, weil Sprachmodelle
// Zeichen schlecht zählen.
function punkteVon(probleme, seite) {
  return probleme.flatMap((p) => {
    if (p.id === 'metabeschreibung') {
      const n = (seite.meta_beschreibung || '').length;
      return [n > 155 ? `meta_beschreibung hat ${n} Zeichen, erlaubt sind höchstens 155: kürze sie um mindestens ${n - 148} Zeichen` : `meta_beschreibung hat ${n} Zeichen, nötig sind mindestens 120: verlängere sie um mindestens ${128 - n} Zeichen`];
    }
    if (p.id === 'anrede') return [`Anrede gemischt (${p.details.join('; ')}). Vereinheitliche die Anrede in allen genannten Feldern. Verlangt der ursprüngliche Wunsch kein Du, gilt Sie.`];
    if (p.id === 'metatitel') {
      const n = (seite.meta_titel || '').length;
      return [`meta_titel hat ${n} Zeichen, erlaubt sind höchstens 60: kürze ihn um mindestens ${n - 55} Zeichen`];
    }
    return p.details.length ? p.details.map((d) => `${p.titel}: ${d}${orte(d, seite)}`) : [p.titel];
  });
}

// In welchen Feldern steht der beanstandete Begriff? Hilft, jede Stelle zu finden.
function orte(befund, seite) {
  const begriff = befund.match(/„([^“]+)“/)?.[1];
  if (!begriff) return '';
  const felder = FELDER.filter((f) => JSON.stringify(seite[f] ?? '').toLowerCase().includes(begriff.toLowerCase()));
  return felder.length ? ` (steht in: ${felder.join(', ')})` : '';
}

function korrigiere({ rohdaten, stand, punkte, anlass, stufe }) {
  return aendern({
    stufe,
    rohdaten,
    stand,
    wunsch: `${anlass ? `Ursprünglicher Wunsch aus der Runde: „${anlass}“.\n` : ''}Korrigiere nur diese Befunde der automatischen Prüfung, jeweils an jeder Stelle im genannten Feld, und ändere sonst nichts:\n- ${punkte.join('\n- ')}`,
    von: 'Prüfung',
  });
}

export async function aufbereitenGeprueft({ rohdaten, keyword }) {
  const r1 = await aufbereiten({ rohdaten, keyword });
  const st = stilBereinigen(r1.daten.seite);
  const stil = st.anzahl ? { anzahl: st.anzahl, regeln: st.regeln } : null;
  let seite = st.seite;
  let probleme = neueProbleme(null, r1.daten, seite, rohdaten);
  if (!probleme.length) return { ...r1, daten: { ...r1.daten, seite }, korrektur: stil ? { punkte: [], ms: 0, behoben: true, stil } : null };
  const punkte = punkteVon(probleme, seite);
  const fragen = [];
  const usageKorrektur = { modell: MODELLE.genau, input_tokens: 0, output_tokens: 0 };
  let ms = 0;
  for (let runde = 0; runde < 2 && probleme.length; runde++) {
    const r = await korrigiere({ rohdaten, stand: { ...r1.daten, seite }, punkte: punkteVon(probleme, seite), stufe: 'genau' });
    seite = stilBereinigen(wende(seite, r.daten.aenderungen)).seite;
    fragen.push(...r.daten.offene_fragen_neu);
    usageKorrektur.input_tokens += r.usage.input_tokens; usageKorrektur.output_tokens += r.usage.output_tokens;
    ms += r.ms;
    probleme = neueProbleme(null, r1.daten, seite, rohdaten);
  }
  return {
    daten: { ...r1.daten, seite, offene_fragen: [...r1.daten.offene_fragen, ...fragen] },
    ms: r1.ms + ms,
    modell: r1.modell,
    usage: r1.usage,
    usageKorrektur,
    korrektur: { punkte, ms, behoben: probleme.length === 0, stil },
  };
}

export async function aendernGeprueft({ rohdaten, stand, wunsch, von, stufe }) {
  const r1 = await aendern({ rohdaten, stand, wunsch, von, stufe });
  const st = stilBereinigen(wende(stand.seite, r1.daten.aenderungen));
  const stil = st.anzahl ? { anzahl: st.anzahl, regeln: st.regeln } : null;
  const aenderungen = { ...r1.daten.aenderungen };
  for (const f of st.felder) aenderungen[f] = st.seite[f];
  const seite1 = st.seite;
  const probleme = neueProbleme(stand, stand, seite1, rohdaten);
  if (!probleme.length) return { ...r1, daten: { ...r1.daten, aenderungen }, korrektur: stil ? { punkte: [], ms: 0, behoben: true, stil } : null };

  const punkte = punkteVon(probleme, seite1);
  const fragen = [...r1.daten.offene_fragen_neu];
  const usage = { ...r1.usage };
  let seite = seite1, ms = 0, rest = probleme;
  for (let runde = 0; runde < 2 && rest.length; runde++) {
    const r = await korrigiere({ rohdaten, stand: { ...stand, seite }, punkte: punkteVon(rest, seite), anlass: wunsch, stufe });
    for (const f of FELDER) if (r.daten.aenderungen[f] !== null && r.daten.aenderungen[f] !== undefined) aenderungen[f] = stilBereinigen({ [f]: r.daten.aenderungen[f] }).seite[f];
    seite = wende(stand.seite, aenderungen);
    fragen.push(...r.daten.offene_fragen_neu);
    usage.input_tokens += r.usage.input_tokens; usage.output_tokens += r.usage.output_tokens;
    ms += r.ms;
    rest = neueProbleme(stand, stand, seite, rohdaten);
  }
  return {
    daten: { ...r1.daten, aenderungen, offene_fragen_neu: fragen },
    ms: r1.ms + ms,
    modell: r1.modell,
    usage,
    korrektur: { punkte, ms, behoben: rest.length === 0, stil },
  };
}
