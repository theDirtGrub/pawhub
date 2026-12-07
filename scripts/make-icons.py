#!/usr/bin/env python3
"""Draw launcher icons from the home screen block art.

Reads the pictures from src/components/splashArt.tsx and writes, per picture,
into assets/icons/:
  <name>-foreground.png   Android adaptive icon foreground (transparent, art in the safe zone)
  <name>-monochrome.png   Android themed icon (white art, transparent)
  <name>.png              full icon (art on black), used for iOS / the default icon
and the same again as <name>-grey-*.png in the grey skin's colour (the icon
follows the skin, see src/lib/appIcon.ts). The monochrome icon has no colour,
so both skins share it.

Each glyph is a cell 0.6 wide by 1.0 tall (monospace, lineHeight = font size):
  █ full, ▀ top half, ▄ bottom half, ▌ left half, ▐ right half, ─ thin middle line.

Run from pawhub/:  python3 scripts/make-icons.py
Plain Python only (no imaging library needed).
"""
import os
import re
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src', 'components', 'splashArt.tsx')
THEME = os.path.join(ROOT, 'src', 'theme.ts')
OUT = os.path.join(ROOT, 'assets', 'icons')

SIZE = 1024
# Adaptive icons show the centre 66/108 of the image, and launchers may mask
# it to a circle; keep the art's diagonal inside that circle with margin.
SAFE_DIAMETER = SIZE * 66 / 108 * 0.92
FULL_DIAMETER = SIZE * 0.86


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def read_art():
    text = open(SRC, encoding='utf-8').read()
    body = text[text.index('const RAW = {'):text.index('};', text.index('const RAW = {'))]
    art = {}
    for m in re.finditer(r"'?([\w-]+)'?:\s*\[(.*?)\]", body, re.S):
        art[m.group(1)] = re.findall(r"'([^']*)'", m.group(2))
    return art


def read_colors():
    """Primary colour per skin (file-name suffix -> rgb), and the background."""
    text = open(THEME, encoding='utf-8').read()
    green = text[text.index('const terminal'):]
    grey = text[text.index("name: 'grey'"):]
    pick = lambda block, key: hex_rgb(re.search(key + r":\s*'(#[0-9A-Fa-f]{6})'", block).group(1))
    return {'': pick(green, 'primary'), '-grey': pick(grey, 'primary')}, pick(green, 'bg')


def rects(lines, diameter):
    """Filled rectangles (x0, y0, x1, y1) in pixels, centred on the canvas."""
    cols, rows = max(len(l) for l in lines), len(lines)
    aspect = 0.6
    # cell height h: art is cols*0.6h wide, rows*h tall; fit its diagonal.
    h = diameter / ((cols * aspect) ** 2 + rows ** 2) ** 0.5
    h = int(h) - int(h) % 2  # even, so half blocks land on whole pixels
    w = round(h * aspect)
    if w % 2:
        w -= 1
    ox = (SIZE - cols * w) // 2
    oy = (SIZE - rows * h) // 2
    line = max(2, round(h * 0.09))
    out = []
    for r, row in enumerate(lines):
        for c, ch in enumerate(row):
            x, y = ox + c * w, oy + r * h
            box = {
                '█': (x, y, x + w, y + h),
                '▀': (x, y, x + w, y + h // 2),
                '▄': (x, y + h // 2, x + w, y + h),
                '▌': (x, y, x + w // 2, y + h),
                '▐': (x + w // 2, y, x + w, y + h),
                '─': (x, y + (h - line) // 2, x + w, y + (h + line) // 2),
            }.get(ch)
            if box:
                out.append(box)
    return out


def write_png(path, rgba_rows):
    raw = b''.join(b'\x00' + bytes(row) for row in rgba_rows)

    def chunk(kind, data):
        c = struct.pack('>I', len(data)) + kind + data
        return c + struct.pack('>I', zlib.crc32(kind + data) & 0xFFFFFFFF)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', SIZE, SIZE, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


def render(path, boxes, fg, bg=None):
    bg_px = bytes((*bg, 255)) if bg else bytes(4)
    fg_px = bytes((*fg, 255))
    rows = [bytearray(bg_px * SIZE) for _ in range(SIZE)]
    for x0, y0, x1, y1 in boxes:
        for y in range(y0, y1):
            rows[y][x0 * 4:x1 * 4] = fg_px * (x1 - x0)
    write_png(path, rows)


def main():
    os.makedirs(OUT, exist_ok=True)
    colors, bg = read_colors()
    for name, lines in read_art().items():
        safe = rects(lines, SAFE_DIAMETER)
        full = rects(lines, FULL_DIAMETER)
        render(os.path.join(OUT, f'{name}-monochrome.png'), safe, (255, 255, 255))
        for suffix, primary in colors.items():
            render(os.path.join(OUT, f'{name}{suffix}-foreground.png'), safe, primary)
            render(os.path.join(OUT, f'{name}{suffix}.png'), full, primary, bg)
        print('wrote', name)


if __name__ == '__main__':
    main()
