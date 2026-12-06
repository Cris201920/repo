"""Prévia isométrica das estruturas (.mcstructure -> PNG). Uso: python3 tools/struct_preview.py [saida.png] [nome ...]
Não é captura do jogo: cada bloco é um cubo com cor por nome do bloco. Mostra só a superfície visível."""
import os, sys, math, hashlib
sys.path.insert(0, os.path.dirname(__file__))
import tnbt
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SD = os.path.join(ROOT, "LegacyOfEtheria_BP/structures/etheria")
COL = [("water", (50, 90, 200)), ("lava", (240, 120, 30)), ("grass", (96, 160, 64)), ("leaves", (50, 110, 50)), ("log", (110, 80, 50)), ("planks", (170, 130, 80)),
       ("deepslate", (70, 70, 78)), ("blackstone", (50, 44, 54)), ("nether_brick", (80, 30, 36)), ("netherrack", (120, 50, 50)), ("quartz", (232, 226, 214)), ("purpur", (160, 110, 170)),
       ("end_stone", (220, 220, 160)), ("obsidian", (30, 20, 50)), ("prismarine", (80, 160, 150)), ("sea_lantern", (200, 240, 230)), ("glowstone", (250, 220, 120)), ("gold", (250, 210, 60)),
       ("iron", (210, 210, 210)), ("diamond", (90, 220, 220)), ("amethyst", (150, 100, 200)), ("stone_brick", (125, 125, 125)), ("cobble", (110, 110, 110)), ("stone", (130, 130, 130)),
       ("sand", (225, 210, 150)), ("dirt", (120, 85, 55)), ("snow", (245, 245, 250)), ("ice", (150, 190, 240)), ("glass", (190, 225, 240)), ("brick", (150, 80, 70)),
       ("wool", (230, 230, 230)), ("concrete", (200, 200, 200)), ("terracotta", (170, 100, 80)), ("carpet", (180, 60, 60)), ("chest", (170, 110, 40)), ("torch", (255, 200, 80)),
       ("lantern", (255, 200, 80)), ("bookshelf", (140, 100, 60)), ("fence", (150, 110, 70)), ("slab", (140, 140, 140)), ("stairs", (140, 140, 140)), ("wall", (125, 125, 125))]
COLORS = {"white": (235, 235, 235), "red": (190, 50, 50), "blue": (50, 70, 190), "green": (70, 130, 50), "black": (35, 35, 40), "yellow": (230, 200, 50), "purple": (130, 60, 170), "orange": (220, 130, 40), "pink": (230, 130, 170), "gray": (110, 110, 115), "cyan": (40, 150, 160), "brown": (110, 75, 50), "light_blue": (110, 170, 230), "lime": (130, 200, 50), "magenta": (190, 70, 190)}
def color(n):
    n = n.replace("minecraft:", "")
    for c, rgb in COLORS.items():
        if n.startswith(c + "_") and any(k in n for k in ("wool", "concrete", "terracotta", "carpet", "glass", "bed")): return rgb
    for k, rgb in COL:
        if k in n: return rgb
    h = hashlib.md5(n.encode()).digest(); return (90 + h[0] % 120, 90 + h[1] % 120, 90 + h[2] % 120)
def load(name):
    p = os.path.join(SD, name + ".mcstructure")
    _, (t, root) = tnbt.read(p)
    sx, sy, sz = tnbt.get(root, "size")[1][1]
    st = tnbt.get(root, "structure")[1]
    l0 = [lay[1] for lay in tnbt.get(st, "block_indices")[1][1]][0]
    pal = tnbt.get(tnbt.get(tnbt.get(st, "palette")[1], "default")[1], "block_palette")[1][1]
    names = [tnbt.get(q, "name")[1] for q in pal]
    return (sx, sy, sz), l0, names
def render(name, maxpx=620):
    (sx, sy, sz), l0, names = load(name)
    air = {i for i, n in enumerate(names) if n in ("minecraft:air", "minecraft:structure_void", "minecraft:light_block", "minecraft:barrier") or "light_block" in n or "barrier" in n}
    cols = [color(n) for n in names]
    def solid(x, y, z):
        if not (0 <= x < sx and 0 <= y < sy and 0 <= z < sz): return False
        v = l0[x * sy * sz + y * sz + z]; return v >= 0 and v not in air
    vox = []
    for x in range(sx):
        for y in range(sy):
            base = x * sy * sz + y * sz
            for z in range(sz):
                v = l0[base + z]
                if v < 0 or v in air: continue
                if solid(x, y + 1, z) and solid(x + 1, y, z) and solid(x, y, z + 1): continue
                vox.append((x + y + z, x, y, z, v))
    vox.sort()
    s = max(1.0, min(6.0, maxpx / ((sx + sz) * 0.87 + 4)))
    W = int((sx + sz) * 0.87 * s) + 8; H = int((sx + sz) * 0.5 * s + sy * s) + 8
    im = Image.new("RGB", (W, H), (22, 26, 38)); d = ImageDraw.Draw(im)
    cx = sz * 0.87 * s + 4
    for _, x, y, z, v in vox:
        u = cx + (x - z) * 0.87 * s; w = (x + z) * 0.5 * s + (sy - y) * s + 4
        r, g, b = cols[v]; a = 0.87 * s; h = 0.5 * s
        top = [(u, w - h), (u + a, w), (u, w + h), (u - a, w)]
        d.polygon(top, fill=(min(255, int(r * 1.1)), min(255, int(g * 1.1)), min(255, int(b * 1.1))))
        d.polygon([(u - a, w), (u, w + h), (u, w + h + s), (u - a, w + s)], fill=(int(r * .75), int(g * .75), int(b * .75)))
        d.polygon([(u + a, w), (u, w + h), (u, w + h + s), (u + a, w + s)], fill=(int(r * .55), int(g * .55), int(b * .55)))
    return im, (sx, sy, sz)
def sheet(names, out, cols=3, cell=(640, 520)):
    F = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 16)
    rows = (len(names) + cols - 1) // cols
    sh = Image.new("RGB", (cols * cell[0], rows * (cell[1] + 28)), (14, 16, 24)); d = ImageDraw.Draw(sh)
    for i, n in enumerate(names):
        im, sz = render(n)
        im.thumbnail((cell[0] - 10, cell[1] - 10))
        x, y = (i % cols) * cell[0], (i // cols) * (cell[1] + 28)
        d.text((x + 8, y + 4), f"{n}  ({sz[0]}×{sz[1]}×{sz[2]})", font=F, fill=(240, 230, 190))
        sh.paste(im, (x + (cell[0] - im.width) // 2, y + 28 + (cell[1] - im.height) // 2))
    sh.save(out); print(out, sh.size)
if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "estruturas.png"
    names = sys.argv[2:] or ["dg_castelo_celestial", "dg_fortaleza_sombria", "dg_masmorra_goblin", "dg_santuario_submerso", "dg_santuario_vazio", "wg_luminus_reino"]
    sheet(names, out)
