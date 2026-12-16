# Anadolu Kebap Haus – Bad Schussenried

Website für Anadolu Kebap Haus, Wilhelm-Schussen-Straße 20, 88427 Bad Schussenried.
Statische Seiten ohne Framework, ohne Build-Schritt und ohne externe Dienste. Läuft direkt auf GitHub Pages.

**Konzept „ANADOLU – The Fire Experience“:** Kohle, Glut und Kupfer. Dunkles Anthrazit, warme Feuerreflexe,
Gloock als Überschrift, Instrument Serif kursiv als Akzent. Herzstück ist ein echter 3D Food Builder in der Hero.

## Seiten

| URL | Datei | Inhalt |
| --- | --- | --- |
| `/` | `index.html` | 3D Food Builder (Döner/Dürüm), Scroll-Geschichte „Am Spieß“, Karten-Galerie mit Perspektive, Bestellen per WhatsApp, Anfahrt |
| `/speisekarte/` | `speisekarte/index.html` | Alle Gerichte mit Nummern wie im Laden, Suche (auch nach Nummer), Filter Vegetarisch, Kennzeichnung ein/aus, Plus zum Bestellen, Pizza in 30 und 40 cm |
| `/ueber-uns/` | `ueber-uns/index.html` | Laden, Küche, Fotos, Platzhalter „Unsere Geschichte“ |
| `/kontakt/` | `kontakt/index.html` | Anrufen, WhatsApp, Adresse mit Kartenlinks, Öffnungszeiten, Fragen |
| `/impressum/`, `/datenschutz/` | | Entwürfe mit gelb markierten offenen Punkten (`BESTÄTIGEN`) |
| | `404.html` | Fehlerseite |

## 3D Food Builder (Hero)

Echtes, interaktives 3D in Echtzeit mit **eigener WebGL2-Engine** (`assets/js/hero/`, keine Bibliothek, kein Build).
Bedienung unverändert: Döner/Dürüm, Füllung, Salat & Gemüse, Extras, bis zu drei Soßen, Button „Bestellen“: legt das passende Gericht der Karte (Nr. 25/26 Drehspieß, 36/37 Dürüm, 47–50 Falafel, je nach
Käse) in den Warenkorb, mit der Zusammenstellung als Wunsch (z. B. „Puten-Hähnchen · Salat, Tomate · Soße: Knoblauch“).
Unterschiedliche Zusammenstellungen stehen als eigene Zeilen im Korb. Danach zeigt die Hero das fertige Gericht mit
„Zur Bestellung“ und „Noch einen zusammenstellen“. Außerhalb der Öffnungszeiten öffnet sich stattdessen der Korb mit dem Hinweis.

### Was die Szene zeigt

- **Döner = Foto-Konfigurator (seit Nov. 2026):** Der Döner wird nicht mehr in 3D gezeigt, sondern aus echten Bildebenen
  zusammengesetzt (`assets/hero/doener/`). Je Füllung gibt es ein Grundbild (`basis-hack`, `basis-haehnchen`,
  `basis-falafel`), darüber liegen freigestellte Zutaten mit ihren eigenen Kontaktschatten (`salat`, `rotkraut`,
  `weisskraut`, `tomate`, `zwiebel`, `kaese`, `peperoni`, Soßen `scharf`, `cocktail`, `joghurt`, `knoblauch`), jeweils
  in voller Größe und als `-s` (halbe Größe, Handy). Jede der Kombinationen stimmt dadurch im Bild. Zutaten legen sich
  beim Wählen mit kurzer Bewegung auf, Soßen werden von links nach rechts gezogen, Abwählen blendet sofort aus.
  `glut.webp` lässt nur das Feuer im Hintergrund sanft pulsieren (Brot und Füllung sind ausgespart); beim Fertigstellen
  geht das Bild etwas näher. Mit der Maus bewegt sich das Bild minimal mit; Drehen gibt es beim Döner nicht mehr.
- **Woher die Ebenen kommen:** Startbild war der erste Frame des Veo-3.1-Clips. Daraus wurden mit einer Bild-KI
  nacheinander Soße, Zwiebeln, Tomaten, Rotkraut, Salat und Fleisch entfernt bzw. Hähnchen, Falafel, Weißkraut, Käse,
  Peperoni und die anderen Soßen ergänzt (15 Bilder, 1448 × 1086, horizontal auf 1744 × 1086 entzerrt, die Proportion des
  ursprünglichen Clips). Die Ebenen sind die Unterschiede zwischen zwei Schritten, gefiltert nach der Farbe der jeweiligen Zutat,
  mit weicher Kante und dem Schatten, den die Zutat wirft. `ebenen.json` enthält Lage und Größe jeder Ebene.
- **Kein Video mehr in der Hero (Nov. 2026):** Beim Laden steht sofort `standard.webp` (Standardauswahl), die Ebenen
  werden erst nach dem Laden der Seite geholt. Reduzierte Bewegung: keine Bewegung.
- **Dürüm:** bleibt bis zu eigenen Bildern in 3D (unten beschrieben).
- Konfiguration im Attribut `data-photo` der Hero in `index.html` (Ebenen, Füllung des Clips, Lage des Döners im Bild).
- **Einstieg (5,6 s):** Kamera beginnt am drehenden Drehspieß vor der glühenden Heizwand, dann Kamerafahrt
  zur dunklen Steinplatte. Brot, Fleisch, Gemüse und Soße kommen nacheinander.
- **Döner:** aufgeschnittene Fladenbrottasche aus leichter Dreiviertelansicht, man schaut in die Öffnung. Dünne,
  unregelmäßig gebräunte Kruste mit einzelnen Sesam- und Schwarzkümmelkörnern, luftige Krume an der Schnittkante.
  Die obere Brothälfte liegt auf der Füllung auf (Fleischstreifen liegen direkt unter ihr an), die Füllung reicht bis an
  den unteren Rand.
- **Zutaten im Döner:** dünne, unterschiedlich lange, verdrehte und leicht gefaltete Fleischstreifen mit dunklen Röstkanten,
  Eisberg locker zwischen dem Fleisch, Rot- und Weißkraut, halbe Tomatenscheiben mit der feuchten Schnittfläche zur Kamera,
  ganze Zwiebelringe, die sich in einer Reihe überlappen.
- **Soße:** keine eigene Geometrie mehr. Sie haftet im Shader in ungleichmäßigen, unterbrochenen Spuren mit Klecksen
  auf den nach oben zeigenden Flächen der gewählten Zutaten (nie auf dem Brot) und wächst beim Hinzufügen entlang der
  Spur. Ohne gewählte Soße ist auch im Abschlussbild keine Soße zu sehen.
- **Auswahl:** Abgewählte Zutaten verschwinden in 0,12 s. Die Kamera bleibt bei der Zutatenwahl ruhig (kein Heranfahren,
  kein Schwenken); Drehen nur durch Ziehen.
- **Dürüm:** dünner, weicher Lavash mit vereinzelten braunen Backstellen flach auf der Steinplatte, die Füllung liegt als
  schmaler Streifen im vorderen Drittel. „Bestellen“ beim Dürüm: zuerst schlägt das linke Ende ein (weicher Knick), dann legt
  sich die vordere Kante über die Füllung, danach rollt sich der Fladen eng darum (Lagen mit Abstand, kein Durchdringen).
  Die Backstellen hängen an den Teig-Koordinaten und laufen mit. Am Schluss liegt der Dürüm auf der Naht und dreht das
  offene Ende zur Kamera; dort sieht man die dünnen Lagen und die gewählte Füllung.
- **Döner fertig:** leicht andrücken, nachbräunen, Dampf, Kamera dreht minimal.
- **Licht:** weiche Seitenlichtquelle von links (Kruste, Fleischfasern, feuchte Tomatenflächen), schwaches kühles
  Fülllicht, warmes Gegenlicht aus Richtung Heizwand, Schattenkarte, ACES-Tonwerte.
- **Kontaktschatten:** Screen-Space-Ambient-Occlusion aus dem Tiefenpuffer (16 Proben) dunkelt die Stellen ab, an denen
  Brot, Fleisch und Gemüse sich berühren; dazu Verdeckung je Stück und ein weicher Schatten auf der Platte.
- **Kamera-Look:** Schärfentiefe wie bei einem Objektiv, gedämpfte Filmfarben, dunkle geölte Schieferplatte.
- **Handy:** Zutaten als Slider (wischen, einrasten, Fortschrittsbalken), Bedienfeld kompakt und einklappbar (Pfeil neben Döner/Dürüm), das Gericht wird automatisch mittig in den
  freien Bereich zwischen Titel und Bedienfeld gesetzt und passend gezoomt; auch die Fertig-Karte. Halbe Texturauflösung,
  weniger Teile, 2× MSAA. Waagerecht wischen dreht, senkrecht scrollt die Seite.
- **Laden:** Foto bleibt stehen („Feuer wird angeheizt“), bis Modelle und Texturen da sind (höchstens 7 s, sonst prozedural).
  Datensparmodus: keine Asset-Downloads. Reduzierte Bewegung: kein Einstieg, keine Kamerafahrten.

### Assets (`assets/hero/`)

| Datei | Inhalt | Herkunft |
| --- | --- | --- |
| `models/brot.glb` | Fladenbrot-Tasche (liegend), 22 k Dreiecke, Kruste/Krume und Wölbung als Vertexfarbe | prozedural modelliert |
| `models/fleisch.glb`, `salat.glb` | Fleischscheiben und Salatblätter (derzeit nicht geladen, Scheiben und Streifen entstehen im Shader) | prozedural modelliert |
| `models/spiess.glb` | Drehspieß mit Lagen und Brocken, frisch geschnittene Seite | prozedural modelliert |
| `models/stahl.glb` | Spießstange, Teller, Kappe | prozedural modelliert |
| `models/heizung.glb`, `papier.glb` | Heizwand, Papiermanschette (derzeit nicht gezeigt) | prozedural modelliert |
| `tex/*-albedo/normal/orm.jpg` | PBR-Texturen (Albedo, Normal, Verdeckung/Rauheit), halbe Größe in `tex/s/` | aus Fotos abgeleitet, siehe unten |

Texturquellen (`tools/hero/textures.py`): **Yufka** vom echten Beyti-Foto, **Falafel** aus der Struktur des echten
Köfte-Fotos, **Fleisch, Spieß, Kruste, Grill** aus den Konzeptbildern (KI). Normal- und Rauheitskarten sind aus der
Helligkeit geschätzt, keine Messung. Tomate, Zwiebel, Kraut, Käse, Peperoni, Soßen und Krume sind prozedurale Shader.
Neu bauen: `python3 tools/hero/textures.py && node tools/hero/models.mjs`.

**Austauschbar:** Jede GLB lässt sich in Blender öffnen und durch einen Scan mit gleichem Mesh-Namen ersetzen
(ein Material, Texturen relativ `../tex/`). Der Lader `assets/js/hero/glb.js` liest Positionen, Normalen, UVs,
Vertexfarben und das PBR-Material.

### Für das Endniveau noch nötig (extern)

Fotoreal im Sinne einer Food-Werbung wird es erst mit echten Scans oder freigestellten Fotos. In dieser Umgebung gab es weder Blender noch Image-to-3D-Werkzeuge
noch Zugriff auf Asset-Bibliotheken; passende, frei lizenzierte Scans von Dönerbrot, Dönerfleisch oder Yufka sind mir nicht bekannt.

- **Döner-Referenz:** Foto oder Scan eines frisch gefüllten Döners im Laden, aufgeschnittene Tasche auf dunklem Stein,
  Kamera etwa 20° von oben und 25–30° seitlich auf die Öffnung, Brennweite 85–100 mm, weiches Seitenlicht von links.
- **Brot:** Fotogrammetrie-Scan eines Fladenbrot-Viertels, einmal geschlossen und einmal aufgeschnitten (Schnittkante
  mit Krume), 80–150 Fotos rundum, Drehteller, diffuses Licht.
- **Fleisch:** 8–12 einzelne, frisch geschnittene Dönerstreifen flach und gefaltet als freigestellte Draufsichten
  (senkrecht von oben, 90°, Tageslicht, ohne Soße) oder als Scan.
- **Gemüse:** freigestellte Draufsichten (90°) von einer halben Tomatenscheibe (Schnittfläche nass), Zwiebelringen,
  Eisberg- und Rotkrautstücken.
- **Dürüm:** Lavash flach von oben (90°, ganzer Fladen, für die Backstellen) und ein fertig gerollter Dürüm mit dem
  offenen Ende zur Kamera (etwa 35° seitlich, 15° von oben, 100 mm), um das Endbild abzugleichen.

Testseite für die Szene allein: `dev/hero-test.html?base=duerum&roll=1&fin=1` oder `?intro=0.9` (Spieß).

## Inhalte ändern

Alles Wiederkehrende kommt aus zwei Dateien und wird mit einem Befehl in die Seiten geschrieben:

- `assets/data/site.json` – Adresse, Telefon, **WhatsApp-Nummer**, **Öffnungszeiten**, Domain
- `assets/data/menu.json` – Speisekarte (Nummer, Name, Beschreibung, Preis, Familienpizza, Kennzeichnung, vegetarisch)

```
python3 tools/build.py
```

Das Skript ersetzt nur, was zwischen Markierungen wie `<!-- @menu -->…<!-- /@menu -->` steht (Kopf- und Fußzeile, Bestelldialog,
Speisekarte, Legende, Öffnungszeiten, strukturierte Daten) und schreibt `sitemap.xml` und `llms.txt`. Texte außerhalb bleiben unberührt.

Weitere Werkzeuge: `tools/build_fonts.py` (Schriften als WOFF, Lizenzen in `assets/fonts/`).

## Bestellung per WhatsApp (nach Vorbild Mekan)

Plus an jedem Gericht → Korb (bleibt beim Seitenwechsel erhalten, Session Storage) → Abholzeit und Vorname → Bestellzettel →
WhatsApp öffnet sich mit fertigem Text an die Nummer aus `site.json`. Gerichte stehen mit Nummer wie auf der Karte im Text
(„2 × Nr. 26 Drehspieß mit Käse“), Pizza mit Größe, Getränke mit Pfand (0,25 €).
Bestellen nur während der Öffnungszeiten, letzte Abholung 15 Minuten vor Ladenschluss, frühestens 20 Minuten ab jetzt.
Vorschläge im Dialog: Ayran, Cola, Wasser, Schorle, Pommes, Baklava, Sütlaç (`upsell` in `menu.json`).

## Offene Punkte vor dem Livegang

- **WhatsApp-Nummer:** Laut Flyer „WhatsApp Bestellungen unter 07583 941 33 66“. Bitte bestätigen, dass WhatsApp Business auf
  dieser Festnetznummer läuft und die Bestellung so gewünscht ist.
- **Speisekarte** stammt vom Flyer (Fotos vom 18.11.2026). **Abweichungen zur Tafel im Laden:** Falafel (Tafel 8 / 9 / 9 / 9,50 €
  statt Flyer 7 / 7,50 / 8 / 8,50 €) und Köfte Box (Tafel 7,50 € statt 8 €). Bitte klären, welche Preise gelten.
- **Schwer lesbar auf den Fotos:** Beschreibungen der Pizzen 77–99 und Pide 100–112 sowie Nr. 113 (Rigatoni Napoli, von der Tafel).
  Nr. 54 fehlt auf der Karte (Lücke übernommen).
- **Zusatzstoffe/Allergene:** Kürzel vom Flyer übernommen, wo lesbar. Wo nicht lesbar, steht „?“ mit Hinweis, im Laden zu fragen
  (`codes: null` in `menu.json`). Vom Inhaber prüfen lassen.
- **Impressum und Datenschutz:** im Quelltext nach `BESTÄTIGEN` suchen (Inhaber, E-Mail, ggf. USt-IdNr., WhatsApp, Bildrechte),
  klären, Markierung entfernen, danach die `noindex`-Zeile löschen.
- **Bilder:** Echte Fotos: Fassade, Gastraum, Köfte, zwei Pizzen, Beyti, Logo. Döner und Drehspieß (`konzept-*`) sind
  Konzeptbilder und werden durch echte Fotos ersetzt, sobald vorhanden. Bildrechte klären.
- **Unsere Geschichte:** Platzhalter auf „Über uns“. Nur mit Angaben vom Inhaber füllen.
- **Domain:** `https://noexcusesngu.github.io/anadolu/` steht in `site.json`, in den `<head>`-Bereichen und `robots.txt`.
  Beim Umzug ersetzen, `python3 tools/build.py` laufen lassen und in `404.html` `<base href="/anadolu/">` anpassen.

## Barrierefreiheit, Datenschutz, Leistung

- Semantisches HTML, Sprunglink, sichtbarer Fokus, Formular-Bedienfeld (Radio/Checkbox) für den Builder, Ansagen per `aria-live`.
- Kein Tracking, keine Cookies, keine externen Schriften, Skripte oder Karten. Kartenlinks sind normale Links.
- Bilder als AVIF und WebP in mehreren Breiten, Lazy Loading, Schriften reduziert und vorgeladen.

## Lokal ansehen

```
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen (Module brauchen einen Server, Doppelklick reicht nicht).
Hinweis: Unter `localhost:8000/` stimmt der Pfad in `404.html` nicht (der ist für `/anadolu/` auf GitHub Pages gesetzt).
