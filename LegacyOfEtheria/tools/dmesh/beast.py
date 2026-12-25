"""Feras do povo beastkin em malha: peças esculpidas (tronco, membros com cotovelo/joelho/jarrete, mãos e patas com garras, cabeças de
felino/lobo, orelhas, mechas de pelo, cauda, asas de penas) e pinturas de pelagem. Escultura em unidades 4x (altura ~128 = 32 px); Mesh.k reduz.
Referências: wiki de Tensura (Carrion: Royal Beast Form; Suphia: tigre branco comum; Grucius: lobisomem de pelo cinza) e o modelo do mod."""
import math
import numpy as np
from kit import *
from parts import on_surface, p_cone, p_eye, p_flat

X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
def rx(p, o, deg):
    """gira p em torno de o no eixo X (graus positivos = inclina para a frente, -Z)"""
    return np.asarray(o, float) + rot((1, 0, 0), -deg) @ (np.asarray(p, float) - np.asarray(o, float))

# ==================================================================== pinturas
def p_fur(pal, ls=5.0, ws=3.4, belly=0.66, soft=0.10, marks=None, dirn=1.0, rel=0.7, seed=1, spec=0.05, strand=0.10, extra=None):
    """pelagem: tufos imbricados + fios finos; dorso -> flanco -> barriga; marks(c) = máscara de listras 0..1; extra(c, col, h) ajusta"""
    def fn(c):
        q = scales(c, ls, ws, seed, 0.9, lt=2.7, flat=0.05, dirn=dirn, w=c.w + 0.9 * (fbm(c.w * 0.25, c.s * 0.25, seed + 40, 2) - 0.5) * ws)
        fq = min(2.0, 0.27 / max(1e-3, float(np.median(np.abs(np.diff(c.w, axis=1)))))); f1 = fbm(c.w * fq * 0.40, c.s * fq * 0.07, seed + 3, 2); f2 = fbm(c.w * fq, c.s * fq * 0.13, seed + 9, 2)
        col = mix(pal["dors"], pal["flank"], smooth(0.06, 0.42, c.a + (f1 - 0.5) * 0.14)); m = smooth(belly - soft, belly + soft, c.a + (f1 - 0.5) * 0.30); col = mix(col, pal["belly"], m)
        if marks is not None: k = np.clip(marks(c, f1, f2), 0, 1); col = mix(col, pal["mark"], k)
        col = col * (0.90 + 0.18 * q["id"])[..., None]; col = mix(col, np.clip(col * 1.45 + 0.03, 0, 1), 0.45 * smooth(0.55, 1.0, q["d"]) * smooth(1.0, 0.6, q["e"]))
        col = col * (1 - strand + 2 * strand * f2)[..., None]; col = mix(col, col * 0.45, 0.16 * smooth(0.82, 1.0, q["e"])); h = q["h"] * rel * 0.45 + 0.30 * f2 * rel
        if extra is not None: col, h = extra(c, col, h)
        return relief(c, col, h, 1.0, cav=0.45, spec=spec, light=(-0.40, -0.36 * dirn, 0.84))
    return fn

def p_lock(root, mid, tip, seed=2, n=5):
    """mecha: fios ao longo do comprimento, raiz escura, meio vivo, ponta"""
    def fn(c):
        col = mix(mix(root, mid, smooth(0.0, 0.38, c.t)), tip, smooth(0.55, 1.0, c.t)); st = fbm(c.a * n * 3, c.t * 1.6, seed, 3); g = 0.5 + 0.5 * np.cos((c.a * n + 0.5 * np.sin(c.t * 4)) * 2 * math.pi)
        return np.clip(col * (0.62 + 0.46 * st + 0.22 * g)[..., None] * (1.10 - 0.35 * smooth(0.5, 1.0, c.a))[..., None], 0, 1)
    return fn

def p_feather(root, mid, tip, shaft, bars=None, seed=5):
    """pena: a = 0 raque .. 1 borda; barbas oblíquas, ponta clara/escura"""
    def fn(c):
        col = mix(mix(root, mid, smooth(0.05, 0.45, c.t)), tip, smooth(0.62, 0.92, c.t)); b = np.cos((c.t * 26 - c.a * 5.0) * 2 * math.pi); col = col * (0.92 + 0.07 * b + 0.14 * (fbm(c.a * 5, c.t * 30, seed) - 0.5))[..., None]
        if bars is not None: col = mix(col, bars, 0.45 * smooth(0.35, 0.8, np.cos((c.t * 5.5 + 0.25 * c.a) * 2 * math.pi)) * smooth(0.15, 0.3, c.t) * smooth(0.9, 0.75, c.t))
        col = mix(col, shaft, smooth(0.10, 0.04, c.a) * 0.8); return np.clip(col * (1.06 - 0.30 * smooth(0.65, 1.0, c.a))[..., None], 0, 1)
    return fn

def p_metal(c0, c1, line, rivet=False):
    def fn(c):
        col = mix(c0, c1, 0.5 + 0.5 * np.cos((c.a * 1.3 + 0.12) * 2 * math.pi)) * (0.95 + 0.1 * fbm(c.a * 6, c.t * 9, 3))[..., None]; e = np.minimum(np.minimum(c.t, 1 - c.t) * 1.0, 1.0)
        col = mix(col, line, 0.8 * smooth(0.13, 0.10, e) * smooth(0.055, 0.075, e)); col = mix(col, np.clip(c0 * 1.35, 0, 1), 0.8 * smooth(0.055, 0.02, e)); col = col + (0.45 * np.exp(-((c.a - 0.24) / 0.06) ** 2))[..., None]; return np.clip(col, 0, 1)
    return fn

def p_rope(c0, c1, n=9):
    """corda dourada torcida (pulseiras e cinto do Carrion)"""
    def fn(c):
        q = (c.a * n + c.t * 1.2) % 1.0; h = np.sin(q * math.pi); col = mix(c1 * 0.55, mix(c1, c0, smooth(0.3, 0.9, h)), smooth(0.05, 0.35, h)); return np.clip(col * (0.72 + 0.40 * np.sin(np.clip(c.t, 0, 1) * math.pi))[..., None], 0, 1)
    return fn

def p_cloth(base, fold, trim, trim2, tw=0.10):
    """pano: dobras verticais, barra dourada nas bordas (a=0/1) e em baixo (t=1)"""
    def fn(c):
        f = 0.5 + 0.5 * np.sin(c.a * 17 + 2.2 * np.sin(c.t * 3 + c.a * 4)); col = mix(base, fold, f * smooth(0.0, 0.5, c.t) * 0.9) * (0.92 + 0.14 * fbm(c.a * 26, c.t * 40, 6, 2))[..., None]
        e = np.minimum(np.minimum(c.a, 1 - c.a), (1 - c.t) * 1.2); g = mix(trim, trim2, 0.5 + 0.5 * np.cos(c.t * 60 + c.a * 40)); col = mix(col, g, smooth(tw, tw * 0.82, e)); col = mix(col, trim2 * 0.45, 0.8 * np.exp(-((e - tw) / 0.012) ** 2)); return np.clip(col, 0, 1)
    return fn

# ==================================================================== formas básicas
def tube(M, bone, pts, rs, patch, up=(0, 1, 0), nu=8, nv=None, flat=1.0, tip0=False, tip1=0.7, bumps=(), dens=12):
    """tubo pelos pontos com raio (ou (w, t, b)) em cada ponto"""
    p = Path(pts, up=up, dens=dens) if len(pts) > 2 else Path([pts[0], (np.asarray(pts[0], float) + np.asarray(pts[1], float)) / 2, pts[1]], up=up, dens=dens); R = np.array([(r, r * flat, r * flat) if np.isscalar(r) else r for r in rs], float)
    ks = np.array(p.kn) if len(pts) > 2 else np.array([0, p.L]); nv = nv or max(3, 2 * (len(pts) - 1)); S = np.linspace(0, p.L, nv + 1); f = lambda i: pchip(S, ks, R[:, i]); L = Loft(p, S, f(0), f(1), f(2), 2.0, nu, [(b[0], float(np.interp(b[1], range(len(ks)), ks)), *b[2:]) for b in bumps])
    M.grid(bone, L.P, patch, L.a[None], (S / p.L)[:, None], N=L.N, closed=True)
    for on, i, sg in ((tip0, 0, -1), (tip1, nv, 1)):
        if on:
            c = L.c[i]; o = L.P[i] - c; r = np.linalg.norm(o, axis=1, keepdims=True); Ps = [L.P[i]]; Ns = [L.N[i]]
            for g in (45, 89.9): q = math.radians(g); Ps.append(c + o * math.cos(q) + L.d[i] * sg * r.mean() * float(on) * math.sin(q)); Ns.append(nzr(o / r * math.cos(q) + L.d[i] * sg * math.sin(q)))
            M.grid(bone, np.array(Ps), patch, L.a[None], np.full((3, 1), S[i] / p.L), N=np.array(Ns), closed=True, out=np.array(Ns))
    L.ks = ks; return L

def claw(M, bone, b, d, n, L, r, patch="claw"):
    """garra curva: sai em d e fecha para -n"""
    d, n = nz(d), nz(n); cone(M, bone, [b - d * r * 0.6, b + d * L * 0.55 + n * L * 0.05, b + d * L * 0.95 - n * L * 0.38], r, 0.12, patch, up=n, nu=5, nv=4)

def limb3(M, pts, bones, secs, patch, out, bumps=(), nu=12, step=0.55, mn=2.0):
    """membro contínuo: pts = [raiz dentro do corpo, junta0, junta1, ..., fim]; bones[i] vai da junta i à i+1; secs = [(ponto fracionário, w, t, b)]"""
    p = Path(pts, up=out); ks = p.kn; sx = lambda q: float(np.interp(q, range(len(ks)), ks)); tb = list(zip(*[(sx(q[0]), *q[1:]) for q in secs])); f = lambda i: (lambda s: pchip(s, tb[0], tb[i])); Rf = lambda s: (f(1)(s) + (f(2)(s) + f(3)(s)) / 2) / 2
    J = [0.0] + [ks[i + 1] for i in range(1, len(bones))] + [p.L]; S = rings(p.L, lambda s: max(mn, step * float(Rf(s))), J); L = Loft(p, S, f(1), f(2), f(3), 2.1, nu, [(b[0], sx(b[1]), *b[2:]) for b in bumps]); ix = lambda s: int(np.argmin(np.abs(S - s)))
    emit_loft(M, L, [(b, ix(J[i]), ix(J[i + 1]), "-" if i else "") for i, b in enumerate(bones)], patch); L.sx = sx; return L

def paw(M, b, cb, wrist, d, up, w, th, L, fl, fr, cl, cr, patch, fp_, curl=0.25, nf=4, spread=0.35, thumb=0, back=0.25, hump=0.0):
    """mão/pata: palma + dedos com falange dobrada (osso b) + garras (osso cb). d = direção dos dedos, up = dorso da mão"""
    d = nz(d); up = nz(np.asarray(up, float) - d * (np.asarray(up, float) @ d)); x = np.cross(up, d); a = np.asarray(wrist, float)
    tube(M, b, [a - d * L * back, a + d * L * 0.25 + up * hump, a + d * L * 0.98], [(w * 0.66, th, th), (w * 0.92, th * 1.12, th), (w, th * 0.86, th * 0.8)], patch, up=up, nu=10, nv=5, tip0=0.4, tip1=0.5)
    for i in range(nf):
        t = i / (nf - 1) * 2 - 1; k = a + d * L * (0.86 - 0.12 * t * t) + x * t * (w - fr * 0.9); dd = nz(d + x * t * spread); ln = fl * (1 - 0.16 * t * t); q1 = k + dd * ln * 0.52 + up * ln * 0.14; q2 = k + dd * ln * 0.98 - up * ln * curl
        tube(M, b, [k - dd * ln * 0.2, q1, q2], [fr * 1.02, fr * 1.06, fr * 0.86], fp_, up=up, nu=7, nv=4, tip1=0.6); e = nz(nz(q2 - q1) + dd * 0.3); claw(M, cb, q2 + e * fr * 0.55 + up * fr * 0.18, e, up, cl, cr)
    if thumb:
        k = a + d * L * 0.30 + x * thumb * w * 0.78; dd = nz(d * 0.75 + x * thumb * 0.75 - up * 0.25); q1 = k + dd * fl * 0.42; q2 = k + nz(dd + d * 0.6) * fl * 0.86; tube(M, b, [k - dd * fl * 0.15, q1, q2], [fr * 1.15, fr * 1.05, fr * 0.8], fp_, up=up, nu=7, nv=4, tip1=0.6); e = nz(q2 - q1); claw(M, cb, q2 + e * fr * 0.5, e, up, cl * 0.85, cr)

def ear(M, bone, b, up, fwd, w, h, round_, patch_out, patch_in, depth=0.38, lean=0.0, nu=6, nv=5):
    """orelha em concha: b = base, up = para a ponta, fwd = para onde a concha abre"""
    up = nz(up); f = nz(np.asarray(fwd, float) - up * (np.asarray(fwd, float) @ up)); x = np.cross(up, f); u = np.linspace(0, 1, nv + 1); v = np.linspace(-1, 1, nu + 1)
    ww = w * (np.sqrt(np.clip(1 - (u * 0.98) ** 2.4, 0, 1)) * (0.86 + 0.25 * u) if round_ else (1 - u ** 1.25) * (0.86 + 0.75 * u) + 0.02); P = b + up * (u * h)[:, None, None] + x * (ww[:, None] * v)[..., None] - f * (w * depth * (1 - v[None] ** 2) * (1 - 0.65 * u[:, None]))[..., None] + f * (lean * u ** 2)[:, None, None]
    P = P.reshape(nv + 1, nu + 1, 3); N = grid_normals(P, False); N = N * (1 if np.sum(N @ f) > 0 else -1); a = np.abs(v)[None]
    M.grid(bone, P, patch_in, a, u[:, None], N=N, out=N); M.grid(bone, P - N * w * 0.10, patch_out, a, u[:, None], N=-N, out=-N)
    e = np.concatenate([P[:, 0], P[::-1, -1]]); eb = np.concatenate([(P - N * w * 0.10)[:, 0], (P - N * w * 0.10)[::-1, -1]]); o = nzr(e - (b + up * h * 0.4)); M.grid(bone, np.stack([e, eb], 1), patch_out, np.array([[0.9, 1.0]]), np.linspace(0, 1, len(e))[:, None], N=np.stack([o, o], 1), out=np.stack([o, o], 1))

def tuft(M, bone, b, d, n, L, w, patch, h=0.45, curl=0.25, nu=5, nv=4, sink=0.12, side=0.0):
    """mecha de pelo: nasce em b na direção d e cai para longe de n"""
    d, n = nz(d), nz(n); s = np.cross(n, d); lock(M, bone, [b - d * L * sink, b + d * L * 0.45 + n * L * 0.08 + s * side * L * 0.3, b + nz(d - n * curl + s * side) * L], w, w * h, patch, up=n, nu=nu, nv=nv, prof=lambda u: (0.75 + 0.5 * math.sin(math.pi * min(1, u * 1.15 + 0.1))) * (1 - u ** 2.2))

# ==================================================================== cabeças
class HF:
    """referencial da cabeça: x = esquerda (+X), y = cima, f = frente"""
    def __init__(self, O, pitch=0.0, k=1.0): self.O = np.asarray(O, float); self.f = rot((1, 0, 0), -pitch) @ V(0, 0, -1); self.y = rot((1, 0, 0), -pitch) @ Y; self.k = k
    def p(self, x, y, z): return self.O + (X * x + self.y * y + self.f * z) * self.k

def animal_head(M, H, S, eye_r, ear_, fang, jaw_k=1.0, whisk=True):
    """S: tabelas do perfil {'z','y','w','t','b'} (z = para a frente), 'stop' = z onde começa o focinho, 'eye' = (z, ângulo), 'bumps', 'jaw' = (z, y, w, b)"""
    k = H.k; z0 = S["z"]; pts = [H.p(0, float(pchip(z, z0, S["y"])), z) for z in np.linspace(z0[0], z0[-1], 7)]; P = Path(pts, up=H.y); Ss = np.linspace(0, P.L, 19); zz = np.interp(Ss, P.s, (P.D - H.O) @ H.f / k); st = float(np.interp(S["stop"], zz, Ss)); Ss[np.argmin(np.abs(Ss - st))] = st; zz = np.interp(Ss, P.s, (P.D - H.O) @ H.f / k)
    g = lambda n: (lambda s: k * pchip(np.interp(s, Ss, zz), z0, S[n])); sz = lambda z: float(np.interp(z, zz, Ss)); L = Loft(P, Ss, g("w"), g("t"), g("b"), 2.15, 18, nb=2.8, bumps=[(b[0], sz(b[1]), b[2], b[3] * k, b[4] * k) for b in S["bumps"]]); i = int(np.argmin(np.abs(Ss - st)))
    emit_loft(M, L, [("head", 0, i, "+"), ("snout", i, len(Ss) - 1, "")], "head", tip0=0.5, tip1=0.55); L.sz = sz
    J = S["jaw"]; jp = [H.p(0, y, z) for z, y, *_ in J]; Pj = Path(jp, up=H.y); Sj = np.linspace(0, Pj.L, 11); f = lambda c: pchip(Sj, Pj.kn, [q[c] * k for q in J]); Lj = Loft(Pj, Sj, f(2), f(3), f(4), 2.6, 12, nb=2.1); emit_loft(M, Lj, [("jaw", 0, len(Sj) - 1, "")], "jaw", tip0=0.4, tip1=0.6); L.jaw = Lj
    ze, an = S["eye"]
    for sg in (1, -1):
        M.eye_t = sz(ze) / P.L; p, n = on_surface(L, sz(ze), an * sg, -0.25 * k); dome(M, "head", p, nz(n * 0.75 + H.f * 0.45), nz(H.y + X * sg * S.get("slant", 0.35)), eye_r[0] * k, eye_r[1] * k, 0.75 * k, "eye", nr=3, nu=10)
        # pálpebra/arcada: lâmina de pelo sobre o olho (olhar feroz)
        a, na = on_surface(L, sz(ze + 2.7), (an - 13) * sg, 0.1 * k); m, nm = on_surface(L, sz(ze + 0.1), (an - 13.5) * sg, 0.75 * k); b, nb = on_surface(L, sz(ze - 3.4), (an - 1) * sg, 0.0); lock(M, "head", [a, m, b], 2.3 * k, 1.1 * k, "brow", up=nm, nu=6, nv=5, prof=lambda u: 0.35 + 0.65 * math.sin(math.pi * u) ** 0.6)
        # dentes
        for (zt, hgt, r) in fang["up"]:
            w = float(pchip(zt, z0, S["w"])) * fang["in"]; yb = float(pchip(zt, z0, S["y"])) - float(pchip(zt, z0, S["b"])) * 0.62; q = H.p(sg * w, yb, zt); cone(M, "snout", [q, q - H.y * hgt * 0.6 * k + H.f * 0.25 * k, q - H.y * hgt * k + H.f * 0.1 * k], r * k, 0.05, "tooth", up=H.f, nu=5, nv=3)
        for (zt, hgt, r) in fang["lo"]:
            w = float(np.interp(zt, [q[0] for q in J], [q[2] for q in J])) * 0.74; yb = float(np.interp(zt, [q[0] for q in J], [q[1] + q[3] * 0.5 for q in J])); q = H.p(sg * w, yb, zt); cone(M, "jaw", [q, q + H.y * hgt * k], r * k, 0.05, "tooth", up=H.f, nu=4, nv=2)
        if whisk:
            for j in range(3): p, n = on_surface(L, sz(z0[-1] - 3.4 - j * 0.9), (88 + 11 * j) * sg, -0.1); d = nz(n * 1.0 - H.f * 0.35 + H.y * (0.22 - 0.2 * j)); cone(M, "snout", [p, p + d * 6 * k, p + d * 11 * k - H.y * 1.2 * k], 0.20 * k, 0.05, "tooth", up=H.y, nu=3, nv=3)
        E = ear_; p, n = on_surface(L, sz(E["z"]), E["an"] * sg, -0.9 * k); up = nz(H.y * E["d"][1] + X * sg * E["d"][0] + H.f * E["d"][2]); ear(M, "ear_l" if sg > 0 else "ear_r", p, up, nz(H.f + X * sg * E.get("open", 0.35)), E["w"] * k, E["h"] * k, E["round"], "earout", "earin")
    z1 = z0[-1]; t1 = float(S["t"][-1]); c = H.p(0, float(S["y"][-1]) + t1 * S["npos"][0], z1 + S["npos"][1]); dome(M, "snout", c, nz(H.f + H.y * 0.30), H.y, S["nose"][0] * k, S["nose"][1] * k, S["nose"][2] * k, "nose", nr=3, nu=10); return L

CAT = dict(z=[-10, -6.5, 0, 5, 7.6, 10.0, 13.0, 16.0, 17.8], y=[0.2, 0.8, 0.9, 0.4, -0.8, -2.2, -3.1, -3.4, -3.5], w=[5.0, 9.6, 12.2, 12.0, 10.6, 8.8, 8.3, 7.4, 4.8], t=[4.8, 8.2, 9.4, 8.6, 7.3, 6.6, 6.0, 5.3, 3.4], b=[4.8, 8.0, 8.8, 7.8, 6.2, 4.4, 3.5, 3.4, 2.3],
           stop=7.8, eye=(7.6, 47), slant=0.42, npos=(0.62, 0.9), nose=(3.3, 2.1, 1.8), bumps=[(32, 5.8, 13, 2.6, 1.2), (52, 7.9, 12, 2.2, -1.35), (98, 3.4, 22, 4.5, 1.3), (116, 14.2, 26, 2.8, 1.6), (0, 10.4, 15, 5.0, 0.5)],
           jaw=[(1.0, -6.6, 7.8, 1.8, 3.4), (6.6, -7.4, 7.3, 1.3, 3.5), (11.6, -7.5, 6.0, 1.0, 3.5), (15.6, -7.0, 4.4, 0.9, 3.1)])
DOG = dict(z=[-10, -6.5, 0, 4.5, 7.2, 10.0, 13.5, 17.5, 20.6, 22.4], y=[0.2, 0.9, 1.0, 0.6, -0.5, -1.7, -2.5, -3.0, -3.3, -3.4], w=[4.8, 9.2, 11.2, 10.9, 9.0, 7.2, 6.1, 5.5, 4.8, 3.2], t=[4.6, 7.8, 8.9, 8.1, 6.6, 5.6, 4.9, 4.5, 4.0, 2.7], b=[4.6, 7.6, 8.2, 7.2, 5.6, 4.0, 3.1, 2.8, 2.7, 1.8],
           stop=7.4, eye=(7.2, 46), slant=0.55, npos=(0.35, 0.3), nose=(2.5, 1.9, 1.7), bumps=[(30, 5.4, 13, 2.6, 1.1), (50, 7.6, 12, 2.2, -1.25), (98, 2.6, 22, 4.5, 1.4), (110, 18.4, 24, 3.0, 0.8), (0, 11.0, 14, 5.0, 0.4)],
           jaw=[(1.0, -6.2, 7.0, 1.8, 3.2), (7.2, -6.8, 6.0, 1.2, 3.1), (13.8, -6.9, 4.7, 0.9, 2.7), (19.6, -6.5, 3.5, 0.8, 2.3)])

# ==== humano (Besta Real do leão): rosto, cabelo e asas
def p_face(skin, skin2, hair, mark, iris):
    """meio rosto (a = 0 centro .. 1 = lado, 90°); t = 0 queixo .. 1 topo. Traço de anime: olho afiado, sobrancelha grossa, marcas"""
    def fn(c):
        a, t = c.a, c.t; r = lambda k, w: np.exp(-(k / w) ** 2); col = mix(skin, skin2, 0.75 * smooth(0.45, 0.95, a)); col = col * (0.97 + 0.05 * fbm(a * 9, t * 9, 3))[..., None]
        col = mix(col, skin2 * 0.86, 0.55 * r(t - 0.10, 0.05) * smooth(0.5, 0.1, a)); col = mix(col, skin2 * 0.80, 0.6 * r(a - 0.115, 0.028) * r(t - 0.40, 0.060)); col = mix(col, np.clip(skin * 1.12, 0, 1), 0.7 * r(a, 0.030) * smooth(0.36, 0.40, t) * smooth(0.62, 0.55, t))
        ex, ey = 0.285, 0.505; x = (a - ex) / 0.150; tilt = 0.030 * x; y = (t - ey - tilt); up = 0.040 * np.sqrt(np.clip(1 - np.abs(x) ** 2.2, 0, 1)) * (1 + 0.12 * x); lo = -0.026 * np.sqrt(np.clip(1 - np.abs(x) ** 2.0, 0, 1)); ins = (np.abs(x) < 1) & (y < up) & (y > lo); G = np.ones(a.shape)
        col = mix(col, skin2 * 0.66, 0.65 * np.exp(-((x / 1.25) ** 4 + ((y - 0.008) / 0.062) ** 4))); w = np.where(ins, 1.0, 0.0); col = mix(col, V(0.96, 0.95, 0.92), w); ix = (a - ex + 0.012) / 0.060; iy = (y - 0.006) / 0.043; q = np.hypot(ix, iy); ir = (q < 1) & ins
        ic = mix(iris[1], iris[0], smooth(0.1, 0.9, q)); ic = mix(ic, iris[0] * 0.35, smooth(0.74, 0.98, q)); ic = mix(ic, V(0.05, 0.02, 0.02), smooth(0.36, 0.24, np.hypot(ix * 1.9, iy * 0.85))); ic = mix(ic, V(1, 1, 1), 1.0 * (np.hypot(ix + 0.38, iy - 0.42) < 0.24)); col = np.where(ir[..., None], ic, col); G = np.where(ir & (q < 0.9), 0.35, G)
        ink = V(0.09, 0.05, 0.05); col = mix(col, ink, np.where((np.abs(x) < 1.12), r(y - up - 0.003, 0.0085 + 0.004 * np.clip(x, 0, 1)), 0) * 1.0); col = mix(col, ink, 0.65 * np.where(np.abs(x) < 0.95, r(y - lo, 0.0055), 0)); col = mix(col, ink, r(y - 0.012 - 0.030 * (x - 1), 0.009) * smooth(0.92, 1.02, x) * smooth(1.38, 1.2, x))
        bx = (a - ex + 0.005) / 0.185; by = t - ey - 0.083 - 0.040 * bx; col = mix(col, hair * 0.62, smooth(1.0, 0.75, np.abs(by) / (0.0175 * (1.0 - 0.55 * np.clip(bx, -1, 1)))) * smooth(1.05, 0.95, np.abs(bx)))
        for x0, y0, x1, y1, wd in ((0.13, 0.425, 0.27, 0.290, 0.024), (0.30, 0.440, 0.42, 0.300, 0.026), (0.50, 0.470, 0.56, 0.345, 0.022)):     # riscos escuros sob os olhos
            u = np.clip((y0 - t) / (y0 - y1), -0.2, 1.2); col = mix(col, mark, 0.96 * smooth(1.0, 0.7, np.abs(a - (x0 + (x1 - x0) * u + 0.018 * np.sin(u * 3))) / (wd * np.clip(np.sin(np.clip(u, 0, 1) * math.pi) ** 0.6, 0.02, 1))) * (u > 0) * (u < 1))
        col = mix(col, ink, 0.6 * r(a - 0.052, 0.020) * r(t - 0.352, 0.010)); my = 0.238 - 0.10 * a * a; col = mix(col, V(0.30, 0.10, 0.09), 0.95 * r(t - my, 0.0085) * smooth(0.27, 0.23, a)); col = mix(col, skin2 * 0.75, 0.5 * r(t - my + 0.035, 0.014) * smooth(0.16, 0.10, a)); 
        hl = 0.790 + 0.020 * np.sin(a * 22) - 0.40 * smooth(0.76, 1.0, a); col = mix(col, hair * (0.75 + 0.4 * fbm(a * 30, t * 5, 7))[..., None], smooth(hl - 0.012, hl + 0.012, t)); return np.dstack([np.clip(col, 0, 1), G])
    return fn

def human_head(M, H, neck_, hairc):
    """rosto humano esculpido (nariz, arcada, maçãs, queixo) num loft vertical; a metade de trás é couro cabeludo"""
    k = H.k; ys = [-10.6, -9.6, -7.4, -5.2, -2.8, 0.6, 3.6, 7.2, 10.2, 11.8]; zc = [3.4, 2.6, 1.4, 0.6, 0.2, 0, 0, 0, -0.2, -0.4]; P = Path([H.p(0, y, z) for y, z in zip(ys, zc)], up=H.f); K = P.kn
    f = lambda q: (lambda s: k * pchip(s, K, q)); w = [2.0, 3.6, 5.6, 6.9, 7.7, 8.2, 8.3, 7.6, 5.2, 1.2]; t = [3.0, 4.6, 6.2, 7.0, 7.4, 7.2, 7.5, 6.8, 4.6, 1.2]; b = [2.0, 4.0, 6.6, 8.2, 9.0, 9.4, 9.6, 9.0, 6.4, 1.6]; sy = lambda y: float(np.interp(y, ys, K))
    S = np.unique(np.concatenate([[sy(y) for y in (-10.6, -10.1, -9.2, -8.2, -7.0, -6.0, -5.0, -4.2, -3.4, -2.6, -1.6, -0.4, 0.8, 2.0, 3.2, 4.8, 7.2, 9.2, 10.8, 11.8)]])); L = Loft(P, S, f(w), f(t), f(b), 2.25, 32, nb=2.1, bumps=[(0, sy(-2.9), 7.5, 1.5 * k, 2.0 * k), (0, sy(-0.6), 5.5, 2.4 * k, 1.35 * k), (26, sy(3.0), 15, 1.1 * k, 0.55 * k), (25, sy(0.5), 10, 1.5 * k, -0.75 * k), (50, sy(-2.4), 15, 1.9 * k, 0.55 * k), (0, sy(-9.0), 14, 1.2 * k, 0.6 * k), (0, sy(-5.4), 11, 0.7 * k, 0.5 * k), (0, sy(-6.9), 10, 0.6 * k, 0.35 * k)])
    n = 8; T = ((S - S[0]) / (S[-1] - S[0]))[:, None]; fr = [(i - n) % 32 for i in range(2 * n + 1)]; bk = [(n + i) % 32 for i in range(17)]; M.grid("head", L.P[:, fr], "face", (L.a[fr] * 2)[None], T, N=L.N[:, fr], out=L.N[:, fr]); M.grid("head", L.P[:, bk], "scalp", np.linspace(0, 1, 17)[None], T, N=L.N[:, bk], out=L.N[:, bk]); L.sz = sy; return L

def feather(M, bone, b, d, n, Lg, w, patch, bend=0.10, nv=3, one=False):
    """pena: lâmina dobrada na raque, ponta arredondada, frente e verso"""
    d = nz(d); n = nz(np.asarray(n, float) - d * (np.asarray(n, float) @ d)); x = nz(np.cross(d, n)); u = np.linspace(0, 1, nv + 1); ww = w / 2 * np.array({4: [0.45, 1.0, 1.0, 0.55, 0.3], 3: [0.5, 1.0, 0.92, 0.30], 2: [0.6, 1.0, 0.45]}[nv]); c = np.asarray(b, float) + d * (u * Lg)[:, None] - n * (bend * Lg * u ** 2)[:, None]
    P = np.stack([c - x * ww[:, None] - n * w * 0.10, c, c + x * ww[:, None] - n * w * 0.10], 1); A_ = np.array([[1.0, 0.0, 1.0]])
    if one: N_ = np.repeat(n[None, None], P.shape[0] * 3, 0).reshape(P.shape); M.grid(bone, P, patch, A_, u[:, None], N=N_, out=N_)
    else: sheet(M, bone, P, patch, A_, u[:, None], thick=0.35)

def bird_wing(M, s, l, J, Fd, k=1.0):
    """asa de águia: J = [ombro, cotovelo, punho, ponta da mão]; ossos wing_l0/1/2; primárias, secundárias e 2 fileiras de coberteiras"""
    b0, b1, b2 = (f"wing_{l}{i}" for i in range(3)); n = V(0, 0.10, 1); up = V(0, 0, 1)
    limb3(M, [J[0] - (J[1] - J[0]) * 0.1, J[0], J[1], J[2], J[3]], [b0, b1, b2], [(0, 3.4, 3.4, 3.4), (1, 3.6, 3.8, 3.6), (1.5, 3.4, 3.0, 3.0), (2, 2.9, 2.8, 2.6), (3, 2.4, 2.3, 2.2), (4, 1.3, 1.2, 1.2)], "wfur", up, nu=8, mn=5.0); ang = lambda q: V(s * math.cos(math.radians(q)), math.sin(math.radians(q)), 0); rn = np.random.default_rng(11)
    for j in range(11): u = j / 10; b = J[2] + (J[3] - J[2]) * (1 - u) * 0.98 + V(0, -1.0, 0.25 * (j % 2)); feather(M, b2, b, ang(20 - 88 * u) + V(0, 0, 0.10), n, (54 - 13 * abs(u - 0.22) - 9 * u) * k, 8.4 * k, "prim", 0.07, 4)
    for j in range(10): u = (j + 0.6) / 10; b = J[2] + (J[1] - J[2]) * u + V(0, -1.0, 0.25 * (j % 2)); feather(M, b1, b, ang(-72 - 20 * u) + V(0, 0, 0.12), n, (36 - 5 * u) * k, 8.2 * k, "sec", 0.08, 3)
    for j in range(5): u = (j + 0.4) / 5; b = J[1] + (J[0] - J[1]) * u + V(0, -0.8, 0.25 * (j % 2)); feather(M, b0, b, ang(-94 + 10 * u) + V(0, 0, 0.14), n, (28 - 7 * u) * k, 8.0 * k, "sec", 0.08, 3)
    for row, (ln, wd, pt, z) in enumerate(((25, 8.6, "cov", 0.9), (14, 8.4, "covw", 1.9))):       # brancas em cima, manchando para o marrom
        for side in (1, -1):
            o = dict(bend=0.05, nv=2 if row else 3, one=True); q = lambda x: rn.uniform(0.88, 1.14) * x
            for j in range(9): u = j / 8; b = J[2] + (J[3] - J[2]) * (1 - u) * 0.92 + V(0, 0.4, z * side); feather(M, b2, b, ang(2 - 72 * u) + V(0, 0, 0.05 * side), n * side, q(ln) * k * (1.1 - 0.15 * u), wd * k, pt, **o)
            for j in range(8): u = (j + 0.5) / 8; b = J[2] + (J[1] - J[2]) * u + V(0, 0.4, z * side); feather(M, b1, b, ang(-76 - 16 * u) + V(0, 0, 0.05 * side), n * side, q(ln) * k * 0.95, wd * k, pt, **o)
            for j in range(4): u = (j + 0.5) / 4; b = J[1] + (J[0] - J[1]) * u + V(0, 0.2, z * side); feather(M, b0, b, ang(-94 + 8 * u) + V(0, 0, 0.05 * side), n * side, q(ln) * k * 0.8, wd * k, pt, **o)
