#!/usr/bin/env python3
"""Draws korochat's icon: a speech bubble with a telephone, as a death metal band would.   packaging/icon.py > packaging/korochat.svg"""
from math import cos, sin, pi, radians
CX, CY, R = 256, 238, 148
P = lambda a, r: (CX + r * cos(a), CY + r * sin(a))
f = lambda *p: " ".join(f"{x:.1f} {y:.1f}" for x, y in p)

def thorn(a, long, wide, bend):
    """A curved blade growing from the ring at angle a."""
    b1, b2 = P(a - wide, R - 8), P(a + wide, R - 8)
    tip = P(a + bend, R + long)
    return f"M{f(b1)}Q{f(P(a - wide * .2 + bend * .25, R + long * .5))} {f(tip)}Q{f(P(a + wide * .9 + bend * .4, R + long * .35))} {f(b2)}Z"

out = []
# Mirrored left and right, as band logos are. Angles from straight up, clockwise.
for deg, long, wide, bend in [(0, 84, .10, 0), (16, 44, .07, .10), (31, 78, .09, .16), (48, 40, .07, .12), (64, 92, .10, .20), (82, 46, .07, .14), (99, 84, .09, .22), (117, 42, .07, .16)]:
    for side in ([1] if deg == 0 else [1, -1]):
        a = -pi / 2 + side * radians(deg)
        d = thorn(a, long, wide, side * bend); out.append(d)
        if long > 70 and deg:  # a barb on the long ones
            base = P(a + side * bend * .42, R + long * .45); t = P(a + side * (bend * .42 - .20), R + long * .72); e = P(a + side * bend * .60, R + long * .62)
            out.append(f"M{f(base)}Q{f(P(a + side * bend * .2, R + long * .56))} {f(t)}L{f(e)}Z")
# The bubble's tail, a hooked blade to the lower left.
a = radians(128)
out.append(f"M{f(P(a - .22, R - 10))}Q{f((172, 402))} {f((92, 446))}Q{f((112, 396))} {f(P(a + .30, R - 10))}Z")
# What drips from below.
def drip(x, y, w, l):
    return f"M{x-w:.1f} {y}C{x-w*.5:.1f} {y+l*.3:.1f} {x-w*.35:.1f} {y+l*.6:.1f} {x-w*.42:.1f} {y+l*.86:.1f}A{w*.45:.1f} {w*.55:.1f} 0 1 0 {x+w*.42:.1f} {y+l*.86:.1f}C{x+w*.35:.1f} {y+l*.6:.1f} {x+w*.5:.1f} {y+l*.3:.1f} {x+w:.1f} {y}Z"
drips = [drip(212, 372, 12, 62), drip(247, 378, 14, 108), drip(283, 376, 11, 50), drip(316, 364, 13, 84), drip(346, 346, 9, 40)]
# The telephone: a bent bone with blades for ears, turned like the original.
# Earpiece and mouthpiece are blocks on the inside of the bend; the blades grow on its back.
phone = ("M-104 -34L-98 -62L-52 -66L-42 -22C-24 -8 24 -8 42 -22L52 -66L98 -62L104 -34C108 -8 96 14 78 28L88 60L56 42C42 49 30 52 16 53L0 92L-16 53"
         "C-30 52 -42 49 -56 42L-88 60L-78 28C-96 14 -108 -8 -104 -34Z")
cracks = "M-84 -64L-76 -38L-88 -18L-70 2M80 -64L72 -44L84 -24L70 -6M-8 52L2 32L-6 16L4 2"
print(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="490"><stop offset="0" stop-color="#5dff9a"/><stop offset=".5" stop-color="#1fb457"/><stop offset="1" stop-color="#0a5a2a"/></linearGradient>
<radialGradient id="n" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#14251a"/><stop offset="1" stop-color="#050706"/></radialGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4efdf"/><stop offset="1" stop-color="#a59c82"/></linearGradient>
</defs>
<rect width="512" height="512" rx="104" fill="url(#n)"/>
<g fill="url(#g)">{''.join(f'<path d="{d}"/>' for d in out + drips)}<circle cx="{CX}" cy="{CY}" r="{R}"/></g>
<circle cx="{CX}" cy="{CY}" r="{R-24}" fill="#060907"/>
<g transform="translate({CX+4} {CY-4}) rotate(45) scale(.92)"><path d="{phone}" fill="url(#b)"/><path d="{cracks}" fill="none" stroke="#2a2519" stroke-width="5" stroke-linejoin="bevel"/></g>
</svg>''')
