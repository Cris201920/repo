# 8.28 - MAGIAS EM GRANDE ESCALA: selos gigantes desenhados por código + 2 emissores (selo deitado / selo em pé) + ícones das magias novas.
# Pedido: "reformule as magias de acordo com o anime e os mods, e tem que ficar em GRANDE ESCALA" (docs/magias_escala.md).
# Gera (idempotente; nada de arquivo de mod de terceiros):
#   RP/textures/particle/etheria_tsm_seals.png   atlas 4x2 de 512 px: sagrado (Megiddo/Julgamento), estrela (meteoros/nuclear), tempestade,
#                                                portão (Hell Gate, em pé), vazio (corte/fim do mundo), gelo, terra, vento
#   RP/particles/tsm_seal.json                   1 selo deitado (chão ou céu) de até ~60 blocos: entra crescendo, gira, pulsa
#   RP/particles/tsm_vseal.json                  1 selo EM PÉ (portal) que gira em volta do eixo Y para a câmera (lookat_y)
#   RP/textures/ui/etheria/skill_gsm_*.png       ícones 32x32 das magias novas (data/grandscale.js GRAND_NEW)
#   BP/scripts/data/tsm_grand.gen.js             índices dos selos (TS) para systems/tensuramagic.js
# Regras: format_version 1.10.0; Molang só com variable.* e math.*; vida <= 2 s; 1 partícula por chamada.
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
SEALS = {"holy": 0, "star": 1, "storm": 2, "gate": 3, "void": 4, "ice": 5, "earth": 6, "wind": 7}
W = (255, 255, 255, 255)

def seal_img(kind, N=1024):
    img = Image.new("RGBA", (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = N / 2
    ring = lambda r, w, a=255: d.ellipse([c - r, c - r, c + r, c + r], outline=(255, 255, 255, a), width=w)
    pt = lambda r, a: (c + math.cos(a) * r, c + math.sin(a) * r)
    poly = lambda r, n, a0=0, w=6, a=255: d.polygon([pt(r, a0 + i * 2 * math.pi / n) for i in range(n)], outline=(255, 255, 255, a), width=w)
    ticks = lambda r0, r1, n, w=4: [d.line([pt(r0, i / n * 6.283), pt(r1, i / n * 6.283)], fill=W, width=w) for i in range(n)]
    if kind == "holy":      # hexagrama + 12 lentes (gotas que concentram a luz do Megiddo) + anel duplo de runas
        ring(505, 12); ring(470, 4); ring(330, 8); ring(300, 3); ticks(476, 500, 96, 3)
        for k in range(2): poly(330, 3, -math.pi / 2 + k * math.pi, 9)
        for i in range(12):
            q = pt(400, i / 12 * 6.283); d.ellipse([q[0] - 30, q[1] - 30, q[0] + 30, q[1] + 30], outline=W, width=7); d.ellipse([q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9], fill=W)
        ring(150, 7); ring(110, 3); poly(150, 6, 0, 5); d.ellipse([c - 40, c - 40, c + 40, c + 40], fill=(255, 255, 255, 235))
    elif kind == "star":    # selo de meteoro/nuclear: estrela de 8 pontas, anéis grossos, marcas de impacto
        ring(505, 14); ring(455, 5); ring(380, 9); ticks(460, 500, 48, 6)
        P = []
        for i in range(16): P.append(pt(380 if i % 2 == 0 else 170, i / 16 * 6.283 - math.pi / 2))
        d.polygon(P, outline=W, width=8)
        for i in range(8):
            q = pt(420, i / 8 * 6.283 + 0.39); d.ellipse([q[0] - 22, q[1] - 22, q[0] + 22, q[1] + 22], outline=W, width=6)
        ring(120, 10); d.ellipse([c - 55, c - 55, c + 55, c + 55], fill=(255, 255, 255, 230))
    elif kind == "storm":   # tempestade: raios em zigue-zague saindo do centro, anéis quebrados
        for r, w in ((505, 10), (440, 5), (300, 7)):
            for i in range(12): a = i / 12 * 6.283; d.arc([c - r, c - r, c + r, c + r], math.degrees(a) + 4, math.degrees(a) + 26, fill=W, width=w)
        rng = np.random.default_rng(3)
        for i in range(8):
            a = i / 8 * 6.283; pts = [pt(90, a)]
            for k in range(1, 7): r = 90 + k * 60; pts.append(pt(r, a + (0.12 if k % 2 else -0.12) + rng.uniform(-0.05, 0.05)))
            d.line(pts, fill=W, width=9)
        ring(90, 9); d.ellipse([c - 35, c - 35, c + 35, c + 35], fill=W)
    elif kind == "gate":    # portão do inferno (EM PÉ): arco duplo, dentes/grades, olho no centro, runas na borda
        ring(505, 14); ring(470, 5); ticks(474, 500, 72, 4)
        for i in range(18):
            a = i / 18 * 6.283; d.polygon([pt(470, a - 0.06), pt(380, a), pt(470, a + 0.06)], outline=W, width=6)
        ring(360, 8); ring(250, 5)
        for i in range(6): d.line([pt(250, i / 6 * 6.283), pt(360, i / 6 * 6.283 + 0.5)], fill=W, width=6)
        d.ellipse([c - 170, c - 70, c + 170, c + 70], outline=W, width=10); d.ellipse([c - 50, c - 50, c + 50, c + 50], fill=W)
    elif kind == "void":    # vazio/espaço: anéis rachados, fissuras radiais, estrelas
        rng = np.random.default_rng(9)
        for r, w in ((505, 9), (400, 6), (260, 5)):
            a = 0
            while a < 360:
                L = rng.uniform(20, 55); d.arc([c - r, c - r, c + r, c + r], a, a + L, fill=W, width=w); a += L + rng.uniform(4, 14)
        for i in range(10):
            a = rng.uniform(0, 6.283); r0 = rng.uniform(60, 200); pts = [pt(r0, a)]
            for k in range(5): r0 += rng.uniform(40, 70); a += rng.uniform(-0.15, 0.15); pts.append(pt(r0, a))
            d.line(pts, fill=W, width=5)
        for i in range(30):
            q = pt(rng.uniform(80, 490), rng.uniform(0, 6.283)); s = rng.uniform(3, 8); d.ellipse([q[0] - s, q[1] - s, q[0] + s, q[1] + s], fill=W)
        ring(80, 8)
    elif kind == "ice":     # gelo: floco hexagonal com galhos, anel duplo
        ring(505, 10); ring(470, 4); poly(440, 6, math.pi / 6, 7)
        for i in range(6):
            a = i / 6 * 6.283; d.line([pt(40, a), pt(430, a)], fill=W, width=9)
            for r in (160, 260, 350):
                L = 60 + (430 - r) * 0.25
                for s in (-1, 1): q = pt(r, a); d.line([q, (q[0] + math.cos(a + s * 0.8) * L, q[1] + math.sin(a + s * 0.8) * L)], fill=W, width=6)
        poly(140, 6, 0, 7)
    elif kind == "earth":   # terra: quadrados girados, rachaduras, runas angulares
        ring(505, 12); ring(460, 5)
        for t in range(3): poly(440, 4, t * math.pi / 6, 8)
        for i in range(16):
            a = i / 16 * 6.283; q = pt(470, a); d.rectangle([q[0] - 12, q[1] - 12, q[0] + 12, q[1] + 12], outline=W, width=5)
        poly(200, 8, 0, 7); poly(120, 4, math.pi / 4, 8)
    else:                   # vento: espiral tripla (trisquel), anéis abertos
        ring(505, 8)
        for k in range(3):
            pts = [pt(40 + 450 * t, k * 2.094 + t * 4.2) for t in np.linspace(0, 1, 60)]
            d.line(pts, fill=W, width=10)
        for r in (380, 250):
            for i in range(3): d.arc([c - r, c - r, c + r, c + r], i * 120 + 10, i * 120 + 90, fill=W, width=6)
        ring(60, 8)
    gl = img.filter(ImageFilter.GaussianBlur(10)); out = Image.new("RGBA", (N, N)); out.alpha_composite(gl); out.alpha_composite(gl); out.alpha_composite(img)
    return out.resize((512, 512), Image.LANCZOS)

def build_seals():
    atlas = Image.new("RGBA", (2048, 1024), (0, 0, 0, 0))
    for name, k in SEALS.items(): atlas.paste(seal_img(name), ((k % 4) * 512, (k // 4) * 512))
    al = np.asarray(atlas)[..., 3]   # cor branca em tudo (o tom vem do tinting): o PNG fica bem menor
    atlas = Image.fromarray(np.dstack([np.full(al.shape + (3,), 255, np.uint8), al]), "RGBA")
    atlas.save(os.path.join(RP, "textures", "particle", "etheria_tsm_seals.png"), optimize=True)
    return atlas

LIFE = "math.max(0.05,math.min(2,v.life))"
def seal_emitter(ident, mode):
    age = "v.particle_age"
    grow = f"(1-math.pow(1-math.min(1,{age}/math.max(0.05,v.gin)),3))"
    sz = f"v.size*{grow}*(1+v.pa*math.sin({age}*540))"
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": ident, "basic_render_parameters": {"material": "particles_add", "texture": "textures/particle/etheria_tsm_seals"}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": 1},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": LIFE},
            "minecraft:particle_motion_parametric": {"relative_position": [0, 0, 0], "rotation": f"v.a0+v.rot*{age}"},
            "minecraft:particle_appearance_billboard": {"size": [sz, sz], "facing_camera_mode": mode,
                "uv": {"texture_width": 2048, "texture_height": 1024, "uv": ["math.mod(v.tile,4)*512", "math.floor(v.tile/4)*512"], "uv_size": [512, 512]}},
            "minecraft:particle_appearance_tinting": {"color": ["v.r", "v.g", "v.b", f"v.a*math.min(1,{age}*v.fin)*math.min(1,({LIFE}-{age})*v.fout)"]}}}}

ICONS = {   # id: (selo, cor principal, cor do brilho)
    "gsm_flare_circle": (None, (255, 110, 30), (255, 220, 120)),
    "gsm_judgment": ("holy", (255, 215, 110), (255, 255, 230)),
    "gsm_thunder_storm": ("storm", (150, 140, 255), (255, 255, 210)),
    "gsm_absolute_zero": ("ice", (120, 210, 255), (235, 250, 255)),
    "gsm_gaia_quake": ("earth", (190, 130, 70), (255, 220, 150)),
    "gsm_wind_storm": ("wind", (110, 235, 170), (230, 255, 240)),
    "gsm_nuclear_flare": ("star", (255, 120, 40), (255, 250, 200)),
}
def build_icons():
    out = os.path.join(RP, "textures", "ui", "etheria")
    for sid, (kind, main, hot) in ICONS.items():
        base = Image.new("RGBA", (128, 128), (14, 10, 22, 255)); d = ImageDraw.Draw(base)
        d.ellipse([6, 6, 122, 122], fill=(int(main[0] * 0.18), int(main[1] * 0.18), int(main[2] * 0.18), 255))
        s = seal_img(kind, 512) if kind else None
        if s is None:   # círculo de chamas: anel de línguas de fogo
            s = Image.new("RGBA", (512, 512), (0, 0, 0, 0)); dd = ImageDraw.Draw(s)
            for i in range(24):
                a = i / 24 * 6.283; cx, cy = 256 + math.cos(a) * 180, 256 + math.sin(a) * 180
                dd.polygon([(cx + math.cos(a + 1.57) * 26, cy + math.sin(a + 1.57) * 26), (cx + math.cos(a) * 70, cy + math.sin(a) * 70), (cx - math.cos(a + 1.57) * 26, cy - math.sin(a + 1.57) * 26)], fill=W)
            dd.ellipse([60, 60, 452, 452], outline=W, width=18); s = s.filter(ImageFilter.GaussianBlur(2))
        a = np.asarray(s.resize((116, 116), Image.LANCZOS), np.float32) / 255
        k = a[..., 3:4]; col = np.array(main, np.float32) / 255 * (1 - a[..., :3] * 0) ; glow = np.array(hot, np.float32) / 255
        rgb = (col * 0.55 + glow * 0.45 * a[..., :3])
        layer = Image.fromarray(np.dstack([np.clip(rgb, 0, 1) * 255, k * 255]).astype(np.uint8), "RGBA")
        base.alpha_composite(layer, (6, 6))
        g = Image.new("RGBA", (128, 128), (0, 0, 0, 0)); ImageDraw.Draw(g).ellipse([44, 44, 84, 84], fill=hot + (200,)); base.alpha_composite(g.filter(ImageFilter.GaussianBlur(10)))
        ImageDraw.Draw(base).ellipse([2, 2, 125, 125], outline=hot + (255,), width=5)
        base.resize((32, 32), Image.LANCZOS).save(os.path.join(out, f"skill_{sid}.png"), optimize=True)

def main():
    build_seals()
    for name, mode in (("tsm_seal", "emitter_transform_xz"), ("tsm_vseal", "lookat_y")):
        with open(os.path.join(RP, "particles", name + ".json"), "w") as f: json.dump(seal_emitter("etheria:" + name, mode), f, indent=1)
    build_icons()
    js = os.path.join(ROOT, "LegacyOfEtheria_BP", "scripts", "data", "tsm_grand.gen.js")
    with open(js, "w") as f:
        f.write("// GERADO por tools/grand_scale_fx.py - não editar à mão. Índices do atlas de selos gigantes etheria_tsm_seals (4x2).\n")
        f.write(f"export const TS = {json.dumps(SEALS)};\n")
    print("ok: etheria_tsm_seals.png, tsm_seal.json, tsm_vseal.json,", len(ICONS), "ícones + data/tsm_grand.gen.js")

if __name__ == "__main__":
    main()
