#!/usr/bin/env python3
"""8.32 - chefes invocados/dos covis não somem sozinhos. Alguns chefes têm minecraft:despawn (nascem também pelas regras naturais), então, depois de
pagos no Altar ou postos num covil, podiam desaparecer quando o jogador se afastava. Acrescenta o grupo etheria:keep (minecraft:persistent) e o evento
que o liga; só o script dispara o evento, o nascimento natural continua igual. Idempotente. Uso: python3 tools/keep_event.py [--check]"""
import json, os, re, sys
BP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "LegacyOfEtheria_BP")
js = open(os.path.join(BP, "scripts/data/mobs.gen.js"), encoding="utf8").read(); mobs, _ = json.JSONDecoder().raw_decode(js[js.index("export const MOBS = ") + 20:])
boss = {k for k, m in mobs.items() if m.get("rar") in ("boss", "legendary", "special")} | {"etheria:" + a["entity"] for a in json.loads(open(os.path.join(BP, "scripts/data/arenas.gen.js"), encoding="utf8").read().split("export const ARENAS = ")[1].split(";\nexport")[0]).values()}
n = 0; seen = set()
for r, _, fs in os.walk(os.path.join(BP, "entities")):
    for f in fs:
        fp = os.path.join(r, f); raw = open(fp, encoding="utf8").read(); d = json.loads(raw); e = d.get("minecraft:entity", {}); i = e.get("description", {}).get("identifier")
        if i not in boss: continue
        seen.add(i)
        if e.get("component_groups", {}).get("etheria:keep") is not None and "etheria:keep" in e.get("events", {}): continue
        n += 1
        if "--check" in sys.argv: print("sem etheria:keep:", i); continue
        e.setdefault("component_groups", {})["etheria:keep"] = {"minecraft:persistent": {}}
        e.setdefault("events", {})["etheria:keep"] = {"add": {"component_groups": ["etheria:keep"]}}
        ind = 1 if re.search(r'^\{\n "', raw) else 2 if raw.startswith('{\n  "') else None
        open(fp, "w", encoding="utf8").write(json.dumps(d, ensure_ascii=False, indent=ind, separators=None if ind else (",", ":")) + ("\n" if raw.endswith("\n") else ""))
print(f"chefes: {len(boss)}, com arquivo: {len(seen)}, alterados: {n}", sorted(boss - seen)[:5]); sys.exit(1 if n and "--check" in sys.argv else 0)
