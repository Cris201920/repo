"""python3 view.py <dragão> [saída] : monta a malha e grava uma folha de conferência (vários ângulos + rosto)"""
import importlib, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
from PIL import Image
import dragons_ref as R
from render import Rig, load_anims, pose_of
import build as BD
OUT = os.environ.get("DR_OUT", "/tmp/claude-0/s/959584226195/scratchpad/dr9")
CTX = {"property": {"etheria:fly": 0, "etheria:bank": 0, "etheria:dact": 0, "etheria:dpose": 0}, "modified_move_speed": 0.0, "is_on_ground": 1, "is_sneaking": 0, "is_alive": 1}
def head_view(rig, pose, yaw, pitch, size, rad, off=0.4):
    W = rig.matrices(pose); h = np.array(rig.bones["rb_head"]["pivot"], float); e = np.array(rig.bones["rb_eye_l"]["pivot"], float); e[0] = 0
    c = (W["rb_head"] @ np.array([*(h + (e - h) * (1 + off)), 1]))[:3]; return rig.render(pose, yaw, pitch, size, center=rig.view(yaw, pitch) @ c, scale=size / (2 * rad))
if __name__ == "__main__":
    n = sys.argv[1]; t = time.time(); M, geo, tex, A = BD.make(n); rig = Rig(geo, tex); js = json.dumps(geo, separators=(",", ":"))
    json.dump(geo, open(f"{OUT}/{n}.geo.json", "w"), separators=(",", ":")); tex.save(f"{OUT}/{n}.png"); json.dump(A, open(f"{OUT}/{n}.anim.json", "w"))
    p = pose_of([(A["idle"], 1.0, 1)], CTX); f = pose_of([(A["fly_hover"], 0.3, 1)], dict(CTX, is_on_ground=0))
    S = Image.new("RGB", (2240, 1680)); g = 560; views = [(p, 40, 14), (p, 90, 8), (p, 0, 8), (p, 215, 22), (f, 40, 12), (f, 10, 30)]
    S.paste(rig.render(p, 40, 12, 1120), (0, 0))
    for i, (q, a, b) in enumerate(views[1:]): S.paste(rig.render(q, a, b, g), ((1120 + (i % 2) * g, (i // 2) * g) if i < 4 else (1120, 1120)))
    rad = float(sys.argv[2]) if len(sys.argv) > 2 else 34
    for i, (a, b) in enumerate(((40, 10), (88, 4))): S.paste(head_view(rig, p, a, b, g, rad), (i * g, 1120))
    S.paste(head_view(rig, p, 0, 12, g, rad), (1680, 1120)); S.save(f"{OUT}/{n}_sheet.png"); print(n, "quads", M.nquads(), "json KB", len(js) // 1024, "s", round(time.time() - t, 1))
