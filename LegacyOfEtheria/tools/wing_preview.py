"""Renderizador SIMPLES de prévia (PIL/numpy) para conferir asas: aplica a hierarquia de ossos, as rotações de repouso e as
animações (Molang avaliado por tools/molang_eval.py) e desenha os cubos texturizados (texel a texel, pintor).
Convenção Bedrock (igual ao Blockbench): no espaço do Blockbench x_bb = -x; rotação do osso = Rz(rz)·Ry(-ry)·Rx(-rx) (destra),
rotação animada SOMADA à de repouso, filhos herdam. Vista "costas" = câmera atrás (+Z) olhando -Z; "lado" = do lado direito.
Uso como módulo: render_scene([...], view, size) — ver wing_rig.py --preview."""
import json, math, os, glob
import numpy as np
from PIL import Image, ImageDraw
from molang_eval import ev, num

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RP = os.path.join(ROOT, "LegacyOfEtheria_RP")

def rx(a):
    c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def rotm(r):
    r = [math.radians(v) for v in r]
    return rz(r[2]) @ ry(-r[1]) @ rx(-r[0])
def bb(p): return np.array([-p[0], p[1], p[2]], float)

def chan(v, ctx):
    """valor de canal (número, string Molang, lista ou keyframes {tempo: valor})"""
    if isinstance(v, dict):
        t = ctx.get("anim_time", 0.0); ks = sorted((float(k), val) for k, val in v.items())
        prev = ks[0]
        for k in ks:
            if k[0] > t: break
            prev = k
        val = prev[1]
        if isinstance(val, dict): val = val.get("post", val.get("pre"))
        return chan(val, ctx)
    if isinstance(v, list): return [num(ev(x, ctx)) if isinstance(x, str) else float(x) for x in v]
    x = num(ev(v, ctx)) if isinstance(v, str) else float(v)
    return [x, x, x]

def pose(geo, anims, ctx):
    """matriz 4x4 (espaço bb) por osso"""
    bones = {b["name"]: b for b in geo["bones"]}
    rot = {n: [0.0, 0.0, 0.0] for n in bones}; pos = {n: [0.0, 0.0, 0.0] for n in bones}; scl = {n: [1.0, 1.0, 1.0] for n in bones}
    for a in anims:
        for bn, ch in a.get("bones", {}).items():
            if bn not in bones: continue
            if "rotation" in ch: rot[bn] = [p + q for p, q in zip(rot[bn], chan(ch["rotation"], ctx))]
            if "position" in ch: pos[bn] = [p + q for p, q in zip(pos[bn], chan(ch["position"], ctx))]
            if "scale" in ch: scl[bn] = [p * q for p, q in zip(scl[bn], chan(ch["scale"], ctx))]
    M = {}
    def get(n):
        if n in M: return M[n]
        b = bones[n]; par = b.get("parent")
        PM = get(par) if par in bones else np.eye(4)
        pv = bb(b.get("pivot", [0, 0, 0])); r = [x + y for x, y in zip(b.get("rotation", [0, 0, 0]) or [0, 0, 0], rot[n])]
        T = np.eye(4); T[:3, 3] = pv + bb(pos[n]) * np.array([1, 1, 1])
        R = np.eye(4); R[:3, :3] = rotm(r) @ np.diag(scl[n])
        Ti = np.eye(4); Ti[:3, 3] = -pv
        M[n] = PM @ T @ R @ Ti
        return M[n]
    for n in bones: get(n)
    return M

def box_faces(c):
    u, v = c["uv"]; w, h, d = c["size"]
    return {"north": (u + d, v + d, w, h), "south": (u + 2 * d + w, v + d, w, h), "east": (u, v + d, d, h), "west": (u + d + w, v + d, d, h),
            "up": (u + d, v, w, d), "down": (u + d + w, v, w, d)}

def face_rects(c):
    if isinstance(c.get("uv"), list): return box_faces(c)
    out = {}
    for f, fd in c.get("uv", {}).items():
        u, v = fd["uv"]; w, h = fd.get("uv_size", [0, 0]); out[f] = (u, v, w, h)
    return out

def cube_quads(c, M, tex, view, tint=None):
    """polígonos (profundidade, pontos 2D, cor) de um cubo"""
    inf = c.get("inflate", 0) or 0
    o = np.array(c["origin"], float) - inf; s = np.array(c["size"], float) + 2 * inf
    # cantos no espaço bedrock -> bb
    x0, y0, z0 = o; x1, y1, z1 = o + s
    def P(x, y, z): return bb([x, y, z])
    corners = {  # face: (p00, p10, p01) = origem, eixo u, eixo v (no espaço bb)
        "north": (P(x1, y1, z0), P(x0, y1, z0), P(x1, y0, z0)),
        "south": (P(x0, y1, z1), P(x1, y1, z1), P(x0, y0, z1)),
        "east": (P(x1, y1, z1), P(x1, y1, z0), P(x1, y0, z1)),
        "west": (P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z0)),
        "up": (P(x0, y1, z0), P(x1, y1, z0), P(x0, y1, z1)),
        "down": (P(x0, y0, z1), P(x1, y0, z1), P(x0, y0, z0)),
    }
    Rc = np.eye(4)
    if c.get("rotation") and any(c["rotation"]):
        pv = bb(c.get("pivot", [0, 0, 0])); T = np.eye(4); T[:3, 3] = pv; R = np.eye(4); R[:3, :3] = rotm(c["rotation"]); Ti = np.eye(4); Ti[:3, 3] = -pv
        Rc = T @ R @ Ti
    MM = view @ M @ Rc
    rects = face_rects(c); out = []
    TW, TH = tex.size; px = tex.load()
    for f, (p0, pu, pv_) in corners.items():
        if f not in rects: continue
        u, v, w, h = rects[f]
        A = (MM @ np.append(p0, 1))[:3]; U = (MM @ np.append(pu, 1))[:3] - A; V = (MM @ np.append(pv_, 1))[:3] - A
        n = np.cross(U, V)
        if np.linalg.norm(n) < 1e-9: continue
        if n[2] <= 0: continue          # câmera olha -z (vista): só faces voltadas para a câmera
        shade = 0.55 + 0.45 * abs(n[2]) / np.linalg.norm(n)
        if f == "up": shade = min(1, shade + 0.1)
        nu = max(1, int(round(abs(w)))); nv = max(1, int(round(abs(h))))
        nu = min(nu, 24); nv = min(nv, 24)
        flipu = w < 0; flipv = h < 0
        for i in range(nu):
            for j in range(nv):
                a0, a1 = i / nu, (i + 1) / nu; b0, b1 = j / nv, (j + 1) / nv
                tu = u + (abs(w) * ((nu - 1 - i + 0.5) / nu if flipu else (i + 0.5) / nu)) + (w if flipu else 0)
                tv = v + (abs(h) * ((nv - 1 - j + 0.5) / nv if flipv else (j + 0.5) / nv)) + (h if flipv else 0)
                tx = int(tu) % TW; ty = int(tv) % TH
                col = px[tx, ty]
                if len(col) == 4 and col[3] < 100: continue
                if tint: col = tint
                col = tuple(int(min(255, ch * shade)) for ch in col[:3])
                q = [A + U * a0 + V * b0, A + U * a1 + V * b0, A + U * a1 + V * b1, A + U * a0 + V * b1]
                z = sum(p[2] for p in q) / 4
                out.append((z, [(p[0], -p[1]) for p in q], col))
    return out

HUMAN = [  # corpo cinza do jogador (referência)
    ("head", [0, 24, 0], [[-4, 24, -4], [8, 8, 8]]), ("body", [0, 24, 0], [[-4, 12, -2], [8, 12, 4]]),
    ("rightArm", [-5, 22, 0], [[-8, 12, -2], [4, 12, 4]]), ("leftArm", [5, 22, 0], [[4, 12, -2], [4, 12, 4]]),
    ("rightLeg", [-1.9, 12, 0], [[-3.9, 0, -2], [4, 12, 4]]), ("leftLeg", [1.9, 12, 0], [[-0.1, 0, -2], [4, 12, 4]])]
GRAY = Image.new("RGBA", (64, 64), (138, 130, 120, 255))

def view_matrix(yaw, pitch=8):
    """yaw 0 = costas (câmera atrás), 90 = lado direito, 180 = frente"""
    V = np.eye(4); V[:3, :3] = rx(math.radians(pitch)) @ ry(math.radians(-yaw)); return V

def render_scene(items, yaw=0, pitch=8, size=(320, 320), scale=None, center=(0, 16), ss=2, bg=(30, 32, 38, 255), body=True, body_pose=None):
    """items: lista de (geo, textura PIL, anims, ctx). Retorna imagem PIL."""
    V = view_matrix(yaw, pitch); polys = []
    if body:
        for n, pv, (o, s) in HUMAN:
            M = np.eye(4)
            if body_pose and n in body_pose:
                pvb = bb(pv); T = np.eye(4); T[:3, 3] = pvb; R = np.eye(4); R[:3, :3] = rotm(body_pose[n]); Ti = np.eye(4); Ti[:3, 3] = -pvb; M = T @ R @ Ti
            polys += cube_quads({"origin": o, "size": s, "uv": [0, 0]}, M, GRAY, V)
    for geo, tex, anims, ctx in items:
        Ms = pose(geo, anims, ctx)
        for b in geo["bones"]:
            for c in b.get("cubes", []): polys += cube_quads(c, Ms[b["name"]], tex, V)
    W, H = size[0] * ss, size[1] * ss
    sc = (scale or 4.0) * ss
    img = Image.new("RGBA", (W, H), bg); dr = ImageDraw.Draw(img)
    cx, cy = W / 2 - center[0] * sc, H / 2 + center[1] * sc
    polys.sort(key=lambda p: p[0])
    for z, pts, col in polys:
        dr.polygon([(cx + x * sc, cy + y * sc) for x, y in pts], fill=col + (255,))
    return img.resize(size, Image.LANCZOS) if ss > 1 else img

GEO = {}
def load_geo(gid):
    if not GEO:
        for f in glob.glob(os.path.join(RP, "models/entity/**/*.json"), recursive=True):
            try: d = json.load(open(f))
            except Exception: continue
            for g in d.get("minecraft:geometry", []): GEO[g["description"]["identifier"]] = g
    return GEO[gid]
def reload(): GEO.clear()

ANIMS = {}
def load_anim(aid):
    if not ANIMS:
        for f in glob.glob(os.path.join(RP, "animations/*.json")):
            try: d = json.load(open(f))
            except Exception: continue
            ANIMS.update(d.get("animations", {}))
    return ANIMS.get(aid, {})
