#!/usr/bin/env python3
"""Generate Cube Quest's app icons.

An isometric cube in the app's own palette, drawn once here rather than kept as
a pile of binary PNGs nobody can edit. Run after changing the design:

    python3 scripts/make-icons.py

Two source drawings are produced. The plain one fills the tile, for browsers
and iOS. The maskable one keeps the cube inside the middle 80%, because Android
crops app icons to whatever shape the launcher fancies — circle, squircle,
teardrop — and anything near the edge gets sliced off.
"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

# the app's palette (src/styles.css and Cube3D's COLOR_HEX)
WHITE, YELLOW, GREEN, BLUE, RED, ORANGE = (
    "#f4f6f8", "#ffd02f", "#27c26b", "#2a7fff", "#f03e3e", "#ff8c2e",
)
BG, ACCENT, ACCENT2 = "#0a0a14", "#8b5cf6", "#22d3ee"

# A nearly-solved cube: each face mostly one colour with a couple of strays, so
# it reads as a puzzle mid-solve rather than a plain box, while still being
# legible at 48px.
TOP =   [WHITE, WHITE, BLUE,  WHITE, WHITE, WHITE, YELLOW, WHITE, WHITE]
LEFT =  [GREEN, GREEN, GREEN, ORANGE, GREEN, GREEN, GREEN, GREEN, YELLOW]
RIGHT = [RED,   RED,   WHITE, RED,   RED,   RED,   BLUE,  RED,   RED]


def face(origin, u, v, colours, inset=0.055):
    """A 3x3 grid of tiles spanning origin + s*u + t*v for s, t in [0, 1]."""
    ox, oy = origin
    ux, uy = u
    vx, vy = v
    out = []
    for j in range(3):
        for i in range(3):
            s0, s1 = i / 3 + inset / 3, (i + 1) / 3 - inset / 3
            t0, t1 = j / 3 + inset / 3, (j + 1) / 3 - inset / 3
            pts = [
                (ox + a * ux + b * vx, oy + a * uy + b * vy)
                for a, b in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))
            ]
            d = " ".join(f"{x:.2f},{y:.2f}" for x, y in pts)
            out.append(f'<polygon points="{d}" fill="{colours[j * 3 + i]}"/>')
    return "\n".join(out)


def cube(cx, cy, radius):
    """An isometric cube centred on (cx, cy); `radius` is its half-width."""
    rise = radius * 0.5774            # tan(30°): the isometric squash
    side = radius * 0.98              # height of the vertical faces
    top = (cx, cy - rise - side / 2)
    left = (cx - radius, cy - side / 2)
    right = (cx + radius, cy - side / 2)
    front = (cx, cy + rise - side / 2)
    sub = lambda a, b: (a[0] - b[0], a[1] - b[1])
    return "\n".join([
        # a soft glow under the cube so it sits on the dark tile rather than floating
        f'<ellipse cx="{cx}" cy="{cy + side * 0.72:.1f}" rx="{radius * 0.85:.1f}" '
        f'ry="{radius * 0.2:.1f}" fill="url(#glow)"/>',
        f'<g stroke="#0a0a12" stroke-width="{radius * 0.028:.2f}" stroke-linejoin="round">',
        face(left, sub(top, left), sub(front, left), TOP),
        face(left, sub(front, left), (0, side), LEFT),
        face(front, sub(right, front), (0, side), RIGHT),
        "</g>",
    ])


def svg(size, cube_radius_frac, corner_frac):
    r = size * cube_radius_frac
    corner = size * corner_frac
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}">
  <defs>
    <radialGradient id="bg" cx="30%" cy="12%" r="95%">
      <stop offset="0%" stop-color="#1b1436"/>
      <stop offset="55%" stop-color="{BG}"/>
      <stop offset="100%" stop-color="#06060c"/>
    </radialGradient>
    <radialGradient id="glow">
      <stop offset="0%" stop-color="{ACCENT}" stop-opacity="0.55"/>
      <stop offset="60%" stop-color="{ACCENT2}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="{ACCENT2}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="{size}" height="{size}" rx="{corner:.1f}" fill="url(#bg)"/>
  {cube(size / 2, size / 2, r)}
</svg>'''


def main():
    PUBLIC.mkdir(exist_ok=True)
    # full-bleed: browsers and iOS round the corners themselves
    plain = svg(512, 0.325, 0.0)
    # maskable: cube pulled in so a circular crop cannot clip it
    maskable = svg(512, 0.245, 0.0)

    (PUBLIC / "icon.svg").write_text(svg(512, 0.325, 0.16))
    sources = {"_plain.svg": plain, "_maskable.svg": maskable}
    for name, data in sources.items():
        (PUBLIC / name).write_text(data)

    targets = [
        ("_plain.svg", "pwa-192x192.png", 192),
        ("_plain.svg", "pwa-512x512.png", 512),
        ("_plain.svg", "apple-touch-icon.png", 180),
        ("_maskable.svg", "maskable-512x512.png", 512),
        ("_plain.svg", "favicon-96x96.png", 96),
    ]
    for src, out, px in targets:
        subprocess.run(
            ["rsvg-convert", "-w", str(px), "-h", str(px), "-o", str(PUBLIC / out), str(PUBLIC / src)],
            check=True,
        )
        print(f"  {out}  {px}x{px}")
    for name in sources:
        (PUBLIC / name).unlink()


if __name__ == "__main__":
    main()
