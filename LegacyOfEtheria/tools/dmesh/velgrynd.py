"""Velgrynd — serpente carmesim (referências: arte 1a0e31c9 e capturas 3D 046fc5b8/ff06dede/62f5e5fd): malha de escamas em losango com linhas
escuras, faixa larga de placas creme com friso dourado, braços creme musculosos de garras pretas, juba vermelha em mechas, chifres altos,
bigodes longos, olho amarelo bravo e barbatanas em folha branco-esverdeadas."""
import math
import numpy as np
from kit import *
from parts import *

RED, RED2, RED3, LINE = C("#a81224"), C("#d6283a"), C("#ff6a62"), C("#38040f"); CR, CR2, CR3 = C("#f3dbcd"), C("#cfa79c"), C("#fff7ee"); GOLD = C("#f3cf6b")

def diamonds(c, ls, ws):
    """losangos periódicos em s: (distância à linha 0..1, id, posição ao longo 0..1)"""
    n = max(1, round(c.L / ls)) if c.per else c.L / ls; v = c.s / c.L * n; u = c.w / ws; p, q = u + v, v - u; i, j = np.floor(p), np.floor(q); fp, fq = p - i, q - j
    e = 2 * np.minimum(np.minimum(fp, 1 - fp), np.minimum(fq, 1 - fq)); return e, h2(np.mod(i + j, 2 * n) if c.per else i + j, i - j, 5), (fp + fq) / 2

def p_net(ls=4.2, ws=4.4, belly=0.60, pw=10.0, dirn=1.0, dors=RED, flank=RED2, rel=0.7, gold=True, seed=3):
    """escamas em losango (rede escura) + placas largas creme na barriga, com friso dourado"""
    def fn(c):
        e, I, al = diamonds(c, ls, ws); col = mix(dors, flank, smooth(0.02, 0.45, c.a)); col = col * (0.90 + 0.22 * I)[..., None]; hi = smooth(0.35, 0.95, al if dirn > 0 else 1 - al) * smooth(0.12, 0.45, e); col = mix(col, RED3, 0.34 * hi); m = smooth(0.07, 0.20, e); col = mix(LINE, col, m); h = m * (0.35 + 0.65 * e) * rel
        if belly < 1:
            n = max(1, round(c.L / pw)) if c.per else c.L / pw; q = (c.s / c.L * n * dirn - 0.42 * (1 - smooth(belly, 1, c.a)) ** 1.3) % 1.0; cb = mix(CR2, CR, smooth(0.0, 0.40, q)); cb = mix(cb, CR3, 0.75 * smooth(0.45, 0.8, q) * smooth(0.98, 0.8, q)); cb = cb * (0.96 + 0.06 * fbm(c.w * 0.4, c.s * 0.4, seed))[..., None]
            cb = mix(cb, C("#6b3a3c"), 0.85 * smooth(0.945, 0.985, q)); cb = cb * (1 - 0.16 * smooth(belly + 0.12, belly + 0.02, c.a))[..., None]; m = smooth(belly, belly + 0.012, c.a); col = mix(col, cb, m); h = h * (1 - m) + m * (0.2 + 1.0 * q ** 0.8 * smooth(1.0, 0.94, q))
            if gold: g = smooth(belly - 0.030, belly - 0.022, c.a) * smooth(belly + 0.012, belly + 0.004, c.a); col = mix(col, GOLD * (0.85 + 0.2 * np.cos(c.s * 0.3))[..., None], g); g2 = np.exp(-((c.a - belly + 0.036) / 0.007) ** 2) + np.exp(-((c.a - belly - 0.018) / 0.006) ** 2); col = mix(col, LINE, 0.8 * np.clip(g2, 0, 1))
        return relief(c, col, h, 1.0, cav=0.35, spec=0.13, light=(-0.42, -0.34 * dirn, 0.84))
    return fn

def p_flesh(c):
    """braço creme musculoso: volumes alongados com sombra quente e poucos traços de tendão (como a arte)"""
    a, t = c.a, c.t; col = mix(CR2, CR, smooth(1.0, 0.35, a)); m1 = np.sin((a * 1.6 + 0.35 * np.sin(t * 7.5)) * 2 * math.pi) * np.sin(t * 9.5 + 0.8); col = mix(col, CR3, 0.55 * smooth(0.25, 0.9, m1)); col = mix(col, C("#b98a80"), 0.45 * smooth(-0.2, -0.95, m1)); ln = np.zeros_like(a)
    for a0, t0, t1, k in ((0.30, 0.16, 0.46, 0.35), (0.62, 0.10, 0.40, -0.30), (0.20, 0.56, 0.90, 0.25), (0.48, 0.60, 0.94, -0.18), (0.78, 0.55, 0.85, 0.2)): ln = np.maximum(ln, np.exp(-((a - a0 - k * (t - t0)) / 0.010) ** 2) * smooth(t0, t0 + 0.08, t) * smooth(t1, t1 - 0.10, t))
    return mix(col * (0.97 + 0.05 * fbm(c.w * 0.3, c.s * 0.3, 7))[..., None], C("#7a4846"), 0.62 * ln)

def p_lock(c0, c1, c2, line, bands=3):
    """mecha/barbatana chapada como na arte: base escura, corpo cheio, fio claro na quina e contorno"""
    def fn(c):
        a, t = c.a, c.t; col = mix(mix(c0, c1, smooth(0.0, 0.30, t)), c2, 0.55 * smooth(0.45, 1.0, t)); q = np.abs(((a * bands + 0.2 * np.sin(t * 5)) % 1.0) - 0.5) * 2; col = mix(col, c0, 0.45 * smooth(0.82, 0.98, q) * smooth(0.95, 0.5, t)); col = mix(col, c2, 0.5 * np.exp(-((a - 0.07) / 0.06) ** 2)); return mix(col, line, 0.75 * np.exp(-((a - 0.5) / 0.05) ** 2))
    return fn

def paint_head(c):
    a, t = c.a, c.t; base = p_net(2.5, 2.4, 2, dirn=-1.0, dors=C("#b3152a"), flank=C("#d22a3c"), rel=0.35)(c); sm_ = mix(C("#b9182c"), C("#e03a48"), smooth(0.1, 0.55, a)); base = mix(base, sm_, 0.55 + 0.35 * smooth(0.45, 0.7, t))
    eye = np.exp(-((a - 0.40) / 0.07) ** 2 - ((t - 0.385) / 0.07) ** 2); base = mix(base, C("#2a030b"), 0.88 * eye); wr = np.zeros_like(a)
    for k, t0 in enumerate((0.60, 0.665, 0.73)): wr = np.maximum(wr, np.exp(-((t - t0 - 0.10 * a) / 0.010) ** 2) * smooth(0.50, 0.32, a))
    base = mix(base, LINE, 0.55 * wr); wx = 0.55 + 0.05 * np.sin(t * 9 + 1.0); lip = smooth(wx, wx + 0.03, a) * smooth(0.18, 0.30, t); lc = mix(CR2, CR, smooth(0.55, 0.70, a)); base = mix(base, lc, lip); base = mix(base, C("#5b1a20"), 0.8 * np.exp(-((a - wx - 0.012) / 0.011) ** 2) * smooth(0.18, 0.28, t))
    nz_ = np.exp(-((a - 0.24) / 0.045) ** 2 - ((t - 0.925) / 0.020) ** 2); base = mix(base, C("#1c0207"), 0.95 * nz_); lp = np.exp(-((a - 0.725) / 0.012) ** 2); base = mix(base, C("#4b141a"), 0.8 * lp)
    return mix(base, C("#6d1826") * (0.6 + 0.6 * fbm(a * 9, t * 20, 4))[..., None], smooth(0.73, 0.745, a))
def paint_jaw(c):
    a, t = c.a, c.t; col = mix(CR, CR2, smooth(0.55, 1.0, a)); col = col * (0.95 + 0.08 * fbm(c.w * 0.4, c.s * 0.4, 8))[..., None]; q = (t * 7 + 0.5 * (1 - a)) % 1.0; col = mix(col, C("#8a5550"), 0.6 * smooth(0.93, 0.99, q) * smooth(0.55, 0.7, a)); red = smooth(0.36, 0.22, t) * smooth(0.72, 0.6, a); col = mix(col, C("#c01f33"), red)
    lip = np.exp(-((a - 0.30) / 0.012) ** 2); col = mix(col, C("#5b1a20"), 0.75 * lip); tg = C("#b8404f") * (0.7 + 0.45 * smooth(0.2, 0.0, a))[..., None]; return mix(relief(c, col, smooth(0.0, 0.2, q) * 0.3, 1.0, cav=0.1), tg, smooth(0.285, 0.265, a))

LEAF = lambda x: max(0.02, (0.80 + 0.6 * x if x < 0.33 else ((1 - x) / 0.67) ** 0.72))
PADDLE = lambda x: max(0.02, math.sin(math.pi * min(1.0, 0.16 + 0.84 * x)) ** 0.8)
TUFT = lambda x: max(0.02, (0.62 + 0.75 * x if x < 0.38 else 0.905 * ((1 - x) / 0.62) ** 0.80))

def leaf(M, bone, p0, d, out, L, w, patch, curl=0.25, h=1.4, nv=4, prof=LEAF, wide=None):
    """barbatana em folha: sai de p0 na direção d, abrindo para 'out' (curva)"""
    d, out = nz(d), nz(out); pts = [p0 - d * 1.5 - out * 1.5, p0 + d * L * 0.48 + out * L * curl, p0 + d * L + out * L * curl * 0.9]; lock(M, bone, pts, w, h, patch, up=wide if wide is not None else np.cross(d, out), nu=4, nv=nv, prof=prof)

def side_bone(pv, fmt, sx):
    """o esqueleto tem alguns pares com l/r espelhados: escolhe o osso pelo lado real do pivô"""
    return next(fmt % q for q in 'lr' if pv[fmt % q][0] * sx > 0)

def serpent_path(info, pv, f, y, head_in=3.0):
    """superfície única cabeça -> pescoço -> corpo -> cauda; dorso igual ao do esqueleto"""
    m = info["mesh"]; nk, sk = info["neck"], info["body"]; tp = np.array(list(m["npts"][::-1]) + list(m["spts"][1:])); tu = np.array(list(m["nups"][::-1]) + list(m["sups"][1:]))
    def upfn(u, p, d):
        r = np.linalg.norm(tp - p, axis=1); i = np.argsort(r)[:3]; w = 1 / (r[i] + 1e-3) ** 2; return (tu[i] * w[:, None]).sum(0)
    ctrl = [pv["rb_head"] + f * head_in] + [pv[b] for b in reversed(nk[1:])] + [pv[b] for b in sk] + [np.asarray(m["spts"][-1], float)]; path = Path(ctrl, up=y, upfn=upfn); s = path.kn; sN = dict(zip(reversed(nk[1:]), s[1:len(nk)])); sS = dict(zip(sk, s[len(nk):]))
    J = []; prev = 0.0
    for b in reversed(nk[1:]): J.append((b, prev, sN[b], "+")); prev = sN[b]
    J.append((nk[0], prev, sS[sk[0]], "+")); J += [(b, sS[b], sS[sk[i + 1]] if i + 1 < len(sk) else path.L, "-") for i, b in enumerate(sk)]; return path, J, sN, sS

def build(g, info, R):
    bones = [(n, g.bones[n]["parent"], g.bones[n]["pivot"]) for n in g.order]; M = Mesh("geometry.etheria_mesh_velgrynd", bones); pv = M.piv; k = math.pi * 1.25; sk, nk = info["body"], info["neck"]
    M.patch("body", 288, 320, p_net(), L=55, C=44, per=True, k=k); M.patch("arm", 128, 192, p_flesh, ao=(22, 8)); M.patch("hand", 64, 64, p_flesh); M.patch("digit", 40, 48, p_flesh)
    M.patch("claw", 24, 48, p_cone(C("#3a343c"), C("#0c0a0e"), spec=0.55)); M.patch("tooth", 12, 24, p_cone(C("#efe2cc"), C("#ffffff"))); M.patch("horn", 32, 128, p_cone(C("#8fb39c"), C("#fbfff2"), ring=9, spec=0.25)); M.patch("whisk", 12, 64, p_cone(C("#8fc4d8"), C("#f2ffff"), spec=0.2))
    M.patch("mane", 64, 160, p_lock(C("#5a0716"), C("#cf2338"), C("#ff6f69"), C("#2d0209"))); M.patch("maned", 48, 96, p_lock(C("#170106"), C("#7a0c1e"), C("#c22236"), C("#0d0003")))
    M.patch("leaf", 64, 128, p_lock(C("#23413a"), C("#cfe9d6"), C("#ffffff"), C("#12261f"), 2)); M.patch("fin", 64, 128, p_lock(C("#7a0f20"), C("#e9b9a8"), C("#fff6ec"), C("#4a0712"), 4)); M.patch("beard", 48, 96, p_lock(C("#b98a80"), C("#f3ddcf"), C("#ffffff"), C("#6b3a3c"), 2)); M.patch("eye", 48, 48, p_eye(C("#ffb400"), C("#fff59a"), C("#2a0205"), slit=0.10))
    f = nz(info["head_fwd"]); hf = R.HF(pv["rb_head"] + f * 1.0, f, V(0, 1, 0)); y, f = hf.y, hf.f
    path, J, sN, sS = serpent_path(info, pv, f, y); s0 = sS[sk[0]]; Ls = path.L - s0; at = lambda u: s0 + Ls * u
    tab = [(0, 8.6, 8.4, 8.2), (s0 * 0.35, 8.8, 9.0, 8.8), (s0 * 0.8, 10.4, 10.2, 10.6), (at(0.03), 13.6, 11.6, 12.6), (at(0.07), 14.6, 12.0, 13.4), (at(0.13), 13.4, 12.2, 13.0), (at(0.34), 13.0, 12.6, 12.4), (at(0.52), 11.8, 11.4, 11.0), (at(0.66), 9.8, 9.6, 9.0), (at(0.78), 7.4, 7.2, 6.8), (at(0.88), 5.0, 4.8, 4.6), (at(0.95), 3.1, 3.0, 2.8), (path.L, 1.4, 1.4, 1.3)]
    bumps = [(148, at(0.028), 26, 9, 2.6), (180, at(0.03), 8, 12, -1.6), (72, at(0.045), 28, 9, 2.6)]
    TL = trunk(M, path, J, list(zip(*tab)), k, 0.62, "body", nu=16, bumps=bumps, s2=sS[sk[20]], nu2=12); boneat = lambda q: next((b for b, a, z, _ in J if a <= q <= z), sk[-1])
    head(M, hf, pv)
    # ---- mechas da nuca descendo pelo pescoço (continuação da juba)
    for i, q in enumerate(np.linspace(2, s0 + 10, 6)):
        for sg in (1, -1):
            for an, ln, kk in ((10, 25, "mane"), (42, 21, "maned" if i % 2 else "mane")): p, n = on_surface(TL, q, an * sg, -1.2); c, d, u, sx = [v[0] for v in path.at(q)]; leaf(M, boneat(q), p, d + n * 0.42, n, ln * (1 - 0.08 * i), 8.0 - 0.5 * i, kk, 0.10, 2.0, 3, TUFT)
    # ---- barbatanas/folhas branco-esverdeadas no dorso e flancos
    for i, b in enumerate(sk[1:29], 1):
        uu = i / len(sk); q = (sS[b] + (sS[sk[i + 1]] if i + 1 < len(sk) else path.L)) / 2; c, d, u, sx = [v[0] for v in path.at(q)]; r = float(TL.R_(q))
        if i % 2 == 1: p, n = on_surface(TL, q, 0, -1.0); big = i % 4 == 1; leaf(M, b, p - n * 1.5, d * 1.0 + n * 0.62, n, (34 if big else 20) * (1 - 0.35 * uu), (12.5 if big else 8.0) * (1 - 0.3 * uu), "leaf", 0.10, 2.2, 5 if big else 3, wide=sx)
        if i % 4 == 2 and i > 4:
            for sg in (1, -1): p, n = on_surface(TL, q, 62 * sg, -1.0); leaf(M, b, p - n * 1.2, d + n * 0.36, n, 25 * (1 - 0.3 * uu), 9.5 * (1 - 0.25 * uu), "leaf", 0.08, 1.8, 3)
    # ---- cauda: pares de barbatanas em foice + folha dupla na ponta (como a captura 3D)
    for i, ln in ((22, 24), (25, 30), (28, 27)):
        b = sk[i]; q = sS[b] + 2
        for sg in (1, -1): p, n = on_surface(TL, q, 90 * sg, -0.8); c, d, u, sx = [v[0] for v in path.at(q)]; leaf(M, b, p, d * 1.0 + n * 0.75 + u * 0.1, n - d * 0.2, ln, 12.5, "fin", 0.26, 1.5, 5, wide=u)
    c, d, u, sx = [v[0] for v in path.at(path.L - 3)]; tb = "rb_tailfin"
    for up_, sd_, ln, w in ((0.34, 0, 54, 21), (-0.42, 0, 38, 15), (0.04, 0.55, 30, 12), (0.04, -0.55, 30, 12)): leaf(M, tb, c - d * 4, d + u * up_ + sx * sd_, u * (1 if up_ > 0 else -1) + sx * sd_, ln, w, "fin", 0.14, 1.8, 6, PADDLE, wide=sx if not sd_ else u)
    # ---- braços creme musculosos
    for sx, sd in ((1, "l"), (-1, "r")):
        a = [pv[f"rb_a{sd}{i}"] for i in (0, 1)] + [pv[f"rb_a{sd}f"]]; o = V(sx, 0.25, 0.2)
        mlimb(M, a[0] + V(-sx * 10, 5, 1), a, nz(a[2] - a[1]) * 2.5, [f"rb_a{sd}0", f"rb_a{sd}1"], [(0, 9, 8.5, 8), (0.6, 10.4, 9.6, 9), (1, 10.4, 9.8, 9), (1.4, 8.4, 8.2, 7.6), (1.8, 6.6, 6.4, 6.4), (2, 6.4, 6.2, 6.6), (2.3, 7.4, 7.2, 7.2), (2.75, 5.6, 5.4, 5.4), (3, 5.2, 4.8, 4.8), (4, 5.6, 5.0, 5.0)], "arm", o,
              [(0, 0.95, 46, 7, 1.6), (90, 1.45, 34, 6, 1.6, 1), (-90, 1.5, 34, 6, 1.6, 1), (60, 2.3, 34, 6, 1.4, 1)])
        e = a[1] + V(sx * 1, 1, 4); leaf(M, f"rb_a{sd}1", e, V(sx * 0.35, 0.55, 1), V(sx, 0.4, 0), 17, 6, "leaf", 0.12, 1.6, 3); sh = a[0] + V(sx * 5, 6, 4); leaf(M, f"rb_a{sd}0", sh, V(sx * 0.55, 0.7, 0.9), V(sx, 0.4, 0), 20, 7.5, "leaf", 0.12, 1.6, 3)
        toes = [(b, pv[b], nz(rot((0, 1, 0), (i - 1.5) * -17) @ V(-sx * 0.12, -0.42, -1))) for i, b in enumerate([f"rb_a{sd}f{i}" for i in range(6)]) if b in pv]
        foot(M, f"rb_a{sd}f", toes[:4], a[2], V(-sx * 0.05, -0.25, -1), V(0, 1, 0.1), 8.4, 5.8, 17, "hand", "digit", "claw", 2.7, 14.0, claw_bend=1.5)
        for b, p0, dr in toes[4:]: cone(M, b, [p0, p0 + dr * 5, p0 + dr * 12], 2.2, 0.12, "claw", nu=5, nv=3)
    M.bake_ao(0.8, 18); return M

def head(M, hf, pv):
    y, f = hf.y, hf.f; M.patch("head", 192, 224, paint_head, ao=(20, 9)); M.patch("jaw", 128, 176, paint_jaw, ao=(16, 7)); M.patch("brow", 32, 48, p_lock(C("#5a0716"), C("#b8182d"), C("#e8434e"), C("#2d0209"), 2))
    P = Path([hf.p(0, 1.6, -9), hf.p(0, 2.8, 0), hf.p(0, 3.2, 10), hf.p(0, 2.0, 21), hf.p(0, 1.6, 33), hf.p(0, 2.0, 43), hf.p(0, 0.8, 50.5)], up=y); S = np.linspace(0, P.L, 25); z = np.interp(S, P.s, (P.D - hf.O) @ f); zz = [-9, -2, 6, 13, 20, 28, 36, 43, 48, 50.5]
    WD = [8.4, 10.4, 11.4, 10.0, 7.6, 6.6, 6.8, 7.6, 6.4, 3.8]; pr = lambda i: (lambda s: pchip(np.interp(s, S, z), zz, [WD, [8.0, 9.2, 9.0, 7.6, 5.4, 4.6, 5.0, 5.8, 4.8, 2.4], [7.4, 6.8, 5.0, 4.0, 3.4, 3.2, 3.2, 3.2, 2.8, 1.8]][i])); s = lambda q: float(np.interp(q, z, S))
    L = Loft(P, S, pr(0), pr(1), pr(2), 2.2, 16, nb=3.4, bumps=[(42, s(13), 14, 8, 3.0), (72, s(14), 13, 4.4, -2.6), (100, s(5), 22, 7, 2.8), (40, s(44.5), 17, 3.6, 2.2), (0, s(46), 10, 4, -0.8), (0, s(26), 14, 8, 1.0), (104, s(36), 16, 9, 0.9)]); emit_loft(M, L, [("rb_head", 0, len(S) - 1, "")], "head", tip1=0.6)
    P2 = Path([hf.p(0, -4.2, -4), hf.p(0, -4.6, 8), hf.p(0, -4.8, 22), hf.p(0, -4.2, 35), hf.p(0, -4.0, 46)], up=y); S2 = np.linspace(0, P2.L, 14); q2 = lambda i: (lambda s_: pchip(s_ / P2.L, [0, .25, .55, .82, 1], [[8.0, 9.6, 6.2, 5.6, 4.2], [2.2, 1.6, 1.1, 1.0, 0.8], [5.0, 4.8, 3.6, 3.8, 2.8]][i]))
    L2 = Loft(P2, S2, q2(0), q2(1), q2(2), 3.6, 12, nb=2.1, bumps=[(180, P2.L * 0.93, 30, 4, 1.6)]); emit_loft(M, L2, [("rb_jaw", 0, len(S2) - 1, "")], "jaw", tip1=0.6, tip0=0.4)
    for sg in (1, -1):
        sd = "l" if hf.p(sg, 0, 0)[0] > 0 else "r"; sx = 1 if sd == "l" else -1; X = hf.x * (1 if hf.x[0] * sx > 0 else -1); pt = lambda a_, b_, c_: hf.O + X * a_ + y * b_ + f * c_
        p, n = on_surface(L, s(14.2), 70 * sg, -0.2); p = p if (p - hf.O) @ X > 0 else on_surface(L, s(14.2), -70 * sg, -0.2)[0]; n = nz(X + y * 0.35 + f * 0.25); dome(M, f"rb_eye_{sd}", p - n * 0.3, n, nz(y + f * 0.42), 5.0, 2.7, 1.9, "eye")
        lock(M, side_bone(pv, "rb_brow_%s", sx), [pt(6.6, 9.8, 2), pt(9.6, 10.6, 9.5), pt(8.6, 7.9, 17.5), pt(5.2, 5.6, 23.5)], 5.0, 3.4, "brow", up=nz(X * 0.7 + y * 0.8), nu=6, nv=6, prof=lambda x: 0.35 + 0.65 * math.sin(math.pi * min(1, x * 0.9 + 0.1)) ** 0.7)
        # chifres: grande alto, médio e pequeno
        cone(M, "rb_head", [pt(4.6, 6.0, 1), pt(6.0, 14, -4), pt(8.6, 27, -15), pt(9.6, 40, -30), pt(9.0, 52, -38)], 3.8, 0.15, "horn", up=y, nu=8, nv=8, root=0.6)
        cone(M, "rb_head", [pt(6.8, 5.0, -3), pt(10, 11, -10), pt(15, 17, -22), pt(17.5, 25, -31)], 2.5, 0.12, "horn", up=y, nu=6, nv=5, root=0.6); cone(M, "rb_head", [pt(3.6, 6.6, 9), pt(4.6, 12, 7), pt(6.0, 18, 1)], 1.7, 0.1, "horn", up=y, nu=6, nv=4, root=0.6)
        # juba: três camadas de mechas largas e pontudas varridas para trás
        mb = side_bone(pv, "rb_mane_%s", sx)
        rows = [(1.8, 8.8, 5, 38, 20, 5, 11, 0), (4.6, 8.6, 6, 42, 13, 11, 12, 0), (7.4, 7.0, 6, 44, 6, 16, 12, 0), (9.2, 4.4, 5, 42, -1, 19, 12, 0), (10.0, 1.4, 5, 38, -8, 19, 11, 0), (9.6, -1.6, 6, 32, -14, 17, 10, 0),
                (3.0, 7.0, -2, 40, 26, 4, 11, 1), (6.2, 6.0, -3, 46, 11, 15, 12, 1), (8.4, 3.0, -3, 46, 1, 21, 12, 1), (8.8, 0.0, -3, 40, -9, 21, 11, 1), (8.0, -3.0, -2, 32, -16, 15, 10, 1), (1.0, 8.0, -5, 44, 15, 2, 11, 1)]
        for j, (bx, by, bz, Lb, up_, out, w, ly) in enumerate(rows): q = pt(bx * 0.86, by * 0.9, bz); tip = q - f * Lb + y * up_ + X * out; md = (q + tip) / 2 + (X * out * 0.22 + y * (3.2 if by > 3 else -2.4)) + f * 2; lock(M, mb, [q, md, tip], w, 3.6, "maned" if ly else "mane", up=nz(X * (0.35 + 0.08 * bx) + y * (0.10 * by)), nu=6, nv=4, prof=TUFT)
        # tufos claros da bochecha/queixo e bigodes
        for bx, by, bz, Lb, dn, ot, w in ((8.0, -4.5, 7, 21, -9, 8, 7), (6.4, -7.4, 12, 19, -13, 5, 6), (3.6, -8.0, 26, 15, -11, 3, 5), (2.0, -7.4, 41, 13, -11, 1, 4.4)): q = pt(bx, by + 1.5, bz); lock(M, "rb_jaw", [q, q - f * Lb * 0.45 + y * dn * 0.62 + X * ot * 0.7, q - f * Lb + y * dn + X * ot], w, 2.2, "beard", up=X, nu=5, nv=3, prof=TUFT)
        n0, n1 = side_bone(pv, "rb_wh%s0", sx), side_bone(pv, "rb_wh%s1", sx); b0, b1 = pv[n0], pv[n1]; w0 = pt(5.6, 2.0, 41); d1 = b1 - b0; cone(M, n0, [w0, b0 + d1 * 0.4 + y * 4 + X * 2, b1 + nz(d1) * 1.5], 1.15, 0.85, "whisk", up=y, nu=5, nv=5); cone(M, n1, [b1 - nz(d1) * 0.5, b1 - f * 14 + X * 6 - y * 2, b1 - f * 30 + X * 4 + y * 3, b1 - f * 46 + X * 9 + y * 12], 0.85, 0.08, "whisk", up=y, nu=4, nv=7)
        # dentes
        for i in range(8):
            zt = 16 + 3.9 * i; w = float(pchip(zt, zz, WD)); h = {6: 6.0, 4: 3.4, 1: 3.2}.get(i, 2.4); q = pt(w * 0.80, -1.0, zt); cone(M, "rb_head", [q, q - y * h * 0.6 + f * 0.3, q - y * h - f * 0.3], 0.95 if h > 5 else 0.75, 0.05, "tooth", up=f, nu=4, nv=2)
            if i < 7: h = {6: 4.8, 3: 3.0}.get(i, 2.0); q = pt(w * 0.68, -4.4, zt + 2.0); cone(M, "rb_jaw", [q, q + y * h], 0.85 if h > 4 else 0.62, 0.05, "tooth", up=f, nu=4, nv=2)
