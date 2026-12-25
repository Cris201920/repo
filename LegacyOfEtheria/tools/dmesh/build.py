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

CAPE = ("idle", "run", "rest", "defend")
def cape_scales(A):
    """em pé: só a cortina; nas outras poses de corpo inteiro: só os painéis de voo"""
    for k, a in A.items():
        full = k in CAPE or k.startswith("fly") or k == "death"
        if not full: continue
        for sd in "lr":
            for q in ("h", "a", "b", "c"):
                if (k in CAPE) != (q == "c"): a["bones"].setdefault(f"mem_w{sd}_{q}", {})["scale"] = [0, 0, 0]

def pose_mats(g, anim):
    from render import Rig, pose_of
    r = Rig.__new__(Rig); r.bones = {n: dict(g.bones[n], pivot=list(g.bones[n]["pivot"])) for n in g.order}; r.order = list(g.order); from view import CTX
    return r.matrices(pose_of([(anim, 0.0, 1)], CTX))

def make(name, tex=True):
    g, info = R.DRAGONS[name](); info["bones"] = set(g.order)
    if "W2" in info: info["wingpts"] = wing_pts(g, info, info["W2"], info["dih"])
    for sd in "lr":
        if f"rb_w{sd}_hand" in g.bones:                       # painéis só da malha: punho->corpo (voo) e cortina (em pé)
            g.bone(f"mem_w{sd}_h", f"rb_w{sd}_hand", g.bones[f"rb_w{sd}_hand"]["pivot"])
            if info.get("biped"): g.bone(f"mem_w{sd}_c", f"rb_w{sd}_fore", g.bones[f"rb_w{sd}_fore"]["pivot"])
    A = (R.anims_western if info["kind"] == "western" else R.anims_serpent)(name, info)
    if "extra_bones" in info:
        import dragon_serpents as DS; DS.anims_extra(A, info)
    import dragon_states as DSt; A.update(DSt.build_states(name, info, A))
    if info.get("biped"): cape_scales(A); info["cape"] = pose_mats(g, A["idle"])
    M = importlib.import_module(name).build(g, info, R); im = M.paint(); return M, M.to_json(), im, A
