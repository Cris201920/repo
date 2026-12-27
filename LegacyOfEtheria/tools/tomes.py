# 8.31: Tomos Mágicos e Manual de Espírito de Luta (data/tomes.js): itens, ícones 64x64 desenhados por código, traduções e sorteio nos baús (loot tables).
# A Torre Arcana Caída usa a tabela própria wg_torre (proporções das Torres de Mago do guia). Idempotente.   Uso: python3 tools/tomes.py [--sheet arquivo.png]
import json, math, os, random, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BP, RP = os.path.join(ROOT, "LegacyOfEtheria_BP"), os.path.join(ROOT, "LegacyOfEtheria_RP")
D = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", f"import('{BP}/scripts/data/tomes.js').then(m=>console.log(JSON.stringify({{t:m.TOMES,l:m.TOME_LOOT}})))"]))
S = 256
LOOK = {"magic_tome_basic": ((58, 118, 70), (26, 58, 36), (170, 245, 150), "elem"), "magic_tome_adv": ((52, 88, 176), (22, 34, 88), (160, 220, 255), "crystal"),
        "magic_tome_rare": ((126, 62, 170), (54, 20, 84), (245, 190, 255), "eye"), "magic_tome_epic": ((44, 26, 40), (14, 6, 16), (255, 176, 60), "pent"), "battlewill_manual": ((168, 58, 40), (82, 20, 18), (255, 214, 110), "fist")}
def lin(a, b, t): return tuple(int(a[k] + (b[k] - a[k]) * t) for k in range(3))
def book(kind):
    hi, lo, glow, emb = LOOK[kind]; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im); rng = random.Random(kind)
    # livro grosso em três quartos: lombada à esquerda, miolo de páginas à direita e embaixo
    A, B, C, E = (62, 34), (206, 20), (222, 200), (78, 222); dx, dy = 14, 16
    d.polygon([(A[0] - 12, A[1] + 8), (B[0] + dx, B[1] + dy), (C[0] + dx, C[1] + dy), (E[0] + 2, E[1] + dy + 4), (E[0] - 16, E[1] - 2)], fill=(12, 8, 14, 255))
    d.polygon([(E[0], E[1]), (C[0], C[1]), (C[0] + dx - 4, C[1] + dy - 6), (E[0] + 4, E[1] + dy - 4)], fill=(236, 222, 184, 255)); d.polygon([(B[0], B[1]), (B[0] + dx - 4, B[1] + dy - 2), (C[0] + dx - 4, C[1] + dy - 6), (C[0], C[1])], fill=(206, 188, 146, 255))
    for i in range(1, 5): t = i / 5; d.line([(E[0] + 4 * t, E[1] + (dy - 4) * t), (C[0] + (dx - 4) * t, C[1] + (dy - 6) * t)], fill=(168, 146, 104, 255), width=1); d.line([(B[0] + (dx - 4) * t, B[1] + (dy - 2) * t), (C[0] + (dx - 4) * t, C[1] + (dy - 6) * t)], fill=(158, 136, 96, 255), width=1)
    d.polygon([(A[0], A[1]), (E[0], E[1]), (E[0] - 14, E[1] - 5), (A[0] - 13, A[1] + 6)], fill=lin(lo, (0, 0, 0), .25) + (255,))
    # capa com degradê e couro gasto
    m = Image.new("L", (S, S), 0); ImageDraw.Draw(m).polygon([A, B, C, E], fill=255); g = Image.new("RGBA", (S, S)); gp = g.load()
    for y in range(S):
        for x in range(S): t = min(1, max(0, (x * .35 + y) / 300)); n = rng.randint(-7, 7); c = lin(hi, lo, t); gp[x, y] = tuple(max(0, min(255, v + n)) for v in c) + (255,)
    im.paste(g, (0, 0), m); d = ImageDraw.Draw(im); P = lambda u, v: (A[0] + (B[0] - A[0]) * u + (E[0] - A[0]) * v, A[1] + (B[1] - A[1]) * u + (E[1] - A[1]) * v)
    gold, gd = lin(glow, (255, 230, 150), .35), lin(glow, (90, 50, 10), .55)
    d.line([A, B], fill=lin(hi, (255, 255, 255), .35) + (255,), width=3); d.line([A, E], fill=lin(hi, (255, 255, 255), .2) + (255,), width=3)
    for q, w, c in ((.07, 6, gd), (.07, 3, gold)): d.line([P(q, q), P(1 - q, q), P(1 - q, 1 - q), P(q, 1 - q), P(q, q)], fill=c + (255,), width=w)
    for u, v, su, sv in ((0, 0, 1, 1), (1, 0, -1, 1), (0, 1, 1, -1), (1, 1, -1, -1)): d.polygon([P(u, v), P(u + su * .17, v), P(u, v + sv * .17)], fill=gd + (255,)); d.polygon([P(u + su * .015, v + sv * .015), P(u + su * .13, v + sv * .015), P(u + su * .015, v + sv * .13)], fill=gold + (255,))
    for v in (.2, .5, .8): a, b = P(0, v - .035), P(0, v + .035); d.polygon([a, b, (b[0] - 13, b[1] - 2), (a[0] - 13, a[1] - 2)], fill=gold + (255,))
    # emblema
    e = Image.new("L", (S, S), 0); q = ImageDraw.Draw(e); cx, cy = P(.5, .5); R = 46; L = lambda pts, w=6: q.line(pts, fill=255, width=w, joint="curve"); pt = lambda a, r: (cx + math.cos(math.radians(a)) * r, cy + math.sin(math.radians(a)) * r)
    if emb != "fist": q.ellipse([cx - R, cy - R, cx + R, cy + R], outline=255, width=5)
    if emb == "elem":
        for a in (45, 135, 225, 315): x, y = pt(a, 24); q.ellipse([x - 11, y - 11, x + 11, y + 11], fill=255)
        L([pt(0, R), pt(180, R)], 4); L([pt(90, R), pt(270, R)], 4)
    elif emb == "crystal": q.polygon([(cx, cy - 36), (cx + 17, cy - 10), (cx + 11, cy + 26), (cx, cy + 36), (cx - 11, cy + 26), (cx - 17, cy - 10)], fill=255); [L([pt(a, 26), pt(a, R - 4)], 4) for a in (20, 160, 200, 340)]
    elif emb == "eye":
        q.polygon([(cx - 36, cy), (cx - 14, cy - 20), (cx + 14, cy - 20), (cx + 36, cy), (cx + 14, cy + 20), (cx - 14, cy + 20)], fill=255); q.ellipse([cx - 13, cy - 13, cx + 13, cy + 13], fill=0); q.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], fill=255)
    elif emb == "pent": V = [pt(-90 + i * 144, R - 3) for i in range(6)]; L(V, 5); q.ellipse([cx - 10, cy - 10, cx + 10, cy + 10], fill=255)
    else:   # punho com aura
        for i in range(4): q.rounded_rectangle([cx - 32 + i * 16, cy - 24, cx - 18 + i * 16, cy + 8], 6, fill=255)
        q.rounded_rectangle([cx - 32, cy + 2, cx + 30, cy + 30], 8, fill=255); q.rounded_rectangle([cx - 42, cy - 8, cx - 24, cy + 22], 8, fill=255); [L([pt(a, 46), pt(a, 60)], 6) for a in (-130, -108, -90, -72, -50)]
        for i in range(1, 4): L([(cx - 33 + i * 16, cy - 22), (cx - 33 + i * 16, cy + 4)], 2) if False else q.line([(cx - 33 + i * 16, cy - 24), (cx - 33 + i * 16, cy + 6)], fill=0, width=3)
    ly = lambda c, mk, k=1.0: Image.merge("RGBA", [Image.new("L", (S, S), v) for v in c] + [mk.point(lambda v: int(v * k))])
    im.alpha_composite(ly(glow, e.filter(ImageFilter.GaussianBlur(9)), .9)); im.alpha_composite(ly(lin(lo, (0, 0, 0), .5), e.filter(ImageFilter.MaxFilter(7)), .8)); im.alpha_composite(ly(lin(glow, (255, 255, 255), .55), e))
    # brilho em volta
    a = im.getchannel("A"); out = Image.new("RGBA", (S, S), (0, 0, 0, 0)); out.alpha_composite(ly(glow, a.filter(ImageFilter.GaussianBlur(10)), .55)); out.alpha_composite(im)
    return out.resize((64, 64), Image.LANCZOS)
def dump(p, o, **k): open(p, "w").write(json.dumps(o, ensure_ascii=False, **k))
def main():
    it = f"{RP}/textures/item_texture.json"; J = json.load(open(it)); lang = {}; ims = []
    for t in D["t"]:
        n = t["id"].split(":")[1]; im = book(n); ims.append(im); im.save(f"{RP}/textures/items/etheria_{n}.png", optimize=True); J["texture_data"][f"etheria_{n}"] = {"textures": f"textures/items/etheria_{n}"}; lang[f"item.{t['id']}"] = t["name"]
        dump(f"{BP}/items/{n}.json", {"format_version": "1.21.60", "minecraft:item": {"description": {"identifier": t["id"], "menu_category": {"category": "items"}}, "components": {"minecraft:icon": {"textures": {"default": f"etheria_{n}"}},
             "minecraft:display_name": {"value": f"{t['col']}{t['name']}§r\n§7Use para aprender uma {'arte' if n == 'battlewill_manual' else 'magia'}"}, "minecraft:max_stack_size": 16, "minecraft:glint": t["rarity"] in ("epic", "legendary")}}}, indent=1)
    dump(it, J, indent=1)
    for L in ("pt_BR", "en_US"):
        p = f"{RP}/texts/{L}.lang"; T = [l for l in open(p, encoding="utf-8").read().split("\n") if l.split("=")[0] not in lang]
        while T and not T[-1].strip(): T.pop()
        open(p, "w", encoding="utf-8").write("\n".join(T + [f"{k}={v}" for k, v in lang.items()]) + "\n")
    # baús
    LT = f"{BP}/loot_tables/etheria"; mine = lambda q: any("etheria:magic_tome_" in json.dumps(e) for e in q["entries"])
    def pool(o):
        q = {"rolls": o["rolls"][0] if o["rolls"][0] == o["rolls"][1] else {"min": o["rolls"][0], "max": o["rolls"][1]}, "entries": [{"type": "item", "name": "etheria:" + k, "weight": w} if k else {"type": "empty", "weight": w} for k, w in o["w"].items()]}
        if o["chance"] < 1: q["conditions"] = [{"condition": "random_chance", "chance": o["chance"]}]
        return q
    use = {"wg_tier1": "1", "wg_tier2": "2", "wg_tier3": "3", "dg_masmorra_goblin": "2", "dg_castelo_celestial": "3", "dg_fortaleza_sombria": "3", "dg_santuario_submerso": "3", "dg_santuario_vazio": "3"}
    for f, k in use.items():
        J = json.load(open(f"{LT}/{f}.json")); J["pools"] = [q for q in J["pools"] if not mine(q)] + [pool(D["l"][k])]; dump(f"{LT}/{f}.json", J, indent=1)
    J = json.load(open(f"{LT}/wg_tier3.json")); J["pools"] = [q for q in J["pools"] if not mine(q)] + [pool(D["l"]["torre"])]; dump(f"{LT}/wg_torre.json", J, indent=1)
    p = f"{BP}/structures/etheria_nat/ruina_torre.mcstructure"; n = 0
    if os.path.exists(p):   # mesmo tamanho de texto (8 letras): o arquivo continua válido
        b = open(p, "rb").read(); c = b.replace(b"etheria/wg_tier3.json", b"etheria/wg_torre.json").replace(b"etheria/wg_tier2.json", b"etheria/wg_torre.json"); n = c.count(b"wg_torre.json"); c != b and open(p, "wb").write(c)
    if "--sheet" in sys.argv:
        s = Image.new("RGB", (len(ims) * 136 + 8, 144), (60, 62, 74)); [s.paste(i.resize((128, 128), Image.NEAREST), (8 + k * 136, 8), i.resize((128, 128), Image.NEAREST)) for k, i in enumerate(ims)]; s.save(sys.argv[sys.argv.index("--sheet") + 1])
    print(f"tomos: {len(ims)} | tabelas de baú: {len(use) + 1} | baús da Torre Arcana: {n}")
if __name__ == "__main__": main()
