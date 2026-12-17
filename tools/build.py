"""Baut die wiederkehrenden Teile der Seiten aus den Daten in assets/data/.

Aufruf (im Repo-Ordner):  python3 tools/build.py

Die HTML-Dateien sind Quelle und Ergebnis zugleich. Generiert wird nur, was zwischen
Markierungen steht, z. B.  <!-- @header -->…<!-- /@header -->.  Alles außerhalb bleibt unberührt.
Daten:
  assets/data/site.json    Adresse, Telefon, WhatsApp, Öffnungszeiten, Domain
  assets/data/menu.json    Speisekarte (Nummern, Preise, Kennzeichnung)
  assets/img/images.json   Bildgrößen (von tools/build_images.py)
Erzeugt außerdem sitemap.xml und llms.txt.
"""
import json, os, re, datetime, html

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..'))
SITE = json.load(open(os.path.join(ROOT, 'assets/data/site.json'), encoding='utf-8'))
MENU = json.load(open(os.path.join(ROOT, 'assets/data/menu.json'), encoding='utf-8'))
IMGS = json.load(open(os.path.join(ROOT, 'assets/img/images.json'), encoding='utf-8'))
ICONS = open(os.path.join(ROOT, 'assets/img/icons.svg'), encoding='utf-8').read()

PAGES = {
    'index.html': ('', 'start'),
    'speisekarte/index.html': ('../', 'speisekarte'),
    'ueber-uns/index.html': ('../', 'ueber-uns'),
    'kontakt/index.html': ('../', 'kontakt'),
    'impressum/index.html': ('../', 'impressum'),
    'datenschutz/index.html': ('../', 'datenschutz'),
    '404.html': ('', '404'),  # nutzt <base href>, siehe Kopf der Datei
}
NAV = [
    ('', 'start', 'Start', 'konzept-doener', 'Das Feuer'),
    ('speisekarte/', 'speisekarte', 'Speisekarte', 'pizza-salami', '147 Speisen &amp; 8 Getränke'),
    ('ueber-uns/', 'ueber-uns', 'Über uns', 'gastraum', 'Der Laden'),
    ('kontakt/', 'kontakt', 'Kontakt', 'aussen-nacht', 'Wilhelm-Schussen-Straße 20'),
]
DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
E = lambda s: html.escape(str(s), quote=True)

# Symbole je Kategorie (assets/img/icons.svg)
CAT_ICON = {
    'vorspeisen': 'bread-slice', 'salate': 'leaf', 'nuggets': 'drumstick', 'burger': 'burger', 'drehspiess': 'spit',
    'duerum': 'wrap', 'lahmacun': 'flat', 'falafel': 'falafel', 'schnitzel': 'schnitzel', 'pizza': 'pizza', 'pide': 'pide',
    'pasta': 'pasta', 'koefte': 'koefte', 'menue': 'plate-cup', 'tuerkisch': 'flame', 'ueberbacken': 'oven',
    'calzone': 'calzone', 'rollo': 'wrap', 'dessert': 'dessert', 'getraenke': 'cup',
}


def euro(v):
    return 'Preis folgt' if v is None else f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.') + ' €'


def items():
    for c in MENU['categories']:
        for it in c['items']:
            yield c, it


def hhmm(t):
    h, m = t.split(':')
    return f'{int(h):02d}:{m}'


def icon(name, cls=''):
    return f'<svg class="icon{" " + cls if cls else ""}" aria-hidden="true" focusable="false"><use href="#i-{name}"/></svg>'


def sprite(root, page):
    body = re.sub(r'^.*?<svg[^>]*>', '', ICONS, flags=re.S).rsplit('</svg>', 1)[0]
    return f'<svg class="sprite" width="0" height="0" aria-hidden="true" focusable="false">{body}</svg>'


def pic(slug, alt='', sizes='100vw', cls='', eager=False, root=''):
    m = IMGS[slug]
    srcset = lambda ext: ', '.join(f'{root}assets/img/{slug}-{w}.{ext} {w}w' for w in m['sizes'])
    w0 = m['sizes'][min(1, len(m['sizes']) - 1)]
    load = 'fetchpriority="high" decoding="async"' if eager else 'loading="lazy" decoding="async"'
    return (f'<picture class="{E(cls)}" style="--ph:{m["color"]}">'
            f'<source type="image/avif" srcset="{srcset("avif")}" sizes="{E(sizes)}">'
            f'<source type="image/webp" srcset="{srcset("webp")}" sizes="{E(sizes)}">'
            f'<img src="{root}assets/img/{slug}-{w0}.webp" width="{m["w"]}" height="{m["h"]}" alt="{E(alt)}" {load}>'
            '</picture>')


def logo(root, cls='logo', eager=False):
    load = 'fetchpriority="high"' if eager else 'loading="lazy"'
    return (f'<img class="{cls}" src="{root}assets/img/logo-480.webp" srcset="{root}assets/img/logo-480.webp 480w, {root}assets/img/logo-960.webp 960w" '
            f'sizes="(min-width: 900px) 220px, 160px" width="480" height="157" alt="Anadolu Kebap" decoding="async" {load}>')


def holiday_notice(root, page=None):
    dates = SITE.get('closedDates', [])
    if not dates:
        return ''
    labels = [datetime.date.fromisoformat(d).strftime('%d.%m.%Y') for d in dates]
    return f'<p class="holiday" data-closure-end="{max(dates)}">Am {" und ".join(labels)} geschlossen.</p>'


def hours_list(root):
    by = {h['day']: h for h in SITE['hours']}
    rows = []
    for d in [1, 2, 3, 4, 5, 6, 0]:
        h = by.get(d)
        if h:
            rows.append(f'<li data-day="{d}" data-open="{h["open"]}" data-close="{h["close"]}"><span>{DAYS[d]}</span>'
                        f'<span><time>{hhmm(h["open"])}</time>–<time>{hhmm(h["close"])}</time></span></li>')
        else:
            rows.append(f'<li data-day="{d}"><span>{DAYS[d]}</span><span>Ruhetag</span></li>')
    dates = ' '.join(SITE.get('closedDates', []))
    return f'<ul class="hours" data-hours data-closed-dates="{dates}">' + ''.join(rows) + '</ul>' + holiday_notice(root)


def hours_summary():
    groups = {}
    for h in SITE['hours']:
        groups.setdefault((h['open'], h['close']), []).append(h['day'])
    uhr = lambda t: str(int(t.split(':')[0])) if t.endswith(':00') else t
    parts = []
    for (o, c), days in groups.items():
        dd = 'Täglich' if len(days) == 7 else ', '.join(DAYS[d] for d in sorted(days))
        parts.append(f'{dd} {uhr(o)}–{uhr(c)} Uhr')
    return ', '.join(parts)


def header(root, page):
    current = ' aria-current="page"'
    links = ''.join(
        f'<a href="{root}{href}"{current if key == page else ""}>{name}</a>'
        for href, key, name, _, _ in NAV[1:])
    tiles = ''.join(
        f'<li class="navi__tile" style="--k:{i}"><a href="{root}{href}"{current if key == page else ""}>'
        f'{pic(img, "", "(min-width: 900px) 25vw, 50vw", "navi__img", root=root)}'
        f'<span class="navi__name">{name}</span><span class="navi__sub">{sub}</span></a></li>'
        for i, (href, key, name, img, sub) in enumerate(NAV))
    return f'''<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<div class="veil" data-veil aria-hidden="true"></div>
<header class="top" data-top>
  <a class="top__logo" href="{root}" aria-label="Anadolu Kebap – zur Startseite">{logo(root, "top__mark", eager=page == "start")}</a>
  <p class="top__status" role="status"><span class="dot" aria-hidden="true"></span><span data-status>{E(hours_summary())}</span></p>
  <nav class="top__nav" aria-label="Hauptnavigation">{links}</nav>
  <button class="top__order" type="button" disabled data-order-open aria-label="Bestellung ansehen">{icon("bag")}<span class="top__count" data-order-count hidden>0</span></button>
  <button class="top__burger" type="button" aria-expanded="false" aria-controls="navi" data-navi-toggle>
    <span class="top__burger-label">Menü</span><span class="top__burger-icon" aria-hidden="true"><i></i><i></i></span>
  </button>
</header>
<div class="navi" id="navi" data-navi hidden>
  <nav class="navi__inner" aria-label="Seiten">
    <ul class="navi__tiles">{tiles}</ul>
    <div class="navi__foot">
      <a href="{root}impressum/">Impressum</a> <a href="{root}datenschutz/">Datenschutz</a>
      <a href="tel:{SITE["phoneIntl"]}">{icon("phone")} {SITE["phone"]}</a>
      <span>{icon("pin")} {SITE["street"]}, {SITE["zip"]} {SITE["city"]}</span>
      <button type="button" class="link" disabled data-order-open>{icon("bag")} Warenkorb</button>
    </div>
  </nav>
</div>'''


def footer(root, page):
    words = ['Döner', 'Dürüm', 'Lahmacun', 'Pide', 'Pizza', 'Köfte', 'Iskender', 'Calzone', 'Falafel', 'Baklava', 'Sütlaç']
    run = ''.join(f'<span>{w}</span>{icon("spark", "marquee__spark")}' for w in words)
    return f'''<footer class="foot">
  <div class="marquee" aria-hidden="true"><div class="marquee__track">{run}{run}</div></div>
  <div class="foot__grid">
    <section class="foot__col" aria-labelledby="f-ort">
      <h2 class="foot__h" id="f-ort">Adresse</h2>
      <address>{SITE["fullName"]}<br>{SITE["street"]}<br>{SITE["zip"]} {SITE["city"]}</address>
      <a class="foot__link" href="{SITE["googleMaps"]}" rel="noopener" target="_blank">Route planen {icon("arrow-ur")}</a>
    </section>
    <section class="foot__col" aria-labelledby="f-zeit">
      <h2 class="foot__h" id="f-zeit">Öffnungszeiten</h2>
      {hours_list(root)}
    </section>
    <section class="foot__col" aria-labelledby="f-kontakt">
      <h2 class="foot__h" id="f-kontakt">Bestellen</h2>
      <p><a class="foot__big" href="tel:{SITE["phoneIntl"]}">{SITE["phone"]}</a></p>
      <p><button type="button" class="foot__link" disabled data-order-open>{icon("bag")} Warenkorb</button></p>
    </section>
    <nav class="foot__col" aria-label="Fußzeile">
      <h2 class="foot__h">Seiten</h2>
      <ul class="foot__nav">
        <li><a href="{root}speisekarte/">Speisekarte</a></li>
        <li><a href="{root}ueber-uns/">Über uns</a></li>
        <li><a href="{root}kontakt/">Kontakt</a></li>
        <li><a href="{root}impressum/">Impressum</a></li>
        <li><a href="{root}datenschutz/">Datenschutz</a></li>
      </ul>
    </nav>
  </div>
  <a class="foot__mark" href="{root}" aria-label="Anadolu Kebap – zur Startseite">{logo(root, "foot__logo")}</a>
  <p class="foot__legal"><span>© {datetime.date.today().year} {SITE["fullName"]}</span><span>Ohne Cookies, ohne Tracking.</span>
    <a class="credit" href="https://braeuer.digital/" target="_blank" rel="noopener"><span class="credit__by">Webauftritt by</span> <span class="credit__name">Bräuer<i>.</i>Digital</span>{icon("arrow-ur")}</a></p>
</footer>'''


def order_dialog(root, page):
    return f'''<dialog class="order" id="bestellung" aria-labelledby="order-h" data-order data-whatsapp="{SITE["whatsapp"]}" data-phone="{SITE["phone"]}" data-root="{root}">
  <div class="order__sheet">
    <header class="order__head">
      <h2 class="order__title" id="order-h">Deine Bestellung</h2>
      <button class="order__close" type="button" data-order-close aria-label="Bestellung schließen">{icon("close")}</button>
      <ol class="order__steps">
        <li data-dot="1"><span>Auswählen</span></li>
        <li data-dot="2"><span>Details</span></li>
        <li data-dot="3"><span>Prüfen</span></li>
      </ol>
    </header>
    <div class="order__body">
      <div class="order__closed" data-closed hidden>
        {icon("clock", "order__closed-icon")}
        <p><b>Wir haben gerade geschlossen.</b></p>
      </div>
      <section class="order__panel" data-panel="1" aria-label="Auswählen">
        <fieldset class="service-choice"><legend class="visually-hidden">Wie möchtest du dein Essen bekommen?</legend>
          <label><input type="radio" name="service" value="pickup" checked>Abholung</label>
          <label><input type="radio" name="service" value="delivery">Lieferung</label>
        </fieldset>
        <p class="service-info" data-service-info>Zum Abholen in der Wilhelm-Schussen-Straße 20. Bitte telefonisch bestätigen lassen.</p>
        <ul class="lines" data-lines></ul>
        <div class="order__empty" data-empty hidden>
          {icon("bag", "order__empty-icon")}
          <p>Noch nichts drin. Tippe in der Speisekarte auf <b>+</b> bei deinem Gericht.</p>
          <a class="btn btn--fire" href="{root}speisekarte/">Zur Speisekarte</a>
        </div>
      </section>
      <section class="order__panel" data-panel="2" aria-label="Details zur Anfrage" hidden>
        <form class="order__form" novalidate>
          <div class="field" data-delivery hidden>
            <label for="o-place">Lieferort oder PLZ</label>
            <input id="o-place" maxlength="60" autocomplete="address-level2" placeholder="z. B. Bad Schussenried" data-place>
            <p class="field__hint">Bitte kläre Liefergebiet, Mindestbestellwert, Kosten, genaue Adresse und Zeit am Telefon.</p>
          </div>
          <div class="field">
            <label for="o-time">Gewünschte Abholzeit</label>
            <select id="o-time" data-time></select>
            <p class="field__hint" data-time-hint hidden></p>
          </div>
          <div class="field">
            <label for="o-name">Vorname</label>
            <input id="o-name" type="text" autocomplete="given-name" maxlength="40" required aria-describedby="o-name-hint o-name-err" data-name>
            <p class="field__hint" id="o-name-hint">Für deinen persönlichen Bestellzettel.</p>
            <p class="field__error" id="o-name-err" data-name-error hidden>Bitte gib deinen Vornamen an.</p>
          </div>
          <div class="field">
            <label for="o-note">Anmerkung <span>(optional)</span></label>
            <textarea id="o-note" rows="3" maxlength="300" placeholder="z. B. Soße extra, Pommes statt Reis" data-note></textarea>
          </div>
          <button type="submit" hidden>Bestellzettel ansehen</button>
        </form>
      </section>
      <section class="order__panel" data-panel="3" aria-label="Bestellzettel" hidden>
        <p data-service-note></p><div class="ticket" data-ticket></div>
        <p class="order__note">Dein Zettel bleibt bei dir. Ruf uns an und gib deine Auswahl durch. Erst nach Rücksprache können wir deine Anfrage bestätigen.</p>
        <button class="order__reset" type="button" data-reset>Bestellzettel leeren</button>
      </section>
    </div>
    <footer class="order__foot">
      <p class="order__total"><span>Summe</span><b data-order-sum>0,00&nbsp;€</b></p>
      <p class="order__open" data-open-note hidden></p>
      <div class="order__nav">
        <button class="btn btn--ghost" type="button" data-back hidden>Zurück</button>
        <button class="btn btn--ghost" type="button" data-edit hidden>Ändern</button>
        <button class="btn btn--fire" type="button" data-next>Weiter zu den Details</button>
        <a class="btn btn--fire" data-send hidden>{icon("phone")} Anrufen</a>
      </div>
      <button class="order__copy" type="button" data-copy hidden>Text kopieren</button>
    </footer>
  </div>
</dialog>
<p class="visually-hidden" aria-live="polite" data-order-live></p>
<button class="cartpill" type="button" disabled data-order-open hidden>
  {icon("bag")}<span><b data-order-count>0</b> im Korb</span><b data-order-sum>0,00&nbsp;€</b><span class="cartpill__go">Bestellen {icon("arrow")}</span>
</button>'''


def codes_html(code):
    if not code:
        return '<span class="dish__codes is-unknown" title="Kennzeichnung bitte im Laden erfragen">?</span>'
    legend = {**MENU['legend']['additives'], **MENU['legend']['allergens']}
    title = ', '.join(legend.get(c.strip(), c.strip()) for c in code.split(','))
    return f'<span class="dish__codes" title="{E(title)}"><span class="visually-hidden">Kennzeichnung: </span>{E(code.replace(",", ", "))}</span>'


def plus(no, label, extra=''):
    return (f'<button class="dish__add{extra}" type="button" disabled data-add="{no}" aria-label="{E(label)} in die Bestellung">'
            f'{icon("plus")}<span class="dish__count" aria-hidden="true"></span></button>')


def menu_sections(root, page):
    out = []
    for c in MENU['categories']:
        n = len(c['items'])
        img = ''
        if c.get('img'):
            img = f'<figure class="cat__img" data-reveal>{pic(c["img"], "", "(min-width: 1000px) 30vw, 90vw", "", root=root)}</figure>'
        lis = []
        for it in c['items']:
            no = it['no']
            num = '' if no.startswith('g') else f'<span class="dish__no">{E(no)}</span>'
            name = it['name']
            attrs = f'data-no="{E(no)}"'
            if it.get('veg'):
                attrs += ' data-veg'
            search = f"{name} {it.get('desc', '')} {c['name']}".lower()
            tag = f'<span class="dish__tag" title="Vegetarisch laut Bezeichnung">{icon("sprout")}<span class="visually-hidden">vegetarisch</span></span>' if it.get('veg') else ''
            desc = f'<p class="dish__desc">{E(it["desc"])}</p>' if it.get('desc') else ''
            codes = '' if no.startswith('g') else codes_html(it.get('codes'))
            label = f'Nr. {no} {name}' if not no.startswith('g') else f'{name} {it.get("desc", "")}'
            if it.get('family') is not None:
                price = (f'<div class="dish__sizes">'
                         f'<div class="size"><span class="size__l">30 cm</span><b>{euro(it["price"])}</b>{plus(no, label + " (30 cm)")}</div>'
                         f'<div class="size"><span class="size__l">40 cm</span><b>{euro(it["family"])}</b>{plus(no + "-40", label + " (Familienpizza 40 cm)")}</div>'
                         '</div>')
            else:
                pf = f'<small class="dish__pfand">zzgl. {euro(it["pfand"])} Pfand</small>' if it.get('pfand') else ('<small class="dish__pfand">pfandfrei</small>' if 'pfand' in it else '')
                price = f'<p class="dish__price">{euro(it["price"])}{pf}</p>{plus(no, label)}'
            lis.append(f'<li class="dish{" dish--sizes" if it.get("family") is not None else ""}" id="nr-{E(no)}" {attrs} data-search="{E(search)}">'
                       f'{num}<div class="dish__text"><h3 class="dish__name">{E(name)}{tag}</h3>{desc}{codes}</div>{price}</li>')
        note = f'<p class="cat__note">{E(c["note"])}</p>' if c.get('note') else ''
        out.append(f'''<section class="cat" id="{c["id"]}" data-cat="{c["id"]}" aria-labelledby="cat-{c["id"]}">
  <header class="cat__head">
    {icon(CAT_ICON.get(c["id"], "flame"), "cat__icon")}
    <h2 class="cat__title" id="cat-{c["id"]}" tabindex="-1">{E(c["title"])}</h2>
    <p class="cat__range">{n} {"Gericht" if n == 1 else ("Getränke" if c["id"] == "getraenke" else "Gerichte")}</p>
    {note}
    {img}
  </header>
  <ol class="dishes">{"".join(lis)}</ol>
</section>''')
    return '\n'.join(out)


def menu_chips(root, page):
    return ''.join(
        f'<a class="chip" href="#{c["id"]}" data-chip="{c["id"]}">{icon(CAT_ICON.get(c["id"], "flame"), "chip__icon")}{E(c["name"])}<span class="chip__n" data-chip-n>{len(c["items"])}</span></a>'
        for c in MENU['categories'])


def legend(root, page):
    a = MENU['legend']['additives']
    b = MENU['legend']['allergens']
    dl = lambda d: ''.join(f'<div><dt>{E(k)}</dt><dd>{E(v)}</dd></div>' for k, v in d.items())
    notes = ''.join(f'<li>{E(n)}</li>' for n in MENU['notes'])
    return f'''<div class="legend__cols">
  <section><h3>Zusatzstoffe</h3><dl class="legend__list">{dl(a)}</dl></section>
  <section><h3>Allergene</h3><dl class="legend__list">{dl(b)}</dl></section>
</div>
<ul class="legend__notes">{notes}<li>Zusatzstoffe und Allergenliste bekommen Sie auch von unserem Personal. Bei Gerichten mit „?“ war die Kennzeichnung auf der Karte nicht lesbar, bitte im Laden nachfragen.</li></ul>'''


def count(root, page):
    return str(sum(1 for c, _ in items() if c['id'] != 'getraenke'))


def hours_text(root, page):
    return E(hours_summary())


def hours_table(root, page):
    by = {h['day']: h for h in SITE['hours']}
    rows = ''.join(
        f'<tr data-day="{d}"><th scope="row">{DAYS[d]}</th><td>' +
        (f'{hhmm(by[d]["open"])} – {hhmm(by[d]["close"])} Uhr' if d in by else 'Ruhetag') +
        '</td></tr>' for d in [1, 2, 3, 4, 5, 6, 0])
    return f'<table class="hours-table"><caption class="visually-hidden">Öffnungszeiten</caption><tbody>{rows}</tbody></table>' + holiday_notice(root)


def phone(root, page):
    return f'<a href="tel:{SITE["phoneIntl"]}">{SITE["phone"]}</a>'


def address(root, page):
    return f'{SITE["street"]}, {SITE["zip"]} {SITE["city"]}'


def maps(root, page):
    return (f'<a class="btn btn--ghost" href="{SITE["googleMaps"]}" target="_blank" rel="noopener">{icon("route")} Google Maps</a>'
            f'<a class="btn btn--ghost" href="{SITE["appleMaps"]}" target="_blank" rel="noopener">{icon("route")} Apple Karten</a>'
            f'<a class="btn btn--ghost" href="{SITE["osm"]}" target="_blank" rel="noopener">{icon("route")} OpenStreetMap</a>')


# ---------- strukturierte Daten ----------

def restaurant_ld():
    return {
        '@type': 'Restaurant',
        '@id': SITE['url'] + '#restaurant',
        'name': SITE['fullName'],
        'alternateName': SITE['alternateName'],
        'url': SITE['url'],
        'telephone': SITE['phoneIntl'],
        'image': SITE['url'] + 'assets/img/og.jpg',
        'logo': SITE['url'] + 'assets/img/icon-512.png',
        'servesCuisine': ['Türkisch', 'Döner', 'Pizza', 'Pide', 'Lahmacun'],
        'priceRange': '€',
        'hasMenu': SITE['url'] + 'speisekarte/',
        'acceptsReservations': False,
        'address': {'@type': 'PostalAddress', 'streetAddress': SITE['street'], 'postalCode': SITE['zip'],
                    'addressLocality': SITE['city'], 'addressRegion': SITE['region'], 'addressCountry': SITE['country']},
        'specialOpeningHoursSpecification': [
            {'@type':'OpeningHoursSpecification', 'validFrom':d, 'validThrough':d,
             'opens':'00:00', 'closes':'00:00'} for d in SITE.get('closedDates', [])],
        'openingHoursSpecification': [
            {'@type': 'OpeningHoursSpecification', 'dayOfWeek': DAYS_EN[h['day']], 'opens': h['open'], 'closes': h['close']}
            for h in SITE['hours']],
    }


def menu_ld():
    secs = []
    for c in MENU['categories']:
        its = []
        for it in c['items']:
            if it['price'] is None:
                continue
            its.append({'@type': 'MenuItem', 'name': (f'Nr. {it["no"]} ' if not it['no'].startswith('g') else '') + it['name'],
                        'description': it.get('desc', ''),
                        'offers': {'@type': 'Offer', 'price': f'{it["price"]:.2f}', 'priceCurrency': 'EUR'}})
        secs.append({'@type': 'MenuSection', 'name': c['title'], 'hasMenuItem': its})
    return {'@type': 'Menu', '@id': SITE['url'] + 'speisekarte/#menu', 'name': 'Speisekarte', 'inLanguage': 'de', 'hasMenuSection': secs}


def ld(root, page):
    graph = [restaurant_ld()]
    if page == 'speisekarte':
        graph.append(menu_ld())
    data = {'@context': 'https://schema.org', '@graph': graph}
    return '<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '</script>'


BLOCKS = {
    'sprite': sprite, 'header': header, 'footer': footer, 'order': order_dialog,
    'menu': menu_sections, 'chips': menu_chips, 'legend': legend, 'count': count,
    'holiday': holiday_notice, 'hours-text': hours_text, 'hours-table': hours_table, 'phone': phone, 'address': address, 'maps': maps, 'ld': ld,
}


def fill(path, root, page):
    full = os.path.join(ROOT, path)
    src = open(full, encoding='utf-8').read()
    def rep(m):
        name = m.group(1)
        fn = BLOCKS.get(name)
        if not fn:
            return m.group(0)
        return f'<!-- @{name} -->{fn(root, page)}<!-- /@{name} -->'
    out = re.sub(r'<!-- @([\w-]+) -->.*?<!-- /@\1 -->', rep, src, flags=re.S)
    if out != src:
        open(full, 'w', encoding='utf-8').write(out)
        print('aktualisiert', path)


def sitemap():
    today = datetime.date.today().isoformat()
    urls = ['', 'speisekarte/', 'ueber-uns/', 'kontakt/']
    body = ''.join(f'<url><loc>{SITE["url"]}{u}</loc><lastmod>{today}</lastmod></url>' for u in urls)
    open(os.path.join(ROOT, 'sitemap.xml'), 'w').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>\n')


def llms():
    lines = [f'# {SITE["fullName"]}', '', f'> Türkische Spezialitäten, Döner, Pizza und Pide in {SITE["city"]}.', '',
             f'- Adresse: {SITE["street"]}, {SITE["zip"]} {SITE["city"]}', f'- Telefon: {SITE["phone"]}',
             f'- Öffnungszeiten: {hours_summary()}', *[f'- Geschlossen: {d}' for d in SITE.get('closedDates', [])], f'- Speisekarte: {SITE["url"]}speisekarte/', '', '## Speisekarte (Auszug)', '']
    for c in MENU['categories']:
        lines.append(f'### {c["title"]}')
        for it in c['items']:
            pre = '' if it['no'].startswith('g') else f'Nr. {it["no"]} '
            fam = f' / 40 cm {euro(it["family"])}' if it.get('family') is not None else ''
            deposit = (f' zzgl. {euro(it["pfand"])} Pfand' if it.get('pfand') else ' pfandfrei') if 'pfand' in it else ''
            lines.append(f'- {pre}{it["name"]} {it.get("desc", "")}: {euro(it["price"])}{fam}{deposit}'.replace('  ', ' '))
        lines.append('')
    open(os.path.join(ROOT, 'llms.txt'), 'w', encoding='utf-8').write('\n'.join(lines))


if __name__ == '__main__':
    for path, (root, page) in PAGES.items():
        if os.path.exists(os.path.join(ROOT, path)):
            fill(path, root, page)
    sitemap()
    llms()
    print('fertig')
