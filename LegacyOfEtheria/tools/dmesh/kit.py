"""Kit de escultura em malha (poly_mesh do Bedrock) para os dragões.
Formato conferido no esquema oficial (@minecraft/bedrock-schemas) e no exportador do Blockbench (plugin Meshy 1.0.5):
  bone.poly_mesh = {normalized_uvs, positions, normals, uvs, polys:[[[p,n,uv] x4], ...]}  -> só quadriláteros; V cresce para CIMA.
Cada osso tem a sua malha (sem peso por vértice). Nas juntas, o osso filho começa com uma calota esférica centrada no pivô: ao girar,
a calota continua coincidindo com o anel do pai, então não abre fresta.
Coordenadas = as dos cubos do arquivo .geo.json (+Y cima, frente -Z)."""
import json, math
import numpy as np
from PIL import Image

def V(*a): return np.array(a, float)
def nz(a):
    a = np.asarray(a, float); n = np.linalg.norm(a); return a / n if n > 1e-9 else a
def nzr(A):
    n = np.linalg.norm(A, axis=-1, keepdims=True); return A / np.maximum(n, 1e-9)
def C(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def smooth(e0, e1, x):
    t = np.clip((np.asarray(x, float) - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t):
    t = np.asarray(t, float); return np.asarray(a, float) * (1 - t[..., None]) + np.asarray(b, float) * t[..., None]
def rot(axis, deg):
    a = nz(axis); t = math.radians(deg); c, s = math.cos(t), math.sin(t); x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s], [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])

def pchip(x, xs, ys):
    """interpolação cúbica monótona (sem ultrapassar) — perfis de raio"""
    xs = np.asarray(xs, float); ys = np.asarray(ys, float); x = np.clip(np.asarray(x, float), xs[0], xs[-1])
    if len(xs) == 1: return np.full(np.shape(x), ys[0])
    h = np.diff(xs); d = np.diff(ys) / h; m = np.zeros(len(xs)); m[0] = d[0]; m[-1] = d[-1]
    for i in range(1, len(xs) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    i = np.clip(np.searchsorted(xs, x, side="right") - 1, 0, len(xs) - 2); t = (x - xs[i]) / h[i]
    return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h[i] * m[i] + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])

class Path:
    """curva suave pelos pontos ctrl; at(s) -> centro, tangente, dorso (Y), lado (X = Y x D)"""
    def __init__(self, ctrl, up=(0, 1, 0), upfn=None, dens=24):
        P = [np.asarray(c, float) for c in ctrl]; self.ctrl = P
        E = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; D = []; self.ks = [0]
        for i in range(1, len(E) - 2):
            p0, p1, p2, p3 = E[i - 1:i + 3]
            # Catmull-Rom centrípeta (sem laços)
            t0 = 0; t1 = t0 + max(1e-6, np.linalg.norm(p1 - p0) ** 0.5); t2 = t1 + max(1e-6, np.linalg.norm(p2 - p1) ** 0.5); t3 = t2 + max(1e-6, np.linalg.norm(p3 - p2) ** 0.5)
            for k in range(dens):
                t = t1 + (t2 - t1) * k / dens
                a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1; a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2; a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
                b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2; b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
                D.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
            self.ks.append(len(D))
        D.append(P[-1]); self.D = np.array(D); n = len(D)
        self.s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.D, axis=0), axis=1))]); self.L = float(self.s[-1])
        self.kn = [float(self.s[min(k, n - 1)]) for k in self.ks]                    # s de cada ponto de controle
        T = np.gradient(self.D, axis=0); self.T = nzr(T); u = nz(np.asarray(up, float)); U = []
        for i in range(n):
            d = self.T[i]; u = nz(u - d * (u @ d))
            if upfn is not None:
                w = upfn(self.s[i] / self.L, self.D[i], d)
                if w is not None:
                    w = np.asarray(w, float); w = w - d * (w @ d)
                    if np.linalg.norm(w) > 1e-3:
                        w = nz(w); an = math.degrees(math.acos(max(-1, min(1, u @ w))))
                        if an > 1e-3:
                            ax = np.cross(u, w); ax = ax if np.linalg.norm(ax) > 1e-6 else d
                            u = rot(ax, min(an, 6.0)) @ u; u = nz(u - d * (u @ d))
            U.append(u)
        self.U = np.array(U)
    def at(self, s):
        s = np.atleast_1d(np.asarray(s, float)); f = lambda A: np.stack([np.interp(s, self.s, A[:, k]) for k in range(3)], -1)
        c = f(self.D); d = nzr(f(self.T)); y = f(self.U); y = nzr(y - d * np.sum(y * d, -1, keepdims=True)); return c, d, y, np.cross(y, d)
    def near(self, p): return float(self.s[np.argmin(np.linalg.norm(self.D - np.asarray(p, float), axis=1))])

class Patch:
    def __init__(self, name, w, h, fn, **kw): self.name = name; self.w = w; self.h = h; self.fn = fn; self.kw = kw; self.x = self.y = 0; self.S = self.W = self.AO = None

class Mesh:
    def __init__(self, ident, bones, tex=1024):
        self.ident = ident; self.bones = bones; self.tex = tex; self.m = {b[0]: [] for b in bones}; self.piv = {b[0]: np.array(b[2], float) for b in bones}
        self.par = {b[0]: b[1] for b in bones}; self.patches = {}; self.k = 1.0        # k: escala final (as feras são esculpidas 4x maiores)
    def patch(self, name, w, h, fn, **kw):
        if name not in self.patches: self.patches[name] = Patch(name, w, h, fn, **kw)
        return name
    # ---- grade de quads. P (m,n,3); A,T (m,n) em 0..1 do recorte; closed: a última coluna liga na primeira
    def grid(self, bone, P, patch, A, T, N=None, closed=False, out=None):
        P = np.asarray(P, float); m, n = P.shape[:2]; A = np.broadcast_to(A, (m, n)); T = np.broadcast_to(T, (m, n))
        if N is None: N = grid_normals(P, closed)
        if out is None: out = P - P.mean(1, keepdims=True)
        sg = 1.0 if np.sum(N * out) >= 0 else -1.0; N = N * sg
        assert bone in self.m, bone
        cols = n if closed else n - 1; Q = []
        for i in range(m - 1):
            for j in range(cols):
                k = (j + 1) % n; q = [(i, j), (i, k), (i + 1, k), (i + 1, j)]
                p = [P[a] for a in q]; g = np.cross(p[2] - p[0], p[3] - p[1])
                if np.linalg.norm(g) < 1e-7: continue
                if g @ sum(N[a] for a in q) < 0: q = [q[0], q[3], q[2], q[1]]      # mesma diagonal nos dois lados
                Q.append(q)
        self.m[bone].append((P, N, A, T, Q, patch))
    def tris(self):
        out = []
        for b, L in self.m.items():
            for P, N, A, T, Q, pt in L:
                for q in Q: p = [P[a] for a in q]; out.append([p[0], p[1], p[2]]); out.append([p[0], p[2], p[3]])
        return np.array(out)
    def nquads(self): return sum(len(x[4]) for L in self.m.values() for x in L)
    # ---- atlas
    def pack(self, gut=2):
        W = self.tex; ps = sorted(self.patches.values(), key=lambda p: (-p.h, -p.w)); shelves = []; y = 0
        for p in ps:
            w, h = p.w + 2 * gut, p.h + 2 * gut
            for s in shelves:
                if h <= s[1] and s[2] + w <= W: p.x, p.y = s[2] + gut, s[0] + gut; s[2] += w; break
            else:
                assert y + h <= W, f"atlas cheio ({p.name}: {y}+{h})"
                shelves.append([y, h, w]); p.x, p.y = gut, y + gut; y += h
        return y
    def paint(self, ss=2, gut=2):
        self.pack(gut); W = self.tex; img = np.zeros((W, W, 4), np.float32)
        for p in self.patches.values():
            H_, W_ = p.h * ss, p.w * ss
            a, t = np.meshgrid((np.arange(W_) + 0.5) / W_, (np.arange(H_) + 0.5) / H_)
            c = Ctx(p, a, t); col = p.fn(c); col = np.clip(col, 0, 1)
            if col.shape[2] == 3: col = np.dstack([col, np.ones(col.shape[:2])])
            if p.AO is not None: col = col.copy(); col[..., :3] *= up_grid(p.AO, a, t)[..., None]
            al = col[..., 3:4]; pm = np.concatenate([col[..., :3] * al, al], 2).reshape(p.h, ss, p.w, ss, 4).mean((1, 3))
            rgb = pm[..., :3] / np.maximum(pm[..., 3:4], 1e-4); r = np.concatenate([rgb, pm[..., 3:4]], 2)
            img[p.y - gut:p.y + p.h + gut, p.x - gut:p.x + p.w + gut] = np.pad(r, ((gut, gut), (gut, gut), (0, 0)), mode="edge")
        return Image.fromarray(np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8), "RGBA")
    def bake_ao(self, k=0.75, maxd=16.0, skip=()):
        """oclusão por vértice (raios contra a malha inteira) nos recortes de uso único"""
        from render import ao
        T = self.tris(); acc = {}
        for b, L in self.m.items():
            for P, N, A, Tt, Q, pt in L:
                p = self.patches[pt]
                if p.kw.get("ao") is None: continue
                m, n = p.kw["ao"]; o = ao(T, P.reshape(-1, 3), N.reshape(-1, 3), maxd)
                g = acc.setdefault(pt, [np.zeros((m, n)), np.zeros((m, n))])
                fa, ft = A.reshape(-1) * (n - 1), Tt.reshape(-1) * (m - 1)
                for di in (0, 1):
                    for dj in (0, 1):
                        i = np.clip(np.floor(ft).astype(int) + di, 0, m - 1); j = np.clip(np.floor(fa).astype(int) + dj, 0, n - 1)
                        w = (1 - np.abs(ft - i)).clip(0) * (1 - np.abs(fa - j)).clip(0) + 1e-6
                        np.add.at(g[0], (i, j), (1 - k * o) * w); np.add.at(g[1], (i, j), w)
        for pt, (s, w) in acc.items():
            f = np.where(w > 1e-3, s / np.maximum(w, 1e-9), np.nan)
            for _ in range(40):                                                    # preenche células sem amostra
                if not np.isnan(f).any(): break
                q = np.pad(f, 1, constant_values=np.nan); f = np.where(np.isnan(f), np.nanmean(np.stack([q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]]), 0), f)
            self.patches[pt].AO = np.nan_to_num(f, nan=1.0)
    # ---- saída
    def to_json(self, visible=(84, 60, 6)):
        W = self.tex; bones = []
        for name, par, piv in self.bones:
            jb = {"name": name}
            if par: jb["parent"] = par
            jb["pivot"] = [num(x * self.k, 4) for x in piv]
            if self.m[name]:
                pos, nor, uvs = {}, {}, {}; pl, nl, ul, polys = [], [], [], []
                def ix(d, l, key):
                    if key not in d: d[key] = len(l); l.append(list(key))
                    return d[key]
                for P, N, A, T, Q, pt in self.m[name]:
                    p = self.patches[pt]; dg = 2 if self.k != 1 or pt in ("tooth", "eye", "claw", "gem") else 1
                    for q in Q:
                        f = []
                        for a in q:
                            u = (p.x + 0.5 + A[a] * (p.w - 1)) / W; v = 1 - (p.y + 0.5 + T[a] * (p.h - 1)) / W
                            f.append([ix(pos, pl, tuple(num(x * self.k, dg) for x in P[a])), ix(nor, nl, tuple(num(round(x * 12) / 12, 2) for x in N[a])), ix(uvs, ul, (num(u, 4), num(v, 4)))])
                        polys.append(f)
                jb["poly_mesh"] = {"normalized_uvs": True, "positions": pl, "normals": nl, "uvs": ul, "polys": polys}
            bones.append(jb)
        return {"format_version": "1.12.0", "minecraft:geometry": [{"description": {"identifier": self.ident, "texture_width": W, "texture_height": W,
                "visible_bounds_width": visible[0], "visible_bounds_height": visible[1], "visible_bounds_offset": [0, visible[2], 0]}, "bones": bones}]}

def num(x, k):
    r = round(float(x), k); return int(r) if r == int(r) else r

def grid_normals(P, closed):
    if closed: du = np.roll(P, -1, 1) - np.roll(P, 1, 1)
    else: du = np.gradient(P, axis=1) if P.shape[1] > 1 else np.zeros_like(P)
    dv = np.gradient(P, axis=0) if P.shape[0] > 2 else np.repeat((P[-1:] - P[:1]), P.shape[0], 0)
    # anéis degenerados (pontas): usa a tangente em volta do anel vizinho
    s = np.linalg.norm(du, axis=2).max(1)
    for i in range(P.shape[0]):
        if s[i] < 1e-5:
            k = i + 1 if i + 1 < P.shape[0] and s[min(i + 1, P.shape[0] - 1)] > 1e-5 else i - 1; du[i] = du[k]
    return nzr(np.cross(du, dv))

def up_grid(G, a, t):
    m, n = G.shape[:2]; x = np.clip(a * (n - 1), 0, n - 1.0001); y = np.clip(t * (m - 1), 0, m - 1.0001); i = y.astype(int); j = x.astype(int); fy = y - i; fx = x - j
    if G.ndim == 3: fy = fy[..., None]; fx = fx[..., None]
    fx = fx * fx * (3 - 2 * fx) if G.ndim == 9 else fx
    return (G[i, j] * (1 - fx) + G[i, j + 1] * fx) * (1 - fy) + (G[i + 1, j] * (1 - fx) + G[i + 1, j + 1] * fx) * fy

class Ctx:
    """coordenadas de cada texel: a (0 dorso .. 1 barriga), t (0..1 ao longo), s/w em unidades do modelo"""
    def __init__(self, p, a, t):
        self.p = p; self.a = a; self.t = t; k = p.kw
        if p.S is not None: self.s = up_grid(p.S, a, t); self.w = up_grid(p.W, a, t)
        else: self.s = t * k.get("L", 1.0); self.w = a * k.get("C", 1.0)
        self.L = float(k.get("L", p.S.max() if p.S is not None else 1)); self.per = k.get("per", False)
        self.dx = max(1e-4, float(np.median(np.abs(np.diff(self.w, axis=1))))); self.dy = max(1e-4, float(np.median(np.abs(np.diff(self.s, axis=0)))))

# ==================================================================== lofts
class Loft:
    """anéis ao longo de uma curva. sec: {'w','t','b','n'} funções/arrays por anel (meia largura, altura dorsal, altura ventral, expoente)"""
    def __init__(self, path, S, w, t, b, n=2.0, nu=16, bumps=(), nb=None):
        S = np.asarray(S, float); self.S = S; self.path = path; f = lambda q: np.broadcast_to(np.asarray(q(S) if callable(q) else q, float), S.shape)
        c, d, y, x = path.at(S); self.c, self.d, self.y, self.x = c, d, y, x; self.nu = nu
        th = 2 * math.pi * np.arange(nu) / nu; self.th = th; self.a = np.abs((th + math.pi) % (2 * math.pi) - math.pi) / math.pi
        w, t, b, m, n = f(w)[:, None], f(t)[:, None], f(b)[:, None], f(n if nb is None else nb)[:, None], f(n)[:, None]; self.R = ((w + (t + b) / 2) / 2)[:, 0]
        sn, cs = np.sin(th)[None], np.cos(th)[None]; e = np.where(cs >= -1e-9, 2.0 / n, 2.0 / m)
        ox = w * np.sign(sn) * np.abs(sn) ** e; oy = np.where(cs > 0, t, b) * np.sign(cs) * np.abs(cs) ** e
        P = c[:, None] + x[:, None] * ox[..., None] + y[:, None] * oy[..., None]
        if len(bumps):
            N = grid_normals(P, True); N = N * (1 if np.sum(N * (P - c[:, None])) >= 0 else -1); deg = (np.degrees(th) + 180) % 360 - 180
            D = np.zeros(P.shape[:2])
            for q in bumps:                     # (ângulo°, s, largura°, comprimento, altura[, 'one'])
                an, s0, sa, ss, h = q[:5]
                for sgn in ((1,) if (len(q) > 5 or an in (0, 180)) else (1, -1)):
                    da = (deg - an * sgn + 180) % 360 - 180; D += h * np.exp(-(da[None] / sa) ** 2 - ((S[:, None] - s0) / ss) ** 2)
            P = P + N * D[..., None]
        self.P = P; self.N = grid_normals(P, True); self.N *= 1 if np.sum(self.N * (P - c[:, None])) >= 0 else -1
    def maps(self):
        """(s, w) físicos numa grade regular (anel, meia volta) para a pintura não esticar"""
        h = self.nu // 2 + 1; Q = self.P[:, :h]; w = np.concatenate([np.zeros((len(self.S), 1)), np.cumsum(np.linalg.norm(np.diff(Q, axis=1), axis=2), 1)], 1)
        s = np.concatenate([np.zeros((1, h)), np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=2), 0)], 0); s = np.repeat(s.mean(1, keepdims=True), h, 1); return s, w

def emit_loft(M, L, segs, patch, T=None, tile=None, tip0=False, tip1=False, capa=(32, 66)):
    """segs: [(osso, i0, i1, calota)] calota: '-' no começo, '+' no fim, '' nenhuma. T: 0..1 por anel (recorte único) ou tile: fase por anel."""
    nu = L.nu; A = L.a
    if tile is None:
        T = (L.S - L.S[0]) / (L.S[-1] - L.S[0]) if T is None else np.asarray(T, float); p = M.patches[patch]
        if p.S is None:
            s, w = L.maps(); m = len(L.S); g = np.linspace(0, 1, m); p.S = np.stack([np.interp(g, T, s[:, j]) for j in range(s.shape[1])], 1); p.W = np.stack([np.interp(g, T, w[:, j]) for j in range(s.shape[1])], 1)
    for bone, i0, i1, cap in segs:
        if tile is None: M.grid(bone, L.P[i0:i1 + 1], patch, A[None], T[i0:i1 + 1, None], N=L.N[i0:i1 + 1], closed=True)
        else:
            i = i0
            while i < i1:                       # um pedaço por ladrilho (a fase volta a 0)
                k = math.floor(tile[i] + 1e-6); j = i + 1
                while j < i1 and tile[j] < k + 1 - 1e-6: j += 1
                M.grid(bone, L.P[i:j + 1], patch, A[None], np.clip(tile[i:j + 1] - k, 0, 1)[:, None], N=L.N[i:j + 1], closed=True); i = j
        for ch in cap:
            i, sg = (i0, -1.0) if ch == "-" else (i1, 1.0); c = L.c[i]; o = L.P[i] - c; r = np.linalg.norm(o, axis=1, keepdims=True); d = L.d[i] * sg
            Ps = [L.P[i]]; Ns = [L.N[i]]
            for f in capa:
                q = math.radians(f); Ps.append(c + o * math.cos(q) + d * r * math.sin(q)); Ns.append(nzr(o / r * math.cos(q) + d * math.sin(q)))
            if tile is None: t0 = T[i]; dt = 0.012 * len(L.S) / max(4, len(L.S)); ts = [t0 + sg * dt * k for k in range(len(Ps))]; ts = [x if 0 <= x <= 1 else t0 - sg * dt * k for k, x in enumerate(ts)]
            else:
                R = float(r.mean()); dt = R * math.radians(33) / max(1e-6, M.patches[patch].kw["k"] * R); f0 = tile[i] - math.floor(tile[i] + 1e-6)
                if sg > 0 and f0 < 1e-6: f0 = 1.0
                ts = [f0 + sg * dt * k for k in range(len(Ps))]; ts = [x if 0 <= x <= 1 else f0 - sg * dt * k for k, x in enumerate(ts)]
            M.grid(bone, np.array(Ps), patch, A[None], np.array(ts)[:, None], N=np.array(Ns), closed=True, out=np.array(Ns))
    for flag, i, sg in ((tip0, 0, -1), (tip1, len(L.S) - 1, 1)):    # fecha a ponta
        if flag:
            bone = segs[0][0] if i == 0 else segs[-1][0]; c = L.c[i]; o = L.P[i] - c; r = np.linalg.norm(o, axis=1, keepdims=True); k = float(flag) if flag is not True else 1.0; Ps = [L.P[i]]; Ns = [L.N[i]]
            for f in (30, 60, 89.9):
                q = math.radians(f); Ps.append(c + o * math.cos(q) + L.d[i] * sg * r.mean() * k * math.sin(q)); Ns.append(nzr(o / r * math.cos(q) + L.d[i] * sg * math.sin(q)))
            t = (T[i] if tile is None else np.clip(tile[i] % 1.0, 0.02, 0.98)); M.grid(bone, np.array(Ps), patch, A[None], np.full((4, 1), t), N=np.array(Ns), closed=True, out=np.array(Ns))

def rings(L, step, marks, tilefn=None):
    """amostras de s: passo ~step(s), passando exatamente pelos marcos (juntas) e pelas bordas de ladrilho"""
    must = sorted(set([0.0, float(L)] + [float(np.clip(m, 0, L)) for m in marks])); out = [must[0]]
    for a, b in zip(must, must[1:]):
        if b - a < 1e-6: continue
        n = max(1, int(round((b - a) / (step((a + b) / 2) if callable(step) else step)))); out += [a + (b - a) * k / n for k in range(1, n + 1)]
    return np.array(out)

def tile_phase(S, Rfn, k):
    """fase do ladrilho (comprimento do ladrilho = k * raio local)"""
    g = np.linspace(0, S[-1], 4000); f = np.concatenate([[0], np.cumsum(1.0 / (k * np.maximum(0.6, Rfn((g[1:] + g[:-1]) / 2))) * np.diff(g))]); return np.interp(S, g, f), g, f

def chain_rings(path, marks, Rfn, k, step):
    """anéis de uma cadeia com ladrilho: inclui as juntas e as fronteiras de ladrilho. Devolve (S, fase)"""
    L = path.L; _, g, f = tile_phase(np.array([0, L]), Rfn, k); ti = [float(np.interp(i, f, g)) for i in range(1, int(f[-1]) + 1)]
    ms = sorted(set([0.0, L] + [float(m) for m in marks])); tt = []
    for x in ti:                                # fronteira quase em cima de uma junta: puxa a fase (evita anel fininho)
        tt.append(x)
    S = rings(L, step, ms + tt); return S, np.interp(S, g, f)

# ==================================================================== peças
def cone(M, bone, pts, r0, r1, patch, up=(0, 1, 0), nu=6, nv=4, flat=1.0, root=1.0):
    """chifre/garra/dente: tubo curvo afinando pelos pontos"""
    p = Path(pts, up=up, dens=12) if len(pts) > 2 else Path([pts[0], (np.asarray(pts[0], float) + np.asarray(pts[1], float)) / 2, pts[1]], up=up, dens=8)
    S = np.linspace(0, p.L, nv + 1); u = S / p.L; r = r0 + (r1 - r0) * u ** 0.9; r[0] *= root; r = np.where(u > 0.999, r1 * 0.25, r)
    L = Loft(p, S, r, r * flat, r * flat, 2.0, nu); M.grid(bone, L.P, patch, L.a[None], u[:, None], N=L.N, closed=True)

def spike(M, bone, base, tip, width, thick, wdir, patch, curve=(0, 0, 0), n=None, prof=None, tw=None):
    """lâmina/espinho em losango (quina no meio): 4 faixas com aresta viva. wdir = direção da largura"""
    b, t = np.asarray(base, float), np.asarray(tip, float); cv = np.asarray(curve, float); n = n or (1 if np.linalg.norm(t - b) < 10.5 else 2); u = np.linspace(0, 1, n + 1); c = b + (t - b) * u[:, None] + cv * (4 * u * (1 - u))[:, None]
    D = np.gradient(c, axis=0); D = nzr(D); W = np.asarray(wdir, float)[None] - D * (D @ np.asarray(wdir, float))[:, None]; W = nzr(W); H = np.cross(D, W)
    pf = np.array([prof(x) for x in u]) if prof else (1 - u) ** 0.85 * (0.85 + 0.6 * u); w = width / 2 * pf; h = thick / 2 * pf
    for sw in (1, -1):
        for sh in (1, -1):
            P = np.stack([c + W * (w * sw)[:, None], c + H * (h * sh)[:, None]], 1)
            nn = nzr(H * sh * (width / 2) + W * sw * (thick / 2)); N = np.stack([nn, nn], 1)
            M.grid(bone, P, patch, np.array([[0.0, 1.0]]), u[:, None], N=N, out=N)

def lock(M, bone, pts, w, h, patch, up=(0, 1, 0), nu=6, nv=6, prof=None):
    """mecha/pluma com volume: loft achatado, afinando nas pontas"""
    p = Path(pts, up=up, dens=10); S = np.linspace(0, p.L, nv + 1); u = S / p.L; pf = np.array([prof(x) for x in u]) if prof else np.sin(np.pi * np.clip(0.12 + 0.88 * u, 0, 1)) ** 0.7
    pf = np.maximum(pf, 0.02); L = Loft(p, S, w / 2 * pf, h / 2 * pf, h / 2 * pf, 2.0, nu); M.grid(bone, L.P, patch, L.a[None], u[:, None], N=L.N, closed=True)

def sheet(M, bone, P, patch, A, T, thick=0.3):
    """membrana: duas folhas (frente e verso) com a normal certa em cada lado"""
    N = grid_normals(P, False); 
    for sg in (1, -1): M.grid(bone, P + N * sg * thick / 2, patch, A, T, N=N * sg, out=N * sg)

def dome(M, bone, c, n, up, rx, ry, rz, patch, nr=4, nu=10):
    """calota (olho/gema): eixo n para fora; UV planar"""
    n = nz(n); y = nz(np.asarray(up, float) - n * (np.asarray(up, float) @ n)); x = np.cross(y, n); th = 2 * math.pi * np.arange(nu) / nu; P, N, A, T = [], [], [], []
    for i in range(nr + 1):
        q = math.pi / 2 * i / nr; r = math.sin(q); z = math.cos(q); ex, ey = np.cos(th) * r, np.sin(th) * r
        P.append(np.asarray(c, float) + x * (ex * rx)[:, None] + y * (ey * ry)[:, None] + n * z * rz); N.append(nzr(x * (ex / rx)[:, None] + y * (ey / ry)[:, None] + n * z / rz)); A.append(0.5 + ex * 0.49); T.append(0.5 - ey * 0.49)
    M.grid(bone, np.array(P), patch, np.array(A), np.array(T), N=np.array(N), closed=True, out=np.array(N))

# ==================================================================== pintura: ruído e padrões periódicos em s
def h2(i, j, seed=0):
    h = (np.asarray(i, np.int64) * 374761393 + np.asarray(j, np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF; return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0
def noise(x, y, seed=0, py=None):
    xi, yi = np.floor(x), np.floor(y); u, v = x - xi, y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); f = (lambda q: np.mod(q, py)) if py else (lambda q: q)
    a, b, c, d = h2(xi, f(yi), seed), h2(xi + 1, f(yi), seed), h2(xi, f(yi + 1), seed), h2(xi + 1, f(yi + 1), seed); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
def fbm(x, y, seed=0, oc=3, py=None):
    s = t = 0.0; am = 1.0
    for k in range(oc): s = s + noise(x * 2 ** k, y * 2 ** k, seed + 17 * k, py * 2 ** k if py else None) * am; t += am; am *= 0.5
    return s / t

def scales(c, ls, ws, seed=1, pointed=0.0, lt=1.8, flat=0.3, dirn=1.0, s=None, w=None):
    """escamas imbricadas com altura (borda livre para +s*dirn). Devolve dict(h 0..1, id, d, x, e)"""
    s = (c.s if s is None else s) * dirn; w = c.w if w is None else w; nper = None
    if c.per: nper = max(2, 2 * int(round(c.L / (2 * ls)))); ls = c.L / nper
    i = np.floor(s / ls); sh = s.shape; found = np.zeros(sh, bool); X, D, E, I = (np.zeros(sh) for _ in range(4))
    for ro in (-2, -1, 0):
        r = i + ro; off = 0.5 * np.mod(r, 2); j = np.round(w / ws - off); x = (w - (j + off) * ws) / (0.6 * ws); d = (s - r * ls) / (lt * ls); dd = np.maximum(0, d - flat) / (1 - flat)
        e = (1 - pointed) * np.sqrt(x * x + dd * dd) + pointed * (np.abs(x) + dd); tk = (d >= 0) & (e < 1) & ~found
        X[tk], D[tk], E[tk] = x[tk], d[tk], e[tk]; I[tk] = h2(np.mod(r, nper)[tk] if nper else r[tk], j[tk], seed); found |= tk
    h = (0.25 + 0.75 * D) * np.sqrt(np.clip(1 - 0.75 * E ** 3, 0, 1)); return dict(h=h, id=I, d=D, x=X, e=E, ls=ls)

def cells(c, sx, sy, seed=3, s=None, w=None, jit=0.8, warp=0.0):
    """células irregulares (Voronoi): borda (0 na fronteira), id, distância ao centro. sx em volta, sy ao longo"""
    s = c.s if s is None else s; w = c.w if w is None else w; ny = None
    if c.per: ny = max(1, int(round(c.L / sy))); sy = c.L / ny
    x, y = w / sx, s / sy
    if warp: x, y = x + warp * (fbm(x * 0.9, y * 0.9, seed + 5, 2, ny and None) - 0.5) * (0 if c.per else 1), y
    xi, yi = np.floor(x), np.floor(y); f1 = np.full(x.shape, 9.0); f2 = f1.copy(); I = np.zeros(x.shape)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = xi + dx, yi + dy; hy = np.mod(cy, ny) if ny else cy; hx = np.abs(cx + 0.0)
            px = cx + 0.5 + (h2(hx, hy, seed) - 0.5) * jit; py = cy + 0.5 + (h2(hx, hy, seed + 3) - 0.5) * jit; d = np.hypot(x - px, y - py); m = d < f1
            f2 = np.where(m, f1, np.minimum(f2, d)); I = np.where(m, h2(hx, hy, seed + 9), I); f1 = np.where(m, d, f1)
    return f2 - f1, I, f1

def blur(h, r, per=False):
    r = int(max(1, r)); k = 2 * r + 1
    for ax in (0, 1):
        md = "wrap" if (per and ax == 0) else "reflect"; pd = [(0, 0), (0, 0)]; pd[ax] = (r + 1, r); q = np.cumsum(np.pad(h, pd, mode=md), axis=ax); h = (np.take(q, range(k, q.shape[ax]), ax) - np.take(q, range(0, q.shape[ax] - k), ax)) / k
    return h

def relief(c, col, h, k=1.0, light=(-0.5, -0.28, 0.82), cav=0.5, spec=0.0, amb=0.35, r=None):
    """ilumina a cor com o relevo h (unidades do modelo): luz vinda do dorso e da frente + cavidades escuras"""
    q = np.pad(h, 1, mode="edge")
    if c.per: q[0, 1:-1], q[-1, 1:-1] = h[-1], h[0]
    gx = (q[1:-1, 2:] - q[1:-1, :-2]) / (2 * c.dx) * k; gy = (q[2:, 1:-1] - q[:-2, 1:-1]) / (2 * c.dy) * k
    L = nz(light); inv = 1 / np.sqrt(gx * gx + gy * gy + 1); dt = (-gx * L[0] - gy * L[1] + L[2]) * inv; sh = amb + (1 - amb) * np.clip(dt, 0, 2) / L[2]
    R = r or max(2, int(0.8 / c.dx)); cv = h - blur(h, R, c.per); sh = sh * np.clip(1 + cav * cv / (np.abs(cv).mean() * 3 + 1e-6), 0.35, 1.3)
    out = col * np.clip(sh, 0.12, 1.55)[..., None]
    if spec:
        H = nz(L + np.array([0, 0, 1.0])); sp = np.clip((-gx * H[0] - gy * H[1] + H[2]) * inv, 0, 1) ** 28; out = out + (spec * sp)[..., None]
    return out
