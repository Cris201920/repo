"""Veldora — dragão negro alado e bípede (referências 55887fb1 e as capturas 3D a34a53be/be2cfd95/e053d022): agachado, pescoço longo
pendente, peito azul-claro musculoso, rede azul nas pernas e na cauda, plumas brancas nos ombros, garras brancas, asas em capa."""
import math
import numpy as np
from kit import *
from parts import *

INK, INK2, SK, SK2, SK3, WH = C("#0c1328"), C("#1b2849"), C("#a2c2fb"), C("#7ea2e8"), C("#5072ba"), C("#f4f8ff")

def p_neck(ls=3.0, ws=4.6, belly=2.0, dirn=1.0, glint=0.6, seed=2, rel=0.8):
    """escamas negras com riscos azul-claros nas bordas (pescoço, braços da asa)"""
    def fn(c):
        S = scales(c, ls, ws, seed, 0.55, dirn=dirn); col = mix(INK, INK2, smooth(0.2, 0.9, S["d"]) * 0.8); on = (S["id"] > 1 - glint).astype(float)
        rm = smooth(0.66, 0.8, S["e"]) * smooth(0.99, 0.9, S["e"]) * smooth(0.45, 0.8, S["d"]); col = mix(col, mix(SK2, SK, smooth(0.6, 0.9, S["id"])), rm * (0.25 + 0.7 * on)); h = S["h"] * rel
        if belly < 1:
            n = max(1, round(c.L / 5.5)) if c.per else c.L / 5.5; q = (c.s / c.L * n * dirn - 0.5 * (1 - smooth(belly, 1, c.a))) % 1.0; cb = mix(SK3, SK, smooth(0, 0.6, q)); cb = mix(cb, INK, 0.9 * smooth(0.88, 0.97, q)); m = smooth(belly, belly + 0.02, c.a)
            col = mix(col, cb, m); h = h * (1 - m) + m * (0.2 + 0.7 * q ** 0.8 * smooth(1.0, 0.92, q)); g = np.exp(-((c.a - belly) / 0.014) ** 2); col = mix(col, INK, 0.8 * g)
        return relief(c, col, h, 1.0, cav=0.35, spec=0.10, light=(-0.42, -0.3 * dirn, 0.84))
    return fn

def net(c, sx, sy, seed=3, lw=0.13, jit=0.75, warp=0.0):
    """células negras separadas por rede azul-clara (pernas, cauda, quadril)"""
    e, I, r = cells(c, sx, sy, seed, jit=jit, warp=warp); w = lw * (0.7 + 0.7 * noise(c.w * 0.35, c.s * 0.35, 9)); m = smooth(w, w + 0.07, e); col = mix(mix(SK2, SK, I), mix(INK, INK2, 0.75 * smooth(0.55, 0.05, r) + 0.15 * I), m)
    return col, m * (0.35 + 0.65 * np.sqrt(np.clip(1 - (r * 1.15) ** 2, 0, 1))), e

def p_tail(c):
    col, h, _ = net(c, 5.4, 5.6, 5, lw=0.15); b = 0.66; n = max(1, round(c.L / 5.0)); q = (c.s / c.L * n - 0.4 * (1 - smooth(b, 1, c.a))) % 1.0; cb = mix(SK2, SK, smooth(0, 0.5, q)); cb = mix(cb, INK2, 0.55 * smooth(0.9, 0.98, q)); m = smooth(b, b + 0.03, c.a); col = mix(col, cb, m); h = h * (1 - m) + m * 0.5 * q
    return relief(c, col, h * 1.1, 1.0, cav=0.3, spec=0.08)

def p_leg(c):
    col, h, _ = net(c, 5.6, 5.2, 11, lw=0.13); m = smooth(0.72, 0.95, c.a) * smooth(0.55, 0.2, c.t); col = mix(col, SK3, 0.45 * m); return relief(c, col, h * 1.2, 1.0, cav=0.3, spec=0.08)

def p_stone(c0=SK, c1=SK2, sx=6.5, sy=7.0, seed=21, lw=0.09, dark=0.0):
    """pedras/músculos azul-claros com contorno escuro (peito, braços)"""
    def fn(c):
        e, I, r = cells(c, sx, sy, seed, jit=0.7); m = smooth(lw * 0.4, lw, e); body = mix(c1, c0, smooth(0.6, 0.0, r) * 0.7 + 0.3 * I); body = body * (0.94 + 0.1 * fbm(c.w * 0.8, c.s * 0.8, 3))[..., None]; col = mix(INK, body, m)
        return relief(c, col, m * (0.4 + 0.6 * np.sqrt(np.clip(1 - r * r, 0, 1))) * 1.2, 1.0, cav=0.35, spec=0.06)
    return fn

def p_torso(c):
    """tronco: dorso negro com riscos; laterais em rede; frente azul-clara com peitoral e abdome em gomos contornados"""
    a, t = c.a, c.t; back = p_neck(3.0, 4.8)(c); nt, hn, _ = net(c, 6.2, 6.0, 13, lw=0.12, warp=0.4); nt = relief(c, nt, hn * 1.1, 1.0, cav=0.3)
    fr = mix(SK2, SK, 0.35 + 0.65 * fbm(c.w * 0.25, c.s * 0.25, 4)); h = np.zeros_like(a); L = np.zeros_like(a); W = c.w; mid = c.p.W[:, -1].max(); x = (1 - a)          # x: 0 no meio da frente
    def blob(x0, t0, rx, rt, p=2.4):
        nonlocal h, L
        d = (np.abs((x - x0) / rx) ** p + np.abs((t - t0) / rt) ** p) ** (1 / p); hh = np.sqrt(np.clip(1 - d ** 2, 0, 1)); k = d < 1; h = np.where(k, np.maximum(h, hh), h); L = np.maximum(L, np.exp(-((d - 1) / 0.075) ** 2))
    blob(0.165, 0.235, 0.160, 0.125); blob(0.40, 0.17, 0.10, 0.12); blob(0.42, 0.36, 0.09, 0.10); blob(0.40, 0.52, 0.085, 0.075)                      # peitoral, serrátil
    for i, tt in enumerate((0.425, 0.53, 0.63, 0.725)): blob(0.105, tt, 0.100 - 0.006 * i, 0.050); blob(0.275, tt - 0.012, 0.075, 0.056)
    blob(0.0, 0.88, 0.22, 0.10); inside = h > 0; fr = mix(mix(SK3, SK2, 0.5), fr, smooth(0.0, 0.5, h)); fr = mix(fr, INK, 0.92 * np.clip(L, 0, 1)); fr = relief(c, fr, h * 2.4, 1.0, cav=0.2, spec=0.07, light=(-0.35, -0.5, 0.8), amb=0.45)
    w1 = smooth(0.50, 0.44, a + 0.05 * (fbm(t * 9, a * 5, 8) - 0.5)); w2 = smooth(0.30, 0.24, a + 0.06 * (fbm(t * 8, a * 4, 6) - 0.5)); lowt = smooth(0.80, 0.90, t) * smooth(0.95, 0.70, a); col = mix(fr, nt, np.clip(w1 + lowt, 0, 1)); return mix(col, back, w2)

HL = 36.0
def paint_head(c):
    base = p_neck(1.7, 2.5, dirn=-1.0, glint=0.45, rel=0.5)(c); a, t = c.a, c.t
    e, I, r = cells(c, 3.2, 3.6, 31, jit=0.7); pl = relief(c, mix(mix(SK2, SK, I), mix(INK, INK2, smooth(0.6, 0, r)), smooth(0.05, 0.11, e)), smooth(0.05, 0.11, e) * 0.8 * np.sqrt(np.clip(1 - r * r, 0, 1)), 1.0, cav=0.3, spec=0.1); base = mix(base, pl, 0.75)
    eye = np.exp(-((a - 0.41) / 0.06) ** 2 - ((t - 0.42) / 0.06) ** 2); base = mix(base, C("#04060d"), 0.85 * eye); lip = np.exp(-((a - 0.715) / 0.012) ** 2); base = mix(base, SK, 0.55 * lip * smooth(0.25, 0.4, t))
    nz_ = np.exp(-((a - 0.22) / 0.035) ** 2 - ((t - 0.93) / 0.018) ** 2); base = mix(base, C("#020308"), 0.95 * nz_); return mix(base, C("#3c1020") * (0.7 + 0.5 * fbm(a * 9, t * 20, 4))[..., None], smooth(0.735, 0.75, a))
def paint_jaw(c):
    a, t = c.a, c.t; e, I, r = cells(c, 3.0, 3.4, 33, jit=0.7); m = smooth(0.05, 0.12, e); base = relief(c, mix(mix(SK2, SK, I), mix(INK2, INK, 0.5), m), m * 0.7, 1.0, cav=0.3); base = mix(base, SK2, 0.6 * smooth(0.75, 0.95, a)); lip = np.exp(-((a - 0.30) / 0.012) ** 2); base = mix(base, SK, 0.5 * lip)
    return mix(base, C("#7c2f45") * (0.7 + 0.4 * smooth(0.18, 0.0, a))[..., None], smooth(0.285, 0.265, a))

def build(g, info, R):
    bones = [(n, g.bones[n]["parent"], g.bones[n]["pivot"]) for n in g.order]; M = Mesh("geometry.etheria_mesh_veldora", bones); pv = M.piv; k = math.pi
    M.patch("neck", 256, 256, p_neck(3.1, 5.0, 0.72), L=44, C=44, per=True, k=k); M.patch("tail", 224, 224, p_tail, L=44, C=44, per=True, k=k); M.patch("arm", 128, 128, p_neck(3.4, 5.2), L=44, C=44, per=True, k=k)
    M.patch("torso", 224, 320, p_torso, ao=(28, 10)); M.patch("leg", 160, 256, p_leg, ao=(24, 8)); M.patch("fore", 96, 160, p_stone(SK, SK2, 4.6, 5.2), ao=(18, 7)); M.patch("foot", 64, 64, p_leg); M.patch("toe", 40, 48, p_neck(1.5, 2.2, rel=0.4)); M.patch("hand", 48, 48, p_stone(SK2, SK3, 3, 3)); M.patch("digit", 32, 40, p_stone(SK2, SK3, 2.2, 2.2))
    M.patch("claw", 24, 48, p_cone(C("#aebfe6"), C("#ffffff"), spec=0.3)); M.patch("wclaw", 24, 48, p_cone(C("#1a2440"), C("#0a0e1b"), spec=0.5)); M.patch("horn", 24, 64, p_cone(C("#7d97d3"), C("#f7faff"), rib=0.10, spec=0.25)); M.patch("tooth", 12, 24, p_cone(C("#dfe6f5"), C("#ffffff")))
    M.patch("spike", 32, 80, p_spike(C("#1a2748"), C("#0d1428"), C("#7c9ddf"), edge=0.0)); M.patch("plume", 64, 128, p_plume); M.patch("finger", 32, 128, p_cone(C("#141d38"), C("#0b1124"), rib=0.10, spec=0.16))
    M.patch("mem", 256, 256, p_membrane(C("#4f74c2"), C("#86abf0"), C("#a4c3fa"), C("#152243"), alpha=1.0, fold=0.06, nv=4, mott=0.13)); M.patch("eye", 40, 40, p_eye(C("#9fd4ff"), C("#ffffff"), C("#0a1022"), slit=0.12))
    M.patch("brow", 32, 48, p_neck(1.6, 2.4, dirn=1.0, glint=0.8, rel=0.5), L=16, C=7)
    f = nz(info["head_fwd"]); hf = R.HF(pv["rb_head"] + f * 1, f, info["head_up"]); y = hf.y
    nn = len(info["neck"]); N = [f"rb_neck{i}" for i in range(nn)]; T = info["tail"]; nt = len(T)
    ctrl = [pv["rb_head"] + f * 3] + [pv[b] for b in reversed(N[1:])] + [V(0, 99, -21), V(0, 91, -13), V(0, 80, -5), V(0, 68, 5), V(0, 58, 17)] + [pv[b] for b in T] + [np.asarray(info["tail_end"], float)]
    path = Path(ctrl, up=y); s = path.kn; sN = dict(zip(reversed(N), s[1:nn + 1])); c0 = nn; sT = dict(zip(T, s[c0 + 5:])); sh, ch, wa, hp = s[c0 + 1], s[c0 + 2], s[c0 + 3], s[c0 + 4]; t0 = sT[T[0]]
    tab = [(0, 7.6, 7.8, 7.0), (s[1], 8.4, 8.8, 7.8), (s[2], 9.6, 10.0, 8.8), (s[3], 11.2, 11.4, 10.2), (s[4], 13.2, 13.0, 12.2), (s[5], 15.8, 14.6, 14.0), (s[c0], 20, 15.5, 15.5), (sh, 27, 17, 18), (ch, 26, 17.5, 18), (wa, 19.5, 16, 15.5), (hp, 20.5, 17, 16), (t0, 16, 15, 14),
           (sT[T[1]], 13.2, 13, 12.2), (sT[T[3]], 10.4, 10.4, 9.6), (sT[T[5]], 7.8, 8, 7.2), (sT[T[7]], 5.4, 5.6, 5.0), (sT[T[9]], 3.2, 3.4, 3.0), (path.L, 1.4, 1.4, 1.3)]
    J = []; prev = 0.0
    for b in reversed(N): J.append((b, prev, sN[b], "+", "neck")); prev = sN[b]
    J += [("rb_chest", prev, wa, "", "!torso"), ("rb_hips", wa, t0, "-", "!torso")] + [(b, sT[b], sT[T[i + 1]] if i + 1 < nt else path.L, "-", "tail") for i, b in enumerate(T)]
    TL_ = s[c0] - 0; bl = t0 - sN[N[0]]; at = lambda t: sN[N[0]] + bl * t
    bumps = [(180 - 30, at(0.235), 24, bl * 0.11, 4.2), (180, at(0.24), 8, bl * 0.13, -2.2), (104, at(0.20), 20, bl * 0.10, 2.4), (58, at(0.10), 24, bl * 0.12, 4.2), (30, at(0.30), 14, bl * 0.14, 2.6), (0, at(0.35), 10, bl * 0.3, -1.4), (72, at(0.80), 26, bl * 0.10, 3.0)]
    bumps += [(180 - 19, at(t), 12, bl * 0.036, 1.6) for t in (0.425, 0.53, 0.63, 0.725)]
    TL = trunk(M, path, J, list(zip(*tab)), k, 0.5, "neck", nu=20, bumps=bumps, s2=sT[T[2]]); boneat = lambda q: next((j[0] for j in J if j[1] <= q <= j[2]), T[-1])
    # ---- espinhos do dorso: lâminas negras irregulares com fio azul
    q = 3.0; i = 0; rng = np.random.RandomState(7)
    while q < path.L - 6:
        r = float(TL.R_(q)); c, d, u, sx = [v[0] for v in path.at(q)]; tail = q > t0; big = 1.0 if i % 3 == 0 else 0.62; Ln = ((10 + 6 * smooth(0, s[c0], q)) if not tail else 4.5 + 0.55 * r) * big * (0.85 + 0.3 * rng.rand())
        p, n = on_surface(TL, q, 0, -0.9); spike(M, boneat(q), p, p + d * Ln * 0.72 + u * Ln * 0.85, 6.4 if not tail else 2.6 + 0.3 * r, 2.4 if not tail else 1.4, d, "spike", curve=-u * Ln * 0.06)
        if not tail:
            for sg in (1, -1):
                for an, kk in ((24, 0.72), (46, 0.55)):
                    if an == 46 and i % 2: continue
                    p, n = on_surface(TL, min(q + 2.4, path.L - 1), an * sg, -0.9); l2 = Ln * kk * (0.8 + 0.4 * rng.rand()); spike(M, boneat(q), p, p + d * l2 * 0.95 + n * l2 * 0.6, 4.6, 1.8, d, "spike")
        q += 5.6 if not tail else 3.0 + 0.5 * r; i += 1
    # ponta da cauda: garras bifurcadas (como a arte)
    c, d, u, sx = [v[0] for v in path.at(path.L - 1.5)]
    for sg, l_, up_ in ((1, 15, 0.25), (-1, 13, -0.05), (0.2, 18, -0.35)): cone(M, T[-1], [c - d * 2, c + d * l_ * 0.5 + sx * sg * 3 + u * up_ * 5, c + d * l_ + sx * sg * 3.6 + u * up_ * 2], 1.8, 0.1, "wclaw", up=u, nu=6, nv=4)
    # ---- plumas brancas em leque nos ombros
    for sg in (1, -1):
        for row, (n_, ln, wd, dy) in enumerate(((6, 40, 9.0, 0), (6, 31, 8.0, -7), (4, 22, 6.5, -13))):
            for j in range(n_):
                u_ = j / (n_ - 1); b0 = V(sg * (15 + 4.5 * row + 3 * math.sin(math.pi * u_)), 101 + dy - 7 * u_, -25 + row * 1.5 + 16 * u_); el = 78 - 46 * u_ - 7 * row; az = 0.42 + 0.28 * row
                dr = nz(V(sg * az, math.sin(math.radians(el)), 0.30 + math.cos(math.radians(el)) * 1.0)); l_ = ln * (1 - 0.18 * abs(u_ - 0.35)); cv = nz(V(sg * 0.5, 0.2, 0.6)) * l_ * 0.13
                lock(M, "rb_chest", [b0 - dr * 3, b0 + dr * l_ * 0.5 + cv, b0 + dr * l_], wd, 2.4, "plume", up=nz(V(sg, 0.25, -0.35)), nu=6, nv=4, prof=lambda x: 0.35 + 0.65 * math.sin(math.pi * min(1, 0.12 + 0.95 * x)) ** 0.7 if x < 0.8 else max(0.02, (1 - x) / 0.2 * 0.80))
    head(M, hf, pv)
    # ---- membros
    for sx, sd in ((1, "l"), (-1, "r")):
        o = V(sx, 0.15, -0.35); h = [pv[f"rb_g{sd}{i}"] for i in (0, 1, 2)] + [pv[f"rb_g{sd}f"]]
        LL = mlimb(M, h[0] + V(-sx * 9, 7, 7), h, V(0, -2, -3), [f"rb_g{sd}{i}" for i in (0, 1, 2)], [(0, 12, 11, 11), (0.5, 15, 13.5, 13), (1, 16.5, 14, 13.5), (1.5, 14.5, 12.5, 12), (1.9, 10.5, 10, 9.4), (2.1, 10.2, 9.6, 9), (2.4, 9.8, 8.6, 9.2), (2.8, 7.0, 6.6, 6.8), (3, 6.6, 6.2, 6.4), (3.5, 5.8, 5.6, 5.6), (4, 6.4, 5.8, 5.4), (5, 6.4, 5.4, 5.0)], "leg", o,
                   [(0, 1.05, 46, 11, 2.2), (90 * sx, 1.35, 34, 10, 2.2, 1), (-90 * sx, 2.35, 34, 8, 2.2, 1), (90 * sx, 2.0, 24, 4, 1.8, 1)])
        toes = [(f"rb_g{sd}f{i}", pv[f"rb_g{sd}f{i}"], rot((0, 1, 0), (i - 1.5) * -24) @ V(0, 0, -1)) for i in range(4)]; foot(M, f"rb_g{sd}f", toes, h[3] + V(0, -0.2, -1), V(0, -0.1, -1), V(0, 1, 0), 8.0, 5.4, 16, "foot", "toe", "claw", 2.8, 10.0)
        hb = h[2] + V(0, 0, 3); cone(M, f"rb_g{sd}2", [hb, hb + V(0, 1.5, 7), hb + V(0, 6, 13)], 3.0, 0.15, "horn", up=V(1, 0, 0), nu=6, nv=4)                       # esporão do calcanhar
        kn = h[1] + V(sx * 2, 4, -7); spike(M, f"rb_g{sd}1", kn, kn + V(sx * 2, 11, -7), 6, 3, V(1, 0, 0), "spike")
        a = [pv[f"rb_a{sd}{i}"] for i in (0, 1)] + [pv[f"rb_a{sd}f"]]; o = V(sx, 0.3, 0)
        mlimb(M, a[0] + V(-sx * 9, 5, 3), a, (a[2] - a[1]) * 0.12, [f"rb_a{sd}0", f"rb_a{sd}1"], [(0, 10, 10, 9), (0.6, 12.5, 11.5, 10), (1, 12.5, 12, 10.5), (1.3, 10.4, 10, 9), (1.65, 8.2, 7.8, 7.8), (2, 7.2, 7, 7), (2.3, 8.2, 7.8, 7.6), (2.75, 5.6, 5.4, 5.4), (3, 5.0, 4.8, 4.8), (4, 5.2, 4.8, 4.8)], "fore", o, [(0, 1.0, 50, 7, 1.6), (90 * sx, 1.55, 30, 6, 1.6, 1), (-90 * sx, 1.6, 30, 6, 1.4, 1)])
        fw = V(-sx * 0.2, -0.12, -1); toes = [(f"rb_a{sd}f{i}", pv[f"rb_a{sd}f{i}"], nz(rot((0, 1, 0), (i - 1.5) * -20) @ V(-sx * 0.2, -0.55, -1))) for i in range(4)]; foot(M, f"rb_a{sd}f", toes, a[2] + V(0, 0.4, 0), fw, V(0, 1, 0.1), 6.4, 5.4, 12, "hand", "digit", "claw", 2.2, 8.0, claw_bend=1.6)
        W = info["wingpts"][sd]
        def barbs(M_, b, Wp, curves, pn, back):
            P_ = curves[0]
            for z in np.linspace(0.12, 0.88, 9): c_, d_, u_, x_ = [v[0] for v in P_.at(P_.L * z)]; spike(M_, b("f0"), c_ - back * 0.6, c_ - back * (5.5 - 2 * z) + d_ * 7, 3.6, 1.6, d_, "spike")
            c_, d_, u_, x_ = [v[0] for v in P_.at(P_.L * 0.5)]; cone(M_, b("f0"), [c_, c_ - back * 6 - d_ * 5, c_ - back * 9 - d_ * 14], 2.2, 0.15, "horn", up=u_, nu=6, nv=4)
        cvs = wing(M, sd, W["S"], W["E"], W["W"], W["tips"], W["X"], W["B"], 6.0, "arm", "finger", "mem", "wclaw", 20, sag=0.17, bow=0.10, billow=0.12, spikes=barbs, lead=0.15)[1]
        curtain(M, sd, W, (lambda P_: lambda u: P_.at(np.asarray(u) * P_.L)[0])(cvs[3]), info["cape"], "mem", pv["rb_hips"] + V(sx * 9, 12, 10))
        for a0, a1, bn, m_ in ((W["S"], W["E"], f"rb_w{sd}_hum", 4), (W["E"], W["W"], f"rb_w{sd}_fore", 5)):
            d_ = nz(a1 - a0); bk = nz(np.cross(d_, V(0, 1, 0))) * (1 if sx > 0 else -1); bk = bk if bk[2] > 0 else -bk
            for j in range(m_): p = a0 + (a1 - a0) * (0.15 + 0.8 * j / m_) - bk * 4.6; spike(M, bn, p, p - bk * 6 + d_ * 9, 5, 2.2, d_, "spike")
    M.bake_ao(0.8, 18); return M

def p_plume(c):
    """mecha branca: base azulada, fios longos, contorno fino escuro (como o traço da arte)"""
    a, t = c.a, c.t; col = mix(C("#86a4e4"), C("#fbfdff"), smooth(0.0, 0.40, t)); fi = 0.5 + 0.5 * np.cos((a * 5 + 0.25 * np.sin(t * 4)) * 2 * math.pi); col = mix(col, C("#a9c0f0"), 0.38 * fi * smooth(1.0, 0.35, t))
    col = mix(col, C("#6f8fd6"), 0.5 * np.exp(-((a - 0.02) / 0.035) ** 2) * smooth(0.9, 0.4, t)); return mix(col, C("#22325e"), 0.75 * np.exp(-((a - 0.5) / 0.045) ** 2))

def head(M, hf, pv):
    y, f = hf.y, hf.f; M.patch("head", 160, 192, paint_head, ao=(20, 9)); M.patch("jaw", 112, 144, paint_jaw, ao=(16, 7))
    P = Path([hf.p(0, 0.8, -9), hf.p(0, 2.0, 0), hf.p(0, 2.2, 9), hf.p(0, 1.2, 18), hf.p(0, 0.8, 27), hf.p(0, -0.6, 35.5)], up=y); S = np.linspace(0, P.L, 20); z = np.interp(S, P.s, (P.D - hf.O) @ f)
    zz = [-9, -3, 4, 10, 16, 22, 28, 33, 35.5]; pr = lambda i: (lambda s: pchip(np.interp(s, S, z), zz, [[7.4, 9.2, 10.4, 9.6, 7.4, 6.0, 5.4, 4.6, 3.2], [7.8, 8.6, 8.2, 7.2, 5.4, 4.6, 4.4, 4.0, 2.6], [6.6, 6.0, 4.4, 3.4, 2.8, 2.3, 2.1, 2.0, 1.6]][i])); s = lambda q: float(np.interp(q, z, S))
    L = Loft(P, S, pr(0), pr(1), pr(2), 2.2, 16, nb=3.4, bumps=[(46, s(9), 14, 7, 2.6), (72, s(10.5), 13, 4.0, -2.2), (98, s(4), 20, 6, 2.4), (36, s(32), 15, 3, 1.3), (0, s(20), 11, 9, 1.1), (62, s(22), 14, 7, 0.8)]); emit_loft(M, L, [("rb_head", 0, len(S) - 1, "")], "head", tip1=0.7)
    P2 = Path([hf.p(0, -3.4, -5), hf.p(0, -3.2, 5), hf.p(0, -2.9, 15), hf.p(0, -2.4, 25), hf.p(0, -3.0, 33.5)], up=y); S2 = np.linspace(0, P2.L, 13); q2 = lambda i: (lambda s_: pchip(s_ / P2.L, [0, .25, .55, .8, 1], [[7.4, 8.8, 6.0, 4.9, 3.8], [2.0, 1.4, 1.0, 0.9, 0.8], [4.4, 4.4, 3.4, 2.9, 2.4]][i]))
    emit_loft(M, Loft(P2, S2, q2(0), q2(1), q2(2), 3.6, 12, nb=2.1, bumps=[(130, P2.L * 0.25, 24, 5, 1.0)]), [("rb_jaw", 0, len(S2) - 1, "")], "jaw", tip1=0.6, tip0=0.4)
    for sg, sd in ((1, "l"), (-1, "r")):
        p, n = on_surface(L, s(10.6), 72 * sg, -0.3); dome(M, f"rb_eye_{sd}", p, nz(n + f * 0.2), y, 3.1, 1.9, 1.4, "eye")
        a, na = on_surface(L, s(1), 46 * sg, 0.3); m, nm = on_surface(L, s(9.5), 54 * sg, 1.4); b, nb = on_surface(L, s(16.5), 52 * sg, 0.1); lock(M, f"rb_brow_{sd}", [a - na * 1.0, m - nm * 0.5, b - nb * 0.8], 4.4, 3.0, "brow", up=nm, nu=6, nv=5)
        up_ = lambda *v: hf.x * (v[0] * (1 if hf.x[0] * sg > 0 else -1)) + y * v[1] + f * v[2]
        p, n = on_surface(L, s(3), 40 * sg, -2.6); cone(M, "rb_head", [p, p + n * 3.6 + up_(0.16, 0.30, -0.9) * 11, p + up_(0.20, 0.30, -0.95) * 26, p + up_(0.12, 0.42, -0.9) * 36], 2.7, 0.15, "horn", up=y, nu=8, nv=6, root=0.55)      # chifre principal branco
        p, n = on_surface(L, s(1), 84 * sg, -2.4); cone(M, "rb_head", [p, p + n * 2.5 + up_(0.45, 0.05, -0.75) * 8, p + up_(0.50, 0.25, -0.80) * 19], 2.3, 0.12, "horn", up=y, nu=7, nv=5, root=0.5)                         # espinho branco da bochecha
        p, n = on_surface(L, s(2), 108 * sg, -2.0); cone(M, "rb_head", [p, p + n * 2 + up_(0.55, -0.25, -0.7) * 6, p + up_(0.5, -0.05, -0.85) * 13], 1.7, 0.1, "horn", up=y, nu=6, nv=4, root=0.5)
        for an, z0, ln in ((14, -2, 17), (28, -3, 15), (62, -4, 13)): p, n = on_surface(L, s(z0), an * sg, -1.0); d = nz(-f + n * 0.55); spike(M, "rb_crest", p, p + d * ln, 5.4, 2.4, nz(y * 0.7 + f * 0.7), "spike", curve=n * ln * 0.05)
        for i in range(7):
            zt = 13 + 3.0 * i; w = float(pchip(zt, zz, [7.4, 9.2, 10.4, 9.6, 7.4, 6.0, 5.4, 4.6, 3.2])); h = 2.3 + (1.6 if i in (4, 6) else 0); b0 = hf.p(sg * w * 0.84, -0.7, zt); cone(M, "rb_head", [b0, b0 - y * h + f * 0.2], 0.75, 0.05, "tooth", up=f, nu=4, nv=2)
            if i < 6: b0 = hf.p(sg * w * 0.72, -2.6, zt + 1.4); cone(M, "rb_jaw", [b0, b0 + y * 2.0], 0.62, 0.05, "tooth", up=f, nu=4, nv=2)
    for q in range(3): p, n = on_surface(L, s(9 - q * 5), 0, -1.0); spike(M, "rb_crest", p, p + nz(-f + y * 0.7) * (9 + 3 * q), 5.4, 2.4, f, "spike", curve=-y)
