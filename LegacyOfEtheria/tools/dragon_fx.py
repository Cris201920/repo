"""8.26 — Efeitos dos Dragões Verdadeiros ANCORADOS às animações (chamado por tools/dragons_ref.py ao final; idempotente).
Gera:
  RP/particles/dragonfx.json            etheria:dragonfx — UMA chamada solta N partículas (variable.count) numa forma escolhida por variable.mode:
                                        0 anel que se expande (onda de impacto) · 1 explosão esférica/hemisférica · 2 jato em cone (sopro/vento)
                                        3 implosão (concentração de energia) · 4 espiral subindo (aura). Posições paramétricas relativas ao ponto
                                        de emissão (nunca seguem a câmera nem 'flutuam' fora do lugar); vida curta (<= 1,6 s).
  BP/scripts/data/dragonfx.gen.js       âncoras (boca, olhos, peito, pontas das asas, ponta da cauda, pés) em px do modelo, CALCULADAS das poses
                                        das próprias animações no instante do efeito (ex.: boca no 0,9 s do sopro), escala de cada entidade e
                                        duração de cada ação (o script segura etheria:dact o tempo todo da animação)."""
import json, os, re
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP"); BP = os.path.join(ROOT, "LegacyOfEtheria_BP")

# ---------------------------------------------------------------- partícula
def particle():
    A = "(v.particle_random_1*360)"; U = "(v.particle_random_2*2-1)"; S = f"math.sqrt(math.max(0,1-{U}*{U}))"; R3 = "v.particle_random_3"; R4 = "v.particle_random_4"
    age = "v.particle_age"; k = f"(1-{age}/v.particle_lifetime)"; grav = f"0.5*v.ay*{age}*{age}"
    Uy = f"(v.up>0?math.abs({U})*v.up:{U})"
    mode = lambda m0, m1, m2, m3, m4: f"(v.mode<0.5?{m0}:(v.mode<1.5?{m1}:(v.mode<2.5?{m2}:(v.mode<3.5?{m3}:{m4}))))"
    ringr = f"(v.rad+v.spd*{age}*(0.85+0.3*{R3}))"; sph = f"v.spd*{age}*(0.4+0.6*{R3})"; cone = f"v.spd*{age}*(0.6+0.6*{R3})"
    spa = f"({A}+v.spd*120*{age})"; spr = f"v.rad*(0.4+0.6*{R3})"
    x = mode(f"math.cos({A})*{ringr}", f"math.cos({A})*{S}*{sph}", f"(v.dx+v.spread*math.cos({A})*{R4})*{cone}", f"math.cos({A})*{S}*v.rad*{k}", f"math.cos({spa})*{spr}")
    y = mode(f"v.y0+v.up*{age}", f"{Uy}*{sph}+{grav}", f"(v.dy+v.spread*{U}*0.7)*{cone}+{grav}", f"{U}*v.rad*0.6*{k}", f"v.y0*{R3}+v.up*{age}*(0.5+{R3})")
    z = mode(f"math.sin({A})*{ringr}", f"math.sin({A})*{S}*{sph}", f"(v.dz+v.spread*math.sin({A})*{R4})*{cone}", f"math.sin({A})*{S}*v.rad*{k}", f"math.sin({spa})*{spr}")
    sz = f"v.size*(0.6+0.8*{R3})*(1+v.grow*{age}/v.particle_lifetime)"
    mix = f"({R4}<v.mix)"
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": "etheria:dragonfx", "basic_render_parameters": {"material": "particles_blend", "texture": "textures/particle/etheria_atlas"}},
        "components": {
            "minecraft:emitter_rate_instant": {"num_particles": "math.clamp(variable.count, 1, 150)"},
            "minecraft:emitter_lifetime_once": {"active_time": 0.05},
            "minecraft:emitter_shape_point": {"offset": [0, 0, 0]},
            "minecraft:particle_lifetime_expression": {"max_lifetime": "math.clamp(variable.life, 0.1, 1.6)*(0.75+0.5*v.particle_random_3)"},
            "minecraft:particle_motion_parametric": {"relative_position": [x, y, z]},
            "minecraft:particle_appearance_billboard": {"size": [sz, sz], "facing_camera_mode": "lookat_xyz",
                "uv": {"texture_width": 128, "texture_height": 128, "uv": [f"({mix}?v.tu2:v.tu)*16", f"({mix}?v.tv2:v.tv)*16"], "uv_size": [16, 16]}},
            "minecraft:particle_appearance_tinting": {"color": [f"({mix}?v.r2:v.r)", f"({mix}?v.g2:v.g)", f"({mix}?v.b2:v.b)",
                f"v.a*math.min(1,{age}*8)*{k}"]}}}}

# ---------------------------------------------------------------- âncoras
# pose (nome) -> lista de (animação, tempo, peso) e contexto; ações aéreas somam sobre o pairar
POSES = {
    "idle": ([("idle", 0.6)], 0), "hover": ([("fly_hover", 0.3)], 1),
    "breath": ([("idle", 0.9), ("breath", 0.9)], 0), "breath_air": ([("fly_hover", 0.9), ("breath", 0.9)], 1),
    "roar": ([("idle", 0.6), ("roar", 0.6)], 0), "intimidate": ([("idle", 0.9), ("intimidate", 0.9)], 0),
    "power": ([("idle", 1.0), ("power", 1.0)], 0), "aura": ([("idle", 1.0), ("aura", 1.0)], 0),
    "wings": ([("idle", 0.7), ("wings", 0.7)], 0), "lunge": ([("idle", 0.65), ("lunge", 0.65)], 0),
    "stomp": ([("idle", 0.55), ("stomp", 0.55)], 0), "aircharge": ([("fly_hover", 0.7), ("aircharge", 0.7)], 1),
    "fast": ([("fly_fast", 0.3)], 3),
}

def anchors(name, info, A, geo_json, tex_path):
    from PIL import Image
    from dragon_render import Rig, pose_of
    Rg = Rig(geo_json, Image.open(tex_path) if os.path.exists(tex_path) else Image.new("RGBA", (4, 4)))
    fwd = np.asarray(info["head_fwd"], float)
    # boca: ponto do crânio mais à frente (no repouso), um pouco abaixo; olhos: pivôs; pontas das asas: dedo 0; cauda: fim da cadeia
    hp = [f[1] for f in Rg.faces if f[0] == "rb_head"]; P = np.concatenate(hp)
    mouth = P[np.argmax(P @ fwd)] - np.array([0, 2.0, 0]) - fwd * 2.0
    pts = {"mouth": ("rb_head", mouth)}
    for sd in ("l", "r"):
        if f"rb_eye_{sd}" in Rg.bones: pts[f"eye{sd}"] = (f"rb_eye_{sd}", np.array(Rg.bones[f"rb_eye_{sd}"]["pivot"], float))
    chest = "rb_chest" if info["kind"] == "western" else info["neck"][min(2, len(info["neck"]) - 1)]
    pts["chest"] = (chest, np.array(Rg.bones[chest]["pivot"], float))
    for sd, w in info.get("wings", {}).items(): pts[f"wing{sd}"] = (w["fingers"][0], np.asarray(w["T0"], float))
    tb = info["tail"][-1]; tf = [f[1] for f in Rg.faces if f[0] == tb]
    if tf:
        Q = np.concatenate(tf); c = np.array(Rg.bones[tb]["pivot"], float); pts["tail"] = (tb, Q[np.argmax(np.linalg.norm(Q - c, axis=1))])
    out = {}
    for pn, (seq, fly) in POSES.items():
        if any(a not in A for a, _ in seq): continue
        ctx = {"property": {"etheria:fly": 1 if fly in (1, 3) else 0, "etheria:bank": 0, "etheria:dact": 0, "etheria:dpose": 3 if fly == 3 else 0},
               "modified_move_speed": 0, "is_on_ground": 0 if fly else 1, "is_alive": 1}
        W = Rg.matrices(pose_of([(A[a], t, 1) for a, t in seq], ctx)); o = {}
        for k, (bn, p) in pts.items():
            M = W[bn]; q = M[:3, :3] @ p + M[:3, 3]; o[k] = [round(float(v), 1) for v in q]
        # a cabeça balança de lado no idle (tempo próprio, não cancela com a ação): boca/olhos na linha do centro (valor esperado)
        if "eyel" in o and "eyer" in o:
            mx = (o["eyel"][0] + o["eyer"][0]) / 2; o["eyel"][0] = round(o["eyel"][0] - mx, 1); o["eyer"][0] = round(o["eyer"][0] - mx, 1)
        o["mouth"][0] = 0.0; o["chest"][0] = 0.0
        out[pn] = o
    return out

def entity_scales():
    """typeId -> (base, escala no cliente na forma de dragão), lidos dos .entity.json (fonte única)"""
    import dragons_ref as R
    out = {}
    for n in list(R.DRAGONS) + list(R.VARIANTS):
        D = json.load(open(os.path.join(RP, "entity", f"{n}.entity.json")))["minecraft:client_entity"]["description"]
        sc = str(D["scripts"].get("scale", "1")); m = re.search(r"'dragon'\s*\?\s*([0-9.]+)", sc)
        base = R.VARIANTS[n][0] if n in R.VARIANTS else n
        out[f"etheria:{n}"] = [base, float(m.group(1)) if m else float(sc)]
    return out

def write(results):
    """results: {nome: (info, A, geo_json)} -> escreve a partícula e o .gen.js"""
    import dragons_ref as R
    open(os.path.join(RP, "particles", "dragonfx.json"), "w").write(json.dumps(particle(), indent=1) + "\n")
    anc = {}; lens = {}
    for n, (info, A, geo) in results.items():
        anc[n] = anchors(n, info, A, geo, os.path.join(RP, "textures", "entity", f"etheria_ref_{n}.png"))
        lens[n] = {k: round(float(A[k].get("animation_length", 1)), 2) for k in A if not A[k].get("loop")}
    dact = {an: n for n, an in R.DACT}
    js = ["// GERADO por tools/dragon_fx.py (chamado por tools/dragons_ref.py) — não editar à mão.",
          "// Âncoras (px do modelo, frente = -Z) calculadas das poses das animações no instante de cada efeito; escala por entidade; duração das ações.",
          f"export const DFX_ANCHOR = {json.dumps(anc, separators=(',', ':'))};",
          f"export const DFX_LEN = {json.dumps(lens, separators=(',', ':'))};",
          f"export const DFX_TYPE = {json.dumps(entity_scales(), separators=(',', ':'))};",
          f"export const DFX_PLAYER_K = {json.dumps(R.P_K)};",
          f"export const DFX_DACT = {json.dumps(dact)};", ""]
    open(os.path.join(BP, "scripts", "data", "dragonfx.gen.js"), "w").write("\n".join(js))
