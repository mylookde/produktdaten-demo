// Die beiden Aufrufe an Claude. Beide liefern festes JSON (Structured Outputs), damit die Seite
// ohne Nacharbeit gerendert und vom Code geprüft werden kann.
//  - aufbereiten: Rohdaten -> Produkt mit Varianten, Merkmale mit Fundstelle, Seiteninhalt
//  - aendern:     aktueller Stand + Wunsch aus dem Workshop -> nur die geänderten Felder
//    Weil nur die Änderung zurückkommt, ist eine Runde in wenigen Sekunden fertig.
import Anthropic from '@anthropic-ai/sdk';

export const MODELL_AUFBEREITEN = process.env.MODELL_AUFBEREITEN || 'claude-sonnet-5-5';
export const MODELL_AENDERN = process.env.MODELL_AENDERN || 'claude-haiku-5-5';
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
- hauptkeyword: der Suchbegriff, mit dem Käufer dieses Produkt suchen (2 bis 4 Wörter).
- h1: Produktname mit Hauptkeyword, höchstens 70 Zeichen. unterzeile: ein Satz, worum es geht.
- vorteile: 3 bis 4 kurze Punkte, je höchstens 60 Zeichen, nur belegte Fakten.
- einleitung: 2 bis 3 Sätze, der erste Satz enthält das Hauptkeyword wörtlich.
- abschnitte: 3 Abschnitte. Jede h2 ist eine Frage oder ein Thema, nach dem Käufer suchen. text: 2 bis 4 Sätze.
- faq: 3 bis 4 Fragen, die Käufer wirklich stellen und die die Rohdaten beantworten. Jede Antwort ist für sich allein verständlich und nennt das Produkt beim Namen, damit KI-Suchen sie zitieren können.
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

export async function aendern({ rohdaten, stand, wunsch, von }) {
  const { produkt, seite } = stand;
  const inhalt = `<rohdaten>\n${rohdaten}\n</rohdaten>
<produkt>${JSON.stringify({ name: produkt.name, marke: produkt.marke, variantenachse: produkt.variantenachse, varianten: produkt.varianten, merkmale: produkt.merkmale })}</produkt>
<aktuelle_seite>${JSON.stringify(seite)}</aktuelle_seite>
<wunsch${von ? ` von="${String(von).replace(/[<>"]/g, '')}"` : ''}>${wunsch}</wunsch>`;
  return frage({ modell: MODELL_AENDERN, system: SYSTEM_AENDERN, inhalt, schema: SCHEMA_AENDERN, maxTokens: 4000 });
}
