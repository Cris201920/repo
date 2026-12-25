"""python3 states.py <dragão> [variante] : folha com TODOS os estados animados, lendo os arquivos FINAIS do RP (malha + PNG + animações do jogo)"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from PIL import Image, ImageDraw
from render import Rig, load_anims, pose_of
RP = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "LegacyOfEtheria_RP")
OUT = os.environ.get("DR_OUT", "/tmp/claude-0/s/959584226195/scratchpad/dr9")
CTX = {"property": {"etheria:fly": 0, "etheria:bank": 0, "etheria:dact": 0, "etheria:dpose": 0}, "modified_move_speed": 0.0, "is_on_ground": 1, "is_sneaking": 0, "is_alive": 1}
SHOW = [("idle", 1.0), ("walk", 0.35), ("run", 0.3), ("rest", 2.0), ("defend", 1.5), ("lift", 0.45), ("fly_hover", 0.25), ("fly_rise", 0.2), ("fly_glide", 1.0), ("fly_dive", 0.6), ("fly_fast", 0.4), ("land", 0.35),
        ("bite", 0.25), ("claw", 0.35), ("tail", 0.45), ("roar", 0.8), ("breath", 1.0), ("hurt", 0.15), ("lunge", 0.65), ("intimidate", 1.0), ("aircharge", 0.7), ("wings", 0.6), ("aura", 0.9), ("power", 1.2), ("stomp", 0.6), ("death", 1.8)]
def game(n, tex=None, kind="mesh"):
    G = json.load(open(os.path.join(RP, "models", "entity", f"etheria_{kind}_{n}.geo.json"))); A = {}
    for x in ("", "_st"): A.update({k.split(".")[-1]: v for k, v in load_anims(os.path.join(RP, "animations", f"etheria_ref_{n}{x}.animation.json")).items()})
    return Rig(G, Image.open(os.path.join(RP, "textures", "entity", f"etheria_{kind}_{tex or n}.png"))), A
def ctx_of(k): return dict(CTX, is_on_ground=0 if k.startswith("fly") or k in ("lift", "aircharge") else 1, modified_move_speed={"walk": 0.15, "run": 0.5, "fly_fast": 0.8, "fly_glide": 0.6}.get(k, 0.0))
LOCO = ("idle", "run", "rest", "defend", "fly_hover", "fly_rise", "fly_glide", "fly_dive", "fly_fast", "death")
def combo(n, A, k, t):
    """as MESMAS somas do jogo (controladores loco/lift/act): locomoção + ação"""
    base = {"lift": "fly_rise", "aircharge": "fly_fast"}.get(k, "idle"); west = n in ("veldora", "veldanava")
    return [(A[k], t, 1)] + ([] if k in LOCO or (k == "walk" and not west) else [(A[base], t + 1, 1)])
if __name__ == "__main__":
    n = sys.argv[1]; rig, A = game(n, sys.argv[2] if len(sys.argv) > 2 else None); c = 370; S = Image.new("RGB", (c * 6, c * 5)); d = ImageDraw.Draw(S)
    miss = [k for k in A if k not in dict(SHOW)]
    for i, (k, t) in enumerate(SHOW):
        an = combo(n, A, k, t)
        S.paste(rig.render(pose_of(an, ctx_of(k)), 42, 12, c), ((i % 6) * c, (i // 6) * c)); d.text(((i % 6) * c + 8, (i // 6) * c + 6), k, fill=(255, 255, 255))
    S.save(f"{OUT}/{n}_states.png"); print(n, "estados", len(SHOW), "fora da folha:", miss)
