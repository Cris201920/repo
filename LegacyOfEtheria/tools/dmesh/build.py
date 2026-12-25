"""Monta os dragões em malha (tools/dmesh) a partir do MESMO esqueleto dos dragões de cubos (tools/dragons_ref.py)."""
import importlib, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
import dragons_ref as R

def wing_pts(g, info, W2, dih):
    out = {}
    for sd, sg in (("l", 1), ("r", -1)):
        S = np.array(g.bones[f"rb_w{sd}_hum"]["pivot"], float); a = np.radians(dih); ex = np.array([sg * np.cos(a), np.sin(a), 0]); ez = np.array([0, 0, 1.0]); P = lambda q: S + ex * q[0] + ez * q[1]
        out[sd] = {"S": S, "E": P(W2["E"]), "W": P(W2["W"]), "tips": [P(t) for t in W2["tips"]], "X": P(W2["X"]), "B": P(W2["B"])}
    return out

def pose_mats(g, anim):
    from render import Rig, pose_of
    r = Rig.__new__(Rig); r.bones = {n: dict(g.bones[n], pivot=list(g.bones[n]["pivot"])) for n in g.order}; r.order = list(g.order); from view import CTX
    return r.matrices(pose_of([(anim, 0.0, 1)], CTX))

def make(name, tex=True):
    g, info = R.DRAGONS[name](); info["bones"] = set(g.order)
    if "W2" in info: info["wingpts"] = wing_pts(g, info, info["W2"], info["dih"])
    A = (R.anims_western if info["kind"] == "western" else R.anims_serpent)(name, info)
    if "extra_bones" in info:
        import dragon_serpents as DS; DS.anims_extra(A, info)
    import dragon_states as DSt; A.update(DSt.build_states(name, info, A))
    if info.get("biped"): R.cape_scales(A); info["cape"] = pose_mats(g, A["idle"])
    M = importlib.import_module(name).build(g, info, R); im = M.paint(); return M, M.to_json(), im, A

def palette(im, n_eye=24):
    """PNG indexado de 256 cores: paleta própria para os olhos (alfa = brilho) e o resto opaco; ~1/4 do tamanho, sem perda visível"""
    from PIL import Image
    A = np.asarray(im.convert("RGBA")); eye = (A[..., 3] > 8) & (A[..., 3] < 250); void = A[..., 3] <= 8; rgb = A[..., :3].copy(); q = lambda px, n: Image.fromarray(px.reshape(1, -1, 3), "RGB").quantize(n, method=Image.MEDIANCUT, kmeans=2, dither=Image.Dither.NONE)
    out = np.zeros(A.shape[:2], np.uint8); pal, al = [], []; body = ~eye & ~void
    for m, n, a in ((body, 255 - n_eye, 255), (eye, n_eye, 153)):
        if not m.any(): continue
        k = q(rgb[m], n); p = k.getpalette()[:n * 3]; p = p + [0] * (n * 3 - len(p)); out[m] = np.asarray(k).reshape(-1) + len(al); pal += p; al += [a] * n
    out[void] = len(al); pal += [0, 0, 0]; al += [0]; P = Image.fromarray(out, "P"); P.putpalette(pal); P.info["transparency"] = bytes(al); return P

def write(name):
    M, geo, im, A = make(name); RP = R.RP; g = os.path.join(RP, "models", "entity", f"etheria_mesh_{name}.geo.json"); t = os.path.join(RP, "textures", "entity", f"etheria_mesh_{name}.png")
    open(g, "w").write(json.dumps(geo, separators=(",", ":")) + "\n"); P = palette(im); P.save(t, optimize=True, transparency=P.info["transparency"])
    print(f"{name}: malha {M.nquads()} quads, geo {os.path.getsize(g) // 1024} KB, textura {os.path.getsize(t) // 1024} KB")

if __name__ == "__main__":
    import warnings; warnings.filterwarnings("ignore")
    for n in sys.argv[1:] or list(R.DRAGONS): write(n)
