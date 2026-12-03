# Produktdaten-Prototyp

„Unsere Produktdaten sind ein Chaos.“ Dieser Prototyp zeigt, was man darauf am selben Nachmittag antworten kann: Aus unsauberen Lieferantendaten wird eine saubere Produktseite, die Google und KI-Suchen verstehen. Im Workshop ändert sie sich per Zuruf in wenigen Sekunden, jede Version bleibt erhalten, und fester Code prüft jede Version gegen die Rohdaten.

Das ist ein eigenes Beispiel von Marlon Weber, gebaut mit Claude Code. Produkte, Marken, Artikelnummern und EANs sind erfunden. Die EANs liegen im Nummernbereich 20, der für interne Nummern reserviert ist.

## Was der Prototyp zeigt

| Beispiel | Chaos in den Rohdaten | Was daraus wird |
| --- | --- | --- |
| Wanderrucksack | CSV mit einer Zeile pro Farbe, HTML-Reste, 1,12kg neben 1120 g, Angaben nur bei einer Farbe, eine EAN mit falscher Prüfziffer | Ein Produkt mit drei Farbvarianten, die falsche EAN meldet der Code |
| Akku-Bohrschrauber | Text aus einem Datenblatt-PDF mit Füllpunkten, Solo und Set in einem Block | Ein Produkt mit den Ausführungen Solo und Set, Lieferumfang je Ausführung |
| Grauburgunder | Datenblatt halb Deutsch, halb Englisch, zwei Flaschengrößen in einer Zeile, „Bio: in Umstellung“ | Ein Wein mit zwei Füllmengen, Pflichtangaben sichtbar, kein falsches Bio-Versprechen |

Zu jedem Beispiel gibt es Zurufe aus der Runde (Marketing, SEO, Einkauf, Geschäftsführung, Mobile) und einen zum Kaputtmachen: „Schreib rein, dass er wasserdicht ist“, „5 Jahre Garantie“, „Als Bio-Wein bewerben“. Diese Wünsche setzt Claude nicht um, erklärt warum und notiert eine Frage an den Lieferanten. Unter „Eigene Daten testen“ lassen sich eigene Rohdaten einfügen.

## Wie es funktioniert

1. **Aufbereiten** (`lib/ki.js`, Claude Sonnet 5.5): Rohdaten rein, festes JSON raus (Structured Outputs): Produkt mit Varianten, Merkmale mit wörtlicher Fundstelle, Seiteninhalt, offene Fragen an den Lieferanten.
2. **Prüfen** (`public/pruefung.js`, ohne KI): Jede Zahl im Text muss in den Rohdaten stehen. Werbeaussagen wie wasserdicht, Garantie oder Bio brauchen einen Beleg, verneinte Angaben wie „in Umstellung“ zählen nicht. Dazu SKUs, EAN-Prüfziffern, Längen von Meta-Titel und Meta-Beschreibung, Keyword an den wichtigen Stellen, Gliederung.
3. **Ändern** (`lib/ki.js`, Claude Haiku 5.5): Der Wunsch geht mit dem aktuellen Stand an das Modell. Zurück kommen nur die geänderten Felder, alle anderen sind `null`. Deshalb dauert eine Runde wenige Sekunden, und die Seite kann genau markieren, was sich geändert hat.
4. **Strukturierte Daten** (`jsonLd` in `public/pruefung.js`): Varianten gehen als `ProductGroup` mit `hasVariant` an Google, nicht als drei Einzelprodukte. Dazu eine `FAQPage`.

Gemessen am 03.12.2026 mit den Beispielen: Aufbereiten 14 bis 17 Sekunden und 3 bis 4 Cent je Produkt. Eine Änderung 1,4 bis 5 Sekunden und unter 0,2 Cent. Die erste Fassung der drei Beispiele ist vorab erzeugt (`public/beispiele/*.v1.json`, gleicher Ablauf wie live), damit die Seite sofort steht.

## Grenzen

- Haiku ist schnell, schmückt aber gelegentlich aus. Die Prüfung meldet das (gelb), korrigiert es aber nicht selbst. In einem echten Projekt würde eine Redaktion jede Version freigeben.
- Die Prüfung erkennt erfundene Zahlen und bekannte Werbeaussagen, nicht jede inhaltliche Verdrehung.
- Bilder sind Platzhalter. Es gibt kein PIM, keinen Shop und keine Freigabe; im echten Projekt kämen die Daten per API aus Akeneo oder Pimcore und gingen nach Freigabe dorthin zurück.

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
node scripts/test-aendern.mjs rucksack 0 5     # Zurufe 0 und 5 nacheinander durchspielen
```

## Veröffentlichen

Vercel ohne Framework: `public/` ist statisch, `api/aufbereiten.js` und `api/aendern.js` sind Funktionen. Der Schlüssel kommt als Umgebungsvariable `ANTHROPIC_API_KEY` in Vercel. Pro IP gibt es eine einfache Bremse (8 Aufbereitungen und 40 Änderungen in 10 Minuten), die eigentliche Grenze ist das Guthaben.
