"""Dragões Verdadeiros remodelados a partir das referências do usuário (só como guia de forma e paleta; tudo desenhado por código):
  Veldora   - dragão alado bípede agachado, negro-azulado com manchas reticuladas azuis, plumas brancas nos ombros, asas azuis
  Velgrynd  - dragão oriental serpentino vermelho (escamas em losango), barriga creme em placas, chifres claros, bigodes
  Velzard   - dragão serpentino branco-prateado com armadura de lâminas, juba azul, cristal dourado na testa, sorriso de dentes
  Veldanava - dragão ocidental quadrúpede azul-turquesa, crista de penas/espinhos no pescoço arqueado, asas translúcidas
Gera (idempotente, chamado pelo build.sh):
  RP/models/entity/etheria_ref_<n>.geo.json        geometria (cubos girados, UV por face, 1024x1024)
  RP/textures/entity/etheria_ref_<n>.png            textura pintada em 3D (escamas por zona, placas da barriga, membranas com veias)
  RP/animations/etheria_ref_<n>.animation.json      idle, andar, voo (pairar/subir/planar/mergulhar + inclinação), ataques, sopro, morte
  RP/animation_controllers/etheria_ref_dragons.animation_controllers.json  locomoção e ações (propriedades numéricas)
  e liga tudo nas entidades (RP veldora/velgrynd/velzard/veldanava + propriedades no BP).
Uso: python3 tools/dragons_ref.py [--only nome] [--no-tex]"""
import json, math, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dragon_skin as DSK
from dragon_kit import (Geo, V, nz, pack, paint, tube_coords, rhombs, voronoi, fbm, vnoise, hash2, smooth, poly_inside_dist,
                        rot_axis, frame)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP"); BP = os.path.join(ROOT, "LegacyOfEtheria_BP")
TEX = 1024

# ==================================================================== utilidades de forma
def catmull(ctrl, n):
    """n+1 pontos igualmente espaçados (comprimento de arco) numa Catmull-Rom pelos pontos de controle"""
    C = [np.asarray(c, float) for c in ctrl]; C = [C[0] * 2 - C[1]] + C + [C[-1] * 2 - C[-2]]
    dense = []
    for i in range(1, len(C) - 2):
        p0, p1, p2, p3 = C[i - 1], C[i], C[i + 1], C[i + 2]
        for k in range(24):
            t = k / 24
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    dense.append(C[-2]); D = np.array(dense)
    seg = np.linalg.norm(np.diff(D, axis=0), axis=1); acc = np.concatenate([[0], np.cumsum(seg)])
    out = []
    for j in range(n + 1):
        s = acc[-1] * j / n; i = min(np.searchsorted(acc, s), len(D) - 1)
        if i == 0: out.append(D[0]); continue
        t = (s - acc[i - 1]) / max(1e-9, acc[i] - acc[i - 1]); out.append(D[i - 1] + (D[i] - D[i - 1]) * t)
    return np.array(out)

def transport(pts, up0):
    """vetores 'dorso' ao longo da curva (transporte paralelo, sem torção)"""
    ups = []; u = np.asarray(up0, float)
    for i in range(len(pts)):
        d = nz(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]) if len(pts) > 1 else V(0, 0, 1)
        u = nz(u - d * (u @ d)); ups.append(u)
    return ups

def chain(g, prefix, parent, pts, radii, part, up0=(0, 1, 0), s0=0.0, octa=True, ext=0.6, sub=1, ups=None, extra=None):
    """ossos encadeados (um por segmento, pivô no início); radii[i] = (rw, rh). Devolve (nomes, ups, s final)."""
    ups = ups or transport(pts, up0); names = []; par = parent; s = s0
    n = len(pts) - 1
    for i in range(n):
        nm = f"{prefix}{i}"; g.bone(nm, par, pts[i]); names.append(nm); par = nm
        rw = (radii[i][0] + radii[i + 1][0]) / 2; rh = (radii[i][1] + radii[i + 1][1]) / 2
        z = {"part": part, "s0": s}
        if extra: z.update(extra)
        g.tube(nm, pts[i], pts[i + 1], rw, rh, z, dorsal=(ups[i] + ups[i + 1]) / 2, octa=octa, ext=ext)
        s += float(np.linalg.norm(pts[i + 1] - pts[i]))
    return names, ups, s

def lerp(a, b, t): return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * t

class HF:
    """referencial da cabeça: origem O, eixos lateral x, cima y, frente f"""
    def __init__(self, O, fwd, up):
        self.O = np.asarray(O, float); M = frame(np.asarray(fwd, float), np.asarray(up, float))
        self.f = M[:, 1]; self.y = M[:, 2]; self.x = np.cross(self.y, self.f)
    def p(self, x, y, z): return self.O + self.x * x + self.y * y + self.f * z
    def v(self, x, y, z): return self.x * x + self.y * y + self.f * z

def claw(g, bone, base, d, L, r, part="claw", down=None, bend=35, z=None):
    """garra curva: 2 tubos afinando"""
    base = np.asarray(base, float); d = nz(d); down = nz(down if down is not None else (0, -1, 0))
    ax = np.cross(d, down)
    p1 = base + d * L * 0.55
    d2 = rot_axis(ax, -bend) @ d if np.linalg.norm(ax) > 1e-6 else d
    p2 = p1 + d2 * L * 0.5
    zz = {"part": part, "tip0": base, "tip1": p2}
    if z: zz.update(z)
    g.tube(bone, base, p1, r, r, zz, dorsal=-down, octa=False, ext=0.2)
    g.tube(bone, p1, p2, r * 0.6, r * 0.6, zz, dorsal=-down, octa=False, ext=0.2)

def horn(g, bone, base, pts_dir, L, r0, part="horn", n=3, curl=(0, 0, 0), up=(0, 1, 0)):
    """chifre/espinho cônico em n segmentos, curvando por 'curl' (eixo*graus por segmento)"""
    p = np.asarray(base, float); d = nz(pts_dir); ax = np.asarray(curl[:3] if len(curl) > 3 else curl, float)
    zz = {"part": part, "tip0": p.copy()}
    segs = []
    for i in range(n):
        q = p + d * (L / n); segs.append((p, q, r0 * (1 - i / n) + 0.25)); p = q
        if np.linalg.norm(ax) > 0: d = rot_axis(ax, np.linalg.norm(ax)) @ d
    zz["tip1"] = p
    for a, b, r in segs: g.tube(bone, a, b, r, r, zz, dorsal=up, octa=r > 1.2, ext=0.15)

def crescent(g, bone, base, out, back, L, W, up, part="blade2", n=10, hook=0.9, thin=0.35):
    """lâmina em foice/crescente (placa): sai em 'out', curva para 'back'; borda convexa grossa, côncava fina"""
    base = np.asarray(base, float); out = nz(out); back = nz(back)
    P0, P1, P2 = base, base + out * L * 0.75, base + out * L * 0.55 + back * L * hook
    cur = lambda t: (1 - t) ** 2 * P0 + 2 * (1 - t) * t * P1 + t * t * P2
    tan = lambda t: nz(2 * (1 - t) * (P1 - P0) + 2 * t * (P2 - P1))
    nrm = nz(np.cross(out, back)); nrm = nrm if nrm @ np.asarray(up, float) >= 0 else -nrm
    A_, B_ = [], []
    for i in range(n + 1):
        t = i / n; c = cur(t); w = nz(np.cross(nrm, tan(t)))
        if w @ (P1 - (P0 + P2) / 2) < 0: w = -w            # w aponta para o lado convexo
        hw = W / 2 * math.sin(math.pi * min(1.0, t * 1.08)) ** 0.6 * (1 - 0.55 * t) if t < 0.99 else 0
        A_.append(c + w * hw); B_.append(c - w * hw * thin)
    pts = A_ + B_[::-1]
    return g.plate(bone, pts, {"part": part, "axis": (P0, P2)}, normal_hint=nrm)

# ==================================================================== pintura
def C(*h):
    """cores em hex -> np.array 0..1"""
    out = [np.array([int(x[i:i + 2], 16) / 255 for i in (1, 3, 5)]) for x in h]
    return out[0] if len(out) == 1 else out

def lerpc(a, b, t):
    t = np.asarray(t, float)
    return a[None, :] * (1 - t[:, None]) + b[None, :] * t[:, None]

# ==================================================================== amostras da arte de referência (uso pessoal)
# As imagens do usuário ficam em tools/dragon_refimg/ (fora do git; ou ETHERIA_DRAGON_REFS=pasta). Se existirem, cada região do modelo
# (dorso/flanco, barriga, membrana, crista, juba, gema) é pintada com um recorte da região correspondente da arte, repetido em espelho
# nas coordenadas do tubo/placa (sem costura). Sem as imagens, a textura é 100% procedural (é o que vai para o git/build limpo).
REFDIR = os.environ.get("ETHERIA_DRAGON_REFS", os.path.join(ROOT, "tools", "dragon_refimg"))
# nome -> chave -> (arquivo, recorte [x0,y0,x1,y1] em fração da imagem, tamanho do ladrilho em unidades do modelo, peso da arte)
# 8.28: os recortes da arte (dorso/barriga/membrana) liam como textura de pedra -> a pele agora é 100% procedural (escamas imbricadas).
# O mecanismo continua aqui (e o fallback sem imagens é o mesmo resultado); só pequenos detalhes ainda podem vir da arte.
SWATCH = {}

def load_swatches(name):
    """recortes da arte (arrays 0..1) ou None se as imagens não estiverem na máquina"""
    out = {}
    for k, (f, b, ts, wgt) in SWATCH.get(name, {}).items():
        fp = os.path.join(REFDIR, f)
        if not os.path.exists(fp): return None
        im = Image.open(fp).convert("RGB"); W_, H_ = im.size
        c = im.crop((int(b[0] * W_), int(b[1] * H_), int(b[2] * W_), int(b[3] * H_)))
        out[k] = (np.asarray(c, np.float32) / 255.0, float(ts), float(wgt))
    return out or None

def sw_sample(sw, u, v):
    """amostra bilinear com repetição espelhada; u, v em unidades do modelo"""
    A, ts, _ = sw; h, w = A.shape[:2]
    def mir(x, n):
        x = np.mod(x, 2.0 * ts) / ts; x = np.where(x > 1, 2 - x, x); return np.clip(x * (n - 1), 0, n - 1.001)
    x = mir(np.asarray(u, float), w); y = mir(np.asarray(v, float), h)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx_ = (x - x0)[:, None]; fy_ = (y - y0)[:, None]
    return (A[y0, x0] * (1 - fx_) * (1 - fy_) + A[y0, x0 + 1] * fx_ * (1 - fy_) + A[y0 + 1, x0] * (1 - fx_) * fy_ + A[y0 + 1, x0 + 1] * fx_ * fy_)

class Shader:
    def __init__(self, pal, sw=None): self.p = pal; self.sw = sw; self.ao = None
    def __call__(self, z, P, N, loc, face, cb):
        out = self.base(z, P, N, loc, face, cb)
        if self.ao is not None:                     # 8.28: oclusão ambiente pintada
            part = z.get("part", "body")
            if part not in ("eye", "gem", "gemframe"):
                if z.get("kind") == "plate":
                    ao = np.minimum(self.ao(P, N), self.ao(P, -np.asarray(N)))
                    ao = 1 - (1 - ao) * (0.45 if part == "membrane" else 0.8)
                else: ao = self.ao(P, N)
                ao = 1 - (1 - ao) * self.p.get("ao_k", 1.0)
                out[:, :3] = out[:, :3] * ao[:, None]
        return out
    def base(self, z, P, N, loc, face, cb):
        n = len(P); out = np.ones((n, 4))
        k = z.get("kind", "box"); part = z.get("part", "body")
        if k == "plate": return self.plate(z, P, part, face)
        if part == "grin": out[:, :3] = self.grin(z, P); return out
        if part in ("claw", "horn", "tooth", "spikecone", "nail"): out[:, :3] = DSK.cone(self, z, P, part); return out
        if part == "eye": out[:, :3] = DSK.eye(self, z, P, loc, face, cb); out[:, 3] = 0.6; return out   # 8.26: alfa 153 = brilho (entity_emissive_alpha)
        if part in ("mouth", "palate"): out[:, :3] = self.p["mouth"] * (0.75 + 0.3 * fbm(P[:, 0] * 0.4, P[:, 2] * 0.4 + P[:, 1] * 0.3, 3)[:, None]); return out
        if part == "nostril": out[:, :3] = self.p["mouth"] * 0.3; return out
        if part == "gem": out[:, :3] = self.gem(z, P, loc); return out
        if part in ("finger", "whisker") and z.get("kind") == "tube": out[:, :3] = DSK.finger(self, z, P, part); return out
        if self.p.get("pattern", "scales") not in ("chev", "armor"): out[:, :3] = DSK.skin(self, z, P, part); return out
        out[:, :3] = self.skin(z, P, part)
        return out

    # ---- pele (tubos)
    def skin(self, z, P, part):
        p = self.p; s, ang, r = tube_coords(z, P); R = z["R"]; w = ang * R; a = np.abs(ang) / math.pi
        sc = p["scale"] * (p.get("head_k", 0.55) if part in ("head", "jaw", "finger", "whisker") else 0.8 if part in ("limb", "toe") else 1.0)
        if part == "tail": sc *= max(0.55, min(1.0, R / 10))
        e, gr, cid = rhombs(s, w, sc, sc * 0.9)
        dors, flank, belly = p["dorsal"], p["flank"], p["belly"]
        if part in ("finger", "whisker"):
            col = lerpc(p.get("bone0", dors), p.get("bone1", flank), smooth(0.1, 0.9, a)) * (0.85 + 0.25 * (1 - gr))[:, None] * (1 - 0.35 * smooth(0.7, 1, e))[:, None]
            return np.clip(col, 0, 1)
        t = smooth(0.05, 0.5, a)
        base = lerpc(dors, flank, t)
        var = (cid - 0.5) * p.get("var", 0.18)
        pat = p.get("pattern", "rhomb")
        if pat == "mottle":                                     # Veldora: manchas reticuladas (células azuis com bordas negras)
            cs = p["cell"] * (0.6 if part in ("head", "jaw", "finger") else 0.8 if part in ("limb", "toe") else 1.0) * (max(0.5, min(1.0, R / 10)) if part == "tail" else 1.0)
            # manchas irregulares e alongadas (domínio deformado), rede negra grossa, mancha chapada com borda clara (como a arte)
            wx = (fbm(s * 0.07, w * 0.07, 61) - 0.5) * 1.6; wy = (fbm(s * 0.07 + 9, w * 0.07, 62) - 0.5) * 1.6
            ed, cell = voronoi(s / (cs * 1.35) + wx, w / cs + wy, 5)
            blue = lerpc(p["spot"], p["spot2"], cell ** 2) * (0.82 + 0.3 * smooth(0.05, 0.5, ed))[:, None]
            netw = p.get("net", 0.16) * (2.1 - 1.4 * smooth(0.0, 0.55, a))          # rede mais grossa no dorso
            m = smooth(netw, netw + 0.05, ed + 0.12 * (fbm(s * 0.3, w * 0.3, 63) - 0.5)) * (cell > p.get("spot_th", 0.5))
            base = base * (1 - m[:, None]) + blue * m[:, None]
        elif pat == "armor":                                    # Velzard: placas de armadura com bevel e sulcos escuros
            L = p["plate"]; f = (s / L) % 1.0; band = np.floor(s / L)
            bev = 0.88 + 0.22 * (1 - f) - 0.25 * smooth(0.82, 0.97, f)
            side = smooth(0.25, 0.55, a)
            pl = lerpc(p["dorsal"], p["flank"], side) * bev[:, None]
            seam = smooth(0.9, 0.99, f) + smooth(0.92, 0.99, 1 - np.abs(np.abs(ang) - 0.9) / 0.9 * 1.0) * 0
            groove = np.exp(-((np.abs(ang) - 1.15) / 0.06) ** 2)
            pl = pl * (1 - 0.65 * np.clip(seam + groove, 0, 1))[:, None] + p["seam"] * (0.65 * np.clip(seam + groove, 0, 1))[:, None]
            base = pl * (0.95 + 0.1 * hash2(band, np.floor(w / 8), 3))[:, None]
        elif pat == "chev":                                     # Velzard: segmentos em V (como a arte), sulco escuro entre eles
            L = p["plate"]; f = ((s + np.abs(w) * 0.55) / L) % 1.0
            side = smooth(0.15, 0.6, a)
            pl = lerpc(p["dorsal"], p["flank"], side) * (0.86 + 0.2 * (1 - f))[:, None]
            seam = smooth(0.93, 0.99, f) + smooth(0.03, 0.0, f) * 0.5
            base = pl * (1 - 0.55 * seam)[:, None] + p["seam"] * (0.55 * seam)[:, None]
        col = base * (1 + var)[:, None]
        # escamas: sombra na sobreposição, sulco escuro, brilho na borda livre
        ek = p.get("edge", 0.55)
        if pat == "chev":
            col = col * (0.96 + 0.06 * (1 - gr))[:, None]
        elif pat == "mottle":
            col = col * (0.95 + 0.08 * fbm(s * 0.5, w * 0.5, 64))[:, None]
        elif pat != "armor":
            shade = 0.8 + 0.32 * (1 - gr)
            col = col * shade[:, None]
            col = col * (1 - ek * smooth(0.62, 0.97, e))[:, None] + p["edgec"] * (ek * 0.6 * smooth(0.75, 1.0, e))[:, None]
            col = col + p.get("shine", 0.12) * smooth(0.35, 0.05, e)[:, None] * (1 - gr)[:, None] * (1 - t)[:, None]
        else:
            col = col * (0.93 + 0.12 * (1 - gr))[:, None] * (1 - 0.18 * smooth(0.8, 1.0, e))[:, None]
        bm = np.zeros(len(P))
        # barriga em placas (chevron) — tronco, pescoço, cauda e mandíbula
        if part in ("body", "neck", "tail", "jaw", "head", "limb") and p.get("belly_from", 0.62) < 1:
            b0 = p.get("belly_from", 0.62) + (0.08 if part in ("limb", "head") else 0)
            if part == "limb" and "limb_belly_from" in p: b0 = p["limb_belly_from"]
            bm = smooth(b0, b0 + 0.06, a)
            pw = p["bplate"] * (0.5 if part in ("head", "jaw") else 1.0) * max(0.5, min(1.2, R / 14))
            k = (s + np.abs(w) * 0.35) / pw; fk = k % 1.0
            bl = lerpc(belly, p["belly2"], smooth(0.2, 1.0, fk)) * (0.92 + 0.12 * fbm(s * 0.3, w * 0.3, 11))[:, None]
            seam = smooth(0.84, 0.97, fk) + smooth(0.08, 0.0, fk)
            bl = bl * (1 - 0.6 * seam)[:, None] + p["bseam"] * (0.6 * seam)[:, None]
            col = col * (1 - bm[:, None]) + bl * bm[:, None]
            rim = np.exp(-((a - b0 - 0.03) / 0.02) ** 2)
            col = col * (1 - 0.5 * rim)[:, None] + p.get("rim", p["bseam"]) * (0.5 * rim)[:, None]
        # dorso: crista escura
        if self.sw and "skin" in self.sw:          # arte de referência por cima (mesma máscara da barriga)
            sw = self.sw; ws = np.full(len(P), sw["skin"][2])
            ref = sw_sample(sw["skin"], s, w)
            if "skinb" in sw: ref = ref * (1 - t[:, None]) + sw_sample(sw["skinb"], s * 1.1 + 7, w) * t[:, None]
            if part == "body" and "torso" in sw and z.get("torso"): ref = sw_sample(sw["torso"], s, w)
            if "belly" in sw:
                bref = sw_sample(sw["belly"], w * 0.8, s)
                ref = ref * (1 - bm[:, None]) + bref * bm[:, None]; ws = ws * (1 - bm) + sw["belly"][2] * bm
            shade = 0.88 + 0.2 * (1 - smooth(0.0, 1.0, a))
            col = col * (1 - ws)[:, None] + ref * (shade * ws)[:, None]
        col = col * (1 - p.get("ridge", 0.25) * np.exp(-(ang / 0.18) ** 2))[:, None]
        return np.clip(col, 0, 1)

    def cone(self, z, P, part):
        p = self.p; a, b = z.get("tip0"), z.get("tip1")
        if a is None: t = np.zeros(len(P))
        else:
            d = b - a; t = np.clip(((P - a) @ d) / max(1e-6, d @ d), 0, 1)
        c0, c1 = {"claw": (p["claw0"], p["claw1"]), "nail": (p["claw0"], p["claw1"]), "horn": (p["horn0"], p["horn1"]),
                  "tooth": (p["tooth0"], p["tooth1"]), "spikecone": (p["spike0"], p["spike1"])}[part]
        col = lerpc(c0, c1, t ** 0.8)
        if part == "horn":
            ring = 0.9 + 0.1 * np.cos(t * 60) if p.get("horn_ring", 1) else 0.97 + 0.06 * smooth(0.3, 1.0, t)
            col = col * ring[:, None]
        col = col * (0.9 + 0.15 * fbm(P[:, 0] * 0.7, P[:, 1] * 0.7 + P[:, 2] * 0.5, 4))[:, None]
        return np.clip(col, 0, 1)

    def eye(self, z, P, loc, face, cb):
        p = self.p; sx, sy, sz = cb.size
        if face in ("east", "west"): u, v = loc[:, 2] / max(sz, 1e-6) * 2, loc[:, 1] / max(sy, 1e-6) * 2
        elif face in ("north", "south"): u, v = loc[:, 0] / max(sx, 1e-6) * 2, loc[:, 1] / max(sy, 1e-6) * 2
        else: u, v = loc[:, 0] / max(sx, 1e-6) * 2, loc[:, 2] / max(sz, 1e-6) * 2
        r = np.hypot(u, v)
        col = lerpc(p["eye1"], p["eye0"], np.clip(r, 0, 1))
        pupil = np.exp(-(u / 0.13) ** 2) * (np.abs(v) < 0.8)
        col = col * (1 - 0.85 * pupil)[:, None]
        col = col + 0.35 * np.exp(-((u + 0.3) ** 2 + (v - 0.35) ** 2) / 0.02)[:, None]
        col = col * (1 - 0.5 * smooth(0.85, 1.0, r))[:, None]
        return np.clip(col, 0, 1)

    def grin(self, z, P):
        """faixa da boca sorrindo: gengiva escura com fileira de dentes em serra (cima e baixo)"""
        s, ang, r = tube_coords(z, P); h = ((P - z["A"]) @ z["dors"]) / max(0.5, z["R"])
        saw = np.abs(((s / 2.0) % 1.0) - 0.5) * 2
        teeth = np.abs(h) > 0.12 + 0.75 * saw
        col = np.where(teeth[:, None], self.p["tooth1"][None, :] * (0.85 + 0.15 * np.abs(h))[:, None], self.p["mouth"][None, :] * (0.6 + 0.6 * np.abs(h))[:, None])
        col = np.where((np.abs(h) > 0.92)[:, None], self.p["flank"][None, :] * 0.7, col)
        return np.clip(col, 0, 1)

    def gem(self, z, P, loc):
        p = self.p; t = fbm(P[:, 0] * 0.8, P[:, 1] * 0.8 + P[:, 2] * 0.6, 21)
        col = lerpc(p["gem0"], p["gem1"], t)
        return np.clip(col, 0, 1)

    # ---- placas (membranas, penas, espinhos, barbatanas, juba)
    def plate(self, z, P, part, face="south"):
        p = self.p; out = np.ones((len(P), 4))
        L2 = (P - z["pc"]) @ z["pM"]; q = L2[:, :2]
        ins, dist = poly_inside_dist(q, z["poly"])
        if part == "gem":
            d = smooth(0, 2.5, dist); f = fbm(q[:, 0] * 0.6, q[:, 1] * 0.6, 21)
            col = lerpc(p["gem0"], p["gem1"], np.clip(d * 0.7 + 0.3 * f, 0, 1)) * (0.7 + 0.3 * d)[:, None]
            if self.sw and "gem" in self.sw: col = col * 0.3 + sw_sample(self.sw["gem"], q[:, 0], q[:, 1]) * (0.75 + 0.35 * d)[:, None] * 0.7
            out[:, :3] = np.clip(col, 0, 1); out[:, 3] = ins.astype(float); return out
        if part == "blade2":   # lâmina em crescente: face de cima clara (lilás-branca), face de baixo escura (como a arte)
            a, b = z["axis"]; d3 = b - a; t = np.clip(((P - a) @ d3) / (d3 @ d3), 0, 1)
            top = face == "south"
            c0, c1 = (p["blade1"], p["bladeT"]) if top else (p["bladeU"], p["blade1"])
            col = lerpc(c0, c1, t ** 0.7) * (1.0 if top else 0.85)
            # faixa escura (sombra da arte) ao longo do eixo, do lado côncavo
            lat = (q - z["poly"].mean(0)) @ np.array([0.0, 1.0])
            band = np.exp(-((dist - 2.2) / 1.6) ** 2) * (0.75 if not top else 0.35)
            col = col * (1 - band)[:, None] + p["blade0"] * band[:, None]
            rim = smooth(0.9, 0.0, dist)
            col = col * (1 - 0.5 * rim)[:, None] + p["seam"] * (0.5 * rim)[:, None]
            out[:, :3] = np.clip(col, 0, 1); out[:, 3] = ins.astype(float); return out
        if part == "membrane":
            return DSK.membrane(self, z, P, q, ins, dist)
            root = z["root2"]; d = q - root; rr = np.hypot(d[:, 0], d[:, 1]); ph = np.arctan2(d[:, 1], d[:, 0])
            veins = np.zeros(len(P)); va = z.get("veins", [])
            if va:   # veias radiais finas entre as principais
                ang = np.unwrap(np.array(sorted(va)))
                nmain = len(va); va = list(va) + list(np.linspace(ang.min(), ang.max(), 9))
            for k_, a0 in enumerate(va):
                da = np.angle(np.exp(1j * (ph - a0 - 0.02 * np.sin(rr * 0.08 + k_))))
                veins = np.maximum(veins, np.exp(-((da * rr) / (0.6 + rr * 0.006)) ** 2) * smooth(4, 14, rr) * (1.0 if k_ < nmain else 0.45))
            fine = fbm(q[:, 0] * 0.12, q[:, 1] * 0.12, 31)
            capil = 0.25 * smooth(0.62, 0.7, fbm(q[:, 0] * 0.05, q[:, 1] * 0.05, 43, 3)) * smooth(0.78, 0.7, fbm(q[:, 0] * 0.05, q[:, 1] * 0.05, 43, 3))
            col = lerpc(p["mem0"], p["mem1"], np.clip(rr / max(1.0, z.get("span", 100.0)), 0, 1))
            col = col * (0.9 + 0.2 * fine)[:, None]
            vm = np.clip(veins + capil * 0.6, 0, 1)
            col = col * (1 - vm * 0.45)[:, None] + p["vein"] * (vm * 0.45)[:, None]
            edge = smooth(2.2, 0.3, dist)
            col = col * (1 - 0.5 * edge)[:, None] + p["vein"] * (0.5 * edge)[:, None]
            if self.sw and "mem" in self.sw:
                # membrana: cor média da arte + só o relevo fino (modulação de brilho limitada -> sem faixas escuras do recorte)
                A_ = self.sw["mem"][0]; mc = A_.reshape(-1, 3).mean(0); sm_ = sw_sample(self.sw["mem"], q[:, 0], q[:, 1])
                lum = np.clip(sm_.mean(1) / max(1e-3, mc.mean()), 0.9, 1.08)
                k_ = self.sw["mem"][2]; col = col * (1 - k_) + (mc[None, :] * lum[:, None]) * (1 - 0.35 * vm)[:, None] * k_
            al = p["mem_a"] + (1 - p["mem_a"]) * np.clip(vm * 0.7 + edge, 0, 1)
            out[:, :3] = np.clip(col, 0, 1); out[:, 3] = np.where(ins, al, 0.0)
            return out
        a, b = z.get("axis", (None, None))
        if a is not None:
            d3 = b - a; Lx = np.linalg.norm(d3); t = np.clip(((P - a) @ d3) / (Lx * Lx), 0, 1)
            lat = np.linalg.norm((P - a) - np.outer(((P - a) @ d3) / (Lx * Lx), d3), axis=1)
        else:
            t = np.zeros(len(P)); lat = np.zeros(len(P)); Lx = 1
        key = {"feather": "fea", "plume": "plume", "crest": "crest", "fin": "fin", "spike": "spk", "hair": "hair", "blade": "blade", "scale": "crest"}.get(part, "crest")
        c0, c1 = p[key + "0"], p[key + "1"]
        col = lerpc(c0, c1, t ** 0.9)
        if part in ("feather", "plume", "crest", "hair"):
            rach = np.exp(-(lat / (0.35 + 0.02 * Lx)) ** 2)
            barbs = 0.5 + 0.5 * np.cos((t * Lx * 1.6 - lat * 1.3) * 2.2)
            col = col * (0.85 + 0.18 * barbs)[:, None]
            col = col * (1 - 0.25 * rach)[:, None] + p[key + "1"] * (0.25 * rach)[:, None] if part != "plume" else col + 0.15 * rach[:, None]
        if self.sw and part in ("crest", "hair") and part in self.sw:
            k_ = self.sw[part][2]; col = col * (1 - k_) + sw_sample(self.sw[part], lat * 3 + t * 5, t * Lx) * k_
        if part == "fin":
            rib = 0.5 + 0.5 * np.cos(lat * 1.6)
            col = col * (0.85 + 0.2 * rib)[:, None]
        if part == "blade":
            col = col * (0.82 + 0.25 * smooth(0, 1, lat / (1 + 0.15 * Lx)))[:, None]
        edge = smooth(1.1, 0.0, dist)
        col = col * (1 - p.get("plate_edge", 0.45) * edge)[:, None]
        out[:, :3] = np.clip(col, 0, 1); out[:, 3] = ins.astype(float)
        return out

def write_tex(geo, shader, path):
    dens = pack(geo, TEX, TEX, 2.0)
    im = paint(geo, TEX, TEX, shader)
    im.save(path, optimize=True)
    return dens

# ==================================================================== asas articuladas (úmero -> antebraço -> mão/dedos + membranas)
def wing(g, side, parent, S, dih, pts, r_arm, claw_len, n_scallop=6, sag=0.26, zone_extra=None):
    """pts (2D no plano da asa: x para fora, z para trás): E, W, tips[...], X (borda de fuga perto do corpo), B (raiz no corpo).
    Ossos rb_w{s}_hum (ombro) > rb_w{s}_fore (cotovelo) > rb_w{s}_hand (pulso) > rb_w{s}_f{k} (dedos); membranas em mem_w{s}_*."""
    sg = 1 if side == "l" else -1
    ex = V(sg * math.cos(dih * math.pi / 180), math.sin(dih * math.pi / 180), 0); ez = V(0, 0, 1)
    S = np.asarray(S, float)
    P = lambda q: S + ex * q[0] + ez * q[1]
    E, W = P(pts["E"]), P(pts["W"]); tips = [P(t) for t in pts["tips"]]; X = P(pts["X"]); B = P(pts["B"])
    up = V(0, 1, 0)
    hum = g.bone(f"rb_w{side}_hum", parent, S); fore = g.bone(f"rb_w{side}_fore", hum, E); hand = g.bone(f"rb_w{side}_hand", fore, W)
    z = {"part": "limb", "s0": 0}
    if zone_extra: z.update(zone_extra)
    mid = lerp(S, E, 0.5) + up * r_arm * 0.4
    g.tube(hum, S, mid, r_arm * 1.25, r_arm * 1.1, z, dorsal=up, ext=1.0); g.tube(hum, mid, E, r_arm, r_arm * 0.9, z, dorsal=up, ext=0.8)
    g.tube(fore, E, W, r_arm * 0.78, r_arm * 0.7, z, dorsal=up, ext=0.8)
    g.tube(hand, W - nz(W - E) * 1.5, W + nz(W - E) * 4, r_arm * 0.9, r_arm * 0.75, z, dorsal=up, octa=True)
    # garra do polegar no pulso (para a frente e para cima)
    claw(g, hand, W + V(0, r_arm * 0.4, -r_arm * 0.5), V(0, 0.55, -1), claw_len, max(0.8, r_arm * 0.42), down=V(0, -1, 0.2), bend=55)
    fingers = []
    for k, t in enumerate(tips):
        fb = g.bone(f"rb_w{side}_f{k}", hand, W); fingers.append(fb)
        m = lerp(W, t, 0.5) + nz(np.cross(ez, t - W) if sg > 0 else np.cross(t - W, ez)) * 0 - ez * np.linalg.norm(t - W) * 0.03
        rf = r_arm * (0.3 - 0.03 * k)                   # 8.28: dedos ósseos finos
        g.tube(fb, W, m, rf, rf * 0.9, {"part": "finger", "s0": 0}, dorsal=up, octa=False, ext=0.5)
        g.tube(fb, m, t, rf * 0.75, rf * 0.65, {"part": "finger", "s0": 0}, dorsal=up, octa=False, ext=0.5)
        if k == 0: claw(g, fb, t - nz(t - W) * 1.0, nz(t - W), claw_len * 0.45, rf * 0.55, down=-ez, bend=30)
    # membranas
    def scallop(a, b, root, n=n_scallop, sg_=sag):
        out = []
        for i in range(1, n):
            tt = i / n; q = lerp(a, b, tt); out.append(q + (root - q) * sg_ * math.sin(math.pi * tt) * (1 if np.linalg.norm(b - a) > 30 else 0.5))
        return out
    mz = {"part": "membrane", "dens": 0.7}
    span = float(np.linalg.norm(tips[0] - W))
    def mem(name, par, poly, root, veins):
        b = g.bone(name, par, g.bones[par]["pivot"])
        zz = dict(mz); zz.update(root3=root, vein3=veins, span=span)
        g.plate(b, poly, zz)
    nt = len(tips)
    for k in range(nt - 1):
        a, b = tips[k], tips[k + 1]
        poly = [W, a] + scallop(a, b, W) + [b]
        vv = [lerp(a, b, q) for q in (0.2, 0.45, 0.7)] + [a, b]
        mem(f"mem_w{side}_{k}", fingers[k], poly, W, vv)
    last = tips[-1]
    poly = [E, W, last] + scallop(last, X, W, 3, sag * 0.7) + [X]
    mem(f"mem_w{side}_a", fore, poly, E, [W, last, lerp(last, X, 0.5)])
    poly = [S, E, X] + scallop(X, B, E, 3, sag * 0.5) + [B]
    mem(f"mem_w{side}_b", hum, poly, S, [E, X, lerp(X, B, 0.5)])
    # propatágio (membrana da borda de ataque)
    fr = [S, lerp(S, E, 0.5) - ez * 4, E, lerp(E, W, 0.5) - ez * 5, W]
    mem(f"mem_w{side}_p", fore, [E, lerp(E, W, 0.5) - ez * 5, W], E, [W])
    n = nz(np.cross(ex, ez)); n = -n if n[1] < 0 else n
    return {"hum": hum, "fore": fore, "hand": hand, "fingers": fingers, "S": S, "E": E, "W": W, "T0": tips[0], "n": n, "sg": sg}

def leg(g, side, parent, pts, radii, toes, toe_len, claw_len, pre="rb_l", part="limb", digit_r=1.6, spread=22, toe_dir=None, foot_up=V(0, 1, 0)):
    """perna/braço: pts = [raiz, joelho/cotovelo, tornozelo/pulso, (metatarso)], dedos com garras escuras"""
    names = []; par = parent
    for i in range(len(pts) - 1):
        nm = f"{pre}{side}{i}"; g.bone(nm, par, pts[i]); names.append(nm); par = nm
        rw0, rh0 = radii[i]; rw1, rh1 = radii[i + 1]
        g.tube(nm, pts[i], pts[i + 1], (rw0 + rw1) / 2, (rh0 + rh1) / 2, {"part": part, "s0": 0}, dorsal=V(0, 0, -1) if abs(nz(pts[i + 1] - pts[i])[2]) < 0.7 else V(0, 1, 0), ext=max(1.2, rw0 * 0.45), octa=3)
    foot = f"{pre}{side}f"; g.bone(foot, par, pts[-1]); names.append(foot)
    base = pts[-1]; fwd = nz(toe_dir if toe_dir is not None else V(0, 0, -1))
    g.tube(foot, base + V(0, 0.5, 0), base + fwd * toe_len * 0.45 + V(0, -radii[-1][1] * 0.4, 0), radii[-1][0] * 1.05, radii[-1][1] * 0.8, {"part": part, "s0": 0}, dorsal=foot_up)
    for k in range(toes):   # 8.26: cada dedo (com a garra) é um osso ({pé}{k}): agarrar, abrir, cravar no chão
        a = (k - (toes - 1) / 2) * spread
        d = rot_axis(V(0, 1, 0), a) @ fwd
        p0 = base + d * toe_len * 0.35 + V(0, -radii[-1][1] * 0.35, 0)
        p1 = p0 + d * toe_len * 0.65 + V(0, -radii[-1][1] * 0.3, 0)
        tb = g.bone(f"{foot}{k}", foot, p0); names.append(tb)
        g.tube(tb, p0, p1, digit_r, digit_r * 0.9, {"part": "toe", "s0": 0}, dorsal=V(0, 1, 0), octa=False, ext=0.4)
        claw(g, tb, p1 - d * 0.4, d + V(0, 0.15, 0), claw_len, digit_r * 0.75, bend=48)
    return names

# ==================================================================== cabeças
def head_western(g, bone, hf, L=40, W=8, Hh=7, snout=0.55, jaw_bone=None, teeth=8, eye_y=4.2, brow=True, part_skin="head", tooth_len=2.4, nose_up=0.0):
    """crânio + focinho afinando + sobrancelhas + mandíbula (osso próprio) + dentes + olhos + narinas"""
    zs = {"part": part_skin, "s0": 0}
    # 8.28: crânio arredondado atrás -> cunha afinando até o focinho (4 seções), ossos da face salientes
    g.tube(bone, hf.p(0, 1.2, -6), hf.p(0, 1.6, L * 0.3), W, Hh, zs, dorsal=hf.y, octa=3, ext=1.0)
    g.tube(bone, hf.p(0, 1.4, L * 0.28), hf.p(0, 0.6 + nose_up * 0.3, L * 0.56), W * 0.82, Hh * 0.74, zs, dorsal=hf.y, octa=3, ext=0.6)
    g.tube(bone, hf.p(0, 0.6 + nose_up * 0.3, L * 0.54), hf.p(0, 0.3 + nose_up * 0.7, L * 0.84), W * (0.4 + snout * 0.45), Hh * 0.6, zs, dorsal=hf.y, octa=3, ext=0.5)
    g.tube(bone, hf.p(0, 0.4 + nose_up * 0.7, L * 0.82), hf.p(0, 0.6 + nose_up, L), W * snout * 0.82, Hh * 0.5, zs, dorsal=hf.y, ext=0.4)
    g.tube(bone, hf.p(0, Hh * 0.42 + nose_up * 0.8, L * 0.78), hf.p(0, Hh * 0.38 + nose_up, L * 0.96), W * 0.3, Hh * 0.16, zs, dorsal=hf.y, octa=False)  # nariz
    # 8.26: sobrancelhas (rb_brow_l/r) e olhos (rb_eye_l/r, material emissivo) em ossos próprios -> expressão (bravo, surpreso, piscar)
    if brow:
        for sx in (1, -1):
            bb = g.bone(f"rb_brow_{'l' if sx > 0 else 'r'}", bone, hf.p(sx * W * 0.62, Hh * 0.85, L * 0.06))
            g.tube(bb, hf.p(sx * W * 0.7, Hh * 0.98, -L * 0.04), hf.p(sx * W * 0.52, Hh * 0.72, L * 0.42), W * 0.2, Hh * 0.17, zs, dorsal=hf.y + hf.x * sx * 0.3, octa=True)
            g.tube(bone, hf.p(sx * W * 0.9, -Hh * 0.15, -4), hf.p(sx * W * 0.66, -Hh * 0.32, L * 0.42), W * 0.24, Hh * 0.28, zs, dorsal=hf.y)   # bochechas/zigoma
    # palato (visível com a boca aberta)
    g.tube(bone, hf.p(0, -Hh * 0.55, L * 0.2), hf.p(0, -Hh * 0.5, L * 0.95), W * 0.55, 0.6, {"part": "palate"}, dorsal=hf.y, octa=False)
    for sx in (1, -1):
        ex_ = W * 0.74 + 0.3
        eb = g.bone(f"rb_eye_{'l' if sx > 0 else 'r'}", bone, hf.p(sx * ex_, eye_y, L * 0.28))
        g.box(eb, hf.p(sx * ex_, eye_y, L * 0.28), np.column_stack([hf.x, hf.y, hf.f]) if sx > 0 else np.column_stack([-hf.x, hf.y, -hf.f]),
              (1.2, max(2.4, Hh * 0.3), max(4.6, Hh * 0.6)), {"part": "eye"})
        g.box(bone, hf.p(sx * W * snout * 0.5, 0.6 + nose_up + Hh * 0.42, L * 0.95), np.column_stack([hf.x, hf.y, hf.f]), (1.6, 1.0, 2.2), {"part": "nostril"})
        for k in range(teeth):
            zt = L * (0.3 + 0.68 * k / max(1, teeth - 1))
            tl = tooth_len * (1.3 if k == teeth - 2 else 1.0)
            horn(g, bone, hf.p(sx * W * (0.58 - 0.2 * k / teeth), -Hh * 0.45, zt), -hf.y + hf.f * 0.1, tl, 0.55, part="tooth", n=1)
    jb = jaw_bone
    if jb:
        g.tube(jb, hf.p(0, -Hh * 0.62, -2), hf.p(0, -Hh * 0.88, L * 0.55), W * 0.76, max(2.2, Hh * 0.3), {"part": "jaw", "s0": 0}, dorsal=hf.y, octa=3)
        g.tube(jb, hf.p(0, -Hh * 0.88, L * 0.53), hf.p(0, -Hh * 0.72 + nose_up * 0.3, L * 0.97), W * 0.5, max(1.7, Hh * 0.22), {"part": "jaw", "s0": 0}, dorsal=hf.y)
        g.tube(jb, hf.p(0, -Hh * 0.55, L * 0.15), hf.p(0, -Hh * 0.5, L * 0.9), W * 0.45, 0.5, {"part": "mouth"}, dorsal=hf.y, octa=False)
        for sx in (1, -1):
            for k in range(teeth - 2):
                zt = L * (0.36 + 0.58 * k / max(1, teeth - 3))
                horn(g, jb, hf.p(sx * W * (0.4 - 0.12 * k / teeth), -Hh * 0.5, zt), hf.y + hf.f * 0.05, tooth_len * 0.85, 0.5, part="tooth", n=1)

def body_tubes(g, bone, ctrl, radii, part="body", up=V(0, 1, 0), s0=0.0, n=None):
    pts = catmull(ctrl, n or (len(ctrl) - 1) * 2)
    rr = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(radii)), [r[0] for r in radii])
    rh = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(radii)), [r[1] for r in radii])
    ups = transport(pts, up); s = s0
    for i in range(len(pts) - 1):
        g.tube(bone, pts[i], pts[i + 1], (rr[i] + rr[i + 1]) / 2, (rh[i] + rh[i + 1]) / 2, {"part": part, "s0": s}, dorsal=(ups[i] + ups[i + 1]) / 2, ext=2.5, octa=3)
        s += float(np.linalg.norm(pts[i + 1] - pts[i]))
    return pts, ups, s

def spine_chain(g, prefix, parent, ctrl, nseg, radii, part, up0=V(0, 1, 0), s0=0.0, sub=2, ext=0.8, octa=True):
    """cadeia de nseg ossos, cada um com 'sub' tubos (curva suave)"""
    pts = catmull(ctrl, nseg * sub)
    rr = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(radii)), [r[0] for r in radii])
    rh = np.interp(np.linspace(0, 1, len(pts)), np.linspace(0, 1, len(radii)), [r[1] for r in radii])
    ups = transport(pts, up0); names = []; par = parent; s = s0; bone_pts = []
    for i in range(nseg):
        nm = f"{prefix}{i}"; g.bone(nm, par, pts[i * sub]); names.append(nm); par = nm; bone_pts.append(pts[i * sub])
        for j in range(sub):
            k = i * sub + j
            g.tube(nm, pts[k], pts[k + 1], (rr[k] + rr[k + 1]) / 2, (rh[k] + rh[k + 1]) / 2, {"part": part, "s0": s}, dorsal=(ups[k] + ups[k + 1]) / 2, ext=ext, octa=octa)
            s += float(np.linalg.norm(pts[k + 1] - pts[k]))
    return names, pts, ups, rr, rh, s

# ==================================================================== VELDANAVA (ocidental, quadrúpede, crista de penas)
PAL_VELDANAVA = dict(
    dorsal=C("#245f8a"), flank=C("#4ea2c8"), belly=C("#f0d2c2"), belly2=C("#c9a596"), bseam=C("#7a5a56"), rim=C("#2f5a7a"), edgec=C("#0f2436"),
    scale=3.4, bplate=6.5, belly_from=0.6, var=0.16, edge=0.62, shine=0.16, ridge=0.25,
    claw0=C("#3a3640"), claw1=C("#15131a"), horn0=C("#2d6c9a"), horn1=C("#b9e2f2"), tooth0=C("#ece6d4"), tooth1=C("#fffdf6"), spike0=C("#1f4f7a"), spike1=C("#9fd6ee"),
    mem0=C("#8ec2dc"), mem1=C("#cfe6f0"), vein=C("#2f6a92"), mem_a=0.62, eye0=C("#e8f6ff"), eye1=C("#7fd8ff"), mouth=C("#5c1f2a"),
    crest0=C("#163e5e"), crest1=C("#6fbfe0"), fea0=C("#1d5a8a"), fea1=C("#8ad3ef"), plume0=C("#ffffff"), plume1=C("#ffffff"),
    fin0=C("#1f5584"), fin1=C("#8ad3ef"), spk0=C("#1a4670"), spk1=C("#9adcf2"), hair0=C("#1b4f7e"), hair1=C("#8ad3ef"), blade0=C("#1f5584"), blade1=C("#bfe8f6"),
    gem0=C("#ffd34d"), gem1=C("#fff3b0"), plate=10, seam=C("#10263e"))

def build_veldanava():
    g = Geo("geometry.etheria_ref_veldanava"); info = {"kind": "western"}
    g.bone("rb_root", None, (0, 56, 0)); g.bone("rb_body", "rb_root", (0, 56, 0)); info["ground_drop"] = 30; info["belly"] = 30
    g.bone("rb_chest", "rb_body", (0, 58, -14)); g.bone("rb_hips", "rb_body", (0, 58, 16))
    # tronco: peito fundo, barriga pendente, quadril
    body_tubes(g, "rb_hips", [(0, 60, 40), (0, 58, 24), (0, 55, 8)], [(17, 19), (22, 25), (25, 29)], s0=0)
    body_tubes(g, "rb_chest", [(0, 55, 8), (0, 55, -10), (0, 58, -28), (0, 64, -40)], [(25, 29), (25, 31), (22, 28), (16, 20)], s0=32)
    for sx in (1, -1):   # musculatura: ombros e coxas
        g.tube("rb_chest", V(sx * 15, 62, -24), V(sx * 18, 44, -30), 11, 12, {"part": "body", "s0": 0}, dorsal=V(sx, 0.4, 0))
        g.tube("rb_hips", V(sx * 15, 62, 26), V(sx * 19, 42, 20), 13, 14, {"part": "body", "s0": 0}, dorsal=V(sx, 0.4, 0))
    # pescoço em arco (6 ossos), pendendo para a cabeça
    neck_ctrl = [(0, 64, -38), (0, 86, -48), (0, 112, -47), (0, 136, -52), (0, 152, -66), (0, 154, -84), (0, 144, -100), (0, 126, -109), (0, 107, -113)]   # 8.29: arco mais alto, como a arte
    nk, npts, nups, nrr, nrh, s = spine_chain(g, "rb_neck", "rb_chest", neck_ctrl, 6, [(18, 20), (16, 18), (14.5, 16), (12.5, 13.5), (11, 12), (9.5, 10)], "neck", up0=V(0, 0.3, 1), sub=4, ext=1.5, octa=3)
    # cabeça apontando para baixo e para a frente
    hd = npts[-1]; fwd = nz(npts[-1] - npts[-3]); fwd = nz(fwd + V(0, 0, -0.42))      # 8.29: cabeça pendente (como a arte)
    g.bone("rb_head", nk[-1], hd); g.bone("rb_jaw", "rb_head", hd)
    hf = HF(hd + fwd * 2, fwd, nz(np.cross(np.cross(fwd, nups[-1]), fwd) * -1 if False else nups[-1]))
    head_western(g, "rb_head", hf, L=38, W=9.5, Hh=8.2, snout=0.52, jaw_bone="rb_jaw", teeth=7, eye_y=5.0, tooth_len=2.8)   # 8.28: cabeça maior
    # crista de penas/espinhos: cabeça + pescoço (fileira central + laterais abertas) + dorso + cauda
    def crest_row(bone, p, d_back, up, L, Wd, splay, n_side=1, part="crest", shape="leaf", rr=99.0):
        g.blade(bone, p + up * 1.0, p + d_back * L * 0.75 + up * L * 0.7, Wd, {"part": part}, up=d_back, shape=shape)
        for sx in (1, -1):
            for k in range(n_side):
                side = nz(np.cross(d_back, up)) * sx
                q = p + side * min(2.5 + 2.5 * k, rr * 0.9) - up * min(1.5 * k, rr * 0.5)   # 8.26: na cauda fina a base fica dentro do tubo
                tip = q + d_back * L * 0.8 + up * L * (0.45 - 0.15 * k) + side * L * splay * (1 + 0.5 * k)
                g.blade(bone, q, tip, Wd * 0.85, {"part": part}, up=nz(side + d_back * 0.3), shape=shape)
    g.bone("rb_crest", "rb_head", hf.p(0, 5.5, 2))     # 8.26: a coroa de penas eriça no rugido/intimidação
    for sx in (1, -1):   # coroa de penas atrás do crânio e nas bochechas
        for k in range(5):
            q = hf.p(sx * (2 + k * 1.5), 5.5 - k * 1.4, 2 - k * 1.2)
            tip = q - hf.f * (22 + 3 * k) + hf.y * (8 - 3 * k) + hf.x * sx * (7 + 3 * k)
            g.blade("rb_crest", q, tip, 6.0, {"part": "crest"}, up=hf.x * sx, shape="leaf")
        for k in range(3):
            q = hf.p(sx * 7, -2 - k * 1.5, 6 - k * 3)
            g.blade("rb_head", q, q - hf.f * 14 + hf.x * sx * 6 - hf.y * 3, 4.5, {"part": "crest"}, up=hf.x * sx, shape="leaf")
    for k in range(3):
        g.blade("rb_crest", hf.p(0, 6.5, 10 - k * 6), hf.p(0, 13 - k, -14 - k * 6), 6.5, {"part": "crest"}, up=-hf.f)
    for i, nb in enumerate(nk):
        for j in range(4):   # 8.28: 1 fileira lateral por ponto (menos ruído, mais texels por pena)
            k = i * 4 + j; p = npts[k]; d = nz(npts[k] - npts[min(k + 1, len(npts) - 1)]) if k < len(npts) - 1 else nz(npts[k - 1] - npts[k])
            up = nups[k]; r = nrh[k]
            crest_row(nb, p + up * (r * 0.7), nz(d * 0.8 + up * 0.1), up, 31 - i * 1.6, 9.5, 0.3, n_side=1)
    for z0 in (-30, -16, -2, 12, 26):   # espinhos baixos no dorso
        y = 82 if z0 < 0 else 80
        g.blade("rb_chest" if z0 < 8 else "rb_hips", V(0, y - 4, z0), V(0, y + 6, z0 + 10), 6, {"part": "spike"}, up=V(0, 0, 1), shape="spike")
    # cauda longa (12 ossos), curvando para o lado e descendo ao chão
    tail_ctrl = [(0, 60, 38), (2, 54, 62), (8, 42, 86), (18, 30, 108), (30, 20, 128), (40, 12, 148), (44, 8, 168), (40, 6, 188), (28, 5, 204), (12, 5, 214)]
    tk, tpts, tups, trr, trh, _ = spine_chain(g, "rb_tail", "rb_hips", tail_ctrl, 12, [(14, 15), (11, 12), (8, 9), (6, 6.5), (4, 4.3), (2.4, 2.6), (1.4, 1.5)], "tail", up0=V(0, 1, 0))
    for i, tb in enumerate(tk):
        for j in range(2):
            k = i * 2 + j; p = tpts[k]; d = nz(tpts[k + 1] - tpts[k]); up = tups[k]; r = trh[k]
            Lc = 7 + 5 * (i / 11) if i > 2 else 6
            crest_row(tb, p + up * r * 0.8, nz(d + up * 0.1), up, Lc, 4.2, 0.6, n_side=1 if i < 7 else 2, rr=r)
    # pernas
    for sx, sd in ((1, "l"), (-1, "r")):
        leg(g, sd, "rb_chest", [V(sx * 20, 56, -28), V(sx * 25, 30, -20), V(sx * 24, 9, -27)], [(13, 14), (10, 10.5), (7.5, 7.8)], 4, 15, 8, pre="rb_a", spread=20, digit_r=2.4)
        leg(g, sd, "rb_hips", [V(sx * 21, 58, 22), V(sx * 27, 32, 8), V(sx * 25, 16, 30), V(sx * 25, 5, 26)], [(16, 17), (11, 11.5), (7.8, 8), (6.6, 6.8)], 4, 16, 8.5, pre="rb_g", spread=20, digit_r=2.5)
    # asas grandes
    W2 = {"E": (52, -6), "W": (118, 4), "tips": [(222, 40), (205, 112), (156, 150), (100, 148)], "X": (52, 108), "B": (4, 66)}
    wings = {}
    for sd in ("l", "r"):
        sx = 1 if sd == "l" else -1
        wings[sd] = wing(g, sd, "rb_chest", V(sx * 14, 78, -18), 14, W2, 5.2, 12)
    info.update(neck=nk, neck_pts=npts[::4], head_fwd=fwd, head_up=nups[-1], tail=tk, tail_pts=tpts[::2], wings=wings, quad=True, tail_end=tpts[-1], W2=W2, dih=14)
    return g, info

# ==================================================================== animações (Molang: só anim_time / is_on_ground / modified_move_speed / property + math)
from dragon_kit import bed_from_M, M_bed
T = "query.anim_time"
FLY = "query.property('etheria:fly')"
BANK = "query.property('etheria:bank')"
MV = "math.min(1, query.modified_move_speed * 3)"

def rot_between(a, b):
    a = nz(a); b = nz(b); v = np.cross(a, b); c = float(a @ b)
    if np.linalg.norm(v) < 1e-8: return np.eye(3) if c > 0 else rot_axis(np.cross(a, [1, 0, 0]) if abs(a[0]) < 0.9 else np.cross(a, [0, 1, 0]), 180)
    return rot_axis(v, math.degrees(math.atan2(np.linalg.norm(v), c)))

def frame_rot(d0, n0, e, m):
    d0 = nz(d0); n0 = nz(n0 - d0 * (n0 @ d0)); e = nz(e); m = nz(np.asarray(m, float) - e * (np.asarray(m, float) @ e))
    F0 = np.column_stack([d0, n0, np.cross(d0, n0)]); F1 = np.column_stack([e, m, np.cross(e, m)])
    return F1 @ F0.T

def chain_targets(pts, dirs, R0=np.eye(3)):
    """rotação local (euler Bedrock) de cada osso da cadeia para que o segmento i aponte para dirs[i] (R0 = rotação do pai)"""
    out = []; Rp = R0
    for i in range(len(pts) - 1):
        d = Rp @ nz(pts[i + 1] - pts[i])               # direção atual (já girada pelos pais)
        Rw = rot_between(d, dirs[i]) @ Rp
        out.append(bed_from_M(Rp.T @ Rw)); Rp = Rw
    return out, Rp

def fx(v):
    if isinstance(v, str): return v
    return round(float(v), 2)

class AB:
    """acumula termos por osso/canal e gera o JSON da animação"""
    def __init__(self): self.b = {}; self.sc = {}
    def scale(self, bone, s):
        """escala (só nas animações de locomoção, uma por vez: piscar/semicerrar os olhos); s = (x, y, z) número ou expressão"""
        self.sc[bone] = [x if isinstance(x, str) else round(float(x), 3) for x in s]; return self
    def add(self, bone, rot=None, pos=None):
        e = self.b.setdefault(bone, {"rotation": [[], [], []], "position": [[], [], []]})
        for ch, val in (("rotation", rot), ("position", pos)):
            if val is None: continue
            for i in range(3):
                x = val[i]
                if isinstance(x, str) or abs(x) > 1e-3: e[ch][i].append(x)
        return self
    def json(self, length=3600, loop=True, hold=False):
        bones = {}
        for bn, e in self.b.items():
            out = {}
            for ch in ("rotation", "position"):
                if not any(e[ch]): continue
                axes = []
                for terms in e[ch]:
                    k = sum(t for t in terms if not isinstance(t, str)); xs = [t for t in terms if isinstance(t, str)]
                    if not xs: axes.append(round(k, 2)); continue
                    expr = " + ".join(f"({x})" if ("+" in x or "-" in x[1:]) and len(xs) + (abs(k) > 1e-3) > 1 else x for x in xs)
                    if abs(k) > 1e-3: expr = f"{round(k, 2)} + {expr}"
                    axes.append(expr)
                out[ch] = axes
            if out: bones[bn] = out
        for bn, sv in self.sc.items(): bones.setdefault(bn, {})["scale"] = sv
        a = {"animation_length": length, "bones": bones}
        if hold: a["loop"] = "hold_on_last_frame"
        elif loop: a["loop"] = True
        return a

def S_(freq, ph=0, amp=1.0, t=T):
    """amp * sen(t*freq + ph) (graus/s)"""
    if abs(amp) < 1e-3: return 0
    return f"math.sin({t} * {round(freq, 1)} + {round(ph, 1)}) * {round(amp, 2)}"
def ease(a, b): return f"math.clamp(({T} - {a}) / {round(b - a, 3)}, 0, 1)"
def bell(a, b): return f"math.sin(180 * {ease(a, b)})"
def sm(a, b): return f"((1 - math.cos(180 * {ease(a, b)})) / 2)"
def mul(k, e): return f"{round(k, 2)} * {e}"

def wing_pose(w, he, hm, fe, fm, hae, ham):
    """eulers (úmero, antebraço, mão) para que úmero/antebraço/mão apontem para he/fe/hae com a normal da asa hm/fm/ham"""
    n = w["n"]
    Rh = frame_rot(w["E"] - w["S"], n, he, hm); Rf = frame_rot(w["W"] - w["E"], n, fe, fm); Rw = frame_rot(w["T0"] - w["W"], n, hae, ham)
    return bed_from_M(Rh), bed_from_M(Rh.T @ Rf), bed_from_M(Rf.T @ Rw)

def wing_folded(w, lift=1.0):
    """asa erguida e meio aberta (como a referência): pulso no alto, dedos descendo para trás"""
    sg = w["sg"]
    he = nz(V(sg * 0.55, 0.62 * lift + 0.1, 0.3)); fe = nz(V(sg * 0.12, 0.98, -0.22)); hae = nz(V(sg * 0.05, 0.25, 1.0))
    m = V(-sg, -0.05, 0)
    return wing_pose(w, he, m, fe, m, hae, m)

def wing_cape(w, hi=1.0):
    """asas abertas em 'capa' de frente (Veldora da referência): pulso alto e para fora, dedos caindo para fora e para baixo"""
    sg = w["sg"]
    he = nz(V(sg * 0.42, 0.80 * hi + 0.1, 0.32)); fe = nz(V(sg * 0.22, 0.97, -0.10)); hae = nz(V(sg * 0.56, -0.82, -0.10))
    m = V(sg * 0.10, 0.12, 1.0); mh = V(sg * 0.42, 0.10, 1.0)          # 8.29: pulso alto, 1o dedo caindo para fora até perto do chão
    return wing_pose(w, he, m, fe, m, hae, mh)

def wing_tucked(w):
    """asa recolhida junto ao corpo (mergulho)"""
    sg = w["sg"]
    # varrida para trás em 'delta' (sem dobra em Z): úmero para fora/trás, antebraço e mão para trás; cada segmento um pouco mais
    # inclinado (leque) -> as membranas ficam empilhadas em camadas, sem se cruzar nem ficar coplanares (sem z-fighting)
    he = nz(V(sg * 0.85, 0.12, 0.5)); fe = nz(V(sg * 0.32, 0.02, 1.0)); hae = nz(V(sg * 0.12, -0.04, 1.0))
    return wing_pose(w, he, nz(V(-sg * 0.08, 1, 0)), fe, nz(V(-sg * 0.3, 1, 0)), hae, nz(V(-sg * 0.55, 1, 0)))

def add_wing(ab, w, eul, k=1.0):
    for b, e in zip((w["hum"], w["fore"], w["hand"]), eul): ab.add(b, rot=tuple(x * k if not isinstance(x, str) else x for x in e))

CAPE = ("idle", "run", "defend", "rest")
def cape_bones(g):
    """8.29: ossos dos painéis da asa que só existem na malha (tools/dmesh): voo (_h, _ma, _mb) e cortina contínua da pose em pé (_c)"""
    for sd in "lr":
        for q, par in (("h", "hand"), ("ma", "fore"), ("mb", "hum"), ("c", "fore")): g.bone(f"mem_w{sd}_{q}", f"rb_w{sd}_{par}", g.bones[f"rb_w{sd}_{par}"]["pivot"])

def cape_scales(A):
    """em pé: só a cortina; nas outras poses de corpo inteiro: só os painéis de voo (por escala 0; não mexe nos cubos)"""
    for k, a in A.items():
        if not (k in CAPE or k.startswith("fly") or k == "death"): continue
        for sd in "lr":
            for q in ("h", "ma", "mb", "c"):
                if (k in CAPE) != (q == "c"): a["bones"].setdefault(f"mem_w{sd}_{q}", {})["scale"] = [0, 0, 0]

def flap(ab, w, freq, amp, sweep=0.0, ph=0.0, t=T):
    """batida articulada: úmero conduz, antebraço e mão atrasam (onda), dedos abrem no golpe para baixo"""
    sg = w["sg"]
    ab.add(w["hum"], rot=(S_(freq, ph + 90, amp * 0.12, t), S_(freq, ph + 90, -sg * sweep, t), S_(freq, ph, -sg * amp, t)))
    ab.add(w["fore"], rot=(0, S_(freq, ph + 30, sg * sweep * 0.8, t), S_(freq, ph - 40, -sg * amp * 0.55, t)))
    ab.add(w["hand"], rot=(S_(freq, ph - 60, amp * 0.1, t), S_(freq, ph - 20, sg * sweep * 0.6, t), S_(freq, ph - 75, -sg * amp * 0.45, t)))

def neck_pose(info, dirs, head_dir, R0=np.eye(3)):
    eul, Rp = chain_targets(info["neck_pts"], dirs, R0)
    f = Rp @ info["head_fwd"]; Rh = rot_between(f, head_dir) @ Rp
    return eul, bed_from_M(Rp.T @ Rh)

def tail_line(info, d0, bend=(0, 0, 0)):
    """direções da cauda: começa em d0 e curva aos poucos (bend = graus por osso em torno de Y, X)"""
    n = len(info["tail"]); out = []; d = nz(d0)
    for i in range(n):
        out.append(d); d = rot_axis(V(0, 1, 0), bend[0]) @ d; d = rot_axis(V(1, 0, 0), bend[1]) @ d
    return out

OG = "(query.is_on_ground ? 1 : 0.25)"      # no ar o pescoço já está esticado pela pose de voo: soma só um pouco

def ground_line(pts, y0, r0, r1, yaw=0.0, bend=0.0, zd=1, slope=0.6):
    """direções de uma corrente (cauda/pescoço) que desce até o chão e depois fica DEITADA nele (raio r0..r1), sem entrar no solo"""
    n = len(pts) - 1; y = y0; out = []
    for i in range(n):
        L = float(np.linalg.norm(pts[i + 1] - pts[i])); rr = r0 + (r1 - r0) * (i + 1) / n; dy = max(-slope * L, min(slope * L, rr - y)); h = math.sqrt(max(L * L - dy * dy, 1e-6))
        a = math.radians(yaw + bend * i); out.append(nz(V(math.sin(a) * h, dy, math.cos(a) * h * zd))); y += dy
    return out

def aim(ab, info, dirs, head_dir, k):
    """8.29: pescoço e cabeça apontados para uma direção (pose calculada), com envelope k"""
    n = len(info["neck"]); eul, he = neck_pose(info, [nz(V(0, y, -1)) for y in np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(dirs)), dirs)], nz(head_dir))
    for b, e in list(zip(info["neck"], eul)) + [("rb_head", he)]: ab.add(b, rot=tuple(mul(x, k) if abs(x) > 0.05 else 0 for x in e))

def anims_western(name, info):
    A = {}; biped = info.get("biped", False)
    nk, tk, W = info["neck"], info["tail"], info["wings"]
    legsF = [("rb_al", 1), ("rb_ar", -1)]; legsH = [("rb_gl", 1), ("rb_gr", -1)]
    # ------------------------------------------------ idle: respira, pescoço oscila, cabeça olha em volta, cauda balança, asas erguidas
    ab = AB()
    ab.add("rb_body", pos=(0, S_(80, 0, 0.8), 0))
    ab.add("rb_chest", rot=(S_(80, 0, -1.6), 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(S_(80, -30 - i * 20, 1.4), S_(23, i * 25, 2.2), 0))
    ab.add("rb_head", rot=(S_(31, 40, 4), S_(17, 0, 14) + " + " + S_(43, 60, 4), S_(29, 0, 3)))
    ab.add("rb_jaw", rot=(f"math.pow(math.max(0, math.sin({T} * 37)), 6) * 16", 0, 0))
    for i, b in enumerate(tk): ab.add(b, rot=(S_(60, -i * 25, 0.8 + 0.1 * i), S_(55, -i * 28, 2 + 0.35 * i), 0))
    for sd, w in W.items():
        add_wing(ab, w, wing_cape(w) if biped else wing_folded(w))
        ab.add(w["hum"], rot=(0, 0, S_(80, 20, -w["sg"] * 2.5)))
        ab.add(w["hand"], rot=(0, 0, S_(80, -20, -w["sg"] * 3)))
        if biped:                                  # dedos meio fechados (a membrana não atravessa o quadril)
            for k_, fb in enumerate(w["fingers"]): ab.add(fb, rot=(0, w["sg"] * (0, 5, 11, 18)[k_], 0))
    if biped:
        for b, sg in legsF: ab.add(b + "0", rot=(S_(80, 0, 3), 0, S_(80, 0, -sg * 2))); ab.add(b + "1", rot=(S_(80, 40, -4), 0, 0)); ab.add(b + "f", rot=(S_(90, sg * 60, 8), 0, 0))
    A["idle"] = ab.json()
    # ------------------------------------------------ andar (peso por modified_move_speed no controlador)
    ab = AB(); f = 300 if not biped else 260
    ab.add("rb_body", pos=(0, f"math.abs(math.sin({T} * {f})) * -1.6", 0), rot=(0, S_(f / 2, 0, 3), S_(f / 2, 90, 2)))
    for i, b in enumerate(nk): ab.add(b, rot=(S_(f, 60 + i * 15, 1.5), S_(f / 2, i * 20, -1.5), 0))
    for i, b in enumerate(tk): ab.add(b, rot=(0, S_(f / 2, -i * 30, 3 + 0.5 * i), 0))
    if not biped:
        for (b, sg), ph in zip(legsF, (0, 180)):
            ab.add(b + "0", rot=(S_(f, ph, 24), 0, 0)); ab.add(b + "1", rot=(f"math.max(0, math.sin({T} * {f} + {ph + 90})) * -30", 0, 0)); ab.add(b + "f", rot=(S_(f, ph + 140, 18), 0, 0))
        for (b, sg), ph in zip(legsH, (180, 0)):
            ab.add(b + "0", rot=(S_(f, ph, 22), 0, 0)); ab.add(b + "1", rot=(f"math.max(0, math.sin({T} * {f} + {ph + 90})) * 26", 0, 0)); ab.add(b + "2", rot=(S_(f, ph + 60, -14), 0, 0)); ab.add(b + "f", rot=(S_(f, ph + 140, 16), 0, 0))
    else:
        for (b, sg), ph in zip(legsH, (0, 180)):
            ab.add(b + "0", rot=(S_(f, ph, 26), 0, 0)); ab.add(b + "1", rot=(f"math.max(0, math.sin({T} * {f} + {ph + 90})) * 30", 0, 0)); ab.add(b + "2", rot=(S_(f, ph + 60, -16), 0, 0)); ab.add(b + "f", rot=(S_(f, ph + 140, 18), 0, 0))
        for (b, sg), ph in zip(legsF, (180, 0)):
            ab.add(b + "0", rot=(S_(f, ph, 18), 0, 0)); ab.add(b + "1", rot=(S_(f, ph + 60, -12), 0, 0))
    for sd, w in W.items(): ab.add(w["hum"], rot=(0, 0, S_(f, 0, -w["sg"] * 3)))
    A["walk"] = ab.json()
    # ------------------------------------------------ voo: pose base (pescoço esticado, pernas recolhidas, cauda reta) + batida articulada
    def fly_base(ab, pitch, neck_up=0.3, legs_tuck=1.0):
        ab.add("rb_root", pos=(0, S_(70, 0, 3), 0), rot=(pitch, 0, f"-14 * {BANK} + " + S_(25, 0, 3)))
        dirs = [nz(V(0, neck_up + 0.12 - 0.06 * i, -1)) for i in range(len(nk))]
        eul, he = neck_pose(info, dirs, nz(V(0, -0.15, -1)))
        for i, (b, e) in enumerate(zip(nk, eul)): ab.add(b, rot=e); ab.add(b, rot=(S_(90, -i * 30, 1.5), S_(36, -i * 25, 2.5), 0))
        ab.add("rb_head", rot=he); ab.add("rb_head", rot=(S_(90, -200, 2), f"-6 * {BANK}", 0))
        teul, _ = chain_targets(info["tail_pts"], tail_line(info, V(0, -0.1, 1), (0, -1.0)))
        for i, (b, e) in enumerate(zip(tk, teul)): ab.add(b, rot=e); ab.add(b, rot=(S_(90, -i * 30 - 60, 1.5 + 0.2 * i), S_(45, -i * 30, 2.2 + 0.45 * i) + f" + {BANK} * {round(1.5 + 0.2 * i, 2)}", 0))
        if not biped:
            for b, sg in legsF: ab.add(b + "0", rot=(55 * legs_tuck, 0, 0)); ab.add(b + "1", rot=(-70 * legs_tuck, 0, 0)); ab.add(b + "f", rot=(40 * legs_tuck, 0, 0))
        else:
            for b, sg in legsF: ab.add(b + "0", rot=(-25 * legs_tuck, 0, -sg * 10)); ab.add(b + "1", rot=(-55 * legs_tuck, 0, 0)); ab.add(b + "f", rot=(30, 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(60 * legs_tuck, 0, 0)); ab.add(b + "1", rot=(-20 * legs_tuck, 0, 0)); ab.add(b + "2", rot=(-35 * legs_tuck, 0, 0)); ab.add(b + "f", rot=(70 * legs_tuck, 0, 0))
    torso_pitch = 0 if not biped else 28     # Veldora (bípede) inclina o tronco para voar na horizontal
    ab = AB(); fly_base(ab, -18 + torso_pitch, 0.45, 0.6)                                    # pairar: corpo mais em pé, batidas fundas
    for sd, w in W.items(): flap(ab, w, 400, 42, 18)
    ab.add("rb_root", pos=(0, S_(400, -90, 2.5), 0)); A["fly_hover"] = ab.json()
    ab = AB(); fly_base(ab, -24 + torso_pitch, 0.5, 0.9)                                     # subir
    for sd, w in W.items(): flap(ab, w, 430, 46, 14)
    ab.add("rb_root", pos=(0, S_(430, -90, 2.5), 0)); A["fly_rise"] = ab.json()
    ab = AB(); fly_base(ab, 2 + torso_pitch, 0.3, 1.0)                                        # planar: asas abertas, ondulação lenta
    for sd, w in W.items():
        flap(ab, w, 110, 6, 3)
        ab.add(w["hum"], rot=(0, 0, -w["sg"] * 6))
    A["fly_glide"] = ab.json()
    ab = AB(); fly_base(ab, 30 + torso_pitch, 0.1, 1.0)                                       # mergulho: asas recolhidas
    for sd, w in W.items():
        add_wing(ab, w, wing_tucked(w)); flap(ab, w, 600, 3, 2)
    A["fly_dive"] = ab.json()
    # ------------------------------------------------ decolar / pousar (uma vez ao mudar de estado)
    ab = AB()
    ab.add("rb_body", pos=(0, f"-10 * {bell(0, 0.35)} + 4 * {bell(0.3, 0.8)}", 0))
    for b, sg in legsH: ab.add(b + "0", rot=(f"-30 * {bell(0, 0.35)}", 0, 0)); ab.add(b + "1", rot=(f"40 * {bell(0, 0.35)}", 0, 0))
    for sd, w in W.items():
        ab.add(w["hum"], rot=(0, 0, f"{-w['sg'] * 50} * {bell(0, 0.3)} + {w['sg'] * 40} * {bell(0.3, 0.7)}"))
        ab.add(w["fore"], rot=(0, 0, f"{-w['sg'] * 30} * {bell(0.05, 0.35)} + {w['sg'] * 25} * {bell(0.35, 0.75)}"))
    A["lift"] = ab.json(0.8, loop=False)
    ab = AB()
    ab.add("rb_body", pos=(0, f"-8 * {bell(0, 0.6)}", 0)); ab.add("rb_chest", rot=(f"6 * {bell(0, 0.6)}", 0, 0))
    for b, sg in legsH: ab.add(b + "0", rot=(f"-22 * {bell(0, 0.6)}", 0, 0)); ab.add(b + "1", rot=(f"34 * {bell(0, 0.6)}", 0, 0)); ab.add(b + "2", rot=(f"-14 * {bell(0, 0.6)}", 0, 0))
    if not biped:
        for b, sg in legsF: ab.add(b + "0", rot=(f"28 * {bell(0, 0.6)}", 0, 0)); ab.add(b + "1", rot=(f"-68 * {bell(0, 0.6)}", 0, 0)); ab.add(b + "f", rot=(f"34 * {bell(0, 0.6)}", 0, 0))      # 8.29: dianteiras também amortecem
    for sd, w in W.items(): ab.add(w["hum"], rot=(0, 0, f"{-w['sg'] * 35} * {bell(0, 0.5)}"))
    for i, b in enumerate(tk): ab.add(b, rot=(f"{-3 if i < 4 else 2} * {bell(0.05, 0.6)}", 0, 0))
    A["land"] = ab.json(0.8, loop=False)
    # ------------------------------------------------ ataques (somam-se à locomoção)
    ab = AB()                                                                      # mordida: recua e dá o bote
    for i, b in enumerate(nk): ab.add(b, rot=(f"-9 * {bell(0, 0.28)} + 16 * {bell(0.22, 0.55)}", 0, 0))
    ab.add("rb_head", rot=(f"-14 * {bell(0, 0.28)} + 6 * {bell(0.25, 0.55)}", 0, 0)); ab.add("rb_jaw", rot=(f"42 * {bell(0.08, 0.42)}", 0, 0))
    ab.add("rb_chest", rot=(f"-4 * {bell(0, 0.28)} + 5 * {bell(0.22, 0.55)}", 0, 0))
    A["bite"] = ab.json(0.7, loop=False)
    ab = AB()                                                                      # garra: ergue o membro dianteiro e golpeia
    b, sg = legsF[0]
    if not biped:
        ab.add("rb_chest", rot=(f"-12 * {bell(0, 0.6)}", f"8 * {bell(0, 0.6)}", 0)); ab.add("rb_body", pos=(0, f"5 * {bell(0, 0.6)}", 0))
        ab.add(b + "0", rot=(f"-75 * {bell(0, 0.32)} + 45 * {bell(0.28, 0.6)}", 0, f"-10 * {bell(0, 0.6)}")); ab.add(b + "1", rot=(f"-30 * {bell(0, 0.32)} + 20 * {bell(0.3, 0.6)}", 0, 0))
        ab.add(b + "f", rot=(f"40 * {bell(0.25, 0.55)}", 0, 0))
    else:
        for (bb, s_), d in zip(legsF, (0, 0.12)):
            ab.add(bb + "0", rot=(f"-95 * {bell(d, d + 0.3)} + 40 * {bell(d + 0.25, d + 0.55)}", 0, f"{-s_ * 25} * {bell(d, d + 0.5)}")); ab.add(bb + "1", rot=(f"-35 * {bell(d, d + 0.3)}", 0, 0))
            ab.add(bb + "f", rot=(f"45 * {bell(d + 0.2, d + 0.5)}", 0, 0))
        ab.add("rb_chest", rot=(f"6 * {bell(0.2, 0.6)}", f"-14 * {bell(0, 0.3)} + 18 * {bell(0.25, 0.6)}", 0))
    ab.add("rb_head", rot=(f"-8 * {bell(0, 0.5)}", 0, 0)); ab.add("rb_jaw", rot=(f"20 * {bell(0, 0.5)}", 0, 0))
    A["claw"] = ab.json(0.7, loop=False)
    ab = AB()                                                                      # chicote de cauda: o corpo gira e a cauda varre
    ab.add("rb_body", rot=(0, f"-28 * {bell(0, 1.0)}", 0))
    for i, b in enumerate(tk): ab.add(b, rot=(0, f"(-10 + {round(1.5 * i, 1)}) * {bell(0, 0.35)} + {round(10 + 1.2 * i, 1)} * {bell(0.3, 0.9)}", 0))
    for i, b in enumerate(nk): ab.add(b, rot=(0, f"8 * {bell(0, 1.0)}", 0))
    A["tail"] = ab.json(1.0, loop=False)
    ab = AB()                                                                      # rugido: peito sobe, cabeça para trás, boca escancarada, asas abertas
    ab.add("rb_chest", rot=(f"-12 * {bell(0, 1.4)}", 0, 0)); ab.add("rb_body", pos=(0, f"4 * {bell(0, 1.4)}", 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"-7 * {bell(0, 1.4)}", f"math.sin({T} * 1100) * 1.2 * {bell(0.2, 1.3)}", 0))
    ab.add("rb_head", rot=(f"-30 * {bell(0, 1.4)}", 0, f"math.sin({T} * 1400) * 2.5 * {bell(0.2, 1.3)}")); ab.add("rb_jaw", rot=(f"55 * {bell(0.1, 1.3)}", 0, 0))
    for sd, w in W.items(): ab.add(w["hum"], rot=(0, f"{w['sg'] * 12} * {bell(0, 1.4)}", f"{w['sg'] * 18} * {bell(0, 1.4)}")); ab.add(w["hand"], rot=(0, f"{-w['sg'] * 20} * {bell(0, 1.4)}", 0))
    A["roar"] = ab.json(1.4, loop=False)
    ab = AB()                                                                      # sopro: empina, cabeça para trás, depois estende e solta (boca aberta)
    ab.add("rb_chest", rot=(f"-12 * {bell(0, 0.6)} + 4 * {bell(0.5, 1.6)}", 0, 0)); ab.add("rb_body", pos=(0, f"5 * {bell(0, 0.6)}", 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"{-7 if i < 3 else 4} * {bell(0, 0.6)}", 0, 0))
    aim(ab, info, (0.75, 0.45, 0.15, -0.05, -0.12), V(0, -0.14, -1), f"{sm(0.42, 0.65)} * (1 - {sm(1.3, 1.6)}) * {OG}")          # 8.29: estende o pescoço para a frente e solta
    ab.add("rb_head", rot=(f"-16 * {bell(0, 0.6)}", 0, f"math.sin({T} * 1500) * 1.5 * {sm(0.6, 0.7)} * (1 - {sm(1.3, 1.6)})"))
    ab.add("rb_jaw", rot=(f"18 * {bell(0, 0.5)} + 48 * {sm(0.45, 0.6)} * (1 - {sm(1.35, 1.6)})", 0, 0))
    for sd, w in W.items(): ab.add(w["hum"], rot=(0, 0, f"{w['sg'] * 14} * {bell(0, 1.6)}"))
    A["breath"] = ab.json(1.6, loop=False)
    ab = AB()                                                                      # dano
    ab.add("rb_body", rot=(f"-5 * {bell(0, 0.4)}", 0, f"5 * {bell(0, 0.4)}"), pos=(0, 0, f"3 * {bell(0, 0.4)}"))
    ab.add("rb_head", rot=(f"-18 * {bell(0, 0.4)}", f"12 * {bell(0, 0.4)}", 0)); ab.add("rb_jaw", rot=(f"25 * {bell(0, 0.3)}", 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"-4 * {bell(0, 0.4)}", 0, 0))
    A["hurt"] = ab.json(0.4, loop=False)
    ab = AB()                                                                      # morte: tomba de lado, pescoço e asas caem
    # 8.29: as pernas cedem, o corpo desaba de barriga, pescoço e cauda deitam no chão e as asas caem abertas (antes tombava de lado e uma asa entrava no solo)
    D = info["belly"]; fall = sm(0.45, 1.25); lay = sm(0.7, 1.9); y_ = lambda q: float(q[1]) - D
    def put(b, e, k): ab.add(b, rot=tuple(mul(x, k) if abs(x) > 0.05 else 0 for x in e))
    ab.add("rb_root", pos=(0, f"{-D} * {fall} + 3 * {bell(1.25, 1.6)}", 0), rot=(0, 0, f"5 * {bell(0.4, 1.5)}")); ab.add("rb_body", rot=(f"-10 * {bell(0, 0.7)}", 0, 0))
    ab.add("rb_jaw", rot=(f"42 * {bell(0, 0.9)} + 14 * {sm(1.2, 2.2)}", 0, 0))
    eul, he = neck_pose(info, ground_line(info["neck_pts"], y_(info["neck_pts"][0]), 13, 9, yaw=-6, bend=-7, zd=-1, slope=0.75), nz(V(-0.75, -0.02, -1)))
    for i, (b, e) in enumerate(zip(nk, eul)): put(b, e, lay); ab.add(b, rot=(f"-7 * {bell(0, 0.8)}", 0, 0))
    put("rb_head", he, lay); ab.add("rb_head", rot=(f"-22 * {bell(0, 0.8)}", 0, f"12 * {lay}"))
    tl, _ = chain_targets(info["tail_pts"], ground_line(info["tail_pts"], y_(info["tail_pts"][0]), 12, 2.5, yaw=6, bend=6))
    for b, e in zip(tk, tl): put(b, e, lay)
    for sd, w in W.items():
        sg = w["sg"]; yE = y_(w["S"]) + 0.12 * float(np.linalg.norm(w["E"] - w["S"])); Lf = float(np.linalg.norm(w["W"] - w["E"])); fy = max(-0.85, min(0.0, (13 - yE) / Lf)); Lh = float(np.linalg.norm(w["T0"] - w["W"])); hy = (5 - (yE + fy * Lf)) / Lh
        he_, fe_, ha_ = nz(V(sg * 0.95, 0.12, 0.30)), V(sg * 0.93 * math.sqrt(1 - fy * fy), fy, 0.36 * math.sqrt(1 - fy * fy)), nz(V(sg * 0.80, max(-0.5, hy), 0.58))
        up_ = lambda d: nz(V(0, 1, 0) - d * d[1])
        for b, e in zip((w["hum"], w["fore"], w["hand"]), wing_pose(w, he_, up_(he_), fe_, up_(fe_), ha_, up_(ha_))): put(b, e, sm(0.6, 2.0))
        ab.add(w["hum"], rot=(0, 0, f"{-sg * 22} * {bell(0.1, 1.0)}"))
    for b, sg in legsH: ab.add(b + "0", rot=(f"-52 * {fall}", 0, f"{-sg * 20} * {fall}")); ab.add(b + "1", rot=(f"78 * {fall}", 0, 0)); ab.add(b + "2", rot=(f"-52 * {fall}", 0, 0)); ab.add(b + "f", rot=(f"26 * {fall}", 0, 0))
    if biped:
        for b, sg in legsF: ab.add(b + "0", rot=(f"-30 * {fall}", 0, f"{sg * 34} * {fall}")); ab.add(b + "1", rot=(f"24 * {fall}", 0, 0))
    else:
        for b, sg in legsF: ab.add(b + "0", rot=(f"42 * {fall}", 0, f"{-sg * 6} * {fall}")); ab.add(b + "1", rot=(f"-104 * {fall}", 0, 0)); ab.add(b + "f", rot=(f"62 * {fall}", 0, 0))
    A["death"] = ab.json(2.4, loop=False, hold=True)
    return A

# ==================================================================== VELDORA (alado bípede agachado, negro com manchas azuis, plumas brancas)
PAL_VELDORA = dict(   # cores amostradas da arte (k-means): azul-claro #8ea9de/#8596b8, negro #12182b/#0a1022, meio-tom #485c83
    dorsal=C("#141b30"), flank=C("#1c2640"), spot=C("#7f9bd6"), spot2=C("#a9bdea"), cell=8.5, pattern="mottle", spot_th=0.0, net=0.2,
    bone0=C("#0a1022"), bone1=C("#2f3952"),
    belly=C("#9fb2dc"), belly2=C("#6f82ae"), bseam=C("#0a1022"), rim=C("#0a1022"), edgec=C("#05070d"),
    scale=3.2, bplate=6.0, belly_from=0.7, var=0.1, edge=0.3, shine=0.12, ridge=0.35,
    claw0=C("#2f3952"), claw1=C("#05060a"), horn0=C("#0a1022"), horn1=C("#8596b8"), tooth0=C("#e6ecf4"), tooth1=C("#ffffff"),
    spike0=C("#0a1022"), spike1=C("#485c83"), mem0=C("#8ea9de"), mem1=C("#a9bdea"), vein=C("#1e263d"), mem_a=0.9,
    eye0=C("#bfe6ff"), eye1=C("#ffffff"), mouth=C("#3a0c1c"),
    crest0=C("#0a1022"), crest1=C("#485c83"), fea0=C("#dfe8ff"), fea1=C("#ffffff"), plume0=C("#c9d4ea"), plume1=C("#ffffff"),
    fin0=C("#0b0f1c"), fin1=C("#5b7dc4"), spk0=C("#06080f"), spk1=C("#3a4b6d"), hair0=C("#0b1020"), hair1=C("#5574c0"), blade0=C("#0b0f1c"), blade1=C("#6f8fd0"),
    gem0=C("#7fb6ff"), gem1=C("#e6f4ff"), plate=10, seam=C("#020308"), plate_edge=0.55)

def build_veldora():
    g = Geo("geometry.etheria_ref_veldora"); info = {"kind": "western", "biped": True, "ground_drop": 34, "belly": 30}
    g.bone("rb_root", None, (0, 62, 4)); g.bone("rb_body", "rb_root", (0, 60, 10))
    g.bone("rb_hips", "rb_body", (0, 58, 16)); g.bone("rb_chest", "rb_body", (0, 70, 4))
    body_tubes(g, "rb_hips", [(0, 52, 30), (0, 58, 16), (0, 68, 4)], [(16, 15), (20, 18), (22, 20)], up=V(0, 0.4, 1))
    body_tubes(g, "rb_chest", [(0, 68, 4), (0, 80, -6), (0, 92, -14), (0, 100, -20)], [(22, 20), (25, 21), (23, 19), (15, 13)], up=V(0, 0.6, 1), s0=30)
    for sx in (1, -1):   # peitorais, ombros e coxas musculosos
        g.tube("rb_chest", V(sx * 9, 90, -24), V(sx * 10, 76, -22), 10, 6.5, {"part": "body", "s0": 0}, dorsal=V(sx * 0.3, 0, -1))
        g.tube("rb_chest", V(sx * 20, 94, -12), V(sx * 24, 84, -12), 10, 10, {"part": "limb", "s0": 0}, dorsal=V(sx, 0.5, 0))
        g.tube("rb_hips", V(sx * 13, 60, 18), V(sx * 17, 48, 10), 11, 12, {"part": "limb", "s0": 0}, dorsal=V(sx, 0.3, 0.2))
    neck_ctrl = [(0, 98, -18), (0, 105, -31), (0, 107, -46), (0, 101, -61), (0, 89, -72), (0, 74, -79), (0, 60, -83)]   # 8.29: pescoço longo pendente, como a arte
    nk, npts, nups, nrr, nrh, _ = spine_chain(g, "rb_neck", "rb_chest", neck_ctrl, 6, [(15, 14), (13, 12.5), (11.5, 11), (10, 9.8), (9, 8.8), (8.4, 8.2)], "neck", up0=V(0, 1, 0.3), sub=2, octa=3)
    hd = npts[-1]; fwd = nz(V(0, -0.78, -0.62))
    g.bone("rb_head", nk[-1], hd); g.bone("rb_jaw", "rb_head", hd)
    hf = HF(hd + fwd * 1, fwd, nups[-1])
    head_western(g, "rb_head", hf, L=36, W=9.8, Hh=8.6, snout=0.6, jaw_bone="rb_jaw", teeth=7, eye_y=6.4, tooth_len=3.6)   # 8.28: cabeça maior
    # chifres e coroa de espinhos para trás (crista)
    for sx in (1, -1):
        horn(g, "rb_head", hf.p(sx * 6.5, 8.5, 7), -hf.f * 1 + hf.y * 0.5 + hf.x * sx * 0.25, 32, 3.6, n=5, curl=tuple(hf.x * 7))
        horn(g, "rb_head", hf.p(sx * 9.5, 3.0, 3), -hf.f + hf.y * 0.05 + hf.x * sx * 0.6, 17, 2.2, n=3)
        if "rb_crest" not in g.bones: g.bone("rb_crest", "rb_head", hf.p(0, 7, 4))   # 8.26: coroa de espinhos eriça
        for k in range(4):
            q = hf.p(sx * (4 + k * 2.0), 8.5 - k * 2.2, 4 - k * 3)
            g.blade("rb_crest", q, q - hf.f * (17 + 2 * k) + hf.y * (6 - 2 * k) + hf.x * sx * (5 + 3 * k), 6.0, {"part": "crest"}, up=hf.x * sx, shape="spike")
        for k in range(3):   # espinhos na bochecha
            q = hf.p(sx * (10.4 - k * 1.3), -1.5 - k * 2.0, 12 - k * 5); g.blade("rb_head", q, q - hf.f * 13 + hf.x * sx * 7 - hf.y * 2, 4.5, {"part": "crest"}, up=hf.x * sx, shape="spike")
    for k in range(3): g.blade("rb_crest", hf.p(0, 9.5, 14 - k * 7), hf.p(0, 17 - k, -6 - k * 7), 7, {"part": "crest"}, up=-hf.f, shape="spike")
    for i, nb in enumerate(nk):   # espinhos dorsais no pescoço e costas
        for j in range(2):
            k = i * 2 + j; p = npts[k]; up = nups[k]; d = nz(npts[k] - npts[k + 1])
            g.blade(nb, p + up * nrh[k] * 0.7, p + up * (nrh[k] + 12) + d * 8, 7.5, {"part": "spike"}, up=d, shape="spike")
    for z0, y0 in ((-14, 106), (-4, 98), (6, 88), (14, 76), (22, 66)):
        g.blade("rb_chest" if z0 < 8 else "rb_hips", V(0, y0 - 6, z0 + 4), V(0, y0 + 6, z0 + 14), 7, {"part": "spike"}, up=V(0, 0, 1), shape="spike")
    # plumas brancas nos ombros (leque)
    for sx in (1, -1):
        for row, (yy, ln, wd) in enumerate(((100, 44, 10), (95, 36, 9), (90, 28, 7.5))):
            for k in range(7):
                a = (k - 3) * 16
                d = rot_axis(V(sx * 1, 0, 0), -a * 0.8) @ nz(V(sx * (0.35 + 0.15 * row), 0.85 - 0.12 * row, 0.4))
                base = V(sx * (13 + row * 3 + abs(k - 3) * 0.6), yy - 2 - abs(k - 3) * 1.2, -18 + k * 2.2 + row * 1.5)
                g.blade("rb_chest", base, base + d * (ln - abs(k - 3) * 2.2), wd, {"part": "plume"}, up=nz(V(sx, 0.1, 0)), shape="feather")
    # cauda grossa com espinhos
    tail_ctrl = [(0, 52, 30), (0, 44, 50), (0, 44, 74), (0, 54, 98), (0, 68, 120), (0, 79, 144), (0, 80, 168), (0, 69, 188), (0, 51, 200), (0, 35, 203)]   # 8.29: cauda erguida em arco com a ponta caindo
    tk, tpts, tups, trr, trh, _ = spine_chain(g, "rb_tail", "rb_hips", tail_ctrl, 10, [(13, 13), (10.5, 10.5), (8, 8), (6, 6), (4, 4), (2.2, 2.2), (1.4, 1.4)], "tail", up0=V(0, 1, 0))
    for i, tb in enumerate(tk):
        for j in range(2):
            k = i * 2 + j; p = tpts[k]; d = nz(tpts[k + 1] - tpts[k]); up = tups[k]; r = trh[k]
            L = 7 + 5 * (1 - i / 10)
            if j == 0: g.blade(tb, p + up * r * 0.7, p + up * (r + L) - d * 0.5 + d * L * 0.6, 4.5 + r * 0.3, {"part": "spike"}, up=d, shape="spike")
            if i >= 8 and j == 0:
                for sx in (1, -1):
                    side = nz(np.cross(d, up)) * sx
                    g.blade(tb, p + side * r * 0.8, p + side * (r + 7) + d * 5, 3.5, {"part": "spike"}, up=side, shape="spike")
    # pernas (dígitígradas, joelho à frente) e braços com garras
    for sx, sd in ((1, "l"), (-1, "r")):
        leg(g, sd, "rb_hips", [V(sx * 16, 58, 16), V(sx * 34, 38, -8), V(sx * 32, 15, 20), V(sx * 32, 4, 12)], [(14, 14.5), (10, 10.5), (7, 7.5), (6, 6.2)], 4, 15, 8, pre="rb_g", spread=24, digit_r=2.3)
        leg(g, sd, "rb_chest", [V(sx * 21, 90, -12), V(sx * 34, 70, -16), V(sx * 22, 74, -42)], [(10, 10), (8, 8.5), (6.2, 6.5)], 4, 12, 7.5, pre="rb_a", spread=20, digit_r=1.9, toe_dir=V(-sx * 0.2, 0.1, -1), foot_up=V(0, 1, 0.2))
    W2 = {"E": (42, -8), "W": (88, -2), "tips": [(266, 16), (206, 88), (154, 116), (98, 112)], "X": (36, 92), "B": (4, 46)}   # 8.29: dedos longos (a asa em capa chega ao chão)
    wings = {}
    for sd in ("l", "r"):
        sx = 1 if sd == "l" else -1
        wings[sd] = wing(g, sd, "rb_chest", V(sx * 11, 98, 0), 16, W2, 5.4, 13)
    cape_bones(g)
    info.update(neck=nk, neck_pts=npts[::2], head_fwd=fwd, head_up=nups[-1], tail=tk, tail_pts=tpts[::2], wings=wings, tail_end=tpts[-1], W2=W2, dih=16)
    return g, info

# ==================================================================== serpentes orientais (Velgrynd / Velzard)
COIL = [(0, 86, -40), (0, 70, -42), (8, 52, -36), (20, 38, -20), (26, 30, 4), (20, 30, 30), (2, 38, 46), (-20, 52, 46), (-30, 70, 30),
        (-26, 88, 6), (-10, 98, -8), (12, 98, -6), (30, 86, 10), (40, 66, 30), (40, 46, 56), (32, 30, 84), (18, 20, 112), (0, 14, 138),
        (-18, 12, 160), (-34, 14, 180)]
COIL = [(x * 1.3, 8 + (y - 8) * 1.22, z * 1.3) for x, y, z in COIL]

def build_serpent(name, pal, head_kind):
    g = Geo(f"geometry.etheria_ref_{name}"); info = {"kind": "serpent", "ground_drop": 0}
    g.bone("rb_root", None, (0, 70, 24)); g.bone("rb_chest", "rb_root", COIL[0])
    NB = 40
    radii = [(9, 9.5), (10.5, 11), (11.5, 12), (11.5, 12), (11, 11.5), (10, 10.5), (9, 9.5), (7.5, 8), (6, 6.3), (4.2, 4.4), (2.4, 2.6)]
    if head_kind == "velzard": radii = [(r0 * 0.85, r1 * 0.85) for r0, r1 in radii]
    sk, spts, sups, srr, srh, slen = spine_chain(g, "rb_s", "rb_chest", COIL, NB, radii, "body", up0=V(0, 0, -1), sub=1, ext=2.2, octa=3)
    # a cauda: últimos ossos são 'tail' para a pintura (afinar escamas)
    c0 = np.asarray(COIL[0])
    if head_kind == "velzard":   # tronco humanoide ereto (peito, ombros) saindo da serpente, pescoço curto em cima (como a arte)
        neck_ctrl = [c0, c0 + V(0, 16, -1), c0 + V(0, 32, -2), c0 + V(0, 44, -5), c0 + V(0, 52, -11)]
        nk, npts, nups, nrr, nrh, _ = spine_chain(g, "rb_neck", "rb_chest", neck_ctrl, 4, [(9.5, 8), (11, 8.5), (13, 9), (11, 8), (6, 6.5), (5.5, 6)], "neck", up0=V(0, 0.05, 1), sub=2)
    else:
        neck_ctrl = [c0, c0 + V(0, 14, -4), c0 + V(0, 26, -10), c0 + V(0, 32, -19)]
        nk, npts, nups, nrr, nrh, _ = spine_chain(g, "rb_neck", "rb_chest", neck_ctrl, 3, [(9, 9.5), (8.5, 9), (8, 8.5), (7.5, 8)], "neck", up0=V(0, 0.2, 1), sub=2)
    hd = npts[-1]; fwd = nz(V(0, -0.12, -1))
    g.bone("rb_head", nk[-1], hd); g.bone("rb_jaw", "rb_head", hd)
    hf = HF(hd + fwd * 1.5, fwd, V(0, 1, 0))
    if head_kind == "velgrynd":
        head_western(g, "rb_head", hf, L=46, W=10, Hh=8.5, snout=0.62, jaw_bone="rb_jaw", teeth=8, eye_y=5.2, tooth_len=3.2, nose_up=1.2)
        for sx in (1, -1):
            # chifres claros longos varrendo para trás e curvando para cima na ponta (5 segmentos), com ramo
            horn(g, "rb_head", hf.p(sx * 5.5, 8, 6), -hf.f + hf.y * 0.22 + hf.x * sx * 0.25, 44, 3.2, n=5, curl=tuple(hf.x * 4))
            horn(g, "rb_head", hf.p(sx * 6.5, 8.5, -2), -hf.f * 0.6 + hf.y * 0.6 + hf.x * sx * 0.45, 14, 1.6, n=2)
            # cristas vermelhas pontiagudas (cabeça/bochechas) e sobrancelhas
            for k in range(5):
                q = hf.p(sx * (4 + k * 1.3), 6 - k * 2.2, 8 - k * 2.6)
                g.blade("rb_head", q, q - hf.f * (17 + 3 * k) + hf.y * (7 - 3 * k) + hf.x * sx * (6 + 3 * k), 6.0, {"part": "crest"}, up=hf.x * sx, shape="spike")
            g.blade("rb_head", hf.p(sx * 6, 7.5, 20), hf.p(sx * 9, 13, 8), 4, {"part": "crest"}, up=hf.x * sx, shape="spike")
            # juba vermelha em labaredas (como a arte): placas pontudas grandes da nuca e das bochechas varrendo para trás
            for k in range(7):
                q = hf.p(sx * (2 + k * 1.2), 9 - k * 2.4, 4 - k * 1.6)
                tip = q - hf.f * (30 + 4 * (k % 3)) + hf.y * (12 - 3.5 * k) + hf.x * sx * (9 + 2.5 * k)
                g.blade("rb_head", q, tip, 9.0 - 0.6 * k, {"part": "crest"}, up=nz(hf.x * sx + hf.y * 0.3), shape="spike")
            for k in range(3):
                q = hf.p(sx * 9.5, -3 - k * 2, 18 - k * 6)
                g.blade("rb_head", q, q - hf.f * 16 + hf.x * sx * 8 - hf.y * (2 + 2 * k), 5.5, {"part": "crest"}, up=hf.x * sx, shape="spike")
            # bigodes longos (tubos finos que caem para trás)
            p0 = hf.p(sx * 4.5, 2.5, 38); pts = [p0]
            for k in range(4): pts.append(pts[-1] + nz(-hf.f * 1 + hf.x * sx * 0.5 - hf.y * (0.2 + 0.25 * k)) * 9)
            for a, b in zip(pts, pts[1:]): g.tube("rb_head", a, b, 0.9, 0.9, {"part": "whisker", "s0": 0}, dorsal=hf.y, octa=False)
    else:   # velzard: cabeça curta e larga, sorriso de dentes, gema alta dourada, cabeleira azul longa, lâminas na face
        head_western(g, "rb_head", hf, L=30, W=9, Hh=8, snout=0.62, jaw_bone="rb_jaw", teeth=0, eye_y=4.6, tooth_len=2.6, brow=True)
        for sx in (1, -1):    # sorriso: faixa de dentes ao longo da boca (dos dois lados) + frente
            g.tube("rb_head", hf.p(sx * 7.4, -2.6, 4), hf.p(sx * 5.4, -2.2, 29.5), 0.35, 2.6, {"part": "grin"}, dorsal=hf.y, octa=False)
        g.tube("rb_head", hf.p(-5.6, -2.2, 30.2), hf.p(5.6, -2.2, 30.2), 0.35, 2.6, {"part": "grin"}, dorsal=hf.y, octa=False)
        # gema: losango alto na testa (placa dourada com moldura escura atrás)
        gc = hf.p(0, 9.0, 13); gu = nz(hf.y * 0.62 - hf.f * 0.78); gn = nz(np.cross(hf.x, gu))
        dia = [gc + gu * 17, gc + hf.x * 4.4, gc - gu * 8, gc - hf.x * 4.4]
        g.plate("rb_head", [q + gn * 0.6 for q in dia], {"part": "gem"}, normal_hint=-gn if (gn @ hf.f) < 0 else gn)
        g.plate("rb_head", [gc + (q - gc) * 1.18 + gn * 0.2 for q in dia], {"part": "blade2", "axis": (gc - gu * 6, gc + gu * 11)}, normal_hint=gn)
        for sx in (1, -1):
            # lâminas da face (bochecha e atrás do olho) apontando para trás
            crescent(g, "rb_head", hf.p(sx * 8, 0, 14), hf.x * sx * 0.8 - hf.f * 0.6 + hf.y * 0.1, -hf.f, 18, 7, hf.y, hook=0.6)
            crescent(g, "rb_head", hf.p(sx * 6, 6, 8), hf.x * sx * 0.5 - hf.f * 0.6 + hf.y * 0.6, -hf.f - hf.y * 0.3, 22, 7, hf.y, hook=0.7)
            g.blade("rb_head", hf.p(sx * 6.5, 6.8, 24), hf.p(sx * 7.5, 10.5, 10), 4.5, {"part": "blade"}, up=hf.x * sx, shape="spike")   # sobrancelha
            # 'bigodes' laterais pendentes (como na arte)
            p0 = hf.p(sx * 7, -5, 20); pts = [p0]
            for k in range(3): pts.append(pts[-1] + nz(-hf.f * 0.6 + hf.x * sx * 0.2 - hf.y * (0.8 + 0.1 * k)) * 6)
            for a_, b_ in zip(pts, pts[1:]): g.tube("rb_head", a_, b_, 1.0, 1.0, {"part": "finger", "s0": 0}, dorsal=hf.y, octa=False)
        # cabeleira azul: mechas longas do alto da cabeça para cima/trás, caindo pelas costas
        for k in range(22):
            a = (k / 21 - 0.5) * 170
            R_ = rot_axis(hf.f, a)
            base = hf.p(0, 7.5, 6 - abs(a) * 0.03) + (R_ @ hf.y) * 3.5
            up_ = R_ @ hf.y
            d = nz(up_ * (0.9 - 0.25 * (k % 2)) - hf.f * 0.95 + hf.y * 0.2)
            L = 34 + 12 * math.cos(math.radians(a)) + (k % 3) * 5
            g.blade("rb_head", base, base + d * L - hf.y * L * 0.25, 9.0, {"part": "hair"}, up=nz(np.cross(d, hf.f)) if abs(a) > 5 else hf.x, shape="leaf", curve=0.12)
    # braços finos com garras (no peito) e pernas traseiras
    # só os dois braços com garras (as referências são serpentinas sem patas traseiras)
    if head_kind == "velzard":
        sh = npts[5]; g.bone("rb_arms", nk[2], sh)
        for sx in (1, -1):   # ombros e peitorais
            g.tube(nk[2], sh + V(sx * 4, 1, 0), sh + V(sx * 15, -1, 1), 5.5, 5, {"part": "limb", "s0": 0}, dorsal=V(0, 1, 0))
            g.tube(nk[1], npts[3] + V(sx * 5, 2, -5), npts[4] + V(sx * 5, 4, -6), 6, 3.5, {"part": "neck", "s0": 0}, dorsal=V(0, 0, -1))
        for sx, sd in ((1, "l"), (-1, "r")):
            p0 = sh + V(sx * 15, -1, 1)
            leg(g, sd, "rb_arms", [p0, p0 + V(sx * 9, -20, 2), p0 + V(sx * 5, -16, -22)], [(5.2, 5.2), (4.4, 4.4), (3.6, 3.6)], 4, 11, 8, pre="rb_a", spread=26, digit_r=1.3,
                toe_dir=V(-sx * 0.1, -0.3, -1), part="limb")
    else:
        g.bone("rb_arms", sk[1], spts[1])
        for sx, sd in ((1, "l"), (-1, "r")):
            p0 = spts[1] + V(sx * 11, -2, -2)
            leg(g, sd, "rb_arms", [p0, p0 + V(sx * 12, -16, -4), p0 + V(sx * 15, -24, -24)], [(7.2, 7.2), (5.8, 5.8), (4.6, 4.6)], 4, 12, 8.5, pre="rb_a", spread=24, digit_r=1.5,
                toe_dir=V(0, -0.4, -1), part="limb")
    # espinhos dorsais / lâminas de armadura / barbatanas da cauda
    for i, b in enumerate(sk):
        p = spts[i]; d = nz(spts[i + 1] - spts[i]); up = sups[i]; r = srh[i]; side = nz(np.cross(d, up))
        u = i / NB
        if head_kind == "velgrynd":
            L = 13 * (1 - 0.55 * u) + 3
            g.blade(b, p + up * r * 0.6, p + up * (r + L) + d * L * 0.75, 4 + 5 * (1 - u), {"part": "spike"}, up=d, shape="spike")
            if i % 3 == 0 and u < 0.8:
                for sx in (1, -1):
                    g.blade(b, p + side * sx * r * 0.85 + up * r * 0.2, p + side * sx * (r + 6) + up * 2 + d * 8, 3.2, {"part": "spike"}, up=side * sx, shape="spike")
        else:
            if i % 4 == 1 and u < 0.8:      # grandes lâminas em crescente (claras em cima, escuras embaixo) saindo dos flancos
                for sx in (1, -1):
                    Lb = 40 * (1 - 0.6 * u) + 10
                    crescent(g, b, p + side * sx * r * 0.7 + up * r * 0.3, side * sx * 0.75 + up * 0.55, -d * 0.6 + up * 0.25 - side * sx * 0.1, Lb, Lb * 0.55, up, hook=0.8, thin=0.6)
            if i % 2 == 0:                  # escamas-lâmina pequenas no dorso
                g.blade(b, p + up * r * 0.6, p + up * (r + 8 * (1 - 0.5 * u) + 2) + d * 9, 5 * (1 - 0.5 * u) + 2, {"part": "blade"}, up=d, shape="spike")
    if head_kind == "velzard":   # 'asas' de lâminas em leque nos ombros (3 por lado, como na arte)
        p = npts[5]; d = V(0, 0, -1); up = V(0, 1, 0); side = V(1, 0, 0)   # atrás dos ombros do tronco, abrindo para os lados e para trás
        for sx in (1, -1):
            for k, (o, bk, L_) in enumerate(((0.9, 0.2, 66), (0.6, 0.6, 58), (0.25, 0.95, 50))):
                outd = side * sx * o + up * (0.45 + 0.25 * k) - d * 0.35
                crescent(g, nk[2], p + side * sx * 8 + V(0, 2 * k - 2, 6 + 2 * k), outd, -d * bk + up * 0.2 - side * sx * 0.2, L_, L_ * 0.5, up, hook=0.75, thin=0.6)
    for k, i in enumerate((NB - 6, NB - 4, NB - 2, NB - 1)):   # barbatanas na ponta da cauda
        p = spts[i]; d = nz(spts[i + 1] - spts[i]); up = sups[i]; side = nz(np.cross(d, up))
        for sx in (1, -1):
            g.blade(sk[i], p, p + side * sx * (14 + 4 * k) + d * (12 + 3 * k) - up * 2, 7 + k, {"part": "fin"}, up=d, shape="fin")
    g.blade(sk[NB - 1], spts[NB - 1], spts[NB] + nz(spts[NB] - spts[NB - 1]) * 22, 14, {"part": "fin"}, up=sups[NB - 1], shape="fin")
    for i, nb in enumerate(nk):
        for j in range(2):
            k = i * 2 + j; p = npts[k]; up = nups[k]; d = nz(npts[k] - npts[k + 1])
            part = "crest" if head_kind == "velgrynd" else "hair"
            g.blade(nb, p + up * nrh[k] * 0.6, p + up * (nrh[k] + 14) + d * 10, 7, {"part": part}, up=d, shape="spike" if head_kind == "velgrynd" else "leaf")
    info.update(body=sk, body_pts=spts, neck=nk, neck_pts=npts[::2], head_fwd=fwd, tail=sk[-12:], tail_pts=spts[-13:], NB=NB)
    return g, info

PAL_VELGRYND = dict(   # cores amostradas da arte (k-means): vermelho #730c1a/#ba2333, creme #e3bcaf/#e7e0d6, sombra #31101a
    dorsal=C("#6e0a17"), flank=C("#c0202e"), belly=C("#eedfd2"), belly2=C("#d9b8aa"), bseam=C("#8b3a47"), rim=C("#e0b060"), edgec=C("#2a0610"),
    scale=3.2, bplate=7.0, belly_from=0.6, limb_belly_from=0.12, var=0.12, edge=0.85, shine=0.22, ridge=0.18, bone0=C("#5a0a10"), bone1=C("#b02028"),
    claw0=C("#3a2228"), claw1=C("#08040a"), horn0=C("#b9b39a"), horn1=C("#fbf8ea"), tooth0=C("#efe8d4"), tooth1=C("#fffdf4"),
    spike0=C("#5a4c48"), spike1=C("#f7f4ea"), mem0=C("#c02020"), mem1=C("#ff6040"), vein=C("#600a0a"), mem_a=0.7,
    eye0=C("#ffc21e"), eye1=C("#fff6c0"), mouth=C("#3a0a10"),
    crest0=C("#31101a"), crest1=C("#d82a34"), fea0=C("#7c0b14"), fea1=C("#ff6a4a"), plume0=C("#ffffff"), plume1=C("#ffffff"),
    fin0=C("#8b3a47"), fin1=C("#f4ece4"), spk0=C("#3a332c"), spk1=C("#f0f2d8"), hair0=C("#31101a"), hair1=C("#d82a34"), blade0=C("#6a0810"), blade1=C("#ffb070"),
    gem0=C("#ffcf2e"), gem1=C("#fff3b0"), plate=10, seam=C("#2a0610"), plate_edge=0.5)

PAL_VELZARD = dict(   # cores amostradas da arte (k-means): lilás-branco #e2e1f2/#cfc3d6, corpo #abb8e2/#c1d5f6, sombra #57526d/#23202f
    dorsal=C("#b4c2ec"), flank=C("#e6e6f6"), belly=C("#f2f2fb"), belly2=C("#c9cfe8"), bseam=C("#57526d"), rim=C("#7c7b9a"), edgec=C("#57526d"),
    scale=3.0, bplate=6.5, belly_from=0.66, var=0.05, edge=0.4, shine=0.1, ridge=0.12, pattern="chev", plate=12.0, seam=C("#4a4562"),
    bone0=C("#c1d5f6"), bone1=C("#8fa3d8"),
    claw0=C("#3a3654"), claw1=C("#0c0a14"), horn0=C("#e6edf6"), horn1=C("#ffffff"), tooth0=C("#f4f6fa"), tooth1=C("#ffffff"),
    spike0=C("#57526d"), spike1=C("#ffffff"), mem0=C("#bcd4f0"), mem1=C("#e6f2ff"), vein=C("#2a3e6a"), mem_a=0.6,
    eye0=C("#ffb21e"), eye1=C("#fff4b0"), mouth=C("#7a0d22"),
    crest0=C("#57526d"), crest1=C("#ffffff"), fea0=C("#2a4fc8"), fea1=C("#9cc0ff"), plume0=C("#ffffff"), plume1=C("#ffffff"),
    fin0=C("#cfc3d6"), fin1=C("#ffffff"), spk0=C("#57526d"), spk1=C("#ffffff"), hair0=C("#4a5ed2"), hair1=C("#aab9f6"), blade0=C("#1e1a2c"), blade1=C("#e4e1f4"),
    bladeT=C("#ffffff"), bladeU=C("#9a94bc"),
    gem0=C("#b06a08"), gem1=C("#ffe066"), plate_edge=0.45)

def build_velgrynd():   # 8.25.4: modelo de alta qualidade em tools/dragon_serpents.py (build_serpent fica como referência)
    import dragon_serpents as DS; PALS["velgrynd"] = DS.PAL_G; return DS.build_velgrynd()
def build_velzard():
    import dragon_serpents as DS; PALS["velzard"] = DS.PAL_Z; return DS.build_velzard()

def serpent_stretch(info, amp=0.55, lam=9.0, drop=0.05, phase=0.0):
    """direções de um 'S' esticado para trás do peito (voo/rastejar)"""
    NB = info["NB"]; out = []
    for i in range(NB):
        a = 2 * math.pi * i / lam + phase
        d = nz(V(amp * math.cos(a), -drop - (0.9 if i == 0 else 0.35 if i == 1 else 0), 1))
        out.append(d)
    return out

def anims_serpent(name, info):
    A = {}; sk, nk = info["body"], info["neck"]; NB = info["NB"]; tail = sk[-12:]
    arms = [("rb_al", 1), ("rb_ar", -1)]; legs = []
    def wave(ab, f, amp, ph_step=24, ax=(0.35, 1.0, 0.3), grow=0.8):
        for i, b in enumerate(sk):
            if i % 2: continue                      # um osso sim, outro não (dobro da amplitude): arquivo menor, mesma onda
            u = i / NB; k = 2 * amp * (0.5 + grow * u)
            ab.add(b, rot=(S_(f * 0.7, -i * ph_step * 0.8, k * ax[0]) if i % 4 == 0 else 0, S_(f, -i * ph_step, k * ax[1]), 0))
    def head_life(ab, k=1.0):
        for j, b in enumerate(nk): ab.add(b, rot=(S_(70, 30 + j * 25, 1.5 * k), S_(29, j * 30, 3 * k), 0))
        ab.add("rb_head", rot=(S_(37, 80, 4 * k), S_(19, 0, 12 * k) + " + " + S_(47, 40, 3 * k), S_(31, 0, 3 * k)))
        ab.add("rb_jaw", rot=(f"6 + math.pow(math.max(0, math.sin({T} * 41)), 5) * 18" if name != "velzard" else f"math.pow(math.max(0, math.sin({T} * 23)), 24) * 16", 0, 0))      # 8.29: Velzard mantém o sorriso fechado
    def limbs_paddle(ab, f, k=1.0, tuck=0.0):
        for (b, sg), ph in zip(arms + legs, (0, 180, 90, 270)):
            ab.add(b + "0", rot=(f"{round(50 * tuck, 1)} + " + S_(f, ph, 16 * k), 0, S_(f, ph + 60, -sg * 6 * k)))
            ab.add(b + "1", rot=(f"{round(-40 * tuck, 1)} + " + S_(f, ph + 60, 14 * k), 0, 0)); ab.add(b + "f", rot=(f"{round(30 * tuck, 1)} + " + S_(f * 1.3, ph + 30, 16 * k), 0, 0))
    # idle: espiral pairando, onda lenta, cabeça viva
    ab = AB(); ab.add("rb_root", pos=(0, S_(62, 0, 3), 0), rot=(S_(44, 0, 2), S_(23, 0, 4), S_(31, 0, 2)))
    wave(ab, 140, 2.6); head_life(ab); limbs_paddle(ab, 110, 0.8)
    A["idle"] = ab.json()
    # rastejar/nadar no chão: 'S' esticado com onda viajante
    def stretched(ab, amp, lam, drop, k_wave, f):
        eul, _ = info.get("chain_fn", chain_targets)(info["body_pts"], serpent_stretch(info, amp, lam, drop))
        for b, e in zip(sk, eul): ab.add(b, rot=e)
        wave(ab, f, k_wave, ph_step=34, ax=(0.15, 1.0, 0.2), grow=0.6)
    ab = AB(); stretched(ab, 0.45, 10, 0.03, 7, 260); head_life(ab, 0.6); limbs_paddle(ab, 260, 1.0, 0.3)
    ab.add("rb_root", pos=(0, -22, 0)); ab.add("rb_neck0", rot=(-10, 0, 0))
    A["walk"] = ab.json()
    # voo: corpo esticado em 'S' nadando no ar; inclinação por propriedade (subir/descer/curva)
    def fly(pitch, amp, lam, kw, f, tuck=1.0, neck_up=0.2):
        ab = AB(); stretched(ab, amp, lam, 0.04, kw, f)
        ab.add("rb_root", pos=(0, S_(70, 0, 3), 0), rot=(pitch, f"8 * {BANK}", f"-18 * {BANK} + " + S_(f * 0.5, 0, 3)))
        eul, he = neck_pose(info, [nz(V(0, neck_up + 0.15 - 0.12 * i, -1)) for i in range(len(nk))], nz(V(0, -0.1, -1)))
        for b, e in zip(nk, eul): ab.add(b, rot=e)
        ab.add("rb_head", rot=he); head_life(ab, 0.5); limbs_paddle(ab, f * 0.6, 0.4, tuck)
        return ab.json()
    A["fly_hover"] = fly(-8, 0.5, 9, 6, 200, 0.6, 0.35)
    A["fly_rise"] = fly(-24, 0.4, 10, 7, 280, 1.0, 0.45)
    A["fly_glide"] = fly(4, 0.35, 12, 4, 150, 1.0, 0.2)
    A["fly_dive"] = fly(30, 0.25, 12, 3, 320, 1.0, 0.0)
    ab = AB(); ab.add("rb_root", pos=(0, f"-6 * {bell(0, 0.3)} + 8 * {bell(0.25, 0.8)}", 0))
    for i, b in enumerate(sk[::3]): ab.add(b, rot=(S_(700, -i * 105, 8) + f" * {bell(0, 0.8)}", 0, 0))
    A["lift"] = ab.json(0.8, loop=False)
    ab = AB(); ab.add("rb_root", pos=(0, f"-7 * {bell(0, 0.6)}", 0), rot=(f"6 * {bell(0, 0.6)}", 0, 0))
    for i, b in enumerate(sk[::3]): ab.add(b, rot=(S_(700, -i * 105, 6) + f" * {bell(0, 0.6)}", 0, 0))
    A["land"] = ab.json(0.8, loop=False)
    # ataques
    ab = AB()
    for j, b in enumerate(nk): ab.add(b, rot=(f"-14 * {bell(0, 0.28)} + 22 * {bell(0.22, 0.55)}", f"{(1, -1, 1)[j % 3] * 4} * {bell(0, 0.3)}", 0))
    ab.add("rb_head", rot=(f"-12 * {bell(0, 0.28)} + 10 * {bell(0.25, 0.55)}", 0, 0)); ab.add("rb_jaw", rot=(f"46 * {bell(0.05, 0.42)}", 0, 0))
    ab.add("rb_root", pos=(0, 0, f"6 * {bell(0, 0.3)} - 10 * {bell(0.22, 0.55)}"))
    A["bite"] = ab.json(0.7, loop=False)
    ab = AB()
    for (b, sg), d in zip(arms, (0, 0.1)):
        ab.add(b + "0", rot=(f"-80 * {bell(d, d + 0.28)} + 50 * {bell(d + 0.22, d + 0.5)}", 0, f"{-sg * 20} * {bell(d, d + 0.5)}")); ab.add(b + "f", rot=(f"40 * {bell(d + 0.2, d + 0.45)}", 0, 0))
    ab.add("rb_head", rot=(f"-10 * {bell(0, 0.5)}", 0, 0)); ab.add("rb_jaw", rot=(f"24 * {bell(0, 0.5)}", 0, 0))
    for j, b in enumerate(nk): ab.add(b, rot=(f"-6 * {bell(0, 0.3)} + 8 * {bell(0.25, 0.55)}", 0, 0))
    A["claw"] = ab.json(0.7, loop=False)
    ab = AB(); ab.add("rb_root", rot=(0, f"-35 * {bell(0, 1.0)}", 0))
    for i, b in enumerate(tail): ab.add(b, rot=(0, f"18 * math.sin(math.clamp({T} * 540 - {i * 20}, 0, 360)) * (1 - {T})", 0))
    ab.add("rb_head", rot=(0, f"20 * {bell(0, 1.0)}", 0))
    A["tail"] = ab.json(1.0, loop=False)
    ab = AB()
    for j, b in enumerate(nk): ab.add(b, rot=(f"-12 * {bell(0, 1.3)}", 0, 0))
    ab.add("rb_head", rot=(f"-26 * {bell(0, 1.3)}", 0, f"math.sin({T} * 1400) * 2.5 * {bell(0.2, 1.2)}")); ab.add("rb_jaw", rot=(f"52 * {bell(0.1, 1.25)}", 0, 0))
    ab.add("rb_root", pos=(0, f"6 * {bell(0, 1.4)}", 0))
    for i, b in enumerate(sk[::3]): ab.add(b, rot=(f"{round(5 * math.sin(i * 2.7), 2)} * {bell(0, 1.4)}", f"math.sin({T} * 900 - {i * 90}) * 5 * {bell(0.2, 1.3)}", 0))
    for b, sg in arms: ab.add(b + "0", rot=(f"-45 * {bell(0.1, 1.2)}", 0, f"{-sg * 25} * {bell(0.1, 1.2)}")); ab.add(b + "f", rot=(f"30 * {bell(0.1, 1.2)}", 0, 0))
    A["roar"] = ab.json(1.4, loop=False)
    ab = AB()
    for j, b in enumerate(nk): ab.add(b, rot=(f"-12 * {bell(0, 0.6)}", 0, 0))
    aim(ab, info, (1.1, 0.5, 0.05), V(0, -0.14, -1), f"{sm(0.42, 0.65)} * (1 - {sm(1.3, 1.6)}) * {OG}")          # 8.29
    ab.add("rb_head", rot=(f"-24 * {bell(0, 0.6)}", 0, f"math.sin({T} * 1500) * 1.5 * {sm(0.6, 0.7)} * (1 - {sm(1.3, 1.6)})"))
    ab.add("rb_jaw", rot=(f"18 * {bell(0, 0.5)} + 50 * {sm(0.45, 0.6)} * (1 - {sm(1.35, 1.6)})", 0, 0))
    ab.add("rb_root", pos=(0, f"5 * {bell(0, 0.6)}", f"6 * {bell(0, 0.6)} - 6 * {bell(0.5, 1.6)}"))
    A["breath"] = ab.json(1.6, loop=False)
    ab = AB(); ab.add("rb_head", rot=(f"-22 * {bell(0, 0.4)}", f"10 * {bell(0, 0.4)}", 0)); ab.add("rb_jaw", rot=(f"30 * {bell(0, 0.3)}", 0, 0))
    ab.add("rb_root", rot=(f"-4 * {bell(0, 0.4)}", 0, f"6 * {bell(0, 0.4)}"), pos=(0, f"3 * {bell(0, 0.4)}", 0))
    for i, b in enumerate(sk[::3]): ab.add(b, rot=(0, f"math.sin({T} * 1800 - {i * 90}) * 9 * (1 - {ease(0, 0.4)})", 0))
    A["hurt"] = ab.json(0.4, loop=False)
    ab = AB(); ab.add("rb_root", rot=(f"10 * {sm(0.3, 1.2)}", 0, f"75 * {sm(0.6, 2.2)}"), pos=(0, f"-9 * {sm(0.8, 2.3)}", 0))
    ab.add("rb_jaw", rot=(f"35 * {sm(0.2, 1.4)}", 0, 0)); ab.add("rb_head", rot=(f"25 * {sm(0.4, 1.8)}", 0, 0))
    for j, b in enumerate(nk): ab.add(b, rot=(f"14 * {sm(0.4, 1.8)}", 0, 0))
    for i, b in enumerate(sk[::2]): ab.add(b, rot=(f"{1.8 if i % 3 else -1.2} * {sm(0.2, 2.0)} + math.sin({T} * 1200 - {i * 80}) * 7 * {bell(0, 0.9)}", f"{(i % 5 - 2) * 2.2} * {sm(0.4, 2.0)}", 0))
    for b, sg in arms + legs: ab.add(b + "0", rot=(f"40 * {sm(0.4, 1.6)}", 0, 0))
    A["death"] = ab.json(2.4, loop=False, hold=True)
    return A

# ==================================================================== controladores e entidades
DRAGONS = {"veldora": build_veldora, "velgrynd": build_velgrynd, "velzard": build_velzard, "veldanava": build_veldanava}
PALS = {"veldora": PAL_VELDORA, "velgrynd": PAL_VELGRYND, "velzard": PAL_VELZARD, "veldanava": PAL_VELDANAVA}
ANIM_KEYS = ["idle", "walk", "fly_hover", "fly_rise", "fly_glide", "fly_dive", "lift", "land", "bite", "claw", "tail", "roar", "breath", "hurt", "death"]
# 8.26: estados novos (tools/dragon_states.py, arquivo etheria_ref_<n>_st.animation.json)
NEW_KEYS = ["run", "rest", "defend", "fly_fast", "lunge", "intimidate", "aircharge", "wings", "aura", "power", "stomp"]
# etheria:dact (ações, 0..15) — o MESMO número nos scripts (truedragon.js DACT) e nas prévias/simulador (tools/sim/dragonanimsim.mjs)
DACT = [(1, "bite"), (2, "claw"), (3, "tail"), (4, "roar"), (5, "breath"), (6, "lift"), (7, "land"), (8, "hurt"), (9, "power"), (10, "aura"),
        (11, "intimidate"), (12, "aircharge"), (13, "lunge"), (14, "wings"), (15, "stomp")]
# etheria:dpose (posturas mantidas, 0..3): 0 normal · 1 descanso · 2 defesa · 3 voo acelerado
P_FLY = "query.property('etheria:fly')"; P_ACT = "query.property('etheria:dact')"; P_POSE = "query.property('etheria:dpose')"
AIR = {"hover": 1, "rise": 2, "glide": 3, "dive": 4}
RUN_ON, RUN_OFF = 0.3, 0.26      # query.modified_move_speed: andar -> correr (com histerese)

def controllers():
    C_ = {}
    for kind, ground_mv in (("w", ["r_idle", "r_walk"]), ("s", ["r_walk"])):
        st = {}
        to_air = [{a: f"!query.is_on_ground && {P_FLY} == {n}"} for a, n in AIR.items()]
        dead = {"dead": "!query.is_alive"}
        rest = {"rest": f"{P_POSE} == 1 && query.modified_move_speed < 0.04"}; defend = {"defend": f"{P_POSE} == 2"}
        st["ground"] = {"animations": ["r_idle"], "blend_transition": 0.4, "transitions": [dead, defend, rest, {"move": "query.modified_move_speed > 0.08"}] + to_air}
        st["move"] = {"animations": ground_mv, "blend_transition": 0.4, "transitions": [dead, defend, {"run": f"query.modified_move_speed > {RUN_ON}"}, {"ground": "query.modified_move_speed < 0.04"}] + to_air}
        st["run"] = {"animations": ["r_run"], "blend_transition": 0.35, "transitions": [dead, defend, {"move": f"query.modified_move_speed < {RUN_OFF}"}] + to_air}
        st["rest"] = {"animations": ["r_rest"], "blend_transition": 0.9, "transitions": [dead, defend, {"ground": f"{P_POSE} != 1 || query.modified_move_speed > 0.08"}] + to_air}
        st["defend"] = {"animations": ["r_defend"], "blend_transition": 0.3, "transitions": [dead, {"ground": f"{P_POSE} != 2"}] + to_air}
        for a, n in AIR.items():
            st[a] = {"animations": [f"r_fly_{a}"], "blend_transition": 0.45,
                     "transitions": [dead, {"ground": "query.is_on_ground"}, {"fast": f"{P_POSE} == 3"}] + [{b: f"{P_FLY} == {m}"} for b, m in AIR.items() if b != a]}
        st["fast"] = {"animations": ["r_fly_fast"], "blend_transition": 0.5,
                      "transitions": [dead, {"ground": "query.is_on_ground"}] + [{b: f"{P_POSE} != 3 && {P_FLY} == {m}"} for b, m in AIR.items()]}
        st["dead"] = {"animations": [], "blend_transition": 0.3}
        C_[f"controller.animation.etheria_ref.loco_{kind}"] = {"initial_state": "ground", "states": st}
    C_["controller.animation.etheria_ref.lift"] = {"initial_state": "ground", "states": {
        "ground": {"animations": ["r_land"], "transitions": [{"air": f"!query.is_on_ground && {P_FLY} > 0"}]},
        "air": {"animations": ["r_lift"], "transitions": [{"ground": "query.is_on_ground"}]}}}
    st = {"default": {"transitions": [{"dead": "!query.is_alive"}] + [{f"a{n}": f"{P_ACT} == {n}"} for n, _ in DACT]}}
    for n, an in DACT:
        st[f"a{n}"] = {"animations": [f"r_{an}"], "blend_transition": 0.15, "transitions": [{"dead": "!query.is_alive"}, {"default": f"{P_ACT} != {n}"}]}
    st["dead"] = {"animations": ["r_death"], "blend_transition": 0.2}
    C_["controller.animation.etheria_ref.act"] = {"initial_state": "default", "states": st}
    return {"format_version": "1.10.0", "animation_controllers": C_}

RENDER = {"format_version": "1.8.0", "render_controllers": {"controller.render.etheria_ref_dragon": {
    "arrays": {"geometries": {"Array.geo": ["Geometry.human", "Geometry.dragon"]}, "textures": {"Array.tex": ["Texture.human", "Texture.dragon"]}},
    "geometry": "Array.geo[query.property('etheria:form') == 'dragon' ? 1 : 0]",
    "materials": [{"*": "Material.default"}, {"mem_*": "Material.mem"}, {"rb_eye*": "Material.eye"}],
    "textures": ["Array.tex[query.property('etheria:form') == 'dragon' ? 1 : 0]"]},
    # 8.29: malha 3D (poly_mesh). Tudo opaco (membranas de duas folhas), só os olhos emissivos
    "controller.render.etheria_mesh_dragon": {"geometry": "Geometry.dragon_mesh", "materials": [{"*": "Material.default"}, {"rb_eye*": "Material.eye"}], "textures": ["Texture.dragon_mesh"]}}}
P_CUBE = "query.property('etheria:dcube')"          # 8.29: false = malha 3D (padrão), true = modelo de cubos (reserva; systems/dragonmodel.js)

OLD_DRAGON_ANIMS = {"idle", "walk", "run", "fly", "attack", "bite", "claw", "tail", "roar", "ability", "takeoff", "landing", "hurt", "death",
                    "ctl_dragon", "serpent", "sf_rise", "sf_dive", "ambient", "rf_hover", "rf_rise", "rf_glide", "rf_dive", "gait"}

def wire_rp(name, kind, base=None):
    base = base or name
    p = os.path.join(RP, "entity", f"{name}.entity.json"); E = json.load(open(p)); D = E["minecraft:client_entity"]["description"]
    D["materials"] = {"default": "entity_alphatest", "mem": "entity_alphablend", "eye": "entity_emissive_alpha"}   # 8.26: olhos brilham
    D["textures"]["dragon"] = f"textures/entity/etheria_ref_{name}"
    D["geometry"]["dragon"] = f"geometry.etheria_ref_{base}"
    D["textures"]["dragon_mesh"] = f"textures/entity/etheria_mesh_{name}"; D["geometry"]["dragon_mesh"] = f"geometry.etheria_mesh_{base}"
    an = {k: v for k, v in D["animations"].items() if k not in OLD_DRAGON_ANIMS and not k.startswith("r_") and not k.startswith("c_")}
    for k in ANIM_KEYS + NEW_KEYS: an[f"r_{k}"] = f"animation.etheria_ref_{base}.{k}"
    an["c_loco"] = f"controller.animation.etheria_ref.loco_{'s' if kind == 'serpent' else 'w'}"
    an["c_lift"] = "controller.animation.etheria_ref.lift"; an["c_act"] = "controller.animation.etheria_ref.act"
    D["animations"] = an
    DR = "query.property('etheria:form') == 'dragon'"
    keep = [x for x in D["scripts"]["animate"] if isinstance(x, dict) and list(x)[0] in an and not list(x)[0].startswith(("r_", "c_"))]
    D["scripts"]["animate"] = [{"c_loco": DR}, {"c_lift": DR}, {"c_act": DR}] + keep
    D["render_controllers"] = [{"controller.render.etheria_ref_dragon": f"!({DR}) || {P_CUBE}"}, {"controller.render.etheria_mesh_dragon": f"{DR} && !{P_CUBE}"}]
    open(p, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")

def wire_bp(name):
    p = os.path.join(BP, "entities", f"{name}.json"); E = json.load(open(p)); e = E["minecraft:entity"]
    pr = e["description"].setdefault("properties", {})
    pr.setdefault("etheria:fly", {"type": "int", "range": [0, 4], "default": 0, "client_sync": True})
    pr["etheria:dact"] = {"type": "int", "range": [0, 15], "default": 0, "client_sync": True}
    pr["etheria:bank"] = {"type": "int", "range": [-2, 2], "default": 0, "client_sync": True}
    pr["etheria:dcube"] = {"type": "bool", "default": False, "client_sync": True}
    pr["etheria:dpose"] = {"type": "int", "range": [0, 3], "default": 0, "client_sync": True}
    fams = [e["components"].get("minecraft:type_family")] + [g.get("minecraft:type_family") for g in e.get("component_groups", {}).values()]
    for f in fams:
        if f and "etheria_flyer" not in f["family"]: f["family"].append("etheria_flyer")
    open(p, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")

# ==================================================================== variantes e forma de dragão do JOGADOR (8.25.3)
# Os dragões antigos (geos etheria_pdrg_* de tools/player_dragon.py / dragon_forms.py / tame_dragons.py / region_bosses.py) foram
# substituídos pelos remodelados. Identificadores de entidade/itens NÃO mudam (mundos salvos continuam): só modelo/textura/animação.
# variante: (base, paleta, paleta do dourado, gama, escala no cliente, ponto do dorso [y_px, z_px] p/ o assento, caixa de colisão)
#   escala = escala antiga * sqrt(comprimento*altura antigos / novos) -> mesmo tamanho aparente do dragão que substitui
#   assento = dorso medido no voo planado (tools/dragon_render.py) * escala / 16
VARIANTS = {
    "dragon_carmim":     ("veldanava", "CRIMSON", "FIRE_GOLD", 1.7, 1.55, (91, 20), (6.0, 6.0)),
    "void_dragon":       ("veldanava", "VOID_DRAGON", "VOID_DRAGON", 1.25, 1.55, (91, 20), (6.0, 6.0)),
    "dragon_gelo":       ("velzard", "ICE", "ICE", 1.0, 1.37, (87, 24), (6.0, 5.0)),   # 8.25.4: dorso do modelo novo no planeio
    "dragon_tempestade": ("velgrynd", "STORM", "STORM_GOLD", 1.0, 1.43, (97, 24), (6.0, 5.0)),
}
KIND = {"veldora": "western", "veldanava": "western", "velgrynd": "serpent", "velzard": "serpent"}
LINS = ["veldora", "velzard", "velgrynd", "veldanava"]
# jogador: fator sobre a escala antiga (0.85 Dragão Verdadeiro / 0.55 Forma Dracônica) para manter o tamanho dos geos antigos
P_K = {"veldora": 0.873, "velzard": 1.18, "velgrynd": 1.236, "veldanava": 1.217}

def _palettes():
    import region_bosses as rb, tame_dragons as td
    return {"CRIMSON": rb.CRIMSON, "VOID_DRAGON": rb.VOID_DRAGON, "ICE": td.ICE, "STORM": td.STORM, "STORM_GOLD": td.STORM_GOLD, "FIRE_GOLD": td.FIRE_GOLD}

def recolor_palette(src, stops, gold, gamma):
    """recolore SÓ a paleta (PNG de 256 cores da base): mesmo tamanho de arquivo, mesma UV; mapa de gradiente pela luminância"""
    import colorsys
    from region_bosses import ramp, is_gold
    im = Image.open(src)
    if im.mode != "P": im = im.convert("RGBA").quantize(256, method=Image.FASTOCTREE, dither=Image.Dither.NONE)
    mode = im.palette.mode; n = len(mode); pal = im.getpalette(mode); hist = im.histogram()
    ents = [(i, pal[i * n:i * n + n]) for i in range(len(pal) // n)]
    ls = sorted((0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 for i, c in ents for _ in range(min(hist[i] if i < len(hist) else 0, 4000)) if n < 4 or c[3])
    lo, hi = (ls[int(len(ls) * 0.05)], ls[int(len(ls) * 0.97)]) if ls else (0.0, 1.0)
    if hi - lo < 0.05: lo, hi = 0.0, 1.0
    out = []
    for i, c in ents:
        r, g, b = c[:3]; h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        lum = max(0.0, min(1.0, ((0.299 * r + 0.587 * g + 0.114 * b) / 255 - lo) / (hi - lo))) ** gamma
        rgb = ramp(gold, lum) if is_gold(h, s, v) else ramp(stops, lum)
        out += list(rgb) + list(c[3:])
    im.putpalette(out, mode)
    return im

def wire_variant(vid):
    base, pal, gold, gamma, scale, (by, bz), box = VARIANTS[vid]
    P = _palettes()
    src = os.path.join(RP, "textures", "entity", f"etheria_ref_{base}.png")
    recolor_palette(src, P[pal], P[gold], gamma).save(os.path.join(RP, "textures", "entity", f"etheria_ref_{vid}.png"), optimize=True)
    msh = os.path.join(RP, "textures", "entity", f"etheria_mesh_{base}.png")
    if os.path.exists(msh): recolor_palette(msh, P[pal], P[gold], gamma).save(os.path.join(RP, "textures", "entity", f"etheria_mesh_{vid}.png"), optimize=True)
    p = os.path.join(RP, "entity", f"{vid}.entity.json"); E = json.load(open(p)); D = E["minecraft:client_entity"]["description"]
    wire_rp(vid, KIND[base], base=base)
    E = json.load(open(p)); D = E["minecraft:client_entity"]["description"]
    D["textures"]["dragon"] = f"textures/entity/etheria_ref_{vid}"
    D["scripts"]["scale"] = str(scale)
    open(p, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")
    wire_bp(vid)
    p = os.path.join(BP, "entities", f"{vid}.json"); E = json.load(open(p)); e = E["minecraft:entity"]
    e["components"]["minecraft:collision_box"] = {"width": box[0], "height": box[1]}
    seat = [0, round(by * scale / 16, 1), round(-bz * scale / 16, 1)]
    for g in [e["components"]] + list(e.get("component_groups", {}).values()):
        for s in (g.get("minecraft:rideable") or {}).get("seats", []): s["position"] = seat
    open(p, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")
    return seat

EMERGE = {"animation.etheria_ref.emerge": {"animation_length": 1.6, "bones": {"rb_root": {
    "scale": {"0.0": [0.15, 0.15, 0.15], "0.5": [1.12, 1.12, 1.12], "0.75": [0.96, 0.96, 0.96], "1.0": [1, 1, 1]},
    "rotation": {"0.0": [0, -270, 0], "0.6": [0, 0, 0]}}}}}
OLD_PLAYER_SCALE = "(query.property('etheria:lform') == 'true' ? 0.85 : (query.property('etheria:lform') == 'draconic' ? 0.55 : 0.9375))"

# 8.28.2: o jogador transformado NÃO usa mais controladores (p_<lin>_loco/lift/act). Causa do "dragão sem animação" no jogo:
#  (1) os controladores eram ligados por comparação de TEXTO (etheria:lin == 'veldora' && etheria:lform == ...) no scripts.animate,
#      ao contrário de tudo que comprovadamente anima no jogador (cauda/asas por tensura:tail/etheria:tier, Fera por etheria:bform/bsp:
#      propriedade NUMÉRICA);
#  (2) os estados "dead" (query.is_alive falso) não tinham saída: feitos para mobs, que não renascem. O jogador morre e renasce com o
#      MESMO ator no cliente, então depois de uma morte (ou do instante sem vida ao entrar no mundo) loco/act ficavam presos em "dead"
#      para sempre: loco sem nenhuma animação (dragão parado) e act segurando o último quadro da morte.
# Agora: mesmo molde da Fera — animações DIRETAS no scripts.animate, cada uma com peso por propriedade NUMÉRICA etheria:pdrg
# (0 humano · 1..4 linhagem transformada, escrita por systems/raceparts.js junto de etheria:lin/lform) + etheria:fly/dpose/dact e só
# query.is_on_ground / query.modified_move_speed / query.is_alive. Andar/correr com peso contínuo pela velocidade (sem trocar de golpe).
PDRG = "etheria:pdrg"
PDRG_IX = {lin: i + 1 for i, lin in enumerate(LINS)}          # o MESMO mapa de systems/raceparts.js (PDRG_IX)
MV = "query.modified_move_speed"
def ramp(a, b): return f"math.clamp(({MV} - {a}) / {round(b - a, 3)}, 0, 1)"
WALK_IN, RUN_IN = (0.04, 0.10), (0.24, 0.34)                  # andar entra 0.04..0.10, correr 0.24..0.34 (o controlador dos mobs: 0.08 / 0.3)

def player_entries(lin):
    """[(curto, id completo, condição/peso)] das animações do dragão do jogador nesta linhagem"""
    G = f"query.property('{PDRG}') == {PDRG_IX[lin]}"
    serp = KIND[lin] == "serpent"
    FLYING = f"(!query.is_on_ground && {P_FLY} > 0)"; GR = f"!{FLYING}"           # GR: no chão ou pulando/caindo sem voo
    LIVE = "query.is_alive"
    RESTING = f"({P_POSE} == 1 && {MV} < 0.04)"
    idle_w = f"(1 - {ramp(*WALK_IN)})" if serp else f"(1 - {ramp(*RUN_IN)})"   # serpente: o rastejar substitui o parado
    out = []
    def add(k, cond): out.append((f"pd_{lin}_{k}", f"animation.etheria_ref_{lin}.{k}", cond))
    add("idle", f"({G} && {LIVE} && {GR} && {P_POSE} != 2 && !{RESTING}) * {idle_w}")
    add("walk", f"({G} && {LIVE} && {GR} && {P_POSE} != 2) * {ramp(*WALK_IN)} * (1 - {ramp(*RUN_IN)})")
    add("run", f"({G} && {LIVE} && {GR} && {P_POSE} != 2) * {ramp(*RUN_IN)}")
    add("rest", f"{G} && {LIVE} && {GR} && {RESTING}")
    add("defend", f"{G} && {LIVE} && {GR} && {P_POSE} == 2")
    for a, n in AIR.items(): add(f"fly_{a}", f"{G} && {LIVE} && !query.is_on_ground && {P_FLY} == {n} && {P_POSE} != 3")
    add("fly_fast", f"{G} && {LIVE} && {FLYING} && {P_POSE} == 3")
    add("lift", f"{G} && {LIVE} && !query.is_on_ground")                         # decolagem/pulo: toca uma vez ao sair do chão
    add("land", f"{G} && {LIVE} && query.is_on_ground")                          # pouso: toca uma vez ao tocar o chão
    for n, an in DACT:
        if an in ("lift", "land"): continue                                     # dact 6/7 reaproveitam as mesmas animações (abaixo)
        add(an, f"{G} && {LIVE} && {P_ACT} == {n}")
    out.append((f"pd_{lin}_act_lift", f"animation.etheria_ref_{lin}.lift", f"{G} && {LIVE} && {P_ACT} == 6"))
    out.append((f"pd_{lin}_act_land", f"animation.etheria_ref_{lin}.land", f"{G} && {LIVE} && {P_ACT} == 7"))
    add("death", f"{G} && !{LIVE}")
    return out

def wire_player():
    p = os.path.join(RP, "entity", "player.entity.json"); E = json.load(open(p)); D = E["minecraft:client_entity"]["description"]
    LF = "(query.property('etheria:lform') == 'true' || query.property('etheria:lform') == 'draconic')"
    for k in [k for k in D["geometry"] if k.startswith("drg_")]: del D["geometry"][k]
    for k in [k for k in D["textures"] if k.startswith("drg_")]: del D["textures"][k]
    for lin in LINS:
        D["geometry"][f"drg_{lin}"] = f"geometry.etheria_ref_{lin}"; D["textures"][f"drg_{lin}"] = f"textures/entity/etheria_ref_{lin}"
        D["geometry"][f"drg_{lin}_m"] = f"geometry.etheria_mesh_{lin}"; D["textures"][f"drg_{lin}_m"] = f"textures/entity/etheria_mesh_{lin}"
    D["materials"]["ref_mem"] = "entity_alphablend"; D["materials"]["ref_eye"] = "entity_emissive_alpha"
    keep_drg = {"drg_hide_humanoid"}
    an = {k: v for k, v in D["animations"].items() if not (k.startswith("drg_") and k not in keep_drg) and not k.startswith(("pd_", "pdc_"))}
    anim = [x for x in D["scripts"]["animate"] if not (isinstance(x, dict) and list(x)[0] not in an) and not (isinstance(x, str) and x not in an)]
    for lin in LINS:
        for short, full, cond in player_entries(lin):
            an[short] = full; anim.append({short: cond})
    D["animations"] = an; D["scripts"]["animate"] = anim
    # 8.29: malha 3D ou cubos (etheria:dcube), cada um no seu controlador (se um falhar, o outro continua de pé)
    rcs = [x for x in D["render_controllers"] if not (isinstance(x, dict) and list(x)[0].startswith("controller.render.etheria_player_dragon_"))]
    ix = next((i for i, x in enumerate(D["render_controllers"]) if isinstance(x, dict) and list(x)[0].startswith("controller.render.etheria_player_dragon_")), len(rcs)); new_rc = []
    for lin in LINS:
        cond = f"query.property('etheria:lin') == '{lin}' && {LF} && !variable.is_first_person && !variable.map_face_icon && !query.is_spectator"
        new_rc += [{f"controller.render.etheria_player_dragon_{lin}": f"{cond} && {P_CUBE}"}, {f"controller.render.etheria_player_dragon_{lin}_mesh": f"{cond} && !{P_CUBE}"}]
    D["render_controllers"] = rcs[:ix] + new_rc + rcs[ix:]
    K = " : ".join(f"(query.property('etheria:lin') == '{l}' ? {P_K[l]}" for l in LINS) + " : 1" + ")" * len(LINS)
    new = f"({LF} ? (query.property('etheria:lform') == 'true' ? 0.85 : 0.55) * {K} : 0.9375)"
    D["scripts"]["scale"] = D["scripts"]["scale"].replace(OLD_PLAYER_SCALE, new)
    open(p, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")
    rc = {}
    for lin in LINS:
        rc[f"controller.render.etheria_player_dragon_{lin}"] = {"geometry": f"Geometry.drg_{lin}", "materials": [{"*": "Material.default"}, {"mem_*": "Material.ref_mem"}, {"rb_eye*": "Material.ref_eye"}],
                                                               "textures": [f"Texture.drg_{lin}"]}
        rc[f"controller.render.etheria_player_dragon_{lin}_mesh"] = {"geometry": f"Geometry.drg_{lin}_m", "materials": [{"*": "Material.default"}, {"rb_eye*": "Material.ref_eye"}], "textures": [f"Texture.drg_{lin}_m"]}
    open(os.path.join(RP, "render_controllers", "etheria_player_dragon.render_controllers.json"), "w").write(json.dumps({"format_version": "1.8.0", "render_controllers": rc}, indent=1) + "\n")
    # BP: ação/inclinação/forma numéricas no jogador
    p = os.path.join(BP, "entities", "player.json"); E = json.load(open(p)); pr = E["minecraft:entity"]["description"].setdefault("properties", {})
    want = {"etheria:dact": {"type": "int", "range": [0, 15], "default": 0, "client_sync": True},
            "etheria:bank": {"type": "int", "range": [-2, 2], "default": 0, "client_sync": True},
            "etheria:dpose": {"type": "int", "range": [0, 3], "default": 0, "client_sync": True},
            "etheria:dcube": {"type": "bool", "default": False, "client_sync": True},
            PDRG: {"type": "int", "range": [0, len(LINS)], "default": 0, "client_sync": True}}
    if any(pr.get(k) != v for k, v in want.items()):
        pr.update(want); open(p, "w").write(json.dumps(E, indent=1, ensure_ascii=False) + "\n")

def build(name, tex=True):
    g, info = DRAGONS[name]()
    info["bones"] = set(g.order)
    A = (anims_western if info["kind"] == "western" else anims_serpent)(name, info)
    if "extra_bones" in info:
        import dragon_serpents as DS; DS.anims_extra(A, info)
    import dragon_states as DSt
    NEWA = DSt.build_states(name, info, A)          # 8.26: estados que faltavam + expressão/dedos/velocidade nas existentes
    if info.get("biped"): cape_scales(A); cape_scales(NEWA)
    pngp = os.path.join(RP, "textures", "entity", f"etheria_ref_{name}.png")
    DSK.orient(g, info["kind"]); DSK.cull_hidden(g); DSK.share_plates(g)      # 8.28: escamas orientadas, faces escondidas fora, placas com 1 retângulo
    pack(g, TEX, TEX, 2.0)
    if tex:
        # paleta de 256 cores (com alfa): ~250-350 KB em vez de ~2 MB, sem perda visível nas escamas
        pal = dict(PALS[name]); pal.update(DSK.SKIN_PAL.get(name, {}))
        shd = info.get("shader", Shader)(pal, load_swatches(name)); shd.ao = DSK.AOField(g)
        paint(g, TEX, TEX, shd).quantize(256, method=Image.FASTOCTREE, dither=Image.Dither.NONE).save(pngp, optimize=True)
    geo = g.to_json(TEX, TEX, visible=(84, 60, 6))
    open(os.path.join(RP, "models", "entity", f"etheria_ref_{name}.geo.json"), "w").write(json.dumps(geo, separators=(",", ":")) + "\n")
    anim = {"format_version": "1.8.0", "animations": {f"animation.etheria_ref_{name}.{k}": A[k] for k in ANIM_KEYS}}
    open(os.path.join(RP, "animations", f"etheria_ref_{name}.animation.json"), "w").write(json.dumps(anim, separators=(",", ":")) + "\n")
    anim = {"format_version": "1.8.0", "animations": {f"animation.etheria_ref_{name}.{k}": NEWA[k] for k in NEW_KEYS}}
    open(os.path.join(RP, "animations", f"etheria_ref_{name}_st.animation.json"), "w").write(json.dumps(anim, separators=(",", ":")) + "\n")
    A.update(NEWA); info["_geo"] = g
    return g, info, geo, A

def write_mesh(n):
    """8.29: modelo principal em malha 3D (tools/dmesh). Precisa de gcc (oclusão/render); sem ele ficam os arquivos já gerados do repositório"""
    import shutil, subprocess
    if not shutil.which("gcc"): print(f"{n}: sem gcc - malha mantida como está"); return
    r_ = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "dmesh", "build.py"), n], capture_output=True, text=True); print((r_.stdout or "").strip() or (r_.stderr or "")[-600:])

def main():
    args = sys.argv[1:]
    only = args[args.index("--only") + 1] if "--only" in args else None
    tex = "--no-tex" not in args
    fxres = {}
    for n in DRAGONS:
        if only and n != only or "--wire-only" in args: continue
        g, info, geo, A = build(n, tex)
        wire_rp(n, info["kind"]); wire_bp(n); fxres[n] = (info, A, geo)
        print(f"{n}: {len(g.cubes)} cubos, {len(g.order)} ossos")
        if tex: write_mesh(n)
    if len(fxres) == len(DRAGONS):          # 8.26: efeitos ancorados às animações (partícula + âncoras/escala/duração para os scripts)
        import dragon_fx; dragon_fx.write(fxres)
    # 8.25.3: variantes (chefe do Vazio + domáveis) e a forma de dragão do jogador usam os modelos novos
    for v in VARIANTS:
        if os.path.exists(os.path.join(RP, "textures", "entity", f"etheria_ref_{VARIANTS[v][0]}.png")):
            print(f"{v}: base {VARIANTS[v][0]}, assento {wire_variant(v)}")
    wire_player()
    CT = controllers()                      # 8.28.2: só os dos mobs (o jogador usa animações diretas, wire_player)
    open(os.path.join(RP, "animations", "etheria_ref_common.animation.json"), "w").write(json.dumps({"format_version": "1.8.0", "animations": EMERGE}, indent=1) + "\n")
    open(os.path.join(RP, "animation_controllers", "etheria_ref_dragons.animation_controllers.json"), "w").write(json.dumps(CT, indent=1) + "\n")
    open(os.path.join(RP, "render_controllers", "etheria_ref_dragon.render_controllers.json"), "w").write(json.dumps(RENDER, indent=1) + "\n")

if __name__ == "__main__":
    main()
