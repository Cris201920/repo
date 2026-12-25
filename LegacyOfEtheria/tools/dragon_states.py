"""8.26 — Estados animados COMPLETOS dos Dragões Verdadeiros (chamado por tools/dragons_ref.py; não roda sozinho).
Cada dragão tem identidade própria (PERS): ritmo, amplitude e gestos de assinatura diferentes, não variações de um só.
  Veldora   (bípede, brigão): passos pesados com ginga, braços musculosos, garras abertas, ri/rosna com a cabeça inclinada
  Veldanava (quadrúpede, régio): movimentos lentos e amplos, pescoço em arco, coroa de penas que eriça, asas enormes
  Velgrynd  (serpente de fogo): ondas rápidas e chicoteadas, juba em labareda, bigodes, golpes velozes
  Velzard   (serpente de gelo): elegante e contida, pouca amplitude, leque de lâminas preciso, sorriso frio
Estados novos (arquivo RP/animations/etheria_ref_<n>_st.animation.json):
  locomoção: run (corrida), rest (descanso), defend (defesa), fly_fast (voo acelerado)
  ações (etheria:dact): lunge (preparação + investida), intimidate (rugido de intimidação), aircharge (investida aérea), wings (expansão de asas),
                         aura (manifestação de aura), power (demonstração de poder), stomp (pisão/onda de impacto)
E acrescenta às animações existentes: piscar e sobrancelhas (olhos expressivos), dedos/garras articulados, passo escalado pela velocidade real
(query.modified_move_speed: sem deslizar), abertura GRADUAL das asas na decolagem, pouso com asas freando, descida com asas em V, subida vertical.
Molang: só query.anim_time / is_on_ground / modified_move_speed / query.property + math (mesmas regras de dragons_ref.py)."""
import math
import numpy as np
import dragons_ref as R
from dragon_kit import V, nz, rot_axis

T, S_, bell, sm, ease, AB = R.T, R.S_, R.bell, R.sm, R.ease, R.AB
BANK = R.BANK
KW = "math.clamp(query.modified_move_speed * 4, 0.35, 1.1)"      # passo curto parado/devagar, largo andando (sem deslizar)
KR = "math.clamp(query.modified_move_speed * 3, 0.8, 1.3)"       # corrida: passada cresce com a velocidade real

PERS = {   # tempo (multiplica frequências), amp (multiplica amplitudes), gestos de assinatura
    "veldora": dict(tempo=1.0, amp=1.15),
    "veldanava": dict(tempo=0.78, amp=0.9),
    "velgrynd": dict(tempo=1.3, amp=1.15),
    "velzard": dict(tempo=0.8, amp=0.72),
}
NEW_KEYS = ["run", "rest", "defend", "fly_fast", "lunge", "intimidate", "aircharge", "wings", "aura", "power", "stomp"]
LEN = {"lunge": 1.1, "intimidate": 2.0, "aircharge": 1.2, "wings": 1.6, "aura": 2.0, "power": 2.6, "stomp": 1.0}

def mul(e, k):
    if isinstance(e, str): return f"({e}) * {k}"
    return e

def Sk(freq, ph, amp, k):
    s = S_(freq, ph, amp); return mul(s, k) if s else 0

def merge(anim, ab):
    """soma os termos de 'ab' (AB) numa animação já em JSON (mesmo comprimento)"""
    add = ab.json(anim.get("animation_length", 3600))["bones"]
    for bn, ch in add.items():
        dst = anim["bones"].setdefault(bn, {})
        for c, vals in ch.items():
            if c == "scale" or c not in dst: dst[c] = vals; continue
            out = []
            for a, b in zip(dst[c], vals):
                if isinstance(a, (int, float)) and isinstance(b, (int, float)): out.append(round(a + b, 2))
                elif isinstance(a, (int, float)) and abs(a) < 1e-6: out.append(b)
                elif isinstance(b, (int, float)) and abs(b) < 1e-6: out.append(a)
                else: out.append(f"({a}) + ({b})")
            dst[c] = out
    return anim

def scale_bones(anim, pred, k):
    """multiplica rotações (expressões) dos ossos 'pred' por k (ex.: passada pela velocidade)"""
    for bn, ch in anim["bones"].items():
        if not pred(bn) or "rotation" not in ch: continue
        ch["rotation"] = [f"({x}) * {k}" if isinstance(x, str) else x for x in ch["rotation"]]

def blink(ab, info, half=0.0, rate=1.0):
    """piscar (escala Y do olho) — só nas animações de locomoção (uma ativa por vez)"""
    base = round(1 - half, 2)
    e = f"{base} - {round(base * 0.88, 2)} * math.pow(math.max(0, math.sin({T} * {round(83 * rate, 1)})), 60)"
    for sd in ("l", "r"):
        if f"rb_eye_{sd}" in info["bones"]: ab.scale(f"rb_eye_{sd}", (1, e, 1))

def brows(ab, info, x_expr, z_expr=0):
    """sobrancelhas: x > 0 abaixa a ponta (bravo), < 0 ergue (surpreso); z inclina"""
    for sd, sg in (("l", 1), ("r", -1)):
        if f"rb_brow_{sd}" in info["bones"]: ab.add(f"rb_brow_{sd}", rot=(x_expr, 0, mul(z_expr, -sg) if z_expr else 0))

def digits(info, pre):
    return [b for b in (f"{pre}{k}" for k in range(6)) if b in info["bones"]]

def grip(ab, info, pres, expr, spread=None):
    """dedos/garras: curvar (expr > 0 fecha) e abrir em leque (spread)"""
    for pre, sg in pres:
        ds = digits(info, pre)
        for k, b in enumerate(ds):
            sp = 0
            if spread: sp = mul(spread, round((k - (len(ds) - 1) / 2) * 0.6 * sg, 2))
            ab.add(b, rot=(expr, sp, 0))

def wing_spread(w, up=0.35):
    """asa totalmente aberta, um pouco erguida (diedro)"""
    sg = w["sg"]
    he = nz(V(sg * 1.0, up, 0.05)); fe = nz(V(sg * 1.0, up * 0.4, 0.12)); hae = nz(V(sg * 0.92, -0.08, 0.4))
    m = V(-sg * up * 0.4, 1, 0)
    return R.wing_pose(w, he, m, fe, m, hae, m)

def wing_shield(w):
    """asa envolvendo o corpo pela frente (defesa): ombro alto, antebraço e mão dobrando para a frente"""
    sg = w["sg"]
    he = nz(V(sg * 0.55, 0.7, -0.2)); fe = nz(V(sg * 0.25, -0.1, -1.0)); hae = nz(V(-sg * 0.35, -0.85, -0.3))
    return R.wing_pose(w, he, nz(V(-sg, 0.2, -0.3)), fe, nz(V(-sg, 0.3, 0)), hae, nz(V(-sg * 0.3, 0, 1)))

def wing_v(w):
    """asas erguidas em V (descida/freio)"""
    sg = w["sg"]
    he = nz(V(sg * 0.6, 0.75, 0.15)); fe = nz(V(sg * 0.7, 0.62, 0.2)); hae = nz(V(sg * 0.75, 0.3, 0.55))
    m = V(-sg * 0.8, 0.6, 0)
    return R.wing_pose(w, he, m, fe, m, hae, m)

def add_eul(ab, w, eul, k):
    """soma eulers da asa escalados por uma expressão k"""
    for b, e in zip((w["hum"], w["fore"], w["hand"]), eul):
        ab.add(b, rot=tuple(mul(round(x, 2), k) if abs(x) > 0.05 else 0 for x in e))

def reach(ab, info, dirs_fn, head_dir, k, R0=None):
    """pescoço inteiro estendido numa direção (pose calculada, não soma de ângulos por osso -> não enrola): soma eulers * k"""
    nk = info["neck"]; k = f"{k} * {R.OG}"
    eul, he = R.neck_pose(info, [nz(dirs_fn(i, len(nk))) for i in range(len(nk))], nz(head_dir))
    for b, e in zip(nk, eul): ab.add(b, rot=tuple(mul(round(x, 2), k) if abs(x) > 0.05 else 0 for x in e))
    ab.add("rb_head", rot=tuple(mul(round(x, 2), k) if abs(x) > 0.05 else 0 for x in he))

def diff(e1, e0): return [tuple(a - b for a, b in zip(x1, x0)) for x1, x0 in zip(e1, e0)]

# ==================================================================== ocidentais (Veldora bípede, Veldanava quadrúpede)
def western(name, info, A):
    P = PERS[name]; tp, am = P["tempo"], P["amp"]
    biped = info.get("biped", False); nk, tk, W = info["neck"], info["tail"], info["wings"]
    legsF = [("rb_al", 1), ("rb_ar", -1)]; legsH = [("rb_gl", 1), ("rb_gr", -1)]
    hands = [("rb_alf", 1), ("rb_arf", -1)]; feetH = [("rb_glf", 1), ("rb_grf", -1)]
    fold = {sd: (R.wing_cape(w) if biped else R.wing_folded(w)) for sd, w in W.items()}
    drop = info["ground_drop"]
    N = {}
    # ---------------------------------------------------------------- melhorias nas existentes
    ab = AB(); blink(ab, info, rate=tp)
    brows(ab, info, S_(23 * tp, 0, 3))
    if biped:        # Veldora: cabeça inclinada marota, dedos tamborilando, ombros rolando
        ab.add("rb_head", rot=(0, 0, S_(13, 30, 5)))
        grip(ab, info, hands, S_(150, 0, 10)); ab.add("rb_chest", rot=(0, S_(19, 0, 3), 0))
    else:            # Veldanava: coroa de penas respira, pescoço em arco lento, garras firmes
        ab.add("rb_crest", rot=(S_(31, 0, 4), 0, 0))
        for i, b in enumerate(nk): ab.add(b, rot=(0, S_(11, i * 30, 1.6), 0))
    grip(ab, info, feetH + ([] if biped else [("rb_alf", 1), ("rb_arf", -1)]), S_(40, 0, 3))
    merge(A["idle"], ab)
    # andar: passada escalada pela velocidade real; dedos dobram no levantar e abrem no apoio; pescoço/cabeça compensam
    scale_bones(A["walk"], lambda b: b.startswith(("rb_al", "rb_ar", "rb_gl", "rb_gr")), KW)
    f = 300 if not biped else 260
    ab = AB(); blink(ab, info, rate=tp)
    for (pre, sg), ph in zip(feetH, (0, 180) if biped else (180, 0)):
        grip(ab, info, [(pre, sg)], f"math.max(0, math.sin({T} * {f} + {ph + 100})) * 28 * {KW}")
    if not biped:
        for (pre, sg), ph in zip(hands, (0, 180)): grip(ab, info, [(pre, sg)], f"math.max(0, math.sin({T} * {f} + {ph + 100})) * 26 * {KW}")
    else:
        ab.add("rb_body", rot=(0, 0, Sk(f / 2, 90, 3.5, KW)))          # ginga do Veldora
        ab.add("rb_head", rot=(0, Sk(f / 2, 200, -4, KW), 0))
    merge(A["walk"], ab)
    # voo: piscar; subida mais vertical; curva puxa a cabeça e o pescoço para dentro
    for k in ("fly_hover", "fly_rise", "fly_glide", "fly_dive"):
        ab = AB(); blink(ab, info, rate=1.3)
        for i, b in enumerate(nk): ab.add(b, rot=(0, f"{round(-2.5, 1)} * {BANK}", 0))
        grip(ab, info, feetH, 25)
        if k == "fly_rise": ab.add("rb_root", rot=(-14, 0, 0))
        merge(A[k], ab)
    # descida (fly_dive): asas em V freando no lugar das recolhidas; batidas curtas; pernas descendo
    ab = AB()
    for sd, w in W.items():
        add_eul(ab, w, diff(wing_v(w), R.wing_tucked(w)), 1.0)
        R.flap(ab, w, 260, 9, 4)
    ab.add("rb_root", rot=(-24, 0, 0))
    for b, sg in legsH: ab.add(b + "0", rot=(-40, 0, 0)); ab.add(b + "2", rot=(20, 0, 0)); ab.add(b + "f", rot=(-45, 0, 0))
    merge(A["fly_dive"], ab)
    # planeio/voo contínuo: alterna 2 batidas e um planeio (envelope lento) em vez de só ondular
    ab = AB()
    env = f"math.pow(math.max(0, math.sin({T} * 55)), 2)"
    for sd, w in W.items(): _flap_env(ab, w, 380, 30, env)
    merge(A["fly_glide"], ab)
    # decolagem: agacha, abre as asas AOS POUCOS (dobradas -> abertas em 0,9 s), salta no 1o golpe para baixo
    L = 1.2
    ab = AB()
    ab.add("rb_body", pos=(0, f"-9 * {bell(0, 0.4)} + 5 * {bell(0.35, 0.9)}", 0)); ab.add("rb_chest", rot=(f"10 * {bell(0, 0.4)} - 12 * {bell(0.35, 1.0)}", 0, 0))
    for b, sg in legsH: ab.add(b + "0", rot=(f"-28 * {bell(0, 0.4)}", 0, 0)); ab.add(b + "1", rot=(f"38 * {bell(0, 0.4)}", 0, 0)); ab.add(b + "2", rot=(f"-18 * {bell(0, 0.4)}", 0, 0))
    grip(ab, info, feetH, f"-20 * {bell(0, 0.4)} + 30 * {sm(0.4, 0.8)}")
    for sd, w in W.items():
        add_eul(ab, w, fold[sd], f"(1 - {sm(0.05, 0.9)})")                      # parte dobrada e abre gradualmente
        ab.add(w["hum"], rot=(0, 0, f"{-w['sg'] * 35} * {bell(0.45, 0.75)} + {w['sg'] * 28} * {bell(0.75, 1.15)}"))   # 1o golpe forte
        ab.add(w["fore"], rot=(0, 0, f"{-w['sg'] * 22} * {bell(0.5, 0.8)}"))
        for fb in w["fingers"]: ab.add(fb, rot=(0, f"{w['sg'] * 8} * {sm(0.3, 0.9)}", 0))     # dedos da asa abrem o leque
    for i, b in enumerate(nk): ab.add(b, rot=(f"-5 * {bell(0.3, 1.0)}", 0, 0))
    A["lift"] = merge(AB().json(L, loop=False), ab)
    # pouso: asas abertas freando -> dobram aos poucos; pernas absorvem; dedos abrem e cravam
    ab = AB()
    ab.add("rb_body", pos=(0, f"-8 * {bell(0.05, 0.6)}", 0)); ab.add("rb_chest", rot=(f"7 * {bell(0.05, 0.6)}", 0, 0))
    for b, sg in legsH: ab.add(b + "0", rot=(f"-24 * {bell(0.05, 0.6)}", 0, 0)); ab.add(b + "1", rot=(f"36 * {bell(0.05, 0.6)}", 0, 0)); ab.add(b + "2", rot=(f"-15 * {bell(0.05, 0.6)}", 0, 0))
    if not biped:
        for b, sg in legsF: ab.add(b + "0", rot=(f"28 * {bell(0.05, 0.6)}", 0, 0)); ab.add(b + "1", rot=(f"-68 * {bell(0.05, 0.6)}", 0, 0)); ab.add(b + "f", rot=(f"34 * {bell(0.05, 0.6)}", 0, 0))
    grip(ab, info, feetH + ([] if biped else hands), f"-25 * {bell(0, 0.25)} + 18 * {bell(0.2, 0.7)}")
    for sd, w in W.items():
        add_eul(ab, w, diff(wing_spread(w, 0.5), fold[sd]), f"(1 - {sm(0.15, 0.95)})")
        ab.add(w["hum"], rot=(f"-14 * {bell(0, 0.4)}", 0, 0))
    for i, b in enumerate(tk): ab.add(b, rot=(f"{-3 if i < 4 else 2} * {bell(0.05, 0.6)}", 0, 0))
    A["land"] = merge(AB().json(1.0, loop=False), ab)
    # mordida/garra/rugido/sopro/morte: expressão (sobrancelhas, crista) e dedos
    ab = AB(); brows(ab, info, f"16 * {bell(0, 0.6)}"); A["bite"] = merge(A["bite"], ab)
    ab = AB(); brows(ab, info, f"14 * {bell(0, 0.6)}")
    grip(ab, info, hands, f"-35 * {bell(0, 0.3)} + 55 * {bell(0.25, 0.6)}", spread=f"40 * {bell(0, 0.35)}")
    A["claw"] = merge(A["claw"], ab)
    ab = AB(); brows(ab, info, f"-10 * {bell(0, 0.4)} + 18 * {bell(0.3, 1.3)}")
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(f"-28 * {bell(0.05, 1.35)}", 0, 0))
    grip(ab, info, hands + feetH, f"-30 * {bell(0.1, 1.3)}", spread=f"30 * {bell(0.1, 1.3)}")
    A["roar"] = merge(A["roar"], ab)
    ab = AB(); brows(ab, info, f"12 * {bell(0, 1.5)}")
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(f"-18 * {bell(0.4, 1.5)}", 0, 0))
    A["breath"] = merge(A["breath"], ab)
    ab = AB()
    for sd in ("l", "r"): ab.scale(f"rb_eye_{sd}", (1, f"1 - 0.8 * {sm(1.2, 2.0)}", 1))
    grip(ab, info, hands + feetH, f"40 * {sm(0.8, 2.0)}")
    A["death"] = merge(A["death"], ab)

    # ---------------------------------------------------------------- CORRIDA
    fr = (430 if not biped else 360) * (0.95 if name == "veldanava" else 1.0)
    ab = AB(); blink(ab, info, rate=1.2)
    ab.add("rb_body", pos=(0, f"(math.abs(math.sin({T} * {fr})) * -3.5) * {KR}", 0), rot=(Sk(fr, 0, 3, KR), 0, Sk(fr / 2, 90, 2 * am, KR)))
    ab.add("rb_chest", rot=(6 if not biped else 16, 0, 0))
    # pescoço estendido à frente (corrida): segmentos apontando para cima/frente, cabeça na horizontal
    eul, he = R.neck_pose(info, [nz(V(0, (1.25 if not biped else 0.3) - (0.3 if not biped else 0.1) * i, -1)) for i in range(len(nk))], nz(V(0, -0.2, -1)))
    for i, (b, e) in enumerate(zip(nk, eul)): ab.add(b, rot=tuple(x * 0.6 for x in e)); ab.add(b, rot=(Sk(fr, 40 + i * 20, 2.5, KR), Sk(fr / 2, i * 25, -2, KR), 0))
    ab.add("rb_head", rot=tuple(x * 0.6 for x in he)); ab.add("rb_jaw", rot=(f"6 + {S_(fr, 90, 4)}", 0, 0))
    tl, _ = R.chain_targets(info["tail_pts"], R.tail_line(info, V(0, -0.05, 1), (0, -1.2)))
    for i, (b, e) in enumerate(zip(tk, tl)): ab.add(b, rot=tuple(x * 0.6 for x in e)); ab.add(b, rot=(Sk(fr, -i * 30, 1.5, KR), Sk(fr / 2, -i * 30, 2 + 0.4 * i, KR), 0))
    if not biped:   # galope: dianteiras juntas (defasagem curta), traseiras juntas, suspensão
        for (b, sg), ph in zip(legsF, (0, 35)):
            ab.add(b + "0", rot=(Sk(fr, ph, 38, KR), 0, 0)); ab.add(b + "1", rot=(f"math.max(0, math.sin({T} * {fr} + {ph + 90})) * -48 * {KR}", 0, 0)); ab.add(b + "f", rot=(Sk(fr, ph + 140, 26, KR), 0, 0))
        for (b, sg), ph in zip(legsH, (180, 215)):
            ab.add(b + "0", rot=(Sk(fr, ph, 34, KR), 0, 0)); ab.add(b + "1", rot=(f"math.max(0, math.sin({T} * {fr} + {ph + 90})) * 40 * {KR}", 0, 0)); ab.add(b + "2", rot=(Sk(fr, ph + 60, -22, KR), 0, 0)); ab.add(b + "f", rot=(Sk(fr, ph + 140, 24, KR), 0, 0))
        for (pre, sg), ph in zip(hands + feetH, (0, 35, 180, 215)): grip(ab, info, [(pre, sg)], f"math.max(0, math.sin({T} * {fr} + {ph + 100})) * 34")
    else:           # Veldora: tronco inclinado, braços bombeando, passadas longas
        for (b, sg), ph in zip(legsH, (0, 180)):
            ab.add(b + "0", rot=(Sk(fr, ph, 40, KR), 0, 0)); ab.add(b + "1", rot=(f"math.max(0, math.sin({T} * {fr} + {ph + 90})) * 46 * {KR}", 0, 0)); ab.add(b + "2", rot=(Sk(fr, ph + 60, -24, KR), 0, 0)); ab.add(b + "f", rot=(Sk(fr, ph + 140, 26, KR), 0, 0))
            grip(ab, info, [(b + "f", sg)], f"math.max(0, math.sin({T} * {fr} + {ph + 100})) * 34")
        for (b, sg), ph in zip(legsF, (180, 0)):
            ab.add(b + "0", rot=(Sk(fr, ph, 30, KR), 0, -sg * 8)); ab.add(b + "1", rot=(f"-30 + {Sk(fr, ph + 60, -16, KR)}", 0, 0))
        grip(ab, info, hands, 35)
    for sd, w in W.items():     # (locomoção não soma ao idle: pose de asa ABSOLUTA) asas dobradas junto ao corpo, balançando com a passada
        add_eul(ab, w, R.wing_folded(w, lift=0.55) if not biped else R.wing_cape(w, hi=0.7), 1.0)
        ab.add(w["hum"], rot=(0, 0, Sk(fr, 0, -w["sg"] * 5, KR)))
    N["run"] = ab.json()
    # ---------------------------------------------------------------- DESCANSO (corpo baixo, respiração lenta, olhos semicerrados)
    br = 38 * tp
    ab = AB(); blink(ab, info, half=0.55, rate=0.6)
    ab.add("rb_root", pos=(0, -drop * (0.5 if not biped else 0.42), 0))
    ab.add("rb_body", pos=(0, S_(br, 0, 1.2), 0)); ab.add("rb_chest", rot=(S_(br, 0, -1.6), 0, 0))
    eul, he = R.neck_pose(info, [nz(V(0.08 * i, 0.1 - 0.25 * i, -1)) for i in range(len(nk))], nz(V(0.25, -0.35, -1)))
    for i, (b, e) in enumerate(zip(nk, eul)): ab.add(b, rot=tuple(x * 0.75 for x in e)); ab.add(b, rot=(S_(br, -40 - 25 * i, 0.8), 0, 0))
    ab.add("rb_head", rot=tuple(x * 0.6 for x in he)); ab.add("rb_head", rot=(0, 0, 8))
    ab.add("rb_jaw", rot=(f"math.pow(math.max(0, math.sin({T} * 9)), 30) * 22", 0, 0))      # bocejo raro
    tl, _ = R.chain_targets(info["tail_pts"], R.ground_line(info["tail_pts"], float(info["tail_pts"][0][1]) - drop * (0.5 if not biped else 0.42), 12, 3, yaw=22, bend=9))
    for i, (b, e) in enumerate(zip(tk, tl)): ab.add(b, rot=tuple(e)); ab.add(b, rot=(0, S_(17, -i * 25, 1.2 + 0.2 * i), 0))
    if not biped:   # esfinge: dianteiras dobradas à frente, traseiras dobradas sob o corpo
        for b, sg in legsF: ab.add(b + "0", rot=(29, 0, -sg * 3)); ab.add(b + "1", rot=(-70, 0, 0)); ab.add(b + "f", rot=(41, 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(-48, 0, -sg * 10)); ab.add(b + "1", rot=(78, 0, 0)); ab.add(b + "2", rot=(-58, 0, 0)); ab.add(b + "f", rot=(30, 0, 0))
    else:           # Veldora: agachado, braços apoiados nos joelhos
        for b, sg in legsH: ab.add(b + "0", rot=(-46, 0, -sg * 14)); ab.add(b + "1", rot=(62, 0, 0)); ab.add(b + "2", rot=(-34, 0, 0)); ab.add(b + "f", rot=(18, 0, 0))
        for b, sg in legsF: ab.add(b + "0", rot=(28, 0, -sg * 6)); ab.add(b + "1", rot=(-28, 0, 0))
        ab.add("rb_chest", rot=(10, 0, 0))
    grip(ab, info, hands + feetH, 12)
    for sd, w in W.items():
        add_eul(ab, w, R.wing_folded(w, lift=0.75) if not biped else R.wing_cape(w, hi=0.62), 1.0); ab.add(w["hum"], rot=(0, 0, S_(br, 30, -w["sg"] * 1.5)))
    N["rest"] = ab.json()
    # ---------------------------------------------------------------- DEFESA (asas envolvendo, corpo baixo, cabeça recuada, olhar atento)
    ab = AB(); blink(ab, info, rate=0.5)
    ab.add("rb_root", pos=(0, -6 if not biped else -8, 3)); ab.add("rb_chest", rot=(-7, 0, 0)); ab.add("rb_body", rot=(S_(700, 0, 0.6), 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(-9 if i < len(nk) // 2 else 12, S_(29, i * 30, 2), 0))
    ab.add("rb_head", rot=(14, S_(23, 0, 9), 0)); ab.add("rb_jaw", rot=(f"8 + {S_(90, 0, 4)}", 0, 0)); brows(ab, info, 18)
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(-12, 0, 0))
    tl, _ = R.chain_targets(info["tail_pts"], R.ground_line(info["tail_pts"], float(info["tail_pts"][0][1]) - (8 if biped else 6), 12, 3, yaw=26, bend=9))
    for i, (b, e) in enumerate(zip(tk, tl)): ab.add(b, rot=tuple(e)); ab.add(b, rot=(0, S_(40, -i * 30, 1.5 + 0.3 * i), 0))
    if biped:
        for b, sg in legsF: ab.add(b + "0", rot=(-40, -sg * 30, -sg * 10)); ab.add(b + "1", rot=(-60, 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(-20, 0, -sg * 10)); ab.add(b + "1", rot=(28, 0, 0)); ab.add(b + "2", rot=(-12, 0, 0))
        grip(ab, info, hands, -20, spread=30)
    else:
        for b, sg in legsF: ab.add(b + "0", rot=(24, 0, -sg * 5)); ab.add(b + "1", rot=(-56, 0, 0)); ab.add(b + "f", rot=(38, 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(-16, 0, -sg * 6)); ab.add(b + "1", rot=(24, 0, 0)); ab.add(b + "2", rot=(-10, 0, 0))
        grip(ab, info, hands + feetH, 22)
    for sd, w in W.items():
        add_eul(ab, w, R.wing_folded(w, lift=0.7) if not biped else R.wing_cape(w, hi=0.45), 1.0)   # asas recolhidas sobre o corpo
        ab.add(w["hum"], rot=(-10, 0, -w["sg"] * 8)); ab.add(w["hand"], rot=(0, 0, S_(60, 0, w["sg"] * 2)))
    N["defend"] = ab.json()
    # ---------------------------------------------------------------- VOO ACELERADO (asas meio varridas, batidas rápidas e curtas, corpo esticado)
    ab = AB(); blink(ab, info, rate=1.4)
    ab.add("rb_root", pos=(0, S_(520, -90, 1.5), 0), rot=(10 + (28 if biped else 0), 0, f"-22 * {BANK}"))
    eul, he = R.neck_pose(info, [nz(V(0, 0.08, -1)) for i in range(len(nk))], nz(V(0, -0.1, -1)))
    for b, e in zip(nk, eul): ab.add(b, rot=e); ab.add(b, rot=(0, f"-3 * {BANK}", 0))
    ab.add("rb_head", rot=he); ab.add("rb_jaw", rot=(4, 0, 0))
    tl, _ = R.chain_targets(info["tail_pts"], R.tail_line(info, V(0, 0.02, 1), (0, 0)))
    for i, (b, e) in enumerate(zip(tk, tl)): ab.add(b, rot=e); ab.add(b, rot=(0, S_(80, -i * 30, 1 + 0.25 * i) + f" + {BANK} * {round(2 + 0.25 * i, 2)}", 0))
    if not biped:
        for b, sg in legsF: ab.add(b + "0", rot=(70, 0, 0)); ab.add(b + "1", rot=(-80, 0, 0)); ab.add(b + "f", rot=(50, 0, 0))
    else:
        for b, sg in legsF: ab.add(b + "0", rot=(-35, 0, -sg * 8)); ab.add(b + "1", rot=(-60, 0, 0))
    for b, sg in legsH: ab.add(b + "0", rot=(75, 0, 0)); ab.add(b + "1", rot=(-25, 0, 0)); ab.add(b + "2", rot=(-40, 0, 0)); ab.add(b + "f", rot=(80, 0, 0))
    grip(ab, info, hands + feetH, 35)
    for sd, w in W.items():
        add_eul(ab, w, R.wing_tucked(w), 0.4); R.flap(ab, w, 560 * (1.1 if biped else 1.0), 26, 8)
    N["fly_fast"] = ab.json()

    # ---------------------------------------------------------------- AÇÕES (somadas à locomoção)
    # ataque com preparação e investida
    ab = AB()
    ab.add("rb_root", pos=(0, f"-5 * {bell(0, 0.5)} + 3 * {bell(0.45, 0.8)}", f"7 * {bell(0, 0.5)} - 20 * {bell(0.42, 0.95)}"))
    ab.add("rb_chest", rot=(f"-6 * {bell(0, 0.5)} + 8 * {bell(0.42, 0.8)}", 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"{round(-40 / len(nk), 1)} * {bell(0, 0.5)}", 0, 0))     # recolhe o pescoço (preparação)
    reach(ab, info, lambda i, n: V(0, 0.5 - 0.22 * i, -1), V(0, -0.25, -1), bell(0.42, 0.9))           # e estende no bote
    ab.add("rb_jaw", rot=(f"10 * {bell(0, 0.5)} + 40 * {bell(0.45, 0.8)}", 0, 0))
    brows(ab, info, f"20 * {bell(0, 1.0)}")
    for b, sg in legsH: ab.add(b + "0", rot=(f"-22 * {bell(0, 0.5)} + 18 * {bell(0.45, 0.85)}", 0, 0)); ab.add(b + "1", rot=(f"30 * {bell(0, 0.5)}", 0, 0))
    for b, sg in legsF:
        ab.add(b + "0", rot=(f"10 * {bell(0, 0.45)} - {65 if not biped else 85} * {bell(0.45, 0.85)}", 0, f"{-sg * 12} * {bell(0.45, 0.85)}"))
        ab.add(b + "1", rot=(f"-25 * {bell(0.45, 0.85)}", 0, 0))
    grip(ab, info, hands, f"-35 * {bell(0.4, 0.65)} + 50 * {bell(0.6, 0.9)}", spread=f"40 * {bell(0.4, 0.7)}")
    for sd, w in W.items(): ab.add(w["hum"], rot=(f"10 * {bell(0, 0.5)}", 0, f"{w['sg'] * 14} * {bell(0, 0.5)} - {w['sg'] * 10} * {bell(0.45, 0.8)}"))
    for i, b in enumerate(tk): ab.add(b, rot=(f"{round(1.5 - 0.2 * i, 2) if not biped else round(-4 + 0.6 * i, 2)} * {bell(0, 0.5)}", f"{round(2 + 0.6 * i, 1)} * {bell(0.42, 0.95)}", 0))
    N["lunge"] = ab.json(LEN["lunge"], loop=False)
    # rugido de intimidação: ergue-se, asas abertas ao máximo, crista eriçada, cabeça sacode, boca escancarada
    ab = AB(); Li = LEN["intimidate"]; up = bell(0, Li)
    if not biped:
        ab.add("rb_body", rot=(f"-20 * {up}", 0, 0), pos=(0, f"6 * {up}", 0)); ab.add(tk[0], rot=(f"13 * {up}", 0, 0)); ab.add(tk[2], rot=(f"9 * {up}", 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(f"24 * {up}", 0, 0)); ab.add(b + "1", rot=(f"-10 * {up}", 0, 0))
        for b, sg in legsF: ab.add(b + "0", rot=(f"-35 * {up}", 0, f"{-sg * 18} * {up}")); ab.add(b + "1", rot=(f"30 * {up}", 0, 0))
    else:
        ab.add("rb_chest", rot=(f"-16 * {up}", 0, 0)); ab.add("rb_body", pos=(0, f"5 * {up}", 0))
        for b, sg in legsF: ab.add(b + "0", rot=(f"-30 * {up}", f"{sg * 25} * {up}", f"{sg * 55} * {up}")); ab.add(b + "1", rot=(f"-20 * {up}", 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"{round(-48 / len(nk), 1)} * {up}", f"math.sin({T} * 520 - {i * 40}) * 3 * {bell(0.4, 1.7)}", 0))
    ab.add("rb_head", rot=(f"-22 * {up}", f"math.sin({T} * 520) * 10 * {bell(0.4, 1.7)}", f"math.sin({T} * 1500) * 3 * {bell(0.4, 1.7)}"))
    ab.add("rb_jaw", rot=(f"58 * {bell(0.25, 1.8)}", 0, 0)); brows(ab, info, f"22 * {up}")
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(f"-34 * {up}", 0, 0))
    grip(ab, info, hands + feetH, f"-30 * {up}", spread=f"40 * {up}")
    for sd, w in W.items():
        add_eul(ab, w, diff(wing_spread(w, 0.55), fold[sd]), f"{sm(0, 0.45)} * (1 - {sm(1.6, Li)})")
        ab.add(w["hand"], rot=(0, 0, f"math.sin({T} * 900) * {w['sg'] * 3} * {bell(0.4, 1.7)}"))
    for i, b in enumerate(tk): ab.add(b, rot=(0, f"math.sin({T} * 400 - {i * 35}) * {round(4 + 0.6 * i, 1)} * {up}", 0))
    N["intimidate"] = ab.json(Li, loop=False)
    # investida aérea: asas recolhem, mergulho com as garras à frente, boca abre no impacto, abre as asas e puxa
    ab = AB(); La = LEN["aircharge"]; dv = f"{sm(0.05, 0.35)} * (1 - {sm(0.8, 1.15)})"
    ab.add("rb_root", rot=(f"32 * {dv}", 0, 0))
    for sd, w in W.items(): add_eul(ab, w, R.wing_tucked(w), dv); ab.add(w["hum"], rot=(0, 0, f"{w['sg'] * 25} * {bell(0.8, 1.2)}"))
    ab.add("rb_jaw", rot=(f"44 * {bell(0.5, 0.9)}", 0, 0)); brows(ab, info, f"20 * {dv}")
    claws_ = legsH if biped else legsF + legsH
    for b, sg in claws_: ab.add(b + "0", rot=(f"-75 * {bell(0.35, 0.95)}", 0, 0)); ab.add(b + ("2" if b in ("rb_gl", "rb_gr") else "1"), rot=(f"30 * {bell(0.35, 0.95)}", 0, 0))
    grip(ab, info, feetH + hands, f"-30 * {bell(0.35, 0.7)} + 55 * {bell(0.65, 1.0)}", spread=f"35 * {bell(0.35, 0.7)}")
    N["aircharge"] = ab.json(La, loop=False)
    # expansão de asas: abre ao máximo e flexiona duas vezes, peito estufado
    ab = AB(); Lw = LEN["wings"]; hold = f"{sm(0, 0.45)} * (1 - {sm(1.25, Lw)})"
    ab.add("rb_chest", rot=(f"-8 * {hold}", 0, 0)); ab.add("rb_head", rot=(f"-10 * {hold}", 0, 0))
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(f"-20 * {hold}", 0, 0))
    for sd, w in W.items():
        add_eul(ab, w, diff(wing_spread(w, 0.3), fold[sd]), hold)
        ab.add(w["hum"], rot=(0, 0, f"math.sin(math.clamp(({T} - 0.45) * 450, 0, 720)) * {-w['sg'] * 9} * {hold}"))
        for k, fb in enumerate(w["fingers"]): ab.add(fb, rot=(0, f"{w['sg'] * (4 + 3 * k)} * {hold}", 0))
    N["wings"] = ab.json(Lw, loop=False)
    # manifestação de aura: corpo sobe, garras abertas, asas meio abertas tremendo, cabeça erguida, olhar fixo
    ab = AB(); Lu = LEN["aura"]; hu = f"{sm(0, 0.5)} * (1 - {sm(1.6, Lu)})"
    ab.add("rb_body", pos=(0, f"4 * {hu}", 0)); ab.add("rb_chest", rot=(f"-6 * {hu} + math.sin({T} * 160) * 1.5 * {hu}", 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"-5 * {hu}", 0, 0))
    ab.add("rb_head", rot=(f"-12 * {hu}", 0, 0)); ab.add("rb_jaw", rot=(f"10 * {hu}", 0, 0)); brows(ab, info, f"14 * {hu}")
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(f"-22 * {hu} + math.sin({T} * 700) * 3 * {hu}", 0, 0))
    grip(ab, info, hands + feetH, f"-20 * {hu}", spread=f"45 * {hu}")
    if biped:
        for b, sg in legsF: ab.add(b + "0", rot=(f"-20 * {hu}", 0, f"{sg * 40} * {hu}"))
    for sd, w in W.items():
        add_eul(ab, w, diff(wing_spread(w, 0.6), fold[sd]), f"0.6 * {hu}"); ab.add(w["hand"], rot=(0, 0, f"math.sin({T} * 1300) * {w['sg'] * 2} * {hu}"))
    N["aura"] = ab.json(Lu, loop=False)
    # demonstração de poder: ergue-se, asas totalmente abertas, rugido para o céu, desce num pisão (onda de impacto em ~2,1 s)
    ab = AB(); Lp = LEN["power"]; rise = f"{sm(0, 0.6)} * (1 - {sm(1.85, 2.15)})"; slam = bell(1.95, 2.5)
    if not biped:
        ab.add("rb_body", rot=(f"-28 * {rise} + 6 * {slam}", 0, 0), pos=(0, f"8 * {rise} - 4 * {slam}", 0)); ab.add(tk[0], rot=(f"17 * {rise}", 0, 0)); ab.add(tk[2], rot=(f"17 * {rise}", 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(f"30 * {rise}", 0, 0)); ab.add(b + "1", rot=(f"-12 * {rise} + 20 * {slam}", 0, 0))
        for b, sg in legsF: ab.add(b + "0", rot=(f"-45 * {rise} + 10 * {slam}", 0, f"{-sg * 20} * {rise}")); ab.add(b + "1", rot=(f"35 * {rise}", 0, 0))
    else:
        ab.add("rb_chest", rot=(f"-20 * {rise} + 10 * {slam}", 0, 0)); ab.add("rb_body", pos=(0, f"7 * {rise} - 6 * {slam}", 0))
        for b, sg in legsF: ab.add(b + "0", rot=(f"-60 * {rise}", f"{sg * 30} * {rise}", f"{sg * 70} * {rise}")); ab.add(b + "1", rot=(f"-35 * {rise}", 0, 0))
        for b, sg in legsH: ab.add(b + "1", rot=(f"34 * {slam}", 0, 0)); ab.add(b + "0", rot=(f"-22 * {slam}", 0, 0))
    for i, b in enumerate(nk): ab.add(b, rot=(f"{round(-60 / len(nk), 1)} * {rise}", 0, 0))
    reach(ab, info, lambda i, n: V(0, 0.9 - 0.3 * i, -1), V(0, -0.5, -1), f"0.6 * {slam}")
    ab.add("rb_head", rot=(f"-40 * {bell(0.4, 1.9)}", 0, f"math.sin({T} * 1400) * 3 * {bell(0.6, 1.8)}")); ab.add("rb_jaw", rot=(f"60 * {bell(0.5, 1.9)} + 30 * {slam}", 0, 0))
    brows(ab, info, f"24 * {bell(0, Lp)}")
    if "rb_crest" in info["bones"]: ab.add("rb_crest", rot=(f"-36 * {bell(0.2, 2.3)}", 0, 0))
    grip(ab, info, hands + feetH, f"-35 * {rise} + 40 * {slam}", spread=f"45 * {rise}")
    for sd, w in W.items():
        add_eul(ab, w, diff(wing_spread(w, 0.7), fold[sd]), f"{sm(0.1, 0.7)} * (1 - {sm(2.1, Lp)})")
        ab.add(w["hum"], rot=(0, 0, f"{w['sg'] * 16} * {slam}"))
    for i, b in enumerate(tk): ab.add(b, rot=(f"{-2 + 0.5 * i} * {rise}", f"math.sin({T} * 300 - {i * 30}) * {round(3 + 0.5 * i, 1)} * {rise}", 0))
    N["power"] = ab.json(Lp, loop=False)
    # pisão: empina e desce com as patas da frente (quadrúpede) / pisa forte (bípede): onda de impacto em ~0,5 s
    ab = AB(); Ls = LEN["stomp"]; up_ = bell(0, 0.5); hit = bell(0.42, 0.85)
    if not biped:
        ab.add("rb_body", rot=(f"-20 * {up_} + 5 * {hit}", 0, 0), pos=(0, f"6 * {up_} - 3 * {hit}", 0)); ab.add(tk[0], rot=(f"13 * {up_}", 0, 0)); ab.add(tk[2], rot=(f"9 * {up_}", 0, 0))
        for b, sg in legsF: ab.add(b + "0", rot=(f"-50 * {up_} + 8 * {hit}", 0, 0)); ab.add(b + "1", rot=(f"45 * {up_}", 0, 0))
        for b, sg in legsH: ab.add(b + "0", rot=(f"20 * {up_}", 0, 0)); ab.add(b + "1", rot=(f"20 * {hit}", 0, 0))
    else:
        b, sg = legsH[0]
        ab.add(b + "0", rot=(f"-55 * {up_}", 0, 0)); ab.add(b + "1", rot=(f"60 * {up_}", 0, 0)); ab.add("rb_body", rot=(0, 0, f"-6 * {up_}"), pos=(0, f"-4 * {hit}", 0))
        for bb, s_ in legsF: ab.add(bb + "0", rot=(f"-20 * {up_}", 0, f"{s_ * 25} * {up_}"))
    for i, bn in enumerate(nk): ab.add(bn, rot=(f"{round(-36 / len(nk), 1)} * {up_}", 0, 0))
    reach(ab, info, lambda i, n: V(0, 0.9 - 0.3 * i, -1), V(0, -0.5, -1), f"0.6 * {hit}")
    ab.add("rb_jaw", rot=(f"30 * {hit}", 0, 0)); brows(ab, info, f"20 * {bell(0, Ls)}")
    grip(ab, info, hands + feetH, f"-25 * {up_} + 35 * {hit}", spread=f"35 * {up_}")
    for sd, w in W.items(): ab.add(w["hum"], rot=(0, 0, f"{-w['sg'] * 14} * {up_} + {w['sg'] * 10} * {hit}"))
    N["stomp"] = ab.json(Ls, loop=False)
    return N

def _flap_env(ab, w, freq, amp, env):
    """batida articulada (como R.flap) multiplicada por um envelope (voo contínuo: bate e plana)"""
    sg = w["sg"]
    ab.add(w["hum"], rot=(mul(S_(freq, 90, amp * 0.12), env), 0, mul(S_(freq, 0, -sg * amp), env)))
    ab.add(w["fore"], rot=(0, 0, mul(S_(freq, -40, -sg * amp * 0.55), env)))
    ab.add(w["hand"], rot=(0, 0, mul(S_(freq, -75, -sg * amp * 0.45), env)))

# ==================================================================== serpentes (Velgrynd / Velzard)
def serpent(name, info, A):
    P = PERS[name]; tp, am = P["tempo"], P["amp"]
    sk, nk = info["body"], info["neck"]; NB = info["NB"]; tail = sk[-12:]
    arms = [("rb_al", 1), ("rb_ar", -1)]; hands = [("rb_alf", 1), ("rb_arf", -1)]
    eb = info.get("extra_bones", {}); fan = [b for b in eb.get("fan", []) if b[-1] in "lr"]; mane = eb.get("mane", [])
    zard = name == "velzard"
    N = {}
    def wave(ab, f, amp, ph_step=24, grow=0.8, ax=(0.35, 1.0)):
        for i, b in enumerate(sk):
            if i % 2: continue
            u = i / NB; k = 2 * amp * (0.5 + grow * u)
            ab.add(b, rot=(S_(f * 0.7, -i * ph_step * 0.8, k * ax[0]) if i % 4 == 0 else 0, S_(f, -i * ph_step, k * ax[1]), 0))
    def stretched(ab, amp, lam, drop, k_wave, f, k=1.0):
        eul, _ = info["chain_fn"](info["body_pts"], R.serpent_stretch(info, amp, lam, drop))
        for b, e in zip(sk, eul): ab.add(b, rot=tuple(x * k for x in e))
        wave(ab, f, k_wave, ph_step=34, grow=0.6)
    def flare(ab, k):
        """juba (Velgrynd) / leque de lâminas (Velzard) eriçam/abrem: k = expressão 0..1"""
        for bn in mane: sg = 1 if bn.endswith("_l") else -1; ab.add(bn, rot=(mul(-22, k), 0, mul(sg * 18, k)))
        for bn in fan: sg = 1 if bn.endswith("_l") else -1; ab.add(bn, rot=(mul(-14, k), mul(-sg * 10, k), mul(sg * 22, k)))
    # ---------------------------------------------------------------- melhorias nas existentes
    ab = AB(); blink(ab, info, rate=tp); brows(ab, info, S_(19 * tp, 0, 3))
    if zard: ab.add("rb_head", rot=(0, 0, S_(11, 0, 6))); grip(ab, info, hands, S_(120, 0, 8))       # inclina a cabeça, tamborila as garras
    else: ab.add("rb_jaw", rot=(f"math.pow(math.max(0, math.sin({T} * 61)), 8) * 10", 0, 0)); grip(ab, info, hands, S_(70, 0, 12))   # língua de fogo
    merge(A["idle"], ab)
    ab = AB(); blink(ab, info, rate=tp)
    for (pre, sg), ph in zip(hands, (0, 180)): grip(ab, info, [(pre, sg)], f"math.max(0, math.sin({T} * 260 + {ph + 100})) * 30")
    merge(A["walk"], ab)
    scale_bones(A["walk"], lambda b: b.startswith(("rb_al", "rb_ar")), KW)
    for k in ("fly_hover", "fly_rise", "fly_glide", "fly_dive"):
        ab = AB(); blink(ab, info, rate=1.2); grip(ab, info, hands, 20)
        if k == "fly_rise": ab.add("rb_root", rot=(-16, 0, 0))
        if k == "fly_dive":   # descida suave em espiral (não mergulho): corpo menos inclinado, cabeça olhando para baixo
            ab.add("rb_root", rot=(-16, f"math.sin({T} * 40) * 10", 0)); ab.add("rb_head", rot=(14, 0, 0))
        merge(A[k], ab)
    ab = AB(); brows(ab, info, f"16 * {bell(0, 0.6)}"); merge(A["bite"], ab)
    ab = AB(); brows(ab, info, f"14 * {bell(0, 0.6)}"); grip(ab, info, hands, f"-35 * {bell(0, 0.3)} + 55 * {bell(0.25, 0.6)}", spread=f"40 * {bell(0, 0.35)}"); merge(A["claw"], ab)
    ab = AB(); brows(ab, info, f"18 * {bell(0.2, 1.3)}"); flare(ab, bell(0.05, 1.35)); grip(ab, info, hands, f"-30 * {bell(0.1, 1.3)}", spread=f"35 * {bell(0.1, 1.3)}"); merge(A["roar"], ab)
    ab = AB(); brows(ab, info, f"12 * {bell(0, 1.5)}"); flare(ab, f"0.6 * {bell(0.3, 1.5)}"); merge(A["breath"], ab)
    ab = AB(); ab.add("rb_root", pos=(0, f"-8 * {bell(0, 0.4)} + 14 * {bell(0.3, 1.0)}", 0))     # decolagem: mola e sobe desenrolando
    for i, b in enumerate(sk[::4]): ab.add(b, rot=(f"{round(6 * math.sin(i * 1.7), 1)} * {bell(0, 0.5)}", 0, 0))
    flare(ab, f"0.7 * {bell(0.2, 1.1)}"); grip(ab, info, hands, f"30 * {sm(0.3, 0.8)}")
    A["lift"]["animation_length"] = 1.2; merge(A["lift"], ab)
    ab = AB(); flare(ab, f"0.5 * {bell(0, 0.6)}"); grip(ab, info, hands, f"-25 * {bell(0, 0.3)} + 20 * {bell(0.2, 0.7)}"); merge(A["land"], ab)
    ab = AB()
    for sd in ("l", "r"): ab.scale(f"rb_eye_{sd}", (1, f"1 - 0.8 * {sm(1.2, 2.0)}", 1))
    grip(ab, info, hands, f"40 * {sm(0.8, 2.0)}"); merge(A["death"], ab)
    # ---------------------------------------------------------------- CORRIDA (rastejar rápido: S mais aberto, onda veloz, cabeça baixa à frente)
    fr = 420 * tp
    ab = AB(); blink(ab, info, rate=1.2); stretched(ab, 0.55, 9, 0.03, 9 * am, fr)
    ab.add("rb_root", pos=(0, -24, 0), rot=(0, 0, S_(fr / 2, 0, 3)))
    eul, he = R.neck_pose(info, [nz(V(0, 0.15 - 0.1 * i, -1)) for i in range(len(nk))], nz(V(0, -0.2, -1)))
    for b, e in zip(nk, eul): ab.add(b, rot=tuple(x * 0.7 for x in e))
    ab.add("rb_head", rot=tuple(x * 0.7 for x in he)); ab.add("rb_jaw", rot=(f"8 + {S_(fr, 0, 4)}", 0, 0))
    for (b, sg), ph in zip(arms, (0, 180)):
        ab.add(b + "0", rot=(f"20 + {Sk(fr, ph, 34, KR)}", 0, S_(fr, ph + 60, -sg * 8))); ab.add(b + "1", rot=(f"-20 + {Sk(fr, ph + 60, 22, KR)}", 0, 0)); ab.add(b + "f", rot=(Sk(fr * 1.0, ph + 30, 22, KR), 0, 0))
    for (pre, sg), ph in zip(hands, (0, 180)): grip(ab, info, [(pre, sg)], f"math.max(0, math.sin({T} * {fr} + {ph + 100})) * 36")
    flare(ab, 0.35 if not zard else -0.3)
    N["run"] = ab.json()
    # ---------------------------------------------------------------- DESCANSO (enrolado e baixo, cabeça pousada, respiração lenta)
    br = 34 * tp
    ab = AB(); blink(ab, info, half=0.55, rate=0.6)
    ab.add("rb_root", pos=(0, -5 if not zard else -4, 0), rot=(S_(br, 0, 1), 0, 0))
    for i, b in enumerate(sk):
        if i % 2: continue
        ab.add(b, rot=(S_(br, -i * 10, 0.6), -1.4 if i < NB * 0.7 else -2.5, 0))      # aperta a espiral
    eul, he = R.neck_pose(info, [nz(V(0.2, 0.25 - 0.45 * i, -1)) for i in range(len(nk))], nz(V(0.4, -0.5, -1)))
    for b, e in zip(nk, eul): ab.add(b, rot=tuple(x * 0.8 for x in e))
    ab.add("rb_head", rot=tuple(x * 0.6 for x in he)); ab.add("rb_head", rot=(0, 0, 10))
    ab.add("rb_jaw", rot=(f"2 + math.pow(math.max(0, math.sin({T} * 9)), 30) * 20", 0, 0))
    for b, sg in arms: ab.add(b + "0", rot=(35, 0, sg * 10)); ab.add(b + "1", rot=(-45, 0, 0))
    grip(ab, info, hands, 25); flare(ab, -0.35)
    N["rest"] = ab.json()
    # ---------------------------------------------------------------- DEFESA (bote armado em S, braços em guarda, leque/juba à frente)
    ab = AB(); blink(ab, info, rate=0.5)
    ab.add("rb_root", pos=(0, -4, 6), rot=(S_(700, 0, 0.5), 0, 0))
    for i, b in enumerate(sk[:10]): ab.add(b, rot=(0, (1 if i % 2 else -1) * 2.5, 0))
    for j, b in enumerate(nk): ab.add(b, rot=(-12 if j < len(nk) - 1 else 16, S_(27, j * 30, 2), 0))
    ab.add("rb_head", rot=(18, S_(21, 0, 8), 0)); ab.add("rb_jaw", rot=(f"10 + {S_(100, 0, 4)}", 0, 0)); brows(ab, info, 20)
    for b, sg in arms: ab.add(b + "0", rot=(-55, -sg * 25, -sg * 12)); ab.add(b + "1", rot=(-40, 0, 0))
    grip(ab, info, hands, -15, spread=30)
    if zard:      # leque de lâminas fecha à frente como um escudo
        for bn in fan: sg = 1 if bn.endswith("_l") else -1; ab.add(bn, rot=(10, -sg * 50, -sg * 10))
    else: flare(ab, 1.0)
    N["defend"] = ab.json()
    # ---------------------------------------------------------------- VOO ACELERADO (reto, onda curta e rápida, juba/leque para trás)
    ab = AB(); blink(ab, info, rate=1.4); stretched(ab, 0.18, 12, 0.02, 3, 520 * tp)
    ab.add("rb_root", pos=(0, S_(300, 0, 1.5), 0), rot=(8, f"8 * {BANK}", f"-24 * {BANK}"))
    eul, he = R.neck_pose(info, [nz(V(0, 0.05, -1)) for i in range(len(nk))], nz(V(0, -0.05, -1)))
    for b, e in zip(nk, eul): ab.add(b, rot=e)
    ab.add("rb_head", rot=he); ab.add("rb_jaw", rot=(5, 0, 0))
    for b, sg in arms: ab.add(b + "0", rot=(60, 0, sg * 8)); ab.add(b + "1", rot=(-50, 0, 0)); ab.add(b + "f", rot=(35, 0, 0))
    grip(ab, info, hands, 40)
    for bn in mane: ab.add(bn, rot=(-25, 0, 0))
    for bn in fan: sg = 1 if bn.endswith("_l") else -1; ab.add(bn, rot=(30, sg * 25, -sg * 20))
    N["fly_fast"] = ab.json()
    # ---------------------------------------------------------------- AÇÕES
    ab = AB()     # ataque: enrola para trás (preparação) e dá o bote longo
    ab.add("rb_root", pos=(0, f"-4 * {bell(0, 0.5)} + 4 * {bell(0.45, 0.85)}", f"10 * {bell(0, 0.5)} - 26 * {bell(0.42, 0.95)}"))
    for i, b in enumerate(sk[:12:2]): ab.add(b, rot=(0, f"{(1 if i % 2 else -1) * 6} * {bell(0, 0.5)}", 0))
    for j, b in enumerate(nk): ab.add(b, rot=(f"{round(-36 / len(nk), 1)} * {bell(0, 0.5)}", 0, 0))
    reach(ab, info, lambda i, n: V(0, 0.2 - 0.1 * i, -1), V(0, -0.15, -1), bell(0.42, 0.9))
    ab.add("rb_jaw", rot=(f"10 * {bell(0, 0.5)} + 46 * {bell(0.45, 0.8)}", 0, 0))
    brows(ab, info, f"20 * {bell(0, 1.0)}")
    for b, sg in arms: ab.add(b + "0", rot=(f"15 * {bell(0, 0.45)} - 80 * {bell(0.45, 0.85)}", 0, f"{-sg * 15} * {bell(0.45, 0.85)}"))
    grip(ab, info, hands, f"-35 * {bell(0.4, 0.65)} + 50 * {bell(0.6, 0.9)}", spread=f"40 * {bell(0.4, 0.7)}")
    flare(ab, bell(0.3, 1.0))
    N["lunge"] = ab.json(LEN["lunge"], loop=False)
    ab = AB(); Li = LEN["intimidate"]; up = bell(0, Li)     # intimidação: ergue-se alto, juba/leque no máximo, cabeça sacode
    ab.add("rb_root", pos=(0, f"18 * {up}", f"6 * {up}"))
    for j, b in enumerate(nk): ab.add(b, rot=(f"-12 * {up}", f"math.sin({T} * 560 - {j * 40}) * 3 * {bell(0.4, 1.7)}", 0))
    ab.add("rb_head", rot=(f"-18 * {up}", f"math.sin({T} * 560) * 12 * {bell(0.4, 1.7)}", f"math.sin({T} * 1500) * 3 * {bell(0.4, 1.7)}"))
    ab.add("rb_jaw", rot=(f"55 * {bell(0.25, 1.8)}", 0, 0)); brows(ab, info, f"22 * {up}")
    for i, b in enumerate(sk[::3]): ab.add(b, rot=(f"{round(-4 * math.sin(i * 2.3), 1)} * {up}", f"math.sin({T} * 700 - {i * 70}) * 4 * {up}", 0))
    for b, sg in arms: ab.add(b + "0", rot=(f"-50 * {up}", f"{sg * 20} * {up}", f"{sg * 40} * {up}")); ab.add(b + "1", rot=(f"-15 * {up}", 0, 0))
    grip(ab, info, hands, f"-30 * {up}", spread=f"45 * {up}"); flare(ab, f"1.3 * {up}")
    N["intimidate"] = ab.json(Li, loop=False)
    ab = AB(); La = LEN["aircharge"]; dv = f"{sm(0.05, 0.35)} * (1 - {sm(0.8, 1.15)})"     # investida aérea: corpo vira lança
    ab.add("rb_root", rot=(f"30 * {dv}", 0, 0), pos=(0, 0, f"-18 * {bell(0.4, 1.0)}"))
    eul, he = R.neck_pose(info, [nz(V(0, 0, -1)) for i in range(len(nk))], nz(V(0, -0.1, -1)))
    for b, e in zip(nk, eul): ab.add(b, rot=tuple(mul(round(x, 2), dv) for x in e))
    ab.add("rb_jaw", rot=(f"48 * {bell(0.5, 0.9)}", 0, 0)); brows(ab, info, f"20 * {dv}")
    for b, sg in arms: ab.add(b + "0", rot=(f"-85 * {bell(0.35, 0.95)}", 0, 0))
    grip(ab, info, hands, f"-30 * {bell(0.35, 0.7)} + 55 * {bell(0.65, 1.0)}", spread=f"35 * {bell(0.35, 0.7)}")
    for bn in mane: ab.add(bn, rot=(f"-25 * {dv}", 0, 0))
    for bn in fan: sg = 1 if bn.endswith("_l") else -1; ab.add(bn, rot=(f"30 * {dv}", f"{sg * 25} * {dv}", f"{-sg * 20} * {dv}"))
    N["aircharge"] = ab.json(La, loop=False)
    ab = AB(); Lw = LEN["wings"]; hold = f"{sm(0, 0.45)} * (1 - {sm(1.25, Lw)})"    # 'expansão de asas' das serpentes: leque/juba abre ao máximo
    flare(ab, f"1.5 * {hold}"); ab.add("rb_root", pos=(0, f"6 * {hold}", 0))
    for j, b in enumerate(nk): ab.add(b, rot=(f"-6 * {hold}", 0, 0))
    for b, sg in arms: ab.add(b + "0", rot=(f"-30 * {hold}", 0, f"{sg * 45} * {hold}"))
    for bn in fan + mane: sg = 1 if bn.endswith("_l") else -1; ab.add(bn, rot=(0, 0, f"math.sin(math.clamp(({T} - 0.45) * 450, 0, 720)) * {sg * 6} * {hold}"))
    N["wings"] = ab.json(Lw, loop=False)
    ab = AB(); Lu = LEN["aura"]; hu = f"{sm(0, 0.5)} * (1 - {sm(1.6, Lu)})"      # aura: ergue-se girando devagar, braços abertos
    ab.add("rb_root", pos=(0, f"10 * {hu}", 0), rot=(0, f"math.sin({T} * 90) * 14 * {hu}", 0))
    for i, b in enumerate(sk[::4]): ab.add(b, rot=(f"math.sin({T} * 300 - {i * 60}) * 2 * {hu}", 0, 0))
    ab.add("rb_head", rot=(f"-12 * {hu}", 0, 0)); ab.add("rb_jaw", rot=(f"12 * {hu}", 0, 0)); brows(ab, info, f"14 * {hu}")
    for b, sg in arms: ab.add(b + "0", rot=(f"-25 * {hu}", 0, f"{sg * 50} * {hu}"))
    grip(ab, info, hands, f"-20 * {hu}", spread=f"45 * {hu}"); flare(ab, f"0.9 * {hu} + math.sin({T} * 800) * 0.08 * {hu}")
    N["aura"] = ab.json(Lu, loop=False)
    ab = AB(); Lp = LEN["power"]; rise = f"{sm(0, 0.6)} * (1 - {sm(1.85, 2.15)})"; slam = bell(1.95, 2.5)   # poder: sobe em espiral, rugido ao céu, golpe no chão
    ab.add("rb_root", pos=(0, f"24 * {rise} - 6 * {slam}", 0), rot=(f"8 * {slam}", f"{sm(0, 1.9)} * 40 * (1 - {sm(1.9, 2.4)})", 0))
    for i, b in enumerate(sk[::2]): ab.add(b, rot=(f"{round(-3 * math.sin(i * 1.9), 1)} * {rise}", f"2.5 * {rise}", 0))
    for j, b in enumerate(nk): ab.add(b, rot=(f"{round(-30 / len(nk), 1)} * {rise}", 0, 0))
    reach(ab, info, lambda i, n: V(0, 0.4 - 0.2 * i, -1), V(0, -0.4, -1), f"0.5 * {slam}")
    ab.add("rb_head", rot=(f"-38 * {bell(0.4, 1.9)}", 0, f"math.sin({T} * 1400) * 3 * {bell(0.6, 1.8)}")); ab.add("rb_jaw", rot=(f"58 * {bell(0.5, 1.9)} + 30 * {slam}", 0, 0))
    brows(ab, info, f"24 * {bell(0, Lp)}")
    for b, sg in arms: ab.add(b + "0", rot=(f"-55 * {rise} + 20 * {slam}", 0, f"{sg * 55} * {rise}"))
    grip(ab, info, hands, f"-35 * {rise} + 40 * {slam}", spread=f"45 * {rise}"); flare(ab, f"1.4 * {bell(0.1, 2.4)}")
    N["power"] = ab.json(Lp, loop=False)
    ab = AB(); Ls = LEN["stomp"]; up_ = bell(0, 0.5); hit = bell(0.42, 0.85)       # golpe de corpo no chão (onda de impacto em ~0,5 s)
    ab.add("rb_root", pos=(0, f"12 * {up_} - 8 * {hit}", 0), rot=(f"-8 * {up_} + 10 * {hit}", 0, 0))
    for i, b in enumerate(sk[::3]): ab.add(b, rot=(f"{round(-5 * math.sin(i * 2.1 + 1), 1)} * {hit}", 0, 0))
    for j, b in enumerate(nk): ab.add(b, rot=(f"{round(-24 / len(nk), 1)} * {up_}", 0, 0))
    reach(ab, info, lambda i, n: V(0, 0.4 - 0.2 * i, -1), V(0, -0.4, -1), f"0.5 * {hit}")
    ab.add("rb_jaw", rot=(f"32 * {hit}", 0, 0)); brows(ab, info, f"20 * {bell(0, Ls)}")
    for b, sg in arms: ab.add(b + "0", rot=(f"-70 * {up_} + 30 * {hit}", 0, f"{-sg * 15} * {up_}"))
    grip(ab, info, hands, f"-25 * {up_} + 35 * {hit}", spread=f"35 * {up_}"); flare(ab, up_)
    N["stomp"] = ab.json(Ls, loop=False)
    # ossos extra (juba/cabelo/bigodes/cauda) também vivem nos estados novos de locomoção
    import dragon_serpents as DS
    for k in ("run", "rest", "defend", "fly_fast"):
        key = {"run": "walk", "fly_fast": "fly_dive"}.get(k, "idle")
        tmp = {key: {"animation_length": 3600, "bones": {}}}; DS.anims_extra(tmp, info)
        ab2 = AB()
        for bn, ch in tmp[key]["bones"].items(): ab2.add(bn, rot=tuple(ch.get("rotation", (0, 0, 0))))
        merge(N[k], ab2)
    return N

def build_states(name, info, A):
    return (western if info["kind"] == "western" else serpent)(name, info, A)
