"""Liga as feras em malha no jogador: geometrias, texturas, render controller, animações (com pesos suaves) e a troca malha <-> cubos
(propriedade etheria:dcube, a mesma dos dragões). Também: a animação que esconde o corpo humano não pode valer para feras/imitações
(elas usam os mesmos nomes de osso) e a armadura humana some na forma de fera.   python3 tools/dmesh/beast_wire.py"""
import glob, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import beast_anim as BA
RP = BA.RP; BF, BS, BT, DC = (f"query.property('etheria:{k}')" for k in ("bform", "bsp", "btr", "dcube")); VM = "variable.etheria_bm"; RCN = "controller.render.etheria_player_beastform"
KEYS = [(sp, f) for sp in BA.SP for f in BA.FM]; NUM = {k: i + 1 for i, k in enumerate(KEYS)}

def conds(reg):
    """peso de cada animação: malha n = etheria_bm (1..9)"""
    out = []; W = "variable.etheria_airw"; SN = "variable.etheria_snk"; g = "math.clamp((query.modified_move_speed - 0.9) * 12, 0, 1)"
    for key, _id, typ, sp, f in reg:
        fs = f if isinstance(f, tuple) else (f,); on = " || ".join(f"{VM} == {NUM[(sp, x)]}" for x in fs) if typ != "tr" else ""; on = f"({on})" if len(fs) > 1 else on
        if typ == "life": c = on
        elif typ == "walk": c = f"{on} ? (1.0 - {W})" + (f" * (1.0 - {g})" if (sp, f) in BA.QUAD else "") + " : 0.0"
        elif typ == "gallop": c = f"{on} ? (1.0 - {W}) * {g} : 0.0"
        elif typ == "air": c = f"{on} ? {W} : 0.0"
        elif typ == "sneak": c = f"{on} ? {SN} * (1.0 - {W}) : 0.0"
        elif typ == "attack": c = f"{on} && variable.attack_time > 0"
        elif typ == "tr": c = f"{VM} > 0 && {BT} == {sp}"
        out.append({key: c})
    return out

def main():
    files, reg = BA.build(); dump = lambda p, j: open(p, "w").write(json.dumps(j, indent=1, ensure_ascii=False) + "\n")
    for fn, j in files.items(): open(os.path.join(RP, "animations", fn), "w").write(json.dumps(j, separators=(",", ":")).replace("},\"animation.", "},\n\"animation.") + "\n")
    idx = f"math.clamp({BS} * 3 + {BF} - 1, 0, 8)"; k_ = [f"bmesh_{sp}_{f}" for sp, f in KEYS]
    dump(os.path.join(RP, "render_controllers/etheria_player_beastform_mesh.render_controllers.json"), {"format_version": "1.8.0", "render_controllers": {RCN + "_mesh": {"arrays": {"geometries": {"Array.bg": [f"Geometry.{k}" for k in k_]}, "textures": {"Array.bt": [f"Texture.{k}" for k in k_]}}, "geometry": f"Array.bg[{idx}]", "materials": [{"*": "Material.tr_glow"}], "textures": [f"Array.bt[{idx}]"]}}})
    pe = os.path.join(RP, "entity/player.entity.json"); E = json.load(open(pe)); D = E["minecraft:client_entity"]["description"]
    for (sp, f), k in zip(KEYS, k_): D["geometry"][k] = f"geometry.etheria_mesh_beast_{sp}_{f}"; D["textures"][k] = f"textures/entity/etheria_mesh_beast_{sp}_{f}"
    A = D["animations"]; [A.pop(k) for k in [k for k in A if k.startswith("bm_")]]; A.update({r[0]: r[1] for r in reg}); A["etheria_hide_items"] = "animation.etheria.bmesh.hide_items"
    S = D["scripts"]; an = [x for x in S["animate"] if not (isinstance(x, dict) and any(k.startswith("bm_") or k == "etheria_hide_items" for k in x))]
    for x in an:
        if isinstance(x, dict):
            for k in x:
                if k.startswith("bform_") and DC not in x[k]: x[k] = f"{DC} && {x[k]}"
                if k == "drg_hide_humanoid": x[k] = f"(query.property('etheria:lform') == 'true' || query.property('etheria:lform') == 'draconic' || (query.property('etheria:slime') && query.property('etheria:mimic') == 0)) && {BF} == 0 && !variable.is_first_person"
    i = max(i for i, x in enumerate(an) if isinstance(x, dict) and any(k.startswith("bform_") for k in x)) + 1; S["animate"] = an[:i] + conds(reg) + [{"etheria_hide_items": "query.property('etheria:mimic') > 0 && !variable.is_first_person"}] + an[i:]
    pre = [x for x in S["pre_animation"] if not any(v in x.split("=")[0] for v in ("etheria_bm", "etheria_airw", "etheria_snk"))]; j = max(i for i, x in enumerate(pre) if x.startswith("variable.etheria_")) + 1
    S["pre_animation"] = pre[:j] + [f"{VM} = ({BF} > 0 && !{DC} && !variable.is_first_person) ? {BS} * 3 + {BF} : 0;", "variable.etheria_airw = variable.etheria_airw + ((query.is_on_ground ? 0.0 : 1.0) - variable.etheria_airw) * math.min(1.0, query.delta_time * 9.0);", "variable.etheria_snk = variable.etheria_snk + ((query.is_sneaking ? 1.0 : 0.0) - variable.etheria_snk) * math.min(1.0, query.delta_time * 10.0);"] + pre[j:]
    ini = S["initialize"]; [ini.append(f"{v} = 0.0;") for v in (VM, "variable.etheria_airw", "variable.etheria_snk") if f"{v} = 0.0;" not in ini]
    rc = [x for x in D["render_controllers"] if not (isinstance(x, dict) and RCN + "_mesh" in x)]; o = []
    for x in rc:
        if isinstance(x, dict) and RCN in x: c = x[RCN].replace(f" && !{DC}", "").replace(f" && {DC}", ""); o += [{RCN: f"{c} && {DC}"}, {RCN + "_mesh": f"{c} && !{DC}"}]
        else: o.append(x)
    D["render_controllers"] = o; dump(pe, E); n = 0; a = "c.owning_entity->q.property('etheria:mimic') > 0)"
    for f in glob.glob(os.path.join(RP, "attachables/*.json")):
        s = open(f).read()
        if a in s: open(f, "w").write(s.replace(a, a[:-1] + " || c.owning_entity->q.property('etheria:bform') > 0)")); n += 1
    print("animações", len(reg), "| armaduras ajustadas", n)
if __name__ == "__main__": main()
