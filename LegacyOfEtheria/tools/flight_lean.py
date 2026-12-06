"""10.x - INCLINAÇÃO DO CORPO NO VOO (idempotente): python3 tools/flight_lean.py
- BP player.json: propriedade int etheria:flean (0..230, padrão 27 = neutro, client_sync). código = arfagem(0..20)*11 + rolagem(0..10):
  arfagem = (i-2)*4 graus (-8..72, para frente ao planar/acelerar), rolagem = (i-5)*2 graus (-10..10, nas curvas). Escrita por systems/flight.js.
- RP animations/etheria_flight_lean.animation.json: só o osso root (gira em torno do meio do corpo, ~10 px, com compensação de posição
  como animation.tensura.race.superfly); só query.property + query.anim_time + math.*; loop com animation_length 3600.
- RP player.entity.json: 1 animação + 1 entrada em animate (fora da 1ª pessoa; neutro = não roda)."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "LegacyOfEtheria_RP"); BP = os.path.join(ROOT, "LegacyOfEtheria_BP")
P = "query.property('etheria:flean')"
PITCH = f"((math.floor({P} / 11) - 2) * 4)"
ROLL = f"((math.mod({P}, 11) - 5) * 2)"
C = 10
def anim():
    return {"format_version": "1.10.0", "animations": {"animation.etheria.flight_lean": {"loop": True, "animation_length": 3600, "bones": {
        "root": {"rotation": [PITCH, 0, ROLL],
                 "position": [f"-{C} * math.sin({ROLL})", f"{C} - {C} * math.cos({PITCH}) * math.cos({ROLL})", f"-{C} * math.sin({PITCH})"]}}}}}
def main():
    json.dump(anim(), open(os.path.join(RP, "animations/etheria_flight_lean.animation.json"), "w"), indent=1)
    pp = os.path.join(BP, "entities/player.json"); D = json.load(open(pp)); pr = D["minecraft:entity"]["description"].setdefault("properties", {})
    if "etheria:flean" not in pr:
        assert len(pr) < 32, "limite de 32 propriedades"
        pr["etheria:flean"] = {"type": "int", "range": [0, 230], "default": 27, "client_sync": True}
        json.dump(D, open(pp, "w"), indent=1)
    ep = os.path.join(RP, "entity/player.entity.json"); E = json.load(open(ep)); de = E["minecraft:client_entity"]["description"]; ch = False
    if de["animations"].get("eth_flean") != "animation.etheria.flight_lean": de["animations"]["eth_flean"] = "animation.etheria.flight_lean"; ch = True
    if not any(isinstance(x, dict) and "eth_flean" in x for x in de["scripts"]["animate"]):
        de["scripts"]["animate"].append({"eth_flean": f"{P} != 27 && !variable.is_first_person"}); ch = True
    if ch: json.dump(E, open(ep, "w"), indent=1, ensure_ascii=False)
    print("propriedades do jogador:", len(pr), "| entity alterado:", ch)
if __name__ == "__main__": main()
