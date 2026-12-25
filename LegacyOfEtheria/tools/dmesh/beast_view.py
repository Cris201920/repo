"""prévia (simulador, não é o jogo) das feras em malha com as animações de verdade.
  beast_view.py tira <saida.png> <especie_forma> walk|gallop|air|sneak|attack|life|tr_wake...   -> tira de quadros
  beast_view.py filme <saida.mp4> <especie>                                                   -> transformação + andar/correr/pular/espreitar/golpe"""
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))
from render import Rig
import beast_anim as BA
from molang_eval import compile_molang, num
RP = BA.RP; CACHE = {}
def ev(v, c):
    if isinstance(v, (int, float)): return float(v)
    if v not in CACHE: CACHE[v] = compile_molang(v)
    return float(num(CACHE[v](c)))
def chan(val, c, t):
    if isinstance(val, dict):
        k = sorted((float(a), b) for a, b in val.items())
        if t <= k[0][0]: return np.array([ev(x, c) for x in k[0][1]])
        if t >= k[-1][0]: return np.array([ev(x, c) for x in k[-1][1]])
        for (a, u), (b, v) in zip(k, k[1:]):
            if a <= t <= b: f = (t - a) / (b - a); return np.array([ev(x, c) for x in u]) * (1 - f) + np.array([ev(x, c) for x in v]) * f
    if isinstance(val, list): return np.array([ev(x, c) for x in val])
    return np.full(3, ev(val, c))
def pose(A, act, c):
    """act: [(animação, tempo, peso)]: rotação/posição somam (x peso), escala multiplica"""
    P = {}
    for n, t, w in act:
        if w <= 0: continue
        a = A[n] if n in A else A["animation.etheria.bmesh." + n]; q = dict(c, anim_time=t)
        for b, ch in a["bones"].items():
            r, p, s = P.get(b, (np.zeros(3), np.zeros(3), np.ones(3)))
            if "rotation" in ch: r = r + w * chan(ch["rotation"], q, t)
            if "position" in ch: p = p + w * chan(ch["position"], q, t)
            if "scale" in ch: s = s * (1 + w * (chan(ch["scale"], q, t) - 1))
            P[b] = (r, p, s)
    return P
def ctx(S=0.0, ground=1, sneak=0): return dict(modified_move_speed=S, is_on_ground=ground, is_sneaking=sneak, is_alive=1, property={})
def arms(P, dist, S, atk=None):
    """braços do jogo (balanço da caminhada e golpe), que somam com as nossas"""
    a = math.cos(math.radians(dist * 38.17)) * S * 57.3
    for b, k in (("rightArm", -1), ("leftArm", 1)): r, p, s = P.get(b, (np.zeros(3), np.zeros(3), np.ones(3))); P[b] = (r + np.array([a * k, 0, 0]), p, s)
    if atk is not None: r, p, s = P["rightArm"]; P["rightArm"] = (r + np.array([-math.sin(math.sqrt(atk) * math.pi) * 70, 0, 0]), p, s)
    return P
def load(name): return Rig(json.load(open(f"{RP}/models/entity/etheria_mesh_beast_{name}.geo.json")), Image.open(f"{RP}/textures/entity/etheria_mesh_beast_{name}.png"))
def anims():
    A = {}
    for j in BA.build()[0].values(): A.update(j["animations"])
    return A
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
def ground(im, gy, off, ppb, bg=(46, 50, 58)):
    """chão que anda na velocidade real, atrás do modelo"""
    W, H = im.size; g = np.asarray(im).copy(); y = np.arange(H)[:, None]; x = np.arange(W)[None]; G = Image.new("RGB", (W, H)); d = ImageDraw.Draw(G); X = (off % 1) * ppb - ppb
    while X < W + H: d.polygon([(X, gy), (X + ppb / 2, gy), (X + ppb / 2 + 0.0 - (H - gy) * 0.8, H), (X - (H - gy) * 0.8, H)], fill=(70, 78, 62)); X += ppb
    G = np.asarray(G).astype(int); base = np.array([54, 60, 50]); G = np.where(G.sum(2, keepdims=True) > 0, G, base); grad = (np.array(bg) * np.linspace(1.25, 0.75, H)[:, None])[:, None]; m = (np.abs(g.astype(float) - grad).max(2) < 5) & (y >= gy); g[m] = G[m]; return Image.fromarray(g.astype(np.uint8))
def shot(rig, sp, form, P, yaw=90, pitch=4, size=(420, 420), ppb=110, gy=0.88, off=None, label=None):
    k = BA.SCALE[sp][form] / 16 * ppb; w, h = size; im = rig.render(P, yaw, pitch, size, center=np.array([0, (gy - 0.5) * h / k, 0]), scale=k, ss=1 if w > 700 else 2)
    if off is not None: im = ground(im, int(gy * h), off, ppb)
    if label: d = ImageDraw.Draw(im); d.text((10, 8), label, font=ImageFont.truetype(FONT, 15), fill=(235, 235, 240))
    return im
def frame_loco(A, name, t, S, mode, dist, yaw=90, **k):
    sp, f = name.split("_"); g = "r" if f == "real" else "b"; c = ctx(S); act = [(f"life_{sp}_{g}", t, 1)]; atk = None
    gal = float(np.clip((S - 0.9) * 12, 0, 1)) if (sp, f) in BA.QUAD else 0
    if mode == "air": act += [(f"air_{sp}_{g}", t, 1)]
    else: act += [(f"walk_{sp}_{f}", dist, 1 - gal)] + ([(f"gallop_{sp}_{f}", dist, gal)] if gal else [])
    if mode == "sneak": act += [(f"sneak_{sp}_{g}", t, 1)]
    if mode == "attack": atk = (t % 0.6) / 0.4; atk = atk if atk < 1 else None; act += [(f"attack_{sp}_{g}", (t % 0.6), 1)] if atk is not None else []
    return arms(pose(A, act, c), dist, S * (mode != "air"), atk)
if __name__ == "__main__":
    A = anims(); cmd, out = sys.argv[1:3]
    if cmd == "tira":
        name, mode = sys.argv[3:5]; sp, f = name.split("_"); rig = load(name); n = int(sys.argv[5]) if len(sys.argv) > 5 else 8; yaw = float(sys.argv[6]) if len(sys.argv) > 6 else 90; ims = []
        for i in range(n):
            if mode.startswith("tr_"): k = mode[3:]; L = [x[1] for x in BA.TR.values() if x[0] == k][0]; t = L * i / (n - 1); P = arms(pose(A, [(f"life_{sp}_{'r' if f == 'real' else 'b'}", t, 1), (mode, t, 1)], ctx()), 0, 0); ims.append(shot(rig, sp, f, P, yaw, label=f"{t:.2f}s", off=0))
            else:
                S = {"walk": 0.86, "gallop": 1.0, "run": 1.0, "sneak": 0.26}.get(mode, 0); D = i / n * 9.4315; t = {"attack": 0.4 * i / n, "air": 1.2 * i / n}.get(mode, i * 0.4); P = frame_loco(A, name, t, S, mode, D, yaw); ims.append(shot(rig, sp, f, P, yaw, off=D * (2.36 if S < 0.9 else 2.65) / 9.4315 if S else 0, label=f"{mode} {i}"))
        c = (n + 1) // 2; o = Image.new("RGB", (420 * c, 840)); [o.paste(x, (420 * (i % c), 420 * (i // c))) for i, x in enumerate(ims)]; o.save(out)
    if cmd == "filme":
        sp = sys.argv[3]; FPS = 24; SZ = (1280, 720); NM = {"leao": ("Forma Fera", "Rei Besta", "Besta Real (Carrion)"), "lobo": ("Forma Fera", "Rei Besta", "Besta Real (lobo)"), "tigre": ("Forma Fera", "Rei Besta", "Besta Real (tigre branco)")}[sp]; rigs = {f: load(f"{sp}_{f}") for f in BA.FM}
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1280x720", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
        fo = ImageFont.truetype(FONT, 26); f2 = ImageFont.truetype(FONT, 15); T0 = 0.0
        def put(f, P, yaw, ppb, off, lab):
            im = shot(rigs[f], sp, f, P, yaw, 5, SZ, ppb, 0.90, off); d = ImageDraw.Draw(im); d.text((28, 22), lab, font=fo, fill=(240, 240, 245)); d.text((28, 58), "prévia do modelo e das animações (simulador, não é gravação do jogo)", font=f2, fill=(170, 175, 185)); ff.stdin.write(im.tobytes())
        for f, tr, lab in zip(BA.FM, ("grow", "up", "wake"), NM):                                  # as três transformações, em 3/4
            L = [x[1] for x in BA.TR.values() if x[0] == tr][0]; g = "r" if f == "real" else "b"
            for i in range(int((L + 0.9) * FPS)): t = i / FPS; act = [(f"life_{sp}_{g}", T0 + t, 1)] + ([(f"tr_{tr}", t, 1)] if t < L else []); put(f, arms(pose(A, act, ctx()), 0, 0), 52 - 7 * t, {"fera": 230, "rei": 208, "real": 152 if sp == "leao" else 172}[f], 0, "Transformação: " + lab)
            T0 += L + 0.9
        for f, modes in (("rei", (("walk", 1.6, "andando"), ("attack", 1.2, "atacando"))), ("real", (("walk", 1.9, "andando"), ("run", 1.9, "correndo"), ("attack", 1.2, "atacando"), ("air", 2.4 if sp == "leao" else 1.0, "voando" if sp == "leao" else "no salto")))):
            D = 0.0; off = 0.0
            for mode, L, lab in modes:
                S = {"walk": 0.86, "run": 1.0}.get(mode, 0); v = {"walk": 4.317, "run": 5.612}.get(mode, 0); per = 2.36 if mode == "walk" else 2.65
                for i in range(int(L * FPS)): t = i / FPS; D += v / FPS / per * 9.4315; off += v / FPS; put(f, frame_loco(A, f"{sp}_{f}", T0 + t if mode != "attack" else t, S, {"run": "gallop"}.get(mode, mode), D, 90), 34 + 6 * t if mode == "air" and sp == "leao" else 90, (152 if sp == "leao" else 172) if f == "real" else 205, off, f"{NM[BA.FM.index(f)]}: {lab}")
                T0 += L
        ff.stdin.close(); sys.exit(ff.wait())
