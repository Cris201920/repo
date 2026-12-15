# 10.y - CORPOS HD DA RAÇA FERA (lobo, tigre, leão x híbrida/completa/desperta) - geometria e textura novas.
# Substitui a parte de MODELO/TEXTURA de tools/beast_species.py (que continua cuidando de animações e fiação):
#  - geometria por primitivas orientadas (dragon_kit.Geo): prismas octogonais/hexagonais para crânio, focinho, peito, coxas e
#    cauda (silhueta arredondada), mechas de pelo achatadas em leque, pernas digitígradas (coxa -> canela invertida -> metatarso
#    -> pata), mãos com dedos e garras em 2 segmentos. A postura de repouso é "assada" nas posições (ossos sem rotação), mesmo
#    esqueleto/nomes de antes (root, waist, body, fur, evo, spines, mane, head, snout, jaw, ear_*, horns, fur_h, evo_h, braços,
#    garras, itens, pernas, dedos, tail0..5) -> animações/controladores/scripts continuam valendo.
#  - textura 512 px pintada POR TEXEL em 3D: cada texel sabe o ponto do corpo que cobre -> degradê dorso escuro/barriga clara
#    contínuo entre cubos, mechas direcionais seguindo o fluxo do pelo, listras de tigre que acompanham a anatomia (anéis nos
#    membros e na cauda, faixas afinando nos flancos), olhos com íris brilhante (alfa 0 = emissivo), nariz/boca/garras em degradê,
#    oclusão ambiente pintada (amostragem contra os cubos vizinhos). Salva indexada (paleta) por beast_species.save_indexed.
# Uso: importado por tools/beast_species.py (build(sp, form) -> geo_json, imagem RGBA, n_cubos).
import math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dragon_kit as DK
from dragon_kit import nz, FACE_N, face_local, frame

TEX = 512
UP = np.array([0.0, 1.0, 0.0])

def rx(d):
    a = math.radians(d); c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(d):
    a = math.radians(d); c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(d):
    a = math.radians(d); c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def U(*v): return nz(np.array(v, float))
def A(*v): return np.array(v, float)

# ==================================================================== construtor com pilha de transformações
class Bld:
    def __init__(s, ident, seed):
        s.g = DK.Geo(ident); s.R = np.eye(3); s.t = np.zeros(3); s.st = []; s.rng = np.random.default_rng(seed); s.two = True
    def push(s, R=None, t=(0, 0, 0)):
        s.st.append((s.R, s.t)); s.t = s.R @ np.asarray(t, float) + s.t; s.R = s.R @ (np.eye(3) if R is None else R)
    def pop(s): s.R, s.t = s.st.pop()
    def P(s, p): return s.R @ np.asarray(p, float) + s.t
    def V(s, v): return s.R @ np.asarray(v, float)
    def bone(s, n, par, piv=(0, 0, 0)): s.g.bone(n, par, s.P(piv)); return n
    def Z(s, m, **k):
        z = dict(m=m, **k)
        for key in ("D", "flow"):
            if z.get(key) is not None: z[key] = nz(s.V(z[key]))
        z["lf"] = (s.R.copy(), s.t.copy())
        if "marks" in z: z["marks"] = [dict(mk, c=s.P(mk["c"])) for mk in z["marks"]]
        return z
    def box(s, bone, c, size, z, R=None, faces=None):
        M = s.R @ (np.eye(3) if R is None else R)
        return [s.g.box(bone, s.P(c), M, tuple(float(v) for v in size), dict(z), faces)]
    def tube(s, bone, a, b, rw, rh, z, dorsal=(0, 1, 0), n=8, ext=0.0, **extra):
        zz = dict(z, **extra)
        return s.g.tube(bone, s.P(a), s.P(b), rw, rh, zz, dorsal=s.V(dorsal), octa=n, ext=ext)
    def chain(s, bone, pts, rads, z, dorsal=(0, 1, 0), n=8, ext=0.25):
        out = []
        for i in range(len(pts) - 1):
            rw, rh = rads[i] if isinstance(rads[i], (tuple, list)) else (rads[i], rads[i])
            out += s.tube(bone, pts[i], pts[i + 1], rw, rh, z, dorsal, n, ext if i < len(pts) - 2 else 0.0)
        return out
    def blob(s, bone, c, r, z, R=None, n=8, cap=0.64):
        """elipsoide aproximado: prisma octogonal ao longo de Y local (meia-altura r[1]) + 2 tampas menores."""
        R = np.eye(3) if R is None else np.asarray(R, float); c = np.asarray(c, float); ax = R[:, 1]; L = r[1] * 0.7
        zz = dict(z, kind="blob")
        cubes = s.tube(bone, c - ax * L, c + ax * L, r[0], r[2], zz, dorsal=-R[:, 2], n=n)
        zb = cubes[0].zone; zb["bc"] = s.P(c); zb["bA"] = s.R @ R; zb["br"] = np.array(r, float)
        for cb in cubes: cb.zone = zb
        ch = r[1] - L
        for k in (-1, 1):
            cc = c + ax * k * (L + ch / 2 - 0.02)
            cubes.append(s.g.box(bone, s.P(cc), s.R @ R, (2 * r[0] * cap, ch + 0.04, 2 * r[2] * cap), zb))
        return cubes
    def tuft(s, bone, base, d, L, w, t, z, out=(0, 1, 0), two=True):
        two = two and s.two
        """mecha de pelo achatada (largura w, espessura t) da base para a ponta; 2 degraus afinando."""
        d = nz(np.asarray(d, float)); b = np.asarray(base, float)
        if two and L > 3.1:
            m = b + d * L * 0.58
            s.tube(bone, b, m + d * 0.15, w / 2, t / 2, z, dorsal=out, n=1, g0=0.0, g1=0.62)
            s.tube(bone, m, b + d * L, w * 0.3, t * 0.36, z, dorsal=out, n=1, g0=0.55, g1=1.0)
        else:
            s.tube(bone, b, b + d * L, w / 2, t / 2, z, dorsal=out, n=1, g0=0.0, g1=1.0)
    def ncubes(s): return len(s.g.cubes)

# ==================================================================== ruído 3D / utilidades de pintura
def hash3(i, j, k, seed=0): return DK.hash2(np.asarray(i, np.int64) + np.asarray(k, np.int64) * 7919, np.asarray(j, np.int64) - np.asarray(k, np.int64) * 104729, seed)
def noise3(p, seed=0):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    xi, yi, zi = np.floor(x), np.floor(y), np.floor(z); xf, yf, zf = x - xi, y - yi, z - zi
    u, v, w = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf), zf * zf * (3 - 2 * zf); acc = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                acc = acc + hash3(xi + dx, yi + dy, zi + dz, seed) * (u if dx else 1 - u) * (v if dy else 1 - v) * (w if dz else 1 - w)
    return acc
def sm(e0, e1, x):
    t = np.clip((np.asarray(x, float) - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def mixc(a, b, t):
    t = np.asarray(t, float); a = np.asarray(a, float); b = np.asarray(b, float)
    return a * (1 - t[..., None]) + b * t[..., None]
def rows_nz(v):
    n = np.linalg.norm(v, axis=1, keepdims=True); return v / np.maximum(n, 1e-9)
def C(c): return np.array(c, float)

class Painter:
    def __init__(s, B, pal):
        s.pal = pal; cubes = B.g.cubes
        s.CC = np.array([cb.c for cb in cubes]); s.MM = np.array([cb.M for cb in cubes]); s.HH = np.array([cb.size for cb in cubes]) / 2 + 0.01
        s.RB = np.linalg.norm(s.HH, axis=1); s.PID = np.array([id(cb.zone) for cb in cubes])
        s.PTH = np.array([min(cb.size) < 0.45 for cb in cubes])          # bigodes/fios finos não fazem sombra
        dirs = []
        for el, n in ((15, 3), (50, 4), (80, 1)):
            for k in range(n):
                a = math.radians(360 * k / n + el * 2); e = math.radians(el); dirs.append((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        s.DIRS = np.array(dirs)
    # ---------------------------------------------------------- oclusão ambiente
    def ao(s, P, N, cb):
        t1 = nz(np.cross(N, [0.37, 0.81, 0.45])); t2 = np.cross(N, t1)
        dw = s.DIRS[:, 0:1] * t1 + s.DIRS[:, 1:2] * t2 + s.DIRS[:, 2:3] * N          # (8,3)
        rad = np.array([1.1, 2.4])
        Q = P[:, None, None, :] + N * 0.12 + dw[None, None, :, :] * rad[None, :, None, None]    # (n,2,8,3)
        Q = Q.reshape(len(P), -1, 3)
        ctr = P.mean(0); fr = np.linalg.norm(P - ctr, axis=1).max() + 2.6
        own = id(cb.zone)
        cand = np.where((np.linalg.norm(s.CC - ctr, axis=1) < s.RB + fr) & (s.PID != own) & ~s.PTH)[0]
        hit = np.zeros(Q.shape[:2], bool)
        for k in cand:
            L = np.einsum("nsi,ij->nsj", Q - s.CC[k], s.MM[k])
            hit |= np.all(np.abs(L) < s.HH[k], axis=2)
        w = np.concatenate([np.full(8, 1.0), np.full(8, 0.55)])
        occ = (hit * w).sum(1) / w.sum()
        return 1 - 0.62 * np.clip(occ * 1.25, 0, 1)
    # ---------------------------------------------------------- normal suave (contínua entre os cubos de uma peça)
    @staticmethod
    def pnorm(z, P, Nf):
        if z.get("kind") == "blob":
            q = (P - z["bc"]) @ z["bA"] / z["br"]; g = (q / z["br"]) @ z["bA"].T; Np = rows_nz(g)
        elif z.get("kind") == "tube":
            r = P - z["A"]; t = r @ z["d"]; rr = r - np.outer(t, z["d"]); Np = rows_nz(rr)
            Np[np.linalg.norm(rr, axis=1) < 1e-3] = Nf
        else:
            Np = np.tile(Nf, (len(P), 1))
        return rows_nz(Np * 0.62 + Nf * 0.38)
    @staticmethod
    def tpar(z, P):
        if z.get("kind") not in ("tube", "blob"): return np.full(len(P), 0.5)
        s_ = (P - z["A"]) @ z["d"] / max(z["L"], 1e-6); g0, g1 = z.get("g0", 0.0), z.get("g1", 1.0)
        return np.clip(g0 + (g1 - g0) * s_, 0, 1)
    # ---------------------------------------------------------- mechas de pelo (padrão direcional)
    @staticmethod
    def locks(z, P, Nf, lk):
        fl = z.get("flow")
        if fl is None: fl = z.get("d", -UP)
        t1 = fl - Nf * (Nf @ fl)
        if np.linalg.norm(t1) < 0.25: t1 = np.cross(Nf, [0.3, 0.2, 0.93])
        t1 = nz(t1); t2 = np.cross(Nf, t1)
        L, W = lk
        a = P @ t1 / L; b = P @ t2 / W
        col = np.floor(b); a2 = a + DK.hash2(col, 3, 11) * 0.8; row = np.floor(a2); fa = a2 - row; fb = b - col - 0.5
        tip = 1 - 1.45 * np.abs(fb)
        inl = fa < tip
        sh = np.where(inl, -0.1 + 0.2 * np.clip(fa / np.maximum(tip, 0.2), 0, 1) + 0.06 * (0.5 - np.abs(fb)), -0.15)
        st = noise3(np.stack([a * 0.5, b * 1.8, row * 1.7], 1), 5)
        sh = sh + (st - 0.5) * 0.09 + (DK.hash2(col, row, 7) - 0.5) * 0.06
        return sh, fa
    # ---------------------------------------------------------- materiais
    def __call__(s, z, P, Nf, loc, f, cb):
        n = len(P); pal = s.pal; m = z["m"]; alpha = np.ones(n)
        Nm = s.pnorm(z, P, Nf); ao = s.ao(P, Nf, cb)
        D = z.get("D", UP); dv = np.clip(Nm @ D + z.get("tone", 0.0), -1, 1)
        if m in ("fur", "mane", "ear_in"):
            key = z.get("pal", "fur" if m != "mane" else "mane"); dk, md, lt = (C(c) for c in pal[key])
            if m == "mane":
                t = s.tpar(z, P); col = mixc(dk, md, sm(0.0, 0.55, t)); col = mixc(col, lt, sm(0.45, 1.0, t))
                col = col * (0.92 + 0.12 * dv)[:, None]
            else:
                col = np.where((dv >= 0)[:, None], mixc(md, dk, sm(0.0, 0.85, dv)), mixc(md, lt, sm(0.0, 0.8, -dv)))
            col = col * (0.95 + 0.1 * noise3(P * 0.12, 2))[:, None]
            lk = z.get("lk", (2.4, 1.5))
            sh, fa = s.locks(z, P, Nf, lk)
            col = col * (1 + sh * z.get("lks", 1.0 if pal.get("longfur") else 0.7))[:, None]
            if m == "ear_in":
                col = C(pal["ear_in"]) * (0.92 + 0.12 * noise3(P * 0.8, 4) + 0.5 * np.clip(sh, -0.2, 0.2))[:, None]
            st = z.get("stripes")
            if st is not None and pal.get("stripe") is not None:
                if st.get("tube"): c0 = s.tpar(z, P) * z.get("L", 1.0) + st.get("off", 0.0)
                else:
                    R_, t_ = z["lf"]; c0 = (P - t_) @ (R_ @ np.asarray(st["ax"], float))
                arg = c0 / st["per"] + st.get("warp", 0.35) * (noise3(P * 0.22, 21) - 0.5) * 2 + st.get("ph", 0.0)
                g = 0.5 + 0.5 * np.cos(2 * np.pi * arg) + (fa - 0.5) * 0.16 + (noise3(P * 0.9, 23) - 0.5) * 0.16
                dvm = st.get("dvmin", -0.45); w = st.get("w", 0.34) * np.clip((dv - dvm) / (1 - dvm), 0, 1) ** 0.7
                w = w * sm(0.18, 0.42, noise3(P * 0.3, 29) + st.get("cover", 0.15))
                msk = g > 1 - w
                scol = C(pal["stripe"])
                col = np.where(msk[:, None], scol * (0.85 + 0.25 * np.clip(fa, 0, 1))[:, None], col)
                if pal.get("stripe_glow"):
                    core = (g > 1 - w * 0.25) & (dv > 0.05)
                    col = np.where((msk & core)[:, None], C(pal["stripe_glow"]), col); alpha = np.where(msk & core, 0.0, alpha)
            if z.get("solid") is not None:
                col = C(pal[z["solid"]]) * (0.9 + 0.2 * np.clip(fa, 0, 1))[:, None] * (1 + sh * 0.5)[:, None]
            for mk in z.get("marks", []):
                d = np.linalg.norm((P - mk["c"]) * mk.get("sc", 1.0), axis=1) / mk["r"]
                a = mk.get("k", 1.0) * sm(1.0, 0.65, d + (noise3(P * 1.7, 31) - 0.5) * 0.35)
                mc = C(pal[mk["col"]][2] if isinstance(pal.get(mk["col"]), (tuple, list)) and len(pal[mk["col"]]) == 3 and isinstance(pal[mk["col"]][0], (tuple, list)) else (pal[mk["col"]] if isinstance(mk["col"], str) else mk["col"]))
                col = mixc(col, mc * (1 + sh * 0.6)[:, None], a)
            if z.get("runes") and pal.get("rune"):
                r = noise3(P * 0.36, 41); line = (np.abs(r - 0.5) < 0.022) & (dv > -0.1)
                col = np.where(line[:, None], C(pal["rune"]), col); alpha = np.where(line, 0.0, alpha)
            if m == "mane" and pal.get("mane_glow"):
                t = s.tpar(z, P); gl = (t > 0.78) & (noise3(P * 0.9, 51) + (t - 0.78) * 1.6 > 0.6)
                col = np.where(gl[:, None], mixc(C(pal["mane_glow"][0]), C(pal["mane_glow"][1]), sm(0.68, 1.0, t)), col); alpha = np.where(gl, 0.0, alpha)
        elif m in ("claw", "tooth", "horn", "bone"):
            b0, b1 = (C(c) for c in pal[m]); t = s.tpar(z, P)
            col = mixc(b0, b1, t ** 0.8) * (0.9 + 0.16 * np.clip(Nm @ UP, -1, 1) * 0.5 + 0.1 * noise3(P * 2.5, 61))[:, None]
            if m == "horn": col = col * (0.88 + 0.12 * (np.sin(t * 40) > 0))[:, None]
        elif m == "eye":
            col, alpha = s.eye(z, P, loc, f, cb)
        elif m == "nose":
            col = C(pal["nose"]) * (0.86 + 0.26 * noise3(P * 3.0, 71))[:, None]
            if f == "up": col = col * 1.45
            if f == "north":
                sx, sy = cb.size[0], cb.size[1]
                for sgn in (-1, 1):
                    d = np.hypot((loc[:, 0] - sgn * 0.26 * sx) / (0.11 * sx), (loc[:, 1] + 0.12 * sy) / (0.17 * sy))
                    col = np.where((d < 1)[:, None], col * 0.35, col)
                col = np.where((loc[:, 1] > 0.25 * sy)[:, None], col * 1.35, col)
        elif m in ("mouth", "tongue", "lip", "pad", "skin", "whisker"):
            col = C(pal[m]) * (0.88 + 0.22 * noise3(P * 2.2, 81))[:, None]
            if m == "mouth": col = col * (0.75 + 0.3 * (np.sin(P @ (z.get("d", UP)) * 5.0) > 0))[:, None]
        elif m == "gold":
            g0, g1 = C(pal["gold"][0]), C(pal["gold"][1]); col = mixc(g1, g0, sm(-0.4, 0.8, Nm @ UP)) * (0.92 + 0.12 * noise3(P * 2, 91))[:, None]
        elif m == "crystal":
            c0, c1 = C(pal["crystal"][0]), C(pal["crystal"][1]); t = s.tpar(z, P)
            fk = {"north": 1.0, "south": 0.8, "east": 0.88, "west": 0.72, "up": 1.12, "down": 0.65}[f]
            col = mixc(c0, c1, t) * fk; alpha = np.zeros(n)
        elif m == "plate":
            col = C(pal["plate"]) * (0.85 + 0.25 * noise3(P * 1.5, 93))[:, None]
            if f in ("north", "south", "east", "west"):
                hx = cb.size[0 if f in ("north", "south") else 2] / 2; hy = cb.size[1] / 2
                e = np.minimum(hx - np.abs(loc[:, 0 if f in ("north", "south") else 2]), hy - np.abs(loc[:, 1])) < 0.35
                col = np.where(e[:, None], C(pal["stripe_glow"] or pal["plate"]), col); alpha = np.where(e, 0.0, alpha)
        else:
            col = np.tile(C((255, 0, 255)), (n, 1))
        if m not in ("eye", "crystal"):
            col = col * (0.95 + 0.07 * (Nm @ UP))[:, None] * ao[:, None]
        else:
            col = col * (0.7 + 0.3 * ao)[:, None]
        out = np.concatenate([np.clip(col / 255, 0, 1), alpha[:, None]], 1)
        return out
    def eye(s, z, P, loc, f, cb):
        pal = s.pal; n = len(P); lid = C(pal["lid"])
        if f != "north": return np.tile(lid, (n, 1)) * 0.9, np.ones(n)
        sx, sy = cb.size[0], cb.size[1]; x, y = loc[:, 0], loc[:, 1]; u = x / (sx / 2); v = y / (sy / 2); sd = z.get("sd", 1)
        yc = sd * 0.24 * u; hh = 0.95 * np.clip(1 - u * u, 0, 1) ** 0.5
        inA = np.abs(v - yc) < hh - 0.16
        ri = min(sx * 0.5, sy * 0.62); d = np.hypot(x - sd * 0.06 * sx, y) / ri
        core, rim = C(pal["eye"][0]), C(pal["eye"][1])
        ang = np.arctan2(y, x); streak = 0.9 + 0.2 * (np.sin(ang * 9) > 0)
        col = mixc(core, rim, sm(0.15, 1.05, d)) * streak[:, None]
        if z.get("slit"): pup = (np.abs(x - sd * 0.06 * sx) < ri * 0.2 * np.clip(1 - (y / ri) ** 2, 0.15, 1)) & (d < 0.98)
        else: pup = d < 0.36
        col = np.where(pup[:, None], C((10, 8, 10)), col)
        hl = np.hypot(x - sd * 0.06 * sx + ri * 0.32, y - ri * 0.34) < ri * 0.24
        col = np.where(hl[:, None], C((255, 252, 236)), col)
        col = np.where(inA[:, None], col, lid)
        alpha = np.where(inA & ~pup, 0.0, 1.0)
        return col, alpha

# ==================================================================== paletas
def P3(d, m, l): return (d, m, l)
PAL = {
    "lobo": {
        "fera": dict(longfur=True, fur=P3((70, 64, 58), (134, 126, 114), (226, 216, 196)), mane=P3((60, 56, 52), (128, 120, 108), (214, 204, 184)),
                     claw=((34, 30, 30), (186, 178, 166)), tooth=((214, 204, 178), (252, 250, 242)), horn=((60, 60, 70), (220, 230, 255)), bone=((200, 190, 170), (240, 236, 224)),
                     nose=(30, 27, 29), lip=(40, 36, 38), mouth=(120, 44, 52), tongue=(206, 104, 118), pad=(46, 40, 42), skin=(52, 46, 46), whisker=(236, 234, 228),
                     ear_in=(150, 112, 108), lid=(30, 26, 26), eye=((255, 214, 92), (206, 112, 18)), gold=((255, 226, 120), (170, 110, 30)), stripe=None),
        "rei": dict(longfur=True, fur=P3((64, 64, 72), (112, 112, 120), (206, 204, 198)), mane=P3((28, 28, 34), (84, 84, 92), (196, 194, 190)),
                    claw=((22, 20, 22), (170, 166, 160)), tooth=((214, 204, 178), (252, 250, 242)), horn=((60, 60, 70), (220, 230, 255)), bone=((200, 190, 170), (240, 236, 224)),
                    nose=(34, 32, 36), lip=(40, 38, 42), mouth=(110, 32, 42), tongue=(196, 92, 108), pad=(36, 32, 36), skin=(40, 36, 40), whisker=(230, 230, 226),
                    ear_in=(104, 82, 86), lid=(20, 18, 20), eye=((255, 232, 96), (222, 120, 10)), gold=((255, 226, 120), (170, 110, 30)), stripe=None),
        "real": dict(longfur=True, fur=P3((84, 100, 146), (180, 192, 218), (244, 247, 255)), mane=P3((110, 126, 170), (200, 210, 232), (250, 252, 255)),
                     claw=((50, 80, 150), (226, 244, 255)), tooth=((220, 228, 240), (255, 255, 255)), horn=((120, 200, 255), (245, 252, 255)), bone=((200, 210, 235), (245, 248, 255)),
                     nose=(34, 38, 60), lip=(46, 52, 80), mouth=(56, 30, 80), tongue=(170, 120, 200), pad=(44, 50, 78), skin=(60, 66, 96), whisker=(240, 246, 255),
                     ear_in=(140, 150, 200), lid=(28, 32, 54), eye=((170, 245, 255), (40, 150, 255)), crystal=((70, 150, 255), (235, 252, 255)), rune=(130, 225, 255),
                     gold=((235, 245, 255), (110, 140, 200)), stripe=None),
    },
    "tigre": {
        "fera": dict(fur=P3((178, 86, 22), (226, 132, 42), (248, 240, 224)), mane=P3((200, 110, 34), (236, 214, 184), (250, 246, 236)), stripe=(28, 18, 14),
                     claw=((120, 104, 90), (246, 240, 226)), tooth=((226, 214, 186), (255, 252, 244)), horn=((40, 30, 30), (200, 170, 240)), bone=((220, 208, 184), (246, 240, 226)),
                     nose=(178, 102, 104), lip=(36, 24, 22), mouth=(126, 40, 50), tongue=(214, 112, 124), pad=(64, 40, 38), skin=(70, 44, 40), whisker=(250, 250, 246),
                     ear_in=(230, 200, 186), lid=(26, 18, 14), eye=((214, 244, 110), (110, 170, 30)), gold=((255, 226, 120), (170, 110, 30))),
        "rei": dict(fur=P3((168, 70, 14), (232, 124, 32), (250, 244, 230)), mane=P3((190, 96, 26), (238, 216, 186), (252, 248, 240)), stripe=(20, 13, 10),
                    claw=((110, 92, 80), (248, 242, 228)), tooth=((226, 214, 186), (255, 252, 244)), horn=((40, 30, 30), (200, 170, 240)), bone=((220, 208, 184), (246, 240, 226)),
                    nose=(170, 92, 96), lip=(30, 20, 18), mouth=(118, 32, 44), tongue=(206, 102, 116), pad=(56, 34, 32), skin=(62, 38, 34), whisker=(250, 250, 246),
                    ear_in=(230, 196, 180), lid=(22, 14, 10), eye=((255, 228, 80), (226, 126, 12)), gold=((255, 226, 120), (170, 110, 30))),
        "real": dict(fur=P3((16, 14, 22), (46, 40, 58), (164, 154, 188)), mane=P3((30, 26, 40), (120, 110, 146), (190, 182, 214)), stripe=(10, 6, 16), stripe_glow=(160, 100, 255),
                     claw=((60, 30, 110), (236, 220, 255)), tooth=((214, 206, 232), (250, 248, 255)), horn=((20, 16, 26), (190, 140, 255)), bone=((140, 120, 180), (230, 220, 250)),
                     nose=(40, 30, 50), lip=(14, 10, 18), mouth=(70, 16, 70), tongue=(150, 70, 150), pad=(24, 18, 30), skin=(26, 20, 32), whisker=(220, 200, 255),
                     ear_in=(96, 76, 120), lid=(10, 6, 14), eye=((240, 180, 255), (150, 60, 255)), plate=(30, 24, 40), gold=((230, 200, 255), (110, 60, 180))),
    },
    "leao": {
        "fera": dict(fur=P3((146, 96, 48), (196, 146, 84), (238, 218, 176)), mane=P3((92, 56, 28), (150, 98, 50), (200, 150, 88)),
                     claw=((70, 56, 46), (240, 232, 214)), tooth=((226, 214, 186), (255, 252, 244)), horn=((70, 50, 40), (230, 214, 180)), bone=((220, 208, 184), (246, 240, 226)),
                     nose=(56, 36, 34), lip=(44, 28, 24), mouth=(126, 40, 48), tongue=(210, 110, 118), pad=(58, 40, 36), skin=(66, 46, 40), whisker=(246, 240, 228),
                     ear_in=(206, 160, 136), lid=(34, 22, 16), eye=((255, 214, 70), (206, 124, 20)), gold=((255, 226, 120), (170, 110, 30)), stripe=None, tuft=(70, 42, 24)),
        "rei": dict(fur=P3((170, 114, 48), (220, 168, 90), (248, 230, 188)), mane=P3((70, 38, 20), (132, 78, 34), (196, 134, 62)),
                    claw=((70, 56, 46), (246, 240, 224)), tooth=((226, 214, 186), (255, 252, 244)), horn=((70, 50, 40), (230, 214, 180)), bone=((220, 208, 184), (246, 240, 226)),
                    nose=(50, 32, 30), lip=(40, 26, 22), mouth=(126, 34, 44), tongue=(210, 106, 116), pad=(54, 36, 32), skin=(60, 42, 36), whisker=(250, 246, 234),
                    ear_in=(210, 162, 136), lid=(30, 20, 14), eye=((255, 230, 90), (214, 132, 22)), gold=((255, 228, 120), (176, 116, 30)), stripe=None, tuft=(60, 34, 18)),
        "real": dict(fur=P3((104, 40, 26), (166, 78, 42), (226, 170, 122)), mane=P3((44, 14, 12), (104, 28, 20), (170, 60, 30)), mane_glow=((255, 210, 90), (255, 110, 30)),
                     claw=((40, 26, 24), (238, 228, 200)), tooth=((230, 220, 196), (255, 252, 240)), horn=((56, 36, 32), (236, 216, 178)), bone=((210, 196, 168), (246, 240, 224)),
                     nose=(30, 16, 16), lip=(30, 14, 14), mouth=(90, 14, 20), tongue=(180, 70, 80), pad=(36, 20, 20), skin=(44, 24, 22), whisker=(240, 220, 200),
                     ear_in=(170, 100, 90), lid=(20, 8, 8), eye=((255, 120, 60), (210, 30, 14)), gold=((255, 212, 110), (190, 96, 30)), stripe=None, tuft=(50, 16, 12)),
    },
}
for sp in PAL:
    for fm in PAL[sp]: PAL[sp][fm].setdefault("stripe_glow", None)

# ==================================================================== proporções (unidades de modelo; frente = -Z)
PRM = {
    "lobo": {
        "fera": dict(longfur=True, hip=12.6, hipx=2.7, lean=16, spine=13.2, chest=(4.7, 3.7), waist=(3.0, 2.5), pelvis=(3.5, 2.8), sh=5.3, neck=(2.6, 2.1, 32), hk=1.0, hp=6,
                     arm=(6.4, 6.8, 1.55, 1.55, 1.0), leg=(6.6, 5.6, 2.35, 1.45, 1.0), paw=(3.0, 1.4, 3.8), tail=(2.6, 1.0), claw=0.8, fur=0.6, fang=0.8),
        "rei": dict(hip=13.4, hipx=3.3, lean=30, spine=15.0, chest=(6.4, 4.9), waist=(3.7, 3.1), pelvis=(4.2, 3.4), sh=7.0, neck=(3.3, 2.8, 26), hk=1.16, hp=8,
                    arm=(7.6, 8.2, 2.05, 2.1, 1.2), leg=(7.2, 6.0, 2.9, 1.75, 1.15), paw=(3.6, 1.6, 4.4), tail=(3.0, 1.2), claw=1.15, fur=1.0, fang=1.0),
        "real": dict(hip=14.4, hipx=4.0, lean=34, spine=16.6, chest=(8.7, 6.3), waist=(4.8, 3.9), pelvis=(5.2, 4.1), sh=9.1, neck=(3.7, 3.2, 24), hk=1.3, hp=8,
                     arm=(8.6, 9.2, 2.8, 2.85, 1.4), leg=(7.8, 6.4, 3.75, 2.2, 1.35), paw=(4.1, 1.8, 5.0), tail=(3.4, 1.35), claw=1.45, fur=1.2, fang=1.2),
    },
    "tigre": {
        "fera": dict(hip=12.2, hipx=2.8, lean=12, spine=12.8, chest=(5.0, 3.5), waist=(3.4, 2.6), pelvis=(3.7, 2.9), sh=5.6, neck=(2.0, 2.3, 34), hk=1.0, hp=4,
                     arm=(6.0, 6.2, 1.75, 1.8, 1.05), leg=(6.4, 5.4, 2.55, 1.6, 1.05), paw=(3.3, 1.5, 3.8), tail=(3.6, 0.85), claw=0.8, fur=0.4, fang=1.0),
        "rei": dict(hip=13.2, hipx=3.4, lean=20, spine=14.6, chest=(7.2, 4.6), waist=(4.2, 3.3), pelvis=(4.5, 3.5), sh=7.6, neck=(2.4, 3.0, 28), hk=1.18, hp=6,
                    arm=(7.0, 7.4, 2.45, 2.55, 1.25), leg=(7.0, 5.8, 3.2, 1.95, 1.2), paw=(4.0, 1.7, 4.4), tail=(4.2, 1.05), claw=1.1, fur=0.6, fang=1.5),
        "real": dict(hip=14.0, hipx=4.1, lean=24, spine=15.8, chest=(9.3, 5.9), waist=(5.0, 4.0), pelvis=(5.4, 4.2), sh=9.5, neck=(2.6, 3.4, 26), hk=1.3, hp=7,
                     arm=(7.8, 8.2, 3.1, 3.2, 1.45), leg=(7.6, 6.2, 3.95, 2.35, 1.35), paw=(4.6, 1.9, 5.0), tail=(4.6, 1.2), claw=1.4, fur=0.7, fang=1.9),
    },
    "leao": {
        "fera": dict(hip=12.4, hipx=2.8, lean=14, spine=13.0, chest=(5.0, 3.6), waist=(3.3, 2.6), pelvis=(3.6, 2.9), sh=5.6, neck=(2.2, 2.3, 32), hk=1.0, hp=5,
                     arm=(6.2, 6.4, 1.7, 1.75, 1.05), leg=(6.5, 5.5, 2.5, 1.55, 1.05), paw=(3.2, 1.5, 3.8), tail=(3.2, 0.85), claw=0.8, fur=0.5, fang=0.9),
        "rei": dict(hip=13.4, hipx=3.4, lean=20, spine=14.8, chest=(7.0, 4.8), waist=(4.1, 3.3), pelvis=(4.4, 3.5), sh=7.4, neck=(2.6, 3.0, 28), hk=1.2, hp=6,
                    arm=(7.2, 7.6, 2.4, 2.5, 1.25), leg=(7.1, 5.9, 3.15, 1.9, 1.2), paw=(3.9, 1.7, 4.4), tail=(3.8, 1.0), claw=1.1, fur=1.0, fang=1.1),
        "real": dict(hip=14.2, hipx=4.1, lean=26, spine=16.2, chest=(9.1, 6.1), waist=(4.9, 4.0), pelvis=(5.3, 4.2), sh=9.3, neck=(2.8, 3.4, 26), hk=1.32, hp=8,
                     arm=(8.0, 8.6, 3.1, 3.2, 1.45), leg=(7.7, 6.3, 3.95, 2.35, 1.35), paw=(4.6, 1.9, 5.0), tail=(4.2, 1.2), claw=1.45, fur=1.2, fang=1.4),
    },
}

# ==================================================================== cabeças (coordenadas locais da cabeça: +y cima, -z frente)
def ears_pointed(B, k, zf, zin, dark, tall, X):
    for s, nm in ((1, "ear_l"), (-1, "ear_r")):
        base = A(s * 1.85, 4.2, -1.6) * k
        B.bone(nm, "head", base)
        B.push(rz(s * -14) @ rx(-12), base)
        steps = [(2.7, 2.3, 1.05), (1.95, 1.9, 0.95), (1.2, 1.6, 0.85), (0.55, 1.0, 0.7)]
        y = 0.0
        for i, (w, h, d) in enumerate(steps):
            hh = h * k * tall
            B.box(nm, (0, y + hh / 2 - 0.12 * k, 0.04 * i * k), (w * k, hh + 0.24 * k, d * k), zf if i < 2 else dark)
            y += hh * 0.92
        B.box(nm, (0, y * 0.25, -0.5 * k), (1.7 * k, y * 0.4, 0.1 * k), zin)
        B.box(nm, (0, y * 0.56, -0.44 * k), (0.95 * k, y * 0.3, 0.1 * k), zin)
        B.tuft(nm, (0, 0.2 * k, -0.45 * k), (0, 1, -0.25), 2.2 * k, 1.2 * k, 0.3 * k, zin, out=(0, 0, -1))
        if X:
            B.tube(nm, (0, y * 0.97, 0.3 * k), (0, y + 1.4 * k, 0.5 * k), 0.3 * k, 0.3 * k, B.Z("crystal"), n=1)
        B.pop()

def ears_round(B, k, zf, zin, zback, X, at=(2.3, 4.0, -1.4), size=1.0):
    for s, nm in ((1, "ear_l"), (-1, "ear_r")):
        base = A(s * at[0], at[1], at[2]) * k
        B.bone(nm, "head", base)
        B.push(rz(s * -22) @ rx(-8), base)
        q = k * size
        B.box(nm, (0, 0.8 * q, 0), (2.5 * q, 1.9 * q, 0.9 * q), zback)
        B.box(nm, (0, 1.95 * q, 0.02), (1.7 * q, 0.75 * q, 0.8 * q), zback)
        B.box(nm, (0, 1.05 * q, -0.47 * q), (1.7 * q, 1.5 * q, 0.1 * q), zin)
        B.tuft(nm, (0, 0.3 * q, -0.4 * q), (0, 1, -0.2), 1.6 * q, 1.1 * q, 0.25 * q, zin, out=(0, 0, -1), two=False)
        B.pop()

def head_wolf(B, k, form, pk):
    F, K, X = form == "fera", form == "rei", form == "real"
    marks = [dict(c=A(s * 1.3, 3.75, -5.1) * k, r=0.75 * k, col="brow", k=0.9) for s in (-1, 1)] + \
            [dict(c=A(s * 2.0, 0.9, -5.0) * k, r=1.6 * k, col="cheek", k=0.85) for s in (-1, 1)]
    zf = B.Z("fur", D=(0, 1, 0.15), flow=(0, -0.1, 1), lk=(1.6 * k, 1.1 * k), marks=marks)
    zdark = B.Z("fur", D=(0, 1, 0), flow=(0, 0.2, 1), lk=(1.4 * k, 0.9 * k), tone=0.55)
    zl = B.Z("fur", D=(0, 1, 0), flow=(0, 0, 1), lk=(1.3 * k, 0.9 * k), tone=-0.75)
    q = lambda *v: A(*v) * k
    B.blob("head", q(0, 2.35, -2.3), (2.85 * k, 3.0 * k, 2.55 * k), zf, R=rx(90))                    # crânio (prisma ao longo de z)
    B.box("head", q(0, 3.65, -4.55), q(4.6, 1.05, 1.5), zdark, R=rx(-18))                            # arcada da sobrancelha
    for s in (-1, 1):
        B.tube("head", q(s * 2.05, 1.5, -1.6), q(s * 1.85, 1.15, -4.9), 1.25 * k, 1.15 * k, zl, n=6)  # maçãs do rosto
        B.box("head", q(s * 1.55, 2.62, -5.02), q(1.85, 1.05, 0.34), B.Z("eye", sd=s, dens=2.6), R=ry(s * 24) @ rz(s * -9))
    B.bone("snout", "head", q(0, 1.6, -4.4))
    zm = B.Z("fur", D=(0, 1, 0), flow=(0, 0.05, 1), lk=(1.3 * k, 0.8 * k), marks=[dict(c=q(0, 0.2, -8.0), r=2.2 * k, col="cheek", k=0.8)])
    B.tube("snout", q(0, 1.55, -4.0), q(0, 1.3, -7.7), 1.8 * k, 1.45 * k, zm, n=6)
    B.tube("snout", q(0, 1.22, -7.3), q(0, 1.0, -10.3), 1.42 * k, 1.16 * k, zm, n=6)
    B.box("snout", q(0, 2.6, -7.1), q(1.5, 0.55, 5.6), zdark, R=rx(-4))                                # cana nasal (escura)
    B.box("snout", q(0, 1.62, -10.4), q(1.4, 0.9, 0.9), B.Z("nose", dens=2.0))
    B.box("snout", q(0, 2.05, -10.15), q(1.1, 0.34, 0.9), B.Z("nose", dens=2.0))
    zlip = B.Z("lip")
    for s in (-1, 1):
        B.box("snout", q(s * 1.16, 0.08, -7.4), q(0.26, 0.36, 4.4), zlip)
        for i, z in enumerate((-9.6, -8.6, -7.6, -6.6)):
            B.box("snout", q(s * 1.02, -0.2, z), q(0.42, 0.55, 0.5), B.Z("tooth"))
        fl = 1.25 * pk["fang"] * k
        B.tube("snout", q(s * 1.05, 0.25, -9.15), q(s * 1.12, 0.0, -9.3) - A(0, fl, 0), 0.3 * k, 0.32 * k, B.Z("tooth"), n=1)
    B.box("snout", q(0, -0.15, -10.0), q(1.3, 0.45, 0.4), B.Z("tooth"))
    B.bone("jaw", "snout", q(0, 0.35, -3.8))
    zj = B.Z("fur", D=(0, 1, 0), flow=(0, 0, 1), lk=(1.2 * k, 0.8 * k), tone=-0.6)
    B.tube("jaw", q(0, -0.05, -3.9), q(0, -0.2, -9.7), 1.3 * k, 0.68 * k, zj, n=1)
    B.box("jaw", q(0, 0.42, -6.8), q(1.5, 0.2, 5.0), B.Z("mouth"))
    B.box("jaw", q(0, 0.56, -7.2), q(1.0, 0.16, 3.4), B.Z("tongue"))
    for s in (-1, 1):
        for z in (-9.0, -7.8):
            B.box("jaw", q(s * 0.92, 0.82, z), q(0.36, 0.45, 0.42), B.Z("tooth"))
        B.tube("jaw", q(s * 0.95, 0.5, -8.75), q(s * 1.0, 0.5, -8.85) + A(0, 0.9 * pk["fang"] * k, 0), 0.26 * k, 0.26 * k, B.Z("tooth"), n=1)
    zin = B.Z("ear_in", D=(0, 0, -1), flow=(0, 1, 0), lk=(0.9 * k, 0.45 * k))
    ears_pointed(B, k, B.Z("fur", D=(0, 0, 1), flow=(0, 1, 0), lk=(1.6 * k, 1.4 * k), tone=0.2, lks=0.6), zin,
                 B.Z("fur", D=(0, 0, 1), flow=(0, 1, 0), lk=(1.4 * k, 1.3 * k), tone=0.7, lks=0.6), 1.0 if F else 1.12, X)
    B.bone("fur_h", "head", q(0, 2.2, -2.0)); B.bone("horns", "head", q(0, 5.0, -2.0)); B.bone("evo_h", "fur_h", q(0, 5.0, -3.0))
    zr = B.Z("fur", D=(0, 1, 0.4), lk=(1.3 * k, 0.8 * k), tone=-0.35)
    n_ = 4 if K else 3
    for s in (-1, 1):                                   # bochechas de pelo varridas para trás
        for i in range(n_):
            B.tuft("fur_h", q(s * 2.45, 0.5 + i * 0.8, -3.2 + i * 0.3), (s * 0.42, -0.45 + i * 0.12, 1), (2.0 + 0.4 * i) * k * (0.9 if F else 1.05), 1.5 * k, 0.45 * k, zr, out=(s, 0.2, 0))
    for x in (-0.9, 0.9):
        B.tuft("fur_h", q(x, 4.9, -1.0), (x * 0.3, 0.55, 1), 2.6 * k, 1.3 * k, 0.45 * k, zdark, out=(0, 1, 0))
    if X:                                               # chifres lunares em crescente (brilham)
        for s in (-1, 1):
            pts = [q(s * 1.4, 4.6, -3.2), q(s * 2.6, 6.4, -3.6), q(s * 3.0, 8.4, -2.6), q(s * 2.4, 9.9, -0.8)]
            for i in range(3): B.tube("horns", pts[i], pts[i + 1], (0.55 - 0.12 * i) * k, (0.55 - 0.12 * i) * k, B.Z("crystal"), n=1, g0=i / 3, g1=(i + 1) / 3)
    return dict(top=q(0, 5.0, -2.0))

def head_cat(B, k, form, pk, lion):
    F, K, X = form == "fera", form == "rei", form == "real"
    q = lambda *v: A(*v) * k
    if lion:
        marks = [dict(c=q(s * 1.35, 3.85, -5.2), r=0.7 * k, col="cheek", k=0.7) for s in (-1, 1)]
        stripes = None
    else:
        marks = [dict(c=q(s * 1.35, 3.95, -5.15), r=0.85 * k, col="cheek", k=1.0) for s in (-1, 1)] + \
                [dict(c=q(s * 2.3, 1.6, -4.4), r=1.6 * k, col="cheek", k=0.9) for s in (-1, 1)]
        stripes = dict(ax=(1, 0, 0), per=0.95 * k, w=0.34, warp=0.25, dvmin=0.25, cover=0.25)
    zf = B.Z("fur", D=(0, 1, 0.1), flow=(0, 0.1, 1), lk=(1.3 * k, 0.85 * k), marks=marks, stripes=stripes)
    zl = B.Z("fur", D=(0, 1, 0), flow=(0, -0.2, 1), lk=(1.2 * k, 0.8 * k), tone=-0.8)
    zcheek = B.Z("fur", D=(0, 1, 0), flow=(0, -0.3, 1), lk=(1.2 * k, 0.8 * k), tone=-0.45,
                 stripes=None if lion else dict(ax=(0, 1, 0.45), per=1.15 * k, w=0.32, warp=0.3, dvmin=-0.9, cover=0.3))
    B.blob("head", q(0, 2.55, -2.3), (3.3 * k, 3.0 * k, 2.85 * k), zf, R=rx(90))
    B.box("head", q(0, 3.75, -4.75), q(4.4, 0.9, 1.3), zf, R=rx(-14))
    for s in (-1, 1):
        B.tube("head", q(s * 2.45, 1.75, -1.4), q(s * 2.2, 1.35, -4.7), 1.55 * k, 1.35 * k, zcheek, n=6)
        B.box("head", q(s * 1.5, 2.95, -5.15), q(1.75, 1.0, 0.34), B.Z("eye", sd=s, dens=2.6, slit=True), R=ry(s * 22) @ rz(s * -12))
    B.bone("snout", "head", q(0, 1.7, -4.6))
    ml = 1.0 if not lion else 1.2
    zb = B.Z("fur", D=(0, 1, 0), flow=(0, 0.1, 1), lk=(1.1 * k, 0.7 * k), tone=0.15 if not lion else 0.1)
    B.tube("snout", q(0, 2.45, -4.3), q(0, 2.1, -4.3 - 2.6 * ml), 1.25 * k, 0.95 * k, zb, n=6)                         # ponte do nariz
    zp = B.Z("fur", D=(0, 1, 0), flow=(0, -0.3, 1), lk=(0.9 * k, 0.6 * k), tone=-0.9,
             marks=[dict(c=q(s * 1.3, 1.35 + j * 0.5, -6.0 - i * 0.6 * ml), r=0.2 * k, col=(40, 28, 24), k=1.0) for s in (-1, 1) for i in range(3) for j in range(2)])
    for s in (-1, 1):
        B.tube("snout", q(s * 0.95, 1.2, -4.8), q(s * 0.9, 1.05, -4.8 - 2.5 * ml), 1.15 * k, 1.0 * k, zp, n=6)              # almofadas dos bigodes
        for j in range(3):
            B.tube("snout", q(s * 1.6, 1.0 + j * 0.42, -5.9 * ml), q(s * 5.6, 1.6 + j * 0.65 - 0.9, -4.6), 0.07 * k, 0.07 * k, B.Z("whisker"), n=1)
    nz_ = -4.3 - 2.6 * ml - 0.2
    B.box("snout", q(0, 2.12, nz_), q(1.3 if not lion else 1.75, 0.72, 0.7), B.Z("nose", dens=2.0))
    B.box("snout", q(0, 2.5, nz_ + 0.35), q(0.9 if not lion else 1.2, 0.35, 0.8), B.Z("fur", D=(0, 1, 0), lk=(1, 0.7), tone=0.2))
    B.box("snout", q(0, 1.55, nz_ + 0.05), q(0.28, 0.75, 0.22), B.Z("lip"))
    fl = (1.3 if F else 2.4 if K else 3.0) * pk["fang"] * k / (1.5 if not lion else 1.0)
    if lion: fl = 1.6 * pk["fang"] * k
    zt = B.Z("tooth")
    for s in (-1, 1):
        fx = s * 0.85
        B.tube("snout", q(fx, 0.55, -6.3 * ml), q(fx, 0.55, -6.35 * ml) - A(0, fl * 0.6, 0), 0.34 * k, 0.3 * k, zt, n=1, g0=0, g1=0.6)
        B.tube("snout", q(fx, 0.55, -6.35 * ml) - A(0, fl * 0.55, 0), q(fx * 1.02, 0.55, -6.2 * ml) - A(0, fl, 0), 0.24 * k, 0.22 * k, zt, n=1, g0=0.55, g1=1)
        B.box("snout", q(s * 0.4, 0.3, -6.55 * ml), q(0.34, 0.45, 0.34), zt)
    B.bone("jaw", "snout", q(0, 0.4, -3.9))
    zj = B.Z("fur", D=(0, 1, 0), flow=(0, 0, 1), lk=(1.0 * k, 0.7 * k), tone=-0.85)
    B.tube("jaw", q(0, 0.05, -4.0), q(0, -0.1, -6.6 * ml), 1.35 * k, 0.66 * k, zj, n=1)
    B.box("jaw", q(0, -0.4, -5.9 * ml), q(1.4, 0.6, 1.5), zj)
    B.box("jaw", q(0, 0.5, -5.0 * ml), q(1.6, 0.2, 2.1 * ml), B.Z("mouth"))
    B.box("jaw", q(0, 0.62, -5.1 * ml), q(1.0, 0.16, 1.6 * ml), B.Z("tongue"))
    for s in (-1, 1):
        B.tube("jaw", q(s * 0.85, 0.5, -6.1 * ml), q(s * 0.88, 0.5, -6.15 * ml) + A(0, 0.9 * k, 0), 0.24 * k, 0.24 * k, zt, n=1)
        B.box("jaw", q(s * 0.9, 0.8, -5.2 * ml), q(0.32, 0.4, 0.36), zt)
    zin = B.Z("ear_in", D=(0, 0, -1), flow=(0, 1, 0), lk=(0.8 * k, 0.45 * k))
    zback = B.Z("fur", D=(0, 0, 1), flow=(0, 1, 0), lk=(0.9 * k, 0.6 * k), tone=0.6 if not lion else 0.3,
                marks=[] if lion else [dict(c=q(s * 2.6, 4.9, -0.9), r=0.75 * k, col="cheek", k=1.0) for s in (-1, 1)])
    ears_round(B, k, zf, zin, zback, X, at=(2.35, 4.4, -1.3) if not lion else (2.4, 4.6, -1.1), size=1.0 if not lion else 0.85)
    B.bone("fur_h", "head", q(0, 2.2, -1.6)); B.bone("horns", "head", q(0, 5.0, -2.0)); B.bone("evo_h", "fur_h", q(0, 5.0, -3.0))
    if not lion:                                         # suíças laterais (costeletas brancas)
        zr = B.Z("fur", D=(0, 1, 0), lk=(1.1 * k, 0.7 * k), tone=-0.7)
        for s in (-1, 1):
            for i in range(3 if F else 4):
                B.tuft("fur_h", q(s * 2.9, 0.5 + i * 0.75, -2.8 + i * 0.25), (s * 0.55, -0.5 + i * 0.2, 0.8), (2.2 + 0.4 * i) * k * (0.85 if F else 1.05), 1.4 * k, 0.4 * k, zr, out=(s, 0, -0.3))
    return dict(top=q(0, 5.0, -2.0))

def lion_mane_face(B, k, form, pk):
    """juba ao redor do rosto em 3 camadas (osso fur_h)."""
    F, K, X = form == "fera", form == "rei", form == "real"
    q = lambda *v: A(*v) * k; zm = B.Z("mane", D=(0, 1, 0.3), lk=(2.2 * k, 0.75 * k))
    if F:
        for i in range(7):                               # crista curta de leão jovem
            a = math.radians(-50 + 100 * i / 6)
            B.tuft("fur_h", q(math.sin(a) * 1.6, 4.9 + math.cos(a) * 0.4, -1.2 + i * 0.1), (math.sin(a) * 0.5, 0.5, 1), 3.0 * k, 1.6 * k, 0.6 * k, zm, out=(0, 1, 0))
        for s in (-1, 1):
            for i in range(3): B.tuft("fur_h", q(s * 3.0, 1.0 + i * 1.1, -1.0), (s, -0.3, 0.6), 2.6 * k, 1.6 * k, 0.6 * k, zm, out=(s, 0, 0))
        return
    rings = [(3.3, 3.5, 16, 4.0, -0.4, 3.0), (4.2, 4.4, 14, 5.0, 0.9, 3.4)] if K else [(3.4, 3.6, 14, 4.4, -0.4, 3.2), (4.3, 4.5, 12, 5.6, 0.9, 3.6)]
    cy = 2.3
    for ri, (rxx, ryy, n, L, zz, w) in enumerate(rings):
        for i in range(n):
            a = 2 * math.pi * i / n + ri * 0.2
            x, y = math.cos(a) * rxx, cy + math.sin(a) * ryy
            if y < -0.6 and abs(x) < 1.6: continue      # deixa a boca/queixo livres
            out = U(math.cos(a) * 0.9, math.sin(a) * 0.75 - 0.3, 0.55 + 0.5 * ri)
            L2 = L * (1.0 + 0.25 * (math.sin(a) < -0.3)) * (1 + 0.12 * B.rng.random())
            B.tuft("fur_h", q(x * 0.85, y, zz), out, L2 * k, w * k, 0.85 * k, zm, out=U(math.cos(a), math.sin(a), -0.5))
    for x in (-1.6, 0, 1.6):                             # topete entre as orelhas
        B.tuft("fur_h", q(x, 5.1, -2.2), (x * 0.2, 0.7, 0.8), 3.6 * k, 2.0 * k, 0.7 * k, zm, out=(0, 1, 0))

# ==================================================================== corpo completo
TAIL_DIRS = {
    "lobo": [(0, -0.25, 1), (0, -0.5, 1), (0, -0.8, 0.8), (0, -0.95, 0.5), (0, -0.95, 0.3), (0, -0.85, 0.2)],
    "tigre": [(0, -0.45, 1), (0, -0.6, 1), (0, -0.5, 1), (0, -0.2, 1), (0, 0.25, 1), (0, 0.7, 0.75)],
    "leao": [(0, -0.5, 1), (0, -0.8, 0.75), (0, -0.85, 0.45), (0, -0.6, 0.6), (0, -0.15, 0.95), (0, 0.4, 0.9)],
}
TAIL_R = {"lobo": [1.3, 1.9, 2.3, 2.3, 1.9, 1.2], "tigre": [1.3, 1.12, 1.0, 0.94, 0.9, 0.86], "leao": [1.2, 1.0, 0.94, 0.9, 0.86, 0.82]}

def build(sp, form):
    p = PRM[sp][form]; pal = PAL[sp][form]; F, K, X = form == "fera", form == "rei", form == "real"
    W, T, L_ = sp == "lobo", sp == "tigre", sp == "leao"
    ident = f"geometry.etheria_beastform_{form}" if L_ else f"geometry.etheria_beastform_{sp}_{form}"
    B = Bld(ident, 1700 + ["leao", "lobo", "tigre"].index(sp) * 10 + ["fera", "rei", "real"].index(form))
    pal = dict(pal); pal["brow"] = pal["fur"][2]; pal["cheek"] = pal["fur"][2]
    hip = p["hip"]; th = p["lean"]; S = p["spine"]; cx, cz = p["chest"]; wx, wz = p["waist"]; px, pz = p["pelvis"]
    Rt = rx(-th); u = Rt @ UP; Dt = Rt @ A(0, 0, 1); Pc = A(0, hip + 0.3, 0.4)
    LK = (2.5, 1.55) if W else (2.0, 1.3)
    tstr = dict(ax=(0, 1, 0), per=2.3, w=0.36, warp=0.45, dvmin=-0.5) if T else None
    B.bone("root", None, (0, 0, 0)); B.bone("waist", "root", (0, hip, 0)); B.bone("body", "waist", (0, hip, 0))
    top = Pc + u * S
    B.bone("fur", "body", Pc + u * S * 0.6); B.bone("spines", "body", top + Dt * cz); B.bone("evo", "fur", top)
    # ---------------------------------------------------------------- tronco (referencial do tronco: y = coluna, +z = costas)
    B.push(Rt, Pc)
    tt = 0.35 if T else (0.15 if L_ else 0.0)
    zt = B.Z("fur", D=(0, 0.2, 1), flow=(0, -1, 0.2), lk=LK, stripes=tstr, runes=X and W, tone=tt)
    zpel = B.Z("fur", D=(0, 0.2, 1), flow=(0, -1, 0.3), lk=LK, stripes=tstr)
    B.tube("waist", (0, 2.6, 0.25), (0, -2.2, 0.45), px, pz, zpel, dorsal=(0, 0, 1))
    pts = [(0, S - 0.4, -0.1), (0, S * 0.66, 0.0), (0, S * 0.42, 0.15), (0, S * 0.22, 0.25), (0, 1.2, 0.3)]
    rads = [(cx, cz), (cx * 0.93, cz * 0.97), ((cx + wx) / 2 * 0.95, (cz + wz) / 2), (wx, wz)]
    B.chain("body", pts, rads, zt, dorsal=(0, 0, 1), n=8)
    B.tube("body", (-p["sh"] * 0.82, S - 1.5, 0.5), (p["sh"] * 0.82, S - 1.5, 0.5), cz * 0.6, cz * 0.62, B.Z("fur", D=(0, 0.6, 1), flow=(0, -1, 0.2), lk=LK, stripes=tstr), dorsal=(0, 1, 0.3), n=8)
    if W:   # corcunda de pelo na nuca + quilha clara do peito
        B.blob("body", (0, S - 1.0, cz * 0.55), (cx * 0.55, 2.6, cz * 0.55), zt, R=np.eye(3), n=8)
        zch = B.Z("fur", D=(0, 0, 1), flow=(0, -1, -0.2), lk=(2.0, 1.3), tone=-0.9)
        B.box("body", (0, S - 3.4, -cz * 0.82), (cx * 1.05, 4.6, 1.4), zch, R=rx(-6))
    else:   # peitorais e abdômen marcados
        zch = B.Z("fur", D=(0, 0, 1), flow=(0, -1, -0.2), lk=(1.6, 1.1), tone=-0.55 if T else -0.45)
        for s in (-1, 1):
            B.box("body", (s * cx * 0.44, S - 3.6, -cz * 0.8), (cx * 0.82, 3.8, 1.7), zch, R=rz(s * 7) @ rx(-8))
        if not F:
            for r in range(3):
                for s in (-1, 1):
                    B.box("body", (s * 0.85, S * 0.5 - 0.6 - r * 1.75, -wz * 0.98 - 0.1 * (2 - r)), (1.5, 1.45, 0.8), zch)
        B.blob("body", (0, S - 1.1, cz * 0.5), (cx * 0.5, 2.0, cz * 0.48), zt, n=8)
    # pelagem do dorso / flancos (osso fur)
    zfb = B.Z("fur", D=(0, 0.2, 1), flow=(0, -1, 0.4), lk=LK, stripes=tstr, tone=0.15)
    if W:
        nrow = 3 if F else 4
        for i in range(nrow):
            y = S * 0.4 + (S * 0.56) * i / (nrow - 1)
            for x in ((-1.6, 1.6) if i % 2 else (-2.6, 0, 2.6)):
                jx = B.rng.uniform(-0.5, 0.5); jy = B.rng.uniform(-0.6, 0.6)
                B.tuft("fur", (x * (cx / 6) + jx, y + jy, cz * 0.8), (x * 0.12 + jx * 0.2, -1, 0.32), (3.4 + 0.5 * i) * p["fur"] * B.rng.uniform(0.95, 1.2), 2.6, 0.7, zfb, out=(0, 0, 1))
        for s in (-1, 1):
            for i in range(3 if K else 2):
                B.tuft("fur", (s * cx * 0.86, S * 0.45 + i * 1.7, 0.6), (s * 0.5, -1, 0.3), 2.4 * p["fur"] * 1.1, 1.7, 0.5, zfb, out=(s, 0, 0))
    else:
        for s in (-1, 1):
            for i in range(2):
                B.tuft("fur", (s * (wx * 0.95), S * 0.3 + i * 1.6, 0.5), (s * 0.6, -1, 0.3), 2.0 * (1 + p["fur"] * 0.5), 1.6, 0.45, B.Z("fur", D=(0, 0, 1), lk=(1.5, 1.0), tone=-0.5), out=(s, 0, 0))
        if L_ and not F:   # tufo da barriga/peito do leão
            for x in (-1.2, 1.2):
                B.tuft("fur", (x, S * 0.45, -wz * 0.9), (x * 0.1, -1, -0.25), 3.0, 1.8, 0.6, B.Z("mane", D=(0, 0, 1), lk=(2.0, 0.8)), out=(0, 0, -1))
    # espinhos / cristais da forma DESPERTA (osso spines)
    if X:
        n_ = 6
        for i in range(n_):
            y = S - 1.0 - i * (S * 0.75) / (n_ - 1); h = (6.4 - abs(i - 1.5) * 0.9)
            if W:
                b0 = A(0, y, cz * 0.78); d = U(0, 0.55, 1)
                B.tube("spines", b0, b0 + d * h * 0.55, 0.9, 0.9, B.Z("crystal"), dorsal=(0, 1, 0), n=6, g0=0, g1=0.55)
                B.tube("spines", b0 + d * h * 0.5, b0 + d * h, 0.5, 0.5, B.Z("crystal"), n=1, g0=0.5, g1=1)
            elif T:
                b0 = A(0, y, cz * 0.7); d = U(0, 0.35, 1)
                B.tube("spines", b0, b0 + d * h * 0.9, 0.25, 1.3 - i * 0.08, B.Z("plate"), dorsal=(0, 1, -0.3), n=1)
            else:
                b0 = A(0, y, cz * 0.75); d = U(0, 0.6, 1)
                B.tube("spines", b0, b0 + d * h * 0.6, 0.7, 0.7, B.Z("bone"), n=1, g0=0, g1=0.6)
                B.tube("spines", b0 + d * h * 0.55, b0 + d * h * 0.95, 0.4, 0.4, B.Z("bone"), n=1, g0=0.55, g1=1)
    if X and L_:   # costelas/placas ósseas nos flancos
        for s in (-1, 1):
            for r in range(3): B.box("spines", (s * (cx * 0.92), S * 0.45 + r * 1.9, 0.2), (0.6, 0.7, cz * 1.3), B.Z("bone"), R=rx(-8))
    # extras da forma EVOLUÍDA (osso evo; só com estágio 3+/Lorde)
    if W:
        for s in (-1, 1):
            for j in range(4):
                B.tuft("evo", (s * (p["sh"] * 0.6 + j * 0.6), S - 0.6, -1.0 + j * 0.9), (s * 0.7, 0.35, 0.5), 3.6 * (1 + p["fur"] * 0.3), 2.2, 0.7, B.Z("mane", D=(0, 1, 0.5), lk=(2.2, 1.0)), out=(0, 1, 0), two=False)
    elif T:
        for i in range(4): B.tube("evo", (0, S - 2.0 - i * 2.3, cz * 0.85), (0, S - 1.4 - i * 2.3, cz * 0.85 + 2.6), 0.4, 1.0, B.Z("bone"), dorsal=(0, 1, 0), n=1)
    else:
        B.box("evo", (0, S - 3.2, -cz * 0.98 - 0.5), (2.4, 2.4, 0.5), B.Z("gold"), R=rz(45))
    B.pop()
    # ---------------------------------------------------------------- pescoço + gola/juba (osso mane)
    nl, nr, ne = p["neck"]; nd = U(0, math.sin(math.radians(ne)), -math.cos(math.radians(ne))); ndor = U(0, math.cos(math.radians(ne)), math.sin(math.radians(ne)))
    Nb = Pc + u * (S - 1.0) - Dt * (cz * 0.3); H0 = Nb + nd * (nl * 0.62 + cz * 0.2)
    B.tube("body", Nb - nd * 1.2, H0 + nd * 0.6, nr, nr * 1.05, B.Z("fur", D=ndor, flow=-nd, lk=LK, stripes=dict(tstr, ax=(0, 1, 0)) if T else None), dorsal=ndor, n=8)
    B.bone("mane", "body", Nb)
    if W:
        nrf = 12 if not K else 14
        zrm = B.Z("mane", D=(0, 1, 0.3), lk=(2.2, 1.1))
        for i in range(nrf):
            a = 2 * math.pi * i / nrf; side = math.cos(a); updn = math.sin(a)
            base = Nb + A(side * nr * 0.95, updn * nr * 0.8, 0) + nd * 0.6
            out = U(side * 0.9, -0.7 + 0.35 * updn, 0.35 + 0.4 * updn)
            if updn < -0.5: out = U(side * 0.3, -1, -0.25)       # babado claro do peito
            ln = (3.2 if F else 4.4 if K else 5.0) * (1.15 if updn < -0.3 else 1.0)
            B.tuft("mane", base, out, ln, 2.4 if not F else 1.9, 0.7, B.Z("mane", D=(0, 1, 0.3), lk=(2.0, 1.1), tone=-0.8) if updn < -0.3 else zrm, out=U(side, updn, 0.3))
    elif L_:
        zm = B.Z("mane", D=(0, 1, 0.3), lk=(2.6, 0.85))
        if F:
            for i in range(6): B.tuft("mane", Nb + ndor * nr * 0.8 + nd * (i * 0.7 - 0.6), (0, 0.5, 1), 3.2, 1.8, 0.7, zm, out=(0, 1, 0))
        else:
            nrf = 20 if K else 18
            for i in range(nrf):
                a = 2 * math.pi * i / nrf; side = math.cos(a); updn = math.sin(a)
                base = Nb + A(side * nr * 1.0, updn * nr * 0.9, 0) + nd * 0.2
                out = U(side * 0.75, -0.85 + 0.3 * updn, 0.55 + 0.35 * updn)
                if updn < -0.4: out = U(side * 0.25, -1, -0.35)      # juba que desce no peito
                B.tuft("mane", base, out, (6.0 if K else 6.6) * (1.2 if updn < -0.4 else 1.0) * (0.9 + 0.2 * B.rng.random()), 3.0, 1.0, zm, out=U(side, updn, 0.3))
    else:
        for s in (-1, 1):
            for i in range(2): B.tuft("mane", Nb + A(s * nr * 0.9, -0.4 + i, 0) + nd, (s * 0.8, -0.8, 0.4), 2.4 + p["fur"], 1.7, 0.5, B.Z("fur", D=(0, 1, 0), lk=(1.4, 0.9), tone=-0.6), out=(s, 0, 0))
    # ---------------------------------------------------------------- cabeça
    hk = p["hk"]
    B.push(rx(-p["hp"]), H0)
    B.bone("head", "body", (0, 0, 0))
    if W: info = head_wolf(B, hk, form, p)
    else: info = head_cat(B, hk, form, p, L_)
    if L_: lion_mane_face(B, hk, form, p)
    q = lambda *v: A(*v) * hk
    if X and T:
        for s in (-1, 1):
            B.tube("horns", q(s * 1.6, 4.6, -2.6), q(s * 2.6, 6.0, -1.2), 0.5 * hk, 0.5 * hk, B.Z("horn"), n=1, g0=0, g1=0.55)
            B.tube("horns", q(s * 2.6, 6.0, -1.2), q(s * 3.0, 6.6, 0.8), 0.32 * hk, 0.32 * hk, B.Z("horn"), n=1, g0=0.55, g1=1)
    if X and L_:
        for s in (-1, 1):
            pts = [q(s * 2.2, 4.8, -2.4), q(s * 4.0, 6.6, -1.6), q(s * 5.4, 7.2, 0.4), q(s * 5.8, 6.2, 2.4), q(s * 5.2, 4.8, 3.2)]
            for i in range(4): B.tube("horns", pts[i], pts[i + 1], (0.85 - 0.15 * i) * hk, (0.85 - 0.15 * i) * hk, B.Z("horn"), n=1, g0=i / 4, g1=(i + 1) / 4)
    # evo_h
    if W:
        for x in (-0.6, 0.6): B.tuft("evo_h", q(x, 5.3, -3.6), (x * 0.3, 1, 0.6), 2.8 * hk, 1.3, 0.5, B.Z("fur", D=(0, 1, 0), lk=(1.2, 0.8), tone=-0.9), out=(0, 1, 0))
    elif T:
        for s in (-1, 1): B.tube("evo_h", q(s * 1.0, 4.4, -5.0), q(s * 3.4, 4.9, -4.0), 0.45 * hk, 0.45 * hk, B.Z("bone"), n=1)
    else:
        for i, x in enumerate((-2.0, -1.0, 0, 1.0, 2.0)):
            B.tube("evo_h", q(x, 5.4 - abs(x) * 0.2, -2.6), q(x * 1.15, 7.4 - abs(x) * 0.5, -2.4), 0.42 * hk, 0.42 * hk, B.Z("gold"), n=1)
    B.pop()
    # ---------------------------------------------------------------- braços
    ul, fl, ur, fr, hkk = p["arm"]
    for s, nm, it, cl in ((1, "leftArm", "leftItem", "claws_l"), (-1, "rightArm", "rightItem", "claws_r")):
        Sj = Pc + u * (S - 1.9) + A(s * p["sh"], 0, 0) + Dt * 0.3
        B.bone(nm, "body", Sj)
        a1 = U(s * 0.17, -1, -0.1 - th / 200); E = Sj + a1 * ul
        a2 = U(s * 0.04, -1, -0.42); Wr = E + a2 * fl; a3 = U(0, -1, -0.22)
        dors = U(s, 0.1, 0.55)
        za = B.Z("fur", D=dors, flow=a1, lk=LK, tone=0.4 if not W else 0.1, stripes=dict(tube=True, per=2.0, w=0.33, warp=0.4, dvmin=-0.3) if T else None, runes=X and W)
        B.blob(nm, Sj + a1 * 0.6 + A(s * 0.25, 0.3, 0), (ur * 1.38, ur * 1.45, ur * 1.32), za, R=frame(a1, (0, 0, 1)))   # deltoide
        B.tube(nm, Sj + a1 * 0.8, E, ur * 0.94, ur * 1.0, za, dorsal=dors, n=8)
        zfa = B.Z("fur", D=dors, flow=a2, lk=LK, tone=0.35 if not W else 0.1, stripes=dict(tube=True, per=2.0, w=0.33, warp=0.4, dvmin=-0.3, off=0.7) if T else None, runes=X and W)
        B.chain(nm, [E - a2 * 0.5, E + a2 * fl * 0.42, Wr], [(fr * 1.05, fr * 1.12), (fr * 0.72, fr * 0.78)], zfa, dorsal=dors, n=8)
        if W:
            for kk in range(3):
                b0 = E + a2 * (fl * (0.15 + 0.25 * kk)) + U(s * 0.4, 0, 1) * fr * 0.85
                B.tuft(nm, b0, U(s * 0.4, -0.7, 0.75), (2.6 - 0.3 * kk) * p["fur"] * 1.1, 1.6, 0.45, B.Z("fur", D=dors, lk=(1.6, 1.0), tone=0.3), out=U(s * 0.3, 0, 1), two=False)
            B.tuft(nm, E + U(0, 0.2, 1) * ur * 0.9, U(s * 0.2, -0.5, 1), 2.6 * p["fur"] * 1.1, 1.8, 0.5, B.Z("fur", D=dors, lk=(1.6, 1.0), tone=0.3), out=(0, 0, 1))
        if K and L_:   # bracelete de ouro
            B.tube(nm, Wr - a2 * 1.6, Wr - a2 * 0.4, fr * 0.82, fr * 0.86, B.Z("gold"), dorsal=dors, n=8)
        if X and W:
            B.tube(nm, Wr - a2 * 1.5, Wr - a2 * 0.6, fr * 0.84, fr * 0.88, B.Z("crystal"), dorsal=dors, n=6)
        if X and T:
            for kk in range(3): B.tube(nm, E + a2 * (1 + kk * 1.8) + A(s * fr * 0.7, 0, 0.4), E + a2 * (1.6 + kk * 1.8) + A(s * (fr + 2.0), 0.5, 1.2), 0.22, 0.9, B.Z("plate"), dorsal=(0, 0, 1), n=1)
        if X and L_:
            B.tube(nm, E + A(0, 0, fr * 0.8), E + A(s * 0.4, 0.8, fr + 3.2), 0.55, 0.55, B.Z("bone"), n=1)
        # mão: palma + 4 dedos + polegar; garras no osso claws_*
        hl, hw, ht = 2.4 * hkk, 2.7 * hkk, 1.25 * hkk
        zh = B.Z("fur", D=U(s, 0, 0.3), flow=a3, lk=(1.3, 0.9), tone=0.35)
        B.tube(nm, Wr - a3 * 0.3, Wr + a3 * hl, hw / 2, ht / 2, zh, dorsal=(s, 0, 0.2), n=1)
        wa = nz(np.cross(a3, A(-s, 0, 0)))
        B.bone(cl, nm, Wr)
        zc = B.Z("claw"); cln = 2.5 * p["claw"]
        for i in range(4):
            off = (-0.42 + 0.28 * i) * hw * 0.95
            kn = Wr + a3 * hl + wa * off
            fd = U(*(a3 + A(-s * 0.22, 0, 0) + wa * off * 0.06)); fgl = (1.6 + 0.25 * (i in (1, 2))) * hkk
            B.tube(nm, kn - a3 * 0.3, kn + fd * fgl, 0.36 * hkk, 0.4 * hkk, zh, dorsal=(s, 0, 0), n=1)
            tip = kn + fd * fgl
            cd = U(*(fd * 0.7 + A(-s * 0.25, 0, -0.5))); cd2 = U(*(cd * 0.6 + A(-s * 0.2, -0.3, -0.6)))
            m1 = tip + cd * cln * 0.55
            B.tube(cl, tip - fd * 0.3, m1, 0.3 * hkk, 0.36 * hkk, zc, dorsal=(s, 0, 0), n=1, g0=0, g1=0.55)
            B.tube(cl, m1 - cd * 0.1, m1 + cd2 * cln * 0.5, 0.2 * hkk, 0.24 * hkk, zc, dorsal=(s, 0, 0), n=1, g0=0.5, g1=1)
        tb = Wr + a3 * hl * 0.35 + wa * hw * 0.5; td = U(*(a3 * 0.4 + wa * 0.6 + A(-s * 0.4, 0, 0)))
        B.tube(nm, tb, tb + td * 1.4 * hkk, 0.36 * hkk, 0.4 * hkk, zh, dorsal=(s, 0, 0), n=1)
        B.tube(cl, tb + td * 1.3 * hkk, tb + td * 1.3 * hkk + U(*(td + A(0, -0.8, 0))) * cln * 0.6, 0.26 * hkk, 0.3 * hkk, zc, n=1)
        B.bone(it, nm, Wr + a3 * hl * 0.7)
    # ---------------------------------------------------------------- pernas digitígradas
    thl, shl, tr, sr, mk = p["leg"]; pw, ph, pl = p["paw"]
    for s, nm, tn in ((1, "leftLeg", "toes_l"), (-1, "rightLeg", "toes_r")):
        J = A(s * p["hipx"], hip, 0.4); B.bone(nm, "root", J)
        t1 = U(s * 0.08, -0.6, -0.8); Kn = J + t1 * thl
        t2 = U(s * 0.02, -0.55, 0.83); Hk = Kn + t2 * shl
        t3 = U(0, -0.93, -0.36); by = ph * 0.5 + 0.15; Bb = Hk + t3 * ((Hk[1] - by) / 0.93)
        dl = U(s, 0.2, 0.35)
        zl = B.Z("fur", D=dl, flow=t1, lk=LK, tone=0.25 if not W else 0.0, stripes=dict(tube=True, per=2.1, w=0.34, warp=0.4, dvmin=-0.2) if T else None)
        B.chain(nm, [J - t1 * 1.6 + A(0, 0, 0.6), J + t1 * thl * 0.5, Kn], [(tr * 1.08, tr * 1.22), (tr * 0.8, tr * 0.9)], zl, dorsal=dl, n=8)
        zh_ = dict(zl, stripes=dict(ax=(0, 1, 0.3), per=2.2, w=0.3, warp=0.5, dvmin=-0.2)) if T else zl
        B.blob(nm, J + t1 * thl * 0.3 + A(s * 0.25, 0.1, 1.0), (tr * 1.15, tr * 1.45, tr * 1.25), zh_, R=frame(t1, (0, 0, 1)), n=8)   # anca/glúteo
        zs = B.Z("fur", D=dl, flow=t2, lk=LK, tone=0.25 if not W else 0.0, stripes=dict(tube=True, per=1.8, w=0.3, warp=0.4, dvmin=-0.2, off=0.5) if T else None)
        B.tube(nm, Kn - t2 * 0.4, Hk, sr * 1.0, sr * 1.06, zs, dorsal=dl, n=8)
        zm = B.Z("fur", D=dl, flow=t3, lk=(1.8, 1.2), tone=0.25)
        B.tube(nm, Hk - t3 * 0.5 + A(0, 0, 0.3), Bb, sr * 0.78, sr * 0.82, zm, dorsal=dl, n=6)
        B.tube(nm, Hk + A(0, 0.2, 0.5), Hk + A(0, -0.9, 0.7), sr * 0.7, sr * 0.6, zm, dorsal=(0, 0, 1), n=1)          # jarrete (calcanhar)
        zp = B.Z("fur", D=(0, 1, 0), flow=(0, 0, -1), lk=(1.2, 0.8), tone=0.35)
        B.tube(nm, Bb + A(0, 0, 1.0), Bb + A(0, -0.15, -pl * 0.62), pw / 2, ph / 2, zp, dorsal=(0, 1, 0), n=6)
        B.box(nm, Bb + A(0, -ph * 0.45, -pl * 0.15), (pw * 0.8, 0.3, pl * 0.8), B.Z("pad"))
        B.bone(tn, nm, Bb)
        zc = B.Z("claw")
        for i in range(4):
            tx = (-0.39 + 0.26 * i) * pw * 0.95; z0 = -pl * 0.55
            tl = (1.3 + 0.3 * (i in (1, 2))) * mk
            B.tube(nm, Bb + A(tx, -0.05, z0 + 0.5), Bb + A(tx * 1.08, -0.2, z0 - tl), 0.45 * mk, ph * 0.42, zp, dorsal=(0, 1, 0), n=1)
            tp = Bb + A(tx * 1.08, -0.1, z0 - tl)
            B.tube(tn, tp + A(0, 0.15, 0.3), tp + U(0, -0.55, -1) * 1.3 * p["claw"] * mk, 0.28 * mk, 0.3 * mk, zc, n=1)
        if W:
            B.tuft(nm, J + t1 * thl * 0.5 + U(s * 0.3, 0, 1) * tr * 1.0, U(s * 0.3, -0.7, 0.7), 2.8 * p["fur"] * 1.1, 2.0, 0.55, B.Z("fur", D=dl, lk=(1.6, 1.0), tone=0.25), out=(0, 0, 1), two=False)
            B.tuft(nm, Hk + A(0, 0.6, sr * 0.7), U(0, -0.6, 1), 2.2 * p["fur"] * 1.1, 1.5, 0.45, B.Z("fur", D=dl, lk=(1.5, 1.0), tone=0.3), out=(0, 0, 1), two=False)
            B.tuft(nm, J + t1 * thl * 0.35 + A(s * tr * 1.05, 0, 0), U(s * 0.6, -0.8, 0.3), 2.4 * p["fur"] * 1.1, 1.7, 0.5, B.Z("fur", D=dl, lk=(1.6, 1.0), tone=0.25), out=(s, 0, 0), two=False)
        if X and L_:
            B.tube(nm, Kn + A(0, 0, -tr * 0.6), Kn + A(0, 1.2, -tr - 2.4), 0.6, 0.6, B.Z("bone"), n=1)
    # ---------------------------------------------------------------- cauda (tail0..5 em cadeia)
    tl, tk = p["tail"]; dirs = [U(*d) for d in TAIL_DIRS[sp]]; rads = [r * tk for r in TAIL_R[sp]]
    T0 = Pc + Dt * (pz * 0.78) + u * 0.4; parent = "waist"; pt = T0
    for i in range(6):
        nm = f"tail{i}"; B.bone(nm, parent, pt); parent = nm
        Ls = tl * (0.9 if i == 0 else 1.0) * (0.85 if (W and i == 5) else 1.0)
        nxt = pt + dirs[i] * Ls; r = rads[i]
        last = i == 5
        zz = B.Z("fur", D=(0, 1, 0), lk=(1.8, 1.1) if not W else (2.2, 1.3), tone=0.15 if not W else 0.1,
                 stripes=dict(tube=True, per=1.7, w=0.4, warp=0.25, dvmin=-1.0, cover=0.4) if T else None,
                 solid="stripe" if (T and last and not X) else None)
        if L_ and last and not F: zz = B.Z("fur", D=(0, 1, 0), lk=(1.6, 1.0), tone=0.2)
        B.tube(nm, pt - dirs[i] * 0.3, nxt + dirs[i] * (0.25 if not last else 0), r, r, zz, dorsal=(0, 1, 0), n=8 if r > 0.9 else 1)
        if W:
            nt = 3 if i in (1, 2, 3, 4) else 1
            for j in range(nt):
                a = 2 * math.pi * j / nt + i * 0.6; o = A(math.cos(a), math.sin(a) * 0.8, 0)
                b0 = pt + dirs[i] * Ls * 0.35 + o * r * 0.85
                B.tuft(nm, b0, U(*(dirs[i] * 1.2 + o * 0.45)), (2.6 + r * 0.6), 1.8 + r * 0.25, 0.55, B.Z("fur", D=(0, 1, 0), lk=(1.8, 1.1), tone=-0.5 if i >= 4 else 0.15), out=o)
        pt = nxt
    if W:
        B.tube("tail5", pt - dirs[5] * 0.6, pt + dirs[5] * 1.8, 1.0 * tk, 1.0 * tk, B.Z("fur", D=(0, 1, 0), lk=(1.4, 0.9), tone=-0.9 if not X else -0.9), n=1)
        if X: B.tube("tail5", pt, pt + dirs[5] * 3.2, 0.5, 0.5, B.Z("crystal"), n=1)
    if L_ and not F:
        zm = B.Z("mane", D=(0, 1, 0), lk=(1.6, 0.7))
        for j in range(5):
            a = 2 * math.pi * j / 5; o = A(math.cos(a), math.sin(a), 0)
            B.tuft("tail5", pt - dirs[5] * 0.4 + o * 0.4, U(*(dirs[5] + o * 0.5)), 2.6, 1.5, 0.8, zm, out=o)
        B.blob("tail5", pt + dirs[5] * 0.3, (1.3, 1.3, 1.3), zm, n=8)
    if X and L_:
        B.tube("tail5", pt, pt + U(0, 0.3, 1) * 3.6, 0.9, 0.3, B.Z("bone"), n=1)
    return B, pal

DENS = 2.6          # texels por pixel de modelo (igual nas 9 formas -> mesma "resolução" de pelo)

def pack_fixed(geo, W, dens, gutter=1):
    """retângulos por face com densidade FIXA (zone['dens'] multiplica); devolve a altura usada (múltiplo de 64)."""
    items = []
    for cb in geo.cubes:
        dm = cb.zone.get("dens", 1.0)
        for f in cb.faces:
            ul, vl = DK.face_dims(f, *cb.size)
            items.append((cb, f, max(1, int(math.ceil(ul * dens * dm - 0.15))), max(1, int(math.ceil(vl * dens * dm - 0.15)))))
    order = sorted(range(len(items)), key=lambda i: (-items[i][3], -items[i][2]))
    x = y = rowh = 0
    for i in order:
        cb, f, du, dv = items[i]; w, h = du + 2 * gutter, dv + 2 * gutter
        if x + w > W: x = 0; y += rowh; rowh = 0
        cb.uv[f] = (x + gutter, y + gutter, du, dv); x += w; rowh = max(rowh, h)
    return int(math.ceil((y + rowh) / 64.0) * 64)

def render_assets(sp, form):
    """devolve (geo_json, imagem RGBA 512 x H, n_cubos, densidade)"""
    B, pal = build(sp, form)
    dens = DENS; TH = pack_fixed(B.g, TEX, dens)
    assert TH <= TEX, (sp, form, TH)
    pnt = Painter(B, pal)
    img = DK.paint(B.g, TEX, TH, pnt, gutter=1)
    a = np.array(img); a[:, :, 3] = np.where(a[:, :, 3] < 128, 0, 255)
    # texels sem uso: cor média (não interfere) e alfa 255
    used = np.zeros(a.shape[:2], bool)
    for cb in B.g.cubes:
        for f in cb.faces:
            x, y, du, dv = cb.uv[f]; used[int(y) - 1:int(y) + dv + 1, int(x) - 1:int(x) + du + 1] = True
    a[~used] = [90, 80, 72, 255]
    geo = B.g.to_json(TEX, TH, visible=(5, 5, 1.5))
    return geo, Image.fromarray(a, "RGBA"), len(B.g.cubes), dens

def save_indexed(img, path, n_main=184, n_glow=64):
    """PNG com paleta: cores normais e cores brilhantes (alfa 0 = emissivo) quantizadas SEPARADAS -> o brilho nunca se perde."""
    a = np.array(img.convert("RGBA")); rgb = a[:, :, :3].reshape(-1, 3); glow = a[:, :, 3].reshape(-1) == 0
    idx = np.zeros(len(rgb), np.uint8); pal = []; trn = []
    for msk, n, al in ((~glow, n_main, 255), (glow, n_glow, 0)):
        if not msk.any(): continue
        px = rgb[msk]; q = Image.fromarray(px[None, :, :], "RGB").quantize(colors=min(n, 256 - len(pal)), method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        k = len(q.getpalette()) // 3; used = int(np.array(q).max()) + 1
        idx[msk] = np.array(q).reshape(-1) + len(pal)
        p = q.getpalette()[:used * 3]; pal += [tuple(p[i * 3:i * 3 + 3]) for i in range(used)]; trn += [al] * used
    P = Image.fromarray(idx.reshape(a.shape[:2]), "P"); P.putpalette(sum((list(c) for c in pal), []))
    P.save(path, optimize=True, transparency=bytes(trn))
