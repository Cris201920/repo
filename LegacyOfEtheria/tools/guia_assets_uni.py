# 8.31: corpos 3D das habilidades ÚNICAS (systems/unicasfx.js) e da lâmina crescente dos cortes de aura (cut_*: gold Corte de Aura, ogre Canhão-Espada Ogro, space Separação Absoluta). Executado dentro de tools/guia_assets.py (mesmas funções de malha e textura).
#   scythe foice gigante que ceifa em arco | rifle arma mágica com luneta e anéis | shield escudo-torre abaulado (dourado / espelho) | banner estandarte de pano que ondula
#   maw mandíbulas que se fecham | phantom vulto humano (azul: ilusão, dourado: aura divina, sombrio: Lorde Demônio com chifres e capa)
VA = lambda *a: np.array(a, float)
def box(M, b, x0, x1, y0, y1, z0, z1, uv, k=1.0):
    """caixa com a face da frente (-z) reduzida por k (chanfro)"""
    f = lambda a, c, q: (a + c) / 2 + (q - (a + c) / 2) * k; c = lambda x, y, z: VA(f(x0, x1, x) if z == z0 else x, f(y0, y1, y) if z == z0 else y, z); u0, v0, u1, v1 = uv; U = [(u0, v1), (u0, v0), (u1, v0), (u1, v1)]
    for F in (((x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z0)), ((x0, y0, z1), (x0, y1, z1), (x1, y1, z1), (x1, y0, z1)), ((x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)), ((x1, y0, z1), (x1, y1, z1), (x1, y1, z0), (x1, y0, z0)), ((x0, y1, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1)), ((x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0))): M.quad(b, [c(*p)[[0, 1, 2]] for p in F][::-1], U[::-1])
def m_scythe():
    M = Mesh(); M.bone("tilt"); b = M.bone("swing", "tilt"); pts = [VA(0, 0, 8), VA(.5, 0, 0), VA(-.3, 0, -14), VA(.4, 0, -28), VA(0, 0, -40), VA(0, 0, -45)]; tube(M, b, pts, [.5, 1.15, 1.0, 1.05, 1.5, .4], 7, (0, 0, .24, 1))
    for z in (-36, -40): tube(M, b, [VA(0, 0, z + 1), VA(0, 0, z), VA(0, 0, z - 1)], [1.3, 2.3, 1.3], 8, (.02, .4, .24, .5))
    n = 14; prev = None   # lâmina: espinha grossa por fora, fio fino por dentro, ponta voltada para quem maneja
    for i in range(n + 1):
        t = i / n; a = t * 1.72; c = VA(math.sin(a) * 33, 0, -41 + (1 - math.cos(a)) * 21); d = unit((math.cos(a) * 33, 0, math.sin(a) * 21)); o = VA(d[2], 0, -d[0]); w = 9.5 * (1 - t) ** .62 + .02; th = 1.25 * (1 - t) + .05
        q = (c + o * w * .38, c + o * w * .2 + VA(0, th, 0), c - o * w * .62, c + o * w * .2 - VA(0, th, 0))
        if prev is not None:
            v0, v1 = (i - 1) / n, t; U = [.98, .8, .52]
            for j, (p0, p1, u0, u1) in enumerate(((0, 1, U[2], U[1]), (1, 2, U[1], U[0]), (2, 3, U[0], U[1]), (3, 0, U[1], U[2]))): M.quad(b, [prev[p0], q[p0], q[p1], prev[p1]], [(u0, v0), (u0, v1), (u1, v1), (u1, v0)], two=True)
        prev = q
    rs = R(3); spike(M, b, (-1, 0, -41), (-1, .05, -.35), 9, 1.9, 5, rs, (.5, .5, .24), .8); spike(M, b, (0, 0, -44), (0, 0, -1), 7, 1.4, 5, rs, (.5, .5, .24)); return M, 40
def m_rifle():
    M = Mesh(); b = M.bone("kick"); box(M, b, -1.3, 1.3, -1.8, 1.9, -6, 4, (0, .5, .48, .74)); box(M, b, -1.1, 1.1, -3.4, 1.1, 4, 13, (0, .5, .48, .74), .8); box(M, b, -.8, .8, -6.6, -1.6, .2, 2.6, (0, .5, .48, .74)); box(M, b, -.7, .7, -5.2, -1.6, -4.6, -2.6, (.52, .5, .98, .74))
    tube(M, b, [VA(0, .4, -5), VA(0, .4, -8), VA(0, .4, -24), VA(0, .4, -25), VA(0, .4, -29), VA(0, .4, -29.4)], [1.5, 1.05, .9, 1.55, 1.35, .5], 8, (0, .02, .48, .48)); tube(M, b, [VA(0, 3.6, 2.6), VA(0, 3.6, 2.2), VA(0, 3.6, -.5), VA(0, 3.6, -3.4), VA(0, 3.6, -4.2)], [.9, 1.35, .95, 1.5, 1.2], 8, (0, .02, .48, .48)); box(M, b, -.4, .4, 1.8, 3, -2, 0, (0, .5, .48, .74))
    M.quad(b, [VA(1, 4.6, -4.1), VA(1, 2.6, -4.1), VA(-1, 2.6, -4.1), VA(-1, 4.6, -4.1)], [(.55, .55), (.55, .7), (.95, .7), (.95, .55)], two=True)
    for i, z in enumerate((-11, -15.5, -20)):
        g = M.bone(f"r{i}", b, (0, .4, z)); r = 3.5 - i * .5; k = 16
        for j in range(k):
            a0, a1 = j / k * 2 * math.pi, (j + 1) / k * 2 * math.pi
            if j % 4 == 3: continue
            P = [VA(math.cos(a) * q, .4 + math.sin(a) * q, z) for a, q in ((a0, r), (a0, r * 1.22), (a1, r * 1.22), (a1, r))]; M.quad(g, P, [(.52, .02), (.52, .2), (.98, .2), (.98, .02)], two=True)
    return M, 20
def m_shield():
    M = Mesh(); M.bone("tilt"); b = M.bone("plate", "tilt", (0, 21, 0)); nx, ny = 8, 12
    hw = lambda t: 11.5 * (1 - max(0, (.42 - t) / .42) ** 1.9) * (1 - .10 * max(0, (t - .82) / .18) ** 2) + .15; F = lambda s, t, q=0.0: VA(s * hw(t), 1 + 40 * t + (2.2 * (1 - s * s) * max(0, (t - .85) / .15)), -4.2 * math.sqrt(max(0, 1 - s * s * .85)) + q)
    for i in range(nx):
        for j in range(ny):
            s0, s1, t0, t1 = -1 + 2 * i / nx, -1 + 2 * (i + 1) / nx, j / ny, (j + 1) / ny; uv = lambda s, t: (.5 - s * .5, 1 - t)
            for q, two in ((0, 0), (1.3, 1)):
                P = [F(s1, t0, q), F(s1, t1, q), F(s0, t1, q), F(s0, t0, q)]; U = [uv(s1, t0), uv(s1, t1), uv(s0, t1), uv(s0, t0)]; M.quad(b, P[::-1] if two else P, U[::-1] if two else U)
    rim = [F(-1, t / 20, .6) for t in range(21)] + [F(s / 6 - 1, 1, .6) for s in range(1, 12)] + [F(1, 1 - t / 20, .6) for t in range(21)]; tube(M, b, rim, [.95] * len(rim), 6, (.02, .0, .1, 1)); rs = R(8)
    for a in range(8): q = a * math.pi / 4; spike(M, b, (0, 24, -4.2), (math.cos(q) * .9, math.sin(q) * .9, -.5), 7.5 if a % 2 == 0 else 4.2, 1.5, 4, rs, (.42, .4, .16), 0, 2)
    return M, 20
def m_banner():
    M = Mesh(); tube(M, "root", [VA(0, -1, 0), VA(0, 1, 0), VA(0, 54, 0), VA(0, 55, 0), VA(0, 57, 0), VA(0, 63, 0)], [1.3, .95, .85, 1.7, 1.5, .02], 7, (0, .78, .24, 1)); p = "root"; n = 8; L = 34.0 / n
    for i in range(n):
        b = M.bone(f"c{i}", p, (i * L, 40, 0)); x0, x1 = i * L, (i + 1) * L; u0, u1 = i / n, (i + 1) / n; cut = lambda u: 0 if u < .74 else (u - .74) / .26 * 9
        for j in range(5):
            y = lambda k, u: 53 - k / 5 * 25; yo = lambda k, u: y(k, u) + (0 if u < .74 else (1 if k < 2.5 else -1) * (u - .74) / .26 * 0) ; w = lambda k, u: (x0 if u == u0 else x1) - (cut(u) * (1 - abs(k - 2.5) / 2.5) if u == u1 else (cut(u) * (1 - abs(k - 2.5) / 2.5)))
            P = [VA(w(j, u0), yo(j, u0), 0), VA(w(j + 1, u0), yo(j + 1, u0), 0), VA(w(j + 1, u1), yo(j + 1, u1), 0), VA(w(j, u1), yo(j, u1), 0)]; M.quad(b, P, [(u0, j / 5 * .74), (u0, (j + 1) / 5 * .74), (u1, (j + 1) / 5 * .74), (u1, j / 5 * .74)], two=True)
        p = b
    return M, 60
def m_maw():
    M, rs = Mesh(), R(14)
    for nm, sg in (("up", 1), ("low", -1)):
        b = M.bone(nm, "root", (0, 8, 15)); k = 13; arc = lambda q, y: [VA(math.cos(math.pi * (1 + i / k)) * 15 * q, 8 + sg * y, 12 + math.sin(math.pi * (1 + i / k)) * 27 * q) for i in range(k + 1)]
        L = [arc(1.0, .6), arc(1.12, 5), arc(.95, 10.5), arc(.55, 13.5), arc(.02, 14.5)]
        for r, (A, B) in enumerate(zip(L, L[1:])):
            for i in range(k): P = [A[i], B[i], B[i + 1], A[i + 1]]; M.quad(b, P if sg > 0 else P[::-1], [(i / k, .5 + r / 8), (i / k, .5 + (r + 1) / 8), ((i + 1) / k, .5 + (r + 1) / 8), ((i + 1) / k, .5 + r / 8)], two=True)
        for i in range(k):
            p = (L[0][i] + L[0][i + 1]) / 2; big = 1.5 if i in (4, 8) else 1; spike(M, b, p + VA(0, sg * 1.5, 0), (-(p[0]) * .012, -sg, .10), (7.5 + rs.rand() * 2) * big, 1.7 * big ** .5, 5, rs, (0, 0, .25), .5, 3, .05, False)
    for q in (-1, 1): spike(M, "up", (q * 6.4, 18.2, -4), (q * .5, .5, -.6), 7, 1.9, 5, rs, (.5, 0, .45), 0, 2)
    return M, 20
def m_phantom():
    """vulto humano de malha contínua: cabeça, tronco com cintura, braços e pernas com volume de músculo"""
    M = Mesh(); M.bone("body", "root", (0, 12, 0)); M.bone("head", "body", (0, 24, 0)); el = lambda b, L, uv: _ell(M, b, L, uv)
    _ell(M, "head", [(0, 24, .2, .2, 0), (0, 24.2, 1.7, 1.7, 0), (0, 25.6, 2.5, 2.7, -.2), (0, 28, 3.1, 3.4, 0), (0, 30.4, 2.9, 3.2, .2), (0, 32, 1.7, 1.9, .3), (0, 32.6, .05, .05, .3)], (0, 0, 1, .2)); _ell(M, "body", [(0, 11, 2.6, 1.8, 0), (0, 12.5, 3.7, 2.2, 0), (0, 16, 3.1, 1.8, 0), (0, 19.5, 4.3, 2.4, 0), (0, 22.3, 4.8, 2.3, 0), (0, 23.8, 2.8, 1.7, 0), (0, 25, 1.5, 1.4, 0)], (0, .2, 1, .55))
    for nm, q in (("L", 1), ("R", -1)):
        a = M.bone("arm" + nm, "body", (q * 5, 22.5, 0)); _ell(M, a, [(q * 5.4, 23.6, .2, .2, 0), (q * 5.5, 22.7, 1.7, 1.7, 0), (q * 6.2, 19.5, 1.5, 1.5, 0), (q * 6.6, 16.8, 1.1, 1.1, 0), (q * 6.9, 14.6, 1.3, 1.3, -.2), (q * 7.2, 11.8, .9, .9, -.5), (q * 7.2, 9.8, 1.1, .7, -.7), (q * 7.1, 8.6, .1, .1, -.7)], (0, .2, 1, .6))
        l = M.bone("leg" + nm, "root", (q * 2, 12, 0)); _ell(M, l, [(q * 1.9, 12.6, 2.0, 2.0, 0), (q * 2.1, 9.5, 2.0, 2.1, 0), (q * 2.2, 6.3, 1.4, 1.5, 0), (q * 2.3, 4.2, 1.5, 1.7, .2), (q * 2.4, 1.4, .95, 1.0, .1), (q * 2.4, .5, 1.1, 1.9, -.8), (q * 2.4, 0, 1.0, 1.8, -.8)], (0, .5, 1, 1))
    return M, 40
def _ell(M, b, L, uv, k=14):
    prev = None; n = len(L)
    for i, (x, y, rx, rz, dz) in enumerate(L):
        cur = [VA(x + math.cos(-j / k * 2 * math.pi) * rx, y, dz + math.sin(-j / k * 2 * math.pi) * rz) for j in range(k)]
        if prev is not None:
            A, B = (prev, cur) if y > L[i - 1][1] else (cur, prev); v = (uv[3] - (uv[3] - uv[1]) * (i - 1) / (n - 1), uv[3] - (uv[3] - uv[1]) * i / (n - 1)); v = v if y > L[i - 1][1] else v[::-1]; M.ring(b, A, B, uv[0], uv[2], v[0], v[1])
        prev = cur
def m_phantomd():
    """o mesmo vulto com chifres, capa e garras (Haki de Lorde Demônio)"""
    M, vis = m_phantom(); rs = R(6)
    for q in (-1, 1):
        prev = VA(q * 2.4, 30.8, -.4); pts = [prev, VA(q * 5, 32.6, -.2), VA(q * 7.2, 35.6, .4), VA(q * 7, 39.4, .4), VA(q * 5.6, 42, -.6)]; tube(M, "head", pts, [1.25, 1.1, .85, .5, .02], 6, (0, 0, .5, .2)); [spike(M, f"arm{'L' if q > 0 else 'R'}", (q * (6.4 + i * .8), 9.4, -.7), (q * (i - .8) * .25, -1, -.2), 3.4, .5, 4, rs, (0, 0, .3), 0, 2) for i in range(3)]; spike(M, "body", (q * 5.6, 23.4, .3), (q * .9, .8, .2), 7, 1.5, 5, rs, (0, 0, .4), 0, 2)
    n = 6; pv = None; bone = "body"
    for s in range(n + 1):
        t = s / n; w = 5 + 9 * t; y = 23.5 - 23 * t; cur = [VA(-w + 2 * w * i / 8, y + (1.6 * math.sin(i * 2.7) if s == n else 0), 2.2 + 4.5 * t + 1.3 * math.cos(i * 1.57) * t) for i in range(9)]
        if pv is not None: b = M.bone(f"cape{s}", bone, (0, 23.5 - 23 * (s - 1) / n, 2.2 + 4.5 * (s - 1) / n)); bone = b; [M.quad(b, [pv[i], cur[i], cur[i + 1], pv[i + 1]], [(i / 8, .4 + .6 * (s - 1) / n), (i / 8, .4 + .6 * t), ((i + 1) / 8, .4 + .6 * t), ((i + 1) / 8, .4 + .6 * (s - 1) / n)], two=True) for i in range(8)]
        pv = cur
    return M, 60
def m_phantomg():
    """o vulto com halo, asas de luz abertas e ombreiras (força divina)"""
    M, vis = m_phantom(); rs = R(9); tube(M, "head", [VA(math.cos(a) * 4.6, 36.2, math.sin(a) * 4.6 + 1) for a in np.linspace(0, 2 * math.pi, 21)], [.42] * 21, 5, (0, 0, .4, .05))
    for q in (-1, 1):
        w = M.bone("wing" + ("L" if q > 0 else "R"), "body", (q * 1.6, 21.5, 2.2))
        for i in range(9):
            a = 1.22 - i * .235; L = [15, 20, 23.5, 25, 24, 21, 17, 13, 9][i]; b = VA(q * (1.8 + i * .12), 21.8 - i * .5, 2.6 + i * .06); d = VA(q * math.cos(a), math.sin(a), .16 + .02 * i); s = unit(np.cross(d, VA(0, 0, 1))); tip = b + d * L; n = 4; pv = None
            for k in range(n + 1):
                t = k / n; c = b + d * (L * t) + VA(0, -2.4 * t * t, 0); wd = 1.75 * math.sin(math.pi * min(1, .22 + t * .78)) ** .8 + .03; cur = (c - s * wd, c + VA(0, 0, -.35 * (1 - t)), c + s * wd)
                if pv is not None:
                    for x, y, u0, u1 in ((0, 1, 0, .5), (1, 2, .5, 1)): M.quad(w, [pv[x], cur[x], cur[y], pv[y]], [(u0, (k - 1) / n * .55), (u0, t * .55), (u1, t * .55), (u1, (k - 1) / n * .55)], two=True)
                pv = cur
        spike(M, "body", (q * 5.2, 23.2, 0), (q, .55, 0), 4.6, 2.0, 6, rs, (0, 0, .4), 0, 2)
    return M, 60
def m_crescent():
    """lâmina de aura em meia-lua, no plano xz, ápice em -z (raio 16 px = 1 bloco): corpo com nervura e fio branco por fora, chama de aura e dois rastros por dentro"""
    M = Mesh(); M.bone("roll"); K = 30
    def arc(b, R, W, A, th, u0, u1, z=0.0, y=0.0, cz=11.0):
        prev = None
        for i in range(K + 1):
            t = i / K; a = (t * 2 - 1) * A; k = max(0.0, 1 - (t * 2 - 1) ** 2) ** .72; d = VA(math.sin(a), 0, -math.cos(a)); c = VA(0, y, z + cz); w = W * k; h = th * k
            q = (c + d * R, c + d * (R - w * .3) + VA(0, h, 0), c + d * (R - w), c + d * (R - w * .3) - VA(0, h, 0)); um = u0 + (u1 - u0) * .3
            if prev is not None:
                v0, v1 = (i - 1) / K * 2, t * 2; v0, v1 = (v0 % 1, v1 % 1 or 1.0)
                for m, n, ua, ub in ((0, 1, u0, um), (1, 2, um, u1), (2, 3, u1, um), (3, 0, um, u0)): M.quad(b, [prev[n], q[n], q[m], prev[m]], [(ub, v0), (ub, v1), (ua, v1), (ua, v0)], None, two=(m in (1, 2)))
            prev = q
    arc("roll", 16, 7.4, 1.5, 1.15, 0.01, .49); M.bone("halo", "roll"); arc("halo", 15.3, 10.4, 1.42, .5, .51, .99)
    for i, (r, w, aa) in enumerate(((14.6, 4.6, 1.3), (12.4, 3.4, 1.05))): b = M.bone(f"t{i}", "roll"); arc(f"t{i}", r, w, aa, .6, .51, .99, z=0, y=(-1) ** i * .5)
    return M, 60
def uni_textures():
    yy, xx = np.mgrid[0:N, 0:N] / N; n1, n2 = noise(N, (6, 12, 24, 48), 51), noise(N, (4, 40, 80), 52); L = (xx < .5)
    # foice: esquerda = cabo de osso escuro enrolado; direita = lâmina (u .52 espinha -> .98 fio que brilha)
    wrap = .5 + .5 * np.sin((yy * 40 + xx * 6) * 2 * math.pi); shaft = ramp(n1 * .6 + wrap * .3, [(0, (.05, .03, .07)), (.6, (.2, .13, .26)), (1, (.46, .36, .55))]); e = np.clip((xx - .52) / .46, 0, 1); rune = np.clip(1 - np.abs(noise(N, (5, 10, 20), 53) - .5) * 26, 0, 1) * (e < .55)
    blade = ramp(e * .85 + n1 * .15, [(0, (.05, .03, .09)), (.45, (.18, .11, .28)), (.72, (.5, .28, .82)), (.9, (.88, .74, 1)), (1, (1, 1, 1))]) + rune[..., None] * np.array([.5, .15, .9]); save("scythe", np.where(L[..., None], shaft, blade), np.where(L, .95, np.clip(1 - e ** 2 * .85 - rune * .6, .08, 1)))
    # rifle: metal escuro com placas (esquerda) e energia ciano (direita)
    c, _ = cracks(N, 18, 54, .02); lines = np.clip(1 - np.abs((yy * 8) % 1 - .5) * 14, 0, 1); metal = ramp(n2 * .5 + (1 - np.abs(yy * 2 % 1 - .5) * 1.4) * .4, [(0, (.08, .1, .16)), (.5, (.24, .29, .4)), (1, (.7, .78, .9))]) * (.7 + .3 * c)[..., None]; metal = metal * (1 - lines[..., None] * .8) + lines[..., None] * np.array([.35, .95, 1]); en = ramp(n1 * .7 + .3, [(0, (.05, .5, .85)), (.6, (.4, .95, 1)), (1, (1, 1, 1))]); save("rifle", np.where(L[..., None], metal, en), np.where(L, 1 - lines * .85, .2))
    # escudos: borda, losango e raios em relevo; dourado e espelho
    s, t = (xx - .5) * 2, 1 - yy; ed = np.clip((np.abs(s) - .8) * 8, 0, 1); r = np.hypot(s * 1.0, (t - .575) * 3.4); a = np.arctan2((t - .575) * 3.4, s); ringm = np.clip(1 - np.abs(r - .62) * 13, 0, 1); ray = np.clip(np.cos(a * 8) * 3 - 1.6, 0, 1) * np.clip(1 - np.abs(r - .9) * 3.4, 0, 1); chev = np.clip(1 - np.abs(((t * 1.4 - np.abs(s) * .35) * 5) % 1 - .5) * 9, 0, 1) * (t < .4); rel = np.clip(ringm + ray + chev * .8 + ed, 0, 1); gl = np.clip(1 - np.abs((xx + yy * .6) * 1.6 - 1.0) * 5, 0, 1)
    gold = ramp(n2 * .45 + .28 + gl * .25, [(0, (.34, .18, .04)), (.45, (.78, .5, .14)), (.8, (1, .84, .42)), (1, (1, .98, .85))]); save("shield_gold", gold * (1 - rel[..., None] * .75) + rel[..., None] * np.array([1, .96, .72]), 1 - rel * .8)
    c3, d3 = cracks(N, 22, 55, .03); mir = ramp(d3 * 1.5 + gl * .6 + n1 * .25, [(0, (.42, .55, .75)), (.4, (.72, .83, .95)), (.75, (.93, .97, 1)), (1, (1, 1, 1))]) * (.62 + .38 * c3)[..., None]; save("shield_mirror", mir * (1 - ed[..., None] * .5) + ed[..., None] * .35, np.clip(.78 - gl * .35 - (1 - c3) * .45, .2, 1))
    # estandarte: pano carmesim com borda dourada, coroa e trama; faixa de baixo = haste
    cl = yy < .74; v = yy / .74; weave = .92 + .08 * np.sin(xx * 400) * np.sin(yy * 400); red = ramp(n2 * .5 + .25 + .15 * np.sin(xx * 16), [(0, (.3, .02, .05)), (.6, (.68, .07, .1)), (1, (.95, .28, .22))]) * weave[..., None]; bo = (np.minimum(np.minimum(v, 1 - v), 1.0) < .09) & cl
    cx, cy = (xx - .4) / .19, (v - .5) / .27; crown = (np.abs(cx) < 1) & (cy < .75) & (cy > np.where(np.abs(cx) < .34, -.95 + np.abs(cx) * 2.6, np.where(np.abs(cx) < .67, -.95 + np.abs(.67 - np.abs(cx)) * 2.4, -.75 + (1 - np.abs(cx)) * 2.4))); band = crown & (cy > .42) & (cy < .52); gd = ramp(n1 * .5 + .4, [(0, (.7, .45, .1)), (1, (1, .92, .6))]); im = np.where((bo | (crown & ~band))[..., None], gd, red); im = np.where(cl[..., None], im, np.where((np.abs((yy * 30 + xx * 8) % 1 - .5) < .1)[..., None], gd, ramp(n2, [(0, (.18, .1, .05)), (1, (.5, .32, .18))]))); save("banner", im)
    # mandíbula: dentes de marfim (cima) e carne escura com veias (baixo)
    vein = np.clip(1 - np.abs(noise(N, (4, 9, 18), 56) - .5) * 20, 0, 1); tooth = ramp(1 - (yy * 2) % 1 * .8 + n1 * .1, [(0, (.35, .12, .16)), (.35, (.85, .72, .6)), (1, (1, .98, .92))]); eye = np.array([1, .2, .25]) * (.8 + .4 * n1)[..., None]; flesh = ramp(n1, [(0, (.05, 0, .02)), (.6, (.22, .02, .07)), (1, (.5, .07, .16))]) + vein[..., None] * np.array([.75, .1, .25]); up_ = np.where((xx < .5)[..., None], tooth, eye); save("maw", np.where((yy < .5)[..., None], up_, flesh), np.where(yy < .5, np.where(xx < .5, .95, .1), np.clip(.92 - vein * .7, .2, 1)))
    # vultos: fumaça iluminada nas bordas
    lick = noise(N, (5, 11, 23), 57)
    for nm, st, al in (("phantom_blue", [(0, (.2, .3, .75)), (.5, (.5, .66, 1)), (1, (.95, .98, 1))], .34), ("phantom_gold", [(0, (.85, .4, .05)), (.5, (1, .78, .28)), (1, (1, .98, .8))], .3), ("phantom_dark", [(0, (.02, 0, .02)), (.55, (.13, .01, .03)), (.8, (.5, .03, .06)), (1, (1, .35, .25))], .72)): save(nm, ramp(np.clip(lick * 1.9 - .45, 0, 1), st), np.clip(al * (.25 + 1.5 * np.clip(lick * 1.8 - .45, 0, 1)) * 1, 0, 1))
    fade = np.clip((yy - .52) * 2.4, 0, 1); hole = noise(N, (8, 16, 32), 58) < fade * .72 + .08; save("phantom_gold", ramp(np.clip(lick * 1.7 - .3, 0, 1), [(0, (1, .55, .08)), (.4, (1, .8, .3)), (.75, (1, .96, .7)), (1, (1, 1, 1))]), np.where(hole, 0, .16))
_tx = textures
def cut_textures():
    yy, xx = np.mgrid[0:N, 0:N] / N; L = xx < .5
    # orbe de trovão: núcleo branco-violeta com veias; casca = só os raios (o resto é furado)
    va, vb = (np.abs(noise(N, (4, 9, 20), sd) - .5) for sd in (64, 65)); bolt = np.clip(1 - np.minimum(va, vb) * 13, 0, 1); q = noise(N, (3, 8, 24), 66)
    save("aura_thunder", np.where(L[..., None], np.clip(ramp(q, [(0, (.3, .25, .95)), (.45, (.62, .66, 1)), (.75, (.93, .96, 1)), (1, (1, 1, 1))]) + bolt[..., None] * .7, 0, 1), ramp(bolt, [(0, (.35, .3, 1)), (.55, (.7, .75, 1)), (1, (1, 1, 1))])), np.where(L, .1, np.where(bolt > .3, .1, 0)))
    e = np.where(L, xx * 2, xx * 2 - 1); n1, n3 = noise(N, (4, 10, 22, 46), 61), noise(N, (3, 7, 60), 62); flow = noise(N, (2, 5, 34), 63)
    for nm, hot, mid, deep in (("cut_gold", (1, 1, .9), (1, .78, .22), (.85, .36, .03)), ("cut_ogre", (1, .93, .8), (1, .26, .1), (.42, .01, .05)), ("cut_space", (1, 1, 1), (.62, .5, 1), (.12, .05, .42))):
        k = np.clip(e + (n1 - .5) * .38, 0, 1); core = ramp(k, [(0, (1, 1, 1)), (.16, (1, 1, 1)), (.3, hot), (.55, mid), (1, deep)]); vein = np.clip(1 - np.abs(n3 - .5) * 16, 0, 1) * (e > .25); core = np.clip(core + vein[..., None] * np.array(hot) * .55, 0, 1)
        hal = ramp(np.clip(n1 * 1.1, 0, 1), [(0, deep), (.55, mid), (1, hot)]); hole_l = flow < np.clip((e - .62) * 1.7, 0, .75); hole_h = flow < .3 + .42 * e
        save(nm, np.where(L[..., None], core, hal), np.where(L, np.where(hole_l, 0, .1), np.where(hole_h, 0, .12)))
def textures(): _tx(); uni_textures(); cut_textures()
MODELS.update({"scythe": (m_scythe, "scythe", "entity_emissive_alpha", "scythe", 6), "rifle": (m_rifle, "rifle", "entity_emissive_alpha", "rifle", 6), "shield_gold": (m_shield, "shield_gold", "entity_emissive_alpha", "shield", 40), "shield_mirror": (m_shield, "shield_mirror", "entity_emissive_alpha", "shield", 14),
  "banner": (m_banner, "banner", "entity_alphatest", "banner", 40), "maw": (m_maw, "maw", "entity_emissive_alpha", "maw", 6), "phantom_blue": (m_phantom, "phantom_blue", "entity_alphablend", "phantom", 14), "phantomg_gold": (m_phantomg, "phantom_gold", "entity_emissive_alpha", "phantomg", 14), "phantomd_dark": (m_phantomd, "phantom_dark", "entity_alphablend", "phantomd", 14)})
MODELS.update({"cut_gold": (m_crescent, "cut_gold", "entity_emissive_alpha", "cut", 6), "cut_ogre": (m_crescent, "cut_ogre", "entity_emissive_alpha", "cutv", 6), "cut_space": (m_crescent, "cut_space", "entity_emissive_alpha", "cutv", 6)})
MODELS["aura_thunder"] = (m_orb, "aura_thunder", "entity_emissive_alpha", "orb", 20)
SHARED.update({"shield": "shield", "phantom": "phantom", "cut": "crescent"})
_an = anims
def anims():
    o = _an(); A = o["animations"]; I = "animation.etheria.gfx."; add = lambda k, v: A.__setitem__(I + k, {"loop": True, "bones": v}); pt = "query.property('etheria:pt')"
    sw = f"math.pow(math.min(1, math.max(0, {LT} - 0.1) / 0.42), 0.75)"
    add("scythe", {"root": {"scale": [f"{SZ} * {EASE(.12)}"] * 3}, "tilt": {"rotation": [0, 0, pt]}, "swing": {"rotation": [0, f"125 - 265 * {sw}", 0]}})
    add("rifle", {"root": {"scale": [f"{SZ} * {EASE(.12)}"] * 3, "rotation": [pt, 0, 0]}, "kick": {"position": [0, 0, f"5 * math.exp(-math.max(0, {LT} - 0.12) * 9) * math.min(1, math.max(0, {LT} - 0.1) * 40)"], "rotation": [f"-7 * math.exp(-math.max(0, {LT} - 0.12) * 8) * math.min(1, math.max(0, {LT} - 0.1) * 40)", 0, 0]}, **{f"r{i}": {"rotation": [0, 0, f"{LT} * {[380, -520, 700][i]}"]} for i in range(3)}})
    add("shield", {"root": {"scale": [f"{SZ} * {EASE(.3)}"] * 3}, "tilt": {"rotation": [pt, 0, 0]}, "plate": {"position": [0, f"math.sin({LT} * 150) * 0.7 - 10 * math.exp(-{LT} * 7)", 0], "scale": f"1 + 0.12 * math.exp(-{LT} * 6) * math.cos({LT} * 1500)"}})
    add("banner", {"root": {"scale": [SZ, f"{SZ} * {EASE(.25)}", SZ], "rotation": [f"5 * math.exp(-{LT} * 4) * math.sin({LT} * 1300)", 0, 0]}, **{f"c{i}": {"rotation": [0, f"{4 + i * 2.2} * math.sin({LT} * 260 - {i * 48})", f"{.4 + i * .25} * math.sin({LT} * 170 - {i * 40})"]} for i in range(8)}})
    for k, r in (("cut", 40), ("cutv", 78)): add(k, {"root": {"scale": [f"{SZ} * (0.35 + 0.65 * {EASE(.12)})"] * 3, "rotation": [pt, 0, 0]}, "roll": {"rotation": [0, 0, f"{r} + 5 * math.sin({LT} * 900)"]}, "halo": {"position": [0, 0, f"0.6 + 0.6 * math.sin({LT} * 2100)"]}, "t0": {"position": [0, 0, f"3 + 3 * math.min(1, {LT} * 4)"]}, "t1": {"position": [0, 0, f"6 + 7 * math.min(1, {LT} * 4)"]}})
    bite = f"math.min(1, math.max(0, {LT} - 0.22) * 9)"; op = f"math.min(1, {LT} * 6)"
    add("maw", {"root": {"scale": [f"{SZ} * {EASE(.18)}"] * 3}, "up": {"rotation": [f"-52 * {op} * (1 - {bite}) + 3 * math.exp(-math.max(0, {LT} - 0.34) * 8) * math.sin({LT} * 2400)", 0, 0]}, "low": {"rotation": [f"40 * {op} * (1 - {bite})", 0, 0]}})
    br = {"root": {"scale": [f"{SZ} * {EASE(.3)}"] * 3}, "body": {"rotation": [f"2 * math.sin({LT} * 120)", 0, 0]}, "head": {"rotation": [f"3 * math.sin({LT} * 90)", f"4 * math.sin({LT} * 60)", 0]}, "armL": {"rotation": [f"4 * math.sin({LT} * 110)", 0, f"-5 + 3 * math.sin({LT} * 130)"]}, "armR": {"rotation": [f"-4 * math.sin({LT} * 110)", 0, f"5 - 3 * math.sin({LT} * 130)"]}}
    add("phantom", br); fl = f"math.sin({LT} * 210)"; add("phantomg", {**br, "armL": {"rotation": [-12, 0, f"-34 + 4 * math.sin({LT} * 130)"]}, "armR": {"rotation": [-12, 0, f"34 - 4 * math.sin({LT} * 130)"]}, "wingL": {"rotation": [0, f"-18 + 46 * (1 - {EASE(.6)}) + 9 * {fl}", f"4 * {fl}"]}, "wingR": {"rotation": [0, f"18 - 46 * (1 - {EASE(.6)}) - 9 * {fl}", f"-4 * {fl}"]}}); up = f"{EASE(.7)}"
    add("phantomd", {**br, "armL": {"rotation": [f"-28 * {up} + 4 * math.sin({LT} * 110)", 0, f"-58 * {up} + 4 * math.sin({LT} * 130)"]}, "armR": {"rotation": [f"-28 * {up} - 4 * math.sin({LT} * 110)", 0, f"58 * {up} - 4 * math.sin({LT} * 130)"]}, **{f"cape{s}": {"rotation": [f"{3 + s} * math.sin({LT} * 200 - {s * 45})", 0, 0]} for s in range(1, 7)}})
    return o
