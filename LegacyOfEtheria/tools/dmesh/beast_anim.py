"""Animações das feras em malha: marcha calculada por cinemática inversa (o pé fica PARADO no chão enquanto apoia; fase = distância andada, como nas
pernas do jogo), galope do quadrúpede, parado, salto, espreita, golpe e transformação. Tudo vira Molang simples (somas de cossenos).
  gait(...)  -> por modelo (9)       life/air/sneak/attack/transition -> por tipo de corpo.   python3 tools/dmesh/beast_anim.py  confere o deslize."""
import json, math, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
from dragon_kit import M_bed
RP = os.path.join(os.path.dirname(os.path.dirname(HERE)), "LegacyOfEtheria_RP")
SP, FM = ("leao", "lobo", "tigre"), ("fera", "rei", "real")
QUAD = {("lobo", "real"), ("tigre", "real")}; HUM = {("leao", "real")}
P38 = 38.17                                              # graus por unidade de modified_distance_moved (jogo)
CYC = 2.5 * 16                                           # px do mundo por ciclo completo (andar 2,36 blocos, correr 2,65)
T = "query.anim_time"; S = "math.min(query.modified_move_speed, 1)"; G = "math.min(query.modified_move_speed * 3, 1)"
def R2(a):                                               # rotação X do Bedrock no plano (y, z): + leva a perna para trás
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); return np.array([[c, s], [-s, c]])
assert np.allclose((M_bed(30, 0, 0) @ np.array([0, -1, 0]))[1:], R2(30) @ np.array([-1, 0])), "sinal da rotação X"
YS = 1 if (M_bed(0, 10, 0) @ np.array([1, 0, 0]))[2] < 0 else -1     # sinal de Y que leva o lado esquerdo (+X) para a frente
ang = lambda v: math.degrees(math.atan2(v[1], -v[0]))    # ângulo de um vetor (y, z): 0 = para baixo, + = para trás
def wrap(a): return (a + 180) % 360 - 180

# ------------------------------------------------------------------ séries
def fourier(y, n=3, w=None):
    N = len(y); t = np.arange(N) / N * 2 * math.pi; A = np.column_stack([np.ones(N)] + [f(k * t) for k in range(1, n + 1) for f in (np.cos, np.sin)]); W = np.ones(N) if w is None else np.sqrt(w)
    c = np.linalg.lstsq(A * W[:, None], np.asarray(y) * W, rcond=None)[0]; return c, A @ c
def expr(c, lead=G, tol=0.12, shift=0.0):
    """a0 + soma de amplitudes A_k * cos(k * fase - d_k)"""
    out = [] if abs(c[0]) < tol else [f"{c[0]:.2f}"]
    for k in range(1, (len(c) - 1) // 2 + 1):
        a, b = c[2 * k - 1], c[2 * k]; A = math.hypot(a, b)
        if A < tol: continue
        d = math.degrees(math.atan2(b, a)); d = wrap(d); out.append(f"{A:.2f} * math.cos({T} * {P38 * k:.2f}{'' if abs(d) < 0.05 else (' - ' if d > 0 else ' + ') + f'{abs(d):.1f}'})")
    return 0 if not out else f"{lead} * ({' + '.join(out)})".replace("+ -", "- ")

# ------------------------------------------------------------------ cinemática inversa
def ik(J, hip, pitch, ankle, meta, foot):
    """J: [quadril, joelho, jarrete, tornozelo] em repouso (y, z). Devolve as rotações locais [coxa, canela, metatarso, pé]"""
    v1, v2, v3 = J[1] - J[0], J[2] - J[1], J[3] - J[2]; hock = ankle - R2(meta) @ v3; d = hock - hip; L1, L2 = np.linalg.norm(v1), np.linalg.norm(v2); D = float(np.clip(np.linalg.norm(d), abs(L1 - L2) + 0.1, (L1 + L2) * 0.998)); u = d / np.linalg.norm(d)
    a = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D); h = math.sqrt(max(0, L1 ** 2 - a ** 2)); n = np.array([-u[1], u[0]]); r0 = J[2] - J[0]; side = np.sign(r0[0] * v1[1] - r0[1] * v1[0]) or 1; k = u * a + n * h * (side * np.sign(u[0] * n[1] - u[1] * n[0]))
    t1 = wrap(ang(k) - ang(v1)); t2 = wrap(ang(u * D - k) - ang(v2)); return [t1 - pitch, wrap(t2 - t1), wrap(meta - t2), foot - meta]

def step(u, A, lift, beta, z0, y0, meta, toe):
    """u: fase 0..1 (0 = pé toca o chão à frente). Devolve tornozelo (y, z), giro do metatarso e do pé"""
    if u < beta:
        s = u / beta; h = max(0.0, (s - 0.80) / 0.20); return np.array([y0 + 2.3 * h * h, z0 - A + 2 * A * s]), meta[0] * (s - 0.5) * 2 + meta[1] * h, toe[0] * h * h
    s = (u - beta) / (1 - beta); e = s - 0.55 * math.sin(2 * math.pi * s) / (2 * math.pi); b = math.sin(math.pi * s); return np.array([y0 + lift * b ** 0.9 + 2.3 * (1 - s) ** 3, z0 + A - 2 * A * e]), (meta[1] + meta[0]) * (1 - s) ** 2 + meta[2] * b - meta[0] * s * s, toe[0] * (1 - s) ** 1.5 + toe[1] * math.sin(math.pi * min(1, s * 1.05)) * 0.6 - toe[2] * s ** 3 * (1 - s) * 6

N = 72
class Model:
    def __init__(self, sp, form, geo=None):
        self.sp, self.form, self.quad, self.hum = sp, form, (sp, form) in QUAD, (sp, form) in HUM; geo = geo or json.load(open(os.path.join(RP, f"models/entity/etheria_mesh_beast_{sp}_{form}.geo.json"))); self.piv = {b["name"]: np.array(b["pivot"], float) for b in geo["minecraft:geometry"][0]["bones"]}
        self.scale = SCALE[sp][form]; self.par = {b["name"]: b.get("parent") for b in geo["minecraft:geometry"][0]["bones"]}
    def j(self, *n): return [self.piv[x][1:] for x in n]
    def leg(self, l, fore=False): return self.j(*( (f"qf_{l}", f"qf2_{l}", f"qf3_{l}", f"qf4_{l}") if fore else (f"qh_{l}", f"qh2_{l}", f"qh3_{l}", f"qh4_{l}") if self.quad else (f"lg_{l}", f"leg2_{l}", f"leg3_{l}", f"foot_{l}")))
    def bones(self, l, fore=False): return (f"qf_{l}", f"qf2_{l}", f"qf3_{l}", f"qf4_{l}") if fore else (f"qh_{l}", f"qh2_{l}", f"qh3_{l}", f"qh4_{l}") if self.quad else (f"lg_{l}", f"leg2_{l}", f"leg3_{l}", f"foot_{l}")
SCALE = dict(leao=dict(fera=1.129, rei=1.197, real=1.344), lobo=dict(fera=1.184, rei=1.332, real=1.445), tigre=dict(fera=1.109, rei=1.19, real=1.318))

def fk(m, chain, rots, root):
    """posição e inclinação do ponto final de uma cadeia do tronco (rots em graus por osso)"""
    p = np.array([root, 0.0]); a = 0.0; prev = np.zeros(2)
    for b in chain: v = m.piv[b][1:]; p = p + R2(a) @ (v - prev); prev = v; a += rots.get(b, 0)
    return p, a, prev

def legs(m, beta, phases, lift, drop, bob, body, meta, toe, stride=CYC, harm=3, lead=G, check=None):
    """resolve as pernas de um passo completo. phases: {(l, fore): fase}; body(ph) -> {osso do tronco: graus}; devolve {osso: expressão}"""
    out = {}; A = beta * stride / 2 / m.scale; ph = np.arange(N) / N; slip = 0
    for (l, fore), p0 in phases.items():
        J = m.leg(l, fore); ch = [] if not m.quad else (["q_hips", "q_spine", "q_chest"] if fore else ["q_hips"]); rows = []; w = []
        for q in ph:
            rb = body(q); r = -drop + bob(q); base, a, prev = fk(m, ch, rb, r); hip = base + R2(a) @ (J[0] - prev); u = (q - p0) % 1.0; kk = 1 if fore else 0
            an, me, fo = step(u, A, lift[kk], beta, J[3][1], J[3][0], meta[kk], toe[kk]); rows.append(ik(J, hip, a, an, me, fo)); w.append(3.0 if u < beta else 1.0)
        rows = np.array(rows); w = np.array(w); fits = []
        for i, b in enumerate(m.bones(l, fore)):
            c, y = fourier(np.unwrap(np.radians(rows[:, i])) * 180 / math.pi, harm, w); out[b] = {"rotation": [expr(c, lead), 0, 0]}; fits.append(y)
        for k, q in enumerate(ph):                        # confere: deslize do pé no apoio com as séries ajustadas
            u = (q - p0) % 1.0
            if 0.06 * 1 < u < beta * 0.80:
                rb = body(q); base, a, prev = fk(m, ch, rb, -drop + bob(q)); p = base + R2(a) @ (J[0] - prev); aa = a
                for i in range(3): aa += fits[i][k]; p = p + R2(aa) @ (J[i + 1] - J[i])
                s = u / beta; slip = max(slip, abs(p[1] - (J[3][1] - A + 2 * A * s)), abs(p[0] - J[3][0]))
    if check is not None: check.append((m.sp, m.form, round(slip * m.scale, 2)))
    return out

def cs(a, k=1, d=0, lead=G): return f"{lead} * {a} * math.cos({T} * {P38 * k:.2f}{'' if not d else (' - ' if d > 0 else ' + ') + str(abs(d))})"
def anim(b, dist=False):
    a = {"loop": True, "animation_length": 3600}
    if dist: a["anim_time_update"] = "query.modified_distance_moved"
    a["bones"] = b; return a

def gait_biped(m, check=None):
    k = m.piv["lg_l"][1] / 59.0; ty = {"lobo": 1.15, "tigre": 0.9, "leao": 1.0}[m.sp]; B = 1.6 * k * ty; dr = (4.6 if not m.hum else 2.6) * k
    b = legs(m, 0.5, {("l", False): 0.0, ("r", False): 0.5}, [(15 if not m.hum else 13) * k] * 2, dr, lambda q: B * math.cos(4 * math.pi * q), lambda q: {}, [(8, 16, 26) if not m.hum else (4, 26, 34)] * 2, [(34, 30, 12)] * 2, check=check)
    b["root"] = {"position": [cs(round(0.5 * k * ty, 2), 1, 90), f"{G} * ({-dr:.2f} + {B:.2f} * math.cos({T} * {2 * P38:.2f}))", 0]}; lean = {"lobo": 15, "tigre": 11, "leao": 9}[m.sp] - (3 if m.hum else 0)
    b["waist"] = {"rotation": [f"{S} * {lean * 0.35:.1f}", cs(6 * YS), cs(2.5, 1, 90)]}; b["body"] = {"rotation": [f"{S} * {lean * 0.65:.1f} + {G} * 1.8 * math.cos({T} * {2 * P38:.2f} - 40)", cs(-11 * YS), cs(-3, 1, 90)]}
    b["head"] = {"rotation": [f"-{S} * {lean * 0.85:.1f} - {G} * 1.6 * math.cos({T} * {2 * P38:.2f} - 70)", cs(5 * YS), 0]}
    for s, l, L in ((1, "l", "left"), (-1, "r", "right")): b[f"arm2_{l}"] = {"rotation": [f"{G} * ({-8 if m.hum else -20} + {s * 16} * math.cos({T} * {P38} - 25))", 0, 0]}; b[f"hand_{l}"] = {"rotation": [f"{G} * (6 - {s * 12} * math.cos({T} * {P38} - 70))", 0, 0]}
    if "cloth_b" in m.piv: b["cloth_b"] = {"rotation": [f"{G} * (16 + 7 * math.cos({T} * {2 * P38:.2f} - 100))", 0, cs(5, 1, 60)]}; b["cloth_l"] = {"rotation": [f"{G} * (6 - 20 * math.cos({T} * {P38} - 20))", 0, 0]}; b["cloth_r"] = {"rotation": [f"{G} * (6 + 20 * math.cos({T} * {P38} - 20))", 0, 0]}
    return anim(b, True)

def gait_quad(m, gallop=False, check=None):
    k = m.piv["qh_l"][1] / 66.0; cat = m.sp == "tigre"
    if not gallop:                                        # trote: diagonais juntas
        B = 1.7 * k; dr = 3.8 * k; body = lambda q: {"q_hips": 1.6 * math.cos(4 * math.pi * q - 1.2), "q_spine": 0.0, "q_chest": -1.6 * math.cos(4 * math.pi * q - 1.2)}
        b = legs(m, 0.5, {("l", True): 0.0, ("r", False): 0.0, ("r", True): 0.5, ("l", False): 0.5}, [13 * k, 15 * k], dr, lambda q: B * math.cos(4 * math.pi * q), body, [(8, 14, 22), (4, 30, 62)], [(30, 34, 10), (40, 46, 10)], check=check)
        b["root"] = {"position": [cs(round(0.7 * k, 2), 1, 90), f"{G} * ({-dr:.2f} + {B:.2f} * math.cos({T} * {2 * P38:.2f}))", 0]}; e = f"{1.6} * math.cos({T} * {2 * P38:.2f} - 68.8)"; y = 6 if cat else 3.5
        b["q_hips"] = {"rotation": [f"{G} * {e}", cs(-y * YS), cs(3 if cat else 2, 1, 90)]}; b["q_spine"] = {"rotation": [0, cs(y * YS), 0]}; b["q_chest"] = {"rotation": [f"-{G} * {e}", cs(round(y * 0.9, 1) * YS), cs(-4 if cat else -2.5, 1, 90)]}
        b["q_neck"] = {"rotation": [f"{G} * ({5 if cat else 8} + 2.6 * math.cos({T} * {2 * P38:.2f} - 60))", cs(round(-y * 0.9, 1) * YS), 0]}; b["head"] = {"rotation": [f"-{G} * ({4 if cat else 6} + 2 * math.cos({T} * {2 * P38:.2f} - 80))", 0, cs(2 if cat else 1, 1, 90)]}; return anim(b, True)
    F = 11 if cat else 9; body = lambda q: {"q_hips": F * math.cos(2 * math.pi * q - 0.6) + 2, "q_spine": -F * 1.15 * math.cos(2 * math.pi * q - 0.3) - 1, "q_chest": -F * 0.55 * math.cos(2 * math.pi * q - 0.1) - 1}; B = 4.6 * k; dr = 2.0 * k
    # galope: traseiras empurram quase juntas, voo esticado, dianteiras apoiam, voo encolhido
    b = legs(m, 0.34, {("r", False): 0.02, ("l", False): 0.12, ("r", True): 0.50, ("l", True): 0.62}, [19 * k, 22 * k], dr, lambda q: B * math.cos(4 * math.pi * q - 5.2), body, [(12, 24, 34), (6, 38, 80)], [(40, 44, 12), (48, 56, 14)], stride=CYC * 1.28, check=check, lead="1")
    b["root"] = {"position": [0, f"{-dr:.2f} + {B:.2f} * math.cos({T} * {2 * P38:.2f} - {math.degrees(5.2):.1f})", 0]}; c = lambda a, d, o: f"{o} + {a} * math.cos({T} * {P38} - {math.degrees(d):.1f})".replace("+ -", "- ")
    b["q_hips"] = {"rotation": [c(F, 0.6, 2), 0, cs(2, 1, 40, "1")]}; b["q_spine"] = {"rotation": [c(round(-F * 1.15, 2), 0.3, -1), 0, 0]}; b["q_chest"] = {"rotation": [c(round(-F * 0.55, 2), 0.1, -1), 0, cs(-2, 1, 40, "1")]}
    b["q_neck"] = {"rotation": [c(round(F * 0.75, 2), 0.1, 10), 0, 0]}; b["head"] = {"rotation": [c(round(-F * 0.25, 2), 0.4, -9), 0, 0]}; b["ear_l"] = {"rotation": [-22, 0, 0]}; b["ear_r"] = {"rotation": [-22, 0, 0]}
    for i in range(6): b[f"tail{i}"] = {"rotation": [f"{(9 if cat else 12) - 2.4 * i:.1f} + {4 + i} * math.cos({T} * {P38} - {40 + 38 * i})", 0, 0]}
    for x in b.values():
        for ch in x: x[ch] = [v[4:] if isinstance(v, str) and v.startswith("1 * (") and False else v for v in x[ch]]
    return anim(b, True)

# ------------------------------------------------------------------ parado (tempo)
t = lambda a, f, d=0: f"{a} * math.sin({T} * {f}{'' if not d else (' - ' if d > 0 else ' + ') + str(abs(d))})"
FLICK = lambda f, d: f"math.max(0, math.sin({T} * {f} + {d}) - 0.94) * 420"
def life(sp, kind):
    """kind: biped | hum | quad"""
    b = {}; mv = G
    b["jaw"] = {"rotation": [f"4 + {t(2.2, 95)} + {S} * {'9 + 4 * math.sin(%s * 900) * %s' % (T, S) if sp == 'lobo' else '5'}", 0, 0]}
    b["ear_l"] = {"rotation": [f"-{S} * 14", 0, FLICK(41, 0)]}; b["ear_r"] = {"rotation": [f"-{S} * 14", 0, f"-{FLICK(37, 140)}"]}; b["evo"] = {"scale": 1}
    # cauda: onda que caminha da base à ponta
    amp, f, up = {"lobo": (3.0, 150, 7), "tigre": (5.5, 62, 6), "leao": (5.0, 74, 5)}[sp]
    for i in range(6): b[f"tail{i}"] = {"rotation": [f"{t(1.4 + 0.5 * i, round(f * 0.7), 36 * i)} + {S} * {up * (1 - 0.24 * i):.1f}", f"{t(round(amp * (0.7 + 0.32 * i), 1), f, 42 * i)}", 0]}
    if sp == "tigre": b["tail5"]["rotation"][0] = f"{t(9, 88)} + {S} * -4"
    if kind != "quad":
        b["body"] = {"rotation": [f"{t(1.3, 95)}", f"{t(1.6, 31)}", 0]}; b["waist"] = {"rotation": [f"{t(-0.5, 95)}", 0, f"{t(0.7, 31)}"]}; b["head"] = {"rotation": [f"{t(-1.4, 95, 40)}", f"{t(2.4, 23)}", 0]}; b["mane"] = {"rotation": [f"{t(1.5, 95, 50)} - {S} * 4", 0, t(1.0, 60)]}; b["fur_h"] = {"rotation": [f"{t(0.8, 95, 70)}", 0, 0]}
        for s, l, L in ((1, "l", "left"), (-1, "r", "right")): b[f"{L}Arm"] = {"rotation": [t(1.6, 95, 30), 0, t(-1.5 * s, 95, 30)]}; b[f"arm2_{l}"] = {"rotation": [t(-2.4, 95, 60), 0, 0]}; b[f"hand_{l}"] = {"rotation": [t(3, 95, 90), 0, 0]}
        b["cloth_b"] = {"rotation": [f"2 + {t(1.8, 70)}", 0, t(1.2, 48)]}; b["cloth_l"] = {"rotation": [t(1.6, 66, 40), 0, 0]}; b["cloth_r"] = {"rotation": [t(1.6, 66, 90), 0, 0]}
        if kind == "hum":
            b["hair1"] = {"rotation": [f"2 + {t(1.6, 70, 30)} + {S} * 16 + {S} * 3 * math.sin({T} * 420)", 0, t(1.4, 52)]}
            for s, l in ((1, "l"), (-1, "r")):              # asas meio recolhidas respirando no chão
                b[f"wing_{l}0"] = {"rotation": [0, f"{s * -16 * YS} + {t(2.5 * s, 95)}", f"{t(2.2 * s, 95)} + {-14 * s}"]}; b[f"wing_{l}1"] = {"rotation": [0, f"{-10 * s * YS}", f"{t(1.8 * s, 95, 40)} + {-12 * s}"]}; b[f"wing_{l}2"] = {"rotation": [0, f"{-8 * s * YS}", f"{t(2.4 * s, 95, 70)} + {-20 * s}"]}
    else:
        b["q_chest"] = {"rotation": [t(0.9, 95), t(1.0, 27), 0], "scale": [f"1 + 0.012 * math.sin({T} * 95)", f"1 + 0.010 * math.sin({T} * 95)", 1]}; b["q_neck"] = {"rotation": [f"{t(1.6, 95, 40)}", t(3.0, 23), 0]}; b["head"] = {"rotation": [f"{t(-1.4, 95, 60)}", t(3.0, 23, 30), t(1.0, 31)]}; b["mane"] = {"rotation": [t(1.2, 95, 50), 0, 0]}
        for l in ("left", "right"): b[f"{l}Item"] = {"scale": 0}
    return anim(b)

# ------------------------------------------------------------------ poses estáticas por IK (agachar, aterrissar)
def crouch(m, drop, dz=0.0, pitch=None):
    """rotações das pernas com o corpo 'drop' px mais baixo e os pés no lugar"""
    pitch = pitch or {}; out = {}
    for l in "lr":
        for fore in ((False, True) if m.quad else (False,)):
            J = m.leg(l, fore); ch = [] if not m.quad else (["q_hips", "q_spine", "q_chest"] if fore else ["q_hips"]); base, a, prev = fk(m, ch, pitch, -drop); hip = base + R2(a) @ (J[0] - prev) + np.array([0, dz]); r = ik(J, hip, a, J[3], 0 if fore else min(24, drop * 5), 0)
            for bn, v in zip(m.bones(l, fore), r): out[bn] = round(v, 1)
    return out
def pose_anim(rot, pos=None, extra=None):
    b = {k: {"rotation": [v, 0, 0] if np.isscalar(v) or isinstance(v, str) else v} for k, v in rot.items()}
    for k, v in (pos or {}).items(): b.setdefault(k, {})["position"] = v
    for k, v in (extra or {}).items(): b.setdefault(k, {}).update(v)
    return anim(b)
def sneak(m):
    if m.quad:
        k = m.piv["qh_l"][1] / 66.0; d = 15 * k; pt = {"q_hips": -3, "q_chest": 5}; r = crouch(m, d, pitch=pt); r.update({"q_hips": -3, "q_chest": 5, "q_neck": 24, "head": -20, "ear_l": -25, "ear_r": -25, "tail0": 14, "tail3": -8}); return pose_anim(r, {"root": [0, round(-d, 2), 0]})
    k = m.piv["lg_l"][1] / 59.0; d = 11 * k; r = crouch(m, d, dz=1.5 * k); r.update({"head": -14, "arm2_l": -26, "arm2_r": -26, "tail0": 12, "waist": 5}); return pose_anim(r, {"root": [0, round(-d, 2), round(1.5 * k, 2)]})
def air(kind, sp):
    if kind == "quad": return pose_anim({"q_hips": -6, "q_spine": -5, "q_chest": -7, "q_neck": 10, "head": 2, "jaw": 8, "qf_l": -52, "qf2_l": 26, "qf3_l": 12, "qf4_l": 24, "qf_r": -38, "qf2_r": 14, "qf3_r": 26, "qf4_r": 28, "qh_l": 46, "qh2_l": -14, "qh3_l": 26, "qh4_l": 34, "qh_r": 34, "qh2_r": -4, "qh3_r": 22, "qh4_r": 30, "tail0": 16, "tail2": -6, "ear_l": -16, "ear_r": -16})
    r = {"lg_l": -38, "leg2_l": 46, "leg3_l": -16, "foot_l": 26, "lg_r": 6, "leg2_r": 34, "leg3_r": 4, "foot_r": 30, "body": 8, "head": -8, "jaw": 8, "tail0": 18, "tail1": 6, "arm2_l": -30, "arm2_r": -30, "leftArm": [-22, 0, -26], "rightArm": [-22, 0, 26], "mane": -7}
    r.update({"cloth_b": 38, "cloth_l": -18, "cloth_r": 10})
    if kind != "hum": return pose_anim(r)
    r.update({"lg_l": 14, "leg2_l": 22, "leg3_l": 6, "foot_l": 34, "lg_r": 4, "leg2_r": 40, "leg3_r": 6, "foot_r": 34, "body": 16, "waist": 8, "head": -20, "hair1": f"26 + 5 * math.sin({T} * 330)", "leftArm": [6, 0, -24], "rightArm": [6, 0, 24]}); b = pose_anim(r)["bones"]; w = 300; fl = "(query.property('etheria:fly') == 3 ? 0.22 : 1)"      # planando: asas abertas, quase sem bater
    for s, l in ((1, "l"), (-1, "r")):                      # batida de asa: ombro puxa, cotovelo e punho atrasam
        b[f"wing_{l}0"] = {"rotation": [f"-10 + 9 * math.cos({T} * {w})", f"{18 * s * YS}", f"{20 * s} + {-34 * s} * {fl} * math.sin({T} * {w})"]}; b[f"wing_{l}1"] = {"rotation": [0, f"{8 * s * YS}", f"{8 * s} + {-20 * s} * {fl} * math.sin({T} * {w} - 48)"]}; b[f"wing_{l}2"] = {"rotation": [0, f"{6 * s * YS}", f"{12 * s} + {-24 * s} * {fl} * math.sin({T} * {w} - 92)"]}
    b["root"] = {"position": [0, f"1.2 * {fl} * math.sin({T} * {w} - 60)", 0]}; return anim(b)

# ------------------------------------------------------------------ golpe (0,4 s) e transformação
def kf(*pts): return {str(round(float(a), 3)): [round(float(x), 2) for x in (v if isinstance(v, (list, tuple)) else (v, 0, 0))] for a, v in pts}
def ks(*pts): return {str(round(float(a), 3)): [round(float(x), 3) for x in (v if isinstance(v, (list, tuple)) else (v, v, v))] for a, v in pts}
def attack(kind, sp):
    z = 0.0
    if kind == "quad":                                     # bote: encolhe, salta de peito aberto, patada e mordida
        b = {"jaw": kf((0, 0), (0.08, 40), (0.18, 44), (0.24, 0), (0.4, 0)), "q_neck": kf((0, 0), (0.07, -14), (0.2, 24), (0.4, 0)), "head": kf((0, 0), (0.07, -12), (0.2, 4), (0.4, 0)), "q_chest": kf((0, 0), (0.1, (-13, 0, 0)), (0.22, (5, 0, 0)), (0.4, 0)), "q_spine": kf((0, 0), (0.1, -6), (0.22, 3), (0.4, 0)), "q_hips": kf((0, 0), (0.1, -5), (0.4, 0)),
             "qf_r": kf((0, 0), (0.09, (-62, 0, 16)), (0.2, (-26, 0, -18)), (0.4, 0)), "qf2_r": kf((0, 0), (0.09, -34), (0.17, 10), (0.4, 0)), "qf3_r": kf((0, 0), (0.09, 40), (0.17, -12), (0.4, 0)), "qf4_r": kf((0, 0), (0.09, -30), (0.17, 22), (0.4, 0)), "qf_l": kf((0, 0), (0.1, 14), (0.4, 0)), "qh_l": kf((0, 0), (0.1, 9), (0.4, 0)), "qh_r": kf((0, 0), (0.1, 9), (0.4, 0)), "tail0": kf((0, 0), (0.1, -16), (0.25, 12), (0.4, 0)), "claws_r": None}
        b = {k: {"rotation": v} for k, v in b.items() if v}; b["root"] = {"position": ks((0, 0.0), (0.1, (0, 0.8, -1.5)), (0.2, (0, 0.3, -4.0)), (0.4, 0.0))}; return {"animation_length": 0.4, "bones": b}
    a = {"jaw": kf((0, 0), (0.1, 34 if sp == "lobo" else 26), (0.2, 4), (0.4, 0)), "head": kf((0, 0), (0.09, -16), (0.2, 7), (0.4, 0)), "waist": kf((0, 0), (0.08, (-4, 10 * YS, 0)), (0.2, (8, -12 * YS, 0)), (0.4, 0)), "body": kf((0, 0), (0.08, (-7, 12 * YS, 0)), (0.2, (13, -16 * YS, 0)), (0.4, 0)), "arm2_r": kf((0, 0), (0.08, -52), (0.18, 16), (0.4, 0)), "hand_r": kf((0, 0), (0.08, -28), (0.18, 26), (0.4, 0)), "rightArm": kf((0, 0), (0.08, (-24, 0, 26)), (0.18, (-6, 0, -12)), (0.4, 0)), "leftArm": kf((0, 0), (0.1, (14, 0, -16)), (0.4, 0)), "tail0": kf((0, 0), (0.12, (0, 16, 0)), (0.26, (0, -14, 0)), (0.4, 0)), "lg_l": kf((0, 0), (0.12, -9), (0.4, 0)), "leg2_l": kf((0, 0), (0.12, 11), (0.4, 0)), "lg_r": kf((0, 0), (0.12, 7), (0.4, 0))}
    if sp == "tigre": a["leftArm"] = kf((0, 0), (0.12, (-10, 0, -10)), (0.22, (-92, 0, -26)), (0.31, (-30, 0, 14)), (0.4, 0)); a["arm2_l"] = kf((0, 0), (0.2, -44), (0.3, 14), (0.4, 0))
    if sp == "lobo": a["leftArm"] = kf((0, 0), (0.1, (-46, 0, -18)), (0.2, (-30, 0, 10)), (0.4, 0)); a["arm2_l"] = kf((0, 0), (0.1, -34), (0.4, 0)); a["head"] = kf((0, 0), (0.09, -24), (0.2, 14), (0.4, 0))
    if kind == "hum":
        for s, l in ((1, "l"), (-1, "r")): a[f"wing_{l}0"] = kf((0, 0), (0.08, (0, 0, 16 * s)), (0.2, (0, 10 * s * YS, -20 * s)), (0.4, 0)); a[f"wing_{l}2"] = kf((0, 0), (0.1, (0, 0, 12 * s)), (0.24, (0, 0, -16 * s)), (0.4, 0))
    return {"animation_length": 0.4, "bones": {k: {"rotation": v} for k, v in a.items()}}

FEAT = {"ear_l": 0.35, "ear_r": 0.40, "claws_l": 0.45, "claws_r": 0.50, "toes_l": 0.55, "toes_r": 0.55, "snout": 0.75, "fur_h": 0.85, "tail0": 0.90, "fur": 1.0, "mane": 1.2, "hair1": 1.0}
def transition(kind, L, M, B, Q, RQ):
    """B/Q: poses agachadas (graus) do bípede e do quadrúpede. Uma animação serve às 9 formas (osso que não existe no modelo é ignorado)"""
    R, X, Sc = {}, {}, {}; two = ((1, "l", "left"), (-1, "r", "right"))
    if kind in ("grow", "evo", "wake", "up"):
        e = {"grow": 1.0, "evo": 1.25, "wake": 0.95, "up": 0.72}[kind]; s0 = 0.55 if kind == "up" else 0.0; r0 = 0.86 if kind == "up" else 0.72
        for bn, a in FEAT.items(): z = max(s0 * (0.6 if bn in ("mane", "hair1") else 1), {"snout": 0.5, "fur_h": 0.45, "fur": 0.4, "mane": 0.35, "claws_l": 0.3, "claws_r": 0.3, "toes_l": 0.4, "toes_r": 0.4, "hair1": 0.12, "ear_l": 0.1, "ear_r": 0.1}.get(bn, 0.05)); Sc[bn] = ks((0, z), (a * e, z), (a * e + 0.40, 1.16), (a * e + 0.58, 0.97), (a * e + 0.72, 1))
        c1, c2 = 0.42 * e, 1.05 * e; hit = M - 0.42                                                           # c1: dobra de dor; hit: pisa/cai; M: rugido
        Sc["root"] = ks((0, r0), (c1, r0 * 0.96), (c1 + 0.28, r0 * 1.05), (c1 + 0.42, r0), (c2, 0.88), (c2 + 0.2, 0.86), (M - 0.12, 0.98), (M + 0.06, 1.07), (M + 0.35, 1), (L, 1)); X["root"] = kf((0, (0, 0, 0)), (c1, (0, -B["_d"], 0)), (c2, (0, -B["_d"] * 0.7, 0)), (hit, (0, -B["_d"] * 1.15, 0)), (M - 0.08, (0, 0.6, 0)), (M + 0.3, (0, 0.3, 0)), (M + 0.55, (0, 0, 0)), (L, (0, 0, 0)))
        R["body"] = kf((0, -8), (c1, 30), (c1 + 0.2, 24), (c1 + 0.4, 33), (c2, 20), (hit, 34), (M - 0.05, -24), (M + 0.12, -28), (M + 0.55, -20), (L, 0)); R["waist"] = kf((0, 0), (c1, 14), (c2, 8), (hit, 14), (M, -6), (L, 0)); R["head"] = kf((0, 0), (c1, 26), (c1 + 0.22, (14, 12, 0)), (c1 + 0.44, (24, -12, 0)), (c2, 12), (hit, 30), (M, -34), (M + 0.55, -28), (L, 0)); R["jaw"] = kf((0, 0), (c1, 14), (c2, 6), (hit, 3), (M, 40), (M + 0.2, 34), (M + 0.35, 42), (M + 0.6, 34), (L, 0))
        for s, l, n in two:
            R[f"{n}Arm"] = kf((0, (0, 0, 0)), (c1, (-46, s * 16, s * 24)), (c1 + 0.4, (-54, s * 18, s * 28)), (c2, (-20, 0, -s * 6)), (hit, (-34, 0, s * 18)), (M, (26, 0, -s * 62)), (M + 0.5, (18, 0, -s * 54)), (L, (0, 0, 0))); R[f"arm2_{l}"] = kf((0, 0), (c1, -62), (c1 + 0.4, -72), (c2, -24), (hit, -58), (M, -30), (M + 0.5, -36), (L, 0)); R[f"hand_{l}"] = kf((0, 0), (c1, -20), (c2, 10), (M, -34), (M + 0.5, -26), (L, 0))
            for bn in (f"lg_{l}", f"leg2_{l}", f"leg3_{l}", f"foot_{l}"): R[bn] = kf((0, 0), (c1, B[bn]), (c2, B[bn] * 0.7), (hit, B[bn] * 1.15), (M - 0.08, 0), (L, 0))
            W = 0.0 if kind != "up" else 0.3; Sc[f"wing_{l}0"] = ks((0, W), (0.95 * e, W), (1.35 * e, 0.7), (M - 0.15, 0.92), (M + 0.05, 1.08), (M + 0.3, 1), (L, 1)); R[f"wing_{l}0"] = kf((0, (0, -50 * s * YS, -50 * s)), (hit, (0, -46 * s * YS, -44 * s)), (M, (0, 24 * s * YS, 34 * s)), (M + 0.32, (0, 10 * s * YS, -26 * s)), (M + 0.66, (0, 14 * s * YS, 20 * s)), (L, 0)); R[f"wing_{l}1"] = kf((0, (0, 0, -40 * s)), (hit, (0, 0, -40 * s)), (M + 0.05, (0, 0, 20 * s)), (M + 0.38, (0, 0, -18 * s)), (M + 0.72, (0, 0, 14 * s)), (L, 0)); R[f"wing_{l}2"] = kf((0, (0, 0, -60 * s)), (hit, (0, 0, -60 * s)), (M + 0.1, (0, 0, 30 * s)), (M + 0.45, (0, 0, -22 * s)), (M + 0.8, (0, 0, 16 * s)), (L, 0))
        # quadrúpede: nasce em pé como gente, cai nas quatro patas (hit), encolhe e ruge
        up = 58; R["q_hips"] = kf((0, -up), (c1, -up + 14), (c2, -up + 2), (hit - 0.18, -up - 4), (hit, 6), (hit + 0.14, 2), (M, RQ["q_hips"]), (M + 0.5, RQ["q_hips"]), (L, 0)); R["q_spine"] = kf((0, 6), (c1, 16), (c2, 6), (hit - 0.18, -8), (hit, 7), (M, RQ["q_spine"]), (M + 0.5, RQ["q_spine"]), (L, 0)); R["q_chest"] = kf((0, 6), (c1, 20), (c2, 4), (hit - 0.18, -8), (hit, 8), (M, RQ["q_chest"]), (M + 0.5, RQ["q_chest"]), (L, 0)); R["q_neck"] = kf((0, 26), (c1, 40), (c2, 20), (hit, 20), (M, -32), (M + 0.5, -26), (L, 0))
        for s, l, n in two:
            R[f"qh_{l}"] = kf((0, up - 14), (c1, up - 34), (c2, up - 16), (hit - 0.18, up + 6), (hit, Q[f"qh_{l}"] - 6), (hit + 0.14, Q[f"qh_{l}"]), (M, RQ[f"qh_{l}"]), (M + 0.5, RQ[f"qh_{l}"]), (L, 0)); R[f"qh2_{l}"] = kf((0, -8), (c1, 24), (c2, -4), (hit - 0.18, -14), (hit + 0.05, Q[f"qh2_{l}"]), (M, RQ[f"qh2_{l}"]), (M + 0.5, RQ[f"qh2_{l}"]), (L, 0)); R[f"qh3_{l}"] = kf((0, 18), (c1, 6), (c2, 14), (hit, Q[f"qh3_{l}"]), (M, RQ[f"qh3_{l}"]), (M + 0.5, RQ[f"qh3_{l}"]), (L, 0)); R[f"qh4_{l}"] = kf((0, 4), (c1, 4), (c2, 4), (hit, Q[f"qh4_{l}"]), (M, RQ[f"qh4_{l}"]), (M + 0.5, RQ[f"qh4_{l}"]), (L, 0))
            R[f"qf_{l}"] = kf((0, (30, 0, -s * 8)), (c1, (-22, 0, s * 8)), (c2, (20, 0, -s * 14)), (hit - 0.18, (-44, 0, -s * 10)), (hit, (Q[f"qf_{l}"] - 14, 0, 0)), (hit + 0.14, Q[f"qf_{l}"]), (M, RQ[f"qf_{l}"]), (M + 0.5, RQ[f"qf_{l}"]), (L, 0)); R[f"qf2_{l}"] = kf((0, -40), (c1, -74), (c2, -46), (hit - 0.18, -22), (hit + 0.05, Q[f"qf2_{l}"]), (M, RQ[f"qf2_{l}"]), (M + 0.5, RQ[f"qf2_{l}"]), (L, 0)); R[f"qf3_{l}"] = kf((0, 20), (c1, 40), (hit - 0.18, 10), (hit, Q[f"qf3_{l}"]), (M, RQ[f"qf3_{l}"]), (M + 0.5, RQ[f"qf3_{l}"]), (L, 0)); R[f"qf4_{l}"] = kf((0, 20), (c2, 30), (hit, Q[f"qf4_{l}"]), (M, RQ[f"qf4_{l}"]), (M + 0.5, RQ[f"qf4_{l}"]), (L, 0))
        R["tail0"] = kf((0, 20), (c2, 10), (hit, -14), (M, 26), (L, 0))
    else:
        tired = kind == "tired"; h = 0.45 * L
        for bn in FEAT: a = 0.08 + 0.42 * (1 - FEAT[bn] / 1.2); Sc[bn] = ks((0, 1), (a * L, 1), (a * L + 0.30 * L, 0.03), (L, 0.03))
        Sc["root"] = ks((0, 1), (0.25 * L, 1.02), (h, 0.92), (0.9 * L, 0.74), (L, 0.74)); X["root"] = kf((0, (0, 0, 0)), (h, (0, -B["_d"] * (1.2 if tired else 0.8), 0)), (0.9 * L, (0, 0, 0)), (L, (0, 0, 0))); q = 1.0 if tired else 0.6
        R["body"] = kf((0, 0), (h, 36 * q), (0.65 * L, 30 * q), (L, -8)); R["waist"] = kf((0, 0), (h, 12 * q), (L, 0)); R["head"] = kf((0, 0), (h, 28 * q), (0.65 * L, (18 * q, 10, 0)), (L, 0)); R["jaw"] = kf((0, 0), (0.3 * L, 18 * q), (0.7 * L, 8), (L, 0)); up = 58
        R["q_hips"] = kf((0, 0), (0.22 * L, 6), (h, -30), (0.85 * L, -up), (L, -up)); R["q_spine"] = kf((0, 0), (h, 8), (L, 6)); R["q_chest"] = kf((0, 0), (h, 10), (L, 6)); R["q_neck"] = kf((0, 0), (h, 34), (L, 26)); R["tail0"] = kf((0, 0), (h, -18), (L, 0))
        for s, l, n in two:
            R[f"{n}Arm"] = kf((0, (0, 0, 0)), (h, (-26 if not tired else -10, 0, s * 14)), (L, (0, 0, 0))); R[f"arm2_{l}"] = kf((0, 0), (h, -34 * q), (L, 0)); Sc[f"wing_{l}0"] = ks((0, 1), (0.15 * L, 1), (0.6 * L, 0.05), (L, 0.05)); R[f"wing_{l}0"] = kf((0, (0, 0, 0)), (0.5 * L, (0, -46 * s * YS, -46 * s)), (L, (0, -46 * s * YS, -46 * s))); R[f"wing_{l}2"] = kf((0, (0, 0, 0)), (0.5 * L, (0, 0, -56 * s)), (L, (0, 0, -56 * s)))
            for bn in (f"lg_{l}", f"leg2_{l}", f"leg3_{l}", f"foot_{l}"): R[bn] = kf((0, 0), (h, B[bn] * (1.2 if tired else 0.8)), (0.9 * L, 0), (L, 0))
            R[f"qh_{l}"] = kf((0, 0), (h, 18), (0.85 * L, up - 14), (L, up - 14)); R[f"qh2_{l}"] = kf((0, 0), (h, 10), (L, -8)); R[f"qh3_{l}"] = kf((0, 0), (L, 18)); R[f"qf_{l}"] = kf((0, 0), (h, 10), (L, 30)); R[f"qf2_{l}"] = kf((0, 0), (h, -40), (L, -40)); R[f"qf4_{l}"] = kf((0, 0), (L, 20))
    R["q_tail"] = {a: [round(max(0.0, -0.80 * v[0] - 4), 2), 0, 0] for a, v in R["q_hips"].items()}      # em pé: a cauda se levanta para não entrar no chão
    b = {}
    for D, ch in ((R, "rotation"), (X, "position"), (Sc, "scale")):
        for k, v in D.items(): b.setdefault(k, {})[ch] = v
    return {"loop": "hold_on_last_frame", "animation_length": L, "bones": b}

TR = {1: ("grow", 2.6, 1.9), 2: ("up", 2.2, 1.5), 3: ("back", 1.3, 0), 4: ("evo", 3.2, 2.4), 5: ("wake", 3.4, 2.2), 6: ("tired", 1.6, 0)}
def build(geos=None, check=None):
    """-> {arquivo: json}, [(chave do player.entity, id da animação, tipo, espécie, forma)]"""
    Ms = {(sp, f): Model(sp, f, (geos or {}).get((sp, f))) for sp in SP for f in FM}; H = lambda: {"format_version": "1.10.0", "animations": {}}; F1, F2, F3 = H(), H(), H(); reg = []; I = "animation.etheria.bmesh."
    def add(F, name, a, *r): F["animations"][I + name] = a; reg.append((f"bm_{name}", I + name, *r))
    for sp in SP:
        for f in FM:
            m = Ms[(sp, f)]; add(F1, f"walk_{sp}_{f}", gait_quad(m, check=check) if m.quad else gait_biped(m, check=check), "walk", sp, f)
            if m.quad: add(F1, f"gallop_{sp}_{f}", gait_quad(m, True, check=check), "gallop", sp, f)
    for sp in SP:
        real = "hum" if sp == "leao" else "quad"
        for grp, kind, f in (("b", "biped", "rei"), ("r", real, "real")):
            m = Ms[(sp, f)]; fs = ("fera", "rei") if grp == "b" else ("real",)
            add(F2, f"life_{sp}_{grp}", life(sp, kind), "life", sp, fs); add(F2, f"air_{sp}_{grp}", air(kind, sp), "air", sp, fs); add(F2, f"sneak_{sp}_{grp}", sneak(m), "sneak", sp, fs); add(F2, f"attack_{sp}_{grp}", attack(kind, sp), "attack", sp, fs)
    mb, mq = Ms[("tigre", "rei")], Ms[("tigre", "real")]; kb = mb.piv["lg_l"][1] / 59.0; kq = mq.piv["qh_l"][1] / 66.0; B = crouch(mb, 9 * kb); B["_d"] = 9 * kb; Q = crouch(mq, 11 * kq); rp = {"q_hips": -4, "q_spine": -2, "q_chest": -4}; RQ = {**crouch(mq, -0.6, pitch=rp), **rp}
    for n, (kind, L, M_) in TR.items(): add(F3, f"tr_{kind}", transition(kind, L, M_, B, Q, RQ), "tr", n, None)
    F2["animations"][I + "hide_items"] = {"loop": True, "bones": {b: {"scale": 0} for b in ("leftItem", "rightItem")}}
    return {"etheria_beastmesh_gait.animation.json": F1, "etheria_beastmesh.animation.json": F2, "etheria_beastmesh_tr.animation.json": F3}, reg

if __name__ == "__main__":
    c = []; Fs, reg = build(check=c); print("maior erro do pé no apoio (px do mundo; 16 = 1 bloco):", c)
    for f, j in Fs.items(): s = json.dumps(j, indent=1); print(f, len(s) // 1024, "KB", len(j["animations"]))
