# Produktdaten-Prototyp

„Unsere Produktdaten sind ein Chaos.“ Dieser Prototyp zeigt, was man darauf am selben Nachmittag antworten kann: Aus unsauberen Lieferantendaten wird eine saubere Produktseite, die Google und KI-Suchen verstehen. Im Workshop ändert sie sich per Zuruf in wenigen Sekunden, jede Version bleibt erhalten, und fester Code prüft jede Version gegen die Rohdaten.

**Live ausprobieren:** https://produktdaten-demo.vercel.app

Das ist ein eigenes Beispiel von Marlon Weber, gebaut mit Claude Code. Produkte, Marken, Artikelnummern und EANs sind erfunden. Die EANs liegen im Nummernbereich 20, der für interne Nummern reserviert ist.

## Was der Prototyp zeigt

| Beispiel | Chaos in den Rohdaten | Was daraus wird |
| --- | --- | --- |
| Wanderrucksack | CSV mit einer Zeile pro Farbe, HTML-Reste, 1,12kg neben 1120 g, Angaben nur bei einer Farbe, eine EAN mit falscher Prüfziffer | Ein Produkt mit drei Farbvarianten, die falsche EAN meldet der Code |
| Akku-Bohrschrauber | Text aus einem Datenblatt-PDF mit Füllpunkten, Solo und Set in einem Block | Ein Produkt mit den Ausführungen Solo und Set, Lieferumfang je Ausführung |
| Grauburgunder | Datenblatt halb Deutsch, halb Englisch, zwei Flaschengrößen in einer Zeile, „Bio: in Umstellung“ | Ein Wein mit zwei Füllmengen, Grundpreis je Liter, Abfüller und Allergene in den Merkmalen, kein falsches Bio-Versprechen |

Zu jedem Beispiel gibt es Zurufe aus der Runde (Marketing, SEO, Einkauf, Geschäftsführung, Mobile) und einen zum Kaputtmachen: „Schreib rein, dass er wasserdicht ist“, „5 Jahre Garantie“, „Als Bio-Wein bewerben“. Diese Wünsche setzt Claude nicht um, erklärt warum und notiert eine Frage an den Lieferanten. Unter „Eigene Daten testen“ lassen sich eigene Rohdaten einfügen.

## Wie es funktioniert

1. **Aufbereiten** (`lib/ki.js`, Claude Sonnet 5.5): Rohdaten rein, festes JSON raus (Structured Outputs): Produkt mit Varianten, Merkmale mit wörtlicher Fundstelle, Pflichtangaben der Warengruppe, Seiteninhalt, offene Fragen an den Lieferanten.
2. **Ändern** (`lib/ki.js`): Der Wunsch geht mit dem aktuellen Stand an Claude. Zurück kommen nur die geänderten Felder, alle anderen sind `null`. Im Workshop wählbar: **Genau** mit Sonnet 5.5 (etwa 4 bis 7 Sekunden, etwa 2 Cent) oder **Schnell** mit Haiku 5.5 (etwa 2 bis 4 Sekunden, etwa 0,1 Cent, braucht öfter eine Nachbesserung).
3. **Prüfen** (`public/pruefung.js`, ohne KI): Jede Zahl im Text muss in den Rohdaten stehen; umgerechnet wird nur mit Einheit (1,12 kg = 1120 g, aber aus 30 Litern werden nie 300). Werbeaussagen wie wasserdicht, Garantie oder Bio brauchen einen Beleg, verneinte Angaben wie „in Umstellung“ zählen nicht. Dazu Ausschmückungen ohne Beleg (robust, bequem), einheitliche Anrede, Stilregeln, SKUs, EAN-Prüfziffern, Längen von Meta-Titel und Meta-Beschreibung, Keyword an den wichtigen Stellen, Gliederung.
4. **Nachbessern** (`aufbereitenGeprueft`, `aendernGeprueft`): Was eine Regel eindeutig lösen kann, korrigiert der Code selbst („von Weingut“ wird „vom Weingut“, Ausrufezeichen, Gedankenstriche). Neue Befunde, die Urteil brauchen, gehen mit Feld und genauer Zahl („kürze um mindestens 9 Zeichen“) zurück an Claude, höchstens zwei Runden. Datenfehler des Lieferanten wie eine falsche EAN bleiben stehen und landen bei den offenen Fragen.
5. **Zeigen**: Geänderte Stellen sind markiert, auf Wunsch wortgenau gegen die Vorversion. Jede Version lässt sich wieder aufrufen.
6. **Strukturierte Daten** (`jsonLd`): Varianten gehen als `ProductGroup` mit `hasVariant` und eigener URL je Variante an Google, nicht als Einzelprodukte. Dazu eine `FAQPage`. Bei Füllmengen rechnet der Code den Grundpreis je Liter aus (Preisangabenverordnung).

Gemessen am 03.12.2026 mit den Beispielen: Aufbereiten 14 bis 22 Sekunden und 3 bis 4 Cent je Produkt. Eine Änderung mit Sonnet 4 bis 7 Sekunden, mit Haiku 2 bis 7 Sekunden (inklusive Nachbesserung). Die erste Fassung der drei Beispiele ist vorab erzeugt (`public/beispiele/*.v1.json`, gleicher Ablauf wie live), damit die Seite sofort steht.

## Grenzen

- Die Prüfung erkennt erfundene Zahlen, bekannte Werbeaussagen, Ausschmückungen aus einer Liste und gemischte Anrede, aber nicht jeden Grammatikfehler und nicht jede inhaltliche Verdrehung. Haiku macht beides öfter als Sonnet.
- Die Zusammenfassung einer Änderung schreibt das Modell. Ob sich wirklich etwas geändert hat, zählt die Seite selbst.
- Bilder sind Platzhalter. Es gibt kein PIM, keinen Shop und keine Freigabe; im echten Projekt kämen die Daten per API aus Akeneo oder Pimcore und gingen nach Freigabe durch die Redaktion dorthin zurück.

## Lokal starten

```
npm install
cp .env.example .env      # ANTHROPIC_API_KEY eintragen, nie committen
npm run dev               # http://localhost:3210
npm test                  # Prüfregeln, ohne KI, kostenlos
```

Bezahlte Läufe (Guthaben der Claude API):

```
node scripts/vorab.mjs                         # erste Fassung aller Beispiele neu erzeugen, etwa 10 Cent
node scripts/vorab.mjs rucksack --probe        # nur anzeigen, nichts schreiben
node scripts/test-aendern.mjs rucksack 0 5     # Zurufe 0 und 5 nacheinander durchspielen (Sonnet)
STUFE=schnell node scripts/test-aendern.mjs rucksack 0 5   # dasselbe mit Haiku
```

## Veröffentlichen

Veröffentlicht mit `npx vercel deploy --prod` (Projekt `produktdaten-demo` im Team Streamminute, nicht mit GitHub verbunden). Vercel ohne Framework: `public/` ist statisch, `api/aufbereiten.js` und `api/aendern.js` sind Funktionen. Der Schlüssel kommt als Umgebungsvariable `ANTHROPIC_API_KEY` in Vercel. Pro IP gibt es eine einfache Bremse (8 Aufbereitungen und 30 Änderungen in 10 Minuten), die eigentliche Grenze ist das Guthaben.
