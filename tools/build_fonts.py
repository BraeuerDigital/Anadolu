"""Schriften auf die benötigten Zeichen reduzieren und als WOFF ablegen (assets/fonts/).
Quellen: Gloock, Instrument Sans, Instrument Serif, Geist Mono – alle SIL Open Font License 1.1 (Lizenzen in assets/fonts/).
Aufruf: python3 tools/build_fonts.py <ordner-mit-ttf>
"""
import os, sys, shutil
from fontTools import subset
from fontTools.ttLib import TTFont

SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/skills/examples/canvas-design/canvas-fonts/'
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'fonts')
os.makedirs(OUT, exist_ok=True)
FONTS = [
    ('Gloock-Regular.ttf', 'gloock-400'),
    ('InstrumentSans-Regular.ttf', 'instrument-sans-400'),
    ('InstrumentSans-Bold.ttf', 'instrument-sans-700'),
    ('InstrumentSerif-Italic.ttf', 'instrument-serif-italic'),
    ('GeistMono-Regular.ttf', 'geist-mono-400'),
]
UNI = ('U+0020-007E,U+00A0-00FF,U+011E-011F,U+0130-0131,U+015E-015F,U+0152-0153,U+2013-2014,U+2018-201E,'
       'U+2022,U+2026,U+20AC,U+2190-2199,U+2212,U+00D7,U+00B7,U+00B0')
for src, name in FONTS:
    f = TTFont(os.path.join(SRC, src))
    o = subset.Options(); o.flavor = 'woff'; o.name_IDs = ['*']; o.notdef_outline = True
    o.layout_features = ['kern', 'liga', 'calt', 'tnum', 'lnum', 'case']
    s = subset.Subsetter(o); s.populate(unicodes=subset.parse_unicodes(UNI)); s.subset(f)
    p = os.path.join(OUT, name + '.woff'); f.flavor = 'woff'; f.save(p)
    print(name, os.path.getsize(p) // 1024, 'KB')
for lic in ('Gloock-OFL.txt', 'InstrumentSans-OFL.txt', 'GeistMono-OFL.txt'):
    shutil.copy(os.path.join(SRC, lic), OUT)
