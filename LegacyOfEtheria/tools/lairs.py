#!/usr/bin/env python3
"""8.32 - COVIS DOS CHEFES: uma fortaleza própria e GRANDE (97 a 129 blocos) para cada um dos 29 chefes que têm arena exclusiva.
O covil é gerado quando o mundo abre (systems/genesis.js) e o chefe vive nele (systems/lairs.js). A paleta de cada um sai da arena
que ele já tinha (mesma identidade); as arenas de 41-61 continuam existindo para o Altar de Invocação.
Gera (idempotente, determinístico):
  BP/structures/etheria_l/<chave>_<i>_<j>.mcstructure   ladrilhos de 32x32 colunas, cada um só com a altura que usa (fora do git)
  BP/scripts/data/lairs.gen.js                          LAIRS (registro no formato do worldgen + faixas de limpeza) e LAIR_TILES
Colunas fora do contorno e o ar acima das construções são structure_void: o terreno em volta não é tocado. A limpeza (árvores e morrinhos
dentro do contorno) é feita antes, por `fill` em faixas (def.clear), sem gastar espaço no pacote.
Uso: python3 tools/lairs.py [--check] [--preview pasta] [--only chave,chave]"""
import json, math, os, random, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tnbt
from dungeons import B, VERSION

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP = os.path.join(ROOT, "LegacyOfEtheria_BP")
OUT = os.path.join(BP, "structures", "etheria_l")
DATA = os.path.join(BP, "scripts", "data", "lairs.gen.js")
T, F = 32, 6                         # lado do ladrilho; camadas de fundação (o piso é a camada F e substitui o bloco do solo)
CLEAR = 26                           # altura limpa acima do piso


class Lair:
    def __init__(s, W, H, seed):
        s.W, s.H, s.c = W, H, W // 2
        s.V = np.full((W, H, W), -1, np.int32)
        s.pal, s.idx = [], {}
        g = np.arange(W) - s.c
        s.X, s.Z = np.meshgrid(g, g, indexing="ij")
        s.R, s.A = np.hypot(s.X, s.Z), np.arctan2(s.Z, s.X)
        s.rng = random.Random(seed); s.nr = np.random.default_rng(seed)
        s.chests = []

    def b(s, n):
        """nome ou (nome, {estados}) -> índice da paleta"""
        if isinstance(n, int): return n
        if n == "air": return -1
        blk = B(n[0], **n[1]) if isinstance(n, tuple) else B(n, **({"persistent_bit": 1} if n.endswith("_leaves") else {}))
        if blk not in s.idx: s.idx[blk] = len(s.pal); s.pal.append(blk)
        return s.idx[blk]
    def mix(s, names, shape, weights=None):
        ids = np.array([s.b(n) for n in names]); return ids[s.nr.choice(len(ids), size=shape, p=weights)]
    def one(s, names, w=None):
        return s.b(names if isinstance(names, (str, tuple, int)) else s.rng.choices(names, w)[0])
    def set(s, x, y, z, n):
        x, y, z = int(round(x)) + s.c, int(round(y)), int(round(z)) + s.c
        if 0 <= x < s.W and 0 <= y < s.H and 0 <= z < s.W: s.V[x, y, z] = s.one(n) if not isinstance(n, int) else n
    def box(s, x1, y1, z1, x2, y2, z2, n):
        a = [max(0, min(int(p), int(q)) + o) for p, q, o in ((x1, x2, s.c), (y1, y2, 0), (z1, z2, s.c))]
        e = [min(lim, max(int(p), int(q)) + o + 1) for p, q, o, lim in ((x1, x2, s.c, s.W), (y1, y2, 0, s.H), (z1, z2, s.c, s.W))]
        if all(q > p for p, q in zip(a, e)):
            sh = tuple(q - p for p, q in zip(a, e))
            s.V[a[0]:e[0], a[1]:e[1], a[2]:e[2]] = s.b(n) if isinstance(n, (str, tuple, int)) else s.mix(n, sh)
    def layer(s, mask, y, n):
        if 0 <= y < s.H: L = s.V[:, y, :]; L[mask] = s.b(n) if isinstance(n, (str, tuple, int)) else s.mix(n, int(mask.sum()))
    def disc(s, x, z, r, y, n): s.layer(np.hypot(s.X - x, s.Z - z) <= r, int(y), n)
    def ball(s, x, y, z, r, n, squash=1.0, hole=0.0):
        for dy in range(-int(r * squash) - 1, int(r * squash) + 2):
            k = 1 - (dy / (r * squash + 0.01)) ** 2
            if k <= 0: continue
            m = np.hypot(s.X - x, s.Z - z) <= r * math.sqrt(k)
            if hole: m &= s.nr.random(m.shape) > hole
            s.layer(m, int(y + dy), n)
    def line(s, p, q, n, r=0.0, r2=None):
        d = max(abs(a - b) for a, b in zip(p, q)); k = max(1, int(d * 1.6)); r2 = r if r2 is None else r2
        for i in range(k + 1):
            t = i / k; c = [a + (b - a) * t for a, b in zip(p, q)]; rr = r + (r2 - r) * t
            if rr < 0.6: s.set(*c, n)
            else: s.blob(c, rr, n)
    def blob(s, c, r, n):
        k = int(math.ceil(r))
        for dx in range(-k, k + 1):
            for dy in range(-k, k + 1):
                for dz in range(-k, k + 1):
                    if dx * dx + dy * dy + dz * dz <= r * r + 0.3: s.set(c[0] + dx, c[1] + dy, c[2] + dz, n)

    # ---------------------------------------------------------------- terreno e muralha
    def base(s, mask, found, floor, edge=None):
        s.mask = mask
        for y in range(F): s.layer(mask, y, found)
        s.layer(mask, F, floor)
        if edge: s.layer(mask & ~s.shrink(mask, 2), F, edge)
    def shrink(s, m, k):
        for _ in range(k):                    # com borda de vazio: np.roll dava a volta e comia a muralha dos 4 lados retos
            p = np.pad(m, 1); m = m & p[2:, 1:-1] & p[:-2, 1:-1] & p[1:-1, 2:] & p[1:-1, :-2]
        return m
    def pattern(s, r, main, alt, trim, spokes=8, rings=(0.35, 0.68, 1.0), swirl=0.0, cell=1):
        """piso da arena central: xadrez + anéis + raios (girando se swirl)"""
        m = s.R <= r
        ck = ((s.X // cell + s.Z // cell) & 1) == 0
        s.layer(m & ck, F, main); s.layer(m & ~ck, F, alt)
        for k in rings: s.layer(np.abs(s.R - r * k) < 1.0, F, trim)
        if spokes:
            a = (s.A + swirl * s.R / r) * spokes / (2 * math.pi); d = np.abs(a - np.round(a)) * 2 * math.pi / spokes * s.R
            s.layer(m & (d < 0.8) & (s.R > r * 0.16), F, trim)
    def roads(s, w, n, trim=None, arms=4):
        """caminhos do portão ao centro"""
        for k in range(arms):
            m = s.mask & ((np.abs(s.X) <= w) if k % 2 == 0 else (np.abs(s.Z) <= w)) & ((s.Z > 0) if k == 0 else (s.X > 0) if k == 1 else (s.Z < 0) if k == 2 else (s.X < 0)) & (s.R > s.ar)
            s.layer(m, F, n)
            if trim:
                e = m & ((np.abs(s.X) == w) if k % 2 == 0 else (np.abs(s.Z) == w)); s.layer(e, F, trim)
    def lanes(s, w):
        """colunas livres (os 4 eixos): por onde se entra"""
        return (np.abs(s.X) <= w) | (np.abs(s.Z) <= w)
    def stands(s, r0, r1, step, n, trim, lane=5):
        """arquibancada: degraus que sobem para fora"""
        for i, r in enumerate(np.arange(r0, r1, step)):
            m = s.mask & (s.R >= r) & (s.R <= r1) & ~s.lanes(lane)
            s.layer(m, F + 1 + i, trim if i % 2 else n)
    def wall(s, r, th, h, n, cap, crenel, gate=5, arms=(0,), shape=None):
        m0 = shape if shape is not None else (np.abs(s.R - r) <= th / 2)
        m0 = m0 & s.mask; g = np.zeros_like(m0)
        for k in arms: g |= ((np.abs(s.X) <= gate) if k % 2 == 0 else (np.abs(s.Z) <= gate)) & ((s.Z > 0) if k == 0 else (s.X > 0) if k == 1 else (s.Z < 0) if k == 2 else (s.X < 0))
        for y in range(1, h + 1): s.layer(m0 & (~g if y <= min(h, 8) else m0), F + y, cap if y in (h, h // 2) else n)
        k = np.floor((s.A + math.pi) * r / 2).astype(int)
        s.layer(m0 & (k % 2 == 0), F + h + 1, crenel)
    def gate(s, r, w, h, n, trim, light, arm=0):
        """portal com arco sobre a entrada (arm: 0 = sul, 1 = leste, 2 = norte, 3 = oeste)"""
        def P(a, d): return [(a, d), (d, a), (a, -d), (-d, a)][arm]
        for sd in (-1, 1):
            for dx in range(3):
                for dd in range(-2, 3):
                    x, z = P(sd * (w + dx), r + dd); s.box(x, F + 1, z, x, F + h - abs(dx - 1), z, n if dx != 1 else trim)
            x, z = P(sd * (w + 1), r); s.set(x, F + h, z, light); s.set(x, F + h + 1, z, trim)
        for a in range(-w - 1, w + 2):
            y = F + h + round(4 * math.sqrt(max(0, 1 - (a / (w + 2)) ** 2)))
            for dd in range(-1, 2):
                x, z = P(a, r + dd); s.box(x, F + h - 1, z, x, y, z, n); s.set(x, y + 1, z, trim)
        x, z = P(0, r + 2); s.set(x, F + h + 2, z, light)

    # ---------------------------------------------------------------- torres, presas, anéis
    def tower(s, x, z, r, h, n, band, roof, kind="cone", light="glowstone", tip=None):
        for y in range(1, h + 1):
            rr = r + (0.8 if y in (1, 2, h) else 0); s.disc(x, z, rr, F + y, band if y % 7 == 0 or y == h else n)
        for y in range(5, h - 1, 7):
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)): s.set(x + dx * r, F + y, z + dz * r, light)
        top = F + h + 1
        if kind == "cone":
            k = 0
            while r + 1.6 - k * 0.55 > 0.2: s.disc(x, z, r + 1.6 - k * 0.55, top + k, roof); k += 1
            for i in range(4): s.set(x, top + k + i, z, tip or band)
        elif kind == "dome":
            s.ball(x, top, z, r + 1.2, roof, 1.15)
            for i in range(4): s.set(x, top + (r + 1.2) * 1.15 + i, z, tip or band)
        elif kind == "crown":
            for a in range(8): s.box(x + round(math.cos(a * math.pi / 4) * r), top, z + round(math.sin(a * math.pi / 4) * r), x + round(math.cos(a * math.pi / 4) * r), top + 2, z + round(math.sin(a * math.pi / 4) * r), roof)
            s.disc(x, z, 1.2, top, light)
        elif kind == "shard": s.fang(x, z, r + 0.6, int(h * 0.7), 0, roof, tip or light, y0=top)
        elif kind == "pagoda":
            for k in range(3):
                yy = top + k * 4; rr = r + 2.4 - k * 0.9
                s.disc(x, z, rr, yy, roof); s.disc(x, z, rr - 1, yy + 1, roof); s.disc(x, z, rr - 2, yy + 2, band); s.disc(x, z, rr - 2, yy + 3, n)
            for i in range(3): s.set(x, top + 12 + i, z, tip or band)
    def around(s, n, r, off=0.0):
        for k in range(n):
            a = off + k * 2 * math.pi / n; yield k, r * math.cos(a), r * math.sin(a), a
    def fang(s, x, z, r, h, lean, n, tip=None, y0=None, twist=0.0):
        """presa/cristal curvo: engrossa embaixo, inclina para o centro (lean > 0) ou para fora (< 0)"""
        y0 = F + 1 if y0 is None else y0; d = math.hypot(x, z) or 1; ux, uz = -x / d, -z / d
        for i in range(h):
            t = i / h; k = lean * t * t; tw = twist * t
            cx = x + (ux * math.cos(tw) - uz * math.sin(tw)) * k; cz = z + (ux * math.sin(tw) + uz * math.cos(tw)) * k
            s.disc(cx, cz, max(0.3, r * (1 - t) ** 0.75), y0 + i, tip if tip and t > 0.9 else n)
    def ring(s, y, r, th, n, alt=None, gaps=0, tilt=0.0, gem=None, ng=8):
        """anel horizontal suspenso (tilt inclina)"""
        k = int(r * 7)
        for i in range(k):
            a = i * 2 * math.pi / k
            if gaps and math.sin(a * gaps) > 0.72: continue
            for q in np.arange(-th, th + 0.1, 1):
                x, z = (r + q) * math.cos(a), (r + q) * math.sin(a); yy = y + tilt * math.cos(a)
                s.set(x, yy, z, alt if alt and abs(q) >= th - 0.1 else n); s.set(x, yy + 1, z, n)
        if gem:
            for i in range(ng): a = i * 2 * math.pi / ng; s.blob((r * math.cos(a), y + 2 + tilt * math.cos(a), r * math.sin(a)), 1.2, gem)
    def face(s, z, yc, r, fn):
        """disco vertical voltado para o sul no plano z (relógio, rosácea, fenda): fn(dx, dy, d, ang) -> bloco | None"""
        for dx in range(-int(r) - 1, int(r) + 2):
            for dy in range(-int(r) - 1, int(r) + 2):
                d = math.hypot(dx, dy); n = fn(dx, dy, d, math.atan2(dy, dx)) if d <= r + 0.5 else None
                if n: s.set(dx, yc + dy, z, n); s.set(dx, yc + dy, z - 1, n)

    # ---------------------------------------------------------------- monumentos
    def dais(s, z, w, d, steps, n, trim, seat, light, back=8):
        """estrado em degraus com trono, virado para o sul"""
        for k in range(steps):
            s.box(-w + k * 2, F + 1 + k, z - d + k, w - k * 2, F + 1 + k, z + d - k * 2, trim if k % 2 else n)
        y = F + 1 + steps; zz = z - 1
        s.box(-3, y, zz - 2, 3, y, zz + 1, n); s.box(-2, y + 1, zz - 1, 2, y + 1, zz, seat)
        s.box(-3, y + 1, zz - 2, 3, y + back, zz - 2, n); s.box(-1, y + 2, zz - 1, 1, y + back - 2, zz - 1, seat)
        for sx in (-3, 3): s.box(sx, y + 1, zz - 1, sx, y + 2, zz + 1, trim); s.box(sx, y + back, zz - 2, sx, y + back + 3, zz - 2, trim); s.set(sx, y + back + 4, zz - 2, light)
        s.box(-1, y + back, zz - 2, 1, y + back + 2, zz - 2, trim); s.set(0, y + back + 3, zz - 2, light)
        for sx in (-w + 1, w - 1): s.box(sx, F + 1, z + d - 1, sx, F + 5, z + d - 1, trim); s.set(sx, F + 6, z + d - 1, light)
    def keep(s, z, w, d, h, n, trim, roof, light, dark, pillars=True, spires=True, gable=True):
        """fachada de castelo/mansão ao fundo: corpo, arcos com luz, pilares, telhado e duas agulhas"""
        s.box(-w, F + 1, z - d, w, F + h, z, n); s.box(-w, F + h // 2, z, w, F + h // 2, z + 1, trim); s.box(-w - 1, F + h, z - d - 1, w + 1, F + h, z + 1, trim)
        for x in range(-w + 4, w - 2, 6):
            top = F + h - 4 if abs(x) > 3 else F + h - 2
            for y in range(F + 3, top + 1):
                hw = 1 if y < top - 1 else 0; s.box(x - hw, y, z, x + hw, y, z, dark if (y - F) % 5 else light); s.box(x - hw, y, z - d, x + hw, y, z - d, dark)
        if pillars:
            for x in range(-w, w + 1, 6): s.box(x, F + 1, z + 1, x + 1, F + h + 2, z + 2, trim if x % 12 else n); s.set(x, F + h + 3, z + 1, light)
        s.box(-3, F + 1, z - 1, 3, F + 8, z + 1, dark); s.box(-4, F + 1, z + 1, -4, F + 9, z + 2, trim); s.box(4, F + 1, z + 1, 4, F + 9, z + 2, trim); s.box(-4, F + 9, z + 1, 4, F + 9, z + 2, trim)
        if gable:
            for k in range(d // 2 + 2): s.box(-w - 1, F + h + 1 + k, z + 1 - k, w + 1, F + h + 1 + k, z - d - 1 + k, roof)
        else:
            for x in range(-w, w + 1, 3): s.box(x, F + h + 1, z, x + 1, F + h + 2, z, trim); s.box(x, F + h + 1, z - d, x + 1, F + h + 2, z - d, trim)
        if spires:
            for sx in (-1, 1): s.tower(sx * (w + 3), z - d // 2, 4, h + 10, n, trim, roof, "cone", light)
    def wings(s, z, y, span, n, trim, up=1.0, feathers=9):
        """par de asas monumentais no plano vertical atrás do trono"""
        for sd in (-1, 1):
            for k in range(feathers):
                t = k / (feathers - 1); a = math.radians(78 - 92 * t); L = span * (0.62 + 0.38 * math.sin(math.pi * min(1, t * 1.15 + 0.12)))
                p = (sd * 2, y, z); m = (sd * (2 + L * 0.55 * math.cos(a)), y + up * L * 0.62 * math.sin(a) + 2, z)
                q = (sd * (2 + L * math.cos(a - 0.22)), y + up * L * math.sin(a - 0.22), z)
                s.line(p, m, n, 1.5, 1.3); s.line(m, q, n, 1.3, 0.6)
                if trim: s.line(m, q, trim)
            s.line((sd * 2, y - 2, z), (sd * (2 + span * 0.3), y + span * 0.55, z), trim or n, 1.6, 1.0)
    def tree(s, x, z, h, log, leaf, r, kind="round"):
        s.line((x, F + 1, z), (x + s.rng.uniform(-1.5, 1.5), F + h, z + s.rng.uniform(-1.5, 1.5)), log, 0.9)
        if kind == "round":
            s.ball(x, F + h + r * 0.4, z, r, leaf, 0.7, 0.12)
            for k in range(3): a = s.rng.uniform(0, 6.28); s.ball(x + math.cos(a) * r * 0.7, F + h - 1 + k, z + math.sin(a) * r * 0.7, r * 0.6, leaf, 0.7, 0.15)
            s.box(x, F + 1, z, x, F + h, z, log)
        elif kind == "dead":
            for k in range(5): a = k * 1.3 + s.rng.random(); y = F + h * (0.5 + 0.1 * k); s.line((x, y, z), (x + math.cos(a) * r, y + r * 0.7, z + math.sin(a) * r), log)
        else:
            for k in range(int(r * 2)): s.disc(x, z, max(0.4, r - k * 0.5), F + h * 0.4 + k * (h * 0.7 / (r * 2)), leaf)
    def lamp(s, x, z, n, light, h=4):
        s.box(x - 1, F + 1, z - 1, x + 1, F + 1, z + 1, n); s.box(x, F + 2, z, x, F + h, z, n); s.set(x, F + h + 1, z, light)
    def lamps(s, n, r, blk, light, h=4, off=0.3):
        for _, x, z, _a in s.around(n, r, off): s.lamp(round(x), round(z), blk, light, h)
    def sword(s, x, z, h, blade, guard, grip, gem):
        s.box(x - 1, F + 1, z, x + 1, F + h, z, blade); s.set(x, F + 1, z, blade)
        s.box(x - 4, F + h + 1, z, x + 4, F + h + 2, z, guard); s.box(x, F + h + 3, z, x, F + h + 7, z, grip); s.blob((x, F + h + 8, z), 1.2, gem)
        s.disc(x, z, 3, F + 1, guard)
    def totem(s, x, z, h, blocks, wing):
        for y in range(h): s.box(x - 1, F + 1 + y, z - 1, x + 1, F + 1 + y, z + 1, blocks[(y // 3) % len(blocks)])
        s.box(x - 4, F + h - 2, z, x + 4, F + h - 1, z, wing); s.box(x - 5, F + h, z, x - 4, F + h + 1, z, wing); s.box(x + 4, F + h, z, x + 5, F + h + 1, z, wing)
    def pools(s, r0, r1, n, liquid, rim, off=0.0, frac=0.62):
        """n setores de líquido no nível do piso, com borda (o líquido fica contido)"""
        a = (s.A - off) * n / (2 * math.pi); d = np.abs(a - np.round(a)) * 2
        m = (s.R > r0) & (s.R < r1) & (d < frac) & ~s.lanes(4); o = (s.R > r0 - 1.2) & (s.R < r1 + 1.2) & (d < frac + 0.08) & ~s.lanes(3)
        s.layer(o & s.mask, F, rim); s.layer(m & s.mask, F, liquid)
    def moat(s, r0, r1, liquid, rim, w=4):
        s.layer((s.R > r0 - 1.2) & (s.R < r1 + 1.2) & s.mask & ~s.lanes(w), F, rim); s.layer((s.R > r0) & (s.R < r1) & s.mask & ~s.lanes(w + 1), F, liquid)
    def crater(s, r0, rp, r1, h, n, streak, lane=6, rough=1.6, nstreak=14):
        """encosta natural em volta (vulcão, geleira, ninho): sobe de r0 até rp e desce até r1"""
        ph = [s.rng.uniform(0, 6.28) for _ in range(4)]
        w = 0.5 * np.sin(5 * s.A + ph[0]) + 0.3 * np.sin(11 * s.A + ph[1]) + 0.2 * np.sin(23 * s.A + ph[2]); R = s.R + rough * w
        up = np.clip((R - r0) / (rp - r0), 0, 1) ** 1.35; dn = np.clip((r1 - R) / (r1 - rp), 0, 1) ** 0.8
        g = np.minimum(np.abs(s.X), np.abs(s.Z)); cut = np.clip((g - lane) / 7, 0, 1)
        Hh = np.where((s.R > r0) & s.mask, h * np.minimum(up, dn) * (0.82 + 0.25 * w) * cut, 0)
        st = np.abs(np.sin(nstreak / 2 * s.A + ph[3] + 0.5 * w)) < 0.09
        for y in range(1, int(h * 1.3)):
            m = Hh >= y; s.layer(m, F + y, n)
            if streak: s.layer(m & st, F + y, streak)
    def ruin(s, y0, amount, holes=0.0):
        """desgaste: some um pedaço do que está alto (torres quebradas), de forma contínua"""
        n = sum(np.sin(s.X * f + p) * np.cos(s.Z * f * 1.1 + q) for f, p, q in ((0.13, 1.1, 0.4), (0.21, 2.6, 1.9), (0.37, 0.2, 5.1))) / 3
        lim = (y0 + (s.H - y0) * (0.55 - amount * (0.5 + n)))
        for y in range(y0, s.H):
            L = s.V[:, y, :]; L[(y > lim) & (L >= 0)] = -1
            if holes: L[(s.nr.random(L.shape) < holes) & (L >= 0)] = -1
        # nada flutuando: coluna de blocos acima do corte sem apoio some junto
        for y in range(y0 + 1, s.H):
            L, D = s.V[:, y, :], s.V[:, y - 1, :]; L[(L >= 0) & (D < 0) & (y > lim - 1)] = -1
    def chest(s, x, y, z, tier):
        s.set(x, y, z, ("chest", {"minecraft__cardinal_direction": "south"})); s.chests.append([x + s.c, y, z + s.c, tier])


def circle(L, r): return L.R <= r
def octo(L, r): return (np.maximum(np.abs(L.X), np.abs(L.Z)) <= r) & ((np.abs(L.X) + np.abs(L.Z)) <= r * 1.42)
def square(L, r, cut=8): return (np.maximum(np.abs(L.X), np.abs(L.Z)) <= r) & ((np.abs(L.X) + np.abs(L.Z)) <= 2 * r - cut)
def petal(L, r, n=8, a=0.06): return L.R <= r * (1 - a + a * np.cos(n * L.A))
def ringmask(L, m, k): return m & ~L.shrink(m, k)

# ==================================================================================== os 29 covis
D = {}
def lair(key, W, H, name, lvl):
    def w(fn): D[key] = (fn, W, H, name, lvl); return fn
    return w

@lair("goblin_king", 97, 52, "Fortaleza do Rei Goblin", 20)
def _(s):
    m = octo(s, 48); s.ar = 27; s.base(m, "cobblestone", ["dirt", "grass_block", "coarse_dirt"], "mossy_cobblestone"); s.pattern(27, "cobblestone", "dirt", "hay_block", 4)
    s.roads(3, ["coarse_dirt", "gravel"], "mossy_cobblestone")
    w = ringmask(s, m, 2); s.wall(47, 3, 9, "spruce_log", "spruce_planks", "spruce_log", 6, (0,), w)
    s.gate(47, 5, 9, "spruce_log", "stripped_spruce_log", "lantern")
    for k, x, z, a in s.around(8, 41, math.pi / 8): s.tower(round(x), round(z), 3, 13 + 3 * (k % 2), "spruce_planks", "stripped_spruce_log", "hay_block", "cone", "lantern")
    for k, x, z, a in s.around(8, 33.5, 0.2):       # barracos do bando
        x, z = round(x), round(z)
        if min(abs(x), abs(z)) < 7: continue
        s.box(x - 3, F + 1, z - 3, x + 3, F + 4, z + 3, "spruce_planks"); s.box(x - 1, F + 1, z - 3 if z > 0 else z + 3, x + 1, F + 3, z - 3 if z > 0 else z + 3, "air")
        for i in range(4): s.box(x - 4 + i, F + 5 + i, z - 4, x + 4 - i, F + 5 + i, z + 4, "hay_block")
    s.dais(-36, 9, 6, 4, "mossy_cobblestone", "spruce_planks", "hay_block", "lantern", 7)
    for x in (-14, 14): s.totem(x, -34, 14, ["stripped_spruce_log", "bone_block", "mossy_cobblestone"], "bone_block")
    s.lamps(8, 25, "cobblestone", "lantern", 3, 0.39)
    for k, x, z, a in s.around(4, 29, math.pi / 4): s.fang(round(x), round(z), 1.4, 9, 4, "bone_block")

@lair("ember_tyrant", 97, 56, "Cratera do Tirano Brasa", 35)
def _(s):
    m = circle(s, 48); s.ar = 26; s.base(m, "blackstone", ["blackstone", "netherrack", "basalt"], "blackstone"); s.pattern(26, "blackstone", "netherrack", "magma", 6, swirl=0.6)
    s.pools(28, 34, 4, "lava", "polished_blackstone", math.pi / 4, 0.7)
    s.crater(35, 42, 48.5, 24, ["blackstone", "basalt", "netherrack", "blackstone"], "shroomlight"); s.roads(3, "polished_blackstone_bricks", "magma")
    for k, x, z, a in s.around(8, 34.5, math.pi / 8): s.fang(x, z, 2.4, 20 + 4 * (k % 2), 7, ["blackstone", "basalt"], "magma")
    s.dais(-31, 9, 5, 3, "polished_blackstone_bricks", "nether_brick", "magma", "shroomlight", 9)
    for x in (-11, 11): s.fang(x, -33, 2.6, 24, -5, ["nether_brick", "magma"], "shroomlight")
    s.lamps(8, 24, "polished_blackstone", "shroomlight", 3, 0.39); s.gate(42, 5, 9, "polished_blackstone_bricks", "nether_brick", "shroomlight")

@lair("void_lord", 97, 66, "Fenda do Senhor do Vazio", 45)
def _(s):
    m = petal(s, 48, 6, 0.08); s.ar = 27; s.base(m, "obsidian", ["end_bricks", "end_stone", "obsidian"], "crying_obsidian"); s.pattern(27, "end_bricks", "obsidian", "purpur_block", 6, swirl=1.2)
    s.roads(3, "purpur_block", "crying_obsidian")
    def rift(dx, dy, d, a):
        k = math.hypot(dx / 11, dy / 19)
        return "crying_obsidian" if 0.86 < k <= 1.0 else ("black_stained_glass" if k < 0.45 else "purple_stained_glass" if k < 0.7 else "magenta_stained_glass") if k <= 0.86 else None
    s.dais(-31, 10, 6, 3, "obsidian", "purpur_block", "crying_obsidian", "end_rod", 6); s.face(-41, F + 22, 20, rift)
    for k, x, z, a in s.around(6, 40, math.pi / 6): s.fang(x, z, 3.2, 34, 11, ["obsidian", "obsidian", "crying_obsidian"], "amethyst_block", twist=0.6)
    for k, x, z, a in s.around(7, 33, 0.35):        # ilhas suspensas
        y = F + 14 + 5 * (k % 3); s.ball(x, y, z, 3.4, "end_stone", 0.35); s.ball(x, y - 2, z, 2.2, "end_stone", 0.9); s.fang(x, z, 1.1, 5, 0, "amethyst_block", "end_rod", y0=y + 2)
    s.ring(F + 44, 22, 1, "purpur_block", "obsidian", gaps=5, tilt=3, gem="amethyst_block", ng=6); s.lamps(6, 25, "obsidian", "end_rod", 4, 0.5)

@lair("tt_orc_disaster", 105, 62, "Templo do Orc do Desastre", 30)
def _(s):
    m = square(s, 52, 14); s.ar = 27; s.base(m, "deepslate_bricks", ["cobbled_deepslate", "deepslate_bricks", "deepslate_tiles"], "polished_deepslate"); s.pattern(27, "deepslate_tiles", "deepslate_bricks", "red_nether_brick", 8)
    s.roads(4, "polished_deepslate", "red_nether_brick")
    s.wall(51, 3, 11, "deepslate_bricks", "red_nether_brick", "deepslate_tiles", 6, (0,), ringmask(s, m, 3)); s.gate(50, 6, 11, "deepslate_bricks", "bone_block", "soul_lantern")
    for k in range(11): s.box(-22 + k * 2, F + 1 + k * 2, -50 + k * 1, 22 - k * 2, F + 2 + k * 2, -26 - k * 2 + 0, ["deepslate_bricks", "deepslate_tiles"] if k % 3 else "red_nether_brick")   # pirâmide
    s.box(-2, F + 1, -28, 2, F + 1, -24, "polished_deepslate")
    for i in range(22): s.box(-3, F + 1 + i, -26 - i, 3, F + 1 + i, -25 - i, "polished_deepslate")
    s.box(-5, F + 23, -48, 5, F + 24, -44, "bone_block"); s.face(-46, F + 32, 7, lambda dx, dy, d, a: "bone_block" if d > 5 else "red_nether_brick" if d > 2.5 else "shroomlight")
    for x in (-1, 1):                                # presas gigantes na frente da pirâmide
        s.line((x * 14, F + 1, -22), (x * 20, F + 12, -17), "bone_block", 2.2, 1.6); s.line((x * 20, F + 12, -17), (x * 15, F + 24, -13), "bone_block", 1.6, 0.6)
    for x, z in ((-42, -42), (42, -42), (-42, 42), (42, 42)): s.tower(x, z, 5, 24, "deepslate_bricks", "red_nether_brick", "deepslate_tiles", "crown", "soul_lantern")
    for k, x, z, a in s.around(8, 38, math.pi / 8): s.totem(round(x), round(z), 12, ["polished_deepslate", "bone_block", "deepslate_tiles"], "bone_block")
    s.lamps(8, 25, "deepslate_bricks", "soul_lantern", 4, 0.39)

@lair("tt_charybdis", 105, 56, "Redemoinho de Charybdis", 45)
def _(s):
    m = circle(s, 52); s.ar = 25; s.base(m, "dark_prismarine", ["prismarine", "prismarine_bricks"], "dark_prismarine"); s.pattern(25, "prismarine_bricks", "dark_prismarine", "sea_lantern", 5, swirl=2.4)
    s.moat(28, 41, "water", "dark_prismarine"); s.roads(3, "prismarine_bricks", "dark_prismarine")
    a = s.A + s.R * 0.16                                # espiral do redemoinho por cima da água
    s.layer((np.abs(np.sin(a * 2)) < 0.16) & (s.R > 27) & (s.R < 42), F, "sea_lantern"); s.layer((np.abs(np.sin(a * 2 + 0.3)) < 0.16) & (s.R > 27) & (s.R < 42), F, "prismarine")
    for k, x, z, an in s.around(14, 47, 0.22):          # boca: dentes
        if min(abs(x), abs(z)) > 7: s.fang(x, z, 2.8, 24 + 5 * (k % 2), 12, ["dark_prismarine", "prismarine_bricks"], "quartz_block")
    for k, x, z, an in s.around(4, 34.5, math.pi / 4): s.ball(x, F, z, 5, ["prismarine", "dark_prismarine"], 0.5); s.fang(x, z, 1.8, 13, -3, "prismarine_bricks", "sea_lantern")
    s.dais(-46, 6, 4, 2, "dark_prismarine", "prismarine_bricks", "cyan_terracotta", "sea_lantern", 10); s.lamps(8, 23, "dark_prismarine", "sea_lantern", 4, 0.39); s.gate(47, 5, 9, "prismarine_bricks", "dark_prismarine", "sea_lantern")

def castle(s, r, m, wall, band, roof, light, cren, h, tw, tn, kind="cone", gate=6, thick=3, off=0.0, tr=4):
    s.wall(r, thick, h, wall, band, cren, gate, (0,), ringmask(s, m, thick)); s.gate(r, gate, h + 1, wall, band, light)
    for k, x, z, a in s.around(tn, r - 2, off):
        if abs(x) < gate + tr + 2 and z > 0: continue
        s.tower(round(x), round(z), tr, tw + 6 * (k % 2), wall, band, roof, kind, light)

@lair("guy_crimson", 129, 84, "Castelo do Rei Demônio Carmesim", 78)
def _(s):
    m = octo(s, 64); s.ar = 32; s.base(m, "blackstone", ["blackstone", "crimson_nylium", "red_nether_brick"], "polished_blackstone"); s.pattern(32, "red_nether_brick", "polished_blackstone", "red_concrete", 8)
    s.pools(36, 44, 4, "lava", "polished_blackstone_bricks", math.pi / 4, 0.66); s.roads(4, "crimson_planks", "red_concrete")
    castle(s, 62, m, "red_nether_brick", "polished_blackstone", "nether_wart_block", "shroomlight", "red_nether_brick", 14, 30, 8, "cone", 7, 4, math.pi / 8, 5)
    s.keep(-46, 22, 12, 28, "red_nether_brick", "polished_blackstone_bricks", "nether_wart_block", "shroomlight", "red_stained_glass")
    s.tower(0, -54, 6, 50, "red_nether_brick", "polished_blackstone", "nether_wart_block", "cone", "shroomlight")
    s.dais(-38, 11, 6, 4, "polished_blackstone_bricks", "red_nether_brick", "red_concrete", "shroomlight", 9)
    for k, x, z, a in s.around(8, 35, math.pi / 8): s.fang(x, z, 1.8, 22, 6, ["polished_blackstone", "blackstone"], "shroomlight")
    s.lamps(12, 29, "polished_blackstone", "shroomlight", 5, 0.26)
    for k, x, z, a in s.around(12, 50, 0.26):
        if min(abs(x), abs(z)) > 8 and z > -30: s.tree(round(x), round(z), 9, "crimson_stem", "nether_wart_block", 3.4)

@lair("milim_nava", 129, 78, "Jardim Rosa da Destruidora", 78)
def _(s):
    m = petal(s, 64, 10, 0.05); s.ar = 32; s.base(m, "pink_terracotta", ["grass_block", "grass_block", "moss_block"], "pink_concrete"); s.pattern(32, "pink_concrete", "cherry_planks", "gold_block", 10)
    s.pools(36, 42, 5, "water", "white_concrete", math.pi / 2 + 0.3, 0.5); s.roads(4, "cherry_planks", "gold_block")
    castle(s, 60, circle(s, 61), "pink_terracotta", "gold_block", "magenta_concrete", "sea_lantern", "pink_concrete", 11, 24, 10, "dome", 7, 3, math.pi / 10, 4)
    for k, x, z, a in s.around(22, 50, 0.14):
        if min(abs(x), abs(z)) > 7 and not (abs(x) < 26 and z < -30): s.tree(round(x), round(z), 9 + k % 3, "cherry_log", "cherry_leaves", 4.6)
    s.keep(-46, 20, 10, 22, "pink_terracotta", "gold_block", "magenta_concrete", "sea_lantern", "pink_stained_glass"); s.tower(0, -52, 5, 42, "pink_concrete", "gold_block", "magenta_concrete", "cone", "sea_lantern")
    s.dais(-38, 10, 6, 4, "white_concrete", "gold_block", "pink_concrete", "sea_lantern", 8)
    for k, x, z, a in s.around(10, 34.5, math.pi / 10): s.fang(x, z, 1.6, 18, 5, "cherry_log", "gold_block"); s.ball(x * 0.86, F + 18, z * 0.86, 2.6, "cherry_leaves", 0.8, 0.1)
    s.lamps(10, 29, "cherry_planks", "sea_lantern", 4, 0)

@lair("rimuru_senhor_demonio", 129, 82, "Trono Azul do Senhor Demônio Rimuru", 76)
def _(s):
    m = octo(s, 64); s.ar = 32; s.base(m, "dark_prismarine", ["prismarine_bricks", "dark_prismarine", "cyan_terracotta"], "light_blue_concrete"); s.pattern(32, "light_blue_concrete", "prismarine_bricks", "black_concrete", 8, swirl=0.9)
    s.moat(37, 46, "water", "dark_prismarine", 5); s.roads(4, "quartz_block", "black_concrete")
    castle(s, 62, m, "dark_prismarine", "light_blue_concrete", "blue_concrete", "sea_lantern", "dark_prismarine", 13, 28, 8, "cone", 7, 4, math.pi / 8, 5)
    s.keep(-49, 20, 10, 26, "dark_prismarine", "light_blue_concrete", "blue_concrete", "sea_lantern", "light_blue_stained_glass"); s.dais(-38, 11, 5, 4, "black_concrete", "light_blue_concrete", "blue_concrete", "sea_lantern", 9)
    for k, x, z, a in s.around(4, 41.5, math.pi / 4): s.ball(x, F + 3, z, 5.4, "light_blue_stained_glass", 0.8); s.ball(x, F + 3, z, 2.6, "slime", 0.8)   # slimes gigantes na água
    for k, x, z, a in s.around(8, 33.5, math.pi / 8): s.fang(x, z, 1.8, 26, 7, ["blue_ice", "light_blue_concrete"], "sea_lantern", twist=0.4)
    s.ring(F + 38, 20, 1, "light_blue_concrete", "black_concrete", gaps=4, tilt=2, gem="sea_lantern", ng=8); s.lamps(12, 29, "black_concrete", "sea_lantern", 5, 0.26)

@lair("veldora", 129, 86, "Santuário da Tempestade de Veldora", 80)
def _(s):
    m = octo(s, 64); s.ar = 38; s.base(m, "obsidian", ["obsidian", "deepslate", "dark_prismarine"], "weathered_cut_copper"); s.pattern(38, "blue_terracotta", "dark_prismarine", "oxidized_cut_copper", 8, swirl=1.6)
    s.crater(48, 57, 64.5, 26, ["obsidian", "deepslate", "blackstone", "dark_prismarine"], "sea_lantern", 7, 2.4, 18); s.roads(4, "weathered_cut_copper", "purple_concrete")
    for k, x, z, a in s.around(10, 45, math.pi / 10): s.fang(x, z, 3.6, 44 + 6 * (k % 2), 15, ["dark_prismarine", "obsidian", "dark_prismarine"], "sea_lantern", twist=0.35)
    s.ring(F + 34, 34, 1, "oxidized_cut_copper", "purple_concrete", gaps=5, tilt=5, gem="sea_lantern", ng=10); s.ring(F + 50, 24, 1, "purple_concrete", "oxidized_cut_copper", gaps=4, tilt=-4, gem="amethyst_block", ng=8)
    for k, x, z, a in s.around(4, 30, math.pi / 4):     # selos da prisão infinita (quebrados)
        s.tower(round(x), round(z), 2, 12 + 2 * k, "obsidian", "purple_concrete", "amethyst_block", "shard", "sea_lantern")
    s.dais(-44, 12, 7, 5, "obsidian", "weathered_cut_copper", "blue_terracotta", "sea_lantern", 10); s.wings(-54, F + 18, 30, "dark_prismarine", "oxidized_cut_copper"); s.gate(57, 6, 12, "obsidian", "oxidized_cut_copper", "sea_lantern")

@lair("velzard", 129, 86, "Palácio de Gelo de Velzard", 79)
def _(s):
    m = circle(s, 64); s.ar = 38; s.base(m, "packed_ice", ["snow", "packed_ice", "snow"], "blue_ice"); s.pattern(38, "packed_ice", "white_concrete", "light_blue_concrete", 12)
    s.crater(50, 57, 64.5, 20, ["snow", "packed_ice", "snow", "blue_ice"], "blue_ice", 7, 2.2, 16); s.roads(4, "smooth_quartz", "light_blue_concrete")
    for k, x, z, a in s.around(12, 44.5, math.pi / 12): s.fang(x, z, 3.2, 34 + 12 * (k % 2), 10, ["packed_ice", "blue_ice", "packed_ice"], "sea_lantern")
    for k, x, z, a in s.around(24, 53, 0.13):
        if min(abs(x), abs(z)) > 8: s.fang(x, z, 2.0, 12 + (k * 7) % 11, -4, ["blue_ice", "packed_ice"], "light_blue_concrete", y0=F + 6)
    s.keep(-46, 18, 9, 26, "quartz_block", "light_blue_concrete", "blue_ice", "sea_lantern", "light_blue_stained_glass"); s.tower(0, -51, 5, 46, "quartz_block", "light_blue_concrete", "blue_ice", "shard", "sea_lantern")
    s.dais(-38, 11, 6, 4, "quartz_block", "blue_ice", "white_concrete", "sea_lantern", 9); s.lamps(12, 34, "quartz_pillar", "sea_lantern", 5, 0.26); s.gate(57, 6, 12, "packed_ice", "quartz_block", "sea_lantern")
    s.ring(F + 40, 26, 1, "light_blue_stained_glass", "packed_ice", gaps=6, tilt=3, gem="sea_lantern", ng=12)

@lair("velgrynd", 129, 82, "Vulcão de Velgrynd", 79)
def _(s):
    m = circle(s, 64); s.ar = 38; s.base(m, "netherrack", ["blackstone", "netherrack", "basalt"], "polished_blackstone_bricks"); s.pattern(38, "red_nether_brick", "netherrack", "red_concrete", 8, swirl=1.0)
    s.moat(41, 46, "lava", "polished_blackstone_bricks", 5)
    s.crater(47, 57, 64.5, 38, ["blackstone", "netherrack", "basalt", "blackstone", "red_nether_brick"], "shroomlight", 7, 2.6, 20); s.roads(4, "polished_blackstone_bricks", "magma")
    for k, x, z, a in s.around(8, 38.5, math.pi / 8): s.fang(x, z, 2.8, 32 + 8 * (k % 2), 11, ["polished_blackstone_bricks", "blackstone", "magma"], "shroomlight", twist=-0.3)
    s.dais(-35, 11, 6, 4, "polished_blackstone_bricks", "red_nether_brick", "red_concrete", "shroomlight", 10); s.wings(-47, F + 18, 28, "red_nether_brick", "red_concrete")
    s.ring(F + 36, 27, 1, "magma", "red_nether_brick", gaps=5, tilt=-4, gem="shroomlight", ng=10); s.lamps(12, 34, "polished_blackstone", "shroomlight", 4, 0.26); s.gate(57, 6, 13, "polished_blackstone_bricks", "red_concrete", "shroomlight")

@lair("veldanava", 129, 92, "Templo Dourado de Veldanava", 90)
def _(s):
    m = petal(s, 64, 12, 0.04); s.ar = 38; s.base(m, "sandstone", ["smooth_quartz", "cut_sandstone"], "gold_block"); s.pattern(38, "smooth_quartz", "chiseled_quartz_block", "gold_block", 12)
    s.pools(42, 47, 8, "water", "gold_block", math.pi / 8, 0.6); s.roads(4, "gold_block", "smooth_quartz")
    s.stands(49, 60, 2, "smooth_quartz", "gold_block", 6)
    for k, x, z, a in s.around(16, 40, math.pi / 16): s.tower(round(x), round(z), 1.6, 22, "quartz_pillar", "gold_block", "gold_block", "dome", "glowstone")
    for k, x, z, a in s.around(12, 58, math.pi / 12): s.tower(round(x), round(z), 2.6, 34 + 8 * (k % 2), "quartz_pillar", "gold_block", "gold_block", "cone", "glowstone")
    s.ring(F + 25, 40, 1, "gold_block", "smooth_quartz", gem="glowstone", ng=16); s.ring(F + 46, 28, 1, "gold_block", "chiseled_quartz_block", gaps=6, tilt=4, gem="glowstone", ng=12); s.ring(F + 58, 18, 1, "smooth_quartz", "gold_block", gaps=4, tilt=-3, gem="glowstone", ng=8)
    s.dais(-42, 13, 7, 6, "smooth_quartz", "gold_block", "chiseled_quartz_block", "glowstone", 11); s.wings(-52, F + 22, 34, "quartz_block", "gold_block", feathers=11)
    s.face(-55, F + 36, 13, lambda dx, dy, d, a: "gold_block" if d > 11 or (abs(math.sin(a * 6)) < 0.18 and d > 5) else "glowstone" if d < 4 else None); s.gate(58, 6, 13, "quartz_pillar", "gold_block", "glowstone")

@lair("diablo", 97, 70, "Mansão do Primordial Negro", 68)
def _(s):
    m = square(s, 48, 6); s.ar = 25; s.base(m, "blackstone", ["polished_blackstone_bricks", "black_concrete"], "gold_block"); s.pattern(25, "polished_blackstone_bricks", "black_concrete", "gold_block", 4)
    s.roads(3, "gilded_blackstone", "gold_block"); castle(s, 47, m, "polished_blackstone_bricks", "gilded_blackstone", "black_concrete", "soul_lantern", "blackstone", 9, 20, 4, "cone", 6, 2, math.pi / 4, 4)
    s.keep(-32, 24, 13, 24, "polished_blackstone_bricks", "gold_block", "black_concrete", "glowstone", "red_stained_glass"); s.tower(-10, -40, 4, 40, "polished_blackstone_bricks", "gold_block", "black_concrete", "cone", "glowstone"); s.tower(10, -40, 4, 40, "polished_blackstone_bricks", "gold_block", "black_concrete", "cone", "glowstone")
    s.dais(-26, 9, 4, 3, "black_concrete", "gold_block", "red_concrete", "glowstone", 7)
    for x in (-1, 1):
        for z in range(-12, 40, 9): s.lamp(x * 38, z, "polished_blackstone", "soul_lantern", 5); s.tree(x * 33, z + 4, 7, "dark_oak_log", "dark_oak_leaves", 2.6, "cone")
    s.lamps(8, 23, "polished_blackstone", "soul_lantern", 4, 0.39)

@lair("testarossa", 97, 66, "Palácio Carmesim de Testarossa", 60)
def _(s):
    m = octo(s, 48); s.ar = 26; s.base(m, "quartz_bricks", ["smooth_quartz", "quartz_block"], "red_concrete"); s.pattern(26, "smooth_quartz", "red_concrete", "red_nether_brick", 8)
    s.roads(3, "red_concrete", "smooth_quartz"); castle(s, 46, m, "quartz_bricks", "red_nether_brick", "red_concrete", "glowstone", "quartz_block", 10, 22, 8, "cone", 6, 3, math.pi / 8, 4)
    s.keep(-34, 17, 9, 22, "quartz_bricks", "red_nether_brick", "red_concrete", "glowstone", "red_stained_glass"); s.dais(-27, 9, 4, 3, "smooth_quartz", "red_nether_brick", "red_concrete", "glowstone", 8)
    for k, x, z, a in s.around(8, 28.5, math.pi / 8): s.tower(round(x), round(z), 1.6, 15, "quartz_pillar", "red_concrete", "red_concrete", "dome", "glowstone")
    for k, x, z, a in s.around(12, 38, 0.26):
        if min(abs(x), abs(z)) > 6 and z > -22: s.tree(round(x), round(z), 6, "mangrove_log", ("red_wool", {}), 2.6)
    s.lamps(8, 23, "quartz_pillar", "glowstone", 3, 0.39)

@lair("ultima", 97, 62, "Cripta de Ametista de Ultima", 60)
def _(s):
    m = petal(s, 48, 8, 0.06); s.ar = 26; s.base(m, "purpur_block", ["purple_terracotta", "purpur_block", "purple_concrete"], "amethyst_block"); s.pattern(26, "purpur_block", "purple_concrete", "magenta_concrete", 6)
    s.crater(37, 43, 48.5, 13, ["amethyst_block", "purple_terracotta", "calcite", "amethyst_block"], "magenta_concrete", 6, 1.8, 14); s.roads(3, "purpur_pillar", "magenta_concrete")
    for k, x, z, a in s.around(16, 40, math.pi / 16):
        if min(abs(x), abs(z)) > 6: s.fang(x, z, 2.6, 18 + (k * 5) % 13, 8 - 14 * (k % 2), ["amethyst_block", "purple_stained_glass", "amethyst_block"], "sea_lantern", y0=F + 3)
    for k, x, z, a in s.around(8, 32, math.pi / 8):     # tumbas
        x, z = round(x), round(z); s.box(x - 2, F + 1, z - 1, x + 2, F + 2, z + 1, "purpur_block"); s.box(x - 1, F + 3, z, x + 1, F + 3, z, "amethyst_block"); s.box(x, F + 3, z - 1, x, F + 7, z - 1, "purpur_pillar"); s.box(x - 1, F + 6, z - 1, x + 1, F + 6, z - 1, "purpur_pillar")
    s.dais(-32, 9, 5, 4, "purpur_block", "amethyst_block", "magenta_concrete", "sea_lantern", 8)
    for x in (-10, 10): s.fang(x, -37, 3.2, 34, -4, ["amethyst_block", "magenta_stained_glass"], "sea_lantern")
    s.lamps(8, 24, "purpur_pillar", "sea_lantern", 4, 0.39); s.gate(43, 5, 9, "purpur_block", "amethyst_block", "sea_lantern")

@lair("carrera", 97, 62, "Terraço dos Ventos de Carrera", 60)
def _(s):
    m = circle(s, 48); s.ar = 26; s.base(m, "sandstone", ["smooth_sandstone", "yellow_terracotta"], "gold_block"); s.pattern(26, "yellow_terracotta", "smooth_sandstone", "gold_block", 6, swirl=2.0)
    s.stands(30, 44, 2.4, "cut_sandstone", "yellow_concrete", 5); s.roads(3, "gold_block", "chiseled_sandstone")
    for k, x, z, a in s.around(10, 42, math.pi / 10): s.fang(x, z, 2.2, 34 + 5 * (k % 2), 13, ["chiseled_sandstone", "cut_sandstone"], "gold_block", twist=1.3)
    for q, y, r in ((0, 16, 30), (1, 27, 23), (2, 38, 16)): s.ring(F + y, r, 1, "white_stained_glass", "white_concrete", gaps=3 + q, tilt=4 - 3 * q, gem="glowstone", ng=6)   # redemoinhos de vento
    s.dais(-28, 9, 4, 4, "cut_sandstone", "gold_block", "yellow_concrete", "glowstone", 8); s.lamps(8, 24, "chiseled_sandstone", "glowstone", 4, 0.39); s.gate(45, 5, 10, "cut_sandstone", "gold_block", "glowstone")

@lair("rain", 97, 58, "Lago Profundo de Rain", 60)
def _(s):
    m = circle(s, 48); s.ar = 23; s.base(m, "blue_terracotta", ["blue_concrete", "blue_terracotta"], "blue_ice"); s.pattern(23, "light_blue_concrete", "blue_concrete", "packed_ice", 8)
    s.moat(25, 40, "water", "blue_ice", 4); s.roads(3, "packed_ice", "blue_concrete")
    for k, x, z, a in s.around(8, 32.5, math.pi / 8): s.ball(x, F, z, 3.6, ["packed_ice", "blue_terracotta"], 0.45); s.fang(x, z, 1.9, 22 + 6 * (k % 2), 6, ["blue_ice", "packed_ice"], "sea_lantern")
    s.wall(46, 3, 9, "blue_terracotta", "light_blue_concrete", "blue_ice", 6, (0,)); s.gate(46, 5, 10, "blue_concrete", "packed_ice", "sea_lantern")
    for k, x, z, a in s.around(10, 44, math.pi / 10): s.tower(round(x), round(z), 3, 18, "blue_terracotta", "light_blue_concrete", "blue_ice", "shard", "sea_lantern")
    s.dais(-43, 6, 3, 3, "blue_concrete", "packed_ice", "light_blue_concrete", "sea_lantern", 9); s.ring(F + 30, 17, 1, "light_blue_stained_glass", "blue_ice", gem="sea_lantern", ng=8); s.lamps(8, 21, "packed_ice", "sea_lantern", 4, 0.39)

@lair("michael_manas", 97, 78, "Santuário de Michael", 72)
def _(s):
    m = octo(s, 48); s.ar = 27; s.base(m, "quartz_block", ["smooth_quartz", "white_concrete"], "gold_block"); s.pattern(27, "white_concrete", "smooth_quartz", "gold_block", 8)
    s.pools(30, 34, 4, "water", "gold_block", math.pi / 4, 0.7); s.roads(3, "gold_block", "white_concrete")
    for k, x, z, a in s.around(12, 41, math.pi / 12): s.tower(round(x), round(z), 2, 26, "quartz_pillar", "gold_block", "gold_block", "dome", "sea_lantern")
    s.ring(F + 29, 41, 1, "gold_block", "white_concrete", gem="sea_lantern", ng=12); s.ring(F + 50, 13, 1, "gold_block", gem="glowstone", ng=8)
    s.dais(-31, 10, 6, 5, "smooth_quartz", "gold_block", "white_concrete", "sea_lantern", 9); s.wings(-40, F + 20, 27, "quartz_block", "gold_block", feathers=10); s.gate(46, 5, 11, "quartz_pillar", "gold_block", "sea_lantern")
    for x in (-18, 18): s.sword(x, -30, 18, "white_concrete", "gold_block", "quartz_pillar", "sea_lantern")
    s.lamps(8, 25, "quartz_pillar", "sea_lantern", 4, 0.39)

@lair("luminous_valentine", 105, 82, "Catedral de Luminous", 62)
def _(s):
    m = square(s, 52, 16); s.ar = 26; s.base(m, "quartz_bricks", ["smooth_quartz", "quartz_bricks"], "gold_block"); s.pattern(26, "smooth_quartz", "red_terracotta", "gold_block", 12)
    s.roads(4, "red_concrete", "gold_block"); castle(s, 50, m, "quartz_bricks", "gold_block", "red_terracotta", "glowstone", "quartz_block", 10, 22, 8, "cone", 7, 3, math.pi / 8, 3)
    s.keep(-34, 18, 15, 34, "quartz_bricks", "gold_block", "red_terracotta", "glowstone", "red_stained_glass"); s.tower(0, -44, 5, 52, "quartz_bricks", "gold_block", "red_terracotta", "cone", "glowstone")
    s.face(-32, F + 24, 7, lambda dx, dy, d, a: "gold_block" if d > 6 or (abs(math.sin(a * 4)) < 0.2 and d > 1.5) else ("red_stained_glass" if int((a + 3.2) * 4 / math.pi) % 2 else "magenta_stained_glass"))   # rosácea
    s.dais(-26, 9, 4, 3, "smooth_quartz", "gold_block", "red_concrete", "glowstone", 7)
    for x in (-1, 1):
        for z in range(-18, 42, 10):                      # arcobotantes
            s.tower(x * 36, z, 1.8, 18, "quartz_pillar", "gold_block", "gold_block", "cone", "glowstone"); s.line((x * 36, F + 17, z), (x * 47, F + 9, z), "quartz_bricks", 0.8)
    s.lamps(8, 24, "quartz_pillar", "glowstone", 4, 0.39)

@lair("demon_lord_returner", 97, 60, "Ruínas do Senhor Demônio Retornado", 55)
def _(s):
    m = octo(s, 48); s.ar = 26; s.base(m, "deepslate", ["soul_soil", "cracked_deepslate_bricks", "deepslate_bricks", "soul_sand"], "deepslate_bricks"); s.pattern(26, "deepslate_bricks", "cracked_deepslate_bricks", "soul_soil", 8)
    s.roads(3, ["cracked_deepslate_bricks", "soul_soil"], "bone_block"); castle(s, 46, m, ["deepslate_bricks", "cracked_deepslate_bricks"], "deepslate_bricks", "deepslate_tiles", "soul_lantern", "cracked_deepslate_bricks", 12, 26, 8, "crown", 6, 3, math.pi / 8, 4)
    s.keep(-33, 18, 10, 26, ["deepslate_bricks", "cracked_deepslate_bricks"], "polished_deepslate", "deepslate_tiles", "soul_lantern", "soul_soil", True, False, False); s.ruin(F + 5, 0.75)
    s.dais(-26, 9, 4, 3, "deepslate_bricks", "bone_block", "soul_soil", "soul_lantern", 8)
    for k, x, z, a in s.around(6, 34, 0.5): s.line((x, F + 1, z), (x * 0.86, F + 9, z * 0.86), "bone_block", 1.2, 0.8); s.line((x * 0.86, F + 9, z * 0.86), (x * 0.6, F + 12, z * 0.6), "bone_block", 0.8, 0.5)   # costelas
    for k, x, z, a in s.around(9, 38, 0.2):
        if min(abs(x), abs(z)) > 6 and z > -20: s.tree(round(x), round(z), 8, "dark_oak_log", "bone_block", 4, "dead")
    s.lamps(8, 24, "deepslate_bricks", "soul_lantern", 4, 0.39)

@lair("rimuru_ogre_fight", 97, 40, "Clareira da Luta do Ogro", 26)
def _(s):
    m = petal(s, 48, 9, 0.05); s.ar = 25; s.base(m, "dirt", ["grass_block", "grass_block", "moss_block", "coarse_dirt"], "coarse_dirt"); s.pattern(25, "coarse_dirt", "grass_block", "stone_bricks", 0, (0.5, 1.0))
    s.roads(2, ["coarse_dirt", "gravel"], None)
    for k, x, z, a in s.around(26, 41, 0.1):
        if min(abs(x), abs(z)) > 6: s.tree(round(x + s.rng.uniform(-3, 3)), round(z + s.rng.uniform(-3, 3)), 9 + k % 5, "spruce_log", "spruce_leaves", 4.2, "cone" if k % 3 else "round")
    for z in (30, 44, -30):                                # portais torii vermelhos
        for x in (-6, 6): s.box(x, F + 1, z, x, F + 10, z, "red_concrete"); s.box(x, F + 1, z, x, F + 1, z, "black_concrete")
        s.box(-8, F + 11, z, 8, F + 11, z, "red_concrete"); s.box(-9, F + 12, z, 9, F + 12, z, "black_concrete"); s.box(-7, F + 8, z, 7, F + 8, z, "red_concrete")
    for k, x, z, a in s.around(9, 29, 0.35): s.ball(x, F + 1, z, 2.4, ["stone", "mossy_cobblestone"], 0.8)
    s.dais(-38, 7, 4, 2, "stone_bricks", "spruce_planks", "hay_block", "lantern", 5)
    for x in (-17, 17): s.tower(x, -34, 3, 8, "spruce_planks", "spruce_log", "dark_oak_planks", "pagoda", "lantern")
    s.lamps(8, 23, "stone_bricks", "lantern", 2, 0.39)

@lair("taratect_orthocadinaht_kumo", 97, 60, "Ninho de Teias de Kumo", 28)
def _(s):
    m = circle(s, 48); s.ar = 25; s.base(m, "deepslate", ["cobbled_deepslate", "deepslate", "black_concrete"], "polished_deepslate"); s.pattern(25, "cobbled_deepslate", "polished_deepslate", "white_wool", 8, (0.25, 0.5, 0.75, 1.0))
    s.crater(33, 42, 48.5, 27, ["deepslate", "cobbled_deepslate", "blackstone"], "red_nether_brick", 6, 2.4, 10); s.roads(2, "cobbled_deepslate", "white_wool")
    P = []
    for k, x, z, a in s.around(8, 34, math.pi / 8): s.fang(x, z, 2.6, 36, 14, ["deepslate", "blackstone"], "white_wool"); P.append((x * 0.72, F + 30, z * 0.72)); P.append((x * 0.96, F + 12, z * 0.96))
    for i in range(0, 16, 2):                              # teia gigante entre as presas
        j = (i + 2) % 16; s.line(P[i], P[j], "white_wool"); s.line(P[i + 1], P[j + 1], "white_wool"); s.line(P[i], (0, F + 27, 0), "white_wool"); s.line(P[i + 1], P[j], "web")
        for q in (0.35, 0.68): s.line([a + (b - a) * q for a, b in zip((0, F + 27, 0), P[i])], [a + (b - a) * q for a, b in zip((0, F + 27, 0), P[j])], "white_wool")
    for k, x, z, a in s.around(14, 36, 0.2):
        if min(abs(x), abs(z)) > 6: s.ball(x, F + 2, z, 2, ["white_wool", "web"], 1.4)    # casulos
    s.dais(-33, 8, 5, 3, "polished_deepslate", "red_nether_brick", "white_wool", "soul_lantern", 6); s.lamps(8, 23, "polished_deepslate", "soul_lantern", 3, 0.39); s.gate(42, 5, 9, "deepslate", "white_wool", "soul_lantern")

@lair("chronoa", 105, 76, "Relógio Eterno de Chronoa", 70)
def _(s):
    m = circle(s, 52); s.ar = 30; s.base(m, "deepslate", ["deepslate_tiles", "polished_deepslate"], "cut_copper"); s.pattern(30, "polished_deepslate", "deepslate_tiles", "cut_copper", 12, (0.55, 0.8, 1.0))
    s.line((0, F, 0), (0, F, -24), "red_nether_brick", 0.9); s.line((0, F, 0), (15, F, 10), "red_nether_brick", 0.9)   # ponteiros no piso
    s.roads(3, "cut_copper", "deepslate_bricks"); s.stands(36, 46, 2.5, "deepslate_bricks", "cut_copper", 5)
    for k, x, z, a in s.around(12, 47, math.pi / 12 * 0):
        if not (abs(x) < 8 and z > 0): s.tower(round(x), round(z), 2.6, 22 + 4 * (k % 3), "deepslate_bricks", "cut_copper", "copper_block", "cone", "glowstone")
    def clock(dx, dy, d, a):
        if d > 17: return "cut_copper"
        if d > 15.6: return "gold_block"
        if d > 12.5 and abs(math.sin(a * 6)) < 0.13: return "gold_block"
        if abs(dx) <= 0.6 and 0 <= dy < 12 or abs(dx * 0.6 + dy * 0.8) < 0.9 and 0 <= dx * 0.8 - dy * 0.6 < 9: return "red_nether_brick"
        return "glowstone" if d < 1.6 else "quartz_block"
    s.box(-7, F + 1, -46, 7, F + 22, -40, "deepslate_bricks"); s.face(-38, F + 28, 18, clock); s.tower(0, -44, 5, 48, "deepslate_bricks", "cut_copper", "copper_block", "cone", "glowstone")
    s.dais(-31, 9, 5, 3, "deepslate_tiles", "cut_copper", "gold_block", "glowstone", 5); s.ring(F + 44, 20, 1, "copper_block", "gold_block", tilt=4, gem="glowstone", ng=12); s.lamps(12, 27, "deepslate_bricks", "glowstone", 4, 0.26); s.gate(47, 5, 10, "deepslate_bricks", "cut_copper", "glowstone")

@lair("carrion", 105, 62, "Trono Selvagem de Carrion", 50)
def _(s):
    m = petal(s, 52, 7, 0.06); s.ar = 27; s.base(m, "stone", ["moss_block", "grass_block", "mossy_cobblestone"], "mossy_stone_bricks"); s.pattern(27, "mossy_cobblestone", "moss_block", "jungle_planks", 6)
    s.roads(3, "jungle_planks", "mossy_stone_bricks"); s.wall(48, 3, 10, "jungle_log", "mossy_stone_bricks", "jungle_log", 6, (0,)); s.gate(48, 6, 11, "jungle_log", "bone_block", "verdant_froglight")
    for k, x, z, a in s.around(12, 41, 0.2):
        if min(abs(x), abs(z)) > 7 and z > -26: s.tree(round(x), round(z), 13 + k % 4, "jungle_log", "jungle_leaves", 5.4)
    for k, x, z, a in s.around(8, 32, math.pi / 8): s.totem(round(x), round(z), 13, ["jungle_log", "mossy_stone_bricks", "jungle_planks"], "bone_block")
    s.dais(-36, 12, 7, 5, "mossy_stone_bricks", "jungle_planks", "orange_wool", "verdant_froglight", 9)
    def lion(dx, dy, d, a):                                  # cabeça de leão atrás do trono
        if d > 9: return ("orange_terracotta" if int((a + 7) * 9) % 2 else "brown_terracotta") if d < 14 + 2.4 * math.sin(a * 12) else None
        if abs(abs(dx) - 4) <= 2 and 1 <= dy - abs(dx) * 0.4 <= 2.4: return "verdant_froglight"       # olhos oblíquos
        if abs(abs(dx) - 4) <= 2.5 and 2.4 < dy - abs(dx) * 0.4 <= 4: return "brown_terracotta"        # sobrancelha
        if abs(dx) <= 1 and -1 <= dy <= 5 or abs(dx) <= 2 and -2 <= dy < 0: return "orange_terracotta" if dy > 0 else "black_concrete"   # focinho
        if -7 <= dy <= -3 and abs(dx) <= 4: return "bone_block" if abs(dx) in (2, 3) and dy in (-3, -4, -7) or abs(dx) == 3 and dy == -5 else "red_concrete" if dy == -6 and abs(dx) < 2 else "black_concrete"
        return "yellow_terracotta"
    s.box(-6, F + 1, -47, 6, F + 16, -44, "mossy_stone_bricks"); s.face(-43, F + 24, 17, lion)
    for x in (-1, 1): s.line((x * 16, F + 1, -34), (x * 24, F + 14, -30), "bone_block", 2.0, 1.4); s.line((x * 24, F + 14, -30), (x * 18, F + 27, -26), "bone_block", 1.4, 0.5)
    s.lamps(8, 25, "mossy_stone_bricks", "verdant_froglight", 4, 0.39)

@lair("dino", 97, 66, "Terraço Dourado e Negro de Dino", 52)
def _(s):
    m = square(s, 48, 12); s.ar = 26; s.base(m, "black_concrete", ["polished_blackstone", "black_concrete"], "gold_block"); s.pattern(26, "black_concrete", "polished_blackstone", "gold_block", 8, cell=2)
    s.pools(29, 34, 4, "water", "gold_block", math.pi / 4, 0.66); s.roads(3, "gilded_blackstone", "gold_block"); s.stands(38, 44, 2, "polished_blackstone_bricks", "gold_block", 6)
    for x, z in ((-41, -41), (41, -41), (-41, 41), (41, 41), (-43, 0), (43, 0)): s.tower(x, z, 4, 24, "black_concrete", "gold_block", "gold_block", "dome", "glowstone")
    s.dais(-31, 10, 5, 4, "polished_blackstone_bricks", "gold_block", "yellow_terracotta", "glowstone", 7); s.wings(-39, F + 17, 27, "black_concrete", "gold_block", feathers=10); s.gate(46, 5, 10, "black_concrete", "gold_block", "glowstone")
    s.ring(F + 40, 12, 1, "gold_block", gem="glowstone", ng=8); s.lamps(8, 24, "polished_blackstone", "glowstone", 4, 0.39)

@lair("lorde_branco", 97, 66, "Palácio Alvo do Lorde Demoníaco Branco", 48)
def _(s):
    m = octo(s, 48); s.ar = 26; s.base(m, "quartz_block", ["smooth_quartz", "white_concrete"], "quartz_bricks"); s.pattern(26, "smooth_quartz", "quartz_bricks", "end_bricks", 8, cell=2)
    s.roads(3, "white_concrete", "end_bricks"); castle(s, 46, m, "quartz_bricks", "smooth_quartz", "white_concrete", "sea_lantern", "quartz_block", 10, 24, 8, "cone", 6, 3, math.pi / 8, 4)
    s.keep(-33, 18, 9, 24, "quartz_block", "quartz_bricks", "white_concrete", "sea_lantern", "white_stained_glass"); s.dais(-26, 9, 4, 3, "smooth_quartz", "end_bricks", "white_concrete", "sea_lantern", 7)
    for k, x, z, a in s.around(8, 29, math.pi / 8): s.tower(round(x), round(z), 1.6, 16, "quartz_pillar", "smooth_quartz", "white_concrete", "shard", "sea_lantern")
    for k, x, z, a in s.around(12, 38, 0.26):
        if min(abs(x), abs(z)) > 6 and z > -22: s.tree(round(x), round(z), 7, "pale_oak_log", "pale_oak_leaves", 3)
    s.lamps(8, 23, "quartz_pillar", "sea_lantern", 4, 0.39)

@lair("feldway", 97, 72, "Santuário Alado de Feldway", 60)
def _(s):
    m = petal(s, 48, 6, 0.07); s.ar = 27; s.base(m, "quartz_block", ["end_bricks", "quartz_block"], "purpur_block"); s.pattern(27, "end_bricks", "light_blue_concrete", "purpur_block", 6, swirl=0.8)
    s.roads(3, "purpur_block", "gold_block")
    for k, x, z, a in s.around(12, 40, math.pi / 12): s.fang(x, z, 2.2, 30 + 5 * (k % 2), 9, ["purpur_pillar", "quartz_block"], "end_rod")
    for k, x, z, a in s.around(6, 33, math.pi / 6): s.tower(round(x), round(z), 2, 14, "quartz_block", "gold_block", "purpur_block", "shard", "sea_lantern")
    s.dais(-31, 10, 6, 5, "quartz_block", "purpur_block", "light_blue_concrete", "sea_lantern", 8); s.wings(-40, F + 20, 26, "quartz_block", "purpur_block", feathers=9); s.wings(-41, F + 13, 16, "light_blue_concrete", "gold_block", -0.4, 6)
    s.ring(F + 47, 12, 1, "gold_block", "purpur_block", gaps=3, gem="sea_lantern", ng=6); s.lamps(6, 25, "purpur_pillar", "end_rod", 4, 0.5); s.gate(42, 5, 10, "quartz_block", "purpur_block", "sea_lantern")

@lair("zalario", 97, 60, "Pátio do Anjo Guerreiro Zalario", 50)
def _(s):
    m = octo(s, 48); s.ar = 26; s.base(m, "stone_bricks", ["polished_andesite", "stone_bricks"], "gold_block"); s.pattern(26, "light_gray_concrete", "white_terracotta", "gold_block", 4)
    s.roads(3, "white_terracotta", "gold_block"); castle(s, 46, m, "stone_bricks", "white_terracotta", "blue_concrete", "lantern", "polished_andesite", 10, 20, 8, "cone", 6, 3, math.pi / 8, 4)
    for k, x, z, a in s.around(8, 34, math.pi / 8): s.sword(round(x), round(z), 12 + 3 * (k % 2), "iron_block", "gold_block", "stripped_dark_oak_log", "sea_lantern")   # espadas dos caídos
    s.dais(-31, 9, 5, 4, "polished_andesite", "gold_block", "white_terracotta", "lantern", 7); s.wings(-39, F + 16, 23, "white_terracotta", "gold_block"); s.lamps(8, 24, "stone_bricks", "lantern", 4, 0.39)

@lair("beretta", 97, 60, "Forja do Golem Beretta", 46)
def _(s):
    m = square(s, 48, 8); s.ar = 26; s.base(m, "smooth_stone", ["polished_andesite", "smooth_stone"], "copper_block"); s.pattern(26, "smooth_stone", "iron_block", "cut_copper", 8, cell=2)
    s.pools(28, 33, 4, "lava", "iron_block", math.pi / 4, 0.7); s.roads(3, "cut_copper", "iron_block")
    s.wall(47, 3, 9, "polished_andesite", "copper_block", "iron_block", 6, (0,), ringmask(s, m, 3)); s.gate(46, 6, 10, "iron_block", "copper_block", "redstone_lamp")
    for x, z in ((-39, -39), (39, -39), (-39, 39), (39, 39)):    # chaminés
        s.tower(x, z, 5, 26, "polished_andesite", "copper_block", "iron_block", "crown", "shroomlight"); s.disc(x, z, 3, F + 27, "magma")
    s.box(-20, F + 1, -46, 20, F + 16, -36, "polished_andesite"); s.box(-21, F + 16, -47, 21, F + 17, -35, "copper_block")
    for x in (-13, 0, 13): s.box(x - 4, F + 2, -36, x + 4, F + 11, -35, "iron_block"); s.box(x - 3, F + 3, -35, x + 3, F + 9, -35, "shroomlight"); s.box(x - 3, F + 3, -34, x + 3, F + 9, -34, "orange_stained_glass"); s.tower(x, -41, 3, 28, "smooth_stone", "cut_copper", "iron_block", "crown", "shroomlight")   # fornalhas
    s.dais(-28, 8, 4, 2, "smooth_stone", "cut_copper", "iron_block", "shroomlight", 5)
    for x in (-1, 1): s.box(x * 22, F + 1, -26, x * 27, F + 3, -21, "iron_block"); s.box(x * 23, F + 4, -25, x * 26, F + 5, -22, "smooth_stone"); s.box(x * 20, F + 6, -26, x * 29, F + 8, -21, "iron_block")   # bigornas
    s.lamps(8, 23, "iron_block", "shroomlight", 4, 0.39)


# ==================================================================================== gravação
def nbt_str(v): b = v.encode(); return struct.pack("<H", len(b)) + b
def tile_nbt(sub, pal):
    """ladrilho [x, y, z] (int32, -1 = structure_void) -> bytes .mcstructure"""
    w, h, d = sub.shape; used = np.unique(sub[sub >= 0]); lut = np.full(len(pal) + 1, -1, np.int32); lut[used] = np.arange(len(used))
    flat = np.where(sub >= 0, lut[np.maximum(sub, 0)], -1).astype("<i4").tobytes(); n = w * h * d; neg = b"\xff\xff\xff\xff" * n
    ent = []
    for i in used:
        nm, st = pal[i]
        ent.append([("name", (8, nm)), ("states", (10, [(k, (1, 1 if v else 0)) if t == "bool" else (k, (3, int(v))) if t == "int" else (k, (8, str(v))) for k, t, v in st])), ("version", (3, VERSION))])
    def tag(t, name): return bytes([t]) + nbt_str(name)
    def payload(t, v): o = []; tnbt._wp(o, t, v); return b"".join(o)
    li = lambda raw: b"\x03" + struct.pack("<i", n) + raw
    return b"".join([tag(10, ""), tag(3, "format_version"), struct.pack("<i", 1), tag(9, "size"), payload(9, (3, [w, h, d])), tag(10, "structure"),
                     tag(9, "block_indices"), b"\x09", struct.pack("<i", 2), li(flat), li(neg), tag(9, "entities"), payload(9, (10, [])),
                     tag(10, "palette"), payload(10, [("default", (10, [("block_palette", (9, (10, ent))), ("block_position_data", (10, []))]))]), b"\x00",
                     tag(9, "structure_world_origin"), payload(9, (3, [0, 0, 0])), b"\x00"])

GROUND = "grass|dirt|sand|gravel|stone|podzol|mycelium|snow|moss|mud|clay|terracotta|andesite|diorite|granite|deepslate|tuff"
def build(key):
    fn, W, H, name, lvl = D[key]; s = Lair(W, H, sum(ord(c) * (i + 7) for i, c in enumerate(key))); s.ar = 26; fn(s)
    # baús: dois ao lado do trono e dois junto ao portão
    c = s.c; tier = 3 if lvl >= 45 else 2
    solid = lambda x, y, z: s.V[x + c, y, z + c] >= 0
    for x, z in ((-7, -s.ar + 2), (7, -s.ar + 2), (-9, s.ar + 3), (9, s.ar + 3)):
        y = F + 1
        while y < F + 12 and solid(x, y, z): y += 1
        s.chest(x, y, z, tier)
    top = int(np.max(np.nonzero((s.V >= 0).any(axis=(0, 2)))[0])) + 1
    s.V = s.V[:, :top, :]
    # nascimento do chefe (entre o centro e o trono) e entrada (portão sul): chão firme + espaço livre
    def free(x, z, h): return s.V[x + c, F, z + c] >= 0 and (s.V[x + c - 1:x + c + 2, F + 1:F + 1 + h, z + c - 1:z + c + 2] < 0).all()
    sp = next(z for z in range(-8, 9) if free(0, z, 12)); en = next(z for z in range(s.ar + 4, s.ar - 14, -1) if free(0, z, 4))
    # faixas de limpeza (z de 8 em 8): [z0, dz, x0, dx]
    clear = []
    for z in range(0, W, 8):
        xs = np.nonzero(s.mask[:, z:z + 8].any(axis=1))[0]
        if len(xs): clear.append([z, min(8, W - z), int(xs[0]), int(xs[-1] - xs[0] + 1)])
    return s, {"id": f"etheria:lair_{key}", "name": name, "boss": None, "lvl": lvl, "size": [W, top, W], "floor": F, "spawn": [c, F + 1, sp + c], "entry": [c, F + 1, en + c],
               "clear": clear, "clearH": CLEAR, "chests": s.chests, "mobs": [], "w": 0, "manual": True, "rare": True, "lair": key, "flat": 16, "sep": 60, "ground": GROUND}

def tiles(key, s):
    V = s.V; W = s.W; liq = {i for i, (n, _) in enumerate(s.pal) if n in ("minecraft:water", "minecraft:lava")}; dry, wet, files = [], [], {}
    for i in range((W + T - 1) // T):
        for j in range((W + T - 1) // T):
            sub = V[i * T:(i + 1) * T, :, j * T:(j + 1) * T]; ys = np.nonzero((sub >= 0).any(axis=(0, 2)))[0]
            if not len(ys): continue
            sub = sub[:, :int(ys[-1]) + 1, :]; tid = f"{key}_{i}_{j}"; files[tid] = tile_nbt(sub, s.pal)
            (wet if liq and np.isin(sub, list(liq)).any() else dry).append([f"etheria_l:{tid}", i * T, j * T])
    return files, [[t] for t in dry] + ([wet] if wet else [])      # líquidos por último e juntos: nunca escorrem para um vizinho ainda vazio

def main():
    a = sys.argv; only = a[a.index("--only") + 1].split(",") if "--only" in a else None; prev = a[a.index("--preview") + 1] if "--preview" in a else None
    arenas = json.loads(open(os.path.join(BP, "scripts/data/arenas.gen.js"), encoding="utf8").read().split("export const ARENAS = ")[1].split(";\nexport")[0])
    miss = sorted(set(arenas) - set(D)); extra = sorted(set(D) - set(arenas)); assert not miss and not extra, (miss, extra)
    reg, tl, keep, ch, errs, tot = {}, {}, set(), 0, [], 0
    for key in D:
        if only and key not in only: continue
        s, d = build(key); d["boss"] = "etheria:" + arenas[key]["entity"]; files, steps = tiles(key, s); reg["lair_" + key] = d; tl[d["id"]] = {"size": d["size"], "steps": steps}
        for tid, b in files.items():
            fp = os.path.join(OUT, tid + ".mcstructure"); keep.add(tid + ".mcstructure"); tot += len(b)
            same = os.path.exists(fp) and open(fp, "rb").read() == b
            if "--check" in a:
                if not same: errs.append(tid)
            elif not same: os.makedirs(OUT, exist_ok=True); open(fp, "wb").write(b); ch += 1
        if prev: preview(key, s, prev)
    if only: print("prévia:", list(reg)); return 0
    if "--check" not in a:
        for f in os.listdir(OUT):
            if f not in keep: os.remove(os.path.join(OUT, f)); ch += 1
        js = ("// GERADO por tools/lairs.py (8.32): covis dos chefes (LAIRS, mesmo formato do registro do worldgen) e seus ladrilhos (LAIR_TILES, structures/etheria_l).\n"
              f"export const LAIRS = {json.dumps(reg, ensure_ascii=False, separators=(',', ':'))};\nexport const LAIR_TILES = {json.dumps(tl, separators=(',', ':'))};\n")
        if not os.path.exists(DATA) or open(DATA, encoding="utf8").read() != js: open(DATA, "w", encoding="utf8").write(js); ch += 1
    print(f"covis: {len(reg)}, {len(keep)} ladrilhos, {tot / 1e6:.1f} MB, {ch} arquivo(s) alterado(s), erros: {errs}")
    return 1 if errs else 0

# ------------------------------------------------------------------------------------ prévia (isométrica; não é captura do jogo)
COL = {"cobblestone": (122, 122, 122), "mossy_cobblestone": (105, 122, 92), "dirt": (130, 92, 62), "coarse_dirt": (112, 80, 54), "grass_block": (98, 160, 66), "moss_block": (88, 122, 46), "gravel": (134, 128, 126), "hay_block": (206, 172, 44),
       "spruce_log": (62, 42, 24), "spruce_planks": (116, 86, 50), "stripped_spruce_log": (134, 104, 62), "lantern": (255, 208, 110), "soul_lantern": (120, 230, 240), "bone_block": (226, 220, 196), "blackstone": (44, 38, 48), "basalt": (82, 82, 88),
       "netherrack": (112, 42, 42), "magma": (222, 98, 24), "lava": (255, 128, 20), "water": (46, 96, 214), "shroomlight": (255, 168, 80), "polished_blackstone": (56, 50, 60), "polished_blackstone_bricks": (50, 44, 54), "gilded_blackstone": (110, 86, 40),
       "nether_brick": (48, 24, 28), "red_nether_brick": (104, 14, 18), "nether_wart_block": (130, 6, 8), "crimson_nylium": (142, 32, 34), "crimson_planks": (112, 50, 76), "crimson_stem": (104, 30, 54), "obsidian": (28, 18, 46), "crying_obsidian": (66, 16, 122),
       "end_stone": (222, 224, 166), "end_bricks": (222, 226, 172), "end_rod": (250, 240, 250), "purpur_block": (172, 126, 172), "purpur_pillar": (178, 134, 178), "amethyst_block": (146, 104, 204), "calcite": (226, 228, 224), "glowstone": (255, 222, 130),
       "sea_lantern": (206, 238, 232), "redstone_lamp": (190, 110, 60), "verdant_froglight": (226, 246, 210), "deepslate": (82, 82, 88), "deepslate_bricks": (74, 74, 78), "cracked_deepslate_bricks": (62, 62, 66), "deepslate_tiles": (56, 56, 60),
       "polished_deepslate": (76, 76, 80), "cobbled_deepslate": (78, 78, 82), "prismarine": (100, 160, 150), "prismarine_bricks": (100, 174, 160), "dark_prismarine": (52, 94, 78), "quartz_block": (238, 232, 224), "smooth_quartz": (240, 236, 228),
       "quartz_bricks": (232, 226, 216), "quartz_pillar": (234, 228, 218), "chiseled_quartz_block": (230, 222, 208), "gold_block": (248, 210, 62), "iron_block": (222, 222, 222), "copper_block": (194, 108, 80), "cut_copper": (192, 106, 80),
       "weathered_cut_copper": (110, 146, 108), "oxidized_cut_copper": (80, 156, 128), "packed_ice": (142, 180, 250), "blue_ice": (116, 166, 252), "snow": (248, 254, 254), "slime": (112, 192, 92), "sandstone": (218, 206, 158), "cut_sandstone": (220, 208, 162),
       "smooth_sandstone": (222, 212, 168), "chiseled_sandstone": (214, 202, 154), "cherry_log": (54, 32, 42), "cherry_planks": (226, 180, 172), "cherry_leaves": (244, 172, 204), "spruce_leaves": (58, 96, 58), "jungle_leaves": (52, 142, 24),
       "dark_oak_leaves": (44, 88, 28), "pale_oak_leaves": (150, 160, 146), "pale_oak_log": (92, 84, 82), "dark_oak_log": (60, 46, 26), "dark_oak_planks": (66, 42, 20), "stripped_dark_oak_log": (72, 56, 36), "mangrove_log": (84, 60, 44),
       "jungle_log": (86, 68, 26), "jungle_planks": (160, 114, 80), "stone": (126, 126, 126), "stone_bricks": (122, 122, 122), "mossy_stone_bricks": (114, 120, 104), "smooth_stone": (160, 160, 160), "polished_andesite": (132, 136, 134),
       "soul_soil": (76, 58, 46), "soul_sand": (82, 62, 50), "web": (236, 240, 242), "chest": (170, 112, 40), "white_terracotta": (210, 178, 162)}
DYE = {"white": (234, 236, 236), "red": (164, 34, 34), "blue": (46, 48, 146), "light_blue": (44, 142, 204), "black": (16, 18, 22), "yellow": (240, 180, 30), "purple": (104, 34, 160), "magenta": (174, 52, 164), "pink": (218, 106, 148),
       "orange": (226, 102, 8), "cyan": (24, 122, 140), "light_gray": (128, 128, 118), "brown": (98, 60, 34)}
def colour(n):
    n = n.split(":")[1]
    if n in COL: return COL[n]
    for k in sorted(DYE, key=len, reverse=True):
        if n.startswith(k + "_"):
            c = DYE[k]
            return tuple(int(v * 0.72 + q * 0.28) for v, q in zip(c, (150, 96, 66))) if "terracotta" in n else tuple(int(v * 0.8 + 50) for v in c) if "glass" in n else c
    return (255, 0, 255)

def render(V, pal, px=7):
    """isométrica por varredura de colunas do fundo para a frente (numpy + PIL)"""
    from PIL import Image, ImageDraw
    W, H, Dp = V.shape; cw, chh = px * 0.866, px * 0.5
    im = Image.new("RGB", (int((W + Dp) * cw) + 8, int((W + Dp) * chh + H * px) + 8), (20, 24, 36)); dr = ImageDraw.Draw(im); ox, oy = Dp * cw + 4, H * px + 4
    S = V >= 0; P3 = np.pad(S, ((0, 1), (0, 1), (0, 1))); vis = S & (~P3[1:, :-1, :-1] | ~P3[:-1, 1:, :-1] | ~P3[:-1, :-1, 1:])
    # sombra suave: quanto mais fundo (vizinhança cheia acima), mais escuro
    occ = np.cumsum(S[:, ::-1, :], axis=1)[:, ::-1, :]; cols = [colour(n) for n, _ in pal]
    xs, ys, zs = np.nonzero(vis); order = np.lexsort((ys, xs + zs)); P = lambda x, y, z: (ox + (x - z) * cw, oy + (x + z) * chh - y * px)
    for k in order:
        x, y, z = int(xs[k]), int(ys[k]), int(zs[k]); c = cols[V[x, y, z]]; j = 1 + 0.05 * (((x * 7 + y * 13 + z * 5) % 5) - 2) / 2
        lit = y / H * 0.18 + 0.86; sh = lambda f: tuple(min(255, int(v * f * j * lit)) for v in c)
        if not P3[x, y + 1, z]: dr.polygon([P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], fill=sh(1.08))
        if not P3[x + 1, y, z]: dr.polygon([P(x + 1, y, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1)], fill=sh(0.66))
        if not P3[x, y, z + 1]: dr.polygon([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], fill=sh(0.84))
    return im
def preview(key, s, out):
    os.makedirs(out, exist_ok=True); im = render(s.V, s.pal); im.save(os.path.join(out, key + ".png")); print("  prévia", key, s.V.shape)

if __name__ == "__main__": sys.exit(main())
