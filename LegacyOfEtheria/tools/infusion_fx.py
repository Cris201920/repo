# tools/infusion_fx.py - 10.x: PARTÍCULAS PRÓPRIAS DAS INFUSÕES DE ESPADA (Chama Negra, Barreira, Geada, Água, Terra, Vento, Luz Sagrada,
# Abismo, Raio Negro, Espacial, Veneno, Sangue, Fogo Infernal, Onda Azul).
# Gera (idempotente, sempre o mesmo resultado):
#   RP/textures/particle/etheria_infusion.png   atlas 256x256, 8x8 quadros de 32 px (desenhados aqui, sem arquivos de mod)
#   RP/particles/inf_blade(.json|_glow.json)    aura AO LONGO DA LÂMINA (1 chamada = variable.count partículas entre a mão e a ponta)
#   RP/particles/inf_arc(.json|_glow.json)      RASTRO do golpe: meia-lua no plano do golpe, "varrida" no tempo (variable.sweep)
#   RP/particles/inf_burst(.json|_glow.json)    IMPACTO: explosão radial / casca (barreira) / implosão (spd < 0)
#   BP/scripts/data/inftiles.gen.js             índices dos quadros do atlas (usados por systems/infusionfx.js)
# "_glow" = mesmo emissor com material aditivo (brilho); o normal usa particles_blend (fogo negro, fumaça e raio preto precisam de preto).
# Molang: só variable.* (MolangVariableMap do script, emitMany em fxlib.js), v.particle_random_1..4, v.particle_age/lifetime e math.*.
# Uso: python3 tools/infusion_fx.py
import json, math, os, random
from PIL import Image, ImageDraw, ImageFilter, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP, BP = os.path.join(ROOT, "LegacyOfEtheria_RP"), os.path.join(ROOT, "LegacyOfEtheria_BP")
TEX = "textures/particle/etheria_infusion"
S = 128          # desenho em 128 px, reduzido para 32 (antisserrilhado)
TS, COLS = 32, 8

# ------------------------------------------------------------------ desenho
def canvas(): return Image.new("RGBA", (S, S), (0, 0, 0, 0))
def blur(im, r): return im.filter(ImageFilter.GaussianBlur(r))
def over(a, b): return Image.alpha_composite(a, b)
def tint(im, col):
    r, g, b, a = im.split(); k = [int(c) for c in col]
    return Image.merge("RGBA", (r.point(lambda v: v * k[0] // 255), g.point(lambda v: v * k[1] // 255), b.point(lambda v: v * k[2] // 255), a))
def radial(r0=1.0, p=2.0, col=(255, 255, 255), amax=255, cx=0.5, cy=0.5, sx=1.0, sy=1.0):
    im = Image.new("RGBA", (S, S)); px = im.load()
    for y in range(S):
        for x in range(S):
            dx, dy = ((x + 0.5) / S - cx) / (0.5 * sx * r0), ((y + 0.5) / S - cy) / (0.5 * sy * r0); d = math.hypot(dx, dy)
            a = max(0.0, 1 - d) ** p
            px[x, y] = (col[0], col[1], col[2], int(amax * a))
    return im
def poly(pts, fill, w=None, outline=None, width=1):
    im = canvas(); d = ImageDraw.Draw(im)
    d.polygon([(x * S, y * S) for x, y in pts], fill=fill, outline=outline)
    if w: d.line([(x * S, y * S) for x, y in pts + [pts[0]]], fill=outline, width=w, joint="curve")
    return im
def lines(pts, col, width, closed=False):
    im = canvas(); d = ImageDraw.Draw(im); q = [(x * S, y * S) for x, y in pts]
    if closed: q = q + [q[0]]
    d.line(q, fill=col, width=width, joint="curve"); return im
def noise_puff(seed, n=14, col=(255, 255, 255), soft=7, spread=0.26, rad=(0.16, 0.3)):
    rng = random.Random(seed); im = canvas(); d = ImageDraw.Draw(im)
    for _ in range(n):
        a = rng.random() * 6.283; r = rng.random() * spread; R = rng.uniform(*rad)
        cx, cy = 0.5 + math.cos(a) * r, 0.5 + math.sin(a) * r * 0.85
        v = rng.randint(150, 255)
        d.ellipse([(cx - R) * S, (cy - R) * S, (cx + R) * S, (cy + R) * S], fill=(v * col[0] // 255, v * col[1] // 255, v * col[2] // 255, rng.randint(60, 130)))
    im = blur(im, soft)
    return ImageChops.multiply(im, radial(1.0, 0.6, (255, 255, 255), 255))   # bordas sempre transparentes
def flame(seed, core, edge, dark=False):
    rng = random.Random(seed); im = canvas()
    def tongue(w, h, col, a, off=0.0):
        pts = []
        for i in range(25):
            t = i / 24; y = 0.94 - t * h; ww = w * math.sin(math.pi * min(1, t * 1.15)) ** 0.8 * (1 - t) ** 0.35
            pts.append((0.5 + off * t * t + ww + rng.uniform(-0.015, 0.015), y))
        for i in range(24, -1, -1):
            t = i / 24; y = 0.94 - t * h; ww = w * math.sin(math.pi * min(1, t * 1.15)) ** 0.8 * (1 - t) ** 0.35
            pts.append((0.5 + off * t * t - ww * 0.9 + rng.uniform(-0.015, 0.015), y))
        return poly(pts, col + (a,))
    off = rng.uniform(-0.12, 0.12)
    im = over(im, blur(tongue(0.42, 0.9, edge, 170, off), 7))
    for _ in range(2):   # línguas laterais
        o2 = rng.uniform(-0.22, 0.22)
        im = over(im, blur(tongue(0.13, rng.uniform(0.55, 0.75), edge, 230, o2), 2))
    im = over(im, blur(tongue(0.3, 0.8, edge, 255, off * 0.8), 2))
    im = over(im, blur(tongue(0.2 if dark else 0.17, 0.62 if dark else 0.52, core, 255, off * 0.6), 2.5))
    return im
def shard(seed, fill, edge, w=0.17, h=0.86):
    rng = random.Random(seed)
    pts = [(0.5, 0.5 - h / 2), (0.5 + w, 0.5 - h * 0.08 + rng.uniform(-0.05, 0.05)), (0.5 + w * 0.4, 0.5 + h / 2), (0.5 - w * 0.5, 0.5 + h * 0.42), (0.5 - w, 0.5 + rng.uniform(-0.1, 0.05))]
    im = blur(poly(pts, edge + (150,)), 6)
    im = over(im, poly(pts, fill + (255,), w=4, outline=edge + (255,)))
    im = over(im, lines([(0.5, 0.5 - h / 2), (0.5 + w * 0.1, 0.5 + h * 0.2), (0.5 + w * 0.4, 0.5 + h / 2)], (255, 255, 255, 170), 3))
    return im
def zig(seed, core, glow, n=7, amp=0.16, width=6):
    rng = random.Random(seed); pts = [(0.5, 0.03)]
    for i in range(1, n): pts.append((0.5 + rng.uniform(-amp, amp), 0.03 + 0.94 * i / n))
    pts.append((0.5 + rng.uniform(-0.05, 0.05), 0.97))
    im = blur(lines(pts, glow + (255,), width * 3), 6)
    im = over(im, blur(lines(pts, glow + (255,), width + 4), 1.5))
    im = over(im, lines(pts, core + (255,), width))
    # ramo
    k = rng.randint(2, n - 2); b = [pts[k], (pts[k][0] + rng.choice([-1, 1]) * 0.25, pts[k][1] + 0.12), (pts[k][0] + rng.choice([-1, 1]) * 0.3, pts[k][1] + 0.26)]
    im = over(im, blur(lines(b, glow + (255,), width), 1.5)); im = over(im, lines(b, core + (255,), max(2, width // 2)))
    return im
def hexagon(cx, cy, r, rot=0):
    return [(cx + r * math.cos(math.radians(60 * i + rot)), cy + r * math.sin(math.radians(60 * i + rot))) for i in range(6)]

W = (255, 255, 255)
def T_glow(): return radial(1.0, 2.2)
def T_halo():
    a = radial(1.0, 1.0).split()[3]; b = radial(0.7, 0.8).split()[3]
    return Image.merge("RGBA", (Image.new("L", (S, S), 255),) * 3 + (ImageChops.subtract(a, b),))
def T_spark(): return over(radial(1.0, 2, sx=0.22, sy=1.0), radial(1.0, 1.4, sx=0.08, sy=0.9))
def T_star4():
    im = radial(0.5, 2.5)
    for sx, sy in ((0.1, 1.0), (1.0, 0.1)): im = over(im, radial(1.0, 1.6, sx=sx, sy=sy))
    return im
def T_ring():
    im = canvas(); d = ImageDraw.Draw(im); d.ellipse([10, 10, S - 10, S - 10], outline=(255, 255, 255, 255), width=8); return over(blur(im, 5), blur(im, 1))
def T_rune():
    im = canvas(); d = ImageDraw.Draw(im); d.ellipse([14, 14, S - 14, S - 14], outline=W + (255,), width=5); d.ellipse([34, 34, S - 34, S - 34], outline=W + (255,), width=3)
    for i in range(6):
        a = math.radians(60 * i); d.line([(S / 2 + math.cos(a) * 30, S / 2 + math.sin(a) * 30), (S / 2 + math.cos(a) * 50, S / 2 + math.sin(a) * 50)], fill=W + (255,), width=4)
    return over(blur(im, 4), im)
def T_hex_cell():
    hx = hexagon(0.5, 0.5, 0.44, 30)
    im = poly(hx, (255, 255, 255, 50)); im = over(im, blur(lines(hx, W + (255,), 10, True), 4)); im = over(im, lines(hx, W + (255,), 5, True))
    return im
def T_hex_shield():
    im = radial(1.0, 0.5, amax=60)
    d = canvas(); r = 0.085
    for j in range(-6, 7):
        for i in range(-6, 7):
            cx = 0.5 + i * r * 1.732 + (j % 2) * r * 0.866; cy = 0.5 + j * r * 1.5
            if math.hypot(cx - 0.5, cy - 0.5) < 0.42: d = over(d, lines(hexagon(cx, cy, r * 0.95, 30), W + (170,), 2, True))
    im = over(im, d)
    rim = canvas(); ImageDraw.Draw(rim).ellipse([6, 6, S - 6, S - 6], outline=W + (255,), width=6)
    im = over(im, blur(rim, 4)); im = over(im, rim)
    return ImageChops.multiply(im, radial(1.02, 0.05))
def T_snow():
    im = canvas(); d = ImageDraw.Draw(im)
    for i in range(6):
        a = math.radians(60 * i); x2, y2 = S / 2 + math.cos(a) * 54, S / 2 + math.sin(a) * 54
        d.line([(S / 2, S / 2), (x2, y2)], fill=W + (255,), width=6)
        for k in (0.5, 0.75):
            bx, by = S / 2 + math.cos(a) * 54 * k, S / 2 + math.sin(a) * 54 * k
            for s in (-1, 1):
                b = a + s * math.radians(45); d.line([(bx, by), (bx + math.cos(b) * 14, by + math.sin(b) * 14)], fill=W + (255,), width=4)
    return over(blur(im, 3), im)
def T_drop(col=W, hi=True):
    pts = []
    for i in range(41):
        t = i / 40 * 2 * math.pi; x = math.sin(t) * 0.24 * (1 - 0.65 * max(0, math.cos(t)) ** 1.0); y = 0.6 - math.cos(t) * 0.36
        pts.append((0.5 + x * (1 if math.cos(t) < 0.3 else 1 - (math.cos(t) - 0.3)), y))
    im = blur(poly(pts, col + (120,)), 4); im = over(im, poly(pts, col + (235,)))
    if hi: im = over(im, blur(radial(0.25, 1.5, cx=0.43, cy=0.66), 1))
    return im
def T_bubble():
    im = canvas(); d = ImageDraw.Draw(im); d.ellipse([16, 16, S - 16, S - 16], fill=W + (40,), outline=W + (230,), width=6)
    im = blur(im, 1.5); return over(im, radial(0.28, 1.6, cx=0.38, cy=0.36))
def T_crest():
    pts = [(0.08 + 0.84 * i / 30, 0.7 - 0.35 * math.sin(math.pi * i / 30) ** 1.5 - (0.15 * (i / 30) ** 6)) for i in range(31)]
    pts += [(0.92, 0.6), (0.85, 0.56)] + [(0.08 + 0.84 * i / 30, 0.78 - 0.18 * math.sin(math.pi * i / 30)) for i in range(30, -1, -1)]
    im = blur(poly(pts, W + (150,)), 5); im = over(im, blur(poly(pts, W + (230,)), 1.2))
    return im
def spiral(width, turns=1.6, r0=0.05, r1=0.44, alpha=255):
    pts = [(0.5 + math.cos(t * turns * 2 * math.pi) * (r0 + (r1 - r0) * t), 0.5 + math.sin(t * turns * 2 * math.pi) * (r0 + (r1 - r0) * t)) for t in [i / 60 for i in range(61)]]
    im = blur(lines(pts, W + (alpha,), width * 2), 4); return over(im, lines(pts, W + (alpha,), width))
def T_rock(seed):
    rng = random.Random(seed); n = 7; pts = []
    for i in range(n):
        a = 2 * math.pi * i / n + rng.uniform(-0.25, 0.25); r = rng.uniform(0.28, 0.42); pts.append((0.5 + math.cos(a) * r, 0.5 + math.sin(a) * r))
    im = poly(pts, (150, 150, 150, 255))
    hl = poly([pts[0], pts[1], pts[2], (0.5, 0.5)], (235, 235, 235, 255)); sh = poly([pts[4], pts[5], pts[6], (0.5, 0.5)], (85, 85, 85, 255))
    im = over(over(im, hl), sh); im = over(im, lines(pts, (60, 60, 60, 255), 3, True))
    return im
def T_wind_streak():
    pts = [(0.1 + 0.8 * t, 0.5 + 0.22 * math.sin(math.pi * t) - 0.11) for t in [i / 30 for i in range(31)]]
    pts = [(0.5 + (y - 0.5), x) for x, y in pts]   # vertical (alinha com a direção)
    im = blur(lines(pts, W + (200,), 12), 5); return over(im, lines(pts, W + (255,), 4))
def T_leaf():
    pts = [(0.5 + 0.2 * math.sin(math.pi * t), 0.1 + 0.8 * t) for t in [i / 20 for i in range(21)]] + [(0.5 - 0.2 * math.sin(math.pi * t), 0.1 + 0.8 * t) for t in [i / 20 for i in range(20, -1, -1)]]
    im = poly(pts, (230, 255, 235, 235)); return over(im, lines([(0.5, 0.12), (0.5, 0.92)], (255, 255, 255, 255), 3))
def T_feather():
    im = canvas(); d = ImageDraw.Draw(im)
    for i in range(26):
        t = i / 25; y = 0.12 + 0.72 * t; w = 0.2 * math.sin(math.pi * (0.15 + 0.85 * t)) ** 0.7
        d.line([(0.5 * S, y * S), ((0.5 - w) * S, (y - 0.08) * S)], fill=W + (220,), width=3)
        d.line([(0.5 * S, y * S), ((0.5 + w) * S, (y - 0.08) * S)], fill=W + (220,), width=3)
    im = blur(im, 1.2); return over(im, lines([(0.5, 0.06), (0.5, 0.96)], W + (255,), 3))
def T_ray(): return over(radial(1.0, 1.2, sx=0.3, sy=1.0, amax=200), radial(1.0, 1.0, sx=0.1, sy=0.98))
def T_star8():
    im = radial(0.55, 2.0)
    for k in range(4):
        a = math.radians(45 * k); L = 1.0 if k % 2 == 0 else 0.6
        x1, y1 = 0.5 + math.cos(a) * 0.48 * L, 0.5 + math.sin(a) * 0.48 * L
        im = over(im, blur(lines([(1 - x1, 1 - y1), (x1, y1)], W + (255,), 5 if k % 2 == 0 else 3), 1.5))
    return im
def T_rift(seed, inner=(4, 2, 18), edge=(120, 170, 255)):
    rng = random.Random(seed); n = 18; L, R = [], []
    for i in range(n + 1):
        t = i / n; w = 0.13 * math.sin(math.pi * t) ** 0.8; o = rng.uniform(-0.03, 0.03)
        L.append((0.5 - w + o, 0.04 + 0.92 * t)); R.append((0.5 + w + o, 0.04 + 0.92 * t))
    pts = L + R[::-1]
    im = blur(poly(pts, edge + (255,)), 7); im = over(im, poly(pts, edge + (255,), w=5, outline=(235, 245, 255, 255))); im = over(im, poly([(x + (0.5 - x) * 0.3, y) for x, y in pts], inner + (255,)))
    return im
def T_portal():
    im = spiral(4, 2.2, 0.04, 0.46, 220)
    rng = random.Random(9); d = ImageDraw.Draw(im)
    for _ in range(10):
        x, y = rng.uniform(0.15, 0.85) * S, rng.uniform(0.15, 0.85) * S; d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=W + (255,))
    return im
def T_pbubble():
    im = canvas(); d = ImageDraw.Draw(im); d.ellipse([18, 18, S - 18, S - 18], fill=W + (110,), outline=W + (255,), width=9)
    im = blur(im, 1.5); im = over(im, radial(0.3, 1.4, cx=0.38, cy=0.36)); return im
def T_blood_drop(): return over(tint(T_drop(), (150, 8, 18)), blur(radial(0.22, 1.5, (255, 140, 140), cx=0.44, cy=0.68), 1))
def T_splat():
    rng = random.Random(77); im = canvas(); d = ImageDraw.Draw(im)
    d.ellipse([34, 34, S - 34, S - 34], fill=(140, 6, 16, 255))
    for _ in range(11):
        a = rng.random() * 6.283; r = rng.uniform(0.2, 0.42); R = rng.uniform(0.03, 0.08)
        cx, cy = 0.5 + math.cos(a) * r, 0.5 + math.sin(a) * r; d.ellipse([(cx - R) * S, (cy - R) * S, (cx + R) * S, (cy + R) * S], fill=(120, 4, 12, 255))
        d.line([(S / 2, S / 2), (cx * S, cy * S)], fill=(130, 5, 14, 255), width=int(R * S))
    return over(blur(im, 1), radial(0.35, 2.0, (255, 90, 90), amax=120, cx=0.45, cy=0.45))
def T_slash():   # faixa da meia-lua: macia, núcleo claro, esticada na vertical (alinha com a tangente do arco)
    return over(radial(1.0, 1.1, sx=0.62, sy=1.08, amax=170), radial(1.0, 1.3, sx=0.22, sy=1.04))
def T_orb():
    im = radial(0.7, 1.6); rim = canvas(); ImageDraw.Draw(rim).ellipse([20, 20, S - 20, S - 20], outline=W + (230,), width=5)
    return over(im, blur(rim, 1.5))
def T_flare():
    im = radial(0.6, 1.8)
    rng = random.Random(5)
    for k in range(12):
        a = 2 * math.pi * k / 12 + rng.uniform(-0.1, 0.1); L = rng.uniform(0.3, 0.48)
        im = over(im, blur(lines([(0.5, 0.5), (0.5 + math.cos(a) * L, 0.5 + math.sin(a) * L)], W + (230,), 5), 2))
    return im
def T_crack(seed):
    rng = random.Random(seed); im = canvas()
    def br(x, y, a, L, w, depth):
        nonlocal im
        if depth == 0 or L < 0.05: return
        x2, y2 = x + math.cos(a) * L, y + math.sin(a) * L
        im = over(im, lines([(x, y), (x2, y2)], (235, 245, 255, 255), w))
        br(x2, y2, a + rng.uniform(-0.6, 0.6), L * 0.7, max(2, w - 2), depth - 1)
        if rng.random() < 0.6: br(x2, y2, a + rng.choice([-1, 1]) * rng.uniform(0.6, 1.1), L * 0.5, max(2, w - 3), depth - 1)
    for k in range(4): br(0.5, 0.5, k * 1.57 + rng.uniform(-0.3, 0.3), 0.18, 7, 4)
    return over(blur(tint(im, (90, 140, 255)), 5), im)

BF_CORE, BF_EDGE = (6, 0, 14), (120, 30, 200)
TILES = [
    ("glow", T_glow), ("halo", T_halo), ("spark", T_spark), ("star4", T_star4), ("ring", T_ring), ("smoke_a", lambda: noise_puff(1)), ("smoke_b", lambda: noise_puff(2, 16)), ("rune", T_rune),
    ("bflame_a", lambda: flame(11, BF_CORE, BF_EDGE, True)), ("bflame_b", lambda: flame(12, BF_CORE, BF_EDGE, True)),
    ("bember", lambda: over(radial(1.0, 1.5, (150, 40, 230), 255), radial(0.5, 0.8, BF_CORE, 255))), ("flame_a", lambda: flame(21, (255, 255, 255), (200, 200, 200))),
    ("flame_b", lambda: flame(22, (255, 255, 255), (200, 200, 200))), ("ember", lambda: over(radial(1.0, 2.4, sx=0.5, sy=1.0), radial(0.4, 1.0))), ("hex_cell", T_hex_cell), ("hex_shield", T_hex_shield),
    ("ice_a", lambda: shard(31, (200, 235, 255), (255, 255, 255))), ("ice_b", lambda: shard(32, (175, 220, 255), (240, 250, 255), 0.22, 0.7)), ("flake", T_snow), ("mist", lambda: noise_puff(3, 18, soft=9, spread=0.3, rad=(0.2, 0.32))),
    ("drop", T_drop), ("bubble", T_bubble), ("crest", T_crest), ("swirl_w", lambda: spiral(6, 1.4)),
    ("rock_a", lambda: T_rock(41)), ("rock_b", lambda: T_rock(42)), ("dust", lambda: noise_puff(4, 20, soft=5, spread=0.3, rad=(0.08, 0.2))), ("wind_swirl", lambda: spiral(5, 1.8, 0.1, 0.46, 220)),
    ("wind_streak", T_wind_streak), ("leaf", T_leaf), ("feather", T_feather), ("ray", T_ray),
    ("star8", T_star8), ("vshard_a", lambda: shard(51, (40, 8, 70), (200, 90, 255))), ("vshard_b", lambda: shard(52, (30, 5, 55), (230, 120, 255), 0.22, 0.7)),
    ("vwisp", lambda: over(tint(noise_puff(5, 14, soft=6), (70, 20, 110)), tint(spiral(3, 1.2, 0.1, 0.4, 160), (190, 100, 255)))),
    ("bolt_a", lambda: zig(61, (4, 0, 8), (170, 70, 255))), ("bolt_b", lambda: zig(62, (4, 0, 8), (170, 70, 255), 6, 0.2)), ("bolt_c", lambda: zig(63, (10, 0, 16), (210, 140, 255), 4, 0.22, 4)),
    ("rift_a", lambda: T_rift(71)),
    ("rift_b", lambda: T_crack(72)), ("twinkle", lambda: over(radial(0.35, 2), over(radial(0.9, 1.8, sx=0.07, sy=1), radial(0.9, 1.8, sx=1, sy=0.07)))), ("portal", T_portal),
    ("pbubble", T_pbubble), ("pcloud", lambda: noise_puff(6, 18, soft=6, spread=0.28)), ("pdrip", lambda: T_drop(hi=False)), ("bdrop", T_blood_drop), ("bsplat", T_splat),
    ("slash", T_slash), ("bmist", lambda: noise_puff(7, 18, soft=8, spread=0.3)), ("orb", T_orb), ("flare", T_flare),
]
TILE = {n: i for i, (n, _) in enumerate(TILES)}

def build_atlas():
    atlas = Image.new("RGBA", (TS * COLS, TS * COLS), (0, 0, 0, 0))
    for i, (n, f) in enumerate(TILES):
        random.seed(1000 + i); im = f().resize((TS, TS), Image.LANCZOS)
        atlas.paste(im, ((i % COLS) * TS, (i // COLS) * TS))
    p = os.path.join(RP, TEX + ".png"); atlas.save(p, optimize=True); return p

# ------------------------------------------------------------------ partículas (Molang)
R1, R2, R3, R4 = "v.particle_random_1", "v.particle_random_2", "v.particle_random_3", "v.particle_random_4"
ISB = f"({R4}<v.mix)"
def sel(a, b): return f"({ISB}?({b}):({a}))"
TILE_E = sel("v.ta+math.floor(" + R3 + "*v.nva*0.999)", "v.tb+math.floor(" + R3 + "*v.nvb*0.999)")
def appearance(age, ft, mdir):
    """age = idade visível (s), ft = fração da vida visível [0,1], mdir = [x,y,z] direção do movimento (Molang)."""
    base = sel("v.sza", "v.szb") + f"*(1-v.szj+2*v.szj*{R3})*(1+v.grow*{ft})"
    up = [f"v.wb*({R1}-0.5)", "1", f"v.wb*({R2}-0.5)"]
    rnd = [f"math.cos({R1}*360+v.spin*{age})", f"math.sin({R1}*360+v.spin*{age})", f"math.sin({R2}*360)*0.6"]
    dm = sel("v.dma", "v.dmb")
    dirs = [f"(({dm})<0.5?({up[i]}):((({dm})<1.5)?({mdir[i]}):({rnd[i]})))" for i in range(3)]
    fl = f"(v.flk>0?(0.5+0.5*math.sin({age}*v.flk*360+{R2}*360)):1)"
    alpha = f"{sel('v.a', 'v.ab')}*math.min(1,{age}*v.fin)*(1-math.pow({ft},2))*{fl}"
    return {
        "minecraft:particle_appearance_billboard": {
            "size": [base, f"{base}*{sel('v.aspa', 'v.aspb')}"],
            "facing_camera_mode": "lookat_direction",
            "direction": {"mode": "custom", "custom_direction": dirs},
            "uv": {"texture_width": TS * COLS, "texture_height": TS * COLS, "uv": [f"math.mod({TILE_E},{COLS})*{TS}", f"math.floor(({TILE_E})/{COLS})*{TS}"], "uv_size": [TS, TS]},
        },
        "minecraft:particle_appearance_tinting": {"color": [sel("v.r1", "v.r2"), sel("v.g1", "v.g2"), sel("v.b1", "v.b2"), alpha]},
    }
def effect(ident, add, life_expr, pos, age, ft, mdir):
    comps = {
        "minecraft:emitter_rate_instant": {"num_particles": "math.clamp(variable.count, 1, 64)"},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": life_expr},
        "minecraft:particle_motion_parametric": {"relative_position": pos},
    }
    comps.update(appearance(age, ft, mdir))
    return {"format_version": "1.10.0", "particle_effect": {"description": {"identifier": ident, "basic_render_parameters": {
        "material": "particles_add" if add else "particles_blend", "texture": TEX}}, "components": comps}}

AGE, LT = "v.particle_age", "v.particle_lifetime"
def blade(ident, add):
    # mão -> ponta: T = tlo..thi; espiral em volta (swl °/s, raio rad + swr*idade); sobe (rise), cai (gy), deriva (vx,vz)
    T = f"(v.tlo+(v.thi-v.tlo)*{R1})"; ang = f"({R2}*360+v.swl*{AGE})"; rr = f"(v.rad*(0.35+0.65*{R3})+v.swr*{AGE})"
    pos = [f"v.bx*{T}+math.cos({ang})*{rr}+v.vx*{AGE}", f"v.by*{T}+({R3}-0.5)*v.rad*0.8+v.rise*{AGE}-0.5*v.gy*{AGE}*{AGE}", f"v.bz*{T}+math.sin({ang})*{rr}+v.vz*{AGE}"]
    return effect(ident, add, "v.life*(0.7+0.3*" + R2 + ")", pos, AGE, f"({AGE}/{LT})", ["v.bx", "v.by+0.001", "v.bz"])
def arc(ident, add):
    # meia-lua no plano (F, S): ângulo a0->a1 em sweep s (cada partícula aparece quando a varredura passa por ela), raio r ± w, afasta-se (drift)
    A = f"(v.a0+(v.a1-v.a0)*{R1})"; ae = f"math.max(0,{AGE}-{R1}*v.sweep)"; Rr = f"(v.r+v.w*({R2}-0.5)+v.drift*{ae})"
    pos = [f"(v.fx*math.cos({A})+v.sx*math.sin({A}))*{Rr}", f"(v.fy*math.cos({A})+v.sy*math.sin({A}))*{Rr}+v.rise*{ae}-0.5*v.gy*{ae}*{ae}", f"(v.fz*math.cos({A})+v.sz*math.sin({A}))*{Rr}"]
    tang = [f"(v.sx*math.cos({A})-v.fx*math.sin({A}))", f"(v.sy*math.cos({A})-v.fy*math.sin({A})+0.001)", f"(v.sz*math.cos({A})-v.fz*math.sin({A}))"]
    ft = f"math.min(1,{ae}/v.life)"
    e = effect(ident, add, "v.life+v.sweep", pos, ae, ft, tang)
    c = e["particle_effect"]["components"]["minecraft:particle_appearance_tinting"]["color"]
    c[3] = f"({AGE}<{R1}*v.sweep?0:({c[3]}))"
    return e
def burst(ident, add):
    # direção: azimute aleatório, elevação elo..ehi (graus), achatamento ey; desloca (rad + spd*t)*(1-rj..1)*(1 - drag*t/2vida) (spd < 0 = implosão); viés (kx,ky,kz)
    az, el = f"({R1}*360)", f"(v.elo+(v.ehi-v.elo)*{R2})"
    D = [f"(math.cos({az})*math.cos({el})+v.kx)", f"(math.sin({el})*v.ey+v.ky)", f"(math.sin({az})*math.cos({el})+v.kz)"]
    j = f"(1-v.rj+v.rj*{R3})"
    d = f"(v.rad*{j}+v.spd*{j}*{AGE}*(1-0.5*v.drag*{AGE}/{LT}))"
    pos = [f"{D[0]}*{d}", f"{D[1]}*{d}+v.rise*{AGE}-0.5*v.gy*{AGE}*{AGE}", f"{D[2]}*{d}"]
    return effect(ident, add, "v.life*(0.75+0.25*" + R2 + ")", pos, AGE, f"({AGE}/{LT})", [D[0], f"({D[1]}-v.gy*{AGE}*0.15)", D[2]])

PARTS = {"inf_blade": blade, "inf_arc": arc, "inf_burst": burst}
def write_particles():
    out = []
    for name, f in PARTS.items():
        for add in (False, True):
            fn = name + ("_glow" if add else ""); p = os.path.join(RP, "particles", fn + ".json")
            json.dump(f("etheria:" + fn, add), open(p, "w"), indent=1); out.append(p)
    return out
def write_js():
    p = os.path.join(BP, "scripts", "data", "inftiles.gen.js")
    open(p, "w").write("// GERADO por tools/infusion_fx.py - não edite. Quadros do atlas RP/textures/particle/etheria_infusion.png (8x8 de 32 px).\n"
                       "export const IT = " + json.dumps(TILE, separators=(",", ":")) + ";\n")
    return p

if __name__ == "__main__":
    print(build_atlas()); [print(x) for x in write_particles()]; print(write_js()); print(len(TILES), "quadros")
