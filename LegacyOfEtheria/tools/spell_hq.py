# 9.x - MAGIAS EM ALTA QUALIDADE: texturas procedurais + emissores de MUITAS partículas por chamada (1 spawnParticle = dezenas de partículas).
# Gera (idempotente, sem nada do mod):
#   RP/textures/particle/etheria_spellhq.png       atlas 8x8 de 128 px (8.29; brilhos, chamas, fumaça, cristais, gotas, rochas, raios, runas, marcas no chão...)
#   RP/textures/particle/etheria_spellcircles.png  atlas 4x4 de 256 px (círculos mágicos por elemento, traço suave com brilho)
#   RP/particles/hq_*.json                         13 emissores parametrizados por variáveis Molang (ver systems/spellhq.js)
# Molang só com o que o projeto já usa: math.cos/sin/pow/min/max/mod/floor/clamp, variable.particle_random_1..4, particle_age/lifetime,
# emitter_rate_instant + emitter_lifetime_once, motion_parametric, billboard lookat_xyz / lookat_direction / emitter_transform_xz, tinting.
# Sem colisão, sem laços infinitos: toda partícula tem vida = variable.life (o script limita) e num_particles tem teto fixo (math.clamp).
import json, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
TEX = os.path.join(RP, "textures", "particle")
PART = os.path.join(RP, "particles")
rng = random.Random(1337)
nrng = np.random.default_rng(1337)

# ============================================================ atlas de sprites (8x8, 64 px; desenhado em 128 px e reduzido)
S, SS = 128, 128   # 8.29: tiles de 128 px (antes 64): sprites grandes na tela ficavam serrilhados/quadriculados
import vfx_paint as VP
TILES = ["glow", "core", "flare4", "flare8", "ring", "ring_thick", "spark", "streak",
         "smoke1", "smoke2", "wisp", "flame1", "flame2", "ember", "shard", "crystal",
         "snowflake", "mist", "droplet", "bubble", "splash", "swirl", "rock1", "rock2",
         "dust", "windarc", "windarc2", "bolt1", "bolt2", "cross", "ray", "hex",
         "rune1", "rune2", "rune3", "rune4", "darkwisp", "vortex", "crack", "shatter",
         "splat", "scorch", "frostmark", "crackmark", "star", "feather", "goo", "orb",
         "sigil", "cloud", "halo", "shards"]
IDX = {n: i for i, n in enumerate(TILES)}

yy, xx = np.mgrid[0:SS, 0:SS].astype(np.float32)
X = (xx - (SS - 1) / 2) / (SS / 2)   # -1..1
Y = (yy - (SS - 1) / 2) / (SS / 2)
R = np.sqrt(X * X + Y * Y)

def arr2im(a, rgb=None):
    a = np.clip(a, 0, 1)
    if rgb is None:
        rgb = np.ones(a.shape + (3,), np.float32)
    im = np.dstack([np.clip(rgb, 0, 1) * 255, a[..., None] * 255]).astype(np.uint8)
    return Image.fromarray(im, "RGBA")

def gauss(x, s): return np.exp(-(x / s) ** 2)

def noise(scale, seed):
    g = np.random.default_rng(seed).random((SS // scale + 2, SS // scale + 2)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((SS, SS), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255

def fbm(seed):
    return (noise(32, seed) * 0.5 + noise(16, seed + 1) * 0.3 + noise(8, seed + 2) * 0.2)

def draw_im(fn, blur=0.0, glow=0.0):
    im = Image.new("RGBA", (SS, SS), (0, 0, 0, 0)); d = ImageDraw.Draw(im); fn(d)
    out = im
    if blur: out = im.filter(ImageFilter.GaussianBlur(blur))
    if glow:
        g = im.filter(ImageFilter.GaussianBlur(glow))
        base = Image.new("RGBA", (SS, SS), (0, 0, 0, 0)); base.alpha_composite(g); base.alpha_composite(g); base.alpha_composite(out); out = base
    return out

# 8.29: sprites de brilho/fogo/fumaça/anel/raio repintados com qualidade de VFX (tools/vfx_paint.py). Mesmas formas, sem lens flare.
HQNEW = {"glow": VP.glow_soft, "core": lambda: VP.bloom(0.14, 0.3, 1.4), "flare4": lambda: VP.bloom(0.12, 0.3, 1.3), "flare8": lambda: VP.bloom(0.12, 0.34, 1.3),
         "ring": VP.ring_soft, "ring_thick": lambda: VP.shock_frame(0), "spark": VP.ember, "streak": VP.streak_beam,
         "smoke1": lambda: VP.smoke_frame(1, 8, 211), "smoke2": lambda: VP.smoke_frame(3, 8, 223), "cloud": lambda: VP.smoke_frame(2, 8, 237),
         "mist": lambda: VP.smoke_frame(5, 8, 241), "dust": lambda: VP.smoke_frame(6, 8, 253),
         "flame1": lambda: VP.fire_frame(1, 8, 81), "flame2": lambda: VP.fire_frame(5, 8, 82), "bolt1": lambda: VP.bolt(11), "bolt2": lambda: VP.bolt(23),
         "star": lambda: VP.bloom(0.1, 0.26, 1.4), "cross": lambda: VP.bloom(0.12, 0.3, 1.3)}   # sem estrela/lens flare (fidelidade)
def tile(name):
    if name in HQNEW: return HQNEW[name]()
    t = name
    if t == "glow": return arr2im(gauss(R, 0.5) * 0.95)
    if t == "core": return arr2im(np.clip(gauss(R, 0.22) * 1.3 + gauss(R, 0.55) * 0.55, 0, 1))
    if t == "flare4":
        a = gauss(R, 0.16) + 0.9 * gauss(X, 0.035) * np.exp(-np.abs(Y) * 2.6) + 0.9 * gauss(Y, 0.035) * np.exp(-np.abs(X) * 2.6) + 0.35 * gauss(R, 0.45)
        return arr2im(a * (R < 1))
    if t == "flare8":
        ang = np.arctan2(Y, X); rays = np.abs(np.cos(ang * 4)) ** 24
        a = gauss(R, 0.15) + rays * np.exp(-R * 2.2) * 0.9 + 0.3 * gauss(R, 0.45)
        return arr2im(a * (R < 1))
    if t == "ring": return arr2im(gauss(R - 0.82, 0.05) + 0.25 * gauss(R - 0.82, 0.14))
    if t == "ring_thick": return arr2im((gauss(R - 0.72, 0.13) + 0.35 * gauss(R - 0.6, 0.3) * (R < 0.85)) * 0.95)
    if t == "spark": return arr2im(gauss(R, 0.13) * 1.2 + 0.3 * gauss(R, 0.35))
    if t == "streak": return arr2im(gauss(X, 0.16) * np.clip(1 - np.abs(Y) ** 2, 0, 1) + 0.4 * gauss(X, 0.05))
    if t in ("smoke1", "smoke2", "cloud", "mist", "dust"):
        seed = {"smoke1": 11, "smoke2": 23, "cloud": 37, "mist": 41, "dust": 53}[t]
        n = fbm(seed)
        if t == "mist": a = gauss(R, 0.62) * (0.55 + 0.45 * n)
        elif t == "dust": a = gauss(R, 0.6) * np.clip((n - 0.35) * 2.2, 0, 1) * (0.5 + 0.5 * noise(4, seed + 9))
        elif t == "cloud": a = np.clip(gauss(R, 0.65) * 1.3 * (0.6 + 0.6 * n) - 0.15, 0, 1)
        else: a = np.clip(gauss(R * (0.9 + 0.3 * n), 0.55) * (0.5 + 0.8 * n) - 0.1, 0, 1)
        shade = 0.75 + 0.25 * np.clip(1 - (Y + 0.6) * 0.5, 0, 1) * n
        return arr2im(a, np.dstack([shade] * 3))
    if t == "wisp":
        n = fbm(71); a = gauss(X + 0.25 * np.sin(Y * 3.2), 0.22) * gauss(Y, 0.8) * (0.5 + 0.7 * n)
        return arr2im(a)
    if t in ("flame1", "flame2"):
        k = 1 if t == "flame1" else 2
        n = fbm(80 + k)
        # língua de chama: base larga embaixo (Y>0), ponta em cima; borda recortada pelo ruído
        w = 0.55 * np.clip((Y + 1.0) / 1.9, 0, 1) ** 0.9 + 0.02
        sx = X + 0.12 * np.sin(Y * (3 + k) + k) * (1 - Y) * 0.5
        a = np.clip(1 - np.abs(sx) / w, 0, 1) * np.clip((0.92 - Y) * 3, 0, 1) * np.clip((Y + 1.05) * 1.2, 0, 1)
        a = np.clip(a * (0.7 + 0.6 * n) * 1.4 - 0.15, 0, 1)
        hot = np.clip(1 - np.abs(sx) / (w * 0.5), 0, 1) * np.clip((Y + 0.2), 0, 1)
        g_ = 0.72 + 0.28 * hot; rgb = np.dstack([g_, g_, g_])
        return arr2im(a, rgb)
    if t == "ember":
        n = noise(16, 91); a = np.clip(gauss(R * (0.9 + 0.4 * n), 0.28) * 1.4, 0, 1) + 0.25 * gauss(R, 0.6)
        return arr2im(a)
    if t == "shard":
        def f(d):
            c = SS / 2; d.polygon([(c, 4), (c + 22, c - 6), (c + 6, SS - 4), (c - 18, c - 2)], fill=(215, 215, 215, 235))
            d.polygon([(c, 4), (c + 22, c - 6), (c + 2, c + 4)], fill=(255, 255, 255, 255))
            d.line([(c, 4), (c + 2, c + 4), (c + 6, SS - 4)], fill=(165, 165, 165, 255), width=3)
            d.line([(c, 4), (c - 18, c - 2), (c + 6, SS - 4), (c + 22, c - 6), (c, 4)], fill=(255, 255, 255, 255), width=3)
        return draw_im(f, blur=0.6, glow=5)
    if t == "crystal":
        def f(d):
            c = SS / 2
            pts = [(c + math.cos(math.radians(a)) * 40 * (1.0 if i % 2 == 0 else 0.98), c + math.sin(math.radians(a)) * 54) for i, a in enumerate(range(-90, 270, 60))]
            d.polygon(pts, fill=(220, 220, 220, 215))
            d.polygon([pts[0], pts[1], (c, c)], fill=(255, 255, 255, 255)); d.polygon([pts[3], pts[4], (c, c)], fill=(180, 180, 180, 235))
            d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=4)
        return draw_im(f, blur=0.5, glow=6)
    if t == "snowflake":
        def f(d):
            c = SS / 2
            for k in range(6):
                a = math.radians(k * 60); ex, ey = c + math.cos(a) * 56, c + math.sin(a) * 56
                d.line([(c, c), (ex, ey)], fill=(255, 255, 255, 255), width=6)
                for s in (0.45, 0.7):
                    bx, by = c + math.cos(a) * 56 * s, c + math.sin(a) * 56 * s
                    for sg in (-1, 1):
                        b = a + sg * math.radians(45)
                        d.line([(bx, by), (bx + math.cos(b) * 18, by + math.sin(b) * 18)], fill=(255, 255, 255, 255), width=4)
        return draw_im(f, blur=0.6, glow=5)
    if t == "droplet":
        wid = 0.5 * np.clip((Y + 1) / 1.35, 0.05, 1)
        shape = ((X / wid) ** 2 + ((Y - 0.3) / 0.62) ** 2 * (Y > 0.3)) < 1
        a = shape.astype(np.float32) * np.clip((Y + 0.98) * 2, 0, 1)
        base = arr2im(a).filter(ImageFilter.GaussianBlur(1.2))
        arr = np.asarray(base, np.float32) / 255; shade = 0.7 + 0.3 * np.clip(-X + 0.3, 0, 1)
        arr[..., :3] *= shade[..., None]; base = Image.fromarray((arr * 255).astype(np.uint8), "RGBA")
        base.alpha_composite(arr2im(gauss(np.sqrt((X + 0.18) ** 2 + (Y - 0.35) ** 2), 0.12) * 0.9))
        return base
    if t == "bubble":
        a = gauss(R - 0.78, 0.07) * 0.95 + 0.12 * (R < 0.8) + 0.9 * gauss(np.sqrt((X + 0.32) ** 2 + (Y + 0.32) ** 2), 0.12)
        return arr2im(a)
    if t == "goo":
        n = noise(16, 133); a = np.clip(gauss(R * (0.85 + 0.35 * n), 0.62) * 1.5 - 0.2, 0, 1) * 0.85 + 0.8 * gauss(np.sqrt((X + 0.3) ** 2 + (Y + 0.3) ** 2), 0.13)
        return arr2im(a)
    if t == "splash":
        def f(d):
            c = SS / 2
            for k in range(9):
                a = math.radians(-160 + k * 17.5); r0, r1 = 20, 52 + rng.uniform(-8, 6)
                d.line([(c + math.cos(a) * r0, c + 30 + math.sin(a) * r0), (c + math.cos(a) * r1, c + 30 + math.sin(a) * r1)], fill=(255, 255, 255, 230), width=7)
                d.ellipse([c + math.cos(a) * (r1 + 6) - 6, c + 30 + math.sin(a) * (r1 + 6) - 6, c + math.cos(a) * (r1 + 6) + 6, c + 30 + math.sin(a) * (r1 + 6) + 6], fill=(255, 255, 255, 255))
            d.ellipse([c - 34, c + 22, c + 34, c + 40], outline=(255, 255, 255, 200), width=5)
        return draw_im(f, blur=1.0, glow=4)
    if t == "swirl":
        def f(d):
            c = SS / 2; pts = []
            for i in range(160):
                tt = i / 159; a = tt * 4.2 * math.pi; r = 4 + tt * 54
                pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
            for i in range(len(pts) - 1):
                w = int(2 + 8 * (i / len(pts))); d.line([pts[i], pts[i + 1]], fill=(255, 255, 255, int(120 + 135 * i / len(pts))), width=w)
        return draw_im(f, blur=1.0, glow=5)
    if t in ("rock1", "rock2"):
        k = 7 if t == "rock1" else 9; rr = random.Random(200 + k)
        def f(d):
            c = SS / 2; pts = []
            for i in range(k):
                a = i / k * 2 * math.pi + rr.uniform(-0.2, 0.2); r = rr.uniform(36, 56)
                pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
            d.polygon(pts, fill=(170, 170, 170, 255))
            d.polygon([pts[0], pts[1], pts[2], (c, c)], fill=(225, 225, 225, 255))
            d.polygon([pts[k // 2], pts[k // 2 + 1], (c, c)], fill=(115, 115, 115, 255))
            d.line(pts + [pts[0]], fill=(90, 90, 90, 255), width=4)
        im = draw_im(f, blur=0.7)
        arr = np.asarray(im, np.float32) / 255; n = noise(8, 300 + k); arr[..., :3] *= (0.8 + 0.3 * n)[..., None]
        return Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGBA")
    if t in ("windarc", "windarc2"):
        k = 1 if t == "windarc" else 2
        def f(d):
            c = SS / 2
            for j in range(k):
                r = 50 - j * 16; pts = [(c + math.cos(math.radians(a)) * r, c + 10 + math.sin(math.radians(a)) * r * 0.6) for a in range(200, 341, 4)]
                for i in range(len(pts) - 1):
                    tt = i / (len(pts) - 1); w = int(2 + 9 * math.sin(tt * math.pi)); d.line([pts[i], pts[i + 1]], fill=(255, 255, 255, int(255 * math.sin(tt * math.pi) ** 0.5)), width=w)
        return draw_im(f, blur=1.0, glow=4)
    if t in ("bolt1", "bolt2"):
        rr = random.Random(400 + (1 if t == "bolt1" else 2))
        def f(d):
            c = SS / 2; pts = [(c, 0)]
            for i in range(1, 9): pts.append((c + rr.uniform(-22, 22), i * SS / 8))
            d.line(pts, fill=(255, 255, 255, 255), width=8, joint="curve")
            bi = rr.randint(3, 5); d.line([pts[bi], (pts[bi][0] + rr.choice((-1, 1)) * 34, pts[bi][1] + 26)], fill=(255, 255, 255, 230), width=5)
        return draw_im(f, blur=0.8, glow=7)
    if t == "cross":
        a = gauss(X, 0.07) * np.clip(1 - np.abs(Y) / 0.95, 0, 1) + gauss(Y + 0.25, 0.07) * np.clip(1 - np.abs(X) / 0.6, 0, 1)
        a = np.clip(a + 0.35 * gauss(R, 0.4) + 0.6 * gauss(np.sqrt(X ** 2 + (Y + 0.25) ** 2), 0.12), 0, 1)
        return arr2im(a)
    if t == "ray": return arr2im(gauss(X, 0.28) * np.clip(1 - np.abs(Y) ** 3, 0, 1) + 0.5 * gauss(X, 0.08) * np.clip(1 - np.abs(Y) ** 2, 0, 1))
    if t in ("hex", "sigil"):
        def f(d):
            c = SS / 2; r = 54
            if t == "hex":
                for off in (0, 60):
                    pts = [(c + math.cos(math.radians(off - 90 + i * 120)) * r, c + math.sin(math.radians(off - 90 + i * 120)) * r) for i in range(3)]
                    d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=5)
            else:
                pts = [(c + math.cos(math.radians(-90 + i * 144)) * r, c + math.sin(math.radians(-90 + i * 144)) * r) for i in range(5)]
                d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=5)
            d.ellipse([c - r, c - r, c + r, c + r], outline=(255, 255, 255, 255), width=4)
        return draw_im(f, blur=0.6, glow=5)
    if t.startswith("rune"):
        k = int(t[-1]); rr = random.Random(500 + k)
        def f(d):
            c = SS / 2; pts = [(c + rr.uniform(-36, 36), c + rr.uniform(-44, 44)) for _ in range(5)]
            d.line([(c, 10), (c, SS - 10)], fill=(255, 255, 255, 255), width=7)
            for i in range(3):
                a, b = pts[i], pts[i + 1]; d.line([a, (c, a[1]), b], fill=(255, 255, 255, 255), width=6)
            if k % 2: d.ellipse([c - 14, c - 14, c + 14, c + 14], outline=(255, 255, 255, 255), width=5)
        return draw_im(f, blur=0.7, glow=6)
    if t == "darkwisp":
        n = fbm(611); a = (gauss(X + 0.35 * np.sin(Y * 2.6 + 1), 0.16) + 0.7 * gauss(X - 0.3 * np.sin(Y * 3.1), 0.12)) * gauss(Y, 0.75) * (0.6 + 0.6 * n)
        return arr2im(np.clip(a, 0, 1))
    if t == "vortex":
        ang = np.arctan2(Y, X); spiral = np.cos(ang * 3 + np.log(R + 0.05) * 6) * 0.5 + 0.5
        a = spiral ** 2 * gauss(R, 0.6) * (R > 0.12) + 0.5 * gauss(R - 0.15, 0.06)
        return arr2im(np.clip(a * 1.2, 0, 1))
    if t in ("crack", "crackmark"):
        rr = random.Random(700 + (0 if t == "crack" else 1))
        def f(d):
            c = SS / 2
            def branch(x, y, a, L, w, depth):
                pts = [(x, y)]
                for _ in range(5):
                    a += rr.uniform(-0.6, 0.6); x += math.cos(a) * L / 5; y += math.sin(a) * L / 5; pts.append((x, y))
                d.line(pts, fill=(255, 255, 255, 255), width=max(2, w), joint="curve")
                if depth > 0:
                    for _ in range(2): j = rr.randint(1, 4); branch(pts[j][0], pts[j][1], a + rr.uniform(-1, 1), L * 0.5, w - 2, depth - 1)
            for k in range(6 if t == "crackmark" else 4): branch(c, c, k / (6 if t == "crackmark" else 4) * 2 * math.pi + rr.uniform(-0.3, 0.3), 58, 7, 2)
        return draw_im(f, blur=0.6, glow=5 if t == "crack" else 2)
    if t in ("shatter", "shards"):
        rr = random.Random(800 + (0 if t == "shatter" else 1))
        def f(d):
            c = SS / 2
            for _ in range(7 if t == "shatter" else 11):
                a = rr.uniform(0, 2 * math.pi); r = rr.uniform(10, 46); x, y = c + math.cos(a) * r, c + math.sin(a) * r; s = rr.uniform(8, 18)
                pts = [(x + math.cos(a + k * 2.1 + rr.uniform(-0.4, 0.4)) * s, y + math.sin(a + k * 2.1) * s) for k in range(3)]
                d.polygon(pts, fill=(240, 240, 240, 240)); d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=2)
        return draw_im(f, blur=0.5, glow=4)
    if t == "splat":
        n = noise(8, 900); ang = np.arctan2(Y, X); spikes = np.clip(np.cos(ang * 7 + 1) ** 8, 0, 1) * 0.35
        a = np.clip((0.5 + spikes + 0.15 * n - R) * 6, 0, 1)
        return arr2im(a, np.dstack([0.75 + 0.25 * n] * 3))
    if t == "scorch":
        n = fbm(910); a = np.clip((0.9 - R * (0.85 + 0.35 * n)) * 1.6, 0, 1) ** 1.2
        return arr2im(a * 0.95, np.dstack([0.55 + 0.45 * n] * 3))
    if t == "frostmark":
        ang = np.arctan2(Y, X); spokes = np.abs(np.cos(ang * 6)) ** 30 * np.clip(1 - R, 0, 1)
        n = fbm(920); a = np.clip(gauss(R, 0.55) * (0.35 + 0.5 * n) + spokes * 0.9, 0, 1)
        return arr2im(a)
    if t == "star":
        a = gauss(R, 0.1) + 0.8 * gauss(X, 0.03) * np.exp(-np.abs(Y) * 4) + 0.8 * gauss(Y, 0.03) * np.exp(-np.abs(X) * 4)
        return arr2im(np.clip(a, 0, 1))
    if t == "feather":
        def f(d):
            c = SS / 2
            d.line([(c - 30, SS - 10), (c + 26, 10)], fill=(255, 255, 255, 255), width=4)
            for i in range(12):
                tt = i / 11; x, y = c - 30 + 56 * tt, SS - 10 - (SS - 20) * tt; L = 26 * math.sin(tt * math.pi) + 4
                d.line([(x, y), (x - L * 0.8, y - L * 0.3)], fill=(255, 255, 255, 200), width=5); d.line([(x, y), (x + L * 0.3, y + L * 0.8)], fill=(255, 255, 255, 200), width=5)
        return draw_im(f, blur=1.0, glow=3)
    if t == "orb":
        a = np.clip(gauss(R, 0.6) * 0.55 + gauss(R - 0.8, 0.08) * 0.9, 0, 1) * (R < 0.95) + 0.9 * gauss(np.sqrt((X + 0.3) ** 2 + (Y + 0.3) ** 2), 0.13)
        return arr2im(np.clip(a, 0, 1))
    if t == "halo": return arr2im(np.clip(gauss(R - 0.55, 0.22) * 0.9 + 0.3 * gauss(R, 0.3), 0, 1))
    raise ValueError(t)

def build_atlas():
    at = Image.new("RGBA", (S * 8, S * 8), (0, 0, 0, 0))
    for i, n in enumerate(TILES):
        im = tile(n).resize((S, S), Image.LANCZOS)
        at.alpha_composite(im, ((i % 8) * S, (i // 8) * S))
    at.save(os.path.join(TEX, "etheria_spellhq.png"), optimize=True)
    return at

# ============================================================ círculos mágicos (4x4, 256 px; desenhados em 512 px)
CS, CB = 256, 512
CIRC = ["fire", "ice", "lightning", "water", "earth", "wind", "light", "shadow", "poison", "space", "blood", "arcane", "gravity", "physical", "runeband", "sigil"]

def glyph(d, x, y, s, k, w):
    rr = random.Random(k)
    d.line([(x, y - s), (x, y + s)], fill=(255, 255, 255, 255), width=w)
    for _ in range(2):
        a = rr.uniform(-1, 1); b = rr.uniform(-1, 1)
        d.line([(x - s * 0.6, y + a * s), (x + s * 0.6, y + b * s)], fill=(255, 255, 255, 255), width=w)
    if k % 3 == 0: d.ellipse([x - s * 0.35, y - s * 0.35, x + s * 0.35, y + s * 0.35], outline=(255, 255, 255, 255), width=w)

def poly(d, c, r, n, rot=0, step=1, w=6):
    pts = [(c + math.cos(math.radians(rot - 90 + i * 360 * step / n)) * r, c + math.sin(math.radians(rot - 90 + i * 360 * step / n)) * r) for i in range(n)]
    d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=w, joint="curve")

def ring(d, c, r, w): d.ellipse([c - r, c - r, c + r, c + r], outline=(255, 255, 255, 255), width=w)

def circle_img(kind):
    im = Image.new("RGBA", (CB, CB), (0, 0, 0, 0)); d = ImageDraw.Draw(im); c = CB / 2
    if kind == "runeband":
        ring(d, c, 250, 7); ring(d, c, 236, 3); ring(d, c, 196, 3); ring(d, c, 184, 7)
        for i in range(28):
            a = math.radians(i * 360 / 28); glyph(d, c + math.cos(a) * 216, c + math.sin(a) * 216, 11, 1000 + i, 4)
        for i in range(56):
            a = math.radians(i * 360 / 56); d.line([(c + math.cos(a) * 184, c + math.sin(a) * 184), (c + math.cos(a) * 172, c + math.sin(a) * 172)], fill=(255, 255, 255, 255), width=4)
    else:
        # moldura comum: anel duplo + faixa de runas + anel interno
        ring(d, c, 250, 8); ring(d, c, 236, 3); ring(d, c, 196, 3); ring(d, c, 186, 6)
        for i in range(20):
            a = math.radians(i * 18 + 9); glyph(d, c + math.cos(a) * 216, c + math.sin(a) * 216, 11, CIRC.index(kind) * 37 + i, 4)
        for i in range(4):
            a = math.radians(i * 90); x, y = c + math.cos(a) * 243, c + math.sin(a) * 243; d.ellipse([x - 12, y - 12, x + 12, y + 12], fill=(255, 255, 255, 255))
        if kind == "fire":
            poly(d, c, 180, 3, 0, 1, 7); poly(d, c, 180, 3, 60, 1, 7); ring(d, c, 92, 5)
            for i in range(8):
                a = math.radians(i * 45); bx, by = c + math.cos(a) * 100, c + math.sin(a) * 100
                tip = (c + math.cos(a) * 168, c + math.sin(a) * 168); l = (bx + math.cos(a + 1.6) * 22, by + math.sin(a + 1.6) * 22); r = (bx + math.cos(a - 1.6) * 22, by + math.sin(a - 1.6) * 22)
                d.line([l, tip, r], fill=(255, 255, 255, 255), width=6, joint="curve")
            ring(d, c, 40, 6)
        elif kind == "ice":
            poly(d, c, 175, 6, 0, 1, 6); poly(d, c, 120, 6, 30, 1, 4)
            for i in range(6):
                a = math.radians(i * 60 - 90); d.line([(c, c), (c + math.cos(a) * 175, c + math.sin(a) * 175)], fill=(255, 255, 255, 255), width=6)
                for s in (0.4, 0.62, 0.82):
                    bx, by = c + math.cos(a) * 175 * s, c + math.sin(a) * 175 * s
                    for sg in (-1, 1):
                        b = a + sg * math.radians(45); d.line([(bx, by), (bx + math.cos(b) * 30 * (1.1 - s), by + math.sin(b) * 30 * (1.1 - s))], fill=(255, 255, 255, 255), width=5)
        elif kind == "lightning":
            ring(d, c, 70, 6)
            for i in range(6):
                a = math.radians(i * 60); pts = []
                for k in range(6):
                    rr_ = 70 + k * 22; off = (12 if k % 2 else -12)
                    pts.append((c + math.cos(a) * rr_ + math.cos(a + 1.57) * off, c + math.sin(a) * rr_ + math.sin(a + 1.57) * off))
                d.line(pts, fill=(255, 255, 255, 255), width=7, joint="curve")
            d.line([(c + 12, c - 50), (c - 18, c + 4), (c + 14, c + 2), (c - 12, c + 52)], fill=(255, 255, 255, 255), width=9, joint="curve")
        elif kind == "water":
            for k in range(3):
                pts = []
                for i in range(120):
                    tt = i / 119; a = math.radians(k * 120) + tt * 3.4; r = 30 + tt * 150
                    pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
                d.line(pts, fill=(255, 255, 255, 255), width=6, joint="curve")
            pts = [(c + math.cos(math.radians(a)) * (165 + 10 * math.sin(math.radians(a * 8))), c + math.sin(math.radians(a)) * (165 + 10 * math.sin(math.radians(a * 8)))) for a in range(0, 361, 3)]
            d.line(pts, fill=(255, 255, 255, 255), width=5, joint="curve")
        elif kind == "earth":
            poly(d, c, 175, 4, 0, 1, 8); poly(d, c, 175, 4, 45, 1, 8); ring(d, c, 110, 5)
            poly(d, c, 95, 3, 0, 1, 7); poly(d, c, 50, 3, 180, 1, 5)
        elif kind == "wind":
            for k in range(3):
                pts = []
                for i in range(100):
                    tt = i / 99; a = math.radians(k * 120) + tt * 4.2; r = 20 + tt * 160
                    pts.append((c + math.cos(a) * r, c + math.sin(a) * r * 1.0))
                for i in range(len(pts) - 1): d.line([pts[i], pts[i + 1]], fill=(255, 255, 255, 255), width=int(3 + 6 * i / len(pts)))
            ring(d, c, 26, 5)
        elif kind == "light":
            ring(d, c, 80, 6); ring(d, c, 60, 3)
            for i in range(24):
                a = math.radians(i * 15); L = 175 if i % 2 == 0 else 130
                d.line([(c + math.cos(a) * 92, c + math.sin(a) * 92), (c + math.cos(a) * L, c + math.sin(a) * L)], fill=(255, 255, 255, 255), width=6 if i % 2 == 0 else 3)
            d.line([(c, c - 50), (c, c + 50)], fill=(255, 255, 255, 255), width=9); d.line([(c - 34, c - 12), (c + 34, c - 12)], fill=(255, 255, 255, 255), width=9)
        elif kind == "shadow":
            d.ellipse([c - 150, c - 150, c + 150, c + 150], outline=(255, 255, 255, 255), width=6)
            d.chord([c - 120, c - 120, c + 120, c + 120], 120, 240, outline=(255, 255, 255, 255), width=6)
            d.ellipse([c - 70, c - 34, c + 70, c + 34], outline=(255, 255, 255, 255), width=6); d.ellipse([c - 22, c - 22, c + 22, c + 22], fill=(255, 255, 255, 255))
            for i in range(12):
                a = math.radians(i * 30 + 15); d.line([(c + math.cos(a) * 150, c + math.sin(a) * 150), (c + math.cos(a + 0.12) * 180, c + math.sin(a + 0.12) * 180)], fill=(255, 255, 255, 255), width=6)
        elif kind == "poison":
            poly(d, c, 175, 5, 0, 2, 6); ring(d, c, 72, 5)
            for i in range(5):
                a = math.radians(i * 72 - 90 + 36); x, y = c + math.cos(a) * 125, c + math.sin(a) * 125
                d.polygon([(x, y - 20), (x + 12, y + 4), (x, y + 16), (x - 12, y + 4)], outline=(255, 255, 255, 255), width=5)
            for i in range(6):
                a = math.radians(i * 60); x, y = c + math.cos(a) * 40, c + math.sin(a) * 40; d.ellipse([x - 9, y - 9, x + 9, y + 9], outline=(255, 255, 255, 255), width=4)
        elif kind == "space":
            for k, r in enumerate((175, 130, 88, 50)): poly(d, c, r, 4, k * 22.5, 1, 6 - k)
            for i in range(60):
                a = math.radians(i * 6); L = 168 if i % 5 else 150
                d.line([(c + math.cos(a) * 180, c + math.sin(a) * 180), (c + math.cos(a) * L, c + math.sin(a) * L)], fill=(255, 255, 255, 255), width=4 if i % 5 else 7)
        elif kind == "blood":
            poly(d, c, 175, 5, 0, 2, 6); ring(d, c, 64, 6)
            for i in range(5):
                a = math.radians(i * 72 - 90); x, y = c + math.cos(a) * 175, c + math.sin(a) * 175
                d.ellipse([x - 13, y - 13, x + 13, y + 13], fill=(255, 255, 255, 255))
                d.polygon([(x - 10, y - 2), (x, y - 30), (x + 10, y - 2)], fill=(255, 255, 255, 255))
        elif kind == "arcane":
            poly(d, c, 178, 7, 0, 3, 6); poly(d, c, 178, 7, 0, 2, 4); ring(d, c, 82, 5); poly(d, c, 70, 6, 0, 1, 4)
        elif kind == "gravity":
            for r in (160, 125, 92, 60, 30): ring(d, c, r, 5 if r > 60 else 7)
            for k in range(3):
                ov = Image.new("RGBA", (CB, CB)); od = ImageDraw.Draw(ov); od.ellipse([c - 175, c - 60, c + 175, c + 60], outline=(255, 255, 255, 255), width=5)
                im.alpha_composite(ov.rotate(k * 60, center=(c, c)))
        elif kind == "physical":
            poly(d, c, 170, 6, 0, 1, 7)
            for r in (110, 60): poly(d, c, r, 6, 30, 1, 5)
            for i in range(6):
                a = math.radians(i * 60); d.line([(c + math.cos(a) * 60, c + math.sin(a) * 60), (c + math.cos(a) * 170, c + math.sin(a) * 170)], fill=(255, 255, 255, 255), width=4)
        elif kind == "sigil":
            poly(d, c, 175, 3, 0, 1, 6); poly(d, c, 175, 3, 180, 1, 6)
            ring(d, c, 88, 5)
            for i in range(6):
                a = math.radians(i * 60); x, y = c + math.cos(a) * 130, c + math.sin(a) * 130; d.ellipse([x - 10, y - 10, x + 10, y + 10], fill=(255, 255, 255, 255))
    soft = im.filter(ImageFilter.GaussianBlur(1.0))
    glow = im.filter(ImageFilter.GaussianBlur(9))
    g = np.asarray(glow, np.float32); g[..., 3] *= 0.85
    out = Image.fromarray(g.astype(np.uint8), "RGBA"); out.alpha_composite(soft)
    return out.resize((CS, CS), Image.LANCZOS)

def build_circles():
    at = Image.new("RGBA", (CS * 4, CS * 4), (0, 0, 0, 0))
    for i, k in enumerate(CIRC): at.alpha_composite(circle_img(k), ((i % 4) * CS, (i // 4) * CS))
    a = np.asarray(at)[..., 3]   # só o alfa importa (a cor vem do tingimento): RGB branco comprime muito melhor
    at = Image.fromarray(np.dstack([np.full(a.shape, 255, np.uint8)] * 3 + [a]), "RGBA")
    at.save(os.path.join(TEX, "etheria_spellcircles.png"), optimize=True)
    return at

# ============================================================ emissores
AGE, LIFE = "v.particle_age", "v.particle_lifetime"
R1, R2, R3, R4 = "v.particle_random_1", "v.particle_random_2", "v.particle_random_3", "v.particle_random_4"
F = f"({AGE}/{LIFE})"
EASE = f"(1-math.pow(1-{F},2))"
TU = lambda t: f"math.mod({t},8)*128"
TV = lambda t: f"math.floor(({t})/8)*128"
MIXT = f"({R4}<v.mix?v.t2:v.t1)"
SZJ = f"(0.55+0.9*math.mod({R1}*7.31+{R2}*3.17,1))"   # tamanho aleatório descorrelacionado
COLLERP = [f"v.r+(v.r2-v.r)*{F}", f"v.g+(v.g2-v.g)*{F}", f"v.b+(v.b2-v.b)*{F}"]
ALPHA = f"v.a*math.min(1,{AGE}*v.fin)*(1-math.pow({F},v.fo))"

def effect(ident, tex, material, num, comps, maxc=160):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": ident, "basic_render_parameters": {"material": material, "texture": f"textures/particle/{tex}"}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": num if isinstance(num, (int, float)) else f"math.clamp({num}, 1, {maxc})"},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "math.max(0.05, v.life)"},
            **comps}}}

def bb(size, mode, uv, uvs=128, tw=1024, th=1024, direction=None):
    o = {"size": size, "facing_camera_mode": mode, "uv": {"texture_width": tw, "texture_height": th, "uv": uv, "uv_size": [uvs, uvs]}}
    if direction: o["direction"] = {"mode": "custom", "custom_direction": direction}
    return o

def burst_pos():
    ang, el = f"({R1}*360)", f"(({R2}*2-1)*90)"
    d = f"(v.rad0+v.dist*(0.35+0.65*{R3})*{EASE})"
    return [f"math.cos{ang}*math.cos{el}*{d}", f"(math.sin{el}*v.fy+v.up)*{d}-0.5*v.grav*{AGE}*{AGE}", f"math.sin{ang}*math.cos{el}*{d}"], ang, el

def emitters():
    out = {}
    pos, ang, el = burst_pos()
    rot = f"{R2}*360+v.spin*{AGE}*({R3}<0.5?1:-1)"
    size_b = f"math.max(0,v.size*{SZJ}*(1+v.grow*{F}))"
    tint = {"color": COLLERP + [ALPHA]}
    burst = {"minecraft:particle_motion_parametric": {"relative_position": pos, "rotation": rot},
             "minecraft:particle_appearance_billboard": bb([size_b, size_b], "lookat_xyz", [TU(MIXT), TV(MIXT)]),
             "minecraft:particle_appearance_tinting": tint}
    out["hq_burst"] = effect("etheria:hq_burst", "etheria_spellhq", "particles_add", "v.count", burst)
    out["hq_debris"] = effect("etheria:hq_debris", "etheria_spellhq", "particles_blend", "v.count", burst)
    # faíscas esticadas na direção do voo
    dirv = [f"math.cos{ang}*math.cos{el}", f"math.sin{el}*v.fy+v.up-v.grav*{AGE}*0.15", f"math.sin{ang}*math.cos{el}"]
    sparks = {"minecraft:particle_motion_parametric": {"relative_position": pos},
              "minecraft:particle_appearance_billboard": bb([f"v.size*(0.6+0.8*{R3})", f"math.max(0,v.size*v.str*(1-0.7*{F}))"], "lookat_direction", [TU(MIXT), TV(MIXT)], direction=dirv),
              "minecraft:particle_appearance_tinting": tint}
    out["hq_sparks"] = effect("etheria:hq_sparks", "etheria_spellhq", "particles_add", "v.count", sparks)
    # anéis/vórtices/colunas/convergência/arcos: ângulo + raio + altura, com entrada escalonada (stag)
    TB = f"(math.mod({R4}*13.7,1)*v.stag)"
    LA = f"math.max(0,{AGE}-{TB})"
    FF = f"math.min(1,{LA}/math.max(0.05,v.life-v.stag))"
    E2 = f"(v.lin*{FF}+(1-v.lin)*(1-math.pow(1-{FF},2)))"
    A = f"(v.a0+{R1}*v.span+v.sw*{LA})"
    RAD = f"((v.r0+(v.r1-v.r0)*{E2})*(1-v.rj+2*v.rj*{R2}))"
    H = f"(v.h0+(v.h1-v.h0)*{E2}*(1-v.hv+v.hv*{R3})+v.hj*{R3}+v.rise*{LA})"
    sw_pos = [f"(v.px*math.cos{A}+v.qx*math.sin{A})*{RAD}+v.dvx*{LA}", f"(v.py*math.cos{A}+v.qy*math.sin{A})*{RAD}+{H}+v.dvy*{LA}", f"(v.pz*math.cos{A}+v.qz*math.sin{A})*{RAD}+v.dvz*{LA}"]
    vis = f"({AGE}<{TB}?0:1)"
    sw_size = f"{vis}*math.max(0,v.size*{SZJ}*(1+v.grow*{FF}))"
    sw = {"minecraft:particle_motion_parametric": {"relative_position": sw_pos, "rotation": f"{R2}*360+v.spin*{AGE}"},
          "minecraft:particle_appearance_billboard": bb([sw_size, sw_size], "lookat_xyz", [TU(MIXT), TV(MIXT)]),
          "minecraft:particle_appearance_tinting": {"color": [f"v.r+(v.r2-v.r)*{FF}", f"v.g+(v.g2-v.g)*{FF}", f"v.b+(v.b2-v.b)*{FF}", f"{vis}*v.a*math.min(1,{LA}*v.fin)*(1-math.pow({FF},v.fo))"]}}
    out["hq_swirl"] = effect("etheria:hq_swirl", "etheria_spellhq", "particles_add", "v.count", sw)
    out["hq_smoke"] = effect("etheria:hq_smoke", "etheria_spellhq", "particles_blend", "v.count", sw)
    # linha A->B (rastro, feixe, sopro em cone, hélice opcional), varrendo de A até B em "sweep" segundos
    T_ = R1
    TBL = f"({T_}*v.sweep)"
    LAL = f"math.max(0,{AGE}-{TBL})"
    FL = f"math.min(1,{LAL}/math.max(0.05,v.life-v.sweep))"
    SC = f"(v.jit*(v.cone>0.5?{T_}:1)*(1+v.exp*{LAL}))"
    HA = f"({T_}*v.ht*360+v.hsw*{AGE})"
    ln_pos = [f"v.lx*{T_}+({R2}-0.5)*2*{SC}+v.dvx*{LAL}+(v.px*math.cos{HA}+v.qx*math.sin{HA})*v.hr",
              f"v.ly*{T_}+({R3}-0.5)*2*{SC}+v.dvy*{LAL}+(v.py*math.cos{HA}+v.qy*math.sin{HA})*v.hr",
              f"v.lz*{T_}+(math.mod({R4}*7.3,1)-0.5)*2*{SC}+v.dvz*{LAL}+(v.pz*math.cos{HA}+v.qz*math.sin{HA})*v.hr"]
    visl = f"({AGE}<{TBL}?0:1)"
    ln_size = f"{visl}*math.max(0,v.size*(0.6+0.8*math.mod({R1}*13.1+{R3}*5.7,1))*(1+v.grow*{FL})*(1-v.taper*{T_}+v.cone*{T_}*v.cgrow))"
    ln = {"minecraft:particle_motion_parametric": {"relative_position": ln_pos, "rotation": f"{R2}*360+v.spin*{AGE}"},
          "minecraft:particle_appearance_billboard": bb([ln_size, ln_size], "lookat_xyz", [TU(MIXT), TV(MIXT)]),
          "minecraft:particle_appearance_tinting": {"color": [f"v.r+(v.r2-v.r)*{FL}", f"v.g+(v.g2-v.g)*{FL}", f"v.b+(v.b2-v.b)*{FL}", f"{visl}*v.a*math.min(1,{LAL}*v.fin)*(1-math.pow({FL},v.fo))"]}}
    out["hq_line"] = effect("etheria:hq_line", "etheria_spellhq", "particles_add", "v.count", ln)
    out["hq_linesmoke"] = effect("etheria:hq_linesmoke", "etheria_spellhq", "particles_blend", "v.count", ln)
    # raio em zigue-zague (2 harmônicos em eixos perpendiculares), quadros esticados ao longo do segmento local
    M1, M2 = f"math.mod({R1}*v.k+v.ph,2)", f"math.mod({R1}*v.k*2.7+v.ph2,2)"
    TRI = lambda m: f"(math.max({m}-1,1-{m})*2-1)"
    SL = lambda m: f"({m}<1?-2:2)"
    bo_pos = [f"v.lx*{R1}+v.px*{TRI(M1)}*v.amp+v.qx*{TRI(M2)}*v.amp*0.4", f"v.ly*{R1}+v.py*{TRI(M1)}*v.amp+v.qy*{TRI(M2)}*v.amp*0.4", f"v.lz*{R1}+v.pz*{TRI(M1)}*v.amp+v.qz*{TRI(M2)}*v.amp*0.4"]
    bo_dir = [f"v.lx+v.px*{SL(M1)}*v.amp*v.k+v.qx*{SL(M2)}*v.amp*0.4*v.k*2.7", f"v.ly+v.py*{SL(M1)}*v.amp*v.k+v.qy*{SL(M2)}*v.amp*0.4*v.k*2.7", f"v.lz+v.pz*{SL(M1)}*v.amp*v.k+v.qz*{SL(M2)}*v.amp*0.4*v.k*2.7"]
    flick = f"(0.6+0.4*math.sin({AGE}*2600+{R2}*360))"
    bolt = {"minecraft:particle_motion_parametric": {"relative_position": bo_pos},
            "minecraft:particle_appearance_billboard": bb([f"v.w*(0.7+0.6*{R2})*(1-0.5*{F})", "v.seg"], "lookat_direction", [TU("v.t1"), TV("v.t1")], direction=bo_dir),
            "minecraft:particle_appearance_tinting": {"color": [f"v.r+(v.r2-v.r)*{R3}", f"v.g+(v.g2-v.g)*{R3}", f"v.b+(v.b2-v.b)*{R3}", f"v.a*{flick}*(1-math.pow({F},2))"]}}
    out["hq_bolt"] = effect("etheria:hq_bolt", "etheria_spellhq", "particles_add", "v.count", bolt)
    # projétil inteiro numa chamada: núcleo + casca girando + rastro deixado para trás (cada partícula do rastro "nasce" quando a cabeça passa)
    Sx = f"math.min({AGE},v.tt)"
    CORE = f"({R4}<v.pc)"; SHELL = f"({R4}<v.pc+v.ps)"
    TBF = f"({R1}*v.tt)"; LAF = f"math.max(0,{AGE}-{TBF})"
    AN = f"({R1}*360+v.spin*{AGE})"
    def comp(ax):
        vx, ux, wx = f"v.v{ax}", f"v.u{ax}", f"v.w{ax}"
        core = f"{vx}*{Sx}-{vx}*v.clk*{R3}+({R2}-0.5)*v.cj*{ux}+({R3}-0.5)*v.cj*{wx}"
        shell = f"{vx}*{Sx}+({ux}*math.cos{AN}+{wx}*math.sin{AN})*v.sr*(0.8+0.4*{R2})-{vx}*v.clk*{R3}*0.6"
        trail = f"{vx}*math.min({AGE},{TBF})+({ux}*({R2}-0.5)+{wx}*({R3}-0.5))*2*v.tj*(1+v.tex*{LAF})" + ("+v.tdy*" + LAF if ax == "y" else "")
        return f"({CORE}?({core}):({SHELL}?({shell}):({trail})))"
    on = f"({AGE}<v.tt?1:0)"
    trail_on = f"({AGE}<{TBF}?0:({LAF}<v.tl?1:0))"
    fsize = f"({CORE}?{on}*v.cs*(0.7+0.6*{R2})*(1+0.15*math.sin({AGE}*1440+{R1}*360)):({SHELL}?{on}*v.ss*(0.6+0.8*{R3}):{trail_on}*v.ts*(0.6+0.8*{R2})*math.max(0,1+v.tg*{LAF}/v.tl)))"
    hot = f"({R2}<0.35?0.65:0)"
    fcol = lambda c, c2, c3, one: f"({CORE}?v.{c}+({one}-v.{c})*{hot}:({SHELL}?v.{c3}:v.{c}+(v.{c2}-v.{c})*math.min(1,{LAF}/v.tl)))"
    falpha = f"({CORE}?{on}*v.a*math.min(1,{AGE}*30):({SHELL}?{on}*v.a*0.85:{trail_on}*v.a*(1-math.pow(math.min(1,{LAF}/v.tl),1.5))))"
    ftile = f"({CORE}?v.tc:({SHELL}?v.tsh:v.ttr))"
    flight = {"minecraft:particle_motion_parametric": {"relative_position": [comp("x"), comp("y"), comp("z")], "rotation": f"{R2}*360+v.spin*{AGE}*({R3}<0.5?1:-1)"},
              "minecraft:particle_appearance_billboard": bb([fsize, fsize], "lookat_xyz", [TU(ftile), TV(ftile)]),
              "minecraft:particle_appearance_tinting": {"color": [fcol("r", "r2", "r3", 1), fcol("g", "g2", "g3", 1), fcol("b", "b2", "b3", 1), falpha]}}
    out["hq_flight"] = effect("etheria:hq_flight", "etheria_spellhq", "particles_add", "v.count", flight, maxc=200)
    # rastro de fumaça/vapor/névoa do projétil (mistura normal): só a parte de rastro
    wake_pos = [f"v.v{a}*math.min({AGE},{TBF})+(v.u{a}*({R2}-0.5)+v.w{a}*({R3}-0.5))*2*v.tj*(1+v.tex*{LAF})" + (f"+v.tdy*{LAF}" if a == "y" else "") for a in "xyz"]
    wsize = f"{trail_on}*v.ts*(0.6+0.8*{R2})*math.max(0,1+v.tg*{LAF}/v.tl)"
    WF = f"math.min(1,{LAF}/v.tl)"
    wake = {"minecraft:particle_motion_parametric": {"relative_position": wake_pos, "rotation": f"{R2}*360+v.spin*{AGE}"},
            "minecraft:particle_appearance_billboard": bb([wsize, wsize], "lookat_xyz", [TU(MIXT), TV(MIXT)]),
            "minecraft:particle_appearance_tinting": {"color": [f"v.r+(v.r2-v.r)*{WF}", f"v.g+(v.g2-v.g)*{WF}", f"v.b+(v.b2-v.b)*{WF}", f"{trail_on}*v.a*(1-math.pow({WF},1.5))"]}}
    out["hq_wake"] = effect("etheria:hq_wake", "etheria_spellhq", "particles_blend", "v.count", wake, maxc=120)
    # placas deitadas no chão: onda de choque (aditiva) e marca temporária (mistura normal)
    fsz = f"math.max(0,v.s0+(v.s1-v.s0)*{EASE}*(1-v.rj+2*v.rj*{R1}))"
    flat_alpha = f"v.a*math.min(1,{AGE}*v.fin)*({F}<v.hold?1:1-math.pow(({F}-v.hold)/math.max(0.01,1-v.hold),v.fo))"
    flat = {"minecraft:particle_motion_parametric": {"relative_position": [0, f"{R2}*0.03", 0], "rotation": f"{R2}*360+v.spin*{AGE}"},
            "minecraft:particle_appearance_billboard": bb([fsz, fsz], "emitter_transform_xz", [TU("v.t1"), TV("v.t1")]),
            "minecraft:particle_appearance_tinting": {"color": COLLERP + [flat_alpha]}}
    out["hq_flat"] = effect("etheria:hq_flat", "etheria_spellhq", "particles_add", "v.count", flat, maxc=6)
    out["hq_mark"] = effect("etheria:hq_mark", "etheria_spellhq", "particles_blend", "v.count", flat, maxc=6)
    # círculo mágico: deitado (chão) ou de frente para a câmera (à frente da mão); cresce, gira, pulsa
    csz = f"v.size*(1-math.pow(1-math.min(1,{AGE}/math.max(0.05,v.gin)),3))*(1+v.pa*math.sin({AGE}*720))"
    calpha = f"v.a*math.min(1,{AGE}*6)*math.min(1,({LIFE}-{AGE})*3)"
    cuv = [f"math.mod(v.tile,4)*256", f"math.floor(v.tile/4)*256"]
    for name, mode in (("hq_circle", "emitter_transform_xz"), ("hq_circlef", "lookat_xyz")):
        comp_ = {"minecraft:particle_motion_parametric": {"relative_position": [0, 0, 0], "rotation": "v.rot*v.particle_age"},
                 "minecraft:particle_appearance_billboard": bb([csz, csz], mode, cuv, uvs=256, tw=1024, th=1024),
                 "minecraft:particle_appearance_tinting": {"color": ["v.r", "v.g", "v.b", calpha]}}
        out[name] = effect(f"etheria:{name}", "etheria_spellcircles", "particles_add", 1, comp_)
    # chuva (meteoros, lanças de luz, granizo, gotas): cai de H até o chão num disco de raio R, entrada escalonada, some ao tocar o chão
    TBR = f"({R3}*v.stag)"; LAR = f"math.max(0,{AGE}-{TBR})"
    YR = f"(v.hh-v.fall*{LAR})"
    RR_ = f"(math.pow({R2},0.5)*v.rr)"
    rain_pos = [f"math.cos({R1}*360)*{RR_}+v.sx*{YR}", f"{YR}", f"math.sin({R1}*360)*{RR_}+v.sz*{YR}"]
    rvis = f"({AGE}<{TBR}?0:({YR}<0?0:1))"
    rain = {"minecraft:particle_motion_parametric": {"relative_position": rain_pos},
            "minecraft:particle_appearance_billboard": bb([f"{rvis}*v.w", f"{rvis}*v.len"], "lookat_direction", [TU(MIXT), TV(MIXT)], direction=["-v.sx", "-1", "-v.sz"]),
            "minecraft:particle_appearance_tinting": {"color": [f"v.r+(v.r2-v.r)*{R4}", f"v.g+(v.g2-v.g)*{R4}", f"v.b+(v.b2-v.b)*{R4}", f"{rvis}*v.a*math.min(1,{LAR}*10)"]}}
    out["hq_rain"] = effect("etheria:hq_rain", "etheria_spellhq", "particles_add", "v.count", rain)
    return out

def main():
    os.makedirs(TEX, exist_ok=True)
    build_atlas(); build_circles()
    em = emitters()
    for k, v in em.items():
        with open(os.path.join(PART, f"{k}.json"), "w", encoding="utf-8") as f: json.dump(v, f, indent=1, ensure_ascii=False)
    # índice dos sprites para o script (data/spellhq.gen.js)
    js = os.path.join(ROOT, "LegacyOfEtheria_BP", "scripts", "data", "spellhq.gen.js")
    with open(js, "w", encoding="utf-8") as f:
        f.write("// GERADO por tools/spell_hq.py - não edite. Índices dos sprites de etheria_spellhq.png (8x8) e dos círculos de etheria_spellcircles.png (4x4).\n")
        f.write("export const HQT = " + json.dumps(IDX) + ";\n")
        f.write("export const HQC = " + json.dumps({n: i for i, n in enumerate(CIRC)}) + ";\n")
    print(f"ok: {len(TILES)} sprites, {len(CIRC)} círculos, {len(em)} emissores")

if __name__ == "__main__":
    main()
