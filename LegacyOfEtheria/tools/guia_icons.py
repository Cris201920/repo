# 8.31: ícones PRÓPRIOS (64x64, desenhados por código), itens da hotbar (sk_<id>), item_texture.json e traduções das habilidades dos módulos do guia:
# data/skillmods/guia.js (magias), artes.js (artes de luta) e unicas.js (habilidades únicas), mais os itens dos tomos (data/tomes.js).
# Reprodutível e idempotente.   Uso: python3 tools/guia_icons.py [--sheet arquivo.png]
import json, math, os, random, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP, RP = os.path.join(ROOT, "LegacyOfEtheria_BP"), os.path.join(ROOT, "LegacyOfEtheria_RP")
S = 256; C = S // 2
def mod(n):
    f = f"{BP}/scripts/data/skillmods/{n}.js"
    if not os.path.exists(f): return []
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", f"import('{f}').then(m=>console.log(JSON.stringify(m.default)))"]))["skills"]
# paleta por elemento: (claro, médio, escuro, fundo)
PAL = {"fire": ((255, 244, 170), (255, 138, 30), (190, 34, 10), (62, 14, 8)), "ice": ((240, 255, 255), (120, 210, 255), (40, 110, 200), (10, 32, 66)),
  "water": ((225, 245, 255), (90, 165, 255), (30, 70, 190), (8, 22, 62)), "green": ((235, 255, 150), (130, 225, 50), (50, 120, 20), (16, 40, 10)),
  "light": ((255, 255, 235), (255, 216, 100), (205, 130, 30), (66, 46, 14)), "wind": ((240, 255, 248), (130, 240, 200), (40, 150, 130), (8, 46, 44)),
  "physical": ((255, 250, 225), (240, 190, 100), (150, 92, 36), (46, 30, 18)), "arcane": ((245, 235, 255), (170, 135, 255), (90, 55, 200), (28, 16, 64)),
  "void": ((250, 225, 255), (190, 105, 255), (95, 35, 165), (26, 8, 50)), "blood": ((255, 215, 235), (235, 70, 130), (140, 20, 70), (46, 6, 26)),
  "lightning": ((255, 255, 240), (150, 190, 255), (70, 90, 230), (14, 18, 60)), "shadow": ((215, 180, 255), (120, 60, 190), (52, 16, 96), (12, 4, 24)),
  "earth": ((245, 222, 175), (190, 140, 84), (108, 70, 38), (38, 24, 14)), None: ((250, 245, 255), (200, 190, 235), (110, 95, 160), (24, 20, 44))}
PAL["petal"] = ((255, 245, 250), (255, 150, 200), (200, 60, 130), (60, 14, 40)); PAL["aura"] = ((255, 252, 200), (255, 200, 60), (205, 110, 16), (62, 34, 6)); PAL["ogre"] = ((255, 214, 170), (255, 84, 50), (150, 14, 20), (56, 8, 10))
TINT = {"mg_magma_surge": "fire", "mg_acid_shell": "green", "mg_acid_rain": "green", "bw_five_petals": "petal", "bw_eight_petals": "petal", "bw_ogre_guillotine": "ogre", "bw_ogre_cannon": "ogre", "bw_violent_break": "ogre", "bw_battlewill": "ogre", "bw_diamond_path": "ice", "bw_haze": "wind", "bw_formhide": "arcane"}   # cor do ícone quando difere do elemento
FRAME = {"uncommon": (110, 210, 120), "rare": (95, 150, 255), "epic": (185, 105, 255), "legendary": (255, 185, 50), "mythic": (255, 95, 190)}
RC = {"uncommon": "§a", "rare": "§9", "epic": "§5", "legendary": "§6", "mythic": "§d"}

class Pad:
    """máscaras: o que se desenha em m() vira forma com degradê, contorno e brilho; k() é traço branco de destaque; d() é sombra/entalhe"""
    def __init__(s): s.im = [Image.new("L", (S, S), 0) for _ in range(3)]; s.g = [ImageDraw.Draw(i) for i in s.im]
    def poly(s, pts, l=0, v=255): s.g[l].polygon([tuple(p) for p in pts], fill=v)
    def line(s, pts, w=10, l=0, v=255): s.g[l].line([tuple(p) for p in pts], fill=v, width=int(w), joint="curve"); [s.dot(p[0], p[1], w / 2, l, v) for p in (pts[0], pts[-1])]
    def dot(s, x, y, r, l=0, v=255): s.g[l].ellipse([x - r, y - r, x + r, y + r], fill=v)
    def oval(s, x, y, a, b, l=0, v=255): s.g[l].ellipse([x - a, y - b, x + a, y + b], fill=v)
    def ring(s, x, y, r, w=10, l=0, v=255, ry=None, a0=0, a1=360): ry = ry or r; s.g[l].arc([x - r, y - ry, x + r, y + ry], a0, a1, fill=v, width=int(w))
    def spike(s, x0, y0, x1, y1, w, l=0, v=255):
        d = math.hypot(x1 - x0, y1 - y0) or 1; nx, ny = -(y1 - y0) / d * w / 2, (x1 - x0) / d * w / 2; s.poly([(x0 + nx, y0 + ny), (x1, y1), (x0 - nx, y0 - ny)], l, v)
    def lens(s, x0, y0, x1, y1, w, l=0, v=255):
        d = math.hypot(x1 - x0, y1 - y0) or 1; nx, ny = -(y1 - y0) / d * w / 2, (x1 - x0) / d * w / 2; n = 14
        A = [(x0 + (x1 - x0) * i / n + nx * math.sin(math.pi * i / n), y0 + (y1 - y0) * i / n + ny * math.sin(math.pi * i / n)) for i in range(n + 1)]
        B = [(x0 + (x1 - x0) * i / n - nx * math.sin(math.pi * i / n), y0 + (y1 - y0) * i / n - ny * math.sin(math.pi * i / n)) for i in range(n, -1, -1)]; s.poly(A + B, l, v)
    def star(s, x, y, r, n=4, k=0.25, l=0, v=255, a=-90): s.poly([(x + math.cos(math.radians(a + i * 180 / n)) * r * (1 if i % 2 == 0 else k), y + math.sin(math.radians(a + i * 180 / n)) * r * (1 if i % 2 == 0 else k)) for i in range(2 * n)], l, v)
    def flame(s, x, y, h, l=0, v=255, lean=0):
        w = h * 0.36; P = [(0, 0), (-0.75, -0.12), (-1, -0.38), (-0.72, -0.62), (-0.5, -0.5), (-0.38, -0.8), (0.05 + lean, -1.0), (0.12, -0.72), (0.42, -0.86), (0.5, -0.56), (0.86, -0.6), (1, -0.32), (0.72, -0.1)]
        Q = spline([(x + a * w, y + b * h) for a, b in P]); s.poly(Q, l, v)
    def bolt(s, pts, w=22, l=0, v=255):
        n = len(pts); A, B = [], []
        for i, (x, y) in enumerate(pts):
            a = pts[max(0, i - 1)]; b = pts[min(n - 1, i + 1)]; d = math.hypot(b[0] - a[0], b[1] - a[1]) or 1; k = w / 2 * (1 - i / (n - 0.6)) + 2
            A.append((x - (b[1] - a[1]) / d * k, y + (b[0] - a[0]) / d * k)); B.append((x + (b[1] - a[1]) / d * k, y - (b[0] - a[0]) / d * k))
        s.poly(A + B[::-1], l, v)
    def drop(s, x, y, r, l=0, v=255): s.dot(x, y, r, l, v); s.poly([(x - r * 0.88, y - r * 0.45), (x, y - r * 2.1), (x + r * 0.88, y - r * 0.45)], l, v)
    def shard(s, x, y, h, w, a=0, l=0, v=255):
        c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); R = lambda p: (x + p[0] * c - p[1] * q, y + p[0] * q + p[1] * c)
        s.poly([R((0, -h)), R((w, -h * 0.35)), R((w * 0.6, h * 0.55)), R((0, h)), R((-w * 0.6, h * 0.55)), R((-w, -h * 0.35))], l, v); s.line([R((0, -h * 0.9)), R((0, h * 0.9))], 4, 2, 150); s.line([R((-w, -h * 0.35)), R((0, -h * 0.1)), R((w, -h * 0.35))], 4, 2, 130)
def spline(P, n=6):
    out = []; m = len(P)
    for i in range(m):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % m], P[(i + 2) % m]
        for j in range(n):
            t = j / n; out.append(tuple(0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in (0, 1)))
    return out
def grad(a, b):
    g = Image.new("RGB", (1, S)); [g.putpixel((0, y), tuple(int(a[k] + (b[k] - a[k]) * y / (S - 1)) for k in range(3))) for y in range(S)]; return g.resize((S, S))
RAD = Image.radial_gradient("L").resize((S, S))
def tint(c, m, k=1.0): return Image.merge("RGBA", [Image.new("L", (S, S), v) for v in c] + [m.point(lambda v: int(v * k))])
def render(draw, element, rarity, seed=0, frame="spell"):
    hot, mid, dark, bg = PAL.get(element, PAL[None]); rng = random.Random(seed); p = Pad(); draw(p, rng)
    im = Image.composite(Image.new("RGB", (S, S), tuple(max(0, v // 4) for v in bg)), Image.new("RGB", (S, S), tuple(min(255, int(v * 1.9 + 14)) for v in bg)), RAD).convert("RGBA")
    # raios fracos ao fundo + faíscas (dá volume sem poluir)
    r = Image.new("L", (S, S), 0); g = ImageDraw.Draw(r)
    for i in range(12): a = i * math.pi / 6 + seed; g.polygon([(C, C), (C + 220 * math.cos(a), C + 220 * math.sin(a)), (C + 220 * math.cos(a + 0.16), C + 220 * math.sin(a + 0.16))], fill=34)
    for _ in range(14): x, y, q = rng.randint(24, 232), rng.randint(24, 232), rng.choice((3, 4, 6)); g.ellipse([x - q, y - q, x + q, y + q], fill=120)
    im.alpha_composite(tint(mid, r.filter(ImageFilter.GaussianBlur(2))))
    m, k, d = p.im; sub = ImageChops.subtract(m, d)
    im.alpha_composite(tint(mid, m.filter(ImageFilter.GaussianBlur(26)), 1.0)); im.alpha_composite(tint(hot, m.filter(ImageFilter.GaussianBlur(9)), 0.55))
    im.alpha_composite(tint(tuple(v // 5 for v in dark), m.filter(ImageFilter.MaxFilter(13))))               # contorno escuro
    body = grad(hot, mid); body.paste(grad(mid, dark), (0, 0), ImageChops.offset(m, -10, -14).point(lambda v: 255 - v).filter(ImageFilter.GaussianBlur(7)))   # borda inferior mais escura
    im.paste(body, (0, 0), m); im.alpha_composite(tint(tuple(v // 3 for v in dark), ImageChops.multiply(m, d), 0.85))
    rim = ImageChops.subtract(sub, ImageChops.offset(sub, 5, 7)); im.alpha_composite(tint((255, 255, 255), rim, 0.6))                                         # luz de cima/esquerda
    im.alpha_composite(tint(hot, k.filter(ImageFilter.GaussianBlur(8)))); im.alpha_composite(tint((255, 255, 255), k))
    im = im.resize((64, 64), Image.LANCZOS); f = ImageDraw.Draw(im); c = FRAME.get(rarity, (200, 200, 200)); dk = tuple(v // 3 for v in c)
    f.rectangle([0, 0, 63, 63], outline=dk + (255,), width=1); f.rectangle([1, 1, 62, 62], outline=c + (255,), width=2); f.rectangle([3, 3, 60, 60], outline=dk + (255,), width=1)
    for x, y in ((0, 0), (58, 0), (0, 58), (58, 58)):
        if frame == "art": f.polygon([(x, y), (x + 5, y), (x + 5, y + 5), (x, y + 5)], fill=tuple(min(255, v + 60) for v in c) + (255,))                       # artes: cantos quadrados
        elif frame == "unique": f.ellipse([x - 1, y - 1, x + 6, y + 6], fill=(255, 240, 190, 255), outline=dk + (255,))                                        # únicas: cravos redondos
        else: f.polygon([(x + 2.5, y - 1), (x + 6, y + 2.5), (x + 2.5, y + 6), (x - 1, y + 2.5)], fill=tuple(min(255, v + 60) for v in c) + (255,))            # magias: losangos
    return im

# ------------------------------------------------------------------ peças
def lance(p, x0, y0, x1, y1, w): p.spike(x0 + (x1 - x0) * 0.62, y0 + (y1 - y0) * 0.62, x1, y1, w * 2.1); p.spike(x0 + (x1 - x0) * 0.66, y0 + (y1 - y0) * 0.66, x0, y0, w); p.line([(x0 + (x1 - x0) * 0.35, y0 + (y1 - y0) * 0.35), (x0 + (x1 - x0) * 0.9, y0 + (y1 - y0) * 0.9)], w * 0.22, 1)
def rain(p, n=7, dx=-14, top=40, bot=205, w=13, pts=None):
    for i in range(n): x = 44 + i * 170 / (n - 1); y = top + (i * 53) % 70; p.spike(x, y, x + dx, min(bot, y + 92), w)
def cloud(p, y=70, l=0):
    for x, r in ((70, 26), (102, 38), (142, 42), (182, 28)): p.dot(x, y, r, l)
    p.g[l].rectangle([66, y, 186, y + 27], fill=255)
def ground(p, y=214): p.poly([(26, y), (60, y - 10), (120, y + 2), (180, y - 9), (230, y), (230, 232), (26, 232)])
def hand(p, x, y, s, rot=0, claw=False):
    c, q = math.cos(math.radians(rot)), math.sin(math.radians(rot)); R = lambda a, b: (x + (a * c - b * q) * s, y + (a * q + b * c) * s)
    p.poly(spline([R(-30, 60), R(-34, 10), R(-30, -8), R(30, -8), R(34, 14), R(26, 60)]))
    for i, (fx, L) in enumerate(((-25, 42), (-9, 56), (8, 54), (24, 40))):
        t = R(fx * 1.35, -10 - L); (p.spike(*R(fx, 0), *t, 19 * s) if claw else p.line([R(fx, 0), t], 14 * s)); p.line([R(fx * 1.12, -10 - L * 0.4), R(fx * 0.9, -4)], 3 * s, 2, 140)
    p.line([R(28, 26), R(50, 8), R(56, -14)], 14 * s)
def wall(p, rows, top, bot, rough=0, rng=None):
    h = (bot - top) / rows
    for r in range(rows):
        off = 0 if r % 2 else -24; x = 30
        while x < 226: w = 48 + (r * 13 + int(x)) % 12; a, b = max(30, x + off), min(226, x + off + w - 5); x += w; (b - a > 8) and p.poly([(a, top + r * h + (rough and rng.randint(0, rough))), (b, top + r * h + (rough and rng.randint(0, rough))), (b, top + (r + 1) * h - 5), (a, top + (r + 1) * h - 5)])
def sword(p, x0, y0, x1, y1, w=18):
    d = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / d, (y1 - y0) / d; P = lambda t, k: (x0 + ux * d * t - uy * k, y0 + uy * d * t + ux * k)
    p.poly([P(0.26, w / 2), P(0.88, w / 2), P(1, 0), P(0.88, -w / 2), P(0.26, -w / 2)]); p.line([P(0.24, w * 1.5), P(0.24, -w * 1.5)], w * 0.6); p.line([P(0, 0), P(0.24, 0)], w * 0.55); p.dot(*P(0, 0), w * 0.5); p.line([P(0.3, 0), P(0.92, 0)], w * 0.16, 2, 170)
def shield(p, x, y, s, l=0): p.poly(spline([(x, y - 74 * s), (x + 34 * s, y - 62 * s), (x + 62 * s, y - 60 * s), (x + 58 * s, y + 10 * s), (x, y + 80 * s), (x - 58 * s, y + 10 * s), (x - 62 * s, y - 60 * s), (x - 34 * s, y - 62 * s)]), l)
def skull(p, x, y, s):
    p.oval(x, y - 10 * s, 52 * s, 50 * s); p.g[0].rounded_rectangle([x - 30 * s, y + 16 * s, x + 30 * s, y + 58 * s], int(8 * s), fill=255)
    for q in (-1, 1): p.oval(x + q * 21 * s, y - 2 * s, 14 * s, 16 * s, 2)
    p.poly([(x, y + 14 * s), (x + 8 * s, y + 28 * s), (x - 8 * s, y + 28 * s)], 2); [p.line([(x + i * 12 * s, y + 38 * s), (x + i * 12 * s, y + 58 * s)], 5 * s, 2) for i in (-1, 0, 1)]
def eye(p, x, y, s, slash=False):
    p.poly(spline([(x - 84 * s, y), (x - 40 * s, y - 40 * s), (x, y - 50 * s), (x + 40 * s, y - 40 * s), (x + 84 * s, y), (x + 40 * s, y + 40 * s), (x, y + 50 * s), (x - 40 * s, y + 40 * s)])); p.dot(x, y, 34 * s, 2); p.dot(x, y, 22 * s, 0); p.dot(x, y, 10 * s, 1)
    if slash: p.line([(x - 74 * s, y + 66 * s), (x + 74 * s, y - 66 * s)], 16 * s)
def tornado(p, x=C, top=44, bot=218, w=88, n=6):
    for i in range(n): t = i / (n - 1); r = w * (1 - t) ** 0.8 + 9; y = top + (bot - top) * t; p.ring(x + math.sin(t * 5) * 12, y, r, 15 - 7 * t, 0, 255, r * 0.3, 0 if i % 2 else 150, 330 if i % 2 else 480)
def spiral(p, x, y, r, turns=2.2, w=12, l=0, a0=0): P = [(x + math.cos(a0 + t / 40 * turns * 6.283) * r * t / 40, y + math.sin(a0 + t / 40 * turns * 6.283) * r * t / 40) for t in range(41)]; p.line(P, w, l)
def wing(p, x, y, s, q=1): [p.lens(x, y, x + q * (96 - i * 13) * s, y - (64 - i * 26) * s, 25 * s) for i in range(4)]
def person(p, x, y, s, l=0): p.dot(x, y - 52 * s, 19 * s, l); p.poly([(x - 27 * s, y - 26 * s), (x + 27 * s, y - 26 * s), (x + 19 * s, y + 24 * s), (x + 17 * s, y + 74 * s), (x + 3 * s, y + 74 * s), (x, y + 30 * s), (x - 3 * s, y + 74 * s), (x - 17 * s, y + 74 * s), (x - 19 * s, y + 24 * s)], l)
def arrow(p, x0, y0, x1, y1, w=16, l=0): d = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / d, (y1 - y0) / d; b = (x1 - ux * w * 1.7, y1 - uy * w * 1.7); p.line([(x0, y0), b], w, l); p.poly([(x1, y1), (b[0] - uy * w * 1.4, b[1] + ux * w * 1.4), (b[0] + uy * w * 1.4, b[1] - ux * w * 1.4)], l)
def boom(p, x, y, r, n=9, rng=None): p.poly([(x + math.cos(i * math.pi / n) * r * (1 if i % 2 == 0 else 0.56) * (rng.uniform(0.86, 1.08) if rng else 1), y + math.sin(i * math.pi / n) * r * (1 if i % 2 == 0 else 0.56)) for i in range(2 * n)]); p.star(x, y, r * 0.5, 8, 0.55, 1)
def sun(p, x, y, r, n=12): p.dot(x, y, r); [p.spike(x + math.cos(a) * r * 1.2, y + math.sin(a) * r * 1.2, x + math.cos(a) * r * (2.1 if i % 2 == 0 else 1.7), y + math.sin(a) * r * (2.1 if i % 2 == 0 else 1.7), r * 0.42) for i, a in enumerate([i * 6.283 / n for i in range(n)])]; p.dot(x - r * 0.2, y - r * 0.2, r * 0.45, 1)
def beam(p, w=26): p.line([(30, 206), (214, 58)], w); p.line([(40, 198), (206, 64)], w * 0.38, 1); p.star(214, 58, 38, 4, 0.2, 1)
def cube(p, x, y, r, l=0): a = r * 0.87; p.poly([(x, y - r), (x + a, y - r / 2), (x + a, y + r / 2), (x, y + r), (x - a, y + r / 2), (x - a, y - r / 2)], l); [p.line([(x, y), q], 5, 2, 200) for q in ((x, y + r), (x + a, y - r / 2), (x - a, y - r / 2))]
def orb(p, x, y, r): p.dot(x, y, r); p.ring(x, y, r * 0.76, r * 0.12, 2, 120); p.dot(x - r * 0.3, y - r * 0.32, r * 0.24, 1)
def petals(p, x, y, r, n): [p.lens(x + math.cos(a) * r * 0.16, y + math.sin(a) * r * 0.16, x + math.cos(a) * r, y + math.sin(a) * r, r * 0.46) or p.line([(x + math.cos(a) * r * 0.25, y + math.sin(a) * r * 0.25), (x + math.cos(a) * r * 0.8, y + math.sin(a) * r * 0.8)], 3, 2, 150) for a in [i * 6.283 / n - 1.57 for i in range(n)]]; p.dot(x, y, r * 0.15, 1)
def slash(p, cx=C, cy=C, r=92, w=44, a=-40): c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); A = [(-r + 2 * r * i / 20, -w * math.sin(math.pi * i / 20)) for i in range(21)]; B = [(r - 2 * r * i / 20, -w * 0.32 * math.sin(math.pi * i / 20)) for i in range(21)]; p.poly([(cx + x * c - y * q, cy + x * q + y * c) for x, y in A + B]); p.line([(cx + x * c - (y + 5) * q, cy + x * q + (y + 5) * c) for x, y in A[3:18]], 5, 1)
def zz(p, x, y, s, l=1): p.line([(x, y), (x + 26 * s, y), (x, y + 28 * s), (x + 26 * s, y + 28 * s)], 8 * s, l)
def plus(p, x, y, s, l=0): p.line([(x - s, y), (x + s, y)], s * 0.72, l); p.line([(x, y - s), (x, y + s)], s * 0.72, l)
def horns(p, x, y, s): [p.poly(spline([(x + q * 30 * s, y), (x + q * 58 * s, y - 14 * s), (x + q * 74 * s, y - 62 * s), (x + q * 46 * s, y - 34 * s), (x + q * 14 * s, y - 24 * s)])) for q in (-1, 1)]
def jail(p, n=5): p.ring(C, 62, 74, 14, 0, 255, 20); p.ring(C, 204, 82, 16, 0, 255, 22); [p.line([(C - 70 + i * 140 / (n - 1), 62), (C - 78 + i * 156 / (n - 1), 204)], 15) for i in range(n)]
def fist(p, x, y, s): p.g[0].rounded_rectangle([x - 50 * s, y - 40 * s, x + 46 * s, y + 42 * s], int(18 * s), fill=255); [p.line([(x + (-48 + i * 24) * s, y - 38 * s), (x + (-48 + i * 24) * s, y + 2 * s)], 5 * s, 2, 190) for i in (1, 2, 3)]; p.line([(x - 30 * s, y + 10 * s), (x + 26 * s, y + 10 * s)], 20 * s); p.line([(x - 34 * s, y + 24 * s), (x + 24 * s, y + 24 * s)], 4 * s, 2, 190)

I = {}
def ic(*ids):
    def w(f):
        for i in ids: I[i] = f
        return f
    return w
L = lambda f: f
# FOGO
I["mg_fire_lance"] = lambda p, r: (p.flame(70, 214, 120, lean=0.5), [lance(p, 34 + i * 34, 214 - i * 2 + 6, 142 + i * 34, 48 + i * 22, 22) for i in range(3)])
I["mg_fire_wall"] = lambda p, r: ([p.flame(44 + i * 34, 220, 118 + (i * 37) % 52) for i in range(6)], [p.flame(58 + i * 47, 216, 60, 1, 210) for i in range(4)])
I["mg_fire_storm"] = lambda p, r: (tornado(p, 128, 40, 214, 96, 7), p.flame(62, 224, 76), p.flame(196, 224, 84), p.flame(128, 160, 70, 1, 220))
I["mg_magma_surge"] = lambda p, r: (p.poly(spline([(24, 226), (40, 150), (92, 116), (132, 70), (170, 60), (196, 92), (170, 96), (190, 130), (222, 150), (234, 226)])), p.line([(70, 200), (100, 160), (138, 150), (160, 110)], 10, 1), p.line([(120, 214), (150, 186), (200, 180)], 8, 1), [p.dot(x, y, q) for x, y, q in ((60, 88, 13), (204, 46, 11), (104, 52, 9))])
I["mg_explosion"] = lambda p, r: (boom(p, C, 146, 92, 10, r), p.line([(C, 14), (C, 140)], 9, 1), p.ring(C, 190, 98, 9, 0, 255, 20))
I["mg_chain_explosion"] = lambda p, r: (boom(p, 78, 168, 60, 8, r), boom(p, 160, 142, 52, 8, r), boom(p, 200, 68, 38, 7, r), boom(p, 96, 74, 34, 7, r))
# GELO
I["mg_icicle_rain"] = lambda p, r: [p.shard(x, y, h, h * 0.24, 14) for x, y, h in ((64, 82, 52), (122, 62, 46), (184, 86, 54), (92, 168, 56), (158, 170, 58), (212, 172, 36), (36, 164, 34))]
I["mg_icicle_spear"] = lambda p, r: (p.shard(C, 122, 94, 34), p.shard(76, 182, 46, 17, -24), p.shard(182, 182, 46, 17, 24), ground(p, 220))
I["mg_ice_breaker"] = lambda p, r: (p.shard(150, 106, 104, 30, 45), [p.shard(x, y, h, h * 0.3, a) for x, y, h, a in ((58, 74, 24, -30), (52, 132, 18, 60), (118, 206, 26, 15), (182, 196, 20, -40), (70, 206, 22, 40))], p.star(74, 184, 44, 6, 0.25, 1))
I["mg_ice_wall"] = lambda p, r: ([p.shard(40 + i * 35, 136 + (i * 29) % 24, 88 - (i * 17) % 22, 22) for i in range(6)], ground(p, 218))
# ÁCIDO, SONO, CURA
I["mg_acid_shell"] = lambda p, r: (orb(p, C, 110, 66), p.drop(84, 204, 14), p.drop(128, 222, 18), p.drop(172, 200, 13), p.dot(160, 128, 16, 2, 160), p.dot(110, 144, 10, 2, 160))
I["mg_acid_rain"] = lambda p, r: (cloud(p, 72), [p.drop(x, y, 12) for x, y in ((66, 152), (104, 188), (138, 146), (176, 184), (206, 144))], [p.oval(x, 226, 26, 7) for x in (70, 132, 194)])
I["mg_sleep_mist"] = lambda p, r: (cloud(p, 168), p.dot(104, 78, 46), p.dot(126, 66, 42, 2, 255), zz(p, 160, 56, 1.4), zz(p, 206, 34, 0.8))
I["mg_healing_rain"] = lambda p, r: (cloud(p, 66), [p.drop(x, y, 10) for x, y in ((62, 142), (196, 146), (84, 200), (180, 204))], plus(p, C, 168, 40), plus(p, C, 168, 22, 1))
I["mg_antidote"] = lambda p, r: (p.poly([(108, 40), (148, 40), (148, 96), (196, 196), (178, 222), (78, 222), (60, 196), (108, 96)]), p.g[0].rounded_rectangle([98, 28, 158, 48], 8, fill=255), p.poly([(84, 160), (172, 160), (186, 194), (174, 212), (82, 212), (70, 194)], 2, 110), plus(p, C, 182, 20, 1))
I["mg_full_recovery"] = lambda p, r: (p.ring(C, 52, 58, 12, 0, 255, 16), p.dot(94, 118, 36), p.dot(162, 118, 36), p.poly([(60, 130), (128, 216), (196, 130), (162, 104), (94, 104)]), plus(p, C, 140, 26, 1))
I["mg_healthcare"] = lambda p, r: (p.lens(60, 208, 196, 76, 88), p.line([(66, 204), (186, 84)], 8, 2, 170), [p.line([(100 + i * 26, 168 - i * 26), (104 + i * 26 + 34, 170 - i * 26)], 5, 2, 150) for i in range(3)], plus(p, 72, 82, 26))
# REFORÇO
I["mg_agility"] = lambda p, r: (p.poly([(74, 60), (122, 60), (126, 142), (206, 168), (212, 204), (70, 204)]), p.line([(70, 186), (210, 188)], 6, 2, 170), wing(p, 84, 112, 0.72, -1), [p.line([(24, y), (56, y)], 8, 1) for y in (150, 176, 200)])
I["mg_strength"] = lambda p, r: (p.poly(spline([(40, 206), (56, 130), (100, 116), (122, 128), (150, 60), (184, 40), (206, 62), (188, 92), (196, 150), (160, 204), (96, 222)])), p.line([(112, 150), (150, 142), (170, 112)], 7, 2, 170), arrow(p, 62, 96, 62, 34, 16))
I["mg_protection"] = lambda p, r: (shield(p, C, 124, 1.25), shield(p, C, 122, 0.82, 2), shield(p, C, 122, 0.66), p.line([(C, 76), (C, 168)], 8, 1), p.line([(94, 104), (162, 104)], 8, 1))
I["mg_reinforcement"] = lambda p, r: (p.poly([(40, 126), (170, 126), (214, 112), (196, 152), (150, 164), (150, 188), (178, 214), (72, 214), (100, 188), (100, 164), (62, 150)]), p.line([(104, 96), (190, 34)], 14), p.poly([(72, 60), (108, 34), (132, 70), (96, 98)]), p.star(134, 112, 34, 6, 0.25, 1))
I["mg_wind_protection"] = lambda p, r: (shield(p, C, 126, 0.86), [p.ring(C, C, 100, 12, 0, 255, 100, a, a + 78) for a in (20, 140, 260)], spiral(p, C, 122, 34, 1.6, 9, 1))
I["mg_anti_shock"] = lambda p, r: (p.ring(C, 210, 100, 14, 0, 255, 104, 180, 360), fist(p, C, 140, 0.8), p.line([(56, 76), (200, 206)], 14, 1), p.line([(28, 212), (228, 212)], 10))
I["mg_anti_magic"] = lambda p, r: (p.ring(C, C, 94, 14), p.star(C, C, 72, 6, 0.55), p.star(C, C, 40, 6, 0.55, 2), p.line([(58, 58), (198, 198)], 16, 1))
# GRAVIDADE, MENTE
I["mg_lighten"] = lambda p, r: ([p.lens(C - 6 + q * i * 9, 214 - i * 26, C + q * (56 - i * 3), 152 - i * 24, 24) for i in range(5) for q in (-1, 1)], p.line([(C, 226), (C, 48)], 7), arrow(p, 44, 120, 44, 44, 14, 1), arrow(p, 212, 120, 212, 44, 14, 1))
I["mg_grav_burden"] = lambda p, r: (p.ring(C, 62, 24, 12), p.poly([(92, 84), (164, 84), (214, 214), (42, 214)]), arrow(p, C, 108, C, 200, 18, 1), [p.line([(20 + q * 216, 90), (20 + q * 216, 190)], 8) for q in (0, 1)])
I["mg_float"] = lambda p, r: (person(p, C, 112, 0.92), [p.ring(C, 196 + i * 14, 70 - i * 18, 8, 0, 255, 14) for i in range(3)], arrow(p, 48, 150, 48, 60, 14, 1), arrow(p, 208, 150, 208, 60, 14, 1))
I["mg_confusion"] = lambda p, r: (spiral(p, C, C, 96, 3, 15), p.star(56, 52, 24, 4, 0.3, 1), p.star(206, 66, 18, 4, 0.3, 1), p.star(196, 206, 22, 4, 0.3, 1))
I["mg_invisible"] = lambda p, r: (person(p, C, 130, 1.12), [p.line([(40, 60 + i * 30), (216, 60 + i * 30)], 8, 2, 255) for i in range(6)], p.star(196, 58, 26, 4, 0.25, 1))
I["mg_dominate"] = lambda p, r: (p.oval(C, 146, 62, 66), [p.oval(C + q * 24, 146, 14, 17, 2) or p.dot(C + q * 24, 146, 6, 1) for q in (-1, 1)], horns(p, C, 104, 0.9), [p.line([(C + i * 34, 0), (C + i * 26, 88)], 4, 1) for i in (-1, 0, 1)], p.line([(100, 184), (156, 184)], 7, 2))
I["mg_mental_crush"] = lambda p, r: (p.poly(spline([(60, 200), (54, 140), (44, 104), (74, 56), (130, 42), (186, 62), (206, 112), (194, 150), (168, 160), (164, 200)])), p.line([(124, 40), (112, 80), (140, 104), (118, 138), (138, 168)], 10, 1), [p.spike(x0, y0, x1, y1, 26) for x0, y0, x1, y1 in ((14, 60, 58, 92), (242, 60, 200, 92), (128, 246, 118, 206))])
I["mg_hypnos"] = lambda p, r: (p.dot(108, 116, 76), p.dot(142, 100, 66, 2, 255), zz(p, 128, 92, 1.7), zz(p, 188, 52, 1.1), p.star(178, 184, 20, 4, 0.25, 1), p.star(56, 214, 14, 4, 0.25, 1))
# RAIO
B1 = [(150, 16), (104, 96), (148, 106), (96, 176), (134, 184), (102, 240)]
I["mg_thunder"] = lambda p, r: (cloud(p, 58), p.bolt([(140, 82), (108, 136), (150, 146), (112, 226)], 40), p.bolt([(140, 86), (112, 136), (146, 146), (114, 214)], 14, 1), p.ring(112, 222, 70, 10, 0, 255, 14))
I["mg_thunder_lance"] = lambda p, r: [(p.bolt([(30 + i * 36, 218 - i * 6), (78 + i * 34, 150 - i * 8), (92 + i * 34, 168 - i * 12), (150 + i * 32, 74 - i * 8)][::-1], 26), lance(p, 60 + i * 36, 180 - i * 4, 160 + i * 28, 56 + i * 10, 14)) for i in range(3)]
I["mg_thunder_orb"] = lambda p, r: (orb(p, C, 116, 54), [p.bolt([(C + math.cos(a) * 48, 116 + math.sin(a) * 48), (C + math.cos(a + 0.2) * 74, 116 + math.sin(a + 0.2) * 74), (C + math.cos(a - 0.1) * 82, 116 + math.sin(a - 0.1) * 82), (C + math.cos(a + 0.05) * 116, 116 + math.sin(a + 0.05) * 112)], 17) for a in (0.4, 1.57, 2.75, 3.9, 5.5)], p.ring(C, 116, 38, 7, 1, 255, 38, 200, 330))
I["mg_thunder_blast"] = lambda p, r: (beam(p, 44), p.bolt([(34, 170), (80, 126), (92, 148), (140, 84), (152, 108), (196, 40)][::-1], 18), p.bolt([(76, 226), (124, 172), (134, 196), (184, 132), (196, 150), (234, 96)][::-1], 18))
# LUZ
I["mg_solar_wave"] = lambda p, r: (sun(p, 62, C, 26, 10), [p.ring(50, C, 76 + i * 38, 17 - i * 3, 0, 255, 76 + i * 38, -48, 48) for i in range(3)])
I["mg_solar_beam"] = lambda p, r: (beam(p, 30), sun(p, 52, 190, 26, 12))
I["mg_solar_rain"] = lambda p, r: (sun(p, C, 40, 24, 12), [arrow(p, x + 14, y, x, y + 76, 12) for x, y in ((56, 92), (104, 120), (150, 90), (198, 112), (76, 164), (170, 166))])
I["mg_solar_flare"] = lambda p, r: (sun(p, C, C, 46, 16), p.ring(C, C, 104, 9))
# TREVAS
I["mg_darkness"] = lambda p, r: (eye(p, C, 128, 1.1, True), [p.dot(x, y, q) for x, y, q in ((50, 60, 18), (206, 194, 18), (78, 44, 11))])
I["mg_dark_cube"] = lambda p, r: (cube(p, C, 128, 86), p.ring(C, 128, 112, 7, 0, 255, 30), p.star(C, 128, 30, 4, 0.22, 1))
I["mg_shadow_bind"] = lambda p, r: (person(p, C, 118, 0.94), [p.line([(C + q * 96, 224), (C + q * 70, 170), (C - q * 30, 146), (C + q * 34, 104)], 12) for q in (-1, 1)], p.oval(C, 222, 100, 16), p.ring(C, 126, 40, 8, 1, 255, 14))
I["mg_dark_cannon"] = lambda p, r: (p.line([(24, 200), (150, 104)], 60), orb(p, 168, 92, 56), p.dot(168, 92, 34, 2, 255), p.star(168, 92, 26, 4, 0.2, 1), p.line([(30, 190), (112, 128)], 10, 1))
I["mg_true_darkness"] = lambda p, r: (p.dot(C, C, 70), p.dot(C, C, 56, 2, 255), [p.spike(C + math.cos(a) * 76, C + math.sin(a) * 76, C + math.cos(a + 0.5) * 118, C + math.sin(a + 0.5) * 118, 30) for a in [i * 0.785 for i in range(8)]], p.ring(C, C, 66, 7, 1))
I["mg_lesser_undead"] = lambda p, r: (skull(p, C, 116, 1.15), ground(p, 220))
I["mg_greater_undead"] = lambda p, r: (skull(p, C, 124, 1.05), horns(p, C, 90, 1.0), sword(p, 34, 226, 60, 30, 14), sword(p, 222, 226, 196, 30, 14))
I["mg_curse"] = lambda p, r: (skull(p, C, 104, 0.9), [p.poly(spline([(60 + i * 46, 236), (44 + i * 46, 206), (66 + i * 46, 184), (56 + i * 46, 160), (80 + i * 46, 186), (74 + i * 46, 210)])) for i in range(4)], p.dot(107, 102, 5, 1), p.dot(149, 102, 5, 1))
I["mg_curse_bind"] = lambda p, r: (hand(p, C, 146, 0.98, 0, True), hand(p, 52, 196, 0.56, -18, True), hand(p, 204, 196, 0.56, 18, True))
# TERRA
I["mg_stone_shot"] = lambda p, r: [p.shard(104 + math.cos(a) * 62, 176 + math.sin(a) * 108, 40, 14, math.degrees(a) + 90) for a in (-0.15, -0.55, -1.0, -1.45, -1.9)] and p.star(66, 206, 34, 6, 0.3, 1)
I["mg_mud_spears"] = lambda p, r: ([p.spike(x, 222, x + d, y, 40) for x, d, y in ((54, -22, 96), (96, -6, 48), (142, 10, 36), (184, 22, 74), (214, 26, 124))], ground(p, 216))
I["mg_mud_hand"] = lambda p, r: (hand(p, C, 146, 1.12), ground(p, 210), p.dot(60, 176, 9), p.dot(204, 170, 11))
I["mg_earth_wall"] = lambda p, r: wall(p, 5, 58, 222, 8, r)
I["mg_earth_jail"] = lambda p, r: jail(p)
I["mg_earth_spikes"] = lambda p, r: (p.poly([(74, 220), (104, 108), (124, 34), (150, 104), (184, 220)]), p.line([(126, 44), (134, 130), (120, 216)], 7, 2, 170), ground(p, 214), arrow(p, 48, 150, 48, 70, 14, 1), arrow(p, 210, 150, 210, 70, 14, 1))
I["mg_earth_storm"] = lambda p, r: (tornado(p, C, 44, 216, 98, 6), [p.poly([(x - q, y), (x, y - q), (x + q, y - q * 0.3), (x + q * 0.6, y + q)]) for x, y, q in ((44, 158, 17), (208, 168, 19), (76, 206, 13), (190, 118, 12))])
# VENTO E ESPAÇO
I["mg_airflow_shut"] = lambda p, r: (p.ring(C, C, 96, 12), [arrow(p, C + math.cos(a) * 88, C + math.sin(a) * 88, C + math.cos(a) * 28, C + math.sin(a) * 28, 14) for a in (0.785, 2.356, 3.927, 5.498)], p.dot(C, C, 14, 1))
I["mg_tornado_blade"] = lambda p, r: (tornado(p, C, 48, 220, 78, 6), slash(p, 74, 92, 62, 28, -50), slash(p, 188, 150, 58, 26, 130))
I["mg_aerial_blade"] = lambda p, r: (slash(p, C, 146, 112, 74, 0), slash(p, C, 206, 84, 40, 0), p.star(C, 50, 26, 4, 0.2, 1))
I["mg_wind_gust"] = lambda p, r: [(p.line([(28, y), (x, y)], 15), p.ring(x, y - q * 20, 20, 15, 0, 255, 20, *((-90, 90) if q > 0 else (-90, 90)))) for y, x, q in ((104, 176, 1), (142, 200, -1), (182, 142, -1))]
I["mg_flight"] = lambda p, r: (wing(p, 116, 160, 1.02, -1), wing(p, 140, 160, 1.02, 1), arrow(p, C, 214, C, 66, 16, 1))
I["mg_gate"] = lambda p, r: (p.ring(C, 126, 66, 18, 0, 255, 100), p.oval(C, 126, 50, 84, 0, 150), spiral(p, C, 126, 46, 2, 9, 1), [p.star(C + math.cos(a) * 66, 126 + math.sin(a) * 100, 16, 4, 0.3, 1) for a in (0.8, 2.3, 3.9, 5.5)])
# ARTES DE LUTA
I["bw_earthshatter_kick"] = lambda p, r: (p.poly([(96, 26), (146, 26), (150, 126), (206, 148), (210, 178), (92, 178)]), ground(p, 204), p.line([(120, 184), (100, 204), (124, 214), (104, 234)], 8, 2), [p.spike(x, 206, x + d, 156, 26) for x, d in ((50, -14), (226, 8))])
I["bw_aura_slash"] = lambda p, r: slash(p, C, 140, 108, 72, -38)
I["bw_heavy_slash"] = lambda p, r: (sword(p, 196, 34, 96, 196, 30), p.star(90, 206, 52, 8, 0.35, 1), ground(p, 220))
I["bw_aura_sword"] = lambda p, r: (p.flame(C + 6, 224, 196), sword(p, 78, 218, 186, 36, 26), p.line([(112, 160), (178, 50)], 6, 1))
I["bw_five_petals"] = lambda p, r: petals(p, C, 130, 100, 5)
I["bw_eight_petals"] = lambda p, r: (petals(p, C, C, 104, 8), p.ring(C, C, 44, 5, 2, 150))
I["bw_ogre_guillotine"] = lambda p, r: (p.poly([(60, 44), (196, 44), (196, 120), (60, 172)]), p.line([(64, 160), (194, 112)], 9, 1), p.line([(44, 24), (44, 226)], 12), p.line([(212, 24), (212, 226)], 12), horns(p, C, 236, 0.7))
I["bw_magic_bullet"] = lambda p, r: (orb(p, 168, 92, 40), [p.spike(140 - i * 8 + d, 120 + i * 6 + d, 44 + i * 4 + d * 2, 214 - i * 2 + d * 0.4, 26 - i * 6) for i, d in ((0, 0), (1, 24), (1, -26))])
I["bw_max_bullet"] = lambda p, r: (orb(p, 146, 110, 72), [p.spike(96 + d, 156 + d, 26 + d * 1.2, 230 + d * 0.3, 34) for d in (-26, 0, 26)], p.ring(146, 110, 92, 8, 0, 255, 92, -120, 60))
I["bw_ogre_cannon"] = lambda p, r: (slash(p, 150, 118, 96, 84, 52), sword(p, 34, 224, 118, 140, 20), p.line([(150, 60), (222, 32)], 7, 1), p.line([(186, 128), (236, 116)], 7, 1))
I["bw_death_march"] = lambda p, r: ([orb(p, C + math.cos(a) * 82, 74 + math.sin(a) * 34, 17) for a in [i * 6.283 / 8 for i in range(8)]], [p.spike(x, 124, x + d, 216, 14) for x, d in ((62, -10), (106, -2), (150, 4), (194, 10))], person(p, C, 176, 0.5))
I["bw_elephant_stampede"] = lambda p, r: (p.dot(C, 128, 30), [(orb(p, C + math.cos(a) * 92, C + math.sin(a) * 92, 19), p.spike(C + math.cos(a) * 74, C + math.sin(a) * 74, C + math.cos(a) * 40, C + math.sin(a) * 40, 20)) for a in [i * 6.283 / 8 for i in range(8)]])
I["bw_eight_palms"] = lambda p, r: (hand(p, C, 142, 1.05), p.ring(C, 150, 98, 9), p.dot(C, 154, 14, 1))
I["bw_diamond_path"] = lambda p, r: (p.poly([(64, 82), (96, 44), (160, 44), (192, 82), (C, 216)]), [p.line(q, 5, 2, 170) for q in ([(64, 82), (192, 82)], [(96, 44), (106, 82), (C, 216)], [(160, 44), (150, 82), (C, 216)], [(C, 44), (106, 82)], [(C, 44), (150, 82)])], p.star(92, 66, 22, 4, 0.2, 1))
I["bw_haze"] = lambda p, r: (person(p, 104, 130, 0.9), person(p, 160, 130, 0.9), p.poly([(120, 30), (146, 30), (146, 220), (120, 220)], 2, 180), [p.line([(24, y), (232, y)], 9, 2, 200) for y in (92, 146, 196)])
I["bw_aura_shield"] = lambda p, r: (p.poly([(C + math.cos(math.radians(60 * i - 90)) * 100, C + math.sin(math.radians(60 * i - 90)) * 100) for i in range(6)]), [p.line([(C + math.cos(math.radians(60 * i - 90)) * 98, C + math.sin(math.radians(60 * i - 90)) * 98), (C, C)], 6, 2, 160) for i in range(6)], p.star(C, C, 44, 4, 0.25, 1))
I["bw_battlewill"] = lambda p, r: (p.flame(C, 222, 190), fist(p, C, 158, 0.72), p.flame(C, 118, 60, 1, 230))
I["bw_instant_move"] = lambda p, r: (person(p, 178, 128, 1.0), [person(p, 178 - i * 40, 128, 1.0 - i * 0.05, 0) for i in ()], [p.line([(24, y), (24 + w, y)], 10) for y, w in ((72, 100), (104, 120), (136, 92), (168, 116), (198, 84))])
I["bw_formhide"] = lambda p, r: (p.poly(spline([(C, 28), (184, 74), (196, 150), (214, 226), (42, 226), (60, 150), (72, 74)])), p.oval(C, 108, 38, 44, 2), p.dot(112, 108, 7, 1), p.dot(144, 108, 7, 1))
I["bw_violent_break"] = lambda p, r: (boom(p, C, 124, 108, 11, r), person(p, C, 134, 0.86, 2), p.flame(C, 226, 60))
I["bw_air_flight"] = lambda p, r: (person(p, C, 92, 0.86), p.flame(108, 0, 0) if False else p.poly([(94, 160), (C, 244), (162, 160), (C, 186)]), p.line([(C, 168), (C, 220)], 9, 1), [p.line([(x, 176), (x, 226)], 9) for x in (52, 204)], [p.line([(x, 112), (x, 150)], 8) for x in (36, 220)])

exec(open(os.path.join(ROOT, "tools/guia_icons_uni.py"), encoding="utf8").read()) if os.path.exists(os.path.join(ROOT, "tools/guia_icons_uni.py")) else None

def main():
    itx_p = os.path.join(RP, "textures/item_texture.json"); itx = json.load(open(itx_p, encoding="utf8"))
    langs = {f: open(os.path.join(RP, "texts", f), encoding="utf8").read() for f in ("pt_BR.lang", "en_US.lang")}; made = []
    for name, frame in (("guia", "spell"), ("artes", "art"), ("unicas", "unique")):
        for n, sk in enumerate(mod(name)):
            sid = sk["id"]
            if sid not in I: print("SEM ÍCONE:", sid); continue
            im = render(I[sid], TINT.get(sid, "aura" if frame == "art" and sk.get("element") == "physical" else sk.get("element")), sk["rarity"], n, frame); made.append((sid, im))
            im.save(os.path.join(RP, f"textures/ui/etheria/skill_{sid}.png"), optimize=True); im.save(os.path.join(RP, f"textures/items/etheria_sk_{sid}.png"), optimize=True)
            itx["texture_data"][f"etheria_sk_{sid}"] = {"textures": f"textures/items/etheria_sk_{sid}"}
            if sk.get("type") != "active": continue
            comp = {"minecraft:icon": {"textures": {"default": f"etheria_sk_{sid}"}}, "minecraft:display_name": {"value": f"{RC.get(sk['rarity'], '§b')}{sk['name']}"},
                    "minecraft:max_stack_size": 1, "minecraft:cooldown": {"category": f"etheria_cd_{sid}", "duration": 0.05}}
            if sk["rarity"] in ("legendary", "mythic"): comp["minecraft:glint"] = True
            item = {"format_version": "1.21.60", "minecraft:item": {"description": {"identifier": f"etheria:sk_{sid}", "menu_category": {"category": "none"}}, "components": comp}}
            json.dump(item, open(os.path.join(BP, f"items/sk_{sid}.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
            for f in langs:
                key = f"item.etheria:sk_{sid}="
                if key not in langs[f]: langs[f] = langs[f].rstrip("\n") + "\n" + key + sk["name"] + "\n"
    json.dump(itx, open(itx_p, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    for f, txt in langs.items(): open(os.path.join(RP, "texts", f), "w", encoding="utf8").write(txt)
    print("ícones do guia:", len(made))
    if "--sheet" in sys.argv:
        W = 12; k = 100; sh = Image.new("RGBA", (W * k, ((len(made) + W - 1) // W) * k), (30, 30, 36, 255))
        for i, (sid, im) in enumerate(made): sh.paste(im.resize((92, 92), Image.NEAREST), ((i % W) * k + 4, (i // W) * k + 4))
        sh.save(sys.argv[sys.argv.index("--sheet") + 1])
if __name__ == "__main__": main()
