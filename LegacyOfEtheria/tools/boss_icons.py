# 8.32: RETRATOS para as listas do Relógio (Altar, Covis, Comandos): cada chefe é o MODELO e a TEXTURA reais do pacote, desenhados por tools/dmesh/render.py
# (pose parada), enquadrados no rosto (humanoides, dragões) ou no corpo inteiro (aranhas, golens). Covis: miniatura da estrutura real (.mcstructure).
# Uso (de LegacyOfEtheria/): python3 tools/boss_icons.py [--sheet folha.png] [--lairs pasta_com_previas] [--check]
import glob, json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path[:0] = [HERE, os.path.join(HERE, "dmesh")]
RP, BP = (os.path.join(ROOT, "LegacyOfEtheria_" + k) for k in ("RP", "BP")); OUT = os.path.join(RP, "textures/ui/etheria"); S = 64; K = 8
IDS = sorted(f[:-11] for f in os.listdir(os.path.join(BP, "functions/etheria/chefe")))
if "--check" in sys.argv:
    miss = [i for i in IDS if not os.path.exists(f"{OUT}/boss_{i}.png")]; print(f"{len(IDS)} chefes, {len(miss)} sem retrato", miss); sys.exit(1 if miss else 0)
from render import Rig
from render_entity import HUM
GEO = {"geometry.humanoid.custom": HUM, "geometry.humanoid.customSlim": HUM}
for f in glob.glob(os.path.join(RP, "models/entity/**/*.json"), recursive=True):
    try: g = json.load(open(f, encoding="utf8"))
    except Exception: continue
    for d in g.get("minecraft:geometry", []): GEO[d["description"]["identifier"]] = d
ENT = {}
for f in glob.glob(os.path.join(RP, "entity/*.json")):
    d = json.load(open(f, encoding="utf8"))["minecraft:client_entity"]["description"]; ENT[d["identifier"].split(":")[1]] = d
DRAGON = {"veldora", "velgrynd", "velzard", "veldanava", "void_dragon"}
# cor do fundo por chefe (o tema dele); o resto usa a cor média viva da própria textura
BG = {"veldora": (40, 90, 230), "velgrynd": (220, 40, 40), "velzard": (150, 190, 255), "veldanava": (40, 200, 200), "void_dragon": (150, 40, 220), "guy_crimson": (210, 30, 40), "rimuru_tempest": (70, 160, 255), "rimuru_senhor_demonio": (70, 130, 255), "rimuru_ogre_fight": (70, 160, 255),
      "milim_nava": (255, 110, 190), "diablo": (190, 30, 60), "boss_goblin_king": (90, 190, 60), "boss_ember_tyrant": (255, 110, 30), "boss_void_lord": (140, 60, 255), "tt_shizue_ifrit": (255, 110, 30), "crystal_tide": (60, 200, 230), "chronoa": (200, 150, 255), "luminous_valentine": (220, 60, 110)}
def norm(g):
    """UV de caixa e geometria sem textura declarada, no formato que o Rig lê"""
    g = json.loads(json.dumps(g)); D = g["description"]; D.setdefault("texture_width", 64); D.setdefault("texture_height", 64)
    for b in g["bones"]:
        b["cubes"] = [c for c in b.get("cubes", []) if "uv" in c]
        for c in b["cubes"]:
            if c.get("inflate"): i = c["inflate"]; c["_size"] = c["size"]
            if isinstance(c["uv"], dict): c["uv"] = {k: v for k, v in c["uv"].items() if "uv_size" in v}
    return g
def pick(i):
    d = ENT[i]; T, Q = d["textures"], d["geometry"]
    k = "dragon_mesh" if i in DRAGON else "default"; g = Q.get(k) or Q.get("human") or next(iter(Q.values())); t = T.get(k) or T.get("p1") or T.get("human") or next(iter(T.values()))
    p = os.path.join(RP, t); p = p + ".png" if os.path.exists(p + ".png") else p + ".tga"
    return norm(GEO[g]), Image.open(p).convert("RGBA")
def shot(R, yaw, pitch, center, scale, n):
    a, b = (np.asarray(R.render({}, yaw, pitch, n, center=center, scale=scale, bg=c, ss=2), np.float32) for c in ((0, 0, 0), (255, 255, 255)))
    g = np.linspace(1.25, 0.75, n)[:, None]; al = 1 - np.clip((b - a).mean(2) / np.clip(255 * g, 0, 255), 0, 1); al[al < 0.02] = 0
    rgb = np.where(al[..., None] > 0.02, a / np.maximum(al[..., None], 0.02), 0); return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al * 255]).astype(np.uint8), "RGBA")
def lift(sub):
    """textura muito escura (chefes do Vazio) clareia até dar para ver no fundo escuro da lista"""
    a = np.asarray(sub, float).copy(); m = a[..., 3] > 128; g = np.clip(78 / max(a[m][:, :3].mean(), 1), 1, 2.3) if m.any() else 1; a[..., :3] = np.clip(a[..., :3] * g, 0, 255); return Image.fromarray(a.astype(np.uint8), "RGBA")
def frame(im_bg, sub, col):
    """fundo com brilho na cor do chefe + retrato com sombra + moldura fina chanfrada (some bem dentro do octógono do Sábio e sozinha nas outras telas)"""
    sub = lift(sub); n = S * K; yy, xx = np.mgrid[0:n, 0:n] / n; r = np.hypot(xx - .5, yy - .42); c = np.array(col, float); base = np.array((10, 12, 24), float)
    f = np.clip(1.15 - r * 1.9, 0, 1)[..., None]; ray = (0.5 + 0.5 * np.cos(np.arctan2(yy - .42, xx - .5) * 14))[..., None] * np.clip(1 - r * 1.7, 0, 1)[..., None] * .22
    im = Image.fromarray(np.clip(base + (c - base) * (f * .62 + ray), 0, 255).astype(np.uint8)).convert("RGBA")
    sh = Image.new("RGBA", (n, n), (0, 0, 0, 0)); sh.paste((0, 0, 0, 190), (0, 0), sub.getchannel("A")); sh = sh.filter(ImageFilter.GaussianBlur(K * 1.6)); im.alpha_composite(sh); im.alpha_composite(sub)
    vg = np.clip((yy - .72) * 2.2, 0, .55); im.alpha_composite(Image.fromarray(np.dstack([np.zeros((n, n, 3)), vg * 255]).astype(np.uint8), "RGBA"))
    q = 7 * K; pts = lambda o: [(q + o * .4, o), (n - q - o * .4, o), (n - o, q + o * .4), (n - o, n - q - o * .4), (n - q - o * .4, n - o), (q + o * .4, n - o), (o, n - q - o * .4), (o, q + o * .4)]
    m = Image.new("L", (n, n), 0); ImageDraw.Draw(m).polygon(pts(0), fill=255); d = ImageDraw.Draw(im)
    hi = tuple(int(v + (255 - v) * .45) for v in col)
    for o, w, k in ((K * .5, K * 1.6, (8, 10, 18)), (K * 1.7, K * 1.5, hi), (K * 3, K * .8, (8, 10, 18))): d.line(pts(o) + [pts(o)[0], pts(o)[1]], fill=(*k, 255), width=int(w), joint="curve")
    im.putalpha(Image.composite(im.getchannel("A"), Image.new("L", (n, n), 0), m)); return im
def finish(im): return im.resize((S, S), Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.8, 70, 2))
def vivid(tex):
    a = np.asarray(tex, float).reshape(-1, 4); a = a[a[:, 3] > 200][:, :3]; s = a.max(1) - a.min(1); a = a[s >= np.quantile(s, .85)] if len(a) else np.array([[120, 120, 200.]]); c = a.mean(0); return tuple(int(v) for v in np.clip(c * 215 / max(c.max(), 1), 25, 255))
def under(R, name):
    kids = {name}
    for n in R.order:
        if R.bones[n].get("parent") in kids: kids.add(n)
    return kids
def portrait(i):
    g, tex = pick(i); R = Rig({"minecraft:geometry": [g]}, tex); V = R.view; P, _ = R.world({}); n = S * K; yaw, pitch = (-28, 6); names = {x.lower(): x for x in R.order}
    head = next((names[k] for k in ("head", "h_head", "bipedhead", "cabeca") if k in names), None) or next((R.order[j] for j, x in enumerate(R.order) if re.search("head", x, re.I)), None)
    hum = "skin" in g["description"]["identifier"] or "humanoid" in g["description"]["identifier"] or "human" in g["description"]["identifier"] or i.startswith(("tt_hinata", "tt_shizue")) and "ifrit" not in i
    if i in DRAGON or (hum and head) or i.startswith("boss_") or i in ("beretta", "carrion", "tt_orc_disaster"):
        if i in DRAGON: yaw, pitch = {"velgrynd": (-30, 5), "velzard": (52, 5), "veldora": (52, 5)}.get(i, (60, 5))
        kid = under(R, head); idx = [j for j, x in enumerate(R.order) if x in (kid if not hum else {head})]; Q = P[np.isin(R.B, idx)].reshape(-1, 3) @ V(yaw, pitch).T
        lo, hi = Q.min(0), Q.max(0); c = (lo + hi) / 2; ext = max(hi[0] - lo[0], hi[1] - lo[1])
        if hum: pv = R.bones[head].get("pivot", [0, 24, 0]); c = (np.array([pv[0], pv[1] + 2.6, 0.]) @ V(yaw, pitch).T); sc = n / 17.5
        elif i in DRAGON:
            sc = n / (ext * {"velzard": .8, "velgrynd": .92}.get(i, .84))
            if i == "velzard": c = c + np.array([-ext * .14, -ext * .2, 0])
        else: sc = n / (ext * 1.75); c = c - np.array([0, ext * .22, 0])
    else:
        yaw, pitch = (-32, 16) if "taratect" in i else (-28, 8); Q = P.reshape(-1, 3) @ V(yaw, pitch).T; lo, hi = (np.quantile(Q, q, axis=0) for q in (.004, .996)); c = (lo + hi) / 2; sc = n * .9 / max(hi[0] - lo[0], hi[1] - lo[1])
    return finish(frame(None, shot(R, yaw, pitch, c, sc, n), BG.get(i) or vivid(tex)))
def lair(p):
    """miniatura do covil: recorta a prévia da estrutura real (tools/lairs.py --preview) e põe na mesma moldura dos retratos"""
    a = np.asarray(Image.open(p).convert("RGB"), float); bg = a[2, 2]; m = np.abs(a - bg).max(2) > 9; ys, xs = np.where(m); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    im = Image.fromarray(np.dstack([a, m * 255.]).astype(np.uint8), "RGBA").crop((x0, y0, x1, y1)); n = S * K; k = n * .97 / max(im.size); im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
    sub = Image.new("RGBA", (n, n), (0, 0, 0, 0)); sub.alpha_composite(im, ((n - im.width) // 2, (n - im.height) // 2)); return finish(frame(None, sub, vivid(im)))
RACE_COL = {"angel": (255, 214, 110), "beastkin": (220, 140, 60), "demon": (200, 40, 70), "dragonoid": (240, 90, 40), "dwarf": (200, 140, 80), "elf": (90, 210, 120), "goblin": (120, 200, 70), "human": (110, 150, 230), "lizardman": (50, 180, 130), "ogre": (230, 80, 60), "slime": (70, 170, 255), "undead": (130, 140, 170), "vampire": (190, 30, 70)}
def race(i):
    """raça: o retrato 3D que o cartão de raça já usa (tools/race_portraits.py), agora também nos botões"""
    a = Image.open(f"{RP}/textures/ui/etheria_sg/race_{i}.png").convert("RGBA"); a = a.crop(a.getbbox()); a = a.crop((0, 0, a.width, min(a.height, int(a.width * 1.12)))); n = S * K; k = n * .93 / a.height; a = a.resize((int(a.width * k), int(a.height * k)), Image.LANCZOS)
    sub = Image.new("RGBA", (n, n), (0, 0, 0, 0)); sub.paste(a, ((n - a.width) // 2, n - a.height)); finish(frame(None, sub, RACE_COL[i])).save(f"{OUT}/race_{i}.png", optimize=True)
def body(i):
    g, tex = pick(i); R = Rig({"minecraft:geometry": [g]}, tex); P, _ = R.world({}); n = S * K; Q = P.reshape(-1, 3) @ R.view(-35, 18).T; lo, hi = Q.min(0), Q.max(0); return finish(frame(None, shot(R, -35, 18, (lo + hi) / 2, n * 1.04 / max(hi[0] - lo[0], hi[1] - lo[1]), n), BG[i]))
def folk(i):
    a = Image.open(f"{OUT}/boss_{i}.png"); a.save(f"{OUT}/lin_{i}.png", optimize=True)
    for f in ("draconic", "true"):
        if os.path.exists(f"{OUT}/form_{i}_{f}.png"): (body(i) if f == "true" else a).save(f"{OUT}/form_{i}_{f}.png", optimize=True)
def job(i):
    try: portrait(i).save(f"{OUT}/boss_{i}.png", optimize=True); return None
    except Exception as e: return f"ERRO {i} {type(e).__name__} {e}"
if __name__ == "__main__":
    if "--races" in sys.argv: [race(r) for r in RACE_COL]; [folk(r) for r in ("veldora", "velgrynd", "velzard", "veldanava")]; sys.argv += ["--only-lairs"]
    from multiprocessing import Pool
    if "--only-lairs" not in sys.argv:
        with Pool(4) as p: [print(e) for e in p.map(job, IDS, chunksize=4) if e]; p.map(race, list(RACE_COL), chunksize=4); p.map(folk, ["veldora", "velgrynd", "velzard", "veldanava"], chunksize=1)
    if "--lairs" in sys.argv:
        for f in sorted(glob.glob(os.path.join(sys.argv[sys.argv.index("--lairs") + 1], "*.png"))): lair(f).save(f"{OUT}/lair_{os.path.basename(f)}", optimize=True)
    F = sorted(glob.glob(f"{OUT}/boss_*.png")) + sorted(glob.glob(f"{OUT}/lair_*.png")) + [f"{OUT}/race_{r}.png" for r in RACE_COL] + sorted(glob.glob(f"{OUT}/lin_*.png")) + sorted(glob.glob(f"{OUT}/form_*.png")); A = {os.path.basename(f)[:-4]: Image.open(f).convert("RGBA") for f in F}
    print(len(A), "retratos e miniaturas,", sum(map(os.path.getsize, F)) // 1024, "KB")
    if "--sheet" in sys.argv:
        W = 11; c = 140; im = Image.new("RGB", (W * c, -(-len(A) // W) * (c + 14)), (18, 22, 40)); d = ImageDraw.Draw(im)
        for n, (i, a) in enumerate(A.items()): x, y = n % W * c, n // W * (c + 14); b = a.resize((128, 128), Image.NEAREST); im.paste(b, (x + 6, y + 4), b); d.text((x + 6, y + 134), i[:21], fill=(200, 205, 230))
        im.save(sys.argv[sys.argv.index("--sheet") + 1])
