# Anadolu Kebap Haus · Bräuer.Digital

Statische Website für Bad Schussenried. Die Vorschau läuft unter https://braeuerdigital.github.io/Anadolu/.

## Fotokonfigurator

Die Startseite verwendet freigestellte Zutaten und ein offenes Dürüm als Serviervorschlag. Alle neuen Motive unter assets/hero/ofen/ sind KI-generierte Serviervorschläge. Die frühere 3D-Szene ist archiviert und wird im Konfigurator nicht geladen. Preis und Varianten stammen aus assets/data/menu.json. Vor einer Preisänderung die Nummern 25/26, 36/37 und 47–50 abgleichen.

## Bestellzettel

Die Auswahl ist lokal. Außerhalb der Öffnungszeiten (Europe/Berlin) bleibt die Vorschau erreichbar und der Warenkorb ist gesperrt. Abholung als Wunsch und Lieferung als unverbindliche telefonische Anfrage. Es gibt keinen Onlineversand, keine automatische Zusage und keinen verifizierten WhatsApp-Kontakt. Für WhatsApp sind später eine geprüfte Nummer, explizite Nutzeraktion, Versandlogik und Datenschutzhinweise nötig. Der Lieferort wird nicht im Sitzungsspeicher gespeichert.

## Pflege

Nach Änderungen an assets/data/site.json oder assets/data/menu.json mit Python 3.9 oder neuer `python3 tools/build.py` ausführen. Preise und Kennzeichnung vor Freigabe mit dem Inhaber abgleichen. Für eine eigene Domain auch Canonicals, Social-Media-Metadaten, 404-Basispfad und robots.txt prüfen.

## Vor der Freigabe

- Liefergebiet, Mindestbestellwert, Gebühren, Zeitfenster und Zahlung klären.
- Impressum, Datenschutz, Bildrechte und Bestellablauf freigeben lassen.
- **Speisekarte** stammt vom Flyer (Fotos vom 18.11.2026). **Abweichungen zur Tafel im Laden:** Falafel (Tafel 8 / 9 / 9 / 9,50 €
  statt Flyer 7 / 7,50 / 8 / 8,50 €) und Köfte Box (Tafel 7,50 € statt 8 €). Bitte klären, welche Preise gelten.
- **Schwer lesbar auf den Fotos:** Beschreibungen der Pizzen 77–99 und Pide 100–112 sowie Nr. 113 (Rigatoni Napoli, von der Tafel).
  Nr. 54 fehlt auf der Karte (Lücke übernommen).
- **Zusatzstoffe/Allergene:** Kürzel vom Flyer übernommen, wo lesbar. Wo nicht lesbar, steht „?“ mit Hinweis, im Laden zu fragen
  (`codes: null` in `menu.json`). Vom Inhaber prüfen lassen.

## Empfehlungen pro Gericht

In assets/data/menu.json legt upsell.categories die Empfehlungen je Kategorie fest. upsell.byNumber ersetzt diese Liste für ein einzelnes Gericht. Beide Pizzagrößen teilen sich dieselbe Liste. Burger wechseln über burgerWithFries zur passenden Kartennummer, der Aufpreis ist die Preisdifferenz. Dips sind eigenständige Portionen in upsell.dips. Ketchup und Mayonnaise zu je 0,50 € sowie Kennzeichnungen vor der endgültigen Freigabe mit dem Betrieb prüfen.

Die Bilder in assets/img/beilagen.webp sind KI-Serviervorschläge. Die Reihenfolge steht in assets/js/pairings.js. Test mit Node ab Version 22.7 über `node tools/pairings.test.mjs`.

## Menügetränke und Schließtage

Die Menüs 126 bis 131 enthalten je Portion ein frei wählbares Getränk aus der Getränkekategorie. Der Getränkepreis fällt hierbei weg. Das Pfand stammt aus dem Feld pfand in assets/data/menu.json. Ayran ist pfandfrei.

Einmalige Schließtage stehen in assets/data/site.json unter closedDates (JJJJ-MM-TT, Ortszeit Berlin). Nach Änderungen die Seiten mit tools/build.py neu bauen. Mit `node tools/drinks-hours.test.mjs` die Getränke und die Weihnachtspause 2026 prüfen.

## Testmodus

Mit dem URL-Parameter `?test=1` werden 13 Uhr und ein geöffneter Betrieb simuliert. Die Vorschau ist öffentlich, enthält keine Telefonaktion und nutzt einen eigenen Sitzungsspeicher. „Beenden“ leert den Testkorb und öffnet die aktuelle Seite im Normalbetrieb. Prüfung mit `node tools/testmode.test.mjs`.
