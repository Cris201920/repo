# Gera os recursos das magias do Tensura (BP/scripts/data/skillmods/tensura.js): itens da hotbar (sk_<id>), ícones (cópia do ícone de uma
# habilidade existente indicada em "icon", com uma moldura fina na cor do elemento para diferenciar), item_texture.json e traduções.
# Reprodutível e idempotente: rodar de novo só reescreve os mesmos arquivos.   Uso: python3 tools/tensura_spells.py
import json, os, subprocess
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP, RP = os.path.join(ROOT, "LegacyOfEtheria_BP"), os.path.join(ROOT, "LegacyOfEtheria_RP")
mod = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
    f"import('{BP}/scripts/data/skillmods/tensura.js').then(m=>console.log(JSON.stringify(m.default)))"]))
EL = {"fire": (255, 120, 30), "water": (70, 140, 255), "arcane": (165, 130, 255), "wind": (150, 255, 220), "shadow": (140, 60, 200),
      "light": (255, 240, 170), "physical": (255, 170, 200), "void": (170, 90, 255)}
RC = {"rare": "§9", "epic": "§5", "legendary": "§6", "mythic": "§d"}
def framed(src, element, S=None):
    im = Image.open(src).convert("RGBA")
    d = ImageDraw.Draw(im); w, h = im.size; c = EL.get(element, (255, 255, 255)) + (255,); t = max(1, w // 32)
    d.rectangle([0, 0, w - 1, h - 1], outline=c, width=t)
    for (x, y) in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):   # cantos marcados (identidade das magias do Tensura)
        d.rectangle([max(0, x - 3 * t), max(0, y - 3 * t), min(w - 1, x + 3 * t), min(h - 1, y + 3 * t)], fill=c)
    return im
itx_p = os.path.join(RP, "textures/item_texture.json"); itx = json.load(open(itx_p, encoding="utf8"))
langs = {f: open(os.path.join(RP, "texts", f), encoding="utf8").read() for f in ("pt_BR.lang", "en_US.lang")}
n = 0
for sk in mod["skills"]:
    sid, ic = sk["id"], sk.get("icon")
    ui_src = os.path.join(RP, f"textures/ui/etheria/skill_{ic}.png")
    it_src = os.path.join(RP, f"textures/items/etheria_sk_{ic}.png")
    if not os.path.exists(it_src): it_src = ui_src
    if not os.path.exists(ui_src): print("SEM ÍCONE:", sid, ic); continue
    framed(ui_src, sk["element"]).save(os.path.join(RP, f"textures/ui/etheria/skill_{sid}.png"))
    framed(it_src, sk["element"]).save(os.path.join(RP, f"textures/items/etheria_sk_{sid}.png"))
    itx["texture_data"][f"etheria_sk_{sid}"] = {"textures": f"textures/items/etheria_sk_{sid}"}
    comp = {"minecraft:icon": {"textures": {"default": f"etheria_sk_{sid}"}}, "minecraft:display_name": {"value": f"{RC.get(sk['rarity'], '§b')}{sk['name']}"},
            "minecraft:max_stack_size": 1, "minecraft:cooldown": {"category": f"etheria_cd_{sid}", "duration": 0.05}}
    if sk["rarity"] in ("legendary", "mythic"): comp["minecraft:glint"] = True
    item = {"format_version": "1.21.60", "minecraft:item": {"description": {"identifier": f"etheria:sk_{sid}", "menu_category": {"category": "none"}}, "components": comp}}
    json.dump(item, open(os.path.join(BP, f"items/sk_{sid}.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    for f in langs:
        key = f"item.etheria:sk_{sid}="
        if key not in langs[f]: langs[f] = langs[f].rstrip("\n") + "\n" + key + sk["name"] + "\n"
    n += 1
json.dump(itx, open(itx_p, "w", encoding="utf8"), ensure_ascii=False, indent=1)
for f, txt in langs.items(): open(os.path.join(RP, "texts", f), "w", encoding="utf8").write(txt)
print("magias do Tensura:", n)
