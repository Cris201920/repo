"""Pintura nova da pele dos Dragões Verdadeiros (8.28) — chamada por tools/dragons_ref.py (Shader) e tools/dragon_serpents.py.
Substitui o padrão antigo (manchas voronoi / losangos chapados / recortes da arte, que liam como "pedra") por:
  - escamas IMBRICADAS de verdade: fileiras ao longo do eixo de cada parte, deslocadas meia escama, a escama da frente cobre a base da
    de trás (borda livre para a cauda / para baixo nos membros), cada uma com domo de luz, borda livre clara, contorno escuro fino e a
    sombra que a escama de cima projeta na de baixo;
  - gradiente dorso escuro -> flanco -> barriga clara, barriga em PLACAS transversais sobrepostas (sombra na base, brilho na borda);
  - oclusão ambiente pintada (voxeliza o modelo em repouso: juntas, axilas, base de chifres/espinhos e dobras mais escuras);
  - membranas translúcidas (base escura/opaca -> borda clara/translúcida, nervuras finas ramificadas), chifres com anéis, olhos com íris.
Também: placas (membranas, penas, espinhos, cabelo...) usam UM retângulo do atlas para as duas faces (a de trás com uv_size negativo,
espelhada -> mesma pintura no mesmo ponto) e faces de cubo totalmente escondidas dentro de outro cubo do mesmo osso saem do modelo
(o atlas sobra para mais texels por unidade nas partes visíveis)."""
import math, zlib
import numpy as np
from dragon_kit import hash2, fbm, vnoise, smooth, tube_coords, face_local, face_dims, FACE_N, poly_inside_dist

def lerpc(a, b, t):
    t = np.asarray(t, float)
    return np.asarray(a, float)[None, :] * (1 - t[:, None]) + np.asarray(b, float)[None, :] * t[:, None]

# ==================================================================== preparação da geometria (antes do pack/paint)
TAIL_WARD = ("tail", "limb", "toe", "finger", "whisker")      # s cresce para a ponta/cauda -> borda livre para +s
HEAD_WARD = ("neck", "head", "jaw")                         # s cresce para a cabeça -> borda livre para -s

def orient(g, kind):
    """sentido das escamas por tubo: z['dirk'] = +1 (borda livre para +s) ou -1"""
    for cb in g.cubes:
        z = cb.zone
        if z.get("kind", "box") == "box" and z.get("part") == "eye" and kind == "western": z["dens"] = 3.0
        if z.get("kind") != "tube" or "dirk" in z: continue
        part = z.get("part", "body")
        if kind == "western" and part in ("head", "jaw", "eye", "tooth", "horn"):
            z["dens"] = {"eye": 3.0, "tooth": 1.6}.get(part, 1.7)          # rosto com mais texels
        if part in HEAD_WARD: z["dirk"] = -1.0
        elif part == "body" and kind == "western": z["dirk"] = -1.0 if z["d"][2] < 0.15 else 1.0
        else: z["dirk"] = 1.0

def _inside_any(pts, boxes, margin=0.04):
    ins = np.zeros(len(pts), bool)
    for c, M, h in boxes:
        L = (pts - c) @ M
        ins |= np.all(np.abs(L) < h - margin, axis=1)
    return ins

def cull_hidden(g):
    """tira as faces totalmente cobertas por outro cubo do MESMO osso (não mudam com a animação). Devolve quantas saíram."""
    by = {}
    for cb in g.cubes:
        if cb.zone.get("kind") == "plate" or min(cb.size) < 0.05: continue
        by.setdefault(cb.bone, []).append(cb)
    n = 0
    a = (np.arange(5) + 0.5) / 5; A, B = np.meshgrid(a, a); A = A.ravel(); B = B.ravel()
    for bone, cubes in by.items():
        if len(cubes) < 2: continue
        for cb in cubes:
            others = [(o.c, o.M, np.asarray(o.size) / 2) for o in cubes if o is not cb]
            keep = []
            for f in cb.faces:
                loc = face_local(f, *cb.size, A, B) + np.asarray(FACE_N[f]) * 0.3
                P = cb.c + loc @ cb.M.T
                if _inside_any(P, others).all(): n += 1
                else: keep.append(f)
            cb.faces = keep
    g.cubes = [cb for cb in g.cubes if cb.faces]
    return n

def share_plates(g, skip=("blade2",)):
    """placas: a face 'south' usa o retângulo da 'north' espelhado (marcado em zone['share'])"""
    for cb in g.cubes:
        if cb.zone.get("kind") == "plate" and cb.zone.get("part") not in skip and set(cb.faces) == {"north", "south"}:
            cb.zone["share"] = True

# ==================================================================== oclusão ambiente (voxel)
class AOField:
    def __init__(self, g, res=2.0):
        boxes = [(cb.c, cb.M, np.asarray(cb.size) / 2) for cb in g.cubes if cb.zone.get("kind") != "plate" and min(cb.size) > 0.3]
        corners = np.concatenate([c + (np.array([[sx, sy, sz] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]) * h) @ M.T for c, M, h in boxes])
        self.lo = corners.min(0) - 16; hi = corners.max(0) + 16; self.res = res
        self.n = np.ceil((hi - self.lo) / res).astype(int) + 1
        occ = np.zeros(self.n, np.float32)
        for c, M, h in boxes:
            cs = c + (np.array([[sx, sy, sz] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]) * h) @ M.T
            i0 = np.floor((cs.min(0) - self.lo) / res).astype(int); i1 = np.ceil((cs.max(0) - self.lo) / res).astype(int) + 1
            ax = [np.arange(i0[k], i1[k]) for k in range(3)]
            X, Y, Z = np.meshgrid(*ax, indexing="ij")
            P = np.stack([X, Y, Z], -1).reshape(-1, 3) * res + self.lo
            L = (P - c) @ M
            ins = np.all(np.abs(L) <= h, axis=1).reshape(X.shape)
            sl = occ[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]]
            np.maximum(sl, ins.astype(np.float32), out=sl)
        self.o1 = self._blur(occ, 1); self.o2 = self._blur(occ, 3); self.o3 = self._blur(occ, 6)

    @staticmethod
    def _blur(a, r):
        for ax in range(3):
            c = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(3)]), axis=ax)
            n = a.shape[ax]
            a = (np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax) - np.take(c, np.arange(0, n), axis=ax)) / (2 * r + 1)
        return a

    def _s(self, F, P):
        q = (P - self.lo) / self.res; i = np.clip(np.floor(q).astype(int), 0, self.n - 2); f = np.clip(q - i, 0, 1)
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                    out = out + F[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz] * w
        return out

    def __call__(self, P, N):
        N = np.asarray(N, float); N = N / (np.linalg.norm(N) + 1e-9)
        o = 0.4 * self._s(self.o1, P + N * 3.0) + 0.35 * self._s(self.o2, P + N * 7.5) + 0.25 * self._s(self.o3, P + N * 14.0)
        return np.clip(1.0 - 1.25 * np.maximum(0, o - 0.05), 0.42, 1.0)

# ==================================================================== padrões
def imbricated(u, w, ls, ws, seed=0, lt=1.75, flat=0.32, pointed=0.0):
    """escamas sobrepostas. u ao longo (borda livre para +u), w em volta (arco). Devolve dict:
    x (-1..1 de lado a lado), d (0 base .. 1 ponta), e (0 centro .. 1 contorno), sh (sombra da escama de cima 0..1), cid (0..1)"""
    n = len(u); found = np.zeros(n, bool)
    X = np.zeros(n); D = np.zeros(n); E = np.zeros(n); CID = np.zeros(n); SH = np.zeros(n)
    i = np.floor(u / ls)
    for ro in (-2, -1, 0):
        r = i + ro; off = 0.5 * np.mod(r, 2)
        j = np.round(w / ws - off); wc = (j + off) * ws
        x = (w - wc) / (0.6 * ws); d = (u - r * ls) / (lt * ls)
        dd = np.maximum(0, d - flat) / (1 - flat)
        e = (1 - pointed) * np.sqrt(x * x + dd * dd) + pointed * (np.abs(x) + dd)     # pointed: ponta em losango
        inside = (d >= 0) & (e < 1)
        take = inside & ~found
        X[take] = x[take]; D[take] = d[take]; E[take] = e[take]; CID[take] = hash2(r[take], j[take], seed)
        if ro < 0:   # sombra logo abaixo da borda livre das escamas da fileira de cima (que não cobrem o ponto)
            sh = np.exp(-np.maximum(0, e - 1) / 0.16) * (d > 0.2) * (d < 1.45)
            SH = np.where(~found & ~inside, np.maximum(SH, sh), SH)
        found |= inside
    return dict(x=X, d=D, e=E, sh=SH * (D < 0.75), cid=CID)

def scale_shade(S, col, rimc, gapc, spec=0.18, rim=0.35, gap=0.65, shadow=0.55, dome=0.28):
    """aplica o relevo de uma escama imbricada à cor base"""
    x, d, e, sh = S["x"], S["d"], S["e"], S["sh"]
    h = np.sqrt(np.clip(1 - e * e, 0, 1))                                        # domo
    lit = (1 - dome) + dome * (0.55 * h + 0.45 * smooth(0.15, 0.9, d)) - 0.1 * x  # luz de cima/da frente
    col = col * lit[:, None]
    hl = np.exp(-(((x + 0.28) / 0.35) ** 2 + ((d - 0.7) / 0.2) ** 2)) * spec       # brilho
    col = col + hl[:, None]
    rm = smooth(0.74, 0.93, e) * smooth(0.35, 0.6, d) * rim                       # borda livre clara
    col = col * (1 - rm)[:, None] + rimc[None, :] * rm[:, None]
    gp = smooth(0.93, 1.0, e) * gap                                               # contorno escuro fino
    col = col * (1 - gp)[:, None] + gapc[None, :] * gp[:, None]
    col = col * (1 - shadow * sh)[:, None]                                        # sombra da escama de cima
    return col

def belly_plates(u, w, R, pw, belly, belly2, seam, curv=0.35):
    """placas transversais sobrepostas (borda livre para +u): base na sombra da placa anterior, brilho e sulco na borda livre"""
    k = (u + (np.abs(w) ** 1.6) * curv / max(1.0, R) * 2.0) / pw; f = k - np.floor(k); cid = hash2(np.floor(k), 3, 17)
    col = lerpc(belly2, belly, smooth(0.0, 0.75, f)) * (0.95 + 0.08 * cid)[:, None]
    col = col * (1 - 0.35 * smooth(0.2, 0.0, f))[:, None]                          # sombra da placa de cima
    col = col + 0.07 * np.exp(-((f - 0.82) / 0.08) ** 2)[:, None]                  # brilho perto da borda
    sm_ = smooth(0.92, 1.0, f)
    col = col * (1 - 0.75 * sm_)[:, None] + seam[None, :] * (0.75 * sm_)[:, None]
    # estrias finas transversais (textura de couro)
    col = col * (0.96 + 0.05 * np.cos(k * 2 * math.pi * 4 + fbm(u * 0.4, w * 0.4, 5) * 2))[:, None]
    return col

# ==================================================================== pele (tubos)
def skin(sh, z, P, part):
    p = sh.p; s, ang, r = tube_coords(z, P); R = max(0.6, z["R"]); a = np.abs(ang) / math.pi
    u = s * z.get("dirk", 1.0); w = ang * R
    hk = p.get("head_ws", 0.48)
    ws = p.get("ws", 5.0) * {"head": hk, "jaw": hk, "limb": 0.72, "toe": 0.45, "finger": 0.4, "whisker": 0.4, "neck": 0.85}.get(part, 1.0)
    if part in ("tail", "body", "neck"): ws *= max(0.42, min(1.0, R / p.get("ws_r", 11.0)))
    if part == "limb": ws *= max(0.5, min(1.0, R / 7.0))
    ls = ws * p.get("ls_k", 0.52)
    seed = 7 + zlib.crc32(part.encode()) % 50
    S = imbricated(u, w, ls, ws, seed, pointed=p.get("pointed", 0.0))
    # cor base: dorso -> flanco -> barriga (antes das placas), variação por escama
    t = smooth(p.get("f0", 0.08), p.get("f1", 0.55), a)
    dors, flk = (p.get("limb_dorsal", p["dorsal"]), p.get("limb_flank", p["flank"])) if part in p.get("limb_parts", ("limb", "toe")) else (p["dorsal"], p["flank"])
    base = lerpc(dors, flk, t)
    if "flank2" in p: base = base * (1 - smooth(0.45, 0.75, a))[:, None] + p["flank2"][None, :] * smooth(0.45, 0.75, a)[:, None]
    var = (S["cid"] - 0.5) * p.get("var", 0.14)
    base = base * (1 + var)[:, None]
    if p.get("tipc") is not None:            # ponta da escama com outra cor (reflexo azul elétrico na Veldora)
        tk = smooth(0.45, 0.95, S["d"]) * p.get("tip_k", 0.5) * (0.6 + 0.4 * (1 - t))
        base = base * (1 - tk)[:, None] + p["tipc"][None, :] * tk[:, None]
    # manchas grandes (Veldora: aglomerados de escamas azuis como na arte), por escama inteira (sem voronoi)
    if p.get("patch"):
        cs = p["patch"]; pn = fbm(u / cs, w / cs, 91, 3)
        pm = smooth(p.get("patch_th", 0.55), p.get("patch_th", 0.55) + 0.06, pn) * smooth(0.95, 0.4, a)
        base = base * (1 - pm)[:, None] + lerpc(p["spot"], p["spot2"], S["cid"]) * pm[:, None]
    col = scale_shade(S, base, p.get("rimc", p["flank"] * 1.3), p.get("gapc", p["dorsal"] * 0.35), spec=p.get("spec", 0.12),
                      rim=p.get("rim_k", 0.3), gap=p.get("gap_k", 0.6), shadow=p.get("sh_k", 0.5), dome=p.get("dome", 0.3))
    # barriga em placas
    belly_parts = ("body", "neck", "tail", "jaw") + (("limb",) if "limb_belly_from" in p else ())
    if part in belly_parts and p.get("belly_from", 0.62) < 1:
        b0 = p.get("belly_from", 0.62) + (0.05 if part == "jaw" else 0)
        if part == "limb": b0 = p["limb_belly_from"]
        bm = smooth(b0, b0 + 0.04, a)
        pw = p.get("bplate", 6.0) * (0.45 if part == "jaw" else 1.0) * max(0.45, min(1.15, R / p.get("ws_r", 11.0)))
        bl = belly_plates(u, (math.pi - np.abs(ang)) * R, R, pw, p["belly"], p["belly2"], p["bseam"])
        # lado da placa mais escuro (curva da barriga)
        bl = bl * (0.8 + 0.2 * smooth(b0, 1.0, a))[:, None]
        col = col * (1 - bm[:, None]) + bl * bm[:, None]
        rim = np.exp(-((a - b0 - 0.005) / 0.012) ** 2)
        col = col * (1 - 0.55 * rim)[:, None] + p.get("rim", p["bseam"])[None, :] * (0.55 * rim)[:, None]
    elif part in ("limb", "toe") and p.get("limb_in") is not None:      # face interna dos membros mais clara
        li = smooth(0.55, 0.9, a) * 0.35
        col = col * (1 - li)[:, None] + p["limb_in"][None, :] * li[:, None]
    # crista dorsal escura + leve gradiente de volume (luz de cima)
    col = col * (1 - p.get("ridge", 0.2) * np.exp(-(ang / 0.16) ** 2))[:, None]
    col = col * (1.04 - 0.12 * smooth(0.3, 0.75, a) * (1 - smooth(0.75, 1.0, a)))[:, None]
    return np.clip(col, 0, 1)

def finger(sh, z, P, part):
    """dedos da asa / bigodes: osso fino com gradiente e anéis discretos (nada de raio preto chapado)"""
    p = sh.p; s, ang, r = tube_coords(z, P); a = np.abs(ang) / math.pi
    col = lerpc(p.get("bone0", p["dorsal"]), p.get("bone1", p["flank"]), smooth(0.05, 0.8, a))
    col = col * (0.9 + 0.1 * np.cos(s * 1.3))[:, None]
    col = col + 0.12 * np.exp(-((ang - 0.6) / 0.35) ** 2)[:, None]
    return np.clip(col, 0, 1)

def cone(sh, z, P, part):
    """chifres/garras/dentes/espinhos cônicos: gradiente base->ponta, anéis na base, brilho lateral"""
    p = sh.p; a, b = z.get("tip0"), z.get("tip1")
    if a is None: t = np.zeros(len(P))
    else:
        d = np.asarray(b) - np.asarray(a); t = np.clip(((P - a) @ d) / max(1e-6, d @ d), 0, 1)
    c0, c1 = {"claw": (p["claw0"], p["claw1"]), "nail": (p["claw0"], p["claw1"]), "horn": (p["horn0"], p["horn1"]),
              "tooth": (p["tooth0"], p["tooth1"]), "spikecone": (p["spike0"], p["spike1"])}[part]
    col = lerpc(c0, c1, smooth(0.0, 1.0, t) ** 0.8)
    if "A" in z:
        s_, ang, r_ = tube_coords(z, P)
        col = col * (0.86 + 0.2 * np.exp(-((ang - 0.7) / 0.6) ** 2))[:, None]      # brilho de um lado (volume)
    if part == "horn" and p.get("horn_ring", 1):
        L = np.linalg.norm(np.asarray(b) - np.asarray(a)) if a is not None else 10
        ring = 0.5 + 0.5 * np.cos(t * L * 1.5)
        col = col * (1 - 0.22 * smooth(0.6, 1.0, ring) * (1 - smooth(0.2, 0.75, t)))[:, None]
        col = col * (0.96 + 0.06 * fbm(t * 20, (P[:, 0] + P[:, 2]) * 0.6, 14))[:, None]
    if part in ("claw", "nail"):
        col = col + 0.18 * np.exp(-((t - 0.55) / 0.18) ** 2)[:, None] * (np.exp(-((tube_coords(z, P)[1] - 0.5) / 0.4) ** 2)[:, None] if "A" in z else 1)
    col = col * (1 - 0.35 * smooth(0.12, 0.0, t))[:, None]                          # base mais escura (entra na pele)
    return np.clip(col, 0, 1)

def eye(sh, z, P, loc, face, cb):
    """olho: esclera brilhante (cor clara), íris redonda saturada com fibras, pupila em fenda, reflexo, contorno escuro"""
    p = sh.p; sx, sy, sz = cb.size
    if face in ("east", "west"): u, v, hu, hv = loc[:, 2], loc[:, 1], sz / 2, sy / 2
    elif face in ("north", "south"): u, v, hu, hv = loc[:, 0], loc[:, 1], sx / 2, sy / 2
    else: u, v, hu, hv = loc[:, 0], loc[:, 2], sx / 2, sz / 2
    ri = 0.92 * min(hu, hv)
    ell = np.hypot(u / max(hu, 1e-6), v / max(hv, 1e-6))                        # 1 = contorno do olho
    rr = np.hypot(u, v) / max(ri, 1e-6)                                          # 1 = borda da íris
    col = lerpc(p["eye1"], p["eye0"], smooth(0.2, 1.0, ell) * 0.6)                # esclera
    iris = lerpc(p["eye1"], p["eye0"], smooth(0.0, 0.9, rr)) * (0.85 + 0.15 * np.cos(np.arctan2(v, u) * 11))[:, None]
    im = smooth(1.0, 0.9, rr)
    col = col * (1 - im)[:, None] + iris * im[:, None]
    col = col * (1 - 0.45 * np.exp(-((rr - 1.0) / 0.08) ** 2))[:, None]          # anel escuro da íris
    pupil = smooth(0.2, 0.1, np.abs(u) / max(ri, 1e-6)) * smooth(0.95, 0.75, np.abs(v) / max(ri, 1e-6))
    col = col * (1 - 0.92 * pupil)[:, None]
    col = col + 0.6 * np.exp(-(((u + 0.35 * ri) / (0.18 * ri)) ** 2 + ((v - 0.4 * ri) / (0.18 * ri)) ** 2))[:, None]
    col = col * (1 - 0.8 * smooth(0.82, 1.0, ell))[:, None]
    return np.clip(col, 0, 1)

def membrane(sh, z, P, q, ins, dist):
    """membrana translúcida: base escura/opaca -> borda clara/translúcida, nervuras finas ramificadas"""
    p = sh.p; out = np.ones((len(P), 4))
    root = z["root2"]; d = q - root; rr = np.hypot(d[:, 0], d[:, 1]); ph = np.arctan2(d[:, 1], d[:, 0])
    span = max(1.0, z.get("span", 100.0)); tr = np.clip(rr / span, 0, 1.2)
    ed = smooth(14.0, 0.0, dist)                                                   # perto da borda
    col = lerpc(p["mem0"], p["mem1"], np.clip(smooth(0.0, 0.95, tr) * 0.75 + ed * 0.35, 0, 1))
    # nervuras: principais (para os dedos) + secundárias ramificando (ângulo deformado por ruído, espessura ~1 texel)
    veins = np.zeros(len(P)); va = list(z.get("veins", []))
    if va:
        ang = np.unwrap(np.array(sorted(va)))
        extra = list(np.linspace(ang.min(), ang.max(), 7)[1:-1]) if len(va) > 1 else []
        for k_, a0 in enumerate(list(va) + extra):
            wig = 0.05 * np.sin(rr * 0.09 + k_ * 1.7) + 0.03 * (fbm(rr * 0.03, k_ * 3.1, 37) - 0.5)
            da = np.angle(np.exp(1j * (ph - a0 - wig)))
            wd = 0.45 + rr * 0.004
            main = k_ < len(va)
            veins = np.maximum(veins, np.exp(-((da * rr) / wd) ** 2) * smooth(3, 12, rr) * (0.8 if main else 0.5) * (1 - 0.5 * tr))
            if not main:   # ramos curtos saindo das secundárias
                for br in (0.45, 0.7):
                    rb = br * span; dbr = np.angle(np.exp(1j * (ph - a0 - 0.12 * np.sign(k_ % 2 - 0.5))))
                    veins = np.maximum(veins, np.exp(-((dbr * rr) / wd) ** 2) * smooth(rb, rb + 5, rr) * 0.35)
    cell = fbm(q[:, 0] * 0.09, q[:, 1] * 0.09, 31, 3)
    col = col * (0.93 + 0.1 * cell)[:, None]
    col = col * (1 - 0.5 * veins)[:, None] + p["vein"][None, :] * (0.5 * veins)[:, None]
    rimv = smooth(1.6, 0.2, dist)
    col = col * (1 - 0.35 * rimv)[:, None] + p["vein"][None, :] * (0.35 * rimv)[:, None]
    base_dark = smooth(0.35, 0.0, tr) * 0.25                                       # escurece perto do corpo
    col = col * (1 - base_dark)[:, None]
    ma = p.get("mem_a", 0.8)
    al = np.clip(ma + 0.12 - 0.3 * smooth(0.2, 1.0, tr) * (1 - ed * 0.4) + 0.25 * veins + 0.4 * rimv, 0.35, 1.0)
    out[:, :3] = np.clip(col, 0, 1); out[:, 3] = np.where(ins, al, 0.0)
    return out

def plate_volume(col, t, dist, lat, k=0.25):
    """placas de penas/espinhos: base escura (AO), meio cheio, ponta clara; borda escura fina"""
    col = col * (1 - k * smooth(0.25, 0.0, t))[:, None]
    col = col * (1 - 0.4 * smooth(0.9, 0.0, dist))[:, None]
    return col

# ==================================================================== cores/medidas da pele nova por dragão (somadas à paleta antiga)
def C(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
SKIN_PAL = {
    # Veldora: escamas negro-azuladas com reflexo azul elétrico na borda livre, aglomerados de escamas azul-claras (como a arte),
    # barriga cinza-azulada em placas
    "veldora": dict(pattern="scales", dorsal=C("#090e1d"), flank=C("#142040"), flank2=C("#22345e"), tipc=C("#3a78ff"), tip_k=0.38,
                    rimc=C("#8cb8ff"), gapc=C("#020309"), head_ws=0.62, spot=C("#3b5ca6"), spot2=C("#7f9fe0"), patch=16.0, patch_th=0.62,
                    belly=C("#aebbd6"), belly2=C("#6c7c9e"), bseam=C("#151c30"), rim=C("#0a0f1e"), belly_from=0.7,
                    ws=8.0, ws_r=14.0, ls_k=0.5, spec=0.16, rim_k=0.45, gap_k=0.8, sh_k=0.6, dome=0.35, var=0.18, ridge=0.25,
                    bone0=C("#141d36"), bone1=C("#3a4f86"), limb_in=C("#3a4f80"),
                    mem0=C("#22366a"), mem1=C("#86a6de"), vein=C("#121d40"), mem_a=0.86,
                    eye0=C("#2f8cff"), eye1=C("#eaf8ff")),
    "veldanava": dict(pattern="scales", dorsal=C("#1b557f"), flank=C("#3488b8"), flank2=C("#5aaad0"), tipc=C("#86d0ee"), tip_k=0.4,
                      rimc=C("#c4ecfa"), gapc=C("#0a2236"), head_ws=0.6, belly=C("#f4ddcd"), belly2=C("#cfa894"), bseam=C("#7f5a50"), rim=C("#1a4a6c"),
                      ws=7.0, ws_r=14.0, ls_k=0.52, spec=0.16, rim_k=0.4, gap_k=0.75, sh_k=0.55, dome=0.32, var=0.14, ridge=0.2,
                      bone0=C("#1d5a88"), bone1=C("#5aa6cc"), limb_in=C("#6db6d8"),
                      mem0=C("#2f78a8"), mem1=C("#a9d6ee"), vein=C("#1f5a82"), mem_a=0.8),
    # Velgrynd: vermelho carmesim com rede escura (escamas com ponta em losango, contorno forte), barriga creme
    "velgrynd": dict(pattern="scales", dorsal=C("#6a0814"), flank=C("#b81a2a"), flank2=C("#cf2a36"), tipc=C("#ff4a44"), tip_k=0.35,
                     rimc=C("#ff8a78"), gapc=C("#22040b"), belly=C("#f2e6d8"), belly2=C("#d6b8a6"), bseam=C("#9a4650"), rim=C("#3a0610"),
                     ws=5.6, ws_r=11.0, ls_k=0.55, pointed=0.65, spec=0.12, rim_k=0.35, gap_k=0.9, sh_k=0.5, dome=0.3, var=0.12, ridge=0.18,
                     limb_belly_from=0.22),
    # Velzard: armadura branco-lilás em placas em V (escamas grandes com ponta de losango), sombras lilases, corpo/braços azul-gelo,
    # contorno escuro forte como a arte cel-shaded
    "velzard": dict(pattern="scales", dorsal=C("#f4f2fc"), flank=C("#d6cfee"), flank2=C("#b4c4ee"), tipc=C("#ffffff"), tip_k=0.3,
                    rimc=C("#ffffff"), gapc=C("#5d5782"), belly=C("#dfe8fb"), belly2=C("#b3c3ec"), bseam=C("#5a5578"), rim=C("#57526d"),
                    belly_from=0.66, ws=13.0, ws_r=10.0, ls_k=0.42, pointed=1.0, spec=0.1, rim_k=0.3, gap_k=0.75, sh_k=0.3, dome=0.12,
                    var=0.05, ridge=0.1, ao_k=0.45, head_ws=0.75, limb_parts=("limb", "toe", "neck"), limb_dorsal=C("#a9c0f2"), limb_flank=C("#d3e2fc"), limb_in=C("#e8f0ff"), f1=0.7),
}
