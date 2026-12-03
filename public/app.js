import { pruefe, jsonLd, grundpreis, dekodiere } from './pruefung.js';

// ---------- Helfer ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = (n) => (typeof n === 'number' ? n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }) : '');
const sek = (ms) => (ms / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s';
const FELDER = ['hauptkeyword', 'h1', 'unterzeile', 'vorteile', 'einleitung', 'abschnitte', 'faq', 'meta_titel', 'meta_beschreibung', 'slug', 'bild_alt'];
const FELDNAMEN = { hauptkeyword: 'Keyword', h1: 'H1', unterzeile: 'Unterzeile', vorteile: 'Vorteile', einleitung: 'Einleitung', abschnitte: 'Abschnitte', faq: 'FAQ', meta_titel: 'Meta-Titel', meta_beschreibung: 'Meta-Beschreibung', slug: 'URL', bild_alt: 'Alt-Text' };

const EIGENE_ZURUFE = [
  { von: 'Marketing', text: 'Mehr Nutzen, weniger Technik' },
  { von: 'Einkauf', text: 'Technische Daten nach vorne' },
  { von: 'Geschäftsführung', text: 'Wir duzen unsere Kunden' },
  { von: 'Mobile', text: 'Alles kürzer, fürs Handy' },
];

const S = { reiter: [], aktiv: null, sitzungen: {}, uhr: null, probiert: false, stufe: 'genau' };
const STUFEN = { genau: 'Sonnet 5.5', schnell: 'Haiku 5.5' };

// Wortgenauer Vergleich zweier Texte (längste gemeinsame Teilfolge über Wörter)
function vergleich(alt, neu) {
  const a = String(alt ?? '').split(/(\s+)/).filter(Boolean);
  const b = String(neu ?? '').split(/(\s+)/).filter(Boolean);
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  let i = 0, j = 0, out = '';
  const del = [], ins = [];
  const flush = () => {
    if (del.join('').trim()) out += `<del>${esc(del.join(''))}</del>`; else out += esc(del.join(''));
    if (ins.join('').trim()) out += `<ins>${esc(ins.join(''))}</ins>`; else out += esc(ins.join(''));
    del.length = 0; ins.length = 0;
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { flush(); out += esc(a[i]); i++; j++; }
    else if (j < m && (i >= n || t[i][j + 1] >= t[i + 1][j])) ins.push(b[j++]);
    else del.push(a[i++]);
  }
  flush();
  return out;
}

async function post(url, daten) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(daten) });
  let json = {};
  try { json = await res.json(); } catch { /* leer */ }
  if (!res.ok) throw new Error(json.fehler || `Fehler ${res.status}`);
  return json;
}

// ---------- Zustand ----------
function neueSitzung(b) {
  return { ...b, versionen: [], sicht: -1, ansicht: 'nachher', variante: 0, laeuft: null, status: null, blitz: false, fundstellen: false };
}

function neueVersion(s, v) {
  const version = { nr: s.versionen.length + 1, geaendert: [], neueFragen: [], hinweis: null, zusammenfassung: '', vorab: false, ...v };
  version.pruefung = pruefe(version.stand, s.rohdaten);
  s.versionen.push(version);
  s.sicht = s.versionen.length - 1;
  return version;
}

async function start() {
  const liste = await (await fetch('beispiele/beispiele.json')).json();
  await Promise.all(liste.map(async (b) => {
    const [rohdaten, v1] = await Promise.all([
      fetch(`beispiele/${b.id}.txt`).then((r) => r.text()),
      fetch(`beispiele/${b.id}.v1.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    const s = (S.sitzungen[b.id] = neueSitzung({ ...b, rohdaten }));
    if (v1) neueVersion(s, { stand: v1.daten, ms: v1.ms, von: 'Aufbereitung', wunsch: 'Erste Fassung aus den Rohdaten', zusammenfassung: `Vorab erzeugt mit ${v1.modell}, gleicher Ablauf wie live`, vorab: true, korrektur: v1.korrektur || null });
  }));
  S.sitzungen.eigene = neueSitzung({ id: 'eigene', titel: 'Eigene Daten testen', quelle: 'Rohdaten einfügen', bild: 'paket', zurufe: EIGENE_ZURUFE, rohdaten: '' });
  S.reiter = [...liste.map((b) => b.id), 'eigene'];
  const hash = location.hash.slice(1);
  S.aktiv = S.sitzungen[hash] ? hash : liste[0].id;
  zeichne();
}

const aktiv = () => S.sitzungen[S.aktiv];

// ---------- Bilder ----------
const FARBEN = { schwarz: '#2b2e31', black: '#2b2e31', oliv: '#6b6f45', olive: '#6b6f45', blau: '#2f5a87', blue: '#2f5a87', grün: '#3d6b4a', rot: '#9b2f2f', grau: '#7b8188', beige: '#cbb894', weiß: '#e9e6df' };
const farbe = (wert) => FARBEN[String(wert || '').toLowerCase().split(/[\s/]/)[0]] || '#7b8188';

function bild(art, wert) {
  const w = String(wert || '').toLowerCase();
  if (art === 'rucksack') {
    const f = farbe(wert);
    return `<svg viewBox="0 0 240 240" role="img" aria-label="Rucksack">
      <ellipse cx="120" cy="223" rx="70" ry="7" fill="#000" opacity=".07"/>
      <path d="M103 46 q17 -24 34 0" fill="none" stroke="#22262a" stroke-width="7" stroke-linecap="round"/>
      <path d="M62 178 h-15 a7 7 0 0 0 0 14 h15z M178 178 h15 a7 7 0 0 1 0 14 h-15z" fill="#22262a"/>
      <rect x="62" y="46" width="116" height="172" rx="34" fill="${f}"/>
      <path d="M62 96 v-16 a34 34 0 0 1 34 -34 h48 a34 34 0 0 1 34 34 v16 q-58 20 -116 0z" fill="#000" opacity=".2"/>
      <rect x="91" y="98" width="8" height="42" rx="3" fill="#000" opacity=".28"/><rect x="141" y="98" width="8" height="42" rx="3" fill="#000" opacity=".28"/>
      <rect x="88" y="130" width="14" height="12" rx="3" fill="#ddd8cb"/><rect x="138" y="130" width="14" height="12" rx="3" fill="#ddd8cb"/>
      <rect x="80" y="150" width="80" height="56" rx="18" fill="#000" opacity=".14"/>
      <path d="M92 162 h56" stroke="#ddd8cb" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>
      <rect x="108" y="176" width="24" height="9" rx="3" fill="#ddd8cb" opacity=".9"/></svg>`;
  }
  if (art === 'akkuschrauber') {
    const set = /set/.test(w) || !w;
    return `<svg viewBox="0 0 240 240" role="img" aria-label="Akku-Bohrschrauber">
      <ellipse cx="118" cy="223" rx="78" ry="7" fill="#000" opacity=".07"/>
      <path d="M94 104 h44 l-8 76 h-40z" fill="#22292f"/>
      <rect x="128" y="112" width="10" height="24" rx="4" fill="#3f8f94"/>
      <rect x="40" y="52" width="128" height="58" rx="22" fill="#2f6f73"/>
      <rect x="54" y="66" width="56" height="8" rx="4" fill="#000" opacity=".16"/><rect x="54" y="80" width="40" height="8" rx="4" fill="#000" opacity=".16"/>
      <rect x="32" y="60" width="22" height="42" rx="8" fill="#22292f"/>
      <rect x="166" y="62" width="34" height="38" rx="6" fill="#22292f"/>
      <rect x="174" y="62" width="4" height="38" fill="#3a434b"/><rect x="184" y="62" width="4" height="38" fill="#3a434b"/>
      <rect x="200" y="77" width="30" height="8" rx="2" fill="#a2aab2"/>
      ${set
        ? '<rect x="64" y="178" width="100" height="38" rx="9" fill="#2f6f73"/><rect x="74" y="188" width="34" height="7" rx="3.5" fill="#000" opacity=".2"/><circle cx="148" cy="197" r="4" fill="#9fe0b8"/>'
        : '<rect x="72" y="178" width="84" height="16" rx="5" fill="#22292f"/><text x="114" y="214" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#7b8188">ohne Akku</text>'}
      <circle cx="116" cy="174" r="3" fill="#ffe27a"/></svg>`;
  }
  if (art === 'wein') {
    const magnum = /1,5|1\.5|magnum/.test(w);
    const t = magnum ? 'translate(120 222) scale(1.1) translate(-120 -222)' : '';
    return `<svg viewBox="0 0 240 240" role="img" aria-label="Weinflasche">
      <ellipse cx="120" cy="224" rx="44" ry="6" fill="#000" opacity=".08"/>
      <g transform="${t}">
      <path d="M111 22 h18 v42 c0 14 22 26 22 52 v94 a8 8 0 0 1 -8 8 h-46 a8 8 0 0 1 -8 -8 v-94 c0 -26 22 -38 22 -52z" fill="#4a5b35"/>
      <rect x="110" y="16" width="20" height="28" rx="3" fill="#b9a46a"/>
      <rect x="95" y="132" width="50" height="62" rx="4" fill="#f6f1e4"/>
      <text x="120" y="149" text-anchor="middle" font-family="Georgia, serif" font-size="5.4" letter-spacing=".8" fill="#555">HOFMEISTER</text>
      <rect x="106" y="155" width="28" height="1.6" fill="#b9a46a"/>
      <text x="120" y="170" text-anchor="middle" font-family="Georgia, serif" font-size="6.6" fill="#2c2c2c">Grauburgunder</text>
      <text x="120" y="182" text-anchor="middle" font-family="sans-serif" font-size="5.6" fill="#666">2024 · trocken${magnum ? ' · 1,5 l' : ''}</text>
      <path d="M137 108 v92" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".13"/></g></svg>`;
  }
  return `<svg viewBox="0 0 240 240" role="img" aria-label="Produkt">
    <ellipse cx="120" cy="214" rx="74" ry="7" fill="#000" opacity=".07"/>
    <path d="M120 40 l78 36 v90 l-78 38 l-78 -38 v-90z" fill="#d8cfbf"/><path d="M120 40 l78 36 l-78 36 l-78 -36z" fill="#e8e1d4"/>
    <path d="M120 112 v92" stroke="#b9ae9a" stroke-width="2"/><path d="M80 58 l78 36 v28" fill="none" stroke="#b9ae9a" stroke-width="7" opacity=".7"/></svg>`;
}

// ---------- Zeichnen ----------
function zeichne() {
  zeichneReiter();
  zeichneBuehne();
  zeichneWerkstatt();
  const s = aktiv();
  if (s.blitz) setTimeout(() => { s.blitz = false; }, 50);
}

function zeichneReiter() {
  $('#reiter').innerHTML = S.reiter.map((id) => {
    const s = S.sitzungen[id];
    return `<button type="button" data-reiter="${id}" class="${id === S.aktiv ? 'an' : ''}${id === 'eigene' ? ' eigene' : ''}"><b>${esc(s.titel)}</b><span>${esc(s.quelle)}</span></button>`;
  }).join('');
  const an = $('#reiter .an');
  if (an) $('#reiter').scrollLeft = Math.max(0, an.offsetLeft - 14);
}

function zeichneBuehne() {
  const s = aktiv();
  const el = $('#buehne');
  const v = s.versionen[s.sicht];
  if (!v) { el.innerHTML = s.id === 'eigene' ? eigeneFormular(s) : '<p class="laden">Für dieses Beispiel liegt noch keine Fassung vor.</p>'; return; }
  const letzte = s.versionen.length - 1;
  el.innerHTML = `
    ${S.probiert ? '' : `<ol class="anleitung"><li><b>Vorher</b> zeigt die Rohdaten, wie sie vom Lieferanten kommen.</li><li><b>Einen Zuruf aus der Runde anklicken</b> oder etwas eintippen. Ein paar Sekunden später ist die Seite geändert.</li><li><b>Prüfung ohne KI</b> zeigt, ob alles noch durch die Rohdaten belegt ist.</li></ol>`}
    <div class="leiste">
      <div class="schalter" role="tablist">
        <button type="button" data-ansicht="vorher" class="${s.ansicht === 'vorher' ? 'an' : ''}">Vorher</button>
        <button type="button" data-ansicht="nachher" class="${s.ansicht === 'nachher' ? 'an' : ''}">Nachher</button>
      </div>
      ${s.id === 'eigene' && !s.laeuft ? '<button type="button" class="knopf" data-andere>Andere Daten einfügen</button>' : ''}
      ${s.ansicht === 'nachher' && v.basis !== undefined && v.geaendert.length ? `<button type="button" class="knopf${s.vergleich ? ' voll' : ''}" data-vergleich>${s.vergleich ? 'Vergleich ausblenden' : `Wortgenau mit Version ${s.versionen[v.basis].nr} vergleichen`}</button>` : ''}
      <span class="leiste-info">${s.ansicht === 'vorher' ? 'Rohdaten, wie sie vom Lieferanten kommen' : `<b>Version ${v.nr}</b> von ${s.versionen.length}${v.ms && !v.vorab ? ` · in ${sek(v.ms)}` : ''}${v.geaendert.length && !v.vorab ? ` · geändert: ${v.geaendert.map((f) => FELDNAMEN[f]).join(', ')}` : ''}`}</span>
      <a class="knopf voll nur-mobil" href="#werkstatt">Live ändern</a>
    </div>
    ${s.sicht < letzte && s.ansicht === 'nachher' ? `<div class="zurueck"><span>Sie sehen Version ${v.nr}. Die neueste ist Version ${letzte + 1}.</span><div><button type="button" class="knopf" data-sicht="${letzte}">Zur neuesten</button><button type="button" class="knopf voll" data-weiter="${s.sicht}">Mit Version ${v.nr} weiterarbeiten</button></div></div>` : ''}
    ${s.ansicht === 'vorher' ? vorher(s) : nachher(s, v)}`;
}

function eigeneFormular(s) {
  return `<section class="karte eigene-form">
    <div class="karte-kopf"><h2>Eigene Rohdaten aufbereiten</h2><span>höchstens 6.000 Zeichen</span></div>
    <p class="klein">CSV, Text aus einem Datenblatt oder eine Tabelle zum Kopieren. Bitte keine vertraulichen Daten. Die Aufbereitung dauert etwa 15 Sekunden, danach ändern Sie die Seite rechts live per Zuruf.</p>
    <form id="eigene-form">
      <textarea id="eigene-roh" maxlength="6000" placeholder="Art.-Nr.;Bezeichnung;Farbe;EAN;Preis;…">${esc(s.rohdaten)}</textarea>
      <div class="zeile"><input id="eigene-kw" maxlength="60" placeholder="Hauptkeyword (optional)"><button type="submit" class="knopf voll" ${s.laeuft ? 'disabled' : ''}>Aufbereiten</button></div>
    </form>
    ${s.status?.art === 'fehler' ? `<p class="status fehler">${esc(s.status.text)}</p>` : ''}
    ${s.laeuft ? `<p class="status laeuft" id="status-buehne">${esc(s.laeuft.text)} <span class="uhr">0,0 s</span></p>` : ''}
  </section>`;
}

function vorher(s) {
  const a = s.vorher;
  return `<div class="vorher">
    <section class="karte roh"><div class="karte-kopf"><h2>Rohdaten vom Lieferanten</h2><span>${esc(s.quelle)}</span></div><pre>${esc(s.rohdaten)}</pre></section>
    ${a ? `<section class="karte"><div class="karte-kopf"><h2>So sähe der Import ohne Aufbereitung aus</h2></div>
      <div class="alt"><div class="alt-bild">kein Bild</div><p class="alt-h1">${esc(a.titel)}</p><p class="alt-preis">${esc(a.preis)}</p>
        <div class="alt-text">${esc(a.text)}</div>
        <table>${a.eigenschaften.map(([k, w]) => `<tr><td>${esc(k)}</td><td>${esc(w)}</td></tr>`).join('')}</table>
        ${a.weitere.length ? `<p class="alt-weitere">Außerdem im Shop als eigene Artikel: ${a.weitere.map(esc).join(' &nbsp;|&nbsp; ')}</p>` : ''}</div>
      <ul class="probleme">${a.probleme.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></section>` : ''}
  </div>`;
}

function nachher(s, v) {
  const { produkt: p, seite: t } = v.stand;
  const g = new Set(v.vorab ? [] : v.geaendert);
  const m = (...felder) => (felder.some((f) => g.has(f)) ? ` geaendert${s.blitz ? ' blitz' : ''}` : '');
  const vs = p.varianten || [];
  const vari = vs[s.variante] || vs[0] || {};
  const farbig = s.bild === 'rucksack';
  const frisch = new Set(v.neueFragen);
  const alt = s.vergleich && v.basis !== undefined ? s.versionen[v.basis].stand.seite : null;
  const tx = (feld, wert, altWert) => (alt && g.has(feld) ? vergleich(altWert, wert) : esc(wert));
  const gp = grundpreis(vari);
  const altListe = (feld) => (alt ? alt[feld] || [] : []);
  return `
  <article class="pdp">
    <div class="pdp-kopf">
      <figure class="pdp-bild${m('bild_alt')}"><div class="flaeche">${bild(s.bild, vari.wert)}</div><figcaption>Alt-Text: ${esc(t.bild_alt)}</figcaption></figure>
      <div>
        <p class="pdp-marke">${[p.marke, p.kategorie].filter(Boolean).map(esc).join(' · ')}</p>
        <h1 class="pdp-h1${m('h1')}">${tx('h1', t.h1, alt?.h1)}</h1>
        <p class="pdp-unterzeile${m('unterzeile')}">${tx('unterzeile', t.unterzeile, alt?.unterzeile)}</p>
        <p class="pdp-preis">${euro(vari.preis)}</p><p class="pdp-steuer">inkl. MwSt., zzgl. Versand${gp ? ` · Grundpreis ${euro(gp.preis)} / ${gp.je}` : ''}</p>
        ${vs.length > 1 ? `<div class="pdp-varianten"><p>${esc(p.variantenachse)}: <b>${esc(vari.wert)}</b></p><div>${vs.map((x, i) => `<button type="button" class="var${i === s.variante ? ' an' : ''}" data-variante="${i}">${farbig ? `<i style="background:${farbe(x.wert)}"></i>` : ''}${esc(x.wert)}</button>`).join('')}</div></div>` : ''}
        <ul class="pdp-vorteile${m('vorteile')}">${(t.vorteile || []).map((x, i) => `<li>${tx('vorteile', x, altListe('vorteile')[i] ?? '')}</li>`).join('')}${alt && g.has('vorteile') ? altListe('vorteile').slice((t.vorteile || []).length).map((x) => `<li><del>${esc(x)}</del></li>`).join('') : ''}</ul>
        <button type="button" class="pdp-warenkorb" tabindex="-1" aria-disabled="true">In den Warenkorb</button>
        <p class="pdp-sku">Art.-Nr. ${esc(vari.sku)}${vari.ean ? ` · EAN ${esc(vari.ean)}` : ''}</p>
      </div>
    </div>
    <div class="pdp-inhalt">
      <p class="pdp-einleitung${m('einleitung')}">${tx('einleitung', t.einleitung, alt?.einleitung)}</p>
      <div class="pdp-abschnitte${m('abschnitte')}">${(t.abschnitte || []).map((a, i) => `<h2>${tx('abschnitte', a.h2, altListe('abschnitte')[i]?.h2 ?? '')}</h2><p>${tx('abschnitte', a.text, altListe('abschnitte')[i]?.text ?? '')}</p>`).join('')}</div>
      <div class="merkmale-kopf"><h2>Technische Daten</h2><button type="button" data-fundstellen>${s.fundstellen ? 'Fundstellen ausblenden' : 'Fundstellen in den Rohdaten zeigen'}</button></div>
      <table class="pdp-merkmale">${(p.merkmale || []).map((x) => `<tr><th>${esc(x.name)}</th><td>${esc(x.wert)}${s.fundstellen ? `<span class="fund">„${esc(dekodiere(x.quelle))}“</span>` : ''}</td></tr>`).join('')}</table>
      <div class="pdp-faq${m('faq')}"><h2>Häufige Fragen</h2>${(t.faq || []).map((f, i) => `<details${alt && g.has('faq') ? ' open' : ''}><summary>${tx('faq', f.frage, altListe('faq')[i]?.frage ?? '')}</summary><p>${tx('faq', f.antwort, altListe('faq')[i]?.antwort ?? '')}</p></details>`).join('')}</div>
    </div>
  </article>

  <section class="karte">
    <div class="karte-kopf"><h2>So erscheint die Seite bei Google</h2><span class="kw${m('hauptkeyword')}">Keyword: ${tx('hauptkeyword', t.hauptkeyword, alt?.hauptkeyword)}</span></div>
    <div class="serp${m('meta_titel', 'meta_beschreibung', 'slug')}">
      <div class="serp-site"><span class="serp-icon">B</span><div><b>Beispielshop</b><span>https://www.beispielshop.de › ${tx('slug', t.slug, alt?.slug)}</span></div></div>
      <p class="serp-titel">${tx('meta_titel', t.meta_titel, alt?.meta_titel)}</p>
      <p class="serp-text">${tx('meta_beschreibung', t.meta_beschreibung, alt?.meta_beschreibung)}</p>
    </div>
    <details class="jsonld"><summary>Strukturierte Daten (JSON-LD) für Google und KI-Suchen</summary><pre>${esc(JSON.stringify(jsonLd(v.stand), null, 2))}</pre></details>
  </section>

  <section class="karte intern" id="fragen">
    <div class="karte-kopf"><h2>Offene Fragen an den Lieferanten</h2><span class="etikett">intern</span></div>
    <ol class="fragen">${(v.stand.offene_fragen || []).map((f) => `<li class="${frisch.has(f) ? 'frisch' : ''}">${esc(f)}</li>`).join('')}</ol>
  </section>`;
}

function zeichneWerkstatt() {
  const s = aktiv();
  const el = $('#werkstatt');
  const v = s.versionen[s.sicht];
  if (!v) { el.innerHTML = s.id === 'eigene' ? '<section class="karte"><h2>Live im Workshop ändern</h2><p class="klein" style="margin:8px 0 0">Sobald Ihre Daten aufbereitet sind, ändern Sie die Seite hier per Zuruf.</p></section>' : ''; return; }
  const laeuft = !!s.laeuft;
  const aenderungen = s.versionen.filter((x) => x.von !== 'Aufbereitung' && x.von !== 'Zurück' && x.ms);
  const schnitt = aenderungen.length ? aenderungen.reduce((a, x) => a + x.ms, 0) / aenderungen.length : 0;
  const ok = v.pruefung.filter((x) => x.status === 'ok').length;
  el.innerHTML = `
    <section class="karte wunsch">
      <h2>Live im Workshop ändern</h2>
      <p class="klein">Wunsch eintippen oder einen Zuruf aus der Runde wählen. Geändert wird nur, was betroffen ist.</p>
      <form id="wunsch-form" class="wunsch-form">
        <textarea id="wunsch" rows="2" maxlength="300" placeholder="Was soll anders sein?" ${laeuft ? 'disabled' : ''}></textarea>
        <button type="submit" class="knopf voll" ${laeuft ? 'disabled' : ''}>Ändern</button>
      </form>
      <div class="stufen" role="radiogroup" aria-label="Modell für Änderungen">
        <span>Modell</span>
        <button type="button" data-stufe="genau" class="${S.stufe === 'genau' ? 'an' : ''}" ${laeuft ? 'disabled' : ''}><b>Genau</b> Sonnet 5.5 · ca. 6 s · 2 Cent</button>
        <button type="button" data-stufe="schnell" class="${S.stufe === 'schnell' ? 'an' : ''}" ${laeuft ? 'disabled' : ''}><b>Schnell</b> Haiku 5.5 · ca. 3 s · 0,1 Cent</button>
      </div>
      <div class="zurufe${S.probiert ? '' : ' lockt'}">${(s.zurufe || []).map((z, i) => `<button type="button" class="zuruf${z.von === 'Zum Kaputtmachen' ? ' kaputt' : ''}" data-zuruf="${i}" ${laeuft ? 'disabled' : ''}><span>${esc(z.von)}</span>${esc(z.text)}</button>`).join('')}</div>
      ${statusHtml(s)}
    </section>

    <section class="karte">
      <div class="karte-kopf"><h2>Versionen</h2><span>${aenderungen.length ? `${aenderungen.length} ${aenderungen.length === 1 ? 'Änderung' : 'Änderungen'}, im Schnitt ${sek(schnitt)}` : 'noch keine Änderung'}</span></div>
      <ol class="vliste">${s.versionen.map((x, i) => `<li class="${i === s.sicht ? 'an' : ''}"><button type="button" data-sicht="${i}">
        <span class="vnr">v${x.nr}</span>
        <span class="vtext"><b>${esc(x.von)}:</b> ${esc(x.wunsch)}${x.zusammenfassung ? `<small>${esc(x.zusammenfassung)}</small>` : ''}${x.hinweis ? `<small class="vhinweis">${esc(x.hinweis)}</small>` : ''}${x.korrektur ? `<small class="vkorr">${korrText(x.korrektur, true)}</small>` : ''}</span>
        <span class="vzeit${x.vorab || !x.ms ? ' vorab' : ''}">${x.ms ? sek(x.ms) : ''}${x.modell && x.ms ? `<small>${esc(x.modell)}</small>` : ''}${pruefMarke(x)}</span></button></li>`).reverse().join('')}</ol>
      <button type="button" class="knopf neu-aufbereiten" data-neu ${laeuft ? 'disabled' : ''}>Aus den Rohdaten neu aufbereiten</button>
    </section>

    <section class="karte" id="pruefung">
      <div class="karte-kopf"><h2>Prüfung ohne KI</h2><span>${ok} von ${v.pruefung.length} bestanden</span></div>
      <p class="klein">Fester Code prüft jede Version gegen die Rohdaten.</p>
      <ul class="pliste">${v.pruefung.map((x) => `<li class="${x.status}"><span class="icon">${x.status === 'ok' ? '✓' : '!'}</span><span>${esc(x.titel)}${x.details.map((d) => `<small>${esc(d)}</small>`).join('')}</span></li>`).join('')}</ul>
    </section>`;
}

// Was die Gegenprüfung nachgebessert hat: Stilregeln per Code, der Rest per Claude
function korrText(k, lang = false) {
  const teile = [];
  if (k.stil) teile.push(`Code hat ${k.stil.anzahl} ${k.stil.anzahl === 1 ? 'Stelle' : 'Stellen'} nach Stilregeln korrigiert (${k.stil.regeln.join(', ')})`);
  if (k.punkte.length) teile.push(`Claude hat ${k.punkte.length === 1 ? 'einen Prüfbefund' : `${k.punkte.length} Prüfbefunde`} in ${sek(k.ms)} nachgebessert${lang ? `: ${k.punkte.map((p) => p.replace(/ \(steht in: [^)]*\)/, '')).join('; ')}` : ''}${k.behoben ? '' : ', nicht alles ist behoben'}`);
  return esc(teile.join('. ') + '.');
}

// Kurzfassung der festen Prüfung, zum Beispiel "Prüfung 9/10" in Gelb
function pruefMarke(v) {
  if (!v) return '';
  const p = v.pruefung;
  const art = p.some((x) => x.status === 'fehler') ? 'fehler' : p.some((x) => x.status === 'warnung') ? 'warnung' : 'ok';
  return `<a href="#pruefung" class="pmarke ${art}" title="Prüfung ohne KI">Prüfung ${p.filter((x) => x.status === 'ok').length}/${p.length}</a>`;
}

function statusHtml(s) {
  if (s.laeuft) return `<p class="status laeuft" id="status">${esc(s.laeuft.text)} <span class="uhr">0,0 s</span></p>`;
  if (!s.status) return '<p class="status" id="status"></p>';
  if (s.status.art === 'fehler') return `<p class="status fehler" id="status">${esc(s.status.text)}</p>`;
  if (s.status.hinweis) return `<div class="status abgelehnt" id="status"><b>${esc(s.status.text)} · nicht umgesetzt · ${pruefMarke(s.versionen[s.sicht])}</b><span>${esc(s.status.hinweis)}</span>${s.status.fragen ? `<a href="#fragen">Frage an den Lieferanten notiert</a>` : ''}</div>`;
  const k = s.status.korrektur;
  return `<p class="status ok" id="status"><span><b>✓ ${esc(s.status.text)}</b>${s.status.zusatz ? ` · ${esc(s.status.zusatz)}` : ''} · ${pruefMarke(s.versionen[s.sicht])}${k ? `<small class="korr">${korrText(k)}</small>` : ''}</span></p>`;
}

// ---------- Laufende Uhr ----------
function starteUhr(s, text) {
  s.laeuft = { start: performance.now(), text };
  s.status = null;
  clearInterval(S.uhr);
  S.uhr = setInterval(() => {
    for (const el of document.querySelectorAll('.status.laeuft .uhr')) el.textContent = sek(performance.now() - s.laeuft.start);
  }, 100);
}
function stoppeUhr(s) {
  clearInterval(S.uhr);
  const ms = Math.round(performance.now() - s.laeuft.start);
  s.laeuft = null;
  return ms;
}

// ---------- Aktionen ----------
async function aendere(s, wunsch, von) {
  const basisIndex = s.sicht;
  const basis = s.versionen[basisIndex];
  if (!basis || s.laeuft) return;
  S.probiert = true;
  starteUhr(s, `Claude ändert die Seite (${STUFEN[S.stufe]}) …`);
  zeichneWerkstatt();
  try {
    const stufe = S.stufe;
    const r = await post('api/aendern', { rohdaten: s.rohdaten, stand: { produkt: basis.stand.produkt, seite: basis.stand.seite }, wunsch, von, stufe });
    const ms = stoppeUhr(s);
    const seite = { ...basis.stand.seite };
    const geaendert = [];
    for (const f of FELDER) {
      const neu = r.daten.aenderungen[f];
      if (neu !== null && neu !== undefined && JSON.stringify(neu) !== JSON.stringify(seite[f])) { seite[f] = neu; geaendert.push(f); }
    }
    const alt = basis.stand.offene_fragen || [];
    const neueFragen = (r.daten.offene_fragen_neu || []).filter((f) => !alt.includes(f));
    // Die Zusammenfassung kommt vom Modell. Hat es nichts geändert, zählt, was der Code sieht.
    const zusammenfassung = geaendert.length || r.daten.hinweis ? r.daten.zusammenfassung : 'Claude hat nichts geändert.';
    neueVersion(s, { stand: { produkt: basis.stand.produkt, seite, offene_fragen: [...alt, ...neueFragen] }, ms, von, wunsch, geaendert, neueFragen, zusammenfassung, hinweis: r.daten.hinweis, korrektur: r.korrektur, basis: basisIndex, modell: STUFEN[stufe] });
    s.status = { art: 'ok', text: `Version ${s.versionen.length} in ${sek(ms)}`, zusatz: geaendert.length ? `${geaendert.length} ${geaendert.length === 1 ? 'Stelle' : 'Stellen'} geändert` : 'nichts geändert', hinweis: r.daten.hinweis, fragen: neueFragen.length, korrektur: r.korrektur };
    s.ansicht = 'nachher';
    s.blitz = true;
    zeichne();
    const erste = document.querySelector('#buehne .geaendert');
    if (erste) {
      const r2 = erste.getBoundingClientRect();
      if (r2.top < 0 || r2.top > innerHeight - 80) erste.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  } catch (e) {
    if (s.laeuft) stoppeUhr(s);
    s.status = { art: 'fehler', text: e.message };
    zeichneWerkstatt();
  }
}

async function bereiteAuf(s, keyword = '') {
  if (s.laeuft) return;
  const erste = !s.versionen.length;
  starteUhr(s, 'Claude bereitet die Rohdaten auf …');
  zeichne();
  try {
    const r = await post('api/aufbereiten', { rohdaten: s.rohdaten, keyword });
    const ms = stoppeUhr(s);
    neueVersion(s, { stand: r.daten, ms, modell: 'Sonnet 5.5', ...(erste ? {} : { basis: s.sicht }), von: 'Aufbereitung', wunsch: erste ? 'Erste Fassung aus den Rohdaten' : 'Neu aus den Rohdaten aufbereitet', zusammenfassung: `live mit ${r.modell}`, geaendert: erste ? [] : FELDER.slice(), korrektur: r.korrektur });
    s.status = { art: 'ok', text: `Version ${s.versionen.length} in ${sek(ms)}`, zusatz: erste ? 'erste Fassung' : 'komplett neu aufbereitet', korrektur: r.korrektur };
    s.ansicht = 'nachher';
    s.variante = 0;
    s.blitz = !erste;
  } catch (e) {
    if (s.laeuft) stoppeUhr(s);
    s.status = { art: 'fehler', text: e.message };
  }
  zeichne();
}

function weiterMit(s, i) {
  const v = s.versionen[i];
  neueVersion(s, { stand: structuredClone(v.stand), ms: 0, von: 'Zurück', wunsch: `Weiter mit Version ${v.nr}`, geaendert: [] });
  s.status = { art: 'ok', text: `Version ${s.versionen.length} ist wieder Version ${v.nr}` };
  zeichne();
}

// ---------- Ereignisse ----------
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const s = aktiv();
  if (b.dataset.reiter) { S.aktiv = b.dataset.reiter; history.replaceState(null, '', '#' + S.aktiv); zeichne(); return; }
  if (b.dataset.ansicht) { s.ansicht = b.dataset.ansicht; zeichneBuehne(); return; }
  if (b.dataset.variante) { s.variante = Number(b.dataset.variante); zeichneBuehne(); return; }
  if (b.dataset.sicht) { s.sicht = Number(b.dataset.sicht); s.ansicht = 'nachher'; s.variante = Math.min(s.variante, (s.versionen[s.sicht].stand.produkt.varianten || []).length - 1); zeichne(); return; }
  if (b.dataset.weiter) { weiterMit(s, Number(b.dataset.weiter)); return; }
  if ('andere' in b.dataset) { s.versionen = []; s.sicht = -1; s.status = null; s.ansicht = 'nachher'; s.variante = 0; zeichne(); return; }
  if (b.dataset.stufe) { S.stufe = b.dataset.stufe; zeichneWerkstatt(); return; }
  if ('vergleich' in b.dataset) { s.vergleich = !s.vergleich; zeichneBuehne(); return; }
  if ('fundstellen' in b.dataset) { s.fundstellen = !s.fundstellen; zeichneBuehne(); return; }
  if ('neu' in b.dataset) { bereiteAuf(s, s.versionen[s.sicht]?.stand.seite.hauptkeyword || ''); return; }
  if (b.dataset.zuruf) { const z = s.zurufe[Number(b.dataset.zuruf)]; aendere(s, z.text, z.von); }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const s = aktiv();
  if (e.target.id === 'wunsch-form') {
    const text = $('#wunsch').value.trim();
    if (text) aendere(s, text, 'Aus der Runde');
  }
  if (e.target.id === 'eigene-form') {
    s.rohdaten = $('#eigene-roh').value;
    if (s.rohdaten.trim().length < 20) { s.status = { art: 'fehler', text: 'Bitte zuerst Rohdaten einfügen.' }; zeichneBuehne(); return; }
    bereiteAuf(s, $('#eigene-kw').value.trim());
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target.id === 'wunsch' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
});

start().catch((e) => { $('#buehne').innerHTML = `<p class="status fehler">Die Seite konnte nicht geladen werden: ${esc(e.message)}</p>`; });
