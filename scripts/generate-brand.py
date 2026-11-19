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

# 5. The Windows installer's side panel, drawn four times larger and shrunk so edges are smooth.
from PIL import ImageFont

INSTALLER = os.path.join(ROOT, 'src-tauri', 'installer')
os.makedirs(INSTALLER, exist_ok=True)
SCALE = 4
W, H = 164, 314


def font(size, bold=False):
    names = ['segoeuisb.ttf', 'segoeuib.ttf', 'arialbd.ttf'] if bold else ['segoeui.ttf', 'arial.ttf']
    for name in names:
        path = 'C:/Windows/Fonts/' + name
        if os.path.exists(path):
            return ImageFont.truetype(path, size * SCALE)
    return ImageFont.load_default()


big = Image.new('RGB', (W * SCALE, H * SCALE), (12, 12, 11))
# A soft glow behind the mark, so the panel is not a flat slab.
glow = np.zeros((H * SCALE, W * SCALE), dtype=np.float32)
yy, xx = np.mgrid[0:H * SCALE, 0:W * SCALE]
glow = np.exp(-(((xx - W * SCALE / 2) / (W * SCALE * 0.55)) ** 2 + ((yy - 95 * SCALE) / (110 * SCALE)) ** 2))
base = np.array(big).astype(np.float32)
base += glow[..., None] * np.array([22, 20, 30], dtype=np.float32)
big = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))

# Waves along the bottom: thin curves that fade out as they rise, like the onboarding field.
overlay = Image.new('RGBA', big.size, (0, 0, 0, 0))
draw = ImageDraw.Draw(overlay)
for line in range(14):
    y0 = (206 + line * 8.5) * SCALE
    alpha = int(120 * (1 - line / 14) ** 1.4)
    points = []
    for x in range(0, W * SCALE + 1, 6):
        t = x / (W * SCALE)
        y = y0 + np.sin(t * 6.5 + line * 0.45) * (5 + line * 0.8) * SCALE
        points.append((x, y))
    draw.line(points, fill=(242, 241, 238, alpha // 2), width=max(1, SCALE // 2))
big = Image.alpha_composite(big.convert('RGBA'), overlay)

# The liquid metal mark, not a tile: it reads clearly at this size.
mark_px = 92 * SCALE
glyph_img = Image.fromarray(render(mark_px, t=1.7), 'RGBA')
big.alpha_composite(glyph_img, ((W * SCALE - mark_px) // 2, 40 * SCALE))

draw = ImageDraw.Draw(big)
title = 'Kensa'
tw = draw.textlength(title, font=font(24, bold=True))
draw.text(((W * SCALE - tw) / 2, 140 * SCALE), title, fill=(242, 241, 238), font=font(24, bold=True))
tag = 'Review code,'
tag2 = 'not notifications.'
for i, line in enumerate([tag, tag2]):
    width = draw.textlength(line, font=font(10))
    draw.text(((W * SCALE - width) / 2, (176 + i * 14) * SCALE), line, fill=(133, 131, 125), font=font(10))
# a short brand-coloured rule under the name
rule_w = 28 * SCALE
for i in range(rule_w):
    t = i / rule_w
    color = (int(177 + (255 - 177) * t), int(108 + (94 - 108) * t), int(234 + (105 - 234) * t))
    draw.line([((W * SCALE - rule_w) // 2 + i, 168 * SCALE), ((W * SCALE - rule_w) // 2 + i, 168 * SCALE + 2 * SCALE)], fill=color)
big.convert('RGB').resize((W, H), Image.LANCZOS).save(os.path.join(INSTALLER, 'sidebar.bmp'))
print('installer image written to', INSTALLER)
