"""10.0 - VOLTAM AS ASAS NORMAIS (cubos). O usuário pediu: "Volte com as asas normais, tire essas asas com partículas."
As asas de PARTÍCULAS (8.18-8.21: tools/particle_wings.py + BP scripts/systems/particlewings.js) esvaziavam os cubos dos ossos de asa
(wing* / mw_wing* / dfw* / dwU_* / dwD_*) e desenhavam a asa com partículas. Este passo (idempotente) devolve os CUBOS desses ossos,
copiados da última versão aprovada de cada geometria no histórico git, SEM tocar no resto do arquivo (pivôs de chifre na base da 8.20,
kits, corpo, coroa, auréola etc. ficam como estão):
  - Demônio / Lord Demônio / Anjo Caído (4 corpos) e o mob etheria_mobwing_fallen (Anjo Caído, Pico, Garasha): 8.16.0 (74671f9)
    (as penas em cubos da 8.17 NÃO voltam);
  - Anjos (anjo, querubim, serafim, arcanjo e Lordes) e os mobs etheria_mobwing_angel / angel_arch (Feldway, Dino, Zalario, Guardião):
    antes das asas de anjo em partículas (af31da4);
  - Elfo, Dragonoide, Dragonato alado, Vampiro e Lordes: 8.20.1 (ac1df5c), antes da 8.21.
Só copia cubos para ossos que existem nos dois lados com o mesmo nome, pai, pivô e rotação; qualquer diferença é avisada e o osso é pulado.
Texturas: as dessas raças não mudaram desde as versões de referência (256x256 / 512x512 do dragonato alado), as UVs batem.
Ordem do pipeline (asas): demon_wings.py -> mob_flight.py -> race_human_97.py -> split_race_anims.py -> restore_cube_wings.py -> wing_rig.py (10.1, por último).
tools/particle_wings.py não esvazia mais os cubos (só gera partículas/texturas; o esvaziamento exige --strip-cubes).
Uso: python3 tools/restore_cube_wings.py [--check]"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RP = os.path.join(ROOT, "LegacyOfEtheria_RP")
REPO = os.path.dirname(ROOT); PREFIX = os.path.relpath(ROOT, REPO)
WING = re.compile(r"^(mw_)?(wing|dfw)|^dw[UD]_")
V816, ANGEL, V8201 = "74671f9", "af31da4", "ac1df5c"
SRC = {**{f"etheria_race_{m}": V816 for m in ("demon", "demon_lord", "fallen", "fallen_dl", "fallen_lord", "fallen_lord_lord")},
       "etheria_mobwing_fallen": V816,
       **{f"etheria_race_{m}": ANGEL for m in ("angel", "angel_lord", "angel_arch", "angel_arch_lord", "angel_cherub", "angel_cherub_lord",
                                               "angel_seraph", "angel_seraph_lord")},
       "etheria_mobwing_angel": ANGEL, "etheria_mobwing_angel_arch": ANGEL,
       **{f"etheria_race_{m}": V8201 for m in ("elf", "elf_lord", "dragonoid", "dragonoid_lord", "dragonewt_w", "dragonewt_w_lord",
                                               "vampire", "vampire_lord")}}

def old_geo(rev, name):
    path = f"{PREFIX}/LegacyOfEtheria_RP/models/entity/{name}.geo.json"
    return json.loads(subprocess.check_output(["git", "-C", REPO, "show", f"{rev}:{path}"]))

def wing_cubes(D):
    return sum(len(b.get("cubes", [])) for G in D["minecraft:geometry"] for b in G["bones"] if WING.match(b["name"]))

def restore(name, rev, check):
    p = os.path.join(RP, "models/entity", f"{name}.geo.json"); D = json.load(open(p)); O = old_geo(rev, name)
    old = {(G["description"]["identifier"], b["name"]): b for G in O["minecraft:geometry"] for b in G["bones"]}
    odesc = {G["description"]["identifier"]: G["description"] for G in O["minecraft:geometry"]}
    before = wing_cubes(D); changed = 0; warn = []
    for G in D["minecraft:geometry"]:
        gid = G["description"]["identifier"]; od = odesc.get(gid, {})
        if not check:   # 10.1: desfaz o rig de tools/wing_rig.py (ossos novos de asa); rode wing_rig.py de novo depois
            G["bones"] = [b for b in G["bones"] if not (WING.match(b["name"]) and (gid, b["name"]) not in old)]
        for k in ("texture_width", "texture_height"):
            if od.get(k) != G["description"].get(k): warn.append(f"{gid}: {k} {od.get(k)} -> {G['description'].get(k)}")
        for b in G["bones"]:
            if not WING.match(b["name"]): continue
            ob = old.get((gid, b["name"]))
            if ob is None: warn.append(f"{b['name']}: osso novo (sem referência)"); continue
            if any(ob.get(k) != b.get(k) for k in ("parent", "pivot", "rotation")): warn.append(f"{b['name']}: pai/pivô/rotação mudaram; pulado"); continue
            oc = ob.get("cubes", [])
            if b.get("cubes", []) != oc:
                changed += 1
                if oc: b["cubes"] = oc
                else: b.pop("cubes", None)
    after = wing_cubes(D)
    if changed and not check: json.dump(D, open(p, "w"), separators=(",", ":"))
    return before, after, wing_cubes(O), changed, warn

def main():
    check = "--check" in sys.argv; bad = 0
    print(f"{'geometria':34} {'ref':8} {'antes':>6} {'depois':>6} {'ref.':>6}")
    for name, rev in SRC.items():
        b, a, r, ch, warn = restore(name, rev, check)
        if check: a = b
        ok = a == r; bad += not ok
        print(f"{name:34} {rev:8} {b:6} {a if not check else b:6} {r:6} {'ok' if ok else ('PENDENTE' if check else 'DIFERENTE')}")
        for w in warn: print("   aviso:", w)
    sys.exit(1 if (check and bad) else 0)

if __name__ == "__main__":
    main()
