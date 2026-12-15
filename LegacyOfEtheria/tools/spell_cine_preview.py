# Prévia das CUTSCENES de magia (systems/spellcine.js) a partir de tools/sim/cinebench.mjs --pts: reproduz a CÂMERA gravada (setCamera com
# easing InOutSine, fade branco, clear) e simula cada emissor (cin_* e hq_*) avaliando o Molang dos próprios JSON de RP/particles:
# posição, tamanho, cor, alfa, quadro do atlas (flipbook), modo de face (lookat_xyz / lookat_direction / emitter_transform_xz) e material
# (aditivo / mistura). Sprites = as texturas reais do pacote. Chão de blocos, jogador e alvo em caixas, bloom simples.
# Modo GAME (padrão): sem bloom; o aditivo satura em branco como no jogo. NÃO é o renderizador do jogo (corpos 3D/entidades e iluminação não entram): serve para conferir enquadramento, tempo, forma e densidade.
# Uso: python3 tools/spell_cine_preview.py pontos.json pasta_saida [passo_ticks=2] [W=480] [H=270]
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from molang_eval import compile_molang, num

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.environ.get("RP_ROOT") or os.path.join(ROOT, "LegacyOfEtheria_RP")   # RP_ROOT=pasta: prévia de outra versão (ANTES/DEPOIS)
# GAME=1 (padrão): fiel ao jogo -> sem bloom de pós-processamento e soma aditiva CORTADA em 1 (o Bedrock não tem bloom nas partículas;
# o brilho tem que estar PINTADO na textura). GAME=0: modo antigo (bloom + tone map suave), que deixa tudo mais bonito do que o jogo mostra.
GAME = os.environ.get("GAME", "1") != "0"
SAMP = Image.NEAREST if GAME else Image.BILINEAR   # o jogo amostra a textura da partícula por ponto (pixel duro) quando ela fica grande na tela
EMI, CC, TEXC, SPR = {}, {}, {}, {}

def C(expr):
    if isinstance(expr, (int, float)): return lambda ctx, v=float(expr): v
    if expr not in CC: CC[expr] = compile_molang(expr)
    f = CC[expr]; return lambda ctx: num(f(ctx))

def emitter(pid):
    if pid in EMI: return EMI[pid]
    f = os.path.join(RP, "particles", pid.split(":")[1] + ".json"); e = None
    if os.path.exists(f):
        pe = json.load(open(f))["particle_effect"]; c = pe["components"]; brp = pe["description"]["basic_render_parameters"]
        bbc = c.get("minecraft:particle_appearance_billboard")
        mp = c.get("minecraft:particle_motion_parametric")
        if bbc and mp:
            uv = bbc.get("uv", {})
            e = {"add": brp["material"] == "particles_add", "tex": brp["texture"], "mode": bbc["facing_camera_mode"],
                 "life": C(c["minecraft:particle_lifetime_expression"]["max_lifetime"]),
                 "pos": [C(x) for x in mp.get("relative_position", [0, 0, 0])], "rot": C(mp.get("rotation", 0)),
                 "sx": C(bbc["size"][0]), "sy": C(bbc["size"][1]),
                 "uv": [C(x) for x in uv.get("uv", [0, 0])], "uvs": uv.get("uv_size", [16, 16]), "tw": uv.get("texture_width", 16), "th": uv.get("texture_height", 16),
                 "col": [C(x) for x in c.get("minecraft:particle_appearance_tinting", {}).get("color", [1, 1, 1, 1])],
                 "dir": [C(x) for x in bbc["direction"]["custom_direction"]] if bbc.get("direction") else None}
    EMI[pid] = e; return e

def texture(path):
    if path not in TEXC:
        im = Image.open(os.path.join(RP, path + ".png")).convert("RGBA"); TEXC[path] = im
    return TEXC[path]

def sprite(e, u, v, wpx, hpx, ang=0.0):
    """recorte do atlas -> (rgb float, alfa float) já no tamanho de tela e girado"""
    wpx, hpx = max(2, int(wpx)), max(2, int(hpx)); ang = round(ang / 6) * 6
    key = (e["tex"], int(u), int(v), wpx, hpx, ang)
    if key in SPR: return SPR[key]
    im = texture(e["tex"]); uw, vh = e["uvs"]
    sx, sy = im.width / e["tw"], im.height / e["th"]
    crop = im.crop((int(u * sx), int(v * sy), int((u + uw) * sx), int((v + vh) * sy))).resize((wpx, hpx), SAMP)
    if ang: crop = crop.rotate(ang, resample=Image.BILINEAR, expand=True)
    a = np.asarray(crop, np.float32) / 255
    if len(SPR) > 6000: SPR.clear()
    SPR[key] = (a[..., :3], a[..., 3]); return SPR[key]

# ------------------------------------------------------------ câmera
def ease(x): return 0.5 - 0.5 * math.cos(math.pi * max(0, min(1, x)))
def lerp3(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
class Cam:
    def __init__(self, keys, player, look):
        self.keys = sorted([k for k in keys if "preset" in k or "clear" in k], key=lambda k: k["t"]); self.fades = [k for k in keys if "fade" in k]
        p = player; self.def_pos = (p["x"] - look[0] * 4.2, p["y"] + 2.6, p["z"] - look[2] * 4.2); self.def_face = (p["x"] + look[0] * 6, p["y"] + 1.4, p["z"] + look[2] * 6)
    def at(self, t):
        pos, face = self.def_pos, self.def_face
        for k in self.keys:
            if k["t"] > t: break
            if k.get("clear"): pos, face = self.def_pos, self.def_face; continue
            tgt = (k["loc"]["x"], k["loc"]["y"], k["loc"]["z"]), (k["face"]["x"], k["face"]["y"], k["face"]["z"])
            x = (t - k["t"]) / max(0.05, k["ease"] * 20)
            e = ease(x); pos, face = lerp3(pos, tgt[0], e), lerp3(face, tgt[1], e)
        return pos, face
    def white(self, t):
        w = 0
        for f in self.fades:
            ft = f["fade"]; s = (t - f["t"]) / 20; a, h, b = ft["fadeInTime"], ft["holdTime"], ft["fadeOutTime"]
            if s < 0: continue
            w = max(w, s / a if s < a else 1 if s < a + h else 1 - (s - a - h) / b if s < a + h + b else 0)
        return max(0, min(1, w))

class View:
    def __init__(self, pos, face, W, H, fov=70):
        self.p = np.array(pos); f = np.array(face) - self.p; f /= np.linalg.norm(f) + 1e-9
        r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r) + 1e-9; u = np.cross(r, f)
        self.f, self.r, self.u, self.W, self.H = f, r, u, W, H
        self.fl = (H / 2) / math.tan(math.radians(fov) / 2)
    def proj(self, q):
        d = np.array(q) - self.p; z = d @ self.f
        if z < 0.15: return None
        return self.W / 2 + (d @ self.r) * self.fl / z, self.H / 2 - (d @ self.u) * self.fl / z, z

# ------------------------------------------------------------ cenário (céu, chão de blocos, jogador, alvo)
def background(V):
    W, H = V.W, V.H
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = (xs - W / 2) / V.fl; dy = -(ys - H / 2) / V.fl
    D = V.f[None, None, :] + dx[..., None] * V.r[None, None, :] + dy[..., None] * V.u[None, None, :]
    D /= np.linalg.norm(D, axis=2, keepdims=True)
    img = np.zeros((H, W, 3), np.float32)
    sky = np.clip(D[..., 1], 0, 1)[..., None]
    img[:] = np.array([0.05, 0.06, 0.12]) * (1 - sky) + np.array([0.015, 0.02, 0.05]) * sky
    gy = 64.0; t = (gy - V.p[1]) / np.minimum(D[..., 1], -1e-4)
    hit = (D[..., 1] < -1e-4) & (t > 0) & (t < 160)
    gx = V.p[0] + D[..., 0] * t; gz = V.p[2] + D[..., 2] * t
    chk = ((np.floor(gx) + np.floor(gz)) % 2)[..., None]
    edge = ((np.abs(gx - np.round(gx)) < 0.03) | (np.abs(gz - np.round(gz)) < 0.03))[..., None]
    fog = np.exp(-np.clip(t, 0, 160) / 55)[..., None]
    gcol = (np.array([0.11, 0.17, 0.08]) * (0.85 + 0.15 * chk) * (1 - 0.35 * edge)) * fog + img * (1 - fog)
    img = np.where(hit[..., None], gcol, img)
    return img

def box(V, draw, c, s, col):
    (x0, y0, z0), (x1, y1, z1) = (c[0] - s[0], c[1], c[2] - s[2]), (c[0] + s[0], c[1] + s[1] * 2, c[2] + s[2])
    P = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    faces = [((0, 1, 3, 2), 0.7), ((4, 5, 7, 6), 0.8), ((0, 1, 5, 4), 0.9), ((2, 3, 7, 6), 0.6), ((1, 3, 7, 5), 1.0), ((0, 2, 6, 4), 0.4)]
    out = []
    for f, sh in faces:
        q = [V.proj(P[i]) for i in f]
        if any(v is None for v in q): return
        out.append((sum(v[2] for v in q) / 4, [(v[0], v[1]) for v in q], sh))
    for z, pts, sh in sorted(out, key=lambda o: -o[0]):
        draw.polygon(pts, fill=tuple(int(255 * min(1, col[i] * sh)) for i in range(3)))

def figure(V, img, p, look, colors):
    pil = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(pil)
    rx, rz = -look[2], look[0]
    parts = [((p[0] - rx * 0.12, p[1], p[2] - rz * 0.12), (0.12, 0.38, 0.12), colors[2]), ((p[0] + rx * 0.12, p[1], p[2] + rz * 0.12), (0.12, 0.38, 0.12), colors[2]),
             ((p[0], p[1] + 0.75, p[2]), (0.24, 0.37, 0.14), colors[1]), ((p[0] - rx * 0.36, p[1] + 0.75, p[2] - rz * 0.36), (0.1, 0.37, 0.1), colors[1]),
             ((p[0] + rx * 0.36, p[1] + 0.75, p[2] + rz * 0.36), (0.1, 0.37, 0.1), colors[1]), ((p[0], p[1] + 1.5, p[2]), (0.25, 0.25, 0.25), colors[0])]
    cam = V.p
    for c, s, col in sorted(parts, key=lambda q: -((q[0][0] - cam[0]) ** 2 + (q[0][2] - cam[2]) ** 2)): box(V, d, c, s, col)
    return np.asarray(pil, np.float32) / 255

# ------------------------------------------------------------ partículas
def add_sprite(acc, rgb, a, col, alpha, x, y, additive, alp_layer=None):
    h, w = a.shape; x0, y0 = int(x - w / 2), int(y - h / 2)
    H, W = acc.shape[:2]
    sx0, sy0, sx1, sy1 = max(0, -x0), max(0, -y0), min(w, W - x0), min(h, H - y0)
    if sx1 <= sx0 or sy1 <= sy0: return
    sl = (slice(y0 + sy0, y0 + sy1), slice(x0 + sx0, x0 + sx1))
    k = a[sy0:sy1, sx0:sx1] * alpha
    c = rgb[sy0:sy1, sx0:sx1] * np.array(col, np.float32)
    if additive: acc[sl] += c * k[..., None]
    else: acc[sl] = acc[sl] * (1 - k[..., None]) + c * k[..., None]

def homog(src, dst):
    A = []
    for (x, y), (u, v) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); A.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    b = [c for p in src for c in p]
    return np.linalg.solve(np.array(A, float), np.array(b, float))

def flat_quad(acc, V, e, u, v, center, half, rot, col, alpha, additive):
    a = math.radians(rot); ca, sa = math.cos(a), math.sin(a)
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]; scr = []
    for cx, cz in corners:
        x, z = (cx * ca - cz * sa) * half, (cx * sa + cz * ca) * half
        q = V.proj((center[0] + x, center[1], center[2] + z))
        if q is None: return
        scr.append(q[:2])
    xs, ys = [p[0] for p in scr], [p[1] for p in scr]
    bx0, by0, bx1, by1 = int(max(0, min(xs))), int(max(0, min(ys))), int(min(V.W, max(xs) + 1)), int(min(V.H, max(ys) + 1))
    if bx1 - bx0 < 2 or by1 - by0 < 2 or (bx1 - bx0) * (by1 - by0) > V.W * V.H * 1.0: return
    im = texture(e["tex"]); uw, vh = e["uvs"]; sx, sy = im.width / e["tw"], im.height / e["th"]
    crop = im.crop((int(u * sx), int(v * sy), int((u + uw) * sx), int((v + vh) * sy)))
    cw, ch = crop.size
    try: coef = homog([(0, 0), (cw, 0), (cw, ch), (0, ch)], [(p[0] - bx0, p[1] - by0) for p in scr])
    except np.linalg.LinAlgError: return
    warped = crop.transform((bx1 - bx0, by1 - by0), Image.PERSPECTIVE, tuple(coef), SAMP)
    arr = np.asarray(warped, np.float32) / 255
    sl = (slice(by0, by1), slice(bx0, bx1)); k = arr[..., 3] * alpha
    c = arr[..., :3] * np.array(col, np.float32)
    if additive: acc[sl] += c * k[..., None]
    else: acc[sl] = acc[sl] * (1 - k[..., None]) + c * k[..., None]

def draw_particles(acc, V, scene, t, budget_cap=260):
    blend, addl = [], []
    for ei, pt in enumerate(scene["pts"]):
        age = (t - pt["t"]) / 20
        if age < 0 or age > 2.05: continue
        e = emitter(pt["id"])
        if not e: continue
        Vv = dict(pt["vars"]); ctx0 = {"variable": Vv}
        try: life = e["life"](ctx0)
        except Exception: continue
        if age > life: continue
        n = max(1, min(pt["n"], budget_cap))
        rng = random.Random(ei * 7919 + 13)
        for i in range(n):
            vv = dict(Vv); vv.update(particle_random_1=rng.random(), particle_random_2=rng.random(), particle_random_3=rng.random(), particle_random_4=rng.random(), particle_age=age, particle_lifetime=life)
            ctx = {"variable": vv}
            try:
                col = [f(ctx) for f in e["col"]]
                if len(col) < 4: col.append(1)
                if col[3] <= 0.01: continue
                q = (pt["pos"]["x"] + e["pos"][0](ctx), pt["pos"]["y"] + e["pos"][1](ctx), pt["pos"]["z"] + e["pos"][2](ctx))
                sx, sy = e["sx"](ctx), e["sy"](ctx)
                if sx <= 0.005 or sy <= 0.005: continue
                u, v = e["uv"][0](ctx), e["uv"][1](ctx)
                item = (e, q, sx, sy, u, v, col, ctx)
            except Exception: continue
            (addl if e["add"] else blend).append(item)
    def one(item):
        e, q, sx, sy, u, v, col, ctx = item
        if e["mode"] == "emitter_transform_xz":
            flat_quad(acc, V, e, u, v, q, sx, e["rot"](ctx), col[:3], min(1, col[3]), e["add"]); return
        P = V.proj(q)
        if P is None: return
        X, Y, z = P
        if e["mode"] == "lookat_direction" and e["dir"]:
            d = [f(ctx) for f in e["dir"]]; m = math.sqrt(sum(x * x for x in d)) or 1; d = [x / m for x in d]
            A = V.proj((q[0] + d[0] * sy, q[1] + d[1] * sy, q[2] + d[2] * sy)); B = V.proj((q[0] - d[0] * sy, q[1] - d[1] * sy, q[2] - d[2] * sy))
            if A is None or B is None: return
            L = math.hypot(A[0] - B[0], A[1] - B[1]); wpx = 2 * sx * V.fl / z
            if L > V.H * 3 or wpx > V.W * 2: return
            ang = math.degrees(math.atan2(A[0] - B[0], -(A[1] - B[1])))   # ponta (topo da textura) para +direção
            rgb, a = sprite(e, u, v, wpx, max(2, L), -ang)
            add_sprite(acc, rgb, a, col[:3], min(1, col[3]), (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, e["add"]); return
        wpx, hpx = 2 * sx * V.fl / z, 2 * sy * V.fl / z
        if wpx > V.W * 1.5: return
        rgb, a = sprite(e, u, v, wpx, hpx)
        add_sprite(acc, rgb, a, col[:3], min(1, col[3]), X, Y, e["add"])
    for it in sorted(blend, key=lambda it: -float(np.dot(np.array(it[1]) - V.p, V.f))): one(it)
    for it in addl: one(it)

def bloom(img):
    br = np.clip(img - 0.55, 0, None)
    pil = Image.fromarray((np.clip(br / 3, 0, 1) * 255).astype(np.uint8))
    b1 = np.asarray(pil.filter(ImageFilter.GaussianBlur(4)), np.float32) / 255 * 3
    b2 = np.asarray(pil.filter(ImageFilter.GaussianBlur(14)), np.float32) / 255 * 3
    out = img + b1 * 0.5 + b2 * 0.45
    return 1 - np.exp(-out * 1.35)

def render(scene, t, cam, W, H):
    pos, face = cam.at(t); V = View(pos, face, W, H)
    img = background(V)
    look = (0, 0, 1); p = scene["player"]
    img = figure(V, img, (p["x"], p["y"], p["z"]), look, [(0.85, 0.7, 0.55), (0.18, 0.22, 0.55), (0.15, 0.15, 0.3)])
    at = scene["geo"]["at"]
    if math.hypot(at["x"] - p["x"], at["z"] - p["z"]) > 2: img = figure(V, img, (at["x"], at["y"], at["z"]), (0, 0, -1), [(0.35, 0.6, 0.3), (0.2, 0.45, 0.45), (0.25, 0.2, 0.45)])
    acc = img.copy()
    draw_particles(acc, V, scene, t)
    out = np.clip(acc, 0, 1) if GAME else bloom(acc)
    w = cam.white(t)
    if w > 0: out = out * (1 - w) + w
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))

THEME = {"swords": "chuva de espadas de luz", "dome": "domo de anéis dourados", "circle": "círculo mágico + coluna"}
def main():
    scenes = json.load(open(sys.argv[1])); outd = sys.argv[2]; step = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    W = int(sys.argv[4]) if len(sys.argv) > 4 else 480; H = int(sys.argv[5]) if len(sys.argv) > 5 else 270
    only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
    os.makedirs(outd, exist_ok=True)
    try: font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 14); small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)
    except Exception: font = small = ImageFont.load_default()
    sheet_rows = []
    for sc in scenes:
        if only and sc["id"] not in only: continue
        cam = Cam(sc["cam"], sc["player"], (0, 0, 1))
        T = max([k["t"] for k in sc["cam"]] + [60]) + 4
        frames = []
        for t in range(0, T, step):
            im = render(sc, t, cam, W, H); d = ImageDraw.Draw(im)
            d.text((8, 6), f'{sc["id"]} - {THEME.get(sc["theme"], sc["theme"])}', fill=(255, 230, 160), font=font)
            d.text((8, H - 18), f't = {t / 20:.2f} s  (simulador; não é captura do jogo)', fill=(200, 200, 210), font=small)
            frames.append(im)
        gif = os.path.join(outd, f'{sc["id"]}.gif')
        frames[0].save(gif, save_all=True, append_images=frames[1:], duration=int(1000 * step / 20), loop=0, optimize=False)
        os.system(f'ffmpeg -loglevel error -y -i {gif} -movflags faststart -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" {os.path.join(outd, sc["id"] + ".mp4")}')
        pick = [frames[int(i * (len(frames) - 1) / 7)] for i in range(8)]
        sheet_rows.append(pick); print("ok", sc["id"], len(frames), "quadros")
    if sheet_rows:
        tw, th = W // 2, H // 2
        sheet = Image.new("RGB", (tw * 4, th * 2 * len(sheet_rows)), (10, 10, 16))
        for r, row in enumerate(sheet_rows):
            for i, im in enumerate(row): sheet.paste(im.resize((tw, th), Image.LANCZOS), ((i % 4) * tw, (r * 2 + i // 4) * th))
        sheet.save(os.path.join(outd, "folha.png"), optimize=True); print("ok folha.png")

if __name__ == "__main__":
    main()
