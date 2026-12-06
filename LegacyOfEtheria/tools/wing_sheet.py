"""Folha de prévia das asas articuladas (renderizador simples tools/wing_preview.py): previews/asas_articuladas_101.png e .gif"""
import json, math, os, sys
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wing_preview import render_scene, load_geo, RP, ROOT
import wing_rig

OUT = os.path.join(os.path.dirname(ROOT), "previews")
RACES = [("Demônio", "demon", "demon"), ("Lord Demônio", "demon_lord", "demon"), ("Anjo", "angel", "angel"), ("Serafim", "angel_seraph", "angel_seraph"),
         ("Anjo Caído", "fallen", "fallen"), ("Dragonoide", "dragonoid", "dragonoid"), ("Vampiro", "vampire", "vampire"), ("Elfo Lord", "elf_lord", "elf"),
         ("Mob anjo", "MOB", "mob")]
STATES = [("repouso", 0, None), ("descida", 1, 45), ("subida", 1, 225), ("planeio", 3, 30), ("mergulho", 4, 30)]
MOBST = {0: "ground", 1: "hover", 3: "glide", 4: "dive"}

def phase_time(K, phi):
    """tempo em que a fase assimétrica vale phi (graus)"""
    best = 0
    for i in range(3600):
        th = i / 10; p = th + 28.6 * (1 - math.cos(math.radians(th)))
        if abs(p - phi) < abs(best_p(best) - phi): best = th
    return 360 * 4 / K + best / K
def best_p(th): return th + 28.6 * (1 - math.cos(math.radians(th)))

SRC = None
def scene(key, race, fly, phi, sneak=0):
    global SRC
    if SRC is None: SRC = json.load(open(wing_rig.SRC_ANIM))["animations"]
    K = wing_rig.FREQ.get(race, 432); t = phase_time(K, phi) if phi is not None else 7.3
    ctx = {"anim_time": t, "is_on_ground": 1.0 if fly == 0 else 0.0, "is_sneaking": float(sneak), "modified_move_speed": 0.0,
           "property": {"etheria:fly": fly, "etheria:sfly": 0, "etheria:tier": 3, "etheria:lin": "none"}}
    if key == "MOB":
        g = load_geo("geometry.etheria_mobwing_angel"); tex = Image.open(f"{RP}/textures/entity/etheria_race_angel.png").convert("RGBA")
        A = json.load(open(f"{RP}/animations/etheria_mob_flight.animation.json"))["animations"]
        anims = [A[f"animation.etheria.mobwing.{MOBST.get(fly, 'hover')}"], A["animation.etheria.mobwing.hide_feldway_angel"]]
        anims = [{"bones": {k: v for k, v in a["bones"].items() if k.startswith("mw_")}} for a in anims]
    else:
        g = load_geo(f"geometry.etheria_race_{key}"); tex = Image.open(f"{RP}/textures/entity/etheria_race_{key}.png").convert("RGBA")
        anims = [SRC[f"animation.etheria.race_{key}"]]
    return [(g, tex, anims, ctx)]

def main():
    os.makedirs(OUT, exist_ok=True)
    tw, th = 170, 170; cols = len(STATES) * 2
    sheet = Image.new("RGBA", (130 + cols * tw, 22 + len(RACES) * th), (22, 24, 30, 255)); dr = ImageDraw.Draw(sheet)
    for j, (sn, fly, phi) in enumerate(STATES):
        for v, vn in enumerate(("costas", "lado")):
            dr.text((130 + (j * 2 + v) * tw + 6, 5), f"{sn} ({vn})", fill=(230, 230, 230))
    for i, (label, key, race) in enumerate(RACES):
        dr.text((6, 22 + i * th + th // 2), label, fill=(255, 220, 120))
        for j, (sn, fly, phi) in enumerate(STATES):
            for v, yaw in enumerate((0, 90)):
                img = render_scene(scene(key, race, fly, phi), yaw=yaw, pitch=10, size=(tw, th), scale=2.3, center=(0, 14), ss=2)
                sheet.paste(img, (130 + (j * 2 + v) * tw, 22 + i * th))
    sheet.convert("RGB").save(os.path.join(OUT, "asas_articuladas_101.png"))
    # GIF: ciclo de batida (pairando) de 3 raças, costas + lado
    frames = []
    trio = [("Demônio", "demon", "demon"), ("Anjo", "angel", "angel"), ("Dragonoide", "dragonoid", "dragonoid")]
    N = 16
    for fi in range(N):
        fr = Image.new("RGB", (3 * 2 * 150, 170), (22, 24, 30)); d2 = ImageDraw.Draw(fr)
        for i, (label, key, race) in enumerate(trio):
            K = wing_rig.FREQ[race]; t = 360 * 4 / K + fi / N * 360 / K
            sc = scene(key, race, 1, None); sc[0][3]["anim_time"] = t
            for v, yaw in enumerate((0, 90)):
                fr.paste(render_scene(sc, yaw=yaw, pitch=10, size=(150, 150), scale=2.0, center=(0, 14), ss=1).convert("RGB"), ((i * 2 + v) * 150, 20))
            d2.text((i * 300 + 6, 4), label + " - pairando", fill=(255, 220, 120))
        frames.append(fr.quantize(64))
    frames[0].save(os.path.join(OUT, "asas_articuladas_101.gif"), save_all=True, append_images=frames[1:], duration=60, loop=0, optimize=True)
    print("ok", os.path.getsize(os.path.join(OUT, "asas_articuladas_101.gif")))

if __name__ == "__main__": main()
