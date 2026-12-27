# 8.31: prévia das magias do guia (pontos gravados por tools/sim/guiasim.mjs --rec): partículas com o Molang e as texturas reais (spell_cine_preview.py)
# + CORPOS 3D etheria:vfx_g_* (malha, textura e animação reais) em perspectiva. Não é captura do jogo: sem luz, sem oclusão entre partícula e modelo.
# Uso: python3 tools/guia_preview.py pontos.json saida.png [ids]          folha com 4 quadros por magia
#      python3 tools/guia_preview.py pontos.json saida.mp4 [ids]          vídeo com todas em sequência
import ctypes, json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "dmesh")]
import spell_cine_preview as SP
from render import Rig, lib, fp, LIGHT
from molang_eval import compile_molang, num
RP = SP.RP; GEO = {}; RIG = {}
for f in os.listdir(os.path.join(RP, "models/entity")):
    if f.startswith("etheria_gfx_"):
        for g in json.load(open(os.path.join(RP, "models/entity", f)))["minecraft:geometry"]: GEO[g["description"]["identifier"]] = {"minecraft:geometry": [g]}
ANIM = json.load(open(os.path.join(RP, "animations/etheria_gfx.animation.json")))["animations"]; CM = {}
def mol(e, q):
    if isinstance(e, (int, float)): return float(e)
    e = e.replace("query.property('etheria:sz')", "query.sz").replace("query.property('etheria:pt')", "query.pt")
    if e not in CM: CM[e] = compile_molang(e)
    return num(CM[e](dict(q, variable={})))
def rig(name):
    if name not in RIG:
        d = json.load(open(os.path.join(RP, f"entity/{name}.entity.json")))["minecraft:client_entity"]["description"]; tex = Image.open(os.path.join(RP, d["textures"]["default"] + ".png"))
        RIG[name] = (Rig(GEO[d["geometry"]["default"]], tex), ANIM[d["animations"]["live"]]["bones"], d["materials"]["default"], tex)
    return RIG[name]
def pose(bones, q):
    out = {}
    for b, c in bones.items():
        v = lambda k, z: np.array([mol(x, q) for x in c[k]] if isinstance(c.get(k), list) else [mol(c[k], q)] * 3 if k in c else z, float)
        out[b] = (v("rotation", [0, 0, 0]), v("position", [0, 0, 0]), v("scale", [1, 1, 1]))
    return out
def state(b, t):
    pos, yw, sz, pt, dead = None, 0.0, 1.0, 0.0, False
    for e in b["trk"]:
        if e[0] > t: break
        if e[1] == "p": pos = e[2]; yw = e[3] if len(e) > 3 and e[3] is not None else yw
        elif e[1] == "x": dead = True
        elif e[1] == "etheria:sz": sz = e[2]
        elif e[1] == "etheria:pt": pt = e[2]
    return pos, yw, sz, pt, dead
def bodies(acc, V, sc, t):
    H, W = acc.shape[:2]; zb = np.full((H, W), -1e9, np.float32); col = np.ascontiguousarray(acc.astype(np.float32))
    for b in sc["bod"]:
        if b["t0"] > t or not b["id"].startswith("etheria:vfx_g_"): continue
        pos, yw, sz, pt, dead = state(b, t); pos = pos or b.get("at")
        if dead or pos is None or sz <= 0.01: continue
        R, an, mat, _ = rig(b["id"].split(":")[1]); q = {"sz": sz, "pt": pt, "life_time": max(0, (t - b["t0"]) / 20), "anim_time": (t - b["t0"]) / 20}
        P, N = R.world(pose(an, q)); a = math.radians(yw); f = np.array([-math.sin(a), 0, math.cos(a)]); r = np.array([math.cos(a), 0, math.sin(a)]); u = np.array([0, 1.0, 0])
        M = np.array([r, u, -f]); Q = P / 16 @ M + np.array([pos["x"], pos["y"], pos["z"]]); Nn = N @ M; D = Q - V.p; z = D @ V.f; ok = (z > 0.2).all(1)
        if not ok.any(): continue
        D, z, Nn, U = D[ok], z[ok], Nn[ok], R.U[ok]; v = np.zeros((len(D), 3, 8), np.float32)
        v[..., 0] = W / 2 + (D @ V.r) * V.fl / z; v[..., 1] = H / 2 - (D @ V.u) * V.fl / z; v[..., 2] = 100 / z; v[..., 3:5] = U; v[..., 5:8] = Nn
        em = "emissive" in mat; bl = "blend" in mat; od = np.argsort(v[..., 2].mean(1), kind="stable"); v = np.ascontiguousarray(v[od])
        tex = R.tex.copy() if em else R.tex
        if em: tex[..., 3] = (tex[..., 3] > 0.01) * 1.0   # alfa 0 = recortado; o resto é quanto brilha sozinho
        tex = np.ascontiguousarray(tex); mo = np.full(len(v), 1 if bl else 2 if em else 0, np.uint8); TH, TW = tex.shape[:2]
        for ph in (0, 1): lib().raster(len(v), fp(v), fp(mo), W, H, fp(col), fp(zb), TW, TH, fp(tex), fp(LIGHT), ph)
    return col
def frame(sc, t, W, H):
    ex = sc["exec"]; R = max(4.0, ex.get("radius", 4) or 4, (ex.get("width") or 0) / 2); R = max([R] + [1.9 * e[2] for b in sc["bod"] for e in b["trk"][:3] if e[1] == "etheria:sz" and "phantom" in b["id"]]); self_ = ex.get("self") or ex["kind"] in ("aoe_self", "buff", "heal", "cone", "convert", "glide", "summon", "float", "teleport") or ex.get("shape") == "ring"
    cz = 1.5 if self_ else 4.6; k = 0.52 + min(R, 11) * 0.085; cam = (-7.4 * k - 1.0, 64 + 3.0 * k + 1.0, cz - 5.0 * k); V = SP.View(cam, (0.3, 65.4 + R * 0.1, cz + 0.6), W, H)
    img = SP.background(V); fig = [((0, 64, 0), (0, 0, 1), [(0.85, 0.7, 0.55), (0.18, 0.22, 0.55), (0.15, 0.15, 0.3)])] + [((e["at"]["x"], 64, e["at"]["z"]), (0, 0, -1), [(0.35, 0.6, 0.3), (0.2, 0.45, 0.45), (0.25, 0.2, 0.45)] if "zombie" in e["type"] else [(0.8, 0.65, 0.5), (0.5, 0.2, 0.2), (0.25, 0.15, 0.15)]) for e in sc["ents"]]
    for p, l, c in sorted(fig, key=lambda g: -(g[0][0] - cam[0]) ** 2 - (g[0][2] - cam[2]) ** 2): img = SP.figure(V, img, p, l, c)
    acc = bodies(img * 1.0, V, sc, t).astype(np.float32); SP.draw_particles(acc, V, sc, t, 140)
    return Image.fromarray((np.clip(acc, 0, 1) * 255).astype(np.uint8))
def live(sc, t): return sum(p["n"] for p in sc["pts"] if p["t"] <= t < p["t"] + p["life"] * 20)
def main():
    sc = json.load(open(sys.argv[1])); out = sys.argv[2]; only = sys.argv[3].split(",") if len(sys.argv) > 3 else None
    if only: sc = [s for s in sc if s["id"] in only]
    B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"; F = ImageFont.truetype(B, 13) if os.path.exists(B) else ImageFont.load_default(); F2 = ImageFont.truetype(B, 22) if os.path.exists(B) else F
    if out.endswith(".png"):
        W, H = 336, 210; im = Image.new("RGB", (W * 4, H * len(sc)), (10, 10, 14)); d = ImageDraw.Draw(im)
        for j, s in enumerate(sc):
            w = s["wind"]; T = s["t"]; post = [t for t in range(w + 1, T, 2)]; pk = max(post, key=lambda t: live(s, t)) if post else w; ts = [max(1, int(w * 0.75)), w + 4, min(T - 1, max(pk, w + 9)), min(T - 1, max(pk, w + 9) + 16)]
            for i, t in enumerate(ts): im.paste(frame(s, t, W, H), (i * W, j * H)); d.text((i * W + 6, j * H + 4), f'{s["name"] + "  " if i == 0 else ""}t={t}', fill=(255, 235, 170), font=F)
        im.save(out); print("ok", out, im.size); return
    W, H = 854, 480; pr = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "20", "-i", "-", "-c:v", "libx264", "-crf", "25", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "faststart", out], stdin=subprocess.PIPE)
    for s in sc:
        last = max([p["t"] + p["life"] * 20 for p in s["pts"]] or [30]); T = int(min(last + 4, s["wind"] + 74, s["t"]))
        for t in range(0, T, 1 if T < 50 else 2):
            im = frame(s, t, W, H); d = ImageDraw.Draw(im); d.text((18, 14), s["name"], fill=(255, 235, 170), font=F2); d.text((18, H - 24), "prévia do simulador, não é captura do jogo", fill=(170, 170, 185), font=F); pr.stdin.write(im.tobytes()); T >= 50 and pr.stdin.write(im.tobytes())
    pr.stdin.close(); pr.wait(); print("ok", out)
if __name__ == "__main__": main()
