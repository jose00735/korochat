#!/usr/bin/env python3
"""An invented chat to test with.   tests/sample.py FOLDER"""
import os, sys, random
from PIL import Image
from datetime import datetime, timedelta
d = sys.argv[1]; os.makedirs(d, exist_ok=True); random.seed(4); t = datetime(2024, 3, 1, 9); out = []
say = ["¿Ya llegaste?", "Voy en camino, ñandú", "jajaja", "Mira esto https://example.org", "Mañana te cuento con calma, que ahora estoy en una reunión larguísima y no puedo escribir mucho.", "👍", "Listo", "<b>no soy HTML</b>"]
for i in range(6000):
    t += timedelta(minutes=random.choice([1, 2, 5, 400])); who = random.choice(["Ana Prueba", "Luis Ejemplo"]); x = random.choice(say)
    if i % 97 == 5 or i == 5995:
        x = f"IMG-{i}.jpg (archivo adjunto)"; Image.new("RGB", (900, 600), tuple(random.randrange(60, 220) for _ in "rgb")).save(f"{d}/IMG-{i}.jpg")
    if i == 5997: x = "PTT-1.opus (archivo adjunto)"
    out.append(f"{t:%d/%m/%Y, %H:%M} - {who}: {x}")
open(f"{d}/Chat de WhatsApp con Ana Prueba.txt", "w").write("\n".join(out))
