# 8.32: troca os ícones GENÉRICOS (círculo/hexágono com um símbolo repetido) de 50 habilidades por desenhos próprios em 64x64, menu e barra rápida.
# Usa o pintor com relevo de tools/menu_icons.py sobre um fundo na cor do elemento e a moldura na cor da raridade. Uso: python3 tools/skill_icons_hd.py [--sheet x.png]
import json, math, os, subprocess, sys
import numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from menu_icons import *
from menu_icons import Ic, star, sword, flame, person, grow, SHIELD, N, S, U
RP = os.path.join(ROOT, "LegacyOfEtheria_RP"); BP = os.path.join(ROOT, "LegacyOfEtheria_BP")
EL = {"fire": (214, 70, 20), "ice": (50, 140, 220), "lightning": (120, 90, 240), "wind": (40, 160, 130), "water": (30, 90, 210), "earth": (130, 90, 50), "light": (210, 160, 50), "holy": (220, 180, 80), "shadow": (70, 30, 110), "void": (90, 30, 170), "blood": (150, 20, 40), "arcane": (110, 60, 220), "physical": (90, 105, 135), "gold": (200, 150, 40), "": (50, 90, 150)}
RAR = {"common": (205, 212, 225), "uncommon": (110, 220, 120), "rare": (90, 170, 255), "epic": (190, 110, 255), "legendary": (255, 190, 60), "mythic": (255, 90, 100), "divine": (110, 240, 240)}
D = {}
def ic(name, bg=None):
    def w(f): D[name] = (f, bg); return f
    return w
def wings(i, a, b, body=GOLD): [i.poly(a if k < 2 else b, [(50 + s * 5, 62), (50 + s * (18 + k * 2), 22 + k * 13), (50 + s * (45 - k * 6), 12 + k * 18), (50 + s * (39 - k * 6), 36 + k * 16), (50 + s * 12, 72)], depth=4) for s in (-1, 1) for k in range(3)]; body and i.poly(body, [(50, 32), (58, 56), (50, 88), (42, 56)], depth=4)
def scales(i, a, b): 
    i.poly(b, SHIELD, depth=4)
    for r in range(5):
        for c in range(4 - (r % 2)):
            x, y = 29 + c * 14 + (7 if r % 2 else 0), 70 - r * 12
            if r == 0 and c in (0, 3): continue
            i.poly(a, [(x - 8, y - 9), (x + 8, y - 9), (x + 7, y + 3), (x, y + 10), (x - 7, y + 3)], depth=4)
def tornado(i, a, b, x=50): [i.arc(a if k % 2 else b, x + math.sin(k * 1.1) * 5, 14 + k * 13, 38 - k * 6, 0, 350, 7, ry=8 - k * .7, depth=3) for k in range(6)]
def breath(i, a, b, c): i.poly((120, 60, 50) if a[0] > 200 else (70, 90, 130), [(4, 30), (30, 26), (42, 40), (30, 46), (42, 58), (26, 70), (4, 64)], depth=5); i.disc(GOLD, 20, 38, 4, depth=2); i.poly(a, [(34, 48), (92, 14), (84, 34), (97, 40), (86, 52), (97, 66), (82, 70), (90, 90)], depth=6); i.poly(b, [(42, 50), (80, 30), (76, 44), (86, 52), (74, 58), (78, 74)], depth=4); i.poly(c, [(48, 50), (70, 43), (68, 52), (70, 60)], depth=3)
def slash(i, col, a0=200, a1=340, r=38, w=10, x=50, y=64): 
    P = [(x + r * math.cos(math.radians(a)), y + r * math.sin(math.radians(a))) for a in np.linspace(a0, a1, 30)]; Q = [(x + (r - w * math.sin(math.pi * t)) * math.cos(math.radians(a)), y + w * .5 * math.sin(math.pi * t) + (r - w * math.sin(math.pi * t)) * math.sin(math.radians(a))) for t, a in zip(np.linspace(1, 0, 30), np.linspace(a1, a0, 30))]; i.poly(col, P + Q, depth=3)
def crown(i, c=GOLD, y=0): i.poly(c, [(16, 34 + y), (33, 52 + y), (50, 22 + y), (67, 52 + y), (84, 34 + y), (77, 74 + y), (23, 74 + y)], depth=6); i.disc(RED, 50, 62 + y, 6); i.disc(BLUE, 33, 65 + y, 4); i.disc(BLUE, 67, 65 + y, 4)
def bolt(i, col, x=0, k=1.0): i.poly(col, [(50 + x + (px - 50) * k, 50 + (py - 50) * k) for px, py in [(58, 8), (28, 54), (48, 54), (40, 92), (74, 40), (54, 40), (64, 8)]], depth=4)
def flake(i, col, r=34, w=5): [i.line(col, [(50 - r * math.cos(a), 50 - r * math.sin(a)), (50 + r * math.cos(a), 50 + r * math.sin(a))], w, depth=2) for a in (0, math.pi / 3, 2 * math.pi / 3)]; [i.line(col, [(50 + r * .62 * math.cos(a), 50 + r * .62 * math.sin(a)), (50 + r * .92 * math.cos(a + s), 50 + r * .92 * math.sin(a + s))], w * .7, depth=2) for a in np.arange(0, 6.2, math.pi / 3) for s in (.35, -.35)]
def dragon(i, col, horn=PAPER, eye=GOLD): i.poly(horn, [(40, 30), (12, 6), (28, 40)], depth=4); i.poly(horn, [(58, 26), (52, 2), (72, 26)], depth=4); i.poly(col, [(20, 88), (18, 54), (30, 32), (56, 22), (74, 34), (94, 50), (92, 62), (70, 64), (88, 72), (78, 78), (54, 74), (46, 92)], depth=8); i.poly(eye, [(52, 40), (66, 44), (56, 49)], depth=2); [i.poly(WHITE, [(x, 62), (x + 5, 62), (x + 2, 70)], depth=1) for x in (70, 78, 86)]; i.disc(DARK, 87, 53, 2, flat=True)
def ray(i, a, b): [i.poly(a, [(50 + 12 * math.cos(math.radians(t - 7)), 50 + 12 * math.sin(math.radians(t - 7))), (50 + r * math.cos(math.radians(t)), 50 + r * math.sin(math.radians(t))), (50 + 12 * math.cos(math.radians(t + 7)), 50 + 12 * math.sin(math.radians(t + 7)))], depth=2) for t, r in zip(range(0, 360, 30), (44, 32) * 6)]; i.disc(b, 50, 50, 19, depth=8)
@ic("absolute_freeze")
def _(i): i.ring((160, 220, 255), 50, 50, 42, 5); flake(i, WHITE, 32, 5); i.line(CYAN, [(50, 50), (50, 26)], 5, depth=2); i.line(CYAN, [(50, 50), (66, 58)], 5, depth=2)
@ic("angel_glide", (200, 170, 90))
def _(i): wings(i, WHITE, (255, 236, 170)); i.ring(GOLD, 50, 16, 13, 4, ry=5)
@ic("angel_grace", (200, 170, 90))
def _(i): i.ring(GOLD, 50, 20, 24, 6, ry=9); person(i, WHITE, 50, 62, 1.25); [i.poly(GOLD, star(x, y, 9, 3), depth=2) for x, y in ((16, 48), (84, 48))]
@ic("anti_skill")
def _(i): i.poly(PURPLE, star(50, 50, 34, 11), depth=5); i.ring(RED, 50, 50, 43, 8); i.line(RED, [(22, 22), (78, 78)], 8, depth=3)
@ic("chaos_king")
def _(i): tornado(i, PURPLE, (90, 40, 170)); bolt(i, GOLD, 14, .7); bolt(i, CYAN, -20, .5)
@ic("counter_strike")
def _(i): i.poly(STEEL, grow(SHIELD, .72, (40, 56)), depth=5); sword(i, 42, gem=RED, c=(56, 50)); i.poly(GOLD, star(74, 26, 18, 5, 6), depth=3)
def created(n, col):
    def f(i):
        i.poly(col, [(50, 8), (82, 32), (82, 68), (50, 92), (18, 68), (18, 32)], depth=8); i.poly(WHITE, star(50, 38, 20, 6), depth=4); [i.disc(GOLD, 50 + (k - (n - 1) / 2) * 11, 72, 4.4, depth=2) for k in range(n)]
    return f
for k, c in enumerate(((90, 150, 255), (100, 210, 130), (255, 150, 60), (190, 100, 255), (255, 90, 110)), 1): D[f"created_{k}"] = (created(k, c), None)
@ic("creation_light")
def _(i): ray(i, GOLD, WHITE); i.poly(PAPER, [(18, 84), (34, 70), (66, 70), (82, 84), (66, 94), (34, 94)], depth=5)
@ic("creator")
def _(i): i.poly(GOLD, star(50, 50, 46, 18, 6), depth=4); i.disc(PURPLE, 50, 50, 23, depth=9); i.poly(WHITE, star(50, 50, 17, 5), depth=3)
@ic("crimson_authority", (150, 20, 40))
def _(i): crown(i, RED); [i.poly((255, 150, 60), star(x, 18, 8, 3), depth=2) for x in (22, 78)]; i.box(GOLD, 23, 74, 77, 84, 2)
@ic("crimson_heat", (180, 30, 30))
def _(i): flame(i, 50, 56, 1.7, RED, ORANGE); flame(i, 50, 66, .8, GOLD, WHITE)
@ic("crimson_wave")
def _(i): [slash(i, c, 200, 340, r, 12, 50, y) for c, r, y in (((130, 10, 30), 44, 88), (RED, 40, 72), ((255, 140, 120), 34, 54))]
@ic("devour_flesh")
def _(i): i.poly((170, 40, 50), [(12, 40), (30, 20), (70, 20), (88, 40), (80, 52), (20, 52)], depth=6); i.poly((170, 40, 50), [(20, 58), (80, 58), (76, 78), (56, 90), (44, 90), (24, 78)], depth=6); [i.poly(WHITE, [(x, 44), (x + 11, 44), (x + 5.5, 62)], depth=3) for x in (22, 36, 51, 66)]; [i.poly(WHITE, [(x, 72), (x + 11, 72), (x + 5.5, 56)], depth=3) for x in (30, 44, 58)]
@ic("divine_scales", (190, 150, 60))
def _(i): scales(i, (255, 226, 140), (190, 140, 40)); i.poly(WHITE, star(50, 46, 15, 4), depth=3)
@ic("ember_scales", (170, 60, 20))
def _(i): scales(i, (240, 100, 50), (120, 30, 20)); flame(i, 50, 46, .6)
@ic("frost_scales", (40, 120, 190))
def _(i): scales(i, (170, 220, 255), (50, 110, 180)); i.poly(WHITE, star(50, 46, 16, 5, 6), depth=3)
@ic("storm_scales", (60, 60, 170))
def _(i): scales(i, (110, 130, 240), (40, 40, 120)); bolt(i, GOLD, 0, .5)
@ic("stone_skin", (110, 90, 70))
def _(i): scales(i, (170, 156, 140), (90, 80, 72)); i.line(DARK, [(38, 26), (50, 42), (42, 56), (56, 74)], 3, flat=True)
@ic("orc_hide", (70, 110, 50))
def _(i): i.poly((150, 110, 70), [(20, 12), (40, 20), (60, 20), (80, 12), (88, 40), (76, 56), (84, 86), (62, 80), (50, 92), (38, 80), (16, 86), (24, 56), (12, 40)], depth=7); [i.line((90, 60, 34), [(x, y), (x + 8, y + 7)], 2.5, depth=1) for x, y in ((32, 34), (56, 30), (42, 52), (62, 58), (34, 66))]; i.disc(SILVER, 24, 24, 3); i.disc(SILVER, 76, 24, 3)
@ic("draconic_tempest")
def _(i): tornado(i, (120, 170, 255), (50, 80, 190), 40); dragon(i, (60, 110, 230)); bolt(i, GOLD, -26, .5)
@ic("dragon_inferno")
def _(i): flame(i, 46, 48, 1.9, (200, 40, 20), ORANGE); dragon(i, (190, 40, 40))
@ic("dragon_transform")
def _(i): [i.poly((150, 40, 40), [(50, 60), (50 + s * 14, 22), (50 + s * 46, 8), (50 + s * 40, 32), (50 + s * 48, 46), (50 + s * 32, 48), (50 + s * 34, 64), (50 + s * 18, 58)], depth=5) for s in (-1, 1)]; dragon(i, (230, 80, 50))
@ic("dwarf_hammer")
def _(i): i.box(WOOD, 46, 30, 54, 94, 2, depth=3); i.box(STEEL, 20, 12, 80, 42, 4, depth=6); i.box(GOLD, 42, 10, 58, 44, 2, depth=4); i.poly(CYAN, [(50, 18), (56, 27), (50, 36), (44, 27)], depth=2); i.turn(0)
@ic("evasion_step")
def _(i): [i.poly(c, [(x, 20), (x + 14, 20), (x + 14, 58), (x + 34, 70), (x + 34, 80), (x - 4, 80), (x, 56)], depth=5) for x, c in ((14, (60, 120, 110)), (30, (90, 180, 150)), (48, (190, 255, 220)))]; [i.line(WHITE, [(4, y), (22, y)], 3.4, depth=1) for y in (30, 46, 90)]
@ic("flame_dash")
def _(i): [i.poly(c, [(96, 50), (62, 50 - w), (30, 50 - w * .8), (4, 50 - w * 1.2), (18, 50 - w * .3), (6, 50 + w * .2), (22, 50 + w * .5), (4, 50 + w * 1.2), (40, 50 + w * .9), (66, 50 + w)], depth=5) for c, w in (((200, 50, 20), 30), (ORANGE, 20), ((255, 232, 140), 10))]
@ic("focus_aura")
def _(i): [i.ring(c, 50, 50, r, 4, depth=2) for c, r in ((PURPLE, 44), (CYAN, 35))]; i.poly(WHITE, [(14, 50), (34, 30), (50, 25), (66, 30), (86, 50), (66, 70), (50, 75), (34, 70)], depth=5); i.disc(BLUE, 50, 50, 17, depth=6); i.disc(DARK, 50, 50, 8, flat=True); i.disc(WHITE, 45, 44, 4, flat=True)
@ic("forge_blessing")
def _(i): i.poly(STEEL, [(8, 58), (30, 54), (86, 54), (92, 64), (68, 70), (62, 78), (74, 88), (74, 93), (26, 93), (26, 88), (38, 78), (32, 70), (22, 68)], depth=5); flame(i, 52, 32, 1.05); i.poly(GOLD, star(20, 26, 10, 3), depth=2); i.poly(GOLD, star(84, 32, 8, 3), depth=2)
@ic("free_flight", (60, 130, 220))
def _(i): i.disc((235, 244, 255), 26, 78, 18, ry=11, depth=6); i.disc((235, 244, 255), 72, 82, 22, ry=11, depth=6); wings(i, WHITE, (150, 210, 255), None); person(i, GOLD, 50, 52, .85)
@ic("frost_breath")
def _(i): breath(i, (90, 170, 255), (190, 235, 255), WHITE)
@ic("inferno_breath")
def _(i): breath(i, (220, 60, 20), ORANGE, (255, 240, 170))
@ic("genesis_ray")
def _(i): i.poly((255, 220, 110), [(38, 0), (62, 0), (74, 100), (26, 100)], depth=5); i.poly(WHITE, [(45, 0), (55, 0), (60, 100), (40, 100)], depth=4); i.ring(GOLD, 50, 28, 32, 5, ry=10); i.ring(GOLD, 50, 62, 42, 5, ry=13)
@ic("glacial_domain")
def _(i): i.disc((70, 150, 230), 50, 82, 46, ry=13, depth=5); [i.poly((190, 232, 255), [(x - w, 84), (x - w * .5, 84 - h * .7), (x, 84 - h), (x + w * .7, 84 - h * .6), (x + w, 84)], depth=5) for x, w, h in ((22, 9, 40), (78, 9, 44), (36, 11, 58), (64, 11, 54), (50, 13, 78))]
@ic("legend_resolve")
def _(i): ray(i, (255, 210, 90), GOLD); sword(i, 0, blade=WHITE, gem=BLUE)
@ic("lord_demon_dominion", (120, 20, 60))
def _(i): i.poly(DARK, [(26, 48), (6, 34), (4, 10), (18, 26), (38, 34)]); i.poly(DARK, [(74, 48), (94, 34), (96, 10), (82, 26), (62, 34)]); i.part(WHITE, lambda d: (d.ellipse([22 * U, 28 * U, 78 * U, 78 * U], fill=255), d.rounded_rectangle([34 * U, 62 * U, 66 * U, 90 * U], 5 * U, fill=255)), depth=9); [i.poly(RED, [(50 + s * 21, 48), (50 + s * 5, 54), (50 + s * 7, 64), (50 + s * 18, 62)], depth=3) for s in (-1, 1)]; i.poly(GOLD, [(30, 28), (26, 8), (40, 18), (50, 4), (60, 18), (74, 8), (70, 28)], depth=4)
@ic("mass_heal", (40, 150, 90))
def _(i): i.ring((160, 255, 190), 50, 56, 43, 4, ry=34); [i.part(c, lambda d, x=x, y=y, k=k: (d.rounded_rectangle([(x - 5 * k) * U, (y - 15 * k) * U, (x + 5 * k) * U, (y + 15 * k) * U], 2 * U, fill=255), d.rounded_rectangle([(x - 15 * k) * U, (y - 5 * k) * U, (x + 15 * k) * U, (y + 5 * k) * U], 2 * U, fill=255)), depth=4) for c, x, y, k in ((GREEN, 22, 62, .75), (GREEN, 78, 62, .75), (WHITE, 50, 42, 1.5))]
@ic("orc_fury")
def _(i): i.disc((110, 150, 80), 50, 50, 36, depth=12); i.poly(RED, [(24, 34), (46, 44), (44, 54), (28, 50)], depth=3); i.poly(RED, [(76, 34), (54, 44), (56, 54), (72, 50)], depth=3); i.box((80, 110, 60), 38, 56, 62, 68, 5, depth=3); i.poly(WHITE, [(26, 82), (38, 78), (28, 48)], depth=3); i.poly(WHITE, [(74, 82), (62, 78), (72, 48)], depth=3)
@ic("overlord_presence")
def _(i): [i.ring(c, 50, 78, r, 5, ry=r * .36, depth=2) for c, r in (((120, 50, 200), 46), (PURPLE, 33))]; person(i, DARK, 50, 54, 1.6); [i.poly(RED, [(50 + s * 10, 30), (50 + s * 3, 33), (50 + s * 9, 36)], depth=1) for s in (-1, 1)]; i.poly(GOLD, [(38, 20), (36, 6), (44, 13), (50, 3), (56, 13), (64, 6), (62, 20)], depth=3)
@ic("parry_stance")
def _(i): i.poly(STEEL, SHIELD, depth=5); i.poly((70, 90, 140), grow(SHIELD, .78), depth=5); i.poly(GOLD, star(50, 46, 24, 7, 6), depth=3); i.line(WHITE, [(10, 20), (90, 72)], 4, depth=2)
@ic("power_surge")
def _(i): [i.poly(PURPLE, [(x, 96), (x - 9, 60), (x - 2, 66), (x, y), (x + 5, 62), (x + 10, 54), (x + 9, 96)], depth=4) for x, y in ((20, 34), (80, 30), (36, 14), (64, 18))]; i.poly(WHITE, [(50, 6), (70, 34), (58, 34), (58, 78), (42, 78), (42, 34), (30, 34)], depth=5)
@ic("primordial_authority")
def _(i): ray(i, (255, 220, 120), GOLD); crown(i, WHITE, 4)
@ic("primordial_energy", (150, 110, 40))
def _(i): i.disc(GOLD, 50, 50, 24, depth=12); [i.arc(c, 50, 50, r, a, a + 150, 6, depth=3) for c, r, a in ((WHITE, 34, 10), (WHITE, 34, 190), (ORANGE, 43, 80), (ORANGE, 43, 260))]
def spear(i, deg, c=(50, 50)): i.box(WOOD, 47.5, 30, 52.5, 98, 1, depth=3).turn(deg, c); i.poly(SILVER, [(50, 2), (59, 22), (54, 34), (46, 34), (41, 22)], depth=4).turn(deg, c); i.poly(RED, [(44, 36), (56, 36), (60, 48), (50, 43), (40, 48)], depth=3).turn(deg, c)
@ic("spear_dive")
def _(i): spear(i, 180); [i.line((200, 255, 235), [(x, y), (x, y + 26)], 4, depth=1) for x, y in ((24, 10), (34, 30), (66, 26), (76, 6))]; i.arc(CYAN, 50, 92, 34, 180, 360, 4, ry=10, depth=2)
@ic("spear_thrust")
def _(i): [i.line((210, 225, 250), [(4 + k * 5, 26 + k * 24), (50 + k * 5, 26 + k * 24)], 3.4, depth=1) for k in range(3)]; spear(i, 90)
@ic("storm_wall")
def _(i): [i.arc(c, 50, 96, r, 190, 350, 8, ry=r * 1.35, depth=4) for c, r in (((40, 110, 100), 44), ((90, 200, 170), 33), ((210, 255, 240), 21))]; bolt(i, GOLD, 0, .55)
@ic("sword_charge")
def _(i): [i.poly((150, 190, 255), [(4, y), (52, y - 5), (52, y + 5)], depth=2) for y in (28, 50, 72)]; sword(i, 90, gem=RED)
@ic("sword_flash")
def _(i): slash(i, WHITE, 190, 330, 46, 14, 48, 74); slash(i, CYAN, 200, 320, 38, 8, 48, 80); sword(i, 40, gem=CYAN); i.poly(WHITE, star(80, 18, 14, 3), depth=2)
@ic("sword_sovereign")
def _(i): slash(i, (255, 214, 120), 195, 345, 46, 13, 50, 70); sword(i, 0, blade=WHITE); i.poly(GOLD, [(32, 30), (30, 14), (40, 22), (50, 10), (60, 22), (70, 14), (68, 30)], depth=3)
@ic("sword_whirl")
def _(i): [i.arc(c, 50, 50, 42, a, a + 70, 6, depth=3) for c, a in ((CYAN, 10), (WHITE, 130), (CYAN, 250))]; [sword(i, a) for a in (45, -45)]
@ic("temperature_control", (60, 110, 190))
def _(i): i.box(SILVER, 40, 8, 60, 74, 10, depth=4); i.box(RED, 46, 34, 54, 76, 3, depth=2); i.disc(SILVER, 50, 78, 17, depth=5); i.disc(RED, 50, 78, 12, depth=5); flame(i, 80, 42, .7); [i.line(CYAN, [(20 - 13 * math.cos(a), 42 - 13 * math.sin(a)), (20 + 13 * math.cos(a), 42 + 13 * math.sin(a))], 3.6, depth=1) for a in (0, 1.047, 2.094)]
@ic("tempest_aura", (60, 90, 190))
def _(i): person(i, WHITE, 50, 56, 1.1); [i.arc(c, 50, 50, r, a, a + 120, 5, depth=2) for c, r, a in ((CYAN, 42, 200), (CYAN, 42, 20), (BLUE, 34, 290), (BLUE, 34, 110))]; bolt(i, GOLD, 32, .42); bolt(i, GOLD, -34, .42)
@ic("thunder_roar")
def _(i): dragon(i, (90, 80, 200)); bolt(i, GOLD, 26, .62); [i.arc(WHITE, 62, 64, r, -40, 40, 4, depth=1) for r in (34, 42)]
@ic("windlash")
def _(i): [slash(i, c, 170, 330, r, 10, 54, y) for c, r, y in (((40, 130, 110), 46, 66), ((120, 230, 190), 40, 76), (WHITE, 32, 86))]
def make(a):
    name, el, rar = a; f, bg = D[name]; i = Ic((255, 255, 255)); f(i); col = np.array(bg or EL.get(el, EL[""]), float); em = i.done(big=True); n = N
    yy, xx = np.mgrid[0:n, 0:n] / n; r = np.hypot(xx - .5, yy - .5); t = np.clip(1.05 - r * 1.55, 0, 1)[..., None]; w = (.5 + .5 * np.cos(np.arctan2(yy - .5, xx - .5) * 12 + r * 5))[..., None] * .16
    im = Image.fromarray(np.clip(col * (.22 + t * .85 + w * t) + np.array([6, 7, 14]) * (1 - t), 0, 255).astype(np.uint8)).convert("RGBA"); k = int(n * .80); e = em.resize((k, k), Image.LANCZOS); im.alpha_composite(e, ((n - k) // 2, (n - k) // 2))
    d = ImageDraw.Draw(im); fr = RAR.get(rar, RAR["rare"]); dk = tuple(int(v * .45) for v in fr); u = n / 64
    for o, w_, c in ((0, 1, (8, 10, 18)), (1, 2, fr), (3, 1, dk)): d.rounded_rectangle([o * u, o * u, n - o * u - 1, n - o * u - 1], max(0, 5 - o) * u, outline=(*c, 255), width=int(w_ * u))
    m = Image.new("L", (n, n), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, n - 1, n - 1], 5 * u, fill=255); im.putalpha(m); return name, im.resize((S, S), Image.LANCZOS)
if __name__ == "__main__":
    js = f"import('file://{BP}/scripts/data/skills.js').then(m=>console.log(JSON.stringify(Object.fromEntries(Object.values(m.SKILLS).map(k=>[k.id,[k.element??'',k.rarity,k.type]])))))"
    SK = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout.strip().split("\n")[-1]); print("sem habilidade:", [k for k in D if k not in SK])
    with Pool(4) as p: R = dict(p.map(make, [(k, *SK[k][:2]) for k in D if k in SK], chunksize=3))
    for k, im in R.items():
        im.save(f"{OUT}/skill_{k}.png", optimize=True); q = f"{RP}/textures/items/etheria_sk_{k}.png"
        if SK[k][2] == "active": im.save(q, optimize=True)
    print(len(R), "ícones")
    if "--sheet" in sys.argv:
        W = 11; c = 140; im = Image.new("RGB", (W * c, -(-len(R) // W) * (c + 14)), (18, 22, 40)); d = ImageDraw.Draw(im)
        for n, (i, a) in enumerate(R.items()): x, y = n % W * c, n // W * (c + 14); b = a.resize((128, 128), Image.NEAREST); im.paste(b, (x + 6, y + 4), b); d.text((x + 6, y + 134), i[:21], fill=(200, 205, 230))
        im.save(sys.argv[sys.argv.index("--sheet") + 1])
