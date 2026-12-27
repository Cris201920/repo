// systems/guiafx.js - 8.31: VISUAL PRÓPRIO de cada magia e arte de luta do guia (data/skillmods/guia.js, artes.js).
// Três camadas que somam: 1) corpo 3D (malhas etheria:vfx_g_*, tools/guia_assets.py: espinhos, mãos, muralhas, cubo, portal, tornado, lanças, esferas de aura);
// 2) partículas dos emissores tsm_* (KIT de tensuramagic.js) com a paleta da magia; 3) conjuração (SIG[id].cast) com círculo e carga do elemento.
//   SIG[id]        magias de alvo/feixe/projétil/cone: cast, rel (corpo próprio), imp, res · act = magias sem camada HQ (buffs, cura, invocação)
//   GRAND_IMP[id]  impacto em grande escala (selo e pré-aviso do tamanho REAL da área já vêm do motor)
//   ZONE / SHOT / WALL / MISC  efeitos das regras que duram (systems/guiakinds.js): começo, pulso, golpe, fim
// Orçamento: o mesmo teto de partículas vivas por magia e por jogador; corpos 3D: no máx. MAXB vivos, somem sozinhos pelo timer da entidade.
import { system } from "@minecraft/server";
import { KIT, SIG, GRAND_IMP, tsmCtx } from "./tensuramagic.js";
import { ctx, after } from "./fxlib.js";
import { masteryLevel } from "./mastery.js";
import { TIER_FX, tierOf } from "../data/tiers.js";
import { GFX } from "../data/guiavfx.gen.js";
import { BODY, dome } from "./spellvfx.js";
import { hitCenter } from "./combat.js";

const { tE, C2, V, up, rnd, clamp, lerpP, ringPlane, FIRE, SMOKE, BF, EXPL, flash, boom, sparks, shockRing, blackPillar, bigSeal, bigDome, skyColumn, bigWaves, cloudCeiling, screenFx, groundOf, sealOf, S_, T, TC, TS, gsz } = KIT;
const P = { ...KIT.PALS,
  FIRE: { hot: [1, 0.93, 0.62], main: [1, 0.5, 0.1], sec: [0.95, 0.2, 0.03], dark: [0.14, 0.08, 0.06] },
  ACID: { hot: [0.9, 1, 0.55], main: [0.5, 0.95, 0.15], sec: [0.2, 0.6, 0.08], dark: [0.12, 0.2, 0.06] },
  HEAL: { hot: [1, 1, 0.85], main: [0.55, 1, 0.55], sec: [0.95, 0.85, 0.35], dark: [0.8, 1, 0.8] },
  MIND: { hot: [1, 0.8, 1], main: [0.85, 0.35, 0.95], sec: [0.45, 0.12, 0.75], dark: [0.12, 0.03, 0.18] },
  DREAM: { hot: [0.95, 0.95, 1], main: [0.6, 0.6, 1], sec: [0.4, 0.35, 0.8], dark: [0.55, 0.55, 0.8] },
  AURA: { hot: [1, 0.98, 0.8], main: [1, 0.76, 0.28], sec: [1, 0.5, 0.1], dark: [0.4, 0.28, 0.12] },
  OGRE: { hot: [1, 0.72, 0.6], main: [0.95, 0.18, 0.12], sec: [0.55, 0.03, 0.05], dark: [0.12, 0.02, 0.02] },
  SHADE: { hot: [0.75, 0.55, 1], main: [0.38, 0.12, 0.62], sec: [0.14, 0.03, 0.26], dark: [0.02, 0.01, 0.04] },
  MIASMA: { hot: [0.8, 0.95, 0.5], main: [0.45, 0.2, 0.6], sec: [0.2, 0.3, 0.1], dark: [0.07, 0.04, 0.1] },
  STEEL: { hot: [1, 1, 1], main: [0.8, 0.86, 0.95], sec: [0.5, 0.58, 0.72], dark: [0.25, 0.28, 0.34] },
  MUD: { hot: [0.75, 0.55, 0.36], main: [0.45, 0.3, 0.18], sec: [0.26, 0.17, 0.1], dark: [0.16, 0.11, 0.07] },
};
const col = (h) => [h.F.hot, h.F.main];

// ------------------------------------------------------------------ corpos 3D
const MAXB = 40, LIVE = new Map();
export const bodyStats = { spawned: 0, refused: 0, peak: 0 };
export const bodiesLive = () => LIVE.size;
const okE = (e) => { try { return e?.isValid; } catch { return false; } };
export function dropBody(e) { LIVE.delete(e); try { if (okE(e)) e.remove(); } catch { /* ignore */ } }
const yaw = (d) => (Math.atan2(-d.x, d.z) * 180) / Math.PI;
const prop = (e, k, v) => { try { e.setProperty(k, v); } catch { /* ignore */ } };
/** cria um corpo. o: { dir, pt (graus), hold (ticks até encolher; 0 = quem criou cuida) } */
export function body(dim, name, pos, sz, o = {}) {
  if (!(name in GFX) || !dim) return null;
  if (LIVE.size >= MAXB) { bodyStats.refused++; return null; }
  let e = null; try { e = dim.spawnEntity(`etheria:vfx_g_${name}`, pos); } catch { return null; }
  LIVE.set(e, 1); bodyStats.spawned++; bodyStats.peak = Math.max(bodyStats.peak, LIVE.size);
  prop(e, "etheria:sz", clamp(sz, 0, 64)); if (o.pt !== undefined) prop(e, "etheria:pt", clamp(o.pt, -90, 90));
  if (o.dir || o.yaw !== undefined) { try { e.teleport(pos, { rotation: { x: 0, y: o.yaw ?? yaw(o.dir) } }); } catch { /* ignore */ } }
  if (o.hold) after(o.hold, () => fade(e, sz));
  return e;
}
/** encolhe em 5 ticks e some */
export function fade(e, sz = 1) { let k = 0; const id = system.runInterval(() => { k++; if (!okE(e) || k > 5) { system.clearRun(id); dropBody(e); return; } prop(e, "etheria:sz", sz * (1 - k / 6)); }, 1); }
/** corpo que voa de a até b em T ticks, virado para a direção do voo */
export function fly(h, name, a, b, ticks, sz, end) {
  const d = V(b.x - a.x, b.y - a.y, b.z - a.z), l = Math.hypot(d.x, d.y, d.z) || 1, e = body(h.c.dim, name, a, sz, { dir: Math.hypot(d.x, d.z) > 0.01 ? d : { x: 0, z: 1 }, pt: (-Math.asin(clamp(d.y / l, -1, 1)) * 180) / Math.PI });
  if (!e) { if (end) after(ticks, end); return; } const rot = { x: 0, y: Math.hypot(d.x, d.z) > 0.01 ? yaw(d) : 0 }; let k = 0;
  const id = system.runInterval(() => { k++; if (!okE(e)) { system.clearRun(id); LIVE.delete(e); return; } if (k >= ticks) { system.clearRun(id); dropBody(e); try { end?.(); } catch { /* ignore */ } return; } try { e.teleport(lerpP(a, b, k / ticks), { rotation: rot }); } catch { /* ignore */ } }, 1);
}

// ------------------------------------------------------------------ peças de partícula
const seal = (h, p, D, o = {}) => bigSeal(h, up(p, 0.06), D, h.F.main, o.tile ?? sealOf(h), { life: 1.4, gin: 0.3, rot: 40, ...o });
/** círculo das magias sem camada HQ (as de ataque já ganham o delas) */
const base = (h, feet, D = 3.2) => { if (h.left === undefined) seal(h, feet, D * h.S); };
/** feixe/rastro reto de a até b, parado no lugar */
const rod = (h, a, b, c, w, life = 0.4, o = {}) => { const L = V(b.x - a.x, b.y - a.y, b.z - a.z), len = Math.hypot(L.x, L.y, L.z); if (len < 0.2) return; tE(h, o.d ? "streakd" : "streak", a, { ...C2(c[0], c[1], o.a ?? 1), lx: L.x, ly: L.y, lz: L.z, kl: 1, spread: 0, hold: 1, lo0: 0, dist: 1, fy: 1, rad0: 0, life, src: o.src ?? 0.03, w, len: o.len ?? 1.5, shrink: 0, t1: o.t1 ?? T.streak, fo: 2, ...(o.nf ? { nf: o.nf, fps: o.fps ?? 18 } : {}) }, clamp(Math.round(len * (o.k ?? 1.8)), 6, o.max ?? 60)); };
/** raio em zigue-zague: quadros pintados de relâmpago ao longo da linha */
const zap = (h, a, b, w = 0.7, life = 0.3) => { const m = lerpP(a, b, rnd(0.35, 0.65)), j = Math.min(1.6, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 0.1), q = V(m.x + rnd(-j, j), m.y + rnd(-j, j), m.z + rnd(-j, j)); for (const [p, r] of [[a, q], [q, b]]) { rod(h, p, r, [h.F.hot, h.F.main], w, life, { t1: T.bolt0, nf: 3, k: 0.9, len: 1.5, src: 0.1 }); rod(h, p, r, [[1, 1, 1], h.F.hot], w * 0.2, life * 0.8, { k: 1.2, max: 24 }); } };
/** chuva: gotas/setas que caem de H em toda a área */
const rain = (h, g, R, H, c, o = {}) => { for (let i = 0; i < (o.n ?? 2); i++) tE(h, o.d ? "falld" : "fall", g, { r: c[0], g: c[1], b: c[2], a: o.a ?? 0.85, life: (o.fall ?? 0.55) + 0.45, stag: 0.4, dx: o.sx ?? rnd(-0.8, 0.8), dy: H, dz: o.sz ?? 0, fall: o.fall ?? 0.55, rr: R, w: o.w ?? 0.09, len: o.len ?? 1.3, t1: o.t1 ?? T.streak }, 24); };
// chuva contínua: o pulso da área é de 1 em 1 s; reparte as gotas para não chover aos soluços
const steady = (h, g, R, H, c, o = {}) => { for (let k = 0; k < 3; k++) after(k * 7, () => rain(h, g, R, H, c, { ...o, n: 2 })); };
/** disco cheio rente ao chão (rj 1 = de 0 a 2r) */
const floor = (h, g, R, c, t0, n, o = {}) => tE(h, o.d ? "shelld" : "shell", up(g, o.y ?? 0.1), { ...C2(c[0], c[1], o.a ?? 0.9), life: 1.2, stag: 0.4, r0: R / 2, r1: R / 2, rj: 1, b0: 89, b1: 90, size: 0.25, t0, rr: 1, ...o }, n);
/** faixa reta de largura W no chão (Parede de Fogo) */
const strip = (h, z, c, n, o) => tE(h, o.d ? "shelld" : "shell", V(z.at.x - z.T.x * z.W / 2, z.at.y, z.at.z - z.T.z * z.W / 2), { ...C2(c[0], c[1], o.a ?? 1), px: z.T.x, py: 0, pz: z.T.z, qx: 0, qy: 0, qz: 0, nx: 0, ny: 1, nz: 0, b0: 90, b1: 90, span: 0, a0: 0, r0: z.W / 2, r1: z.W / 2, rj: 1, life: 1, stag: 0.3, ...o }, n);
/** a mesma faixa em trechos iguais: a parede fica fechada (sorteio puro deixa buracos entre as chamas) */
const band = (h, z, c, n, o, k = 5) => { for (let i = 0; i < k; i++) { const d = ((i + 0.5) / k - 0.5) * z.W; strip(h, { ...z, W: z.W / k, at: V(z.at.x + z.T.x * d, z.at.y, z.at.z + z.T.z * d) }, c, n, o); } };
const orbit = (h, p, r, c, t0, n, o = {}) => tE(h, o.d ? "shelld" : "shell", p, { ...C2(c[0], c[1], o.a ?? 0.95), life: 0.9, r0: r, r1: r, b0: 90, b1: 90, sw: 260, rj: 0.08, size: 0.25, t0, rr: 1, ...o }, n);
const smoke = (h, g, r0, r1, c, n, o = {}) => tE(h, "shelld", g, { ...C2(c, c, o.a ?? 0.6), life: 1.6, stag: 0.4, r0, r1, b0: 60, b1: 90, rise: 0.8, size: 1.4, grow: 0.6, ...SMOKE, rr: 1, spin: 20, ...o }, n);
const spot = (g, R) => { const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * R; return V(g.x + Math.cos(a) * r, g.y, g.z + Math.sin(a) * r); };
const inw = (h, p, R, c, n, o = {}) => tE(h, o.d ? "streakd" : "streak", p, { ...C2(c[0], c[1]), life: 0.7, stag: 0.4, rad0: R, dist: -R, lin: 1, fy: 0.5, w: 0.08, len: 1.2, shrink: 0, fo: 0.8, ...o }, n);
const fwd = (h, x, reach, c, n, o = {}) => tE(h, o.d ? "streakd" : "streak", up(x.from, -0.3), { ...C2(c[0], c[1]), life: 0.55, dist: reach, kl: 0.86, spread: o.sp ?? 0.55, lx: x.dir.x, ly: x.dir.y, lz: x.dir.z, lo0: 0.35, w: 0.3, len: 1.2, t1: T.streak, ...o }, n);

// ------------------------------------------------------------------ conjuração por elemento (círculo + carga)
const CAST = {
  fire(h, f, m) { base(h, f); tE(h, "shell", m, { ...C2(...col(h)), life: 0.7, r0: 0.7, r1: 0.12, b0: 0, b1: 180, sw: 260, size: 0.3 * h.S, ...FIRE }, 14); orbit(h, up(f, 0.1), 1.3 * h.S, col(h), T.ember, 12, { rise: 1.6, size: 0.12 }); },
  ice(h, f, m) { base(h, f); orbit(h, m, 0.8 * h.S, col(h), T.shard, 9, { r1: 0.3, size: 0.24, sw: 320 }); smoke(h, f, 0.6, 2 * h.S, h.F.dark, 6, { a: 0.35, size: 0.8 }); },
  water(h, f, m) { base(h, f); orbit(h, up(f, 0.3), 1.4 * h.S, col(h), T.drop, 14, { r1: 0.5, rise: 1.4, size: 0.18, sw: 380 }); },
  acid(h, f, m) { base(h, f); orbit(h, m, 0.6, col(h), T.bubble, 10, { r1: 0.2, size: 0.2, b0: 0, b1: 180 }); floor(h, f, 1.8 * h.S, col(h), T.bubble, 8, { size: 0.24, rise: 0.8 }); },
  heal(h, f, m) { base(h, f); orbit(h, up(f, 0.1), 1.2, col(h), T.star, 12, { rise: 2, size: 0.16 }); tE(h, "column", f, { ...C2(...col(h), 0.35), life: 0.8, h: 3.4, w: 1.4, t1: T.glow }, 2); },
  dark(h, f, m) { base(h, f); inw(h, m, 1.8 * h.S, [h.F.main, h.F.sec], 16); smoke(h, f, 1.8 * h.S, 0.4, h.F.dark, 8, { a: 0.75, size: 0.9, sw: 160 }); tE(h, "shelld", m, { ...C2(h.F.dark, h.F.dark, 0.95), life: 0.7, r0: 0, r1: 0, rj: 0, size: 0.3 * h.S, grow: 0.7, t0: T.voidorb }, 1); },
  bolt(h, f, m) { base(h, f); for (let i = 0; i < 3; i++) after(1 + i * 3, () => { const a = rnd(0, 6.28); zap(h, m, V(m.x + Math.cos(a) * 1.5, m.y + rnd(-0.8, 0.9), m.z + Math.sin(a) * 1.5), 0.3, 0.2); }); },
  light(h, f, m) { base(h, f); tE(h, "column", f, { ...C2(...col(h), 0.4), life: 0.9, h: 5 * h.S, w: 0.9 * h.S, t1: T.glow, gin: 0.2 }, 2); orbit(h, up(f, 2.4), 1.2 * h.S, col(h), T.star, 10, { size: 0.2, r1: 0.3 }); },
  earth(h, f, m) { base(h, f); tE(h, "ring", up(f, 0.07), { ...C2(h.F.hot, h.F.main, 0.7), life: 0.8, stag: 0.4, s0: 0.8, s1: 4 * h.S, t1: T.ringsoft }, 2); orbit(h, up(f, 0.2), 1.5 * h.S, [[0.6, 0.5, 0.4], [0.35, 0.28, 0.22]], T.rock, 10, { d: 1, rise: 1.1, size: 0.24, sw: 90, spin: 140 }); },
  wind(h, f, m) { base(h, f); orbit(h, up(f, 0.2), 1.6 * h.S, col(h), T.windblade, 14, { rise: 1.8, size: 0.6, sw: 520, spin: 500 }); },
  mind(h, f, m) { base(h, f); for (const tl of [15, 65]) orbit(h, up(f, 1.9), 0.9, col(h), T.glow, 14, { ...ringPlane(tl, rnd(0, 180)), size: 0.1, sw: 420 }); },
  space(h, f, m) { base(h, f); inw(h, m, 1.6, col(h), 14); floor(h, f, 1.8, col(h), T.crack, 5, { size: 0.7 }); },
  aura(h, f, m) { tE(h, "shell", up(f, 0.1), { ...C2(...col(h), 0.85), life: 0.6, stag: 0.2, r0: 0.7, r1: 0.9, b0: 90, b1: 90, rise: 3.2, size: 0.5, ys: 1.8, sw: 40, ...FIRE }, 12); tE(h, "ring", up(f, 0.07), { ...C2(...col(h), 0.8), life: 0.45, s0: 0.5, s1: 3.6, t1: T.ringsoft }, 1); },
};
const kNo = { imp() { /* corpo próprio em rel/GRAND_IMP */ } };
const def = (id, pal, cast, o = {}) => { SIG[id] = { pal, cast: typeof cast === "string" ? CAST[cast] : cast, ...o }; if (o.body !== undefined) { BODY[id] = o.body; delete SIG[id].body; } };
const ember = (h, g, R) => { floor(h, g, R, [h.F.hot, h.F.main], T.ember, 16, { life: 1.8, rise: 1.4, size: 0.13, fo: 1.2 }); smoke(h, g, R * 0.3, R * 0.8, h.F.dark, 8, { life: 1.9 }); };
const dust = (h, g, R, c = [0.5, 0.42, 0.33]) => smoke(h, g, R * 0.3, R * 1.05, c, 14, { size: gsz(R * 0.22, 0.9, 3.4), a: 0.55, b0: 78 });
const rocks = (h, g, R, n = 22, c = [[0.62, 0.52, 0.42], [0.35, 0.28, 0.22]]) => tE(h, "shelld", up(g, 0.2), { ...C2(c[0], c[1]), life: 1, r0: R * 0.15, r1: R * 0.85, b0: 10, b1: 70, rise: 3.5, size: gsz(R * 0.07, 0.25, 0.9), t0: T.rock, rr: 1, spin: 260, fo: 3 }, n);
const drops = (h, p, R, n = 26, t0 = T.drop) => tE(h, "shell", p, { ...C2(...col(h)), life: 0.8, r0: 0.2, r1: R * 0.9, b0: 0, b1: 85, rise: 1.6, size: 0.26 * h.S, t0, rr: 1, fo: 2 }, n);
const shards = (h, p, R, n = 34) => { sparks(h, p, col(h), R * 1.3, n, { t1: T.shard, w: 0.28 * h.S, len: 0.42 * h.S, up: 0.45, life: 0.8 }); smoke(h, p, R * 0.3, R, h.F.dark, 9, { a: 0.4, size: 1.2 * h.S }); S_(h, "random.glass", p, 0.9, 0.7); };
const bolts = (h, g, R, n = 4) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + rnd(-0.4, 0.4); zap(h, up(g, 0.3), V(g.x + Math.cos(a) * R, g.y + rnd(0.2, 1.4), g.z + Math.sin(a) * R), 0.45 * h.S, 0.28); } };
/** aura de fortalecimento em volta do corpo: anel + espiral de símbolos que sobe */
const auraOn = (t0, o = {}) => (h, v) => { const f = v.pos ?? v.at, n = o.n ?? 26; tE(h, "ring", up(f, 0.08), { ...C2(...col(h), 0.9), life: 0.8, stag: 0.3, s0: 0.5, s1: o.R ?? 5, t1: T.ringsoft }, 2); orbit(h, up(f, 0.1), o.r ?? 1.2, col(h), t0, n, { life: 1.4, stag: 0.4, rise: 2.1, size: 0.26, sw: 300, ...o.v }); tE(h, "column", f, { ...C2(...col(h), 0.4), life: 0.9, h: 3.6, w: 1.5, t1: T.glow }, 2); o.f?.(h, f); };

// ================================================================== FOGO
def("mg_fire_lance", P.FIRE, "fire");
def("mg_fire_wall", P.FIRE, "fire");
def("mg_fire_storm", P.FIRE, "fire");
def("mg_magma_surge", { ...P.FIRE, main: [1, 0.42, 0.06], dark: [0.12, 0.07, 0.05] }, (h, f, m) => { CAST.earth(h, f, m); CAST.fire(h, f, m); }, { ...kNo, body: null,
  rel(h, x) {   // onda de lava: jorro para a frente + crostas de magma que brotam cada vez mais longe
    const rg = h.sk.exec.range, r = V(-x.dir.z, 0, x.dir.x), f = V(x.dir.x, 0, x.dir.z), g0 = groundOf(h, x.pos);
    fwd(h, x, rg, [h.F.hot, h.F.main], 46, { t1: T.fireA0, w: 0.9, len: 1.2, life: 0.8 }); fwd(h, x, rg * 0.9, [[0.3, 0.2, 0.15], [0.12, 0.08, 0.06]], 18, { d: 1, t1: T.rock, w: 0.4, len: 0.4, life: 0.8 });
    for (let i = 1; i <= 4; i++) after(i * 3, () => { const k = (i / 4.3) * rg, w = k * 0.45, g = groundOf(h, V(g0.x + f.x * k, g0.y + 1, g0.z + f.z * k)); body(h.c.dim, "spikes_magma", g, 0.9 + w * 0.45, { hold: 34 - i * 2, yaw: rnd(0, 360) });
      for (const q of [-1, 1]) { const p = V(g.x + r.x * w * q * 0.6, g.y, g.z + r.z * w * q * 0.6); tE(h, "shell", p, { ...C2(h.F.hot, h.F.sec), life: 1, r0: 0.3, r1: w * 0.6, b0: 40, b1: 90, rise: 2.4, size: 0.9, ys: 1.4, ...FIRE }, 9); } S_(h, "mob.magma_cube.big", g, 0.8, 0.6); });
    after(14, () => ember(h, V(g0.x + f.x * rg * 0.6, g0.y, g0.z + f.z * rg * 0.6), rg * 0.4)); } });
def("mg_explosion", P.FIRE, (h, f, m) => { CAST.fire(h, f, m); tE(h, "shell", m, { ...C2([1, 1, 1], h.F.hot), life: 0.9, r0: 0, r1: 0, rj: 0, size: 0.35, grow: 0.8, t0: T.flare }, 1); }, { res: ember, ...kNo,
  rel(h, x) { rod(h, x.from, x.at, [[1, 1, 1], h.F.hot], 0.16, x.Ts + 0.25, { k: 2.4 }); flash(h, x.at, h.F.hot, 1.2, 0.3); } });   // UM feixe fino de luz toca o alvo
GRAND_IMP.mg_explosion = (h, at, g, R) => { S_(h, "random.explode", at, 1, 0.5); boom(h, up(g, R * 0.3), [[1, 1, 0.85], h.F.main], R * 1.5, 0.9); bigDome(h, g, R, [h.F.hot, h.F.sec], { ...FIRE, ps: 0.24, n: 52, ys: 1.2, life: 1.3 });
  after(4, () => boom(h, up(g, R * 0.55), [h.F.hot, h.F.sec], R * 1.2, 0.9)); after(9, () => { smoke(h, up(g, R * 0.7), R * 0.2, R * 0.6, [0.2, 0.15, 0.12], 16, { size: gsz(R * 0.3, 2, 5), b0: 0, rise: 3, life: 2 }); bigWaves(h, g, R, col(h), 2, 5); }); rocks(h, g, R, 26); screenFx(h, at, R, { amp: 0.5, sec: 0.9, fade: [255, 225, 170] }); };
def("mg_chain_explosion", P.FIRE, SIG.mg_explosion.cast);
// ================================================================== GELO E ÁGUA
def("mg_icicle_rain", P.ICE, "ice");
def("mg_icicle_spear", P.ICE, "ice", { ...kNo, body: null, rel(h, x) { const a = groundOf(h, x.pos), b = groundOf(h, x.at); for (let i = 1; i <= 5; i++) after(Math.max(1, Math.round((i / 6) * x.Ts * 20)), () => { const p = lerpP(a, b, i / 6); floor(h, p, 1, col(h), T.crack, 3, { size: 0.9, life: 0.9 }); body(h.c.dim, "spikes_ice", p, 0.5 + i * 0.08, { hold: 12, yaw: i * 70 }); }); } });
GRAND_IMP.mg_icicle_spear = (h, at, g, R) => { body(h.c.dim, "big_ice", g, R * 1.05, { hold: 46, yaw: rnd(0, 360) }); shards(h, up(g, R * 0.6), R, 40); tE(h, "ring", up(g, 0.08), { ...C2([1, 1, 1], h.F.main, 0.9), life: 1.1, s0: 1, s1: R * 2.4, t1: T.ringsoft }, 2); screenFx(h, at, R, { amp: 0.25 }); };
def("mg_ice_breaker", P.ICE, "ice", { body: null, rel(h, x) { fly(h, "lance_ice", x.from, x.at, Math.max(2, Math.round(x.Ts * 20)), 2.6); rod(h, x.from, x.at, [h.F.hot, h.F.main], 0.9, x.Ts + 0.5, { t1: T.glow, a: 0.5, k: 1 }); },
  imp(h, at, g, R) { flash(h, up(at, 0.5), [1, 1, 1], 2.6, 0.3); body(h.c.dim, "spikes_ice", g, R * 0.95, { hold: 56 }); shards(h, up(at, 0.6), R, 60); after(22, () => shards(h, up(g, 1.4), R, 30)); },
  res(h, g, R) { smoke(h, g, R * 0.3, R, h.F.dark, 14, { a: 0.45, size: 2.2, life: 2 }); floor(h, up(g, 2.5), R, col(h), T.shard, 14, { life: 2, rise: -1, size: 0.14 }); } });
def("mg_ice_wall", P.ICE, "ice");
def("mg_acid_shell", P.ACID, "acid", { imp(h, at, g, R) { S_(h, "mob.slime.big", at, 1, 0.7); S_(h, "random.fizz", at, 0.9, 0.7); drops(h, at, R, 40); tE(h, "shell", at, { ...C2(h.F.hot, h.F.main), life: 0.6, r0: 0.2, r1: R * 0.7, b0: 0, b1: 180, size: 0.5 * h.S, grow: 0.8, t0: T.bubble, rr: 1 }, 22); shockRing(h, g, R, col(h)); },
  res(h, g, R) { floor(h, g, R * 0.9, [h.F.main, h.F.sec], T.bubble, 26, { life: 1.9, stag: 0.9, size: 0.34, grow: 0.5, rise: 0.25 }); smoke(h, g, R * 0.2, R * 0.8, [0.45, 0.7, 0.25], 9, { a: 0.35 }); } });
def("mg_acid_rain", P.ACID, "acid"); def("mg_sleep_mist", P.DREAM, "water"); def("mg_healing_rain", P.HEAL, "heal");
// ================================================================== RECUPERAÇÃO E REFORÇO
def("mg_antidote", P.HEAL, "heal", { act: auraOn(T.bubble, { f: (h, f) => { orbit(h, up(f, 1), 0.5, [[0.55, 0.85, 0.3], [0.3, 0.2, 0.4]], T.drop, 16, { r1: 3, rise: 1.6, sw: 60, size: 0.2 }); } }) });
def("mg_full_recovery", P.HOLY, "heal", { act: auraOn(T.star, { R: 9, n: 40, v: { life: 1.9, rise: 3, size: 0.3 }, f: (h, f) => { skyColumn(h, f, 1.8, 22, col(h), { n: 4, life: 1.8 }); seal(h, f, 7, { tile: { pid: "seal", tile: TS.holy }, life: 1.9 }); after(10, () => orbit(h, up(f, 1.1), 1.3, [[1, 1, 1], h.F.hot], T.petal2, 18, { life: 1.8, rise: 0.6, size: 0.24, sw: 120 })); } }) });
def("mg_healthcare", P.HEAL, "heal", { act: auraOn(T.star, { n: 14 }) });
def("mg_agility", P.WIND, "wind", { act: auraOn(T.windblade, { v: { size: 0.7, sw: 620, spin: 600 }, f: (h, f) => tE(h, "streak", up(f, 0.2), { ...C2(...col(h)), life: 0.5, dist: 3.4, fy: 0.05, w: 0.1, len: 1.6 }, 16) }) });
def("mg_strength", P.OGRE, "aura", { act: auraOn(T.ember, { f: (h, f) => tE(h, "shell", f, { ...C2(...col(h)), life: 0.8, stag: 0.5, r0: 0.9, r1: 0.6, b0: 90, b1: 90, rise: 3.6, size: 0.7, ys: 1.8, ...FIRE }, 22) }) });
def("mg_protection", P.BARRIER, "light", { act: auraOn(T.hex, { f: (h, f) => { for (let i = 0; i < 2; i++) after(1 + i * 8, () => tE(h, "shell", up(f, 0.9), { ...C2(...col(h), 0.85), life: 1.1, r0: 2.2 - i * 0.5, r1: 1.25, b0: 0, b1: 180, size: 0.44, t0: T.hexcell, rr: 0 }, 34)); } }) });
def("mg_reinforcement", P.STEEL, "light", { act: auraOn(T.runering, { n: 12, f: (h, f) => { sparks(h, up(f, 1.1), [[1, 0.95, 0.7], h.F.main], 2, 26); tE(h, "shell", up(f, 1), { ...C2(...col(h), 0.7), life: 0.8, r0: 0.6, r1: 0.9, b0: 0, b1: 180, size: 0.4, t0: T.sheen, rr: 1 }, 14); } }) });
def("mg_wind_protection", P.WIND, "wind", { act: (h, v) => { const f = v.pos; for (let i = 0; i < 4; i++) after(1 + i * 14, () => { orbit(h, up(f, 0.3 + i * 0.1), 1.7, col(h), T.windblade, 16, { size: 0.9, rise: 0.9, sw: 460, spin: 420 }); tE(h, "ring", up(f, 0.1), { ...C2(...col(h), 0.6), life: 0.7, s0: 1, s1: 5, t1: T.ringsoft }, 1); }); } });
def("mg_anti_shock", P.AURA, "light"); def("mg_anti_magic", P.MIND, "mind");
def("mg_invisible", P.DREAM, "mind", { act(h, v) { const f = v.pos; tE(h, "shell", up(f, 1), { ...C2([1, 1, 1], h.F.main, 0.7), life: 0.8, r0: 1.4, r1: 0.2, b0: 0, b1: 180, size: 0.6, t0: T.sheen, rr: 1 }, 24); smoke(h, up(f, 0.4), 0.2, 1.2, [0.75, 0.75, 0.95], 10, { a: 0.4, size: 1 }); } });
// ================================================================== GRAVIDADE, MENTE
def("mg_lighten", P.GRAV, "space", { act: auraOn(T.runering, { n: 10, v: { rise: 3, size: 0.3 }, f: (h, f) => { for (let i = 0; i < 3; i++) after(1 + i * 5, () => tE(h, "ring", up(f, 0.2 + i * 0.7), { ...C2(...col(h), 0.7), life: 0.8, s0: 3, s1: 1, t1: T.ringsoft, nf: 1 }, 1)); rocks(h, f, 1.8, 8); } }) });
def("mg_grav_burden", P.GRAV, "space", { imp(h, at, g) { const R = 3; tE(h, "plane", up(g, 0.08), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.95, life: 1.8, size: R, gin: 0.2, rot: -160, tile: TC.gravity }); rod(h, up(g, 6), g, [h.F.hot, h.F.main], 0.5, 0.5, { src: 0.35, k: 5, max: 46 }); for (let i = 0; i < 3; i++) after(1 + i * 6, () => tE(h, "ring", up(g, 2.6 - i * 0.8), { ...C2(...col(h), 0.85), life: 0.5, s0: 4, s1: 1.2, t1: T.ringsoft, nf: 1 }, 1)); S_(h, "mob.warden.sonic_charge", at, 0.6, 0.6); } });
def("mg_float", P.GRAV, "space", { imp() { /* sem camada HQ */ }, act(h, v) { const p = v.at ?? v.pos; for (let i = 0; i < 4; i++) after(1 + i * 6, () => { tE(h, "ring", up(p, i * 0.6), { ...C2(...col(h), 0.8), life: 0.9, s0: 1, s1: 3.4, t1: T.ringsoft, nf: 1 }, 1); orbit(h, p, 1.1, col(h), T.rock, 5, { d: 1, rise: 2, size: 0.18 }); }); } });
def("mg_confusion", P.MIND, "mind", { act(h, v) { const p = up(v.pos, 1), R = h.R; for (let i = 0; i < 3; i++) after(1 + i * 6, () => { tE(h, "ring", up(v.pos, 0.3 + i * 0.7), { ...C2(...col(h), 0.85), life: 1, s0: 1, s1: R * 2, t1: T.runering, nf: 1, spin: i % 2 ? -120 : 120 }, 1); orbit(h, p, 1, col(h), T.star, 16, { r1: R * 0.95, life: 1.3, sw: i % 2 ? -160 : 160, size: 0.4, lin: 1, spin: 200 }); }); } });
def("mg_dominate", P.MIND, "mind", { act(h, v) { const t = v.at, hd = up(t, 1.1), g = groundOf(h, t);
  S_(h, "mob.evocation_illager.prepare_attack", t, 0.8, 0.7); seal(h, g, 7, { life: 1.9 }); blackPillar(h, g, 1.2, 5, 16, 1); for (const s of [-1, 1]) body(h.c.dim, "hand_ghost", V(g.x + s * 1.5, g.y, g.z), 1.7, { hold: 34, yaw: s * 90 });   // duas mãos fantasmas fecham a mente do alvo
  after(9, () => { flash(h, hd, [1, 1, 1], 3, 0.3); bigDome(h, g, 2.2, [h.F.hot, h.F.main], { d: 1, ps: 0.2, n: 22, a: 0.7, life: 1 }); tE(h, "ring", hd, { ...C2(...col(h)), life: 0.7, s0: 0.6, s1: 8, t1: T.ringsoft }, 1); }); tE(h, "plane", up(groundOf(h, t), 0.08), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 1, life: 1.9, size: 2.4, rot: 70, tile: TC.summon }); for (let i = 0; i < 3; i++) after(1 + i * 4, () => rod(h, up(v.pos, 1.3), hd, [h.F.hot, h.F.main], 0.34, 0.9, { t1: T.runering, k: 1.4, src: 0.08, len: 0.5 })); for (const tl of [0, 60, -60]) orbit(h, hd, 1.8, col(h), T.glow, 20, { ...ringPlane(tl, 30), r1: 0.6, size: 0.14, sw: 300, life: 1.3 }); inw(h, hd, 2.6, col(h), 20); } });
def("mg_mental_crush", P.MIND, "mind", { ...kNo, body: null, rel(h, x) { rod(h, x.from, up(x.at, 0.6), col(h), 0.24, x.Ts + 0.3, { t1: T.glow, k: 1.5 }); },
  imp(h, at, g, R) { const hd = up(at, 1.1); S_(h, "mob.warden.heartbeat", at, 1, 0.7); for (const tl of [0, 45, 90, 135]) orbit(h, hd, R * 1.1, col(h), T.glow, 20, { ...ringPlane(tl, 20), r1: 0.25, life: 0.6, size: 0.22, sw: 200, lin: 1 }); inw(h, hd, R * 1.4, [h.F.main, h.F.sec], 30);
    after(10, () => { flash(h, hd, h.F.hot, 2.4, 0.3); floor(h, hd, 2.2, col(h), T.crack, 12, { size: 1.1, life: 0.6, b0: 0, b1: 180 }); sparks(h, hd, [[1, 0.5, 0.6], h.F.main], R, 26); }); } });
def("mg_hypnos", P.DREAM, "mind", { act(h, v) { const g = groundOf(h, v.at), m = up(g, 5); seal(h, g, h.R * 2.1, { tile: { pid: "seal", tile: TS.star }, life: 1.9 }); tE(h, "shell", m, { ...C2([1, 1, 1], h.F.hot), life: 1.9, r0: 0, r1: 0, rj: 0, size: 1.7, grow: 0.15, t0: T.moon, rr: 0, fo: 3 }, 1); tE(h, "shell", m, { ...C2(h.F.main, h.F.sec, 0.5), life: 1.9, r0: 0, r1: 0, rj: 0, size: 3.6, t0: T.glow }, 2);
  for (let i = 0; i < 3; i++) after(1 + i * 9, () => { floor(h, up(g, 4), h.R, col(h), T.star, 14, { life: 1.8, rise: -2, size: 0.18 }); smoke(h, g, 0.6, h.R, [0.6, 0.6, 0.95], 9, { a: 0.4, size: 1.6 }); }); } });
// ================================================================== RAIO
def("mg_thunder", P.STORM, "bolt", { keepImp: true, body: null, imp(h, at, g, R) { bolts(h, g, R, 5); } });
GRAND_IMP.mg_thunder = (h, at, g, R) => { cloudCeiling(h, g, R, 15, [0.05, 0.05, 0.09], 14, 1.8); for (let i = 0; i < 3; i++) after(1 + i * 3, () => { zap(h, V(g.x + rnd(-3, 3), g.y + 26, g.z + rnd(-3, 3)), g, 1.7 - i * 0.35, 0.4); flash(h, up(g, 0.8), [1, 1, 1], 3, 0.2); S_(h, "ambient.weather.lightning.impact", at, 1, 1 - i * 0.12); }); skyColumn(h, g, 1.8, 30, col(h), { n: 2, life: 0.6, gin: 0.06 }); screenFx(h, at, R, { amp: 0.35, fade: [235, 235, 255] }); };
def("mg_thunder_lance", P.STORM, "bolt"); def("mg_thunder_orb", P.STORM, "bolt");
def("mg_thunder_blast", P.STORM, "bolt", { keepImp: true, body: null, imp(h, at, g, R) { bolts(h, g, Math.max(3, R * 1.6), 5); } });
GRAND_IMP.mg_thunder_blast = (h, at, g, R, x) => { const f = x?.from; if (!f) return; rod(h, f, x.at, [h.F.main, h.F.sec], 2.6, 0.7, { t1: T.glow, a: 0.6, k: 0.9, len: 3, src: 0.3 }); rod(h, f, x.at, [[1, 1, 1], h.F.hot], 0.7, 0.6, { t1: T.glow, k: 1.2, len: 2.4 }); const n = 5; for (let i = 0; i < n; i++) after(1 + i * 2, () => zap(h, lerpP(f, x.at, i / n), lerpP(f, x.at, (i + 1) / n), 1.5, 0.35)); for (let i = 1; i < 5; i++) after(i * 2, () => orbit(h, lerpP(f, x.at, i / 5), 0.4, col(h), T.glow, 22, { ...facing(x.dir), r1: 3.2, life: 0.5, size: 0.22, sw: 0 })); screenFx(h, f, 10, { amp: 0.4, fade: [225, 225, 255] }); };
/** plano perpendicular à direção (anéis em volta de um feixe) */
function facing(d) { const l = Math.hypot(d.x, d.z) || 1, u = V(-d.z / l, 0, d.x / l), w = V(d.y * u.z, d.z * u.x - d.x * u.z, -d.y * u.x); return { px: u.x, py: u.y, pz: u.z, qx: w.x, qy: w.y, qz: w.z, nx: d.x, ny: d.y, nz: d.z }; }
// ================================================================== LUZ
def("mg_solar_wave", P.HOLY, "light", { ...kNo, body: null, rel(h, x) { const rg = h.sk.exec.range, g = groundOf(h, x.pos), y = (Math.atan2(x.dir.z, x.dir.x) * 180) / Math.PI; flash(h, x.from, [1, 1, 1], 1.6, 0.25); for (let i = 0; i < 4; i++) after(1 + i * 3, () => tE(h, "shell", up(g, 0.5 + i * 0.5), { ...C2([1, 1, 1], h.F.main), life: 0.6, a0: y - 47, span: 95, r0: 1, r1: rg, b0: 86, b1: 90, rj: 0.02, size: 1.1, t0: i % 2 ? T.rays : T.glow, rr: 1, fo: 1.2, lin: 1 }, 26)); fwd(h, x, rg * 1.1, [[1, 1, 0.9], h.F.main], 40, { sp: 0.9, w: 0.16, len: 2.2 }); } });
def("mg_solar_beam", P.HOLY, "light", { keepImp: true, body: null, imp(h, at, g, R) { flash(h, at, [1, 1, 0.9], 1.8, 0.25); tE(h, "shell", at, { ...C2(...col(h)), life: 0.7, r0: 0.3, r1: 1.4, b0: 0, b1: 180, size: 0.5, ...FIRE }, 14); } });
def("mg_solar_rain", P.HOLY, "light");
def("mg_solar_flare", { ...P.HOLY, main: [1, 0.8, 0.32] }, (h, f, m) => { CAST.light(h, f, m); tE(h, "shell", up(f, 6), { ...C2([1, 1, 0.95], h.F.main), life: 1.7, r0: 0, r1: 0, rj: 0, size: 2, grow: 1, t0: T.flare }, 2); inw(h, up(f, 6), 7, col(h), 26, { w: 0.14, len: 2 }); }, { ...kNo, res: (h, g, R) => floor(h, up(g, 3), R * 0.9, col(h), T.star, 26, { life: 2, rise: -1.2, size: 0.24 }) });
GRAND_IMP.mg_solar_flare = (h, at, g, R) => { const c = up(g, 6); S_(h, "random.explode", at, 1, 0.8); tE(h, "shell", c, { ...C2([1, 1, 1], h.F.main), life: 1.1, r0: 0, r1: 0, rj: 0, size: 7, grow: 0.9, t0: T.flare, fo: 1.5 }, 2); tE(h, "streak", c, { ...C2([1, 1, 0.92], h.F.main), life: 0.9, dist: R * 1.2, fy: 0.45, lo0: 0.8, w: 0.6, len: 9, t1: T.streak, fo: 1.2 }, 60);
  bigDome(h, g, R, [[1, 1, 0.9], h.F.main], { ps: 0.16, n: 44, life: 1.2, a: 0.6 }); after(5, () => { tE(h, "ring", c, { ...C2([1, 1, 1], h.F.hot), life: 1.1, s0: 2, s1: R * 2.6, t1: T.ringsoft }, 2); tE(h, "shell", c, { ...C2(h.F.main, h.F.sec, 0.8), life: 1.3, r0: 1, r1: R * 0.8, b0: 60, b1: 120, sw: 20, size: 2.4, ...FIRE }, 30); }); screenFx(h, at, R, { amp: 0.4, sec: 1, fade: [255, 252, 225], hold: 0.12, out: 0.6 }); };
// ================================================================== TREVAS E NECROMANCIA
def("mg_darkness", P.SHADE, "dark", { act(h, v) { const g = groundOf(h, v.pos), R = h.R; for (let i = 0; i < 3; i++) after(1 + i * 7, () => { bigDome(h, g, R * (0.5 + i * 0.25), [h.F.sec, h.F.dark], { d: true, ...SMOKE, ps: 0.2, n: 26, life: 1.8, a: 0.8, sw: 24 }); smoke(h, g, 1, R, h.F.dark, 16, { a: 0.8, size: 2.6 }); }); tE(h, "ring", up(g, 0.1), { ...C2(...col(h)), life: 1.2, s0: 1, s1: R * 2, t1: T.ringsoft }, 2); } });
def("mg_dark_cube", P.SHADE, "dark");
def("mg_shadow_bind", P.SHADE, "dark", { ...kNo, body: null, rel(h, x) { const a = groundOf(h, x.pos), b = groundOf(h, x.at), n = 7; for (let i = 0; i < n; i++) after(1 + Math.round((i / n) * Math.max(3, x.Ts * 20)), () => tE(h, "shelld", up(lerpP(a, b, (i + 0.5) / n), 0.06), { ...C2(h.F.dark, h.F.sec, 0.95), life: 1.1, r0: 0, r1: 0.4, b0: 90, b1: 90, size: 0.8, t0: T.rift, rr: 1 }, 4)); },
  imp(h, at, g) { S_(h, "mob.warden.dig", at, 0.8, 0.8); body(h.c.dim, "tendril", g, 1.9, { hold: h.sk.exec.sec * 20 - 10, yaw: rnd(0, 360) }); smoke(h, g, 0.3, 2.4, h.F.dark, 14, { a: 0.85, size: 1.4 }); tE(h, "ring", up(g, 0.08), { ...C2(...col(h)), life: 1.2, s0: 5, s1: 1.6, t1: T.ringsoft, nf: 1 }, 2); } });
def("mg_dark_cannon", P.SHADE, "dark", { ...kNo, body: null, imp(h, at, g, R) { blackPillar(h, g, Math.max(2, R), 5, 26, 1.1); floor(h, at, R * 1.4, col(h), T.crack, 10, { size: 1.2, b0: 0, b1: 180 }); } });
GRAND_IMP.mg_dark_cannon = (h, at, g, R, x) => { const f = x?.from; if (!f) return; rod(h, f, x.at, [h.F.main, h.F.sec], 3.4, 0.9, { t1: T.glow, a: 0.75, k: 0.8, len: 3.2, src: 0.25 }); rod(h, f, x.at, [[0.03, 0.01, 0.06], [0.01, 0, 0.02]], 1.5, 0.9, { d: 1, t1: T.glow, k: 1.4, len: 2.8, max: 70 }); rod(h, f, x.at, [h.F.dark, h.F.sec], 1, 1.1, { d: 1, t1: T.smokeA0, k: 0.9, src: 0.9, len: 1 }); for (let i = 1; i < 6; i++) after(i * 2, () => orbit(h, lerpP(f, x.at, i / 6), 0.8, col(h), T.glow, 22, { ...facing(x.dir), r1: 2.8, life: 0.6, size: 0.24, sw: 120 })); S_(h, "mob.wither.shoot", f, 1, 0.5); screenFx(h, f, 10, { amp: 0.4, fade: [30, 10, 50] }); };
def("mg_true_darkness", P.SHADE, "dark", { ...kNo, body: null, res: (h, g, R) => smoke(h, g, R * 0.3, R, h.F.dark, 22, { a: 0.8, size: 3.6, life: 2 }) });
GRAND_IMP.mg_true_darkness = (h, at, g, R) => { S_(h, "mob.warden.roar", at, 1, 0.6); for (let i = 0; i < 3; i++) after(1 + i * 9, () => bigDome(h, g, R * (0.55 + i * 0.22), [h.F.sec, h.F.dark], { d: true, ...SMOKE, ps: 0.22, n: 34, life: 1.9, a: 0.95, sw: 18 })); tE(h, "shelld", up(g, 3), { ...C2([0.01, 0, 0.02], [0.01, 0, 0.02]), life: 1.9, r0: 0, r1: 0, rj: 0, size: R * 0.42, grow: 0.5, t0: T.voidorb, fo: 5 }, 1); inw(h, up(g, 2), R * 1.3, [h.F.hot, h.F.main], 60, { w: 0.14, len: 2.6, life: 1.1 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; blackPillar(h, V(g.x + Math.cos(a) * R * 0.8, g.y, g.z + Math.sin(a) * R * 0.8), 1.4, 7, 8, 1.6); } screenFx(h, at, R, { amp: 0.45, sec: 1.4, fade: [4, 0, 10], hold: 0.25, out: 0.8 }); };
const undead = (n) => ({ act(h, v) { const c = v.pos; for (let i = 0; i < n; i++) { const a = 0.7 + (i * 6.283) / n, g = groundOf(h, V(c.x + Math.cos(a) * 2.6, c.y, c.z + Math.sin(a) * 2.6)); seal(h, g, 2.6, { tile: { pid: "plane", tile: TC.summon }, life: 1.8 }); after(2 + i * 2, () => { body(h.c.dim, "hand_ghost", g, 0.75, { hold: 24, yaw: rnd(0, 360) }); smoke(h, g, 0.2, 1.4, h.F.dark, 7, { a: 0.8, size: 1 }); orbit(h, g, 0.9, col(h), T.spirit, 6, { rise: 1.8, size: 0.4 }); rocks(h, g, 1.2, 7); }); } S_(h, "mob.wither.spawn", c, 0.4, 1.5); } });
def("mg_lesser_undead", P.MIASMA, "dark", undead(2)); def("mg_greater_undead", P.MIASMA, "dark", undead(5));
def("mg_curse", P.MIASMA, "dark");
def("mg_curse_bind", P.MIASMA, "dark", { ...kNo, body: null, rel(h, x) { rod(h, x.from, x.at, [h.F.main, h.F.sec], 0.6, x.Ts + 0.4, { t1: T.spirit, k: 1, len: 0.6, src: 0.25 }); },
  imp(h, at, g, R) { const n = 7, sec = h.sk.exec.sec; seal(h, g, R * 2, { tile: { pid: "seal", tile: TS.gate }, life: 1.9 }); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = i ? R * rnd(0.45, 0.85) : 0; after(1 + i * 2, () => { const p = groundOf(h, V(g.x + Math.cos(a) * r, g.y + 1, g.z + Math.sin(a) * r)); body(h.c.dim, "hand_ghost", p, 1.7 + (i ? 0 : 0.7), { hold: sec * 20 - 20 - i * 2, dir: { x: g.x - p.x + 0.01, z: g.z - p.z } }); smoke(h, p, 0.2, 1.6, h.F.dark, 6, { a: 0.8 }); }); }
    for (let i = 0; i < sec; i++) after(8 + i * 20, () => { smoke(h, g, 0.5, R, h.F.dark, 10, { a: 0.7, size: 2 }); orbit(h, up(g, 0.4), R * 0.8, col(h), T.spirit, 10, { rise: 2.4, size: 0.7, life: 1.4, sw: 90 }); }); S_(h, "mob.wither.death", at, 0.5, 1.4); } });
// ================================================================== TERRA
def("mg_stone_shot", P.EARTH, "earth");
def("mg_mud_spears", P.MUD, "earth", { ...kNo, body: null, res: (h, g, R) => dust(h, g, R, h.F.sec) });
GRAND_IMP.mg_mud_spears = (h, at, g, R) => { body(h.c.dim, "spikes_mud", g, R * 0.95, { hold: 60, yaw: rnd(0, 360) }); for (let i = 0; i < 4; i++) after(2 + i * 2, () => { const a = (i / 4) * 6.283 + 0.5, p = groundOf(h, V(g.x + Math.cos(a) * R * 0.62, g.y + 1, g.z + Math.sin(a) * R * 0.62)); body(h.c.dim, "spikes_mud", p, R * 0.4, { hold: 52, yaw: i * 80 }); drops(h, up(p, 0.4), 3, 10); }); drops(h, up(g, 1), R, 40); rocks(h, g, R, 24, [h.F.hot, h.F.sec]); dust(h, g, R, h.F.sec); screenFx(h, at, R, { amp: 0.4 }); };
def("mg_mud_hand", P.MUD, "earth", { ...kNo, body: null, imp(h, at, g, R) { const n = 5; S_(h, "mob.mud_cube.big", at, 1, 0.7); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = i ? R * 0.6 : 0; after(1 + i * 2, () => { const p = groundOf(h, V(g.x + Math.cos(a) * r, g.y + 1, g.z + Math.sin(a) * r)); body(h.c.dim, "hand_mud", p, i ? 1.05 : 1.7, { hold: h.sk.exec.sec * 20 - 12, dir: { x: g.x - p.x + 0.01, z: g.z - p.z } }); drops(h, up(p, 0.3), 2, 9); rocks(h, p, 1.4, 6, [h.F.hot, h.F.sec]); }); } } });
def("mg_earth_wall", P.EARTH, "earth");
def("mg_earth_jail", P.EARTH, "earth", { ...kNo, body: null, imp(h, at, g) { S_(h, "random.explode", at, 0.7, 0.6); body(h.c.dim, "cage_rock", g, 2.3, { hold: h.sk.exec.sec * 20 - 12 }); rocks(h, g, 4, 26); dust(h, g, 3.4); after(6, () => tE(h, "ring", up(g, 0.1), { ...C2(...col(h)), life: 0.7, s0: 8, s1: 3, t1: T.ringsoft, nf: 1 }, 2)); screenFx(h, at, 6, { amp: 0.25 }); } });
def("mg_earth_spikes", P.EARTH, "earth", { ...kNo, body: null, imp(h, at, g, R) { S_(h, "dig.stone", at, 1, 0.6); body(h.c.dim, "big_rock", g, R * 1.05, { hold: 34, yaw: rnd(0, 360) }); rocks(h, g, R, 22); dust(h, g, R); } });
def("mg_earth_storm", { ...P.EARTH, hot: [0.95, 0.82, 0.55] }, "earth");
// ================================================================== VENTO, ESPAÇO
def("mg_airflow_shut", P.WIND, "wind");
def("mg_tornado_blade", P.WIND, "wind", { imp(h, at, g, R) { S_(h, "item.trident.riptide_3", at, 1, 0.8); body(h.c.dim, "funnel_wind", g, R * 1.05, { hold: 32 }); for (let i = 0; i < 3; i++) after(1 + i * 9, () => orbit(h, up(g, 0.4), R * 0.35, col(h), T.windblade, 28, { r1: R, rise: 4.5, size: 1.4, sw: 520, spin: 600, life: 1 })); sparks(h, up(g, 1.2), col(h), R * 1.2, 26, { t1: T.slash, w: 0.7, len: 0.7 }); }, res: (h, g, R) => dust(h, g, R, [0.7, 0.8, 0.75]) });
def("mg_aerial_blade", P.WIND, "wind");
def("mg_wind_gust", P.WIND, "wind", { ...kNo, body: null, rel(h, x) { const rg = h.sk.exec.range; fwd(h, x, rg, col(h), 34, { w: 0.14, len: 2.6, sp: 0.5 }); fwd(h, x, rg * 0.9, col(h), 14, { t1: T.windblade, w: 0.9, len: 0.9 }); fwd(h, x, rg * 0.7, [[0.8, 0.88, 0.84], [0.6, 0.7, 0.65]], 9, { d: 1, t1: T.smokeA0, w: 1, len: 1, life: 0.9 }); } });
def("mg_flight", P.WIND, "wind"); def("mg_gate", P.GRAV, "space");

// ================================================================== ARTES DE LUTA (aura do corpo: sem círculo mágico)
/** corte de aura que voa: lâmina em meia-lua dos dois lados do feixe */
// lâmina 3D em meia-lua que voa até o alvo; deep = ela corre rente ao chão e abre um sulco de pedra e poeira
const cutter = (w, name = "cut_gold", deep = false) => (h, x) => {
  const n = Math.max(3, Math.min(10, Math.round(x.len / 3.4))), lift = deep ? w * 0.18 : 0.1, a = up(x.from, lift), b = up(x.at, lift); let k = 0;
  fly(h, name, a, b, n, w); flash(h, lerpP(x.from, x.at, Math.min(0.5, 2.4 / Math.max(1, x.len))), h.F.hot, w * 0.5, 0.16);   // à frente do rosto: não cega em primeira pessoa
  const id = system.runInterval(() => {
    k++; const p = lerpP(a, b, k / n); if (deep) { const g = groundOf(h, V(p.x, p.y - lift - 1.1, p.z)); tE(h, "shell", up(g, 0.2), { ...C2(...col(h)), life: 0.7, r0: 0.2, r1: w * 0.22, b0: 30, b1: 90, rise: 2.6, size: 0.9, ...FIRE }, 7); if (k % 2) { rocks(h, g, w * 0.3, 6); dust(h, g, w * 0.35); } }
    else orbit(h, p, w * 0.8, col(h), T.glow, 14, { a0: (Math.atan2(x.dir.z, x.dir.x) * 180) / Math.PI - 75, span: 150, sw: 0, size: 0.4, life: 0.35 });
    sparks(h, p, col(h), w * 0.5, 8); if (k >= n) system.clearRun(id);
  }, 1);
  rod(h, a, b, col(h), deep ? 0.8 : 0.45, 0.5, { t1: T.glow, a: 0.7, k: 1 });
};
const slash3 = (h, x, n, w) => { const p = V(x.from.x + x.dir.x * 2, x.from.y - 0.3, x.from.z + x.dir.z * 2); tE(h, "shell", p, { ...C2([1, 1, 1], h.F.main), life: 0.3, r0: 0.1, r1: 0.6, b0: 0, b1: 180, size: w, t0: T.slash, rr: 1, fo: 2 }, n); sparks(h, p, col(h), 3.4, 22); };
const hitAura = (h, at, g, R) => { flash(h, at, h.F.hot, 1 + R * 0.25, 0.25); sparks(h, at, col(h), R * 1.4, 28); shockRing(h, g, R, col(h)); };
def("bw_earthshatter_kick", P.EARTH, "earth", { ...kNo, body: null, imp(h, at, g, R) { S_(h, "random.explode", at, 1, 0.7); bigWaves(h, g, R, col(h), 2, 3); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; after(1 + (i % 3), () => body(h.c.dim, "big_rock", groundOf(h, V(g.x + Math.cos(a) * R * 0.6, g.y + 1, g.z + Math.sin(a) * R * 0.6)), 1.5 + (i % 2) * 0.6, { hold: 22, yaw: i * 60 })); } rocks(h, g, R, 30); dust(h, g, R); floor(h, g, R * 0.8, col(h), T.crack, 9, { size: 1.6, life: 1.4 }); } });
def("bw_aura_slash", P.AURA, "aura", { ...kNo, body: null, rel: cutter(3.4), imp: hitAura });
def("bw_ogre_cannon", P.OGRE, "aura", { ...kNo, body: null, rel: cutter(5.2, "cut_ogre", true), imp(h, at, g, R) { hitAura(h, at, g, R * 1.4); tE(h, "shell", g, { ...C2(...col(h)), life: 0.9, r0: 0.4, r1: 2.4, b0: 20, b1: 90, rise: 2.4, size: 1, ...FIRE }, 18); } });
def("bw_heavy_slash", P.AURA, "aura", { ...kNo, body: null, rel(h, x) { slash3(h, x, 4, 3.4); const g = groundOf(h, V(x.pos.x + x.dir.x * 3.5, x.pos.y + 1, x.pos.z + x.dir.z * 3.5)); after(2, () => { rod(h, up(g, 7), g, [[1, 1, 1], h.F.main], 0.9, 0.35, { t1: T.glow, k: 2.4 }); body(h.c.dim, "spikes_rock", g, 1.6, { hold: 16 }); rocks(h, g, 3, 18); dust(h, g, 2.6); }); } });
def("bw_aura_sword", P.AURA, "aura", { act: auraOn(T.slash, { n: 10, v: { size: 0.7 } }) });
def("bw_ogre_guillotine", P.OGRE, "aura", { act: auraOn(T.ember, { R: 7, f: (h, f) => { tE(h, "shell", f, { ...C2(...col(h)), life: 1, stag: 0.5, r0: 1.1, r1: 0.7, b0: 90, b1: 90, rise: 4.6, size: 0.9, ys: 2, ...FIRE }, 30); rod(h, up(f, 9), up(f, 2.4), [[1, 1, 1], h.F.main], 1.2, 0.5, { t1: T.glow, k: 3 }); } }) });
def("bw_five_petals", { ...P.SAKURA, hot: [1, 1, 1] }, "aura"); def("bw_eight_petals", P.SAKURA, "aura");
for (const id of ["bw_five_petals", "bw_eight_petals"]) SIG[id].act = () => { /* golpes em SHOT.petal */ };
def("bw_magic_bullet", P.AURA, null); def("bw_eight_palms", P.SHADE, null); def("bw_death_march", P.AURA, "aura"); def("bw_elephant_stampede", P.AURA, "aura");
def("bw_max_bullet", P.AURA, "aura", { ...kNo, body: null, rel(h, x) { fly(h, "aura_gold", x.from, x.at, Math.max(3, Math.round(x.Ts * 20)), 3.6); rod(h, x.from, x.at, col(h), 1.8, x.Ts + 0.5, { t1: T.glow, a: 0.6, k: 0.8, len: 2.6 }); }, imp(h, at, g, R) { S_(h, "random.explode", at, 1, 0.8); boom(h, at, col(h), R * 1.2, 0.8); bigDome(h, g, R, col(h), { ps: 0.18, n: 40, life: 0.9 }); bigWaves(h, g, R, col(h), 2, 4); sparks(h, up(g, 1), col(h), R * 1.4, 44, { w: 0.16, len: 2.4 }); }, res: ember });
def("bw_diamond_path", P.STEEL, "aura", { act: auraOn(T.shard, { f: (h, f) => { tE(h, "shell", up(f, 1), { ...C2([1, 1, 1], h.F.main), life: 1.1, r0: 2, r1: 0.95, b0: 0, b1: 180, size: 0.5, t0: T.hexcell, rr: 0 }, 34); after(8, () => { flash(h, up(f, 1), [1, 1, 1], 1.4, 0.25); sparks(h, up(f, 1), col(h), 2.4, 20, { t1: T.shard, w: 0.22, len: 0.3 }); }); } }) });
def("bw_haze", P.MIST, "aura", { act: SIG.mg_invisible.act }); def("bw_formhide", P.MIST, "aura", { act: SIG.mg_invisible.act });
def("bw_aura_shield", P.AURA, "aura");
def("bw_battlewill", P.AURA, "aura", { act: auraOn(T.ember, { f: (h, f) => inw(h, up(f, 1), 2.6, [[0.6, 0.85, 1], h.F.main], 26) }) });
def("bw_instant_move", P.AURA, null, { act(h, v) { const a = up(v.from ?? v.pos, 0.3), b = up(v.at, 0.3); rod(h, a, b, col(h), 0.5, 0.5, { t1: T.glow, a: 0.7, k: 1.2 }); rod(h, up(a, 0.8), up(b, 0.8), [[1, 1, 1], h.F.main], 0.12, 0.4); shockRing(h, up(a, -0.2), 1.6, col(h)); shockRing(h, up(b, -0.2), 1.6, col(h)); } });
def("bw_violent_break", P.OGRE, "aura", { act: auraOn(T.ember, { R: 9, f: (h, f) => { shockRing(h, f, 4, col(h)); tE(h, "shell", f, { ...C2(...col(h)), life: 1, stag: 0.6, r0: 1.4, r1: 0.6, b0: 90, b1: 90, rise: 5, size: 1, ys: 2, ...FIRE }, 34); rocks(h, f, 2.4, 14); S_(h, "random.explode", f, 0.5, 1.3); } }) });
def("bw_air_flight", P.AURA, "aura");

// ================================================================== ZONAS (duram)
const Hh = (z) => z.sk.exec.height ?? 6;
/** mantém um corpo pelo tempo da zona (renova se o tempo da entidade for menor) */
const keep3d = (z, name, sz, o = {}) => { z.b = body(z.player.dimension, name, o.at ?? z.at, sz, { yaw: o.yaw ?? 0 }); z.bs = sz; };
const endBody = (h, z) => { if (z.b) fade(z.b, z.bs); z.b = null; };
const ZONE = {
  mg_fire_wall: { start(h, z) { band(h, z, col(h), 7, { ...FIRE, rise: 3, hj: 0.6, size: 1.35, ys: 1.7, life: 1 }); S_(h, "fire.ignite", z.at, 1, 0.6); }, pulse(h, z, i) { band(h, z, col(h), 6, { ...FIRE, rise: 3, hj: 0.7, size: 1.4, ys: 1.7, life: 1.15 }); if (i % 2 === 0) { strip(h, z, [h.F.main, h.F.sec], 12, { ...FIRE, rise: 1.6, size: 1.5, ys: 1.2 }); strip(h, z, [h.F.dark, h.F.dark], 6, { d: 1, ...SMOKE, rise: 3, hj: 3, size: 1.2, a: 0.45, life: 1.4 }); strip(h, z, col(h), 6, { t0: T.ember, rise: 4, size: 0.13, hj: 2 }); } if (i % 5 === 0) S_(h, "fire.fire", z.at, 1, 0.8); } },
  mg_fire_storm: { start(h, z) { seal(h, z.at, z.R * 2, { tile: { pid: "plane", tile: TC.hellflare }, life: 1.9 }); screenFx(h, z.at, z.R, { amp: 0.3, sec: 1.2 }); }, pulse(h, z, i) { for (let k = 0; k < 2; k++) { const p = groundOf(h, up(spot(z.at, z.R * 0.9), 1)); tE(h, "shell", p, { ...C2(...col(h)), life: 0.9, stag: 0.2, r0: 0.5, r1: 1.9, b0: 20, b1: 90, rise: 5.5, size: 1.5, ys: 1.7, ...FIRE }, 12); tE(h, "column", p, { ...C2(...col(h), 0.7), life: 0.7, h: 7, w: 1.6, t1: T.fireA0 }, 2); boom(h, up(p, 1), col(h), 2.6, 0.6); } if (i % 3 === 0) { tE(h, "shell", z.at, { ...C2(h.F.main, h.F.sec, 0.8), life: 1.4, r0: z.R, r1: z.R * 0.95, b0: 89, b1: 90, rise: 2.4, sw: 40, size: 1.4, ys: 1.6, ...FIRE }, 34); smoke(h, up(z.at, 5), z.R * 0.3, z.R, h.F.dark, 10, { size: 3, a: 0.6 }); floor(h, z.at, z.R, col(h), T.ember, 18, { rise: 3.4, size: 0.16 }); } if (i % 2 === 0) S_(h, "mob.ghast.fireball", z.at, 0.8, 0.6); } },
  mg_acid_rain: { start(h, z) { cloudCeiling(h, z.at, z.R, 10, [0.16, 0.22, 0.1], 20, 2); }, pulse(h, z, i) { if (i % 2 === 0) cloudCeiling(h, z.at, z.R, 10, [0.16, 0.22, 0.1], 14, 2); steady(h, z.at, z.R, 10, h.F.main, { len: 2, w: 0.13 }); floor(h, z.at, z.R, col(h), T.bubble, 16, { size: 0.3, grow: 0.5, life: 1.2 }); if (i % 3 === 0) { smoke(h, z.at, 1, z.R, [0.4, 0.6, 0.2], 8, { a: 0.3 }); S_(h, "ambient.weather.rain", z.at, 0.6, 0.8); S_(h, "random.fizz", z.at, 0.5, 0.6); } } },
  mg_sleep_mist: { pulse(h, z, i) { smoke(h, z.at, 0.5, z.R, i % 2 ? [0.62, 0.62, 0.95] : [0.8, 0.82, 1], 16, { a: 0.55, size: 2.3, rise: 0.5, life: 1.9, sw: 14 }); floor(h, up(z.at, 0.4), z.R, col(h), T.star, 9, { size: 0.18, rise: 0.7, life: 1.6 }); if (i % 3 === 0) orbit(h, up(z.at, 1), z.R * 0.7, col(h), T.moon, 3, { size: 0.4, sw: 40, life: 1.8, rr: 0 }); } },
  mg_healing_rain: { start(h, z) { seal(h, z.at, z.R * 2, { tile: { pid: "seal", tile: TS.holy }, life: 1.9 }); }, pulse(h, z, i) { steady(h, z.at, z.R, 8, [0.8, 1, 0.7], { w: 0.12, len: 1.7, a: 0.85, fall: 0.8 }); floor(h, z.at, z.R, col(h), T.star, 16, { rise: 1.8, size: 0.2, life: 1.5 }); if (i % 2 === 0) { tE(h, "ring", up(z.at, 0.1), { ...C2(...col(h), 0.6), life: 1.2, s0: 1, s1: z.R * 2, t1: T.ringsoft }, 1); seal(h, z.at, z.R * 2, { tile: { pid: "seal", tile: TS.holy }, life: 1.9, a: 0.5, gin: 0.05 }); } if (i % 3 === 0) S_(h, "random.orb", z.at, 0.5, 1.3); } },
  mg_anti_shock: { start(h, z) { shockRing(h, z.at, z.R, col(h)); }, pulse(h, z) { bigDome(h, z.at, z.R, col(h), { t0: T.hexcell, ps: 0.12, n: 40, a: 0.5, life: 1.3, sw: 6, k0: 0.99, rr: 0 }); tE(h, "ring", up(z.at, 0.1), { ...C2(...col(h), 0.8), life: 1.2, s0: z.R * 2.4, s1: z.R * 2.45, t1: T.ringsoft, nf: 1 }, 1); } },
  mg_anti_magic: { start(h, z) { shockRing(h, z.at, z.R, col(h)); seal(h, z.at, z.R * 2, { tile: { pid: "seal", tile: TS.void }, life: 1.9 }); }, pulse(h, z, i) { bigDome(h, z.at, z.R, [h.F.main, h.F.sec], { t0: T.hex, ps: 0.12, n: 34, a: 0.55, life: 1.3, sw: -8, k0: 0.99, rr: 0 }); orbit(h, up(z.at, 1.2), z.R, col(h), T.runering, 16, { sw: 30, size: 0.6, life: 1.3 }); if (i % 2) seal(h, z.at, z.R * 2, { tile: { pid: "seal", tile: TS.void }, life: 1.9, a: 0.45, gin: 0.05 }); } },
  mg_thunder_orb: {
    start(h, z) { z.o = up(z.at, z.sk.exec.lift); keep3d(z, "aura_thunder", 3.4, { at: z.o }); S_(h, "ambient.weather.thunder", z.at, 0.9, 1.3); flash(h, z.o, [1, 1, 1], 4.5, 0.35); shockRing(h, z.at, z.R, col(h)); sparks(h, z.o, col(h), 5, 26); },
    pulse(h, z, i, total, list) {
      const c = z.o, ev = z.sk.exec.every, g = up(z.at, 0.1);
      for (let k = 0; k * 4 < ev; k++) after(k * 4, () => {   // raios sem parar: em volta da esfera e dela para o chão
        tE(h, "shell", c, { ...C2(...col(h)), life: 0.45, r0: 1.7, r1: 2.5, b0: 0, b1: 180, size: 1.25, t0: T.bolt0, nf: 3, fps: 20, rr: 1 }, 7);
        const a = rnd(0, 6.283), r = rnd(0.25, 0.95) * z.R; zap(h, c, V(c.x + Math.cos(a) * r, z.at.y, c.z + Math.sin(a) * r), 0.8, 0.32); if (k % 2 === 0) flash(h, c, h.F.main, 5.2, 0.4);
      });
      for (const e of list) { const p = hitCenter(e); zap(h, c, p, 1.3, 0.4); zap(h, c, p, 0.8, 0.3); flash(h, p, h.F.hot, 1.6, 0.25); sparks(h, p, col(h), 2.4, 9); } if (list.length) S_(h, "ambient.weather.lightning.impact", c, 0.5, 1.5);
      if (i % 2 === 0) tE(h, "ring", g, { ...C2(...col(h), 0.6), life: 1.3, s0: z.R * 2.35, s1: z.R * 2.45, t1: T.ringsoft, nf: 1 }, 1); if (i % 3 === 0) seal(h, g, z.R * 1.7, { life: 1.8 });
    },
    end(h, z) { endBody(h, z); S_(h, "ambient.weather.thunder", z.at, 0.8, 1.5); flash(h, z.o, [1, 1, 1], 5, 0.3); tE(h, "ring", z.o, { ...C2([1, 1, 1], h.F.main), life: 0.5, s0: 1, s1: z.R * 2, t1: T.ringsoft }, 1); bolts(h, up(z.at, 0.2), z.R * 0.8, 7); sparks(h, z.o, col(h), 7, 34); },
  },
  mg_dark_cube: { start(h, z) { keep3d(z, "dark_cube", z.R * 1.7); S_(h, "mob.wither.ambient", z.at, 0.8, 0.5); shockRing(h, z.at, z.R, col(h)); }, pulse(h, z, i) { const c = up(z.at, z.R * 0.85); inw(h, c, z.R * 1.7, [h.F.hot, h.F.main], 14, { w: 0.12, len: 1.8 }); if (i % 2 === 0) smoke(h, z.at, z.R * 0.6, z.R * 1.2, h.F.dark, 9, { a: 0.75, size: 2 }); if (i % 4 === 0) floor(h, z.at, z.R, col(h), T.crack, 5, { size: 1.6, life: 1.4 }); }, end: endBody },
  mg_curse: { start(h, z) { seal(h, z.at, z.R * 2, { tile: { pid: "seal", tile: TS.gate }, life: 1.9 }); }, pulse(h, z, i) { smoke(h, z.at, 0.5, z.R, i % 2 ? h.F.dark : h.F.sec, 15, { a: 0.7, size: 2.2, life: 1.9, sw: 16 }); if (i % 2 === 0) { const p = spot(z.at, z.R * 0.8); orbit(h, p, 0.8, col(h), T.spirit, 5, { rise: 2.4, size: 0.55, life: 1.5 }); } if (i % 3 === 0) { body(z.player.dimension, "hand_ghost", groundOf(h, up(spot(z.at, z.R * 0.75), 1)), 0.9, { hold: 30, yaw: rnd(0, 360) }); S_(h, "mob.wither.ambient", z.at, 0.4, 0.6); } } },
  mg_earth_storm: { start(h, z) { keep3d(z, "funnel_sand", z.R * 0.95); }, pulse(h, z, i) { if (z.b) { try { z.b.teleport(z.at); } catch { /* ignore */ } } tE(h, "shelld", z.at, { ...C2([0.62, 0.5, 0.36], [0.35, 0.27, 0.2]), life: 1.2, r0: z.R * 0.75, r1: z.R, b0: 90, b1: 90, sw: 300, rj: 0.25, rise: 3.4, hj: 4, size: 0.7, t0: T.rock, rr: 1, spin: 240 }, 14); smoke(h, z.at, z.R * 0.7, z.R, [0.7, 0.58, 0.4], 12, { a: 0.5, size: 2.4, sw: 220, b0: 90, rise: 2.4, life: 1.2 }); if (i % 4 === 0) S_(h, "mob.breeze.idle_ground", z.at, 0.8, 0.5); }, end: endBody },
  mg_airflow_shut: { pulse(h, z, i) { const c = up(z.at, z.R * 0.55); inw(h, c, z.R * 1.15, col(h), 26, { len: 2, w: 0.09, fy: 0.8 }); tE(h, "shell", c, { ...C2(h.F.hot, h.F.main, 0.55), life: 0.8, r0: z.R, r1: z.R * 0.9, b0: 0, b1: 180, sw: 90, size: 0.7, t0: T.sheen, rr: 1 }, 20); orbit(h, c, z.R * 0.95, col(h), T.windblade, 8, { ...ringPlane(rnd(0, 180), rnd(0, 180)), size: 0.9, sw: -340, r1: z.R * 0.2, lin: 1 }); if (i % 3 === 0) S_(h, "mob.breeze.inhale", c, 0.7, 0.8); } },
  mg_aerial_blade: { start(h, z) { keep3d(z, "funnel_wind", z.R * 0.7); }, pulse(h, z) { inw(h, up(z.at, 1.4), z.R * 1.1, col(h), 22, { len: 2.6, w: 0.12, fy: 0.25, life: 0.6 }); orbit(h, up(z.at, 0.4), z.R, col(h), T.windblade, 10, { r1: 2, lin: 1, size: 1.2, sw: 260, life: 0.7 }); }, end(h, z) { endBody(h, z); const c = up(z.at, 1.4); S_(h, "item.trident.riptide_3", z.at, 1, 0.6); S_(h, "random.explode", z.at, 0.8, 1.2); for (let i = 0; i < 4; i++) after(1 + i * 2, () => { orbit(h, c, 1.5, [[1, 1, 1], h.F.main], T.slash, 12, { ...ringPlane((i % 2 ? -1 : 1) * 14 * i, i * 45), r1: z.R, size: 3, sw: 120, life: 0.5, spin: 200 }); tE(h, "ring", up(z.at, 0.4 + i * 0.6), { ...C2([1, 1, 1], h.F.main), life: 0.7, s0: 2, s1: z.R * 2.2, t1: T.ringsoft }, 1); }); screenFx(h, z.at, z.R, { amp: 0.4, fade: [225, 255, 240] }); } },
};
// ================================================================== GOLPES EM SEQUÊNCIA
const lanceShot = (name, sz, w) => (h, a, b, tk) => { const f = lerpP(a, b, Math.min(0.2, 0.9 / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)))); fly(h, name, up(f, -0.15), b, tk, sz); rod(h, up(f, -0.15), b, [h.F.hot, h.F.main], w, tk / 20 + 0.3, { t1: T.glow, a: 0.55, k: 0.9, len: 2 }); };
const orbShot = (name, sz) => (h, a, b, tk) => { fly(h, name, up(a, -0.2), b, tk, sz); rod(h, up(a, -0.2), b, [h.F.hot, h.F.main], sz * 0.4, tk / 20 + 0.25, { t1: T.glow, a: 0.6, k: 0.9 }); };
const petal = (h, player, c, i, n) => { const a = (i / n) * 6.283, r = V(Math.cos(a) * 1.3, Math.sin(a) * 1.1, Math.sin(a * 1.7) * 0.8), p = V(c.x + r.x, c.y + r.y, c.z + r.z); rod(h, p, V(c.x - r.x * 0.8, c.y - r.y * 0.8, c.z - r.z * 0.8), [[1, 1, 1], h.F.main], 0.2, 0.28, { k: 6 }); tE(h, "shell", c, { ...C2([1, 1, 1], h.F.main), life: 0.25, r0: 0, r1: 0.1, rj: 0, size: 2.4, t0: T.slash, rr: 1 }, 1); tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), life: 1.3, r0: 0.3, r1: 2, b0: 0, b1: 150, rise: -0.4, sw: 60, size: 0.24, t0: T.petal, nf: 2, fps: 6, rr: 1, spin: 160 }, 7);
  if (i === n - 1) after(2, () => { for (let k = 0; k < n; k++) { const q = (k / n) * 6.283; tE(h, "shell", V(c.x + Math.cos(q) * 1.3, c.y + Math.sin(q) * 1.3, c.z), { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 0, r1: 0.05, rj: 0, size: 0.85, grow: 0.3, t0: T.petal, rr: 0 }, 1); } flash(h, c, [1, 1, 1], 2, 0.25); tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), life: 1.7, r0: 0.4, r1: 3.4, b0: 0, b1: 160, rise: -0.5, sw: 80, size: 0.28, t0: T.petal, nf: 2, fps: 6, rr: 1, spin: 200 }, 36); }); };
const SHOT = {
  mg_fire_lance: { shot: lanceShot("lance_fire", 1.15, 0.6), hit(h, p) { S_(h, "random.explode", p, 0.5, 1.4); boom(h, p, col(h), 2.4, 0.5); sparks(h, p, col(h), 2.6, 16); tE(h, "shell", p, { ...C2(...col(h)), life: 0.6, r0: 0.2, r1: 1.3, b0: 0, b1: 180, size: 0.6, ...FIRE }, 10); } },
  mg_thunder_lance: { shot(h, a, b, tk) { lanceShot("lance_thunder", 1.25, 0.7)(h, a, b, tk); zap(h, up(a, -0.2), b, 0.5, 0.25); }, hit(h, p) { S_(h, "ambient.weather.lightning.impact", p, 0.6, 1.5); flash(h, p, [1, 1, 1], 1.5, 0.2); bolts(h, p, 2.6, 3); } },
  mg_stone_shot: { shot: lanceShot("lance_stone", 0.85, 0.2), hit(h, p) { S_(h, "dig.stone", p, 0.7, 0.8); rocks(h, p, 1.8, 7); smoke(h, p, 0.2, 1.1, [0.5, 0.43, 0.35], 4, { size: 0.8, a: 0.5 }); } },
  bw_magic_bullet: { shot(h, a, b, tk) { seal(h, up(a, -1.3), 3, { life: 0.9 }); flash(h, lerpP(a, b, Math.min(0.5, 1.8 / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)))), h.F.hot, 1.1, 0.16); orbShot("aura_gold", 1.15)(h, a, b, tk); }, hit: (h, p) => { flash(h, p, [1, 1, 1], 2.4, 0.22); sparks(h, p, col(h), 3.6, 22); tE(h, "ring", p, { ...C2(...col(h)), life: 0.45, s0: 0.4, s1: 4.4, t1: T.ringsoft }, 1); } },
  bw_eight_palms: { shot(h, a, b, tk, i) { orbShot("aura_dark", 1.15)(h, up(a, (i % 2) * 0.3), b, tk); }, hit(h, p, i, n) { const w = i === n - 1; flash(h, p, h.F.hot, w ? 2.6 : 1.2, 0.2); blackPillar(h, up(p, -0.6), w ? 1.6 : 0.8, w ? 5 : 2.4, w ? 22 : 7, 0.7); tE(h, "ring", p, { ...C2(...col(h)), life: 0.4, s0: 0.4, s1: w ? 7 : 3.4, t1: T.ringsoft }, 1); S_(h, "mob.wither.break_block", p, 0.35, 1.3); } },
  mg_icicle_rain: { open(h, g, R) { cloudCeiling(h, g, R, 17, [0.35, 0.42, 0.52], 18, 2); seal(h, up(g, 16), R * 1.6, { tile: { pid: "seal", tile: TS.ice }, life: 1.9 }); }, warn(h, p, r, t) { tE(h, "ring", up(p, 0.08), { ...C2(...col(h), 0.8), life: t / 20 + 0.15, s0: r * 2.6, s1: r * 1.4, t1: T.ringsoft, nf: 1 }, 1); fly(h, "lance_ice", V(p.x + 2.5, p.y + 17, p.z + 1.5), p, t, 1.9); }, strike(h, p, r, i) { S_(h, "random.glass", p, 0.5, rnd(0.7, 1.1)); if (i % 2 === 0) body(h.c.dim, "spikes_ice", p, r * 0.55, { hold: 20, yaw: rnd(0, 360) }); sparks(h, up(p, 0.4), col(h), r * 1.3, 10, { t1: T.shard, w: 0.26, len: 0.36, up: 0.5 }); smoke(h, p, 0.3, r, h.F.dark, 4, { a: 0.4, size: 1.2 }); } },
  mg_chain_explosion: { open(h, g, R) { seal(h, g, R * 2, { tile: { pid: "plane", tile: TC.hellflare }, life: 1.9 }); }, warn(h, p, r, t, i) { const l = i ? null : 1; tE(h, "shell", up(p, 0.7), { ...C2([1, 1, 0.85], h.F.main), life: t / 20 + 0.1, r0: 0, r1: 0, rj: 0, size: l ? 1.4 : 0.8, grow: 1, t0: T.flare }, 1); tE(h, "ring", up(p, 0.08), { ...C2(...col(h), 0.8), life: t / 20 + 0.1, s0: r * 2, s1: 1, t1: T.ringsoft, nf: 1 }, 1); },
    strike(h, p, r, i, n) { const k = i === n - 1 ? 1.5 : 1; S_(h, "random.explode", p, 1, rnd(0.6, 0.95)); boom(h, up(p, 1.4), [[1, 1, 0.85], h.F.main], r * 1.5 * k, 0.7); tE(h, "shell", p, { ...C2(...col(h)), life: 0.9, r0: r * 0.3, r1: r * 0.9, b0: 0, b1: 88, size: r * 0.28 * k, ys: 1.3, ...FIRE }, 12); tE(h, "ring", up(p, 0.1), { ...C2(...col(h)), life: 0.6, s0: 1, s1: r * 2.4 * k, t1: T.ringsoft }, 1); if (i % 2 === 0) smoke(h, up(p, 2.5), 0.5, r * 0.8, [0.18, 0.14, 0.12], 5, { size: 2.6, a: 0.75, b0: 0, rise: 2 }); if (i % 3 === 0) { rocks(h, p, r, 8); screenFx(h, p, r * 1.4, { amp: 0.3 * k, sec: 0.4 }); } } },
  mg_solar_rain: { open(h, g, R) { seal(h, up(g, 22), R * 1.9, { tile: { pid: "seal", tile: TS.holy }, life: 1.9 }); after(30, () => seal(h, up(g, 22), R * 1.9, { tile: { pid: "seal", tile: TS.holy }, life: 1.9, gin: 0.05 })); }, warn(h, p, r, t) { fly(h, "lance_light", V(p.x + rnd(-1, 1), p.y + 21, p.z + rnd(-1, 1)), p, t, 1.7); }, strike(h, p, r, i) { S_(h, "random.orb", p, 0.4, rnd(0.6, 0.9)); flash(h, up(p, 0.5), [1, 1, 0.9], 1.5, 0.2); tE(h, "column", p, { ...C2([1, 1, 0.95], h.F.main, 0.85), life: 0.5, h: 7, w: 0.7, t1: T.glow, gin: 0.05 }, 1); tE(h, "ring", up(p, 0.08), { ...C2(...col(h)), life: 0.5, s0: 0.4, s1: r * 2, t1: T.ringsoft }, 1); if (i % 2) sparks(h, up(p, 0.4), col(h), r, 7); } },
  bw_death_march: { open(h, g, R, n) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; body(h.c.dim, "aura_gold", V(g.x + Math.cos(a) * 2.2, g.y + 3.4, g.z + Math.sin(a) * 2.2), 0.75, { hold: 6 + i * 3 }); } tE(h, "ring", up(g, 3.4), { ...C2(...col(h)), life: 1.4, s0: 5, s1: 5.4, t1: T.runering, nf: 1, spin: 90 }, 1); h.o = g; }, warn(h, p, r, t, i, n) { const a = (i / n) * 6.283, g = h.o ?? p; fly(h, "aura_gold", V(g.x + Math.cos(a) * 2.2, g.y + 3.4, g.z + Math.sin(a) * 2.2), up(p, 0.6), t, 0.85); }, strike(h, p, r) { S_(h, "random.explode", p, 0.4, 1.5); flash(h, up(p, 0.6), h.F.hot, 1.5, 0.2); shockRing(h, p, r, col(h)); sparks(h, up(p, 0.5), col(h), r * 1.3, 12); } },
  bw_elephant_stampede: { ring(h, g, R, n, tk) { S_(h, "mob.ravager.roar", g, 0.8, 0.9); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, d = V(Math.cos(a), 0, Math.sin(a)); fly(h, "aura_gold", V(g.x + d.x, g.y + 0.9, g.z + d.z), V(g.x + d.x * R, g.y + 0.9, g.z + d.z * R), tk, 1.3); } for (let i = 0; i < 3; i++) after(1 + i * 4, () => { tE(h, "ring", up(g, 0.1), { ...C2(...col(h)), life: tk / 20 + 0.2, s0: 1, s1: R * 2.2, t1: T.ringsoft }, 1); dust(h, g, R * (0.4 + i * 0.25)); }); } },
  bw_five_petals: { petal }, bw_eight_petals: { petal },
};
// ================================================================== MURALHAS, VOO E PORTAL
const WALL = {
  mg_earth_wall: { open(h, b) { b.gfx = body(b.dim, "wall_earth", b.c, 1, { dir: b.n }); S_(h, "random.explode", b.c, 0.7, 0.6); for (let i = -1; i <= 1; i++) { const p = V(b.c.x + b.t.x * i * 3.6, b.c.y, b.c.z + b.t.z * i * 3.6); rocks(h, p, 2.4, 9); dust(h, p, 2.2); } screenFx(h, b.c, 8, { amp: 0.25 }); }, close(h, b, why) { if (!b.gfx) return; if (why === "break") { dropBody(b.gfx); for (let i = -1; i <= 1; i++) { const p = V(b.c.x + b.t.x * i * 3.4, b.c.y + 2, b.c.z + b.t.z * i * 3.4); rocks(h, p, 3.4, 16); dust(h, p, 2.6); } S_(h, "random.explode", b.c, 0.9, 0.8); } else { let k = 0; const id = system.runInterval(() => { k++; try { b.gfx.teleport(V(b.c.x, b.c.y - k * 0.45, b.c.z)); } catch { k = 99; } if (k >= 14) { system.clearRun(id); dropBody(b.gfx); } }, 1); } } },
  mg_ice_wall: { open(h, b) { b.gfx = body(b.dim, "wall_ice", b.c, 1, { dir: b.n }); shards(h, up(b.c, 1.5), 4.5, 30); }, pulse(h, b, i) { if (i % 3 === 0) { const s = rnd(-0.5, 0.5) * b.W; smoke(h, V(b.c.x + b.t.x * s, b.c.y, b.c.z + b.t.z * s), 0.3, 2.4, h.F.dark, 5, { a: 0.35, size: 1.4 }); } }, close(h, b, why) { if (!b.gfx) return; if (why === "break") { dropBody(b.gfx); for (let i = -1; i <= 1; i++) shards(h, V(b.c.x + b.t.x * i * 2.8, b.c.y + 2, b.c.z + b.t.z * i * 2.8), 5, 26); } else fade(b.gfx, 1); } },
  bw_aura_shield: { open(h, b) { flash(h, up(b.c, 1.6), h.F.hot, 1.8, 0.3); sparks(h, up(b.c, 1.6), col(h), 3, 20); } },
};
const MISC = {
  mg_flight: { trail(h, p) { const L = p.location; tE(h, "shell", up(L, 0.2), { ...C2(...col(h), 0.8), life: 0.6, r0: 0.3, r1: 1.1, b0: 90, b1: 90, sw: 420, size: 0.5, t0: T.windblade, rr: 1, spin: 400 }, 5); sparks(h, up(L, 0.2), col(h), 1.6, 4, { w: 0.05 }); } },
  bw_air_flight: { trail(h, p) { const L = p.location; tE(h, "shell", up(L, 0.1), { ...C2(...col(h)), life: 0.5, r0: 0.25, r1: 0.6, b0: 90, b1: 90, rise: -1.4, size: 0.4, ...FIRE }, 5); } },
  mg_gate: { gate(h, e, linked, i) { const f = e.dir ?? { x: 0, z: 1 }; if (!e.b || !okE(e.b)) { e.b = body(e.dim, "portal", e, 1, { dir: f }); S_(h, "portal.travel", e, 0.35, 1.4); } const c = up(e, 1.25), n = { px: -f.z, py: 0, pz: f.x, qx: 0, qy: 1, qz: 0, nx: f.x, ny: 0, nz: f.z }; orbit(h, c, 1.9, linked ? col(h) : [h.F.main, h.F.sec], T.glow, 14, { ...n, r1: 0.3, sw: 200, life: 1, size: 0.14, lin: 1 }); if (i % 8 === 0) floor(h, e, 1.4, col(h), T.star, 5, { rise: 1.4, size: 0.14 }); }, close(h, e) { if (e.b) { fade(e.b, 1); e.b = null; } } },
};

// ------------------------------------------------------------------ ligação com as regras (guiakinds.js)
/** contexto de partículas da magia para efeitos que duram (mesmo teto por magia e por jogador) */
export function fxCtx(player, sk) { const c = ctx(player); if (c.k <= 0) return null; c.sz = TIER_FX[tierOf(sk)]; return tsmCtx(c, sk, masteryLevel(player, sk.id) || 0); }
const bind = (tab, ...alt) => (player, sk) => { const f = tab[sk.id] ?? alt[0]?.[sk.id]; if (!f) return null; const h = fxCtx(player, sk); if (!h) return null; const o = {}; for (const [k, fn] of Object.entries(f)) o[k] = (...a) => { try { return fn(h, ...a); } catch (e) { console.warn(`[Etheria] visual ${sk.id}/${k}: ${e}`); } }; return o; };
export const zoneFx = bind(ZONE), shotFx = bind(SHOT), wallFx = bind(WALL), spellFx = bind(MISC);
// 8.31: peças para as habilidades únicas (systems/unicasfx.js)
export const FXK = { P, CAST, col, def, kNo, seal, base, rod, zap, floor, orbit, smoke, spot, inw, fwd, ember, dust, rocks, drops, shards, bolts, auraOn, cutter, hitAura, slash3, orbShot, petal, bind };
export const GUIA_FX = { ZONE, SHOT, WALL, MISC };
export { dome };
