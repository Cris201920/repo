"""Prévias dos dragões remodelados (tools/dragons_ref.py) no renderizador do simulador (tools/dragon_render.py).
Uso: python3 tools/dragon_previews.py SAIDA [nome ...] [--refs DIR_DAS_IMAGENS_DE_REFERENCIA] [--fast]
Gera em SAIDA: <n>_angulos.png (4 ângulos + referência), <n>_idle/voo/ataque .gif e .mp4 (ffmpeg)."""
import json, os, sys, math
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dragon_render import Rig, pose_of, to_mp4

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
REFS = {"veldora": ["55887fb1-image.jpg", "a34a53be-image.jpg"], "velgrynd": ["1a0e31c9-image.jpg", "ff06dede-image.jpg"],
        "velzard": ["11c36f0b-image.jpg", "61d24075-image.jpg"], "veldanava": ["c955ffc8-image.png"]}
CROP = {"a34a53be": (0.1, 0.33, 0.85, 0.62), "ff06dede": (0.1, 0.3, 0.8, 0.62), "61d24075": (0.37, 0.46, 0.7, 0.58), "1a0e31c9": (0, 0.2, 1, 0.8)}   # recorte do modelo nas capturas

def load(n):
    geo = json.load(open(os.path.join(RP, "models", "entity", f"etheria_ref_{n}.geo.json")))
    tex = Image.open(os.path.join(RP, "textures", "entity", f"etheria_ref_{n}.png"))
    A = json.load(open(os.path.join(RP, "animations", f"etheria_ref_{n}.animation.json")))["animations"]
    return Rig(geo, tex), {k.split(".")[-1]: v for k, v in A.items()}

def ctx(fly=0, bank=0, mv=0.0, ground=1):
    return {"property": {"etheria:fly": fly, "etheria:bank": bank, "etheria:dact": 0}, "modified_move_speed": mv, "is_on_ground": ground, "is_alive": 1}

def frame_box(R, A, poses):
    lo = np.full(3, 1e9); hi = np.full(3, -1e9)
    for p in poses:
        a, b = R.bounds(p); lo = np.minimum(lo, a); hi = np.maximum(hi, b)
    return lo, hi

from PIL import ImageFont
try: FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 13)
except Exception: FONT = None
def label(im, txt):
    d = ImageDraw.Draw(im); d.rectangle((0, 0, im.width, 22), fill=(20, 22, 28)); d.text((8, 4), txt, fill=(235, 235, 235), font=FONT); return im

def gif(R, A, seq, out, yaw, pitch, size, fps=12, title=""):
    """seq: lista de (lista de (anim, t, peso), ctx)"""
    poses = [pose_of([(A[a], t, w) for a, t, w in anims], c) for anims, c in seq]
    # câmera fixa: centro/escala a partir das poses (vista girada)
    cy, sy_ = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); cp, sp = math.cos(math.radians(-pitch)), math.sin(math.radians(-pitch))
    V = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cy, 0, sy_], [0, 1, 0], [-sy_, 0, cy]])
    pts = np.concatenate([np.concatenate([f[0] for f in R.world_faces(p)]) for p in poses[::max(1, len(poses) // 6)]]) @ V.T
    lo, hi = pts.min(0), pts.max(0); center = (lo + hi) / 2; scale = 0.86 * size / max(hi[0] - lo[0], hi[1] - lo[1])
    frames = [label(R.render(p, yaw, pitch, size, center=center, scale=scale), title) for p in poses]
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=int(1000 / fps), loop=0)
    to_mp4(out, out[:-4] + ".mp4")

HEADREF = {"velgrynd": ("1a0e31c9-image.jpg", (0.15, 0.2, 0.8, 0.45)), "velzard": ("11c36f0b-image.jpg", (0.3, 0.0, 0.62, 0.55))}
def head_zoom(R, pose, n, outdir, refs, size=420, rad=46):
    """<n>_cabeca.png: recorte da cabeça na arte | cabeça do modelo em 3 ângulos (3/4, perfil, frente)"""
    if "rb_head" not in R.bones: return
    W = R.matrices(pose); M = W["rb_head"]; c = M[:3, :3] @ np.array(R.bones["rb_head"]["pivot"], float) + M[:3, 3] + np.array([0, 6, -22])
    ims = []
    ref = HEADREF.get(n)
    if ref and REFDIR_ and os.path.exists(os.path.join(REFDIR_, ref[0])):
        im = Image.open(os.path.join(REFDIR_, ref[0])).convert("RGB"); w_, h_ = im.size; a_, b_, c_, d_ = ref[1]
        im = im.crop((int(a_ * w_), int(b_ * h_), int(c_ * w_), int(d_ * h_))); im.thumbnail((size, size))
        bg = Image.new("RGB", (size, size), (46, 50, 58)); bg.paste(im, ((size - im.width) // 2, (size - im.height) // 2)); ims.append(label(bg, "referência"))
    for yaw, pitch, t in ((35, 10, "3/4"), (95, 4, "perfil"), (0, 6, "frente")):
        cy, sy_ = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); cp, sp = math.cos(math.radians(-pitch)), math.sin(math.radians(-pitch))
        V = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cy, 0, sy_], [0, 1, 0], [-sy_, 0, cy]])
        ims.append(label(R.render(pose, yaw, pitch, size, center=V @ c, scale=size / (2 * rad)), f"{n}: cabeça ({t})"))
    sheet = Image.new("RGB", (size * len(ims), size), (30, 32, 38))
    for i, im in enumerate(ims): sheet.paste(im, (i * size, 0))
    sheet.save(os.path.join(outdir, f"{n}_cabeca.png"))

REFDIR_ = None
def run(n, outdir, refdir, fast):
    R, A = load(n)
    size = 360 if fast else 520
    idle = [(("idle", 0.6, 1),)]
    # 3 ângulos + referência
    p0 = pose_of([(A["idle"], 0.6, 1)], ctx())
    views = [R.render(p0, y, p, size) for y, p in ((35, 14), (95, 6), (0, 8), (205, 22))]
    refs = []
    for r in REFS.get(n, []):
        f = os.path.join(refdir, r) if refdir else None
        if f and os.path.exists(f):
            im = Image.open(f).convert("RGB"); k = r.split("-")[0]
            if k in CROP: w_, h_ = im.size; a_, b_, c_, d_ = CROP[k]; im = im.crop((int(a_ * w_), int(b_ * h_), int(c_ * w_), int(d_ * h_)))
            im.thumbnail((size, size)); bg = Image.new("RGB", (size, size), (46, 50, 58)); bg.paste(im, ((size - im.width) // 2, (size - im.height) // 2)); refs.append(bg)
    sheet = Image.new("RGB", (size * (len(views) + len(refs)), size + 24), (30, 32, 38))
    for i, v in enumerate(refs + views): sheet.paste(v, (i * size, 24))
    d = ImageDraw.Draw(sheet); d.text((8, 5), f"{n}: referência(s) | modelo remodelado (simulador, 4 ângulos, idle)", fill=(235, 235, 235), font=FONT)
    sheet.save(os.path.join(outdir, f"{n}_angulos.png"))
    head_zoom(R, p0, n, outdir, refs)
    if ANGLES_ONLY: return
    fps = 12; st = 1 / fps
    # idle (2,5 s) + andar
    seq = [([("idle", i * st, 1)], ctx()) for i in range(30)]
    if A.get("walk"): seq += [([("walk", i * st, 1)] + ([("idle", i * st, 1)] if "fly_hover" in A and not n.startswith("velg") and not n.startswith("velz") else []), ctx(mv=0.3)) for i in range(24)]
    gif(R, A, seq, os.path.join(outdir, f"{n}_idle.gif"), 40, 12, size, fps, f"{n}: idle e andar/rastejar")
    # voo: pairar -> subir -> planar (curva) -> mergulho
    seq = []
    for k, (a, fl, bk, nfr) in enumerate((("fly_hover", 1, 0, 20), ("fly_rise", 2, 0, 14), ("fly_glide", 3, 2, 16), ("fly_glide", 3, -2, 12), ("fly_dive", 4, 0, 12))):
        seq += [([(a, i * st, 1)], ctx(fly=fl, bank=bk, ground=0)) for i in range(nfr)]
    gif(R, A, seq, os.path.join(outdir, f"{n}_voo.gif"), 50, 14, size, fps, f"{n}: voo (pairar, subir, planar com inclinação, mergulho)")
    # ataques: mordida, garra, cauda, sopro, rugido, dano, morte (somados ao idle)
    seq = []
    for a, L in (("bite", 0.7), ("claw", 0.7), ("tail", 1.0), ("breath", 1.6), ("roar", 1.4), ("hurt", 0.4), ("death", 2.4)):
        nf = int(L * fps) + 1
        seq += [([("idle", i * st, 1), (a, i * st, 1)], ctx()) for i in range(nf)]
    gif(R, A, seq, os.path.join(outdir, f"{n}_ataque.gif"), 35, 10, size, fps, f"{n}: mordida, garra, cauda, sopro, rugido, dano, morte")

ANGLES_ONLY = "--angles" in sys.argv
if __name__ == "__main__":
    a = sys.argv[1:]; out = a[0]; os.makedirs(out, exist_ok=True)
    refdir = a[a.index("--refs") + 1] if "--refs" in a else None
    names = [x for x in a[1:] if not x.startswith("--") and x != refdir] or list(REFS)
    REFDIR_ = refdir
    for n in names: run(n, out, refdir, "--fast" in a); print("ok", n)
