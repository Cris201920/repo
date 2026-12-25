"""Velzard — serpente de gelo (referências: arte 11c36f0b e captura 3D 61d24075): placas branco-lilás sobrepostas em V com cunhas pretas, barriga
azul-gelo em chevron, folhas escuras saindo do corpo, tronco humanoide azul-gelo, rosto triangular com sorriso de dentes, gema dourada em losango,
presas curvas emoldurando o rosto, juba azul fluida e lâminas em foice."""
import math
import numpy as np
from kit import *
from parts import *
from velgrynd import serpent_path, side_bone, leaf, p_lock, LEAF, PADDLE, TUFT

WH, LIL, LIL2, BLK = C("#fdfbff"), C("#e6d9ef"), C("#bda9d2"), C("#17131f"); ICE, ICE2, ICE3, ICEL = C("#cfe1fb"), C("#9dbbee"), C("#6f8fd0"), C("#2e3a6a")

def plates(c, a0=0.56, n=None, dirn=1.0):
    """placas do corpo: dorso branco-lilás em V com cunhas pretas; ventre azul-gelo em chevron"""
    a = c.a; n = n or max(1, round(c.L / 12.5)); v = c.s / c.L * n * dirn; A = np.clip(a / a0, 0, 1); f1 = 0.55; g = np.where(A < f1, A / f1 * 0.62, 0.62 - (A - f1) / (1 - f1) * 0.40); q = (v + g) % 1.0
    wd = 0.022 + 0.17 * np.exp(-((A - f1) / 0.16) ** 2) + 0.07 * np.exp(-(A / 0.10) ** 2) + 0.08 * smooth(0.86, 1.0, A); d = np.minimum(q, 1 - q) * 2; q2 = np.where(q > 0.5, q - 1, q)
    top = mix(LIL2, LIL, smooth(0.0, 0.35, q)); top = mix(top, WH, smooth(0.25, 0.75, q) * (0.55 + 0.45 * smooth(0.75, 0.2, np.abs(A - 0.30)))); top = mix(top, LIL2, 0.35 * smooth(f1 - 0.02, f1 + 0.04, A)); blk = smooth(wd + 0.012, wd - 0.006, q); top = mix(top, BLK, 0.97 * blk); h1 = (1 - blk) * (0.25 + 0.9 * q)
    B = np.clip((a - a0) / (1 - a0), 0, 1); qb = (v + 0.25 + 0.62 * B) % 1.0; bot = mix(ICE2, ICE, smooth(0.05, 0.7, qb)); bot = mix(bot, C("#f1f8ff"), 0.6 * smooth(0.65, 0.95, qb) * smooth(0.1, 0.4, B)); bot = mix(bot, ICE3, 0.30 * smooth(0.52, 0.42, B)); ln = smooth(0.035, 0.012, qb); bot = mix(bot, ICEL, 0.8 * ln); h2 = (1 - ln) * (0.2 + 0.8 * qb)
    m = smooth(a0 - 0.004, a0 + 0.006, a); col = mix(top, bot, m); e = np.exp(-((a - a0) / 0.012) ** 2); return mix(col, BLK, 0.92 * e), h1 * (1 - m) + h2 * m

def p_body(c): col, h = plates(c); return relief(c, col, h * 1.1, 1.0, cav=0.12, spec=0.12, light=(-0.42, -0.34, 0.84), amb=0.50)

def p_torso(c):
    """tronco: costas em placas lilás; peito/abdome azul-gelo com vincos em V"""
    a, t = c.a, c.t; back, hb = plates(c, 0.40, 6); col = mix(ICE2, ICE, 0.35 + 0.65 * smooth(0.55, 0.85, a)); col = mix(col, C("#f1f8ff"), 0.45 * np.exp(-((a - 0.80) / 0.10) ** 2)); ln = np.zeros_like(a); h = np.zeros_like(a)
    for t0, sl, w in ((0.245, 0.22, 0.010), (0.43, 0.26, 0.012), (0.57, 0.20, 0.008), (0.70, 0.18, 0.008), (0.83, 0.17, 0.008), (0.95, 0.16, 0.008)):
        u = t - t0 - sl * (1 - a) * -1 - 0.0; u = t - (t0 + sl * (a - 0.7)); ln = np.maximum(ln, np.exp(-(u / w) ** 2) * smooth(0.42, 0.55, a)); col = mix(col, ICE3, 0.32 * smooth(0.0, 0.004, u) * smooth(0.07, 0.0, u) * smooth(0.42, 0.6, a)); h = h + 0.4 * smooth(0.0, 0.01, u)
    ln = np.maximum(ln, 0.6 * np.exp(-((a - 1.0) / 0.018) ** 2) * smooth(0.24, 0.30, t)); col = mix(col, ICEL, 0.85 * ln); m = smooth(0.40, 0.41, a); out = mix(back, col, m); e = np.exp(-((a - 0.405) / 0.016) ** 2); out = mix(out, BLK, 0.92 * e); return relief(c, out, hb * (1 - m) + h * m * 0.3, 1.0, cav=0.12, spec=0.10, amb=0.5)

def p_arm(c):
    a, t = c.a, c.t; col = mix(ICE, ICE2, smooth(0.35, 0.95, a)); col = mix(col, C("#f3f9ff"), 0.55 * np.exp(-((a - 0.22) / 0.10) ** 2)); ln = np.zeros_like(a)
    for a0, t0, t1, k in ((0.45, 0.05, 0.44, 0.45), (0.25, 0.42, 0.62, -0.5), (0.35, 0.56, 0.96, 0.35), (0.80, 0.55, 0.9, -0.25)): ln = np.maximum(ln, np.exp(-((a - a0 - k * (t - t0)) / 0.011) ** 2) * smooth(t0, t0 + 0.06, t) * smooth(t1, t1 - 0.08, t))
    return mix(col, ICEL, 0.7 * ln)

def p_blade(c):
    """lâmina em foice: branca-lilás com fio claro, rasgos pretos e dorso escuro (como a do canto da arte)"""
    a, t = c.a, c.t; col = mix(LIL2, LIL, smooth(0.0, 0.35, t)); col = mix(col, WH, smooth(0.3, 0.9, t) * 0.8); col = mix(col, LIL2, 0.5 * smooth(0.52, 0.60, a)); w = np.zeros_like(a)
    for t0, sl, wd in ((0.10, 0.35, 0.050), (0.30, 0.42, 0.035), (0.50, 0.40, 0.026)): u = t - t0 - sl * np.abs(a - 0.25); w = np.maximum(w, smooth(wd, wd * 0.5, np.abs(u)) * smooth(0.02, 0.20, np.abs(a - 0.25)))
    col = mix(col, BLK, 0.95 * w); return mix(col, BLK, 0.9 * np.exp(-((a - 0.5) / 0.045) ** 2))
def p_dark(c):
    a, t = c.a, c.t; col = mix(C("#1b1724"), C("#4d465e"), smooth(0.05, 0.6, t)); fac = smooth(0.46, 0.54, np.abs(((a * 2) % 1.0) - 0.5) * 2); col = mix(col, C("#8d86a6"), 0.55 * fac * smooth(0.15, 0.7, t)); col = mix(col, BLK, 0.8 * np.exp(-((t - 0.30 - 0.5 * np.abs(a - 0.25)) / 0.05) ** 2)); return mix(col, C("#0b0910"), 0.8 * np.exp(-((a - 0.5) / 0.05) ** 2))
def p_plate(c):
    a, t = c.a, c.t; col = mix(LIL2, LIL, smooth(0.05, 0.4, t)); col = mix(col, WH, 0.9 * smooth(0.35, 0.8, t)); col = mix(col, LIL2, 0.30 * smooth(0.52, 0.6, (a * 2) % 1.0)); col = mix(col, BLK, 0.9 * smooth(0.12, 0.03, t)); return mix(col, BLK, 0.92 * np.exp(-((a - 0.5) / 0.055) ** 2))
def p_hair(c):
    a, t = c.a, c.t; col = mix(C("#2c3b9e"), C("#6f8bee"), smooth(0.0, 0.35, t)); col = mix(col, C("#a9c0ff"), 0.7 * smooth(0.45, 1.0, t)); q = 0.5 + 0.5 * np.cos((a * 6 + 0.6 * np.sin(t * 5)) * 2 * math.pi); col = mix(col, C("#2a3a9c"), 0.55 * smooth(0.72, 1.0, q)); col = mix(col, C("#e2eaff"), 0.55 * np.exp(-((a - 0.12) / 0.05) ** 2) * smooth(0.1, 0.3, t)); return mix(col, C("#18215e"), 0.6 * np.exp(-((a - 0.5) / 0.05) ** 2))
def p_gem(c):
    a, t = c.a, c.t; col = mix(C("#d98a10"), C("#ffd34d"), smooth(0.0, 0.7, a)); col = mix(col, C("#fff6c0"), 0.85 * smooth(0.80, 1.0, a) * smooth(1.0, 0.3, t)); s1 = np.abs(a - 0.30 - 0.5 * t); col = mix(col, C("#4a2204"), 0.85 * smooth(0.055, 0.025, s1) * smooth(0.02, 0.15, t) * smooth(0.85, 0.6, t)); return mix(col, C("#3a1c06"), 0.85 * smooth(0.10, 0.03, a))

TK = 17
def teeth_paint(col, a, t, g0, g1, tip, n):
    """fileira de dentes pintada: gengiva em g0(t), pontas em 'tip' (sentido da gengiva para a ponta)"""
    x = (t * n) % 1.0; w = np.abs(x - 0.5) * 2; k = np.clip((a - g0) / (tip - g0), 0, 1); on = ((a - g0) * np.sign(g1) > 0) & (k < 1); th = on & (w < 0.92 * (1 - k ** 1.7 * 0.72)); sh = (0.86 + 0.18 * (1 - w) - 0.12 * k)[..., None]; out = np.where(on[..., None], mix(C("#c02a40"), C("#5a0a18"), k), col); return np.where(th[..., None], C("#fdf9f4") * sh, out)

def paint_head(c):
    a, t = c.a, c.t; col = mix(LIL, WH, smooth(0.55, 0.15, a)); col = mix(col, LIL2, 0.40 * smooth(0.40, 0.56, a)); ln = np.zeros_like(a)
    for a0, t0, t1, k in ((0.16, 0.62, 0.96, 0.05), (0.50, 0.20, 0.52, -0.25), (0.33, 0.50, 0.86, 0.35), (0.62, 0.05, 0.30, -0.2)): ln = np.maximum(ln, np.exp(-((a - a0 - k * (t - t0)) / 0.011) ** 2) * smooth(t0, t0 + 0.05, t) * smooth(t1, t1 - 0.06, t))
    col = mix(col, C("#4a3a5c"), 0.75 * ln); eye = np.exp(-((a - 0.375) / 0.065) ** 2 - ((t - 0.50) / 0.075) ** 2); col = mix(col, C("#1d1422"), 0.92 * eye); br = smooth(0.045, 0.02, np.abs(a - 0.245 - 0.25 * (t - 0.5))) * smooth(0.28, 0.36, t) * smooth(0.70, 0.62, t); col = mix(col, BLK, 0.7 * br)
    nz_ = np.exp(-((a - 0.20) / 0.05) ** 2 - ((t - 0.90) / 0.018) ** 2); col = mix(col, C("#1d1422"), 0.9 * nz_); lp = 0.600 - 0.10 * smooth(0.62, 0.22, t) + 0.03 * smooth(0.8, 1.0, t); on = t > 0.14; g = np.where(on, lp, 0.735); col = mix(col, BLK, 0.85 * np.exp(-((a - lp) / 0.012) ** 2) * on); tp = teeth_paint(col, a, t, g, 1, 0.75, TK); col = np.where(((a > g) & on)[..., None], tp, col)
    return mix(col, C("#7d1326") * (0.6 + 0.5 * fbm(a * 9, t * 20, 4))[..., None], smooth(0.75, 0.76, a))
def paint_jaw(c):
    a, t = c.a, c.t; col = mix(WH, LIL, smooth(0.55, 1.0, a)); col = mix(col, LIL2, 0.5 * smooth(0.10, 0.0, np.abs(a - 0.62))); lp = 0.47 - 0.04 * smooth(0.7, 1.0, t); ln = np.exp(-((a - 0.80 - 0.1 * (t - 0.5)) / 0.012) ** 2) * smooth(0.15, 0.3, t); col = mix(col, C("#4a3a5c"), 0.7 * ln); col = mix(col, BLK, 0.85 * np.exp(-((a - lp) / 0.012) ** 2))
    x = teeth_paint(col, -a, t + 0.5 / TK, -lp, 1, -0.27, TK); col = np.where((a < lp)[..., None], x, col); return mix(col, C("#a02840") * (0.6 + 0.5 * smooth(0.2, 0.0, a))[..., None], smooth(0.275, 0.262, a))

def lock2(M, b0, b1, pts, w, h, patch, up, nu=5, nv=8, prof=None, cut=0.42):
    """mecha contínua em dois ossos (raiz e ponta) para ondular"""
    p = Path(pts, up=up, dens=10); S = np.linspace(0, p.L, nv + 1); u = S / p.L; pf = np.maximum(np.array([prof(x) for x in u]), 0.02); L = Loft(p, S, w / 2 * pf, h / 2 * pf, h / 2 * pf, 2.0, nu); k = max(1, int(round(cut * nv)))
    M.grid(b0, L.P[:k + 1], patch, L.a[None], u[:k + 1, None], N=L.N[:k + 1], closed=True); M.grid(b1, L.P[k:], patch, L.a[None], u[k:, None], N=L.N[k:], closed=True)
SCY = lambda x: max(0.015, (0.55 + 1.5 * x if x < 0.30 else ((1 - x) / 0.70) ** 0.85))

def build(g, info, R):
    bones = [(n, g.bones[n]["parent"], g.bones[n]["pivot"]) for n in g.order]; M = Mesh("geometry.etheria_mesh_velzard", bones); pv = M.piv; k = math.pi * 1.3; sk, nk = info["body"], info["neck"]
    M.patch("body", 288, 320, p_body, L=50, C=38, per=True, k=k); M.patch("torso", 224, 288, p_torso, ao=(28, 10)); M.patch("arm", 96, 192, p_arm, ao=(22, 8)); M.patch("hand", 48, 48, p_arm); M.patch("digit", 32, 40, p_arm)
    M.patch("claw", 24, 48, p_cone(C("#6d6584"), C("#1a1622"), spec=0.45)); M.patch("horn", 32, 128, p_cone(C("#cbb9dc"), C("#ffffff"), spec=0.2)); M.patch("blade", 96, 256, p_blade); M.patch("dark", 64, 128, p_dark); M.patch("plate", 64, 96, p_plate); M.patch("hair", 64, 224, p_hair); M.patch("gem", 48, 96, p_gem); M.patch("eye", 48, 48, p_eye(C("#ffb81c"), C("#fff3a0"), C("#241018"), slit=0.10)); M.patch("tooth", 12, 24, p_cone(C("#e9e6f2"), C("#ffffff")))
    f = nz(info["head_fwd"]); hf = R.HF(pv["rb_head"] + f * 1.0, f, V(0, 1, 0)); y, f = hf.y, hf.f
    path, J, sN, sS = serpent_path(info, pv, f, y); s0 = sS[sk[0]]; Ls = path.L - s0; at = lambda u: s0 + Ls * u; J = [(*j, "!torso") if j[0] in nk else j for j in J]
    tab = [(0, 5.0, 5.2, 5.0), (s0 * 0.13, 5.8, 5.8, 5.4), (s0 * 0.22, 8.6, 7.2, 6.6), (s0 * 0.33, 15.0, 9.4, 9.6), (s0 * 0.46, 15.2, 9.8, 10.8), (s0 * 0.62, 11.6, 8.8, 9.0), (s0 * 0.80, 9.8, 8.6, 8.2), (s0, 11.4, 10.4, 10.2), (at(0.06), 12.8, 11.8, 11.6), (at(0.2), 13.0, 12.2, 12.2), (at(0.4), 12.6, 11.8, 11.8), (at(0.58), 11.0, 10.4, 10.2), (at(0.72), 8.8, 8.2, 8.0), (at(0.84), 6.4, 6.0, 5.8), (at(0.93), 4.3, 4.0, 3.9), (path.L, 2.4, 2.3, 2.2)]
    bumps = [(146, s0 * 0.41, 24, 6.0, 2.6), (180, s0 * 0.42, 9, 7, -1.6), (152, s0 * 0.64, 13, 4.5, 0.9), (152, s0 * 0.78, 13, 4.5, 0.9), (90, s0 * 0.36, 26, 7, 1.6)]
    TL = trunk(M, path, J, list(zip(*tab)), k, 0.62, "body", nu=16, bumps=bumps, s2=sS[sk[20]], nu2=12)
    head(M, hf, pv, info)
    # ---- placas em V que saltam do dorso + folhas escuras alternadas
    for i, b in enumerate(sk):
        uu = i / len(sk); q = sS[b]; r = float(TL.R_(q)); c, d, u, sx = [v[0] for v in path.at(q)]; ln = (sS[sk[1]] - sS[sk[0]])
        if uu < 0.92:
            for sg in (1, -1): p, n = on_surface(TL, q + 1, 36 * sg, -0.7); p2 = p + d * ln * 0.62 + n * 1.0; p3, n3 = on_surface(TL, min(path.L - 0.5, q + ln * 1.15), 24 * sg, 1.9 * (1 - 0.6 * uu)); lock(M, b, [p, p2, p3 + d * r * 0.22], r * 0.98, 2.2 * (1 - 0.5 * uu), "plate", up=n, nu=4, nv=3, prof=lambda x: 0.75 + 0.35 * x if x < 0.4 else max(0.02, 0.89 * ((1 - x) / 0.6) ** 0.8))
        if 1 < i < 30:
            sg = 1 if i % 2 else -1; big = i % 3 != 0
            for sgn, an in (((sg, 58),) if not (i % 5 == 0) else ((1, 74), (-1, 74))): p, n = on_surface(TL, q + 3, an * sgn, -1.2); leaf(M, b, p, d + n * 0.62, n, (30 if big else 21) * (1 - 0.42 * uu), (11 if big else 8) * (1 - 0.35 * uu), "dark", 0.10, 2.6 * (1 - 0.4 * uu), 4, PADDLE, wide=np.cross(d, n))
            if i % 3 == 1: p, n = on_surface(TL, q, 0, -1.0); leaf(M, b, p, d + n * 0.55, n, 24 * (1 - 0.4 * uu), 8.5 * (1 - 0.35 * uu), "dark", 0.10, 2.2, 3, PADDLE, wide=sx)
    # ---- ponta da cauda: grande foice voltada para cima + lâminas menores
    c, d, u, sx = [v[0] for v in path.at(path.L - 2)]; tb = "rb_tailfin"; upw = nz(V(0, 1, 0)); lock(M, tb, [c - d * 5, c + d * 9 + upw * 15, c + d * 12 + upw * 38, c + d * 4 + upw * 62, c - d * 16 + upw * 84, c - d * 40 + upw * 97], 23, 4.6, "blade", up=np.cross(d, upw), nu=6, nv=12, prof=SCY)
    for sg in (1, -1): leaf(M, tb, c - d * 6, d * 0.9 + sx * sg * 0.8, sx * sg, 30, 11, "dark", 0.18, 2.4, 5, PADDLE, wide=u); leaf(M, tb, c - d * 9, d * 0.5 + sx * sg - upw * 0.2, sx * sg, 20, 8, "plate", 0.18, 2, 4, wide=u)
    # ---- ombros, braços e lâminas
    for sx, sd in ((1, "l"), (-1, "r")):
        a = [pv[f"rb_a{sd}{i}"] for i in (0, 1)] + [pv[f"rb_a{sd}f"]]; o = V(sx, 0.2, 0.2)
        mlimb(M, a[0] + V(-sx * 9, 2, 0), a, nz(a[2] - a[1]) * 2.2, [f"rb_a{sd}0", f"rb_a{sd}1"], [(0, 7, 7, 7), (0.6, 8.4, 8.0, 7.6), (1, 8.0, 7.6, 7.2), (1.45, 6.0, 5.8, 5.6), (1.8, 4.8, 4.8, 4.8), (2, 5.0, 5.0, 5.4), (2.3, 5.8, 5.6, 5.8), (2.75, 4.0, 3.9, 3.9), (3, 3.7, 3.5, 3.5), (4, 4.0, 3.6, 3.6)], "arm", o, [(0, 1.0, 46, 6, 1.4), (90, 1.45, 30, 5, 1.0, 1), (-90, 1.5, 30, 5, 1.0, 1)])
        S = a[0]; PAU = lambda t_: 0.55 + 0.45 * math.sin(math.pi * min(1, 0.15 + 0.7 * t_)) if t_ < 0.55 else max(0.02, 1.0 * ((1 - t_) / 0.45) ** 0.7)
        for dy, ln_, w_ in ((0.0, 1.0, 21), (-4.2, 0.92, 17)): lock(M, "rb_arms", [S + V(-sx * 10, 7.5 + dy * 0.2, 0), S + V(sx * 0.5, 9.8 + dy * 0.4, 0.5), S + V(sx * 9.0 * ln_, 4.0 + dy, 1.0), S + V(sx * 12.0 * ln_, -3.5 + dy, 1.6), S + V(sx * 13.0, -10.0 + dy, 2.6)], w_, 4.2, "plate", up=V(sx * 0.5, 1, 0), nu=6, nv=7, prof=PAU)
        for j, (dr, L_, w, pt_) in enumerate(((V(sx * 0.9, 0.75, 0.75), 32, 11, "dark"),)): leaf(M, "rb_arms", S + V(-sx * 5, 7.0 - 1.5 * j, 0.5), dr, V(0, 1, 0), L_, w, pt_, 0.20, 3.0, 5, PADDLE, wide=V(0, 0, 1))
        e = a[1]; leaf(M, f"rb_a{sd}1", e + V(sx * 1.5, 0, 2), V(sx * 0.45, 0.35, 1), V(sx, 0.4, 0), 22, 7.5, "dark", 0.14, 2.0, 4, PADDLE); leaf(M, f"rb_a{sd}1", (a[1] + a[2]) / 2 + V(sx * 2, -2.5, 0), V(sx * 0.35, -0.8, 0.75), V(sx, -0.4, 0), 17, 6, "dark", 0.12, 1.8, 3, PADDLE)
        toes = [(b, pv[b], nz(rot((0, 1, 0), (i - 1.5) * -17) @ V(-sx * 0.12, -0.42, -1))) for i, b in enumerate([f"rb_a{sd}f{i}" for i in range(4)])]
        foot(M, f"rb_a{sd}f", toes, a[2], V(-sx * 0.05, -0.25, -1), V(0, 1, 0.1), 5.8, 4.2, 14, "hand", "digit", "claw", 1.8, 11.0, claw_bend=1.5); b = f"rb_a{sd}f4"; cone(M, b, [pv[b], pv[b] + V(-sx * 2, -3, -5), pv[b] + V(-sx * 3, -8, -8)], 1.6, 0.1, "claw", nu=5, nv=3)
        for kk in range(5):
            bn = f"rb_fan_{sd}{kk}"; sg_, dr = info["mesh"]["fan"][bn]; L_ = (92, 82, 70, 58, 46)[kk]; root = pv[bn] + V(sx * 0.8 * kk, 1.5 * kk - 2, 1.2 * kk); bk = nz(V(-sx * 0.10, 0.10 - 0.35 * kk / 4, 1.0)); bk = nz(bk - dr * (bk @ dr)); lat = nz(np.cross(dr, bk))
            lock(M, bn, [root - dr * 5, root + dr * L_ * 0.34 - bk * L_ * 0.08, root + dr * L_ * 0.72 + bk * L_ * 0.02, root + dr * L_ + bk * L_ * 0.32], L_ * (0.26 if kk % 2 == 0 else 0.20), 3.6, "blade" if kk % 2 == 0 else "dark", up=lat, nu=6, nv=8 if kk < 3 else 6, prof=SCY)
    M.bake_ao(0.75, 18); return M

def head(M, hf, pv, info):
    y, f = hf.y, hf.f; M.patch("head", 192, 224, paint_head, ao=(20, 9)); M.patch("jaw", 128, 176, paint_jaw, ao=(16, 7)); M.patch("brow", 32, 48, p_plate)
    P = Path([hf.p(0, 5.2, -7), hf.p(0, 6.2, 0), hf.p(0, 5.4, 10), hf.p(0, 3.5, 19), hf.p(0, 1.6, 27), hf.p(0, 0.2, 33)], up=y); S = np.linspace(0, P.L, 21); z = np.interp(S, P.s, (P.D - hf.O) @ f); zz = [-7, 0, 6, 12, 18, 24, 29, 33]
    WD = [6.0, 8.0, 8.8, 7.8, 6.0, 4.3, 2.9, 1.3]; pr = lambda i: (lambda s: pchip(np.interp(s, S, z), zz, [WD, [6.2, 7.2, 6.8, 5.6, 4.2, 3.2, 2.3, 1.0], [6.0, 6.0, 5.2, 4.2, 3.2, 2.3, 1.7, 0.9]][i])); s = lambda q: float(np.interp(q, z, S))
    L = Loft(P, S, pr(0), pr(1), pr(2), 2.1, 16, nb=3.0, bumps=[(82, s(5), 17, 5, 1.8), (62, s(12), 12, 3.8, -2.2), (38, s(10), 11, 5, 1.6), (0, s(22), 11, 7, 0.9), (112, s(4), 16, 6, 1.4), (30, s(29), 14, 2.6, 0.8)]); emit_loft(M, L, [("rb_head", 0, len(S) - 1, "")], "head", tip1=0.5)
    P2 = Path([hf.p(0, -2.4, -2), hf.p(0, -3.2, 9), hf.p(0, -3.9, 20), hf.p(0, -4.3, 29), hf.p(0, -4.2, 35.5)], up=y); S2 = np.linspace(0, P2.L, 13); q2 = lambda i: (lambda s_: pchip(s_ / P2.L, [0, .25, .55, .82, 1], [[7.2, 7.6, 5.4, 3.0, 0.8], [2.6, 2.3, 2.0, 1.6, 0.6], [4.2, 4.4, 4.0, 3.4, 1.6]][i]))
    L2 = Loft(P2, S2, q2(0), q2(1), q2(2), 3.0, 12, nb=1.8); emit_loft(M, L2, [("rb_jaw", 0, len(S2) - 1, "")], "jaw", tip1=0.6, tip0=0.4)
    # gema dourada em losango: sobe da testa para trás, entre placas
    x = hf.x; gc = hf.p(0, 13.2, 7.5); gu = nz(y * 0.86 - f * 0.51); lin = lambda t_: max(0.0, 1 - t_ ** 1.15)
    spike(M, "rb_head", gc, gc + gu * 24, 11.5, 8.0, x, "gem", n=3, prof=lin); spike(M, "rb_head", gc, gc - gu * 12.5 + f * 1.5, 11.5, 8.0, x, "gem", n=2, prof=lin)
    for sx in (1, -1):
        sd = "l" if sx > 0 else "r"; X = x * (1 if x[0] * sx > 0 else -1); pt = lambda a_, b_, c_: hf.O + X * a_ + y * b_ + f * c_
        p, n = on_surface(L, s(12.4), 60, -0.2); p = p if (p - hf.O) @ X > 0 else on_surface(L, s(12.4), -60, -0.2)[0]; n = nz(X + y * 0.35 + f * 0.6); dome(M, f"rb_eye_{sd}", p - n * 0.2, n, nz(y + f * 0.40 + X * 0.35), 3.7, 1.8, 1.4, "eye")
        lock(M, side_bone(pv, "rb_brow_%s", sx), [pt(9.4, 13.6, -4), pt(8.6, 12.4, 5), pt(6.6, 9.6, 12.5), pt(3.2, 7.0, 18.5)], 5.0, 3.2, "brow", up=nz(X * 0.6 + y * 0.8), nu=6, nv=6, prof=lambda t_: 0.25 + 0.75 * math.sin(math.pi * min(1, t_ * 0.92 + 0.08)) ** 0.7)
        # placas que emolduram a gema e chifres-lâmina
        lock(M, "rb_head", [pt(3.6, 9.0, 11), pt(6.6, 17, 4), pt(8.4, 29, -6)], 6.0, 2.6, "plate", up=nz(X + f * 0.5), nu=4, nv=5, prof=LEAF); lock(M, "rb_head", [pt(6.4, 9.0, 2), pt(12, 15, -4), pt(19, 24, -11)], 6.4, 2.4, "dark", up=nz(X * 0.4 + f), nu=4, nv=5, prof=LEAF); lock(M, "rb_head", [pt(7.4, 6.4, 0), pt(14, 9.4, -5), pt(22, 14, -13)], 5.6, 2.2, "plate", up=nz(y * 0.7 + f * 0.5), nu=4, nv=5, prof=LEAF)
        # presas curvas que emolduram o rosto (sobem, abrem e caem até o queixo)
        cone(M, "rb_head", [pt(6.4, 9.0, 3), pt(12.5, 12.8, 4), pt(17.0, 8.6, 6), pt(16.2, -1.5, 8.5), pt(12.8, -12, 11), pt(13.4, -22, 13)], 2.7, 0.15, "horn", up=f, nu=7, nv=12); cone(M, "rb_head", [pt(7.6, 3.4, 1), pt(12.0, 3.4, 0), pt(13.4, -3, 1), pt(11.6, -12, 4), pt(12.6, -18, 5)], 1.6, 0.1, "horn", up=f, nu=6, nv=8)
        for i, (bx, by, bz, l_, dn) in enumerate(((7.6, -1.0, 2, 15, -6), (6.6, -5.0, 6, 13, -9), (4.6, -7.0, 15, 10, -8))): q = pt(bx, by, bz); lock(M, "rb_jaw" if i else "rb_head", [q, q - f * l_ * 0.5 + X * 3.5 + y * dn * 0.4, q - f * l_ + X * 5 + y * dn], 5.0, 2.0, "dark" if i % 2 else "plate", up=X, nu=4, nv=3, prof=LEAF)
        for i in range(7):                                               # presas em relevo por cima da fileira pintada
            zt = 9 + 3.4 * i; w = float(pchip(zt, zz, WD)); h = 3.0 if i in (1, 4, 6) else 2.1; cy = float(np.interp(zt, [0, 10, 19, 27, 33], [6.2, 5.4, 3.5, 1.6, 0.2])); q = hf.O + X * w * 0.93 + y * (cy - 2.6) + f * zt; cone(M, "rb_head", [q, q - y * h - X * 0.3], 0.85, 0.05, "tooth", up=f, nu=4, nv=2)
    # ---- juba azul: mechas em S subindo e caindo para trás, em 3 grupos de 2 ossos
    groups = (("top", 0, 9), ("l", 1, 7), ("r", -1, 7)); H = lambda t_: max(0.02, (0.50 + 1.2 * t_ if t_ < 0.4 else 0.98 * ((1 - t_) / 0.6) ** 0.9))
    for gn, gs, ns in groups:
        for j in range(ns):
            t = j / (ns - 1); b0, b1 = f"rb_hair_{gn}0", f"rb_hair_{gn}1"
            if gs: sgn = 1 if pv[b0][0] > 0 else -1; X = V(sgn, 0, 0); an = 30 + 78 * t; rad = nz(y * math.cos(math.radians(an)) + X * math.sin(math.radians(an)))
            else: an = (t - 0.5) * 72; rad = nz(y * math.cos(math.radians(an)) + V(1, 0, 0) * math.sin(math.radians(an)))
            up_ = V(0, 1, 0); bk = V(0, 0, 1); Lk = (60 + 9 * ((j * 7) % 3)) * (1.0 if not gs else 0.90 - 0.16 * t); lay = -4.5 if j % 2 else -0.5; b = hf.O + y * 6.0 + f * lay + rad * 5.0; wv = 1 if j % 2 else -1; sd_ = nz(np.cross(rad, bk)); rise = 1.0 - (0.75 * t if gs else 0.0)
            pts = [b, b + (rad * 0.42 + up_ * 0.62 * rise + bk * 0.10) * Lk * 0.30, b + (rad * 0.40 + up_ * 0.66 * rise + bk * 0.30) * Lk * 0.58 + sd_ * wv * 1.6, b + (rad * 0.44 + up_ * 0.58 * rise + bk * 0.52) * Lk * 0.86 + sd_ * wv * 1.2, b + (rad * 0.52 + up_ * 0.42 * rise + bk * 0.78) * Lk * 1.10 - sd_ * wv * 1.5, b + (rad * 0.62 + up_ * 0.30 * rise + bk * 1.02) * Lk * 1.28 - sd_ * wv * 5 + up_ * 3]
            lock2(M, b0, b1, pts, 9.6 - 1.4 * (j % 2), 4.6, "hair", rad, 5, 12, H)
