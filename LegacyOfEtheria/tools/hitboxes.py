"""Caixas de acerto dos mobs do addon -> LegacyOfEtheria_BP/scripts/data/hitboxes.gen.js
Lê minecraft:collision_box de cada entidade do BP, nos componentes e nos component_groups (fica o MAIOR,
para não errar dragões que crescem; a escala é lida em jogo). O script (systems/combat.js: hitBox/hitCenter/targetsNear) usa isso para medir a distância
até o CORPO do mob, não até os pés: magias de área, feixes, cones e mira acertam dragões e chefes grandes.
Uso: python3 tools/hitboxes.py   (idempotente)"""
import glob, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
BP = os.path.join(ROOT, "LegacyOfEtheria_BP"); OUT = os.path.join(BP, "scripts", "data", "hitboxes.gen.js")


def load(path):
    s = open(path, encoding="utf8").read()
    try:
        return json.loads(s)
    except ValueError:
        return json.loads(re.sub(r"^\s*//.*$", "", s, flags=re.M))


def box(comps):
    cb = comps.get("minecraft:collision_box") or {}
    w, h = float(cb.get("width", 0) or 0), float(cb.get("height", 0) or 0)
    return (w, h) if (w > 0 or h > 0) else None


def main():
    res = {}
    for f in sorted(glob.glob(os.path.join(BP, "entities", "**", "*.json"), recursive=True)):
        try:
            ent = load(f).get("minecraft:entity", {})
        except Exception:
            continue
        eid = ent.get("description", {}).get("identifier")
        if not eid or eid.startswith("etheria:vfx") or eid.startswith("minecraft:"):
            continue
        cands = [box(ent.get("components", {}))] + [box(g) for g in (ent.get("component_groups") or {}).values()]
        cands = [c for c in cands if c]
        if not cands:
            continue
        w, h = max(c[0] for c in cands), max(c[1] for c in cands)
        res[eid] = [round(w, 2), round(h, 2)]
    body = ",\n".join(f'  "{k}": [{v[0]}, {v[1]}]' for k, v in sorted(res.items()))
    txt = ("// GERADO por tools/hitboxes.py - não editar à mão. Caixa de acerto [largura, altura] (blocos, SEM minecraft:scale: o script multiplica pela escala ativa do mob).\n"
           "export const HITBOX = {\n" + body + "\n};\n")
    old = open(OUT, encoding="utf8").read() if os.path.exists(OUT) else ""
    if old != txt:
        open(OUT, "w", encoding="utf8").write(txt)
    print(f"hitboxes: {len(res)} entidades -> {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
