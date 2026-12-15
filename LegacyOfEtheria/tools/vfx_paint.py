# 8.29 - PINTOR DE VFX "de cinema" por código (numpy/PIL), compartilhado por tensura_magic_fx.py, spell_hq.py e spell_cine.py.
# Pedido: magias com cara de VFX de edição de vídeo (brilho suave, fogo/fumaça fluidos, raios ramificados, ondas de choque), FIÉIS ao anime:
# só melhora a QUALIDADE das formas que as magias já usam (fogo, chama negra, fumaça, clarão, anel de choque, raio, rocha de meteoro, lâmina
# de vento, cristal de gelo, fenda); não inventa elementos novos (sem lens flare / estrelas decorativas).
# Regras da textura:
#   - tons de CINZA (o jogo pinta com a cor da magia no tinting): luminância = "calor" (núcleo 1.0, borda ~0.35) -> a soma aditiva das
#     partículas satura o núcleo em branco e deixa a borda na cor da magia (o jogo NÃO tem bloom: o halo está pintado no alfa);
#   - alfa vai a ZERO antes da borda do quadro (janela suave) -> nunca aparece sprite quadrado;
#   - ruído de gradiente 3D com fBm + domain warping; flipbooks em LAÇO (fogo/chama negra: cruzamento no tempo) ou por VIDA (fumaça,
#     explosão, anel de choque: nasce denso, dissolve).
# Tudo determinístico (sementes fixas): rodar de novo gera os mesmos PNG.
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N = 256                                   # resolução de pintura (o atlas reduz para 128 px com LANCZOS = antialias)
_y, _x = np.mgrid[0:N, 0:N].astype(np.float32)
X = (_x - (N - 1) / 2) / (N / 2)
Y = (_y - (N - 1) / 2) / (N / 2)          # +Y = para BAIXO na imagem
R = np.sqrt(X * X + Y * Y)
ANG = np.arctan2(Y, X)

def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def gau(x, s): return np.exp(-(x / s) ** 2)
WIN_R = ss(1.0, 0.86, R)                                    # janela radial (tudo some antes da borda)
WIN_SQ = ss(1.0, 0.9, np.maximum(np.abs(X), np.abs(Y)))     # janela quadrada (formas alongadas)

# ------------------------------------------------------------ ruído de gradiente 3D (tipo Perlin) vetorizado
_G = np.array([[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
               [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]], np.float32)
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h ^ (h >> 16)) % 12
def gnoise(x, y, z, seed=0):
    ix, iy, iz = np.floor(x), np.floor(y), np.floor(z)
    fx, fy, fz = x - ix, y - iy, z - iz
    q = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    ux, uy, uz = q(fx), q(fy), q(fz)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                g = _G[_hash(ix + dx, iy + dy, iz + dz, seed)]
                d = g[..., 0] * (fx - dx) + g[..., 1] * (fy - dy) + g[..., 2] * (fz - dz)
                w = (ux if dx else 1 - ux) * (uy if dy else 1 - uy) * (uz if dz else 1 - uz)
                out = out + w * d
    return out                                               # ~[-1, 1]
def fbm(x, y, z=0.0, seed=0, octaves=5, lac=2.03, gain=0.5):
    z = np.broadcast_to(np.asarray(z, np.float32), np.shape(x)) if np.ndim(z) == 0 else z
    s, a, f, norm = 0, 1.0, 1.0, 0
    for o in range(octaves):
        s = s + a * gnoise(x * f, y * f, z * f + o * 3.7, seed + o * 101); norm += a; a *= gain; f *= lac
    return s / norm * 1.6                                    # ~[-1, 1]
def loop(fn, t, P=1.0):
    """amostra fn(t) em laço sem emenda (cruzamento no tempo): quadro em t e em t-P misturados"""
    w = t / P
    return fn(t) * (1 - w) + fn(t - P) * w

def rgba(alpha, lum=1.0):
    a = np.clip(alpha, 0, 1)
    l = np.nan_to_num(np.clip(np.broadcast_to(np.asarray(lum, np.float32), a.shape), 0, 1))
    a = np.nan_to_num(a)
    return Image.fromarray(np.dstack([l * 255, l * 255, l * 255, a * 255]).round().astype(np.uint8), "RGBA")
def rgba_c(alpha, rgb):
    a = np.clip(alpha, 0, 1)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 1) * 255, a[..., None] * 255]).round().astype(np.uint8), "RGBA")

# ------------------------------------------------------------ FOGO volumétrico (laço de K quadros): língua que lambe para cima
def _flame_field(t, seed, tall=1.0, wide=1.0):
    h = np.clip((0.92 - Y) / 1.84, 0, 1)                       # 0 base .. 1 topo
    sp = 1.6
    def F(tt):
        wx = fbm(X * 1.3, Y * 1.3 + tt * sp * 0.6, tt * 0.7, seed, 3)
        wy = fbm(X * 1.3 + 5.2, Y * 1.3 + tt * sp * 0.6, tt * 0.7, seed + 7, 3)
        return fbm(X * 2.6 + wx * 0.9, Y * 2.0 + tt * sp + wy * 0.6, tt * 0.9, seed + 13, 5)
    n = loop(F, t)
    sway = 0.13 * loop(lambda tt: fbm(np.zeros(1) + 0.3, (Y * 0.8 + tt * 1.2), tt, seed + 29, 2), t) * h
    lick = 0.16 * loop(lambda tt: fbm(X * 0.8 + 2.0, Y * 1.6 + tt * sp * 0.8, tt, seed + 41, 3), t) * h   # línguas laterais
    w = (0.80 * wide) * (1 - h) ** 0.7 * ss(0.0, 0.2, h) ** 0.4 + 0.02    # gota: barriga embaixo, ponta fina em cima
    d = np.abs(X - sway - lick) / np.maximum(w, 1e-3)
    shape = (1 - d) * ss(1.0, 0.8, h ** (1 / tall)) * ss(0.0, 0.08, h)
    T = shape * 1.3 - (0.5 - 0.5 * n) * (0.14 + 0.62 * h) - 0.02
    return T, h, n
def fire_frame(k, K=8, seed=31, tall=1.0, wide=1.0):
    T, h, n = _flame_field(k / K, seed, tall, wide)
    body = ss(0.0, 0.22, T) * (0.72 + 0.28 * (0.5 + 0.5 * n))
    halo = 0.22 * np.exp(-np.clip(-T, 0, None) * 7) * ss(1.0, 0.25, h) * (T < 0.2) * ss(0.0, 0.08, (0.92 - Y) / 1.84)   # brilho pintado em volta (o jogo não faz bloom)
    lum = (0.3 + 0.7 * ss(0.15, 0.95, T)) * (0.62 + 0.38 * (0.5 + 0.5 * n))       # núcleo branco-quente -> borda na cor da magia; fios internos
    return rgba((body + halo * (1 - body)) * WIN_SQ, np.where(body > 0.02, lum, 0.5))
def black_flame_frame(k, K=8, seed=11):
    """chama NEGRA (Benimaru/Rimuru): miolo preto, borda clara que o jogo tinge de roxo; fios internos tremulando"""
    T, h, _ = _flame_field(k / K, seed, 1.1, 1.05)
    body = ss(0.0, 0.16, T)
    rim = np.exp(-((T - 0.06) / 0.12) ** 2)
    vein = np.clip(loop(lambda tt: fbm(X * 6, Y * 3 + tt * 3, tt, seed + 3, 3), k / K), 0, 1) ** 3 * ss(0.1, 0.35, T) * 0.6
    halo = 0.3 * np.exp(-np.clip(-T, 0, None) * 6) * ss(1.0, 0.3, h) * (T < 0.1) * ss(0.0, 0.08, (0.92 - Y) / 1.84)
    lum = np.clip(0.03 + 1.25 * rim + vein, 0, 1)
    return rgba((body + halo * (1 - body)) * WIN_SQ, np.where(body > 0.02, lum, 0.85))

# ------------------------------------------------------------ FUMAÇA / POEIRA / NUVEM (por vida: densa -> se desfaz), com luz de cima
def smoke_frame(k, K=8, seed=123, dark=False):
    p = k / max(1, K - 1)
    rng = np.random.default_rng(seed)
    D = np.zeros_like(X)
    for i in range(6):
        a = rng.uniform(0, 6.283); r = rng.uniform(0.0, 0.32) * (0.6 + 0.6 * p)
        cx, cy = math.cos(a) * r, math.sin(a) * r * 0.8 - 0.05
        s = rng.uniform(0.28, 0.42) * (1 + 0.45 * p)
        D = D + gau(np.hypot(X - cx, Y - cy), s) * rng.uniform(0.6, 1.0)
    wx = fbm(X * 1.6, Y * 1.6, p * 0.8, seed + 1, 3); wy = fbm(X * 1.6 + 3.1, Y * 1.6, p * 0.8, seed + 2, 3)
    n = fbm(X * 2.6 + wx * 0.7, Y * 2.6 + wy * 0.7 - p * 0.6, p * 0.6, seed + 5, 5)
    Dn = D * (0.7 + 0.6 * n) - (0.1 + 1.05 * p) * (0.55 + 0.45 * (0.5 - 0.5 * n))
    Dn = np.clip(Dn * 1.5, 0, 1)
    # auto-sombra: densidade acumulada na direção da luz (de cima) -> topo claro, base escura = volume
    acc = np.zeros_like(Dn)
    for s in range(1, 9):
        acc += np.roll(Dn, s * 6, axis=0) * (np.arange(N)[:, None] >= s * 6)
    lit = np.exp(-acc * 0.42)
    lum = (0.30 + 0.70 * lit) if not dark else (0.18 + 0.5 * lit)
    lum = lum * (0.9 + 0.1 * n)
    a = ss(0.0, 0.8, Dn) * (0.95 - 0.6 * p)
    return rgba(a * WIN_R, lum)

# ------------------------------------------------------------ EXPLOSÃO (por vida): bola de fogo que cresce, núcleo ofuscante, vira anel e fumaça
def burst_frame(k, K=6, seed=57):
    p = k / max(1, K - 1)
    r = 0.22 + 0.62 * (1 - (1 - p) ** 2)
    n = fbm(X * 3 + 0.3 * fbm(X * 2, Y * 2, p, seed + 9, 2), Y * 3, p * 1.4, seed, 5)
    edge = r * (1 + 0.22 * n)
    T = 1 - R / np.maximum(edge, 1e-3)
    hole = ss(0.25, 0.95, p) * ss(0.65, 0.0, R / np.maximum(edge, 1e-3))      # no fim o miolo se abre (anel de fogo)
    body = ss(0.0, 0.25, T) * (1 - 0.85 * hole)
    core = gau(R, 0.12 + 0.25 * r) * (1 - p) ** 1.5
    halo = 0.35 * gau(R - edge * 0.9, 0.12 + 0.1 * p) * (1 - p) + 0.25 * gau(R, edge * 0.9) * (1 - p) ** 2
    a = np.clip(body * (1 - 0.45 * p) + core + halo, 0, 1)
    lum = np.clip(0.4 + 0.6 * ss(0.15, 0.8, T) * (1 - 0.6 * p) + core, 0, 1)
    return rgba(a * WIN_R, lum)

# ------------------------------------------------------------ ANEL / ONDA DE CHOQUE (por vida): frente luminosa nítida + degradê para dentro + poeira
def shock_frame(k, K=3, seed=77, r0=0.8):
    p = k / max(1, K - 1)
    n = fbm(np.cos(ANG) * 2.2, np.sin(ANG) * 2.2, R * 3 + p, seed, 4)
    rr = r0 + 0.03 * n
    front = np.exp(-((R - rr) / (0.028 + 0.02 * p)) ** 2)
    trail = np.exp(-np.clip(rr - R, 0, None) / (0.22 - 0.1 * p)) * (R < rr) * (0.55 - 0.25 * p)
    dust = np.clip(0.5 + 0.5 * fbm(X * 5, Y * 5, p * 2, seed + 3, 4), 0, 1) ** 2 * trail * 0.8
    outer = 0.25 * np.exp(-np.clip(R - rr, 0, None) / 0.05) * (R >= rr)
    a = np.clip(front * (0.95 - 0.35 * p) + trail * (0.6 + 0.4 * (0.5 + 0.5 * n)) + outer, 0, 1) * (1 - 0.3 * p)
    lum = np.clip(0.45 + 0.55 * front + 0.1 * dust, 0, 1)
    return rgba(a * WIN_R, lum)
def ring_soft():
    """anel liso para telegrafar a área/ondas: borda clara e definida, degradê suave para dentro (sem miolo cheio)"""
    front = np.exp(-((R - 0.84) / 0.03) ** 2)
    trail = np.exp(-np.clip(0.84 - R, 0, None) / 0.14) * (R < 0.84) * 0.42
    outer = 0.22 * np.exp(-np.clip(R - 0.84, 0, None) / 0.045) * (R >= 0.84)
    return rgba(np.clip(front + trail + outer, 0, 1) * WIN_R, np.clip(0.5 + 0.5 * front, 0, 1))

# ------------------------------------------------------------ BRILHO / CLARÃO (bloom pintado: núcleo ofuscante + cauda longa e macia)
def bloom(core=0.11, tail=0.22, k=1.6, hot=1.0):
    a = hot * np.exp(-(R / core) ** 2) + 0.75 / (1 + (R / tail) ** 2) ** k
    a = a - 0.75 / (1 + (1 / tail) ** 2) ** k
    return rgba(np.clip(a, 0, 1) * WIN_R, np.clip(0.62 + 0.38 * np.exp(-(R / (core * 2.2)) ** 2), 0, 1))
def glow_soft():
    """brilho redondo de uso geral (orbes, discos, colunas): degradê gaussiano longo, centro levemente mais quente"""
    a = 0.95 * np.exp(-(R / 0.46) ** 2) + 0.25 * np.exp(-(R / 0.16) ** 2)
    a = a - 0.95 * math.exp(-(1 / 0.46) ** 2)
    return rgba(np.clip(a, 0, 1) * WIN_R, np.clip(0.72 + 0.28 * np.exp(-(R / 0.25) ** 2), 0, 1))

# ------------------------------------------------------------ FAÍSCA / RISCA com rastro (cabeça no TOPO = direção do movimento)
def spark_trail(width=0.085, head=0.16, tail_len=1.0):
    v = (Y + 1) / 2                                            # 0 topo (cabeça) .. 1 cauda
    env = ss(0.0, 0.08, v) * ss(1.0, 1.0 - 0.55 * tail_len, v) * (1 - 0.65 * v)
    w = width * (1 - 0.6 * v)
    core = np.exp(-(X / np.maximum(w * 0.35, 1e-3)) ** 2) * env
    halo = np.exp(-(X / np.maximum(w * 1.6, 1e-3)) ** 2) * env * 0.45
    hd = np.exp(-(np.hypot(X, (Y + 0.82) * 1.2) / head) ** 2)
    a = np.clip(core + halo + hd, 0, 1) * WIN_SQ
    return rgba(a, np.clip(0.55 + 0.45 * (core + hd), 0, 1))
def streak_beam():
    """risca reta de feixe/faísca: núcleo fino branco + halo largo; pontas afinam (sem extremidade quadrada)"""
    env = ss(1.0, 0.55, np.abs(Y))
    core = np.exp(-(X / 0.045) ** 2); halo = 0.5 * np.exp(-(X / 0.2) ** 2)
    return rgba(np.clip(core + halo, 0, 1) * env * WIN_SQ, np.clip(0.55 + 0.45 * core, 0, 1))
def ember(seed=91):
    n = 0.5 + 0.5 * fbm(X * 3, Y * 3, 0.0, seed, 3)
    a = np.clip(1.2 * np.exp(-(R / (0.2 + 0.05 * n)) ** 2) + 0.35 * np.exp(-(R / 0.5) ** 2), 0, 1)
    return rgba(a * WIN_R, np.clip(0.6 + 0.4 * np.exp(-(R / 0.18) ** 2), 0, 1))

# ------------------------------------------------------------ RAIO / ARCO elétrico ramificado com halo (vertical, topo -> base)
def _bolt_path(rng, a, b, disp, depth, out, bright, branches):
    if depth == 0:
        out.append((a, b, bright)); return
    m = ((a[0] + b[0]) / 2 + rng.normal(0, disp), (a[1] + b[1]) / 2 + rng.normal(0, disp * 0.35))
    _bolt_path(rng, a, m, disp * 0.55, depth - 1, out, bright, branches)
    _bolt_path(rng, m, b, disp * 0.55, depth - 1, out, bright, branches)
    if branches and depth >= 3 and rng.random() < 0.55 and bright > 0.45:
        L = math.hypot(b[0] - a[0], b[1] - a[1]) * rng.uniform(0.6, 1.1); ang = math.atan2(b[1] - a[1], b[0] - a[0]) + rng.choice((-1, 1)) * rng.uniform(0.35, 0.8)
        e = (m[0] + math.cos(ang) * L, m[1] + math.sin(ang) * L)
        _bolt_path(rng, m, e, disp * 0.5, depth - 2, out, bright * 0.55, branches)
def bolt(seed, branches=True, S=2 * N):
    rng = np.random.default_rng(seed)
    segs = []
    _bolt_path(rng, (S * 0.5 + rng.normal(0, S * 0.03), S * 0.04), (S * 0.5 + rng.normal(0, S * 0.05), S * 0.96), S * 0.09, 7, segs, 1.0, branches)
    core = Image.new("L", (S, S), 0); d = ImageDraw.Draw(core)
    for (a, b, br) in segs: d.line([a, b], fill=int(255 * br), width=max(2, int(S * 0.012 * (0.5 + 0.5 * br))))
    c = np.asarray(core, np.float32) / 255
    g1 = np.asarray(core.filter(ImageFilter.GaussianBlur(S * 0.012)), np.float32) / 255
    g2 = np.asarray(core.filter(ImageFilter.GaussianBlur(S * 0.045)), np.float32) / 255
    a = np.clip(c + g1 * 2.2 + g2 * 2.6, 0, 1)
    lum = np.clip(0.5 + 0.5 * np.clip(c + g1, 0, 1), 0, 1)
    im = rgba(a, lum).resize((N, N), Image.LANCZOS)
    arr = np.asarray(im, np.float32); arr[..., 3] *= WIN_SQ
    return Image.fromarray(arr.round().astype(np.uint8), "RGBA")

# ------------------------------------------------------------ RACHADURA / FENDA de luz
def crack_light(seed=5):
    """rachadura de luz no chão/no ar: traço ramificado nítido com brilho em volta (para Gaia Quake / Corte Dimensional)"""
    return bolt(seed, True)
def rift(seed=21):
    """fenda negra (Corte Dimensional): lente preta com borda irregular clara (mistura normal: o centro tapa o fundo)"""
    n = fbm(X * 2, Y * 6, 0.0, seed, 4)
    w = 0.30 * np.clip(1 - Y ** 2, 0, 1) ** 0.75 * (1 + 0.25 * n) + 0.01
    f = w - np.abs(X + 0.04 * np.sin(Y * 7))
    a = ss(-0.03, 0.03, f) + 0.35 * np.exp(-np.clip(-f, 0, None) / 0.03) * (f < 0)
    lum = np.clip(np.exp(-(f / 0.03) ** 2) * 1.2, 0, 1)
    return rgba(np.clip(a, 0, 1) * WIN_SQ, lum)
def void_orb():
    """esfera do vazio/singularidade: disco preto opaco com borda antisserrilhada, aro fino claro e halo (lente)"""
    a = ss(0.84, 0.79, R) + 0.55 * np.exp(-np.clip(R - 0.82, 0, None) / 0.06) * (R > 0.8)
    lum = np.clip(1.4 * np.exp(-((R - 0.82) / 0.035) ** 2) + 0.03 + 0.05 * ss(0.5, 0.8, R), 0, 1)
    return rgba(np.clip(a, 0, 1) * WIN_R, lum)

# ------------------------------------------------------------ METEORO: rocha com fissuras incandescentes (cor pintada: o jogo usa tint branco) + cauda
def meteor_rock(seed=71):
    n = fbm(X * 2.2, Y * 2.2, 0.0, seed, 5)
    f = 0.70 + 0.12 * n - R
    a = ss(0.0, 0.04, f)
    nx, ny = -X, -Y                                            # luz do canto de cima (pseudo-esfera)
    z = np.sqrt(np.clip(1 - (R / 0.78) ** 2, 0, 1))
    light = np.clip(0.35 + 0.65 * (z * 0.7 + (-X * 0.35 - Y * 0.45)), 0.1, 1.2)
    cr = np.abs(fbm(X * 3.5, Y * 3.5, 1.0, seed + 4, 4))
    lava = np.clip(1 - cr / 0.09, 0, 1) ** 2 * ss(0.03, 0.18, f)
    base = np.dstack([0.24, 0.17, 0.13]) * light[..., None] * (0.8 + 0.4 * (0.5 + 0.5 * n))[..., None]
    hot = np.dstack([1.0, 0.55, 0.15]) * lava[..., None] + np.dstack([1.0, 0.9, 0.6]) * (lava ** 3)[..., None]
    rim = np.exp(-(f / 0.05) ** 2)[..., None] * np.dstack([1.0, 0.45, 0.1]) * 0.7      # borda em brasa (atrito da entrada)
    halo = 0.35 * np.exp(-np.clip(-f, 0, None) / 0.07) * (f < 0)
    return rgba_c(np.clip(a + halo, 0, 1) * WIN_R, np.clip(base + hot + rim, 0, 1) * (a > 0.01)[..., None] + np.dstack([1, 0.5, 0.15]) * (a <= 0.01)[..., None])
def meteor_tail(seed=83):
    """cauda de fogo do meteoro: cabeça ofuscante no TOPO (direção do movimento), fogo turbulento arrastando para baixo"""
    v = (Y + 1) / 2
    n = fbm(X * 3, Y * 1.2, 0.0, seed, 5); n2 = fbm(X * 6, Y * 2.5, 1.0, seed + 3, 4)
    w = (0.12 + 0.42 * np.clip(v * 1.6, 0, 1) ** 0.5 * (1 - v) ** 0.5)
    d = np.abs(X + 0.08 * n * v) / np.maximum(w, 1e-3)
    T = (1 - d) * ss(1.05, 0.4, v) * 1.2 - (0.5 - 0.5 * n2) * (0.1 + 0.55 * v)
    body = ss(0.0, 0.25, T)
    headg = np.exp(-(np.hypot(X, (Y + 0.8) * 1.15) / 0.16) ** 2) * 1.3
    smoke = 0.25 * ss(0.4, 1.0, v) * ss(0.0, 0.5, 1 - d) * (0.5 + 0.5 * n)
    a = np.clip(body + headg + smoke * (1 - body), 0, 1)
    lum = np.clip(0.35 + 0.65 * ss(0.1, 0.7, T) * (1 - 0.6 * v) + headg, 0, 1)
    return rgba(a * WIN_SQ, lum)

# ------------------------------------------------------------ VENTO: lâmina em meia-lua com degradê de movimento (borda de ataque clara)
def wind_blade(seed=61, thin=1.0):
    n = fbm(X * 4, Y * 4, 0.0, seed, 3)
    ang = np.arctan2(Y, X)                                     # arco na metade de cima
    t = np.clip((ang + math.pi) / math.pi, 0, 1)               # 0..1 ao longo do arco (de -pi a 0)
    on = (Y < 0.15)
    rr = 0.66 + 0.05 * np.cos(ang * 2)
    wid = 0.17 * thin * np.clip(np.sin(np.clip(t, 0, 1) * math.pi), 0, 1) ** 0.8
    f = wid - np.abs(R - rr)
    lead = np.exp(-((R - (rr + wid * 0.6)) / 0.02) ** 2) * on * np.clip(np.sin(np.clip(t, 0, 1) * math.pi), 0, 1)
    body = ss(0.0, 0.03, f) * on * (0.45 + 0.4 * t)            # degradê ao longo do arco (cauda mais fraca)
    lines = np.clip(np.sin((R - rr) * 140 + n * 3), 0, 1) ** 6 * ss(0.0, 0.04, f + 0.03) * on * 0.5
    trail = 0.25 * np.exp(-np.clip(rr - R, 0, None) / 0.12) * (R < rr) * on * np.sin(np.clip(t, 0, 1) * math.pi) * ss(0.0, 0.25, rr - R + 0.25)
    a = np.clip(body + lead + lines + trail, 0, 1)
    return rgba(a * WIN_R, np.clip(0.5 + 0.5 * (lead + body * 0.5), 0, 1))
def slash_arc():
    return wind_blade(65, 0.5)

# ------------------------------------------------------------ GELO: cristal facetado (faces com degradê, arestas claras, brilho interno)
def ice_shard(seed=3):
    S = 2 * N; img = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = S / 2
    P = [(c, S * 0.04), (c + S * 0.17, S * 0.32), (c + S * 0.1, S * 0.95), (c - S * 0.12, S * 0.93), (c - S * 0.18, S * 0.36)]
    faces = [([P[0], P[1], (c + S * 0.02, S * 0.6)], 235), ([P[0], (c + S * 0.02, S * 0.6), P[4]], 175),
             ([P[1], P[2], (c + S * 0.02, S * 0.6)], 205), ([P[4], (c + S * 0.02, S * 0.6), P[3]], 140), ([(c + S * 0.02, S * 0.6), P[2], P[3]], 160)]
    for pts, l in faces: d.polygon(pts, fill=(l, l, l, 150))
    d.line(P + [P[0]], fill=(255, 255, 255, 255), width=int(S * 0.012)); d.line([P[0], (c + S * 0.02, S * 0.6)], fill=(255, 255, 255, 220), width=int(S * 0.008))
    gl = img.filter(ImageFilter.GaussianBlur(S * 0.03))
    out = Image.new("RGBA", (S, S)); out.alpha_composite(gl); out.alpha_composite(img)
    arr = np.asarray(out.resize((N, N), Image.LANCZOS), np.float32); arr[..., 3] *= WIN_SQ
    arr[..., :3] = np.maximum(arr[..., :3], 255 * 0.5 * (arr[..., 3:4] / 255 < 0.6))   # halo claro (não cinza escuro)
    return Image.fromarray(arr.round().astype(np.uint8), "RGBA")

def heat_ring(seed=7):
    rr = 0.78 + 0.035 * fbm(np.cos(ANG) * 3, np.sin(ANG) * 3, 0.0, seed, 3)
    a = np.exp(-((R - rr) / 0.035) ** 2) * 0.85 + 0.3 * np.exp(-((R - rr) / 0.12) ** 2)
    return rgba(np.clip(a, 0, 1) * WIN_R, 0.85)

def sheet(tiles, cols=8, size=128):
    """folha de conferência (fundo escuro + xadrez) de uma lista de imagens"""
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new("RGB", (cols * size, rows * size), (16, 16, 22))
    for i, t in enumerate(tiles):
        bg = Image.new("RGBA", (size, size), (20, 20, 28, 255)); bg.alpha_composite(t.resize((size, size), Image.LANCZOS))
        out.paste(bg.convert("RGB"), ((i % cols) * size, (i // cols) * size))
    return out
