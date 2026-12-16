"""PBR-Texturen für den 3D Food Builder aus Fotos ableiten.

Quelle sind die Bilder in assets/img (echte Ladenfotos: Köfte, Beyti; Konzeptbilder: Döner, Spieß).
Ergebnis in assets/hero/tex/: je Material Albedo (sRGB), Normal (Tangentenraum, OpenGL) und ORM
(R = Umgebungsverdeckung, G = Rauheit, B = Metall) als JPEG. Die Normal- und Rauheitskarten werden aus der
Helligkeit geschätzt (Hochpass als Höhe) – das ist eine Näherung, kein Scan.

Aufruf: python3 tools/hero/textures.py
Sobald echte Nahaufnahmen aus dem Laden vorliegen (Fleisch, Brot, Yufka, Spieß), hier die Quellen tauschen.
"""
import os
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
from scipy import ndimage

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
IMG = os.path.join(ROOT, 'assets', 'img')
OUT = os.path.join(ROOT, 'assets', 'hero', 'tex')
os.makedirs(OUT, exist_ok=True)

# Quelle: (Datei, Originalbreite) – Koordinaten unten beziehen sich auf die Originalbilder
SRC = {
    'spiess': ('konzept-spiess-1600.webp', 1672),
    'doener': ('konzept-doener-1600.webp', 1672),
    'koefte': ('koefte-teller-1080.webp', 1081),
    'beyti': ('beyti-1080.webp', 1173),
}
_cache = {}


def crop(src, box, size):
    name, w0 = SRC[src]
    if name not in _cache:
        _cache[name] = Image.open(os.path.join(IMG, name)).convert('RGB')
    im = _cache[name]
    s = im.width / w0
    b = tuple(round(v * s) for v in box)
    c = im.crop(b).resize(size, Image.LANCZOS)
    return c.filter(ImageFilter.UnsharpMask(radius=1.6, percent=60, threshold=2))


def lum(a):
    return a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11


def normal_map(alb, strength=2.0, blur=1.2, wide=10):
    a = np.asarray(alb, dtype=np.float32) / 255
    l = lum(a)
    h = ndimage.gaussian_filter(l, blur) - ndimage.gaussian_filter(l, wide)
    dx = ndimage.sobel(h, axis=1, mode='mirror')
    dy = ndimage.sobel(h, axis=0, mode='mirror')
    n = np.dstack([-dx * strength, dy * strength, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8))


def orm_map(alb, rough_base=0.6, gloss=0.35, ao=0.5):
    a = np.asarray(alb, dtype=np.float32) / 255
    l = lum(a)
    mx, mn = a.max(2), a.min(2)
    sat = (mx - mn) / (mx + 1e-4)
    # helle, entsättigte Stellen sind im Foto Glanzlichter → glatter
    spec = np.clip((l - 0.55) * 2.2, 0, 1) * np.clip(1 - sat * 1.4, 0, 1)
    r = np.clip(rough_base - spec * gloss, 0.08, 1)
    occ = np.clip(1 - (ndimage.gaussian_filter(l, 6) < 0.18) * 0 - np.clip(0.3 - ndimage.gaussian_filter(l, 4), 0, 1) * ao * 2.5, 0.25, 1)
    out = np.dstack([occ, r, np.zeros_like(r)])
    return Image.fromarray((out * 255).astype(np.uint8))


def seamless(im, k=0.22):
    """Kachelbar machen: Ränder über eine verschobene Kopie weich überblenden (in beide Richtungen)."""
    a = np.asarray(im, dtype=np.float32)
    h, w = a.shape[:2]
    def ramp(n):
        x = np.linspace(0, 1, n)
        return np.clip(np.minimum(x, 1 - x) / k, 0, 1)
    wx = ramp(w)[None, :, None]
    b = np.roll(a, w // 2, axis=1)
    a = a * wx + b * (1 - wx)
    wy = ramp(h)[:, None, None]
    b = np.roll(a, h // 2, axis=0)
    a = a * wy + b * (1 - wy)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def save(name, alb, strength=2.0, rough=0.6, gloss=0.35, ao=0.5, q=84):
    alb.save(os.path.join(OUT, f'{name}-albedo.jpg'), quality=q, optimize=True, progressive=True)
    normal_map(alb, strength).save(os.path.join(OUT, f'{name}-normal.jpg'), quality=90, optimize=True)
    orm_map(alb, rough, gloss, ao).save(os.path.join(OUT, f'{name}-orm.jpg'), quality=86, optimize=True)
    print(name, alb.size)


def atlas(tiles, cell=512, cols=2):
    rows = (len(tiles) + cols - 1) // cols
    A = Image.new('RGB', (cell * cols, cell * rows))
    for i, t in enumerate(tiles):
        A.paste(t, ((i % cols) * cell, (i // cols) * cell))
    return A


def recolor(im, fn):
    a = np.asarray(im, dtype=np.float32) / 255
    return Image.fromarray((np.clip(fn(a), 0, 1) * 255).astype(np.uint8))


# ---------- Drehspieß-Fleisch: Scheiben (Atlas 2×2), gilt für Hackfleischdrehspieß ----------
meat_tiles = [
    crop('spiess', (1100, 240, 1240, 400), (512, 512)),   # frisch geschnittene Scheiben
    crop('spiess', (1185, 10, 1335, 160), (512, 512)),    # Spießoberfläche, Lagen
    crop('spiess', (965, 372, 1095, 462), (512, 512)),    # geschnittene Scheiben in der Wanne
    crop('spiess', (1330, 22, 1485, 177), (512, 512)),    # Spieß, dunkler
]
meat = atlas(meat_tiles)
save('fleisch', meat, strength=2.6, rough=0.56, gloss=0.38, ao=0.6)

# Puten-Hähnchen: gleiche Struktur, heller und goldener (Farbabgleich, kein eigenes Foto)
def golden(a):
    l = lum(a)[..., None]
    return a * np.array([0.55, 0.5, 0.42]) + l * np.array([0.62, 0.45, 0.2]) + 0.05
save('haehnchen', recolor(meat, golden), strength=2.2, rough=0.55, gloss=0.35, ao=0.5)

# Falafel: frittierte Kruste, aus der Köfte-Struktur, ins Grün-Braune verschoben
def falafel(a):
    l = lum(a)[..., None]
    return np.clip(l * 1.5, 0, 1) * np.array([0.72, 0.5, 0.24]) + np.array([0.06, 0.05, 0.02])
save('falafel', recolor(crop('koefte', (600, 600, 760, 760), (512, 512)), falafel), strength=3.4, rough=0.78, gloss=0.15, ao=0.6)

# ---------- Spieß (rundum, gespiegelt gekachelt) ----------
spit = seamless(crop('spiess', (1180, 8, 1490, 200), (1024, 512)))
save('spiess', spit, strength=2.6, rough=0.5, gloss=0.4, ao=0.5)
save('spiess-haehnchen', recolor(spit, golden), strength=2.4, rough=0.5, gloss=0.35, ao=0.5)

# ---------- Fladenbrot: Kruste (die Krume rechnet der Shader, dafür gibt es kein sauberes Foto) ----------
crust = seamless(crop('doener', (1085, 34, 1355, 76), (1024, 256)))
save('brot', crust, strength=2.4, rough=0.7, gloss=0.2, ao=0.4)

# ---------- Papier für den Dürüm (bedruckt) ----------
from PIL import ImageDraw, ImageFont
paper = np.ones((512, 1024, 3), np.float32) * np.array([0.93, 0.9, 0.84])
rng = np.random.default_rng(5)
paper *= (0.95 + 0.05 * ndimage.gaussian_filter(rng.random((512, 1024)), 2)[..., None])
pim = Image.fromarray((paper * 255).astype(np.uint8))
d = ImageDraw.Draw(pim)
try:
    font = ImageFont.truetype('/mnt/skills/examples/canvas-design/canvas-fonts/Gloock-Regular.ttf', 92)
    small = ImageFont.truetype('/mnt/skills/examples/canvas-design/canvas-fonts/GeistMono-Regular.ttf', 26)
except OSError:
    font = small = ImageFont.load_default()
for row, y in enumerate((40, 300)):
    off = 0 if row == 0 else 260
    for x in range(-off, 1024, 520):
        d.text((x + 40, y), 'ANADOLU', fill=(176, 98, 46), font=font)
        d.text((x + 52, y + 112), 'KEBAP · BAD SCHUSSENRIED', fill=(120, 70, 40), font=small)
pim = pim.filter(ImageFilter.GaussianBlur(0.6))
save('papier', pim, strength=0.8, rough=0.85, gloss=0.05, ao=0.1)

# ---------- Yufka (echtes Foto, Beyti) ----------
yuf = seamless(atlas([
    crop('beyti', (228, 280, 328, 380), (512, 512)),
    crop('beyti', (212, 872, 282, 926), (512, 512)),
], cols=2), 0.3)
save('yufka', yuf, strength=1.8, rough=0.78, gloss=0.15, ao=0.3)

# ---------- Grill-Heizstab (leuchtet) ----------
heat = crop('spiess', (1490, 0, 1590, 330), (256, 768))
heat.save(os.path.join(OUT, 'heizung-emissive.jpg'), quality=82, optimize=True)

# Halbe Auflösung für Handys (assets/hero/tex/s/)
import glob
os.makedirs(os.path.join(OUT, 's'), exist_ok=True)
for f in glob.glob(os.path.join(OUT, '*.jpg')):
    im = Image.open(f)
    im.resize((max(64, im.width // 2), max(64, im.height // 2)), Image.LANCZOS).save(os.path.join(OUT, 's', os.path.basename(f)), quality=82, optimize=True)
print('fertig →', OUT)
