# Fahrtenlog

Web-App fürs Handy: Geschäftsfahrten und private Langstrecken per Knopfdruck tracken, am Monatsersten den Kilometerstand eintragen.

- **Geschäftlich** landet im Monats-PDF (Eigenbeleg) und in der CSV.
- **Langstrecke** zählt nur für die Laufleistung.
- **Alltag** ergibt sich aus Kilometerstand minus getrackter Fahrten.
- Leasing: Schnitt, Hochrechnung, Puffer und Prognose zum Vertragsende.

## Aufs iPhone legen
Link in Safari öffnen, Teilen, „Zum Home-Bildschirm“. Danach nur noch über das Symbol öffnen.

## So wird gemessen
Solange die App offen ist, zählt das GPS. iOS stoppt die Ortung von Web-Apps bei gesperrtem Handy oder wenn eine andere App vorne ist. Diese Lücken füllt die App beim Beenden mit der schnellsten Straßenroute (OSRM). Umwege in einer Lücke werden nicht erkannt, die Kilometer sind änderbar.

## Daten
Alles liegt im Speicher des Handys, nichts in diesem Repository. Koordinaten von Start, Ziel und Lücken gehen zur Adress- und Routensuche an OpenStreetMap-Dienste (Nominatim, OSRM). Backup unter „Mehr“.

Die App ist kein finanzamtkonformes Fahrtenbuch und ersetzt keine Steuerberatung.

## Entwicklung
Kein Build nötig. `npm test` prüft die Rechenlogik. Enthält jsPDF und jsPDF-AutoTable (beide MIT). Karten- und Routendaten © OpenStreetMap-Mitwirkende.
