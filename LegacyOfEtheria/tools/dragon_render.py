"""Renderizador 3D de conferência (prévias): geo Bedrock (UV por face ou de caixa) + textura + animações Molang.
Mesmas convenções de tools/dragon_kit.py (rotação Bedrock = Rz(-rz)·Ry(ry)·Rx(-rx) no referencial do arquivo).
Ossos cujo nome começa com 'mem_' são desenhados translúcidos (como o material entity_alphablend do RP).
O jogo desenha o modelo espelhado em X em relação ao arquivo; como os dragões são simétricos, a prévia é equivalente.
Uso como módulo: R = Rig(geo_json, png); img = R.render(pose, yaw, pitch, size)."""
import math, json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dragon_kit import M_bed, face_local, FACE_N
from molang_eval import compile_molang, num

def box_uv_faces(c):
    """converte UV de caixa em UV por face (mesmo layout do Java/Bedrock)"""
    u, v = c["uv"]; sx, sy, sz = c["size"]
    return {"east": {"uv": [u, v + sz], "uv_size": [sz, sy]}, "north": {"uv": [u + sz, v + sz], "uv_size": [sx, sy]},
            "west": {"uv": [u + sz + sx, v + sz], "uv_size": [sz, sy]}, "south": {"uv": [u + 2 * sz + sx, v + sz], "uv_size": [sx, sy]},
            "up": {"uv": [u + sz, v], "uv_size": [sx, sz]}, "down": {"uv": [u + sz + sx, v], "uv_size": [sx, sz]}}

class Rig:
    def __init__(self, geo, tex):
        g = geo["minecraft:geometry"][0] if "minecraft:geometry" in geo else geo
        self.tw = g["description"]["texture_width"]; self.th = g["description"]["texture_height"]
        self.tex = np.asarray(tex.convert("RGBA"), np.float32) / 255.0
        self.sx = self.tex.shape[1] / self.tw; self.sy = self.tex.shape[0] / self.th
        self.bones = {}; self.order = []
        for b in g["bones"]:
            self.bones[b["name"]] = b; self.order.append(b["name"])
        self.faces = []   # (bone, corners_local(4x3 já com rotação do cubo), uvs(4x2), normal_local, blend)
        for b in g["bones"]:
            blend = b["name"].startswith("mem_")
            for c in b.get("cubes", []):
                o = np.array(c["origin"], float); s = np.array(c["size"], float); ctr = o + s / 2
                R = M_bed(*c.get("rotation", [0, 0, 0])); pv = np.array(c.get("pivot", ctr), float)
                uvs = c["uv"] if isinstance(c["uv"], dict) else box_uv_faces(c)
                for f, fu in uvs.items():
                    ab = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float)
                    loc = face_local(f, *s, ab[:, 0], ab[:, 1]) + ctr
                    loc = (loc - pv) @ R.T + pv
                    u0, v0 = fu["uv"]; du, dv = fu["uv_size"]
                    uv = np.column_stack([u0 + ab[:, 0] * du, v0 + ab[:, 1] * dv]) * [self.sx, self.sy]
                    self.faces.append((b["name"], loc, uv, R @ np.array(FACE_N[f], float), blend))

    def matrices(self, pose):
        W = {}
        for n in self.order:
            b = self.bones[n]; pv = np.array(b.get("pivot", [0, 0, 0]), float)
            rot = np.array(b.get("rotation", [0, 0, 0]), float); pos = np.zeros(3); sc = np.ones(3)
            if n in pose:
                r, p = pose[n][:2]; rot = rot + r; pos = pos + p
                if len(pose[n]) > 2: sc = np.asarray(pose[n][2], float)
            R = M_bed(*rot) @ np.diag(sc)
            L = np.eye(4); L[:3, :3] = R; L[:3, 3] = pv + pos - R @ pv
            par = b.get("parent")
            W[n] = W[par] @ L if par in W else L
        return W

    def world_faces(self, pose):
        W = self.matrices(pose); out = []
        for bn, loc, uv, nl, blend in self.faces:
            M = W[bn]; P = loc @ M[:3, :3].T + M[:3, 3]; out.append((P, uv, M[:3, :3] @ nl, blend))
        return out

    def bounds(self, pose=None):
        P = np.concatenate([f[0] for f in self.world_faces(pose or {})]); return P.min(0), P.max(0)

    def render(self, pose, yaw=35, pitch=20, size=480, center=None, scale=None, bg=(46, 50, 58), ss=2, light=True):
        S = size * ss
        cy, sy_ = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); cp, sp = math.cos(math.radians(-pitch)), math.sin(math.radians(-pitch))
        # câmera: gira o modelo (yaw em Y, pitch em X); olha de -Z (frente do bicho) por padrão
        Ry_ = np.array([[cy, 0, sy_], [0, 1, 0], [-sy_, 0, cy]]); Rx_ = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
        V = Rx_ @ Ry_
        faces = self.world_faces(pose)
        if center is None or scale is None:
            P = np.concatenate([f[0] for f in faces]) @ V.T
            lo, hi = P.min(0), P.max(0); center = (lo + hi) / 2 if center is None else center
            scale = 0.9 * S / max(hi[0] - lo[0], hi[1] - lo[1]) if scale is None else scale
        else:
            scale = scale * ss
        col = np.zeros((S, S, 3), np.float32); col[:] = np.array(bg, np.float32) / 255
        zb = np.full((S, S), -1e9, np.float32)
        Ld = np.array([0.35, 0.85, -0.4]); Ld /= np.linalg.norm(Ld); Ld2 = np.array([-0.5, 0.3, 0.6]); Ld2 /= np.linalg.norm(Ld2)
        blended = []
        tex = self.tex; TH, TW = tex.shape[:2]
        for P, uv, n, blend in faces:
            Q = P @ V.T; nv = V @ n
            if nv[2] > 1e-6 and not blend: continue          # olhando de -Z: face virada para +Z não aparece
            xs = (Q[:, 0] - center[0]) * scale + S / 2; ys = S / 2 - (Q[:, 1] - center[1]) * scale; zs = -Q[:, 2]
            br = 1.0
            if light:
                nn = n / (np.linalg.norm(n) + 1e-9)
                br = 0.5 + 0.42 * max(0, nn @ Ld) + 0.18 * max(0, nn @ Ld2) + 0.08 * nn[1]
            for tri in ((0, 1, 2), (0, 2, 3)):
                if blend: blended.append((zs[list(tri)].mean(), xs[list(tri)], ys[list(tri)], zs[list(tri)], uv[list(tri)], br))
                else: self._tri(col, zb, xs[list(tri)], ys[list(tri)], zs[list(tri)], uv[list(tri)], br, tex, TW, TH, False)
        blended.sort(key=lambda t: t[0])
        for _, x, y, z, u, br in blended: self._tri(col, zb, x, y, z, u, br, tex, TW, TH, True)
        im = Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8), "RGB")
        return im.resize((size, size), Image.LANCZOS) if ss > 1 else im

    @staticmethod
    def _tri(col, zb, x, y, z, uv, br, tex, TW, TH, blend):
        S = col.shape[0]
        x0, x1 = int(max(0, math.floor(x.min()))), int(min(S - 1, math.ceil(x.max())))
        y0, y1 = int(max(0, math.floor(y.min()))), int(min(S - 1, math.ceil(y.max())))
        if x0 > x1 or y0 > y1: return
        den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(den) < 1e-9: return
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        w0 = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / den
        w1 = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / den
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not m.any(): return
        zz = w0 * z[0] + w1 * z[1] + w2 * z[2]
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        m &= zz > sub
        if not m.any(): return
        u = w0 * uv[0, 0] + w1 * uv[1, 0] + w2 * uv[2, 0]; v = w0 * uv[0, 1] + w1 * uv[1, 1] + w2 * uv[2, 1]
        ui = np.clip(np.floor(u).astype(int), 0, TW - 1); vi = np.clip(np.floor(v).astype(int), 0, TH - 1)
        t = tex[vi, ui]
        a = t[..., 3]
        csub = col[y0:y1 + 1, x0:x1 + 1]
        if blend:
            m &= a > 0.02
            al = a[m][:, None]
            csub[m] = csub[m] * (1 - al) + t[..., :3][m] * br * al
        else:
            m &= a >= 0.5
            csub[m] = t[..., :3][m] * br; sub[m] = zz[m]

# ---------------------------------------------------------------- animações
def load_anims(path):
    return json.load(open(path))["animations"]

def eval_channel(val, ctx):
    if isinstance(val, (int, float)): return np.array([val] * 3, float)
    if isinstance(val, str): x = num(compile_molang(val)(ctx)); return np.array([x] * 3, float)
    return np.array([num(compile_molang(v)(ctx)) if isinstance(v, str) else float(v) for v in val], float)

def pose_of(anims, ctx_base, t_global=0.0):
    """anims: lista de (anim_json, anim_time, peso). Soma rotação/posição por osso; escala multiplica (1 + peso*(s-1))."""
    pose = {}
    for a, t, w in anims:
        if w <= 0: continue
        L = a.get("animation_length")
        tt = t
        if L and not a.get("loop"): tt = min(t, L)
        ctx = dict(ctx_base); ctx["anim_time"] = tt
        for bn, ch in a.get("bones", {}).items():
            r = eval_channel(ch["rotation"], ctx) * w if "rotation" in ch else np.zeros(3)
            p = eval_channel(ch["position"], ctx) * w if "position" in ch else np.zeros(3)
            s_ = 1 + (eval_channel(ch["scale"], ctx) - 1) * w if "scale" in ch else np.ones(3)
            if bn in pose: pose[bn] = (pose[bn][0] + r, pose[bn][1] + p, pose[bn][2] * s_)
            else: pose[bn] = (r, p, s_)
    return pose

def to_mp4(gif, mp4):
    os.system(f'ffmpeg -loglevel error -y -i "{gif}" -movflags faststart -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" "{mp4}"')
