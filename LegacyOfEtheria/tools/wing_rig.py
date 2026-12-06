"""10.1 - ASAS ARTICULADAS E REAIS (cubos aprovados mantidos; só ossos novos e animações).
RIG (geometria): reconstrói os ossos das asas a partir dos cubos de referência (os mesmos de tools/restore_cube_wings.py) e
re-atribui os cubos sem alterar origem/tamanho/UV (o único cubo novo por dedo é o corte da barra de dragonoide/vampiro em 2 falanges):
  - PENAS (anjo, arcanjo, querubim, serafim, caído, Lordes, mobs mw_*): ombro(wing) > úmero(A) > antebraço(B) > mão(C) > álula(Al);
    coberturas Ac/Bc/Cc, terciárias At, secundárias Bs0/Bs1, primárias P0..P3 (grupos com pivô próprio na raiz das penas).
  - MEMBRANA (demônio, dragonoide, vampiro): ombro > úmero(A, plagiopatágio) > antebraço(B) > punho(C, polegar) > dedos F0..F4
    (falange proximal, com o painel de membrana ligado ao dedo) > falange distal Fkd (barra externa + garra).
  - ELFO: ombro > asa anterior U / posterior D.  DRAGONATO alado (dwU_/dwD_): já articulado; só ganha as animações novas.
ANIMAÇÃO: um único conjunto por estado dentro das animações já ligadas (race_* do jogador; mobwing.* dos mobs), sem entradas
"animate" novas. Estados: chão parado (dobrada em Z, respiração), andando, agachado, no ar (pulo/queda), pairando(fly 1),
subindo/decolando(2), planando(3), mergulho(4) e super voo (sfly>0). Batida assimétrica (descida ~37% do ciclo, subida lenta),
defasagem em cascata ombro>antebraço>mão>primárias, punho dobra na subida, primárias abrem em leque na descida.
Só query.anim_time / is_on_ground / is_sneaking / modified_move_speed / query.property + math.*; loops de 3600 s.
Pipeline: ... -> split_race_anims.py -> restore_cube_wings.py -> wing_rig.py (POR ÚLTIMO; já roda o split no fim).
Uso: python3 tools/wing_rig.py   |   python3 tools/wing_rig.py --preview (gera previews/asas_articuladas_101.png/.gif)"""
import json, os, re, sys, math, copy, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from restore_cube_wings import SRC, old_geo, WING, RP, ROOT

SRC_ANIM = os.path.join(ROOT, "tools/race_src/etheria_race_parts.animation.json")
T = "query.anim_time"; FLY = "query.property('etheria:fly')"; SF = "query.property('etheria:sfly')"
MV = "math.clamp(query.modified_move_speed*5-0.25,0,1)"
STATES = ["idle", "walk", "sneak", "air", "hover", "rise", "glide", "dive", "sf"]

# ------------------------------------------------------------------ RIG
def sub(name, suf):          # wingA_l + 't' -> wingAt_l
    b, s = name.rsplit("_", 1); return f"{b}{suf}_{s}"

def mk(name, parent, pivot, cubes):
    b = {"name": name, "parent": parent, "pivot": [round(v, 4) for v in pivot]}
    if cubes: b["cubes"] = cubes
    return b

def rig_feather(bones, pre, s):
    add = []
    for X in "ABC":
        seg = bones.get(f"{pre}{X}_{s}")
        if not seg: continue
        cs = seg.get("cubes", []); bar = [c for c in cs if not c.get("rotation")]
        cov = [c for c in cs if c.get("rotation") and c["size"][1] <= 5.5]; fl = [c for c in cs if c.get("rotation") and c["size"][1] > 5.5]
        seg["cubes"] = bar
        if cov: add.append(mk(sub(seg["name"], "c"), seg["name"], seg["pivot"], cov))
        fl.sort(key=lambda c: c["origin"][0])
        n = {"A": 1, "B": 2, "C": 4}[X]; k = max(1, math.ceil(len(fl) / n))
        names = {"A": ["t"], "B": ["s0", "s1"], "C": ["P0", "P1", "P2", "P3"]}[X]
        for i in range(0, len(fl), k):
            grp = fl[i:i + k]; suf = names[min(i // k, len(names) - 1)]
            nm = sub(seg["name"], suf) if X != "C" else f"{pre}{suf}_{s}"
            pv = [sum(c["pivot"][0] for c in grp) / len(grp), grp[0]["pivot"][1], grp[0]["pivot"][2]]
            add.append(mk(nm, seg["name"], pv, grp))
    return add

def rig_membrane(bones, pre, s):
    add = []
    for k in range(6):
        f = bones.get(f"{pre}F{k}_{s}")
        if not f: continue
        cs = f.get("cubes", []); bars = sorted([c for c in cs if not c.get("rotation") and c["size"][1] <= 1.5], key=lambda c: c["origin"][0])
        claw = [c for c in cs if c.get("rotation")]; mem = [c for c in cs if c not in bars and c not in claw]
        if len(bars) >= 2: prox, dist = bars[:1], bars[1:]; jx = bars[1]["origin"][0]
        else:
            b = bars[0]; w1 = round(b["size"][0] * 0.6, 2); jx = b["origin"][0] + w1
            r = w1 / b["size"][0]
            if isinstance(b["uv"], list): uv1, uv2 = b["uv"], [b["uv"][0] + w1, b["uv"][1]]
            else:   # UV por face: cada metade fica com a sua fatia (mesma densidade de texel, sem esticar)
                uv1, uv2 = copy.deepcopy(b["uv"]), copy.deepcopy(b["uv"])
                for fc in ("north", "south", "up", "down"):
                    if fc in b["uv"]:
                        (u, v), (uw, uh) = b["uv"][fc]["uv"], b["uv"][fc]["uv_size"]
                        uv1[fc] = {"uv": [u, v], "uv_size": [round(uw * r, 3), uh]}; uv2[fc] = {"uv": [round(u + uw * r, 3), v], "uv_size": [round(uw * (1 - r), 3), uh]}
            prox = [dict(b, size=[w1] + b["size"][1:], uv=uv1)]
            dist = [dict(b, origin=[jx] + b["origin"][1:], size=[round(b["size"][0] - w1, 2)] + b["size"][1:], uv=uv2)]
        f["cubes"] = prox + mem
        add.append(mk(sub(f["name"], "d"), f["name"], [jx, f["pivot"][1], f["pivot"][2]], dist + claw))
    return add

def rig_elf(bones, s):
    w = bones[f"wing_{s}"]; cs = w.pop("cubes", [])
    cs.sort(key=lambda c: -c["size"][1])
    return [mk(f"wingU_{s}", w["name"], cs[0]["pivot"], cs[:1]), mk(f"wingD_{s}", w["name"], cs[1]["pivot"], cs[1:])]

def wing_kind(names, pre):
    if f"{pre}Al_l" in names: return "feather"
    if f"{pre}F0_l" in names: return "membrane"
    if "dwU_root_l" in names: return "dragonewt"
    return "elf"

def prefixes(names):
    return sorted({m.group(1) for n in names for m in [re.match(r"^((?:mw_)?wing\d?)_l$", n)] if m})

def rig_geo(name, rev):
    p = os.path.join(RP, "models/entity", f"{name}.geo.json"); D = json.load(open(p)); O = old_geo(rev, name)
    ref = {(G["description"]["identifier"], b["name"]): b for G in O["minecraft:geometry"] for b in G["bones"]}
    info = {}
    for G in D["minecraft:geometry"]:
        gid = G["description"]["identifier"]
        G["bones"] = [b for b in G["bones"] if not (WING.match(b["name"]) and (gid, b["name"]) not in ref)]   # tira o rig anterior
        for b in G["bones"]:
            if WING.match(b["name"]):
                oc = copy.deepcopy(ref[(gid, b["name"])].get("cubes", []))
                if oc: b["cubes"] = oc
                else: b.pop("cubes", None)
        bones = {b["name"]: b for b in G["bones"]}; names = set(bones)
        out = []
        for pre in prefixes(names):
            kind = wing_kind(names, pre); info.setdefault(kind, []).append(pre)
            for s in "lr":
                if kind == "feather": out += rig_feather(bones, pre, s)
                elif kind == "membrane": out += rig_membrane(bones, pre, s)
                elif kind == "elf": out += rig_elf(bones, s)
        for nb in out:   # insere logo após o pai
            i = next(j for j, b in enumerate(G["bones"]) if b["name"] == nb["parent"]); G["bones"].insert(i + 1, nb)
        info["bones"] = sum(1 for b in G["bones"] if WING.match(b["name"]))
        info["cubes"] = sum(len(b.get("cubes", [])) for b in G["bones"] if WING.match(b["name"]))
    json.dump(D, open(p, "w"), separators=(",", ":"))
    return info

# ------------------------------------------------------------------ ANIMAÇÃO
def f(v): return ("%.2f" % v).rstrip("0").rstrip(".") if abs(v) > 1e-6 else "0"

def chain(v):
    """número dependente do estado (dict estado->valor) em Molang, colapsando ramos iguais"""
    v = {k: v.get(k, 0.0) for k in STATES}
    if len(set(round(x, 3) for x in v.values())) == 1: return f(v["idle"])
    gi, gw = f(v["idle"]), f(v["walk"])
    ground = gi if gi == gw else f"({gi}+({f(v['walk'] - v['idle'])})*{MV})"
    if f(v["sneak"]) != ground: ground = f"(query.is_sneaking?{f(v['sneak'])}:{ground})"
    air = f(v["air"])
    for st, n in (("dive", 4), ("glide", 3), ("rise", 2), ("hover", 1)):
        if f(v[st]) != air: air = f"({FLY}=={n}?{f(v[st])}:{air})"
    if f(v["sf"]) != air: air = f"({SF}>0?{f(v['sf'])}:{air})"
    return ground if ground == air else f"(query.is_on_ground?{ground}:{air})"

def term(coef, wave):
    c = chain(coef)
    if c == "0": return ""
    return f"+{c}*{wave}" if not c.startswith("-") else f"{c}*{wave}"

def channel(base, amp, ext, br, K, lag, fixed=None):
    """base + amp*cos(fase) + ext*sin(fase) + br*sin(respiração); fase assimétrica (descida rápida)"""
    th = f"({T}*{f(K)}-{f(lag)})" if lag else f"({T}*{f(K)})"
    ph = f"({th}+28.6*(1-math.cos{th}))"
    if fixed is not None:     # mob: estado fixo -> números diretos
        pick = lambda d: {k: d.get(fixed, 0) for k in STATES}
        base, amp, ext, br = pick(base), pick(amp), pick(ext), pick(br)
    amp = {k: -v for k, v in amp.items()}      # fase 0 = topo; 0..180 (parte rápida) = DESCIDA
    s = chain(base) if chain(base) != "0" else ""
    s += term(amp, f"math.cos{ph}") + term(ext, f"math.sin{ph}") + term(br, f"math.sin({T}*90-{f(lag)})")
    s = s.lstrip("+")
    return s or "0"

def P(**kw):
    """valores por estado; chaves: g (chão: idle/walk/sneak), a (ar: air/hover/rise/glide/dive/sf) ou o nome do estado"""
    d = {}
    for st in STATES:
        grp = "g" if st in ("idle", "walk", "sneak") else "a"
        d[st] = kw.get(st, kw.get(grp, 0.0))
    return d

# PERFIS (lado esquerdo, valores Bedrock somados ao repouso: z+ = ponta para baixo, y- = varre para trás, x+ = bordo de fuga para trás)
def feather_roles():
    R = {}
    R[""] = {"lag": 0,  # ombro / escápula
             "z": (P(idle=42, walk=40, sneak=50, air=-20, hover=-30, rise=-34, glide=-30, dive=22, sf=14), P(walk=2, air=16, hover=42, rise=50, glide=0, dive=0, sf=0), P(), P(g=1.5, glide=2.5, dive=1.5, sf=1)),
             "y": (P(idle=-26, walk=-24, sneak=-32, air=-10, hover=-6, rise=-10, glide=-6, dive=-45, sf=-55), P(), P(hover=16, rise=12, air=6), P(g=1, glide=2)),
             "x": (P(g=10, a=4, dive=14, sf=16), P(), P(hover=-8, rise=-8, air=-4), P())}
    R["A"] = {"lag": 15, "z": (P(g=-14, sneak=-18, a=0, dive=-8), P(walk=1, air=3, hover=8, rise=10), P(), P(g=1, glide=1.5))}
    R["B"] = {"lag": 35, "z": (P(g=22, sneak=28, a=8, glide=-2, dive=26, sf=30), P(air=3, hover=10, rise=12), P(air=-4, hover=-10, rise=-12), P(g=1.5, glide=2, dive=1))}
    R["C"] = {"lag": 60, "z": (P(g=14, sneak=18, a=10, glide=0, dive=24, sf=26), P(hover=8, rise=10, air=3), P(air=-6, hover=-14, rise=-16), P(g=2, glide=2.5, dive=1.5, sf=2)),
              "y": (P(g=-18, a=-6, glide=0, dive=-20, sf=-24), P(), P(hover=6, rise=6, air=3), P())}
    for k in range(4):  # primárias em leque (abrem na descida, fecham na subida), torção leve no planeio
        R[f"P{k}"] = {"lag": 75 + 10 * k,
                      "z": (P(g=10 + 7 * k, sneak=12 + 8 * k, a=2 * k, glide=-2 * k, dive=8 + 6 * k, sf=9 + 7 * k), P(hover=3, rise=4, air=2), P(air=-2 * k, hover=-4 * k, rise=-5 * k), P(g=1, glide=1.5 + k * 0.5, dive=1, sf=1.5)),
                      "x": (P(g=2, a=0, glide=4 + 2 * k, dive=6, sf=8), P(), P(hover=4 + k, rise=5 + k), P(glide=2 + k, sf=3))}
    R["Bs0"] = {"lag": 45, "x": (P(g=3, a=0, glide=2), P(), P(hover=4, rise=5), P(g=0.8, glide=1.2))}
    R["Bs1"] = {"lag": 55, "x": (P(g=3, a=0, glide=3), P(), P(hover=5, rise=6), P(g=0.8, glide=1.5))}
    R["At"] = {"lag": 30, "x": (P(g=4, a=0, dive=6), P(), P(hover=3, rise=4), P(g=0.8, glide=1))}
    for c in ("Ac", "Bc", "Cc"):
        R[c] = {"lag": 40, "x": (P(), P(), P(hover=3, rise=4), P(g=0.6, glide=1))}
    return R

def membrane_roles(nf):
    R = {}
    R[""] = {"lag": 0,
             "z": (P(idle=38, walk=36, sneak=46, air=0, hover=-10, rise=-14, glide=-16, dive=30, sf=26), P(walk=2, air=14, hover=38, rise=46), P(), P(g=1.5, glide=2.5, dive=1.5, sf=1)),
             "y": (P(idle=-26, walk=-24, sneak=-34, air=-12, hover=-8, rise=-12, glide=-6, dive=-45, sf=-55), P(), P(hover=16, rise=12, air=6), P(g=1, glide=2)),
             "x": (P(g=6, a=2, dive=12, sf=14), P(), P(hover=-6, rise=-6), P())}
    R["A"] = {"lag": 15, "z": (P(g=-10, sneak=-14, a=0), P(walk=1, air=3, hover=6, rise=8), P(), P(g=1, glide=1.5))}
    R["B"] = {"lag": 35, "z": (P(g=34, sneak=40, a=6, glide=-4, dive=30, sf=34), P(air=3, hover=10, rise=12), P(air=-5, hover=-12, rise=-14), P(g=1.5, glide=2, dive=1))}
    R["C"] = {"lag": 60, "z": (P(g=40, sneak=46, a=8, glide=0, dive=36, sf=40), P(hover=8, rise=10, air=3), P(air=-8, hover=-18, rise=-20), P(g=2, glide=2.5, dive=1.5, sf=2)),
              "y": (P(g=-14, a=-4, dive=-18, sf=-22), P(), P(hover=6, rise=6), P())}
    for k in range(nf):   # dedos: leque fecha (dobra como leque) em repouso/subida, abre na descida
        c = k * 24 / max(1, nf - 1) * 4 / 4
        R[f"F{k}"] = {"lag": 70 + 8 * k,
                      "z": (P(g=c * 3.4, sneak=c * 3.8, a=c * 0.4, glide=-c * 0.1, dive=c * 2.6, sf=c * 3), P(hover=3, rise=4), P(air=-c * 0.25, hover=-c * 0.55, rise=-c * 0.65), P(g=0.8, glide=1.2, dive=1)),
                      "x": (P(g=0, glide=2 + k), P(), P(hover=3 + k, rise=4 + k), P(glide=1.5 + 0.4 * k))}
        R[f"F{k}d"] = {"lag": 95 + 8 * k, "z": (P(g=14, sneak=18, a=3, glide=0, dive=12, sf=14), P(hover=4, rise=5, air=2), P(hover=-6, rise=-7), P(g=1, glide=1.5, dive=1, sf=2))}
    return R

def elf_roles():
    R = {"": {"lag": 0, "y": (P(g=-26, sneak=-34, a=-6, dive=-40, sf=-48), P(), P(), P(g=1.5))},
         "U": {"lag": 0, "z": (P(g=8, a=-4), P(g=0, a=22, glide=6, dive=8, sf=10), P(), P(g=2))},
         "D": {"lag": 50, "z": (P(g=6, a=-2), P(g=0, a=18, glide=5, dive=6, sf=8), P(), P(g=2))}}
    return R

def dragonewt_roles():
    R = {}
    for pre, lag0, amp in (("dwU_", 0, 1.0), ("dwD_", 40, 0.75)):
        R[pre + "root"] = {"lag": lag0, "z": (P(g=4, sneak=10, a=-4, glide=-10, dive=8, sf=6), P(walk=2, air=12 * amp, hover=36 * amp, rise=44 * amp), P(), P(g=1.5, glide=2)),
                           "y": (P(g=-40, sneak=-52, a=-8, glide=-4, dive=-50, sf=-60), P(), P(hover=14 * amp, rise=10 * amp, air=5), P(g=1, glide=2))}
        R[pre + "arm"] = {"lag": lag0 + 30, "z": (P(g=-16, sneak=-22, a=0, dive=-14, sf=-16), P(air=3, hover=8, rise=10), P(air=-4, hover=-10, rise=-12), P(g=1.5, glide=2))}
        R[pre + "fore"] = {"lag": lag0 + 55, "z": (P(g=-26, sneak=-32, a=-4, glide=0, dive=-24, sf=-28), P(hover=8, rise=10), P(air=6, hover=16, rise=18), P(g=2, glide=2.5)),
                           "y": (P(g=-20, a=-4, dive=-20, sf=-24), P(), P(), P())}
        for k in range(4):
            R[f"{pre}f{k}"] = {"lag": lag0 + 75 + 8 * k, "z": (P(g=-4 * k * 2, a=-k, glide=k, dive=-6 * k, sf=-7 * k), P(hover=3, rise=4), P(hover=3 * k, rise=4 * k), P(g=0.8, glide=1.2))}
    return R

# frequência da batida (graus/s = 360 * Hz): asas maiores batem mais devagar
FREQ = {"vampire": 612, "demon": 504, "dragonoid": 432, "dragonewt_w": 432, "angel": 432, "fallen": 432, "fallen_lord": 400,
        "angel_arch": 378, "angel_cherub": 396, "angel_seraph": 342, "elf": 1800, "mob": 432}
PAIR_LAG = {"wing": 0, "wing2": 50, "wing3": 100, "mw_wing": 0}

def bones_for(geo_names, race, fixed=None):
    """canais por osso para uma geometria (nomes de ossos) — {osso: {"rotation": [x, y, z]}}"""
    K = FREQ.get(race, 432); out = {}
    for pre in prefixes(geo_names) or ([""] if "dwU_root_l" in geo_names else []):
        kind = wing_kind(geo_names, pre) if pre else "dragonewt"
        nf = sum(1 for k in range(6) if f"{pre}F{k}_l" in geo_names)
        R = {"feather": feather_roles, "membrane": lambda: membrane_roles(nf), "elf": elf_roles, "dragonewt": dragonewt_roles}[kind]()
        plag = PAIR_LAG.get(pre, 0); amp_scale = 1.0 if plag == 0 else 0.85
        for role, spec in R.items():
            for s in "lr":
                bn = f"{pre}_{s}" if role == "" else f"{pre}{role}_{s}"
                if bn not in geo_names: continue
                sg = 1 if s == "l" else -1; rot = []
                for ax in "xyz":
                    if ax not in spec: rot.append(0); continue
                    base, amp, ext, br = spec[ax]
                    if plag: amp = {k: v * amp_scale for k, v in amp.items()}
                    m = 1 if ax == "x" else sg
                    sc = lambda d: {k: v * m for k, v in d.items()}
                    rot.append(channel(sc(base), sc(amp), sc(ext), sc(br), K, spec["lag"] + plag, fixed))
                if any(r != 0 and r != "0" for r in rot): out[bn] = {"rotation": rot}
    return out

RACE_GEO = {f"animation.etheria.race_{r}": (f"etheria_race_{r}", r.replace("_lord", "").replace("_dl", "").replace("fallen_lord", "fallen_lord"))
            for r in ("demon", "demon_lord", "vampire", "vampire_lord", "dragonoid", "dragonoid_lord", "elf", "elf_lord", "angel", "angel_lord",
                      "angel_arch", "angel_arch_lord", "angel_cherub", "angel_cherub_lord", "angel_seraph", "angel_seraph_lord", "fallen",
                      "fallen_dl", "fallen_lord", "fallen_lord_lord", "dragonewt_w", "dragonewt_w_lord")}
RACE_GEO["animation.etheria.race_fallen_lord"] = ("etheria_race_fallen_lord", "fallen_lord")
RACE_GEO["animation.etheria.race_fallen_lord_lord"] = ("etheria_race_fallen_lord_lord", "fallen_lord")

def geo_names(name):
    D = json.load(open(os.path.join(RP, "models/entity", f"{name}.geo.json")))
    return {b["name"] for G in D["minecraft:geometry"] for b in G["bones"]}

def write_race_anims():
    A = json.load(open(SRC_ANIM)); AN = A["animations"]
    for aid, (geo, race) in RACE_GEO.items():
        a = AN[aid]; names = geo_names(geo)
        for bn in list(a.get("bones", {})):
            if WING.match(bn) and bn in a["bones"]:
                ch = a["bones"][bn]; keep = {k: v for k, v in ch.items() if k == "scale" and re.match(r"^(mw_)?wing\d?_[lr]$|^dw[UD]_root_[lr]$", bn)}   # só a escala por estágio do ombro fica
                if keep: a["bones"][bn] = keep
                else: del a["bones"][bn]
        for bn, ch in bones_for(names, race).items():
            a.setdefault("bones", {}).setdefault(bn, {}).update(ch)
        a["loop"] = True; a["animation_length"] = 3600
    json.dump(A, open(SRC_ANIM, "w"), separators=(",", ":"))

LIN_GATE = "(query.property('etheria:lin')=='none'?0:1)"
def gate_ewings():
    """ewings (tr_ewings) agora só move as asas das LINHAGENS (os ossos wing_l/wingB/wingC coincidem com os das raças)."""
    p = os.path.join(RP, "animations/tensura_race.animation.json"); A = json.load(open(p)); a = A["animations"]["animation.tensura.race.ewings"]
    nb = {}
    for bn, ch in a["bones"].items():
        if not re.match(r"^wing[BC]?_[lr]$", bn): continue
        rot = ch.get("rotation", [0, 0, 0])
        nb[bn] = {"rotation": [x if (x in (0, "0") or LIN_GATE in str(x)) else f"({x})*{LIN_GATE}" for x in rot]}
    a["bones"] = nb
    json.dump(A, open(p, "w"), indent=1)

MOB_STATES = {"ground": "idle", "hover": "hover", "rise": "rise", "glide": "glide", "dive": "dive"}
def write_mob_anims():
    p = os.path.join(RP, "animations/etheria_mob_flight.animation.json"); A = json.load(open(p))
    names = geo_names("etheria_mobwing_angel") | geo_names("etheria_mobwing_angel_arch") | geo_names("etheria_mobwing_fallen")
    for st, fixed in MOB_STATES.items():
        a = A["animations"][f"animation.etheria.mobwing.{st}"]
        a["bones"] = {k: v for k, v in a["bones"].items() if not k.startswith("mw_wing")}
        idle = bones_for(names, "mob", "idle"); hov = bones_for(names, "mob", "hover"); tgt = bones_for(names, "mob", fixed)
        frm = hov if st == "ground" else idle
        for bn, ch in tgt.items():   # transição: parte da pose anterior (aberta ao pousar, dobrada ao decolar) em ~0,4 s
            rot = []
            for i, e in enumerate(ch["rotation"]):
                e0 = frm.get(bn, {"rotation": [0, 0, 0]})["rotation"][i]
                rot.append(e if e == e0 else f"math.lerp({e0},{e},math.min(1,{T}*2.5))")
            a["bones"][bn] = {"rotation": rot}
        a["loop"] = True; a["animation_length"] = 3600
    json.dump(A, open(p, "w"), separators=(",", ":"))

def main():
    print(f"{'geometria':34} tipo                ossos-asa cubos-asa")
    for name, rev in SRC.items():
        info = rig_geo(name, rev)
        kinds = ",".join(k for k in info if k not in ("bones", "cubes"))
        print(f"{name:34} {kinds:20} {info['bones']:6} {info['cubes']:6}")
    write_race_anims(); gate_ewings(); write_mob_anims()
    subprocess.check_call([sys.executable, os.path.join(ROOT, "tools/split_race_anims.py")])

if __name__ == "__main__":
    if "--preview" in sys.argv:
        import wing_sheet; wing_sheet.main()
    else: main()
