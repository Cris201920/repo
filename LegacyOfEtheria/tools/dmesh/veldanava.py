"""Veldanava — dragão ocidental turquesa (referência c955ffc8): pescoço em arco com a cabeça pendente, peito fundo de placas creme,
membros musculosos, crista contínua de espinhos escuros da nuca à cauda, asas altas com garra em gancho."""
import math
import numpy as np
from kit import *
from parts import *

PAL = dict(dors=C("#1c5f92"), flank=C("#3f97c4"), low=C("#7cc6dc"), tip=C("#a9e2ee"), rim=C("#c9f0f6"), gap=C("#0b2a45"), belly=C("#f3dccd"), belly2=C("#cfa796"), seam=C("#8a5f58"))
LIMB = dict(PAL, dors=C("#2a78ab"), flank=C("#4aa2ca"), low=C("#86cbdf"))

def build(g, info, R):
    bones = [(n, g.bones[n]["parent"], g.bones[n]["pivot"]) for n in g.order]; M = Mesh("geometry.etheria_mesh_veldanava", bones); pv = M.piv
    k = math.pi
    M.patch("body", 256, 256, p_scales(PAL, ls=2.5, ws=4.6, belly_from=0.665, pw=5.5, bk=0.7), L=44, C=44, per=True, k=k)
    M.patch("limb", 160, 224, p_scales(LIMB, ls=2.0, ws=3.7, belly_from=2, rel=0.5), ao=(24, 9)); M.patch("arm", 128, 128, p_scales(LIMB, ls=2.75, ws=4.9, belly_from=2, rel=0.6), L=44, C=44, per=True, k=k)
    M.patch("foot", 64, 64, p_scales(LIMB, ls=1.5, ws=2.6, belly_from=2, rel=0.45)); M.patch("toe", 48, 56, p_scales(LIMB, ls=1.25, ws=2.1, belly_from=2, rel=0.4))
    M.patch("claw", 24, 48, p_cone(C("#5a5660"), C("#17151b"), spec=0.35)); M.patch("tooth", 12, 24, p_cone(C("#e9dfc8"), C("#fffdf4")))
    M.patch("spike", 32, 96, p_spike(C("#2f7fae"), C("#1f5686"), C("#0f2c4c"))); M.patch("finger", 32, 128, p_cone(C("#2d7cae"), C("#1b4d78"), rib=0.12, spec=0.12))
    M.patch("mem", 224, 256, p_membrane(C("#4b9cc4"), C("#93cbe0"), C("#d6ecf4"), C("#2c6d96"), alpha=1.0)); M.patch("eye", 48, 48, p_eye(C("#4fb4e6"), C("#e6fbff"), C("#123248")))
    M.patch("brow", 32, 48, p_scales(dict(HEAD, dors=C("#2a78ab"), flank=C("#1f6493"), low=C("#174a70")), ls=1.2, ws=2.0, belly_from=2, rel=0.4), L=20, C=7)
    # ---- cabeça e pescoço/tronco/cauda numa superfície só (cabeça -> cauda)
    f, y = nz(info["head_fwd"]), None; hf = R.HF(pv["rb_head"] + f * 2, f, info["head_up"]); y = hf.y; x = hf.x
    N = [f"rb_neck{i}" for i in range(6)]; T = [f"rb_tail{i}" for i in range(12)]
    ctrl = [pv["rb_head"] + f * 3] + [pv[b] for b in reversed(N[1:])] + [V(0, 66, -40), V(0, 60, -26), V(0, 58, -9), V(0, 59, 8), V(0, 61, 24)] + [pv[b] for b in T] + [np.asarray(info["tail_end"], float)]
    path = Path(ctrl, up=y, upfn=lambda u, p, d: V(0, 1, 0) if p[2] > 30 else None); s = path.kn; sN = dict(zip(reversed(N[1:]), s[1:6])); sN[N[0]] = s[6]; sT = dict(zip(T, s[11:23]))
    tab = [(0, 8.4, 8.6, 7.6), (s[1], 9.0, 9.6, 8.6), (s[2], 10.6, 11.0, 10.2), (s[3], 12.2, 12.2, 12.4), (s[4], 14.0, 13.0, 15.0), (s[5], 17.0, 14.5, 18.5), (s[6], 20.5, 15.5, 22), (s[7], 23.5, 19, 25), (s[8], 24, 21.5, 26), (s[9], 21.5, 20.5, 23), (s[10], 20.5, 20, 19.5),
           (s[11], 16.5, 17, 15), (s[12], 13.6, 14.2, 12.6), (s[13], 11.6, 11.8, 11), (s[15], 8.8, 9, 8.4), (s[17], 6.5, 6.7, 6.2), (s[19], 4.6, 4.8, 4.4), (s[21], 2.9, 3.0, 2.8), (path.L, 0.7, 0.7, 0.7)]
    J = [(b, 0 if i == 0 else sN[N[6 - i]], sN[b], "+") for i, b in enumerate(reversed(N[1:]))]; J.append((N[0], sN[N[1]], sN[N[0]], "+"))
    mid = (s[8] + s[9]) / 2; J += [("rb_chest", sN[N[0]], mid, ""), ("rb_hips", mid, sT[T[0]], "-")] + [(b, sT[b], sT[T[i + 1]] if i + 1 < 12 else path.L, "-") for i, b in enumerate(T)]
    bumps = [(62, s[7] + 2, 22, 11, 3.6), (118, s[7] - 4, 24, 12, 3.0), (32, s[7] + 8, 14, 12, 2.0), (80, s[9], 26, 12, -1.6), (64, s[10], 26, 11, 3.2), (150, s[6] + 4, 20, 10, 2.0), (0, s[8], 12, 24, 1.4)]
    s2_ = next(j[1] for j in J if j[0] == "rb_tail2"); TL = trunk(M, path, J, list(zip(*tab)), k, 0.5, "body", nu=18, bumps=bumps, s2=s2_)
    boneat = lambda q: next((b for b, a, z, _ in J if a <= q <= z), T[-1])
    # ---- crista: fileira central + duas laterais (grandes no pescoço e dorso)
    q = 1.0; i = 0
    while q < path.L - 3:
        r = float(TL.R_(q)); c, d, u, sx = [v[0] for v in path.at(q)]; neck = q < s[6]; tail = q > s[11]
        Ln = (13 + 9 * math.sin(math.pi * min(1, q / s[6]))) if neck else (13 - 4 * smooth(s[6], s[8], q) if not tail else 7 + 0.75 * r + 4 * smooth(path.L - 60, path.L - 20, q)); Ln = float(Ln)
        p, n = on_surface(TL, q, 0, -0.8); spike(M, boneat(q), p, p + d * Ln * 0.86 + u * Ln * 0.62, 5.4 if not tail else 3.0 + 0.3 * r, 2.2 if not tail else 1.5, d, "spike", curve=-u * Ln * 0.10 + d * Ln * 0.02)
        if q < s[8] or (tail and i % 2 == 0):
            for sg in (1, -1):
                off = 5.0 if neck else 3.5; ang = (17 if neck else 15) * sg
                p, n = on_surface(TL, min(q + (2.6 if not tail else 1.5), path.L - 1), ang, -0.8); l2 = Ln * (0.78 if not tail else 0.62); spike(M, boneat(q), p, p + d * l2 * 0.9 + n * l2 * 0.42 + sx * sg * l2 * 0.16, 4.4 if not tail else 1.8 + 0.18 * r, 1.6 if not tail else 0.9, d, "spike", curve=-n * l2 * 0.08)
        q += 5.4 if not tail else max(4.0, 2.4 + 0.45 * r); i += 1
    # ---- cabeça
    head(M, hf, pv)
    # ---- membros
    for sx, sd in ((1, "l"), (-1, "r")):
        o = V(sx, 0.12, -0.1); a = [pv[f"rb_a{sd}{i}"] for i in (0, 1)] + [pv[f"rb_a{sd}f"]]
        mlimb(M, a[0] + V(-sx * 7, 15, 5), a, V(0, -5, -2), [f"rb_a{sd}0", f"rb_a{sd}1"],
             [(0, 11, 9, 8), (0.5, 13.5, 9.5, 9), (1, 13.2, 9.8, 9), (1.45, 11, 8.6, 8), (1.8, 8.6, 7, 7), (2, 8.8, 7.4, 7.2), (2.3, 9.2, 7.2, 7.2), (2.7, 6.6, 5.6, 5.6), (3, 5.8, 5.0, 5.0), (4, 6.2, 5.0, 4.8)], "limb", o,
             [(0, 0.95, 40, 9, 1.8), (90 * sx, 1.25, 30, 8, 1.6, 1), (-90 * sx, 1.5, 28, 7, 1.8, 1), (90 * sx, 2.3, 26, 6, 1.0, 1)])
        toes = lambda pre, w: [(f"{pre}{i}", pv[f"{pre}{i}"], rot((0, 1, 0), (i - 1.5) * -20 * 1.0) @ V(0, 0, -1)) for i in range(4)]
        foot(M, f"rb_a{sd}f", toes(f"rb_a{sd}f", 1), a[2] + V(0, -2.6, 0), V(0, -0.12, -1), V(0, 1, 0), 7.6, 6.0, 15, "foot", "toe", "claw", 2.7, 9.0)
        h = [pv[f"rb_g{sd}{i}"] for i in (0, 1, 2)] + [pv[f"rb_g{sd}f"]]
        mlimb(M, h[0] + V(-sx * 8, 13, 5), h, V(0, -2, -3), [f"rb_g{sd}{i}" for i in (0, 1, 2)],
              [(0, 13, 10, 9), (0.5, 17, 11, 10), (1, 17.5, 11.5, 10.5), (1.5, 13.8, 10, 9), (1.9, 9.6, 8, 7.8), (2.1, 9.4, 7.8, 7.6), (2.4, 9.2, 7.2, 7.2), (2.8, 6.2, 5.6, 5.6), (3, 5.8, 5.4, 5.4), (3.5, 5.0, 4.8, 4.8), (4, 5.8, 5.0, 4.6), (5, 6.0, 4.8, 4.4)], "limb", o,
              [(0, 0.95, 44, 11, 2.0), (90 * sx, 1.1, 34, 11, 2.0, 1), (-90 * sx, 2.35, 30, 7, 1.8, 1)])
        foot(M, f"rb_g{sd}f", toes(f"rb_g{sd}f", 1), h[3] + V(0, -0.4, -1), V(0, -0.1, -1), V(0, 1, 0), 7.4, 5.0, 16, "foot", "toe", "claw", 2.7, 9.0)
        # asas
        W = info["wingpts"][sd]; wing(M, sd, W["S"], W["E"], W["W"], W["tips"], W["X"], W["B"], 5.4, "arm", "finger", "mem", "claw", 17)
    M.bake_ao(0.8, 18); return M

HEAD = dict(PAL, dors=C("#1e6496"), flank=C("#4aa0c6"), low=C("#8dcfe0"))
def paint_head(c):
    base = p_scales(HEAD, ls=1.15, ws=1.9, belly_from=2, rel=0.42, spec=0.12, dirn=-1.0)(c); a, t = c.a, c.t
    eye = np.exp(-((a - 0.40) / 0.055) ** 2 - ((t - 0.40) / 0.05) ** 2); base = mix(base, C("#0c2338"), 0.75 * eye); br = np.exp(-((a - 0.27) / 0.03) ** 2) * smooth(0.2, 0.3, t) * smooth(0.62, 0.5, t); base = mix(base, C("#123a5c"), 0.55 * br)
    nz_ = np.exp(-((a - 0.21) / 0.03) ** 2 - ((t - 0.93) / 0.016) ** 2); base = mix(base, C("#081521"), 0.9 * nz_); lip = smooth(0.70, 0.715, a) * smooth(0.745, 0.735, a); base = mix(base, C("#0f2a40"), 0.7 * lip)
    return mix(base, C("#7a2a36") * (0.7 + 0.5 * fbm(a * 9, t * 20, 4))[..., None], smooth(0.74, 0.755, a))
def paint_jaw(c):
    base = p_scales(dict(HEAD, dors=C("#4aa0c6"), flank=C("#5fb2d0"), low=C("#a9d5de")), ls=1.15, ws=1.9, belly_from=2, rel=0.42, dirn=-1.0)(c); a, t = c.a, c.t
    lip = smooth(0.27, 0.285, a) * smooth(0.315, 0.305, a); base = mix(base, C("#0f2a40"), 0.7 * lip); m = smooth(0.275, 0.255, a); tong = C("#a5414e") * (0.75 + 0.4 * smooth(0.18, 0.0, a))[..., None]; return mix(base, tong, m)

def head(M, hf, pv):
    y, f = hf.y, hf.f
    M.patch("head", 192, 224, paint_head, ao=(20, 9)); M.patch("jaw", 128, 176, paint_jaw, ao=(16, 7))
    P = Path([hf.p(0, 0.8, -10), hf.p(0, 2.0, 0), hf.p(0, 2.2, 10), hf.p(0, 0.9, 20), hf.p(0, -0.2, 30), hf.p(0, -1.6, 39.5)], up=y); S = np.linspace(0, P.L, 21); z = np.interp(S, P.s, (P.D - hf.O) @ f)
    pr = lambda i: (lambda s: pchip(np.interp(s, S, z), [-10, -3, 4, 10, 17, 24, 31, 37, 39.5], [[7.6, 9.4, 10.2, 9.6, 7.6, 5.7, 4.6, 3.8, 2.6], [8.0, 8.8, 8.4, 7.8, 6.0, 4.7, 4.1, 3.6, 2.4], [7.0, 6.2, 4.4, 3.4, 2.7, 2.2, 1.9, 1.8, 1.5]][i]))
    s = lambda q: float(np.interp(q, z, S))
    L = Loft(P, S, pr(0), pr(1), pr(2), 2.1, 16, nb=3.4, bumps=[(50, s(9), 15, 8, 1.9), (74, s(10.5), 13, 4.2, -1.7), (100, s(5), 20, 7, 1.7), (38, s(35.5), 14, 2.8, 0.9), (0, s(24), 14, 12, 0.7), (112, s(-3), 18, 5, 1.2)])
    emit_loft(M, L, [("rb_head", 0, len(S) - 1, "")], "head", tip1=0.7)
    P2 = Path([hf.p(0, -3.6, -5), hf.p(0, -3.4, 6), hf.p(0, -3.2, 18), hf.p(0, -3.0, 29), hf.p(0, -3.9, 37)], up=y); S2 = np.linspace(0, P2.L, 14)
    q2 = lambda i: (lambda s_: pchip(s_ / P2.L, [0, .25, .55, .8, 1], [[7.6, 8.8, 6.2, 4.3, 3.2], [2.0, 1.4, 1.0, 0.9, 0.8], [4.6, 4.4, 3.2, 2.4, 1.9]][i]))
    emit_loft(M, Loft(P2, S2, q2(0), q2(1), q2(2), 3.6, 12, nb=2.2, bumps=[(150, P2.L * 0.95, 30, 4, 0.7)]), [("rb_jaw", 0, len(S2) - 1, "")], "jaw", tip1=0.6, tip0=0.4)
    for sg, sd in ((1, "l"), (-1, "r")):
        p, n = on_surface(L, s(10.6), 72 * sg, -0.35); dome(M, f"rb_eye_{sd}", p, nz(n + f * 0.12), y, 3.0, 1.8, 1.2, "eye")
        # arcada (osso da sobrancelha) em lâmina baixa sobre o olho
        a, na = on_surface(L, s(2), 48 * sg, 0.1); b, nb = on_surface(L, s(17.5), 52 * sg, 0.2); m, nm = on_surface(L, s(10), 55 * sg, 1.9); lock(M, f"rb_brow_{sd}", [a - na * 1.1, m - nm * 0.9, b - nb * 0.9], 3.8, 2.4, "brow", up=nm, nu=6, nv=5)
        # coroa de espinhos varridos para trás
        for i, (an, z0, ln, up_, sd_) in enumerate(((16, -1, 24, 0.42, 0.10), (34, 0, 22, 0.30, 0.26), (54, -2, 20, 0.12, 0.42), (30, 6, 16, 0.36, 0.2))):
            p, n = on_surface(L, s(z0), an * sg, -1.0); d = nz(-f + y * up_ + hf.x * (sd_ * (1 if hf.x @ n > 0 else -1))); spike(M, "rb_crest", p, p + d * ln, 5.4, 2.2, nz(y * 0.7 + f * 0.7), "spike", curve=-y * ln * 0.07)
        for i, (an, z0, ln) in enumerate(((84, -4, 17), (102, -5, 15), (118, -3, 12), (96, 2, 11))):
            p, n = on_surface(L, s(z0), an * sg, -0.8); d = nz(-f * 1.0 + n * 0.42 - y * 0.12 * i); spike(M, "rb_head", p, p + d * ln, 4.2, 1.7, nz(y + f * 0.4), "spike", curve=n * ln * 0.05)
        for i in range(8):                      # dentes de cima e de baixo (aparecem com a boca aberta)
            zt = 14 + 3.1 * i; w = float(pchip(zt, [4, 10, 17, 24, 31, 37], [9.4, 8.6, 6.7, 4.9, 3.9, 3.0])); h = 1.9 + (1.3 if i in (5, 7) else 0); b0 = hf.p(sg * w * 0.80, -0.9, zt); cone(M, "rb_head", [b0, b0 - y * h + f * 0.2], 0.62, 0.05, "tooth", up=f, nu=4, nv=2)
            if i < 7: b0 = hf.p(sg * w * 0.70, -3.2, zt + 1.4); cone(M, "rb_jaw", [b0, b0 + y * 1.7], 0.55, 0.05, "tooth", up=f, nu=4, nv=2)
    for k in range(3): p, n = on_surface(L, s(8 - k * 5), 0, -1.0); spike(M, "rb_crest", p, p + nz(-f + y * 0.55) * (13 + 4 * k), 5.6, 2.2, f, "spike", curve=-y * 1.2)
