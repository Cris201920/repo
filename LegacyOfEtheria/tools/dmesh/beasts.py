"""As 9 formas do povo fera em malha (3 espécies x Forma Fera / Rei Besta / Besta Real). Mesmos nomes de ossos das feras de cubos
(tools/beast_species.py), mais juntas novas: arm2 (cotovelo), hand, leg2 (joelho), leg3 (jarrete), foot, wing_*, cloth_*, neck.
  python3 tools/dmesh/beasts.py [especie_forma ...]   -> grava models/entity/etheria_mesh_beast_*.geo.json e texturas"""
import math, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
from kit import *
from parts import on_surface, p_cone, p_eye, p_flat
from beast import *
RP = os.path.join(os.path.dirname(os.path.dirname(HERE)), "LegacyOfEtheria_RP")

# ------------------------------------------------------------------ paletas (referência: wiki/modelo do mod)
GOLD = dict(dors=C("#c4954a"), flank=C("#dcb76c"), belly=C("#f1e2bd"), mark=C("#6f4a1c"))
WTIG = dict(dors=C("#dfe3ea"), flank=C("#eef0f4"), belly=C("#ffffff"), mark=C("#20222b"))
GREY = dict(dors=C("#85888c"), flank=C("#b0b2b4"), belly=C("#dedfde"), mark=C("#4c4e55"))
SP = {
 "tigre": dict(pal=WTIG, head=CAT, eye=(C("#59b7ff"), C("#dff4ff")), nose=C("#d98a93"), claw=(C("#6b6f78"), C("#1d1f26")), ear=dict(z=-0.6, an=46, d=(0.80, 1.0, -0.08), w=4.4, h=5.4, round=True), lock=(C("#aeb4c0"), C("#eef1f6"), C("#ffffff"))),
 "lobo": dict(pal=GREY, head=DOG, eye=(C("#8f99a6"), C("#e8eef4")), nose=C("#1b1c22"), claw=(C("#4b4d55"), C("#15161b")), ear=dict(z=-1.8, an=38, d=(0.46, 1.0, -0.14), w=4.7, h=11.0, round=False), lock=(C("#6a6d72"), C("#a6a8ab"), C("#e6e7e6"))),
 "leao": dict(pal=GOLD, head=CAT, eye=(C("#f2a51f"), C("#fff0b0")), nose=C("#6d3b34"), claw=(C("#5e5140"), C("#1d1915")), ear=dict(z=-1.0, an=44, d=(0.80, 1.0, -0.12), w=4.6, h=6.0, round=True), lock=(C("#9c6a22"), C("#e6bb55"), C("#fff0b0"))),
}
FANG = {"cat": dict(up=[(15.2, 5.0, 1.25), (13.0, 1.5, 0.65), (11.2, 1.8, 0.75)], lo=[(14.4, 3.2, 0.95), (12.2, 1.3, 0.55), (9.8, 1.4, 0.6)], **{"in": 0.74}),
        "dog": dict(up=[(19.2, 4.2, 1.1), (16.6, 1.5, 0.55), (14.2, 1.7, 0.65), (11.8, 1.8, 0.7)], lo=[(18.3, 3.0, 0.85), (15.6, 1.2, 0.5), (13.0, 1.3, 0.55)], **{"in": 0.78})}

def tiger(freq, w0=0.46, face=False, lim=0.80):
    """listras do tigre: faixas atravessadas que se afinam e se partem para a barriga"""
    def m(c, f1, f2):
        wob = 1.7 * (fbm(c.w * 0.055, c.s * 0.05, 21, 2) - 0.5) + 0.16 * (f1 - 0.5); q = c.s * freq + wob + 0.30 * np.sin(c.a * 5.0); k = np.floor(q); f = np.abs(q - k - 0.5) * 2; th = w0 * (0.55 + 0.7 * h2(k, 3 * np.ones_like(k), 5)) * smooth(lim, lim - 0.42, c.a + 0.25 * (h2(k, np.zeros_like(k), 8) - 0.5))
        return smooth(1 - th, 1 - th + 0.12, f + 0.10 * (f2 - 0.5))
    return m
def face_tiger(c, f1, f2):
    """marcas do tigre branco (Suphia): risco central com barras atravessadas na testa, traços sobre os olhos e curvas nas bochechas"""
    a, t = c.a, c.t; r = lambda k, w: np.exp(-(k / w) ** 2); m = np.zeros_like(a)
    m = np.maximum(m, r(a, 0.034 * np.clip((0.70 - t) / 0.14, 0.25, 1)) * smooth(0.70, 0.66, t) * smooth(0.24, 0.28, t))
    for t0, a1, w, b in ((0.29, 0.36, 0.020, 0.05), (0.375, 0.34, 0.019, 0.07), (0.455, 0.29, 0.017, 0.09), (0.53, 0.22, 0.015, 0.12), (0.595, 0.15, 0.013, 0.14)): m = np.maximum(m, r(t - t0 - b * a, w * np.clip((a1 - a) / a1 * 1.8, 0.2, 1)) * smooth(a1, a1 - 0.03, a))
    for t0, w, a0, a1, sl in ((0.08, 0.020, 0.10, 0.66, 0.02), (0.18, 0.018, 0.30, 0.66, -0.06), (0.36, 0.019, 0.42, 0.68, -0.14), (0.44, 0.019, 0.40, 0.74, -0.16), (0.52, 0.018, 0.40, 0.72, -0.18), (0.595, 0.016, 0.42, 0.68, -0.16), (0.655, 0.013, 0.44, 0.62, -0.12), (0.555, 0.012, 0.19, 0.33, 0.30)): m = np.maximum(m, r(t - t0 - sl * (a - 0.55) + 0.012 * np.sin(a * 24 + t0 * 40), w * np.clip(np.sin(np.clip((a - a0) / (a1 - a0), 0, 1) * math.pi) ** 0.5, 0.05, 1)) * (a > a0) * (a < a1))
    return smooth(0.32, 0.58, m + 0.16 * (f2 - 0.5))

def face_extra(M, pal, stop, eye_a, nose, dark=0.7, muz=None, bridge=None):
    """rosto do animal: contorno dos olhos, focinho claro, linha da boca e interior da boca"""
    def fx(c, col, h):
        a, t, eye_t = c.a, c.t, M.eye_t; ex, et = (a - eye_a) / 0.066, (t - eye_t) / 0.062; e = np.exp(-(ex ** 2 + et ** 2) ** 2.0); col = mix(col, pal["mark"] * 0.42, dark * e)
        col = mix(col, pal["mark"] * 0.42, 0.75 * dark * np.exp(-((a - eye_a - 0.03 - (t - eye_t) * 0.55) / 0.016) ** 2) * smooth(eye_t, eye_t + 0.04, t) * smooth(eye_t + 0.15, eye_t + 0.09, t))
        if bridge is not None: col = mix(col, bridge, 0.75 * smooth(0.17, 0.08, a) * smooth(eye_t - 0.06, eye_t + 0.10, t))
        mz = smooth(stop, stop + 0.10, t) * smooth(0.22, 0.34, a); col = mix(col, muz if muz is not None else pal["belly"], 0.85 * mz)
        dots = smooth(0.35, 0.2, np.hypot((t * 46) % 1 - 0.5, (a * 26) % 1 - 0.5)) * smooth(0.80, 0.86, t) * smooth(0.96, 0.92, t) * smooth(0.36, 0.42, a) * smooth(0.60, 0.54, a); col = mix(col, pal["mark"] * 0.6, 0.6 * dots)
        lip = np.exp(-((a - 0.705) / 0.018) ** 2) * smooth(stop - 0.05, stop + 0.02, t); col = mix(col, V(0.07, 0.05, 0.06), 0.9 * lip); col = mix(col, V(0.07, 0.05, 0.06), 0.8 * np.exp(-((a) / 0.03) ** 2) * smooth(0.965, 0.985, t))
        i = smooth(0.725, 0.75, a) * smooth(stop - 0.10, stop - 0.04, t) * smooth(0.985, 0.95, t); col = mix(col, V(0.20, 0.12, 0.13), smooth(0.80, 0.9, a) * smooth(0.95, 0.985, t)); col = mix(col, V(0.55, 0.20, 0.24) * (0.8 + 0.35 * fbm(a * 20, t * 30, 4))[..., None], i); return col, h * (1 - 0.8 * i)
    return fx
def jaw_extra(pal, light):
    def fx(c, col, h):
        a, t = c.a, c.t; col = mix(col, light, 0.6 * smooth(0.45, 0.8, a)); lip = np.exp(-((a - 0.33) / 0.03) ** 2); col = mix(col, V(0.07, 0.05, 0.06), 0.85 * lip * smooth(0.25, 0.4, t)); i = smooth(0.30, 0.26, a); tg = V(0.78, 0.36, 0.40) * (0.75 + 0.35 * smooth(0.16, 0.0, a) - 0.25 * smooth(0.02, 0.0, a))[..., None]
        return mix(col, tg, i), h * (1 - 0.9 * i)
    return fx

def pants(lim, sgn, jag=0.035):
    """calça preta pintada na malha (não atravessa a perna): vale onde sgn*(t - lim) < 0, com barra rasgada"""
    def fx(c, col, h):
        z = lim + (jag * np.abs(((c.a * 5.0 + 0.7 * np.sin(c.a * 9)) % 1) * 2 - 1) + 0.5 * jag * np.sin(c.a * 47)) * (1 if jag else 0); k = smooth(0.008, -0.008, sgn * (c.t - z)); f = 0.5 + 0.5 * np.sin(c.w * 0.50 + 5.0 * fbm(c.w * 0.07, c.s * 0.05, 3, 2) + c.s * 0.10)
        d = mix(C("#17181e"), C("#3d3e49"), f * 0.8 + 0.2 * fbm(c.w * 0.7, c.s * 0.3, 8, 2)); d = mix(d, C("#0c0c10"), 0.7 * np.exp(-((c.t - z + sgn * 0.012) / 0.009) ** 2)); return mix(col, d, k), h * (1 - k) + 0.10 * f * k
    return fx

def std_patches(M, sp, form, S_, limb_s=1.0):
    pal, cat = S_["pal"], S_["head"] is CAT; T = sp == "tigre"; mk = lambda f, **k: tiger(f, **k) if T else None; rough = {"lobo": 0.62, "tigre": 0.20}.get(sp, 0.42); sd = 0.045 if T else 0.10; pt = sp != "leao" and form != "real"; P1, P2 = (pants(0.215, 1, 0), pants(0.445, 1)) if pt else (None, None)
    M.patch("torso", 128, 208, p_fur(pal, 7.0, 4.6, 0.70, 0.07, mk(0.115), rel=rough, strand=sd, extra=P1), ao=(26, 9)); M.patch("arm", 80, 176, p_fur(pal, 6.0, 4.0, 0.80, 0.10, mk(0.13, lim=1.05), rel=rough, strand=sd), ao=(22, 7)); M.patch("leg", 96, 176, p_fur(pal, 6.0, 4.2, 0.82, 0.10, mk(0.125, lim=1.05), rel=rough, strand=sd, extra=P2), ao=(22, 7))
    M.patch("tail", 56, 160, p_fur(pal, 6.0, 3.6, 0.9, 0.2, mk(0.11, w0=0.52, lim=2.0), rel=rough, strand=sd)); zz = S_["head"]["z"]; L = zz[-1] - zz[0]; tz = lambda z: (z - zz[0]) / L
    M.patch("head", 160, 176, p_fur(pal, 3.4, 2.4, 0.60 if cat else 0.52, 0.08, face_tiger if T else None, rel=0.18 if T else 0.40, strand=sd, extra=face_extra(M, pal, tz(S_["head"]["stop"]), S_["head"]["eye"][1] / 180, S_["nose"], dark=0.38 if T else 0.7, muz=C("#ffffff") if T else C("#f6e6c4") if sp == "leao" else C("#cfd0cf"), bridge=C("#7b7e83") if sp == "lobo" else None), dirn=-1.0), ao=(19, 10))
    M.patch("jaw", 72, 80, p_fur(pal, 3.0, 2.2, 0.5, 0.1, rel=0.3, dirn=-1.0, extra=jaw_extra(pal, pal["belly"]))); M.patch("hand", 48, 56, p_fur(dict(pal, dors=pal["flank"], belly=pal["mark"] * 0.9 if not T else C("#c98a93")), 3.6, 2.6, 0.80, 0.06, rel=0.35)); M.patch("toe", 32, 40, p_fur(dict(pal, dors=pal["flank"], belly=pal["mark"] * 0.9 if not T else C("#c98a93")), 3.2, 2.2, 0.80, 0.06, rel=0.3))
    M.patch("claw", 16, 40, p_cone(*S_["claw"], spec=0.35)); M.patch("tooth", 10, 24, p_cone(C("#e6d9bb"), C("#fffdf2"))); M.patch("eye", 40, 40, p_eye(S_["eye"][0], S_["eye"][1], C("#20242c") if sp != "leao" else C("#3a2410"), slit=0.15 if cat else 0.26, glow=0.25)); M.patch("nose", 24, 24, p_flat(S_["nose"], 0.18))
    r, m, t = S_["lock"]; M.patch("lock", 40, 96, p_lock(r, m, t)); M.patch("lockd", 32, 80, p_lock(r * 0.75, (r + m) / 2, m, 7)); M.patch("lockw", 32, 80, p_lock(pal["belly"] * 0.72, pal["belly"] * 0.92, np.clip(pal["belly"] * 1.05, 0, 1), 9)); M.patch("brow", 24, 40, p_lock(pal["mark"] if T else r, pal["flank"], pal["belly"], 4))
    M.patch("earout", 40, 48, p_fur(dict(pal, dors=pal["mark"] if T else pal["dors"], flank=pal["mark"] if T else pal["flank"], belly=pal["dors"]), 3.0, 2.2, 0.85, 0.08, rel=0.3)); M.patch("earin", 40, 48, lambda c: mix(mix(C("#caa0a0") if T else C("#b98a72") if sp == "leao" else C("#6d5f63"), pal["belly"], smooth(0.45, 0.95, c.a)), pal["belly"], 0.5 * smooth(0.35, 0.0, c.t)) * (0.72 + 0.4 * fbm(c.a * 14, c.t * 3, 5))[..., None])

# ------------------------------------------------------------------ esqueleto e corpo humanoide de fera (digitígrado)
def biped(sp, form):
    S_ = SP[sp]; cat = S_["head"] is CAT; b = {"fera": 0, "rei": 1, "real": 2}[form]; hum = sp == "leao" and form == "real"; mus = (1.08, 1.28, 1.12)[b]; lean = {"lobo": (15, 17, 0), "tigre": (12, 13, 0), "leao": (10, 8, 0)}[sp][b]
    o = V(0, 62, 2); tw = lambda p, k=1.0: rx(p, o, lean * k)                                        # tronco inclinado para a frente
    sh = 15.5 * mus; shy = 100; SHO = {s: tw(V(s * sh, shy, 2)) for s in (1, -1)}; ELB = {s: SHO[s] + V(s * 7.5, -22, 7) for s in (1, -1)}; WRI = {s: ELB[s] + V(s * 0.5, -20, -13) for s in (1, -1)}
    HIP = {s: V(s * 8.0 * (0.9 + 0.1 * mus), 59, 1) for s in (1, -1)}; KNE = {s: V(s * 11.5, 39, -9) for s in (1, -1)}; HOC = {s: V(s * 11.0, 17.5, 9) for s in (1, -1)}; ANK = {s: V(s * 11.5, 6.0, -0.5) for s in (1, -1)}
    if hum: KNE = {s: V(s * 9.6, 34, -2.5) for s in (1, -1)}; HOC = {s: V(s * 10.4, 13, 2.5) for s in (1, -1)}; ANK = {s: V(s * 10.6, 6.5, 0.5) for s in (1, -1)}; ELB = {s: SHO[s] + V(s * 6.0, -21, 4) for s in (1, -1)}; WRI = {s: ELB[s] + V(s * 1.0, -20, -9) for s in (1, -1)}
    neck = tw(V(0, 108, -1)); hc = neck + V(0, 9.5, -9.5 if cat else -10.5); hk = (1.0, 1.04, 1.06)[b] * (1.06 if sp == "leao" else 1.0); H = HF(neck + V(0, 11.5, -2.0), 0, 1.12) if hum else HF(hc, 4, hk)
    if hum: hc = neck + V(0, 6, -1)
    tp = S_.get("tail_pts") or {"lobo": [V(0, 60, 9), V(0, 53, 17), V(0, 43, 22), V(0, 33, 25), V(0, 24, 29), V(0, 17, 35), V(0, 13, 42)], "tigre": [V(0, 60, 9), V(0, 53, 19), V(0, 43, 27), V(0, 33, 36), V(0, 27, 47), V(0, 28, 58), V(0, 36, 65)], "leao": [V(0, 60, 9), V(0, 52, 18), V(0, 41, 25), V(0, 30, 33), V(0, 23, 43), V(0, 23, 54), V(0, 30, 61)]}[sp]
    zz = S_["head"]; jv = H.p(0, zz["jaw"][0][1] + 0.6, zz["jaw"][0][0] + 1.0); ev = {s: H.p(s * 6.5, 7, zz["eye"][0] - 9) for s in (1, -1)}
    B = [("root", None, V(0, 0, 0)), ("waist", "root", V(0, 58, 2)), ("body", "waist", o), ("fur", "body", tw(V(0, 92, 2))), ("evo", "fur", tw(V(0, 96, 2))), ("spines", "body", tw(V(0, 95, 6))), ("mane", "body", neck), ("head", "body", neck), ("snout", "head", H.p(0, -2, zz["stop"])), ("jaw", "snout", jv),
         ("ear_l", "head", ev[1]), ("ear_r", "head", ev[-1]), ("fur_h", "head", H.p(0, 0, -2)), ("horns", "head", H.p(0, 8, 0)), ("evo_h", "fur_h", H.p(0, 8, 2))]
    for s, L, l in ((1, "left", "l"), (-1, "right", "r")):
        B += [(f"{L}Arm", "body", SHO[s]), (f"arm2_{l}", f"{L}Arm", ELB[s]), (f"hand_{l}", f"arm2_{l}", WRI[s]), (f"claws_{l}", f"hand_{l}", WRI[s] + V(0, -14, -3)), (f"{L}Item", f"hand_{l}", WRI[s] + V(0, -10, -3)), (f"lg_{l}", "root", HIP[s]), (f"leg2_{l}", f"lg_{l}", KNE[s]), (f"leg3_{l}", f"leg2_{l}", HOC[s]), (f"foot_{l}", f"leg3_{l}", ANK[s]), (f"toes_{l}", f"foot_{l}", V(s * 11.5, 2, -14))]
    B += [(f"tail{i}", "waist" if i == 0 else f"tail{i - 1}", tp[i]) for i in range(6)]
    B += [("leftLeg", "root", HIP[1]), ("rightLeg", "root", HIP[-1])]
    if hum:
        WJ = {s: [V(s * 5.5, 98, 9.5), V(s * 21, 121, 17), V(s * 47, 131, 14), V(s * 66, 134, 10)] for s in (1, -1)}; B += [("hair1", "fur_h", H.p(0, 2, -8))]
        for s, l in ((1, "l"), (-1, "r")): B += [(f"wing_{l}0", "body", WJ[s][0]), (f"wing_{l}1", f"wing_{l}0", WJ[s][1]), (f"wing_{l}2", f"wing_{l}1", WJ[s][2])]
    B += [("cloth_b", "waist", V(0, 60, 8)), ("cloth_l", "waist", V(8, 60, -4)), ("cloth_r", "waist", V(-8, 60, -4))]
    M = Mesh(f"geometry.etheria_mesh_beast_{sp}_{form}", B, 512); M.k = {"fera": 30.6, "rei": 33.8, "real": 36.8}[form] / float(H.p(0, 9.4, 0)[1]); (human_patches if hum else std_patches)(M, sp, form, S_)
    # ---- tronco
    P = Path([V(0, 52.5 if hum else 47, 1.5), V(0, 56, 2.5), V(0, 66, 2), tw(V(0, 78, 0.5), 0.8), tw(V(0, 91, 1.5)), tw(V(0, 101, 3)), neck + V(0, 1, 0.5), hc + V(0, -1, 3)], up=Z); k = P.kn; m = mus
    tb = list(zip(*[(0, 10.5, 5.0, 3.2) if hum else (0, 7, 6, 6), (k[1], 14.6 * (0.8 + 0.2 * m), 9.6, 8.6), (k[2], 13.0 * (0.75 + 0.25 * m), 8.2, 8.2), (k[3], 12.2 * (0.6 + 0.4 * m), 8.0, 8.0), (k[4], 17.0 * m, 10.0 * m, 10.5 * m), (k[5], 15.5 * m, 9.5 * m, 9.0 * m), (k[6], 9.6 * (0.7 + 0.3 * m), 9.4, 7.8), (P.L, 7.5, 7.5, 6.5)])); f = lambda i: (lambda s: pchip(s, tb[0], tb[i]))
    S = rings(P.L, 4.0, [k[2]]); T = Loft(P, S, f(1), f(2), f(3), 2.25, 20, [(152, k[4] + 2, 22, 6.5, 2.4 * m), (180, k[4] + 1, 9, 9, -1.7 * m, 1), (100, k[4] - 6, 20, 9, 1.6 * m), (30, k[4] + 1, 20, 8, 1.7 * m), (0, k[4] - 2, 9, 14, -1.2 * m, 1), (30, k[1] + 1, 24, 6, 2.4), (165, k[3], 12, 9, 0.8), (180, k[3], 6, 12, -0.7, 1), (22, k[5] + 4, 20, 6, 2.2 * m)]); i = int(np.argmin(np.abs(S - k[2])))
    emit_loft(M, T, [("waist", 0, i, "+"), ("body", i, len(S) - 1, "")], "torso", tip0=0.6, tip1=0.6); T.k = k
    # ---- braços e pernas
    for s, L, l in ((1, "left", "l"), (-1, "right", "r")):
        A, E, W = SHO[s], ELB[s], WRI[s]; out = V(s, 0.15, 0.25); r = m
        limb3(M, [A + V(-s * 9, 3, 0), A, E, W, W + nz(W - E) * 4], [f"{L}Arm", f"arm2_{l}"], [(0, 5, 5, 5), (0.55, 7.6 * r, 6.6 * r, 6.4 * r), (1, 8.2 * r, 7.4 * r, 7.0 * r), (1.45, 7.0 * r, 5.8 * r, 5.6 * r), (1.85, 5.2 * r, 4.7 * r, 4.7 * r), (2.0, 5.2 * r, 4.8 * r, 4.7 * r), (2.35, 6.3 * r, 5.2 * r, 5.0 * r), (2.8, 4.4, 3.9, 3.8), (3, 4.3, 3.7, 3.6), (4, 4.6, 3.8, 3.6)], "arm", out,
              [(-60 * s, 1.5, 34, 6, 1.5 * r, 1), (110 * s, 1.45, 32, 6, 1.7 * r, 1), (0, 1.05, 40, 6, 1.0 * r)])
        d = nz(nz(W - E) * 0.55 + V(s * 0.05, -0.8, -0.1)); up = V(s * 0.75, 0.0, -0.66); q = 0.80 if hum else 1 + 0.12 * b; paw(M, f"hand_{l}", f"claws_{l}", W, d, up, 6.4 * q, 3.3 * q, 8.6 * q, 8.8 * q, 1.95 * q, 2.9 if hum else (5.2, 6.4, 7.0)[b], (0.95 if hum else 1.35) * q, "hand", "toe", curl=0.30, spread=0.34, thumb=-s if False else (1 if np.cross(up, d) @ V(0, 0, -1) > 0 else -1))
        J, K, O, N = HIP[s], KNE[s], HOC[s], ANK[s]; out = V(s * 0.75, 0.1, -0.66); r = r * (0.83 if hum else 1.0)
        limb3(M, [J + V(-s * 5, 6, 1), J, K, O, N, N + V(0, -3, -2)], [f"lg_{l}", f"leg2_{l}", f"leg3_{l}"], [(0, 5, 5, 5), (0.6, 7.6 * r, 7.0 * r, 7.6 * r), (1, 8.9 * r, 8.2 * r, 8.8 * r), (1.35, 8.9 * r, 7.9 * r, 8.3 * r), (1.9, 6.6 * r, 6.4 * r, 5.8 * r), (2.0, 6.4 * r, 6.4 * r, 5.8 * r), (2.35, 6.3 * r, 5.4 * r, 6.2 * r), (2.8, 3.9, 3.8, 4.4), (3, 3.8, 3.7, 4.6), (3.4, 3.5, 3.4, 3.7), (4, 4.6, 4.0, 4.0), (5, 5.0, 4.0, 3.6)], "leg", out,
              [(-20 * s, 1.35, 40, 8, 1.6 * r, 1), (170 * s, 1.4, 36, 8, 1.4 * r, 1), (170 * s, 2.3, 34, 6, 1.5 * r, 1)])
        if hum: boot(M, l, s, K, O, N, r); continue
        paw(M, f"foot_{l}", f"toes_{l}", N + V(0, -1.4, -1.0), V(s * 0.10, -0.10, -1), Y, 6.6 * q, 4.0 * q, 8.6 * q, 6.6 * q, 2.35 * q, 4.4 + 0.8 * b, 1.35 * q, "hand", "toe", curl=0.16, spread=0.24, hump=0.6)
        # pelo nos ombros, cotovelos e jarretes
        if not hum:
            n_ = {"lobo": 6, "tigre": 0, "leao": 4}[sp]
            for j in range(n_): a_ = -50 + 100 * j / max(1, n_ - 1); dr = nz(V(s * 0.9, 0.25, 0) + V(0, 0, 1) * math.sin(math.radians(a_)) * 0.9); tuft(M, f"{L}Arm", A + dr * 6.8 * r + V(0, 1.5, 0), nz(dr * 0.5 + V(0, -1, 0.25)), dr, 11 * r, 6.0 * r, "lock" if sp != "tigre" else "lockw", curl=0.15, nv=3)
            for j in range({"lobo": 5, "tigre": 0, "leao": 3}[sp]): c_ = E + (W - E) * (0.04 + 0.15 * j); dr = nz(V(s * 0.25, 0.1, 1)); tuft(M, f"arm2_{l}", c_ + dr * 3.6 * r, nz(V(s * 0.15, -0.55, 0.9)), dr, (9.5 - 0.9 * j) * (1.15 if sp == "lobo" else 0.8) * r, 4.6, "lockd" if sp == "lobo" else "lock", curl=0.1, nv=3)
            for j in range({"lobo": 4, "tigre": 0, "leao": 3}[sp]): c_ = O + (K - O) * (0.02 + 0.13 * j); dr = nz(V(s * 0.1, 0, 1)); tuft(M, f"leg2_{l}", c_ + dr * 3.0, nz(V(s * 0.1, -0.35, 1)), dr, (8.0 - 0.8 * j) * (1.2 if sp == "lobo" else 0.8), 4.2, "lockd" if sp == "lobo" else "lock", curl=0.1, nv=3)
    # ---- cabeça
    if hum: carrion(M, H, T, SHO, ELB, WRI, WJ, neck, m); regalia(M, T, SHO, tw, m, -1); M.bake_ao(0.75, 14); return M
    fg = {q: ([(z, h * (1 + 0.18 * b) if i == 0 else h, r) for i, (z, h, r) in enumerate(v)] if q != "in" else v) for q, v in FANG["cat" if cat else "dog"].items()}; HL = animal_head(M, H, S_["head"], (2.7, 1.85) if cat else (2.2, 1.45), S_["ear"], fg, whisk=cat)
    tail_mesh(M, sp, tp, S_, 1.0 + 0.1 * b); fur_coat(M, sp, form, S_, T, H, HL, neck, tw, m, b)
    if sp == "leao": regalia(M, T, SHO, tw, m, b)
    else: skirt(M, T, sp)
    evo_parts(M, sp, H, tw, m); M.bake_ao(0.75, 14); return M

def tail_mesh(M, sp, tp, S_, k=1.0, pre="tail"):
    P = Path(tp, up=Y); ks = P.kn; R = {"lobo": [4.2, 6.0, 7.6, 8.2, 7.4, 5.0, 1.2], "tigre": [4.0, 3.5, 3.2, 3.0, 2.9, 2.9, 2.0], "leao": [3.7, 3.0, 2.6, 2.3, 2.1, 1.9, 1.5]}[sp]; f = lambda s: k * pchip(s, ks, R); S = rings(P.L, 3.2, ks); L = Loft(P, S, f, f, f, 2.0, 10); ix = lambda s: int(np.argmin(np.abs(S - s)))
    emit_loft(M, L, [(f"{pre}{i}", ix(ks[i]), ix(ks[i + 1]), "-" if i else "") for i in range(6)], "tail", tip0=0.4, tip1=0.8); rn = np.random.default_rng(7)
    if sp == "lobo":
        for i in range(1, 6):
            for a in range(0, 360, 60 if i < 5 else 72): s = ks[i] + (ks[i + 1] - ks[i]) * rn.uniform(0.1, 0.8); p, n = on_surface(L, s, a + 25 * i, -0.8); d = L.path.at(s)[1][0]; tuft(M, f"{pre}{i}", p, nz(d + n * 0.42), n, rn.uniform(10, 14) * k, 6.0 * k, "lock" if a not in (120, 180, 240) else "lockw", curl=0.2, nv=3)
    if sp == "leao":
        for a in range(0, 360, 45):
            for q in (0.35, 0.8): s = ks[5] + (P.L - ks[5]) * q; p, n = on_surface(L, s, a + 40 * q, -0.4); d = L.path.at(s)[1][0]; tuft(M, f"{pre}5", p, nz(d + n * 0.55), n, 12 * k, 5.0 * k, "lockd" if q < 0.5 else "lock", curl=0.55, nv=4)

def fur_coat(M, sp, form, S_, T, H, HL, neck, tw, m, b):
    """gola, peito, dorso, bochechas e juba"""
    k = T.k; rn = np.random.default_rng(3); hp = H.p; hk = H.k
    if sp in ("lobo", "tigre"):
        big = sp == "lobo"
        for s in (1, -1):                       # suíças
            for j in range(4): p, n = on_surface(HL, HL.sz(2.0 - 1.5 * j), (100 + 10 * j) * s, -0.8 * hk); tuft(M, "fur_h", p, nz(n * 0.55 - H.f * 0.75 - H.y * (0.55 + 0.12 * j)), n, (11 if big else 9) * hk, 6.0 * hk, "lock" if big and j < 2 else "lockw", curl=0.1)
        rows = [(k[6] + 0.5, 9, 14, 7.0), (k[6] - 5, 11, 16, 8.0), (k[5] - 2, 12, 17, 8.8)] if big else [(k[6] + 1.0, 11, 9, 7.6), (k[6] - 3.5, 12, 10, 8.4)]
        for r_, (s0, n0, L_, w_) in enumerate(rows):       # gola em volta do pescoço (osso mane) e do peito
            for j in range(n0):
                a = 360 * (j + 0.5 * (r_ % 2)) / n0; fr = abs((a + 180) % 360 - 180) > 118; p, n = on_surface(T, s0 + rn.uniform(-1, 1), a, -1.2); tuft(M, "mane", p, nz(n * 0.55 + V(0, -1.0, 0) + (V(0, 0, -0.1) if fr else V(0, 0, 0.35))), n, L_ * rn.uniform(0.9, 1.15) * (0.9 + 0.1 * m), w_, ("lockw" if fr else "lock") if big else ("lockw"), curl=0.12)
        if big:                                 # crina no dorso
            for j in range(8): s0 = k[5] - 4 - j * 5.0; p, n = on_surface(T, s0, rn.uniform(-14, 14), -1.0); tuft(M, "fur", p, nz(n * 0.75 + V(0, -0.8, 0)), n, 12 - 0.6 * j, 6.2, "lockd", curl=0.15, nv=3)
            for j, x in enumerate((-2.6, 0, 2.6)): tuft(M, "fur_h", hp(x, 8.2, -1.0 - abs(x) * 0.4), nz(-H.f + H.y * 0.75 + X * x * 0.12), H.y, 10 * hk, 4.6, "lockd", curl=0.25)
        for j in range(5 if big else 0): p, n = on_surface(T, k[5] - 5 - 5 * j, 180 + rn.uniform(-12, 12), -0.8); tuft(M, "fur", p, nz(n * 0.35 + V(0, -1, 0)), n, 12 if big else 8.5, 7.2 if big else 5.4, "lockw", curl=0.1, nv=3)
    else: lion_mane(M, form, T, H, HL, m, b, rn)

def lion_mane(M, form, T, H, HL, m, b, rn):
    hk = H.k; hp = H.p; k = T.k; full = (0.78, 1.0, 1.0)[b]
    # coroa em volta do rosto: 3 fileiras no osso fur_h (cabeça) + 3 no pescoço/ombros (osso mane)
    for r_, (z, n0, L_, w_, back) in enumerate(((1.2, 15, 11, 6.8, 0.50), (-2.6, 14, 15, 8.2, 0.85), (-6.0, 12, 19, 9.4, 1.2), (-9.0, 8, 20, 10.5, 1.7))):
        for j in range(n0):
            a = 360 * (j + 0.5 * (r_ % 2)) / n0; p, n = on_surface(HL, HL.sz(z), a, -1.6 * hk); top = max(0.0, math.cos(math.radians(a))); ln = L_ * full * hk * rn.uniform(0.88, 1.15) * (1 + 0.20 * top); d = nz(n * (1.0 - 0.15 * r_) - H.f * back + V(0, 0.30 * top - 0.50 * (1 - top) - 0.10 * r_, 0)); tuft(M, "fur_h", p, d, n, ln, w_ * hk, "lock" if r_ < 2 else "lockd", curl=0.45, nv=4, side=0.12 * math.sin(math.radians(a)))
    tuft(M, "fur_h", hp(0, 3, -9), nz(-H.f + V(0, -0.5, 0)), Y, 20 * hk * full, 12 * hk, "lockd", curl=0.4, nv=4)
    for r_, (s0, n0, L_, w_) in enumerate(((k[6] + 1, 12, 20, 9.8), (k[6] - 5, 12, 22, 11.0), (k[5], 11, 20, 11.6))[: 2 + (b > 0)]):
        for j in range(n0): a = 360 * (j + 0.5 * (r_ % 2)) / n0; p, n = on_surface(T, s0, a, -1.4); tuft(M, "mane", p, nz(n * 0.85 + V(0, -0.85, 0.1)), n, L_ * full * rn.uniform(0.9, 1.12), w_, "lockd" if r_ else "lock", curl=0.3, nv=4)
    for j in range(3): tuft(M, "jaw", hp((j - 1) * 2.6, -9.2, 12.5 - abs(j - 1) * 1.5), nz(-H.y + H.f * 0.1 + X * (j - 1) * 0.2), H.f, 7.5 * hk, 3.8, "lock", curl=0.3)

def torso_ring(T, s0, ang, push): return np.array([on_surface(T, s0, a, push)[0] for a in ang])
def plate(M, bone, c, d, up, r, a0, a1, th, patch, nu=8, nv=3, sq=1.0):
    """placa de ombreira: calota parcial em volta de c; d = para fora; a0..a1 = faixa do topo para baixo (graus)"""
    d = nz(d); up = nz(np.asarray(up, float) - d * (np.asarray(up, float) @ d)); f = np.cross(up, d); P = []; N = []
    for v in np.linspace(a0, a1, nv + 1):
        q = math.radians(v); dd = up * math.cos(q) + d * math.sin(q); w = [math.radians(x) for x in np.linspace(-78, 78, nu + 1)]; row = np.array([dd * math.cos(x) + f * math.sin(x) for x in w]); P.append(c + row * r); N.append(row)
    P, N = np.array(P), np.array(N); A = np.linspace(0, 1, nu + 1)[None]; Tt = np.linspace(0, 1, nv + 1)[:, None]; M.grid(bone, P, patch, A, Tt, N=N, out=N); M.grid(bone, P - N * th, patch, A, Tt, N=-N, out=-N)
    for i in (0, nv): e = np.stack([P[i], P[i] - N[i] * th], 1); o = (P[i] - P[nv // 2 if i == 0 else nv // 2 - 1 if nv > 1 else 0]); o = nzr(o); M.grid(bone, e, patch, np.array([[0.02, 0.05]]), np.linspace(0.3, 0.7, nu + 1)[:, None], N=np.stack([o, o], 1), out=np.stack([o, o], 1))

def panels(M, T, s0, spec, thick=0.7, nx=9, off=0.0):
    """panos presos à cintura: (osso, ângulo inicial, final, comprimento, abertura)"""
    for bone, a0, a1, L_, fl in spec:
        ang = np.linspace(a0, a1, nx); q = -1.4 if bone == "cloth_b" else 0.9; top = torso_ring(T, s0, ang, 1.6 + 0.35 * q + off); o = np.array([on_surface(T, s0, a)[1] for a in ang]); o[:, 1] = 0; o = nzr(o); P = []
        for v in np.linspace(0, 1, 7): P.append(top + V(0, -1, 0) * L_ * v * (1 - 0.10 * np.abs(np.linspace(-1, 1, nx))[:, None] * v) + o * (fl * v ** 0.8 + 1.1 * np.sin(np.linspace(0, 5 * math.pi, nx))[:, None] * v))
        sheet(M, bone, np.array(P), "cloth", np.linspace(0, 1, nx)[None], np.linspace(0, 1, 7)[:, None], thick=thick)

def skirt(M, T, sp):
    """saiote preto liso com faixa: a saia da Suphia e a calça do Grucius são pretas"""
    g = C("#24242b") if sp == "tigre" else C("#1f2026"); M.patch("cloth", 72, 96, p_cloth(g, g * 1.9, g * 2.3, g * 1.7, tw=0.035)); M.patch("sash", 40, 24, lambda c: mix(g * 1.5, g * 2.6, 0.5 + 0.5 * np.sin(c.t * 15 + c.a * 9))); s0 = T.k[1] + 5
    panels(M, T, s0, (("cloth_b", -64, 64, 33, 13), ("cloth_l", 58, 118, 31, 10), ("cloth_r", -118, -58, 31, 10)), nx=10) if sp == "tigre" else None
    ang = np.arange(0, 360, 20); M.grid("waist", np.array([torso_ring(T, s0 + q, ang, x) for q, x in ((-1.4, 0.4), (0.0, 2.4), (3.4, 2.2), (4.8, 0.2))]), "sash", (ang / 360.0)[None], np.array([0.0, 0.3, 0.7, 1.0])[:, None], closed=True)

def regalia(M, T, SHO, tw, m, b):
    """roupa do Carrion (anime): saia do casaco grafite com barra dourada, faixa roxa, cinto de corda dourada e a ombreira de 3 peças no ombro direito"""
    k = T.k; hum = b < 0; bo = 1.7 if hum else 0.0; M.patch("cloth", 72, 96, p_cloth(C("#2a2a30"), C("#46464f"), C("#eab04a"), C("#c98325"), tw=0.07)); s0 = k[1] + (7.5 if hum else 5)
    if not hum: M.patch("gold", 40, 40, p_metal(C("#f6cf5c"), C("#b98526"), C("#5d3a10"))); M.patch("rope", 64, 16, p_rope(C("#ffeea6"), C("#c99a35"))); M.patch("sash", 40, 24, lambda c: mix(C("#3d2468"), C("#6a45a5"), 0.5 + 0.5 * np.sin(c.t * 15 + c.a * 9)))
    ln = 1.18 if hum else 1.0
    panels(M, T, s0, (("cloth_b", -62, 62, 42 * ln, 15), ("cloth_l", 60, 150, 36 * ln, 9), ("cloth_r", -150, -60, 36 * ln, 9)) if not hum else (("cloth_b", -62, 62, 42 * ln, 15), ("cloth_l", 60, 140, 36 * ln, 13), ("cloth_r", -140, -60, 36 * ln, 13)), off=1.8 if hum else 0.0, nx=8 if hum else 9)
    ang = np.arange(0, 360, 20); ring = lambda off, e, pt, tt: M.grid("waist", np.array([torso_ring(T, s0 + q, ang, x + (bo if x > 1 else 0)) for q, x in off]), pt, (ang / 360.0)[None], np.array(tt)[:, None], closed=True)
    ring([(-1.0, 0.3), (0.5, 2.0), (3.6, 1.8), (5.2, 0.2)], 0, "sash", [0.0, 0.3, 0.7, 1.0])
    for d_ in (-2.6, 0.4): ring([(d_ - 1.9, 0.8), (d_ - 0.9, 2.9), (d_ + 0.9, 2.9), (d_ + 1.9, 0.8)], 0, "rope", [0.0, 0.3, 0.7, 1.0])
    if hum: return
    A = SHO[-1]
    if b >= 1:
        for r_, a0, a1, cy in ((11.6 * m, -14, 34, 3.2), (11.0 * m, 24, 66, 1.6), (10.4 * m, 56, 96, 0.0)): plate(M, "rightArm", A + V(-1.6, cy, 0), V(-1, 0.05, 0), Y, r_, a0, a1, 1.1, "gold")
    for s, l in ((1, "l"), (-1, "r")):
        e, w = M.piv[f"arm2_{l}"], M.piv[f"hand_{l}"]
        for q in (0.72, 0.86) if b else (0.82,): rope(M, f"arm2_{l}", [e + (w - e) * (q - 0.07), e + (w - e) * (q + 0.07)], (5.6 if q < 0.8 else 4.7) * m, 1.7, V(s, 0.1, 0.2))

def evo_parts(M, sp, H, tw, m): pass

def make(sp, form):
    M = quadruped(sp) if form == "real" and sp != "leao" else biped(sp, form); im = M.paint(); return M, M.to_json((5, 5, 1.5)), im

def human_patches(M, sp, form, S_):
    """Carrion, Royal Beast Form (anime ep. 24 e mangá): peito e abdômen azul-noite recortados no pelo branco, calça cinza, saia do casaco grafite"""
    sk, sk2, hr = C("#f0c39a"), C("#c98f68"), C("#f0d678"); W = dict(dors=C("#dcd9d6"), flank=C("#f1efec"), belly=C("#ffffff"), mark=C("#8f8a83")); fur = p_fur(W, 7.0, 4.6, 0.70, 0.10, rel=0.40)
    def chest(c):
        nav = mix(C("#2b2f4b"), C("#3f4568"), smooth(0.2, 0.9, fbm(c.w * 0.35, c.s * 0.22, 4, 2))); mu = np.exp(-((c.a - 1.0) / 0.022) ** 2) * smooth(0.18, 0.28, c.t); ab = np.zeros_like(c.a)
        for t0 in (0.27, 0.345, 0.42, 0.495): ab = np.maximum(ab, np.exp(-((c.t - t0 - 0.05 * (1 - c.a)) / 0.0075) ** 2) * smooth(0.80, 0.86, c.a))
        pec = np.exp(-((c.t - 0.575 - 0.22 * (1 - c.a)) / 0.012) ** 2) * smooth(0.60, 0.68, c.a); sid = np.exp(-((c.a - 0.835) / 0.016) ** 2) * smooth(0.22, 0.28, c.t) * smooth(0.56, 0.50, c.t); nav = mix(nav, C("#12142a"), np.clip(0.85 * mu + 0.8 * ab + 0.95 * pec + 0.6 * sid, 0, 1)); nav = nav + (0.10 * np.exp(-(((c.t - 0.68) / 0.055) ** 2 + ((c.a - 0.84) / 0.07) ** 2)))[..., None]
        jag = 0.030 * np.abs(((c.t * 21 + 0.8 * np.sin(c.t * 9)) % 1) * 2 - 1) + 0.012 * np.sin(c.t * 90); lim = np.interp(c.t, [0.10, 0.22, 0.40, 0.52, 0.60, 0.72, 0.80, 0.86], [0.74, 0.735, 0.745, 0.68, 0.60, 0.60, 0.70, 0.90]) + jag; k = smooth(lim - 0.012, lim + 0.012, c.a); w = fur(c)[..., :3]; w = mix(w, w * 0.62, 0.7 * np.exp(-((c.a - lim + 0.018) / 0.02) ** 2)); col = mix(w, nav, k)
        fl_ = 0.5 + 0.5 * np.sin(c.a * 9 + 6.0 * fbm(c.a * 3, c.t * 5, 3, 2)); col = mix(col, mix(C("#8a857d"), C("#b8b2a8"), fl_), smooth(0.168, 0.160, c.t))
        nk = smooth(0.0, 0.02, c.t - 0.80 - 0.35 * np.clip(0.97 - c.a, 0, 1)) * smooth(0.60, 0.68, c.a); return mix(col, mix(sk, sk2, 0.5 * smooth(0.95, 0.75, c.a)), nk)
    def pants(c):
        f = 0.5 + 0.5 * np.sin(c.w * 0.42 + 6.0 * fbm(c.w * 0.07, c.s * 0.045, 3, 2)); return mix(C("#7d7870"), C("#b2aca2"), f * 0.75 + 0.25 * fbm(c.w * 0.6, c.s * 0.25, 8, 2))
    def boots(c): return mix(C("#1e1f27"), C("#3b3d49"), 0.5 + 0.5 * np.cos(c.a * 5 + c.t * 9)) * (0.92 + 0.16 * fbm(c.a * 14, c.t * 18, 4))[..., None]
    def sleeve(c): return mix(C("#262a45"), C("#454b70"), 0.5 + 0.5 * np.cos((c.a * 1.2 + 0.1) * 2 * math.pi)) * (0.9 + 0.2 * fbm(c.a * 12, c.t * 12, 4))[..., None]
    skin = lambda c: mix(sk, sk2, 0.45 * smooth(0.45, 0.95, c.a)) * (0.95 + 0.10 * fbm(c.a * 6, c.t * 9, 3))[..., None]
    M.patch("torso", 136, 216, chest, ao=(26, 9)); M.patch("arm", 80, 144, fur, ao=(22, 7)); M.patch("leg", 80, 144, pants, ao=(22, 7)); M.patch("tail", 40, 112, p_fur(GOLD, 6.0, 3.6, 0.9, 0.2, rel=0.5)); M.patch("face", 136, 168, p_face(sk, sk2, hr, C("#2a2730"), (C("#7f8fc9"), C("#dfe6ff"))), ao=(10, 5)); r, m, t = C("#a97f2e"), C("#f0d06a"), C("#fffbd6"); M.patch("scalp", 40, 48, lambda c: r[None, None] * (0.8 + 0.5 * fbm(c.a * 24, c.t * 5, 4))[..., None])
    M.patch("lock", 40, 112, p_lock(r, m, t, n=3)); M.patch("lockd", 40, 112, p_lock(r * 0.85, (r + m * 3) / 4, mix(m, t, 0.4), 7, n=3)); M.patch("lockw", 32, 72, p_lock(C("#bdb8b2"), C("#efece8"), C("#ffffff"), 9, n=3)); M.patch("hand", 40, 48, skin); M.patch("toe", 24, 32, skin); M.patch("claw", 16, 24, p_cone(C("#101015"), C("#34343e"), spec=0.5)); M.patch("sleeve", 48, 56, sleeve)
    M.patch("gem", 24, 24, lambda c: np.dstack([mix(C("#ffb04d"), C("#b5480c"), smooth(0.0, 0.5, np.hypot(c.a - 0.42, c.t - 0.40))), np.full(c.a.shape, 0.4)])); M.patch("boot", 48, 64, boots); M.patch("sash", 40, 24, lambda c: mix(C("#3d2468"), C("#6a45a5"), 0.5 + 0.5 * np.sin(c.t * 15 + c.a * 9)))
    M.patch("wfur", 40, 88, fur); M.patch("prim", 32, 136, p_feather(C("#3a2a18"), C("#4c3820"), C("#93743c"), C("#b99a5e"))); M.patch("sec", 32, 104, p_feather(C("#33241a"), C("#493520"), C("#7d6032"), C("#a98a52"))); M.patch("cov", 28, 72, p_feather(C("#ffffff"), C("#e9e3d8"), C("#4c3820"), C("#d9cdb4"))); M.patch("covw", 28, 48, p_feather(C("#ffffff"), C("#fbfaf7"), C("#e4dfd6"), C("#ffffff")))

def rope(M, bone, pts, r, th, up, nu=14):
    """argola de corda dourada em volta de um membro"""
    a, b = np.asarray(pts[0], float), np.asarray(pts[1], float); tube(M, bone, [a, (a + b) / 2, b], [r, r + th, r], "rope", up=up, nu=nu, nv=4, tip0=0.05, tip1=0.05)

def boot(M, l, s, K, O, N, r):
    """bota escura com barra dourada e biqueira cinza (Carrion)"""
    q = K + (O - K) * 0.46; tube(M, f"leg2_{l}", [q, K + (O - K) * 0.7, O + V(0, 1, 0)], [(8.2 * r, 8.0 * r, 8.2 * r), (6.6 * r, 6.4 * r, 6.6 * r), (5.6 * r, 5.6 * r, 5.6 * r)], "boot", up=V(s, 0, -0.4), nu=12, nv=4, tip0=0.12, tip1=0.3); tube(M, f"leg2_{l}", [q + V(0, 0.8, 0), q + V(0, -0.8, 0), q + V(0, -2.4, 0)], [7.9 * r, 8.8 * r, 8.2 * r], "gold", up=V(s, 0, -0.4), nu=12, nv=2, tip0=0.05, tip1=0.05)
    tube(M, f"leg3_{l}", [O + V(0, 2, 0), O + V(0, -4, -0.5), N + V(0, 0, 0)], [5.5 * r, 5.6 * r, 6.0 * r], "boot", up=V(s, 0, 0), nu=12, nv=3, tip1=0.3); F = N + V(0, -2.2, 0); tube(M, f"foot_{l}", [F + V(0, 0, 6.5), F + V(0, 0.6, -1), F + V(s * 0.6, -0.2, -10), F + V(s * 0.8, -1.0, -17)], [(4.6, 4.2, 4.2), (5.8, 5.4, 4.3), (6.4, 3.9, 4.0), (4.9, 2.4, 3.2)], "boot", up=Y, nu=12, nv=7, tip0=0.6, tip1=0.7)

def carrion(M, H, T, SHO, ELB, WRI, WJ, neck, m):
    M.patch("gold", 32, 32, p_metal(C("#f6cf5c"), C("#b98526"), C("#5d3a10"))); M.patch("rope", 64, 16, p_rope(C("#ffeea6"), C("#c99a35"))); HL = human_head(M, H, neck, None); hp, hk, k = H.p, H.k, T.k; rn = np.random.default_rng(4); fwd = H.f
    tube(M, "body", [neck + V(0, -7, 1.5), neck + V(0, -1, 0), hp(0, -7, -1)], [(8.2, 8.0, 7.4), (6.4, 6.4, 6.2), (5.9, 5.6, 5.8)], "hand", up=fwd, nu=12, nv=4)
    def hs(y, a, push=0.0): return on_surface(HL, HL.sz(y), a, push * hk)
    C0 = hp(0, 3.5, -2.5)                                      # centro de onde a juba irradia
    def ray(y, a, L_, w, lift, back, pt="lock", curl=0.15, nv=4, h=0.42, bone="fur_h"):
        p, n = hs(y, a, -0.9); o = nz(p - C0); d = nz(o * 1.0 + H.y * lift - fwd * back); tuft(M, bone, p, d, nz(np.cross(np.cross(d, o + H.y * 0.3 + V(0, 0, 0.01)), d)), L_ * hk * rn.uniform(0.9, 1.12), w * hk, pt, h=h, curl=curl, nv=nv, side=rn.uniform(-0.06, 0.06))
    # juba espetada: linha da testa para cima, coroa, lados e nuca (como no anime: aponta para todos os lados)
    for a, L_ in ((-54, 14), (-36, 17), (-18, 20), (0, 22), (18, 20), (36, 17), (54, 14)): ray(8.6, a, L_, 6.6, 1.15, 0.05)
    for a, L_ in ((-60, 19), (-40, 23), (-20, 27), (0, 29), (20, 27), (40, 23), (60, 19)): ray(10.4, a, L_, 7.8, 0.95, 0.35, "lockd")
    for s in (1, -1):
        for y, a, L_, w, li, bk in ((7.4, 70, 18, 7.0, 0.75, 0.25), (5.2, 78, 19, 7.2, 0.28, 0.25), (2.8, 84, 18, 6.8, -0.12, 0.25), (0.4, 90, 16, 6.2, -0.50, 0.25), (-2.2, 96, 15, 5.6, -0.95, 0.20), (7.8, 98, 25, 8.4, 0.70, 0.55), (5.0, 106, 27, 8.8, 0.22, 0.60), (2.0, 112, 27, 8.6, -0.22, 0.60), (-1.2, 116, 25, 8.0, -0.65, 0.55)): ray(y, a * s, L_, w, li, bk, "lock" if a < 95 else "lockd")
    for y, n0, L_, w, li in ((9.4, 5, 30, 9.0, 0.85), (6.4, 6, 33, 9.6, 0.42), (3.0, 6, 34, 9.8, -0.02)):
        for j in range(n0): ray(y, 180 + (j - (n0 - 1) / 2) * 24, L_, w, li, 0.55, "lock" if j % 2 else "lockd", curl=0.22)
    for r_, (y, n0, ln, w, z) in enumerate(((0.5, 5, 64, 10.5, 15), (-3.0, 5, 52, 10.0, 10))):                                  # cabelo longo nas costas, em mechas pontudas
        for j in range(n0):
            q = (j - (n0 - 1) / 2) / ((n0 - 1) / 2); p = hp(q * 5.6, y, -7.0 + abs(q) * 2.5); e = ln * (1 - 0.22 * q * q) * rn.uniform(0.92, 1.08); lock(M, "hair1", [p, p + V(q * 5, -e * 0.06, z * 0.9), p + V(q * 11, -e * 0.40, z + 7 - 2 * abs(q)), p + V(q * 14 + rn.uniform(-1, 1), -e * 0.76, z + 8), p + V(q * 17, -e, z + 14)], w * hk, w * 0.5 * hk, "lock" if (j + r_) % 2 else "lockd", up=V(q * 0.3, 0.2, 1), nu=6, nv=8, prof=lambda u: (0.55 + 0.65 * math.sin(math.pi * min(1, u * 1.1 + 0.08))) * (1 - u ** 2.6))
    # tiara fina com pedra laranja
    ang = np.linspace(-84, 84, 13); a0 = np.array([[hs(y, a, e)[0] for a in ang] for y, e in ((5.3, 0.0), (5.4, 0.40), (6.2, 0.40), (6.3, 0.0))]); M.grid("head", a0, "gold", np.abs(ang)[None] / 90 * 0.7 + 0.1, np.array([[0.0], [0.25], [0.75], [1.0]])); p, n = hs(5.8, 0, 0.3)
    q = np.array([V(0, 2.6, 0), V(1.7, 0, 0), V(0, -2.6, 0), V(-1.7, 0, 0)]) * hk
    for sc, dz, pt in ((1.35, 0.35, "gold"), (0.95, 0.85, "gem")):
        tip = p + n * (dz + 0.9) * hk; P4 = p + q * sc + n * dz * hk
        for i in range(4): A_, B_ = P4[i], P4[(i + 1) % 4]; f = nz(np.cross(B_ - A_, tip - A_)); f = f * (1 if f @ n > 0 else -1); G = np.array([[A_, B_], [tip, tip]]); M.grid("head", G, pt, np.array([[0.2, 0.8]]), np.array([[0.9], [0.3 if i % 2 else 0.5]]), N=np.repeat(f[None], 4, 0).reshape(2, 2, 3), out=np.repeat(f[None], 4, 0).reshape(2, 2, 3))
    # pelo branco: gola atrás e nos lados, ombros e pontas soltas; braço liso até o punho azul
    for r_, (s0, n0, L_, w) in enumerate(((k[6] - 2.5, 9, 13, 9.0), (k[5] + 1.0, 11, 14, 10.0))):
        for j in range(n0): a = -122 + 244 * (j + 0.25 * (r_ % 2)) / (n0 - 1); p, n = on_surface(T, s0, a, -1.4); tuft(M, "mane", p, nz(n * 0.8 + V(0, -0.65, 0)), n, L_ * rn.uniform(0.9, 1.12), w, "lockw", h=0.35, curl=0.25, nv=3)
    for s, L, l in ((1, "left", "l"), (-1, "right", "r")):
        A, E, W = SHO[s], ELB[s], WRI[s]; d = nz(E - A)
        for u, rad, L_, n0 in ((0.0, 7.6, 13, 6), (0.62, 6.6, 10, 5)):
            for j in range(n0): q = math.radians(-95 + 190 * j / (n0 - 1)); o = nz(X * math.cos(q) * s + Z * math.sin(q)); o = nz(o - d * (o @ d)); tuft(M, f"{L}Arm", A + (E - A) * u + o * rad * 0.82 * m + V(0, 2 if u == 0 else 0, 0), nz(o * 0.45 + d), o, L_, 8.4, "lockw", h=0.32, curl=0.1, nv=3)
        for j in range(5): q = math.radians(-100 + 200 * j / 4); o = nz(X * math.cos(q) * s + Z * math.sin(q)); w_ = nz(W - E); o = nz(o - w_ * (o @ w_)); tuft(M, f"arm2_{l}", E + (W - E) * 0.10 + o * 5.8 * m, nz(o * 0.4 + w_), o, 9, 7.0, "lockw", h=0.32, curl=0.05, nv=3)
        tube(M, f"arm2_{l}", [E + (W - E) * q for q in (0.38, 0.52, 0.78, 0.94)], [7.0 * m, 6.7 * m, 5.6 * m, 4.9 * m], "sleeve", up=V(s, 0.1, 0.2), nu=12, nv=4, tip0=0.05, tip1=0.05)
        for q, r in ((0.40, 6.9), (0.92, 4.9)): rope(M, f"arm2_{l}", [E + (W - E) * (q - 0.075), E + (W - E) * (q + 0.075)], r * m, 1.7, V(s, 0.1, 0.2))
        bird_wing(M, s, l, WJ[s], fwd)

def quadruped(sp):
    """transformação COMPLETA em fera (lobo/tigre gigante de quatro patas): ossos próprios q*, animados pela distância andada"""
    S_ = SP[sp]; W_ = sp == "lobo"; hk = 1.42 if W_ else 1.55; H = HF(V(0, 98 if W_ else 92, -61), 10 if W_ else 7, hk); zz = S_["head"]; neck = V(0, 80, -40)
    A = {s: V(s * 12.5, 64, -27) for s in (1, -1)}; E = {s: V(s * 14.5, 45, -17) for s in (1, -1)}; Wr = {s: V(s * 13.5, 22, -23) for s in (1, -1)}; F = {s: V(s * 13.8, 7, -25) for s in (1, -1)}
    J = {s: V(s * 10.5, 66, 31) for s in (1, -1)}; K = {s: V(s * 15.0, 46, 19) for s in (1, -1)}; O = {s: V(s * 14.0, 23, 42) for s in (1, -1)}; N = {s: V(s * 14.2, 7, 35) for s in (1, -1)}
    tp = [V(0, 74, 44), V(0, 70, 55), V(0, 60, 64), V(0, 49, 71), V(0, 40, 79), V(0, 36, 89), V(0, 37, 99)] if W_ else [V(0, 74, 44), V(0, 68, 57), V(0, 56, 68), V(0, 44, 79), V(0, 37, 92), V(0, 40, 105), V(0, 50, 113)]
    ev = {s: H.p(s * 6.5, 7, zz["eye"][0] - 9) for s in (1, -1)}; jv = H.p(0, zz["jaw"][0][1] + 0.6, zz["jaw"][0][0] + 1.0)
    B = [("root", None, V(0, 0, 0)), ("q_hips", "root", V(0, 66, 30)), ("q_spine", "q_hips", V(0, 68, 6)), ("q_chest", "q_spine", V(0, 66, -18)), ("fur", "q_chest", V(0, 78, -20)), ("spines", "q_chest", V(0, 80, -10)), ("evo", "fur", V(0, 80, -22)), ("mane", "q_chest", neck), ("q_neck", "q_chest", neck), ("head", "q_neck", H.p(0, -3, -7)), ("snout", "head", H.p(0, -2, zz["stop"])), ("jaw", "snout", jv),
         ("ear_l", "head", ev[1]), ("ear_r", "head", ev[-1]), ("fur_h", "head", H.p(0, 0, -2)), ("horns", "head", H.p(0, 8, 0)), ("evo_h", "fur_h", H.p(0, 8, 2))]
    for s, l in ((1, "l"), (-1, "r")): B += [(f"qf_{l}", "q_chest", A[s]), (f"qf2_{l}", f"qf_{l}", E[s]), (f"qf3_{l}", f"qf2_{l}", Wr[s]), (f"qf4_{l}", f"qf3_{l}", F[s]), (f"claws_{l}", f"qf4_{l}", F[s] + V(0, -4, -10)), (f"qh_{l}", "q_hips", J[s]), (f"qh2_{l}", f"qh_{l}", K[s]), (f"qh3_{l}", f"qh2_{l}", O[s]), (f"qh4_{l}", f"qh3_{l}", N[s]), (f"toes_{l}", f"qh4_{l}", N[s] + V(0, -4, -10))]
    B += [("q_tail", "q_hips", tp[0])] + [(f"tail{i}", "q_tail" if i == 0 else f"tail{i - 1}", tp[i]) for i in range(6)] + [("leftItem", "q_chest", A[1]), ("rightItem", "q_chest", A[-1])]; M = Mesh(f"geometry.etheria_mesh_beast_{sp}_real", B, 512); M.k = (20.5 if W_ else 22.5) / 80.0; std_patches(M, sp, "real", S_)
    # tronco: garupa -> lombo -> costelas -> peito -> pescoço -> nuca
    P = Path([V(0, 66, 50), V(0, 68, 42), V(0, 67, 26), V(0, 66, 6), V(0, 66, -14), V(0, 69, -29), V(0, 80, -43), H.p(0, -2, -5)], up=Y, upfn=lambda u, p, d: V(0, 1, 0.35) if u > 0.6 else Y); k = P.kn; g = 0.92 if W_ else 1.06
    tb = list(zip(*[(0, 5, 5, 5), (k[1], 12.0 * g, 9.5, 10), (k[2], 15.0 * g, 12, 13), (k[3], 14.6 * g, 12, 17), (k[4], 17.0 * g, 14, 23), (k[5], 16.0 * g, 14, 21), (k[6], 12.5 * g, 11.5, 13.5), (P.L, 10.5 * g, 10, 9.5)])); f = lambda i: (lambda s: pchip(s, tb[0], tb[i]))
    S = rings(P.L, 5.2, [(k[2] + k[3]) / 2, (k[3] + k[4]) / 2, k[6] - 6]); T = Loft(P, S, f(1), f(2), f(3), 2.2, 20, [(38, k[5] - 4, 20, 9, 3.0), (62, k[2], 26, 10, 2.6), (92, k[4], 26, 12, 1.5), (0, k[3], 10, 26, -0.8, 1)]); ix = lambda s: int(np.argmin(np.abs(S - s))); a, b_, c_ = ix((k[2] + k[3]) / 2), ix((k[3] + k[4]) / 2), ix(k[6] - 6)
    emit_loft(M, T, [("q_hips", 0, a, "+"), ("q_spine", a, b_, "+"), ("q_chest", b_, c_, "+"), ("q_neck", c_, len(S) - 1, "")], "torso", tip0=0.7, tip1=0.5); T.k = k
    st, tk = (0.94, 1.12) if W_ else (1.12, 1.0)
    for s, l in ((1, "l"), (-1, "r")):
        out = V(s, 0.12, 0)
        limb3(M, [A[s] + V(-s * 6, 15, 7), A[s], E[s], Wr[s], F[s], F[s] + V(0, -2, -3)], [f"qf_{l}", f"qf2_{l}", f"qf3_{l}"], [(0, 4, 8, 8), (0.6, 6.4 * st, 10.5 * st, 10.5 * st), (1, 7.6 * st, 10.5 * st, 11 * st), (1.6, 7.4 * st, 8.4 * st, 9.0 * st), (2, 6.8 * st, 7.4 * st, 7.2 * st), (2.4, 6.6 * st, 6.8 * st, 6.4 * st), (2.85, 5.2 * st, 5.4 * st, 5.0 * st), (3, 5.3 * st, 5.4 * st, 5.0 * st), (4, 5.4 * st, 5.4 * st, 5.0 * st), (5, 6, 5.6, 5)], "arm", V(s, 0.1, 0.0), [(90 * s, 1.3, 40, 7, 1.4, 1), (-90 * s, 1.7, 34, 6, 1.6, 1)])
        limb3(M, [J[s] + V(-s * 5, 10, 3), J[s], K[s], O[s], N[s], N[s] + V(0, -2, -3)], [f"qh_{l}", f"qh2_{l}", f"qh3_{l}"], [(0, 5, 10, 10), (0.6, 8.6 * st, 14.5 * st * tk, 14.5 * st * tk), (1, 9.8 * st, 15 * st * tk, 14 * st * tk), (1.5, 9.0 * st, 12.4 * st * tk, 11.4 * st * tk), (2, 6.8 * st, 8.6 * st, 7.8 * st), (2.4, 5.8 * st, 6.6 * st, 6.6 * st), (2.85, 4.2 * st, 4.8 * st, 5.0 * st), (3, 4.2 * st, 4.8 * st, 5.2 * st), (3.5, 4.4 * st, 4.6 * st, 4.6 * st), (4, 5.0 * st, 5.0 * st, 4.6 * st), (5, 6, 5.4, 5)], "leg", V(s, 0.1, 0.0), [(100 * s, 1.35, 40, 8, 1.4, 1)])
        for b0, cb, q, w in ((f"qf4_{l}", f"claws_{l}", F[s], 8.0 * st), (f"qh4_{l}", f"toes_{l}", N[s], 7.4 * st)): paw(M, b0, cb, q + V(0, -2.0, -1), V(s * 0.05, -0.08, -1), Y, w, 4.8 * st, 8.8 * st, 7.0 * st, 2.75 * st, 5.6, 1.5, "hand", "toe", curl=0.16, spread=0.20, hump=1.0)
        if W_:
            for j in range(6): q = J[s] + (K[s] - J[s]) * (0.15 + 0.13 * j) + V(s * 2, 0, 10 - 0.4 * j); tuft(M, f"qh_{l}", q, nz(V(s * 0.25, -0.9, 0.55)), V(s * 0.4, 0, 1), 14 - j, 7, "lockd" if j % 2 else "lock", curl=0.1, nv=3)
            for j in range(4): q = A[s] + (E[s] - A[s]) * (0.4 + 0.2 * j) + V(s * 1.5, 0, 8.5 - j); tuft(M, f"qf_{l}", q, nz(V(s * 0.2, -0.85, 0.6)), V(s * 0.3, 0, 1), 13 - j, 6.4, "lockd", curl=0.1, nv=3)
            for j in range(3): q = O[s] + (K[s] - O[s]) * (0.05 + 0.15 * j) + V(0, 0, 4.2); tuft(M, f"qh2_{l}", q, nz(V(0, -0.5, 1)), Z, 8, 4.6, "lockd", curl=0.1, nv=3)
    fg = {q: ([(z, h * (1.3 if i == 0 else 1), r) for i, (z, h, r) in enumerate(v)] if q != "in" else v) for q, v in FANG["dog" if W_ else "cat"].items()}; HL = animal_head(M, H, S_["head"], (2.2, 1.45) if W_ else (2.6, 1.75), S_["ear"], fg, whisk=not W_); tail_mesh(M, sp, tp, S_, 1.25)
    rn = np.random.default_rng(5)
    for s in (1, -1):
        for j in range(4): p, n = on_surface(HL, HL.sz(2.0 - 1.5 * j), (100 + 10 * j) * s, -0.8 * hk); tuft(M, "fur_h", p, nz(n * 0.55 - H.f * 0.75 - H.y * (0.55 + 0.12 * j)), n, (11 if W_ else 9.5) * hk, (6.0 if W_ else 5.0) * hk, "lock" if W_ and j < 2 else "lockw", h=0.45 if W_ else 0.28, curl=0.1)
    if W_:
        for r_, (s0, n0, L_, w_) in enumerate(((P.L - 3, 11, 20, 9.5), (k[6] + 3, 12, 23, 11), (k[6] - 6, 13, 25, 12), (k[5] + 2, 12, 24, 12))):
            for j in range(n0): a_ = 360 * (j + 0.5 * (r_ % 2)) / n0; lo = abs((a_ + 180) % 360 - 180) > 112; p, n = on_surface(T, s0, a_, -1.5); d = T.path.at(s0)[1][0]; tuft(M, "mane", p, nz(n * 0.50 - d * 1.0 + (V(0, -0.5, 0) if lo else V(0, -0.1, 0))), n, L_ * rn.uniform(0.9, 1.12), w_, "lockw" if lo else "lock", curl=0.12)
        for j in range(12): s0 = k[5] - 6 - j * 5.6; p, n = on_surface(T, s0, rn.uniform(-10, 10), -1.2); tuft(M, "fur" if j < 5 else "q_spine" if j < 9 else "q_hips", p, nz(n * 0.55 + V(0, 0, 1)), n, 13 - 0.4 * j, 7.5, "lockd", curl=0.15, nv=3)
        for j in range(7): s0 = k[5] - 2 - j * 8; p, n = on_surface(T, s0, 180 + rn.uniform(-14, 14), -1.2); tuft(M, "q_chest" if j < 3 else "q_spine", p, nz(n * 0.8 + V(0, 0, 0.9)), n, 11, 7.5, "lockw" if j < 3 else "lock", curl=0.1, nv=3)
    else:
        for r_, (s0, n0) in enumerate(((P.L - 1.5, 16), (k[6] + 5, 17), (k[6] - 3, 18))):
            for j in range(n0): a_ = 360 * (j + 0.5 * (r_ % 2)) / n0; p, n = on_surface(T, s0, a_, -1.4); d = T.path.at(s0)[1][0]; tuft(M, "mane", p, nz(n * 0.24 - d * 1.0 + V(0, -0.25, 0)), n, 15 * rn.uniform(0.85, 1.15), 8.2, "lockw", h=0.26, curl=0.05, nv=3)
    evo_parts(M, sp, H, None, 1.0); M.bake_ao(0.75, 16); return M

NAMES = [f"{sp}_{f}" for sp in ("leao", "lobo", "tigre") for f in ("fera", "rei", "real")]
def write_beast(name, geo, im):
    """grava geometria (JSON compacto) e textura indexada; alfa 80 = olhos/gemas que brilham (material entity_emissive_alpha)"""
    import json; from PIL import Image
    A = np.asarray(im.convert("RGBA")).copy(); eye = (A[..., 3] > 8) & (A[..., 3] < 250); rgb = A[..., :3]; out = np.zeros(A.shape[:2], np.uint8); pal, al = [], []
    for m, n, a in ((~eye, 232, 255), (eye, 24, 80)):
        if not m.any(): continue
        k = Image.fromarray(rgb[m].reshape(1, -1, 3), "RGB").quantize(n, method=Image.MEDIANCUT, kmeans=2, dither=Image.Dither.NONE); p = k.getpalette()[:n * 3]; p += [0] * (n * 3 - len(p)); out[m] = np.asarray(k).reshape(-1) + len(al); pal += p; al += [a] * n
    P = Image.fromarray(out, "P"); P.putpalette(pal); g = os.path.join(RP, "models/entity", f"etheria_mesh_beast_{name}.geo.json"); t = os.path.join(RP, "textures/entity", f"etheria_mesh_beast_{name}.png")
    open(g, "w").write(json.dumps(geo, separators=(",", ":")) + "\n"); P.save(t, optimize=True, transparency=bytes(al)); return f"geo {os.path.getsize(g) // 1024} KB, textura {os.path.getsize(t) // 1024} KB"
def save(name):
    M, geo, im = make(*name.split("_")); return name, M.nquads(), "quads", write_beast(name, geo, im)
if __name__ == "__main__":
    from multiprocessing import Pool
    with Pool(4) as P:
        for r in P.imap(save, sys.argv[1:] or NAMES): print(*r)
