#!/usr/bin/env python3
"""8.32 - corrige a CRATERA em volta das arenas do Altar de Invocação. As arenas são redondas/em cruz, mas os cantos do quadrado foram gravados como
AR em todas as camadas (inclusive as 7 da fundação): ao colocar, o jogo cavava até 1396 colunas de 7 blocos em volta. Aqui toda coluna sem piso vira
structure_void (o terreno fica como está); blocos soltos que existam nela (enfeites) são mantidos. Idempotente.
Uso: python3 tools/arena_void.py [--check]"""
import glob, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tnbt
SD = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "LegacyOfEtheria_BP/structures/etheria")
F = 6   # camada do piso das arenas
bad = 0
for f in sorted(glob.glob(os.path.join(SD, "arena_*.mcstructure"))):
    name, (t, root) = tnbt.read(f); sx, sy, sz = tnbt.get(root, "size")[1][1]; st = tnbt.get(root, "structure")[1]
    lay = tnbt.get(st, "block_indices")[1][1][0][1]; pal = tnbt.get(tnbt.get(tnbt.get(st, "palette")[1], "default")[1], "block_palette")[1][1]
    air = {i for i, q in enumerate(pal) if tnbt.get(q, "name")[1] in ("minecraft:air", "minecraft:structure_void")}
    n = 0
    for x in range(sx):
        for z in range(sz):
            col = [x * sy * sz + y * sz + z for y in range(sy)]
            if any(lay[k] >= 0 and lay[k] not in air for k in col[:F + 1]): continue
            for k in col:
                if lay[k] in air: lay[k] = -1; n += 1
    if n:
        bad += 1
        if "--check" not in sys.argv: tnbt.write(f, name, (t, root)); print(f"{os.path.basename(f)}: {n} posições de ar -> vazio")
print("arenas com cratera:", bad); sys.exit(1 if bad and "--check" in sys.argv else 0)
