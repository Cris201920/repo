# Prévia do RITUAL DE INVOCAÇÃO a partir das partículas gravadas por tools/sim/ritualrec.mjs (o ritual real dos scripts rodando no mock).
# Simula etheria:disc (placa deitada girando, atlas etheria_circles) e etheria:mote (billboard do atlas etheria_atlas com velocidade, arrasto,
# crescimento e alfa como nos JSON de RP/particles). Chão de blocos, invocador e demônio como caixas simples.
# NÃO é o renderizador do jogo: serve para conferir forma, tamanho, cores e ritmo.
# Uso: python3 tools/ritual_preview.py pts.json saida_prefixo [titulo]   -> <prefixo>.png (quadro a 85%), <prefixo>.gif
import json, math, os, sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
CIRC = Image.open(os.path.join(RP, "textures/particle/etheria_circles.png")).convert("RGBA")
ATL = Image.open(os.path.join(RP, "textures/particle/etheria_atlas.png")).convert("RGBA")
W, H, F = 640, 400, 520
FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 15)
FONT_S = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)

def norm(v): l = math.sqrt(sum(x * x for x in v)) or 1; return [x / l for x in v]
def cross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
class Cam:
    def __init__(s, pos, tgt):
        s.p = pos; f = norm([tgt[i] - pos[i] for i in range(3)]); r = norm(cross(f, [0, 1, 0])); u = cross(r, f); s.f, s.r, s.u = f, r, u
    def proj(s, q):
        d = [q[i] - s.p[i] for i in range(3)]
        x = sum(d[i] * s.r[i] for i in range(3)); y = sum(d[i] * s.u[i] for i in range(3)); z = sum(d[i] * s.f[i] for i in range(3))
        if z < 0.2: return None
        return (W / 2 + F * x / z, H / 2 - F * y / z, z)

def tile(img, tu, tv, sz, inset=0): return img.crop((int(tu) * sz + inset, int(tv) * sz + inset, int(tu) * sz + sz - inset, int(tv) * sz + sz - inset))
TCACHE = {}
def tinted(kind, tu, tv, rgb, a):
    key = (kind, int(tu), int(tv), tuple(round(c, 2) for c in rgb))
    if key not in TCACHE:
        t = tile(CIRC, tu, tv, 64, 1).resize((64, 64)) if kind == "disc" else tile(ATL, tu, tv, 16)
        arr = np.asarray(t).astype(np.float32); arr[..., :3] *= np.array(rgb, np.float32)
        TCACHE[key] = arr
    arr = TCACHE[key].copy(); arr[..., 3] *= max(0, min(1, a))
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")

def coeffs(dst, src):   # PIL PERSPECTIVE: mapeia ponto de saída -> ponto de entrada
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()

def ground(draw, cam, C):
    cells = []
    for gx in range(-11, 12):
        for gz in range(-11, 12):
            x0, z0 = math.floor(C["x"]) + gx, math.floor(C["z"]) + gz
            pts = [cam.proj((x0 + a, C["y"], z0 + b)) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
            if any(p is None for p in pts): continue
            d = math.hypot(gx, gz); rnd = random.Random(x0 * 73856093 ^ z0 * 19349663).random()
            base = 34 + int(rnd * 14) - min(16, int(d * 1.2))
            cells.append((sum(p[2] for p in pts), [(p[0], p[1]) for p in pts], (base, base - 2, base + 6)))
    for _, poly, col in sorted(cells, key=lambda c: -c[0]): draw.polygon(poly, fill=col, outline=(max(0, col[0] - 8),) * 3)

def box(cam, c, sx, sy, sz, col, img, glow_eyes=None):
    x, y, z = c; hx, hz = sx / 2, sz / 2
    V = [(x + a * hx, y + b * sy, z + d * hz) for a in (-1, 1) for b in (0, 1) for d in (-1, 1)]
    P = [cam.proj(v) for v in V]
    if any(p is None for p in P): return
    faces = [((0, 1, 3, 2), 0.55), ((4, 5, 7, 6), 0.75), ((0, 1, 5, 4), 0.65), ((2, 3, 7, 6), 0.85), ((1, 3, 7, 5), 1.0)]
    dr = ImageDraw.Draw(img)
    for idx, sh in sorted(faces, key=lambda f: -sum(P[i][2] for i in f[0])):
        dr.polygon([(P[i][0], P[i][1]) for i in idx], fill=tuple(int(k * sh) for k in col))

def figure(cam, img, at, scale, col, head, eyes=None):
    x, y, z = at; s = scale
    box(cam, (x - 0.12 * s, y, z), 0.22 * s, 0.75 * s, 0.25 * s, col, img); box(cam, (x + 0.12 * s, y, z), 0.22 * s, 0.75 * s, 0.25 * s, col, img)
    box(cam, (x, y + 0.75 * s, z), 0.5 * s, 0.7 * s, 0.28 * s, col, img); box(cam, (x, y + 1.45 * s, z), 0.45 * s, 0.45 * s, 0.45 * s, head, img)
    if eyes:
        for dx in (-0.1, 0.1):
            p = cam.proj((x + dx * s, y + 1.68 * s, z - 0.23 * s))
            if p: r = max(1.5, 0.05 * s * F / p[2]); ImageDraw.Draw(img).ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=eyes)

def render(data, T, cam, title, label=True):
    C = data["center"]
    img = Image.new("RGBA", (W, H), (0, 0, 0, 255)); dr = ImageDraw.Draw(img)
    for yy in range(H):   # céu noturno
        k = yy / H; dr.line([(0, yy), (W, yy)], fill=(int(12 + 18 * k), int(8 + 10 * k), int(24 + 22 * k), 255))
    ground(dr, cam, C)
    live = []
    for p in data["parts"]:
        v = p["v"]; life = v.get("variable.life", 1); age = (T - p["t"]) / 20
        if age < 0 or age >= life: continue
        live.append((p, v, age, life))
    add = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for p, v, age, life in live:   # discos primeiro (no chão)
        if p["id"] != "etheria:disc": continue
        a = v["variable.a"] * min(1, age * 5) * min(1, (life - age) * 3); s = v["variable.size"] * (1 + v.get("variable.grow", 0) * age / life)
        rot = math.radians(v.get("variable.rot", 0) * age); c0 = p["pos"]
        corners = [(-s, -s), (s, -s), (s, s), (-s, s)]
        P = [cam.proj((c0["x"] + dx * math.cos(rot) - dz * math.sin(rot), c0["y"], c0["z"] + dx * math.sin(rot) + dz * math.cos(rot))) for dx, dz in corners]
        if any(q is None for q in P): continue
        tex = tinted("disc", v["variable.tu"], v["variable.tv"], (v["variable.r"], v["variable.g"], v["variable.b"]), a)
        layer = tex.transform((W, H), Image.PERSPECTIVE, coeffs([(q[0], q[1]) for q in P], [(0, 0), (64, 0), (64, 64), (0, 64)]), Image.BILINEAR)
        img = Image.alpha_composite(img, layer); add = Image.alpha_composite(add, layer)
    # figuras: invocador no centro; demônio depois de surgir
    ents = [e for e in data["ents"] if e["t"] <= T]
    figs = [((C["x"], C["y"], C["z"]), 1.0, (70, 90, 150), (200, 160, 130), None)]
    for e in ents:
        g = min(1, (T - e["t"]) / 12); col = (60, 20, 70) if "shizue" in e["type"] else (90, 20, 25)
        if g > 0.05: figs.append(((e["pos"]["x"], e["pos"]["y"], e["pos"]["z"]), 1.6 * g, col, (40, 10, 50), (255, 60, 60, 255)))
    for at, sc, col, head, eyes in sorted(figs, key=lambda f: -(cam.proj((f[0][0], f[0][1] + 1, f[0][2])) or (0, 0, 0))[2]):   # do mais longe para o mais perto
        figure(cam, img, at, sc, col, head, eyes=eyes)
    motes = []
    for p, v, age, life in live:
        if p["id"] != "etheria:mote": continue
        d = [v.get("variable.dx", 0), v.get("variable.dy", 1), v.get("variable.dz", 0)]; spd = v.get("variable.spd", 0); drag = v.get("variable.drag", 0.5)
        k = (1 - math.exp(-drag * age)) / drag if drag > 1e-4 else age
        acc = [v.get("variable.ax", 0), v.get("variable.ay", 0), v.get("variable.az", 0)]
        pos = [p["pos"]["x"] + d[0] * spd * k + 0.5 * acc[0] * age * age, p["pos"]["y"] + d[1] * spd * k + 0.5 * acc[1] * age * age, p["pos"]["z"] + d[2] * spd * k + 0.5 * acc[2] * age * age]
        q = cam.proj(pos)
        if not q: continue
        a = v["variable.a"] * min(1, age * 8) * (1 - (age / life) ** 2); s = v["variable.size"] * (1 + v.get("variable.grow", -0.4) * age / life)
        motes.append((q, v, a, s))
    for q, v, a, s in sorted(motes, key=lambda m: -m[0][2]):
        px = max(2, int(2 * s * F / q[2]))
        spr = tinted("mote", v["variable.tu"], v["variable.tv"], (v["variable.r"], v["variable.g"], v["variable.b"]), a).resize((px, px), Image.BILINEAR)
        img.alpha_composite(spr, (int(q[0] - px / 2), int(q[1] - px / 2))); add.alpha_composite(spr, (int(q[0] - px / 2), int(q[1] - px / 2)))
    glow = add.filter(ImageFilter.GaussianBlur(6)); ga = np.asarray(glow).astype(np.float32); base = np.asarray(img).astype(np.float32)
    base[..., :3] = np.clip(base[..., :3] + ga[..., :3] * (ga[..., 3:4] / 255) * 0.9, 0, 255)
    img = Image.fromarray(base.astype(np.uint8), "RGBA")
    if label:
        d2 = ImageDraw.Draw(img); pct = min(100, int(100 * T / data["len"]))
        d2.text((12, 10), title, font=FONT, fill=(255, 210, 210)); d2.text((12, 30), f"canalização {pct}%  ·  tick {T}  ·  {len(live)} partículas vivas", font=FONT_S, fill=(200, 190, 210))
        d2.text((12, H - 18), "prévia aproximada (simulador próprio, não é o jogo)", font=FONT_S, fill=(140, 130, 150))
    return img.convert("RGB")

if __name__ == "__main__":
    data = json.load(open(sys.argv[1])); out = sys.argv[2]; title = sys.argv[3] if len(sys.argv) > 3 else f"Ritual: {data['rank']}"
    C = data["center"]; tgt = (C["x"], C["y"] + 1.2, C["z"] + 0.6)
    still = render(data, int(data["len"] * 0.85), Cam((C["x"] + 9.5, C["y"] + 7.5, C["z"] - 9.5), tgt), title)
    still.save(out + ".png")
    frames = []
    for T in range(2, data["len"] + 56, 3):
        ang = math.radians(-45 + 50 * T / (data["len"] + 56))
        cam = Cam((C["x"] + 13 * math.sin(ang), C["y"] + 6.5, C["z"] - 13 * math.cos(ang)), tgt)
        frames.append(render(data, T, cam, title))
    frames[0].save(out + ".gif", save_all=True, append_images=frames[1:], duration=66, loop=0)
    print("ok:", out + ".png", out + ".gif", len(frames), "quadros")
