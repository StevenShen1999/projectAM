#!/usr/bin/env python3
"""Draw the extension icons (a white tick on an indigo rounded square).

Standard library only. Run from the project root: python3 scripts/make-icons.py
"""
import math
import struct
import zlib
from pathlib import Path

BG = (79, 70, 229)
FG = (255, 255, 255)
SS = 4  # supersampling factor per axis
TICK = [(0.26, 0.54), (0.43, 0.71), (0.76, 0.33)]
TICK_WIDTH = 0.12
RADIUS = 0.22


def in_rounded_square(x, y):
    dx = max(RADIUS - x, 0, x - (1 - RADIUS))
    dy = max(RADIUS - y, 0, y - (1 - RADIUS))
    return dx * dx + dy * dy <= RADIUS * RADIUS


def dist_to_segment(px, py, a, b):
    ax, ay = a
    bx, by = b
    vx, vy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def in_tick(x, y):
    return any(
        dist_to_segment(x, y, TICK[i], TICK[i + 1]) <= TICK_WIDTH / 2 for i in range(len(TICK) - 1)
    )


def render(size):
    rows = []
    n = SS * SS
    for py in range(size):
        row = bytearray([0])  # filter type: none
        for px in range(size):
            bg = fg = 0
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) / size
                    y = (py + (sy + 0.5) / SS) / size
                    if in_rounded_square(x, y):
                        if in_tick(x, y):
                            fg += 1
                        else:
                            bg += 1
            alpha = (bg + fg) / n
            if alpha == 0:
                row += bytes(4)
                continue
            rgb = [round((BG[c] * bg + FG[c] * fg) / (bg + fg)) for c in range(3)]
            row += bytes(rgb + [round(alpha * 255)])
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
