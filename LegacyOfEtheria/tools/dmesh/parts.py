"""Peças esculpidas comuns aos dragões: tronco contínuo (pescoço -> cauda), membros, pés, asas, olhos, dentes e pinturas."""
import math
import numpy as np
from kit import *

def seg_marks(path, pivots): return [path.near(p) for p in pivots]

def trunk(M, path, joints, prof, k, step, patch, nu=16, bumps=(), tip1=True, tip0=False, n=2.0, s2=None, nu2=12):
    """joints: [(osso, s0, s1, calotas[, recorte])] em ordem crescente de s; prof: (s, w, t, b) tabelas.
    recorte: nome de outro ladrilho, ou '!nome' = recorte único (todos os trechos com o mesmo nome dividem o recorte)"""
    sw = lambda s: pchip(s, prof[0], prof[1]); st = lambda s: pchip(s, prof[0], prof[2]); sb = lambda s: pchip(s, prof[0], prof[3]); R = lambda s: (sw(s) + (st(s) + sb(s)) / 2) / 2
    S, ph = chain_rings(path, [j[1] for j in joints] + [j[2] for j in joints], R, k, lambda s: max(1.6, step * R(s) * (1 if s2 is None or s < s2 else 1.7)))      # s2: cauda com menos anéis/lados
    L = Loft(path, S, sw, st, sb, n, nu, bumps); L2 = Loft(path, S, sw, st, sb, n, nu2) if s2 is not None else None; ix = lambda s: int(np.argmin(np.abs(S - s)))
    gr = {}
    for q in joints: gr.setdefault(q[4] if len(q) > 4 else patch, []).append((q[0], ix(q[1]), ix(q[2]), q[3]))
    for pt, sg in gr.items():
        if pt[0] == "!": emit_part(M, L, sg, pt[1:])
        else:
            for Lx, sx_ in ((L, [x for x in sg if L2 is None or S[x[1]] < s2 - 1e-6]), (L2, [x for x in sg if L2 is not None and S[x[1]] >= s2 - 1e-6])):
                if sx_: emit_loft(M, Lx, sx_, pt, tile=ph, tip0=tip0 and any(x[1] == 0 for x in sx_), tip1=tip1 if any(x[2] == len(S) - 1 for x in sx_) else False)
    L.R_ = R; return L

def emit_part(M, L, segs, patch):
    """trecho do tronco com recorte ÚNICO (peito/abdome esculpidos), em vez do ladrilho"""
    a, b = min(x[1] for x in segs), max(x[2] for x in segs); T = np.clip((L.S - L.S[a]) / (L.S[b] - L.S[a]), 0, 1); p = M.patches[patch]
    if p.S is None:
        s, w = L.maps(); s = s[a:b + 1] - s[a:a + 1]; w = w[a:b + 1]; g = np.linspace(0, 1, b - a + 1); f = lambda A: np.stack([np.interp(g, T[a:b + 1], A[:, j]) for j in range(A.shape[1])], 1); p.S = f(s); p.W = f(w)
    emit_loft(M, L, segs, patch, T=T)

def on_surface(L, s, deg, push=0.0):
    """ponto e normal da superfície do loft no ângulo deg (+ = lado +X) em s"""
    i = float(np.interp(s, L.S, np.arange(len(L.S)))); i0 = min(int(i), len(L.S) - 2); f = i - i0; j = (deg % 360) / 360 * L.nu; j0 = int(j) % L.nu; j1 = (j0 + 1) % L.nu; g = j - int(j)
    q = lambda A: (A[i0, j0] * (1 - g) + A[i0, j1] * g) * (1 - f) + (A[i0 + 1, j0] * (1 - g) + A[i0 + 1, j1] * g) * f
    n = nz(q(L.N)); return q(L.P) + n * push, n

def limb(M, pts, bones, secs, patch, out, step=0.55, nu=12, pre=None, bumps=(), n=2.0, tip1=False):
    """membro: pts = [raiz dentro do corpo, junta0 (raiz do osso 0), junta1, ...]; secs = [(ponto fracionário, w, frente/dorso t, trás b)]
    'out' = direção do dorso (a=0). Cada osso começa na sua junta com calota."""
    p = Path(pts, up=out); ks = p.kn; sx = lambda q: float(np.interp(q, range(len(ks)), ks)); tb = [(sx(q[0]), *q[1:]) for q in secs]; tb = list(zip(*tb))
    f = lambda i: (lambda s: pchip(s, tb[0], tb[i])); Rf = lambda s: (f(1)(s) + (f(2)(s) + f(3)(s)) / 2) / 2; j = [0.0] + ks[2:] if pre is None else pre; j = j + [p.L]
    S = rings(p.L, lambda s: max(1.2, step * float(Rf(s))), j); bp = [(a, sx(s), sa, ss, h, *r) for a, s, sa, ss, h, *r in bumps]
    L = Loft(p, S, f(1), f(2), f(3), n, nu, bp); ix = lambda s: int(np.argmin(np.abs(S - s)))
    emit_loft(M, L, [(b, ix(j[i]), ix(j[i + 1]), "-" if i else "") for i, b in enumerate(bones)], patch, tip1=tip1); L.sx = sx; return L

def mlimb(M, root, j, endv, bones, secs, patch, out, bumps=()):
    """membro com raiz dentro do corpo; juntas j[0..n] (o osso i vai de j[i] a j[i+1]); endv estende dentro do pé"""
    pts = [root] + list(j) + [j[-1] + endv]; p = Path(pts, up=out); ks = p.kn; sx = lambda q: float(np.interp(q, range(len(ks)), ks)); tb = list(zip(*[(sx(q[0]), *q[1:]) for q in secs]))
    f = lambda i: (lambda s: pchip(s, tb[0], tb[i])); Rf = lambda s: (f(1)(s) + (f(2)(s) + f(3)(s)) / 2) / 2; J = [0.0] + ks[2:len(bones) + 1] + [p.L]
    S = rings(p.L, lambda s: max(2.4, 0.55 * float(Rf(s))), J); L = Loft(p, S, f(1), f(2), f(3), 2.15, 12, [(b[0], sx(b[1]), *b[2:]) for b in bumps]); ix = lambda s: int(np.argmin(np.abs(S - s)))
    emit_loft(M, L, [(b, ix(J[i]), ix(J[i + 1]), "-" if i else "") for i, b in enumerate(bones)], patch); return L

def foot(M, bone, toes, ankle, fwd, up, w, h, length, patch, tpatch, cpatch, toe_r, claw, heel=0.35, arch=0.6, claw_bend=0.8, tl=0.62, piv=None):
    """pé/mão: palma em cunha + dedos (cada um no seu osso) com falange dobrada e garra curva. toes = [(osso, pivô)]"""
    f = nz(fwd); u = nz(np.asarray(up, float) - f * (np.asarray(up, float) @ f)); sd = np.cross(u, f); a = np.asarray(ankle, float)
    pts = [a - f * length * heel * 0.6 + u * h * 0.2, a + f * length * 0.05, a + f * length * 0.34 - u * h * 0.35]
    limb(M, pts, [bone], [(0, w * 0.55, h * 0.7, h * 0.6), (1, w * 0.95, h * 0.95, h * 0.75), (2, w * 1.06, h * 0.6, h * 0.5)], patch, u, nu=10, pre=[0.0], step=0.8, tip1=0.5)
    for b, pv, d in toes:
        d = nz(d); k = nz(np.asarray(pv, float)) * 0 + np.asarray(pv, float); sd_ = np.cross(u, d); L = length * tl
        q0 = k - d * L * 0.25; q1 = k + d * L * 0.38 + u * toe_r * arch; q2 = k + d * L * 0.95 - u * toe_r * 0.25
        limb(M, [q0, q1, q2], [b], [(0, toe_r * 1.05, toe_r, toe_r), (0.85, toe_r * 1.02, toe_r * 1.0, toe_r * 0.8), (1.2, toe_r * 1.1, toe_r * 1.15, toe_r * 0.85), (1.6, toe_r * 0.85, toe_r * 0.85, toe_r * 0.8), (2, toe_r * 0.9, toe_r * 0.95, toe_r * 0.75)], tpatch, u, nu=7, pre=[0.0], step=1.5, tip1=False)
        c0 = q2 - d * toe_r * 0.3 + u * toe_r * 0.25; cone(M, b, [c0, c0 + d * claw * 0.55 + u * claw * 0.06, c0 + d * claw * 0.98 - u * claw * 0.42 * claw_bend], toe_r * 0.78, 0.12, cpatch, up=u, nu=5, nv=3)

def wing(M, sd, S, E, W, tips, X, B, ra, patch_arm, patch_f, patch_m, patch_c, claw, sag=0.16, bow=0.05, billow=0.10, thumb=None, arm_k=1.0, spikes=None, root=8.0, up=V(0, 1, 0), nr=5, nb=5, tile=None, lead=0.05):
    b = lambda q: f"rb_w{sd}_{q}"; m = lambda q: next((x for x in ((f"mem_w{sd}_m{q}", f"mem_w{sd}_{q}") if q != "h" else (f"mem_w{sd}_h",)) if x in M.piv), b("hand")); pn = nz(np.cross(E - S, X - S)); pn = pn if pn @ up > 0 else -pn; back = nz(X - E); back = nz(back - pn * (back @ pn))
    # braço: úmero musculoso -> cotovelo -> antebraço -> punho
    d0 = nz(E - S)
    p = Path([S - d0 * root, S, E, W, W + nz(W - E) * 3.5], up=pn); ks = p.kn; sx = lambda q: float(np.interp(q, range(5), ks)); r = ra
    tb = [(0, 1.5, 1.6, 1.6), (1, 1.5 * arm_k, 1.5 * arm_k, 1.45), (1.35, 1.25 * arm_k, 1.4 * arm_k, 1.2), (1.75, .86, .9, .86), (2, 1.0, .98, 1.05), (2.25, 1.0, .95, .95), (2.75, .7, .7, .7), (3, .9, .85, .9), (4, .72, .62, .62)]
    q = [sx(v[0]) for v in tb]; f = lambda i: (lambda s: r * pchip(s, q, [v[i] for v in tb])); J = [0.0, ks[2], ks[3], p.L]; kt = M.patches[patch_arm].kw["k"]
    Sr, ph = chain_rings(p, J, lambda s: (f(1)(s) + (f(2)(s) + f(3)(s)) / 2) / 2, kt, lambda s: max(2.5, 1.5 * float(f(1)(s)))); Lf = Loft(p, Sr, f(1), f(2), f(3), 2.0, 10); ix = lambda s: int(np.argmin(np.abs(Sr - s)))
    emit_loft(M, Lf, [(b("hum"), 0, ix(J[1]), ""), (b("fore"), ix(J[1]), ix(J[2]), "-"), (b("hand"), ix(J[2]), len(Sr) - 1, "-")], patch_arm, tile=ph, tip1=0.8)
    # garra em gancho no punho
    td = nz(thumb if thumb is not None else nz(W - E) * 0.55 - back * 0.9 + pn * 0.35); fw = -back
    c0 = W + td * ra * 0.3; cone(M, b("hand"), [c0, c0 + td * claw * 0.6, c0 + nz(td * 0.75 + fw * 0.75) * claw * 1.05], ra * 0.62, 0.15, patch_c, up=pn, nu=8, nv=5)
    # dedos arqueados + membranas com 'barriga'
    curves = []
    for k, t in enumerate(tips):
        L_ = np.linalg.norm(t - W); mid = (W + t) / 2 + pn * L_ * bow + (-back if k == 0 else V(0, 0, 0)) * L_ * lead; P_ = Path([W, mid, t], up=pn); curves.append(P_)
        S_ = np.linspace(0, P_.L, 9); u = S_ / P_.L; rr = ra * (0.52 - 0.05 * k) * (1 - u) ** 0.7 + 0.45; rr = rr * (1 + 0.35 * np.exp(-((u - 0.5) / 0.06) ** 2)); LL = Loft(P_, S_, rr, rr, rr, 2.0, 6)
        M.grid(b(f"f{k}"), LL.P, patch_f, LL.a[None], u[:, None], N=LL.N, closed=True)
        if k == 0: cone(M, b("f0"), [t - nz(t - W) * 1.5, t + nz(t - W) * claw * 0.25, t + nz(t - W) * claw * 0.42 + back * claw * 0.12], ra * 0.2, 0.1, patch_c, up=pn, nu=5, nv=3)
    if spikes: spikes(M, b, W, curves, pn, back)
    R_ = np.linspace(0.03, 1, nr + 1); Bb = np.linspace(0, 1, nb + 1)
    def panel(bone, c0, c1, scal, bil, e0=0.0, e1=0.0, dz=0.0):          # e0/e1: sobra por baixo do vizinho (não abre fresta quando a asa dobra)
        P = np.zeros((nr + 1, nb + 1, 3))
        for j, x in enumerate(-e0 + Bb * (1 + e0 + e1)):
            sc = 1 - scal * math.sin(math.pi * min(1, max(0, x))) ** 0.85; rr = R_ * sc; a = c0(rr); z = c1(rr); wd = np.linalg.norm(z - a, axis=1); P[:, j] = a * (1 - x) + z * x - pn * (bil * wd * math.sin(math.pi * x) + dz)[:, None]
        sheet(M, bone, P, patch_m, Bb[None], R_[:, None])
    cv = [(lambda P_: (lambda u: P_.at(np.asarray(u) * P_.L)[0]))(P_) for P_ in curves]; line = lambda A, Z: (lambda u: A + (Z - A) * np.asarray(u)[:, None])
    for k in range(len(tips) - 1): panel(m(k), cv[k], cv[k + 1], sag, billow)
    panel(m("h"), cv[-1], line(W, X), sag * 0.7, billow * 0.7, 0.0, 0.12, 0.3); panel(m("a"), line(W, X), line(E, X), 0.0, billow * 0.4, 0.0, 0.0, 0.6); panel(m("b"), line(E, X), line(S - d0 * root * 0.5, B), sag * 0.6, billow * 0.6, 0.3, 0.0, 1.0)
    # membrana da borda de ataque
    P = np.array([[E + (W - E) * u_ - back * v * math.sin(math.pi * u_) * ra * 1.5 for v in (0, 0.5, 1.0)] for u_ in np.linspace(0, 1, 7)]); sheet(M, m("p"), P, patch_m, np.array([[0.4, 0.5, 0.6]]), np.linspace(0.05, 0.35, 7)[:, None], thick=0.8)
    return Lf, curves, pn, back

def curtain(M, sd, wp, f3, Wm, patch, waist, nr=8, nb=7, sag=0.22, billow=0.10):
    """membrana contínua da pose em pé (capa): do último dedo até o braço da asa e o dorso, moldada na POSE e devolvida ao repouso do antebraço.
    Wm: matrizes dos ossos na pose; f3(u): último dedo em repouso; waist: ponto das costas (repouso do osso do quadril)"""
    T = lambda n, p_: (Wm[n] @ np.append(p_, 1.0))[:3]; b = lambda q: f"rb_w{sd}_{q}"; u = np.linspace(0.04, 1, nr + 1)
    a = np.array([T(b("f3"), f3(np.array([x]))[0]) for x in u]); W_, E_, S_ = T(b("hand"), wp["W"]), T(b("fore"), wp["E"]), T(b("hum"), wp["S"]); w_ = T("rb_hips", waist)
    kn = np.array([W_, E_, S_, w_]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(kn, axis=0), axis=1))]; z = np.stack([np.interp(u * L[-1], L, kn[:, i]) for i in range(3)], 1); P = np.zeros((nr + 1, nb + 1, 3)); X_ = np.linspace(0, 1, nb + 1)
    for j, x in enumerate(X_):
        s = 1 - sag * math.sin(math.pi * x) ** 0.85; k = u * s; aj = np.stack([np.interp(k, u, a[:, i]) for i in range(3)], 1); zj = np.stack([np.interp(k, u, z[:, i]) for i in range(3)], 1); wd = np.linalg.norm(zj - aj, axis=1); P[:, j] = aj * (1 - x) + zj * x + np.array([0, 0, 1.0]) * (billow * wd * math.sin(math.pi * x) + 1.5)[:, None]
    I = np.linalg.inv(Wm[b("fore")]); Q = np.einsum("ij,abj->abi", I[:3, :3], P) + I[:3, 3]; sheet(M, f"mem_w{sd}_c", Q, patch, X_[None], u[:, None])

# ==================================================================== pinturas
def p_scales(pal, ls=2.4, ws=4.4, pointed=0.35, belly_from=0.64, pw=6.5, rel=0.55, seed=1, dirn=1.0, rimk=0.35, spec=0.10, var=0.16, tipk=0.25, bk=1.0, cav=0.5, gapk=0.55):
    """escamas imbricadas dorso->flanco + placas da barriga (a > belly_from)"""
    def fn(c):
        S = scales(c, ls, ws, seed, pointed, dirn=dirn); d0, d1, d2 = pal["dors"], pal["flank"], pal["low"]
        col = mix(mix(d0, d1, smooth(0.02, 0.32, c.a)), d2, smooth(0.38, 0.62, c.a)); col = col * (1 + var * (S["id"] - 0.5))[..., None]
        col = mix(col, pal["tip"], tipk * smooth(0.45, 0.95, S["d"])); col = mix(col, pal["gap"], gapk * smooth(0.82, 1.0, S["e"])); col = mix(col, pal["rim"], rimk * smooth(0.62, 0.8, S["e"]) * smooth(0.97, 0.85, S["e"]) * smooth(0.4, 0.8, S["d"]))
        h = S["h"] * rel * ls / 2.4
        if belly_from < 1:
            b0 = belly_from; n = max(1, int(round(c.L / pw))) if c.per else c.L / pw; q = c.s / c.L * n * dirn + 0.55 * (1 - smooth(b0, 1.0, c.a)) * -1; f = q - np.floor(q)
            hb = bk * (0.25 + 1.0 * f ** 0.8 * smooth(1.0, 0.93, f)); cb = mix(pal["belly2"], pal["belly"], smooth(0.0, 0.55, f)); cb = cb * (0.94 + 0.09 * fbm(c.w * 0.5, c.s * 0.5, 5))[..., None]
            cb = mix(cb, pal["seam"], 0.7 * smooth(0.93, 0.99, f)); m = smooth(b0, b0 + 0.012, c.a); col = mix(col, cb, m); h = h * (1 - m) + hb * m
            g = np.exp(-((c.a - b0) / 0.012) ** 2); h = h - 0.25 * g; col = mix(col, pal["gap"], 0.35 * g)
        return relief(c, col, h, 1.0, cav=cav, spec=spec, light=(-0.42, -0.34 * dirn, 0.84))
    return fn

def p_cone(c0, c1, ring=0, rib=0.0, tipk=0.8, spec=0.25):
    """chifre/garra/dente: gradiente base->ponta, estrias, brilho lateral"""
    def fn(c):
        t = c.t; col = mix(c0, c1, t ** tipk) * (0.93 + 0.12 * fbm(c.a * 3, t * 14, 8))[..., None]
        if ring: q = (t * ring) % 1.0; col = col * (0.82 + 0.22 * smooth(0, 0.35, q) - 0.18 * smooth(0.85, 1.0, q))[..., None]
        if rib: col = col * (1 - rib * (0.5 + 0.5 * np.cos(c.a * 40)))[..., None]
        col = col * (1.08 - 0.3 * smooth(0.45, 1.0, c.a))[..., None] + (spec * np.exp(-((c.a - 0.22) / 0.07) ** 2) * (0.4 + 0.6 * t))[..., None]; return np.clip(col, 0, 1)
    return fn

def p_spike(c0, c1, c2, edge=0.35):
    """espinho em losango: a = 0 aresta externa, 1 quina central"""
    def fn(c):
        col = mix(mix(c0, c1, smooth(0.0, 0.45, c.t)), c2, smooth(0.45, 1.0, c.t)); st = 0.93 + 0.1 * np.cos((c.a * 5 + c.t * 9) * 2 * math.pi * 0.7); col = col * st[..., None]
        col = col * (0.82 + 0.26 * smooth(0.1, 0.95, c.a))[..., None]; col = mix(col, c0 * 0.6, edge * smooth(0.16, 0.0, c.a)); return np.clip(col, 0, 1)
    return fn

def p_membrane(root, mid, tip, vein, alpha=1.0, fold=0.10, nv=5, seed=4, mott=0.10, ragged=0.0):
    """membrana: a = de um dedo ao outro, t = da raiz à borda; nervuras em leque, dobras macias, borda mais clara"""
    def fn(c):
        a, t = c.a, c.t; col = mix(mix(root, mid, smooth(0.0, 0.5, t)), tip, smooth(0.45, 1.0, t)); q = a * nv + 0.35 * np.sin(t * 5 + a * 3)
        col = col * (1 + fold * np.cos(q * 2 * math.pi) * smooth(0.05, 0.4, t))[..., None]; col = col * (1 - mott + 2 * mott * fbm(a * 7, t * 9, seed))[..., None]
        v = np.zeros_like(a)
        for k in range(1, nv + 2):
            x0 = k / (nv + 2) + 0.03 * np.sin(t * 7 + k * 2.1); v = np.maximum(v, np.exp(-((a - x0) / (0.006 + 0.004 * (1 - t))) ** 2) * smooth(0.08, 0.3, t) * (0.75 if k % 2 else 0.45))
            for br in (0.4, 0.66): v = np.maximum(v, np.exp(-((a - x0 - (t - br) * 0.22 * (1 if k % 2 else -1)) / 0.005) ** 2) * smooth(br, br + 0.02, t) * smooth(br + 0.3, br + 0.12, t) * 0.45)
        col = mix(col, vein, v * 0.6); ed = np.minimum(a, 1 - a); col = mix(col, vein, 0.55 * smooth(0.05, 0.0, ed)); col = col * (1 - 0.22 * smooth(0.13, 0.03, ed))[..., None]; col = mix(col, vein, 0.45 * smooth(0.975, 0.995, t))
        al = np.full(a.shape, alpha) + (1 - alpha) * np.clip(v * 0.8 + smooth(0.06, 0, ed) + smooth(0.96, 1, t), 0, 1); return np.dstack([col, al])
    return fn

def p_eye(iris0, iris1, sclera, slit=0.16, rim=C("#07080c"), glow=0.6):
    def fn(c):
        x, y = c.a * 2 - 1, 1 - c.t * 2; r = np.hypot(x, y); col = mix(iris1, iris0, smooth(0.0, 0.62, r)); col = col * (0.85 + 0.2 * np.cos(np.arctan2(y, x) * 14))[..., None]; col = mix(col, sclera, smooth(0.6, 0.66, r)); col = mix(col, rim, 0.75 * np.exp(-((r - 0.63) / 0.05) ** 2))
        pu = smooth(slit + 0.05, slit - 0.03, np.abs(x) / np.sqrt(np.clip(1 - (y / 0.62) ** 2, 0.02, 1))) * (np.abs(y) < 0.6); col = mix(col, V(0.01, 0.01, 0.02), pu); col = col + (0.95 * np.exp(-(((x + 0.24) / 0.13) ** 2 + ((y - 0.28) / 0.13) ** 2)))[..., None]
        col = mix(col, rim, smooth(0.86, 0.97, r)); return np.dstack([np.clip(col, 0, 1), np.full(x.shape, glow)])
    return fn

def p_flat(col, n=0.12):
    def fn(c): return np.asarray(col)[None, None] * (1 - n + 2 * n * fbm(c.a * 6, c.t * 10, 3))[..., None]
    return fn
