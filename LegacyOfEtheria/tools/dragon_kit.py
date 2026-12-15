"""Kit dos dragões de referência (tools/dragons_ref.py): geometria Bedrock por primitivas orientadas, atlas UV por face
e pintura procedural em 3D (cada texel sabe o ponto do modelo que cobre -> escamas contínuas entre cubos, sem esticar).

Convenções (arquivo .geo.json): +Y para cima, frente do bicho = -Z, unidades = pixels de modelo (1/16 bloco).
Rotação Bedrock [rx, ry, rz] (cubo ou osso) no referencial do arquivo = Rz(-rz)·Ry(ry)·Rx(-rx) (mão direita);
x positivo do osso = "abaixa o nariz / joga o membro para trás" (confere com os braços do zumbi em -90).
Faces usadas para pintura grande: north/south/east/west (orientação igual à do UV de caixa); up/down só em tampas.
  tubo:  Y local = comprimento, -Z local (face north) = dorso, +Z (south) = barriga, east/west = flancos
  placa: espessura 0 em Z local; faces north/south (cada uma com o seu retângulo no atlas), contorno por alfa."""
import math, json
import numpy as np
from PIL import Image

D2R = math.pi / 180

def V(*a): return np.array(a, float)
def nz(a):
    a = np.asarray(a, float); n = np.linalg.norm(a)
    return a / n if n > 1e-9 else a

def Rx(a):
    c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

def M_bed(rx, ry, rz):
    """matriz (referencial do arquivo) de uma rotação Bedrock em graus"""
    return Rz(-rz * D2R) @ Ry(ry * D2R) @ Rx(-rx * D2R)

def bed_from_M(M):
    """decompõe M = Rz(c)Ry(b)Rx(a) e devolve a rotação Bedrock (-a, b, -c) em graus"""
    s = -M[2, 0]
    b = math.asin(max(-1.0, min(1.0, s)))
    if abs(s) < 0.99999:
        a = math.atan2(M[2, 1], M[2, 2]); c = math.atan2(M[1, 0], M[0, 0])
    else:
        a = math.atan2(-M[1, 2], M[1, 1]); c = 0.0
    return (-a / D2R, b / D2R, -c / D2R)

def frame(y, z_hint):
    """base ortonormal (colunas X, Y, Z) com Y = y e Z o mais perto possível de z_hint"""
    y = nz(y); z = np.asarray(z_hint, float); z = nz(z - y * (z @ y))
    if np.linalg.norm(z) < 1e-6:
        z = nz(np.cross(y, [1, 0, 0]) if abs(y[0]) < 0.9 else np.cross(y, [0, 1, 0]))
    x = np.cross(y, z)
    return np.column_stack([x, y, z])

def tube_frame(d, dorsal):
    """Y = direção do tubo, -Z = dorso"""
    return frame(d, -np.asarray(dorsal, float))

def rot_axis(axis, ang_deg):
    a = nz(axis); t = ang_deg * D2R; c, s = math.cos(t), math.sin(t); x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])

FACE_N = {"north": (0, 0, -1), "south": (0, 0, 1), "east": (1, 0, 0), "west": (-1, 0, 0), "up": (0, 1, 0), "down": (0, -1, 0)}

def face_local(face, sx, sy, sz, a, b):
    """ponto local (centrado no cubo) do parâmetro (a, b) em [0,1] da face (a ao longo de u, b ao longo de v; v=0 em cima)"""
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    a = np.asarray(a, float); b = np.asarray(b, float); o = np.ones_like(a)
    if face == "north": return np.stack([-hx + a * sx, hy - b * sy, -hz * o], -1)
    if face == "south": return np.stack([hx - a * sx, hy - b * sy, hz * o], -1)
    if face == "east":  return np.stack([hx * o, hy - b * sy, -hz + a * sz], -1)
    if face == "west":  return np.stack([-hx * o, hy - b * sy, hz - a * sz], -1)
    if face == "up":    return np.stack([-hx + a * sx, hy * o, hz - b * sz], -1)
    if face == "down":  return np.stack([-hx + a * sx, -hy * o, hz - b * sz], -1)
    raise ValueError(face)

def face_dims(face, sx, sy, sz):
    if face in ("north", "south"): return sx, sy
    if face in ("east", "west"): return sz, sy
    return sx, sz

class Cube:
    __slots__ = ("bone", "c", "M", "size", "faces", "zone", "uv")
    def __init__(self, bone, c, M, size, faces, zone):
        self.bone = bone; self.c = np.asarray(c, float); self.M = np.asarray(M, float); self.size = tuple(float(s) for s in size)
        self.faces = faces; self.zone = zone; self.uv = {}

class Geo:
    def __init__(self, ident):
        self.ident = ident; self.bones = {}; self.order = []; self.cubes = []
    # ---------------------------------------------------------------- ossos
    def bone(self, name, parent, pivot):
        assert name not in self.bones, name
        self.bones[name] = {"name": name, "parent": parent, "pivot": [float(x) for x in pivot]}
        self.order.append(name); return name
    # ---------------------------------------------------------------- primitivas
    def box(self, bone, c, M, size, zone, faces=None):
        sx, sy, sz = size
        if faces is None:
            faces = [f for f in FACE_N if min(face_dims(f, sx, sy, sz)) > 1e-6]
        cb = Cube(bone, c, M, size, faces, zone); self.cubes.append(cb); return cb

    def tube(self, bone, A, B, rw, rh, zone, dorsal=(0, 1, 0), octa=True, ext=0.0, roll=0.0, faces=None):
        """segmento A->B; seção elíptica rw (lado) x rh (dorso-barriga).
        octa: False/1 = uma caixa 2rw x 2rh; True/2 = 2 caixas a 0°/45°; 3 = 3 caixas a 0°/30°/60° (quase cilindro).
        Com n > 1 cada caixa é inscrita na elipse (o contorno visto de qualquer lado fica a ~4-8% do círculo)."""
        A = np.asarray(A, float); B = np.asarray(B, float); d = nz(B - A); L = float(np.linalg.norm(B - A)) + 2 * ext
        M = tube_frame(d, dorsal)
        if roll: M = rot_axis(M[:, 1], roll) @ M
        c = (A + B) / 2
        z = dict(zone); z.setdefault("kind", "tube")
        z.update(A=A - d * ext, d=d, dors=-M[:, 2], side=M[:, 0], L=L, R=(rw + rh) / 2)
        n = 1 if not octa else (2 if octa is True else int(octa))
        if min(rw, rh) <= 0.9: n = 1
        if n == 1: return [self.box(bone, c, M, (2 * rw, L, 2 * rh), z, faces)]
        if n in (6, 8):
            # 8.25.4: prisma CONVEXO exato (hexágono com 3 caixas a 0/60/120, octógono com 4 caixas a 0/45/90/135).
            # Cada caixa é a 'faixa' entre dois lados opostos do polígono (largura = 2 x apótema, espessura = lado), então a união
            # é o polígono regular sem as pontas de estrela das caixas quadradas giradas (sem sulcos/caneluras ao longo do tubo).
            m = 3 if n == 6 else 4; step = 180.0 / m; half = math.pi / n
            rho = lambda t: 1.0 / math.sqrt((math.cos(t) / rw) ** 2 + (math.sin(t) / rh) ** 2)
            out = []
            for j in range(m):
                ang = j * step + (90.0 if n == 6 else 0.0)     # hexágono: lado chato no dorso e na barriga
                th = math.radians(ang); Rr = rho(th) * 1.02
                Mj = rot_axis(M[:, 1], ang) @ M if ang else M
                a_, b_ = Rr * math.cos(half), Rr * math.sin(half)
                # só as 2 faces estreitas de cada caixa ficam à vista (os lados do polígono); as largas são internas -> fora do atlas
                fj = [f for f in ("east", "west", "up", "down") if faces is None or f in faces]
                out.append(self.box(bone, c, Mj, (2 * a_, L - 0.05 * j, 2 * b_), z, fj))   # tampas escalonadas: sem z-fighting
            return out
        k = {2: 0.84, 3: 0.8}.get(n, 0.8)
        rho = lambda t: 1.0 / math.sqrt((math.cos(t) / rw) ** 2 + (math.sin(t) / rh) ** 2)
        out = []
        for j in range(n):
            th = math.radians(j * 90.0 / n)
            Mj = rot_axis(M[:, 1], j * 90.0 / n) @ M if j else M
            a, b = rho(th) * k, rho(th + math.pi / 2) * k
            out.append(self.box(bone, c, Mj, (2 * a, L - 0.01 * j, 2 * b), z, faces if j == 0 else [f for f in FACE_N if f in ("north", "south", "east", "west")] + ([] if faces else ["up", "down"])))
        return out

    def plate(self, bone, pts, zone, normal_hint=None):
        """placa plana (espessura 0) que contém o polígono 3D pts; contorno por alfa (zone['poly'] em coords locais)"""
        P = np.asarray(pts, float); c0 = P.mean(0)
        U, S, Vt = np.linalg.svd(P - c0)
        ex, ey, n = Vt[0], Vt[1], np.cross(Vt[0], Vt[1])
        if normal_hint is not None and n @ np.asarray(normal_hint, float) < 0: ey = -ey; n = -n
        M = np.column_stack([ex, ey, n])
        loc = (P - c0) @ M
        lo, hi = loc[:, :2].min(0), loc[:, :2].max(0)
        cl = (lo + hi) / 2; c = c0 + M[:, 0] * cl[0] + M[:, 1] * cl[1]
        size = (hi[0] - lo[0] + 0.01, hi[1] - lo[1] + 0.01, 0.0)
        z = dict(zone); z.setdefault("kind", "plate")
        z["poly"] = loc[:, :2] - cl; z["pc"] = c; z["pM"] = M
        if "root3" in z:
            r2 = ((np.asarray(z["root3"], float) - c) @ M)[:2]; z["root2"] = r2
            z["veins"] = [math.atan2(*(((np.asarray(q, float) - c) @ M)[:2] - r2)[::-1]) for q in z.get("vein3", [])]
        return self.box(bone, c, M, size, z, ["north", "south"])

    def blade(self, bone, base, tip, width, zone, up=(0, 1, 0), shape="leaf", n=14, curve=0.0):
        """pena/espinho/barbatana plana: de base a tip, largura máxima 'width' no plano que contém 'up'"""
        base = np.asarray(base, float); tip = np.asarray(tip, float); d = tip - base; L = np.linalg.norm(d); d = d / L
        w = nz(np.asarray(up, float) - d * (np.asarray(up, float) @ d))
        if np.linalg.norm(w) < 1e-6: w = nz(np.cross(d, [1, 0, 0]))
        pts_l, pts_r = [], []
        for i in range(n + 1):
            t = i / n
            if shape == "leaf": hw = width / 2 * (math.sin(math.pi * min(1, t * 1.15)) ** 0.8 if t < 0.87 else 0) * (1 - t) ** 0.2
            elif shape == "spike": hw = width / 2 * (1 - t) ** 1.1
            elif shape == "fin": hw = width / 2 * math.sin(math.pi * t) ** 0.6 * (1.15 - t)
            elif shape == "feather": hw = width / 2 * (math.sin(math.pi * min(1, t * 1.05)) ** 0.5) * (1 - 0.35 * t)
            else: hw = width / 2
            off = curve * math.sin(math.pi * t) * L
            p = base + d * (t * L) + w * off
            pts_l.append(p + w * hw); pts_r.append(p - w * hw)
        pts = pts_l + pts_r[::-1]
        z = dict(zone); z["axis"] = (base, tip)
        return self.plate(bone, pts, z)

    # ---------------------------------------------------------------- saída
    def to_json(self, tw, th, visible=(16, 12, 6)):
        bones = []
        by = {n: [] for n in self.order}
        for cb in self.cubes: by[cb.bone].append(cb)
        for n in self.order:
            b = self.bones[n]; jb = {"name": n}
            if b["parent"]: jb["parent"] = b["parent"]
            jb["pivot"] = [r4(x) for x in b["pivot"]]
            cubes = []
            for cb in by[n]:
                sx, sy, sz = cb.size
                o = cb.c - np.array([sx, sy, sz]) / 2
                jc = {"origin": [r4(x) for x in o], "size": [r4(sx), r4(sy), r4(sz)]}
                rot = bed_from_M(cb.M)
                if any(abs(r) > 1e-4 for r in rot):
                    jc["pivot"] = [r4(x) for x in cb.c]; jc["rotation"] = [r3(x) for x in rot]
                jc["uv"] = {f: {"uv": [r3(cb.uv[f][0]), r3(cb.uv[f][1])], "uv_size": [r3(cb.uv[f][2]), r3(cb.uv[f][3])]} for f in cb.faces if f in cb.uv}
                cubes.append(jc)
            if cubes: jb["cubes"] = cubes
            bones.append(jb)
        return {"format_version": "1.12.0", "minecraft:geometry": [{"description": {
            "identifier": self.ident, "texture_width": tw, "texture_height": th,
            "visible_bounds_width": visible[0], "visible_bounds_height": visible[1], "visible_bounds_offset": [0, visible[2], 0]},
            "bones": bones}]}

def r3(x): return round(float(x), 3)
def r4(x): return round(float(x), 4)

# ==================================================================== atlas
def pack(geo, W, H, base_dens=2.0, gutter=1):
    """atribui retângulos por face (densidade = texels/unidade * zone['dens']); procura a maior densidade que cabe"""
    items = []
    for cb in geo.cubes:
        dm = cb.zone.get("dens", 1.0)
        for f in cb.faces:
            if f == "south" and cb.zone.get("share"): continue      # 8.28: placa usa o retângulo da 'north' espelhado
            ul, vl = face_dims(f, *cb.size)
            items.append((cb, f, ul, vl, dm))
    def attempt(dens):
        rects = []
        for cb, f, ul, vl, dm in items:
            du = max(1, int(math.ceil(ul * dens * dm - 0.15))); dv = max(1, int(math.ceil(vl * dens * dm - 0.15)))
            rects.append((du, dv))
        order = sorted(range(len(items)), key=lambda i: -(rects[i][1] + 2 * gutter))
        x = y = 0; rowh = 0; pos = [None] * len(items)
        for i in order:
            w, h = rects[i][0] + 2 * gutter, rects[i][1] + 2 * gutter
            if w > W: return None
            if x + w > W: x = 0; y += rowh; rowh = 0
            if y + h > H: return None
            pos[i] = (x, y); x += w; rowh = max(rowh, h)
        return rects, pos
    lo, hi = 0.05, base_dens * 4; best = None
    for _ in range(26):
        mid = (lo + hi) / 2; r = attempt(mid)
        if r: best = (mid, r); lo = mid
        else: hi = mid
    dens, (rects, pos) = best
    for i, (cb, f, ul, vl, dm) in enumerate(items):
        (du, dv), (x, y) = rects[i], pos[i]
        cb.uv[f] = (x + gutter, y + gutter, du, dv)
        if f == "north" and cb.zone.get("share"): cb.uv["south"] = (x + gutter + du, y + gutter, -du, dv)
    return dens

def paint(geo, W, H, shader, gutter=1):
    img = np.zeros((H, W, 4), np.float32)
    for cb in geo.cubes:
        for f in cb.faces:
            if f == "south" and cb.zone.get("share"): continue
            x, y, du, dv = cb.uv[f]
            x0, y0 = int(x) - gutter, int(y) - gutter
            nx_, ny_ = du + 2 * gutter, dv + 2 * gutter
            ii = (np.arange(nx_) - gutter + 0.5) / du; jj = (np.arange(ny_) - gutter + 0.5) / dv
            a, b = np.meshgrid(np.clip(ii, 0, 1), np.clip(jj, 0, 1))
            loc = face_local(f, *cb.size, a, b)
            P = cb.c + loc @ cb.M.T
            Nrm = cb.M @ np.array(FACE_N[f], float)
            col = shader(cb.zone, P.reshape(-1, 3), Nrm, loc.reshape(-1, 3), f, cb).reshape(ny_, nx_, 4)
            img[y0:y0 + ny_, x0:x0 + nx_] = col
    out = Image.fromarray(np.clip(img * 255 + 0.5, 0, 255).astype(np.uint8), "RGBA")
    return out

# ==================================================================== ruído / padrões (vetorizados)
def hash2(i, j, seed=0):
    h = (np.asarray(i, np.int64) * 374761393 + np.asarray(j, np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0

def vnoise(x, y, seed=0):
    xi, yi = np.floor(x), np.floor(y); xf, yf = x - xi, y - yi
    u, v = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf)
    a = hash2(xi, yi, seed); b = hash2(xi + 1, yi, seed); c = hash2(xi, yi + 1, seed); d = hash2(xi + 1, yi + 1, seed)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v

def fbm(x, y, seed=0, oct=3):
    s, amp, tot = 0.0, 1.0, 0.0
    for k in range(oct):
        s = s + vnoise(x * (2 ** k), y * (2 ** k), seed + k * 17) * amp; tot += amp; amp *= 0.5
    return s / tot

def rhombs(u, w, su, sw):
    """escamas em losango: devolve (borda 0..1 [1 = no sulco], gradiente dentro da escama 0..1, id)"""
    p = u / su + w / sw; q = u / su - w / sw
    pi_, qi = np.floor(p), np.floor(q); pf, qf = p - pi_, q - qi
    edge = 1 - np.minimum(np.minimum(pf, 1 - pf), np.minimum(qf, 1 - qf)) * 2     # 1 no sulco, 0 no centro
    grad = (pf + qf) / 2                                                           # cresce para trás (sobreposição)
    return edge, grad, hash2(pi_, qi, 7)

def voronoi(x, y, seed=0):
    """distância à borda de células (F2-F1) e id da célula"""
    xi, yi = np.floor(x), np.floor(y)
    best1 = np.full(x.shape, 9.0); best2 = np.full(x.shape, 9.0); cid = np.zeros(x.shape)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = xi + dx, yi + dy
            px = cx + hash2(cx, cy, seed) * 0.8 + 0.1; py = cy + hash2(cx, cy, seed + 3) * 0.8 + 0.1
            d = np.hypot(x - px, y - py)
            m = d < best1
            best2 = np.where(m, best1, np.minimum(best2, d)); cid = np.where(m, hash2(cx, cy, seed + 9), cid); best1 = np.where(m, d, best1)
    return best2 - best1, cid

def mix(a, b, t):
    t = np.asarray(t, float)[..., None] if np.ndim(t) else t
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def poly_inside_dist(pts2, poly):
    """(dentro?, distância à borda) de pontos 2D a um polígono"""
    x, y = pts2[:, 0], pts2[:, 1]
    inside = np.zeros(len(x), bool); dmin = np.full(len(x), 1e9)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]
        c = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / ((y2 - y1) if y2 != y1 else 1e-9) + x1)
        inside ^= c
        ex, ey = x2 - x1, y2 - y1; L2 = ex * ex + ey * ey or 1e-9
        t = np.clip(((x - x1) * ex + (y - y1) * ey) / L2, 0, 1)
        dmin = np.minimum(dmin, np.hypot(x - (x1 + t * ex), y - (y1 + t * ey)))
    return inside, dmin

def tube_coords(z, P):
    """(s ao longo do tubo, ângulo a partir do dorso em rad [-pi, pi], raio local)"""
    r = P - z["A"]; t = r @ z["d"]; rr = r - np.outer(t, z["d"])
    ang = np.arctan2(rr @ z["side"], rr @ z["dors"])
    return z.get("s0", 0.0) + t, ang, np.linalg.norm(rr, axis=1)
