# Prévia (simulador) das TRANSFORMAÇÕES da raça Fera: renderiza as geometrias/animações reais geradas por tools/beast_species.py
# com o renderizador de tools/dragon_render.py (+ escala de osso, chaves de animação e brilho do material emissive_alpha).
# Saídas em <dir>: <esp>_sequencia.png (humanoide -> parcial -> híbrida -> completa -> evoluída -> desperta), <esp>_transformacao.mp4
# (humanoide->híbrida, híbrida->completa, despertar, retorno) e <esp>_locomocao.mp4 (parado, andar, correr, salto, ataque; chão andando
# na velocidade real para conferir se o pé desliza). O balanço das pernas imita a animação vanilla (pela distância percorrida).
# Os efeitos de partícula do script são desenhados de forma APROXIMADA (círculos 2D) só para mostrar o tempo; não é o jogo.
# Uso: python3 tools/beast_preview.py <dir> [lobo|tigre|leao ...]
import json, math, os, sys, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont
FONT = ImageFont.truetype("/usr/share/fonts/opentype/unifont/unifont.otf", 16)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import beast_species as BS
from dragon_render import Rig
from dragon_kit import M_bed
from molang_eval import compile_molang, num

ANIM = os.path.join(BS.RP, "animations")
NAMES = {"leao": "Leão (Carrion)", "lobo": "Lobo (Lobo-Guerreiro/Licantropo)", "tigre": "Tigre (Caçador/Predador)"}
FORMN = {"fera": "híbrida (Forma Fera)", "rei": "completa (Rei Besta)", "real": "desperta (Besta Real)"}

class BRig(Rig):
    def __init__(self, geo, tex):
        t = np.asarray(tex.convert("RGBA")).copy(); self.emit = (t[:, :, 3] == 0).astype(np.float32); t[:, :, 3] = 255
        super().__init__(geo, Image.fromarray(t, "RGBA"))
        self.tex = np.concatenate([self.tex[:, :, :3], self.emit[:, :, None]], 2)     # canal 4 = brilho (não há recorte nas feras)
    def matrices(self, pose):
        W = {}
        for n in self.order:
            b = self.bones[n]; pv = np.array(b.get("pivot", [0, 0, 0]), float)
            rot = np.array(b.get("rotation", [0, 0, 0]), float); pos = np.zeros(3); sc = np.ones(3)
            if n in pose: r, p, s = pose[n]; rot = rot + r; pos = pos + p; sc = sc * s
            R = M_bed(*rot) @ np.diag(sc)
            L = np.eye(4); L[:3, :3] = R; L[:3, 3] = pv + pos - R @ pv
            par = b.get("parent"); W[n] = W[par] @ L if par in W else L
        return W
    @staticmethod
    def _tri(col, zb, x, y, z, uv, br, tex, TW, TH, blend):
        S = col.shape[0]
        x0, x1 = int(max(0, math.floor(x.min()))), int(min(S - 1, math.ceil(x.max()))); y0, y1 = int(max(0, math.floor(y.min()))), int(min(S - 1, math.ceil(y.max())))
        if x0 > x1 or y0 > y1: return
        den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(den) < 1e-9: return
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        w0 = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / den; w1 = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / den; w2 = 1 - w0 - w1
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not m.any(): return
        zz = w0 * z[0] + w1 * z[1] + w2 * z[2]; sub = zb[y0:y1 + 1, x0:x1 + 1]; m &= zz > sub
        if not m.any(): return
        u = w0 * uv[0, 0] + w1 * uv[1, 0] + w2 * uv[2, 0]; v = w0 * uv[0, 1] + w1 * uv[1, 1] + w2 * uv[2, 1]
        t = tex[np.clip(np.floor(v).astype(int), 0, TH - 1), np.clip(np.floor(u).astype(int), 0, TW - 1)]
        e = t[..., 3:4]; c = t[..., :3] * (br + (1.25 - br) * e)
        col[y0:y1 + 1, x0:x1 + 1][m] = c[m]; sub[m] = zz[m]

# ---------------------------------------------------------------- animações (chaves + Molang)
def load_all():
    A = {}
    for fn in ("etheria_beastform.animation.json", "etheria_beastform_gait.animation.json", "etheria_beastform_tr.animation.json"):
        A.update(json.load(open(os.path.join(ANIM, fn)))["animations"])
    return A
CACHE = {}
def ev(v, ctx):
    if isinstance(v, (int, float)): return float(v)
    if v not in CACHE: CACHE[v] = compile_molang(v)
    return float(num(CACHE[v](ctx)))
def chan(val, ctx, t):
    if isinstance(val, dict):   # chaves de tempo: interpolação linear
        ks = sorted((float(k), v) for k, v in val.items())
        if t <= ks[0][0]: v = ks[0][1]
        elif t >= ks[-1][0]: v = ks[-1][1]
        else:
            for (t0, a), (t1, b) in zip(ks, ks[1:]):
                if t0 <= t <= t1:
                    f = (t - t0) / (t1 - t0) if t1 > t0 else 1; a = np.array([ev(x, ctx) for x in a]); b = np.array([ev(x, ctx) for x in b]); return a + (b - a) * f
        return np.array([ev(x, ctx) for x in v])
    if isinstance(val, list): return np.array([ev(x, ctx) for x in val])
    x = ev(val, ctx); return np.array([x, x, x])
def pose(A, active, ctx):
    """active: lista de (nome_animação, anim_time). rotação/posição somam, escala multiplica (como no jogo)."""
    P = {}
    for name, t in active:
        a = A[name]; L = a.get("animation_length", 1e9); tt = min(t, L) if a.get("loop") is not True else t
        c = dict(ctx); c["anim_time"] = tt
        for bn, ch in a["bones"].items():
            r, p, s = P.get(bn, (np.zeros(3), np.zeros(3), np.ones(3)))
            if "rotation" in ch: r = r + chan(ch["rotation"], c, tt)
            if "position" in ch: p = p + chan(ch["position"], c, tt)
            if "scale" in ch: s = s * chan(ch["scale"], c, tt)
            P[bn] = (r, p, s)
    return P
def vanilla(P, phase, S, air, attack=None):
    """balanço vanilla do jogador (move.legs/arms, pela distância percorrida) + golpe do braço direito"""
    a = math.cos(math.radians(phase)) * S * 57.3 * 1.4 * 0.62
    for bn, k in (("rightLeg", 1), ("leftLeg", -1), ("rightArm", -0.7), ("leftArm", 0.7)):
        r, p, s = P.get(bn, (np.zeros(3), np.zeros(3), np.ones(3))); P[bn] = (r + np.array([a * k, 0, 0]), p, s)
    if attack is not None:
        r, p, s = P.get("rightArm", (np.zeros(3), np.zeros(3), np.ones(3))); P["rightArm"] = (r + np.array([-math.sin(attack * math.pi) * 70, 0, 0]), p, s)
    return P

# ---------------------------------------------------------------- cena
FX = {"leao": [(255, 190, 70), (255, 90, 40)], "lobo": [(150, 200, 255), (230, 240, 255)], "tigre": [(255, 150, 40), (190, 110, 255)]}
def fx_overlay(im, sp, kind, t, L, M, rng):
    """efeitos APROXIMADOS (só para o tempo): energia subindo durante o surgimento, anéis na manifestação, fumaça no retorno."""
    d = ImageDraw.Draw(im, "RGBA"); W, H = im.size; cx, gy = W // 2, int(H * 0.86); c1, c2 = FX[sp]
    if kind in ("grow", "up", "evo", "wake"):
        n = int(24 + 40 * min(1, t / max(0.1, M)))
        for i in range(n if t < L - 0.2 else 6):
            a = rng.uniform(0, 6.28); r = rng.uniform(10, W * 0.32); y = gy - rng.uniform(0, H * 0.75) * min(1, t / max(0.2, M))
            x = cx + math.cos(a) * r * (1 - min(1, t / M) * 0.6); s = rng.uniform(2, 5); col = c1 if i % 2 else c2
            d.ellipse([x - s, y - s, x + s, y + s], fill=col + (150,))
        if M and M - 0.05 <= t <= M + 0.9:   # ondas de impacto (2 anéis) + flash
            k = (t - M + 0.05) / 0.95
            for j, rr in enumerate((k, max(0, k - 0.3))):
                if rr <= 0: continue
                rx, ry = W * 0.48 * rr, H * 0.06 * rr; d.ellipse([cx - rx, gy - ry, cx + rx, gy + ry], outline=(c1 if j == 0 else c2) + (int(230 * (1 - rr)),), width=5)
            if t < M + 0.15: d.rectangle([0, 0, W, H], fill=(255, 255, 255, int(80 * (1 - (t - M + 0.05) / 0.2))))
    elif kind in ("back", "tired"):
        for i in range(int(30 * (1 - t / L)) + 4):
            x = cx + rng.uniform(-W * 0.2, W * 0.2); y = gy - rng.uniform(0, H * 0.6); s = rng.uniform(4, 10)
            d.ellipse([x - s, y - s, x + s, y + s], fill=(200, 200, 210, 70))
def ground(im, off_px, pix_per_block):
    d = ImageDraw.Draw(im); W, H = im.size; gy = int(H * 0.86)
    d.rectangle([0, gy, W, H], fill=(58, 64, 52))
    step = pix_per_block
    x = (off_px % step) - step                 # o bicho olha para a esquerda: o chão corre para a direita
    while x < W: d.line([(x, gy), (x - 14, H)], fill=(84, 92, 74), width=3); x += step
    d.line([(0, gy), (W, gy)], fill=(96, 106, 86), width=2)

def setup(sp, form):
    out = BS.build_all.cache.get((sp, form)) if hasattr(BS.build_all, "cache") else None
    if out is None:
        if not hasattr(BS.build_all, "cache"): BS.build_all.cache = BS.build_all()
        out = BS.build_all.cache[(sp, form)]
    geo, tex = out[0], out[1]
    return BRig(geo, tex), BS.body_height(geo)

SIZE = 360
def frame(rig, h_px, sp, form, A, active, ctx, yaw=32, pitch=12, fxk=None, ground_off=None, lab=None, vphase=None, extra_scale=1.0):
    P = pose(A, active, ctx)
    if vphase is not None: P = vanilla(P, vphase[0], vphase[1], 1 - ctx["is_on_ground"], vphase[2])
    # escala da entidade (player.entity scripts.scale) -> todas as formas no mesmo enquadramento em blocos
    fac = BS.FACTOR[sp][form] * 30.0 / h_px; ppb = SIZE * 0.19                        # pixels por bloco no quadro
    scale = ppb / 16.0 * fac * extra_scale
    cy = (0.36 * SIZE) / scale                                                        # pé (y = 0 do modelo) na linha do chão (86% da altura)
    im = rig.render(P, yaw=yaw, pitch=pitch, size=SIZE, center=np.array([0, cy, 0]), scale=scale, bg=(40, 44, 56))
    if ground_off is not None:
        g = Image.new("RGB", im.size); ground(g, ground_off, ppb)
        a = np.asarray(im).astype(int); bg = np.all(np.abs(a - np.array([40, 44, 56])) < 3, axis=2); gy = int(SIZE * 0.86)
        mask = bg.copy(); mask[:gy] = False; a[mask] = np.asarray(g)[mask]; im = Image.fromarray(a.astype(np.uint8))
    if fxk: fx_overlay(im, sp, *fxk)
    if lab:
        d = ImageDraw.Draw(im); d.rectangle([0, 0, SIZE, 20], fill=(20, 22, 30)); d.text((6, 2), lab, fill=(235, 235, 240), font=FONT)
    return im

def ctx_of(sp, S=0.0, ground=1, sneak=0, tier=2, lord=0):
    return {"is_on_ground": ground, "is_sneaking": sneak, "modified_move_speed": S,
            "property": {"etheria:bsp": BS.SPECIES.index(sp), "etheria:tier": tier, "etheria:lord": lord}}

def sequence_png(sp, A, out):
    """humanoide -> parcial -> híbrida -> completa -> evoluída -> desperta (+ manifestação)"""
    rng = np.random.default_rng(5); ims = []
    r1, h1 = setup(sp, "fera"); r2, h2 = setup(sp, "rei"); r3, h3 = setup(sp, "real")
    gs = "animation.etheria.bform.gait_" + sp; life = "animation.etheria.bform.life"; G = "animation.etheria.bform.tr_grow"
    c = ctx_of(sp)
    steps = [(r1, h1, "fera", 0.0, "1 humanoide (t=0)"), (r1, h1, "fera", 0.95, "2 parcial: orelhas/garras"), (r1, h1, "fera", 1.45, "3 focinho/presas/cauda"),
             (r1, h1, "fera", 1.95, "4 manifestação de poder"), (r1, h1, "fera", 2.6, "5 híbrida (Forma Fera)"), (r2, h2, "rei", 9, "6 completa (Rei Besta)"),
             (r2, h2, "rei", 9, "7 evoluída (estágio 3+)"), (r3, h3, "real", 9, "8 desperta (Besta Real)")]
    for i, (rig, h, form, t, lab) in enumerate(steps):
        cc = ctx_of(sp, tier=3 if i >= 6 else 2)
        act = [(life, t), (gs, t)] + ([(G, t)] if t < 9 else [])
        ims.append(frame(rig, h, sp, form, A, act, cc, fxk=("grow", t, 2.6, 1.9, rng) if t < 9 else None, lab=lab, ground_off=0))
    W = Image.new("RGB", (SIZE * 4, SIZE * 2 + 26), (24, 26, 34))
    for i, im in enumerate(ims): W.paste(im, ((i % 4) * SIZE, 26 + (i // 4) * SIZE))
    ImageDraw.Draw(W).text((8, 6), f"{NAMES[sp]} - sequência de transformação (prévia do simulador; partículas aproximadas)", fill=(255, 220, 140), font=FONT)
    W.save(out)

def video(frames, out, fps=20):
    tmp = out + ".d"; os.makedirs(tmp, exist_ok=True)
    for i, im in enumerate(frames): im.save(os.path.join(tmp, f"{i:04d}.png"))
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", os.path.join(tmp, "%04d.png"), "-pix_fmt", "yuv420p",
                    "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-movflags", "faststart", out], check=True)
    for f in os.listdir(tmp): os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)

def transform_mp4(sp, A, out):
    rng = np.random.default_rng(9); fr = []; life = "animation.etheria.bform.life"; gs = "animation.etheria.bform.gait_" + sp
    plan = [("fera", 1, "humanoide -> híbrida"), ("rei", 2, "híbrida -> completa"), ("rei", 3, "retorno à forma humana"), ("real", 5, "despertar de poder (Besta Real)"),
            ("real", 6, "retorno exausto (fim do tempo)"), ("rei", 4, "evolução de forma (estágio 3+)")]
    for form, n, lab in plan:
        rig, h = setup(sp, form); kind, L, M = BS.TR[n]; tr = f"animation.etheria.bform.tr_{kind}"
        for k in range(int((L + 0.5) * 20)):
            t = k / 20; c = ctx_of(sp, tier=3 if n == 4 else 2)
            yaw = 32 + 50 * math.sin(t * 0.8)
            fr.append(frame(rig, h, sp, form, A, [(life, t), (gs, t), (tr, t)], c, yaw=yaw, fxk=(kind, t, L, M, rng), lab=f"{NAMES[sp]}: {lab}  t={t:.2f}s", ground_off=0))
    video(fr, out)

def loco_mp4(sp, A, out):
    """parado -> andar -> correr -> salto -> ataque (vista lateral, chão na velocidade real)"""
    fr = []; life = "animation.etheria.bform.life"; gs = "animation.etheria.bform.gait_" + sp
    atk = "animation.etheria.bform.attack" if sp == "leao" else f"animation.etheria.bform.attack_{sp}"
    rig, h = setup(sp, "rei"); ppb = SIZE * 0.19; dist = 0.0; t = 0.0
    seg = [("parado", 1.5, 0.0, 0.0, 1, 0), ("andar", 2.0, 4.3, 0.6, 1, 0), ("correr", 2.0, 7.2, 1.0, 1, 0), ("espreitar", 1.5, 1.3, 0.25, 1, 1), ("salto", 1.0, 5.6, 1.0, 0, 0), ("ataque", 1.2, 0.0, 0.0, 1, 0)]
    for name, dur, v, S, gnd, sn in seg:
        for k in range(int(dur * 20)):
            tt = k / 20; dist += v / 20; t += 0.05
            c = ctx_of(sp, S=S, ground=gnd, sneak=sn)
            act = [(life, t), (gs, t)]; at = None
            if name == "ataque": a = (tt % 0.6); act.append((atk, a)) if a < 0.4 else None; at = min(1, a / 0.3) if a < 0.3 else None
            limb = min(1.0, v / 20 * 4)            # limbSwingAmount vanilla (blocos/tick * 4)
            ph = dist * 152.7                       # fase vanilla (0.6662 rad por unidade, 4 unidades por bloco)
            jump = math.sin(min(1, tt / dur) * math.pi) * 1.1 * ppb if name == "salto" else 0
            im = frame(rig, h, sp, "rei", A, act, c, yaw=90, pitch=4, ground_off=dist * ppb, lab=f"{NAMES[sp]} - {name} ({v:.1f} b/s)", vphase=(ph, limb, at))
            if jump:
                sh = Image.new("RGB", im.size, (40, 44, 56)); body = im.crop((0, 21, SIZE, int(SIZE * 0.86))); sh.paste(im); sh.paste(Image.new("RGB", (SIZE, int(SIZE * 0.86) - 21), (40, 44, 56)), (0, 21))
                sh.paste(body, (0, 21 - int(jump)), None); im = sh
            fr.append(im)
    video(fr, out)

if __name__ == "__main__":
    outd = sys.argv[1]; os.makedirs(outd, exist_ok=True); sps = sys.argv[2:] or BS.SPECIES; A = load_all()
    for sp in sps:
        sequence_png(sp, A, os.path.join(outd, f"{sp}_sequencia.png"))
        transform_mp4(sp, A, os.path.join(outd, f"{sp}_transformacao.mp4"))
        loco_mp4(sp, A, os.path.join(outd, f"{sp}_locomocao.mp4"))
        print("ok", sp)
