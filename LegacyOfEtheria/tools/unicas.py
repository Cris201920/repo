#!/usr/bin/env python3
"""8.31 - Amplificador (uq_engorger): o corpo do jogador cresce de verdade.
Propriedade etheria:grow (bool, client_sync) em BP/entities/player.json e escala x1,35 em RP/entity/player.entity.json, só no corpo normal
(formas de fera e de dragão têm tamanho próprio e não mudam). Idempotente; roda no build.sh depois de dragons_ref.py. Uso: unicas.py [--check]"""
import json, os, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); BP = os.path.join(R, "LegacyOfEtheria_BP/entities/player.json"); RP = os.path.join(R, "LegacyOfEtheria_RP/entity/player.entity.json")
NEW = "(query.property('etheria:grow') ? 1.2656 : 0.9375)"
def main(check=False):
    b = json.load(open(BP, encoding="utf8")); pr = b["minecraft:entity"]["description"]["properties"]; bad = []
    r = json.load(open(RP, encoding="utf8")); sc = r["minecraft:client_entity"]["description"]["scripts"]; e = sc["scale"]
    if "etheria:grow" not in pr:
        if check: bad.append("player.json sem etheria:grow")
        else: pr["etheria:grow"] = {"type": "bool", "default": False, "client_sync": True}; json.dump(b, open(BP, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    if "etheria:grow" not in e:
        if check: bad.append("escala sem etheria:grow")
        else:
            i = e.rfind("0.9375"); assert i > 0 and e[i + 6:].strip(") ") == "", "escala do jogador mudou de formato"
            sc["scale"] = e[:i] + NEW + e[i + 6:]; json.dump(r, open(RP, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    if len(pr) > 32: bad.append(f"{len(pr)} propriedades (limite do Bedrock: 32)")
    e = json.load(open(RP, encoding="utf8"))["minecraft:client_entity"]["description"]["scripts"]["scale"]
    if e.count("(") != e.count(")"): bad.append("parênteses da escala não fecham")
    print("unicas.py:", "ERRO " + "; ".join(bad) if bad else f"ok ({len(pr)} propriedades)"); return 1 if bad else 0
if __name__ == "__main__": sys.exit(main("--check" in sys.argv))
