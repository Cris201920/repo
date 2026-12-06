# tools/tensura_armor_sets.py - 9.x ARMADURAS DOS CONJUNTOS DA WIKI DO TENSURA (nomes em PT-BR exatamente como na wiki).
# Tudo ORIGINAL, desenhado por código (nada copiado de mods): geometria própria por peça (ombreiras em camadas, placas, faixas,
# cristas, chifres, mandíbulas, barbatanas...) presa aos ossos do jogador (head/body/rightArm/leftArm/rightLeg/leftLeg, pivôs do
# Bedrock, sem pai e sem rotação de repouso -> acompanha as animações do jogador), UV por face (sem esticar), textura por conjunto
# (4 texels por unidade) com material próprio: couro com costura, carapaça segmentada brilhante, cota de malha, escamas, metal
# com bisel/rebites/reflexo, runas brilhantes no Hihiirokane etc. Ícones 32x32 em pixel art.
# Gera/atualiza (idempotente): BP/items/035xx_*.json, BP/recipes/ts_*.json, RP/attachables/*.attachable.json,
# RP/models/entity/etheria_ts_*.geo.json, RP/textures/models/armor/etheria_ts_*.png, RP/textures/items/etheria_<id>.png,
# RP/textures/item_texture.json e as linhas item.etheria:* dos .lang. Prefixo etheria_ts_ (o fill_missing_textures.py só cuida de etheria_t_*).
# Uso: python3 tools/tensura_armor_sets.py            gera tudo
#      python3 tools/tensura_armor_sets.py --check    só valida (faces coplanares, JSON, texturas)
#      python3 tools/tensura_armor_sets.py --preview DIR   folhas PNG (manequim vestido + ícones)
import os, sys, json, math, zlib
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP"); BP = os.path.join(ROOT, "LegacyOfEtheria_BP")
K = 4          # texels por unidade de modelo
PARTS = ("helmet", "chest", "legs", "boots")
SLOT = {"helmet": "slot.armor.head", "chest": "slot.armor.chest", "legs": "slot.armor.legs", "boots": "slot.armor.feet"}
ENCH = {"helmet": "armor_head", "chest": "armor_torso", "legs": "armor_legs", "boots": "armor_feet"}
VIS = {"helmet": "helmet_layer_visible", "chest": "chest_layer_visible", "legs": "leg_layer_visible", "boots": "boot_layer_visible"}
PIV = {"head": [0, 24, 0], "body": [0, 24, 0], "rightArm": [-5, 22, 0], "leftArm": [5, 22, 0], "rightLeg": [-1.9, 12, 0], "leftLeg": [1.9, 12, 0]}
MIRROR = {"rightArm": "leftArm", "rightLeg": "leftLeg"}
HIDE = ("!(c.owning_entity->q.property('etheria:lform') == 'true' || c.owning_entity->q.property('etheria:lform') == 'draconic' || "
        "c.owning_entity->q.property('etheria:slime') || c.owning_entity->q.property('etheria:mimic') > 0)")
DURF = {"helmet": 11 / 16, "chest": 1.0, "legs": 15 / 16, "boots": 13 / 16}

# --------------------------------------------------------------------------------------------- CONJUNTOS
# pal: base, escuro, claro, friso, acento | fam: leather|carapace|chain|plate|cloth | prot: capacete,peitoral,calças,botas | dur: peitoral
# rec: (material principal M, detalhe X) da receita na bancada | cor: código de cor do nome
def L(d, c, l, t, a): return {"base": d, "dark": c, "light": l, "trim": t, "acc": a}
SETS = [
 dict(id="monster_leather_d", fam="leather", lv=0, cor="§f", pal=L((150, 104, 64), (92, 60, 34), (198, 152, 102), (112, 80, 52), (222, 198, 150)),
      names=["Capacete de couro de monstro (D)", "Peitoral de couro de monstro (D)", "Calças legging de couro Monster (D)", "Botas de couro de monstro (D)"],
      prot=(1, 3, 2, 1), dur=130, rec=("minecraft:leather", "etheria:goblin_ear")),
 dict(id="monster_leather_c", fam="leather", lv=1, cor="§f", pal=L((122, 78, 46), (66, 40, 22), (172, 122, 78), (58, 38, 24), (214, 186, 120)),
      names=["Capacete de couro de monstro (C)", "Peitoral de couro de monstro (C)", "Calças legging de couro Monster (C)", "Botas de couro de monstro (C)"],
      prot=(2, 3, 3, 1), dur=170, rec=("minecraft:leather", "etheria:wolf_fang")),
 dict(id="monster_leather_b", fam="leather", lv=2, cor="§a", pal=L((80, 68, 62), (40, 34, 32), (126, 110, 98), (168, 132, 78), (186, 70, 48)),
      names=["Capacete de couro de monstro (B)", "Peitoral de couro de monstro (B)", "Calças legging de couro Monster (B)", "Botas de couro Monster (B)"],
      prot=(2, 4, 3, 2), dur=230, rec=("minecraft:leather", "etheria:orc_tusk")),
 dict(id="monster_leather_a", fam="leather", lv=3, cor="§a", pal=L((50, 46, 52), (22, 20, 26), (96, 92, 102), (182, 178, 170), (140, 44, 44)),
      names=["Capacete de couro de monstro (A)", "Peitoral de couro de monstro (A)", "Calças legging de couro Monster (A)", "Botas de couro de monstro (A)"],
      prot=(2, 5, 4, 2), dur=310, rec=("minecraft:leather", "etheria:imp_horn")),
 dict(id="monster_leather_sa", fam="leather", lv=4, cor="§b", pal=L((38, 34, 42), (14, 12, 18), (84, 78, 92), (168, 42, 46), (232, 220, 190)),
      names=["Capacete de couro de monstro (Especial A)", "Peitoral de Couro de Monstro (Especial A)", "Calças legging de couro Monster (Especial A)", "Botas de couro de monstro (Especial A)"],
      prot=(3, 6, 5, 3), dur=430, rec=("minecraft:leather", "etheria:dragon_essence"), horns=True, fur=True),
 dict(id="ant_carapace", fam="carapace", kind="ant", cor="§a", pal=L((150, 54, 34), (66, 20, 14), (230, 128, 84), (44, 26, 22), (246, 196, 70)),
      names=["Capacete de Carapaça de Formiga", "Placa Peitoral da Carapaça de Formiga", "Leggings com estampa de carapaça de formiga", "Botas de Carapaça de Formiga"],
      prot=(2, 5, 4, 2), dur=270, rec=("etheria:ancient_bone", "minecraft:redstone")),
 dict(id="serpent_scalemail", fam="chain", kind="serpent", cor="§a", pal=L((62, 112, 88), (24, 50, 38), (142, 200, 152), (196, 176, 96), (232, 214, 70)),
      names=["Capacete de Cota de Malha de Serpente", "Peitoral de Escamas de Serpente", "Leggings de Cota de Malha Serpente", "Botas de Cota de Malha de Serpente"],
      prot=(2, 5, 4, 2), dur=290, rec=("minecraft:chain", "etheria:poison_gland")),
 dict(id="knight_spider_carapace", fam="carapace", kind="spider", cor="§a", pal=L((92, 40, 36), (34, 14, 16), (172, 92, 74), (214, 196, 166), (236, 46, 46)),
      names=["Capacete de Carapaça de Aranha Cavaleiro", "Peitoral de Carapaça de Aranha Cavaleiro", "Calças com estampa de carapaça de aranha-cavaleiro", "Botas de Carapaça de Aranha Cavaleiro"],
      prot=(3, 6, 5, 2), dur=340, rec=("etheria:taratect_silk", "minecraft:iron_ingot")),
 dict(id="armoursaurus", fam="plate", kind="saurus", cor="§b", pal=L((60, 64, 100), (24, 26, 46), (124, 130, 186), (200, 172, 120), (246, 150, 60)),
      names=["Capacete Armorsaurus", "Peitoral Armorsaurus", "Leggings Armorsaurus", "Botas Armorsaurus"],
      prot=(3, 7, 5, 3), dur=420, rec=("etheria:ancient_bone", "etheria:earth_core")),
 dict(id="armoursaurus_chainmail", fam="chain", kind="saurus", cor="§b", pal=L((72, 76, 112), (30, 32, 54), (152, 158, 204), (112, 92, 144), (246, 150, 60)),
      names=["Capacete de Cota de Malha Armorsaurus", "Peitoral de Cota de Malha Armorsaurus", "Calças de Cota de Malha Armorsaurus", "Botas de Cota de Malha Armorsaurus"],
      prot=(3, 6, 5, 2), dur=370, rec=("minecraft:chain", "etheria:earth_core")),
 dict(id="charybdis_scalemail", fam="chain", kind="charybdis", cor="§b", pal=L((40, 72, 112), (14, 28, 54), (96, 176, 206), (212, 222, 232), (90, 244, 230)),
      names=["Capacete de Cota de Malha de Caríbdis", "Cota de Malha de Caríbdis", "Leggings Charybdis Scalemail", "Botas de Cota de Malha de Caríbdis"],
      prot=(3, 7, 6, 3), dur=500, rec=("minecraft:prismarine_shard", "etheria:charybdis_core")),
 dict(id="silver", fam="plate", kind="silver", cor="§f", pal=L((192, 196, 206), (104, 108, 122), (248, 250, 254), (146, 152, 168), (120, 170, 230)),
      names=["Capacete Prateado", "Peitoral de Prata", "Leggings prateadas", "Botas prateadas"],
      prot=(2, 6, 5, 2), dur=260, rec=("minecraft:iron_ingot", "minecraft:quartz")),
 dict(id="low_magisteel", fam="plate", kind="low", cor="§a", pal=L((170, 192, 212), (84, 100, 122), (232, 242, 252), (104, 126, 158), (110, 200, 255)),
      names=["Capacete Low Magisteel", "Peitoral de Magisteel Baixo", "Leggings Low Magisteel", "Botas Low Magisteel"],
      prot=(3, 6, 5, 2), dur=320, rec=("minecraft:iron_ingot", "etheria:mana_crystal")),
 dict(id="high_magisteel", fam="plate", kind="high", cor="§b", pal=L((184, 162, 214), (92, 76, 128), (238, 228, 252), (222, 190, 108), (190, 120, 255)),
      names=["Capacete de Alto Magistrado", "Peitoral de Alto Magistrado", "Leggings High Magisteel", "Botas High Magisteel"],
      prot=(3, 7, 6, 3), dur=470, rec=("etheria:arcane_ingot", "etheria:mana_crystal")),
 dict(id="pure_magisteel", fam="plate", kind="pure", cor="§b", pal=L((146, 210, 234), (56, 116, 156), (236, 252, 255), (240, 242, 252), (80, 240, 255)),
      names=["Capacete Pure Magisteel", "Peitoral de Aço Magisteel Puro", "Leggings Pure Magisteel", "Botas Pure Magisteel"],
      prot=(4, 8, 6, 3), dur=620, rec=("etheria:arcane_ingot", "etheria:celestial_crystal")),
 dict(id="mithril", fam="plate", kind="mithril", cor="§d", pal=L((212, 188, 232), (118, 94, 150), (252, 244, 255), (150, 220, 242), (255, 140, 222)),
      names=["Capacete de Mithril", "Peitoral de Mithril", "Leggings Mithril", "Botas de Mithril"],
      prot=(4, 9, 7, 4), dur=720, rec=("minecraft:diamond", "etheria:mana_crystal")),
 dict(id="orichalcum", fam="plate", kind="orichalcum", cor="§6", pal=L((222, 174, 58), (128, 84, 22), (255, 238, 146), (116, 66, 18), (214, 44, 52)),
      names=["Capacete de Oricalco", "Peitoral de Oricalco", "Leggings de Oricalco", "Botas de Oricalco"],
      prot=(5, 10, 8, 4), dur=880, rec=("minecraft:gold_ingot", "etheria:arcane_ingot")),
 dict(id="adamantite", fam="plate", kind="adamantite", cor="§6", pal=L((46, 48, 56), (14, 14, 18), (128, 134, 150), (150, 28, 40), (238, 60, 64)),
      names=["Capacete de Adamantita", "Peitoral de Adamantita", "Leggings de Adamantita", "Botas Adamantite"],
      prot=(5, 11, 9, 5), dur=1150, rec=("minecraft:netherite_scrap", "etheria:demonite_shard")),
 dict(id="hihiirokane", fam="plate", kind="hihi", cor="§c", pal=L((112, 80, 172), (44, 28, 80), (200, 174, 244), (36, 26, 58), (255, 96, 120)),
      names=["Capacete HihiIrokane", "HihiIrokane Peitoral", "Leggings HihiIrokane", "Botas HihiIrokane"],
      prot=(6, 12, 10, 6), dur=1450, rec=("minecraft:netherite_scrap", "etheria:void_fragment")),
 dict(id="dark_set", fam="cloth", kind="dark", cor="§8", pal=L((36, 36, 44), (14, 14, 18), (86, 86, 100), (156, 158, 170), (92, 140, 255)),
      names=[None, "Jaqueta Escura", "Leggings escuras", "Botas escuras"],
      prot=(0, 6, 5, 3), dur=520, rec=("minecraft:black_wool", "minecraft:leather")),
 dict(id="holy_armaments", fam="plate", kind="holy", cor="§e", pal=L((236, 236, 246), (146, 146, 168), (255, 255, 255), (228, 184, 70), (120, 204, 255)),
      names=[None, "Peitoral das Armas Holy", "Leggings Holy", "Botas dos Armamentos"],
      prot=(0, 10, 8, 4), dur=1000, rec=("etheria:celestial_crystal", "minecraft:gold_ingot")),
]
BYID = {s["id"]: s for s in SETS}

# --------------------------------------------------------------------------------------------- GEOMETRIA
class Piece:
    def __init__(s): s.cubes = []
    def add(s, bone, lo, hi, role, rot=None, piv=None, mat=None, mirror=True):
        """cubo por extremos reais; em braço/perna direitos cria o espelho no lado esquerdo (z levemente diferente: sem z-fighting entre as pernas)"""
        c = dict(bone=bone, lo=list(lo), hi=list(hi), role=role, rot=rot, piv=piv, mat=mat); s.cubes.append(c)
        if mirror and bone in MIRROR:
            lo2 = [-hi[0], lo[1], lo[2]]; hi2 = [-lo[0], hi[1], hi[2]]
            if bone.endswith("Leg") and role in ("shell",): lo2[2] += 0.07; hi2[2] -= 0.07
            r2 = [rot[0], -rot[1], -rot[2]] if rot else None; p2 = [-piv[0], piv[1], piv[2]] if piv else None
            s.cubes.append(dict(bone=MIRROR[bone], lo=lo2, hi=hi2, role=role, rot=r2, piv=p2, mat=mat))
        return c

def horn(P, bone, base, d, n, w0, role="horn", mat="bone", curl=(0, 0, 0)):
    """chifre/espinho em segmentos que afinam e vão curvando (curl = graus a mais por segmento); cada segmento nasce no topo do anterior"""
    x, y, z = base; w = w0
    for i in range(n):
        rot = [curl[0] * i, curl[1] * i, curl[2] * i]
        P.add(bone, [x - w / 2, y, z - w / 2], [x + w / 2, y + d, z + w / 2], role, rot=rot if any(rot) else None, piv=[x, y, z] if any(rot) else None, mat=mat)
        ax, rz = math.radians(-rot[0]), math.radians(rot[2]); dd = d * 0.82        # mesma convenção de rotação do Bedrock/renderizador
        x, y, z = x - dd * math.cos(ax) * math.sin(rz), y + dd * math.cos(ax) * math.cos(rz), z + dd * math.sin(ax)
        w *= 0.74

def build(S):
    fam, kind, lv = S["fam"], S.get("kind", ""), S.get("lv", 0)
    out = {}
    # ---------------- capacete
    if S["names"][0]:
        P = Piece(); hood = fam in ("leather", "chain", "cloth")
        P.add("head", [-4.9, 23.3, -4.9], [4.9, 32.9, 4.9], "hood" if hood else "helm")
        if fam == "plate":
            P.add("head", [-0.65, 32.9, -4.5], [0.65, 34.1, 4.7], "crest")
            P.add("head", [-5.15, 27.7, -5.55], [5.15, 29.1, -4.9], "band")                                     # aba/viseira
            P.add("head", [-5.5, 23.0, -4.65], [-4.9, 27.7, 1.2], "plate")                                      # jugulares
            P.add("head", [4.9, 23.0, -4.65], [5.5, 27.7, 1.2], "plate")
            P.add("head", [-5.25, 22.9, 4.9], [5.25, 26.2, 5.6], "plate", rot=[14, 0, 0], piv=[0, 26.2, 5.2])     # protetor de nuca
            if kind in ("low", "silver"): P.add("head", [-0.55, 24.4, -5.6], [0.55, 27.7, -4.9], "trim")        # nasal
            if kind == "silver":
                P.add("head", [-5.6, 26.8, -5.6], [5.6, 27.4, 5.6], "band")                                     # aba redonda
            if kind == "high":
                P.add("head", [-0.5, 34.1, -2.5], [0.5, 36.2, 4.0], "plume", rot=[-12, 0, 0], piv=[0, 34.1, 1])
            if kind == "mithril":
                for sx in (-1, 1):
                    x0, x1 = sorted((sx * 4.9, sx * 5.5))
                    P.add("head", [x0, 28.6, -0.5], [x1, 33.6, 4.4], "wing", rot=[0, 0, -18 * sx], piv=[sx * 5.2, 28.6, 2])
            if kind == "orichalcum":
                for i, x in enumerate((-3.6, -1.8, 0, 1.8, 3.6)):
                    h = (1.6, 2.2, 3.0, 2.2, 1.6)[i]
                    P.add("head", [x - 0.45, 32.9, -4.85], [x + 0.45, 32.9 + h, -3.95], "spike", mat="metal_trim")
                P.add("head", [-0.7, 33.2, -5.0], [0.7, 34.6, -4.6], "gem")
            if kind == "pure":
                P.add("head", [-0.4, 34.1, -3.2], [0.4, 36.4, 4.6], "crest", rot=[-8, 0, 0], piv=[0, 34.1, 0])
                P.add("head", [-3.6, 23.6, -5.45], [3.6, 26.0, -4.9], "plate")                                  # mentoneira
            if kind == "adamantite":
                for sx in (-1, 1): horn(P, "head", [sx * 5.4, 29.4, -1.5], 2.0, 3, 1.5, mat="metal_dark", curl=(-14, 0, -sx * 24))
            if kind == "hihi":
                for sx in (-1, 1):
                    P.add("head", [sx * 2.3 - 0.3, 32.9, -3.8], [sx * 2.3 + 0.3, 35.2, 3.6], "crest", rot=[0, 0, -16 * sx], piv=[sx * 2.3, 32.9, 0])
                P.add("head", [-0.75, 29.6, -5.4], [0.75, 31.1, -4.9], "gem")
            if kind == "saurus":
                for i, z in enumerate((-3.0, -0.8, 1.4, 3.6)):
                    P.add("head", [-0.5, 33.6, z - 0.5], [0.5, 35.4 - i * 0.25, z + 0.5], "spike", rot=[-22, 0, 0], piv=[0, 34, z], mat="bone")
                for sx in (-1, 1): horn(P, "head", [sx * 4.2, 31.2, 3.6], 2.2, 3, 1.4, mat="bone", curl=(-30, 0, -sx * 14))
        elif fam == "carapace":
            if kind == "ant":
                for z0, z1, y in ((-4.6, -1.6, 0.55), (-1.9, 1.3, 0.8), (1.0, 4.6, 0.55)):
                    P.add("head", [-4.6, 32.9, z0], [4.6, 32.9 + y, z1], "segment")
                for sx in (-1, 1):
                    P.add("head", [sx * 3.0 - 0.7, 22.3, -6.3], [sx * 3.0 + 0.7, 24.0, -4.5], "spike", rot=[0, sx * 24, 0], piv=[sx * 3.0, 23, -4.9], mat="carapace_dark")
                    horn(P, "head", [sx * 1.9, 32.9, -3.6], 2.2, 3, 0.55, role="spike", mat="carapace_dark", curl=(22, 0, -sx * 14))
            else:   # aranha-cavaleiro: crista de espinhos + quelíceras
                for i, z in enumerate((-3.4, -1.0, 1.4, 3.8)):
                    P.add("head", [-0.55, 32.9, z - 0.55], [0.55, 35.0 - i * 0.3, z + 0.55], "spike", rot=[-28, 0, 0], piv=[0, 33, z], mat="bone")
                for sx in (-1, 1):
                    P.add("head", [sx * 1.6 - 0.55, 22.0, -5.6], [sx * 1.6 + 0.55, 24.3, -4.9], "spike", rot=[-10, 0, 0], piv=[sx * 1.6, 24.3, -5.2], mat="bone")
                    P.add("head", [sx * 4.9 - (0.7 if sx < 0 else 0), 24.0, -4.0], [sx * 4.9 + (0.7 if sx > 0 else 0), 29.5, 3.0], "plate")
                P.add("head", [-4.9, 32.9, -4.9], [4.9, 33.5, 1.0], "segment")
        elif fam == "leather":
            P.add("head", [-5.0, 28.0, -5.0], [5.0, 29.0, 5.0], "strap")
            if lv >= 1:
                for sx in (-1, 1): P.add("head", [sx * 4.9 - (0.45 if sx < 0 else 0), 23.1, -3.2], [sx * 4.9 + (0.45 if sx > 0 else 0), 27.4, 1.6], "plate")
            if lv >= 2: P.add("head", [-0.6, 32.9, -4.6], [0.6, 33.5, 4.6], "trim")
            if lv >= 3: P.add("head", [-1.0, 33.5, -3.0], [1.0, 34.6, 4.4], "fur", mat="fur")
            if S.get("horns"):
                for sx in (-1, 1): horn(P, "head", [sx * 4.6, 30.4, -0.6], 2.0, 4, 1.6, mat="bone", curl=(-12, 0, -sx * 26))
        elif fam == "chain":
            P.add("head", [-5.6, 22.6, -5.3], [5.6, 25.0, 5.6], "mantle")
            if kind == "serpent":
                P.add("head", [-0.7, 32.9, -4.8], [0.7, 33.7, 4.8], "crest", mat="scale")
                for sx in (-1, 1):
                    P.add("head", [sx * 4.9 - (0.5 if sx < 0 else 0), 25.0, -1.0], [sx * 4.9 + (0.5 if sx > 0 else 0), 32.0, 4.0], "plate", rot=[0, 0, -12 * sx], piv=[sx * 4.9, 28, 1], mat="scale")
                    P.add("head", [sx * 1.4 - 0.3, 27.3, -5.4], [sx * 1.4 + 0.3, 28.6, -4.95], "spike", mat="bone")
                P.add("head", [-5.0, 28.6, -5.5], [5.0, 29.6, -4.9], "band", mat="scale")
            elif kind == "charybdis":
                P.add("head", [-0.35, 32.9, -3.5], [0.35, 37.0, 4.8], "fin", rot=[-16, 0, 0], piv=[0, 32.9, 0])
                for sx in (-1, 1): P.add("head", [sx * 5.2 - 0.3, 26.0, -0.5], [sx * 5.2 + 0.3, 30.5, 4.5], "fin", rot=[0, sx * 25, -sx * 20], piv=[sx * 5.0, 28, 0.5])
                P.add("head", [-5.0, 28.6, -5.5], [5.0, 29.6, -4.9], "band", mat="scale")
            else:
                P.add("head", [-5.05, 28.4, -5.45], [5.05, 29.6, 5.05], "band", mat="metal")
                P.add("head", [-0.55, 24.8, -5.55], [0.55, 28.4, -4.95], "trim", mat="metal")
                for i, z in enumerate((-2.0, 1.0, 4.0)): P.add("head", [-0.5, 32.9, z - 0.5], [0.5, 34.4, z + 0.5], "spike", rot=[-20, 0, 0], piv=[0, 33, z], mat="bone")
        out["helmet"] = P
    # ---------------- peitoral
    P = Piece()
    P.add("body", [-4.8, 11.2, -2.8], [4.8, 24.8, 2.8], "torso")
    P.add("rightArm", [-8.85, 12.6, -2.75], [-3.25, 24.6, 2.75], "sleeve")
    if fam == "plate":
        P.add("body", [-4.4, 16.5, -3.5], [4.4, 24.4, -2.8], "breast")
        P.add("body", [-0.6, 16.9, -3.8], [0.6, 24.0, -3.5], "trim")
        P.add("body", [-4.2, 16.4, 2.8], [4.2, 24.2, 3.35], "plate")
        for i, (y0, y1) in enumerate(((14.6, 16.5), (12.8, 14.7), (11.0, 12.9))):
            e = 0.06 * i
            P.add("body", [-4.95 - e, y0, -3.15 - e], [4.95 + e, y1, 3.0 + e], "fauld")
        P.add("rightArm", [-9.7, 21.3, -3.4], [-3.9, 25.5, 3.4], "pauldron", rot=[0, 0, 12], piv=[-5, 24, 0])
        P.add("rightArm", [-9.45, 19.3, -3.2], [-4.5, 21.7, 3.2], "pauldron2", rot=[0, 0, 12], piv=[-5, 24, 0])
        P.add("rightArm", [-9.1, 12.3, -3.05], [-3.55, 17.3, 3.05], "vambrace")
        if kind in ("saurus", "adamantite"):
            for i, z in enumerate((-1.8, 0.4, 2.4)):
                horn(P, "rightArm", [-8.4 + i * 0.6, 25.0, z], 1.6 - 0.2 * i, 2, 0.9, mat="bone" if kind == "saurus" else "metal_dark", curl=(0, 0, 30))
        if kind == "orichalcum": P.add("body", [-1.1, 20.2, -4.05], [1.1, 22.4, -3.75], "gem")
        if kind == "hihi": P.add("body", [-1.0, 19.8, -4.05], [1.0, 21.8, -3.75], "gem")
        if kind == "pure": P.add("body", [-0.9, 20.4, -4.0], [0.9, 22.2, -3.75], "gem")
        if kind == "holy":
            P.add("body", [-2.4, 8.4, -3.7], [2.4, 16.4, -3.3], "tabard", mat="cloth")
            for sx in (-1, 1):
                P.add("body", [min(sx * 0.8, sx * 5.2), 16.5, 3.35], [max(sx * 0.8, sx * 5.2), 24.0, 3.9], "wing", rot=[0, -sx * 22, 0], piv=[sx * 0.8, 20, 3.6])
        if kind == "mithril":
            P.add("body", [-4.7, 22.6, -3.75], [4.7, 23.4, -3.5], "trim")
    elif fam == "carapace":
        for i, (y0, y1) in enumerate(((21.0, 24.65), (18.0, 21.4), (15.0, 18.4), (11.4, 15.4))):
            e = 0.13 * i
            P.add("body", [-5.15 + e, y0, -3.45 + e], [5.15 - e, y1, 3.25 - e], "segment")
        for i, (y0, y1, e) in enumerate(((22.2, 25.6, 0.0), (20.2, 22.6, 0.25), (18.4, 20.6, 0.5))):
            P.add("rightArm", [-9.75 + e, y0, -3.4 + e], [-3.9, y1, 3.4 - e], "segment", rot=[0, 0, 14], piv=[-5, 24, 0])
        P.add("rightArm", [-9.1, 12.3, -3.05], [-3.55, 16.6, 3.05], "segment")
        if kind == "spider":
            for i in range(3):
                horn(P, "body", [-3.0 + i * 3.0, 21.0, 3.3], 2.6, 3, 0.8, role="spike", mat="carapace_dark", curl=(-40, 0, (i - 1) * -30))
        else:
            P.add("body", [-1.6, 14.0, 3.25], [1.6, 22.0, 3.8], "plate")
    elif fam == "chain":
        rows = ((21.4, 24.4), (18.6, 21.6), (15.8, 18.8), (13.0, 16.0))
        for i, (y0, y1) in enumerate(rows):
            e = 0.08 * i
            P.add("body", [-4.6 + e, y0, -3.4 + e], [4.6 - e, y1, -2.8], "scales", mat="scale")
        P.add("body", [-4.95, 12.0, -3.0], [4.95, 13.3, 3.0], "strap", mat="leather")
        for i, (y0, y1, e) in enumerate(((21.6, 25.3, 0.0), (19.4, 22.0, 0.3))):
            P.add("rightArm", [-9.5 + e, y0, -3.3 + e], [-3.9, y1, 3.3 - e], "scales", rot=[0, 0, 12], piv=[-5, 24, 0], mat="scale")
        P.add("rightArm", [-9.05, 12.3, -3.0], [-3.55, 15.4, 3.0], "band", mat="metal" if kind == "saurus" else "scale")
        if kind == "charybdis":
            P.add("rightArm", [-9.0, 24.3, -0.3], [-6.6, 28.0, 0.3], "fin", rot=[0, 0, 24], piv=[-7.6, 24.3, 0])
            P.add("body", [-0.3, 13.0, 2.8], [0.3, 23.5, 5.0], "fin")
        if kind == "saurus":
            P.add("rightArm", [-9.9, 21.0, -3.5], [-3.9, 25.6, 3.5], "pauldron", rot=[0, 0, 14], piv=[-5, 24, 0], mat="metal")
            for z in (-1.5, 1.5): horn(P, "rightArm", [-8.6, 25.2, z], 1.5, 2, 0.8, mat="bone", curl=(0, 0, 30))
    elif fam == "leather":
        P.add("body", [-4.95, 12.3, -2.95], [4.95, 13.7, 2.95], "strap")
        P.add("rightArm", [-9.35, 21.4, -3.2], [-3.9, 25.2, 3.2], "pad", rot=[0, 0, 10], piv=[-5, 24, 0])
        if lv >= 1: P.add("rightArm", [-9.1, 12.3, -3.0], [-3.55, 15.2, 3.0], "strap")
        if lv >= 2:
            P.add("body", [-0.55, 12.0, -3.15], [0.55, 26.0, -2.85], "strap", rot=[0, 0, -32], piv=[0, 18.6, -3])
            P.add("body", [-4.2, 17.6, -3.35], [4.2, 23.8, -2.8], "breast")
        if lv >= 3: P.add("rightArm", [-9.55, 19.6, -3.0], [-4.4, 21.8, 3.0], "pad", rot=[0, 0, 10], piv=[-5, 24, 0])
        if S.get("fur"):
            P.add("body", [-5.2, 23.2, -3.35], [5.2, 25.5, 3.35], "fur", mat="fur")
            for z in (-1.6, 1.2): horn(P, "rightArm", [-8.2, 25.0, z], 1.5, 3, 0.9, mat="bone", curl=(0, 0, 26))
    elif fam == "cloth":
        P.add("body", [-4.95, 6.8, 2.35], [4.95, 12.0, 3.1], "coat")                                        # abas do casaco
        for sx in (-1, 1):
            P.add("body", [min(sx * 0.4, sx * 3.0), 15.0, -3.25], [max(sx * 0.4, sx * 3.0), 24.6, -2.8], "lapel", rot=[0, 0, sx * 10], piv=[sx * 1.7, 24.6, -3])
        P.add("body", [-4.95, 12.2, -2.95], [4.95, 13.4, 2.95], "strap", mat="leather")
        P.add("rightArm", [-9.05, 12.3, -2.95], [-3.55, 14.4, 2.95], "cuff")
        P.add("rightArm", [-9.15, 21.6, -3.0], [-3.8, 24.9, 3.0], "pad", rot=[0, 0, 8], piv=[-5, 24, 0])
    out["chest"] = P
    # ---------------- calças
    P = Piece()
    P.add("body", [-4.55, 11.0, -2.55], [4.55, 15.4, 2.55], "waist")
    P.add("rightLeg", [-4.45, 0.8, -2.55], [0.62, 12.2, 2.55], "shell")
    P.add("body", [-4.72, 13.7, -2.72], [4.72, 15.1, 2.72], "belt", mat="leather" if fam != "plate" else None)
    if fam == "plate":
        P.add("rightLeg", [-4.65, 7.6, -3.1], [0.45, 11.8, -2.55], "tasset")
        P.add("rightLeg", [-3.55, 3.6, -3.3], [-0.45, 6.7, -2.55], "knee")
        P.add("rightLeg", [-4.8, 6.0, -2.3], [-4.45, 11.6, 2.3], "plate")
        if kind == "holy": P.add("body", [-2.2, 9.6, -3.05], [2.2, 13.7, -2.55], "tabard", mat="cloth")
    elif fam == "carapace":
        P.add("rightLeg", [-4.7, 8.2, -3.05], [0.5, 11.9, 2.9], "segment")
        P.add("rightLeg", [-4.6, 5.2, -2.95], [0.4, 8.5, 2.8], "segment")
        P.add("rightLeg", [-3.0, 3.6, -3.6], [-0.8, 6.0, -2.55], "spike", mat="carapace_dark", rot=[20, 0, 0], piv=[-1.9, 5, -3])
    elif fam == "chain":
        P.add("rightLeg", [-4.65, 7.0, -3.05], [0.45, 11.8, -2.55], "scales", mat="scale")
        P.add("rightLeg", [-3.4, 3.8, -3.1], [-0.6, 6.4, -2.55], "knee", mat="metal" if kind == "saurus" else "scale")
    elif fam == "leather":
        P.add("rightLeg", [-3.5, 3.8, -2.95], [-0.5, 6.6, -2.55], "patch")
        if lv >= 2: P.add("rightLeg", [-4.65, 8.6, -2.75], [0.45, 9.6, 2.75], "strap")
        if lv >= 3: P.add("rightLeg", [-4.65, 7.2, -3.0], [0.45, 11.6, -2.55], "breast")
    elif fam == "cloth":
        P.add("rightLeg", [-4.62, 1.0, -0.5], [-4.45, 11.6, 0.5], "stripe")
    out["legs"] = P
    # ---------------- botas
    P = Piece()
    P.add("rightLeg", [-4.65, -0.15, -2.85], [0.85, 6.2, 2.85], "boot")
    P.add("rightLeg", [-4.75, -0.25, -3.65], [0.95, 2.45, -2.6], "toe")
    P.add("rightLeg", [-4.9, 5.4, -3.05], [1.1, 7.0, 3.05], "cuff")
    if fam == "plate":
        P.add("rightLeg", [-3.0, 2.6, -3.3], [-0.8, 5.4, -2.85], "plate")
        if kind in ("holy", "mithril", "pure", "high"):
            P.add("rightLeg", [-5.4, 4.2, -0.4], [-4.75, 7.4, 2.6], "wing", rot=[0, 0, 0])
        if kind in ("saurus", "adamantite"): horn(P, "rightLeg", [-1.9, 0.6, 2.9], 1.4, 2, 0.8, mat="bone" if kind == "saurus" else "metal_dark", curl=(-70, 0, 0))
    elif fam == "carapace":
        for x in (-3.4, -0.4): P.add("rightLeg", [x - 0.45, -0.2, -4.6], [x + 0.45, 1.2, -3.55], "spike", mat="carapace_dark")
        P.add("rightLeg", [-4.8, 2.6, -3.1], [1.0, 4.6, 3.1], "segment")
    elif fam == "chain":
        P.add("rightLeg", [-4.8, 2.6, -3.05], [1.0, 4.2, 3.05], "scales", mat="scale")
        if kind == "charybdis": P.add("rightLeg", [-5.2, 3.0, -0.3], [-4.8, 6.6, 2.8], "fin")
    elif fam in ("leather", "cloth"):
        for y in (1.6, 3.6): P.add("rightLeg", [-4.82, y, -3.0], [1.02, y + 0.8, 3.0], "strap")
        if S.get("fur"): P.add("rightLeg", [-5.05, 6.4, -3.25], [1.25, 7.9, 3.25], "fur", mat="fur")
    out["boots"] = P
    for part, P in out.items(): fix_coplanar(P.cubes)
    return out

def fix_coplanar(cubes, eps=0.03):
    """faces de cubos diferentes no MESMO plano e sobrepostas piscam no jogo (z-fighting): empurra o cubo mais novo 0.05 para fora"""
    for _ in range(12):
        hit = False
        for j in range(len(cubes)):
            B = cubes[j]
            if B["rot"]: continue
            for i in range(j):
                A = cubes[i]
                if A["rot"] or A["bone"] != B["bone"] and not ({A["bone"], B["bone"]} <= {"body"}): continue
                for ax in range(3):
                    o1, o2 = [k for k in range(3) if k != ax]
                    ov = all(min(A["hi"][k], B["hi"][k]) - max(A["lo"][k], B["lo"][k]) > 0.01 for k in (o1, o2))
                    if not ov: continue
                    for side, key in ((0, "lo"), (1, "hi")):
                        for kA in ("lo", "hi"):
                            if abs(B[key][ax] - A[kA][ax]) < eps:
                                B[key][ax] += -0.05 if key == "lo" else 0.05; hit = True
        if not hit: return

# --------------------------------------------------------------------------------------------- UV + PINTURA
FACES = ("north", "south", "east", "west", "up", "down")
def face_dims(c):
    w, h, d = [c["hi"][k] - c["lo"][k] for k in range(3)]
    return {"north": (w, h), "south": (w, h), "east": (d, h), "west": (d, h), "up": (w, d), "down": (w, d)}

def pack(rects, width=512):
    """estante simples: rects = [(id, w, h)] em pixels -> {id: (x, y)}, altura usada"""
    pos = {}; x = y = rowh = 0
    for rid, w, h in sorted(rects, key=lambda r: (-r[2], -r[1])):
        if x + w > width: x = 0; y += rowh; rowh = 0
        pos[rid] = (x, y); x += w; rowh = max(rowh, h)
    return pos, y + rowh

def h32(*a): return zlib.crc32("|".join(map(str, a)).encode()) & 0xffffffff
def noise(W, H, seed, cell=3):
    r = np.random.default_rng(seed); gw, gh = W // cell + 2, H // cell + 2; g = r.random((gh, gw))
    ys, xs = np.mgrid[0:H, 0:W] / cell; x0, y0 = xs.astype(int), ys.astype(int); fx, fy = xs - x0, ys - y0
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
    a = g[y0, x0] * (1 - fx) + g[y0, x0 + 1] * fx; b = g[y0 + 1, x0] * (1 - fx) + g[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy
def C(c): return np.array(c[:3], float)
def mixc(a, b, t):
    t = np.asarray(t, float)[..., None] if np.ndim(t) else t
    return a * (1 - t) + b * t

def material_of(S, c):
    if c["mat"]: return c["mat"]
    fam, role = S["fam"], c["role"]
    if role in ("fur",): return "fur"
    if role in ("gem",): return "gem"
    if role in ("plume", "tabard"): return "cloth_acc"
    if fam == "plate":
        if role in ("crest", "trim", "band", "belt"): return "metal_trim"
        return "metal"
    if fam == "carapace":
        if role in ("strap", "belt"): return "leather"
        return "carapace"
    if fam == "chain":
        if role in ("scales", "crest", "plate"): return "scale"
        if role in ("fin",): return "fin"
        if role in ("belt", "strap"): return "leather"
        return "chain"
    if fam == "leather":
        if role in ("strap", "belt") and S["lv"] >= 2: return "leather_trim"
        if role == "breast" and S["lv"] >= 3: return "leather_plate"
        return "leather"
    if fam == "cloth":
        if role in ("strap", "belt", "cuff", "stripe"): return "cloth_trim"
        if role in ("boot", "toe", "cuff"): return "leather"
        return "cloth"
    return "metal"

def paint_face(S, c, face, W, H, seed):
    P = S["pal"]; base, dark, light, trim, acc = (C(P[k]) for k in ("base", "dark", "light", "trim", "acc"))
    mat = material_of(S, c); role = c["role"]; kind = S.get("kind", ""); fam = S["fam"]
    ys, xs = np.mgrid[0:H, 0:W].astype(float); fx = (xs + 0.5) / W; fy = (ys + 0.5) / H
    e = np.minimum(np.minimum(xs, ys), np.minimum(W - 1 - xs, H - 1 - ys))
    n1 = noise(W, H, seed, 2); n2 = noise(W, H, seed + 7, 5)
    A = np.full((H, W), 255.0)
    side = face in ("north", "south", "east", "west")
    if mat in ("metal", "metal_trim", "metal_dark", "wing"):
        b0 = trim if mat == "metal_trim" else (dark * 0.9 if mat == "metal_dark" else base)
        hi = light if mat != "metal_dark" else base * 1.2
        col = mixc(mixc(hi, b0, np.clip(fy * 1.6, 0, 1)), b0 * 0.62, np.clip((fy - 0.7) * 2.2, 0, 1)) if side else mixc(hi, b0, 0.35 + 0.0 * fx)
        band = np.exp(-((fx - fy * 0.55 - 0.22) / 0.09) ** 2) * 0.38 + np.exp(-((fx - fy * 0.55 - 0.62) / 0.05) ** 2) * 0.18   # reflexo
        col = mixc(col, np.array([255, 255, 255.]) * 0.5 + hi * 0.5, band * (0.6 if mat == "metal_dark" else 1.0))
        rowv = np.random.default_rng(seed + 3).random(H)[:, None] * 0.08 - 0.04                                           # escovado
        col = col * (1 + rowv + (n1 - 0.5) * 0.05)[..., None]
        if kind == "mithril": col = mixc(col, np.stack([fx * 0 + 255, 170 + 60 * fx, 255 - 40 * fx], -1), 0.12 * (0.5 + 0.5 * np.sin(fx * 6 + fy * 3)))
        if kind == "pure" and side and min(W, H) >= 12:                                                                 # trilhas de mana
            m = ((xs.astype(int) % 9 == 4) & (ys.astype(int) % 3 != 0) & (n2 > 0.55)) | ((ys.astype(int) % 9 == 4) & (n2 > 0.62))
            col = np.where(m[..., None], mixc(col, acc, 0.7), col)
        if kind == "adamantite": col = col * (0.95 + 0.1 * n2)[..., None]
    elif mat == "leather" or mat == "leather_trim" or mat == "leather_plate":
        b0 = trim * 1.05 if mat == "leather_trim" else base
        col = mixc(b0 * 1.08, b0 * 0.8, fy * 0.6) * (0.86 + 0.28 * n1 * n2)[..., None]
        if S.get("lv", 0) == 0: col = np.where(((n2 > 0.68) & (e > 2))[..., None], col * 1.18, col)                  # remendos gastos
        crease = np.abs(np.sin(xs * 0.9 + n2 * 6)) < 0.08
        col = np.where(crease[..., None], col * 0.82, col)
        if side and min(W, H) >= 8:                                                                                   # costura
            st = (e == 2) & (((xs + ys).astype(int) % 4) < 2)
            col = np.where(st[..., None], mixc(col, acc, 0.75), col)
        if mat == "leather_plate":
            st = (e >= 2) & (((xs.astype(int) % 6) == 3) & ((ys.astype(int) % 6) == 3))
            col = np.where(st[..., None], trim * 1.2, col)
        if S.get("lv", 0) >= 3 and side:                                                                                # tachas
            st = (e == 1) & ((xs + ys).astype(int) % 9 == 0)
            col = np.where(st[..., None], trim * 1.15, col)
    elif mat in ("carapace", "carapace_dark"):
        b0 = dark * 1.3 if mat == "carapace_dark" else base
        sh = H if (role == "segment" or not side) else max(8, min(H, 16))
        seg = (ys % sh) / sh
        col = mixc(light * 0.9 + b0 * 0.1, b0, np.clip(seg * 1.7, 0, 1)); col = mixc(col, dark, np.clip((seg - 0.65) * 2.6, 0, 1))
        gl = np.exp(-(((fx - 0.3) / 0.14) ** 2 + ((seg - 0.22) / 0.16) ** 2)) * 0.55                                 # brilho de quitina
        col = mixc(col, np.array([255, 245, 235.]), gl)
        col = col * (0.92 + 0.14 * n1)[..., None]
        col = np.where(((ys % sh) >= sh - 1)[..., None] & side, dark * 0.7, col)                                        # junta dos segmentos
        if kind == "spider" and side: col = np.where(((n2 > 0.74) & (n1 > 0.5) & (e > 1))[..., None], mixc(col, trim, 0.45), col)  # manchas claras
    elif mat == "chain":
        xi, yi = xs.astype(int), ys.astype(int); off = ((yi // 4) % 2) * 2
        ring = (((xi + off) % 4) == 0) | ((yi % 4) == 0)
        hl = (((xi + off) % 4) == 1) & ((yi % 4) == 1)
        col = np.where(ring[..., None], mixc(base, light, 0.35) * (0.9 + 0.2 * n1)[..., None], dark * 0.85)
        col = np.where(hl[..., None], light, col)
        col = mixc(col, dark, np.clip((fy - 0.75) * 1.5, 0, 0.4) if side else 0)
    elif mat == "scale":
        cw, ch = 6, 5; yi = ys.astype(int); row = yi // ch; xo = xs + (row % 2) * (cw / 2)
        cx = (xo % cw) - cw / 2 + 0.5; cy = (ys % ch)
        d = (cx / (cw / 2)) ** 2 + ((cy - 0.5) / ch) ** 2
        col = mixc(mixc(light, base, np.clip(cy / ch * 1.3, 0, 1)), dark, np.clip((d - 0.75) * 3, 0, 1))
        col = np.where((cy >= ch - 1)[..., None], dark * 0.8, col)
        col = col * (0.9 + 0.2 * n1)[..., None]
        if kind == "charybdis": col = mixc(col, acc, np.clip((n2 - 0.7) * 2, 0, 0.5))
    elif mat == "fin":
        col = mixc(acc * 0.7 + light * 0.3, base, fy) * (0.9 + 0.15 * n1)[..., None]
        col = np.where(((xs.astype(int) % 3) == 0)[..., None], col * 0.75, col)                                        # raios da barbatana
    elif mat == "fur":
        fc = np.array([132, 126, 120.]) if fam == "leather" else light
        col = fc * (0.65 + 0.5 * noise(W, H, seed + 11, 1) * (0.6 + 0.4 * np.sin(xs * 2.3))[...])[..., None]
    elif mat == "bone":
        bc = trim if (kind in ("saurus",) or fam != "leather") and not (fam == "leather") else acc
        bc = C((226, 214, 184)) if fam in ("leather", "carapace") or kind in ("saurus", "serpent") else bc
        col = mixc(bc * 1.05, bc * 0.62, fy) * (0.92 + 0.12 * n1)[..., None]
        col = np.where(((ys.astype(int) % 4) == 0)[..., None] & side, col * 0.85, col)
    elif mat == "gem":
        r = np.sqrt((fx - 0.5) ** 2 + (fy - 0.5) ** 2)
        col = mixc(np.array([255, 255, 255.]), acc, np.clip(r * 2.4, 0, 1)); col = mixc(col, acc * 0.45, np.clip((r - 0.42) * 6, 0, 1))
    elif mat in ("cloth", "cloth_acc", "cloth_trim"):
        b0 = acc if mat == "cloth_acc" and kind != "holy" else (trim if mat == "cloth_trim" else base)
        if mat == "cloth_acc" and kind == "holy": b0 = C((244, 242, 236))
        fold = 0.9 + 0.12 * np.sin(xs * 0.75 + n2 * 3)
        col = b0 * (fold * (0.94 + 0.1 * n1))[..., None]
        col = np.where((((xs + ys).astype(int) % 2) == 0)[..., None], col * 0.96, col)
        if mat == "cloth_acc" and kind == "holy" and side:
            cr = ((np.abs(fx - 0.5) < 0.09) & (fy > 0.12) & (fy < 0.8)) | ((np.abs(fy - 0.32) < 0.06) & (np.abs(fx - 0.5) < 0.3))
            col = np.where(cr[..., None], trim, col); col = np.where((e < 2)[..., None], trim * 0.95, col)
    else:
        col = np.broadcast_to(base, (H, W, 3)).copy()
    col = np.asarray(col, float)
    # -------- bisel nas bordas (leitura das placas) - menos em tecido/pelo
    if side and mat not in ("fur", "cloth", "cloth_acc") and min(W, H) >= 4:
        top = (ys == 0) | (xs == 0); bot = (ys == H - 1) | (xs == W - 1)
        col = np.where((top & ~bot)[..., None], mixc(col, light, 0.35), col)
        col = np.where(bot[..., None], col * 0.62, col)
        if mat in ("metal", "metal_trim", "metal_dark") and min(W, H) >= 8:
            in1 = (e == 1); col = np.where(in1[..., None] & ((ys < H / 2)[..., None]), mixc(col, light, 0.25), col)
    # -------- rebites nas placas grandes de metal
    if side and mat in ("metal", "metal_dark") and role in ("helm", "breast", "pauldron", "pauldron2", "vambrace", "tasset", "plate", "torso", "sleeve", "fauld", "boot", "cuff") and W >= 12 and H >= 10:
        for (rx, ry) in ((2, 2), (W - 4, 2), (2, H - 4), (W - 4, H - 4)):
            col[ry:ry + 2, rx:rx + 2] = trim * 0.8; col[ry, rx] = np.minimum(255, light * 1.1); col[ry + 1, rx + 1] = dark * 0.6
    # -------- motivos
    if face == "north":
        if role == "helm":
            if fam == "carapace" and kind == "ant":
                for cx in (0.24, 0.76):
                    r = np.sqrt(((fx - cx) / 0.16) ** 2 + ((fy - 0.52) / 0.2) ** 2)
                    eye = r < 1; col = np.where(eye[..., None], mixc(np.array([60, 40, 10.]), acc, np.clip(1 - r, 0, 1) * 0.9), col)
                    col = np.where(((r < 0.35) & ((fx - cx) < 0) & ((fy - 0.52) < 0))[..., None], np.array([255, 250, 220.]), col)
                    hexm = eye & (((xs.astype(int) + (ys.astype(int) // 2) % 2) % 2) == 0)
                    col = np.where(hexm[..., None], col * 0.85, col)
                col = np.where(((fy > 0.8) & (np.abs(fx - 0.5) < 0.12))[..., None], dark * 0.75, col)
            elif fam == "carapace":
                for (cx, cy, r0) in ((0.38, 0.42, 0.07), (0.62, 0.42, 0.07), (0.26, 0.36, 0.045), (0.74, 0.36, 0.045), (0.44, 0.27, 0.04), (0.56, 0.27, 0.04), (0.18, 0.47, 0.035), (0.82, 0.47, 0.035)):
                    r = np.sqrt((fx - cx) ** 2 + ((fy - cy) * H / W) ** 2) / r0
                    col = np.where((r < 1)[..., None], mixc(np.array([255, 220, 200.]), acc, np.clip(r * 1.4, 0, 1)), col)
                col = np.where(((fy > 0.74) & (np.abs(fx - 0.5) < 0.14))[..., None], dark * 0.6, col)
            else:   # elmo de placa: viseira com fendas
                vis = (fy > 0.4) & (fy < 0.5) & (fx > 0.1) & (fx < 0.9) & (np.abs(fx - 0.5) > 0.045)
                col = np.where(vis[..., None], np.array([14, 12, 18.]), col)
                br = (fy > 0.62) & (fy < 0.86) & (np.abs(fx - 0.5) < 0.3) & ((xs.astype(int) % 5) == 2)
                col = np.where(br[..., None], np.array([20, 18, 24.]), col)
                if kind == "hihi" or kind == "adamantite":
                    col = np.where(((fy > 0.405) & (fy < 0.47) & (np.abs(fx - 0.5) > 0.12) & (np.abs(fx - 0.5) < 0.3))[..., None], acc, col)
        if role == "hood":
            hole = (fx > 0.19) & (fx < 0.81) & (fy > 0.3) & (fy < 0.97)
            rim = (fx > 0.15) & (fx < 0.85) & (fy > 0.26) & ~hole
            col = np.where(rim[..., None], col * 0.7, col); A = np.where(hole, 0, A)
        if role in ("breast", "torso") and fam == "plate" and role == "breast":
            if kind == "holy":
                cr = ((np.abs(fx - 0.5) < 0.06) & (fy > 0.15) & (fy < 0.85)) | ((np.abs(fy - 0.38) < 0.06) & (np.abs(fx - 0.5) < 0.28))
                col = np.where(cr[..., None], trim, col)
            elif kind == "orichalcum":
                r = np.sqrt((fx - 0.5) ** 2 + ((fy - 0.55) * H / W) ** 2)
                col = np.where(((np.abs(r - 0.3) < 0.03) | (np.abs(r - 0.42) < 0.02))[..., None], dark * 1.1, col)
            elif kind == "saurus":
                for k in range(3):
                    m = (np.abs(fy - (0.25 + k * 0.25)) < 0.04); col = np.where(m[..., None], dark * 0.8, col)
            elif kind in ("low", "high", "silver", "mithril"):
                m = (np.abs(fx - 0.5) * 1.4 + np.abs(fy - 0.5) < 0.22) & (np.abs(fx - 0.5) * 1.4 + np.abs(fy - 0.5) > 0.17)
                col = np.where(m[..., None], trim if kind != "silver" else dark, col)
                col = np.where((np.abs(fx - 0.5) * 1.4 + np.abs(fy - 0.5) < 0.09)[..., None], acc, col)
        if role == "torso" and fam == "cloth":                                                                   # camisa por baixo + zíper
            sh = (np.abs(fx - 0.5) < 0.16 + 0.14 * (1 - fy)) & (fy < 0.7)
            col = np.where(sh[..., None], np.array([26, 26, 30.]) * (0.9 + 0.2 * n1)[..., None], col)
            col = np.where(((np.abs(fx - 0.5) < 0.025) & (fy >= 0.7))[..., None], trim, col)
        if role in ("strap", "belt") and W >= 8 and fam in ("leather", "cloth", "chain", "carapace"):                # fivela
            bx = (np.abs(fx - 0.5) < max(1.5 / W, 0.06)) | (np.abs(fx - 0.5) < 0.09) & ((ys == 0) | (ys == H - 1))
            col = np.where(((np.abs(fx - 0.5) < 0.1) & ((np.abs(fx - 0.5) > 0.05) | (ys == 0) | (ys == H - 1)))[..., None], C((214, 190, 120)), col)
    # runas brilhantes (Hihiirokane): faixa de glifos no meio das placas grandes, com halo
    if kind == "hihi" and side and mat in ("metal",) and W >= 12 and H >= 12:
        GL = ["111|010|010|111", "101|111|101|101", "110|101|110|101", "111|100|111|001", "010|111|010|010", "101|010|101|010", "111|101|101|111", "100|110|011|001"]
        rr = np.random.default_rng(seed + 99); glow = np.zeros((H, W)); gy = H // 2 - 2
        for gx in range(3, W - 4, 5):
            g = GL[rr.integers(0, len(GL))].split("|")
            for j, row in enumerate(g):
                for i, ch in enumerate(row):
                    if ch == "1": glow[gy + j, gx + i] = 1
        col = np.where(((ys == gy - 2) | (ys == gy + 5))[..., None] & (e > 1)[..., None], mixc(col, dark, 0.6), col)
        halo = (np.roll(glow, 1, 0) + np.roll(glow, -1, 0) + np.roll(glow, 1, 1) + np.roll(glow, -1, 1)) > 0
        col = np.where((halo & (glow == 0))[..., None], mixc(col, acc, 0.3), col)
        col = mixc(col, np.minimum(255, acc * 1.15), glow)
    # contorno de 1 px (o renderizador do jogo não faz contorno)
    if side and min(W, H) >= 6 and mat not in ("fur",):
        col = np.where((e == 0)[..., None], col * 0.78, col)
    if face == "down": col = col * 0.7
    out = np.dstack([np.clip(col, 0, 255), A]).astype(np.uint8)
    return out

def make_set(S):
    pieces = build(S)
    rects, meta = [], {}
    for part, P in pieces.items():
        for ci, c in enumerate(P.cubes):
            for f, (fw, fh) in face_dims(c).items():
                w, h = max(1, int(round(fw * K))), max(1, int(round(fh * K)))
                rects.append(((part, ci, f), w + 0, h + 0)); meta[(part, ci, f)] = (w, h)
    pos, used_h = pack(rects, 512)
    Hpx = 1 << max(6, math.ceil(math.log2(used_h)))
    img = np.zeros((Hpx, 512, 4), np.uint8)
    geos = {}
    for part, P in pieces.items():
        bones = {}
        for ci, c in enumerate(P.cubes):
            uv = {}
            for f in FACES:
                (x, y), (w, h) = pos[(part, ci, f)], meta[(part, ci, f)]
                img[y:y + h, x:x + w] = paint_face(S, c, f, w, h, h32(S["id"], part, ci, f))
                uv[f] = {"uv": [x / K, y / K], "uv_size": [w / K, h / K]}
            cube = {"origin": [round(v, 3) for v in c["lo"]], "size": [round(c["hi"][k] - c["lo"][k], 3) for k in range(3)], "uv": uv}
            if c["rot"] and any(c["rot"]): cube["rotation"] = [round(v, 2) for v in c["rot"]]; cube["pivot"] = [round(v, 3) for v in c["piv"]]
            bones.setdefault(c["bone"], []).append(cube)
        order = ["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"]
        B = [{"name": b, "pivot": PIV[b], "cubes": bones[b]} for b in order if b in bones]
        gid = f"geometry.etheria_ts_{S['id']}_{part}"
        geos[part] = {"format_version": "1.12.0", "minecraft:geometry": [{"description": {"identifier": gid, "texture_width": 512 // K, "texture_height": Hpx // K,
                      "visible_bounds_width": 3, "visible_bounds_height": 3.5, "visible_bounds_offset": [0, 1.25, 0]}, "bones": B}]}
    return geos, Image.fromarray(img, "RGBA")

# --------------------------------------------------------------------------------------------- ÍCONES 32x32
ICON_MASK = {
 "helmet": ["................", "................", "................", ".....######.....", "...##########...", "..############..", "..############..",
            "..####....####..", "..###......###..", "..###......###..", "..##........##..", "................", "................", "................", "................", "................"],
 "chest":  ["................", "..####....####..", ".######..######.", ".##############.", ".##############.", ".##############.", "..############..",
            "...##########...", "...##########...", "...##########...", "...##########...", "...##########...", "...##########...", "................", "................", "................"],
 "legs":   ["................", "...##########...", "...##########...", "...##########...", "...####..####...", "...###....###...", "...###....###...",
            "...###....###...", "...###....###...", "...###....###...", "...###....###...", "...###....###...", "...###....###...", "................", "................", "................"],
 "boots":  ["................", "................", "................", "................", "................", "................", "...###....###...",
            "...###....###...", "...###....###...", "...###....###...", "..####....####..", ".#####....#####.", ".#####....#####.", "................", "................", "................"],
}
def make_icon(S, part):
    m16 = np.array([[ch == "#" for ch in r] for r in ICON_MASK[part]])
    m = np.kron(m16, np.ones((2, 2), bool))
    H = W = 32
    # superfície com o material principal do conjunto (pintada como uma face grande)
    role = {"helmet": "helm" if S["fam"] in ("plate", "carapace") else "hood", "chest": "breast" if S["fam"] == "plate" else "torso", "legs": "shell", "boots": "boot"}[part]
    fake = dict(bone="body", lo=[0, 0, 0], hi=[8, 8, 1], role=role, rot=None, piv=None, mat=None)
    if S["fam"] == "chain" and part == "chest": fake["mat"] = "scale"
    tex = paint_face(S, fake, "south", W, H, h32(S["id"], "icon", part)).astype(float)
    col = tex[..., :3]
    P = S["pal"]; dark, light, trim, acc = C(P["dark"]), C(P["light"]), C(P["trim"]), C(P["acc"])
    # sombreado de volume: claro em cima/esquerda, escuro embaixo/direita (bisel de 1 px dentro da silhueta)
    up = np.roll(m, 1, 0); up[0] = False; lf = np.roll(m, 1, 1); lf[:, 0] = False
    dn = np.roll(m, -1, 0); dn[-1] = False; rt = np.roll(m, -1, 1); rt[:, -1] = False
    col = np.where((m & (~up | ~lf))[..., None], mixc(col, light, 0.55), col)
    col = np.where((m & (~dn | ~rt))[..., None], col * 0.6, col)
    ys, xs = np.mgrid[0:H, 0:W]
    # frisos por peça
    if part == "helmet": col = np.where((m & (ys == 13))[..., None], C(P["trim"]) * 0.9 + 20, col)
    if part == "chest":
        col = np.where((m & (ys == 21))[..., None], trim, col)
        col = np.where((m & (np.abs(xs - 15.5) < 1) & (ys > 5) & (ys < 21))[..., None], mixc(col, light, 0.4), col)
    if part == "legs": col = np.where((m & (ys >= 2) & (ys <= 4))[..., None], trim * 0.95, col)
    if part == "boots": col = np.where((m & (ys == 13))[..., None], trim, col); col = np.where((m & (ys >= 24))[..., None], col * 0.75, col)
    img = np.dstack([np.clip(col, 0, 255), np.where(m, 255, 0)]).astype(np.uint8)
    im = Image.fromarray(img, "RGBA"); d = ImageDraw.Draw(im)
    a = tuple(int(v) for v in acc) + (255,); t = tuple(int(v) for v in trim) + (255,); bone = (226, 214, 184, 255)
    kind, fam = S.get("kind", ""), S["fam"]
    # detalhes do conjunto
    if part == "helmet":
        if fam == "plate" and kind != "holy":
            d.rectangle([7, 9, 24, 10], fill=(18, 16, 22, 255)); d.line([(15, 4), (16, 4)], fill=t)
            if kind == "orichalcum":
                for x in (8, 12, 16, 20, 24): d.line([(x, 6), (x, 3)], fill=t)
            if kind in ("adamantite", "saurus"):
                for x0, s in ((5, -1), (26, 1)): d.line([(x0, 9), (x0 + 2 * s, 5), (x0 + 3 * s, 2)], fill=bone if kind == "saurus" else (60, 62, 72, 255), width=2)
            if kind == "hihi": d.line([(10, 3), (12, 7)], fill=a); d.line([(21, 3), (19, 7)], fill=a); d.point([(15, 12), (16, 12)], fill=a)
            if kind in ("high", "pure"): d.line([(15, 2), (16, 6)], fill=a, width=2)
            if kind == "mithril": d.polygon([(3, 11), (5, 4), (7, 11)], fill=t); d.polygon([(28, 11), (26, 4), (24, 11)], fill=t)
        if fam == "carapace":
            if kind == "ant":
                d.ellipse([7, 12, 12, 17], fill=a); d.ellipse([19, 12, 24, 17], fill=a)
                d.line([(12, 5), (9, 1)], fill=tuple(int(v) for v in dark) + (255,), width=1); d.line([(19, 5), (22, 1)], fill=tuple(int(v) for v in dark) + (255,))
            else:
                for (x, y) in ((11, 14), (20, 14), (13, 12), (18, 12), (15, 11), (16, 11)): d.point([(x, y)], fill=a)
                for x in (12, 16, 20): d.line([(x, 6), (x + 1, 3)], fill=bone)
        if fam == "leather" and S.get("horns"):
            d.line([(6, 9), (4, 5), (5, 1)], fill=bone, width=2); d.line([(25, 9), (27, 5), (26, 1)], fill=bone, width=2)
        if fam == "chain" and kind == "charybdis": d.polygon([(14, 6), (18, 6), (16, 0)], fill=a)
        if fam == "chain" and kind == "serpent": d.point([(13, 14), (18, 14)], fill=a)
    if part == "chest":
        if fam == "plate":
            if kind == "holy": d.line([(15, 8), (15, 18)], fill=t, width=2); d.line([(11, 11), (20, 11)], fill=t, width=2)
            elif kind in ("orichalcum", "hihi", "pure", "high", "mithril", "low"): d.rectangle([14, 11, 17, 14], fill=a)
            if kind == "hihi":
                for (x, y) in ((8, 16), (22, 9), (10, 8), (21, 17)): d.line([(x, y), (x + 2, y)], fill=a)
            if kind in ("saurus", "adamantite"):
                for x in (3, 6, 25, 28): d.line([(x, 3), (x + (1 if x > 16 else -1), 0)], fill=bone if kind == "saurus" else (80, 84, 96, 255))
        if fam == "leather" and S.get("fur"): d.rectangle([7, 4, 24, 6], fill=(132, 126, 120, 255))
        if fam == "carapace":
            for y in (10, 15, 20): d.line([(7, y), (24, y)], fill=tuple(int(v * 0.6) for v in dark) + (255,))
        if fam == "cloth": d.polygon([(13, 5), (18, 5), (16, 16)], fill=(22, 22, 26, 255)); d.line([(15, 16), (15, 25)], fill=t)
    if part == "legs" and fam == "plate": d.rectangle([7, 15, 10, 17], fill=t); d.rectangle([21, 15, 24, 17], fill=t)
    if part == "boots" and fam == "carapace": d.point([(2, 25), (29, 25)], fill=bone)
    # contorno escuro de 1 px por fora
    arr = np.array(im); al = arr[..., 3] > 0
    grow = al.copy()
    grow[1:] |= al[:-1]; grow[:-1] |= al[1:]; grow[:, 1:] |= al[:, :-1]; grow[:, :-1] |= al[:, 1:]
    ol = grow & ~al; arr[ol] = (20, 16, 22, 255)
    return Image.fromarray(arr, "RGBA")

# --------------------------------------------------------------------------------------------- ESCRITA
def W(path, obj):
    txt = json.dumps(obj, indent=1, ensure_ascii=False) + "\n" if not isinstance(obj, str) else obj
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path) and open(path, encoding="utf-8").read() == txt: return 0
    open(path, "w", encoding="utf-8").write(txt); return 1
def save_png(path, im):
    import io
    b = io.BytesIO(); im.save(b, "PNG", optimize=True); data = b.getvalue()
    if os.path.exists(path) and open(path, "rb").read() == data: return 0
    open(path, "wb").write(data); return 1

def lang_set(path, pairs):
    lines = open(path, encoding="utf-8").read().split("\n") if os.path.exists(path) else []
    keys = {k for k, _ in pairs}; out = [l for l in lines if l.split("=", 1)[0] not in keys]
    while out and out[-1] == "": out.pop()
    out += [f"{k}={v}" for k, v in pairs]; txt = "\n".join(out) + "\n"
    if txt != "\n".join(lines): open(path, "w", encoding="utf-8").write(txt)

RECIPE = {"helmet": ["MXM", "M M"], "chest": ["M M", "MXM", "MMM"], "legs": ["MXM", "M M", "M M"], "boots": ["X X", "M M"]}
def pieces_of(S): return [(p, n) for p, n in zip(PARTS, S["names"]) if n]

def main():
    changed = 0; itx_p = os.path.join(RP, "textures/item_texture.json"); itx = json.load(open(itx_p, encoding="utf-8")); lang = []
    for si, S in enumerate(SETS):
        geos, tex = make_set(S)
        changed += save_png(os.path.join(RP, f"textures/models/armor/etheria_ts_{S['id']}.png"), tex)
        for k, (part, name) in enumerate(pieces_of(S)):
            pid = f"{S['id']}_{part}"; iid = "etheria:" + pid; pi = PARTS.index(part)
            changed += W(os.path.join(RP, f"models/entity/etheria_ts_{pid}.geo.json"), geos[part])
            changed += W(os.path.join(RP, f"attachables/{pid}.attachable.json"), {"format_version": "1.10.0", "minecraft:attachable": {"description": {
                "identifier": iid, "materials": {"default": "armor", "enchanted": "armor_enchanted"},
                "textures": {"default": f"textures/models/armor/etheria_ts_{S['id']}", "enchanted": "textures/misc/enchanted_item_glint"},
                "geometry": {"default": f"geometry.etheria_ts_{pid}"}, "scripts": {"parent_setup": f"variable.{VIS[part]} = 0.0;"},
                "render_controllers": [{"controller.render.armor": HIDE}]}}})
            changed += save_png(os.path.join(RP, f"textures/items/etheria_{pid}.png"), make_icon(S, part))
            itx["texture_data"][f"etheria_{pid}"] = {"textures": f"textures/items/etheria_{pid}"}
            dur = max(40, int(round(S["dur"] * DURF[part])))
            changed += W(os.path.join(BP, f"items/035{si:02d}_{pid}.json"), {"format_version": "1.21.60", "minecraft:item": {
                "description": {"identifier": iid, "menu_category": {"category": "equipment"}},
                "components": {"minecraft:icon": {"textures": {"default": f"etheria_{pid}"}}, "minecraft:display_name": {"value": S["cor"] + name},
                               "minecraft:max_stack_size": 1, "minecraft:wearable": {"slot": SLOT[part], "protection": S["prot"][pi]},
                               "minecraft:durability": {"max_durability": dur}, "minecraft:enchantable": {"slot": ENCH[part], "value": 10 + 2 * min(5, si // 4)}}}})
            M, X = S["rec"]
            changed += W(os.path.join(BP, f"recipes/ts_{pid}.json"), {"format_version": "1.20.10", "minecraft:recipe_shaped": {
                "description": {"identifier": f"etheria:ts_{pid}_recipe"}, "tags": ["crafting_table"], "pattern": RECIPE[part],
                "key": {"M": {"item": M}, "X": {"item": X}}, "unlock": [{"item": X}], "result": {"item": iid, "count": 1}}})
            lang.append((f"item.{iid}", name))
    W(itx_p, itx)
    lang_set(os.path.join(RP, "texts/pt_BR.lang"), lang); lang_set(os.path.join(RP, "texts/en_US.lang"), lang)
    print(f"tensura_armor_sets: {len(SETS)} conjuntos, {len(lang)} peças, {changed} arquivos atualizados")

# --------------------------------------------------------------------------------------------- PRÉVIAS
def preview(outdir, only=None):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from swords import Model, render_icon
    os.makedirs(outdir, exist_ok=True)
    def skin():
        im = Image.new("RGBA", (64, 64), (196, 170, 132, 255)); d = ImageDraw.Draw(im)
        for y in range(0, 64, 3): d.line([(0, y), (63, y)], fill=(184, 156, 118, 255))
        return im
    HUM = [("head", [-4, 24, -4], [8, 8, 8], [0, 0]), ("body", [-4, 12, -2], [8, 12, 4], [16, 16]), ("rightArm", [-8, 12, -2], [4, 12, 4], [40, 16]),
           ("leftArm", [4, 12, -2], [4, 12, 4], [32, 48]), ("rightLeg", [-3.9, 0, -2], [4, 12, 4], [0, 16]), ("leftLeg", [-0.1, 0, -2], [4, 12, 4], [16, 48])]
    from tensura_armor import box_faces
    def dressed(S, view, size=230):
        sk = skin(); tex = Image.open(os.path.join(RP, f"textures/models/armor/etheria_ts_{S['id']}.png")).convert("RGBA")
        Wd = 64 + tex.width; Hd = max(64, tex.height); atlas = Image.new("RGBA", (Wd, Hd)); atlas.alpha_composite(sk, (0, 0)); atlas.alpha_composite(tex, (64, 0))
        M = Model(Wd, Hd)   # 1 unidade de UV = 1 px do atlas
        for _, o, s, uv in HUM: M.box(o, s, box_faces({"uv": uv, "size": s}))
        for part, _ in pieces_of(S):
            g = json.load(open(os.path.join(RP, f"models/entity/etheria_ts_{S['id']}_{part}.geo.json")))["minecraft:geometry"][0]
            k = tex.width / g["description"]["texture_width"]
            for b in g["bones"]:
                for c in b["cubes"]:
                    uv = {f: {"uv": [64 + v["uv"][0] * k, v["uv"][1] * k], "uv_size": [v["uv_size"][0] * k, v["uv_size"][1] * k]} for f, v in c["uv"].items()}
                    M.box(c["origin"], c["size"], uv, c.get("rotation"), c.get("pivot"))
        M.opaque = False
        return render_icon(M, atlas, size=size, view=view, fill=0.8, outline=3)
    if only:
        sh = Image.new("RGBA", (len(only) * 470, 470), (62, 66, 76, 255))
        for i, sid in enumerate(only):
            S = BYID[sid]; sh.alpha_composite(dressed(S, (150, 12, 0), 460), (i * 470, 5))
        sh.save(os.path.join(outdir, "zoom.png")); return
    cols = 7; rows = math.ceil(len(SETS) / cols); cw, ch = 250, 500
    sh = Image.new("RGBA", (cols * cw, rows * ch), (62, 66, 76, 255)); dr = ImageDraw.Draw(sh)
    for i, S in enumerate(SETS):
        x, y = (i % cols) * cw, (i // cols) * ch
        sh.alpha_composite(dressed(S, (155, 10, 0)), (x + 10, y + 4)); sh.alpha_composite(dressed(S, (-20, 10, 0)), (x + 10, y + 240))
        dr.text((x + 8, y + ch - 20), S["id"], fill=(255, 255, 255))
    sh.save(os.path.join(outdir, "conjuntos_vestidos.png"))
    # ícones
    cw2 = 4 * 68 + 20; sh2 = Image.new("RGBA", (3 * cw2, math.ceil(len(SETS) / 3) * 92), (139, 139, 139, 255)); d2 = ImageDraw.Draw(sh2)
    for i, S in enumerate(SETS):
        x, y = (i % 3) * cw2, (i // 3) * 92
        for k, part in enumerate(PARTS):
            p = os.path.join(RP, f"textures/items/etheria_{S['id']}_{part}.png")
            if os.path.exists(p): sh2.alpha_composite(Image.open(p).convert("RGBA").resize((64, 64), Image.NEAREST), (x + 8 + k * 68, y + 4))
        d2.text((x + 8, y + 72), S["id"], fill=(0, 0, 0))
    sh2.save(os.path.join(outdir, "icones.png"))
    # texturas (atlas) lado a lado, reduzidas
    print("prévias em", outdir)

def check():
    bad = 0
    for S in SETS:
        for part, _ in pieces_of(S):
            pid = f"{S['id']}_{part}"
            for p in (f"models/entity/etheria_ts_{pid}.geo.json", f"attachables/{pid}.attachable.json"):
                try: json.load(open(os.path.join(RP, p)))
                except Exception as e: print("JSON inválido", p, e); bad += 1
            for p in (f"textures/models/armor/etheria_ts_{S['id']}.png", f"textures/items/etheria_{pid}.png"):
                if not os.path.exists(os.path.join(RP, p)): print("ausente", p); bad += 1
    print("check:", "ok" if not bad else f"{bad} problemas"); return bad

if __name__ == "__main__":
    a = sys.argv[1:]
    if "--check" in a: sys.exit(1 if check() else 0)
    elif "--preview" in a: preview(a[a.index("--preview") + 1], a[a.index("--preview") + 2:])
    else: main()
