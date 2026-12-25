"""Conferência automática dos modelos de dragão (tools/dragons_ref.py / dragon_serpents.py) — sem erros antes de entregar.
Uso: python3 tools/dragon_check.py [nome ...]   (padrão: os 4)
Verifica: JSON, contagem de cubos/ossos, tamanho dos arquivos, UV dentro da textura, faces sem nenhum texel visível,
cubos soltos (componentes desconectados no repouso), z-fighting (faces coplanares sobrepostas com textura diferente),
caixa visível (visible_bounds) e regras das animações (sem query.vertical_speed/variable.*, loops com animation_length)."""
import json, os, re, sys, math
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dragon_kit import M_bed, face_local, FACE_N
from dragon_render import Rig
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RP = os.path.join(ROOT, "LegacyOfEtheria_RP")

def obbs(R):
    W = R.matrices({}); out = []
    g = R.bones
    for bn in R.order:
        for c in g[bn].get("cubes", []):
            o = np.array(c["origin"], float); s = np.array(c["size"], float); ctr = o + s / 2
            Rc = M_bed(*c.get("rotation", [0, 0, 0])); pv = np.array(c.get("pivot", ctr), float)
            cw = Rc @ (ctr - pv) + pv; M = W[bn]
            out.append((bn, M[:3, :3] @ cw + M[:3, 3], M[:3, :3] @ Rc, s / 2, c))
    return out

def sat(a, b, tol):
    ca, Ra, ha = a; cb, Rb, hb = b; t = cb - ca
    axes = [Ra[:, i] for i in range(3)] + [Rb[:, i] for i in range(3)]
    for i in range(3):
        for j in range(3):
            x = np.cross(Ra[:, i], Rb[:, j])
            if np.linalg.norm(x) > 1e-6: axes.append(x / np.linalg.norm(x))
    for ax in axes:
        ra = np.abs(Ra.T @ ax) @ ha; rb = np.abs(Rb.T @ ax) @ hb
        if abs(t @ ax) > ra + rb + tol: return False
    return True

def check(n):
    errs = []; warn = []
    gp = os.path.join(RP, "models", "entity", f"etheria_ref_{n}.geo.json"); tp = os.path.join(RP, "textures", "entity", f"etheria_ref_{n}.png")
    ap = os.path.join(RP, "animations", f"etheria_ref_{n}.animation.json")
    G = json.load(open(gp)); A = json.load(open(ap)); g = G["minecraft:geometry"][0]
    tex = Image.open(tp); TW, TH = g["description"]["texture_width"], g["description"]["texture_height"]
    nb = len(g["bones"]); nc = sum(len(b.get("cubes", [])) for b in g["bones"])
    print(f"{n}: {nc} cubos, {nb} ossos, geo {os.path.getsize(gp) // 1024} KB, png {os.path.getsize(tp) // 1024} KB ({tex.mode} {tex.size[0]}x{tex.size[1]}), anim {os.path.getsize(ap) // 1024} KB")
    alpha = np.asarray(tex.convert("RGBA"))[..., 3]
    names = {b["name"] for b in g["bones"]}
    for b in g["bones"]:
        if b.get("parent") and b["parent"] not in names: errs.append(f"osso {b['name']}: pai {b['parent']} não existe")
        for c in b.get("cubes", []):
            for f, u in c["uv"].items():
                x, y = u["uv"]; w, h = u["uv_size"]
                if min(x, y, x + w, y + h) < -1e-6 or max(x, x + w) > TW + 1e-6 or max(y, y + h) > TH + 1e-6: errs.append(f"UV fora da textura em {b['name']}")
                x0, x1 = sorted((int(math.floor(x)), int(math.ceil(x + w)))); y0, y1 = sorted((int(math.floor(y)), int(math.ceil(y + h))))
                if alpha[y0:max(y1, y0 + 1), x0:max(x1, x0 + 1)].max() < 128: warn.append(f"face sem texel visível ({b['name']} {f})")
    # cubos soltos: componentes conectados (tolerância 0.35 px)
    R = Rig(G, tex); O = obbs(R); N = len(O)
    C = np.array([o[1] for o in O]); rad = np.array([np.linalg.norm(o[3]) for o in O])
    par = list(range(N))
    def find(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for i in range(N):
        d = np.linalg.norm(C - C[i], axis=1); cand = np.where((d < rad + rad[i] + 0.4) & (np.arange(N) > i))[0]
        for j in cand:
            if find(i) != find(j) and sat(O[i][1:4], O[j][1:4], 0.35): par[find(i)] = find(j)
    comps = {}
    for i in range(N): comps.setdefault(find(i), []).append(i)
    main = max(comps.values(), key=len)
    for k, v in comps.items():
        if v is not main: errs.append(f"{len(v)} cubo(s) solto(s): " + ", ".join(sorted({O[i][0] for i in v})) + f" perto de {np.round(C[v[0]], 1)}")
    # z-fighting: faces coplanares (mesma normal, mesmo plano) sobrepostas em cubos diferentes
    faces = []
    for i, (bn, c, M, h, cj) in enumerate(O):
        for f in cj["uv"]:
            nrm = M @ np.array(FACE_N[f], float); ax = int(np.argmax(np.abs(FACE_N[f])))
            ctr = c + nrm * h[ax]; others = [k for k in range(3) if k != ax]
            faces.append((i, nrm, ctr, M[:, others[0]] * h[others[0]], M[:, others[1]] * h[others[1]]))
    F_n = np.array([f[1] for f in faces]); F_c = np.array([f[2] for f in faces]); zf = 0
    for a in range(len(faces)):
        same = (F_n @ F_n[a] > 0.9995)
        dpl = np.abs((F_c - F_c[a]) @ F_n[a])
        cand = np.where(same & (dpl < 0.02) & (np.arange(len(faces)) > a))[0]
        for b in cand:
            if faces[b][0] == faces[a][0]: continue
            ia, ib = faces[a][0], faces[b][0]
            if O[ia][4] is O[ib][4]: continue
            # sobreposição dos retângulos no plano (SAT 2D aproximado)
            t = F_c[b] - F_c[a]; ok = True
            for ax in (faces[a][3], faces[a][4], faces[b][3], faces[b][4]):
                L = np.linalg.norm(ax)
                if L < 1e-6: continue
                u = ax / L
                ra = abs(faces[a][3] @ u) + abs(faces[a][4] @ u); rb = abs(faces[b][3] @ u) + abs(faces[b][4] @ u)
                if abs(t @ u) > ra + rb - 0.05: ok = False; break
            if ok: zf += 1; warn.append(f"possível z-fighting: {O[ia][0]} x {O[ib][0]} em {np.round(F_c[a], 1)} (cubos {np.round(O[ia][3] * 2, 1)} / {np.round(O[ib][3] * 2, 1)})")
    # caixa visível (em blocos, a partir dos pés) com as poses das animações principais
    vb = g["description"]; W_, H_ = vb["visible_bounds_width"] * 16, vb["visible_bounds_height"] * 16; oy = vb["visible_bounds_offset"][1] * 16
    lo, hi = R.bounds({})
    if max(abs(lo[0]), abs(hi[0]), abs(lo[2]), abs(hi[2])) > W_ / 2 or lo[1] < oy - H_ / 2 or hi[1] > oy + H_ / 2: errs.append(f"fora de visible_bounds: {np.round(lo)} {np.round(hi)}")
    # animações
    txt = json.dumps(A)
    for bad in ("vertical_speed", "variable."):
        if bad in txt: errs.append(f"animação usa {bad}")
    for k, a in A["animations"].items():
        if a.get("loop") is True and not a.get("animation_length"): errs.append(f"{k}: loop sem animation_length")
        for bn in a.get("bones", {}):
            if bn not in names: errs.append(f"{k}: osso {bn} não existe no modelo")
    print(f"  componentes: {len(comps)}, z-fighting: {zf}, faces sem texel: {sum('sem texel' in w for w in warn)}, limites {np.round(lo)} .. {np.round(hi)}")
    for e in errs: print("  ERRO:", e)
    for w in warn[:12]: print("  aviso:", w)
    if len(warn) > 12:
        from collections import Counter
        print("  (avisos por par de ossos:", dict(Counter(" x ".join(w.split(": ")[1].split(" em ")[0].split(" x ")) for w in warn if "z-fighting" in w).most_common(8)), ")")
    return not errs

def check_mesh(n):
    """8.29: malha 3D (poly_mesh): ossos iguais aos dos cubos, índices/UV/normais válidos, sem quads nulos, tamanho e limites em todas as animações"""
    sys.path.insert(0, os.path.join(ROOT, "tools", "dmesh")); import render as DR
    errs = []; warn = []; gp = os.path.join(RP, "models", "entity", f"etheria_mesh_{n}.geo.json"); tp = os.path.join(RP, "textures", "entity", f"etheria_mesh_{n}.png")
    G = json.load(open(gp)); g = G["minecraft:geometry"][0]; C = json.load(open(os.path.join(RP, "models", "entity", f"etheria_ref_{n}.geo.json")))["minecraft:geometry"][0]
    tex = Image.open(tp); al = np.asarray(tex.convert("RGBA"))[..., 3]; H, W = al.shape
    if G["format_version"] != "1.12.0": errs.append("format_version diferente de 1.12.0")
    if (g["description"]["texture_width"], g["description"]["texture_height"]) != tex.size: errs.append("texture_width/height diferente do PNG")
    key = lambda B: {b["name"]: (b.get("parent"), tuple(b.get("pivot", [])), tuple(b.get("rotation", []))) for b in B}
    if key(g["bones"]) != key(C["bones"]): errs.append("ossos/pivôs diferentes do modelo de cubos")
    seen = set(); nq = nv = deg = 0
    for b in g["bones"]:
        if b.get("parent") and b["parent"] not in seen: errs.append(f"{b['name']}: pai depois do filho")
        seen.add(b["name"]); m = b.get("poly_mesh")
        if "cubes" in b: errs.append(f"{b['name']}: cubo na malha")
        if not m: continue
        P, N, U, Q = np.array(m["positions"], float), np.array(m["normals"], float), np.array(m["uvs"], float), np.array(m["polys"], int)
        if Q.ndim != 3 or Q.shape[1:] != (4, 3): errs.append(f"{b['name']}: polígono que não é quad"); continue
        for k, A in enumerate((P, N, U)):
            if not np.isfinite(A).all() or Q[..., k].min() < 0 or Q[..., k].max() >= len(A): errs.append(f"{b['name']}: índice/valor inválido")
        if m.get("normalized_uvs") is not True or U.min() < 0 or U.max() > 1: errs.append(f"{b['name']}: UV fora de 0..1")
        ln = np.linalg.norm(N, axis=1)
        if ln.min() < 0.8 or ln.max() > 1.2: errs.append(f"{b['name']}: normal sem tamanho 1 ({ln.min():.2f}..{ln.max():.2f})")
        V = P[Q[..., 0]]; ar = 0.5 * np.linalg.norm(np.cross(V[:, 2] - V[:, 0], V[:, 3] - V[:, 1]), axis=1); deg += int((ar < 1e-4).sum())
        c = U[Q[..., 2]].mean(1); a = al[np.clip(((1 - c[:, 1]) * H).astype(int), 0, H - 1), np.clip((c[:, 0] * W).astype(int), 0, W - 1)]
        if (a < 128).any(): errs.append(f"{b['name']}: {int((a < 128).sum())} quads sobre área transparente")
        nq += len(Q); nv += len(P)
    if deg: warn.append(f"{deg} quads de área nula")
    if nq > 9000: errs.append(f"{nq} quads (limite 9000)")
    if os.path.getsize(gp) > 850 * 1024: errs.append("geometria acima de 850 KB")
    vb = g["description"]; wv, hv, oy = vb["visible_bounds_width"] * 8, vb["visible_bounds_height"] * 8, vb["visible_bounds_offset"][1] * 16
    AN = {k: v for x in ("", "_st") for k, v in DR.load_anims(os.path.join(RP, "animations", f"etheria_ref_{n}{x}.animation.json")).items()}; R = DR.Rig(G, tex); worst = 0
    CX = {"property": {"etheria:fly": 0, "etheria:bank": 0, "etheria:dact": 0, "etheria:dpose": 0}, "modified_move_speed": 0.3, "is_on_ground": 1, "is_sneaking": 0, "is_alive": 1}
    for k, a in AN.items():
        for bn in a.get("bones", {}):
            if bn not in seen: errs.append(f"{k}: osso {bn} não existe na malha")
        for t in (0.0, 0.4, 0.9, 1.7):
            lo, hi = R.bounds(DR.pose_of([(a, t, 1)], CX)); worst = max(worst, abs(lo[0]) / wv, abs(hi[0]) / wv, abs(lo[2]) / wv, abs(hi[2]) / wv, (hi[1] - oy) / hv, (oy - lo[1]) / hv)
            if not (np.isfinite(lo).all() and np.isfinite(hi).all()): errs.append(f"{k}: pose inválida em {t}s")
    if worst > 1: warn.append(f"passa da caixa visível em {worst:.2f}x em alguma animação")
    print(f"{n} malha: {nq} quads, {nv} vértices, {len(seen)} ossos, geo {os.path.getsize(gp) // 1024} KB, png {os.path.getsize(tp) // 1024} KB ({tex.mode} {tex.size[0]}x{tex.size[1]}), {len(AN)} animações, uso da caixa visível {worst:.2f}")
    for e in errs[:12]: print("  ERRO:", e)
    for w in warn: print("  aviso:", w)
    return not errs

if __name__ == "__main__":
    names = sys.argv[1:] or ["veldora", "velgrynd", "velzard", "veldanava"]
    ok = all([check(n) for n in names] + [check_mesh(n) for n in names])
    sys.exit(0 if ok else 1)
