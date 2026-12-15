# 10.x - TRANSFORMAÇÕES DA RAÇA FERA POR ESPÉCIE (Leão de Carrion · Lobo · Tigre) com surgimento PROGRESSIVO no modelo 3D.
# Gerador idempotente (substitui a fiação de tools/beast_bodies.py, que agora só fornece o leão e as funções de textura):
#  (1) 9 geometrias (3 espécies x 3 formas: híbrida = Forma Fera, completa = Rei Besta, desperta = Besta Real), MESMO esqueleto:
#      root, waist, body, fur, evo, spines, mane, head, snout, jaw, ear_l, ear_r, horns, fur_h, evo_h, leftArm/rightArm, claws_l/claws_r,
#      leftItem/rightItem, leftLeg/rightLeg, toes_l/toes_r, tail0..tail5. Os ossos de TRAÇO (focinho, orelhas, garras, dedos, cauda, pelagem,
#      juba, chifres, espinhos) são escalados pelas animações de transição -> orelhas/garras surgem primeiro (forma parcial), depois focinho,
#      presas, cauda e pelagem (híbrida), por fim juba/chifres/espinhos (completa/desperta). "evo"/"evo_h" = peças da forma EVOLUÍDA
#      (estágio 3+ ou Lorde: etheria:tier / etheria:lord, propriedades já sincronizadas).
#  (2) 9 texturas 512 px INDEXADAS (paleta; pintura 3D por texel de tools/beast_hd.py), olhos/marcas brilhantes pelo alfa (material entity_emissive_alpha = Material.tr_glow).
#  (3) animações PEQUENAS em 3 arquivos (vida, marcha/ataque por espécie, transições), só com anim_time / is_on_ground / is_sneaking /
#      modified_move_speed / query.property; loops com animation_length 3600; transições "hold_on_last_frame".
#  (4) render controller (índice = bsp*3 + bform-1), player.entity.json (geometrias/texturas/animações/animate/escala) e BP player.json
#      (propriedades etheria:bsp 0..2 e etheria:btr 0..6, client_sync -> todo jogador vê a mesma forma e a mesma transição).
# Uso: python3 tools/beast_species.py
import json, math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import beast_bodies as BB
from beast_bodies import Geo, fur, grad, flat, plate, flame, eye, vnoise, SW, TW, R2

RP, BP = BB.RP, BB.BP
SPECIES = ["leao", "lobo", "tigre"]
FORMS = ["fera", "rei", "real"]
FACTOR = {"leao": BB.FACTOR, "lobo": {"fera": 1.2, "rei": 1.42, "real": 1.65}, "tigre": {"fera": 1.12, "rei": 1.32, "real": 1.55}}
GLOW = {"eye", "glow", "glow2"}                 # material inteiro brilha (alfa 0)
MAX_CUBES = 400

# ------------------------------------------------------------------ texturas (lobo / tigre); leão = beast_bodies.PAL
def striped(rng, base, dark, stripe, freq=0.55, thr=0.7, strands=60):
    img = fur(rng, base, dark, strands=strands); w = vnoise(rng, SW, 3); m = np.zeros((SW, SW), bool)
    for y in range(SW):
        for x in range(SW):
            if math.sin((y * freq + x * 0.16) + w[y, x] * 5.0) > thr: m[y, x] = True
    img[m] = np.array(stripe, float) * 0.85 + img[m] * 0.15
    return img, m

def runes(rng, base, line):
    img = flat(rng, base, 6); m = np.zeros((SW, SW), bool)
    for _ in range(5):
        x, y = rng.integers(2, SW - 2), rng.integers(2, SW - 2)
        for k in range(rng.integers(5, 10)):
            m[y % SW, x % SW] = True; x += rng.integers(-1, 2); y += 1
    img[m] = line
    return img, m

PAL = {
    "lobo": {
        "fera": dict(fur=lambda r: fur(r, (122, 118, 112), (70, 66, 62)), fur_dark=lambda r: fur(r, (66, 62, 60), (36, 34, 34)),
                     fur_light=lambda r: fur(r, (204, 196, 180), (150, 140, 124), strands=40), fur_s=lambda r: fur(r, (104, 98, 92), (50, 46, 44), strands=110),
                     skin=lambda r: flat(r, (34, 30, 32)), claw=lambda r: grad(r, (236, 230, 214), (70, 64, 60), 9), teeth=lambda r: flat(r, (244, 240, 228), 3),
                     eye=lambda r: eye(r, (255, 196, 60), (200, 120, 20)), mouth=lambda r: flat(r, (96, 20, 28)), ear_in=lambda r: flat(r, (92, 70, 70), 6),
                     bone=lambda r: grad(r, (236, 230, 210), (150, 140, 120), 24, 8), glow=lambda r: grad(r, (255, 220, 120), (255, 150, 40), 20, 4)),
        "rei": dict(fur=lambda r: fur(r, (84, 82, 86), (40, 38, 44)), fur_dark=lambda r: fur(r, (44, 42, 48), (20, 20, 24)),
                    fur_light=lambda r: fur(r, (176, 172, 168), (110, 106, 104), strands=40), fur_s=lambda r: fur(r, (64, 62, 68), (28, 26, 30), strands=120),
                    skin=lambda r: flat(r, (26, 24, 28)), claw=lambda r: grad(r, (232, 226, 210), (40, 36, 36), 12), teeth=lambda r: flat(r, (240, 236, 224), 3),
                    eye=lambda r: eye(r, (255, 230, 70), (230, 150, 10)), mouth=lambda r: flat(r, (90, 14, 22)), ear_in=lambda r: flat(r, (70, 56, 58), 6),
                    bone=lambda r: grad(r, (230, 224, 204), (130, 120, 100), 24, 8), scar=lambda r: fur(r, (80, 78, 82), (40, 38, 42), scar=(200, 190, 190)),
                    glow=lambda r: grad(r, (255, 230, 120), (255, 160, 40), 20, 4)),
        "real": dict(fur=lambda r: fur(r, (196, 204, 222), (120, 132, 160)), fur_dark=lambda r: fur(r, (92, 104, 138), (48, 56, 84)),
                     fur_light=lambda r: fur(r, (236, 242, 255), (180, 192, 220), strands=40), fur_s=lambda r: fur(r, (150, 162, 190), (80, 92, 124), strands=120),
                     skin=lambda r: flat(r, (40, 44, 64)), claw=lambda r: grad(r, (230, 246, 255), (90, 140, 220), 14), teeth=lambda r: flat(r, (244, 248, 255), 3),
                     eye=lambda r: eye(r, (120, 230, 255), (40, 140, 255)), mouth=lambda r: flat(r, (40, 20, 60)), ear_in=lambda r: flat(r, (120, 130, 180), 6),
                     bone=lambda r: grad(r, (240, 248, 255), (150, 180, 230), 24, 8), runes=lambda r: runes(r, (150, 162, 190), (120, 230, 255)),
                     glow=lambda r: grad(r, (230, 250, 255), (90, 190, 255), 20, 4), glow2=lambda r: grad(r, (200, 240, 255), (120, 160, 255), 14, 6)),
    },
    "tigre": {
        "fera": dict(fur=lambda r: striped(r, (214, 124, 40), (150, 80, 24), (34, 22, 16)), fur_dark=lambda r: fur(r, (150, 82, 26), (80, 42, 14)),
                     fur_light=lambda r: fur(r, (240, 228, 206), (190, 172, 150), strands=40), fur_s=lambda r: striped(r, (200, 112, 34), (140, 70, 20), (30, 20, 14), 0.8, 0.55)[0],
                     skin=lambda r: flat(r, (60, 34, 30)), claw=lambda r: grad(r, (240, 234, 220), (110, 96, 84), 9), teeth=lambda r: flat(r, (246, 242, 230), 3),
                     eye=lambda r: eye(r, (170, 240, 90), (80, 170, 30)), mouth=lambda r: flat(r, (120, 30, 40)), ear_in=lambda r: flat(r, (230, 200, 180), 6),
                     bone=lambda r: grad(r, (240, 232, 214), (160, 140, 110), 24, 8), glow=lambda r: grad(r, (255, 236, 120), (255, 170, 50), 20, 4)),
        "rei": dict(fur=lambda r: striped(r, (226, 116, 30), (150, 70, 16), (24, 16, 12), 0.6, 0.6), fur_dark=lambda r: fur(r, (130, 62, 18), (64, 30, 10)),
                    fur_light=lambda r: fur(r, (246, 236, 218), (196, 180, 156), strands=40), fur_s=lambda r: striped(r, (212, 104, 26), (130, 60, 14), (22, 14, 10), 0.85, 0.5)[0],
                    skin=lambda r: flat(r, (50, 26, 22)), claw=lambda r: grad(r, (240, 234, 220), (60, 50, 44), 12), teeth=lambda r: flat(r, (246, 242, 230), 3),
                    eye=lambda r: eye(r, (255, 220, 60), (220, 120, 10)), mouth=lambda r: flat(r, (110, 24, 34)), ear_in=lambda r: flat(r, (230, 196, 176), 6),
                    bone=lambda r: grad(r, (240, 232, 214), (150, 130, 100), 24, 8), plate=lambda r: plate(r, (226, 214, 186), (90, 50, 20)),
                    glow=lambda r: grad(r, (255, 236, 120), (255, 170, 50), 20, 4)),
        "real": dict(fur=lambda r: striped(r, (44, 36, 52), (20, 16, 26), (150, 90, 255), 0.6, 0.62), fur_dark=lambda r: fur(r, (26, 22, 32), (10, 8, 14)),
                     fur_light=lambda r: fur(r, (110, 100, 124), (60, 54, 70), strands=40), fur_s=lambda r: striped(r, (36, 30, 44), (14, 12, 18), (170, 110, 255), 0.85, 0.5),
                     skin=lambda r: flat(r, (20, 16, 24)), claw=lambda r: grad(r, (236, 220, 255), (90, 50, 160), 12), teeth=lambda r: flat(r, (240, 236, 250), 3),
                     eye=lambda r: eye(r, (220, 150, 255), (140, 60, 255)), mouth=lambda r: flat(r, (60, 10, 60)), ear_in=lambda r: flat(r, (90, 70, 110), 6),
                     bone=lambda r: grad(r, (230, 220, 250), (90, 70, 140), 24, 8), plate=lambda r: plate(r, (60, 50, 74), (150, 90, 255)),
                     glow=lambda r: grad(r, (236, 200, 255), (150, 80, 255), 20, 4), glow2=lambda r: grad(r, (200, 160, 255), (110, 40, 220), 14, 6)),
    },
}

def build_texture(sp, form):
    """atlas 256 px; cada material = amostra 32x32. Devolve (imagem RGBA indexada para salvar, slots)."""
    if sp == "leao":
        tex, slots = BB.build_texture(form); a = np.array(tex)
        glow = {"eye"} | ({"mane"} if form == "real" else set())
        for m in glow:
            u, v = slots[m]; a[v:v + SW, u:u + SW, 3] = 0
        return Image.fromarray(a, "RGBA"), slots
    rng = np.random.default_rng(311 + SPECIES.index(sp) * 7 + FORMS.index(form)); atlas = np.zeros((TW, TW, 4), np.uint8); slots = {}
    for i, (m, fn) in enumerate(PAL[sp][form].items()):
        u, v = (i % 8) * SW, (i // 8) * SW; r = fn(rng); mask = None
        if isinstance(r, tuple): r, mask = r
        atlas[v:v + SW, u:u + SW, :3] = np.clip(r, 0, 255).astype(np.uint8); atlas[v:v + SW, u:u + SW, 3] = 255
        if m in GLOW: atlas[v:v + SW, u:u + SW, 3] = 0
        elif mask is not None and (form == "real" or m == "runes"): atlas[v:v + SW, u:u + SW, 3][mask] = 0     # listras/runas brilhantes da forma desperta
        slots[m] = (u, v)
    return Image.fromarray(atlas, "RGBA"), slots

def save_indexed(img, path, colors=160):
    """PNG com paleta (arquivo pequeno para celular). Mantém o alfa 0/255 (brilho) separado das cores."""
    a = np.array(img); alpha = a[:, :, 3].copy()
    q = Image.fromarray(a[:, :, :3], "RGB").quantize(colors=colors - 8, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()[: (colors - 8) * 3]; idx = np.array(q)
    # índices >= colors-8 viram a versão "brilhante" (alfa 0) das mesmas cores -> paleta RGBA com tRNS
    out_idx = idx.astype(np.int32); glow = alpha == 0
    P = Image.fromarray(out_idx.astype(np.uint8), "P")
    # cores brilhantes: duplica a paleta e desloca os índices dos pixels com alfa 0
    n = colors - 8
    if glow.any():
        used = sorted(set(out_idx[glow].tolist()))
        extra = {c: n + k for k, c in enumerate(used[: 255 - n])}
        pal2 = pal + sum((pal[c * 3: c * 3 + 3] for c in extra), [])
        for c, k in extra.items(): out_idx[glow & (idx == c)] = k
        P = Image.fromarray(out_idx.astype(np.uint8), "P"); P.putpalette(pal2)
        P.info["transparency"] = bytes([255] * n + [0] * len(extra))
    else: P.putpalette(pal)
    P.save(path, optimize=True, transparency=P.info.get("transparency"))

# ------------------------------------------------------------------ geometria (lobo / tigre)
P = {
    "lobo": {
        "fera": dict(hip=12.5, hipx=2.3, torso=(9, 12.5, 6), belly=(7, 5, 5), hunch=28, sh=(5.6, 24), head=(6.2, 5.6, 6.2), snout=(3.4, 2.8, 6.2),
                     up=(3.4, 6.0), fore=(3.8, 6.0), hand=(3.6, 2.4, 3.4), claw=(0.7, 4.4), leg=(4.2, 3.0, 2.6), paw=(3.6, 1.5, 4.6), ear=(1.9, 5.8), fang=2.0,
                     tail=[(3.2, 3.2, 3.4), (3.8, 3.8, 3.4), (4.0, 4.0, 3.4), (3.6, 3.6, 3.2), (2.8, 2.8, 3.0), (1.8, 1.8, 2.2)], trot=[-38, 6, 6, 4, 4, 2]),
        "rei": dict(hip=13.5, hipx=3.0, torso=(13, 14.5, 8.5), belly=(10, 6, 7), hunch=32, sh=(8.0, 27.5), head=(7.4, 6.6, 7.4), snout=(4.4, 3.4, 7.6),
                    up=(4.6, 7.0), fore=(5.2, 7.2), hand=(4.8, 3, 4.4), claw=(0.9, 6.0), leg=(5.4, 4.0, 3.4), paw=(4.6, 1.8, 5.6), ear=(2.2, 6.6), fang=2.8,
                    tail=[(3.8, 3.8, 3.8), (4.6, 4.6, 3.8), (4.8, 4.8, 3.8), (4.2, 4.2, 3.6), (3.2, 3.2, 3.2), (2.0, 2.0, 2.4)], trot=[-32, 6, 6, 4, 4, 2]),
        "real": dict(hip=14.5, hipx=3.6, torso=(16, 15.5, 10), belly=(12, 6.5, 8), hunch=30, sh=(9.8, 29.5), head=(8.2, 7.2, 8.0), snout=(5.0, 3.8, 8.6),
                     up=(5.4, 8.0), fore=(6.0, 8.4), hand=(5.4, 3, 5), claw=(1.0, 8.0), leg=(6.2, 4.6, 4.0), paw=(5.2, 2, 6.2), ear=(2.4, 7.6), fang=3.4,
                     tail=[(4.4, 4.4, 4.2), (5.2, 5.2, 4.2), (5.4, 5.4, 4.2), (4.6, 4.6, 4.0), (3.4, 3.4, 3.6), (2.2, 2.2, 2.8)], trot=[-26, 6, 6, 4, 4, 2]),
    },
    "tigre": {
        "fera": dict(hip=12, hipx=2.5, torso=(10.5, 12, 6.6), belly=(8, 5, 5.4), hunch=18, sh=(6.4, 23), head=(7.4, 6.2, 6.4), snout=(5.0, 3.2, 3.0),
                     up=(4.0, 5.6), fore=(4.6, 5.6), hand=(4.4, 2.6, 4.0), claw=(0.8, 3.6), leg=(4.6, 3.4, 3.0), paw=(4.2, 1.6, 4.6), ear=(2.6, 2.4), fang=3.0,
                     tail=[(2.6, 2.6, 4.0), (2.4, 2.4, 4.0), (2.2, 2.2, 4.0), (2.0, 2.0, 3.8), (1.8, 1.8, 3.6), (1.6, 1.6, 3.2)], trot=[-22, -6, 4, 8, 12, 16]),
        "rei": dict(hip=13, hipx=3.2, torso=(15.5, 14, 9.4), belly=(11, 6, 7.6), hunch=20, sh=(9.4, 26), head=(8.6, 7.2, 7.4), snout=(5.8, 3.8, 3.6),
                    up=(5.8, 6.6), fore=(6.6, 6.8), hand=(5.6, 3, 5.0), claw=(1.0, 5.0), leg=(6.0, 4.4, 3.8), paw=(5.2, 1.9, 5.6), ear=(3.0, 2.8), fang=4.6,
                    tail=[(3.2, 3.2, 4.4), (3.0, 3.0, 4.4), (2.8, 2.8, 4.4), (2.5, 2.5, 4.2), (2.2, 2.2, 4.0), (1.9, 1.9, 3.6)], trot=[-20, -6, 4, 8, 12, 16]),
        "real": dict(hip=14, hipx=3.8, torso=(18, 15, 11), belly=(13, 6.5, 9), hunch=22, sh=(11, 27.6), head=(9.2, 7.6, 8.2), snout=(6.4, 4.0, 4.2),
                     up=(6.6, 8.0), fore=(7.4, 8.2), hand=(6.0, 3.2, 5.6), claw=(1.1, 7.0), leg=(6.8, 5.0, 4.4), paw=(5.8, 2.1, 6.2), ear=(3.2, 3.2), fang=6.4,
                     tail=[(3.6, 3.6, 4.6), (3.4, 3.4, 4.6), (3.2, 3.2, 4.6), (2.9, 2.9, 4.4), (2.5, 2.5, 4.2), (2.1, 2.1, 4.0)], trot=[-18, -6, 4, 8, 12, 18]),
    },
}

def build_sp(sp, form, slots):
    p = P[sp][form]; G = Geo(f"geometry.etheria_beastform_{sp}_{form}", slots, 1300 + SPECIES.index(sp) * 10 + FORMS.index(form)); R = G.rng
    W, T = sp == "lobo", sp == "tigre"; F, K, X = form == "fera", form == "rei", form == "real"
    has = lambda m: m in slots
    FS = "fur_s"; FU = "fur"
    hip = p["hip"]; tw, th, td = p["torso"]; top = hip + th
    G.bone("root", None, (0, 0, 0)); G.bone("waist", "root", (0, hip, 0)); G.bone("body", "waist", (0, hip, 0), (p["hunch"], 0, 0))
    G.bone("fur", "body", (0, hip + 6, 0)); G.bone("spines", "body", (0, top, td / 2)); G.bone("evo", "fur", (0, top, 0))
    # ---------------- tronco (lobo: peito fundo e cintura fina; tigre: ombros largos e massa muscular)
    G.box("waist", (-tw * 0.38, hip - 2.5, -td * 0.42), (tw * 0.76, 4, td * 0.84), "fur_dark")
    G.box("body", (-p["belly"][0] / 2, hip + 1, -p["belly"][2] / 2), p["belly"], "fur_light")
    if W:
        G.box("body", (-tw / 2 + 0.6, hip + 5.5, -td / 2), (tw - 1.2, th - 5.5, td), FU)
        G.box("body", (-tw / 2 + 1.4, hip + 6, -td / 2 - 1.2), (tw - 2.8, th - 8, 1.4), "fur_light")          # peito claro (quilha)
    else:
        G.box("body", (-tw / 2, hip + 5.5, -td / 2), (tw, th - 5.5, td), FU)
        for s in (-1, 1): G.box("body", (s * (tw / 4 + 0.4) - tw / 4 + 0.2, hip + 8.6, -td / 2 - 0.9), (tw / 2 - 1.2, 4.6, 1.2), FS)   # peitorais
        for r in range(3):
            for s in (-1, 1): G.box("body", (s * 1.5 - 1.3, hip + 1.5 + r * 2.1, -p["belly"][2] / 2 - 0.6), (2.6, 1.7, 1), "fur_light")   # abdômen
        for s in (-1, 1): G.box("body", (s * (tw / 2 - 1.5) - 2.2, top - 4.5, -td / 2 + 1), (4.4, 4.4, td - 2), FS)   # trapézio/deltoides
    G.box("body", (-tw / 2 + 1, top - 1.5, -td / 2 + 0.5), (tw - 2, 3, td - 1), "fur_dark")
    # pelagem do dorso / flancos (osso fur)
    if W:
        G.tufts("fur", [(x, top - 1, td / 2 - 1) for x in (-3, -1, 1, 3)] + [(R.uniform(-2.5, 2.5), hip + y, td / 2 - 0.4) for y in (4, 6.5, 9, 11.5)], "fur_dark",
                (1.6, 2.6) if F else (2.2, 3.2), (2.6, 4) if F else (3.4, 5.4), (0, 0.1, 1), 0.4)
        G.tufts("fur", [(s * tw / 2, hip + y, R.uniform(-1, 1)) for s in (-1, 1) for y in (3, 6, 9)], "fur", (1.4, 2.2), (2, 3.2), (0, -1, 0.2), 0.4)
    else:
        G.tufts("fur", [(s * (tw / 2 - 0.4), hip + y, R.uniform(-1.5, 1.5)) for s in (-1, 1) for y in (2.5, 5)], "fur_light", (1.4, 2.0), (1.6, 2.4), (0, -1, 0), 0.3)
    # espinhos / cristas da forma DESPERTA (osso spines)
    if X and W:   # cristais lunares ao longo da espinha
        for i in range(7):
            y = top + 0.5 - i * 2.1; h = 6.5 - abs(i - 2) * 0.9
            G.seg("spines", (0, y, td / 2), (0, y + h * 0.55, td / 2 + h * 0.8), 1.6 - i * 0.1, 1.2, "glow" if i % 2 == 0 else "glow2")
    if X and T:   # barbatanas de sombra (lâminas) nos ombros e dorso
        for i in range(6):
            y = top - 1 - i * 2.2; h = 5.5 - abs(i - 1) * 0.6
            G.seg("spines", (0, y, td / 2 - 0.5), (0, y + h * 0.35, td / 2 + h), 0.8, 2.6 - i * 0.2, "plate")
            G.seg("spines", (0, y + h * 0.3, td / 2 + h * 0.8), (0, y + h * 0.4, td / 2 + h * 1.15), 0.6, 1.2, "glow")
    if K and T:   # placas de couro nos ombros
        for s in (-1, 1): G.box("spines", (s * (tw / 2 - 2) - 2.5, top - 1, -td / 2 + 1.5), (5, 1.4, td - 3), "plate", (0, 0, s * 18), (s * (tw / 2 - 2), top, 0))
    # ---------------- juba/gola (osso mane): lobo = gola espessa; tigre = cachaço curto
    G.bone("mane", "body", (0, top, 0))
    n = 14 if F else 18; rl = (3.2 if F else 4.6 if K else 5.6) if W else (2.0 if F else 2.6 if K else 3.4)
    for i in range(n):
        a = math.radians(360 * i / n); x, z = math.cos(a) * (tw / 2 - 1.4), -math.sin(a) * (td / 2 - 0.2)
        o = (math.cos(a) * 0.75, -0.7 if W else -0.3, -math.sin(a) * 0.75 + 0.35); l = rl + R.uniform(0, 1.4); w = R.uniform(1.8, 2.8) if W else R.uniform(1.4, 2.0)
        mat = ("fur", "fur_dark", "fur_light")[i % 3] if W else ("fur_light" if math.sin(a) > 0.2 else "fur")
        if W and X and i % 3 == 0: mat = "fur_light"
        G.seg("mane", (x, top - 0.6, z), (x + o[0] * l, top - 0.6 + o[1] * l, z + o[2] * l), w, w * 0.85, mat)
    # ---------------- cabeça
    hw, hh, hd = p["head"]; sw, shh, sd = p["snout"]; ny = top - 0.6; nz = -td * 0.22
    G.bone("head", "body", (0, ny, nz), (-p["hunch"] - (4 if W else 0), 0, 0))
    hz0 = nz - hd + 1.5; hy0 = ny + 0.5
    G.bone("snout", "head", (0, hy0 + 1, hz0)); G.bone("horns", "head", (0, hy0 + hh, hz0 + 2)); G.bone("fur_h", "head", (0, hy0 + hh / 2, hz0 + 1)); G.bone("evo_h", "fur_h", (0, hy0 + hh, hz0 + 1))
    G.box("head", (-hw / 2, hy0, hz0), (hw, hh, hd), FU if W else "fur")
    if T: G.box("head", (-hw / 2 - 0.6, hy0 + 0.4, hz0 + 1.2), (hw + 1.2, hh - 2.2, hd - 2.4), "fur_light")                     # bochechas largas (felino)
    # focinho: lobo = longo e afilado (2 degraus); tigre = curto e largo, almofadas brancas
    if W:
        G.box("snout", (-sw / 2, hy0 + 0.3, hz0 - sd * 0.55), (sw, shh, sd * 0.55), "fur_light" if X else FU)
        G.box("snout", (-sw / 2 + 0.4, hy0 + 0.2, hz0 - sd), (sw - 0.8, shh - 0.6, sd * 0.48), "fur_light")
        stop = hy0 + 0.2 + shh - 0.6
        G.box("snout", (-sw * 0.28, stop - 1.0, hz0 - sd - 0.5), (sw * 0.56, 1.2, 1.1), "skin")                                 # trufa
    else:
        G.box("snout", (-sw / 2, hy0 + 0.3, hz0 - sd), (sw, shh, sd), "fur_light")
        G.box("snout", (-sw * 0.3, hy0 + 0.3 + shh - 0.2, hz0 - sd + 0.2), (sw * 0.6, 1.0, sd - 0.4), "fur")                    # ponte do nariz
        stop = hy0 + 0.3 + shh
        G.box("snout", (-sw * 0.22, stop - 1.1, hz0 - sd - 0.35), (sw * 0.44, 1.1, 0.8), "skin")
        for s in (-1, 1):                                                                                                       # bigodes
            for k in range(2): G.seg("snout", (s * sw / 2, hy0 + 1.2 + k * 0.7, hz0 - sd * 0.5), (s * (sw / 2 + 3.2), hy0 + 0.8 + k * 1.2, hz0 - sd * 0.3), 0.25, 0.25, "teeth")
    ey0 = (stop if W else hy0 + hh * 0.55) + 0.3
    G.box("head", (-hw / 2 - 0.2, ey0 + 1.2, hz0 - 0.6), (hw + 0.4, 1.0, 1.0), "fur_dark")                                       # sobrancelha
    for s in (-1, 1):
        ew = 1.5 if W else 1.8; ex = s * (hw / 2 - 1.5) - ew / 2
        G.box("head", (ex, ey0, hz0 - 0.25), (ew, 1.0, 0.4), "eye")
        G.box("head", (ex + ew / 2 - 0.15, ey0, hz0 - 0.35), (0.3, 1.0, 0.15), "skin")
        if T:   # marcas faciais
            G.box("head", (s * hw / 2 - (0.3 if s > 0 else -0.1) - 0.1, hy0 + 1.4, hz0 + 1.2), (0.4, 3.4, 1.0), "skin" if not X else "glow")
    # dentes e presas (osso snout): tigre = sabres
    tz0, tz1 = hz0 - sd + 0.4, hz0 - 0.2
    for s in (-1, 1):
        for i in range(2 if F else 3):
            z = tz0 + (tz1 - tz0) * (i + 0.5) / 3; G.box("snout", (s * (sw / 2 - 0.5) - 0.35, hy0 - 0.6, z - 0.35), (0.7, 0.9, 0.7), "teeth")
        fl = p["fang"]
        if T: G.seg("snout", (s * (sw / 2 - 0.9), hy0 + 0.6, tz0 + 0.6), (s * (sw / 2 - 0.6), hy0 + 0.6 - fl, tz0 + 0.1 - fl * 0.12), 1.0 if not F else 0.8, 0.8, "teeth")
        else: G.seg("snout", (s * (sw / 2 - 0.6), hy0 + 0.4, tz0 + 0.4), (s * (sw / 2 - 0.4), hy0 + 0.4 - fl, tz0 + 0.1), 0.8, 0.8, "teeth")
    G.bone("jaw", "snout", (0, hy0 + 0.2, hz0 + 0.5))
    jl = sd + 0.6
    G.box("jaw", (-sw / 2 + 0.4, hy0 - 1.3, hz0 - jl + 0.4), (sw - 0.8, 1.4, jl), "fur_light")
    G.box("jaw", (-sw / 2 + 0.7, hy0 + 0.1, hz0 - jl + 0.6), (sw - 1.4, 0.3, jl - 0.6), "mouth")
    for s in (-1, 1):
        for i in range(2):
            z = hz0 - jl + 0.9 + (jl - 1.2) * (i + 0.5) / 2; G.box("jaw", (s * (sw / 2 - 0.9) - 0.3, hy0 + 0.1, z - 0.3), (0.6, 0.7, 0.6), "teeth")
        G.seg("jaw", (s * (sw / 2 - 1.0), hy0 - 0.2, hz0 - jl + 1.0), (s * (sw / 2 - 0.8), hy0 + 1.4, hz0 - jl + 0.7), 0.7, 0.7, "teeth")
    # orelhas: lobo = altas e pontudas; tigre = curtas e redondas com mancha branca atrás
    ew_, el = p["ear"]
    for s, nm in ((1, "ear_l"), (-1, "ear_r")):
        ex, ey, ez = s * (hw / 2 - 1.3), hy0 + hh - 0.4, hz0 + hd * 0.55
        G.bone(nm, "head", (ex, ey, ez))
        if W:
            G.seg(nm, (ex, ey, ez), (ex + s * 0.9, ey + el, ez + 0.8), ew_, 1.2, FU)
            G.seg(nm, (ex, ey, ez - 0.5), (ex + s * 0.8, ey + el * 0.78, ez + 0.3), ew_ * 0.55, 0.4, "ear_in")
            G.seg(nm, (ex + s * 0.9, ey + el - 0.6, ez + 0.8), (ex + s * 1.1, ey + el + 1.0, ez + 1.0), 0.9, 0.8, "fur_dark" if not X else "glow")
        else:
            G.box(nm, (ex - ew_ / 2, ey, ez - 0.6), (ew_, el, 1.2), "fur_dark", (0, 0, s * -14), (ex, ey, ez))
            G.box(nm, (ex - ew_ / 2 + 0.4, ey + 0.3, ez - 0.75), (ew_ - 0.8, el - 0.7, 0.3), "ear_in", (0, 0, s * -14), (ex, ey, ez))
            G.box(nm, (ex - 0.6, ey + 0.6, ez + 0.6), (1.2, 1.2, 0.2), "fur_light", (0, 0, s * -14), (ex, ey, ez))
    # pelagem da cabeça (osso fur_h): lobo = bochechas desgrenhadas e topete; tigre = suíças laterais
    if W:
        G.tufts("fur_h", [(s * hw / 2, hy0 + 1.0 + k * 1.4, hz0 + 2) for s in (-1, 1) for k in range(3)], "fur_light" if not K else "fur", (1.2, 2.0), (2, 3.4), (0, -0.4, 0.5), 0.5)
        G.tufts("fur_h", [(x, hy0 + hh, hz0 + hd - 1.5) for x in (-1.5, 0, 1.5)], "fur_dark", (1.4, 2), (2.4, 3.6), (0, 0.3, 1), 0.3)
    else:
        for s in (-1, 1):
            G.tufts("fur_h", [(s * (hw / 2 + 0.4), hy0 + 0.6 + k * 1.1, hz0 + 2.0) for k in range(3)], "fur_light", (1.4, 2.0), (2.4, 3.6) if not F else (1.8, 2.6), (s, -0.5, 0.4), 0.2)
    # chifres/coroa (osso horns): só a forma DESPERTA do lobo (crescente lunar); tigre desperto: chifres de sombra curtos
    if X:
        for s in (-1, 1):
            if W: pts = [(s * 2.0, hy0 + hh - 0.4, hz0 + 1.6), (s * 3.6, hy0 + hh + 2.4, hz0 + 2.2), (s * 3.8, hy0 + hh + 5.0, hz0 + 1.2), (s * 2.6, hy0 + hh + 6.8, hz0 - 0.4)]; mat = ["glow2", "glow", "glow"]
            else: pts = [(s * 2.8, hy0 + hh - 0.6, hz0 + 2.6), (s * 4.6, hy0 + hh + 1.2, hz0 + 4.2), (s * 5.4, hy0 + hh + 2.2, hz0 + 6.6)]; mat = ["plate", "glow"]
            for i in range(len(pts) - 1): G.seg("horns", pts[i], pts[i + 1], 1.4 - i * 0.3, 1.4 - i * 0.3, mat[i])
    # ---------------- braços
    sx, sy = p["sh"]; (uw, ul), (fw, fl), (hw2, hh2, hd2) = p["up"], p["fore"], p["hand"]; cw, cl = p["claw"]
    arm_rot = -p["hunch"] - (16 if W else 10)
    for s, nm, it in ((1, "leftArm", "leftItem"), (-1, "rightArm", "rightItem")):
        x = s * sx; G.bone(nm, "body", (x, sy, 0), (arm_rot, 0, s * -(5 if W else 8)))
        elbow = (x + s * 0.6, sy - ul - 1.2, 0.4); wrist = (x + s * 0.4, elbow[1] - fl, -0.4)
        G.box(nm, (x - uw / 2 - 0.5, sy - 2.8, -uw / 2 - 0.5), (uw + 1, 4.2, uw + 1), "fur_dark" if W else FS)
        G.seg(nm, (x, sy - 1, 0), elbow, uw, uw, FU if W else FS)
        G.seg(nm, elbow, wrist, fw, fw, FU if W else FS)
        if T and not F: G.box(nm, (x - fw / 2 - 0.3, elbow[1] - fl * 0.55, -fw / 2 - 0.3), (fw + 0.6, fl * 0.4, fw + 0.6), "fur")   # antebraço volumoso
        G.box(nm, (wrist[0] - hw2 / 2, wrist[1] - hh2, wrist[2] - hd2 / 2), (hw2, hh2, hd2), "fur_dark")
        if W: G.tufts(nm, [(x + s * (fw / 2), elbow[1] - k * 1.8, R.uniform(-1, 1)) for k in range(3)] + [(x, elbow[1] - 1 - k * 1.8, fw / 2) for k in range(2)], "fur_dark", (1.4, 2.2), (2.2, 3.4), (s * 0.7, -0.6, 0.4), 0.3)
        if X and W: G.box(nm, (wrist[0] - fw / 2 - 0.3, wrist[1] + 0.5, -fw / 2 - 0.3), (fw + 0.6, 1.2, fw + 0.6), "glow2")         # bracelete lunar
        if X and T:
            for k in range(3): G.seg(nm, (x + s * fw / 2, elbow[1] - 1 - k * 2.4, 0), (x + s * (fw / 2 + 2.4), elbow[1] + 0.2 - k * 2.4, 1.0), 0.7, 1.6, "plate")
        cb = G.bone("claws_l" if s > 0 else "claws_r", nm, wrist)
        for k in range(4):
            cx = wrist[0] + (k - 1.5) * (hw2 - 1) / 3; cz = wrist[2] - hd2 / 2 + 0.6
            if k == 3: cx, cz = wrist[0] - s * (hw2 / 2 - 0.4), wrist[2] + 0.2
            b0 = (cx, wrist[1] - hh2 + 0.4, cz); L = cl * (0.6 if k == 3 else 1)
            if T:   # garras curvas (gancho)
                mid = (cx, b0[1] - L * 0.55, cz - L * 0.15); G.seg(cb, b0, mid, cw * 1.1, cw * 1.1, "claw"); G.seg(cb, mid, (cx, mid[1] - L * 0.35, mid[2] - L * 0.45), cw * 0.8, cw * 0.8, "claw")
            else: G.seg(cb, b0, (cx, b0[1] - L, cz - L * 0.3), cw, cw * 0.9, "claw")
        G.bone(it, nm, (wrist[0], wrist[1] - hh2 / 2, wrist[2] - 1))
    # ---------------- pernas digitígradas
    lw, sw2, mw = p["leg"]; pw, ph, pd = p["paw"]
    for s, nm in ((1, "leftLeg"), (-1, "rightLeg")):
        x = s * p["hipx"]; G.bone(nm, "root", (x, hip, 0))
        knee = (x + s * 0.3, hip * 0.58, -hip * 0.2); hock = (x + s * 0.2, hip * 0.27, hip * 0.17); ball = (x, ph * 0.6, -0.6)
        G.seg(nm, (x, hip + 0.8, 0), knee, lw, lw + 0.8, FU if W else FS)
        G.seg(nm, knee, hock, sw2, sw2, FU if W else "fur")
        G.seg(nm, hock, ball, mw, mw, "fur_dark")
        G.box(nm, (x - pw / 2, 0, -pd + 0.6), (pw, ph, pd), "fur_dark")
        tb = G.bone("toes_l" if s > 0 else "toes_r", nm, (x, 0, -pd + 0.6))
        for k in range(3):
            tx = x + (k - 1) * (pw / 3); G.seg(tb, (tx, ph * 0.6, -pd + 0.8), (tx, 0.0, -pd - (1.2 if F else 1.6 if K else 2.0)), 0.7 if F else 0.9, 0.7 if F else 0.9, "claw")
        if W: G.tufts(nm, [(x + s * lw / 2, hip * 0.8, 0), (x, hip * 0.7, lw / 2), (x + s * sw2 / 2, hip * 0.42, 1)], "fur_dark", (1.4, 2.2), (2.2, 3.2), (s * 0.6, -0.6, 0.6), 0.3)
    # ---------------- cauda: lobo = espessa e peluda (pendente); tigre = longa e fina, anéis escuros, ponta preta
    ty, tz = hip - 0.5, td * 0.36; z = tz; parent = "waist"
    for i, ((w, h, L), r) in enumerate(zip(p["tail"], p["trot"])):
        nm = f"tail{i}"; G.bone(nm, parent, (0, ty, z), (r, 0, 0)); parent = nm
        if W:
            G.box(nm, (-w / 2, ty - h / 2, z), (w, h, L), "fur" if i < 4 else "fur_light")
            if 1 <= i <= 4: G.tufts(nm, [(s * w / 2, ty, z + L / 2) for s in (-1, 1)] + [(0, ty - h / 2, z + L / 2)], "fur_dark" if i < 3 else "fur_light", (1.4, 2.2), (1.8, 2.8), (0, -0.3, 0.6), 0.6)
        else:
            G.box(nm, (-w / 2, ty - h / 2, z), (w, h, L), "fur" if i < 5 else ("skin" if not X else "glow"))
            if i < 5: G.box(nm, (-w / 2 - 0.15, ty - h / 2 - 0.15, z + L * 0.55), (w + 0.3, h + 0.3, 0.9), "skin" if not X else "glow2")   # anel
        z += L
    if W: G.box("tail5", (-1.4, ty - 1.4, z - 2.0), (2.8, 2.8, 2.6), "fur_light" if not X else "glow2")
    return G

def evo_extras(sp, form, G, slots):
    """peças da forma EVOLUÍDA (estágio 3+/Lorde): só aparecem com o osso evo/evo_h em escala 1 (animação de vida)."""
    B = G.B; ev, eh = B["evo"]["pivot"], B["evo_h"]["pivot"]; k = {"fera": 1.0, "rei": 1.25, "real": 1.45}[form]
    m1 = "gold" if "gold" in slots else ("bone" if "bone" in slots else "claw")
    if sp == "leao":     # coroa de presas douradas + medalhão no peito
        for i, x in enumerate((-2.4, -1.2, 0, 1.2, 2.4)): G.seg("evo_h", (x * k, eh[1] - 0.2, eh[2] + 0.4), (x * k * 1.1, eh[1] + (2.6 - abs(x) * 0.5) * k, eh[2] + 0.8), 0.8, 0.8, m1)
        G.box("evo", (-1.2 * k, ev[1] - 7 * k, -6 * k), (2.4 * k, 2.4 * k, 0.6), m1)
    elif sp == "lobo":   # manto de pelo nos ombros + cicatriz/crista na testa
        for s in (-1, 1):
            G.tufts("evo", [(s * (3.5 + j) * k, ev[1] + 0.4, R2(-1 + j * 0.8)) for j in range(4)], "fur_dark", (2.2, 3), (3.2 * k, 4.6 * k), (s * 0.6, 0.5, 0.4), 0.3)
        G.tufts("evo_h", [(x, eh[1] + 0.2, eh[2] + 0.6) for x in (-0.8, 0.8)], "fur_light", (1.2, 1.6), (2.6, 3.4), (0, 0.8, 0.6), 0.2)
    else:                # cristas ósseas nas costas + sobrancelha de osso
        for i in range(4): G.seg("evo", (0, ev[1] - 1 - i * 2.4, 4 * k), (0, ev[1] - 0.2 - i * 2.4, 6.4 * k), 0.9, 2.0, "bone")
        for s in (-1, 1): G.seg("evo_h", (s * 1.0, eh[1] - 1.4, eh[2] - 4.2), (s * 3.6 * k, eh[1] - 0.6, eh[2] - 3.4), 0.9, 0.9, "bone")

# ------------------------------------------------------------------ animações
S = "math.min(query.modified_move_speed, 1)"; AIR = "(1 - query.is_on_ground)"; SN = "query.is_sneaking"; BF = "query.property('etheria:bform')"; BS = "query.property('etheria:bsp')"
BT = "query.property('etheria:btr')"
FEAT = ["snout", "ear_l", "ear_r", "claws_l", "claws_r", "toes_l", "toes_r", "tail0", "fur", "fur_h", "mane", "horns", "spines"]

def life():
    b = {
        "root": {"position": [0, f"math.abs(math.sin(query.anim_time * 400)) * {S} * 1.0 - {SN} * 1.5", 0]},
        "jaw": {"rotation": [f"4 + math.sin(query.anim_time * 110) * 3 + {S} * 6 + {AIR} * 10", 0, 0]},
        "ear_l": {"rotation": [f"-{S} * 18", 0, "math.max(0, math.sin(query.anim_time * 47) - 0.85) * 120"]},
        "ear_r": {"rotation": [f"-{S} * 18", 0, "-math.max(0, math.sin(query.anim_time * 53 + 90) - 0.85) * 120"]},
        "mane": {"rotation": [f"math.sin(query.anim_time * 110 + 40) * 2 - {S} * 6", 0, "math.sin(query.anim_time * 70) * 1.5"]},
        "leftArm": {"rotation": [f"-{AIR} * 35", 0, f"-{AIR} * 18"]}, "rightArm": {"rotation": [f"-{AIR} * 35", 0, f"{AIR} * 18"]},
        "leftLeg": {"rotation": [f"-{AIR} * 28", 0, 0]}, "rightLeg": {"rotation": [f"-{AIR} * 12", 0, 0]},
        "evo": {"scale": "(query.property('etheria:tier') >= 3 || query.property('etheria:lord')) ? 1 : 0"},
        "evo_h": {"scale": "(query.property('etheria:tier') >= 3 || query.property('etheria:lord')) ? 1 : 0"},
    }
    return {"loop": True, "animation_length": 3600, "bones": b}

def gait(sp):
    b = {}
    if sp == "leao":
        b["body"] = {"rotation": [f"math.sin(query.anim_time * 110) * 1.6 + {S} * 10 - {AIR} * 8 + {SN} * 8", 0, 0]}
        for i in range(6): b[f"tail{i}"] = {"rotation": [f"math.sin(query.anim_time * 120 - {i * 35}) * 3 - {S} * {6 - i} + {AIR} * 6", f"math.sin(query.anim_time * 90 - {i * 40}) * ({4 + i} + {S} * 10)", 0]}
    elif sp == "lobo":   # postura lupina: tronco caído para a frente ao correr, cabeça baixa à frente, orelhas para trás, língua de fora (ofegante)
        b["body"] = {"rotation": [f"math.sin(query.anim_time * 100) * 1.2 + {S} * 16 - {AIR} * 10 + {SN} * 10", 0, 0]}
        b["head"] = {"rotation": [f"-{S} * 10 - {SN} * 6", 0, 0]}
        b["jaw"] = {"rotation": [f"math.abs(math.sin(query.anim_time * 900)) * {S} * 6", 0, 0]}
        b["leftArm"] = {"rotation": [f"-{S} * 18 - {SN} * 16", 0, 0]}; b["rightArm"] = {"rotation": [f"-{S} * 18 - {SN} * 16", 0, 0]}
        for i in range(6): b[f"tail{i}"] = {"rotation": [f"{S} * {14 - 2 * i} - {AIR} * 4 - {SN} * 6", f"math.sin(query.anim_time * 260 - {i * 30}) * ({3 + i * 1.5} * (1 - {S} * 0.6))", 0]}
    else:                # tigre: espreita baixa (agachado), rolagem dos ombros ao andar, cabeça estável, cauda longa em "S"
        b["body"] = {"rotation": [f"{S} * 8 + {SN} * 14 - {AIR} * 6", 0, f"math.sin(query.anim_time * 200) * {S} * 3.5"]}
        b["head"] = {"rotation": [f"-{SN} * 10", 0, f"-math.sin(query.anim_time * 200) * {S} * 3"]}
        b["jaw"] = {"rotation": [f"{SN} * 12", 0, 0]}
        b["leftArm"] = {"rotation": [f"-{SN} * 14", 0, f"-{SN} * 6"]}; b["rightArm"] = {"rotation": [f"-{SN} * 14", 0, f"{SN} * 6"]}
        for i in range(6): b[f"tail{i}"] = {"rotation": [f"{S} * {8 - i} + {AIR} * 6 - {SN} * 4", f"math.sin(query.anim_time * 70 - {i * 55}) * {5 + i * 1.2}", 0]}
    return {"loop": True, "animation_length": 3600, "bones": b}

def attack(sp):
    if sp == "leao":
        b = {"jaw": {"rotation": {"0.0": [0, 0, 0], "0.12": [28, 0, 0], "0.4": [0, 0, 0]}}, "body": {"rotation": {"0.0": [0, 0, 0], "0.15": [10, -8, 0], "0.4": [0, 0, 0]}},
             "head": {"rotation": {"0.0": [0, 0, 0], "0.12": [-12, 0, 0], "0.4": [0, 0, 0]}}, "leftArm": {"rotation": {"0.0": [0, 0, 0], "0.1": [-60, 0, -25], "0.25": [-20, 0, 20], "0.4": [0, 0, 0]}}}
    elif sp == "lobo":   # bote com mordida
        b = {"jaw": {"rotation": {"0.0": [0, 0, 0], "0.1": [38, 0, 0], "0.2": [2, 0, 0], "0.4": [0, 0, 0]}}, "body": {"rotation": {"0.0": [0, 0, 0], "0.12": [18, 0, 0], "0.4": [0, 0, 0]}},
             "head": {"rotation": {"0.0": [0, 0, 0], "0.1": [-22, 0, 0], "0.2": [8, 0, 0], "0.4": [0, 0, 0]}},
             "leftArm": {"rotation": {"0.0": [0, 0, 0], "0.12": [-45, 0, -10], "0.4": [0, 0, 0]}}, "rightArm": {"rotation": {"0.0": [0, 0, 0], "0.12": [-45, 0, 10], "0.4": [0, 0, 0]}}}
    else:                # patada dupla
        b = {"body": {"rotation": {"0.0": [0, 0, 0], "0.12": [8, 14, 0], "0.26": [8, -14, 0], "0.4": [0, 0, 0]}},
             "leftArm": {"rotation": {"0.0": [0, 0, 0], "0.08": [-95, 0, -30], "0.18": [-30, 0, 25], "0.4": [0, 0, 0]}},
             "rightArm": {"rotation": {"0.0": [0, 0, 0], "0.18": [-95, 0, 30], "0.3": [-30, 0, -25], "0.4": [0, 0, 0]}},
             "jaw": {"rotation": {"0.0": [0, 0, 0], "0.1": [24, 0, 0], "0.4": [0, 0, 0]}}}
    return {"animation_length": 0.4, "bones": b}

def kf(pts):
    out = {}
    for t, v in sorted(pts, key=lambda q: q[0]): out[str(round(float(t), 3))] = [round(x, 3) for x in (v if isinstance(v, list) else [v, v, v])]
    return out

# tempos (s) — os MESMOS do script (data/beastforms.js BEAST_TR): duração e instante da manifestação de poder
TR = {1: ("grow", 2.6, 1.9), 2: ("up", 2.2, 1.5), 3: ("back", 1.3, 0), 4: ("evo", 3.2, 2.4), 5: ("wake", 3.4, 2.2), 6: ("tired", 1.6, 0)}

def growth(t0, s0=0.0, over=1.12, dur=0.55):
    """chave de crescimento de um traço: s0 até t0, cresce com leve passagem (over) e assenta em 1."""
    return [(0.0, s0), (t0, s0), (t0 + dur * 0.75, over), (t0 + dur, 1.0)]

def transition(kind, L, M):
    b = {}
    if kind in ("grow", "evo", "wake"):
        sc = 0.0
        e = {"grow": 1.0, "evo": 1.25, "wake": 0.8}[kind]          # escala do tempo de surgimento
        order = {"ear_l": 0.35, "ear_r": 0.4, "claws_l": 0.45, "claws_r": 0.5, "toes_l": 0.55, "toes_r": 0.55, "snout": 0.75, "fur_h": 0.85,
                 "tail0": 0.9, "fur": 1.0, "mane": 1.25, "horns": 1.4, "spines": 1.5}
        for bn, t in order.items(): b[bn] = {"scale": kf(growth(t * e, sc if bn not in ("horns", "spines", "mane") else 0.0, 1.3 if kind == "wake" else 1.12))}
        r0 = 0.74; lift = {"grow": 1.0, "evo": 3.0, "wake": 4.0}[kind]
        b["root"] = {"scale": kf([(0, r0), (0.45 * e, r0 * 0.97), (1.4 * e, 0.92), (M, 1.06), (M + 0.4, 1.0), (L, 1.0)]),
                     "position": kf([(0, [0, 0, 0]), (0.45 * e, [0, -2.5, 0]), (1.0 * e, [0, -1.5, 0]), (M - 0.25, [0, lift, 0]), (M + 0.35, [0, lift * 0.6, 0]), (L - 0.3, [0, 0, 0]), (L, [0, 0, 0])])}
        b["body"] = {"rotation": kf([(0, [-22, 0, 0]), (0.45 * e, [20, 0, 0]), (1.0 * e, [10, 0, 0]), (1.5 * e, [6, 0, 0]), (M, [-28, 0, 0]), (M + 0.4, [-12, 0, 0]), (L, [0, 0, 0])])}
        b["head"] = {"rotation": kf([(0, [0, 0, 0]), (0.45 * e, [22, 0, 0]), (1.0 * e, [10, 0, 0]), (M, [-34, 0, 0]), (M + 0.4, [-12, 0, 0]), (L, [0, 0, 0])])}
        b["jaw"] = {"rotation": kf([(0, [0, 0, 0]), (1.0 * e, [12, 0, 0]), (M - 0.1, [6, 0, 0]), (M + 0.05, [40, 0, 0]), (M + 0.5, [32, 0, 0]), (L, [0, 0, 0])])}
        for s, nm in ((1, "leftArm"), (-1, "rightArm")):
            b[nm] = {"rotation": kf([(0, [0, 0, 0]), (0.45 * e, [-40, s * 10, s * 22]), (1.0 * e, [-28, 0, s * 10]), (M - 0.2, [-20, 0, s * 6]),
                                     (M, [-115, 0, -s * 55]), (M + 0.45, [-70, 0, -s * 35]), (L, [0, 0, 0])])}
        for s, nm in ((1, "leftLeg"), (-1, "rightLeg")):
            b[nm] = {"rotation": kf([(0, [0, 0, 0]), (0.45 * e, [-14, 0, -s * 4]), (1.0 * e, [-8, 0, 0]), (M, [6, 0, -s * 8]), (L, [0, 0, 0])])}
    elif kind == "up":       # híbrida -> completa: traços já existem (55%), crescem; juba/chifres/espinhos nascem
        for bn in FEAT: b[bn] = {"scale": kf(growth(0.5 if bn not in ("mane", "horns", "spines") else 0.8, 0.55 if bn not in ("mane", "horns", "spines") else 0.0, 1.15))}
        b["root"] = {"scale": kf([(0, 0.86), (0.4, 0.84), (1.2, 1.0), (M, 1.07), (M + 0.4, 1.0), (L, 1.0)])}
        b["body"] = {"rotation": kf([(0, [0, 0, 0]), (0.35, [24, 0, 0]), (0.9, [14, 6, 0]), (M, [-26, 0, 0]), (M + 0.4, [-8, 0, 0]), (L, [0, 0, 0])])}
        b["head"] = {"rotation": kf([(0, [0, 0, 0]), (0.35, [18, 0, 0]), (M, [-32, 0, 0]), (L, [0, 0, 0])])}
        b["jaw"] = {"rotation": kf([(0, [0, 0, 0]), (0.4, [16, 0, 0]), (M, [40, 0, 0]), (M + 0.4, [30, 0, 0]), (L, [0, 0, 0])])}
        for s, nm in ((1, "leftArm"), (-1, "rightArm")):
            b[nm] = {"rotation": kf([(0, [0, 0, 0]), (0.35, [-35, 0, s * 18]), (M - 0.1, [-25, 0, s * 4]), (M + 0.1, [-110, 0, -s * 50]), (M + 0.45, [-60, 0, -s * 30]), (L, [0, 0, 0])])}
    elif kind in ("back", "tired"):   # traços recolhem, corpo volta ao tamanho humano (fica assim até bform = 0)
        tired = kind == "tired"
        for bn in FEAT:
            t0 = {"horns": 0.0, "spines": 0.0, "mane": 0.1, "fur": 0.2, "fur_h": 0.25, "tail0": 0.3, "snout": 0.4, "toes_l": 0.5, "toes_r": 0.5,
                  "claws_l": 0.55, "claws_r": 0.55, "ear_l": 0.65, "ear_r": 0.65}[bn] * (L / 1.3)
            b[bn] = {"scale": kf([(0, 1.0), (t0, 1.0), (t0 + 0.4 * L / 1.3, 0.0), (L, 0.0)])}
        b["root"] = {"scale": kf([(0, 1.0), (0.3 * L, 0.98), (L * 0.85, 0.74), (L, 0.74)]), "position": kf([(0, [0, 0, 0]), (0.4 * L, [0, -1.8 if tired else -0.8, 0]), (L, [0, 0, 0])])}
        b["body"] = {"rotation": kf([(0, [0, 0, 0]), (0.4 * L, [34 if tired else 14, 0, 0]), (L * 0.9, [-18, 0, 0]), (L, [-22, 0, 0])])}
        b["head"] = {"rotation": kf([(0, [0, 0, 0]), (0.4 * L, [26 if tired else 10, 0, 0]), (L, [0, 0, 0])])}
        b["jaw"] = {"rotation": kf([(0, [0, 0, 0]), (0.3 * L, [18 if tired else 6, 0, 0]), (L, [0, 0, 0])])}
        for s, nm in ((1, "leftArm"), (-1, "rightArm")):
            b[nm] = {"rotation": kf([(0, [0, 0, 0]), (0.4 * L, [10 if tired else -20, 0, s * (4 if tired else 14)]), (L, [0, 0, 0])])}
    return {"loop": "hold_on_last_frame", "animation_length": L, "bones": b}

def anim_files():
    A = {"format_version": "1.10.0", "animations": {"animation.etheria.bform.life": life()}}
    Gt = {"format_version": "1.10.0", "animations": {}}
    for sp in SPECIES:
        Gt["animations"][f"animation.etheria.bform.gait_{sp}"] = gait(sp)
        Gt["animations"]["animation.etheria.bform.attack" if sp == "leao" else f"animation.etheria.bform.attack_{sp}"] = attack(sp)
    Tr = {"format_version": "1.10.0", "animations": {}}
    for n, (kind, L, M) in TR.items(): Tr["animations"][f"animation.etheria.bform.tr_{kind}"] = transition(kind, L, M)
    return {"etheria_beastform.animation.json": A, "etheria_beastform_gait.animation.json": Gt, "etheria_beastform_tr.animation.json": Tr}

# ------------------------------------------------------------------ fiação
def split_ternary(expr, head):
    """'head (A) : (B)' -> B  (casamento de parênteses; tolera o formato antigo de tools/beast_bodies.py)."""
    assert expr.startswith(head); i = len(head)
    while expr[i] == " ": i += 1
    assert expr[i] == "("; d = 0
    for j in range(i, len(expr)):
        d += expr[j] == "("; d -= expr[j] == ")"
        if d == 0: break
    rest = expr[j + 1:].strip(); assert rest.startswith(":"); rest = rest[1:].strip()
    return rest[1:-1] if rest.startswith("(") and rest.endswith(")") else rest

def wire(SC):
    n = len(SPECIES) * len(FORMS); IDX = f"math.clamp({BS} * 3 + {BF} - 1, 0, {n - 1})"
    keys = [f"bform_{f}" if sp == "leao" else f"bform_{sp}_{f}" for sp in SPECIES for f in FORMS]
    RC = {"format_version": "1.8.0", "render_controllers": {"controller.render.etheria_player_beastform": {
        "arrays": {"geometries": {"Array.bg": [f"Geometry.{k}" for k in keys]}, "textures": {"Array.bt": [f"Texture.{k}" for k in keys]}},
        "geometry": f"Array.bg[{IDX}]", "materials": [{"*": "Material.tr_glow"}], "textures": [f"Array.bt[{IDX}]"]}}}
    json.dump(RC, open(os.path.join(RP, "render_controllers/etheria_player_beastform.render_controllers.json"), "w"), indent=1)
    pe = os.path.join(RP, "entity/player.entity.json"); E = json.load(open(pe)); D = E["minecraft:client_entity"]["description"]
    assert "tr_glow" in D["materials"], "material tr_glow (entity_emissive_alpha) ausente no player.entity.json"
    for sp in SPECIES:
        for f in FORMS:
            k = f"bform_{f}" if sp == "leao" else f"bform_{sp}_{f}"
            D["geometry"][k] = f"geometry.etheria_beastform_{f}" if sp == "leao" else f"geometry.etheria_beastform_{sp}_{f}"
            D["textures"][k] = f"textures/entity/etheria_beastform_{f}" if sp == "leao" else f"textures/entity/etheria_beastform_{sp}_{f}"
    A = D["animations"]; want = {"bform_life": "animation.etheria.bform.life"}
    for i, sp in enumerate(SPECIES):
        want[f"bform_gait_{sp}"] = f"animation.etheria.bform.gait_{sp}"
        want[f"bform_attack{'' if sp == 'leao' else '_' + sp}"] = "animation.etheria.bform.attack" if sp == "leao" else f"animation.etheria.bform.attack_{sp}"
    for n_, (kind, L, M) in TR.items(): want[f"bform_tr_{kind}"] = f"animation.etheria.bform.tr_{kind}"
    for k in [k for k in A if k.startswith("bform_") and k not in want]: del A[k]
    A.update(want)                                     # chaves existentes mantêm a posição (diff mínimo)
    old = D["scripts"]["animate"]; isb = lambda x: isinstance(x, dict) and any(k.startswith("bform_") for k in x)
    pos = next((i for i, x in enumerate(old) if isb(x)), len(old)); pos = sum(1 for x in old[:pos] if not isb(x))   # mantém o lugar na lista
    an = [x for x in old if not isb(x)]; new = [{"bform_life": f"{BF} > 0"}]
    for i, sp in enumerate(SPECIES):
        new.append({f"bform_gait_{sp}": f"{BF} > 0 && {BS} == {i}"})
        new.append({f"bform_attack{'' if sp == 'leao' else '_' + sp}": f"{BF} > 0 && {BS} == {i} && variable.attack_time > 0"})
    for n_, (kind, L, M) in TR.items(): new.append({f"bform_tr_{kind}": f"{BF} > 0 && {BT} == {n_}"})
    D["scripts"]["animate"] = an[:pos] + new + an[pos:]
    pre = D["scripts"]["pre_animation"]; tag = f" || {BF} > 0"
    for k, line in enumerate(pre):
        if line.startswith("variable.etheria_dragon = (") and tag not in line:
            i = line.rindex(") ? 1.0 : 0.0;"); pre[k] = line[:i] + tag + line[i:]
    rcs = []; cond = f"!variable.is_first_person && !variable.map_face_icon && !query.is_spectator && {BF} > 0 && query.property('etheria:mimic') == 0 && !query.property('etheria:slime')"
    hide = f" && {BF} == 0"
    for x in D["render_controllers"]:
        if isinstance(x, dict) and "controller.render.etheria_player_beastform" in x: continue
        if isinstance(x, dict) and "controller.render.player.third_person" in x:
            v = x["controller.render.player.third_person"].replace(hide, ""); x = {"controller.render.player.third_person": v + hide}
        rcs.append(x)
    rcs.append({"controller.render.etheria_player_beastform": cond}); D["render_controllers"] = rcs
    base = D["scripts"]["scale"]; head = f"{BF} > 0 ?"
    if base.startswith(head): base = split_ternary(base, head)
    def by_form(sp): return f"({BF} == 1 ? {SC[sp]['fera']} : ({BF} == 2 ? {SC[sp]['rei']} : {SC[sp]['real']}))"
    inner = f"{BS} == 1 ? {by_form('lobo')} : ({BS} == 2 ? {by_form('tigre')} : {by_form('leao')})"
    D["scripts"]["scale"] = f"{head} ({inner}) : ({base})"
    open(pe, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")
    # BP: propriedades sincronizadas (espécie e transição) — o resto (bform, hitbox por evento) continua de tools/beast_bodies.py
    pj = os.path.join(BP, "entities/player.json"); B = json.load(open(pj)); M_ = B["minecraft:entity"]; props = M_["description"]["properties"]
    props["etheria:bform"] = {"type": "int", "range": [0, 3], "default": 0, "client_sync": True}
    props["etheria:bsp"] = {"type": "int", "range": [0, len(SPECIES) - 1], "default": 0, "client_sync": True}
    props["etheria:btr"] = {"type": "int", "range": [0, max(TR)], "default": 0, "client_sync": True}
    assert len(props) <= 32, len(props)
    cg = M_.setdefault("component_groups", {}); evs = M_.setdefault("events", {}); names = [f"etheria:bform_{n}" for n in (1, 2, 3)]
    for n_, (w, h) in BB.HITBOX.items(): cg[f"etheria:bform_{n_}"] = {"minecraft:collision_box": {"width": w, "height": h}}
    evs["etheria:bform_0"] = {"remove": {"component_groups": names}}
    for n_ in (1, 2, 3): evs[f"etheria:bform_{n_}"] = {"sequence": [{"remove": {"component_groups": [x for x in names if x != f"etheria:bform_{n_}"]}}, {"add": {"component_groups": [f"etheria:bform_{n_}"]}}]}
    open(pj, "w").write(json.dumps(B, indent=1, ensure_ascii=False) + "\n")

def build_all():
    """devolve {(sp, form): (geo_json, png RGBA, n_cubos)} sem gravar nada (usado também pela prévia)."""
    # 10.y: modelos/texturas HD de tools/beast_hd.py (build_sp/build_texture/evo_extras abaixo ficam só como referência antiga)
    import beast_hd
    out = {}
    for sp in SPECIES:
        for f in FORMS:
            geo, tex, n, dens = beast_hd.render_assets(sp, f); out[(sp, f)] = (geo, tex, n, round(dens, 2))
    return out

def body_height(geo):
    """altura do CORPO (sem orelhas/chifres/cristas/juba da cabeça) -> a escala não encolhe o corpo por causa das orelhas altas."""
    g = json.loads(json.dumps(geo)); skip = {"ear_l", "ear_r", "horns", "spines", "fur_h", "evo_h", "evo"}
    for b in g["minecraft:geometry"][0]["bones"]:
        if b["name"] in skip: b.pop("cubes", None)
    return BB.height(g)

def main():
    import beast_hd
    out = build_all(); H = {}
    for (sp, f), (geo, tex, n, st) in out.items():
        assert n <= MAX_CUBES, (sp, f, n)
        name = f"etheria_beastform_{f}" if sp == "leao" else f"etheria_beastform_{sp}_{f}"
        beast_hd.save_indexed(tex, os.path.join(RP, f"textures/entity/{name}.png"))
        open(os.path.join(RP, f"models/entity/{name}.geo.json"), "w").write(json.dumps(geo, separators=(",", ":")) + "\n")
        H[(sp, f)] = body_height(geo)
    for fn, js in anim_files().items(): json.dump(js, open(os.path.join(RP, "animations", fn), "w"), indent=1)
    SC = {sp: {f: round(FACTOR[sp][f] * 30.0 / H[(sp, f)], 3) for f in FORMS} for sp in SPECIES}
    wire(SC)
    for (sp, f), (geo, tex, n, st) in out.items():
        print(f"{sp:5s} {f:4s}: {n:3d} cubos, altura {H[(sp, f)]:.1f} px, escala {SC[sp][f]} (x{FACTOR[sp][f]}), {st} texels/px")

if __name__ == "__main__":
    main()
