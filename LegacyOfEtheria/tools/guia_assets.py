# 8.31 - CORPOS 3D das magias do guia (data/skillmods/guia.js e artes.js): malhas poly_mesh e texturas desenhadas POR CÓDIGO (entram no git).
# Cada modelo é uma entidade de efeito etheria:vfx_g_<nome> (sem IA, sem colisão, some sozinha pelo timer mesmo se o script parar):
#   spikes  moita de espinhos (raio 1 bloco)  | bigspike espinho gigante + menores | lance lança de 2 blocos (aponta para a frente) | hand mão que sai do chão e fecha
#   wall    muralha irregular (tamanho real)  | cube cubo de trevas (1 bloco)      | portal anel + véu em redemoinho               | cage pilares que se fecham
#   funnel  tornado (raio 1)                  | tendril tentáculos de sombra que se curvam por cima do alvo                        | orb esfera de aura facetada
# Propriedades: etheria:sz (escala em blocos, o script usa o RAIO REAL do dano) e etheria:pt (inclinação em graus, lanças em voo).
# Também cria o evento etheria:wild (volta a ser selvagem) nos mobs que podem virar aliados e scripts/data/allycap.gen.js (usado por Dominar).
# Uso: python3 tools/guia_assets.py           (idempotente; roda no build.sh)
import glob, json, math, os
import numpy as np
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RP = os.path.join(ROOT, "LegacyOfEtheria_RP"); BP = os.path.join(ROOT, "LegacyOfEtheria_BP")
TEX = os.path.join(RP, "textures/entity/guia")
R = np.random.RandomState

# ------------------------------------------------------------------ malha
class Mesh:
    def __init__(self): self.bones = [{"name": "root", "pivot": [0, 0, 0]}]; self.m = {}
    def bone(self, name, parent="root", pivot=(0, 0, 0)): self.bones.append({"name": name, "parent": parent, "pivot": [round(float(x), 2) for x in pivot]}); return name
    def quad(self, bone, P, uv, N=None, two=False):
        P = [np.asarray(p, float) for p in P]
        n = np.cross(P[1] - P[0], P[2] - P[0]); l = np.linalg.norm(n)
        if l < 1e-6: n = np.cross(P[2] - P[0], P[3] - P[0]); l = np.linalg.norm(n) or 1
        n = n / l; Ns = N if N is not None else [n] * 4
        self.m.setdefault(bone, []).append((P, uv, Ns))
        if two: self.m[bone].append((P[::-1], uv[::-1], [-np.asarray(x) for x in Ns[::-1]]))
    def ring(self, bone, A, B, u0, u1, v0, v1, two=False, smooth=True, rep=1):
        """faixa entre dois anéis de pontos (mesma contagem); para fora = sentido anti-horário visto de cima"""
        k = len(A); ca, cb = np.mean(A, 0), np.mean(B, 0)
        for i in range(k):
            j = (i + 1) % k; f = lambda t: u0 + (u1 - u0) * ((t * rep / k) % 1 if t * rep / k % 1 or t == 0 else 1)
            uv = [(f(i), v0), (f(i), v1), (f(i + 1) if (i + 1) * rep % k else u1, v1), (f(i + 1) if (i + 1) * rep % k else u1, v0)]
            P = [A[i], B[i], B[j], A[j]]
            N = None
            if smooth: N = [unit(P[0] - ca), unit(P[1] - cb), unit(P[2] - cb), unit(P[3] - ca)]
            self.quad(bone, P, uv, N, two)
    def geo(self, ident, vis):
        out = []
        for b in self.bones:
            jb = dict(b); M = self.m.get(b["name"])
            if M:
                pl, nl, ul, polys, D = [], [], [], [], ({}, {}, {})
                def ix(d, l, v, k):
                    v = tuple(num(x, k) for x in v)
                    if v not in d: d[v] = len(l); l.append(list(v))
                    return d[v]
                for P, uv, N in M: polys.append([[ix(D[0], pl, p, 2), ix(D[1], nl, n, 2), ix(D[2], ul, (u, 1 - v), 4)] for p, u_, n in zip(P, uv, N) for u, v in [u_]])
                jb["poly_mesh"] = {"normalized_uvs": True, "positions": pl, "normals": nl, "uvs": ul, "polys": polys}
            out.append(jb)
        return {"format_version": "1.12.0", "minecraft:geometry": [{"description": {"identifier": ident, "texture_width": 128, "texture_height": 128, "visible_bounds_width": vis, "visible_bounds_height": vis, "visible_bounds_offset": [0, 1, 0]}, "bones": out}]}
def num(x, k): r = round(float(x), k); return int(r) if r == int(r) else r
def unit(a): a = np.asarray(a, float); n = np.linalg.norm(a); return a / n if n > 1e-9 else np.array([0, 1.0, 0])
def frame(d):
    d = unit(d); a = np.cross([0, 0, 1.0] if abs(d[2]) < .9 else [1.0, 0, 0], d); a = unit(a); return a, np.cross(d, a)
def loop(c, d, r, k, rs=None, ph=0.0, jag=0.0):
    a, b = frame(d); o = []
    for i in range(k):
        t = -(i / k) * 2 * math.pi + ph; q = r * (1 + (jag * (rs.rand() * 2 - 1) if rs else 0)); o.append(np.asarray(c, float) + (a * math.cos(t) + b * math.sin(t)) * q)
    return o
def spike(M, bone, base, d, L, r, k, rs, uvb, bend=0.0, seg=3, jag=.16, flat=True):
    """espinho facetado: base larga, nós irregulares, ponta fina"""
    d = unit(d); side = unit(np.cross(d, [0.3, 0.2, 1.0])); prev = None; ph = rs.rand() * 6; u0, v0, w = uvb
    for s in range(seg + 1):
        t = s / seg; c = np.asarray(base, float) + d * (L * t) + side * (bend * t * t); q = r * (1 - t) ** 0.85 * (1 + (.12 if s == 1 else 0))
        cur = loop(c, d, max(q, 0.02), k, rs, ph, jag) if s < seg else [c] * k
        if prev is not None: M.ring(bone, prev, cur, u0, u0 + w, v0 + w * (1 - (s - 1) / seg), v0 + w * (1 - t), smooth=not flat)
        prev = cur
def tube(M, bone, pts, rs, k, uv=(0, 0, 1, 1), two=False, smooth=True):
    prev = None; n = len(pts)
    for i in range(n):
        d = pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]; cur = loop(pts[i], d, max(rs[i], .02), k)
        if prev is not None: M.ring(bone, prev, cur, uv[0], uv[2], uv[1] + (uv[3] - uv[1]) * (1 - (i - 1) / (n - 1)), uv[1] + (uv[3] - uv[1]) * (1 - i / (n - 1)), two, smooth)
        prev = cur

def m_spikes(seed, n=15):
    M, rs = Mesh(), R(seed)
    for i in range(n):
        ring = 0 if i == 0 else 1 if i < 6 else 2; a = i * 2.4 + rs.rand() * .5; r = [0, 6.5, 12.5][ring] * (.85 + .3 * rs.rand()); L = [21, 16.5, 11][ring] * (.8 + .4 * rs.rand())
        b = (math.cos(a) * r, -1.5, math.sin(a) * r); d = (math.cos(a) * (.1 + .24 * ring) + rs.randn() * .05, 1, math.sin(a) * (.1 + .24 * ring) + rs.randn() * .05)
        spike(M, "root", b, d, L, [4.2, 3.2, 2.4][ring] * (.85 + .3 * rs.rand()), 6, rs, ((i % 2) * .5, ((i // 2) % 2) * .5, .5), bend=rs.randn() * 1.0)
    return M, 40
def m_big(seed):
    M, rs = Mesh(), R(seed); spike(M, "root", (0, -2, 0), (.05, 1, .03), 34, 5.4, 7, rs, (0, 0, .5), 1.2, 5)
    for i in range(8):
        a = i * .79 + rs.rand() * .3; q = 6 + rs.rand() * 3; spike(M, "root", (math.cos(a) * q, -1.5, math.sin(a) * q), (math.cos(a) * .55, 1, math.sin(a) * .55), 9 + rs.rand() * 8, 2.2 + rs.rand(), 5, rs, ((i % 2) * .5, .5, .5), .6)
    return M, 40
def m_lance():
    """lança: cabo fino, ponta em losango alongado e duas aletas; frente = -Z; ponta no pivô"""
    M = Mesh(); M.bone("spin"); zs = [(0, .02), (6, 1.9), (9, 2.4), (13, 1.0), (24, .75), (33, .05)]; prev = None
    for i, (z, r) in enumerate(zs):
        cur = loop((0, 0, z), (0, 0, 1), r, 6)
        if prev is not None: M.ring("spin", prev, cur, 0, 1, zs[i - 1][0] / 33, z / 33, smooth=True)
        prev = cur
    for a in (0, 2.094, 4.189):
        c, s = math.cos(a), math.sin(a); M.quad("spin", [(c * .8, s * .8, 12), (c * 4.6, s * 4.6, 17), (c * 2.2, s * 2.2, 22), (c * .7, s * .7, 20)], [(0, .35), (1, .5), (1, .65), (0, .6)], two=True)
    return M, 20
def m_hand():
    """mão que sai do chão: antebraço, palma larga e cinco dedos articulados (3 falanges)"""
    M, rs = Mesh(), R(4); V = lambda *a: np.array(a, float); M.bone("arm", "root", (0, 0, 0)); M.bone("palm", "arm", (0, 15, 0))
    tube(M, "arm", [V(0, -3, 0), V(.4, 3, .3), V(-.3, 9, 0), V(0, 16, 0)], [6.4, 5.2, 3.9, 3.7], 8, (0, .5, 1, 1))
    pal = [(14.5, 3.4, 2.6), (18, 5.2, 2.6), (22, 6.4, 2.5), (25.5, 6.0, 2.1), (27, 4.6, 1.3)]; prev = None
    for i, (y, w, dpt) in enumerate(pal):
        cur = [V(math.cos(-t * math.pi / 5) * w, y, math.sin(-t * math.pi / 5) * dpt) for t in range(10)]
        if prev is not None: M.ring("palm", prev, cur, 0, 1, .5 - (i - 1) / 8, .5 - i / 8)
        prev = cur
    M.quad("palm", [prev[0], prev[2], prev[5], prev[7]], [(0, 0), (.2, 0), (.2, .1), (0, .1)])
    F = [(-4.9, 26, 8.6, 1.55), (-1.7, 27, 10, 1.7), (1.7, 27, 9.4, 1.65), (4.8, 25.6, 7.4, 1.4)]
    for i, (x, y, L, r) in enumerate(F):
        p = "palm"; seg = [.42, .33, .25]; yy = y - 1.2
        for s in range(3):
            b = M.bone(f"f{i}{s}", p, (x * (1 + .1 * s), yy, 0)); l = L * seg[s]; q = V(x * (1 + .1 * s), yy, 0); e = V(x * (1 + .1 * (s + 1)), yy + l, 0)
            tube(M, b, [q - V(0, .5, 0), q + (e - q) * .3, q + (e - q) * .85, e + (V(0, .8, 0) if s == 2 else V(0, .2, 0))], [r * .9, r * (1 - .08 * s), r * .84, r * (.25 if s == 2 else .8)], 6, (0, 0, .5, .5)); p, yy = b, yy + l
    p, q = "palm", V(5.6, 18.5, 0)
    for s, (l, r) in enumerate(((4.6, 1.9), (3.8, 1.6), (3.2, 1.3))):
        b = M.bone(f"t{s}", p, q); e = q + V(l * .72, l * .69, -.3); tube(M, b, [q - V(.4, .4, 0), q + (e - q) * .3, q + (e - q) * .85, e + V(.3, .3, 0)], [r, r, r * .85, r * (.25 if s == 2 else .8)], 6, (.5, 0, 1, .5)); p, q = b, e
    return M, 24
def m_wall(W, H, T, seed, crystal=False):
    """muralha: lâminas/blocos verticais lado a lado com alturas e profundidades irregulares, bordas chanfradas"""
    M, rs = Mesh(), R(seed); x = -W / 2; i = 0
    while x < W / 2 - 1:
        w = min(W / 2 - x, (9 if crystal else 32) * (.7 + .7 * rs.rand())); w = w if W / 2 - x - w > (5 if crystal else 14) else W / 2 - x; edge = min(abs(x + W / 2), abs(W / 2 - x - w)) / (W / 2)
        h = H * (.72 + .28 * min(1, edge * 2.4)) * (.88 + .2 * rs.rand()); t = T * (.75 + .5 * rs.rand()); dz = rs.randn() * T * .12; c = min(w, t) * .22; lean = rs.randn() * .02 * h
        def box(y, k, sh=0): a, b, z = x + w * (1 - k) / 2, x + w - w * (1 - k) / 2, t / 2 * k; q = min(c, w * k / 3); return [np.array(p, float) for p in ((b - q + sh, y, -z + dz), (a + q + sh, y, -z + dz), (a + sh, y, -z + q + dz), (a + sh, y, z - q + dz), (a + q + sh, y, z + dz), (b - q + sh, y, z + dz), (b + sh, y, z - q + dz), (b + sh, y, -z + q + dz))]
        ys = [(-2, 1.05, 0), (h * .35, 1.0, lean * .3), (h * .8, .82, lean * .8), (h, .16, lean)] if crystal else [(-2, 1.12, 0), (h * .22, 1.03, 0), (h * .5, 1.06, lean * .3), (h * .78, .99, lean * .6), (h * .95, 1.0, lean), (h, .84, lean)]; prev = None; u = (i % 3) / 3
        for s, (y, k, sh) in enumerate(ys):
            cur = box(y, k, sh)
            if prev is not None:
                for j in range(8):
                    m = (j + 1) % 8; P = [prev[j], cur[j], cur[m], prev[m]]; big = j in (0, 4)
                    U0, U1 = (u, u + 1 / 3) if big else (u, u + .09); M.quad("root", P, [(U0, 1 - (prev[j][1] + 2) / (H + 6)), (U0, 1 - (cur[j][1] + 2) / (H + 6)), (U1, 1 - (cur[j][1] + 2) / (H + 6)), (U1, 1 - (prev[j][1] + 2) / (H + 6))])
            prev = cur
        M.quad("root", [prev[0], prev[2], prev[4], prev[6]], [(u, 0), (u + .15, 0), (u + .15, .12), (u, .12)]); M.quad("root", [prev[0], prev[1], prev[2], prev[2]], [(u, 0)] * 4); M.quad("root", [prev[2], prev[3], prev[4], prev[4]], [(u, 0)] * 4)
        M.quad("root", [prev[4], prev[5], prev[6], prev[6]], [(u, 0)] * 4); M.quad("root", [prev[6], prev[7], prev[0], prev[0]], [(u, 0)] * 4)
        x += w; i += 1
    return M, 16
def m_cube():
    M = Mesh()
    for nm, s, two in (("core", 7.4, False), ("shell", 8.0, True)):
        M.bone(nm, "root", (0, 8, 0)); q = [np.array((sx * s, 8 + sy * s, sz * s), float) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]; idx = lambda x, y, z: q[(x > 0) * 4 + (y > 0) * 2 + (z > 0)]
        u0 = 0 if nm == "core" else .5
        for f in (((1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, -1)), ((-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1)), ((-1, -1, -1), (-1, 1, -1), (-1, 1, 1), (-1, -1, 1)), ((1, -1, 1), (1, 1, 1), (1, 1, -1), (1, -1, -1)), ((-1, 1, 1), (-1, 1, -1), (1, 1, -1), (1, 1, 1)), ((-1, -1, -1), (-1, -1, 1), (1, -1, 1), (1, -1, -1))):
            M.quad(nm, [idx(*c) for c in f], [(u0, .5), (u0, 0), (u0 + .5, 0), (u0 + .5, .5)], two=two)
    return M, 14
def m_portal():
    """portal: arco de cristal irregular em volta + véu com redemoinho (UV rolante em anéis concêntricos)"""
    M, rs = Mesh(), R(9); M.bone("veil", "root", (0, 20, 0)); k = 24; rx, ry = 13.5, 19.0
    el = lambda q, z=0.0: [np.array((math.cos(-t / k * 2 * math.pi) * rx * q, 20 + math.sin(-t / k * 2 * math.pi) * ry * q, z), float) for t in range(k)]
    rr = [0.02, .25, .5, .75, 1.0]
    for a, b in zip(rr, rr[1:]):
        A, B = el(a), el(b)
        for i in range(k):
            j = (i + 1) % k; M.quad("veil", [A[i], B[i], B[j], A[j]], [(i / k, .5 * (1 - a)), (i / k, .5 * (1 - b)), ((i + 1) / k, .5 * (1 - b)), ((i + 1) / k, .5 * (1 - a))], [np.array([0, 0, -1.0])] * 4, two=True)
    n = 26
    for i in range(n):
        t = i / n * 2 * math.pi; c = np.array((math.cos(t) * rx, 20 + math.sin(t) * ry, 0)); o = unit((math.cos(t) * rx, math.sin(t) * ry, 0)); tan = np.array((-o[1], o[0], 0)); L = 4 + 3.4 * rs.rand() + (3 if i % 5 == 0 else 0)
        spike(M, "root", c - o * 1.2, o + tan * .55 + np.array([0, 0, rs.randn() * .2]), L, 1.5 + .5 * rs.rand(), 5, rs, ((i % 4) * .25, .5, .25), 0, 2)
    return M, 8
def m_cage():
    M, rs = Mesh(), R(12)
    for i in range(9):
        a = i / 9 * 2 * math.pi; c, s = math.cos(a), math.sin(a); H = 30 + 5 * rs.rand(); pts = [np.array((c * q, y * H / 30, s * q), float) for q, y in ((15.5, -2), (16.2, 8), (13.8, 18), (8.6, 26), (2.4 + rs.rand() * 2, 31))]
        tube(M, "root", pts, [4.6, 4.2, 3.7, 3.0, .6], 6, ((i % 2) * .5, 0, (i % 2) * .5 + .5, 1), smooth=False)
        spike(M, "root", (c * 19, -1, s * 19), (c * .6, 1, s * .6), 7 + 4 * rs.rand(), 2.4, 5, rs, (0, .5, .5))
    return M, 14
def m_tendril():
    M, rs = Mesh(), R(21)
    for i in range(8):
        a = i / 8 * 2 * math.pi + rs.rand() * .3; b = M.bone(f"s{i}", "root", (math.cos(a) * 15, 0, math.sin(a) * 15)); pts = []; tw = (1 if i % 2 else -1) * (.7 + .5 * rs.rand()); H = 22 + 9 * rs.rand()
        for t in np.linspace(0, 1, 9): q = 15 * (1 - t ** 1.7) + 2.5 * t; an = a + tw * t * t; pts.append(np.array((math.cos(an) * q, -2 + H * math.sin(t * 2.0), math.sin(an) * q)))
        tube(M, b, pts, [2.6, 2.3, 2.0, 1.75, 1.5, 1.2, .9, .55, .05], 6, (0, 0, 1, 1))
    return M, 14
def m_funnel():
    """tornado: 3 camadas onduladas (uma dentro da outra) + anel de base; UV rola e as camadas giram em velocidades diferentes"""
    M, rs = Mesh(), R(33); k = 18; H = 34
    for l, (q, u) in enumerate(((1.0, 0), (.72, .3), (.45, .6))):
        b = M.bone(f"w{l}", "root", (0, 0, 0)); prev = None; pv = 0
        for s in range(9):
            t = s / 8; r = (3.2 + 12.8 * t ** 1.5) * q; ph = t * 2.2 + l; c = (math.sin(ph) * 2.2 * t, H * t, math.cos(ph) * 2.2 * t); cur = loop(c, (0, 1, 0), r, k, rs, 0, .05)
            if prev is not None: M.ring(b, prev, cur, 0, 1, 1 - pv, 1 - t, two=True)
            prev, pv = cur, t
    return M, 40
def m_orb():
    M = Mesh(); 
    for nm, r, k, sg, two in (("core", 5, 12, 8, False), ("shell", 8, 14, 9, True)):
        M.bone(nm, "root", (0, 0, 0)); prev = None
        for s in range(sg + 1):
            t = s / sg * math.pi; cur = loop((0, -math.cos(t) * r, 0), (0, 1, 0), max(.02, math.sin(t) * r), k)
            if prev is not None: M.ring(nm, prev, cur, 0 if nm == "core" else .5, .5 if nm == "core" else 1, 1 - (s - 1) / sg, 1 - s / sg, two)
            prev = cur
    return M, 14

# ------------------------------------------------------------------ texturas (ruído de valor em oitavas, sem repetição visível)
def noise(n, oct_, seed, tile=True):
    rs = R(seed); out = np.zeros((n, n)); amp = 1; tot = 0
    for o in oct_:
        g = rs.rand(o, o); g = np.pad(g, ((0, 1), (0, 1)), mode="wrap"); t = np.arange(n) / n * o; i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f)
        a = g[i][:, i] * (1 - f)[None] + g[i][:, i + 1] * f[None]; b = g[i + 1][:, i] * (1 - f)[None] + g[i + 1][:, i + 1] * f[None]; out += amp * (a * (1 - f)[:, None] + b * f[:, None]); tot += amp; amp *= .55
    return out / tot
def ramp(x, stops):
    x = np.clip(x, 0, 1); xs = [s[0] for s in stops]; return np.stack([np.interp(x, xs, [s[1][c] for s in stops]) for c in range(3)], -1)
def cracks(n, k, seed, wdt=.012):
    rs = R(seed); p = rs.rand(k, 2); y, x = np.mgrid[0:n, 0:n] / n; d = []
    for q in p: dx = np.abs(x - q[0]); dy = np.abs(y - q[1]); d.append(np.hypot(np.minimum(dx, 1 - dx), np.minimum(dy, 1 - dy)))
    d = np.sort(np.array(d), 0); return np.clip((d[1] - d[0]) / wdt, 0, 1), d[0]
N = 128
def save(name, rgb, a=1.0):
    A = np.full((N, N), a) if np.isscalar(a) else a; im = np.dstack([np.clip(rgb, 0, 1), np.clip(A, 0, 1)]); Image.fromarray((im * 255 + .5).astype(np.uint8), "RGBA").save(os.path.join(TEX, name + ".png"), optimize=True)
def textures():
    os.makedirs(TEX, exist_ok=True); gy = (np.arange(N) / N)[:, None] * np.ones((1, N)); vv = (gy * 2) % 1            # spikes usam ladrilhos de meia textura: v 0 = ponta
    c, d = cracks(N, 26, 3); n1 = noise(N, (6, 12, 24, 48), 1); n2 = noise(N, (4, 40, 80), 2); h = n1 * .65 + n2 * .35
    rock = ramp(h * 1.15 - .1, [(0, (.17, .14, .12)), (.4, (.33, .28, .23)), (.7, (.5, .43, .35)), (1, (.68, .6, .49))]) * (.45 + .55 * c)[..., None]; save("rock", rock * (1.12 - .3 * vv)[..., None])
    strat = .5 + .5 * np.sin((gy * 58 + n1 * 5)); wall = ramp(h * .8 + strat * .22, [(0, (.2, .15, .1)), (.45, (.42, .31, .2)), (.75, (.56, .43, .29)), (1, (.7, .57, .4))]) * (.5 + .5 * c)[..., None]
    grass = np.clip((.10 + .05 * noise(N, (10, 30), 8) * 2 - gy) * 14, 0, 1)[..., None]; save("wall_earth", wall * (1 - grass) + ramp(n2, [(0, (.16, .3, .08)), (1, (.42, .6, .2))]) * grass)
    wet = np.clip(noise(N, (5, 14, 50), 5) * 1.7 - .75, 0, 1); drip = noise(N, (18, 36), 6); mud = ramp(h, [(0, (.14, .09, .05)), (.5, (.31, .2, .12)), (1, (.47, .33, .2))]); save("mud", mud * (.8 + .4 * drip[..., None]) + (wet ** 3)[..., None] * np.array([.55, .5, .42]))
    c2, d2 = cracks(N, 14, 11, .02); ic = ramp(np.clip(h * .7 + .35 * (1 - vv), 0, 1), [(0, (.22, .5, .82)), (.5, (.5, .8, .97)), (1, (.95, .99, 1))]); glint = np.clip(1 - np.abs(((np.mgrid[0:N, 0:N][1] / N + gy) * 3 + n1 * .5) % 1 - .5) * 9, 0, 1)
    save("ice", ic * (.72 + .28 * c2)[..., None] + (glint * .35)[..., None], .55 + .3 * (1 - vv) + .2 * (1 - c2)); save("wall_ice", ramp(np.clip(h * .8 + .3 * (1 - gy), 0, 1), [(0, (.25, .52, .85)), (.5, (.55, .82, .98)), (1, (.97, 1, 1))]) * (.75 + .25 * c2)[..., None] + (glint * .3)[..., None], .62 + .25 * h + .2 * (1 - c2))
    lava = np.clip(1.25 - c * 1.3, 0, 1)[..., None]; save("magma", rock * .55 * (1 - lava) + lava * ramp(n1 * 1.4, [(0, (1, .28, .03)), (1, (1, .85, .35))]), np.clip(1 - .75 * lava[..., 0], .2, 1))
    # lanças: v=0 ponta (branca) -> cor do elemento; alfa baixo = brilho próprio (entity_emissive_alpha)
    fl = noise(N, (6, 14, 40), 13); g = gy + (fl - .5) * .35
    for nm, st in {"lance_fire": [(0, (1, .98, .8)), (.25, (1, .78, .25)), (.6, (1, .35, .05)), (1, (.6, .06, .02))], "lance_thunder": [(0, (1, 1, 1)), (.25, (.95, .95, 1)), (.6, (.62, .62, 1)), (1, (.3, .22, .85))], "lance_light": [(0, (1, 1, 1)), (.3, (1, .97, .75)), (.65, (1, .82, .36)), (1, (.95, .6, .15))], "lance_ice": [(0, (1, 1, 1)), (.3, (.8, .95, 1)), (.65, (.42, .76, 1)), (1, (.18, .42, .9))]}.items(): save(nm, ramp(g, st), .3 if nm != "lance_ice" else .62)
    save("lance_stone", rock * 1.1)
    gh = ramp(n1 * .9 + .1, [(0, (.1, .02, .16)), (.45, (.32, .1, .45)), (.8, (.62, .3, .8)), (1, (.92, .75, 1))]); save("ghost", gh, .28 + .3 * n2)
    sh = ramp(n1, [(0, (.01, 0, .02)), (.55, (.07, .02, .12)), (.85, (.26, .08, .42)), (1, (.55, .25, .85))]); save("shadow", sh, .62)
    # cubo: esquerda = miolo negro com veios; direita = casca translúcida com arestas roxas
    yy, xx = np.mgrid[0:N, 0:N] / N; e = np.minimum(np.minimum((xx * 2) % 1, 1 - (xx * 2) % 1), np.minimum((yy * 2) % 1, 1 - (yy * 2) % 1)); vein = np.clip(1 - np.abs(noise(N, (4, 8, 16), 17) - .5) * 22, 0, 1); rim = np.clip(1 - e * 14, 0, 1)
    core = ramp(n1 * .5, [(0, (0, 0, .01)), (1, (.09, .03, .16))]) + vein[..., None] * np.array([.28, .08, .5]); shell = np.array([.45, .16, .8]) * (rim * .9 + vein * .35)[..., None] + .02; L = (xx < .5)[..., None]; save("cube", np.where(L, core, shell), np.where(L[..., 0], .93, np.clip(rim * .95 + vein * .3 + .12, 0, 1)))
    # portal: metade de cima = véu (u = ângulo, v = raio), espiral; metade de baixo = cristal
    sw = .5 + .5 * np.sin((xx * 3 + yy * 5.5) * 2 * math.pi + n1 * 4); veil = ramp(sw * .7 + n2 * .3, [(0, (.05, .01, .14)), (.45, (.3, .08, .62)), (.8, (.66, .34, .98)), (1, (.98, .86, 1))]); cry = ramp(h, [(0, (.13, .06, .25)), (.6, (.4, .22, .66)), (1, (.8, .64, 1))]) * (.65 + .35 * c2)[..., None]; T = (yy < .5)[..., None]; save("portal", np.where(T, veil, cry), np.where(T[..., 0], .3, .7))
    # tornado: riscas inclinadas com alfa (duas cores)
    st = noise(N, (3, 9, 27), 23); dia = .5 + .5 * np.sin((xx * 4 + yy * 3) * 2 * math.pi + st * 5); al = np.clip(dia * 1.25 + st - 1.0, 0, 1) * np.clip(yy * 6, 0, 1) * (.55 + .45 * (1 - yy))
    save("funnel_wind", ramp(dia, [(0, (.55, .85, .72)), (1, (.95, 1, .98))]), al * .62); save("funnel_sand", ramp(dia * .7 + n2 * .3, [(0, (.36, .26, .16)), (1, (.82, .68, .46))]), np.clip(al * .95 + .1 * st, 0, 1))
    # aura: núcleo claro (esquerda) e casca com labaredas (direita)
    lick = np.clip(noise(N, (6, 12, 24), 29) * 1.8 - .7, 0, 1)
    for nm, a, b in (("aura_gold", (1, .97, .75), (1, .66, .16)), ("aura_dark", (.75, .45, 1), (.2, .03, .34))): save(nm, np.where(L, ramp(n1, [(0, b), (.6, a), (1, (1, 1, 1))]), np.asarray(b) * (.6 + .7 * lick)[..., None]), np.where(L[..., 0], .25, lick * .5))
MODELS = {   # nome: (malha, textura, material, animação, segundos do timer)
  "spikes_rock": (lambda: m_spikes(1), "rock", "entity", "rise", 6), "spikes_mud": (lambda: m_spikes(2, 17), "mud", "entity", "rise", 6), "spikes_ice": (lambda: m_spikes(3), "ice", "entity_alphablend", "rise", 6), "spikes_magma": (lambda: m_spikes(5, 11), "magma", "entity_emissive_alpha", "rise", 6),
  "big_rock": (lambda: m_big(6), "rock", "entity", "rise", 6), "big_ice": (lambda: m_big(7), "ice", "entity_alphablend", "rise", 6),
  **{f"lance_{e}": (m_lance, f"lance_{e}", "entity_alphablend" if e == "ice" else "entity" if e == "stone" else "entity_emissive_alpha", "fly", 6) for e in ("fire", "thunder", "light", "ice", "stone")},
  "hand_mud": (m_hand, "mud", "entity", "hand", 10), "hand_ghost": (m_hand, "ghost", "entity_alphablend", "hand", 10),
  "wall_earth": (lambda: m_wall(176, 96, 18, 41), "wall_earth", "entity", "wall", 32), "wall_ice": (lambda: m_wall(144, 80, 15, 43, True), "wall_ice", "entity_alphablend", "wall", 32),
  "dark_cube": (m_cube, "cube", "entity_alphablend", "cube", 18), "portal": (m_portal, "portal", "entity_emissive_alpha", "portal", 100), "cage_rock": (m_cage, "rock", "entity", "rise", 12),
  "tendril": (m_tendril, "shadow", "entity_alphablend", "tendril", 12), "funnel_wind": (m_funnel, "funnel_wind", "entity_alphablend", "funnel", 16), "funnel_sand": (m_funnel, "funnel_sand", "entity_alphablend", "funnel", 16),
  "aura_gold": (m_orb, "aura_gold", "entity_emissive_alpha", "orb", 6), "aura_dark": (m_orb, "aura_dark", "entity_emissive_alpha", "orb", 6),
}
SHARED = {"lance": "lance", "hand": "hand", "funnel": "funnel", "aura": "orb"}   # modelos que dividem a mesma malha
SZ, LT = "query.property('etheria:sz')", "query.life_time"; EASE = lambda s, k=1.0: f"(1 - math.pow(1 - math.min(1, {LT} / {s}), 3) * {k})"
def anims():
    A = {}; I = "animation.etheria.gfx."
    A[I + "rise"] = {"root": {"scale": [f"{SZ} * math.min(1, 0.55 + {LT} * 3)", f"{SZ} * {EASE(.28)} * (1 + 0.14 * math.exp(-{LT} * 9) * math.sin({LT} * 2200))", f"{SZ} * math.min(1, 0.55 + {LT} * 3)"]}}
    A[I + "fly"] = {"root": {"scale": [SZ] * 3, "rotation": ["query.property('etheria:pt')", 0, 0]}, "spin": {"rotation": [0, 0, f"{LT} * 900"]}}   # inclinação no osso de fora e giro no de dentro: a lança rola no próprio eixo, sem "hélice"
    A[I + "wall"] = {"root": {"scale": [SZ, f"{SZ} * {EASE(.45)}", SZ], "position": [f"math.sin({LT} * 4200) * 0.5 * math.exp(-{LT} * 5)", 0, 0]}}
    curl = f"math.min(1, math.max(0, {LT} - 0.35) * 2.6)"; H = {"root": {"scale": [SZ] * 3}, "arm": {"position": [0, f"-30 * (1 - {EASE(.35)})", 0], "rotation": [f"10 * {curl} + 3 * math.sin({LT} * 160)", 0, f"5 * math.sin({LT} * 120)"]}, "palm": {"rotation": [f"16 * {curl}", 0, 0]}}
    for f in range(4):
        for s in range(3): H[f"f{f}{s}"] = {"rotation": [f"-14 + {[62, 66, 52][s]} * {curl} + 5 * math.sin({LT} * 220 + {f * 50})", 0, 0]}
    for s in range(3): H[f"t{s}"] = {"rotation": [f"{[30, 34, 30][s]} * {curl}", f"{[-24, -22, -18][s]} * {curl}", 0]}
    A[I + "hand"] = H
    A[I + "cube"] = {"root": {"scale": [f"{SZ} * {EASE(.4)}"] * 3}, "core": {"scale": f"0.97 + 0.03 * math.sin({LT} * 260)"}, "shell": {"scale": f"1 + 0.035 * math.sin({LT} * 200)"}}
    A[I + "portal"] = {"root": {"scale": [f"{SZ} * {EASE(.5)}", f"{SZ} * {EASE(.35)}", SZ]}, "veil": {"scale": [f"1 + 0.02 * math.sin({LT} * 170)", f"1 + 0.02 * math.cos({LT} * 140)", 1]}}
    A[I + "tendril"] = {"root": {"scale": [SZ, f"{SZ} * {EASE(.4)}", SZ], "rotation": [0, f"18 * {EASE(.6)}", 0]}, **{f"s{i}": {"rotation": [f"4 * math.sin({LT} * 170 + {i * 70})", f"6 * math.sin({LT} * 130 + {i * 47})", f"4 * math.cos({LT} * 150 + {i * 60})"]} for i in range(8)}}
    A[I + "funnel"] = {"root": {"scale": [f"{SZ} * {EASE(.5)}", f"{SZ} * {EASE(.7)}", f"{SZ} * {EASE(.5)}"]}, **{f"w{i}": {"rotation": [0, f"-{LT} * {[420, 560, 760][i]}", 0]} for i in range(3)}}
    A[I + "orb"] = {"root": {"scale": [f"{SZ} * (1 + 0.06 * math.sin({LT} * 1100))"] * 3}, "core": {"rotation": [f"{LT} * 200", f"{LT} * 260", 0]}, "shell": {"rotation": [0, f"-{LT} * 320", f"{LT} * 90"]}}
    return {"format_version": "1.8.0", "animations": {k: {"loop": True, "bones": v} for k, v in A.items()}}
def rcs():
    base = {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}
    return {"format_version": "1.8.0", "render_controllers": {"controller.render.etheria_gfx": base,
        "controller.render.etheria_gfx_funnel": {**base, "uv_anim": {"offset": [0.0, f"math.mod({LT} * 0.9, 1)"], "scale": [1.0, 1.0]}}}}
def dump(o, *p):
    f = os.path.join(*p); os.makedirs(os.path.dirname(f), exist_ok=True); s = json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    if not os.path.exists(f) or open(f, encoding="utf8").read() != s: open(f, "w", encoding="utf8").write(s)
def entity(ident, t):
    return {"format_version": "1.21.0", "minecraft:entity": {"description": {"identifier": ident, "is_spawnable": False, "is_summonable": True, "properties": {
        "etheria:sz": {"type": "float", "range": [0.0, 64.0], "default": 1.0, "client_sync": True}, "etheria:pt": {"type": "float", "range": [-90.0, 90.0], "default": 0.0, "client_sync": True}}},
        "component_groups": {"etheria:vfx_gone": {"minecraft:instant_despawn": {}}},
        "components": {"minecraft:collision_box": {"width": 0.01, "height": 0.01}, "minecraft:physics": {"has_gravity": False, "has_collision": False}, "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}}, "minecraft:health": {"value": 1, "max": 1}, "minecraft:fire_immune": True, "minecraft:knockback_resistance": {"value": 1},
            "minecraft:type_family": {"family": ["etheria_vfx", "inanimate"]}, "minecraft:timer": {"looping": False, "time": t, "time_down_event": {"event": "etheria:vfx_end"}}},
        "events": {"etheria:vfx_end": {"add": {"component_groups": ["etheria:vfx_gone"]}}}}}
def models():
    done, info = {}, {}
    for name, (fn, tex, mat, an, t) in MODELS.items():
        g = SHARED.get(name.split("_")[0], name); ident = f"geometry.etheria_gfx_{g}"
        if g not in done: M, vis = fn(); done[g] = sum(len(x) for x in M.m.values()); dump(M.geo(ident, vis), RP, f"models/entity/etheria_gfx_{g}.geo.json")
        rid = f"etheria:vfx_g_{name}"; info[name] = done[g]
        dump({"format_version": "1.10.0", "minecraft:client_entity": {"description": {"identifier": rid, "materials": {"default": mat}, "textures": {"default": f"textures/entity/guia/{tex}"}, "geometry": {"default": ident},
            "render_controllers": ["controller.render.etheria_gfx_funnel" if an == "funnel" else "controller.render.etheria_gfx"], "animations": {"live": f"animation.etheria.gfx.{an}"}, "scripts": {"animate": ["live"]}}}}, RP, f"entity/vfx_g_{name}.entity.json")
        dump(entity(rid, t), BP, f"entities/vfx_g_{name}.json")
    dump(anims(), RP, "animations/etheria_gfx.animation.json"); dump(rcs(), RP, "render_controllers/etheria_gfx.render_controllers.json")
    open(os.path.join(BP, "scripts/data/guiavfx.gen.js"), "w").write("// gerado por tools/guia_assets.py: corpos 3D das magias do guia (nome: quadriláteros)\nexport const GFX = " + json.dumps(info) + ";\n"); return info
def allycap():
    """mobs com o evento etheria:ally ganham o inverso (etheria:wild): Dominar acaba e a criatura volta a ser selvagem"""
    ids = []
    for f in sorted(glob.glob(os.path.join(BP, "entities/*.json"))):
        s = open(f, encoding="utf8").read()
        if '"etheria:ally"' not in s: continue
        e = json.loads(s); E = e["minecraft:entity"]; ev = E.get("events", {})
        if "etheria:ally" not in ev: continue
        ids.append(E["description"]["identifier"]); a = ev["etheria:ally"]; add = a.get("add", {}).get("component_groups", []); rem = a.get("remove", {}).get("component_groups", []); w = {}
        if add: w["remove"] = {"component_groups": add}
        if rem: w["add"] = {"component_groups": rem}
        if ev.get("etheria:wild") != w:
            ev["etheria:wild"] = w; ind = 1 if "\n " in s[:200] else None; open(f, "w", encoding="utf8").write(json.dumps(e, ensure_ascii=False, indent=ind, separators=None if ind else (",", ":")))
    open(os.path.join(BP, "scripts/data/allycap.gen.js"), "w").write("// gerado por tools/guia_assets.py: criaturas com o evento etheria:ally (podem servir a um jogador)\nexport const ALLY_CAPABLE = new Set(" + json.dumps(ids) + ");\n"); return len(ids)
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "guia_assets_uni.py"), encoding="utf8").read(), "guia_assets_uni.py", "exec"))   # corpos das habilidades únicas
if __name__ == "__main__":
    textures(); i = models(); print("corpos 3D:", len(i), "| quadriláteros:", sum(i.values()), "| criaturas domináveis:", allycap())
