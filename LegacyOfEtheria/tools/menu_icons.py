# 8.32: ÍCONES DOS MENUS (64x64): um desenho para cada botão, feito por código em 512 px e reduzido. Cada peça é um polígono com cor; o relevo sai do desfoque da
# máscara (borda inclinada), com luz de cima à esquerda, brilho especular, contorno escuro e halo na cor do ícone. Nada é copiado de jogo/mod.
# Uso (de LegacyOfEtheria/): python3 tools/menu_icons.py [--sheet folha.png]
import math, os, sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, "LegacyOfEtheria_RP/textures/ui/etheria"); S, N = 64, 512; U = N / 100
GOLD, SILVER, STEEL, RED, BLUE, CYAN, GREEN, PURPLE, WHITE, WOOD, DARK, ORANGE, PINK, PAPER = (255, 196, 64), (222, 230, 245), (138, 156, 190), (230, 58, 66), (70, 128, 255), (80, 220, 250), (92, 214, 104), (168, 92, 255), (250, 252, 255), (156, 98, 52), (44, 52, 78), (255, 138, 44), (255, 124, 190), (240, 220, 172)
class Ic:
    def __init__(s, glow): s.glow = glow; s.L = []
    def part(s, col, draw, depth=5.0, spec=.55, flat=False):
        m = Image.new("L", (N, N), 0); draw(ImageDraw.Draw(m)); s.L.append((m, col, depth, spec, flat)); return s
    def cut(s, draw):   # abre um buraco na última peça
        m, c, d, sp, f = s.L[-1]; h = Image.new("L", (N, N), 0); draw(ImageDraw.Draw(h)); s.L[-1] = (ImageChops.subtract(m, h), c, d, sp, f); return s
    def turn(s, deg, c=(50, 50)): m, *r = s.L[-1]; s.L[-1] = (m.rotate(deg, Image.BICUBIC, center=(c[0] * U, c[1] * U)), *r); return s
    def poly(s, col, pts, **k): return s.part(col, lambda d: d.polygon([(x * U, y * U) for x, y in pts], fill=255), **k)
    def disc(s, col, x, y, r, ry=None, **k): ry = ry or r; return s.part(col, lambda d: d.ellipse([(x - r) * U, (y - ry) * U, (x + r) * U, (y + ry) * U], fill=255), **k)
    def ring(s, col, x, y, r, w, ry=None, **k): ry = ry or r; return s.part(col, lambda d: d.ellipse([(x - r) * U, (y - ry) * U, (x + r) * U, (y + ry) * U], outline=255, width=int(w * U)), **k)
    def box(s, col, x0, y0, x1, y1, r=2, **k): return s.part(col, lambda d: d.rounded_rectangle([x0 * U, y0 * U, x1 * U, y1 * U], r * U, fill=255), **k)
    def line(s, col, pts, w, **k):
        def f(d):
            q = [(x * U, y * U) for x, y in pts]; d.line(q, fill=255, width=int(w * U), joint="curve")
            for x, y in (q[0], q[-1]): d.ellipse([x - w * U / 2, y - w * U / 2, x + w * U / 2, y + w * U / 2], fill=255)
        return s.part(col, f, **k)
    def arc(s, col, x, y, r, a0, a1, w, ry=None, **k): ry = ry or r; return s.line(col, [(x + r * math.cos(math.radians(a)), y + ry * math.sin(math.radians(a))) for a in np.linspace(a0, a1, 40)], w, **k)
    def hole(s, *pts): return s.cut(lambda d: d.polygon([(x * U, y * U) for x, y in pts], fill=255))
    def hdisc(s, x, y, r): return s.cut(lambda d: d.ellipse([(x - r) * U, (y - r) * U, (x + r) * U, (y + r) * U], fill=255))
    def done(s, big=False):
        al = Image.new("L", (N, N), 0); rgb = np.zeros((N, N, 3)); yy = np.mgrid[0:N, 0:N][0] / N
        for m, col, dep, spec, flat in s.L:
            a = np.asarray(m, float) / 255; c = np.array(col, float)
            if flat: px = np.broadcast_to(c, (N, N, 3))
            else:
                h = (np.asarray(m.filter(ImageFilter.GaussianBlur(dep * U * .55)), float) + np.asarray(m.filter(ImageFilter.GaussianBlur(dep * U * .22)), float)) / 510; gy, gx = np.gradient(h * dep * U * 1.5); nz = 1 / np.sqrt(gx * gx + gy * gy + 1); nx, ny = -gx * nz, -gy * nz
                dif = np.clip(nx * -.5 + ny * -.62 + nz * .6, 0, 1); sp = np.clip(nx * -.36 + ny * -.5 + nz * .79, 0, 1) ** 26 * spec; ys = np.where(a.max(1) > .1)[0]; t = np.clip((yy - ys[0] / N) / max((ys[-1] - ys[0]) / N, .01), 0, 1)
                px = c * (.42 + .95 * dif)[..., None] * (1.14 - .36 * t)[..., None] + 255 * sp[..., None] + np.array([12, 16, 40]) * t[..., None]
                e = np.asarray(m.filter(ImageFilter.GaussianBlur(U * 1.1)), float) / 255; px = px * np.clip(.35 + (e - .5) * 2.6, .35, 1)[..., None]
            rgb = rgb * (1 - a[..., None]) + px * a[..., None]; al = ImageChops.lighter(al, m)
        a = np.asarray(al, float) / 255; ol = np.asarray(al.filter(ImageFilter.MaxFilter(int(3.1 * U) | 1)).filter(ImageFilter.GaussianBlur(U * .5)), float) / 255; gl = np.asarray(al.filter(ImageFilter.GaussianBlur(U * 7)), float) / 255 * .75
        out = np.zeros((N, N, 4)); out[..., :3] = s.glow; out[..., 3] = gl; k = np.array([9, 12, 26.])
        o3 = ol + out[..., 3] * (1 - ol); out[..., :3] = np.where(o3[..., None] > 0, (k * ol[..., None] + out[..., :3] * (out[..., 3] * (1 - ol))[..., None]) / np.maximum(o3, 1e-6)[..., None], 0); out[..., 3] = o3
        out[..., :3] = rgb * a[..., None] + out[..., :3] * (1 - a[..., None]); out[..., 3] = a + out[..., 3] * (1 - a); out[..., 3] *= 255
        im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")
        if big: return im
        q = im.convert("RGBa").resize((S, S), Image.LANCZOS).convert("RGBA"); u = q.filter(ImageFilter.UnsharpMask(.7, 60, 2)); u.putalpha(q.getchannel("A")); return u
def star(x, y, r, r2, n=4, a0=-90): return [(x + (r if i % 2 == 0 else r2) * math.cos(math.radians(a0 + 180 / n * i)), y + (r if i % 2 == 0 else r2) * math.sin(math.radians(a0 + 180 / n * i))) for i in range(2 * n)]
SHIELD = [(50, 10), (82, 20), (80, 52), (68, 74), (50, 90), (32, 74), (20, 52), (18, 20)]
def grow(p, k, c=(50, 48)): return [(c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k) for x, y in p]
def sword(i, deg, blade=SILVER, hilt=GOLD, gem=RED, c=(50, 50)):
    for col, pts in ((blade, [(46, 14), (50, 5), (54, 14), (54, 66), (46, 66)]), (hilt, [(35, 64), (65, 64), (67, 70), (33, 70)]), (WOOD, [(47, 70), (53, 70), (53, 86), (47, 86)])): i.poly(col, pts, depth=3).turn(deg, c)
    i.disc(gem, 50, 89, 4, depth=3).turn(deg, c); return i
def person(i, col, x, y, k): i.disc(col, x, y - 12 * k, 9 * k); i.poly(col, [(x - 17 * k, y + 20 * k), (x - 14 * k, y + 4 * k), (x - 6 * k, y - 1 * k), (x + 6 * k, y - 1 * k), (x + 14 * k, y + 4 * k), (x + 17 * k, y + 20 * k)]); return i
def tower(i, x0, x1, y, col, roof): w = x1 - x0; i.box(col, x0, y, x1, 88, 0); i.poly(roof, [(x0 - 3, y), ((x0 + x1) / 2, y - w * 1.15), (x1 + 3, y)]); return i
def flame(i, x, y, k, a=ORANGE, b=(255, 226, 110)): i.poly(a, [(x + k * u, y + k * v) for u, v in ((0, -30), (9, -16), (8, -7), (15, -14), (19, 2), (15, 16), (6, 22), (-6, 22), (-15, 16), (-19, 1), (-13, -12), (-8, -4), (-7, -17))]); i.poly(b, [(x + k * u, y + k * v) for u, v in ((1, -10), (8, 4), (8, 14), (0, 20), (-8, 14), (-8, 3))], depth=3); return i
D = {}
def ic(name, glow): 
    def w(f): i = Ic(glow); f(i); D[name] = i; return f
    return w
@ic("menu_status", BLUE)
def _(i): i.poly(GOLD, SHIELD); i.poly(BLUE, grow(SHIELD, .8), depth=6); i.poly(WHITE, star(50, 46, 22, 7), depth=4)
@ic("menu_skills", PURPLE)
def _(i): i.ring(PURPLE, 50, 50, 40, 5, ry=17).turn(28); i.ring(CYAN, 50, 50, 40, 5, ry=17).turn(-28); i.poly(WHITE, star(50, 50, 33, 9), depth=6); i.disc(PURPLE, 50, 50, 7)
@ic("menu_inventory", ORANGE)
def _(i): i.arc(WOOD, 50, 26, 12, 180, 360, 6); i.box((176, 112, 58), 18, 24, 82, 88, 14); i.box((206, 140, 78), 18, 24, 82, 52, 12); i.box(WOOD, 27, 60, 73, 82, 5); i.box(GOLD, 42, 44, 58, 62, 3); i.disc(DARK, 50, 53, 3, flat=True)
@ic("menu_quests", GOLD)
def _(i): i.box(PAPER, 24, 14, 76, 86, 3); i.box((222, 190, 130), 16, 9, 84, 22, 6); i.box((222, 190, 130), 16, 78, 84, 91, 6); i.poly(RED, [(46, 30), (54, 30), (53, 56), (47, 56)], depth=3); i.disc(RED, 50, 65, 4.6, depth=3)
@ic("menu_race", GREEN)
def _(i): i.line(GREEN, [(50, 90), (50, 60), (28, 40)], 7); i.line(GREEN, [(50, 60), (72, 40)], 7); i.line(GREEN, [(50, 60), (50, 24)], 7); i.disc(CYAN, 27, 36, 12); i.disc(PURPLE, 73, 36, 12); i.poly(GOLD, star(50, 20, 19, 9, 5), depth=4); i.disc(WHITE, 50, 88, 8)
@ic("menu_class", RED)
def _(i): sword(i, 42); sword(i, -42, gem=BLUE)
@ic("menu_guild", BLUE)
def _(i): i.line(WOOD, [(22, 8), (22, 94)], 6); i.disc(GOLD, 22, 8, 6); i.poly(BLUE, [(26, 14), (86, 14), (86, 62), (72, 54), (56, 72), (40, 58), (26, 68)], depth=5); i.poly(GOLD, star(56, 36, 17, 7, 5), depth=4)
@ic("menu_world", CYAN)
def _(i): i.disc((50, 120, 235), 50, 50, 38, depth=16); i.poly(GREEN, [(30, 22), (48, 17), (54, 28), (44, 38), (48, 48), (36, 56), (24, 46), (18, 38)], depth=4); i.poly(GREEN, [(60, 40), (76, 34), (84, 50), (76, 70), (62, 78), (56, 62)], depth=4); i.ring(GOLD, 50, 50, 46, 4, ry=14).turn(-24)
@ic("menu_altar", PURPLE)
def _(i): i.poly(STEEL, [(20, 74), (80, 74), (88, 92), (12, 92)]); i.box(SILVER, 26, 62, 74, 76, 2); i.ring(PURPLE, 50, 46, 30, 4, ry=9); flame(i, 50, 38, 1.15, PURPLE, (236, 200, 255))
@ic("menu_lairs", RED)
def _(i): tower(i, 14, 34, 42, STEEL, RED); tower(i, 66, 86, 42, STEEL, RED); tower(i, 34, 66, 40, SILVER, RED); i.part(DARK, lambda d: (d.ellipse([42 * U, 58 * U, 58 * U, 74 * U], fill=255), d.rectangle([42 * U, 66 * U, 58 * U, 88 * U], fill=255)), flat=True); i.disc(GOLD, 24, 56, 3.4, flat=True); i.disc(GOLD, 76, 56, 3.4, flat=True)
@ic("menu_bonds", PINK)
def _(i): i.ring(GOLD, 35, 58, 25, 8); i.ring(PINK, 65, 58, 25, 8); i.arc(GOLD, 35, 58, 21, -60, 20, 8); i.poly(WHITE, star(50, 22, 17, 5), depth=4)
@ic("menu_achieve", GOLD)
def _(i): i.poly(RED, [(30, 56), (46, 62), (38, 94), (29, 84), (17, 88)]); i.poly(RED, [(70, 56), (54, 62), (62, 94), (71, 84), (83, 88)]); i.disc(GOLD, 50, 38, 31, depth=6); i.ring((214, 146, 30), 50, 38, 25, 3, depth=2); i.poly(WHITE, star(50, 38, 18, 8, 5), depth=4)
@ic("menu_ranking", GOLD)
def _(i): i.poly(GOLD, [(12, 26), (32, 48), (50, 14), (68, 48), (88, 26), (80, 74), (20, 74)], depth=6); i.box((232, 160, 40), 18, 74, 82, 86, 3); i.disc(RED, 50, 60, 7); i.disc(BLUE, 31, 63, 5); i.disc(BLUE, 69, 63, 5); [i.disc(WHITE, x, y, 5) for x, y in ((12, 24), (50, 12), (88, 24))]
@ic("menu_settings", STEEL)
def _(i): i.part(STEEL, lambda d: ([d.polygon([((50 + math.cos(math.radians(a + o)) * r) * U, (50 + math.sin(math.radians(a + o)) * r) * U) for o, r in ((-13, 30), (-9, 43), (9, 43), (13, 30))], fill=255) for a in range(0, 360, 45)], d.ellipse([18 * U, 18 * U, 82 * U, 82 * U], fill=255)), depth=5).hdisc(50, 50, 14); i.ring(CYAN, 50, 50, 19, 4, depth=2)
@ic("menu_commands", GREEN)
def _(i): i.box(STEEL, 8, 16, 92, 84, 8); i.box((16, 24, 40), 14, 26, 86, 78, 4, flat=True); i.disc(RED, 19, 21, 2.6, flat=True); i.disc(GOLD, 27, 21, 2.6, flat=True); i.line(GREEN, [(26, 40), (40, 52), (26, 64)], 6, depth=2); i.line(GREEN, [(48, 66), (70, 66)], 6, depth=2)
@ic("menu_struct", ORANGE)
def _(i): [i.box((196, 112, 78) if (a + b) % 2 else (176, 92, 62), x, y, x + 25, y + 13, 1.5, depth=2.4) for b, y in enumerate((50, 64, 78)) for a, x in enumerate((10 + (b % 2) * 0, 37, 64))]; i.poly(WOOD, [(47, 34), (53, 34), (53, 78), (47, 78)], depth=3).turn(-38, (50, 40)); i.box(STEEL, 34, 14, 66, 34, 3).turn(-38, (50, 40))
@ic("menu_shop", GOLD)
def _(i): [i.disc(GOLD, x, y, 21, ry=9, depth=4) for x, y in ((36, 82), (36, 72), (36, 62), (64, 84), (64, 74))]; i.poly(CYAN, [(48, 12), (74, 12), (86, 28), (61, 58), (36, 28)], depth=6); i.poly(WHITE, [(52, 16), (68, 16), (61, 28)], depth=2)
@ic("menu_perf", GREEN)
def _(i): i.arc(RED, 50, 62, 36, 180, 238, 10); i.arc(GOLD, 50, 62, 36, 242, 298, 10); i.arc(GREEN, 50, 62, 36, 302, 360, 10); i.poly(WHITE, [(46, 62), (54, 64), (76, 34)], depth=2); i.disc(STEEL, 50, 63, 8); i.box(DARK, 24, 76, 76, 88, 4)
@ic("menu_items", ORANGE)
def _(i): i.box((176, 106, 50), 10, 46, 90, 88, 4); i.part((206, 134, 68), lambda d: d.pieslice([10 * U, 14 * U, 90 * U, 82 * U], 180, 360, fill=255)); i.box(GOLD, 8, 46, 92, 54, 1, depth=2); [i.box(GOLD, x, 20 if x == 46 else 26, x + 8, 88, 1, depth=2) for x in (18, 74)]; i.box(SILVER, 42, 44, 58, 66, 3); i.disc(DARK, 50, 54, 3.4, flat=True)
@ic("menu_admin", GOLD)
def _(i): i.ring(GOLD, 32, 34, 23, 9); i.line(GOLD, [(48, 50), (84, 86)], 9); i.line(GOLD, [(70, 72), (80, 62)], 8); i.line(GOLD, [(80, 82), (89, 73)], 8); i.disc(RED, 32, 34, 7)
@ic("menu_combat", ORANGE)
def _(i): i.poly(SHIELD and STEEL, grow(SHIELD, .86, (50, 54))); i.poly(RED, grow(SHIELD, .68, (50, 54)), depth=6); sword(i, 45); sword(i, -45)
@ic("menu_learn", CYAN)
def _(i): i.poly(BLUE, [(8, 26), (48, 34), (52, 34), (92, 26), (92, 84), (52, 91), (48, 91), (8, 84)]); i.poly(PAPER, [(14, 20), (36, 20), (49, 30), (49, 84), (34, 76), (14, 77)], depth=4); i.poly(PAPER, [(86, 20), (64, 20), (51, 30), (51, 84), (66, 76), (86, 77)], depth=4); i.poly(CYAN, star(50, 24, 20, 5), depth=4)
@ic("menu_hotbar", CYAN)
def _(i): i.box(STEEL, 4, 36, 96, 70, 5); [i.box((20, 26, 46), 10 + k * 28, 42, 34 + k * 28, 64, 2, flat=True) for k in range(3)]; i.poly(PURPLE, star(22, 53, 10, 4), depth=3); flame(i, 50, 54, .42); i.poly(CYAN, star(78, 53, 10, 5, 6), depth=3); i.poly(WHITE, [(50, 34), (40, 20), (60, 20)], depth=3)
@ic("menu_quick", GOLD)
def _(i): i.poly(GOLD, [(58, 4), (22, 56), (46, 56), (38, 96), (80, 38), (54, 38), (68, 4)], depth=5); i.line(CYAN, [(8, 34), (24, 34)], 5, depth=2); i.line(CYAN, [(4, 50), (16, 50)], 5, depth=2); i.line(CYAN, [(8, 66), (20, 66)], 5, depth=2)
@ic("menu_passive", GREEN)
def _(i): i.ring(GREEN, 50, 50, 42, 4); i.ring((190, 255, 200), 50, 50, 33, 3, depth=2); person(i, WHITE, 50, 52, 1.15)
@ic("menu_tree", PURPLE)
def _(i): i.line(PURPLE, [(50, 86), (50, 52)], 6, depth=2); i.line(PURPLE, [(24, 50), (76, 50)], 6, depth=2); i.line(PURPLE, [(24, 50), (24, 24)], 6, depth=2); i.line(PURPLE, [(76, 50), (76, 24)], 6, depth=2); i.line(PURPLE, [(50, 50), (50, 20)], 6, depth=2); [i.poly(c, [(x, y - 13), (x + 13, y), (x, y + 13), (x - 13, y)], depth=4) for c, x, y in ((GOLD, 50, 18), (CYAN, 22, 26), (PINK, 78, 26), (WHITE, 50, 84))]
@ic("menu_agility", CYAN)
def _(i): [i.poly(c, [(12, y0), (60 + k * 8, y0 - 24 + k * 4), (92 - k * 12, y0 - 30 + k * 8), (80 - k * 10, y0 - 8 + k * 2), (50, y0 + 8)], depth=5) for k, (c, y0) in enumerate(((WHITE, 44), ((190, 232, 255), 60), (CYAN, 76)))]
@ic("menu_gear", ORANGE)
def _(i): i.poly(STEEL, [(8, 44), (30, 40), (86, 40), (92, 52), (66, 60), (60, 72), (74, 84), (74, 90), (26, 90), (26, 84), (40, 72), (34, 60), (22, 56)], depth=5); sword(i, 0, blade=(255, 190, 120), c=(50, 40)) if False else i.box(WOOD, 60, 8, 66, 36, 2, depth=3).turn(-30, (62, 26)); i.box(SILVER, 46, 6, 80, 20, 3).turn(-30, (62, 26)); [i.disc(ORANGE, x, y, r, depth=2) for x, y, r in ((34, 28, 3.6), (24, 18, 2.8), (40, 14, 2.6), (16, 32, 2.4))]
@ic("menu_resist", RED)
def _(i): i.poly(SILVER, SHIELD); i.poly((120, 30, 44), grow(SHIELD, .82), depth=6); flame(i, 38, 44, .62); i.poly(CYAN, star(63, 42, 14, 5, 6), depth=3); i.poly(GOLD, [(54, 54), (42, 70), (50, 70), (46, 82), (60, 66), (52, 66)], depth=3)
@ic("menu_infuse", PURPLE)
def _(i): flame(i, 60, 36, 1.35, PURPLE, (250, 170, 255)); sword(i, -40)
@ic("menu_title", GOLD)
def _(i): i.poly((180, 36, 50), [(4, 46), (26, 46), (26, 74), (4, 74), (14, 60)]); i.poly((180, 36, 50), [(96, 46), (74, 46), (74, 74), (96, 74), (86, 60)]); i.box(RED, 16, 38, 84, 64, 2); i.poly(GOLD, star(50, 50, 22, 9, 5), depth=4)
@ic("menu_heal", GREEN)
def _(i): i.part(RED, lambda d: (d.ellipse([12 * U, 18 * U, 53 * U, 58 * U], fill=255), d.ellipse([47 * U, 18 * U, 88 * U, 58 * U], fill=255), d.polygon([(x * U, y * U) for x, y in ((15, 46), (85, 46), (50, 90))], fill=255)), depth=8); i.part(WHITE, lambda d: (d.rectangle([44 * U, 32 * U, 56 * U, 66 * U], fill=255), d.rectangle([33 * U, 43 * U, 67 * U, 55 * U], fill=255)), depth=3)
@ic("menu_yes", GREEN)
def _(i): i.disc((40, 150, 70), 50, 50, 42, depth=6); i.line(WHITE, [(28, 52), (44, 68), (74, 34)], 11, depth=3)
@ic("menu_no", RED)
def _(i): i.disc((190, 40, 50), 50, 50, 42, depth=6); i.line(WHITE, [(34, 34), (66, 66)], 11, depth=3); i.line(WHITE, [(66, 34), (34, 66)], 11, depth=3)
@ic("menu_search", CYAN)
def _(i): i.line(WOOD, [(62, 62), (88, 88)], 11); i.disc((120, 200, 255), 42, 42, 27, depth=10); i.ring(GOLD, 42, 42, 33, 7); i.arc(WHITE, 42, 42, 18, 190, 260, 4, depth=1)
@ic("menu_portal", PURPLE)
def _(i): i.disc((60, 20, 110), 50, 48, 28, ry=38, depth=10); i.ring(PURPLE, 50, 48, 32, 7, ry=42); i.arc(PINK, 50, 48, 16, 0, 230, 5, ry=22, depth=2); i.arc(CYAN, 50, 48, 7, 180, 420, 4, ry=11, depth=2); i.box(STEEL, 16, 86, 84, 95, 2)
@ic("menu_boss", RED)
def _(i): i.poly(DARK, [(26, 42), (8, 28), (6, 6), (18, 20), (38, 28)]); i.poly(DARK, [(74, 42), (92, 28), (94, 6), (82, 20), (62, 28)]); i.part(WHITE, lambda d: (d.ellipse([20 * U, 22 * U, 80 * U, 76 * U], fill=255), d.rounded_rectangle([33 * U, 60 * U, 67 * U, 90 * U], 5 * U, fill=255)), depth=9); i.poly(RED, [(28, 44), (45, 50), (43, 61), (31, 59)], depth=3); i.poly(RED, [(72, 44), (55, 50), (57, 61), (69, 59)], depth=3); i.poly(DARK, [(50, 60), (55, 69), (45, 69)], flat=True); [i.line(DARK, [(x, 78), (x, 90)], 2.4, flat=True) for x in (42, 50, 58)]
@ic("menu_mob", GREEN)
def _(i): i.poly((96, 176, 72), [(24, 34), (2, 22), (14, 50), (24, 54)]); i.poly((96, 176, 72), [(76, 34), (98, 22), (86, 50), (76, 54)]); i.disc((112, 196, 84), 50, 52, 32, ry=35, depth=10); i.disc(RED, 38, 48, 6, depth=2); i.disc(RED, 62, 48, 6, depth=2); i.line(DARK, [(36, 68), (50, 73), (64, 68)], 4, flat=True); i.poly(WHITE, [(38, 69), (44, 71), (41, 60)], depth=1); i.poly(WHITE, [(62, 69), (56, 71), (59, 60)], depth=1)
@ic("menu_clean", CYAN)
def _(i): i.line(WOOD, [(78, 10), (48, 54)], 7); i.poly(GOLD, [(36, 46), (62, 62), (52, 92), (12, 82), (18, 60)], depth=5); [i.line((190, 120, 30), [(40, 60), (x, y)], 2, depth=1) for x, y in ((22, 80), (34, 84), (46, 88))]; [i.poly(CYAN, star(x, y, r, r * .3), depth=2) for x, y, r in ((80, 62, 13), (22, 26, 11), (90, 88, 7))]
@ic("menu_friend", BLUE)
def _(i): person(i, CYAN, 32, 52, 1.1); person(i, GOLD, 68, 52, 1.1); i.poly(WHITE, star(50, 16, 12, 4), depth=3)
@ic("menu_world_npc", GOLD)
def _(i): person(i, GOLD, 50, 58, 1.35); i.box(WHITE, 54, 8, 94, 34, 7); i.poly(WHITE, [(60, 30), (72, 30), (60, 44)]); [i.disc(DARK, x, 21, 3, flat=True) for x in (64, 74, 84)]
@ic("menu_flight", CYAN)
def _(i): [i.poly(WHITE if k < 2 else CYAN, [(50 + s * 4, 60), (50 + s * (18 + k * 2), 24 + k * 13), (50 + s * (46 - k * 6), 14 + k * 18), (50 + s * (40 - k * 6), 36 + k * 16), (50 + s * 12, 70)], depth=4) for s in (-1, 1) for k in range(3)]; i.poly(GOLD, [(50, 34), (58, 56), (50, 88), (42, 56)], depth=4)
@ic("menu_now", GOLD)
def _(i): i.disc((190, 120, 10), 50, 50, 43, depth=6); i.disc(GOLD, 50, 50, 36, depth=5); i.poly(WHITE, [(38, 28), (74, 50), (38, 72)], depth=5)
@ic("back", BLUE)
def _(i): i.poly(SILVER, [(10, 50), (48, 14), (48, 36), (90, 36), (90, 64), (48, 64), (48, 86)], depth=6)
@ic("menu_prev", BLUE)
def _(i): [i.line(SILVER, [(x + 22, 18), (x, 50), (x + 22, 82)], 11, depth=4) for x in (18, 50)]
@ic("menu_next", BLUE)
def _(i): [i.line(SILVER, [(x, 18), (x + 22, 50), (x, 82)], 11, depth=4) for x in (28, 60)]
@ic("attr_strength", RED)
def _(i): i.poly((236, 150, 110), [(14, 78), (16, 54), (30, 44), (38, 26), (34, 14), (46, 8), (60, 14), (62, 28), (54, 44), (70, 42), (88, 54), (90, 72), (76, 86), (44, 90)], depth=9); i.arc((180, 90, 60), 62, 70, 20, 190, 290, 3, depth=1); i.line((180, 90, 60), [(40, 22), (54, 26)], 2.6, depth=1); i.box(RED, 10, 74, 24, 94, 3)
@ic("attr_defense", BLUE)
def _(i): i.poly(STEEL, SHIELD); i.poly(BLUE, grow(SHIELD, .8), depth=7); i.part(SILVER, lambda d: (d.rectangle([46 * U, 22 * U, 54 * U, 78 * U], fill=255), d.rectangle([28 * U, 38 * U, 72 * U, 46 * U], fill=255)), depth=3)
@ic("attr_intelligence", PURPLE)
def _(i): i.disc((120, 70, 230), 50, 40, 30, depth=14); i.arc(WHITE, 50, 40, 21, 195, 262, 4, depth=1); i.poly(CYAN, star(52, 42, 16, 5), depth=3); i.poly(GOLD, [(28, 66), (72, 66), (82, 90), (18, 90)], depth=5)
@ic("attr_agility", GREEN)
def _(i): i.poly((60, 170, 120), [(34, 12), (58, 12), (58, 52), (88, 68), (90, 82), (26, 82), (28, 52)], depth=7); i.box(WOOD, 24, 80, 92, 90, 3); [i.poly(WHITE, [(38, y), (4 + k * 5, y - 16 + k * 3), (12 + k * 4, y + 4), (36, y + 10)], depth=3) for k, y in enumerate((36, 50, 62))]
@ic("attr_vitality", RED)
def _(i): i.part(RED, lambda d: (d.ellipse([8 * U, 14 * U, 53 * U, 58 * U], fill=255), d.ellipse([47 * U, 14 * U, 92 * U, 58 * U], fill=255), d.polygon([(x * U, y * U) for x, y in ((11, 45), (89, 45), (50, 92))], fill=255)), depth=9); i.line(WHITE, [(14, 52), (34, 52), (42, 34), (54, 68), (62, 52), (86, 52)], 4.5, depth=2)
@ic("class_warrior", RED)
def _(i): sword(i, -40, gem=RED); i.poly(RED, grow(SHIELD, .5, (72, 70))) if False else None
@ic("class_mage", PURPLE)
def _(i): i.line(WOOD, [(26, 94), (60, 36)], 7); i.arc(GOLD, 66, 26, 17, 60, 330, 6); i.disc(PURPLE, 66, 26, 11, depth=6); [i.poly(CYAN, star(x, y, r, r * .3), depth=2) for x, y, r in ((24, 32, 12), (84, 62, 10), (42, 12, 7))]
@ic("class_archer", GREEN)
def _(i): i.arc(WOOD, 30, 50, 46, -62, 62, 7, ry=46); i.line(SILVER, [(52, 9), (52, 91)], 1.8, depth=1); i.line(PAPER, [(10, 50), (84, 50)], 4, depth=2); i.poly(SILVER, [(96, 50), (78, 40), (82, 50), (78, 60)], depth=3); i.poly(GREEN, [(6, 40), (22, 50), (6, 60), (12, 50)], depth=2)
@ic("class_assassin", PURPLE)
def _(i): [i.poly(c, p, depth=3).turn(a, (50, 50)) for a in (38, -38) for c, p in ((SILVER, [(50, 6), (56, 20), (55, 56), (45, 56), (44, 20)]), (PURPLE, [(38, 55), (62, 55), (60, 61), (40, 61)]), (DARK, [(46, 61), (54, 61), (54, 82), (46, 82)]))]
@ic("class_paladin", GOLD)
def _(i): i.poly(WHITE, SHIELD); i.poly(GOLD, grow(SHIELD, .8), depth=7); i.part(WHITE, lambda d: ([d.polygon([((50 + math.cos(math.radians(a + o)) * r) * U, (46 + math.sin(math.radians(a + o)) * r) * U) for o, r in ((-9, 13), (0, 25), (9, 13))], fill=255) for a in range(0, 360, 45)], d.ellipse([39 * U, 35 * U, 61 * U, 57 * U], fill=255)), depth=3)
@ic("class_knight", STEEL)
def _(i): i.part(STEEL, lambda d: (d.ellipse([20 * U, 16 * U, 80 * U, 80 * U], fill=255), d.polygon([(x * U, y * U) for x, y in ((20, 48), (80, 48), (74, 88), (56, 94), (44, 94), (26, 88))], fill=255)), depth=9); i.poly(DARK, [(26, 46), (74, 46), (70, 56), (54, 56), (52, 80), (48, 80), (46, 56), (30, 56)], flat=True); i.poly(RED, [(46, 22), (42, 6), (62, 2), (88, 14), (92, 34), (76, 22), (56, 20)], depth=4)
@ic("class_berserker", RED)
def _(i): i.box(WOOD, 46, 10, 54, 96, 2, depth=3); i.poly(SILVER, [(52, 14), (74, 6), (90, 26), (90, 44), (74, 62), (52, 52)], depth=6); i.poly(SILVER, [(48, 14), (26, 6), (10, 26), (10, 44), (26, 62), (48, 52)], depth=6); i.disc(RED, 50, 33, 8)
@ic("class_summoner", CYAN)
def _(i): i.ring(PURPLE, 50, 50, 43, 4); i.poly(PURPLE, [(50, 10), (85, 70), (15, 70)], depth=2).hole((50, 20), (77, 66), (23, 66)); i.poly(CYAN, [(50, 90), (85, 30), (15, 30)], depth=2).hole((50, 80), (77, 34), (23, 34)); i.disc(WHITE, 50, 50, 11, depth=6)
@ic("class_tamer", GREEN)
def _(i): i.disc((112, 196, 84), 50, 64, 21, ry=18, depth=8); [i.disc((112, 196, 84), x, y, 9, ry=12, depth=5) for x, y in ((20, 44), (38, 26), (62, 26), (80, 44))]
def one(k): return k, D[k].done()
if __name__ == "__main__":
    have = {f[:-4] for f in os.listdir(OUT)}; R = {}
    K = [k for k in D if not (k.startswith("class_") and k not in have)]
    from multiprocessing import Pool
    with Pool(4) as p: R = dict(p.map(one, K, chunksize=4))
    for k in K: R[k].save(f"{OUT}/{k}.png", optimize=True)
    print(len(R), "ícones", sorted(x for x in have if x.startswith(("class_", "attr_", "menu_")) and x not in R))
    if "--sheet" in sys.argv:
        W = 11; c = 140; im = Image.new("RGB", (W * c, -(-len(R) // W) * (c + 14)), (18, 22, 40)); d = ImageDraw.Draw(im)
        for n, (i, a) in enumerate(R.items()): x, y = n % W * c, n // W * (c + 14); b = a.resize((128, 128), Image.NEAREST); im.paste(b, (x + 6, y + 4), b); d.text((x + 6, y + 134), i[:21], fill=(200, 205, 230))
        im.save(sys.argv[sys.argv.index("--sheet") + 1])
