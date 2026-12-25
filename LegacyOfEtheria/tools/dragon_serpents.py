"""Velgrynd e Velzard em alta qualidade (8.25.4) — chamados por tools/dragons_ref.py (build_velgrynd / build_velzard).
Mesmo kit (tools/dragon_kit.py: Geo.tube/plate, UV por face, pintura 3D) e mesmos nomes de ossos que as animações/controladores/variantes/jogador usam
(rb_root, rb_chest, rb_s0..rb_s{NB-1}, rb_neck*, rb_head, rb_jaw, rb_arms, rb_al0/1/f, rb_ar0/1/f) + ossos novos só animados aqui
(juba/cabelo, bigodes, leque de lâminas, ponta da cauda).
  corpo: 36 ossos x 2 segmentos (72 tubos de seção ~dodecagonal: 3 caixas a 0/30/60 graus), raio por curva suave, sobreposição calculada na dobra
  Velgrynd: focinho oriental longo, mandíbula com dentes, olhos amarelos, 2 chifres grandes curvos + 4 menores, juba vermelha em placas (2 ossos),
            bigodes (4 ossos), cristais do dorso em prisma (2 placas cruzadas), braços com garras pretas, barbatanas na cauda
  Velzard:  rosto de predador com sorriso de dentes (fileiras recortadas), gema dourada facetada, cabeleira azul em mechas finas (3 camadas, 6 ossos),
            tronco humanoide ereto (peito, abdome, ombreiras), braços com garras, leque de lâminas nos ombros (8 ossos), placas de armadura no corpo,
            crescente grande na ponta da cauda
Uso: só por tools/dragons_ref.py."""
import math
import numpy as np
import dragons_ref as R
from dragon_kit import Geo, V, nz, rot_axis, smooth, fbm, hash2, tube_coords, poly_inside_dist, rhombs, voronoi

HF = R.HF; catmull = R.catmull; transport = R.transport; C = R.C; lerpc = R.lerpc

NB = 32          # ossos do corpo
SUB = 2          # tubos por osso
SIDES = ["north", "south", "east", "west"]

# ==================================================================== primitivas
def prof(u, table):
    """curva suave (cosseno entre os pontos) de uma tabela [(u, valor)]"""
    u = np.atleast_1d(np.asarray(u, float)); us = np.array([a for a, _ in table]); vs = np.array([b for _, b in table])
    i = np.clip(np.searchsorted(us, u) - 1, 0, len(us) - 2); t = np.clip((u - us[i]) / (us[i + 1] - us[i]), 0, 1)
    t = (1 - np.cos(np.pi * t)) / 2
    return vs[i] * (1 - t) + vs[i + 1] * t

def octa_for(r):
    """seção do tubo: octógono convexo (4 caixas) no corpo grosso, hexágono (3) no fino, caixa única nos fiapos"""
    return 8 if r > 4.5 else (6 if r > 1.4 else 1)

def body_chain(g, prefix, parent, pts, rw, rh, part, up0, sub=SUB, caps=(True, True), s0=0.0, extra=None, ups=None):
    """cadeia de ossos (um a cada 'sub' pontos) com tubos de raio variável; a sobreposição em cada junta cobre a dobra (sem degraus/frestas)"""
    n = len(pts) - 1; ups = ups or transport(pts, up0); names = []; par = parent; s = s0; eff_prev = np.ones(3)
    for k in range(n):
        if k % sub == 0:
            nm = f"{prefix}{k // sub}"; g.bone(nm, par, pts[k]); names.append(nm); par = nm
        a, b = pts[k], pts[k + 1]; d = nz(b - a)
        # ângulo das juntas vizinhas -> sobreposição para fechar a parte de fora da curva
        th = 0.0
        if k > 0: th = max(th, math.acos(max(-1, min(1, nz(pts[k] - pts[k - 1]) @ d))))
        if k < n - 1: th = max(th, math.acos(max(-1, min(1, nz(pts[k + 2] - pts[k + 1]) @ d))))
        r_ = (rw[k] + rw[k + 1] + rh[k] + rh[k + 1]) / 4
        ext = 0.35 + r_ * math.tan(th / 2) * 1.1
        z = {"part": part, "s0": s}
        if extra: z.update(extra(k / n) if callable(extra) else extra)
        faces = None if (k == 0 and caps[0]) or (k == n - 1 and caps[1]) else SIDES
        # vizinhos nunca coplanares (sem z-fighting nos trechos retos): raio efetivo sempre >= 1,8% diferente do anterior
        w_, h_ = (rw[k] + rw[k + 1]) / 2, (rh[k] + rh[k + 1]) / 2
        rr_ = np.array([w_, h_, 1 / math.sqrt(0.5 / w_ ** 2 + 0.5 / h_ ** 2)]); jit = 1.0     # apótemas a 0/90/45 graus
        if k > 0:
            q_ = rr_ / eff_prev
            if np.abs(q_ - 1).min() < 0.03: jit = (1.035 if k % 2 else 0.965) / q_[np.argmin(np.abs(q_ - 1))]
        eff_prev = rr_ * jit
        g.tube(par, a, b, (rw[k] + rw[k + 1]) / 2 * jit, (rh[k] + rh[k + 1]) / 2 * jit, z, dorsal=(ups[k] + ups[k + 1]) / 2,
               octa=octa_for(min(rw[k], rh[k])), ext=ext, faces=faces)
        s += float(np.linalg.norm(b - a))
    return names, ups, s

def loft(g, bone, secs, part, up, octa=None, caps=True, s0=0.0, zx=None):
    """tubos encadeados por seções [(ponto, rw, rh)] (cabeça, focinho, mandíbula, membros)"""
    s = s0; n = len(secs) - 1
    for k in range(n):
        (a, wa, ha), (b, wb, hb) = secs[k], secs[k + 1]
        a = np.asarray(a, float); b = np.asarray(b, float)
        z = {"part": part, "s0": s}
        if zx: z.update(zx)
        faces = None if caps or k in (0, n - 1) else SIDES
        jit = 1 + 0.03 * (k % 2)
        g.tube(bone, a, b, (wa + wb) / 2 * jit, (ha + hb) / 2 * jit, z, dorsal=up, octa=octa or octa_for(min(wa, ha, wb, hb)), ext=0.6, faces=faces)
        s += float(np.linalg.norm(b - a))

def cone(g, bone, pts, r0, r1, part="horn", up=(0, 1, 0)):
    """chifre/garra/dente: polilinha afinando de r0 a r1 (cada trecho é um tubo; pinta do escuro na base ao claro na ponta).
    Afinamento por potência (grosso na base, ponta fina) e seção octogonal acima de 1.1 de raio."""
    pts = [np.asarray(p, float) for p in pts]; n = len(pts) - 1
    z = {"part": part, "tip0": pts[0], "tip1": pts[-1]}
    for k in range(n):
        t = (k + 0.5) / n; r = r1 + (r0 - r1) * (1 - t) ** 1.3
        g.tube(bone, pts[k], pts[k + 1], r, r, z, dorsal=up, octa=6 if r > 1.1 else 1, ext=0.1 + 0.3 * r, faces=None if k == n - 1 else SIDES)

def bez(P0, P1, P2, n):
    P0, P1, P2 = (np.asarray(x, float) for x in (P0, P1, P2))
    return [(1 - t) ** 2 * P0 + 2 * (1 - t) * t * P1 + t * t * P2 for t in np.linspace(0, 1, n + 1)]

def crossed(g, bone, base, tip, width, up, part="crystal", shape="spike", w2=None):
    """prisma fino (cristal/espinho): duas placas cruzadas -> silhueta afinando vista de qualquer lado"""
    base = np.asarray(base, float); tip = np.asarray(tip, float); d = nz(tip - base); up = nz(np.asarray(up, float))
    u1 = nz(up - d * (up @ d)); u2 = nz(np.cross(d, u1))
    g.blade(bone, base, tip, width, {"part": part, "facet": 1}, up=u1, shape=shape)
    g.blade(bone, base, tip, w2 or width * 0.75, {"part": part, "facet": 2}, up=u2, shape=shape)

def ribbon(g, bone, pts, widths, wdir, part, zx=None, fork=0):
    """fita (mecha de cabelo / juba / bigode largo): placas planas encadeadas, cada uma um trapézio; sobreposição curta nas juntas"""
    pts = [np.asarray(p, float) for p in pts]; n = len(pts) - 1
    for k in range(n):
        a, b = pts[k], pts[k + 1]; d = nz(b - a); L = np.linalg.norm(b - a)
        w = np.asarray(wdir[k] if isinstance(wdir, list) else wdir, float); w = nz(w - d * (w @ d))
        a2 = a - d * min(0.8, L * 0.12)
        wa, wb = widths[k] / 2, widths[k + 1] / 2
        poly = [a2 + w * wa, b + w * wb, b - w * wb, a2 - w * wa] if wb > 0.05 else [a2 + w * wa, b, a2 - w * wa]
        if fork and k == n - 1:     # ponta repartida em 'fork' fios (recorte em serra no fim da mecha)
            poly = [a2 + w * wa]
            for j in range(fork):
                c0 = wa - 2 * wa * j / fork; c1 = wa - 2 * wa * (j + 1) / fork; cm = (c0 + c1) / 2
                tip = b + d * (L * 0.25 * math.sin(math.pi * (j + 0.5) / fork)) + w * cm * 0.6
                poly += [tip, a + d * L * 0.55 + w * c1] if j < fork - 1 else [tip]
            poly += [a2 - w * wa]
        z = {"part": part, "axis": (pts[0], pts[-1]), "t0": k / n, "t1": (k + 1) / n}
        if zx: z.update(zx)
        g.plate(bone, poly, z)

def teeth_row(g, bone, A, B, down, n, h, part="teethrow", jag=0.7):
    """fileira de dentes recortada (uma placa em serra): de A a B, pontas para 'down'"""
    A = np.asarray(A, float); B = np.asarray(B, float); down = nz(down)
    pts = [A - down * 0.6]
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n; tm = (t0 + t1) / 2
        hh = h * (0.75 + 0.5 * math.sin(math.pi * tm)) * (1.35 if i in (1, n - 2) else 1)
        pts.append(A + (B - A) * (t0 + 0.06) + down * 0.2)
        pts.append(A + (B - A) * tm + down * hh)
    pts.append(B + down * 0.2); pts.append(B - down * 0.6)
    g.plate(bone, pts, {"part": part, "axis": (A, A + down * h)})

def claw_hand(g, bone, wrist, fwd, down, side, r, L, nails=4, spread=18, part="limb", curl=40):
    """mão: palma + dedos de 2 falanges + garras pretas curvas (as garras grandes da arte)"""
    fwd = nz(fwd); down = nz(down - fwd * (down @ fwd)); side = nz(np.cross(fwd, down))
    palm_end = wrist + fwd * r * 1.6 + down * r * 0.25
    g.tube(bone, wrist, palm_end, r * 1.05, r * 0.7, {"part": part, "s0": 0}, dorsal=-down, octa=6, ext=0.8)
    for k in range(nails):   # 8.26: cada dedo com a garra num osso ({mão}{k}; polegar = {mão}{nails}) -> agarrar/abrir nas garradas
        a = (k - (nails - 1) / 2) * spread
        dk = rot_axis(down, a) @ fwd
        p0 = palm_end + side * (k - (nails - 1) / 2) * r * 0.45
        p1 = p0 + nz(dk + down * 0.25) * L * 0.42
        d2 = nz(rot_axis(np.cross(dk, down), -curl * 0.5) @ dk)
        p2 = p1 + nz(d2 + down * 0.5) * L * 0.35
        rf = r * 0.34
        db = g.bone(f"{bone}{k}", bone, p0)
        g.tube(db, p0, p1, rf, rf * 0.9, {"part": part, "s0": 0}, dorsal=-down, octa=1, ext=0.4)
        g.tube(db, p1, p2, rf * 0.85, rf * 0.8, {"part": part, "s0": 0}, dorsal=-down, octa=1, ext=0.4)
        d3 = nz(d2 + down * 1.1); p3 = p2 + d3 * L * 0.32; p4 = p3 + nz(d3 + down * 0.9) * L * 0.22
        cone(g, db, [p2 - d2 * 0.3, p3, p4], rf * 0.8, rf * 0.3, part="claw", up=-fwd)
    # polegar
    p0 = wrist + fwd * r * 0.9 - side * r * 0.9
    p1 = p0 + nz(fwd - side * 0.8 + down * 0.5) * L * 0.4
    db = g.bone(f"{bone}{nails}", bone, p0)
    g.tube(db, p0, p1, r * 0.32, r * 0.3, {"part": part, "s0": 0}, dorsal=-down, octa=1, ext=0.4)
    cone(g, db, [p1, p1 + nz(fwd + down) * L * 0.3, p1 + nz(fwd * 0.3 + down) * L * 0.5], r * 0.28, r * 0.12, part="claw", up=-fwd)

def arm(g, sd, sx, parent, P, radii, fwd, down, hand_r, claw_L, part="limb", elbow_spike=None):
    """braço com 2 ossos + mão (rb_a{l,r}0 / 1 / f) — mesmos nomes do modelo anterior (animações de garra/rastejar)"""
    names = []; par = parent
    for i in range(2):
        nm = f"rb_a{sd}{i}"; g.bone(nm, par, P[i]); names.append(nm); par = nm
        (w0, h0), (w1, h1) = radii[i], radii[i + 1]
        mid = (P[i] + P[i + 1]) / 2
        up = nz(np.cross(P[i + 1] - P[i], V(sx, 0, 0))) if i == 0 else V(0, 1, 0)
        g.tube(nm, P[i], mid, w0 * 0.96 + w1 * 0.04, h0, {"part": part, "s0": 0}, dorsal=V(0, 1, 0.3), octa=8, ext=w0 * 0.5)
        g.tube(nm, mid, P[i + 1], (w0 + w1) / 2 * 0.95, (h0 + h1) / 2, {"part": part, "s0": 6}, dorsal=V(0, 1, 0.3), octa=8, ext=w1 * 0.5)
    if elbow_spike is not None:
        e = P[1]; cone(g, names[1], [e, e + elbow_spike * 0.6, e + elbow_spike], radii[1][0] * 0.55, 0.4, part=elbow_spike_part(part))
    f = f"rb_a{sd}f"; g.bone(f, par, P[2]); names.append(f)
    claw_hand(g, f, P[2], fwd, down, V(sx, 0, 0), hand_r, claw_L, part=part)
    return names

def elbow_spike_part(part): return "spikecone"

# ==================================================================== corpo serpentino
def coil_ups(pts, center, u_twist=(0.03, 0.16), u_tail=(0.56, 0.7)):
    """dorso ao longo da espiral: atrás no peito (barriga para a frente, continuando a do tronco), para FORA do anel na volta
    (cristais/lâminas irradiando, barriga para dentro, como a referência) e para cima na cauda; giro suave (no máximo ~7 graus por segmento)"""
    n = len(pts); C = np.asarray(center, float); ups = []; u_ = None
    for i in range(n):
        d = nz(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]); t = i / (n - 1)
        out = pts[i] - C; out = V(0, out[1], out[2]); out = nz(out - d * (out @ d))
        top = V(0, 1, 0) - d * d[1]; top = nz(top) if np.linalg.norm(top) > 1e-3 else out
        back = V(0, 0, 1) - d * d[2]; back = nz(back) if np.linalg.norm(back) > 1e-3 else out
        w1 = smooth(u_twist[0], u_twist[1], t); w2 = smooth(u_tail[0], u_tail[1], t)
        want = nz(back * (1 - w1) + out * w1); want = nz(want * (1 - w2) + top * w2)
        if u_ is None: u_ = want
        else:
            u_ = nz(u_ - d * (u_ @ d))
            ang = math.degrees(math.acos(max(-1, min(1, u_ @ want))))
            if ang > 1e-3:
                ax = np.cross(u_, want); ax = ax if np.linalg.norm(ax) > 1e-6 else d
                u_ = rot_axis(ax, min(ang, 7.0)) @ u_
        ups.append(nz(u_ - d * (u_ @ d)))
    return ups

def serpent_body(g, coil, table_r, up0, n_pts, rh_k=1.05, center=(0, 75, 20)):
    pts = catmull(coil, n_pts)
    u = np.linspace(0, 1, len(pts))
    rw = prof(u, table_r); rh = rw * rh_k
    names, ups, slen = body_chain(g, "rb_s", "rb_chest", pts, rw, rh, "body", up0, ups=coil_ups(pts, center),
                                  extra=lambda uu: {"part": "tail"} if uu > 0.72 else {"part": "body"})
    return names, pts, ups, rw, rh, slen

DENS = {"head": 1.9, "jaw": 1.9, "eye": 3.0, "tooth": 2.2, "teethrow": 2.6, "gem": 2.0, "gemframe": 1.2, "nostril": 1.0, "horn": 1.4,
        "hair": 1.25, "crest": 1.2, "mouth": 0.8, "palate": 0.8, "claw": 1.4, "limb": 1.15, "neck": 1.15, "whisker": 1.2}
def set_density(g):
    """texels por unidade por região: rosto/dentes/olhos com mais resolução que o corpo (o atlas cabe do mesmo jeito)"""
    for cb in g.cubes:
        cb.zone["dens"] = DENS.get(cb.zone.get("part", "body"), 1.0) * (1.0 if cb.zone.get("kind") != "plate" or cb.zone.get("part") not in ("blade2", "fin") else 0.8)

def frame_at(pts, ups, k):
    k = min(k, len(pts) - 2); d = nz(pts[k + 1] - pts[k]); up = ups[k]; side = nz(np.cross(d, up))
    return pts[k], d, up, side

# ==================================================================== VELGRYND
# espiral (a partir da referência 3D do usuário): peito ereto, corpo desce num anel grande, sobe por trás, passa por cima e a cauda sai para trás
COIL_G = [(0, 112, -52), (0, 92, -55), (9, 68, -48), (24, 48, -28), (32, 37, 4), (25, 36, 39), (3, 44, 60), (-24, 62, 60), (-38, 86, 40),
          (-34, 108, 10), (-14, 121, -8), (14, 121, -6), (37, 106, 12), (50, 82, 39), (50, 57, 72), (40, 37, 108), (22, 24, 145), (0, 17, 178),
          (-24, 15, 207), (-46, 19, 232)]

PAL_G = dict(R.PAL_VELGRYND)
PAL_G.update(cry0=C("#6fae9e"), cry1=C("#ffffff"), cry2=C("#d6f7ea"), head_k=0.85, horn_ring=0, teeth0=C("#d8cfc0"), teeth1=C("#fffdf4"), net=C("#3a0410"),
             scale=2.6, edge=0.9, shine=0.26, crest0=C("#2a0812"), crest1=C("#e0303a"), crest2=C("#ff6a5a"),
             fin0=C("#7a1020"), fin1=C("#f6e6dc"), horn0=C("#9fb7a0"), horn1=C("#fbfff4"), eye0=C("#ff9a00"), eye1=C("#fff7a0"))

def build_velgrynd():
    g = Geo("geometry.etheria_ref_velgrynd"); info = {"kind": "serpent", "ground_drop": 0, "shader": SerpentShader}
    g.bone("rb_root", None, (0, 70, 24)); g.bone("rb_chest", "rb_root", COIL_G[0])
    tab = [(0, 9.6), (0.05, 11.2), (0.16, 12.6), (0.34, 12.4), (0.52, 11.2), (0.66, 9.4), (0.78, 7.0), (0.88, 4.6), (0.95, 2.8), (1.0, 1.3)]
    sk, spts, sups, srw, srh, slen = serpent_body(g, COIL_G, tab, V(0, 0, 1), NB * SUB)
    c0 = np.asarray(COIL_G[0], float)
    # pescoço em 'S' (sobe e projeta a cabeça para a frente)
    nctrl = [c0, c0 + V(0, 13, -2), c0 + V(0, 25, -7), c0 + V(0, 32, -16), c0 + V(0, 34, -24)]
    npts = catmull(nctrl, 6); u = np.linspace(0, 1, len(npts))
    nrw = prof(u, [(0, 9.4), (0.5, 8.6), (1, 7.8)]); nrh = nrw * 1.08
    nk, nups, _ = body_chain(g, "rb_neck", "rb_chest", npts, nrw, nrh, "neck", V(0, 0.15, 1), caps=(False, False))
    hd = npts[-1]; fwd = nz(V(0, -0.1, -1))
    g.bone("rb_head", nk[-1], hd)
    hf = HF(hd + fwd * 1.0, fwd, V(0, 1, 0))
    g.bone("rb_jaw", "rb_head", hf.p(0, -3.5, 2))
    head_velgrynd(g, hf)
    # braços (peito, logo abaixo do pescoço): ombro largo, antebraço grosso, mão de 4 dedos com garras pretas
    sp, sd_, sup, sside = frame_at(spts, sups, 4)
    g.bone("rb_arms", sk[2], sp)
    for sx, sd in ((1, "l"), (-1, "r")):
        S = sp + V(sx * 11.5, 2, -3)
        P = [S, S + V(sx * 12, -17, -3), S + V(sx * 14, -26, -27)]
        arm(g, sd, sx, "rb_arms", P, [(7.4, 7.0), (6.4, 6.0), (4.6, 4.3)], V(-sx * 0.05, -0.25, -1), V(0, -1, 0.1), 4.3, 12.0,
            elbow_spike=V(sx * 2, -2, 10))
        g.tube("rb_arms", sp + V(sx * 4, 4, -2), S + V(sx * 1, 1, 0), 7.2, 7.0, {"part": "limb", "s0": 0}, dorsal=V(0, 1, 0), octa=8, ext=1)   # ombro
    # cristais do dorso (prismas branco-esverdeados) + lascas nos flancos + barbatanas da cauda
    for i, b in enumerate(sk):
        k = i * SUB; p, d, up, side = frame_at(spts, sups, k); r = srh[k]; uu = i / NB
        if uu > 0.93: break
        big = (i % 3 == 0)
        L = (24 if big else 13) * (1 - 0.55 * uu) + 3
        base = p + up * r * 0.7
        crossed(g, b, base, base + up * L + d * L * 0.7, (8.0 if big else 5.0) * (1 - 0.45 * uu) + 1.2, d, part="crystal")
        if i % 3 == 1 and uu < 0.85:
            for sx in (1, -1):
                q = p + side * sx * r * 0.86 + up * r * 0.25 + d * 2
                g.blade(b, q, q + side * sx * (5 + 4 * (1 - uu)) + up * 2.5 + d * 9, 3.4, {"part": "crystal", "facet": 1}, up=d, shape="spike")
    tail_fins(g, sk, spts, sups, srw, big=False)
    # juba vermelha no dorso do pescoço (placas em camadas)
    for i, nb in enumerate(nk):
        for j in range(SUB):
            k = i * SUB + j; p = npts[k]; up = nups[k]; d = nz(npts[k] - npts[k + 1]); side = nz(np.cross(d, up))
            for sx in (1, -1):
                q = p + up * nrh[k] * 0.55 + side * sx * 2.5
                g.blade(nb, q, q + up * 9 + d * 15 + side * sx * 5, 7.5, {"part": "crest"}, up=nz(d + up * 0.2), shape="spike")
    set_density(g)
    info["chain_fn"] = framed_targets(spts[::SUB], sups[::SUB])
    info.update(body=sk, body_pts=spts[::SUB], neck=nk, neck_pts=npts[::SUB], head_fwd=fwd, tail=sk[-12:], NB=NB,
                mesh=dict(spts=spts, sups=sups, npts=npts, nups=nups, srw=srw), extra_bones=dict(mane=["rb_mane_l", "rb_mane_r"], whisk=[("rb_whl0", "rb_whl1", 1), ("rb_whr0", "rb_whr1", -1)], fin="rb_tailfin"))
    return g, info

def tail_fins(g, sk, spts, sups, srw, big=False):
    n = len(spts) - 1
    last = sk[-1]; kL = n - 1
    g.bone("rb_tailfin", last, spts[n - 1])
    for j, k in enumerate((n - 13, n - 9, n - 6, n - 3)):
        p, d, up, side = frame_at(spts, sups, k); bn = sk[k // SUB] if j < 3 else "rb_tailfin"
        for sx in (1, -1):
            g.blade(bn, p + side * sx * srw[k] * 0.5, p + side * sx * (11 + 4 * j) + d * (12 + 3 * j) + up * (2.5 - 0.5 * j + 1.2 * sx), 6.5 + j, {"part": "fin"}, up=d, shape="fin")
    p, d, up, side = frame_at(spts, sups, n - 1)
    tip = spts[n] + d * 20
    for sx in (1, -1):    # cauda em leque (rabo de peixe)
        g.blade("rb_tailfin", spts[n - 2], tip + side * sx * 9 + up * 4, 9, {"part": "fin"}, up=nz(side * sx + up * 0.35), shape="fin")
    g.blade("rb_tailfin", spts[n - 3], tip + up * 3, 12, {"part": "fin"}, up=up, shape="fin")

def head_velgrynd(g, hf):
    """cabeça de dragão oriental: crânio, focinho longo afinando com nariz arrebitado, lábios cremes, mandíbula articulada com dentes,
    olhos amarelos sob sobrancelhas bravas, 2 chifres grandes curvos + 4 menores, juba vermelha em placas (2 ossos), barbatanas, bigodes"""
    y, f, x = hf.y, hf.f, hf.x
    H = "rb_head"; J = "rb_jaw"
    # crânio e focinho (seções elípticas, afinando)
    loft(g, H, [(hf.p(0, 2.5, -7), 8.2, 8.0), (hf.p(0, 3.2, 3), 9.6, 8.8), (hf.p(0, 2.8, 13), 9.0, 7.6)], "head", y)
    loft(g, H, [(hf.p(0, 2.4, 12), 8.4, 6.6), (hf.p(0, 1.6, 24), 7.0, 5.4), (hf.p(0, 1.3, 35), 6.0, 4.7), (hf.p(0, 1.9, 44), 5.4, 4.4), (hf.p(0, 2.6, 48.5), 4.6, 3.6)], "head", y)
    loft(g, H, [(hf.p(0, 5.6, 36), 3.6, 1.8), (hf.p(0, 6.2, 46), 4.0, 2.0)], "head", y, octa=1)          # nariz alto (oriental)
    for sx in (1, -1):
        # lábio superior / bochecha (borda creme da boca)
        loft(g, H, [(hf.p(sx * 6.8, -2.6, 4), 2.8, 3.0), (hf.p(sx * 5.6, -2.6, 24), 2.4, 2.4), (hf.p(sx * 4.2, -2.0, 45), 2.0, 2.0)], "jaw", y, octa=6)
        # sobrancelha brava (desce para o focinho) e arcada
        BR = g.bone(f"rb_brow_{'l' if sx > 0 else 'r'}", H, hf.p(sx * 7.8, 9.6, 4))      # 8.26: sobrancelha brava num osso (expressão)
        loft(g, BR, [(hf.p(sx * 7.8, 9.6, 4), 2.6, 2.0), (hf.p(sx * 7.4, 7.6, 15), 2.4, 1.8), (hf.p(sx * 5.6, 5.4, 24), 1.6, 1.4)], "head", y, octa=1)
        g.blade(BR, hf.p(sx * 7.6, 8.8, 18), hf.p(sx * 10.5, 14.5, 3), 4.2, {"part": "crest"}, up=x * sx, shape="spike")
        # olho amarelo amendoado, inclinado (canto da frente mais baixo)

        eye_box(g, H, hf.p(sx * 8.3, 6.0, 13.5), nz(x * sx + f * 0.15), nz(f - y * 0.3), (1.0, 3.2, 8.4))
        # narinas
        g.box(H, hf.p(sx * 2.6, 5.3, 47.4), np.column_stack([x, y, f]), (1.6, 1.0, 1.6), {"part": "nostril"})
        # dentes superiores (fileira em serra na borda do lábio) e presas
        teeth_row(g, H, hf.p(sx * 7.0, -4.4, 12), hf.p(sx * 4.6, -3.9, 46), nz(-y - f * 0.05), 11, 2.4)
        for zt, ln in ((40.5, 5.6), (20, 4.0)):
            q = hf.p(sx * (6.6 - 0.06 * zt), -4.2, zt)
            cone(g, H, [q, q - y * ln * 0.6 + f * 0.4, q - y * ln + f * 0.2], 0.85, 0.25, part="tooth")
    # palato (escuro, visível com a boca aberta)
    g.tube(H, hf.p(0, -3.9, 8), hf.p(0, -3.6, 45), 5.0, 0.6, {"part": "palate"}, dorsal=y, octa=1)
    # mandíbula (osso rb_jaw): queixo comprido, dentes de baixo, língua
    loft(g, J, [(hf.p(0, -5.6, -1), 7.2, 3.4), (hf.p(0, -7.0, 14), 6.6, 3.0), (hf.p(0, -7.0, 30), 5.0, 2.4), (hf.p(0, -6.2, 43), 4.0, 2.0)], "jaw", y)
    g.tube(J, hf.p(0, -5.4, 8), hf.p(0, -5.4, 40), 4.4, 0.5, {"part": "mouth"}, dorsal=y, octa=1)
    for sx in (1, -1):
        teeth_row(g, J, hf.p(sx * 6.2, -5.4, 14), hf.p(sx * 4.3, -5.0, 44), nz(y + f * 0.05), 10, 2.0)
        q = hf.p(sx * 4.8, -5.2, 36)
        cone(g, J, [q, q + y * 2.6 + f * 0.3, q + y * 4.2], 0.8, 0.25, part="tooth")
        # barbatanas/espinhos do queixo e da mandíbula (para trás e para baixo)
        for k in range(3):
            q = hf.p(sx * (5.5 - k * 0.8), -8.5, 14 - k * 7)
            g.blade(J, q, q - f * (11 + 3 * k) - y * (5 + k) + x * sx * 4, 4.2, {"part": "crystal", "facet": 1}, up=x * sx, shape="spike")
    # chifres: 2 grandes (para trás, curvando para cima na ponta) + 2 médios + 2 pequenos de frente
    for sx in (1, -1):
        b0 = hf.p(sx * 5.2, 9.6, 2)
        cone(g, H, bez(b0, b0 - f * 30 + y * 6 + x * sx * 6, b0 - f * 44 + y * 24 + x * sx * 10, 9), 3.4, 0.5, part="horn")
        b1 = hf.p(sx * 6.8, 8.6, -3)
        cone(g, H, bez(b1, b1 - f * 10 + y * 8 + x * sx * 8, b1 - f * 14 + y * 18 + x * sx * 12, 4), 1.9, 0.4, part="horn")
        b2 = hf.p(sx * 4.6, 10.2, 11)
        cone(g, H, bez(b2, b2 + y * 6 - f * 2 + x * sx * 1.5, b2 + y * 9 - f * 8 + x * sx * 3, 2), 1.3, 0.35, part="horn")
    # juba vermelha em placas (2 ossos para tremular): nuca, atrás dos olhos e bochechas, varrendo para trás em camadas
    for sx, sd in ((1, "l"), (-1, "r")):
        mb = g.bone(f"rb_mane_{sd}", H, hf.p(sx * 6, 4, -3))
        rows = [  # (x, y, z da base, comprimento para trás, subida, abertura, largura)
            (2.5, 10.5, 2, 30, 13, 5, 9.5), (5.0, 9.5, 5, 33, 9, 10, 10.0), (7.5, 7.5, 6, 31, 5, 13, 9.5), (9.0, 4.5, 6, 28, 1, 15, 9.0),
            (9.6, 1.0, 8, 25, -3, 15, 8.5), (9.2, -2.0, 10, 21, -6, 13, 7.5), (8.0, -4.5, 6, 17, -8, 10, 6.0),
            (4.0, 11.0, -4, 22, 15, 3, 7.0), (7.0, 9.0, -4, 24, 8, 11, 8.0), (8.6, 4.5, -2, 22, 0, 14, 7.0)]
        for j, (bx, by, bz, Lb, up_, out, w) in enumerate(rows):
            q = hf.p(sx * bx, by, bz)
            tip = q - f * Lb + y * up_ + x * sx * out
            nrm_up = nz(y * 0.9 + x * sx * (0.35 if by > 8 else 0.15) + f * 0.1)   # largura na vertical: as placas aparecem de lado (como a arte)
            g.blade(mb, q, tip, w, {"part": "crest", "layer": j % 3}, up=nrm_up, shape="spike", curve=0.06 * (1 if j % 2 else -1))
    # bigodes longos (2 ossos por lado para ondular): saem do focinho, para trás e para baixo
    for sx, sd in ((1, "l"), (-1, "r")):
        p0 = hf.p(sx * 4.6, 1.8, 42)
        b0 = g.bone(f"rb_wh{sd}0", H, p0)
        pts = [p0]
        for k in range(7):
            dk = nz(-f * 1.0 + x * sx * (0.55 - 0.05 * k) - y * (0.05 + 0.09 * k))
            pts.append(pts[-1] + dk * 7.2)
        b1 = g.bone(f"rb_wh{sd}1", b0, pts[3])
        for k in range(7):
            g.tube(b0 if k < 3 else b1, pts[k], pts[k + 1], 0.85 - 0.06 * k, 0.85 - 0.06 * k, {"part": "whisker", "s0": k * 7}, dorsal=y, octa=1, ext=0.35)

def eye_box(g, bone, c, out, along, size):
    """olho: caixa fina com a face de fora pintada (íris amarela, pupila em fenda, brilho). 8.26: num osso próprio rb_eye_l/r
    (filho da cabeça, material emissivo; piscar/semicerrar por escala)"""
    out = nz(out); along = nz(along - out * (out @ along)); upv = np.cross(along, out)
    M = np.column_stack([out, upv, along]) if np.linalg.det(np.column_stack([out, upv, along])) > 0 else np.column_stack([out, -upv, along])
    eb = g.bone(f"rb_eye_{'l' if c[0] > 0 else 'r'}", bone, c)
    g.box(eb, c, M, size, {"part": "eye"})

# ==================================================================== VELZARD
COIL_Z = [(0, 92, -40), (0, 76, -40), (10, 56, -32), (24, 40, -14), (30, 32, 14), (22, 32, 44), (0, 40, 60), (-24, 56, 58), (-36, 80, 38),
          (-32, 104, 10), (-12, 118, -6), (14, 118, -2), (36, 102, 16), (48, 78, 44), (48, 54, 76), (38, 34, 110), (20, 22, 146), (0, 16, 178),
          (-22, 16, 206), (-38, 26, 228), (-44, 46, 240)]

PAL_Z = dict(R.PAL_VELZARD)
PAL_Z.update(cry0=C("#7a7aa8"), cry1=C("#ffffff"), cry2=C("#cfd8ff"), teeth0=C("#d9dcec"), teeth1=C("#ffffff"),
             head_k=1.0, horn_ring=0, dorsal=C("#c6d2f6"), flank=C("#f0f0fc"), belly=C("#f6f6ff"), belly2=C("#cdd6f2"), seam=C("#7d7aa6"),
             scute0=C("#f4f5ff"), scute1=C("#c3cff4"), scute_s=C("#2c2a50"), lilac=C("#a49ad0"),
             hair0=C("#2f3fae"), hair1=C("#8fa4f4"), hair2=C("#c9d6ff"), mouth=C("#9a1028"), gem0=C("#8a4a06"), gem1=C("#ffe680"),
             eye0=C("#ff9800"), eye1=C("#fff4a8"))

def build_velzard():
    g = Geo("geometry.etheria_ref_velzard"); info = {"kind": "serpent", "ground_drop": 0, "shader": SerpentShader}
    g.bone("rb_root", None, (0, 70, 24)); g.bone("rb_chest", "rb_root", COIL_Z[0])
    tab = [(0, 10.0), (0.06, 11.6), (0.2, 12.4), (0.4, 12.0), (0.58, 10.6), (0.72, 8.4), (0.84, 6.0), (0.93, 4.0), (1.0, 2.2)]
    sk, spts, sups, srw, srh, slen = serpent_body(g, COIL_Z, tab, V(0, 0, 1), NB * SUB, rh_k=1.0)
    c0 = np.asarray(COIL_Z[0], float)
    # tronco humanoide ereto: cintura (serpente) -> abdome -> peito largo -> pescoço curto
    nctrl = [c0, c0 + V(0, 14, -1), c0 + V(0, 28, -2), c0 + V(0, 42, -3), c0 + V(0, 52, -6), c0 + V(0, 60, -11)]
    npts = catmull(nctrl, 8); u = np.linspace(0, 1, len(npts))
    nrw = prof(u, [(0, 9.0), (0.25, 9.6), (0.5, 12.6), (0.65, 13.4), (0.78, 9.0), (0.88, 5.6), (1, 5.2)])
    nrh = prof(u, [(0, 9.0), (0.25, 8.0), (0.5, 9.0), (0.65, 9.2), (0.78, 7.0), (0.88, 5.4), (1, 5.0)])
    nk, nups, _ = body_chain(g, "rb_neck", "rb_chest", npts, nrw, nrh, "neck", V(0, 0.02, 1), caps=(False, False), extra={"torso": 1})
    hd = npts[-1]; fwd = nz(V(0, -0.62, -1))      # 8.29: rosto inclinado para baixo (como a arte)
    g.bone("rb_head", nk[-1], hd)
    hf = HFz(hd + fwd * 1.0, fwd, V(0, 1, 0))
    g.bone("rb_jaw", "rb_head", hf.p(0, -2.5, 3))
    head_velzard(g, hf)
    torso_velzard(g, nk, npts, nrw, nrh, nups)
    # armadura: escamas-lâmina sobrepostas no dorso/flancos (em V), espinhos curtos no dorso
    for i, b in enumerate(sk):
        uu = i / NB
        for j in range(1):
            k = i * SUB + j
            if uu > 0.84: continue
            p, d, up, side = frame_at(spts, sups, k); r = srh[k]; L = np.linalg.norm(spts[k + SUB] - spts[k]) * 0.5
            for sx in (1, -1):    # placa em V: da linha do dorso para o flanco, sobrepondo o segmento de trás
                a0 = p + up * (r + 0.7) - d * 0.5
                q1 = p + up * (r * 0.62 + 0.8) + side * sx * (r * 0.8 + 0.8) + d * (L * 0.2)
                q2 = p + up * (r * 0.95 + 0.9) + side * sx * 1.0 + d * (L * 1.45)
                q3 = p + up * (r * 0.1 + 0.9) + side * sx * (r * 1.04 + 0.6) + d * (L * 1.1)
                g.plate(b, [a0, q1, q3, q2], {"part": "scute", "axis": (a0, q2)}, normal_hint=up + side * sx * 0.6)
        if i % 3 == 0 and uu < 0.92:
            p, d, up, side = frame_at(spts, sups, i * SUB); r = srh[i * SUB]
            g.blade(b, p + up * (r + 0.4), p + up * (r + 6 * (1 - 0.5 * uu) + 2) + d * 9, 4.0 * (1 - 0.4 * uu) + 1.2, {"part": "blade"}, up=d, shape="spike")
        if i % 3 == 1 and 0.1 < uu < 0.78:     # lâminas laterais em crescente (claras em cima, escuras embaixo)
            p, d, up, side = frame_at(spts, sups, i * SUB); r = srh[i * SUB]
            for sx in (1, -1):
                Lb = 34 * (1 - 0.5 * uu) + 10
                if (p + nz(side * sx * 0.8 + up * 0.5) * Lb)[1] < 6: continue      # não enterra no chão (parte de baixo do anel)
                R.crescent(g, b, p + side * sx * r * 0.8 + up * r * 0.35, side * sx * 0.8 + up * 0.5, -d * 0.7 + up * 0.2, Lb, Lb * 0.42, up, hook=0.8, thin=0.5)
    # ponta da cauda: crescente grande para cima (como a figura 3D) + barbatanas
    n = len(spts) - 1
    g.bone("rb_tailfin", sk[-1], spts[n - 1])
    p, d, up, side = frame_at(spts, sups, n - 1)
    R.crescent(g, "rb_tailfin", spts[n - 1], nz(d + up * 0.9), nz(-d * 0.2 + up), 60, 24, side, hook=0.55, thin=0.45)
    for sx in (1, -1):
        R.crescent(g, "rb_tailfin", spts[n - 2], nz(d * 0.6 + side * sx), nz(d - side * sx * 0.3), 22, 9, up, hook=0.6, thin=0.4)
    set_density(g)
    info["chain_fn"] = framed_targets(spts[::SUB], sups[::SUB])
    info.update(body=sk, body_pts=spts[::SUB], neck=nk, neck_pts=npts[::SUB], head_fwd=fwd, tail=sk[-12:], NB=NB,
                mesh=dict(spts=spts, sups=sups, npts=npts, nups=nups, srw=srw, fan=dict(FAN_DIRS)), extra_bones=dict(hair=HAIR_BONES, fan=FAN_BONES, fin="rb_tailfin"))
    return g, info

HAIR_BONES = []

class HFz(HF):
    """referencial da cabeça com o focinho encurtado (rosto de predador quase humano): z > 8 comprimido"""
    def p(self, x, y, z): return super().p(x, y, z if z < 8 else 8 + (z - 8) * 0.74)
FAN_BONES = []
FAN_DIRS = {}     # osso da lâmina -> (lado, direção em repouso) para calcular o recolhimento

def torso_velzard(g, nk, npts, nrw, nrh, nups):
    """peito, abdome em placas, ombreiras em camadas, braços com garras e o leque de lâminas atrás dos ombros"""
    k_sh = 5; sh = npts[k_sh]
    up = V(0, 1, 0); fw = V(0, 0, -1)
    g.bone("rb_arms", nk[2], sh)
    # couraça do peito/abdome: placas em V sobrepostas na frente do tronco (de cima para baixo, cada uma cobrindo a de baixo)
    for k in range(2, 7):
        p = npts[k]; d = nz(npts[k + 1] - npts[k - 1]); fr = -nups[k]; side = nz(np.cross(d, fr)); r = nrh[k]; w = nrw[k]
        bn = nk[min(len(nk) - 1, k // SUB)]
        for sx in (1, -1):
            a0 = p + fr * (r + 0.6) + d * 3.5
            q1 = p + fr * (r * 0.75 + 0.6) + side * sx * (w * 0.78) + d * 1.5
            q3 = p + fr * (r * 0.25 + 0.6) + side * sx * (w * 1.02) - d * 4.0
            q2 = p + fr * (r * 0.95 + 0.7) + side * sx * 0.8 - d * 6.5
            g.plate(bn, [a0, q1, q3, q2], {"part": "scute", "axis": (a0, q2)}, normal_hint=fr + side * sx * 0.5)
    for sx in (1, -1):
        # ombro (octógono) + ombreiras em placas sobrepostas
        S = sh + V(sx * 15.5, 1.5, 1)
        g.tube("rb_arms", sh + V(sx * 6, 1, 0), S, 6.0, 5.6, {"part": "limb", "s0": 0}, dorsal=up, octa=8, ext=1.5)
        for j in range(3):
            base = S + V(sx * 1, 6.5 - j * 3.2, -3 + j * 2.5)
            sc = R.crescent(g, "rb_arms", base, nz(V(sx * 1, 0.5 - j * 0.5, -0.2)), nz(V(sx * 0.3, -1, 0.4)), 16 - j * 2, 9 - j, up, hook=0.55, thin=0.7)
            sc.zone["part"] = "scute"
    for sx, sd in ((1, "l"), (-1, "r")):
        S = sh + V(sx * 16, 0, 1)
        P = [S, S + V(sx * 8, -19, 3), S + V(sx * 4, -17, -20)]
        arm(g, sd, sx, "rb_arms", P, [(5.0, 5.0), (4.3, 4.3), (3.4, 3.4)], V(-sx * 0.1, -0.2, -1), V(0, -1, 0.15), 3.2, 9.5,
            elbow_spike=V(sx * 2, -1, 8))
        # lâminas do antebraço
        g.blade(f"rb_a{sd}1", P[1] + V(sx * 2.5, 0, 0), P[1] + V(sx * 6, 4, 10), 4.0, {"part": "blade"}, up=V(sx, 0, 0), shape="spike")
    # leque de lâminas atrás dos ombros (4 por lado, cada uma num osso para abrir/recolher)
    for sx, sd in ((1, "l"), (-1, "r")):
        root = sh + V(sx * 9, 4, 7)
        fb = g.bone(f"rb_fan_{sd}", nk[2], root); FAN_BONES.append(fb)
        for k, (o, bk, L_, w) in enumerate(((1.0, 0.1, 76, 0.40), (0.9, 0.4, 70, 0.40), (0.7, 0.7, 62, 0.42), (0.45, 0.95, 54, 0.44), (0.2, 1.15, 46, 0.46))):
            bb = g.bone(f"rb_fan_{sd}{k}", fb, root); FAN_BONES.append(bb)
            outd = nz(V(sx * o, 0.55 + 0.22 * k, 0.35 + 0.1 * k)); FAN_DIRS[bb] = (sx, outd)
            back = nz(V(-sx * 0.15, 0.15 - 0.1 * k, 1.0) * bk + V(0, 0.4, 0))
            R.crescent(g, bb, root + V(sx * 0.8 * k, 1.5 * k - 2, 1.2 * k), outd, back, L_, L_ * w, V(0, 1, 0.2), hook=0.85, thin=0.55)

def head_velzard(g, hf):
    """rosto de predador quase humano: crânio alto e estreito, face achatada, sorriso de dentes de orelha a orelha, gema dourada facetada,
    olhos amarelos, 'presas' brancas curvas nas laterais, chifres-lâmina atrás da gema, cabeleira azul de mechas finas"""
    y, f, x = hf.y, hf.f, hf.x
    H = "rb_head"; J = "rb_jaw"
    # crânio alto (fundo em y ~ 0) e focinho curto acima da linha da boca
    loft(g, H, [(hf.p(0, 6.0, -6), 6.6, 6.6), (hf.p(0, 6.6, 3), 7.4, 7.0), (hf.p(0, 6.0, 11), 6.8, 6.0)], "head", y)
    loft(g, H, [(hf.p(0, 5.0, 10), 6.0, 4.6), (hf.p(0, 3.6, 18), 5.0, 3.6), (hf.p(0, 2.6, 25), 4.0, 2.8), (hf.p(0, 2.0, 29.5), 3.0, 2.2)], "head", y)
    # maxilar superior (bloco da boca): lateral reta onde ficam os dentes
    MX = [(0.5, 6.4), (10, 5.8), (20, 4.6), (28.5, 3.2)]          # (z, meia largura)
    YM = lambda zz: 1.0 - 0.09 * zz                                 # linha da boca: sobe para trás (sorriso)
    for i_, ((za, wa), (zb, wb)) in enumerate(zip(MX, MX[1:])):
        g.tube(H, hf.p(0, YM(za) + 1.2, za), hf.p(0, YM(zb) + 1.2, zb), (wa + wb) / 2, 1.5 + 0.05 * (i_ % 2), {"part": "head", "s0": za}, dorsal=y, octa=1, ext=0.4)
    for sx in (1, -1):
        # maçãs do rosto (placas da face) acima dos cantos da boca e sobrancelha em lâmina
        loft(g, H, [(hf.p(sx * 6.0, 4.6, 0), 2.2, 2.4), (hf.p(sx * 5.2, 4.0, 11), 1.8, 1.9), (hf.p(sx * 3.8, 3.4, 20), 1.2, 1.4)], "head", y, octa=6)
        BR = g.bone(f"rb_brow_{'l' if sx > 0 else 'r'}", H, hf.p(sx * 6.0, 10.6, 1))      # 8.26: sobrancelha em lâmina num osso (expressão)
        loft(g, BR, [(hf.p(sx * 6.0, 10.6, 1), 1.9, 1.6), (hf.p(sx * 5.4, 8.8, 11), 1.6, 1.3), (hf.p(sx * 3.6, 6.2, 19), 1.1, 0.9)], "head", y, octa=1)
        g.blade(BR, hf.p(sx * 6.0, 10.0, 7), hf.p(sx * 11, 15.0, -5), 3.6, {"part": "blade"}, up=nz(x * sx + y * 0.5), shape="spike")
        eye_box(g, H, hf.p(sx * 5.8, 7.8, 10.8), nz(x * sx + f * 0.55), nz(f - y * 0.45 - x * sx * 0.3), (0.9, 2.6, 6.0))
        # dentes de cima (serra) na lateral do maxilar, um pouco para fora da pele
        A = hf.p(sx * (MX[0][1] + 0.35), YM(0.5) + 0.2, 0.5); B = hf.p(sx * (MX[-1][1] + 0.35), YM(28.5) + 0.2, 28.5)
        teeth_row(g, H, A, B, nz(-y - f * 0.08), 8, 3.3)
        # 'presas' brancas curvas pendendo das bochechas (mandíbulas laterais da arte)
        p0 = hf.p(sx * 7.2, 3.2, 2)
        cone(g, H, bez(p0, p0 + x * sx * 5 - y * 3 + f * 2, p0 + x * sx * 3 - y * 14 + f * 7, 5), 1.3, 0.35, part="horn")
        p1 = hf.p(sx * 6.8, 5.6, -4)
        cone(g, H, bez(p1, p1 + x * sx * 6 - y * 1 - f * 2, p1 + x * sx * 6.5 - y * 10 + f * 3, 4), 1.0, 0.3, part="horn")
        # chifres-lâmina brancos atrás da gema (abrem para os lados e para cima)
        q = hf.p(sx * 3.6, 12.0, -1)
        cone(g, H, bez(q, q + x * sx * 7 + y * 5 - f * 4, q + x * sx * 12 + y * 15 - f * 9, 5), 1.7, 0.35, part="horn")
        g.box(H, hf.p(sx * 1.6, 3.4, 30.0), np.column_stack([x, y, f]), (1.0, 0.8, 1.0), {"part": "nostril"})
    teeth_row(g, H, hf.p(MX[-1][1], YM(28.5) + 0.2, 28.9), hf.p(-MX[-1][1], YM(28.5) + 0.2, 28.9), nz(-y - f * 0.08), 4, 2.4)
    # interior vermelho da boca (entre os maxilares)
    g.tube(H, hf.p(0, YM(2) - 1.2, 2), hf.p(0, YM(14) - 1.2, 14), 4.6, 1.5, {"part": "palate"}, dorsal=y, octa=1)
    g.tube(H, hf.p(0, YM(14) - 1.2, 13), hf.p(0, YM(27) - 1.2, 27), 3.0, 1.4, {"part": "palate"}, dorsal=y, octa=1)
    # mandíbula (osso rb_jaw): bloco com a lateral reta para a fileira de baixo, queixo pontudo
    MJ = [(1, 5.8), (12, 5.0), (22, 3.8), (29, 2.6)]
    for i_, ((za, wa), (zb, wb)) in enumerate(zip(MJ, MJ[1:])):
        g.tube(J, hf.p(0, YM(za) - 3.4, za), hf.p(0, YM(zb) - 3.4, zb), (wa + wb) / 2, 1.4 + 0.05 * (i_ % 2), {"part": "jaw", "s0": za}, dorsal=y, octa=1, ext=0.4)
    loft(g, J, [(hf.p(0, YM(4) - 5.2, 4), 4.6, 1.8), (hf.p(0, YM(18) - 5.0, 18), 3.6, 1.6), (hf.p(0, YM(29) - 4.6, 29.5), 1.8, 1.4)], "jaw", y, octa=6)
    for sx in (1, -1):
        teeth_row(g, J, hf.p(sx * (MJ[0][1] + 0.35), YM(1) - 2.2, 1), hf.p(sx * (MJ[-1][1] + 0.35), YM(29) - 2.2, 29), nz(y + f * 0.05), 8, 2.9)
        g.blade(J, hf.p(sx * 3.6, YM(20) - 6.2, 20), hf.p(sx * 6.5, YM(6) - 9.5, 6), 3.0, {"part": "blade"}, up=x * sx, shape="spike")
    teeth_row(g, J, hf.p(MJ[-1][1], YM(29) - 2.2, 29.4), hf.p(-MJ[-1][1], YM(29) - 2.2, 29.4), nz(y + f * 0.05), 4, 2.0)
    # gema dourada: losango alto facetado (2 meias-faces em ângulo) com moldura escura
    gc = hf.p(0, 13.4, 12.0); gu = nz(y * 0.80 - f * 0.60); gn = nz(np.cross(x, gu))
    if gn @ f < 0: gn = -gn
    top, bot = gc + gu * 19, gc - gu * 8.5
    for sx in (1, -1):
        side = gc + x * sx * 5.0 + gn * 0.2
        g.plate(H, [top + gn * 1.0, side, bot + gn * 1.0, gc + gn * 2.6], {"part": "gem", "facet": sx}, normal_hint=gn - x * sx * 0.35)
    g.plate(H, [top + gu * 1.8 - gn * 0.3, gc + x * 6.2 - gn * 0.3, bot - gu * 1.4 - gn * 0.3, gc - x * 6.2 - gn * 0.3], {"part": "gemframe", "axis": (bot, top)}, normal_hint=gn)
    # cabeleira azul: mechas (cada uma uma fita de 4 placas numa curva suave, ponta repartida em fios) em 3 grupos com 2 ossos cada
    HAIR_BONES.clear()
    groups = (("top", 0, 8), ("l", 1, 6), ("r", -1, 6))
    for gname, gs, nstr in groups:
        piv = hf.p(gs * 5, 12, 0)
        b0 = g.bone(f"rb_hair_{gname}0", H, piv); b1 = g.bone(f"rb_hair_{gname}1", b0, piv - f * 20 + y * 18)
        HAIR_BONES.extend([b0, b1])
        for k in range(nstr):
            t = k / max(1, nstr - 1)
            a = (t - 0.5) * 64 if gname == "top" else gs * (40 + t * 62)
            Ra = rot_axis(f, a); radial = Ra @ y
            zb = (3.5 - 6.0 * t) if gname != "top" else (4.5 - 3.0 * (k % 2))
            base = hf.p(0, 6.6, zb) + radial * 5.8
            Lk = (58 + 10 * math.cos(math.radians(a)) + 6 * ((k * 7) % 3)) * (1.0 if gname == "top" else 0.85)
            rise = 1.0 if gname == "top" else 0.45
            P0 = base; P1 = base + (radial * 0.45 + y * 0.55 * rise) * Lk * 0.55 - f * Lk * 0.1
            P2 = base + radial * Lk * (0.3 + 0.12 * (k % 2)) + y * Lk * (0.28 * rise - 0.1) - f * Lk * 0.85
            pts = bez(P0, P1, P2, 4)
            tang = [nz(np.cross(nz(pts[i + 1] - pts[i]), radial)) for i in range(4)]
            tw = 1 if k % 2 else -1
            wdir = [nz(tang[i] + radial * 0.25 * tw * i) for i in range(4)]
            ws = [3.4, 6.4, 6.8, 5.2, 0.6]
            ribbon(g, b0, pts[:3], ws[:3], wdir[:2], "hair", {"strand": k + 10 * (gs + 1), "tt": 0})
            ribbon(g, b1, pts[2:], ws[2:], wdir[2:], "hair", {"strand": k + 10 * (gs + 1), "tt": 1}, fork=3)
    # fios soltos finos entre as mechas (dão leveza à silhueta)
    for k in range(3):
        a = (k / 2 - 0.5) * 150; Ra = rot_axis(f, a); radial = Ra @ y
        base = hf.p(0, 6.6, 1.0) + radial * 5.6; Lk = 50 + 8 * (k % 2)
        pts = bez(base, base + (radial * 0.6 + y * 0.7) * Lk * 0.5, base + radial * Lk * 0.45 + y * Lk * 0.05 - f * Lk * 0.8, 3)
        bn = HAIR_BONES[0] if abs(a) < 40 else (HAIR_BONES[2] if a > 0 else HAIR_BONES[4])
        ribbon(g, bn, pts, [1.6, 2.2, 1.6, 0.0], [nz(np.cross(nz(pts[i + 1] - pts[i]), radial)) for i in range(3)], "hair", {"strand": 40 + k, "tt": 0.5})

# ==================================================================== pintura (herda o shader dos dragões de referência)
class SerpentShader(R.Shader):
    def base(self, z, P, N, loc, face, cb):
        part = z.get("part", "body"); k = z.get("kind", "box")
        if k == "plate" and part in ("crystal", "teethrow", "scute", "gemframe", "hair", "gem", "crest", "fin", "blade"):
            return self.plate2(z, P, part, face)
        return super().base(z, P, N, loc, face, cb)

    def skin(self, z, P, part):
        col = super().skin(z, P, part)
        # volume (sombreado de forma, como a arte cel-shaded): sombra central nos flancos baixos + brilho do dorso
        if part in ("body", "tail", "neck", "limb", "head", "jaw"):
            s, ang, r = tube_coords(z, P); a = np.abs(ang) / math.pi
            core = np.exp(-((a - 0.5) / 0.12) ** 2) * 0.16
            hi = np.exp(-((a - 0.16) / 0.1) ** 2) * self.p.get("hilite", 0.10)
            col = col * (1 - core)[:, None] + hi[:, None]
            if self.p.get("net_lines") and part in ("body", "tail", "neck", "limb"):
                pass
        return np.clip(col, 0, 1)

    def plate_q(self, z, P):
        L2 = (P - z["pc"]) @ z["pM"]; q = L2[:, :2]
        ins, dist = poly_inside_dist(q, z["poly"])
        return q, ins, dist

    def plate2(self, z, P, part, face):
        p = self.p; out = np.ones((len(P), 4)); q, ins, dist = self.plate_q(z, P)
        a, b = z.get("axis", (None, None))
        if a is not None:
            d3 = np.asarray(b) - np.asarray(a); Lx = max(1e-6, np.linalg.norm(d3)); t = np.clip(((P - a) @ d3) / (Lx * Lx), 0, 1)
            # lado (com sinal) em relação ao eixo, no plano da placa
            nrm = z["pM"][:, 2]; sd = np.cross(d3 / Lx, nrm); lat = (P - a) @ sd
        else:
            t = np.zeros(len(P)); lat = np.zeros(len(P)); Lx = 1
        if part == "crystal":    # prisma: faceta clara de um lado do eixo, escura do outro, aresta brilhante, base esverdeada
            c = lerpc(p["cry0"], p["cry2"], smooth(0.0, 0.55, t)); c = c * (1 - smooth(0.5, 1.0, t))[:, None] + p["cry1"][None, :] * smooth(0.5, 1.0, t)[:, None]
            fac = np.where(lat > 0, 1.08, 0.78) if z.get("facet", 1) == 1 else np.where(lat > 0, 0.95, 0.7)
            ridge = np.exp(-(lat / 0.45) ** 2) * 0.35
            col = c * fac[:, None] + ridge[:, None]
            col = col * (1 - 0.55 * smooth(0.9, 0.0, dist))[:, None] + p["cry0"][None, :] * 0.3 * smooth(0.9, 0.0, dist)[:, None]
        elif part == "teethrow":
            col = lerpc(p["teeth1"], p["teeth0"], smooth(0.2, 1.0, t)) * (0.9 + 0.1 * np.cos(lat * 2.4))[:, None]
            col = col * (1 - 0.6 * smooth(0.55, 0.0, dist))[:, None]
            col = np.where((t < 0.12)[:, None], p["mouth"][None, :] * 0.6, col)
        elif part == "scute":    # placa de armadura: branca, borda escura, sombra lilás na metade de baixo, brilho na de cima
            col = lerpc(p["scute0"], p["scute1"], smooth(0.1, 1.0, t)) * (0.92 + 0.12 * fbm(q[:, 0] * 0.3, q[:, 1] * 0.3, 71))[:, None]
            low = smooth(-1, 2, -lat) * 0.25
            col = col * (1 - low)[:, None] + p["lilac"][None, :] * low[:, None]
            rim = smooth(0.8, 0.0, dist)
            col = col * (1 - 0.85 * rim)[:, None] + p["scute_s"][None, :] * (0.85 * rim)[:, None]
        elif part == "gemframe":
            col = np.tile(p["seam"] * 0.6, (len(P), 1)); col = col + smooth(1.6, 0.0, dist)[:, None] * 0.25
        elif part == "gem":      # faceta dourada: degradê, brilho perto da aresta central, risca escura (como a arte)
            fz = z.get("facet", 1); cen = smooth(0, 4, dist)
            col = lerpc(p["gem0"], p["gem1"], np.clip(0.25 + 0.6 * cen + (0.18 if fz > 0 else -0.12), 0, 1))
            streak = np.exp(-((q[:, 0] * 0.6 + q[:, 1] * 0.2) / 0.7) ** 2) * 0.3
            col = col * (1 - streak)[:, None] + p["gem0"][None, :] * 0.4 * streak[:, None]
            col = col * (1 - 0.6 * smooth(0.9, 0.0, dist))[:, None]
            if self.sw and "gem" in self.sw:
                from dragons_ref import sw_sample
                col = col * 0.7 + sw_sample(self.sw["gem"], q[:, 0], q[:, 1]) * 0.3
        elif part == "hair":     # mecha: azul escuro na raiz -> claro, faixa de brilho, borda escura fina
            tt = z.get("t0", 0) + (z.get("t1", 1) - z.get("t0", 0)) * t
            tt = np.clip(tt * 0.5 + 0.5 * z.get("tt", 0), 0, 1)
            col = lerpc(p["hair0"], p["hair1"], smooth(0.0, 0.7, tt))
            shine = np.exp(-((lat - 0.4) / 0.8) ** 2) * smooth(0.15, 0.6, tt) * 0.5
            col = col * (1 - shine)[:, None] + p["hair2"][None, :] * shine[:, None]
            col = col * (1 - 0.45 * z.get("layer", 0) * 0.5)
            st = 0.5 + 0.5 * np.cos(lat * 2.4 + z.get("strand", 0) * 1.7 + tt * 2.0)      # fios (riscas escuras ao longo da mecha)
            col = col * (1 - 0.38 * smooth(0.72, 0.98, st))[:, None] + p["hair2"][None, :] * (0.12 * smooth(0.1, 0.0, st))[:, None]
            col = col * (1 - 0.6 * smooth(0.7, 0.0, dist))[:, None]
            if self.sw and "hair" in self.sw:
                from dragons_ref import sw_sample
                col = col * 0.75 + sw_sample(self.sw["hair"], lat * 3 + z.get("strand", 0) * 7, tt * 40) * 0.25
        elif part == "crest":    # placa da juba: base escura, vermelho vivo, ponta clara; sombra da camada de baixo
            col = lerpc(p["crest0"], p["crest1"], smooth(0.0, 0.45, t))
            col = col * (1 - smooth(0.6, 1.0, t) * 0.0)[:, None] + p["crest2"][None, :] * (smooth(0.75, 1.0, t) * 0.35)[:, None]
            fac = np.where(lat > 0, 1.0, 0.72)
            col = col * fac[:, None] * (1 - 0.18 * z.get("layer", 0))
            col = col * (1 - 0.65 * smooth(0.9, 0.0, dist))[:, None]
            if self.sw and "crest" in self.sw:
                from dragons_ref import sw_sample
                col = col * 0.7 + sw_sample(self.sw["crest"], lat * 2 + t * 4, t * Lx) * 0.3
        elif part == "fin":
            rib = 0.5 + 0.5 * np.cos(lat * 1.7 + t * 2)
            col = lerpc(p["fin0"], p["fin1"], smooth(0.0, 0.8, t)) * (0.86 + 0.18 * rib)[:, None]
            col = col * (1 - 0.6 * smooth(0.9, 0.0, dist))[:, None]
        elif part == "blade":
            col = lerpc(p["blade0"], p["blade1"], smooth(0.0, 0.5, t)) * np.where(lat > 0, 1.05, 0.8)[:, None]
            col = col * (1 - 0.55 * smooth(0.9, 0.0, dist))[:, None]
        out[:, :3] = np.clip(col, 0, 1); out[:, 3] = ins.astype(float)
        return out

def framed_targets(pts, ups):
    """como chain_targets, mas cada osso também alinha o DORSO para cima (o corpo esticado não fica torcido com a barriga de lado,
    mesmo saindo de uma espiral): rotação local (euler Bedrock) de cada osso para apontar em dirs[i] com o dorso em +Y"""
    def fn(_pts, dirs, R0=np.eye(3)):
        out = []; Rp = R0
        for i in range(len(pts) - 1):
            d0 = nz(pts[i + 1] - pts[i]); u0 = ups[i]
            m = V(0, 1, 0) - dirs[i] * dirs[i][1]
            Rw = R.frame_rot(d0, u0, dirs[i], m if np.linalg.norm(m) > 1e-3 else V(0, 0, -1))
            out.append(R.bed_from_M(Rp.T @ Rw)); Rp = Rw
        return out, Rp
    return fn

# ==================================================================== animação dos ossos novos (somada às animações da serpente)
def anims_extra(A, info):
    """juba/cabelo/bigodes ondulam; o leque de lâminas abre no chão/pairando e recolhe para trás no planeio/mergulho (em camadas, sem se cruzar);
    a ponta da cauda balança. Só query.anim_time + math.* (mesmas regras das outras animações)."""
    S_, T, bell, sm = R.S_, R.T, R.bell, R.sm
    eb = info["extra_bones"]
    FLYK = {"fly_hover": 0.35, "fly_rise": 0.8, "fly_glide": 0.9, "fly_dive": 1.0}
    FOLD = {"idle": 0.0, "walk": 0.45, "fly_hover": 0.15, "fly_rise": 0.6, "fly_glide": 0.85, "fly_dive": 1.0}
    for key, a in A.items():
        ab = R.AB(); fk = FLYK.get(key, 0.0); fast = 1.0 + 1.6 * fk
        for bn in eb.get("mane", []):
            sg = 1 if bn.endswith("_l") else -1
            ab.add(bn, rot=(f"{round(-10 * fk, 1)} + " + S_(95 * fast, 0, 3 + 2 * fk), S_(61 * fast, 30, sg * 3), S_(83 * fast, 50 * sg, sg * (4 + 2 * fk))))
        for b0, b1, sg in eb.get("whisk", []):
            ab.add(b0, rot=(f"{round(-8 * fk, 1)} + " + S_(70 * fast, 0, 5), S_(53 * fast, 20, sg * 7), 0))
            ab.add(b1, rot=(S_(70 * fast, -70, 8), S_(53 * fast, -50, sg * 10), 0))
        hb = eb.get("hair", [])
        for i in range(0, len(hb), 2):
            b0, b1 = hb[i], hb[i + 1]; sg = 1 if "_l" in b0 else (-1 if "_r" in b0 else 0)
            ab.add(b0, rot=(f"{round(-14 * fk, 1)} + " + S_(80 * fast, i * 20, 3 + 1.5 * fk), S_(47 * fast, i * 35, 3), S_(66 * fast, i * 40, 3 + 2 * abs(sg))))
            ab.add(b1, rot=(f"{round(-10 * fk, 1)} + " + S_(80 * fast, i * 20 - 60, 6 + 3 * fk), S_(47 * fast, i * 35 - 50, 5), S_(66 * fast, i * 40 - 60, 4)))
        fb = eb.get("fan", [])
        if fb:
            fo = FOLD.get(key, 0.0)
            for bn in fb:
                sg = 1 if "_l" in bn else -1
                if bn in FAN_DIRS:
                    # fecha o leque: cada lâmina gira na direção da 1a (fica 25% da abertura -> camadas, sem cruzar nem coincidir)
                    sx, dk = FAN_DIRS[bn]; d0 = FAN_DIRS[f"rb_fan_{'l' if sx > 0 else 'r'}0"][1]
                    if fo > 0 and np.linalg.norm(dk - d0) > 1e-6:
                        Rk = R.rot_between(dk, nz(dk + (d0 - dk) * 0.75 * fo))
                        ab.add(bn, rot=tuple(round(v, 1) for v in R.bed_from_M(Rk)))
                    k = int(bn[-1])
                    ab.add(bn, rot=(S_(80, k * 30, 2.5 * (1 - fo) + 0.8), 0, S_(80, k * 30 + 40, sg * (2.5 * (1 - fo) + 0.8))))
                else:
                    # recolhe o leque inteiro para baixo/trás, rente às costas (ao longo do corpo da serpente)
                    if fo > 0:
                        a0 = nz(V(sg * 0.65, 0.75, 0.5)); a1 = nz(V(sg * 0.3, -0.72, 0.8))
                        Rf = R.rot_between(a0, a1); ax = np.array([Rf[2, 1] - Rf[1, 2], Rf[0, 2] - Rf[2, 0], Rf[1, 0] - Rf[0, 1]])
                        ang = math.degrees(math.acos(max(-1, min(1, (np.trace(Rf) - 1) / 2))))
                        Rp = rot_axis(ax, ang * fo)
                        ab.add(bn, rot=tuple(round(v, 1) for v in R.bed_from_M(Rp)))
                    if key == "roar": ab.add(bn, rot=(f"-12 * {bell(0.1, 1.3)}", 0, f"{sg * 14} * {bell(0.1, 1.3)}"))
        if eb.get("fin"):
            ab.add(eb["fin"], rot=(S_(90 * fast, 0, 4), S_(140 * fast, 20, 9), 0))
        if key in ("bite", "claw", "tail", "roar", "breath", "hurt", "lift", "land", "death"):
            L = a.get("animation_length", 1.0)
            for bn in list(ab.b):     # nas ações (somadas ao ciclo), só um reforço curto para não dobrar a ondulação
                for ch in ab.b[bn].values():
                    for i in range(3): ch[i] = [f"({x}) * {bell(0, L)} * 0.5" if isinstance(x, str) else 0 for x in ch[i]]
        a["bones"].update(ab.json(a.get("animation_length", 3600))["bones"])
    return A
