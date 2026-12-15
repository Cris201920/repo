# 10.x - CUTSCENE DE MAGIA: texturas desenhadas por script + emissores "cin_*" (1 spawnParticle = dezenas/centenas de partículas).
# Gera (idempotente, sem nada de mod de terceiros):
#   RP/textures/particle/etheria_cine.png          atlas 8x4 de 128 px: anel dourado em flipbook (4 quadros), risco, brilho, estrelas, anéis de choque,
#                                                  orbe, pena, runa; coluna 7 = espada de luz (128x512)
#   RP/textures/particle/etheria_cine_circles.png  2 círculos mágicos gigantes de 512 px (selo rúnico com hexagrama / "relógio" celeste)
#   RP/particles/cin_*.json                        7 emissores parametrizados por variáveis Molang (ver systems/spellcine.js)
# Regras do projeto: vida de toda partícula <= 2 s (math.min(2, v.life)), num_particles com teto fixo (math.clamp), sem colisão,
# só emitter_rate_instant + emitter_lifetime_once, motion_parametric, billboard lookat_xyz / lookat_direction / emitter_transform_xz, tinting.
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import vfx_paint as VP

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
TEX = os.path.join(RP, "textures", "particle")
PART = os.path.join(RP, "particles")

# ============================================================ atlas 8x4 (128 px), desenhado em 256 px e reduzido
S, SS = 128, 256
TILES = {"ring0": 0, "ring1": 1, "ring2": 2, "ring3": 3, "streak": 4, "glow": 5, "flare4": 6,
         "flare8": 8, "ringthin": 9, "ringthick": 10, "star": 11, "orb": 12, "feather": 13, "rune": 14}
yy, xx = np.mgrid[0:SS, 0:SS].astype(np.float32)
X = (xx - (SS - 1) / 2) / (SS / 2)
Y = (yy - (SS - 1) / 2) / (SS / 2)
R = np.sqrt(X * X + Y * Y)
ANG = np.arctan2(Y, X)
g = lambda x, s: np.exp(-(x / s) ** 2)

def im(a, rgb=(1, 1, 1)):
    a = np.clip(a, 0, 1)
    c = np.ones(a.shape + (3,), np.float32) * np.array(rgb, np.float32)
    return Image.fromarray(np.dstack([c * 255, a[..., None] * 255]).astype(np.uint8), "RGBA")

def ring_frame(k):
    """anel dourado brilhante (vídeo de referência): núcleo quente + 2-3 anéis concêntricos + halo; k = quadro 0..3 (anéis pulsam para fora)."""
    ph = k / 4.0
    a = g(R, 0.13) * 1.25 + g(R, 0.3) * 0.35                       # núcleo
    for i, (r0, w, amp) in enumerate(((0.34, 0.035, 1.0), (0.58, 0.03, 0.85), (0.8, 0.025, 0.55))):
        rr = r0 + 0.07 * ((ph + i * 0.33) % 1.0)
        fade = 1 - ((ph + i * 0.33) % 1.0) * 0.55
        a = a + g(R - rr, w) * amp * fade + g(R - rr, w * 4) * 0.18 * fade
    # 4 "brilhos" girando no anel externo (sensação de moeda/espiral)
    a = a + g(R - 0.58, 0.05) * (np.cos(ANG * 2 + ph * 6.283) ** 16) * 0.6
    return a * (R < 1)

# 8.29: brilhos/riscas/anéis repintados (tools/vfx_paint.py): bloom pintado sem raios de lens flare, anéis com frente nítida e degradê
CNEW = {"glow": VP.glow_soft, "streak": VP.streak_beam, "flare4": lambda: VP.bloom(0.12, 0.3, 1.3), "flare8": lambda: VP.bloom(0.12, 0.34, 1.3),
        "ringthin": VP.ring_soft, "ringthick": lambda: VP.shock_frame(0), "orb": lambda: VP.bloom(0.2, 0.3, 1.3)}
def tile(name):
    if name in CNEW: return CNEW[name]()
    if name.startswith("ring") and name[4:].isdigit(): return im(ring_frame(int(name[4:])))
    if name == "streak": return im(g(X, 0.09) * np.clip(1 - np.abs(Y) ** 1.6, 0, 1) + 0.35 * g(X, 0.03) * np.clip(1 - np.abs(Y), 0, 1))
    if name == "glow": return im(g(R, 0.5) * 0.95)
    if name == "flare4":
        a = g(R, 0.12) * 1.2 + 0.9 * g(X, 0.025) * np.exp(-np.abs(Y) * 2.2) + 0.9 * g(Y, 0.025) * np.exp(-np.abs(X) * 2.2) + 0.3 * g(R, 0.45)
        return im(a * (R < 1))
    if name == "flare8":
        rays = np.abs(np.cos(ANG * 4)) ** 30
        return im((g(R, 0.12) * 1.2 + rays * np.exp(-R * 2.0) * 0.95 + 0.3 * g(R, 0.5)) * (R < 1))
    if name == "ringthin": return im(g(R - 0.86, 0.035) + 0.3 * g(R - 0.86, 0.1))
    if name == "ringthick": return im((g(R - 0.78, 0.09) + 0.4 * g(R - 0.66, 0.22) * (R < 0.86)) * 0.95)
    if name == "star":
        rays = np.abs(np.cos(ANG * 2)) ** 60
        return im((g(R, 0.08) * 1.3 + rays * np.exp(-R * 3.2) + 0.2 * g(R, 0.3)) * (R < 1))
    if name == "orb": return im(np.clip(g(R, 0.25) * 1.3 + g(R, 0.6) * 0.4, 0, 1))
    if name == "feather":
        spine = g(X, 0.03) * (np.abs(Y) < 0.85)
        vane = g(np.abs(X) - (0.85 - np.abs(Y + 0.1)) * 0.32, 0.12) * (np.abs(Y + 0.1) < 0.85) * 0.7
        return im((spine + vane) * (1 - 0.4 * np.abs(Y)))
    if name == "rune":
        img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = SS / 2
        d.ellipse([c - 100, c - 100, c + 100, c + 100], outline=(255, 255, 255, 255), width=7)
        d.ellipse([c - 70, c - 70, c + 70, c + 70], outline=(255, 255, 255, 220), width=4)
        for i in range(6):
            a = i * math.pi / 3
            d.line([c + math.cos(a) * 70, c + math.sin(a) * 70, c + math.cos(a + 2.09) * 70, c + math.sin(a + 2.09) * 70], fill=(255, 255, 255, 230), width=4)
        gl = img.filter(ImageFilter.GaussianBlur(6)); out = Image.new("RGBA", (SS, SS)); out.alpha_composite(gl); out.alpha_composite(img); return out
    raise KeyError(name)

def sword():
    """espada de luz dourada colossal (128x512, desenhada em 256x1024). Ponta para CIMA (direção do billboard = velocidade, igual a hq_rain)."""
    W, H = 256, 1024
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = W / 2
    gold, light, dark, gem = (255, 205, 90, 255), (255, 244, 200, 255), (190, 120, 30, 255), (220, 30, 40, 255)
    # lâmina (ponta em y=10, base em y=700)
    d.polygon([(c, 8), (c + 62, 150), (c + 62, 700), (c - 62, 700), (c - 62, 150)], fill=gold)
    d.polygon([(c, 30), (c + 40, 160), (c + 40, 690), (c - 40, 690), (c - 40, 160)], fill=light)
    d.line([(c, 60), (c, 680)], fill=(255, 255, 255, 255), width=10)           # sulco central brilhante
    for y in range(220, 680, 120): d.polygon([(c, y), (c + 16, y + 30), (c, y + 60), (c - 16, y + 30)], fill=dark)   # gravuras
    # guarda
    d.rectangle([c - 122, 700, c + 122, 752], fill=gold); d.rectangle([c - 122, 700, c + 122, 712], fill=light)
    d.polygon([(c - 122, 700), (c - 128, 680), (c - 104, 700)], fill=gold); d.polygon([(c + 122, 700), (c + 128, 680), (c + 104, 700)], fill=gold)
    d.rectangle([c - 26, 704, c + 26, 748], fill=gem)
    # cabo + pomo
    d.rectangle([c - 26, 752, c + 26, 940], fill=dark)
    for y in range(760, 940, 26): d.line([(c - 26, y), (c + 26, y + 14)], fill=gold, width=6)
    d.ellipse([c - 44, 930, c + 44, 1016], fill=gold); d.ellipse([c - 18, 956, c + 18, 992], fill=gem)
    glow = img.filter(ImageFilter.GaussianBlur(14))
    a = np.asarray(glow).astype(np.float32); a[..., 3] *= 0.9
    out = Image.fromarray(a.astype(np.uint8), "RGBA"); out.alpha_composite(img)
    return out.resize((128, 512), Image.LANCZOS)

def build_atlas():
    atlas = Image.new("RGBA", (8 * S, 4 * S), (0, 0, 0, 0))
    for n, i in TILES.items():
        atlas.paste(tile(n).resize((S, S), Image.LANCZOS), ((i % 8) * S, (i // 8) * S))
    atlas.paste(sword(), (7 * S, 0))
    atlas.save(os.path.join(TEX, "etheria_cine.png"), optimize=True)

# ============================================================ círculos gigantes (2 x 512 px, desenhados em 1024)
def circle_img(kind):
    N = 1024; img = Image.new("RGBA", (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(img); c = N / 2; W = (255, 255, 255, 255)
    ring = lambda r, w, a=255: d.ellipse([c - r, c - r, c + r, c + r], outline=(255, 255, 255, a), width=w)
    pt = lambda r, a: (c + math.cos(a) * r, c + math.sin(a) * r)
    if kind == 0:   # selo rúnico: anéis duplos, faixa de runas, hexagrama, estrela de 8 pontas, sol central
        ring(500, 10); ring(470, 5); ring(380, 8); ring(350, 4)
        for i in range(48):       # runas na faixa 380..470
            a = i / 48 * 2 * math.pi; r0 = 395; k = i % 5
            p = [pt(r0, a), pt(r0 + 60, a)]
            d.line(p, fill=W, width=6)
            if k in (0, 2): d.line([pt(r0 + 30, a - 0.03), pt(r0 + 30, a + 0.05)], fill=W, width=6)
            if k in (1, 3): d.line([pt(r0 + 15, a), pt(r0 + 45, a + 0.05)], fill=W, width=5)
            if k == 4: d.ellipse([pt(r0 + 40, a)[0] - 9, pt(r0 + 40, a)[1] - 9, pt(r0 + 40, a)[0] + 9, pt(r0 + 40, a)[1] + 9], outline=W, width=4)
        for t in range(2):
            pts = [pt(350, t * math.pi / 3 + i * 2 * math.pi / 3 - math.pi / 2) for i in range(3)]
            d.polygon(pts, outline=W, width=8)
        ring(175, 6)
        for i in range(8):
            a = i * math.pi / 4
            d.polygon([pt(175, a - 0.25), pt(330, a), pt(175, a + 0.25)], outline=W, width=5)
        ring(90, 8)
        for i in range(16): d.line([pt(20, i * math.pi / 8), pt(85, i * math.pi / 8)], fill=W, width=5)
    else:            # "relógio" celeste (vídeo): muitos anéis finos, marcas de hora, raios, sol no centro
        for r, w in ((505, 6), (488, 3), (440, 8), (420, 3), (330, 5), (300, 3), (210, 6), (120, 5)): ring(r, w)
        for i in range(120):
            a = i / 120 * 2 * math.pi; L = 40 if i % 10 == 0 else 22 if i % 5 == 0 else 12
            d.line([pt(488 - L, a), pt(488, a)], fill=W, width=5 if i % 10 == 0 else 3)
        for i in range(12):
            a = i / 12 * 2 * math.pi
            d.line([pt(300, a), pt(420, a)], fill=W, width=4)
            q = pt(372, a + math.pi / 12); d.ellipse([q[0] - 18, q[1] - 18, q[0] + 18, q[1] + 18], outline=W, width=5)
        for i in range(24):
            a = i / 24 * 2 * math.pi
            d.polygon([pt(120, a - 0.08), pt(205, a), pt(120, a + 0.08)], fill=(255, 255, 255, 200))
        for i in range(36): d.line([pt(30, i / 36 * 6.283), pt(110, i / 36 * 6.283)], fill=(255, 255, 255, 220), width=3)
        d.ellipse([c - 40, c - 40, c + 40, c + 40], fill=W)
    gl = img.filter(ImageFilter.GaussianBlur(10)); out = Image.new("RGBA", (N, N)); out.alpha_composite(gl); out.alpha_composite(gl); out.alpha_composite(img)
    return out.resize((512, 512), Image.LANCZOS)

def build_circles():
    atlas = Image.new("RGBA", (1024, 512), (0, 0, 0, 0))
    for k in range(2): atlas.paste(circle_img(k), (k * 512, 0))
    atlas.save(os.path.join(TEX, "etheria_cine_circles.png"), optimize=True)

# ============================================================ emissores
R1, R2, R3, R4 = (f"v.particle_random_{i}" for i in range(1, 5))
AGE = "v.particle_age"
LIFE = "math.max(0.05,math.min(2,v.life))"
DLY = f"(math.mod({R4}*13.7,1)*v.stag)"
A = f"math.max(0,{AGE}-{DLY})"
TT = f"math.min(1,{A}/math.max(0.05,{LIFE}-v.stag))"
ON = f"({AGE}<{DLY}?0:1)"
EV = f"(v.lin*{TT}+(1-v.lin)*(1-math.pow(1-{TT},2)))"
COL = [f"v.r+(v.r2-v.r)*{TT}", f"v.g+(v.g2-v.g)*{TT}", f"v.b+(v.b2-v.b)*{TT}"]
ALPHA = f"{ON}*v.a*math.min(1,{A}*v.fin)*(1-math.pow({TT},v.fo))"
SZJ = f"(0.6+0.8*math.mod({R3}*7.31+{R2}*3.17,1))"
U8 = lambda t: f"math.mod({t},8)*128"
V8 = lambda t: f"math.floor(({t})/8)*128"

def effect(ident, tex, material, num, comps, maxc):
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": ident, "basic_render_parameters": {"material": material, "texture": f"textures/particle/{tex}"}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": num if isinstance(num, (int, float)) else f"math.clamp({num},1,{maxc})"},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": LIFE},
            **comps}}}

def bb(size, mode, uv, uvs=(128, 128), tw=1024, th=512, direction=None):
    o = {"size": size, "facing_camera_mode": mode, "uv": {"texture_width": tw, "texture_height": th, "uv": uv, "uv_size": list(uvs)}}
    if direction: o["direction"] = {"mode": "custom", "custom_direction": direction}
    return o

MAXC = {"orbs": 200, "streaks": 220, "circle": 3, "swords": 48, "shock": 8, "flash": 8, "beam": 10}

def emitters():
    out = {}
    tint = {"minecraft:particle_appearance_tinting": {"color": COL + [ALPHA]}}
    # ---- cin_orbs: anéis/orbes dourados numa casca esférica parcial (domo, coroa, asas em leque, esfera, implosão) com flipbook
    az = f"(v.a0+{R1}*v.span+v.sw*{A})"
    bt = f"(v.b0+math.sqrt({R2})*(v.b1-v.b0))"
    rad = f"((v.r0+(v.r1-v.r0)*{EV})*(1-v.rj+2*v.rj*{R3}))"
    pos = [f"(math.sin({bt})*(math.cos({az})*v.p{a}+math.sin({az})*v.q{a})+math.cos({bt})*v.n{a})*{rad}+v.n{a}*v.rise*{A}" for a in "xyz"]
    idx = f"(v.t0+math.mod(math.floor({A}*v.fps+{R4}*4),math.max(1,v.nf)))"
    size = f"{ON}*math.max(0,v.size*{SZJ}*(1+v.grow*{TT})*(1+v.pulse*math.sin({A}*v.pf+{R1}*360)))"
    out["cin_orbs"] = effect("etheria:cin_orbs", "etheria_cine", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": pos, "rotation": f"{R2}*360+v.spin*{A}"},
        "minecraft:particle_appearance_billboard": bb([size, size], "lookat_xyz", [U8(idx), V8(idx)]), **tint}, MAXC["orbs"])
    # ---- cin_streaks: faíscas-riscas esticadas na direção do movimento (explosão radial, fluxo direcional, implosão de carga)
    zz = f"(1-2*{R2})"; ss = f"math.sqrt(math.max(0,1-{zz}*{zz}))"; th = f"({R1}*360)"
    d0 = [f"({ss}*math.cos{th})", f"({zz}*v.fy+v.up)", f"({ss}*math.sin{th})"]
    dd = [f"({d0[i]}*(1-v.kl+v.kl*v.spread)+v.l{a}*v.kl)" for i, a in enumerate("xyz")]
    dist = f"(v.rad0+v.dist*(0.45+0.55*{R3})*{EV})"
    spos = [f"{dd[i]}*{dist}+{d0[i]}*v.src" for i in range(3)]
    sw_ = f"{ON}*v.w*{SZJ}"
    sl = f"{ON}*v.len*(0.35+0.65*(1-{TT}))*(0.6+0.8*{R3})"
    out["cin_streaks"] = effect("etheria:cin_streaks", "etheria_cine", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": spos},
        "minecraft:particle_appearance_billboard": bb([sw_, sl], "lookat_direction", [U8("v.t1"), V8("v.t1")], direction=dd), **tint}, MAXC["streaks"])
    # ---- cin_circle: círculo mágico gigante deitado (no chão ou no céu), entra crescendo e gira
    grow = f"(1-math.pow(1-math.min(1,{AGE}/math.max(0.05,v.gin)),3))"
    csz = f"v.size*{grow}*(1+v.pa*math.sin({AGE}*540))"
    out["cin_circle"] = effect("etheria:cin_circle", "etheria_cine_circles", "particles_add", 1, {
        "minecraft:particle_motion_parametric": {"relative_position": [0, 0, 0], "rotation": f"v.a0+v.rot*{AGE}"},
        "minecraft:particle_appearance_billboard": bb([csz, csz], "emitter_transform_xz", ["v.tile*512", 0], uvs=(512, 512), tw=1024, th=512),
        "minecraft:particle_appearance_tinting": {"color": ["v.r", "v.g", "v.b", f"v.a*math.min(1,{AGE}*v.fin)*math.min(1,({LIFE}-{AGE})*v.fout)"]}}, 1)
    # ---- cin_swords: espadas de luz caindo do céu (uma colossal por chamada ou chuva de pequenas), param fincadas no chão
    ang = f"({R3}*360)"; rr = f"(math.sqrt({R2})*v.rr)"
    k = f"math.min(1,{A}/math.max(0.05,v.fall))"
    wpos = [f"v.lx*{R1}*v.lrand+math.cos{ang}*{rr}", f"v.y0+(v.hh-v.y0)*(1-{k}*{k})", f"v.lz*{R1}*v.lrand+math.sin{ang}*{rr}"]
    out["cin_swords"] = effect("etheria:cin_swords", "etheria_cine", "particles_blend", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": wpos},
        "minecraft:particle_appearance_billboard": bb([f"{ON}*v.w*(0.85+0.3*{R3})", f"{ON}*v.len*(0.85+0.3*{R3})"], "lookat_direction", [896, 0], uvs=(128, 512), direction=["0", "-1", "0"]),
        "minecraft:particle_appearance_tinting": {"color": ["v.r", "v.g", "v.b", f"{ON}*v.a*math.min(1,(1-{TT})*4)*math.min(1,{A}*12)"]}}, MAXC["swords"])
    # ---- cin_shock: anéis de choque deitados que se expandem em sequência (concêntricos)
    shs = f"{ON}*(v.s0+(v.s1-v.s0)*(1-math.pow(1-{TT},2)))*(1-v.rj+2*v.rj*{R3})"
    out["cin_shock"] = effect("etheria:cin_shock", "etheria_cine", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": [0, f"{R1}*v.hj", 0], "rotation": f"{R2}*360"},
        "minecraft:particle_appearance_billboard": bb([shs, shs], "emitter_transform_xz", [U8("v.t1"), V8("v.t1")]), **tint}, MAXC["shock"])
    # ---- cin_flash: clarão/bloom (estrela de 4/8 raios ou brilho) que cresce e some rápido
    fr = f"v.rad*{R1}"
    fpos = [f"math.cos({R2}*360)*{fr}", f"({R3}-0.5)*2*{fr}", f"math.sin({R2}*360)*{fr}"]
    fsz = f"{ON}*v.size*(0.7+0.6*{R3})*(1+v.grow*{TT})"
    out["cin_flash"] = effect("etheria:cin_flash", "etheria_cine", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": fpos, "rotation": f"{R4}*90+v.spin*{A}"},
        "minecraft:particle_appearance_billboard": bb([fsz, fsz], "lookat_xyz", [U8("v.t1"), V8("v.t1")]), **tint}, MAXC["flash"])
    # ---- cin_beam: coluna de luz vertical que cresce do chão ao céu
    gb = f"(1-math.pow(1-math.min(1,{A}/math.max(0.05,v.gin)),3))"
    bpos = [f"({R1}-0.5)*v.jit", f"v.h*0.5*{gb}", f"({R2}-0.5)*v.jit"]
    out["cin_beam"] = effect("etheria:cin_beam", "etheria_cine", "particles_add", "v.count", {
        "minecraft:particle_motion_parametric": {"relative_position": bpos},
        "minecraft:particle_appearance_billboard": bb([f"{ON}*v.w*(0.6+0.8*{R3})*(1+v.pulse*math.sin({A}*900+{R4}*360))", f"{ON}*v.h*0.5*{gb}"], "lookat_direction",
                                                       [U8("v.t1"), V8("v.t1")], direction=["0", "1", "0"]), **tint}, MAXC["beam"])
    return out

def main():
    os.makedirs(TEX, exist_ok=True)
    build_atlas(); build_circles()
    for name, j in emitters().items():
        with open(os.path.join(PART, name + ".json"), "w") as f: json.dump(j, f, indent=1)
    print("ok: etheria_cine.png, etheria_cine_circles.png,", ", ".join(sorted(emitters())))

if __name__ == "__main__":
    main()
