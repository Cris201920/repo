# Prévia das magias (antes x depois) a partir dos pontos gravados por tools/sim/spellbench.mjs --pts (1 magia por elemento).
# Simula cada emissor: os hq_* avaliando o Molang dos próprios JSON (posição, tamanho, cor, vida) e os antigos (mote/streak/disc/fx_*) de forma aproximada.
# Projeção 3D simples, partículas como manchas suaves (aditivas para brilho). NÃO é o renderizador do jogo: serve para comparar forma, tamanho e densidade.
# Uso: python3 tools/spell_preview.py antes_pts.json depois_pts.json saida.png
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from molang_eval import compile_molang, num

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PART = os.path.join(ROOT, "LegacyOfEtheria_RP", "particles")
EMI, CACHE = {}, {}
def emitter(pid):
    if pid in EMI: return EMI[pid]
    f = os.path.join(PART, pid.split(":")[1] + ".json"); e = None
    if os.path.exists(f):
        pe = json.load(open(f))["particle_effect"]; c = pe["components"]
        e = {"mat": pe["description"]["basic_render_parameters"]["material"], "c": c}
    EMI[pid] = e; return e
def C(expr):
    if isinstance(expr, (int, float)): return lambda ctx, v=expr: v
    if expr not in CACHE: CACHE[expr] = compile_molang(expr)
    f = CACHE[expr]; return lambda ctx: num(f(ctx))

W, H = 300, 220
YAW, PITCH = math.radians(38), math.radians(18)
def proj(p, cam):
    x, y, z = p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]
    xr = z * math.cos(YAW) + x * math.sin(YAW); zr = x * math.cos(YAW) - z * math.sin(YAW)
    yr = y * math.cos(PITCH) + zr * math.sin(PITCH)
    s = 15.5
    return W * 0.2 + xr * s, H * 0.68 - yr * s, s

def splat(acc, alp, x, y, r, col, a, add):
    r = max(0.8, r); x0, x1, y0, y1 = int(x - r * 2), int(x + r * 2) + 1, int(y - r * 2), int(y + r * 2) + 1
    if x1 < 0 or y1 < 0 or x0 >= W or y0 >= H: return
    xs = np.arange(max(0, x0), min(W, x1)); ys = np.arange(max(0, y0), min(H, y1))
    if not len(xs) or not len(ys): return
    gx, gy = np.meshgrid(xs, ys); k = np.exp(-(((gx - x) ** 2 + (gy - y) ** 2) / (r * r))) * a
    sl = (slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1))
    if add:
        acc[sl] += k[..., None] * np.array(col)
    else:   # mistura normal (fumaça, rocha)
        acc[sl] = acc[sl] * (1 - k[..., None]) + k[..., None] * np.array(col)
        alp[sl] = np.maximum(alp[sl], k)

def ellipse(acc, cx, cy, rad, s, col, a):
    for i in range(48):
        t = i / 48 * 2 * math.pi
        x, z = math.cos(t) * rad, math.sin(t) * rad
        xr = z * math.cos(YAW) + x * math.sin(YAW); zr = x * math.cos(YAW) - z * math.sin(YAW)
        splat(acc, None, cx + xr * s, cy - zr * math.sin(PITCH) * s, 1.3, col, a, True)

def render(rec, tsnap, cam):
    acc = np.zeros((H, W, 3), np.float32); acc[:] = (0.07, 0.07, 0.11); alp = np.zeros((H, W), np.float32)
    rng = random.Random(7)
    # chão
    for gx in range(-6, 22, 2):
        a, b = proj((gx, 64, -6), cam), proj((gx, 64, 22), cam)
        for k in range(30): t = k / 29; splat(acc, alp, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.6, (0.25, 0.25, 0.3), 0.25, True)
    for p in rec["pts"]:
        if p.get("ent"): continue
        age = (tsnap - p["t"]) / 20
        if age < 0: continue
        pid, V, pos = p["id"], p["vars"], p["pos"]
        e = emitter(pid)
        if pid.startswith("etheria:hq_") and e:
            c = e["c"]; ctx0 = {"variable": dict(V)}
            life = C(c["minecraft:particle_lifetime_expression"]["max_lifetime"])(ctx0)
            if age > life: continue
            mp = c.get("minecraft:particle_motion_parametric", {}).get("relative_position", [0, 0, 0])
            bbc = c["minecraft:particle_appearance_billboard"]; tint = c["minecraft:particle_appearance_tinting"]["color"]
            flat = bbc["facing_camera_mode"].startswith("emitter_transform")
            ld = bbc["facing_camera_mode"] == "lookat_direction"
            fp = [C(x) for x in mp]; fs = C(bbc["size"][0]); fl = C(bbc["size"][1]); fc = [C(x) for x in tint]
            fd = [C(x) for x in bbc["direction"]["custom_direction"]] if ld else None
            n = min(p["n"], 70)
            for _ in range(max(1, n)):
                vv = dict(V); vv.update({"particle_random_1": rng.random(), "particle_random_2": rng.random(), "particle_random_3": rng.random(), "particle_random_4": rng.random(), "particle_age": age, "particle_lifetime": life})
                ctx = {"variable": vv}
                try:
                    q = (pos["x"] + fp[0](ctx), pos["y"] + fp[1](ctx), pos["z"] + fp[2](ctx)); sz = fs(ctx); col = [fc[i](ctx) for i in range(3)]; a = fc[3](ctx)
                except Exception: continue
                if a <= 0.02 or sz <= 0.01: continue
                X, Y, s = proj(q, cam)
                a = min(1, a)
                if flat: ellipse(acc, X, Y, sz * 0.5, s, col, a * 0.35)
                elif ld:   # quadro esticado: desenha como traço ao longo da direção
                    try: dv = [f(ctx) for f in fd]; L = fl(ctx)
                    except Exception: continue
                    m = math.sqrt(sum(x * x for x in dv)) or 1
                    for kk in range(6):
                        t = kk / 5 - 0.5; X2, Y2, _ = proj((q[0] + dv[0] / m * L * t, q[1] + dv[1] / m * L * t, q[2] + dv[2] / m * L * t), cam)
                        splat(acc, alp, X2, Y2, max(0.8, sz * s * 0.3), col, a * 0.45, True)
                else: splat(acc, alp, X, Y, sz * s * 0.45, col, a * (0.55 if e["mat"] == "particles_add" else 0.7), e["mat"] == "particles_add")
        else:
            life = V.get("life", p.get("life", 0.6)) or 0.6
            if age > life: continue
            col = (V.get("r", 1), V.get("g", 1), V.get("b", 1)) if "r" in V else (1, 0.9, 0.8)
            a = V.get("a", 0.9) * (1 - (age / life) ** 2)
            if pid in ("etheria:disc", "etheria:layer", "etheria:tx_magic_circle"):
                X, Y, s = proj((pos["x"], pos["y"], pos["z"]), cam); ellipse(acc, X, Y, V.get("size", 3) * 0.5, s, col, a * 0.35); continue
            if pid == "etheria:streak":
                L = V.get("sy", 1); d = (V.get("dx", 0), V.get("dy", 1), V.get("dz", 0))
                for k in range(8):
                    t = k / 7 - 0.5; X, Y, s = proj((pos["x"] + d[0] * L * t, pos["y"] + d[1] * L * t, pos["z"] + d[2] * L * t), cam); splat(acc, alp, X, Y, max(1, V.get("sx", 0.1) * s * 0.4), col, a * 0.5, True)
                continue
            d, spd = (V.get("dx", 0), V.get("dy", 0), V.get("dz", 0)), V.get("spd", 0)
            acc_ = (V.get("ax", 0), V.get("ay", 0), V.get("az", 0))
            q = [pos[k] + d[i] * spd * age * 0.7 + 0.5 * acc_[i] * age * age for i, k in enumerate("xyz")]
            X, Y, s = proj(q, cam)
            sz = min(1.2, V.get("size", 0.3)) if "size" in V else 0.5
            splat(acc, alp, X, Y, sz * s * 0.45, col, a * 0.55, True)
    img = np.clip(acc, 0, 1); img = 1 - np.exp(-img * 1.6)   # tone map simples
    return Image.fromarray((img * 255).astype(np.uint8), "RGB")

def times(rec):
    ts = sorted({p["t"] for p in rec["pts"]})
    hq = [p for p in rec["pts"] if p["id"].startswith("etheria:hq_")]
    imp = min([p["t"] for p in hq if p["id"] in ("etheria:hq_flat", "etheria:hq_mark") and p["t"] > 1] or [ts[len(ts) // 2]])
    rel = min([p["t"] for p in hq if p["id"] in ("etheria:hq_flight", "etheria:hq_line", "etheria:hq_circlef") and p["t"] <= imp] or [max(1, imp - 1)])
    return [max(1, rel - 2), rel + max(1, (imp - rel) // 2), imp + 3]

def main():
    before, after_, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
    bmap = {r["id"]: r for r in before}
    rows = [r for r in after_ if r["id"] in bmap]
    LW = 170; img = Image.new("RGB", (LW + 6 * W, 40 + len(rows) * H), (14, 14, 20)); d = ImageDraw.Draw(img)
    try: font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 15); small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 12)
    except Exception: font = small = ImageFont.load_default()
    heads = ["ANTES conjuração", "ANTES voo", "ANTES impacto", "DEPOIS conjuração", "DEPOIS voo", "DEPOIS impacto"]
    for i, h in enumerate(heads): d.text((LW + i * W + 8, 12), h, fill=(255, 220, 140) if i >= 3 else (170, 170, 190), font=font)
    for j, r in enumerate(rows):
        tt = times(r); cam = (0, 64, 0)
        y0 = 40 + j * H
        d.text((8, y0 + 8), r["id"], fill=(255, 255, 255), font=font); d.text((8, y0 + 30), f'{r["kind"]} · {r["rar"]}', fill=(170, 170, 190), font=small)
        d.text((8, y0 + 48), f't = {tt[0]}/{tt[1]}/{tt[2]} ticks', fill=(120, 120, 140), font=small)
        for k, t in enumerate(tt):
            img.paste(render(bmap[r["id"]], t, cam), (LW + k * W, y0))
            img.paste(render(r, t, cam), (LW + (3 + k) * W, y0))
        d.line([(LW + 3 * W, y0), (LW + 3 * W, y0 + H)], fill=(255, 200, 100), width=2)
    d.text((8, img.height - 16), "Prévia aproximada (simulação dos emissores, projeção 3D simples) - não é captura do jogo.", fill=(120, 120, 140), font=small)
    img.save(out, optimize=True); print("ok", out, img.size)

if __name__ == "__main__":
    main()
