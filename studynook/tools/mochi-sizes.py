"""Make the screen-sized Mochi frames from the painted 280x252 sources.

Usage (from studynook/):  python tools/mochi-sizes.py
Needs Pillow. For each app/ui/img/mochi/<sheet>-<frame>.png it writes
app/ui/img/mochi/px/<sheet>-<frame>@<scale>x.png at exactly the size
mochi.js draws that stage (SIZE below, in CSS px) times each display
scale, so the browser shows them 1:1 and never resamples them (sharp).
Keep SIZE in step with SIZE in app/ui/js/mochi.js.
"""
import os
from PIL import Image, ImageFilter

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'ui', 'img', 'mochi')
# Multiples of 4, so every scale below gives whole device pixels.
SIZE = {'egg': (60, 52), 'baby': (60, 52), 'kitten': (68, 60), 'study': (72, 64), 'scholar': (72, 64), 'legend': (72, 64)}
SCALES = ['1', '1.25', '1.5', '1.75', '2']   # above 2x the browser uses the 280x252 source

out = os.path.join(HERE, 'px')
os.makedirs(out, exist_ok=True)
for name in sorted(os.listdir(HERE)):
    if not name.endswith('.png'):
        continue
    sheet = name.split('-')[0]
    if sheet not in SIZE:
        continue
    src = Image.open(os.path.join(HERE, name)).convert('RGBA').convert('RGBa')  # premultiplied: no dark fringes
    w, h = SIZE[sheet]
    for s in SCALES:
        cw, ch = round(w * float(s)), round(h * float(s))
        k = min(cw / src.width, ch / src.height)   # keep the art's shape; pad the rest, bottom-centred
        fit = src.resize((round(src.width * k), round(src.height * k)), Image.LANCZOS, reducing_gap=3.0)
        fit = fit.filter(ImageFilter.UnsharpMask(radius=0.6, percent=45, threshold=1))
        img = Image.new('RGBa', (cw, ch), (0, 0, 0, 0))
        img.paste(fit, ((cw - fit.width) // 2, ch - fit.height))
        img.convert('RGBA').save(os.path.join(out, f'{name[:-4]}@{s}x.png'), optimize=True)
