"""Prévia dos dragões (malha poly_mesh e/ou cubos) com a luz das entidades do jogo. Não é usado pelo build: só para conferir.
Compila raster.c na primeira vez (gcc). R = Rig(geo_json, imagem); img = R.render(pose, yaw, pitch, size)."""
import ctypes, json, math, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(HERE))
from dragon_kit import M_bed, face_local, FACE_N
from dragon_render import box_uv_faces, load_anims, pose_of, to_mp4

_lib = None
def lib():
    global _lib
    if _lib is None:
        so = os.path.join(tempfile.gettempdir(), "etheria_raster_%d.so" % int(os.path.getmtime(os.path.join(HERE, "raster.c"))))
        if not os.path.exists(so):
            subprocess.check_call(["gcc", "-O3", "-march=native", "-ffast-math", "-shared", "-fPIC", "-o", so + ".tmp%d" % os.getpid(), os.path.join(HERE, "raster.c"), "-lm"])
            os.replace(so + ".tmp%d" % os.getpid(), so)
        _lib = ctypes.CDLL(so)
    return _lib
def fp(a): return a.ctypes.data_as(ctypes.c_void_p)

L0 = np.array([0.2, 1.0, -0.7]); L0 /= np.linalg.norm(L0); L1 = np.array([-0.2, 1.0, 0.7]); L1 /= np.linalg.norm(L1)
LIGHT = np.array([*L0, *L1, 0.42, 0.6], np.float32)

class Rig:
    def __init__(self, geo, tex):
        g = geo["minecraft:geometry"][0] if "minecraft:geometry" in geo else geo
        self.tw = g["description"]["texture_width"]; self.th = g["description"]["texture_height"]
        self.tex = np.ascontiguousarray(np.asarray(tex.convert("RGBA"), np.float32) / 255.0); TH, TW = self.tex.shape[:2]
        self.bones = {b["name"]: b for b in g["bones"]}; self.order = [b["name"] for b in g["bones"]]
        P, N, U, B, Mo = [], [], [], [], []
        def quad(p, n, uv, bi, md):
            for tri in ((0, 1, 2), (0, 2, 3)):
                if np.linalg.norm(np.cross(p[tri[1]] - p[tri[0]], p[tri[2]] - p[tri[0]])) < 1e-9: continue
                P.append(p[list(tri)]); N.append(n[list(tri)]); U.append(uv[list(tri)]); B.append(bi); Mo.append(md)
        self.nquads = 0
        for bi, b in enumerate(g["bones"]):
            md = 3 if "beast" in g["description"]["identifier"] else 1 if b["name"].startswith("mem_") and "mesh" not in g["description"]["identifier"] else 2 if b["name"].startswith("rb_eye") else 0
            for c in b.get("cubes", []):
                o = np.array(c["origin"], float); s = np.array(c["size"], float); ctr = o + s / 2
                R = M_bed(*c.get("rotation", [0, 0, 0])); pv = np.array(c.get("pivot", ctr), float)
                for f, fu in (c["uv"] if isinstance(c["uv"], dict) else box_uv_faces(c)).items():
                    ab = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], float)
                    loc = (face_local(f, *s, ab[:, 0], ab[:, 1]) + ctr - pv) @ R.T + pv
                    u0, v0 = fu["uv"]; du, dv = fu["uv_size"]
                    uv = np.column_stack([u0 + ab[:, 0] * du, v0 + ab[:, 1] * dv]) * [TW / self.tw, TH / self.th]
                    quad(loc, np.tile(R @ np.array(FACE_N[f], float), (4, 1)), uv, bi, md); self.nquads += 1
            pm = b.get("poly_mesh")
            if pm:
                pp = np.array(pm["positions"], float); nn = np.array(pm["normals"], float); uu = np.array(pm["uvs"], float).copy()
                uu[:, 1] = 1 - uu[:, 1] if pm.get("normalized_uvs") else self.th - uu[:, 1]      # V do poly_mesh cresce para cima
                uu = uu * ([TW, TH] if pm.get("normalized_uvs") else [TW / self.tw, TH / self.th])
                q = np.array(pm["polys"], int); self.nquads += len(q)
                for f in q: quad(pp[f[:, 0]], nn[f[:, 1]], uu[f[:, 2]], bi, md)
        self.P = np.array(P); self.N = np.array(N); self.U = np.array(U, np.float32); self.B = np.array(B); self.Mo = np.array(Mo, np.uint8)
    def matrices(self, pose):
        W = {}
        for n in self.order:
            b = self.bones[n]; pv = np.array(b.get("pivot", [0, 0, 0]), float)
            rot = np.array(b.get("rotation", [0, 0, 0]), float); pos = np.zeros(3); sc = np.ones(3)
            if n in pose:
                rot = rot + pose[n][0]; pos = pos + pose[n][1]
                if len(pose[n]) > 2: sc = np.asarray(pose[n][2], float)
            R = M_bed(*rot) @ np.diag(sc); L = np.eye(4); L[:3, :3] = R; L[:3, 3] = pv + pos - R @ pv
            par = b.get("parent"); W[n] = W[par] @ L if par in W else L
        return W
    def world(self, pose):
        W = self.matrices(pose); Ms = np.array([W[n] for n in self.order])[self.B]
        P = np.einsum("tij,tkj->tki", Ms[:, :3, :3], self.P) + Ms[:, None, :3, 3]
        return P, np.einsum("tij,tkj->tki", Ms[:, :3, :3], self.N)
    def bounds(self, pose=None):
        P, _ = self.world(pose or {}); P = P.reshape(-1, 3); return P.min(0), P.max(0)
    @staticmethod
    def view(yaw, pitch):
        a, b = math.radians(yaw), math.radians(-pitch); cy, sy = math.cos(a), math.sin(a); cp, sp = math.cos(b), math.sin(b)
        return np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    def render(self, pose, yaw=35, pitch=20, size=480, center=None, scale=None, bg=(46, 50, 58), ss=2, only=None):
        w, h = (size, size) if np.isscalar(size) else size
        W, H = w * ss, h * ss; Vw = self.view(yaw, pitch); P, N = self.world(pose); Q = P @ Vw.T
        if center is None or scale is None:
            q = Q.reshape(-1, 3); lo, hi = q.min(0), q.max(0)
            if center is None: center = (lo + hi) / 2
            if scale is None: scale = 0.93 * min(W / (hi[0] - lo[0]), H / (hi[1] - lo[1])) / ss
        sc = scale * ss; v = np.zeros((len(P), 3, 8), np.float32)
        v[..., 0] = (Q[..., 0] - center[0]) * sc + W / 2; v[..., 1] = H / 2 - (Q[..., 1] - center[1]) * sc; v[..., 2] = -Q[..., 2]
        v[..., 3:5] = self.U; nv = N @ Vw.T
        # material sem descarte de verso: ilumina com a normal virada para a câmera
        fl = np.where(nv.mean(1)[:, 2] > 0, -1.0, 1.0)[:, None, None] if False else 1.0
        v[..., 5:8] = N * fl
        mo = self.Mo; od = np.argsort(v[..., 2].mean(1), kind="stable"); v = np.ascontiguousarray(v[od]); mo = np.ascontiguousarray(mo[od])
        col = np.zeros((H, W, 3), np.float32); g = np.linspace(1.25, 0.75, H, dtype=np.float32)[:, None, None]; col[:] = np.array(bg, np.float32) / 255 * g
        zb = np.full((H, W), -1e9, np.float32); TH, TW = self.tex.shape[:2]
        for ph in (0, 1): lib().raster(len(v), fp(v), fp(mo), W, H, fp(col), fp(zb), TW, TH, fp(self.tex), fp(LIGHT), ph)
        im = Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8), "RGB")
        return im.resize((w, h), Image.LANCZOS) if ss > 1 else im

def ao(tris, pts, nrm, maxd=14.0, nr=48, bias=0.25):
    """oclusão ambiente por vértice (0 livre .. 1 fechado)"""
    i = np.arange(nr) + 0.5; ph = np.arccos(1 - 2 * i / nr); th = math.pi * (1 + 5 ** 0.5) * i
    R = np.ascontiguousarray(np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1), np.float32)
    T = np.ascontiguousarray(tris.reshape(-1, 9), np.float32); P = np.ascontiguousarray(pts, np.float32); N = np.ascontiguousarray(nrm, np.float32); out = np.zeros(len(P), np.float32)
    lib().aobake(len(T), fp(T), len(P), fp(P), fp(N), nr, fp(R), ctypes.c_float(maxd), ctypes.c_float(bias), fp(out))
    return out
