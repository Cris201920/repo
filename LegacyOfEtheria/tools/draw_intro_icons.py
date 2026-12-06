#!/usr/bin/env python3
"""9.x: ícones das 3 Habilidades Únicas do desenho da reencarnação (data/skills.js absolute_barrier / swift_thunder / vortex), feitos a partir
dos ícones existentes (barreira, raio, fenda do vazio) com tom dourado de "única". Idempotente: python3 tools/draw_intro_icons.py"""
import os
from PIL import Image, ImageEnhance
D = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "LegacyOfEtheria_RP/textures/ui/etheria")
SRC = {"absolute_barrier": ("skill_barrier", (1.0, 0.85, 0.45)), "swift_thunder": ("skill_lightning", (1.0, 0.92, 0.4)), "vortex": ("skill_void_rift", (0.75, 0.5, 1.0))}
for nid, (src, tint) in SRC.items():
    im = Image.open(os.path.join(D, src + ".png")).convert("RGBA")
    r, g, b, a = im.split(); gray = Image.merge("RGB", (r, g, b)).convert("L")
    col = Image.merge("RGB", [gray.point(lambda v, k=k: int(min(255, v * k * 1.25))) for k in tint])
    out = Image.merge("RGBA", (*ImageEnhance.Contrast(col).enhance(1.15).split(), a))
    for x in range(32):   # moldura dourada (Única)
        for y in (0, 31): out.putpixel((x, y), (235, 190, 70, 255)); out.putpixel((y, x), (235, 190, 70, 255))
    out.save(os.path.join(D, f"skill_{nid}.png"))
print("ok")
