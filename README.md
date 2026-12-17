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
