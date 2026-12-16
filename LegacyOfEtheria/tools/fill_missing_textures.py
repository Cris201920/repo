# 9.x - TEXTURAS DE RESERVA desenhadas por código (originais; nada copiado de mods).
# O RP referencia texturas que eram derivadas de jars de mods (uso pessoal, fora do git). Sem elas o jogo mostra magenta/preto
# (magias, armas, armaduras, partículas, ícones). Este script varre item_texture.json, terrain_texture.json, entity/*.json,
# attachables/*.json e particles/*.json e, para CADA textura referenciada que NÃO existe, gera uma própria no tamanho certo:
#   - lê a geometria usada (texture_width/height + UV de cada cubo, em caixa ou por face) e pinta face a face (sombreado por face),
#     então nada fica borrado nem fora do lugar;
#   - magias (textures/entity/spell): tira vertical de N quadros (o uv_anim do controller.render.etheria_vfx usa variable.n),
#     material entity_emissive_alpha: fundo alfa 0, brilho com alfa 140..235 (quanto mais baixo, mais emissivo);
#   - partículas: atlas/flipbook nos tamanhos dos JSON (particles_blend = alfa suave, particles_alpha = recorte pontilhado);
#   - armaduras etheria_t_*: SÓ ENTRA EM AÇÃO se a textura/.geo original (derivados do jar, fora do git) não estiver na pasta — evita o magenta num checkout
#     limpo; as armaduras do jogador (etheria_r_*/etheria_a_*/etheria_t_*/tensura/*) sempre ganham e nunca são substituídas;
#   - ícones 32x32 (penas, roupa do Rimuru) e entidades (Ranga, cavaleiro NPC, cauda 6).
# Nunca sobrescreve: se o arquivo (ou o .geo) existir, ele ganha. Determinístico (sementes pelo nome).
# Uso: python3 tools/fill_missing_textures.py            gera o que faltar
#      python3 tools/fill_missing_textures.py --list     só lista as texturas ausentes (exceto as do jogo base)
#      python3 tools/fill_missing_textures.py --out DIR  gera em DIR (mesmos caminhos) em vez do RP — para prévias
import json, os, re, sys, glob, math, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
VANILLA = {"textures/misc/enchanted_item_glint", "textures/entity/steve", "textures/entity/cape_invisible", "textures/entity/alex"}

def load(f):
    t = open(f, encoding="utf-8").read()
    try: return json.loads(t)
    except Exception: return json.loads(re.sub(r"//[^\n]*", "", t))

def seed(*a): return zlib.crc32("|".join(map(str, a)).encode()) & 0xffffffff
def rng(*a): return np.random.default_rng(seed(*a))
def clamp(x, a=0, b=255): return max(a, min(b, x))
def lerp(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))
def ramp(stops, t):
    """stops: [(t, (r,g,b))...] crescente"""
    t = max(0.0, min(1.0, t))
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]; t1, c1 = stops[i + 1]
        if t <= t1: return lerp(c0, c1, (t - t0) / max(1e-6, t1 - t0))
    return stops[-1][1]
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0 + 1 / 32

def vnoise(w, h, cell, s, phase=0.0):
    """ruído de valor suave e periódico em x (w), determinístico; phase desloca em y (animação)"""
    r = np.random.default_rng(s)
    gw, gh = max(2, int(math.ceil(w / cell)) + 1), max(2, int(math.ceil(h / cell)) + 3)
    g = r.random((gh, gw))
    ys = (np.arange(h) / cell + phase) % (gh - 1); xs = (np.arange(w) / cell) % (gw - 1)
    y0 = np.floor(ys).astype(int); x0 = np.floor(xs).astype(int); fy = ys - y0; fx = xs - x0
    fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
    a = g[y0][:, x0]; b = g[y0][:, x0 + 1]; c = g[y0 + 1][:, x0]; d = g[y0 + 1][:, x0 + 1]
    top = a + (b - a) * fx[None, :]; bot = c + (d - c) * fx[None, :]
    return top + (bot - top) * fy[:, None]
def fbm(w, h, cell, s, phase=0.0, oct=3):
    v = np.zeros((h, w)); amp = 1; tot = 0
    for o in range(oct):
        v += amp * vnoise(w, h, max(1, cell / (2 ** o)), s + o * 101, phase * (2 ** o)); tot += amp; amp *= 0.5
    return v / tot

# ============================================================================ varredura
def scan():
    refs = {}
    def add(p, src, kind):
        if isinstance(p, str) and p.startswith("textures/"): refs.setdefault(p, []).append((kind, src))
    for f, kind in (("textures/item_texture.json", "item"), ("textures/terrain_texture.json", "terrain")):
        fp = os.path.join(RP, f)
        if not os.path.exists(fp): continue
        for k, v in load(fp).get("texture_data", {}).items():
            t = v.get("textures"); ts = t if isinstance(t, list) else [t]
            for x in ts: add(x.get("path") if isinstance(x, dict) else x, k, kind)
    for f in sorted(glob.glob(RP + "/entity/*.json") + glob.glob(RP + "/attachables/**/*.json", recursive=True)):
        try: d = load(f)
        except Exception: continue
        key = [k for k in d if k.startswith("minecraft:")]
        if not key: continue
        desc = d[key[0]].get("description", {})
        for tk, v in desc.get("textures", {}).items(): add(v, (f, tk, desc), "entity")
    for f in sorted(glob.glob(RP + "/particles/**/*.json", recursive=True)):
        try: d = load(f)["particle_effect"]
        except Exception: continue
        add(d["description"]["basic_render_parameters"].get("texture"), (f, d), "particle")
    miss = {}
    for p, users in sorted(refs.items()):
        if p in VANILLA: continue
        if any(os.path.exists(os.path.join(RP, p + e)) for e in (".png", ".tga", ".jpg")): continue
        miss[p] = users
    return miss

GEO = None
def geos():
    global GEO
    if GEO is None:
        GEO = {}
        for f in glob.glob(RP + "/models/**/*.json", recursive=True):
            try: d = load(f)
            except Exception: continue
            for g in d.get("minecraft:geometry", []) if isinstance(d, dict) else []:
                GEO[g["description"]["identifier"]] = g
    return GEO

# ============================================================================ pintura no layout de UV de um modelo
def box_faces(c):
    (w, h, d) = c["size"]; u, v = c["uv"]
    W, H, D = max(1, math.ceil(w - 1e-6)) if w > 0 else 0, max(1, math.ceil(h - 1e-6)) if h > 0 else 0, max(1, math.ceil(d - 1e-6)) if d > 0 else 0
    return {"up": (u + D, v, W, D), "down": (u + D + W, v, W, D), "east": (u, v + D, D, H), "north": (u + D, v + D, W, H),
            "west": (u + D + W, v + D, D, H), "south": (u + 2 * D + W, v + D, W, H)}
def face_rects(c):
    if isinstance(c.get("uv"), list):
        out = box_faces(c)
        if c.get("mirror"): out["east"], out["west"] = out["west"], out["east"]
        return out
    out = {}
    for n, f in (c.get("uv") or {}).items():
        if "uv" not in f: continue
        (u, v) = f["uv"]; (w, h) = f.get("uv_size", [1, 1])
        out[n] = (u, v, w, h)
    return out

def rotm(r):
    x, y, z = [math.radians(a) for a in (r or [0, 0, 0])]
    x, y = -x, -y   # convenção do Bedrock (X e Y invertidos em relação à mão direita), igual ao renderizador de tools/swords.py
    Rx = np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    Ry = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    Rz = np.array([[math.cos(z), -math.sin(z), 0], [math.sin(z), math.cos(z), 0], [0, 0, 1]])
    return Rz @ Ry @ Rx

def face_point(c, face, fx, fy):
    """ponto 3D (espaço do osso, antes das rotações) do texel (fx,fy em 0..1 a partir do início do UV da face)"""
    inf = c.get("inflate", 0)
    (x0, y0, z0) = [c["origin"][k] - inf for k in range(3)]
    (W, H, D) = [c["size"][k] + 2 * inf for k in range(3)]
    x1, y1, z1 = x0 + W, y0 + H, z0 + D
    if face == "north": return (x1 - fx * W, y1 - fy * H, z0)
    if face == "south": return (x0 + fx * W, y1 - fy * H, z1)
    if face == "east": return (x1, y1 - fy * H, z1 - fx * D)
    if face == "west": return (x0, y1 - fy * H, z0 + fx * D)
    if face == "up": return (x0 + fx * W, y1, z0 + fy * D)
    return (x0 + fx * W, y0, z1 - fy * D)

def iter_texels(geo, tw, th):
    """gera (bone, cube, face, px, py, fx, fy, world) para cada texel coberto por alguma face"""
    bones = {b["name"]: b for b in geo["bones"]}
    def chain(name, p):
        while name:
            b = bones.get(name)
            if not b: break
            if b.get("rotation") and any(b["rotation"]):
                pv = np.array(b.get("pivot", [0, 0, 0]), float); p = pv + rotm(b["rotation"]) @ (p - pv)
            name = b.get("parent")
        return p
    for b in geo["bones"]:
        for c in b.get("cubes", []):
            for face, (u, v, w, h) in face_rects(c).items():
                if w == 0 or h == 0: continue
                xa, xb = sorted((u, u + w)); ya, yb = sorted((v, v + h))
                for py in range(int(math.floor(ya + 1e-6)), int(math.ceil(yb - 1e-6))):
                    for px in range(int(math.floor(xa + 1e-6)), int(math.ceil(xb - 1e-6))):
                        if not (0 <= px < tw and 0 <= py < th): continue
                        fx = (px + 0.5 - u) / w; fy = (py + 0.5 - v) / h
                        fx = min(1, max(0, fx)); fy = min(1, max(0, fy))
                        p = np.array(face_point(c, face, fx, fy), float)
                        if c.get("rotation") and any(c["rotation"]):
                            pv = np.array(c.get("pivot", [0, 0, 0]), float); p = pv + rotm(c["rotation"]) @ (p - pv)
                        yield b, c, face, px, py, fx, fy, chain(b["name"], p)

SHADE = {"up": 1.12, "down": 0.72, "north": 1.0, "south": 0.9, "east": 0.86, "west": 0.94}
def shade(col, k, n=0.0):
    return tuple(int(clamp(col[i] * k + n)) for i in range(3))

def paint_geo(geo, styler, scale=1, name=""):
    """pinta uma textura no tamanho do .geo; styler(ctx) -> (r,g,b,a) ou None"""
    tw, th = geo["description"].get("texture_width", 64), geo["description"].get("texture_height", 64)
    im = Image.new("RGBA", (tw, th), (0, 0, 0, 0)); px = im.load()
    R = rng("noise", name)
    noise = R.normal(0, 1, (th, tw))
    for b, c, face, x, y, fx, fy, wp in iter_texels(geo, tw, th):
        col = styler({"bone": b["name"], "cube": c, "face": face, "x": x, "y": y, "fx": fx, "fy": fy, "p": wp, "n": noise[y, x]})
        if col is not None: px[x, y] = col
    if scale > 1: im = im.resize((tw * scale, th * scale), Image.NEAREST)
    return im

# ============================================================================ MAGIAS (textures/entity/spell)
SPELL = {   # nome: (estilo, paleta núcleo->borda)
  "fire_ball": ("fire", [(0, (255, 252, 220)), (0.35, (255, 205, 70)), (0.7, (245, 110, 20)), (1, (150, 30, 10))]),
  "fire_bolt": ("fire", [(0, (255, 250, 230)), (0.3, (255, 220, 110)), (0.7, (255, 120, 30)), (1, (170, 40, 10))]),
  "flame_orb": ("fire", [(0, (255, 250, 210)), (0.4, (255, 190, 60)), (0.75, (240, 95, 20)), (1, (130, 25, 5))]),
  "hell_flare": ("fire", [(0, (255, 235, 200)), (0.3, (255, 140, 40)), (0.65, (210, 30, 15)), (1, (60, 5, 5))]),
  "heat_sphere": ("heat", [(0, (255, 245, 200)), (0.4, (255, 170, 80)), (0.8, (230, 80, 40)), (1, (150, 40, 30))]),
  "black_fire_ball": ("darkfire", [(0, (230, 190, 255)), (0.3, (150, 60, 220)), (0.7, (60, 10, 90)), (1, (12, 0, 20))]),
  "chaos_eater": ("darkfire", [(0, (255, 120, 150)), (0.3, (170, 30, 90)), (0.65, (60, 10, 60)), (1, (8, 0, 12))]),
  "frost_ball": ("ice", [(0, (250, 255, 255)), (0.4, (170, 240, 255)), (0.8, (70, 170, 230)), (1, (30, 90, 170))]),
  "water_ball": ("water", [(0, (235, 250, 255)), (0.35, (110, 190, 255)), (0.75, (30, 110, 220)), (1, (10, 50, 140))]),
  "wind_sphere": ("wind", [(0, (250, 255, 245)), (0.4, (200, 255, 215)), (0.8, (120, 225, 160)), (1, (60, 160, 110))]),
  "lightning_sphere": ("lightning", [(0, (255, 255, 255)), (0.3, (200, 230, 255)), (0.7, (110, 150, 255)), (1, (50, 60, 200))]),
  "yellow_lightning": ("lightning", [(0, (255, 255, 240)), (0.3, (255, 245, 150)), (0.7, (255, 210, 40)), (1, (190, 130, 0))]),
  "poison_ball": ("poison", [(0, (240, 255, 210)), (0.35, (170, 240, 70)), (0.75, (90, 160, 30)), (1, (40, 80, 20))]),
  "acid_ball": ("poison", [(0, (250, 255, 220)), (0.35, (215, 255, 60)), (0.75, (130, 200, 20)), (1, (60, 110, 10))]),
  "mud_shot": ("mud", [(0, (170, 130, 85)), (0.5, (120, 85, 50)), (1, (70, 48, 28))]),
  "gravity_sphere": ("gravity", [(0, (20, 0, 35)), (0.45, (70, 20, 120)), (0.8, (160, 90, 240)), (1, (230, 200, 255))]),
  "plasma_ball": ("plasma", [(0, (255, 250, 255)), (0.3, (255, 160, 240)), (0.7, (230, 60, 200)), (1, (120, 20, 140))]),
  "solar_grenade": ("solar", [(0, (255, 255, 240)), (0.35, (255, 235, 140)), (0.7, (255, 185, 40)), (1, (200, 110, 10))]),
  "aura_blue": ("aura", [(0, (240, 250, 255)), (0.4, (130, 190, 255)), (0.8, (50, 110, 240)), (1, (20, 50, 170))]),
  "aura_pink": ("aura", [(0, (255, 245, 252)), (0.4, (255, 170, 220)), (0.8, (240, 90, 180)), (1, (170, 40, 120))]),
  "aura_purple": ("aura", [(0, (250, 240, 255)), (0.4, (200, 150, 255)), (0.8, (140, 70, 230)), (1, (80, 30, 160))]),
  "aura_red": ("aura", [(0, (255, 240, 235)), (0.4, (255, 140, 120)), (0.8, (230, 40, 40)), (1, (140, 10, 20))]),
  "aura_yellow": ("aura", [(0, (255, 255, 240)), (0.4, (255, 240, 150)), (0.8, (250, 200, 50)), (1, (190, 140, 10))]),
  "aura_slash": ("blade", [(0, (255, 255, 255)), (0.35, (210, 240, 255)), (0.75, (120, 190, 255)), (1, (60, 110, 220))]),
  "wind_blade": ("blade", [(0, (255, 255, 250)), (0.35, (215, 255, 225)), (0.75, (140, 235, 170)), (1, (70, 170, 120))]),
  "water_blade": ("blade", [(0, (240, 252, 255)), (0.35, (150, 215, 255)), (0.75, (50, 140, 240)), (1, (20, 70, 170))]),
  "poison_blade": ("blade", [(0, (245, 255, 220)), (0.35, (190, 250, 90)), (0.75, (110, 190, 40)), (1, (50, 100, 20))]),
  "dimension_cut": ("voidblade", [(0, (255, 255, 255)), (0.25, (220, 190, 255)), (0.6, (110, 40, 200)), (1, (15, 0, 30))]),
  "space_cut": ("voidblade", [(0, (250, 250, 255)), (0.25, (190, 210, 255)), (0.6, (60, 50, 170)), (1, (8, 5, 25))]),
}
SHAPES = {"shell": (64, 64), "ball": (48, 44), "core": (96, 88), "blade": (128, 64)}
K = 2   # resolução (o UV é normalizado: 2x fica mais nítido sem mudar o modelo)

def glow_alpha(i):
    """intensidade 0..1 -> alfa do entity_emissive_alpha (mais brilho = alfa menor = mais emissivo); 0 = invisível"""
    return int(235 - 95 * max(0.0, min(1.0, i)))

def face_field(n, s, st, frame, nfr, solid):
    """campo de intensidade de uma face quadrada n x n (pixels já em escala K)"""
    yy, xx = np.mgrid[0:n, 0:n]; fx = (xx + 0.5) / n * 2 - 1; fy = (yy + 0.5) / n * 2 - 1
    r = np.sqrt(fx * fx + fy * fy) / math.sqrt(2)
    ph = frame / max(1, nfr) * 4.0
    nz = fbm(n, n, max(2, n / 3), s, ph)
    if st in ("fire", "heat", "darkfire"):
        nz2 = fbm(n, n, max(2, n / 5), s + 7, ph * 2)
        I = (1 - r) * 0.85 + (nz - 0.5) * 0.7 + (nz2 - 0.5) * 0.3 + (1 - (yy / n)) * 0.12
    elif st == "lightning":
        I = (1 - r) * 0.7 + (nz - 0.5) * 0.4
    elif st in ("water", "ice"):
        cau = np.abs(np.sin((fx * 3 + nz * 4 + ph) * 2.2) * np.sin((fy * 3 - nz * 3 - ph) * 2.0))
        I = (1 - r) * 0.75 + cau * 0.35 - 0.1 + (nz - 0.5) * 0.2
    elif st == "wind":
        sw = np.sin((np.arctan2(fy, fx) * 2 + r * 9 - ph * 3) + nz * 2)
        I = (1 - r) * 0.6 + sw * 0.25
    elif st == "gravity":
        sw = np.sin(np.arctan2(fy, fx) * 3 + r * 14 - ph * 4)
        I = r * 0.9 + sw * 0.18 + (nz - 0.5) * 0.3    # centro escuro, borda acesa
    elif st == "mud":
        I = 0.5 + (nz - 0.5) * 1.2 - r * 0.2
    elif st == "plasma":
        I = (1 - r) * 0.8 + np.abs(np.sin(nz * 12 + ph * 3)) * 0.25 - 0.05
    else:   # solar, poison, aura
        I = (1 - r) * 0.85 + (nz - 0.5) * 0.5
    return np.clip(I, 0, 1)

def paint_box(img, c, scale, fn):
    """aplica fn(nw, nh, face) -> array RGBA (nh, nw, 4) em cada face da caixa c (UV em caixa)"""
    for face, (u, v, w, h) in box_faces(c).items():
        if w <= 0 or h <= 0: continue
        arr = fn(w * scale, h * scale, face)
        img.alpha_composite(Image.fromarray(arr.astype(np.uint8), "RGBA"), (int(u * scale), int(v * scale)))

def colorize(I, stops, vis, alpha_fn=glow_alpha):
    h, w = I.shape; out = np.zeros((h, w, 4))
    lut = np.array([ramp(stops, 1 - t / 255) for t in range(256)])   # I alto -> cor do núcleo
    idx = (np.clip(I, 0, 1) * 255).astype(int)
    out[..., :3] = lut[idx]
    a = np.vectorize(alpha_fn)(I) if alpha_fn is not glow_alpha else (235 - 95 * np.clip(I, 0, 1))
    out[..., 3] = np.where(vis, a, 0)
    return out

def bolts(n, s, k=3, col=1.0):
    """máscara de raios zigue-zague numa face n x n"""
    im = Image.new("L", (n, n), 0); d = ImageDraw.Draw(im); R = np.random.default_rng(s)
    for _ in range(k):
        x, y = R.uniform(0, n), 0; pts = [(x, y)]
        while y < n:
            y += R.uniform(n / 10, n / 5); x += R.uniform(-n / 6, n / 6); pts.append((x, y))
        d.line(pts, fill=255, width=max(1, n // 24))
    return np.array(im) / 255.0

def spell_frame(name, kind, frame, nfr):
    st, stops = SPELL[name]
    W, H = SHAPES[kind]; img = Image.new("RGBA", (W * K, H * K), (0, 0, 0, 0))
    s0 = seed("spell", name)
    if kind in ("shell", "core"):
        core = {"origin": [-6, -6, -6], "size": [12, 12, 12], "uv": [0, 28] if kind == "shell" else [0, 64]}
        def core_fn(nw, nh, face):
            I = face_field(nw, s0 + seed(face) % 97, st, frame, nfr, True)
            if st == "lightning": I = np.clip(I + bolts(nw, s0 + frame * 13 + len(face), 3) * 0.6, 0, 1)
            if st == "ice":
                yy, xx = np.mgrid[0:nw, 0:nw]; fac = (np.abs(xx - yy) < 2 * K) | (np.abs(xx + yy - nw) < 2 * K)
                I = np.clip(I + fac * 0.25, 0, 1)
            vis = np.ones_like(I, bool)
            if st == "mud": return colorize(I, stops, vis, lambda i: 252)
            return colorize(I, stops, vis)
        paint_box(img, core, K, core_fn)
        if kind == "shell":
            shell = {"origin": [-7, -7, -7], "size": [14, 14, 14], "uv": [0, 0]}
            def shell_fn(nw, nh, face):
                I = face_field(nw, s0 + 31 + seed(face) % 89, st, frame + 0.5, nfr, False)
                yy, xx = np.mgrid[0:nw, 0:nw]; fx = (xx + 0.5) / nw * 2 - 1; fy = (yy + 0.5) / nw * 2 - 1
                ph = frame / max(1, nfr)
                if st == "lightning":
                    m = bolts(nw, s0 + 777 + frame * 29 + len(face), 4); I = np.clip(m * 0.95, 0, 1); vis = m > 0.3
                elif st in ("aura", "wind", "gravity"):
                    band = np.sin((fx * 2.2 + fy * 1.3) * 3.2 + fbm(nw, nw, nw / 3, s0 + 5, ph * 3) * 5 + ph * 6.28)
                    vis = band > 0.55; I = np.clip(0.45 + band * 0.3, 0, 1) * (0.7 if st == "gravity" else 1)
                    if st == "gravity": I = 1 - I
                else:   # línguas de chama / bolhas / brilho esparso
                    nz = fbm(nw, nw, nw / 4, s0 + 9, ph * 4)
                    edge = np.maximum(np.abs(fx), np.abs(fy))
                    vis = (nz + edge * 0.25) > (0.72 if st != "solar" else 0.68)
                    I = np.clip(nz * 0.9, 0, 1)
                dith = BAYER[(yy % 4), (xx % 4)]
                vis = vis & (dith < 0.85)
                return colorize(I, stops, vis)
            paint_box(img, shell, K, shell_fn)
    elif kind == "ball":
        core = {"origin": [-3, -3, -3], "size": [6, 6, 6], "uv": [0, 32]}
        paint_box(img, core, K, lambda nw, nh, face: colorize(np.clip(face_field(nw, s0 + len(face), st, frame, nfr, True) * 0.6 + 0.45, 0, 1), stops, np.ones((nw, nw), bool)))
        for (u, v) in ((0, 0), (24, 16)):
            w, h = 24 * K, 16 * K
            yy, xx = np.mgrid[0:h, 0:w]; fx = (xx + 0.5) / w * 2 - 1; fy = (yy + 0.5) / h * 2 - 1
            ph = frame / max(1, nfr)
            nz = fbm(w, h, 6 * K, s0 + u, ph * 5)
            env = np.clip(1 - np.abs(fx) ** 2, 0, 1)
            I = np.clip(env * np.exp(-(fy / (0.35 + 0.35 * env)) ** 2) * (0.75 + 0.5 * (nz - 0.5) * 2), 0, 1)
            if st == "lightning": I = np.clip(I * 0.5 + bolts(max(w, h), s0 + frame, 2)[:h, :w] * 0.8, 0, 1)
            vis = I > BAYER[yy % 4, xx % 4] * 0.55 + 0.12
            arr = colorize(I, stops, vis)
            img.alpha_composite(Image.fromarray(arr.astype(np.uint8), "RGBA"), (u * K, v * K))
    elif kind == "blade":
        w, h = W * K, H * K
        yy, xx = np.mgrid[0:h, 0:w]; fx = (xx + 0.5) / w * 2 - 1; fy = (yy + 0.5) / h
        ph = frame / max(1, nfr)
        # meia-lua: borda externa = círculo grande; a "cauda" se apaga para dentro
        cy, R1 = 1.25, 1.18
        d = np.sqrt((fx * 0.98) ** 2 + (fy - cy) ** 2)
        band = (R1 - d)                                   # >0 por dentro do arco
        thick = 0.62 * np.clip(1 - np.abs(fx) ** 2.0, 0, 1)
        t = np.clip(band / np.maximum(thick, 1e-3), -1, 2)
        nz = fbm(w, h, 10 * K, s0, ph * 3)
        streak = 0.5 + 0.5 * np.sin(d * 60 + nz * 6 + ph * 6.28)
        I = np.where((t >= 0) & (t <= 1), np.clip(1 - t, 0, 1) ** 0.9 * (0.75 + 0.25 * streak), 0)
        if nfr > 1:   # varredura: a parte acesa corre ao longo do arco
            sweep = np.clip(1 - np.abs(fx - (ph * 2.4 - 1.2)) * 0.8, 0.35, 1); I = I * sweep
        if st == "voidblade":
            I = np.where((t >= 0) & (t <= 1), np.where(t < 0.12, 1.0, 0.55 * (1 - t) + 0.05), 0)   # fenda escura com fio branco
        vis = (I > BAYER[yy % 4, xx % 4] * 0.5 + 0.06) & (t >= 0)
        img.alpha_composite(Image.fromarray(colorize(I, stops, vis).astype(np.uint8), "RGBA"), (0, 0))
    return img

def gen_spell(path, users):
    name = os.path.basename(path)
    ent = [u for k, u in users if k == "entity"]
    desc = ent[0][2] if ent else {}
    gid = list(desc.get("geometry", {}).values())[0] if desc.get("geometry") else ""
    kind = gid.replace("geometry.etheria_vfx_", "") if gid.startswith("geometry.etheria_vfx_") else "shell"
    if kind not in SHAPES: kind = "shell"
    n = 1
    for line in desc.get("scripts", {}).get("initialize", []):
        m = re.search(r"variable\.n\s*=\s*(\d+)", line)
        if m: n = int(m.group(1))
    if name not in SPELL: SPELL[name] = ("aura", SPELL["aura_purple"][1])
    W, H = SHAPES[kind]; strip = Image.new("RGBA", (W * K, H * K * n), (0, 0, 0, 0))
    for i in range(n): strip.alpha_composite(spell_frame(name, kind, i, n), (0, i * H * K))
    return strip

# ============================================================================ ARMAS (attachables w_*)
WPAL = {   # metal (escuro, médio, claro), cabo, empunhadura, gema/acento
  "archangel_lance": ((150, 120, 50), (235, 215, 140), (255, 250, 225), (240, 236, 225), (60, 90, 170), (120, 200, 255)),
  "berserker_axe": ((60, 60, 66), (125, 125, 132), (210, 210, 215), (70, 44, 28), (110, 30, 25), (200, 40, 30)),
  "caedros_ashen_halberd": ((70, 70, 72), (140, 138, 135), (215, 212, 205), (50, 44, 40), (90, 60, 45), (255, 120, 40)),
  "geb": ((90, 62, 30), (165, 120, 60), (225, 190, 120), (80, 55, 35), (60, 45, 30), (90, 190, 110)),
  "goblin_king_club": ((70, 70, 74), (130, 128, 125), (190, 188, 180), (105, 70, 40), (75, 50, 30), (220, 180, 60)),
  "reaper_scythe": ((40, 38, 50), (95, 92, 110), (190, 188, 205), (35, 30, 38), (70, 25, 30), (180, 40, 60)),
  "shadow_scythe": ((25, 15, 40), (75, 45, 115), (175, 130, 240), (22, 18, 30), (50, 30, 80), (200, 120, 255)),
  "tt_battle_axe": ((80, 82, 88), (155, 158, 165), (225, 228, 232), (105, 75, 45), (70, 45, 30), (190, 160, 80)),
  "tt_orc_axe": ((70, 55, 45), (125, 105, 85), (175, 160, 140), (85, 60, 38), (60, 40, 28), (150, 90, 40)),
  "tt_orc_cleaver": ((75, 60, 50), (130, 112, 95), (185, 172, 150), (80, 58, 38), (55, 35, 25), (150, 80, 40)),
  "wyrm_spear": ((30, 80, 50), (70, 150, 95), (170, 235, 185), (60, 50, 30), (40, 70, 45), (230, 200, 90)),
}
def gen_weapon(path, users):
    name = os.path.basename(path)[2:]
    ent = [u for k, u in users if k == "entity"]
    gid = list(ent[0][2]["geometry"].values())[0]
    geo = geos().get(gid)
    if not geo: return None
    pal = WPAL.get(name, ((80, 82, 88), (150, 152, 158), (220, 222, 228), (100, 70, 45), (70, 45, 30), (200, 170, 90)))
    tw, th = geo["description"]["texture_width"], geo["description"]["texture_height"]
    T = list(iter_texels(geo, tw, th))
    if not T: return None
    P = np.array([t[7] for t in T]); H = np.array(geo["bones"][0].get("pivot", [0, 0, 0]), float)
    ctr = P.mean(0); U, S, Vt = np.linalg.svd(P - ctr, full_matrices=False); ax = Vt[0]
    t = (P - ctr) @ ax; perp = (P - ctr) - np.outer(t, ax); r = np.linalg.norm(perp, axis=1)
    rs = np.percentile(r, 35) + 0.6                      # raio da haste
    wide = r > rs * 1.8 + 0.5
    side = 1 if (wide & (t > 0)).sum() >= (wide & (t < 0)).sum() else -1
    if wide.sum() == 0: side = 1 if abs(t.max()) >= abs(t.min()) else -1
    ts = t * side; tmax = ts.max(); tmin = ts.min(); L = max(1e-3, tmax - tmin)
    head_start = ts[wide].min() - 0.5 if wide.any() else tmax - L * 0.25
    hand_t = ((H - ctr) @ ax) * side
    hand_t = min(max(hand_t, tmin + L * 0.08), head_start - L * 0.05)
    rmax_head = max(1e-3, r[ts >= head_start].max() if (ts >= head_start).any() else r.max())
    R = rng("w", name); club = "club" in name
    tex = {}
    for (b, c, face, x, y, fx, fy, wp), ti, ri in zip(T, ts, r):
        k = SHADE[face]; nz = R.normal(0, 7)
        if ti >= head_start or ri > rs * 1.8 + 0.5:
            if club and ri < rmax_head * 0.75:
                base = pal[3]; col = shade(base, k * (0.85 + 0.3 * (ti - head_start) / max(1e-3, tmax - head_start)), nz * 1.5)
                if (x * 7 + y * 3) % 11 == 0: col = shade(pal[2], k, nz)   # cravos
            else:
                q = ri / rmax_head if not club else 1.0
                tip = (ti - head_start) / max(1e-3, tmax - head_start)
                base = ramp([(0, pal[0]), (0.55, pal[1]), (1, pal[2])], 0.25 + 0.6 * q + 0.15 * tip)
                if q > 0.85 or tip > 0.93: base = lerp(pal[2], (255, 255, 255), 0.25)   # fio da lâmina
                if abs(ti - head_start) < 0.7 and ri < rs * 2.5: base = pal[5]             # colar/gema na junção
                col = shade(base, k, nz)
        else:
            if abs(ti - hand_t) < L * 0.12:   # empunhadura com tiras
                base = pal[4] if (y + x) % 3 else shade(pal[4], 0.7)
            elif ti < tmin + 0.9:
                base = pal[1]                  # pomo metálico
            else:
                base = pal[3] if (int(ti * 1.3) % 6) else shade(pal[3], 0.78)
            col = shade(base, k, nz * 0.8)
        tex.setdefault((x, y), []).append(col)
    im = Image.new("RGBA", (tw, th), (0, 0, 0, 0)); px = im.load()
    for (x, y), cs in tex.items():
        px[x, y] = tuple(int(sum(c[i] for c in cs) / len(cs)) for i in range(3)) + (255,)
    return im

# ============================================================================ ARMADURAS (etheria_t_*)
APAL = {   # base, detalhe/friso, acento, estilo
  "arcane": ((55, 75, 165), (190, 205, 225), (120, 220, 255), "plate"),
  "archevoker": ((85, 45, 125), (215, 180, 80), (240, 110, 220), "robe"),
  "celestial": ((228, 230, 240), (220, 180, 70), (130, 200, 255), "plate"),
  "celestial_helmet": ((228, 230, 240), (220, 180, 70), (130, 200, 255), "plate"),
  "cultist": ((70, 22, 32), (205, 192, 160), (200, 40, 40), "robe"),
  "iron_reinforced": ((150, 154, 160), (80, 80, 86), (190, 150, 70), "plate"),
  "knight": ((178, 183, 192), (40, 62, 140), (220, 180, 70), "plate"),
  "plagued": ((95, 100, 62), (120, 70, 40), (150, 230, 60), "plate"),
  "pyromancer": ((150, 40, 25), (230, 160, 50), (255, 120, 30), "robe"),
  "rimuru_outfit": ((32, 34, 48), (185, 205, 235), (90, 170, 255), "cloth"),
  "shadow": ((36, 36, 46), (80, 50, 110), (160, 100, 230), "plate"),
  "shadowwalker": ((42, 52, 46), (110, 118, 112), (60, 190, 170), "scale"),
  "void": ((30, 20, 52), (130, 80, 200), (225, 200, 255), "plate"),
}
def armor_geo(gid, part):
    """modelo simples de armadura (ossos como os do jogador; UV em caixa no layout 64x32)"""
    B = []
    def bone(n, pv, cubes):
        B.append({"name": n, "pivot": pv})
        B.append({"name": "armor" + n[0].upper() + n[1:], "parent": n, "pivot": pv, "cubes": cubes})
    if part == "helmet":
        bone("head", [0, 24, 0], [{"origin": [-4, 24, -4], "size": [8, 8, 8], "uv": [0, 0], "inflate": 1.0}])
    elif part == "chest":
        bone("body", [0, 24, 0], [{"origin": [-4, 12, -2], "size": [8, 12, 4], "uv": [16, 16], "inflate": 1.01}])
        bone("rightArm", [-5, 22, 0], [{"origin": [-8, 12, -2], "size": [4, 12, 4], "uv": [40, 16], "inflate": 1.0}])
        bone("leftArm", [5, 22, 0], [{"origin": [4, 12, -2], "size": [4, 12, 4], "uv": [40, 16], "inflate": 1.0, "mirror": True}])
    elif part == "legs":
        bone("body", [0, 24, 0], [{"origin": [-4, 12, -2], "size": [8, 12, 4], "uv": [16, 16], "inflate": 0.5}])
        bone("rightLeg", [-1.9, 12, 0], [{"origin": [-3.9, 0, -2], "size": [4, 12, 4], "uv": [0, 16], "inflate": 0.5}])
        bone("leftLeg", [1.9, 12, 0], [{"origin": [-0.1, 0, -2], "size": [4, 12, 4], "uv": [0, 16], "inflate": 0.5, "mirror": True}])
    else:
        bone("rightLeg", [-1.9, 12, 0], [{"origin": [-3.9, 0, -2], "size": [4, 6, 4], "uv": [0, 22], "inflate": 1.0}])
        bone("leftLeg", [1.9, 12, 0], [{"origin": [-0.1, 0, -2], "size": [4, 6, 4], "uv": [0, 22], "inflate": 1.0, "mirror": True}])
    return {"format_version": "1.12.0", "minecraft:geometry": [{"description": {"identifier": gid, "texture_width": 64, "texture_height": 32,
            "visible_bounds_width": 3, "visible_bounds_height": 3.5, "visible_bounds_offset": [0, 1.25, 0]}, "bones": B}]}
FULL_ARMOR = {"description": {"identifier": "x", "texture_width": 64, "texture_height": 32}, "bones":
              sum([armor_geo("x", p)["minecraft:geometry"][0]["bones"] for p in ("helmet", "chest", "legs")], [])}

def armor_styler(key):
    base, trim, acc, style = APAL.get(key, ((120, 120, 130), (200, 190, 150), (120, 200, 255), "plate"))
    def st(ctx):
        b, face, fx, fy, n = ctx["bone"], ctx["face"], ctx["fx"], ctx["fy"], ctx["n"]
        k = SHADE[face]; edge = min(fx, 1 - fx, fy, 1 - fy); x, y = ctx["x"], ctx["y"]
        col = base
        if style in ("robe", "cloth"):   # tecido: dobras verticais
            k *= 0.92 + 0.08 * math.sin(x * 2.1)
        if style == "scale" and (x + (y // 2) * 2) % 4 == 0: k *= 0.82
        if "Head" in b:
            if face == "north" and 0.42 < fy < 0.58 and 0.15 < fx < 0.85 and style == "plate": col = (20, 18, 24)      # viseira
            elif face == "north" and style != "plate" and 0.3 < fy < 0.95 and 0.2 < fx < 0.8: col = shade(base, 0.45)   # capuz aberto
            elif face == "up" and 0.4 < fx < 0.6: col = trim                                                       # crista
            elif edge < 0.13: col = trim
        elif "Body" in b:
            if face == "north":
                if edge < 0.1: col = trim
                elif abs(fx - 0.5) < 0.09 and style == "plate": col = shade(base, 1.18)
                elif abs(fx - 0.5) < 0.07: col = trim
                if 0.25 < fy < 0.45 and abs(fx - 0.5) < 0.16 and abs(fx - 0.5) + abs(fy - 0.35) * 1.2 < 0.16: col = acc   # emblema
                if 0.78 < fy < 0.88: col = shade(trim, 0.8)                                                        # cinto
            elif edge < 0.1: col = trim
        elif "Arm" in b:
            if (fy < 0.3 and face != "down") or face == "up": col = shade(base, 1.1) if style == "plate" else base   # ombreira
            if abs(fy - 0.3) < 0.05 or (0.82 < fy < 0.9): col = trim
        elif "Leg" in b:
            if face == "up": col = base
            elif fy > 0.55: col = shade(base, 0.7) if style != "plate" else shade(base, 0.85)                    # botas
            if abs(fy - 0.5) < 0.05 and face in ("north", "south"): col = trim
            if 0.4 < fy < 0.6 and abs(fx - 0.5) < 0.2 and face == "north" and style == "plate": col = shade(base, 1.2)   # joelheira
            if fy > 0.92: col = shade(trim, 0.7)
        if edge < 0.02 and face not in ("up", "down"): k *= 0.82
        return shade(col, k, n * 5) + (255,)
    return st

# ============================================================================ PARTÍCULAS (textures/particle/tensura)
PART = {   # nome: (estilo, cor, tinta?)  — as com "col" do script ficam claras para receber a cor
  "fire": ("flame", (255, 150, 40)), "black_fire": ("flame", (110, 40, 170)), "hell_flare": ("burst", (255, 90, 30)),
  "heat": ("haze", (255, 170, 90)), "plasma": ("plasma", (255, 130, 230)), "fire_bolt": ("streak", (255, 160, 60)),
  "lightning": ("bolt", (200, 225, 255)), "purple_lightning": ("bolt", (200, 130, 255)), "red_lightning": ("bolt", (255, 90, 80)),
  "black_lightning": ("darkbolt", (170, 110, 255)), "lightning_ball": ("ball", (240, 245, 255)), "bubble_pop": ("bubble", (235, 245, 255)),
  "gust": ("gust", (240, 250, 255)), "magic_circle": ("circle", (255, 255, 255)),
}
def soft(w, h, cx, cy, rx, ry):
    yy, xx = np.mgrid[0:h, 0:w]; return np.exp(-(((xx + 0.5 - cx) / rx) ** 2 + ((yy + 0.5 - cy) / ry) ** 2))
def to_rgba(I, col, white_core=0.6, cut=False):
    I = np.clip(I, 0, 1); h, w = I.shape; out = np.zeros((h, w, 4))
    wc = np.clip((I - white_core) / max(1e-3, 1 - white_core), 0, 1)[..., None]
    out[..., :3] = np.array(col)[None, None, :] * (1 - wc) + 255 * wc
    if cut:
        yy, xx = np.mgrid[0:h, 0:w]; out[..., 3] = np.where(I > BAYER[yy % 4, xx % 4] * 0.7 + 0.08, 255, 0)
    else: out[..., 3] = np.clip(I * 1.3, 0, 1) * 255
    return out.astype(np.uint8)
def bolt_mask(w, h, s, width, branches=2):
    im = Image.new("L", (w * 2, h * 2), 0); d = ImageDraw.Draw(im); R = np.random.default_rng(s)
    def walk(x, y, ty, wd, depth):
        pts = [(x, y)]
        while y < ty:
            y += R.uniform(h * 0.08, h * 0.16) * 2; x += R.uniform(-w * 0.14, w * 0.14) * 2; pts.append((x, y))
            if depth > 0 and R.random() < 0.25: walk(x, y, y + h * 0.5, max(1, wd // 2), depth - 1)
        d.line(pts, fill=255, width=wd)
    walk(w + R.uniform(-w * 0.2, w * 0.2), 0, h * 2, width * 2, branches)
    return np.array(im.resize((w, h), Image.LANCZOS)) / 255.0
def part_frame(name, w, h, i, n, cut):
    st, col = PART.get(name, ("ball", (255, 255, 255)))
    t = (i + 0.5) / max(1, n); s = seed("p", name)
    yy, xx = np.mgrid[0:h, 0:w]; fx = (xx + 0.5) / w * 2 - 1; fy = (yy + 0.5) / h * 2 - 1
    if st == "flame":
        nz = fbm(w, h, w / 4, s, t * 3)
        shape = np.clip(1 - (fx / (0.55 * (1 - 0.4 * (fy + 1) / 2) + 0.12 + 0.25 * (fy + 1) / 2)) ** 2, 0, 1) * np.clip((1 - fy) / 1.4, 0, 1)
        I = shape * (0.75 + nz * 1.0) * (1 - 0.6 * t) - (1 - (fy + 1) / 2) * 0.25 * t
        if name == "black_fire": return to_rgba(np.clip(I * 1.25, 0, 1) ** 0.8, col, 1.5, cut)
        return to_rgba(I, col, 0.7, cut)
    if st == "burst":
        r = np.sqrt(fx * fx + fy * fy); R0 = 0.15 + 0.75 * t
        nz = fbm(w, h, w / 5, s, t * 2)
        I = np.exp(-((r - R0) / (0.18 + 0.1 * t)) ** 2) * (0.6 + nz * 0.8) + np.exp(-(r / (0.35 * (1 - t) + 0.05)) ** 2) * (1 - t)
        return to_rgba(I * (1.1 - 0.5 * t), col, 0.75, cut)
    if st == "haze":
        nz = fbm(w, h, w / 3, s, t * 2); I = soft(w, h, w / 2, h / 2, w * 0.38, h * 0.38) * (0.4 + nz * 0.6) * (1 - 0.6 * t)
        return to_rgba(I, col, 0.85, cut)
    if st == "plasma":
        nz = fbm(w, h, w / 4, s, t * 4); r = np.sqrt(fx * fx + fy * fy)
        arcs = np.abs(np.sin(np.arctan2(fy, fx) * 5 + nz * 8 + t * 6)) ** 6 * np.exp(-((r - 0.55) / 0.25) ** 2)
        I = np.exp(-(r / 0.4) ** 2) + arcs * 0.8
        return to_rgba(I * (1 - 0.4 * t), col, 0.6, cut)
    if st == "streak":
        nz = fbm(w, h, w / 5, s, t * 4)
        I = np.exp(-(fy / (0.25 + 0.25 * (1 - (fx + 1) / 2))) ** 2) * np.clip((fx + 1) / 2 * 1.3, 0, 1) * (0.6 + nz * 0.7)
        I += soft(w, h, w * 0.8, h / 2, w * 0.15, h * 0.2)
        return to_rgba(I, col, 0.65, cut)
    if st in ("bolt", "darkbolt"):
        m = bolt_mask(w, h, s + i * 7, max(2, w // 22), 2)
        glow = np.array(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(w / 16))) / 255.0
        fade = 1 - 0.5 * t
        if st == "darkbolt":   # núcleo preto (alfa alto, cor escura) com contorno violeta
            out = np.zeros((h, w, 4)); g = np.clip(glow * 3, 0, 1)
            out[..., :3] = np.array(col)[None, None, :] * (1 - m[..., None]) * 0.9 + 10 * m[..., None]
            out[..., 3] = np.clip(np.maximum(m, g * 0.8) * fade, 0, 1) * 255
            return out.astype(np.uint8)
        return to_rgba((m * 1.2 + glow * 1.6) * fade, col, 0.55, cut)
    if st == "ball":
        r = np.sqrt(fx * fx + fy * fy); acc = np.exp(-(r / 0.35) ** 2)
        for k in range(3): acc = acc + bolt_mask(w, h, s + i * 11 + k, max(1, w // 32), 0) * np.exp(-(r / 0.8) ** 2) * 0.8
        return to_rgba(acc * (1 - 0.5 * t), col, 0.55, cut)
    if st == "bubble":
        r = np.sqrt(fx * fx + fy * fy); R0 = 0.5 + 0.35 * t; th = 0.12 * (1 - t) + 0.03
        ring = np.exp(-((r - R0) / th) ** 2)
        if t > 0.5: ring *= (np.sin(np.arctan2(fy, fx) * 6) > 0.2 - t)    # estoura em pedaços
        I = ring + soft(w, h, w * 0.38, h * 0.36, w * 0.07, h * 0.07) * (1 - t)
        return to_rgba(I, col, 0.9, cut)
    if st == "gust":
        r = np.sqrt(fx * fx + fy * fy); a = np.arctan2(fy, fx)
        spiral = np.sin(a * 2 + r * 9 - t * 9)
        I = np.clip(spiral - 0.55, 0, 1) * 2.2 * np.exp(-((r - 0.55) / 0.35) ** 2) * (1 - 0.6 * t)
        return to_rgba(I, col, 0.9, cut)
    if st == "circle":
        return magic_circle(w, h, s)
    I = soft(w, h, w / 2, h / 2, w * 0.3, h * 0.3) * (1 - 0.5 * t)
    return to_rgba(I, col, 0.6, cut)
def magic_circle(w, h, s):
    S = 2; im = Image.new("L", (w * S, h * S), 0); d = ImageDraw.Draw(im); c = w * S / 2
    def ring(r, wd): d.ellipse([c - r, c - r, c + r, c + r], outline=255, width=wd)
    R = c * 0.96
    ring(R, 10); ring(R * 0.9, 5); ring(R * 0.62, 7); ring(R * 0.55, 3); ring(R * 0.2, 6)
    for k in range(2):   # hexagrama
        pts = [(c + R * 0.62 * math.cos(math.radians(90 + k * 60 + j * 120)), c + R * 0.62 * math.sin(math.radians(90 + k * 60 + j * 120))) for j in range(3)]
        d.polygon(pts, outline=255, width=6)
    G = np.random.default_rng(s)
    for j in range(48):   # "runas": traços originais entre os anéis externos
        a = j / 48 * 2 * math.pi; r0, r1 = R * 0.915, R * 0.965
        cx, cy = c + math.cos(a) * (r0 + r1) / 2, c + math.sin(a) * (r0 + r1) / 2; sz = R * 0.02
        for _ in range(3):
            p = G.integers(0, 4); q = G.integers(0, 4)
            d.line([(cx + (p - 1.5) * sz, cy - sz * 1.4), (cx + (q - 1.5) * sz, cy + sz * 1.4)], fill=255, width=3)
    for j in range(12):
        a = j / 12 * 2 * math.pi; d.line([(c + math.cos(a) * R * 0.62, c + math.sin(a) * R * 0.62), (c + math.cos(a) * R * 0.88, c + math.sin(a) * R * 0.88)], fill=255, width=3)
        x, y = c + math.cos(a) * R * 0.75, c + math.sin(a) * R * 0.75; d.ellipse([x - 14, y - 14, x + 14, y + 14], outline=255, width=4)
    m = np.array(im.resize((w, h), Image.LANCZOS)) / 255.0
    g = np.array(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(w / 90))) / 255.0
    out = np.zeros((h, w, 4)); out[..., :3] = 255; out[..., 3] = np.clip(m + g * 0.6, 0, 1) * 255
    return out.astype(np.uint8)
def gen_particle(path, users):
    name = os.path.basename(path)
    for kind, (f, d) in users:
        b = d["components"].get("minecraft:particle_appearance_billboard", {}); uv = b.get("uv", {})
        mat = d["description"]["basic_render_parameters"].get("material", "particles_blend"); cut = mat != "particles_blend"
        tw, th = int(uv.get("texture_width", 64)), int(uv.get("texture_height", 64))
        im = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        fb = uv.get("flipbook")
        if fb:
            (bu, bv), (sw, sh) = fb.get("base_UV", [0, 0]), fb["size_UV"]; (su, sv) = fb.get("step_UV", [0, sh])
            n = int(fb.get("max_frame", 1)) if isinstance(fb.get("max_frame"), (int, float)) else max(1, th // sh)
            for i in range(n):
                fr = part_frame(name, int(sw), int(sh), i, n, cut)
                im.alpha_composite(Image.fromarray(fr, "RGBA"), (int(bu + su * i), int(bv + sv * i)))
        else:
            (u, v) = uv.get("uv", [0, 0]) if isinstance(uv.get("uv"), list) else (0, 0)
            (sw, sh) = uv.get("uv_size", [tw, th]) if isinstance(uv.get("uv_size"), list) else (tw, th)
            fr = part_frame(name, int(sw), int(sh), 0, 1, cut)
            im.alpha_composite(Image.fromarray(fr, "RGBA"), (int(u), int(v)))
        return im
    return None

# ============================================================================ ÍCONES 32x32
def icon(name):
    S = 8; W = 32 * S; im = Image.new("RGBA", (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    def P(*pts): return [(x * S, y * S) for x, y in pts]
    if "pena" in name:
        light = "celestial" in name
        vane, edge, quill = ((250, 248, 240), (225, 190, 90), (230, 200, 120)) if light else ((45, 35, 60), (140, 80, 200), (90, 70, 110))
        # pena na diagonal (base embaixo-esquerda, ponta em cima-direita)
        d.polygon(P((5, 27), (9, 17), (16, 9), (25, 4), (28, 5), (25, 12), (18, 20), (10, 26)), fill=edge)
        d.polygon(P((6, 26), (10, 17.5), (16.5, 10), (25, 5.5), (26.5, 6.5), (24, 12), (17.5, 19.5), (10, 25)), fill=vane)
        for k in range(6):   # barbas
            x = 11 + k * 2.6; y = 22 - k * 2.6
            d.line(P((x, y), (x - 3.5 + k * 0.2, y - 2.2)), fill=edge, width=S)
            d.line(P((x, y), (x + 2.2, y + 3.0)), fill=edge, width=S // 2 + 2)
        d.line(P((3, 29), (26, 6)), fill=quill, width=S + 2)
    elif "rimuru_outfit" in name:
        coat, trim, acc = (32, 34, 48), (185, 205, 235), (90, 170, 255)
        if name.endswith("chest"):
            d.polygon(P((6, 7), (12, 4), (16, 7), (20, 4), (26, 7), (29, 16), (25, 17), (24, 28), (8, 28), (7, 17), (3, 16)), fill=coat, outline=(12, 12, 18), width=S)
            d.polygon(P((12, 4), (16, 12), (20, 4)), fill=trim); d.line(P((16, 12), (16, 27)), fill=acc, width=S)
            d.line(P((8, 27), (24, 27)), fill=trim, width=S)
        elif name.endswith("legs"):
            d.polygon(P((8, 4), (24, 4), (25, 29), (18, 29), (16, 12), (14, 29), (7, 29)), fill=coat, outline=(12, 12, 18), width=S)
            d.line(P((8, 6), (24, 6)), fill=trim, width=S); d.line(P((16, 6), (16, 11)), fill=acc, width=S // 2)
        else:
            for x0 in (4, 17):
                d.polygon(P((x0 + 1, 10), (x0 + 6, 10), (x0 + 7, 22), (x0 + 11, 24), (x0 + 11, 28), (x0, 28)), fill=coat, outline=(12, 12, 18), width=S)
                d.line(P((x0 + 1, 12), (x0 + 6, 12)), fill=trim, width=S)
    else:
        d.ellipse(P((6, 6), (26, 26)), fill=(150, 150, 170), outline=(60, 60, 70), width=S)
    return im.resize((32, 32), Image.LANCZOS)

# ============================================================================ ENTIDADES (Ranga, cavaleiro, cauda)
def ranga_styler(ctx):
    b, face, fy, n = ctx["bone"].lower(), ctx["face"], ctx["fy"], ctx["n"]
    base = (110, 124, 150); k = SHADE[face]
    if face == "down": base = (196, 204, 218)
    elif face == "up": base = (88, 98, 122)
    if "horn" in b: base = (230, 222, 196)
    if "leg" in b or b.startswith("cube_r") and ctx["p"][1] < 3:
        if ctx["p"][1] < 1.2: base = (60, 64, 76)    # patas
    if b == "head" and face == "north" and 0.3 < fy < 0.5 and (0.12 < ctx["fx"] < 0.32 or 0.68 < ctx["fx"] < 0.88): base = (255, 200, 60)   # olhos
    if b == "head" and face == "north" and fy > 0.75 and 0.38 < ctx["fx"] < 0.62: base = (30, 30, 36)   # focinho
    if "ear" in b and face == "north": base = (70, 60, 80)
    return shade(base, k * (0.94 + 0.06 * math.sin(ctx["x"] * 1.7)), n * 6) + (255,)
def knight_styler(ctx):
    c, face, fx, fy, n = ctx["cube"], ctx["face"], ctx["fx"], ctx["fy"], ctx["n"]
    outer = isinstance(c.get("uv"), list) and list(c["uv"]) in ([32, 0], [16, 32], [40, 32], [0, 32], [48, 48], [0, 48])   # 2a camada da skin 64x64
    b = ctx["bone"]; k = SHADE[face]; steel, dark, blue, gold, skin = (175, 182, 194), (70, 74, 84), (40, 62, 140), (220, 180, 70), (214, 170, 135)
    if b == "head":
        if outer:
            if face == "north" and 0.3 < fy < 0.95 and 0.18 < fx < 0.82: return None   # rosto à mostra
            if face == "up" and 0.42 < fx < 0.58: return shade(blue, k) + (255,)
            return shade(steel, k, n * 5) + (255,)
        if face == "north":
            if 0.45 < fy < 0.58 and (0.18 < fx < 0.36 or 0.64 < fx < 0.82): return (40, 50, 80, 255) if fx < 0.3 or fx > 0.7 else (245, 245, 245, 255)
            if 0.72 < fy < 0.78 and 0.36 < fx < 0.64: return (150, 100, 85, 255)
            if fy < 0.25: return (90, 60, 35, 255)
            return shade(skin, 1.0, n * 3) + (255,)
        return shade((90, 60, 35) if fy < 0.5 or face != "down" else skin, k, n * 4) + (255,)
    if outer:
        if b == "body" and face == "north" and 0.3 < fy < 0.55 and abs(fx - 0.5) < 0.12: return gold + (255,)
        if "Leg" in b and fy < 0.4: return None
        return shade(steel if fy < 0.85 or "Leg" in b else dark, k, n * 5) + (255,)
    col = blue if b in ("body",) or "Arm" in b else dark
    if "Arm" in b and fy > 0.8: col = skin
    if "Leg" in b and fy > 0.7: col = (50, 40, 34)
    return shade(col, k, n * 4) + (255,)
def tail_styler(ctx):
    face, x, y, n = ctx["face"], ctx["x"], ctx["y"], ctx["n"]
    base = (40, 120, 110) if face != "down" else (200, 190, 140)
    if face == "up" and (x % 4 == 0): base = (220, 70, 50)    # espinhos/crista
    k = SHADE[face] * (0.82 if (x + (y // 2) * 2) % 4 == 0 else 1.0)
    return shade(base, k, n * 6) + (255,)

# ============================================================================ geral
def fallback_entity(geo, name):
    h = seed(name) % 360
    import colorsys
    r, g, b = colorsys.hsv_to_rgb(h / 360, 0.35, 0.7); base = (int(r * 255), int(g * 255), int(b * 255))
    return paint_geo(geo, lambda ctx: shade(base, SHADE[ctx["face"]], ctx["n"] * 6) + (255,), name=name)

def generate(path, users):
    name = os.path.basename(path)
    kinds = {k for k, _ in users}
    if path.startswith("textures/entity/spell/"): return gen_spell(path, users)
    if path.startswith("textures/attachable/w_"):
        im = gen_weapon(path, users)
        if im is not None: return im
    if path.startswith("textures/models/armor/etheria_t_"):
        key = re.sub(r"_[12]$", "", name[len("etheria_t_"):])
        return paint_geo(FULL_ARMOR, armor_styler(key), name=name)
    if path.startswith("textures/models/armor/tensura/") and "shield" not in name:   # texturas das peças do upload (derivadas do jar): só reserva se faltarem
        key = re.sub(r"_layer_[12]$", "", name)
        return paint_geo(FULL_ARMOR, armor_styler(key), name=name)
    if path.startswith("textures/particle/") or kinds == {"particle"}:
        im = gen_particle(path, [u for u in users if u[0] == "particle"])
        if im is not None: return im
    if "item" in kinds or path.startswith("textures/items/"): return icon(name)
    ent = [u for k, u in users if k == "entity"]
    for f, tk, desc in ent:
        gm = desc.get("geometry", {})
        gid = gm.get(tk) or (gm.get("default") if len(gm) == 1 or tk == "default" else None)
        if tk.startswith("tr_tail"): gid = "geometry.tensura.race_liz_tail"
        if tk == "mim_knight": gid = gm.get("mim_knight")
        geo = geos().get(gid) if gid else None
        if not geo: continue
        if "ranga" in name: return paint_geo(geo, ranga_styler, name=name)
        if "knight" in name: return paint_geo(geo, knight_styler, name=name)
        if "tail" in name: return paint_geo(geo, tail_styler, name=name)
        return fallback_entity(geo, name)
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0)); ImageDraw.Draw(im).ellipse([3, 3, 12, 12], fill=(200, 200, 210, 255)); return im

def missing_geos():
    """peças de armadura etheria_t_* cujo .geo também falta (o .geo era derivado do jar): gera um modelo simples"""
    out = []
    G = geos()
    for f in sorted(glob.glob(RP + "/attachables/*.json")):
        try: desc = load(f)["minecraft:attachable"]["description"]
        except Exception: continue
        for gid in desc.get("geometry", {}).values():
            m = re.match(r"geometry\.etheria_t_(.+)_(helmet|chest|legs|boots)$", gid)
            if m and gid not in G: out.append((gid, m.group(2)))
    return out

def main():
    args = sys.argv[1:]
    out_root = args[args.index("--out") + 1] if "--out" in args else RP
    miss = scan()
    if "--list" in args:
        for p in miss: print(p)
        print(len(miss), "texturas ausentes", file=sys.stderr); return
    made = 0
    for gid, part in missing_geos():
        fp = os.path.join(out_root, "models/entity", gid.replace("geometry.", "") + ".geo.json")
        if os.path.exists(fp): continue
        os.makedirs(os.path.dirname(fp), exist_ok=True); json.dump(armor_geo(gid, part), open(fp, "w"), indent=1); made += 1
    if made: print(made, "modelos de armadura de reserva"); GEO_RESET()
    n = 0
    for p, users in miss.items():
        fp = os.path.join(out_root, p + ".png")
        if os.path.exists(fp): continue
        try: im = generate(p, users)
        except Exception as e:
            print("falhou", p, e); continue
        if im is None: continue
        os.makedirs(os.path.dirname(fp), exist_ok=True); im.save(fp, optimize=True); n += 1
    print(n, "texturas de reserva geradas" + (" em " + out_root if out_root != RP else ""))
def GEO_RESET():
    global GEO; GEO = None

if __name__ == "__main__": main()
