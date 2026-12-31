#!/usr/bin/env python3
"""8.32 - TODO CHEFE NASCE NA CONSTRUÇÃO DELE. (1) Desliga o nascimento natural (spawn_rules) de todo chefe/lendário/especial, com o mesmo filtro de bioma
inexistente que os demais já usavam; (2) confere que cada um tem covil (data/lairs.gen.js) e arena no Altar (data/arenas.gen.js).
Uso: python3 tools/boss_home.py [--check]"""
import json, os, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BP = R + "/LegacyOfEtheria_BP"; dec = json.JSONDecoder()
js = lambda f, k: dec.raw_decode((t := open(f"{BP}/scripts/data/{f}", encoding="utf8").read())[t.index(f"export const {k} = ") + len(f"export const {k} = "):])[0]
FORMS = ("carrion_royal_beast", "feldway_angel")     # transformações do próprio chefe
mobs, lairs, arenas = js("mobs.gen.js", "MOBS"), js("lairs.gen.js", "LAIRS"), js("arenas.gen.js", "ARENAS"); NONE = {"test": "has_biome_tag", "value": "etheria_no_natural_spawn"}
boss = sorted({k[8:] for k, m in mobs.items() if m.get("rar") in ("boss", "legendary", "special")} | {"boss_goblin_king", "boss_void_lord", "boss_ember_tyrant"}); ch, errs = [], []
for b in boss:
    p = f"{BP}/spawn_rules/{b}.json"
    if not os.path.exists(p): continue
    raw = open(p, encoding="utf8").read(); d = json.loads(raw); C = d["minecraft:spawn_rules"]["conditions"]
    if all(c.get("minecraft:biome_filter") == NONE for c in C): continue
    ch.append(b)
    if "--check" in sys.argv: continue
    for c in C: c["minecraft:biome_filter"] = dict(NONE)
    ind = 1 if raw.startswith('{\n "') else 2 if raw.startswith('{\n  "') else None
    open(p, "w", encoding="utf8").write(json.dumps(d, ensure_ascii=False, indent=ind, separators=None if ind else (",", ":")) + ("\n" if raw.endswith("\n") else ""))
home = {t[8:] for l in lairs.values() for t in l.get("bosses", [l["boss"]])}; ar = {t for a in arenas.values() for t in [a["entity"], *a.get("also", [])]}
for b in boss:
    if b in FORMS or b[-2:-1] == "_" and b[-1].isdigit(): continue
    if b not in home: errs.append(b + ": sem covil")
    if b not in ar: errs.append(b + ": sem arena no Altar")
    if not os.path.exists(f"{BP}/entities/{b}.json"): errs.append(b + ": sem entidade")
print(f"chefes: {len(boss)} · covis: {len(lairs)} (moradores {len(home)}) · regras soltas {'encontradas' if '--check' in sys.argv else 'desligadas'}: {len(ch)} {ch if '--check' in sys.argv else ''} · erros: {errs}")
sys.exit(1 if errs or ("--check" in sys.argv and ch) else 0)
