"""prévia de escultura das feras: python3 bview.py saida.png especie_forma ... [--face]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
import numpy as np
from render import Rig
import beasts as B
def sheet(name, face=False):
    M, geo, im = B.make(*name.split("_")); r = Rig(geo, im); s = 560
    if face:
        V_ = [(20, 4), (62, 6), (0, 2)]; ims = []
        hp = np.array(M.piv["snout"]) * M.k
        for y, p in V_: c = r.view(y, p) @ hp; ims.append(r.render({}, y, p, s, center=c, scale=s / (17 if name != "x" else 17)))
    else: ims = [r.render({}, y, p, s) for y, p in ((35, 10), (90, 4), (205, 12), (0, 4))]
    o = Image.new("RGB", (s * len(ims), s)); [o.paste(x, (i * s, 0)) for i, x in enumerate(ims)]; print(name, M.nquads(), "quads", "escala", round(M.k, 4)); return o
if __name__ == "__main__":
    a = [x for x in sys.argv[2:] if x[0] != "-"]; L = [sheet(n, "--face" in sys.argv) for n in a]; o = Image.new("RGB", (max(i.width for i in L), sum(i.height for i in L))); y = 0
    for i in L: o.paste(i, (0, y)); y += i.height
    o.save(sys.argv[1])
