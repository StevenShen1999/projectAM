#!/usr/bin/env python3
"""Draw the extension icons: an accordion (keyboard side, bellows, button side).

The icon deliberately contains no tick or cross, so it cannot be mistaken for
the availability badge that Chrome draws over it.

Standard library only. Run from the project root: python3 scripts/make-icons.py
"""
import struct
import zlib
from pathlib import Path

SS = 4  # supersampling factor per axis
# The Chrome Web Store asks for 96x96 artwork inside the 128x128 icon, with 16
# transparent pixels on each side. Toolbar sizes use the full canvas.
PADDING = {128: 16}

BODY = (190, 40, 60)  # crimson side panels
BODY_EDGE = (120, 20, 38)
KEY = (250, 247, 240)
KEY_GAP = (60, 45, 50)
FOLD_LIGHT = (245, 236, 217)
FOLD_DARK = (122, 92, 67)

# Geometry in a unit square.
PANEL_TOP, PANEL_BOTTOM = 0.12, 0.88
LEFT = (0.03, 0.31)
RIGHT = (0.69, 0.97)
PANEL_RADIUS = 0.07
BELLOWS = (0.31, 0.69)
BELLOWS_TOP, BELLOWS_BOTTOM = 0.20, 0.80
PLEATS = 4
PLEAT_DEPTH = 0.05
KEYS = (0.09, 0.22, 0.20, 0.80)  # x0, x1, y0, y1
KEY_COUNT = 5
KEY_GAP_WIDTH = 0.022
BUTTON_RADIUS = 0.034
BUTTONS = [(x, y) for x in (0.78, 0.88) for y in (0.29, 0.43, 0.57, 0.71)]


def in_rounded_rect(x, y, x0, x1, y0, y1, r):
    if not (x0 <= x <= x1 and y0 <= y <= y1):
        return False
    dx = max(x0 + r - x, 0, x - (x1 - r))
    dy = max(y0 + r - y, 0, y - (y1 - r))
    return dx * dx + dy * dy <= r * r


def colour_at(x, y):
    """Colour of the icon at a point, or None where it is transparent."""
    # Bellows: pleats with a zigzag outline, each lit on one side.
    if BELLOWS[0] <= x < BELLOWS[1]:
        phase = (x - BELLOWS[0]) / (BELLOWS[1] - BELLOWS[0]) * PLEATS % 1
        ridge = 1 - abs(phase - 0.5) * 2  # 0 in the valleys, 1 on the ridge
        inset = PLEAT_DEPTH * (1 - ridge)
        if BELLOWS_TOP + inset <= y <= BELLOWS_BOTTOM - inset:
            return FOLD_LIGHT if phase < 0.5 else FOLD_DARK
        return None

    for x0, x1 in (LEFT, RIGHT):
        if in_rounded_rect(x, y, x0, x1, PANEL_TOP, PANEL_BOTTOM, PANEL_RADIUS):
            break
    else:
        return None

    # Keyboard side: a strip of piano keys.
    kx0, kx1, ky0, ky1 = KEYS
    if kx0 <= x <= kx1 and ky0 <= y <= ky1:
        key_height = (ky1 - ky0) / KEY_COUNT
        offset = (y - ky0) % key_height
        on_gap = offset < KEY_GAP_WIDTH / 2 or offset > key_height - KEY_GAP_WIDTH / 2
        at_end = y - ky0 < KEY_GAP_WIDTH / 2 or ky1 - y < KEY_GAP_WIDTH / 2
        return KEY_GAP if on_gap and not at_end else KEY

    # Button side: two columns of bass buttons.
    for bx, by in BUTTONS:
        if (x - bx) ** 2 + (y - by) ** 2 <= BUTTON_RADIUS**2:
            return KEY

    # A darker rim where each panel meets the bellows.
    if abs(x - LEFT[1]) < 0.025 or abs(x - RIGHT[0]) < 0.025:
        return BODY_EDGE
    return BODY


def render(size):
    rows = []
    n = SS * SS
    pad = PADDING.get(size, 0)
    inner = size - 2 * pad
    for py in range(size):
        row = bytearray([0])  # filter type: none
        for px in range(size):
            total = [0, 0, 0]
            hits = 0
            for sy in range(SS):
                for sx in range(SS):
                    x = (px - pad + (sx + 0.5) / SS) / inner
                    y = (py - pad + (sy + 0.5) / SS) / inner
                    colour = colour_at(x, y) if 0 <= x <= 1 and 0 <= y <= 1 else None
                    if colour:
                        hits += 1
                        for c in range(3):
                            total[c] += colour[c]
            if hits == 0:
                row += bytes(4)
            else:
                row += bytes([round(total[c] / hits) for c in range(3)] + [round(hits / n * 255)])
        rows.append(bytes(row))
    return b"".join(rows)


def png(size):
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(render(size), 9))
        + chunk(b"IEND", b"")
    )


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "icons"
    out.mkdir(exist_ok=True)
    for size in (16, 32, 48, 128):
        (out / f"icon{size}.png").write_bytes(png(size))
        print(f"icons/icon{size}.png")
