"""8.28.2 - Prévia do JOGADOR transformado em dragão usando o player.entity.json REAL: avalia os pesos das animações pd_<lin>_* do
scripts.animate (tools/molang_eval.py) numa linha do tempo de estados do jogador (parado, andar, correr, pulo, decolagem, pairar, subir,
planar em curva, mergulho, pouso, mordida/garra/rugido por etheria:dact, descanso/defesa por etheria:dpose) e renderiza no
renderizador do simulador (tools/dragon_render.py). Modelo de tempo: cada animação reinicia quando o peso sai de 0 (como as
animações diretas do scripts.animate) e as de uma vez (sem loop) deixam de valer ao terminar.
Uso: python3 tools/dragon_player_preview.py SAIDA [linhagem ...] [--size 360]   -> SAIDA/jogador_<lin>.mp4 (+ .gif)"""
import json, os, sys, math
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dragon_render import Rig, pose_of, to_mp4
from molang_eval import compile_molang, num

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
LINS = ["veldora", "velzard", "velgrynd", "veldanava"]
try:
    from PIL import ImageFont; FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 13)
except Exception: FONT = None

def anims_all():
    A = {}
    for f in os.listdir(os.path.join(RP, "animations")):
        if f.startswith("etheria_ref_"): A.update(json.load(open(os.path.join(RP, "animations", f)))["animations"])
    return A

# linha do tempo: (segundos, rótulo, estado)
def timeline():
    T = []
    def add(sec, lab, **s): T.append((sec, lab, s))
    add(2.0, "parado (respiração/cabeça/cauda)")
    add(1.6, "andar", speed=0.16)
    add(1.4, "correr", speed=0.6)
    add(0.8, "pulo/queda", ground=0)
    add(0.5, "pouso", )
    add(1.6, "decolagem + pairar (bater asas)", ground=0, fly=1)
    add(1.0, "subir", ground=0, fly=2)
    add(1.0, "planar curva à direita", ground=0, fly=3, bank=2)
    add(1.0, "planar curva à esquerda", ground=0, fly=3, bank=-2)
    add(1.0, "voo rápido", ground=0, fly=3, dpose=3)
    add(0.8, "mergulho", ground=0, fly=4)
    add(1.0, "pouso", )
    add(0.8, "mordida (dact 1)", dact=1)
    add(0.8, "garra (dact 2)", dact=2)
    add(1.5, "rugido (dact 4)", dact=4)
    add(1.0, "cauda (dact 3)", dact=3)
    add(1.6, "descanso (dpose 1, agachado)", dpose=1)
    add(1.0, "defesa (dpose 2)", dpose=2)
    return T

def run(lin, out, size, fps=12):
    E = json.load(open(os.path.join(RP, "entity", "player.entity.json")))["minecraft:client_entity"]["description"]
    MAP = E["animations"]; A = anims_all()
    conds = [(list(x)[0], compile_molang(list(x.values())[0])) for x in E["scripts"]["animate"] if isinstance(x, dict) and list(x)[0].startswith("pd_")]
    geo = json.load(open(os.path.join(RP, "models", "entity", f"etheria_ref_{lin}.geo.json")))
    tex = Image.open(os.path.join(RP, "textures", "entity", f"etheria_ref_{lin}.png"))
    R = Rig(geo, tex)
    ix = LINS.index(lin) + 1
    times = {}; frames_p = []; labels = []
    dt = 1.0 / fps
    for sec, lab, s in timeline():
        for i in range(int(round(sec * fps))):
            ctx = {"property": {"etheria:pdrg": ix, "etheria:fly": s.get("fly", 0), "etheria:dpose": s.get("dpose", 0), "etheria:dact": s.get("dact", 0), "etheria:bank": s.get("bank", 0),
                                "etheria:lin": lin, "etheria:lform": "true"},
                   "is_on_ground": s.get("ground", 1), "modified_move_speed": s.get("speed", 0.0), "is_alive": 1, "is_sneaking": 1 if s.get("dpose") == 1 else 0}
            act = []
            for short, f in conds:
                w = num(f(dict(ctx, anim_time=0)))
                if w <= 1e-6: times.pop(short, None); continue
                t = times.get(short, -dt) + dt; times[short] = t
                a = A[MAP[short]]; L = a.get("animation_length", 0)
                if a.get("loop") is not True and a.get("loop") != "hold_on_last_frame" and L and t > L: continue   # uma vez: terminou
                act.append((a, t, w, short))
            frames_p.append(pose_of([(a, t, w) for a, t, w, _ in act], ctx))
            labels.append(f"{lin} (jogador, Dragão Verdadeiro): {lab} | " + ", ".join(sorted({x[3].split(f'pd_{lin}_')[1] for x in act})))
    yaw, pitch = 40, 12
    cy, sy_ = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); cp, sp = math.cos(math.radians(-pitch)), math.sin(math.radians(-pitch))
    V = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cy, 0, sy_], [0, 1, 0], [-sy_, 0, cy]])
    pts = np.concatenate([np.concatenate([f[0] for f in R.world_faces(p)]) for p in frames_p[::max(1, len(frames_p) // 10)]]) @ V.T
    lo, hi = pts.min(0), pts.max(0); center = (lo + hi) / 2; scale = 0.84 * size / max(hi[0] - lo[0], hi[1] - lo[1])
    W_ = int(size * 1.5)
    ims = []
    for p, lab in zip(frames_p, labels):
        im = R.render(p, yaw, pitch, size, center=center, scale=scale)
        cv = Image.new("RGB", (W_, size + 26), (30, 32, 38)); cv.paste(im, ((W_ - size) // 2, 26))
        d = ImageDraw.Draw(cv); d.text((6, 6), lab[:150], fill=(235, 235, 235), font=FONT); ims.append(cv)
    g = os.path.join(out, f"jogador_{lin}.gif")
    ims[0].save(g, save_all=True, append_images=ims[1:], duration=int(1000 / fps), loop=0)
    to_mp4(g, g[:-4] + ".mp4")
    return len(ims)

if __name__ == "__main__":
    a = sys.argv[1:]; out = a[0]; os.makedirs(out, exist_ok=True)
    size = int(a[a.index("--size") + 1]) if "--size" in a else 360
    names = [x for x in a[1:] if x in LINS] or LINS
    for n in names: print(n, run(n, out, size), "quadros")
