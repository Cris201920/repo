# 10.x - MAGIAS DO TENSURA EM NÍVEL PROFISSIONAL: texturas desenhadas por código + emissores "tsm_*" (1 spawnParticle = dezenas de partículas).
# Pedido: "reformule nível profissional de acordo com cada magia pesquisada do anime" (fichas em docs/magias_fidelidade.md).
# Gera (idempotente, nada de arquivo de mod de terceiros):
#   RP/textures/particle/etheria_tsm.png          atlas 8x4 de 128 px (chama negra em flipbook, línguas de fogo, pétala, hexágono, rachadura,
#                                                 fenda, bolha, película d'água, rocha de meteoro, cauda de meteoro, lâmina de vento, onda de calor,
#                                                 espírito, anel rúnico, estrela, orbe do vazio, anel suave, estilhaço, lua, raios, fumaça escura...)
#   RP/textures/particle/etheria_tsm_circles.png  atlas 2x2 de 512 px: selo do Hell Flare, círculo de invocação, círculo gravitacional, barreira hexagonal
#   RP/particles/tsm_*.json                       8 emissores parametrizados por variáveis Molang (ver systems/tensuramagic.js)
# Regras: format_version 1.10.0; Molang só com variable.* (v.) e math.*; vida <= 2 s (math.min(2, v.life)); num_particles com teto fixo;
# só emitter_rate_instant + emitter_lifetime_once, motion_parametric, billboard lookat_xyz / lookat_direction / emitter_transform_xz, tinting.
import json, math, os
import numpy as np
import vfx_paint as VP
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
TEX = os.path.join(RP, "textures", "particle")
PART = os.path.join(RP, "particles")

S, SS = 128, 256
# 8.29 (VFX de cinema): atlas 8x8 de 128 px (1024x1024). Linhas 0-3 = os 32 sprites de antes (mesmos nomes; os de fogo/fumaça/brilho/choque
# repintados por tools/vfx_paint.py), sendo que os 6 primeiros viraram a EXPLOSÃO por vida (expl0-5) e bflame*/fire* agora apontam para os
# flipbooks novos. Linhas 4-7: fogo em laço (fireA0-7), fumaça por vida (smokeA0-7), chama negra em laço (bfA0-7), raios ramificados,
# onda de choque por vida, clarão (bloom pintado) e faísca com rastro.
TILES = ["expl0", "expl1", "expl2", "expl3", "expl4", "expl5", "petal", "petal2",
         "hex", "hexcell", "crack", "rift", "bubble", "sheen", "rock", "mtail",
         "windblade", "heatring", "spirit", "runering", "star", "voidorb", "ringsoft", "shard",
         "moon", "rays", "smoke", "glow", "streak", "slash", "ember", "drop"] + \
        [f"fireA{k}" for k in range(8)] + [f"smokeA{k}" for k in range(8)] + [f"bfA{k}" for k in range(8)] + \
        ["bolt0", "bolt1", "bolt2", "shock0", "shock1", "shock2", "flare", "sparkt"]
IDX = {n: i for i, n in enumerate(TILES)}
for k in range(4): IDX[f"bflame{k}"] = IDX[f"bfA{k * 2}"]     # nomes antigos -> flipbooks novos
IDX["fire0"], IDX["fire1"] = IDX["fireA0"], IDX["fireA4"]
yy, xx = np.mgrid[0:SS, 0:SS].astype(np.float32)
X = (xx - (SS - 1) / 2) / (SS / 2)
Y = (yy - (SS - 1) / 2) / (SS / 2)     # +Y = para BAIXO na imagem
R = np.sqrt(X * X + Y * Y)
ANG = np.arctan2(Y, X)
g = lambda x, s: np.exp(-(x / s) ** 2)
sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))

def noise(scale, seed):
    r = np.random.default_rng(seed).random((SS // scale + 2, SS // scale + 2)).astype(np.float32)
    return np.asarray(Image.fromarray((r * 255).astype(np.uint8)).resize((SS, SS), Image.BICUBIC), np.float32) / 255
def fbm(seed): return noise(32, seed) * 0.5 + noise(16, seed + 1) * 0.3 + noise(8, seed + 2) * 0.2

def im(a, rgb=None):
    a = np.clip(a, 0, 1)
    c = np.ones(a.shape + (3,), np.float32) if rgb is None else np.clip(rgb, 0, 1)
    if c.ndim == 1: c = np.ones(a.shape + (3,), np.float32) * c
    return Image.fromarray(np.dstack([c * 255, a[..., None] * 255]).astype(np.uint8), "RGBA")
def gray(v): v = np.clip(v, 0, 1); return np.dstack([v, v, v])

def tongue(seed, k, bright):
    """língua de chama: base larga embaixo, ponta em cima, bordas deslocadas por ruído (k = quadro do flipbook)"""
    n = fbm(seed + k * 7) - 0.5
    yy_ = (Y + 1) / 2                                   # 0 topo .. 1 base
    width = 0.12 + 0.55 * yy_ ** 0.8                    # largura cresce para a base
    sway = 0.18 * np.sin((1 - yy_) * 5 + k * 1.6) * (1 - yy_)
    f = width - np.abs(X - sway + n * 0.35 * (1 - yy_ * 0.5))
    f = f * sm(-0.98, -0.55, Y) * sm(0.98, 0.7, Y) + (Y < -0.9) * -1
    m = sm(0.0, 0.09, f)
    if bright:   # fogo: núcleo branco-quente
        core = sm(0.05, 0.3, f) * sm(-0.6, 0.2, Y)
        return im(m * (0.75 + 0.25 * core), gray(0.55 + 0.45 * core))
    rim = np.exp(-((f - 0.07) / 0.065) ** 2)            # chama negra: miolo quase preto, borda clara (tingida de roxo no jogo)
    vein = np.abs(np.sin((X + n * 0.6) * 14)) ** 18 * sm(0.1, 0.3, f) * 0.35   # fios internos que tremulam
    return im(m, gray(0.03 + 1.25 * rim + vein))

NEWP = {"glow": VP.glow_soft, "streak": VP.streak_beam, "ember": VP.ember, "ringsoft": VP.ring_soft, "rift": VP.rift, "voidorb": VP.void_orb,
        "rock": VP.meteor_rock, "mtail": VP.meteor_tail, "windblade": VP.wind_blade, "slash": VP.slash_arc, "shard": VP.ice_shard, "heatring": VP.heat_ring,
        "crack": VP.crack_light, "smoke": lambda: VP.smoke_frame(2), "flare": lambda: VP.bloom(0.12, 0.3, 1.3), "sparkt": VP.spark_trail}
def tile(name):
    if name in NEWP: return NEWP[name]()
    if name.startswith("expl"): return VP.burst_frame(int(name[4:]), 6)
    if name.startswith("fireA"): return VP.fire_frame(int(name[5:]), 8)
    if name.startswith("smokeA"): return VP.smoke_frame(int(name[6:]), 8)
    if name.startswith("bfA"): return VP.black_flame_frame(int(name[3:]), 8)
    if name.startswith("bolt"): return VP.bolt(int(name[4:]) * 7 + 2)
    if name.startswith("shock"): return VP.shock_frame(int(name[5:]), 3)
    if name.startswith("bflame"): return tongue(11, int(name[-1]), False)
    if name.startswith("fire"): return tongue(31, int(name[-1]) * 2, True)
    if name in ("petal", "petal2"):
        sx = 0.55 if name == "petal" else 0.32
        Yp = Y * 0.9; e = (X / sx) ** 2 + ((Yp + 0.05) / 0.85) ** 2
        notch = g(X, 0.09) * sm(-0.95, -0.65, -Yp)        # entalhe na ponta (pétala de cerejeira)
        a = sm(1.0, 0.75, e) * (1 - notch)
        return im(a, gray(1 - 0.25 * e + 0.15 * g(X, 0.05)))
    if name == "hex":
        hexd = np.maximum(np.abs(X) * 0.866 + np.abs(Y) * 0.5, np.abs(Y))
        return im(g(hexd - 0.82, 0.045) + 0.35 * g(hexd - 0.82, 0.14) + 0.12 * (hexd < 0.8))
    if name == "hexcell":
        a = np.zeros_like(X)
        for cx, cy in [(0, 0)] + [(0.52 * math.cos(t), 0.52 * math.sin(t)) for t in np.arange(6) * math.pi / 3 + math.pi / 6]:
            hx, hy = (X - cx) / 0.3, (Y - cy) / 0.3
            hexd = np.maximum(np.abs(hx) * 0.866 + np.abs(hy) * 0.5, np.abs(hy))
            a = np.maximum(a, g(hexd - 0.9, 0.08) + 0.1 * (hexd < 0.9))
        return im(a * sm(1.0, 0.8, R))
    if name == "crack":
        img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0)); d = ImageDraw.Draw(img); rng = np.random.default_rng(5)
        pts = [(SS / 2 + rng.uniform(-22, 22), y) for y in np.linspace(0, SS, 11)]
        d.line(pts, fill=(255, 255, 255, 255), width=7)
        for i in (2, 5, 8):
            x0, y0 = pts[i]; s = 1 if i % 2 else -1
            d.line([(x0, y0), (x0 + s * 40, y0 + 18), (x0 + s * 62, y0 + 44)], fill=(255, 255, 255, 220), width=4)
        gl = img.filter(ImageFilter.GaussianBlur(7)); out = Image.new("RGBA", (SS, SS)); out.alpha_composite(gl); out.alpha_composite(gl); out.alpha_composite(img); return out
    if name == "rift":   # fenda preta em lente com borda branca (mistura normal)
        w = 0.32 * np.clip(1 - Y ** 2, 0, 1) ** 0.7 + 0.02
        f = w - np.abs(X + 0.05 * np.sin(Y * 9))
        return im(sm(-0.02, 0.03, f), gray(np.exp(-(f / 0.035) ** 2) * 1.2))
    if name == "bubble":
        return im(g(R - 0.8, 0.06) * 0.9 + 0.08 * (R < 0.8) + 0.9 * g(np.hypot(X + 0.35, Y + 0.35), 0.13))
    if name == "sheen":
        n = fbm(41)
        caust = np.abs(np.sin(n * 7)) ** 14 * (R < 0.95)
        return im((0.14 + 0.55 * g(R - 0.88, 0.09) + 0.25 * caust + 0.7 * g(np.hypot(X + 0.4, Y + 0.45), 0.16)) * sm(1.0, 0.92, R))
    if name == "rock":
        n = fbm(71); f = 0.72 + (n - 0.5) * 0.5 - R
        a = sm(0.0, 0.05, f)
        crack = np.abs(np.sin(n * 30 + X * 4)) ** 12 * sm(0.04, 0.2, f)
        rgb = np.dstack([0.22 + 0.9 * crack, 0.14 + 0.45 * crack, 0.1 + 0.08 * crack]) * (0.7 + 0.5 * n[..., None])
        return im(a, rgb)
    if name == "mtail":  # cauda de meteoro: cabeça brilhante no TOPO (direção do movimento), fogo arrastando para baixo
        n = fbm(83)
        yy_ = (Y + 1) / 2
        w = 0.06 + 0.3 * np.clip(1 - yy_ * 1.05, 0, 1) ** 0.6 * (yy_ > 0.04)
        f = w - np.abs(X + (n - 0.5) * 0.25 * yy_)
        a = sm(0.0, 0.1, f) * sm(1.0, 0.45, yy_) + 1.2 * g(np.hypot(X, Y + 0.82), 0.16)
        return im(a, gray(0.65 + 0.35 * sm(0.6, 0.1, yy_)))
    if name == "windblade":
        f = 0.08 * np.clip(1 - (ANG / 2.3 + 0.0) ** 2, 0, 1) - np.abs(R - 0.66 - 0.06 * np.cos(ANG))
        a = sm(0.0, 0.03, f) * (Y < 0.4)
        return im(a + 0.25 * g(R - 0.66, 0.08) * (Y < 0.3) * np.clip(1 - np.abs(X), 0, 1))
    if name == "heatring":
        rr = 0.78 + 0.04 * np.sin(ANG * 9) + 0.025 * np.sin(ANG * 23)
        return im((g(R - rr, 0.04) * 0.9 + 0.35 * g(R - rr, 0.12)) * (0.7 + 0.3 * np.sin(ANG * 5) ** 2))
    if name == "spirit":  # orbe espiritual com cauda de chama para cima
        n = fbm(97)
        tail = sm(0.0, 0.08, 0.22 * np.clip((0.4 - Y) / 1.3, 0, 1) - np.abs(X + (n - 0.5) * 0.3 * (0.5 - Y))) * (Y < 0.4)
        return im(np.clip(1.2 * g(np.hypot(X, Y - 0.35), 0.26) + 0.5 * g(np.hypot(X, Y - 0.35), 0.5) + 0.7 * tail, 0, 1))
    if name == "runering":
        img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = SS / 2
        d.ellipse([c - 118, c - 118, c + 118, c + 118], outline=(255, 255, 255, 255), width=6)
        d.ellipse([c - 92, c - 92, c + 92, c + 92], outline=(255, 255, 255, 200), width=3)
        for i in range(16):
            a = i / 16 * 6.283; p = lambda r, da=0: (c + math.cos(a + da) * r, c + math.sin(a + da) * r)
            d.line([p(96), p(114)], fill=(255, 255, 255, 255), width=5)
            if i % 2: d.line([p(100, 0.06), p(110, 0.12)], fill=(255, 255, 255, 230), width=4)
        gl = img.filter(ImageFilter.GaussianBlur(5)); out = Image.new("RGBA", (SS, SS)); out.alpha_composite(gl); out.alpha_composite(img); return out
    if name == "star":
        rays = np.abs(np.cos(ANG * 2)) ** 50
        return im((g(R, 0.07) * 1.4 + rays * np.exp(-R * 3.0) + 0.15 * g(R, 0.3)) * (R < 1))
    if name == "voidorb":   # esfera negra com borda de luz (mistura normal): o centro tapa o fundo
        return im(sm(0.86, 0.8, R) + 0.6 * g(R - 0.86, 0.07), gray(1.3 * g(R - 0.84, 0.05) + 0.02))
    if name == "ringsoft": return im(g(R - 0.8, 0.09) * 0.9 + 0.3 * g(R - 0.7, 0.25) * (R < 0.85))
    if name == "shard":
        img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
        P = [(128, 14), (176, 150), (120, 242), (84, 120)]
        d.polygon(P, fill=(255, 255, 255, 110), outline=(255, 255, 255, 255)); d.line(P + [P[0]], fill=(255, 255, 255, 255), width=5)
        d.line([P[0], P[2]], fill=(255, 255, 255, 200), width=3)
        gl = img.filter(ImageFilter.GaussianBlur(4)); out = Image.new("RGBA", (SS, SS)); out.alpha_composite(gl); out.alpha_composite(img); return out
    if name == "moon":
        a = sm(0.82, 0.76, R) * sm(0.0, 0.06, np.hypot(X - 0.32, Y + 0.12) - 0.66)
        return im(a + 0.35 * g(R - 0.78, 0.12) * (X < 0.2))
    if name == "rays":
        rays = np.abs(np.cos(ANG * 6 + 0.3 * np.sin(ANG * 3))) ** 14
        return im((g(R, 0.18) * 1.2 + rays * np.exp(-R * 1.6) * 0.8) * sm(1.0, 0.85, R))
    if name == "smoke":
        n = fbm(123)
        return im(sm(0.95, 0.35, R + (n - 0.5) * 0.5) * (0.55 + 0.45 * n), gray(0.25 + 0.35 * n))
    if name == "glow": return im(g(R, 0.48))
    if name == "streak": return im(g(X, 0.08) * np.clip(1 - np.abs(Y) ** 1.6, 0, 1) + 0.4 * g(X, 0.025) * np.clip(1 - np.abs(Y), 0, 1))
    if name == "slash":   # corte em meia-lua fino (lâminas de Sakura, Espada da Névoa)
        f = 0.05 * np.clip(1 - (ANG + 1.5708) ** 2 / 2.2, 0, 1) - np.abs(R - 0.78)
        return im(sm(0.0, 0.025, f) + 0.3 * g(R - 0.78, 0.07) * (Y < 0.2) * np.clip(1 - np.abs(X) * 0.9, 0, 1))
    if name == "ember": return im(g(np.hypot(X * 2.2, Y), 0.35) * 1.1)
    if name == "drop":
        e = (X / 0.4) ** 2 + ((Y - 0.15) / 0.62) ** 2 - np.clip(-Y, 0, 1) * 0.6
        return im(sm(1.0, 0.7, e) * 0.85 + 0.6 * g(np.hypot(X + 0.12, Y - 0.05), 0.12))
    raise KeyError(name)

def build_atlas():
    atlas = Image.new("RGBA", (8 * S, 8 * S), (0, 0, 0, 0))
    for i, n in enumerate(TILES):
        t = tile(n)
        if n not in NEWP and not n.startswith(("expl", "fireA", "smokeA", "bfA", "bolt", "shock")):   # sprites antigos: janela suave (sem corte reto na borda)
            a = np.asarray(t, np.float32).copy(); a[..., 3] *= VP.WIN_SQ; t = Image.fromarray(a.round().astype(np.uint8), "RGBA")
        atlas.paste(t.resize((S, S), Image.LANCZOS), ((i % 8) * S, (i // 8) * S))
    a = np.asarray(atlas).copy(); a[..., :3][a[..., 3] == 0] = 0      # RGB zerado onde é transparente: PNG menor
    atlas = Image.fromarray(a, "RGBA"); atlas.save(os.path.join(TEX, "etheria_tsm.png"), optimize=True)
    return atlas

# ============================================================ círculos gigantes (2x2 de 512 px, desenhados em 1024)
CIRCLES = {"hellflare": 0, "summon": 1, "gravity": 2, "hexwall": 3}
def circle_img(kind):
    N = 1024; img = Image.new("RGBA", (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = N / 2; W = (255, 255, 255, 255)
    ring = lambda r, w, a=255: d.ellipse([c - r, c - r, c + r, c + r], outline=(255, 255, 255, a), width=w)
    pt = lambda r, a: (c + math.cos(a) * r, c + math.sin(a) * r)
    if kind == 0:     # selo do Hell Flare (céu): anel triplo, pentagrama, 10 runas de fogo, olho central
        ring(500, 12); ring(468, 4); ring(360, 9); ring(300, 4)
        P = [pt(360, -math.pi / 2 + i * 4 * math.pi / 5) for i in range(6)]; d.line(P, fill=W, width=9)
        for i in range(10):
            a = i / 10 * 6.283; q = pt(414, a)
            d.polygon([pt(392, a - 0.05), pt(440, a), pt(392, a + 0.05)], outline=W, width=5)
            d.ellipse([q[0] - 10, q[1] - 10, q[0] + 10, q[1] + 10], fill=W)
        for i in range(60): a = i / 60 * 6.283; d.line([pt(472, a), pt(492, a)], fill=W, width=4)
        ring(120, 8); d.ellipse([c - 46, c - 46, c + 46, c + 46], fill=(255, 255, 255, 230))
    elif kind == 1:   # círculo de invocação: 8 "nichos" de espírito, quadrado duplo girado, runas
        ring(500, 8); ring(430, 6)
        for t in range(2):
            pts = [pt(430, t * math.pi / 4 + i * math.pi / 2) for i in range(4)]; d.polygon(pts, outline=W, width=7)
        for i in range(8):
            q = pt(465, i * math.pi / 4 + math.pi / 8); d.ellipse([q[0] - 26, q[1] - 26, q[0] + 26, q[1] + 26], outline=W, width=6)
        ring(250, 6); ring(225, 3)
        for i in range(24): a = i / 24 * 6.283; d.line([pt(232, a), pt(250 if i % 2 else 290, a)], fill=W, width=5)
        for i in range(3): d.polygon([pt(225, i * 2.094 - 1.5708 + k * 2.094) for k in range(3)], outline=W, width=6)
        ring(70, 7)
    elif kind == 2:   # gravitacional: anéis concêntricos + braços em espiral puxando para o centro
        for r, w in ((505, 7), (420, 4), (330, 6), (240, 3), (160, 5)): ring(r, w)
        for k in range(6):
            pts = [pt(500 * (1 - t) + 40 * t, k * 1.047 + t * 3.4) for t in np.linspace(0, 1, 40)]
            d.line(pts, fill=W, width=7)
        d.ellipse([c - 60, c - 60, c + 60, c + 60], fill=W)
    else:             # barreira múltipla: 3 hexágonos concêntricos + favo
        for r, w in ((495, 12), (380, 9), (265, 7)):
            d.polygon([pt(r, i * math.pi / 3 + math.pi / 6) for i in range(6)], outline=W, width=w)
        for i in range(6):
            a = i * math.pi / 3 + math.pi / 6; d.line([pt(265, a), pt(495, a)], fill=(255, 255, 255, 180), width=4)
        for r in (120, 60):
            d.polygon([pt(r, i * math.pi / 3) for i in range(6)], outline=W, width=6)
    gl = img.filter(ImageFilter.GaussianBlur(10)); out = Image.new("RGBA", (N, N)); out.alpha_composite(gl); out.alpha_composite(gl); out.alpha_composite(img)
    return out.resize((512, 512), Image.LANCZOS)

def build_circles():
    atlas = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    for k in range(4): atlas.paste(circle_img(k), ((k % 2) * 512, (k // 2) * 512))
    atlas.save(os.path.join(TEX, "etheria_tsm_circles.png"), optimize=True)

# ============================================================ emissores
R1, R2, R3, R4 = (f"v.particle_random_{i}" for i in range(1, 5))
AGE = "v.particle_age"
LIFE = "math.max(0.05,math.min(2,v.life))"
DLY = f"(math.mod({R4}*13.7,1)*v.stag)"
A = f"math.max(0,{AGE}-{DLY})"
TT = f"math.min(1,{A}/math.max(0.05,{LIFE}-v.stag))"
ON = f"({AGE}<{DLY}?0:1)"
EV = f"(v.lin*{TT}+(1-v.lin)*(1-math.pow(1-{TT},2)))"
COL = [f"v.r+(v.r2-v.r)*{TT}", f"v.g+(v.g2-v.g)*{TT}", f"v.b+(v.b2-v.b)*{TT}"]
ALPHA = f"{ON}*v.a*math.min(1,{A}*v.fin)*(1-math.pow({TT},v.fo))"
SZJ = f"(0.6+0.8*math.mod({R3}*7.31+{R2}*3.17,1))"
U8 = lambda t: f"math.mod({t},8)*128"
V8 = lambda t: f"math.floor(({t})/8)*128"
MAXC = {"trail": 24, "traild": 24, "shell": 200, "shelld": 160, "streak": 200, "streakd": 120, "fall": 24, "falld": 24, "ring": 8, "plane": 1, "column": 10}

# 8.29: flipbook animado. fps > 0: laço no tempo com início aleatório (fogo, chama negra); fps < 0: por VIDA (fumaça densa -> desfeita,
# explosão, onda de choque). BUD: nasce pequeno (v.bud = escala inicial, 1 = sem efeito) e cresce rápido no 1º quarto da vida.
FLIP = lambda nf: f"(v.fps<0?math.min({nf}-1,math.floor({TT}*{nf})):math.mod(math.floor({A}*v.fps+{R4}*4),math.max(1,{nf})))"
BUD = f"(v.bud+(1-v.bud)*(1-math.pow(1-math.min(1,{TT}*4),2)))"
def effect(ident, tex, material, num, comps, maxc):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": ident, "basic_render_parameters": {"material": material, "texture": f"textures/particle/{tex}"}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": num if isinstance(num, (int, float)) else f"math.clamp({num},1,{maxc})"},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": LIFE},
            **comps}}}

def bb(size, mode, uv, uvs=(128, 128), tw=1024, th=1024, direction=None):
    o = {"size": size, "facing_camera_mode": mode, "uv": {"texture_width": tw, "texture_height": th, "uv": uv, "uv_size": list(uvs)}}
    if direction: o["direction"] = {"mode": "custom", "custom_direction": direction}
    return o

def emitters():
    out = {}
    tint = {"minecraft:particle_appearance_tinting": {"color": COL + [ALPHA]}}
    # ---- tsm_shell / tsm_shelld: casca esférica parcial (domo, esfera, vórtice, pilar com subida, implosão), flipbook t0..t0+nf
    az = f"(v.a0+{R1}*v.span+v.sw*{A})"
    bt = f"(v.b0+math.sqrt({R2})*(v.b1-v.b0))"
    rad = f"((v.r0+(v.r1-v.r0)*{EV})*(1-v.rj+2*v.rj*{R3}))"
    pos = [f"(math.sin({bt})*(math.cos({az})*v.p{a}+math.sin({az})*v.q{a})+math.cos({bt})*v.n{a})*{rad}+v.n{a}*(v.rise*{A}+v.hj*{R4})" for a in "xyz"]
    idx = f"(v.t0+{FLIP('v.nf')})"
    size = f"{ON}*math.max(0,v.size*{SZJ}*(1+v.grow*{TT})*{BUD})"
    for name, mat in (("tsm_shell", "particles_add"), ("tsm_shelld", "particles_blend")):
        out[name] = effect("etheria:" + name, "etheria_tsm", mat, "v.count", {
            "minecraft:particle_motion_parametric": {"relative_position": pos, "rotation": f"{R2}*360*v.rr+v.spin*{A}"},
            "minecraft:particle_appearance_billboard": bb([size, f"{size}*v.ys"], "lookat_xyz", [U8(idx), V8(idx)]), **tint}, MAXC[name[4:]])
    # ---- tsm_streak: riscas esticadas na direção do movimento (explosão radial, fluxo direcional com kl, implosão com dist < 0)
    zz = f"(1-2*{R2})"; ss = f"math.sqrt(math.max(0,1-{zz}*{zz}))"; th = f"({R1}*360)"
    d0 = [f"({ss}*math.cos{th})", f"({zz}*v.fy+v.up)", f"({ss}*math.sin{th})"]
    dd = [f"({d0[i]}*(1-v.kl+v.kl*v.spread)+v.l{a}*v.kl)" for i, a in enumerate("xyz")]
    # hold = 1: posição parada ao longo do caminho (linha/fenda estática); lo0 = início do trecho (0 = desde a origem)
    dist = f"(v.rad0+v.dist*(v.lo0+(1-v.lo0)*{R3})*math.max(v.hold,{EV}))"
    spos = [f"{dd[i]}*{dist}+{d0[i]}*v.src" for i in range(3)]
    for name, mat in (("tsm_streak", "particles_add"), ("tsm_streakd", "particles_blend")):
        out[name] = effect("etheria:" + name, "etheria_tsm", mat, "v.count", {
            "minecraft:particle_motion_parametric": {"relative_position": spos},
            "minecraft:particle_appearance_billboard": bb([f"{ON}*v.w*{SZJ}", f"{ON}*v.len*(0.35+0.65*(1-{TT}*v.shrink))*(0.6+0.8*{R3})"], "lookat_direction",
                                                          [U8(f"(v.t1+{FLIP('v.nf')})"), V8(f"(v.t1+{FLIP('v.nf')})")], direction=dd), **tint}, MAXC[name[4:]])
    # ---- tsm_fall / tsm_falld: objetos que caem do céu (meteoros) do ponto (dx,dy,dz) até a origem em v.fall s, espalhados num disco rr; somem ao tocar o chão
    k = f"math.min(1,{A}/math.max(0.05,v.fall))"
    ang = f"({R1}*360)"; rr = f"(math.sqrt({R2})*v.rr)"
    fpos = [f"v.dx*(1-{k})+math.cos{ang}*{rr}", f"v.dy*(1-{k})", f"v.dz*(1-{k})+math.sin{ang}*{rr}"]
    falpha = f"{ON}*v.a*({k}<1?1:0)*math.min(1,{A}*12)"
    fcol = {"minecraft:particle_appearance_tinting": {"color": ["v.r", "v.g", "v.b", falpha]}}
    out["tsm_fall"] = effect("etheria:tsm_fall", "etheria_tsm", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": fpos},
        "minecraft:particle_appearance_billboard": bb([f"{ON}*v.w", f"{ON}*v.len"], "lookat_direction", [U8(f"(v.t1+{FLIP('v.nf')})"), V8(f"(v.t1+{FLIP('v.nf')})")], direction=["-v.dx", "-v.dy", "-v.dz"]), **fcol}, MAXC["fall"])
    out["tsm_falld"] = effect("etheria:tsm_falld", "etheria_tsm", "particles_blend", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": fpos, "rotation": f"{R3}*360+v.spin*{A}"},
        "minecraft:particle_appearance_billboard": bb([f"{ON}*v.w", f"{ON}*v.w"], "lookat_xyz", [U8("v.t1"), V8("v.t1")]), **fcol}, MAXC["falld"])
    # ---- tsm_ring: anéis deitados que se expandem em sequência (ondas de calor, choque, camadas hexagonais), altura hj
    shs = f"{ON}*(v.s0+(v.s1-v.s0)*(1-math.pow(1-{TT},2)))*(1-v.rj+2*v.rj*{R3})"
    out["tsm_ring"] = effect("etheria:tsm_ring", "etheria_tsm", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": [0, f"{R1}*v.hj", 0], "rotation": f"{R2}*360*v.rr+v.spin*{A}"},
        "minecraft:particle_appearance_billboard": bb([shs, shs], "emitter_transform_xz", [U8(f"(v.t1+{FLIP('v.nf')})"), V8(f"(v.t1+{FLIP('v.nf')})")]), **tint}, MAXC["ring"])
    # ---- tsm_plane: círculo gigante deitado (no chão ou no céu) do atlas de círculos, entra crescendo e gira
    grow = f"(1-math.pow(1-math.min(1,{AGE}/math.max(0.05,v.gin)),3))"
    csz = f"v.size*{grow}*(1+v.pa*math.sin({AGE}*540))"
    out["tsm_plane"] = effect("etheria:tsm_plane", "etheria_tsm_circles", "particles_add", 1, {
        "minecraft:particle_motion_parametric": {"relative_position": [0, 0, 0], "rotation": f"v.a0+v.rot*{AGE}"},
        "minecraft:particle_appearance_billboard": bb([csz, csz], "emitter_transform_xz", ["math.mod(v.tile,2)*512", "math.floor(v.tile/2)*512"], uvs=(512, 512), tw=1024, th=1024),
        "minecraft:particle_appearance_tinting": {"color": ["v.r", "v.g", "v.b", f"v.a*math.min(1,{AGE}*v.fin)*math.min(1,({LIFE}-{AGE})*v.fout)"]}}, 1)
    # ---- tsm_column: pilar vertical que cresce do chão (pilar de chama, coluna d'água, luz) com tremor
    gb = f"(1-math.pow(1-math.min(1,{A}/math.max(0.05,v.gin)),3))"
    bpos = [f"({R1}-0.5)*v.jit", f"v.h*0.5*{gb}", f"({R2}-0.5)*v.jit"]
    out["tsm_column"] = effect("etheria:tsm_column", "etheria_tsm", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": bpos},
        "minecraft:particle_appearance_billboard": bb([f"{ON}*v.w*(0.6+0.8*{R3})*(1+v.pulse*math.sin({A}*900+{R4}*360))", f"{ON}*v.h*0.5*{gb}"], "lookat_direction",
                                                      [U8(f"(v.t1+{FLIP('v.nf')})"), V8(f"(v.t1+{FLIP('v.nf')})")], direction=["0", "1", "0"]), **tint}, MAXC["column"])
    # ---- 8.29 tsm_trail / tsm_traild: RASTRO de movimento. Mesmo caminho do tsm_fall (de (dx,dy,dz) até a origem em v.fall s): a partícula i
    # nasce no ponto do caminho onde o objeto está no instante R4*fall, fica ali (sobe v.rise), cresce e some -> fila de fogo/fumaça = motion blur.
    u = f"({R4}*0.98)"; born = f"({u}*v.fall)"; ta = f"math.max(0,{AGE}-{born})"
    tt = f"math.min(1,{ta}/math.max(0.05,v.tl))"
    tpos = [f"v.dx*(1-{u})+({R1}-0.5)*v.jit", f"v.dy*(1-{u})+v.rise*{ta}", f"v.dz*(1-{u})+({R2}-0.5)*v.jit"]
    tcol = [f"v.r+(v.r2-v.r)*{tt}", f"v.g+(v.g2-v.g)*{tt}", f"v.b+(v.b2-v.b)*{tt}", f"({AGE}<{born}?0:1)*v.a*math.min(1,{ta}*12)*(1-math.pow({tt},v.fo))"]
    tidx = f"(v.t1+(v.fps<0?math.min(v.nf-1,math.floor({tt}*v.nf)):math.mod(math.floor({ta}*v.fps+{R3}*4),math.max(1,v.nf))))"
    tsz = f"({AGE}<{born}?0:1)*v.w*(0.7+0.6*{R3})*(v.bud+(1-v.bud)*{tt})"
    for name, mat in (("tsm_trail", "particles_add"), ("tsm_traild", "particles_blend")):
        out[name] = effect("etheria:" + name, "etheria_tsm", mat, "v.count", {
            "minecraft:particle_motion_parametric": {"relative_position": tpos, "rotation": f"{R2}*360+v.spin*{ta}"},
            "minecraft:particle_appearance_billboard": bb([tsz, tsz], "lookat_xyz", [U8(tidx), V8(tidx)]),
            "minecraft:particle_appearance_tinting": {"color": tcol}}, MAXC[name[4:]])
    return out

def main():
    os.makedirs(TEX, exist_ok=True)
    build_atlas(); build_circles()
    em = emitters()
    for name, j in em.items():
        with open(os.path.join(PART, name + ".json"), "w") as f: json.dump(j, f, indent=1)
    # índices para o script (gerado: data/tsm.gen.js)
    js = os.path.join(ROOT, "LegacyOfEtheria_BP", "scripts", "data", "tsm.gen.js")
    with open(js, "w") as f:
        f.write("// GERADO por tools/tensura_magic_fx.py - não editar à mão. Índices do atlas etheria_tsm (8x8, 8.29) e dos círculos etheria_tsm_circles (2x2).\n")
        f.write(f"export const TT = {json.dumps(IDX)};\nexport const TC = {json.dumps(CIRCLES)};\nexport const TMAX = {json.dumps(MAXC)};\n")
    print("ok: etheria_tsm.png, etheria_tsm_circles.png,", ", ".join(sorted(em)), "+ data/tsm.gen.js")

if __name__ == "__main__":
    main()
