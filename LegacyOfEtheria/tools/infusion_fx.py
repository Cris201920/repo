# tools/infusion_fx.py - PARTÍCULAS PRÓPRIAS DAS INFUSÕES DE ESPADA (v3: + riscos esticados por velocidade, anéis empilhados, explosões;
# usadas também pelos golpes de TODAS as espadas em systems/swordvfx.js).
# Gera (idempotente, sempre o mesmo resultado; nada de arquivos de mod - tudo desenhado aqui):
#   RP/textures/particle/etheria_infusion.png   atlas 1024x1024 = 16x16 células de 64 px. Animações (flipbook) ocupam 8 células seguidas
#                                               na mesma linha; o quadro é escolhido no próprio uv (idade da partícula) - sem componente flipbook.
#   RP/particles/inf_blade(+_glow).json         aura AO LONGO DA LÂMINA (variable.count partículas entre a mão e a ponta, espiral, subida)
#   RP/particles/inf_arc(+_glow).json           RASTRO: meia-lua no plano do golpe varrida no tempo (variable.sweep), com gradiente
#   RP/particles/inf_burst(+_glow).json         IMPACTO: explosão radial / pilar (hgt) / cúpula em grade (naz, nel) / implosão (spd < 0)
#   RP/particles/inf_ring(+_glow).json          marca/onda DEITADA no chão (emitter_transform_xz): onda de choque e resíduo
#   BP/scripts/data/inftiles.gen.js             células e número de quadros de cada textura (systems/infusionfx.js)
# "_glow" = material aditivo (brilho); o normal usa particles_blend (fogo negro, fumaça e raio preto precisam de preto).
# Molang: só variable.* (MolangVariableMap do script, fxlib.emitMany), v.particle_random_1..4, v.particle_age/lifetime e math.*.
# Uso: python3 tools/infusion_fx.py
import json, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP, BP = os.path.join(ROOT, "LegacyOfEtheria_RP"), os.path.join(ROOT, "LegacyOfEtheria_BP")
TEX = "textures/particle/etheria_infusion"
S = 192            # desenho em 192 px -> célula de 64 px
TS, COLS, NF = 64, 16, 8
G = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / S   # G[0] = y, G[1] = x em [0,1]

# ------------------------------------------------------------------ primitivas (float RGBA em [0,1])
def empty(): return np.zeros((S, S, 4), np.float32)
def layer(rgb, a):
    o = np.zeros((S, S, 4), np.float32); o[..., :3] = np.array(rgb, np.float32) / 255 if max(rgb) > 1 else rgb; o[..., 3] = np.clip(a, 0, 1); return o
def over(dst, src):
    a = src[..., 3:4]; out = dst.copy(); out[..., 3:4] = a + dst[..., 3:4] * (1 - a)
    out[..., :3] = np.where(out[..., 3:4] > 1e-5, (src[..., :3] * a + dst[..., :3] * dst[..., 3:4] * (1 - a)) / np.maximum(out[..., 3:4], 1e-5), 0)
    return out
def stack(*ls):
    o = empty()
    for l in ls: o = over(o, l)
    return o
def rad(cx=0.5, cy=0.5, sx=1.0, sy=1.0, rot=0.0):
    x, y = G[1] - cx, G[0] - cy
    if rot: c, s = math.cos(rot), math.sin(rot); x, y = x * c - y * s, x * s + y * c
    return np.hypot(x / (0.5 * sx), y / (0.5 * sy))
def soft(d, p=2.0): return np.clip(1 - d, 0, 1) ** p
def ringa(d, r, w): return np.exp(-((d - r) / w) ** 2)
def img(a):   # float RGBA -> PIL
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGBA")
def arr(im): return np.asarray(im.convert("RGBA")).astype(np.float32) / 255
def blurA(a, r): return arr(img(a).filter(ImageFilter.GaussianBlur(r)))
def polyA(pts, val=1.0):
    im = Image.new("L", (S, S), 0); ImageDraw.Draw(im).polygon([(x * S, y * S) for x, y in pts], fill=int(255 * val)); return np.asarray(im).astype(np.float32) / 255
def lineA(pts, w, closed=False):
    im = Image.new("L", (S, S), 0); q = [(x * S, y * S) for x, y in pts]
    if closed: q = q + [q[0]]
    ImageDraw.Draw(im).line(q, fill=255, width=max(1, int(w)), joint="curve"); return np.asarray(im).astype(np.float32) / 255
def gblur(m, r): return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
def noise(seed, scale=6):
    rng = np.random.RandomState(seed); n = rng.rand(scale, scale).astype(np.float32)
    return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)).astype(np.float32) / 255
def fbm(seed, oct=(5, 11, 23)):
    return sum(noise(seed + i, o) * (0.5 ** i) for i, o in enumerate(oct)) / sum(0.5 ** i for i in range(len(oct)))
def glowline(pts, core, edge, w, gw):
    return stack(layer(edge, gblur(lineA(pts, w * 3), gw) * 0.9), layer(edge, gblur(lineA(pts, w * 1.6), 2)), layer(core, lineA(pts, w)))
WH = (255, 255, 255)

# ------------------------------------------------------------------ chamas (anim)
def flame_frame(k, seed, core, edge, dark):
    # labareda larga: perfil de gota (largo embaixo, ponta em cima) deformado por ruído que SOBE quadro a quadro (laço de 8 quadros)
    u = 1 - G[0]; x = G[1] - 0.5
    def tall(sd, octs):   # ruído 2x mais alto, janela que desce (o fogo sobe) sem emenda
        acc = 0; tot = 0
        for i, o in enumerate(octs):
            r = np.random.RandomState(sd + i).rand(o * 2, o).astype(np.float32)
            im = np.asarray(Image.fromarray((r * 255).astype(np.uint8)).resize((S, S * 2), Image.BICUBIC)).astype(np.float32) / 255
            acc = acc + im * 0.5 ** i; tot += 0.5 ** i
        off = int((NF - 1 - k) * S / NF)
        return (acc / tot)[off:off + S]
    n = tall(seed, (3, 6, 12)); n2 = tall(seed + 7, (5, 10, 20))
    xs = x + (n - 0.5) * 0.5 * u + (n2 - 0.5) * 0.14 * u
    w = 0.34 * np.clip((u - 0.03) * 5, 0, 1) ** 0.5 * np.clip(1 - u, 0, 1) ** 1.1
    body = np.clip((w - np.abs(xs)) / np.maximum(w, 1e-3) * 2.2, 0, 1)
    body *= np.clip(1.5 - u * 1.2 + (n2 - 0.5) * 1.4, 0, 1) * np.clip(u * 8, 0, 1)
    corem = np.clip(body * 1.5 - 0.55 - u * 0.5, 0, 1)
    if dark:   # fogo NEGRO: corpo preto, borda roxa brilhante (halo)
        rim = np.clip(body * 2.2, 0, 1) - np.clip(body * 2.2 - 0.9, 0, 1) * 0.6
        return stack(layer(edge, gblur(body, 6) * 0.95), layer(edge, rim), layer(core, np.clip(body * 1.4 - 0.25, 0, 1)))
    return stack(layer(edge, gblur(body, 6) * 0.7), layer(edge, body), layer(core, corem))
def smoke_frame(k, seed):
    t = k / (NF - 1); n = fbm(seed + 17, (4, 9, 19))
    d = rad(sx=0.55 + 0.45 * t, sy=0.5 + 0.45 * t)
    a = soft(d, 1.2) * (0.35 + 0.9 * n) * (1 - t * 0.75)
    shade = 0.55 + 0.45 * np.clip(1 - G[0] * 1.2 + n * 0.4, 0, 1)
    o = empty(); o[..., 0] = o[..., 1] = o[..., 2] = shade; o[..., 3] = np.clip(a * 1.5, 0, 1); return o
def bolt_pts(rng, n=7, amp=0.18, x0=0.5):
    pts = [(x0 + rng.uniform(-0.05, 0.05), 0.02)]
    for i in range(1, n): pts.append((0.5 + rng.uniform(-amp, amp), 0.02 + 0.96 * i / n))
    pts.append((0.5 + rng.uniform(-0.06, 0.06), 0.98)); return pts
def bolt_frame(k, seed, core, edge, w=5):
    rng = random.Random(seed * 31 + k); fade = 1 - max(0, k - 5) / 3.5
    pts = bolt_pts(rng); o = glowline(pts, core, edge, w, 7)
    for _ in range(2):
        j = rng.randint(1, len(pts) - 3); s = rng.choice([-1, 1]); p0 = pts[j]
        b = [p0, (p0[0] + s * rng.uniform(0.12, 0.22), p0[1] + rng.uniform(0.06, 0.14)), (p0[0] + s * rng.uniform(0.24, 0.38), p0[1] + rng.uniform(0.16, 0.3))]
        o = over(o, glowline(b, core, edge, max(2, w * 0.55), 4))
    o[..., 3] *= fade; return o
def flash_frame(k):
    t = k / (NF - 1); d = rad()
    core = soft(d / (0.35 + 0.4 * t), 1.6) * (1 - t) ** 0.6
    rays = np.zeros((S, S), np.float32); ang = np.arctan2(G[0] - 0.5, G[1] - 0.5)
    rays = (np.abs(np.sin(ang * 4)) ** 18 + 0.6 * np.abs(np.sin(ang * 4 + 0.39)) ** 30) * soft(d / (0.6 + 0.4 * t), 1.0) * (1 - t)
    ring = ringa(d, 0.25 + 0.7 * t, 0.05 + 0.03 * t) * (1 - t) ** 1.2
    return layer(WH, np.clip(core + rays + ring * 0.8, 0, 1))
def shock_frame(k):
    t = k / (NF - 1); d = rad()
    a = ringa(d, 0.15 + 0.8 * t, 0.07 * (1 - t) + 0.025) * (1 - t ** 1.5) + ringa(d, 0.1 + 0.7 * t, 0.12) * 0.25 * (1 - t)
    return layer(WH, np.clip(a, 0, 1))
def hex_pts(cx, cy, r, rot=30): return [(cx + r * math.cos(math.radians(60 * i + rot)), cy + r * math.sin(math.radians(60 * i + rot))) for i in range(6)]
def hexpulse_frame(k):
    t = k / NF; hx = hex_pts(0.5, 0.5, 0.44)
    fill = polyA(hx) * (0.18 + 0.12 * math.sin(t * 6.283))
    sweep = polyA(hx) * np.exp(-((G[0] + G[1] - 0.2 - 1.6 * t) / 0.12) ** 2) * 0.7
    edge = lineA(hx, 7, True)
    return stack(layer((120, 230, 255), gblur(edge, 6) * 0.9), layer((170, 245, 255), fill + sweep), layer(WH, edge))
def splash_frame(k):
    t = k / (NF - 1); o = empty(); rng = random.Random(4)
    for i in range(11):
        a = math.pi * (0.1 + 0.8 * i / 10); r = 0.1 + 0.42 * t; h = math.sin(a)
        cx, cy = 0.5 + math.cos(a) * r * 1.0, 0.86 - h * r * (1.3 - 0.6 * t) + 0.3 * t * t
        m = soft(rad(cx, cy, 0.11 * (1 - 0.5 * t), 0.15 * (1 - 0.5 * t)), 1.2)
        o = over(o, layer(WH, m * (1 - t * 0.7)))
    base = soft(rad(0.5, 0.9, 0.5 + 0.5 * t, 0.16), 1.0) * (1 - t) * 0.8
    return over(o, layer((220, 240, 255), base))
def frost_frame(k):
    t = min(1, (k + 1) / 5); fade = 1 - max(0, k - 4) / 4; o = empty()
    for i in range(6):
        a = math.radians(60 * i + 90); L = 0.44 * t * (1 if i % 2 == 0 else 0.7)
        tipx, tipy = 0.5 + math.cos(a) * L, 0.5 + math.sin(a) * L; nx, ny = -math.sin(a) * 0.05, math.cos(a) * 0.05
        p = polyA([(0.5 + nx, 0.5 + ny), (tipx, tipy), (0.5 - nx, 0.5 - ny)])
        o = stack(o, layer((150, 210, 255), gblur(p, 4) * 0.8), layer((215, 240, 255), p), layer(WH, lineA([(0.5, 0.5), (tipx, tipy)], 2)))
    o = over(o, layer(WH, soft(rad(sx=0.25, sy=0.25), 1.5)))
    o[..., 3] *= fade; return o
def poison_frame(k):
    t = k / (NF - 1); n = fbm(77 + k, (4, 9, 17)); d = rad(sy=0.8)
    cloud = soft(d / (0.7 + 0.3 * t), 1.1) * (0.4 + 0.8 * n) * (1 - t * 0.6)
    o = layer((140, 230, 100), cloud * 0.8); rng = random.Random(5)
    for i in range(6):
        cx, cy, ph = rng.uniform(0.25, 0.75), rng.uniform(0.3, 0.7), rng.random()
        s = (t + ph) % 1; r = 0.05 + 0.1 * s; pop = 1 if s < 0.85 else 0
        o = over(o, layer((200, 255, 160), ringa(rad(cx, cy - s * 0.2), r * 2, 0.025) * pop))
    return o
def bloodsplash_frame(k):
    t = k / (NF - 1); rng = random.Random(9); o = layer((150, 5, 15), soft(rad(sx=0.3 + 0.25 * t, sy=0.3 + 0.25 * t), 0.6) * (1 - t * 0.5))
    for i in range(12):
        a = rng.uniform(0, 6.283); r = (0.12 + 0.3 * rng.random()) * (0.4 + 0.8 * t); s = 0.07 * (1 - 0.4 * t)
        o = over(o, layer((165, 8, 20), soft(rad(0.5 + math.cos(a) * r, 0.5 + math.sin(a) * r, s, s * 1.3), 0.5)))
    o = over(o, layer((255, 120, 120), soft(rad(0.45, 0.45, 0.12, 0.12), 2) * 0.5 * (1 - t)))
    o[..., 3] *= (1 - max(0, t - 0.6) * 1.5); return o
def rift_frame(k):
    op = [0.15, 0.45, 0.8, 1.0, 1.0, 0.75, 0.4, 0.1][k]
    y = G[0]; x = G[1] - 0.5 + 0.03 * np.sin(y * 20)
    w = 0.16 * op * np.clip(np.sin(np.pi * y), 0, 1) ** 0.8 + 1e-3
    d = np.abs(x) / w
    inner = np.clip(1 - d, 0, 1) ** 0.3
    edge = np.exp(-((d - 1) / 0.35) ** 2) * np.clip(np.sin(np.pi * y), 0, 1)
    halo = gblur(edge, 8)
    stars = (fbm(99 + k, (17, 31)) > 0.78) * inner
    return stack(layer((80, 130, 255), halo * 0.9), layer((5, 4, 25), inner), layer((150, 190, 255), stars * 0.9), layer((220, 235, 255), edge))
def swirl_frame(k, arms=3):
    t = k / NF; d = rad(); ang = np.arctan2(G[0] - 0.5, G[1] - 0.5)
    s = np.sin(ang * arms + d * 9 - t * 6.283)
    a = np.clip(s, 0, 1) ** 3 * soft(d, 0.8) * np.clip(d * 3, 0, 1)
    return layer(WH, np.clip(a * 1.3, 0, 1))
def ray_frame(k):
    t = k / NF; x = np.abs(G[1] - 0.5); y = G[0]
    beam = np.exp(-(x / (0.12 + 0.03 * math.sin(t * 6.283))) ** 2) * np.clip(np.sin(np.pi * y), 0, 1) ** 0.5
    core = np.exp(-(x / 0.035) ** 2) * np.clip(np.sin(np.pi * y), 0, 1) ** 0.3
    mote = (fbm(51 + k, (9, 21)) > 0.75) * np.exp(-(x / 0.2) ** 2) * 0.7
    return layer(WH, np.clip(beam * 0.7 + core + mote, 0, 1))
def portal_frame(k):
    o = swirl_frame(k, 4); d = rad(); o = over(o, layer((10, 10, 40), soft(d / 0.3, 1) * 0.8))
    rng = random.Random(k)
    for _ in range(9):
        a = rng.uniform(0, 6.283); r = rng.uniform(0.1, 0.45); o = over(o, layer(WH, soft(rad(0.5 + math.cos(a) * r, 0.5 + math.sin(a) * r, 0.04, 0.04), 1.5)))
    return o
def dust_frame(k):
    t = k / (NF - 1); n = fbm(61, (5, 11, 21)); d = rad(0.5, 0.6, 0.5 + 0.5 * t, 0.4 + 0.4 * t)
    a = soft(d, 1.0) * (0.3 + 0.9 * n) * (1 - t ** 1.3)
    o = empty(); o[..., :3] = 0.75 + 0.25 * n[..., None]; o[..., 3] = np.clip(a, 0, 1); return o
def nova_frame(k):
    # v3: anel de energia que se abre com riscos radiais esticados e núcleo que se apaga (anel de choque do golpe crítico/final)
    t = k / (NF - 1); d = rad(); ang = np.arctan2(G[0] - 0.5, G[1] - 0.5)
    ring = ringa(d, 0.2 + 0.72 * t, 0.035 + 0.05 * t) * (1 - t ** 1.6)
    halo = ringa(d, 0.18 + 0.66 * t, 0.12 + 0.06 * t) * 0.45 * (1 - t)
    rng = np.random.RandomState(11); ra = rng.uniform(0, 6.283, 22); rl = rng.uniform(0.5, 1.0, 22)
    rays = np.zeros((S, S), np.float32)
    for a0, l0 in zip(ra, rl):
        da = np.abs(np.angle(np.exp(1j * (ang - a0))))
        r0, r1 = 0.1 + 0.55 * t, (0.25 + 0.75 * t) * l0 + 0.1
        rays = np.maximum(rays, np.exp(-(da * d / 0.012) ** 2) * np.clip((d - r0) / 0.05, 0, 1) * np.clip((r1 - d) / 0.08, 0, 1))
    core = soft(d / (0.3 * (1 - t) + 0.02), 1.5) * (1 - t) ** 2
    return layer(WH, np.clip(ring + halo + rays * (1 - t) * 0.9 + core, 0, 1))
def boom_frame(k):
    # v3: explosão (bola de energia turbulenta que se abre em anel e some) - em tons de cinza, a cor vem do script
    t = k / (NF - 1); n = fbm(23 + k, (4, 9, 19)); d = rad() / (0.45 + 0.55 * t ** 0.7)
    body = np.clip((1 - d + (n - 0.5) * 0.5) * 3, 0, 1) * (1 - t ** 1.3)
    hollow = np.clip(1 - soft(d / (0.75 * t + 1e-3), 1.2) * 1.4 * t, 0, 1)
    rim = ringa(d, 0.85, 0.12) * (1 - t)
    a = np.clip(body * hollow + rim * 0.7, 0, 1)
    o = empty(); sh = np.clip(0.55 + 0.45 * (1 - d) + 0.3 * (n - 0.5), 0, 1); o[..., 0] = o[..., 1] = o[..., 2] = sh; o[..., 3] = a; return o
ANIMS = [
    ("bflame", lambda k: flame_frame(k, 3, (8, 0, 18), (150, 50, 255), True)), ("fire", lambda k: flame_frame(k, 5, (255, 255, 235), (215, 215, 215), False)),
    ("smoke", lambda k: smoke_frame(k, 2)), ("bolt", lambda k: bolt_frame(k, 1, (6, 0, 12), (175, 80, 255))),
    ("flash", flash_frame), ("shock", shock_frame), ("hexpulse", hexpulse_frame), ("splash", splash_frame),
    ("frost", frost_frame), ("poison", poison_frame), ("bsplash", bloodsplash_frame), ("rift", rift_frame),
    ("swirl", swirl_frame), ("ray", ray_frame), ("portal", portal_frame), ("dust", dust_frame),
    ("boltw", lambda k: bolt_frame(k, 2, (255, 255, 255), (190, 140, 255), 4)),
    ("nova", nova_frame), ("boom", boom_frame),
]

# ------------------------------------------------------------------ quadros estáticos
def shard(seed, fill, edge, w=0.17, h=0.86):
    rng = random.Random(seed)
    pts = [(0.5, 0.5 - h / 2), (0.5 + w, 0.5 - h * 0.08 + rng.uniform(-0.05, 0.05)), (0.5 + w * 0.4, 0.5 + h / 2), (0.5 - w * 0.5, 0.5 + h * 0.42), (0.5 - w, 0.5 + rng.uniform(-0.1, 0.05))]
    p = polyA(pts); face = polyA([pts[0], pts[1], pts[2], (0.5, 0.55)])
    return stack(layer(edge, gblur(p, 6) * 0.7), layer(fill, p), layer(tuple(min(255, c + 40) for c in fill), face * 0.6), layer(edge, lineA(pts, 4, True)), layer(WH, lineA([pts[0], (0.5 + w * 0.1, 0.55)], 2) * 0.8))
def rock(seed, spike=False):
    rng = random.Random(seed)
    if spike: pts = [(0.5 + rng.uniform(-0.04, 0.04), 0.03), (0.68, 0.7), (0.62, 0.97), (0.36, 0.97), (0.3, 0.68)]
    else: pts = [(0.5 + math.cos(2 * math.pi * i / 7 + rng.uniform(-0.25, 0.25)) * rng.uniform(0.28, 0.42), 0.5 + math.sin(2 * math.pi * i / 7) * rng.uniform(0.28, 0.42)) for i in range(7)]
    p = polyA(pts); n = fbm(seed, (8, 17))
    lit = np.clip(0.5 + (0.5 - G[1]) * 0.9 + (0.5 - G[0]) * 0.4, 0, 1) * (0.7 + 0.5 * n)
    o = empty(); o[..., :3] = (0.35 + 0.65 * lit)[..., None]; o[..., 3] = p
    return over(o, layer((50, 45, 40), lineA(pts, 3, True)))
def drop(col=WH, hi=True):
    y, x = G[0], G[1] - 0.5
    r = np.where(y > 0.55, 0.27 * np.sqrt(np.clip(1 - ((y - 0.62) / 0.34) ** 2, 0, 1)), 0.27 * np.clip((y - 0.06) / 0.5, 0, 1) ** 1.3)
    a = np.clip((r - np.abs(x)) * 40, 0, 1) * (y < 0.96)
    o = stack(layer(col, gblur(a, 3) * 0.5), layer(col, a))
    if hi: o = over(o, layer(WH, soft(rad(0.42, 0.68, 0.14, 0.18), 1.5) * 0.9))
    return o
def puff(seed, col=WH, s=1.0):
    n = fbm(seed, (4, 9, 19)); a = soft(rad(sx=s, sy=s * 0.9), 1.0) * (0.4 + 0.8 * n)
    o = empty(); o[..., :3] = (np.array(col) / 255 * (0.7 + 0.3 * n[..., None])); o[..., 3] = np.clip(a, 0, 1) * 0.85; return o
def feather():
    o = empty(); y = G[0]; x = G[1] - 0.5 - 0.06 * np.sin(y * 3)
    w = 0.2 * np.clip(np.sin(np.pi * np.clip((y - 0.06) / 0.9, 0, 1)), 0, 1) ** 0.7
    barbs = 0.6 + 0.4 * np.abs(np.sin((y * 40 + np.abs(x) * 30)))
    a = np.clip((w - np.abs(x)) * 30, 0, 1) * barbs
    return stack(layer((255, 240, 200), gblur(a, 4) * 0.6), layer(WH, a), layer(WH, np.exp(-(x / 0.012) ** 2) * (y > 0.04)))
def hexshield():
    d = rad(); o = layer((140, 230, 255), soft(d, 0.4) * 0.12)
    m = np.zeros((S, S), np.float32); r = 0.075
    for j in range(-8, 9):
        for i in range(-8, 9):
            cx = 0.5 + i * r * 1.732 + (j % 2) * r * 0.866; cy = 0.5 + j * r * 1.5
            if math.hypot(cx - 0.5, cy - 0.5) < 0.43: m = np.maximum(m, lineA(hex_pts(cx, cy, r * 0.95), 2, True))
    o = stack(o, layer((200, 245, 255), m * 0.7 * soft(d, 0.2)), layer((120, 220, 255), ringa(d, 0.94, 0.06)), layer(WH, ringa(d, 0.95, 0.02)))
    return o
def groundmark(kind):
    d = rad(); n = fbm({"scorch": 3, "frostm": 4, "hexring": 5, "pool": 6, "crack": 7}[kind], (5, 11, 23)); ang = np.arctan2(G[0] - 0.5, G[1] - 0.5)
    if kind == "scorch":
        cr = (np.abs(np.sin(ang * 7 + n * 4)) ** 30) * soft(d, 0.5)
        return stack(layer((20, 10, 25), soft(d, 0.7) * (0.5 + 0.5 * n)), layer((180, 80, 255), cr * 0.9))
    if kind == "frostm":
        sp = (np.abs(np.sin(ang * 6)) ** 40) * soft(d, 0.4)
        return stack(layer((190, 230, 255), soft(d, 1.0) * (0.3 + 0.5 * n)), layer(WH, sp + ringa(d, 0.8, 0.04) * 0.6))
    if kind == "hexring":
        m = lineA(hex_pts(0.5, 0.5, 0.45, 0), 5, True) + lineA(hex_pts(0.5, 0.5, 0.3, 30), 3, True) + ringa(d, 0.98, 0.02)
        return stack(layer((80, 220, 255), gblur(np.clip(m, 0, 1), 5)), layer(WH, np.clip(m, 0, 1)))
    if kind == "pool":
        return layer(WH, np.clip((0.75 - d + 0.25 * (n - 0.5)) * 12, 0, 1) * 0.9)
    if kind == "crack":
        cr = np.zeros((S, S), np.float32); rng = random.Random(8)
        for b in range(7):
            a0 = rng.uniform(0, 6.283); pts = [(0.5, 0.5)]
            for s in range(5): a0 += rng.uniform(-0.5, 0.5); pts.append((pts[-1][0] + math.cos(a0) * 0.09, pts[-1][1] + math.sin(a0) * 0.09))
            cr = np.maximum(cr, lineA(pts, 4))
        return stack(layer((60, 45, 35), soft(d, 1.0) * 0.6), layer((25, 18, 12), cr))
STATIC = [
    ("glow", lambda: layer(WH, soft(rad(), 2.2))), ("halo", lambda: layer(WH, ringa(rad(), 0.7, 0.15))),
    ("spark", lambda: layer(WH, np.clip(soft(rad(sx=0.16, sy=1.0), 2) + soft(rad(sx=0.06, sy=0.9), 1), 0, 1))),
    ("star4", lambda: layer(WH, np.clip(soft(rad(sx=0.4, sy=0.4), 2.5) + soft(rad(sx=0.08, sy=1), 1.5) + soft(rad(sx=1, sy=0.08), 1.5), 0, 1))),
    ("star8", lambda: layer(WH, np.clip(soft(rad(sx=0.5, sy=0.5), 2) + sum(soft(rad(sx=0.07, sy=1 if i % 2 == 0 else 0.6, rot=i * math.pi / 4), 1.4) for i in range(4)), 0, 1))),
    ("ember", lambda: layer(WH, np.clip(soft(rad(sx=0.4, sy=0.9), 2.4) + soft(rad(sx=0.2, sy=0.4), 1), 0, 1))),
    ("bember", lambda: stack(layer((170, 60, 255), soft(rad(sx=0.8, sy=1), 1.3)), layer((10, 0, 20), soft(rad(sx=0.35, sy=0.45), 0.6)))),
    ("hex_cell", lambda: hexpulse_frame(1)), ("hex_shield", hexshield),
    ("ice_a", lambda: shard(31, (190, 230, 255), (240, 250, 255))), ("ice_b", lambda: shard(32, (165, 215, 255), (235, 248, 255), 0.22, 0.7)),
    ("flake", lambda: (lambda m: stack(layer((200, 235, 255), gblur(m, 4)), layer(WH, m)))(np.clip(sum(lineA([(0.5, 0.5), (0.5 + math.cos(math.radians(60 * i)) * 0.42, 0.5 + math.sin(math.radians(60 * i)) * 0.42)], 6) for i in range(6))
        + sum(lineA([(0.5 + math.cos(math.radians(60 * i)) * 0.42 * f, 0.5 + math.sin(math.radians(60 * i)) * 0.42 * f), (0.5 + math.cos(math.radians(60 * i + s * 40)) * 0.42 * (f + 0.18), 0.5 + math.sin(math.radians(60 * i + s * 40)) * 0.42 * (f + 0.18))], 4) for i in range(6) for f in (0.45, 0.7) for s in (-1, 1)), 0, 1))),
    ("mist", lambda: puff(13, WH, 1.0)), ("drop", drop), ("bubble", lambda: stack(layer(WH, ringa(rad(), 0.82, 0.07)), layer(WH, soft(rad(), 0.5) * 0.15), layer(WH, soft(rad(0.38, 0.36, 0.25, 0.2), 1.5)))),
    ("crest", lambda: (lambda m: stack(layer((200, 235, 255), gblur(m, 6) * 0.8), layer(WH, m)))(polyA([(0.05 + 0.9 * i / 30, 0.72 - 0.4 * math.sin(math.pi * i / 30) ** 1.5) for i in range(31)] + [(0.95, 0.66)] + [(0.05 + 0.9 * i / 30, 0.8 - 0.2 * math.sin(math.pi * i / 30)) for i in range(30, -1, -1)]))),
    ("rock_a", lambda: rock(41)), ("rock_b", lambda: rock(42)), ("spike", lambda: rock(43, True)), ("dustp", lambda: puff(14, (230, 215, 190), 0.9)),
    ("leaf", lambda: stack(layer((215, 255, 225), np.clip((0.2 * np.sin(np.pi * np.clip((G[0] - 0.08) / 0.84, 0, 1)) - np.abs(G[1] - 0.5)) * 30, 0, 1)), layer(WH, lineA([(0.5, 0.1), (0.5, 0.92)], 3)))),
    ("feather", feather),
    ("vshard_a", lambda: shard(51, (45, 10, 80), (215, 110, 255))), ("vshard_b", lambda: shard(52, (30, 5, 60), (240, 140, 255), 0.22, 0.7)),
    ("vwisp", lambda: stack(puff(15, (70, 20, 110), 0.9), layer((200, 110, 255), swirl_frame(2, 2)[..., 3] * 0.6))),
    ("twinkle", lambda: layer(WH, np.clip(soft(rad(sx=0.25, sy=0.25), 2) + soft(rad(sx=0.05, sy=0.9), 1.6) + soft(rad(sx=0.9, sy=0.05), 1.6), 0, 1))),
    ("pbubble", lambda: stack(layer((120, 255, 90), soft(rad(), 0.4) * 0.35), layer((200, 255, 170), ringa(rad(), 0.8, 0.08)), layer(WH, soft(rad(0.38, 0.36, 0.25, 0.2), 1.5)))),
    ("pdrip", lambda: drop(hi=False)), ("bdrop", lambda: stack(drop((150, 5, 18)), layer((255, 140, 140), soft(rad(0.43, 0.7, 0.12, 0.15), 1.5) * 0.8))),
    ("slash", lambda: layer(WH, np.clip(soft(rad(sx=0.7, sy=1.08), 1.1) * 0.65 + soft(rad(sx=0.22, sy=1.04), 1.2), 0, 1))),
    ("orb", lambda: stack(layer(WH, soft(rad(), 1.4)), layer(WH, ringa(rad(), 0.7, 0.05)))),
    ("wstreak", lambda: (lambda m: stack(layer(WH, gblur(m, 6) * 0.8), layer(WH, m)))(lineA([(0.5 + 0.22 * math.sin(math.pi * t) - 0.11, 0.06 + 0.88 * t) for t in [i / 30 for i in range(31)]], 5))),
    ("scorch", lambda: groundmark("scorch")), ("frostm", lambda: groundmark("frostm")), ("hexring", lambda: groundmark("hexring")),
    ("pool", lambda: groundmark("pool")), ("crack", lambda: groundmark("crack")),
    # v3: risco de luz longo (afinando nas duas pontas), anel de energia, orbe brilhante, reflexo anamórfico, lasca e brilho metálico
    ("streak", lambda: layer(WH, np.clip(np.exp(-((G[1] - 0.5) / 0.035) ** 2) * np.clip(np.sin(np.pi * G[0]), 0, 1) ** 1.5 + np.exp(-((G[1] - 0.5) / 0.12) ** 2) * np.clip(np.sin(np.pi * G[0]), 0, 1) ** 3 * 0.45, 0, 1))),
    ("ring_e", lambda: (lambda d: layer(WH, np.clip(ringa(d, 0.8, 0.045) + ringa(d, 0.76, 0.16) * 0.4 + ringa(d, 0.84, 0.02) * 0.5, 0, 1)))(rad())),
    ("orb_g", lambda: (lambda d: layer(WH, np.clip(soft(d / 0.42, 2.2) + soft(d, 1.6) * 0.55 + ringa(d, 0.5, 0.05) * 0.35, 0, 1)))(rad())),
    ("flare", lambda: layer(WH, np.clip(soft(rad(sx=1.0, sy=0.07), 1.2) + soft(rad(sx=0.3, sy=0.3), 2.5) + soft(rad(sx=0.05, sy=0.6), 1.5) * 0.7, 0, 1))),
    ("chip", lambda: (lambda p: stack(layer((60, 50, 40), gblur(p, 2) * 0.6), layer(WH, p)))(polyA([(0.3, 0.2), (0.72, 0.3), (0.8, 0.62), (0.5, 0.85), (0.22, 0.6)]))),
    ("glint", lambda: layer(WH, np.clip(soft(rad(sx=0.18, sy=0.18), 2) + soft(rad(sx=0.04, sy=1.0), 1.8) + soft(rad(sx=1.0, sy=0.04), 1.8) + 0.5 * soft(rad(sx=0.03, sy=0.6, rot=math.pi / 4), 1.8) + 0.5 * soft(rad(sx=0.6, sy=0.03, rot=math.pi / 4), 1.8), 0, 1))),
    ("rune", lambda: (lambda m: stack(layer(WH, gblur(m, 5)), layer(WH, m)))(np.clip(ringa(rad(), 0.85, 0.025) + ringa(rad(), 0.55, 0.02) + sum(lineA(hex_pts(0.5, 0.5, 0.36, r), 3, True) for r in (0, 30)), 0, 1))),
]

# ------------------------------------------------------------------ atlas
def build_atlas():
    atlas = Image.new("RGBA", (TS * COLS, TS * COLS), (0, 0, 0, 0)); TL = {}; cell = 0
    for name, f in ANIMS:
        if cell % COLS + NF > COLS: cell += COLS - cell % COLS
        TL[name] = [cell, NF]
        for k in range(NF):
            im = img(f(k)).resize((TS, TS), Image.LANCZOS); atlas.paste(im, (((cell + k) % COLS) * TS, ((cell + k) // COLS) * TS))
        cell += NF
    for name, f in STATIC:
        TL[name] = [cell, 1]; im = img(f()).resize((TS, TS), Image.LANCZOS); atlas.paste(im, ((cell % COLS) * TS, (cell // COLS) * TS)); cell += 1
    assert cell <= COLS * COLS, cell
    p = os.path.join(RP, TEX + ".png"); atlas.save(p, optimize=True); return p, TL, cell

# ------------------------------------------------------------------ partículas (Molang)
R1, R2, R3, R4 = "v.particle_random_1", "v.particle_random_2", "v.particle_random_3", "v.particle_random_4"
ISB = f"({R4}<v.mix)"
def sel(a, b): return f"({ISB}?({b}):({a}))"
def uv_exprs(age, ft):
    nf = sel("v.nfa", "v.nfb")
    # quadro: animação esticada na vida (fps = 0) ou em laço (fps > 0, com fase aleatória); variante estática: + floor(R3*nv)
    fr = f"((({nf})<1.5)?0:((v.fps>0)?math.mod(math.floor({age}*v.fps+{R3}*8),({nf})):math.floor(math.min(0.999,{ft})*({nf}))))"
    tile = sel(f"v.ta+math.floor({R3}*v.nva*0.999)", f"v.tb+math.floor({R3}*v.nvb*0.999)")
    return [f"(math.mod({tile},{COLS})+{fr})*{TS}", f"math.floor(({tile})/{COLS})*{TS}"]
def tint(age, ft, rings=False):
    k = f"math.clamp(v.grad*{R2}+v.cl*{ft},0,1)"
    cA = [f"(v.r1+(v.r3-v.r1)*{k})", f"(v.g1+(v.g3-v.g1)*{k})", f"(v.b1+(v.b3-v.b1)*{k})"]
    fl = f"(v.flk>0?(0.45+0.55*math.sin({age}*v.flk*360+{R2}*360)):1)"
    alpha = f"{sel('v.a', 'v.ab')}*math.min(1,{age}*v.fin)*(1-math.pow({ft},v.fo))*{fl}"
    return [sel(cA[0], "v.r2"), sel(cA[1], "v.g2"), sel(cA[2], "v.b2"), alpha]
def appearance(age, ft, mdir, spd="0"):
    # v3: v.str alonga o quadro na direção do movimento proporcional à velocidade atual (riscos/faíscas esticadas); 0 = sem alongamento
    base = sel("v.sza", "v.szb") + f"*(1-v.szj+2*v.szj*{R3})*(1+v.grow*{ft})"
    stretch = f"(1+v.str*({spd}))"
    up = [f"v.wb*({R1}-0.5)", "1", f"v.wb*({R2}-0.5)"]
    rnd = [f"math.cos({R1}*360+v.spin*{age})", f"math.sin({R1}*360+v.spin*{age})", f"math.sin({R2}*360)*0.6"]
    dm = sel("v.dma", "v.dmb")
    dirs = [f"(({dm})<0.5?({up[i]}):((({dm})<1.5)?({mdir[i]}):({rnd[i]})))" for i in range(3)]
    return {
        "minecraft:particle_appearance_billboard": {
            "size": [base, f"{base}*{sel('v.aspa', 'v.aspb')}*{stretch}"], "facing_camera_mode": "lookat_direction",
            "direction": {"mode": "custom", "custom_direction": dirs},
            "uv": {"texture_width": TS * COLS, "texture_height": TS * COLS, "uv": uv_exprs(age, ft), "uv_size": [TS, TS]}},
        "minecraft:particle_appearance_tinting": {"color": tint(age, ft)},
    }
def effect(ident, add, life_expr, pos, age, ft, mdir, app=None, rot=None, spd="0"):
    mp = {"relative_position": pos}
    if rot: mp["rotation"] = rot
    comps = {
        "minecraft:emitter_rate_instant": {"num_particles": "math.clamp(variable.count, 1, 80)"},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
        "minecraft:particle_lifetime_expression": {"max_lifetime": life_expr},
        "minecraft:particle_motion_parametric": mp,
    }
    comps.update(app or appearance(age, ft, mdir, spd))
    return {"format_version": "1.10.0", "particle_effect": {"description": {"identifier": ident, "basic_render_parameters": {
        "material": "particles_add" if add else "particles_blend", "texture": TEX}}, "components": comps}}

AGE, LT = "v.particle_age", "v.particle_lifetime"
FT = f"({AGE}/{LT})"
def blade(ident, add):
    # mão -> ponta: T = tlo..thi; espiral em volta (swl °/s, raio rad + swr*idade); sobe (rise), cai (gy), deriva (vx,vz)
    T = f"(v.tlo+(v.thi-v.tlo)*{R1})"; ang = f"({R2}*360+v.swl*{AGE})"; rr = f"(v.rad*(0.25+0.75*{R3})+v.swr*{AGE})"
    pos = [f"v.bx*{T}+math.cos({ang})*{rr}+v.vx*{AGE}", f"v.by*{T}+({R3}-0.5)*v.rad*0.8+v.rise*{AGE}-0.5*v.gy*{AGE}*{AGE}", f"v.bz*{T}+math.sin({ang})*{rr}+v.vz*{AGE}"]
    return effect(ident, add, "v.life*(0.7+0.3*" + R2 + ")", pos, AGE, FT, ["v.bx", "v.by+0.001", "v.bz"], spd=f"math.abs(v.rise-v.gy*{AGE})")
def arc(ident, add):
    # meia-lua no plano (F, S): ângulo a0->a1 em sweep s (cada partícula aparece quando a varredura passa por ela), raio r ± w, afasta-se (drift)
    # v3: v.tsw (graus/s, com o sinal do corte) faz a partícula CONTINUAR correndo pelo arco depois de nascer (riscos que seguem o corte);
    #     v.nst > 1 empilha a mesma volta em nst anéis deslocados ao longo de (kx,ky,kz) (anéis de energia em volta da lâmina)
    ae = f"math.max(0,{AGE}-{R1}*v.sweep)"; A = f"(v.a0+(v.a1-v.a0)*{R1}+v.tsw*{ae})"; Rr = f"(v.r+v.w*({R2}-0.5)+v.drift*{ae})"
    stk = f"((v.nst>1)?(math.mod(math.floor({R1}*997),v.nst)/(v.nst-1)):0)"
    pos = [f"(v.fx*math.cos({A})+v.sx*math.sin({A}))*{Rr}+v.kx*{stk}", f"(v.fy*math.cos({A})+v.sy*math.sin({A}))*{Rr}+v.rise*{ae}-0.5*v.gy*{ae}*{ae}+v.ky*{stk}", f"(v.fz*math.cos({A})+v.sz*math.sin({A}))*{Rr}+v.kz*{stk}"]
    tang = [f"(v.sx*math.cos({A})-v.fx*math.sin({A}))", f"(v.sy*math.cos({A})-v.fy*math.sin({A})+0.001)", f"(v.sz*math.cos({A})-v.fz*math.sin({A}))"]
    ft = f"math.min(1,{ae}/v.life)"
    e = effect(ident, add, "v.life+v.sweep", pos, ae, ft, tang, spd=f"(math.abs(v.tsw)*v.r/57.3+math.abs(v.drift))")
    c = e["particle_effect"]["components"]["minecraft:particle_appearance_tinting"]["color"]
    c[3] = f"({AGE}<{R1}*v.sweep?0:({c[3]}))"
    return e
def burst(ident, add):
    # direção: azimute/elevação aleatórios ou em GRADE (naz x nel: cúpula montada); achatamento ey; viés (kx,ky,kz);
    # distância (rad + spd*t)*(1-rj..1) com desaceleração (drag); pilar: + hgt*R3 de altura; oy desloca o centro na vertical
    row = f"math.floor({R2}*v.nel)"
    az = f"((v.naz>0)?((math.floor({R1}*v.naz)+0.5*math.mod({row},2))*360/v.naz):({R1}*360))"
    el = f"((v.nel>0)?(v.elo+(v.ehi-v.elo)*{row}/math.max(1,v.nel-1)):(v.elo+(v.ehi-v.elo)*{R2}))"
    D = [f"(math.cos({az})*math.cos({el})+v.kx)", f"(math.sin({el})*v.ey+v.ky)", f"(math.sin({az})*math.cos({el})+v.kz)"]
    j = f"(1-v.rj+v.rj*{R3})"
    d = f"(v.rad*{j}+v.spd*{j}*{AGE}*(1-0.5*v.drag*{AGE}/{LT}))"
    pos = [f"{D[0]}*{d}", f"{D[1]}*{d}+v.oy+v.hgt*{R3}+v.rise*{AGE}-0.5*v.gy*{AGE}*{AGE}", f"{D[2]}*{d}"]
    return effect(ident, add, "v.life*(0.75+0.25*" + R2 + ")", pos, AGE, FT, [D[0], f"({D[1]}-v.gy*{AGE}*0.15)", D[2]], spd=f"(math.abs(v.spd*{j}*(1-v.drag*{AGE}/{LT}))+math.abs(v.gy*{AGE}))")
def ring(ident, add):
    # deitado no chão: espalhado num disco de raio rad, gira (spin), cresce (grow); animação pela vida
    pos = [f"math.cos({R1}*360)*v.rad*{R2}", "v.oy", f"math.sin({R1}*360)*v.rad*{R2}"]
    size = f"v.sza*(1-v.szj+2*v.szj*{R3})*(1+v.grow*{FT})"
    app = {"minecraft:particle_appearance_billboard": {"size": [size, size], "facing_camera_mode": "emitter_transform_xz",
           "uv": {"texture_width": TS * COLS, "texture_height": TS * COLS, "uv": uv_exprs(AGE, FT), "uv_size": [TS, TS]}},
           "minecraft:particle_appearance_tinting": {"color": tint(AGE, FT)}}
    return effect(ident, add, "v.life*(0.8+0.2*" + R2 + ")", pos, AGE, FT, None, app, rot=f"{R1}*360+v.spin*{AGE}")

PARTS = {"inf_blade": blade, "inf_arc": arc, "inf_burst": burst, "inf_ring": ring}
def write_particles():
    out = []
    for name, f in PARTS.items():
        for add in (False, True):
            fn = name + ("_glow" if add else ""); p = os.path.join(RP, "particles", fn + ".json")
            json.dump(f("etheria:" + fn, add), open(p, "w"), indent=1); out.append(p)
    return out
def write_js(TL):
    p = os.path.join(BP, "scripts", "data", "inftiles.gen.js")
    open(p, "w").write("// GERADO por tools/infusion_fx.py - não edite. Atlas RP/textures/particle/etheria_infusion.png (16x16 células de 64 px).\n"
                       "// nome: [célula inicial, quadros] (animações: 8 quadros seguidos na mesma linha)\n"
                       "export const IT = " + json.dumps(TL, separators=(",", ":")) + ";\n")
    return p

if __name__ == "__main__":
    p, TL, n = build_atlas(); print(p, n, "células"); [print(x) for x in write_particles()]; print(write_js(TL))
