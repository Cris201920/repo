# 8.32: toda habilidade ATIVA precisa do item etheria:sk_<id> (sem ele não vai para a barra rápida). Cria só os que faltam, com o ícone que a habilidade já tem.
# Uso (de LegacyOfEtheria/): python3 tools/skill_items_missing.py [--check]
import json, os, subprocess, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); BP, RP = (os.path.join(ROOT, "LegacyOfEtheria_" + k) for k in ("BP", "RP")); CHECK = "--check" in sys.argv
RC = {"common": "§f", "uncommon": "§a", "rare": "§b", "epic": "§d", "legendary": "§6", "mythic": "§c", "divine": "§e"}
js = f"import('file://{BP}/scripts/data/skills.js').then(m=>console.log(JSON.stringify(m.SKILL_LIST.filter(k=>k.type==='active').map(k=>[k.id,k.name,k.rarity]))))"
L = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout.strip().split("\n")[-1]); miss = [x for x in L if not os.path.exists(f"{BP}/items/sk_{x[0]}.json")]
if CHECK or not miss: print(f"{len(L)} habilidades ativas, {len(miss)} sem item", [x[0] for x in miss]); sys.exit(1 if miss else 0)
itp = f"{RP}/textures/item_texture.json"; itx = json.load(open(itp, encoding="utf8"))
for sid, name, rar in miss:
    im = Image.open(f"{RP}/textures/ui/etheria/skill_{sid}.png").convert("RGBA"); im = im.resize((64, 64), Image.NEAREST) if im.width < 64 else im
    im.save(f"{RP}/textures/items/etheria_sk_{sid}.png", optimize=True); itx["texture_data"][f"etheria_sk_{sid}"] = {"textures": f"textures/items/etheria_sk_{sid}"}
    item = {"format_version": "1.21.60", "minecraft:item": {"description": {"identifier": f"etheria:sk_{sid}", "menu_category": {"category": "none"}}, "components": {"minecraft:icon": {"textures": {"default": f"etheria_sk_{sid}"}}, "minecraft:display_name": {"value": f"{RC.get(rar, '§b')}{name}"}, "minecraft:max_stack_size": 1, "minecraft:cooldown": {"category": f"etheria_cd_{sid}", "duration": 0.05}}}}
    json.dump(item, open(f"{BP}/items/sk_{sid}.json", "w", encoding="utf8"), ensure_ascii=False, indent=1)
    for lang in ("pt_BR", "en_US"):
        p = f"{RP}/texts/{lang}.lang"; s = open(p, encoding="utf8").read(); key = f"item.etheria:sk_{sid}="
        if key not in s: open(p, "w", encoding="utf8").write(s.rstrip("\n") + f"\n{key}{name}\n")
json.dump(itx, open(itp, "w", encoding="utf8"), ensure_ascii=False, indent=1); print("criados:", [x[0] for x in miss])
