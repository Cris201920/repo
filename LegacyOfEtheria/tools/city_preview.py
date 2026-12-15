"""Prévia das CIDADES procedurais a partir dos dados do simulador (tools/sim/citysim.mjs --dump <dir>).
Uso: python3 tools/city_preview.py <dir_dados> <dir_saida>
Para cada cidade: vista de cima (cor do bloco do topo, sombreada pela altura; contorno dos lotes) + 2 perfis de terreno (cortes leste-oeste e
norte-sul pelo centro: blocos da cidade e a linha do terreno natural ANTES da obra em vermelho). Não é captura do jogo."""
import os, sys, json, glob
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageDraw
try:
    from struct_preview import color as base_color
except Exception:  # sem tnbt: cores simples
    base_color = lambda n: (150, 150, 150)

EXTRA = {"grass_block": (96, 160, 64), "coarse_dirt": (120, 90, 60), "gravel": (135, 128, 125), "grass_path": (160, 140, 90), "polished_deepslate": (72, 72, 78),
         "deepslate_bricks": (84, 84, 92), "cobbled_deepslate": (78, 78, 82), "crimson_nylium": (150, 30, 40), "red_nether_brick": (110, 20, 24),
         "polished_blackstone_bricks": (52, 46, 56), "polished_blackstone": (58, 52, 62), "spruce_log": (90, 64, 40), "brown_wool": (120, 80, 50), "hay_block": (200, 170, 40),
         "cherry_planks": (225, 175, 170), "moss_block": (90, 120, 50), "smooth_stone": (160, 160, 160), "mossy_stone_bricks": (110, 125, 100), "water": (50, 90, 200),
         "oak_leaves": (50, 110, 50), "oak_log": (110, 80, 50), "sand": (225, 210, 150), "air": (22, 26, 38)}
def col(n):
    return EXTRA.get(n) or base_color("minecraft:" + n)

def render(d, out):
    n, E, top, hgt = d["n"], d["E"], d["top"], d["hgt"]
    s = max(3, min(7, 560 // n))
    hmin, hmax = min(hgt), max(hgt)
    W1 = n * s
    prof_h = (len(d["profX"][0]["col"])) * 3
    W = W1 + 2 * n * 3 + 40
    H = max(W1, 2 * prof_h + 30) + 34
    im = Image.new("RGB", (W, H), (18, 20, 28)); dr = ImageDraw.Draw(im)
    dr.text((8, 6), d["title"] + f"  (y praça {d['y']}, {len(d['buildings'])} prédios)", fill=(235, 235, 235))
    oy = 26
    for j in range(n):
        for i in range(n):
            k = j * n + i; c = col(top[k]); f = 0.65 + 0.35 * ((hgt[k] - hmin) / max(1, hmax - hmin))
            dr.rectangle([i * s, oy + j * s, i * s + s - 1, oy + j * s + s - 1], fill=tuple(min(255, int(v * f)) for v in c))
    for b in d["buildings"]:
        x0, z0 = (b["x0"] + E) * s, (b["z0"] + E) * s + oy
        dr.rectangle([x0, z0, x0 + b["W"] * s - 1, z0 + b["D"] * s - 1], outline=(255, 255, 255))
        dr.text((x0 + 2, z0 + 1), b["kind"][:4], fill=(255, 255, 0))
    for sp in d["npcs"]:
        if sp: dr.ellipse([(sp[0] + E) * s, oy + (sp[2] + E) * s, (sp[0] + E) * s + s, oy + (sp[2] + E) * s + s], fill=(0, 255, 255))
    # perfis
    px = W1 + 20
    for t, key in ((0, "profX"), (1, "profZ")):
        y0 = oy + t * (prof_h + 16)
        dr.text((px, y0 - 12), "corte leste-oeste" if key == "profX" else "corte norte-sul", fill=(200, 200, 200))
        cols = d[key]; ny = len(cols[0]["col"])
        for i, c in enumerate(cols):
            for yy, name in enumerate(c["col"]):
                if name == "air": continue
                dr.rectangle([px + i * 3, y0 + (ny - 1 - yy) * 3, px + i * 3 + 2, y0 + (ny - 1 - yy) * 3 + 2], fill=col(name))
            ny_nat = c["nat"] - d["y0"]
            if 0 <= ny_nat < ny: dr.rectangle([px + i * 3, y0 + (ny - 1 - ny_nat) * 3, px + i * 3 + 2, y0 + (ny - 1 - ny_nat) * 3], fill=(255, 40, 40))
    im.save(out)

if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    os.makedirs(dst, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(src, "*.json"))):
        d = json.load(open(f)); o = os.path.join(dst, os.path.basename(f)[:-5] + ".png"); render(d, o); print(o)
