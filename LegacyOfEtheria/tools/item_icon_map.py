# 8.32: data/itemicons.gen.js = textura real de cada item do pacote (lida de items/*.json + item_texture.json), para lojas, inventário e listas mostrarem o próprio item.
# Uso: python3 tools/item_icon_map.py [--check]
import glob, json, os, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BP, RP = R + "/LegacyOfEtheria_BP", R + "/LegacyOfEtheria_RP"; T = json.load(open(RP + "/textures/item_texture.json", encoding="utf8"))["texture_data"]; same, other, none = [], {}, []
for f in sorted(glob.glob(BP + "/items/*.json")):
    d = json.load(open(f, encoding="utf8"))["minecraft:item"]; i = d["description"]["identifier"].split(":")[1]
    if i.startswith("sk_"): continue
    ic = d["components"].get("minecraft:icon"); ic = ic if isinstance(ic, str) else ic and (ic.get("texture") or ic.get("textures", {}).get("default")); t = T.get(ic, {}).get("textures"); t = t[0] if isinstance(t, list) else t; t = t.get("path") if isinstance(t, dict) else t
    if not t or not (os.path.exists(f"{RP}/{t}.png") or os.path.exists(f"{RP}/{t}.tga")): none.append(i)
    elif t == "textures/items/etheria_" + i: same.append(i)
    else: other[i] = t.removeprefix("textures/items/")
s = "// GERADO por tools/item_icon_map.py - não editar. SAME: ícone em textures/items/etheria_<id>; OTHER: arquivo com outro nome.\nconst SAME = new Set(" + json.dumps(" ".join(same)) + ".split(\" \"));\nconst OTHER = " + json.dumps(other, separators=(",", ":")) + ";\n/** textura do ícone do item (com ou sem \"etheria:\"), ou undefined se for item do jogo */\nexport const itemIcon = (id) => { id = String(id).replace(/^etheria:/, \"\"); return SAME.has(id) ? \"textures/items/etheria_\" + id : OTHER[id] ? \"textures/items/\" + OTHER[id] : undefined; };\n"
p = BP + "/scripts/data/itemicons.gen.js"
if "--check" in sys.argv: ok = os.path.exists(p) and open(p, encoding="utf8").read() == s; print("mapa de ícones", "em dia" if ok else "DESATUALIZADO", "· sem ícone:", none); sys.exit(0 if ok else 1)
open(p, "w", encoding="utf8").write(s); print(len(same), "iguais,", len(other), "com outro nome, sem ícone:", none)
