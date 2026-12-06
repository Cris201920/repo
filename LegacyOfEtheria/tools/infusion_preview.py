# Prévia das INFUSÕES de espada a partir das chamadas gravadas por tools/sim/infbench.mjs (--json).
# Avalia o Molang dos próprios JSON RP/particles/inf_*.json (vida, posição paramétrica, tamanho, quadro do atlas, cor, direção) e desenha cada
# partícula como quadro texturizado do atlas etheria_infusion.png (billboard "lookat_direction"; tamanho do Bedrock = meia largura),
# material blend (mistura) ou add (aditivo). Jogador/alvo/espada são caixas simples. NÃO é o renderizador do jogo.
# Uso: python3 tools/infusion_preview.py bench.json pasta_saida [--gif id,id,...]
import json, math, os, sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from molang_eval import compile_molang, num

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PART = os.path.join(ROOT, "LegacyOfEtheria_RP", "particles")
ATLAS = Image.open(os.path.join(ROOT, "LegacyOfEtheria_RP", "textures", "particle", "etheria_infusion.png")).convert("RGBA")
FONT = None
for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
    if os.path.exists(f): FONT = f; break
def font(n): return ImageFont.truetype(FONT, n) if FONT else ImageFont.load_default()

EMI = {}
def C(e): return compile_molang(e) if not isinstance(e, (int, float)) else (lambda ctx, v=e: float(v))
def emitter(pid):
    if pid in EMI: return EMI[pid]
    pe = json.load(open(os.path.join(PART, pid.split(":")[1] + ".json")))["particle_effect"]; c = pe["components"]
    bb = c["minecraft:particle_appearance_billboard"]
    e = {"add": pe["description"]["basic_render_parameters"]["material"] == "particles_add",
         "n": C(c["minecraft:emitter_rate_instant"]["num_particles"]), "life": C(c["minecraft:particle_lifetime_expression"]["max_lifetime"]),
         "pos": [C(x) for x in c["minecraft:particle_motion_parametric"]["relative_position"]], "size": [C(x) for x in bb["size"]],
         "dir": [C(x) for x in bb["direction"]["custom_direction"]], "uv": [C(x) for x in bb["uv"]["uv"]], "uvs": bb["uv"]["uv_size"],
         "col": [C(x) for x in c["minecraft:particle_appearance_tinting"]["color"]]}
    EMI[pid] = e; return e

class Cam:
    def __init__(s, eye, at, W, H, fov=50):
        s.e = np.array(eye, float); f = np.array(at, float) - s.e; s.f = f / np.linalg.norm(f)
        s.r = np.cross(s.f, [0, 1, 0]); s.r /= np.linalg.norm(s.r); s.u = np.cross(s.r, s.f); s.W, s.H = W, H; s.k = H / (2 * math.tan(math.radians(fov) / 2))
    def p(s, q):
        d = np.array(q, float) - s.e; z = d @ s.f
        if z < 0.05: return None
        return (s.W / 2 + (d @ s.r) * s.k / z, s.H / 2 - (d @ s.u) * s.k / z, z)

def sky(W, H):
    y = np.linspace(0, 1, H)[:, None, None]
    top, bot = np.array([0.05, 0.06, 0.12]), np.array([0.16, 0.17, 0.24])
    return np.broadcast_to(top * (1 - y) + bot * y, (H, W, 3)).copy()
def draw_ground(img, cam):
    d = ImageDraw.Draw(img, "RGBA")
    for g in range(-8, 14):
        for a, b in (((g, 64, -6), (g, 64, 12)), ((-8, 64, g), (12, 64, g))):
            pts = [cam.p((a[0] + (b[0] - a[0]) * t / 20, 64, a[2] + (b[2] - a[2]) * t / 20)) for t in range(21)]
            pts = [(x, y) for q in pts if q for x, y, _ in [q]]
            if len(pts) > 1: d.line(pts, fill=(90, 110, 90, 90), width=1)
def box(cam, c, sz, col):
    x0, y0, z0 = c[0] - sz[0] / 2, c[1] - sz[1] / 2, c[2] - sz[2] / 2; x1, y1, z1 = x0 + sz[0], y0 + sz[1], z0 + sz[2]
    faces = [((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (0, 0, -1)), ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (0, 0, 1)),
             ((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), (-1, 0, 0)), ((x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0), (1, 0, 0)),
             ((x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1), (0, 1, 0)), ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (0, -1, 0))]
    out = []
    for f in faces:
        n = np.array(f[4]); ctr = np.mean(f[:4], axis=0)
        if (ctr - cam.e) @ n >= 0: continue
        pts = [cam.p(q) for q in f[:4]]
        if None in pts: continue
        sh = 0.55 + 0.45 * max(0, n @ np.array([0.3, 0.85, -0.4]))
        out.append((np.mean([q[2] for q in pts]), [(q[0], q[1]) for q in pts], tuple(int(v * sh) for v in col)))
    return out
def figure(cam, base, facing, skin, shirt, pants, sword=None):
    F = np.array(facing, float); R = np.array([-F[2], 0, F[0]]); B = np.array(base, float)
    def at(r, y, f): return B + R * r + np.array([0, y, 0]) + F * f
    polys = []
    for r in (-0.125, 0.125): polys += box(cam, at(r, 0.375, 0), (0.25, 0.75, 0.25), pants)
    polys += box(cam, at(0, 1.125, 0), (0.5, 0.75, 0.25), shirt); polys += box(cam, at(0, 1.75, 0), (0.5, 0.5, 0.5), skin)
    polys += box(cam, at(-0.375, 1.125, 0), (0.25, 0.75, 0.25), skin)
    polys += box(cam, at(0.375, 1.2, 0.18), (0.25, 0.25, 0.6) if facing[2] else (0.6, 0.25, 0.25), skin) if sword else box(cam, at(0.375, 1.125, 0), (0.25, 0.75, 0.25), skin)
    return polys
def blade_poly(cam, hand, tip):
    a, b = cam.p(hand), cam.p(tip)
    if not a or not b: return []
    dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1; nx, ny = -dy / L, dx / L; w0 = 0.05 * cam.k / a[2]; w1 = 0.02 * cam.k / b[2]
    g = 0.16 * cam.k / a[2]; gx, gy = a[0] + dx * 0.1, a[1] + dy * 0.1
    return [((a[2] + b[2]) / 2 - 0.01, [(a[0] + nx * w0, a[1] + ny * w0), (b[0] + nx * w1, b[1] + ny * w1), (b[0] - nx * w1, b[1] - ny * w1), (a[0] - nx * w0, a[1] - ny * w0)], (200, 205, 220)),
            ((a[2]) - 0.02, [(gx + nx * g, gy + ny * g), (gx + nx * g + dx * 0.04, gy + ny * g + dy * 0.04), (gx - nx * g + dx * 0.04, gy - ny * g + dy * 0.04), (gx - nx * g, gy - ny * g)], (120, 90, 50))]

TILES = {}
def tile(u, v):
    k = (int(u), int(v))
    if k not in TILES: TILES[k] = ATLAS.crop((k[0], k[1], k[0] + 32, k[1] + 32))
    return TILES[k]
def particles(recs, T):
    out = []
    for ri, r in enumerate(recs):
        age0 = (T - r["t"]) / 20.0
        if age0 < 0: continue
        e = emitter(r["id"]); V = dict(r["vars"]); n = int(max(1, min(64, num(e["n"]({"variable": V})))))
        rng = random.Random(ri * 7919 + 13)
        for k in range(n):
            vv = dict(V); vv.update({"particle_random_%d" % i: rng.random() for i in range(1, 5)}); ctx = {"variable": vv}
            life = num(e["life"](ctx))
            if age0 > life: continue
            vv["particle_age"] = age0; vv["particle_lifetime"] = life
            try:
                q = [r["pos"]["x"] + num(e["pos"][0](ctx)), r["pos"]["y"] + num(e["pos"][1](ctx)), r["pos"]["z"] + num(e["pos"][2](ctx))]
                sx, sy = num(e["size"][0](ctx)), num(e["size"][1](ctx)); col = [num(f(ctx)) for f in e["col"]]
                d = [num(f(ctx)) for f in e["dir"]]; uv = (num(e["uv"][0](ctx)), num(e["uv"][1](ctx)))
            except Exception as ex:
                print("molang", ex); continue
            if col[3] <= 0.01 or sx <= 0.001: continue
            out.append((q, sx, sy, col, d, uv, e["add"]))
    return out
def render(recs, T, cam, scene=True, label=None):
    W, H = cam.W, cam.H
    base = Image.fromarray((sky(W, H) * 255).astype(np.uint8)).convert("RGBA")
    if scene:
        draw_ground(base, cam)
        polys = figure(cam, (0.5, 64, 0.5), (0, 0, 1), (200, 150, 120), (40, 90, 160), (50, 50, 110), sword=True)
        polys += figure(cam, (0.5, 64, 2.9), (0, 0, -1), (90, 140, 90), (40, 120, 120), (60, 50, 120))
        hand = (0.5 - 0.36, 64.72, 0.72); tip = (hand[0], hand[1] + 0.57 * 1.05, hand[2] + 0.82 * 1.05)
        polys += blade_poly(cam, hand, tip)
        d = ImageDraw.Draw(base)
        for z, pts, col in sorted(polys, key=lambda x: -x[0]): d.polygon(pts, fill=col + (255,), outline=(20, 20, 25, 255))
    acc = np.asarray(base).astype(np.float32)[..., :3] / 255
    ps = []
    for q, sx, sy, col, d, uv, add in particles(recs, T):
        pp = cam.p(q)
        if not pp: continue
        ps.append((pp, q, sx, sy, col, d, uv, add))
    ps.sort(key=lambda x: -x[0][2])
    for pp, q, sx, sy, col, d, uv, add in ps:
        X, Y, z = pp; w, h = max(1, int(round(2 * sx * cam.k / z))), max(1, int(round(2 * sy * cam.k / z)))
        if w > 3 * W or h > 3 * H: continue
        dn = math.sqrt(sum(x * x for x in d)) or 1; q2 = cam.p([q[i] + d[i] / dn * 0.05 for i in range(3)])
        ang = 0.0
        if q2:
            vx, vy = q2[0] - X, q2[1] - Y
            if abs(vx) + abs(vy) > 1e-4: ang = math.degrees(math.atan2(vx, -vy))   # topo do quadro aponta para a direção
        spr = tile(*uv).resize((w, h), Image.BILINEAR).rotate(-ang, expand=True, resample=Image.BILINEAR)
        a = np.asarray(spr).astype(np.float32) / 255
        sh, sw = a.shape[:2]; x0, y0 = int(X - sw / 2), int(Y - sh / 2)
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + sw), min(H, y0 + sh)
        if xa >= xb or ya >= yb: continue
        s = a[ya - y0:yb - y0, xa - x0:xb - x0]; rgb = s[..., :3] * np.array(col[:3], np.float32); al = s[..., 3:4] * min(1.0, col[3])
        dst = acc[ya:yb, xa:xb]
        if add: dst += rgb * al
        else: dst[:] = dst * (1 - al) + rgb * al
    img = Image.fromarray((np.clip(acc, 0, 1) * 255).astype(np.uint8))
    if label:
        d = ImageDraw.Draw(img); d.rectangle([0, 0, W, 22], fill=(0, 0, 0)); d.text((6, 3), label, font=font(14), fill=(235, 235, 245))
    return img

# câmeras: lâmina (perto), golpe (de lado, vê jogador e alvo), impacto (perto do alvo)
def cams(W=360, H=300):
    return {"blade": Cam((-1.75, 65.35, -0.15), (0.12, 65.05, 1.0), W, H, 46),
            "swing": Cam((-4.6, 66.4, -0.6), (0.4, 65.0, 1.5), W, H, 52),
            "impact": Cam((-3.3, 65.9, 0.4), (0.45, 65.1, 2.2), W, H, 52)}
PANELS = [("blade", 19, "a) aura na lâmina"), ("swing", 24.5, "b) rastro do golpe"), ("impact", 27, "c) impacto")]

def main():
    bench, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    gif = sys.argv[sys.argv.index("--gif") + 1].split(",") if "--gif" in sys.argv else []
    data = json.load(open(bench))["styles"]; CM = cams(); sheet_rows = []
    for iid, S in data.items():
        recs = S["recs"]; ims = [render(recs, T, CM[k], label=lab) for k, T, lab in PANELS]
        W = sum(i.width for i in ims) + 8 * (len(ims) + 1); H = ims[0].height + 46
        card = Image.new("RGB", (W, H), (14, 14, 20)); d = ImageDraw.Draw(card)
        d.text((10, 8), f"{S['name']}  ({iid} · estilo {S['vis']})", font=font(20), fill=(240, 220, 255))
        x = 8
        for im in ims: card.paste(im, (x, 38)); x += im.width + 8
        p = os.path.join(out, f"inf_{iid}.png"); card.save(p); sheet_rows.append(card); print(p)
    # folha com todas (2 colunas)
    cw, ch = sheet_rows[0].size; cols = 2; rows = (len(sheet_rows) + 1) // 2
    sheet = Image.new("RGB", (cw * cols, ch * rows), (8, 8, 12))
    for i, c in enumerate(sheet_rows): sheet.paste(c, ((i % cols) * cw, (i // cols) * ch))
    p = os.path.join(out, "infusoes_todas.png"); sheet.save(p); print(p)
    small = sheet.resize((sheet.width // 2, sheet.height // 2), Image.LANCZOS); small.save(os.path.join(out, "infusoes_todas_reduzida.png"))
    for iid in gif:
        if iid not in data: continue
        recs = data[iid]["recs"]; cam = Cam((-4.2, 66.3, -0.4), (0.4, 65.0, 1.6), 480, 360, 52); fr = []
        for k in range(0, 96):
            T = 4 + k * 0.5   # meio tick por quadro (20 ticks = 2 s de idle, golpe no tick 20, golpe pesado no 60 sem mana)
            fr.append(render(recs, T, cam, label=f"{data[iid]['name']}  t={T / 20:.2f}s").convert("P", palette=Image.ADAPTIVE, colors=255))
        p = os.path.join(out, f"inf_{iid}.gif"); fr[0].save(p, save_all=True, append_images=fr[1:], duration=50, loop=0); print(p)

if __name__ == "__main__":
    main()
