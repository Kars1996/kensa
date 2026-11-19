"""Draws the Kensa brand images into assets/brand/ from the same maths as the shader.

Run:  python scripts/generate-brand.py
Then: pnpm tauri icon assets/brand/icon-1024.png
"""

import os
import shutil

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'brand')
APP_ASSETS = os.path.join(ROOT, 'src', 'assets', 'brand')
TRAY = os.path.join(ROOT, 'src-tauri', 'icons')
os.makedirs(OUT, exist_ok=True)
os.makedirs(APP_ASSETS, exist_ok=True)


def seg(px, py, ax, ay, bx, by):
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    h = np.clip((pax * bax + pay * bay) / (bax * bax + bay * bay), 0.0, 1.0)
    return np.hypot(pax - bax * h, pay - bay * h)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1.0 - h)


def mark_sdf(px, py):
    d = seg(px, py, 3.0, 6.25, 8.0, 6.25)
    d = smin(d, seg(px, py, 5.5, 3.75, 5.5, 8.75), 0.55)
    d = smin(d, seg(px, py, 8.0, 12.25, 13.0, 12.25), 0.55)
    return d - 1.0


def field(x, y, t):
    a = np.sin(x * 3.5 + t * 0.6 + np.sin(y * 2.7 - t * 0.4) * 1.4)
    b = np.sin(y * 3.1 - t * 0.5 + np.sin(x * 2.3 + t * 0.7) * 1.2)
    c = np.sin((x + y) * 2.2 + t * 0.35)
    return 0.5 + 0.14 * (a + b + c)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def chrome(v):
    band = 0.5 + 0.5 * np.sin(v * 7.0)
    edge = smoothstep(0.30, 0.62, band)
    glint = smoothstep(0.78, 1.0, band) ** 3
    dark = np.array([0.09, 0.094, 0.10])
    mid = np.array([0.62, 0.64, 0.68])
    base = dark + (mid - dark) * edge[..., None]
    return base + (glint * 0.55)[..., None]


def render(size, t=1.7, ca=3.0):
    """The liquid metal glyph on a transparent square, as RGBA uint8."""
    n = size
    xs = (np.arange(n) + 0.5) / n
    ys = (np.arange(n) + 0.5) / n
    fx, fy = np.meshgrid(xs, 1.0 - ys)  # y up, like gl_FragCoord
    gx, gy = fx * 16.0, 16.0 - fy * 16.0
    sd = mark_sdf(gx, gy)
    px = 16.0 / n
    alpha = 1.0 - smoothstep(-px, px, sd)

    e = 0.02
    nx = mark_sdf(gx + e, gy) - mark_sdf(gx - e, gy)
    ny = mark_sdf(gx, gy + e) - mark_sdf(gx, gy - e)
    length = np.maximum(np.hypot(nx, ny), 1e-6)
    ox, oy = nx / length, ny / length
    inside = np.clip(-sd, 0.0, 1.0)
    bx, by, bz = ox * (1 - inside), -oy * (1 - inside), 0.35 + inside
    bl = np.sqrt(bx * bx + by * by + bz * bz)
    bx, by, bz = bx / bl, by / bl, bz / bl

    p_x = (fx - 0.5) * 2.0 * 1.1
    p_y = (fy - 0.5) * 2.0 * 1.1
    off_x, off_y = bx * 0.44, by * 0.44
    fr_x, fr_y = bx * ca * 0.012, by * ca * 0.012
    r = chrome(field(p_x + off_x + fr_x, p_y + off_y + fr_y, t))[..., 0]
    g = chrome(field(p_x + off_x, p_y + off_y, t))[..., 1]
    b = chrome(field(p_x + off_x - fr_x, p_y + off_y - fr_y, t))[..., 2]
    color = np.stack([r, g, b], axis=-1)

    lx, ly, lz = -0.45, 0.75, 0.9
    ll = np.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / ll, ly / ll, lz / ll
    diff = np.clip(bx * lx + by * ly + bz * lz, 0.0, 1.0)
    d = bx * lx + by * ly + bz * lz
    rz = 2.0 * d * bz - lz
    spec = np.clip(rz, 0.0, 1.0) ** 50 * 0.85
    rim = (1.0 - smoothstep(0.0, 0.25, inside)) * 0.18
    lit = color * (0.62 + 0.5 * diff)[..., None] + (spec + rim)[..., None]
    lit = np.clip(lit, 0.0, 1.0)
    rgba = np.dstack([lit, alpha]) * 255.0
    return rgba.astype(np.uint8)


def flat_glyph(size, rgb):
    """The plain glyph, for small sizes and the tray. Drawn with supersampling."""
    scale = 8
    big = size * scale
    image = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    unit = big / 16.0
    width = int(2 * unit)
    for (x1, y1, x2, y2) in [(3, 6.25, 8, 6.25), (5.5, 3.75, 5.5, 8.75), (8, 12.25, 13, 12.25)]:
        draw.line([(x1 * unit, y1 * unit), (x2 * unit, y2 * unit)], fill=rgb + (255,), width=width)
        for cx, cy in [(x1, y1), (x2, y2)]:
            r = unit
            draw.ellipse([cx * unit - r, cy * unit - r, cx * unit + r, cy * unit + r], fill=rgb + (255,))
    return image.resize((size, size), Image.LANCZOS)


# 1. The mark as a vector.
with open(os.path.join(OUT, 'mark.svg'), 'w', encoding='utf8') as f:
    f.write(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" '
        'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M3 6.25h5M5.5 3.75v5M8 12.25h5"/></svg>\n'
    )

# 2. A still frame of the glyph, for when WebGL fails or motion is reduced.
still = Image.fromarray(render(512), 'RGBA')
still.save(os.path.join(OUT, 'mark-still.png'))
shutil.copy(os.path.join(OUT, 'mark-still.png'), os.path.join(APP_ASSETS, 'mark-still.png'))

# 3. The app icon: the liquid metal glyph on a dark squircle.
SIZE = 1024
tile = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
gradient = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
top, bottom = np.array([0x1B, 0x1B, 0x1A]), np.array([0x0E, 0x0E, 0x0D])
for row in range(SIZE):
    mix = row / (SIZE - 1)
    gradient[row, :, :3] = (top + (bottom - top) * mix).astype(np.uint8)
    gradient[row, :, 3] = 255
tile = Image.fromarray(gradient, 'RGBA')
mask = Image.new('L', (SIZE * 4, SIZE * 4), 0)
radius = int(SIZE * 4 * 0.225)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, SIZE * 4 - 1, SIZE * 4 - 1], radius=radius, fill=255)
mask = mask.resize((SIZE, SIZE), Image.LANCZOS)
tile.putalpha(mask)
glyph_px = int(SIZE * 0.71)
glyph = Image.fromarray(render(glyph_px), 'RGBA')
tile.alpha_composite(glyph, ((SIZE - glyph_px) // 2, (SIZE - glyph_px) // 2))
tile.save(os.path.join(OUT, 'icon-1024.png'))

# 4. The tray: a black template for macOS, a white icon for Windows.
flat_glyph(16, (0, 0, 0)).save(os.path.join(OUT, 'tray-template.png'))
flat_glyph(32, (0, 0, 0)).save(os.path.join(OUT, 'tray-template@2x.png'))
white = flat_glyph(32, (255, 255, 255))
white.save(os.path.join(OUT, 'tray-win.ico'), sizes=[(16, 16), (24, 24), (32, 32)])
for name in ['tray-template.png', 'tray-template@2x.png', 'tray-win.ico']:
    shutil.copy(os.path.join(OUT, name), os.path.join(TRAY, name))
print('brand assets written to', OUT)

# 5. The Windows installer: a header strip and a side panel in the same look as the app.
from PIL import ImageFont

INSTALLER = os.path.join(ROOT, 'src-tauri', 'installer')
os.makedirs(INSTALLER, exist_ok=True)
BG = (12, 12, 11)


def font(size):
    for path in ['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf']:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def wave_dots(image, width, height, top, strength=0.5):
    """A soft field of dots and plus signs, like the onboarding background."""
    draw = ImageDraw.Draw(image)
    for y in range(top, height, 12):
        for x in range(4, width, 10):
            v = 0.5 + 0.5 * np.sin(0.09 * x + 0.5 * np.sin(0.07 * y) - 0.03 * y)
            if v > 0.78:
                shade = int(255 * 0.30 * strength)
                draw.text((x, y), '+', fill=(shade,) * 3, font=font(9))
            elif v > 0.45:
                shade = int(255 * 0.14 * strength)
                draw.text((x, y), '·', fill=(shade,) * 3, font=font(9))


icon = Image.open(os.path.join(OUT, 'icon-1024.png')).convert('RGBA')
# On the dark panel the tile's edge disappears, so it looks uneven. A faint ring gives it a clear square.
ring = ImageDraw.Draw(icon)
ring.rounded_rectangle([5, 5, 1018, 1018], radius=int(1024 * 0.225), outline=(255, 255, 255, 70), width=10)

side = Image.new('RGB', (164, 314), BG)
wave_dots(side, 164, 314, 90)
mark = icon.resize((64, 64), Image.LANCZOS)
side.paste(mark, (22, 28), mark)
d = ImageDraw.Draw(side)
d.text((22, 108), 'Kensa', fill=(242, 241, 238), font=font(22))
d.text((22, 138), 'Review code, not notifications.', fill=(133, 131, 125), font=font(9))
side.save(os.path.join(INSTALLER, 'sidebar.bmp'))

header = Image.new('RGB', (150, 57), BG)
wave_dots(header, 150, 57, 0, strength=0.4)
small = icon.resize((36, 36), Image.LANCZOS)
header.paste(small, (104, 10), small)
header.save(os.path.join(INSTALLER, 'header.bmp'))
print('installer images written to', INSTALLER)
