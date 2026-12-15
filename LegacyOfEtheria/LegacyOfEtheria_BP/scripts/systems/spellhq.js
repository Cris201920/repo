// systems/spellhq.js - 9.x MAGIAS DE ATAQUE EM ALTA QUALIDADE (pedido: "tamanho e efeitos de alta qualidade, nível anime/Tensura").
// Cada fase é montada com EMISSORES DE MUITAS PARTÍCULAS POR CHAMADA (RP/particles/hq_*.json, tools/spell_hq.py): 1 spawnParticle solta
// dezenas de partículas com movimento próprio (anel, vórtice, coluna, linha, raio em zigue-zague, projétil inteiro com rastro, chuva...).
//   conjuração : círculo mágico do elemento no chão (+ anel de runas) girando, partículas convergindo para a mão em espiral, brilho na mão, detalhe do elemento
//   lançamento : clarão de saída + círculo à frente + corpo (projétil com núcleo/casca/rastro, feixe que se estende, raio ramificado, lâmina em meia-lua, sopro em cone, onda)
//   impacto    : clarão, raios de luz, onda de choque deitada no chão, anel do elemento, estilhaços/brasas/gotas, fumaça subindo, marca temporária no chão,
//                fenômeno do elemento (pilar de fogo, espinhos de gelo, raios do céu, coroa d'água, rochas, tornado, coluna de luz, vórtice, nuvem tóxica, rachadura...),
//                tremor de câmera leve só para magias fortes
//   dissipação : resíduo que some devagar (brasas subindo, flocos caindo, estalos, névoa, poeira, plumas, fumaça escura...)
// TAMANHO: tier da magia (raridade/categoria) x maestria (nível 0..10). A área visível do impacto = raio REAL do dano.
// DESEMPENHO: ~20-35 chamadas por magia (antes: centenas); partículas por magia limitadas por um orçamento por tier e escaladas pelo nível de FX
// (alto 100%, médio 55%, baixo 25%, desligado 0); camadas de detalhe (rastro de fumaça, anel de runas, dissipação) caem no baixo. Nada de colisão nem laço infinito.
import { system } from "@minecraft/server";
import { emitMany, after, snd } from "./fxlib.js";
import { HQT as T, HQC } from "../data/spellhq.gen.js";
import { FAMS, VARIANT, famOf, variantOf, styleOf, isHQ } from "../data/spellhq.js";
import { tierOf } from "../data/tiers.js";
import { accentCast, accentImpact, isSpellCine } from "./spellcine.js";
import { attachSig, tsmTake, tsmGrandImpact, tsmCineCap } from "./tensuramagic.js";
import { grandK } from "../data/grandscale.js";   // 8.28: GRANDE ESCALA   // 10.x: assinaturas das magias do Tensura (tsm_*) + teto de vivas por magia

const HQK = { extreme: 1.3, ultra: 1.15, high: 1, medium: 0.55, low: 0.25, off: 0 };
const BUDGET = [560, 860, 1150, 1450];               // partículas estimadas por magia (nível alto), por tier: básica, avançada, única, ultimate
const SIZE = [1.0, 1.3, 1.75, 2.3];                  // escala visual por tier (antes: TIER_FX 0.85 / 1.15 / 1.55 / 2.1)
const RAR = { common: 0.85, uncommon: 0.95, rare: 1.1, epic: 1.3, legendary: 1.6, mythic: 1.8, divine: 2.0 };
const MAXC = { burst: 160, debris: 160, sparks: 160, swirl: 160, smoke: 160, line: 160, linesmoke: 160, bolt: 160, flight: 200, wake: 120, rain: 160 };
export const hqStats = { casts: 0, calls: 0, parts: 0 };

// defaults COMPLETOS por emissor: o mapa Molang é compartilhado, então toda chamada redefine todas as variáveis que o emissor lê
const COL = { r: 1, g: 1, b: 1, r2: 1, g2: 1, b2: 1, a: 1 };
const DEF = {
  burst: { ...COL, life: 0.6, rad0: 0, dist: 2, fy: 1, up: 0, grav: 0, size: 0.3, grow: 0, spin: 0, t1: 0, t2: 0, mix: 0, fin: 25, fo: 2 },
  swirl: { ...COL, life: 0.6, r0: 0, r1: 1, h0: 0, h1: 0, hv: 0, hj: 0, rj: 0.15, sw: 0, span: 360, a0: 0, lin: 0, stag: 0, rise: 0, size: 0.3, grow: 0, spin: 0,
    t1: 0, t2: 0, mix: 0, fin: 20, fo: 2, px: 1, py: 0, pz: 0, qx: 0, qy: 0, qz: 1, dvx: 0, dvy: 0, dvz: 0 },
  line: { ...COL, life: 0.5, lx: 0, ly: 0, lz: 1, jit: 0, cone: 0, cgrow: 0, sweep: 0, exp: 0, dvx: 0, dvy: 0, dvz: 0, hr: 0, ht: 0, hsw: 0,
    px: 1, py: 0, pz: 0, qx: 0, qy: 1, qz: 0, size: 0.3, grow: 0, taper: 0, spin: 0, t1: 0, t2: 0, mix: 0, fin: 25, fo: 2 },
  bolt: { ...COL, life: 0.2, lx: 0, ly: 1, lz: 0, px: 1, py: 0, pz: 0, qx: 0, qy: 0, qz: 1, amp: 0.4, k: 4, ph: 0, ph2: 0, w: 0.2, seg: 0.5, t1: T.streak },
  flight: { ...COL, r3: 1, g3: 1, b3: 1, life: 1, tt: 0.5, vx: 0, vy: 0, vz: 1, ux: 1, uy: 0, uz: 0, wx: 0, wy: 1, wz: 0, pc: 0.2, ps: 0.25, cs: 0.6, cj: 0.1, clk: 0,
    sr: 0.4, ss: 0.2, spin: 300, tl: 0.5, ts: 0.3, tj: 0.1, tg: 0.5, tdy: 0, tex: 0.5, tc: 0, tsh: 0, ttr: 0 },
  wake: { ...COL, life: 1, tt: 0.5, vx: 0, vy: 0, vz: 1, ux: 1, uy: 0, uz: 0, wx: 0, wy: 1, wz: 0, tl: 0.8, ts: 0.4, tj: 0.15, tg: 1, tdy: 0.5, tex: 0.6, spin: 60, t1: 0, t2: 0, mix: 0 },
  flat: { ...COL, life: 0.5, s0: 0.5, s1: 3, rj: 0.1, spin: 0, t1: T.ring, fin: 20, fo: 1.5, hold: 0 },
  circle: { r: 1, g: 1, b: 1, a: 0.9, life: 1, size: 3, gin: 0.25, pa: 0.03, rot: 40, tile: 0 },
  rain: { ...COL, life: 1.5, stag: 1, hh: 10, fall: 20, rr: 4, sx: 0.2, sz: 0.1, w: 0.3, len: 1.5, t1: T.streak, t2: T.streak, mix: 0 },
};
DEF.debris = DEF.burst; DEF.sparks = { ...DEF.burst, str: 3 }; DEF.smoke = DEF.swirl; DEF.linesmoke = DEF.line; DEF.mark = DEF.flat; DEF.circlef = DEF.circle;

const V = (x, y, z) => ({ x, y, z });
const up = (p, h) => V(p.x, p.y + h, p.z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const cc = (a, b = a) => ({ r: a[0], g: a[1], b: a[2], r2: b[0], g2: b[1], b2: b[2] });
const deg = (r) => (r * 180) / Math.PI;
function basisOf(d) {   // vetores perpendiculares à direção (u horizontal, w "para cima" relativo)
  const l = Math.hypot(d.x, d.y, d.z) || 1, f = V(d.x / l, d.y / l, d.z / l);
  let u = V(-f.z, 0, f.x); const lu = Math.hypot(u.x, u.z);
  u = lu < 1e-3 ? V(1, 0, 0) : V(u.x / lu, 0, u.z / lu);
  const w = V(f.y * u.z - f.z * u.y, f.z * u.x - f.x * u.z, f.x * u.y - f.y * u.x);
  return { f, u, w };
}

// ------------------------------------------------------------------ contexto da magia
/** h = contexto HQ de UMA conjuração: família, paleta, tamanho, densidade, orçamento e raio real. null quando a magia não é de ataque ou FX desligado. */
export function hqCtx(c, sk, ml = 0) {
  if (!c || c.k <= 0 || !isHQ(sk)) return null;
  const k = (HQK[c.lv] ?? 1) * (c.p && isSpellCine(c.p) ? 0.5 : 1); if (k <= 0) return null;   // 10.x: durante a cutscene a camada HQ cai pela metade
  const fam = famOf(sk), base = FAMS[fam] ?? FAMS.arcane, vr = VARIANT[variantOf(sk, fam)], F = vr ? { ...base, ...vr } : base;
  const tier = tierOf(sk), mlk = 1 + 0.035 * clamp(ml, 0, 10), ex = sk.exec;
  const S = SIZE[tier] * mlk;
  const R = Math.max(1.4, (ex.radius ?? ex.width ?? (ex.kind === "cone" ? (ex.range ?? 4) * 0.45 : 1.6)) * grandK(sk, ml));   // raio REAL (mesma maestria de skills.js; 8.28: grande escala 85%->100%)
  const h = attachSig({ c, sk, fam, F, tier, S, R, k, D: (RAR[sk.rarity] ?? 0.9) * k * (1 + 0.03 * clamp(ml, 0, 10)), left: Math.round(BUDGET[tier] * k), lo: c.lv === "low", style: styleOf(sk), ml });
  return c.p && isSpellCine(c.p) ? tsmCineCap(h) : h;   // 8.28: cena já ativa (caminho instantâneo): teto de vivas dividido com a cena
}
/** uma chamada = muitas partículas (count escalado pela densidade e pelo orçamento restante da magia) */
function E(h, pid, pos, vars, n = 0) {
  if (!h || h.left <= 0 || !pos) return false;
  let count = 1;
  if (n > 0) {
    count = Math.round(n * h.D);
    if (count < 2) count = 2;
    count = Math.min(count, MAXC[pid] ?? 160, h.left);
    if (count < 2) return false;
  }
  if (h.live) { count = tsmTake(h, count, Math.min(2, (vars.life ?? DEF[pid]?.life ?? 1) + (vars.stag ?? 0)), n > 0 ? 2 : 1); if (!count) return false; }   // 10.x: teto de vivas da magia (assinaturas Tensura)
  h.left -= count;
  const ok = emitMany(h.c, "etheria:hq_" + pid, pos, { ...DEF[pid], ...vars, count });
  if (ok) { hqStats.calls++; hqStats.parts += count; }
  return ok;
}

// ------------------------------------------------------------------ CONJURAÇÃO
/** feet: pés · hand: mão (ou peito) · dur: segundos de formação */
export function hqCast(h, feet, hand, dur = 0.35, dir) {
  if (!h) return;
  hqStats.casts++;
  const { F, S, tier } = h, csz = clamp(2.2 * S + h.R * 0.22, 2.4, 11), life = dur + 0.7, g = up(feet, 0.06);
  E(h, "circle", g, { size: csz, life, rot: 55, tile: F.circ, a: 0.95, r: F.main[0], g: F.main[1], b: F.main[2], gin: 0.25, pa: 0.04 });
  if (tier >= 1 && !h.lo) E(h, "circle", up(feet, 0.09), { size: csz * 1.32, life: life - 0.1, rot: -32, tile: HQC.runeband, a: 0.7, r: F.sec[0], g: F.sec[1], b: F.sec[2], gin: 0.4 });
  if (tier >= 2) E(h, "circle", up(feet, 0.12), { size: csz * 0.55, life, rot: 120, tile: HQC.sigil, a: 0.85, r: F.hot[0], g: F.hot[1], b: F.hot[2], gin: 0.2 });
  const hh = hand ?? up(feet, 1.3), dy = feet.y - hh.y;
  // partículas sobem do círculo e convergem em espiral para a mão
  E(h, "swirl", hh, { ...cc(F.main, F.hot), life: Math.max(0.45, dur + 0.15), r0: csz * 0.48, r1: 0.05, h0: dy, h1: 0, sw: 220, lin: 0.35, stag: Math.max(0.1, dur * 0.6), size: 0.2 * S, t1: F.mote, t2: T.spark, mix: 0.4, fo: 1.2 }, 26);
  // brilho crescente na mão (pequeno: fica perto da câmera em primeira pessoa)
  E(h, "burst", hh, { ...cc(F.hot, F.main), life: dur + 0.15, dist: 0, size: Math.min(0.55, 0.32 * S), grow: 0.9, t1: T.glow, t2: T.core, mix: 0.5, a: 0.9, fo: 3 }, 3);
  if (h.sig?.cast) { try { h.sig.cast(h, feet, hh, dur, dir); } catch { /* ignore */ } } else castFx[h.fam]?.(h, feet, hh, dur, csz, dir);   // 10.x: detalhe da magia do anime
  try { accentCast(h, feet, hh, dur); } catch { /* 10.x: anéis/riscas cin_* (systems/spellcine.js) */ }
}
const castFx = {
  fire: (h, p, hand, dur, csz) => E(h, "swirl", p, { ...cc(h.F.hot, h.F.sec), life: dur + 0.8, r0: csz * 0.42, r1: csz * 0.46, h0: 0, h1: 2.2 * h.S, lin: 1, stag: dur + 0.2, sw: 40, size: 0.11 * h.S, t1: T.ember, t2: T.spark, mix: 0.3, fo: 1.5 }, 20),
  ice: (h, p, hand, dur, csz) => { E(h, "swirl", p, { ...cc(h.F.hot, h.F.main), life: dur + 0.6, r0: csz * 0.4, r1: csz * 0.42, h0: 0, h1: 0.5, size: 0.32 * h.S, grow: 0.6, t1: T.crystal, t2: T.shard, mix: 0.5, fo: 4 }, 10);
    if (!h.lo) E(h, "smoke", p, { ...cc(h.F.dark, h.F.main), life: dur + 0.8, r0: 0.4, r1: csz * 0.55, h0: 0.1, h1: 0.3, size: 0.9 * h.S, grow: 0.6, t1: T.mist, t2: T.cloud, mix: 0.5, a: 0.45 }, 12); },
  lightning: (h, p, hand) => { for (let i = 0; i < 2; i++) { const a = rnd(0, 6.28), e = up(hand, rnd(-0.5, 0.6)); bolt(h, e, V(e.x + Math.cos(a) * 1.3, e.y + rnd(-0.6, 0.6), e.z + Math.sin(a) * 1.3), { amp: 0.22, w: 0.08 * h.S, life: 0.22, n: 10 }); } },
  water: (h, p, hand, dur) => E(h, "swirl", p, { ...cc(h.F.hot, h.F.main), life: dur + 0.5, r0: 1.3 * h.S, r1: 0.6, h0: 0.1, h1: 2.4, sw: 380, lin: 0.7, stag: dur * 0.5, size: 0.17 * h.S, t1: T.droplet, t2: T.bubble, mix: 0.35 }, 24),
  earth: (h, p, hand, dur, csz) => E(h, "debris", p, { ...cc(h.F.main, h.F.sec), life: dur + 0.6, rad0: csz * 0.3, dist: 0.5, fy: 0.1, up: 1.4, grav: -0.4, size: 0.2 * h.S, spin: 90, t1: T.rock1, t2: T.rock2, mix: 0.5, fo: 4 }, 14),
  wind: (h, p, hand, dur) => E(h, "swirl", p, { ...cc(h.F.hot, h.F.main), life: dur + 0.5, r0: 1.5 * h.S, r1: 0.7, h0: 0.2, h1: 2.0, hv: 0.6, sw: 560, lin: 0.6, size: 0.7 * h.S, t1: T.windarc, t2: T.windarc2, mix: 0.5, a: 0.8 }, 16),
  light: (h, p, hand, dur) => E(h, "rain", p, { ...cc(h.F.hot, h.F.main), life: dur + 0.5, stag: dur + 0.1, hh: 7, fall: 45, rr: 1.3 * h.S, sx: 0, sz: 0, w: 0.32 * h.S, len: 3.2 * h.S, t1: T.ray, t2: T.streak, mix: 0.3 }, 8),
  shadow: (h, p, hand, dur, csz) => E(h, "smoke", p, { ...cc(h.F.dark, h.F.sec), life: dur + 0.6, r0: csz * 0.55, r1: 0.3, h0: 0.1, h1: 1.2, sw: 260, lin: 0.4, stag: dur * 0.4, size: 0.75 * h.S, grow: 0.3, t1: T.darkwisp, t2: T.smoke2, mix: 0.5, a: 0.75 }, 18),
  poison: (h, p, hand, dur, csz) => E(h, "swirl", p, { ...cc(h.F.hot, h.F.main), life: dur + 0.9, r0: csz * 0.1, r1: csz * 0.45, h0: 0, h1: 1.4, lin: 1, stag: dur, size: 0.2 * h.S, t1: T.bubble, t2: T.goo, mix: 0.3, fo: 6 }, 16),
  space: (h, p, hand, dur, csz) => { E(h, "flat", up(p, 0.1), { ...cc(h.F.hot, h.F.main), life: dur + 0.6, s0: csz * 0.5, s1: csz * 0.9, t1: T.crack, a: 0.9, hold: 0.5 }, 0);
    E(h, "swirl", hand, { ...cc(h.F.hot, h.F.sec), life: dur + 0.3, r0: 1.4 * h.S, r1: 0.4, h0: 0, h1: 0, sw: 320, size: 0.22 * h.S, spin: 300, t1: T.shatter, t2: T.shards, mix: 0.5 }, 12); },
  gravity: (h, p, hand, dur, csz) => { E(h, "debris", p, { ...cc(h.F.main, h.F.sec), life: dur + 0.7, rad0: csz * 0.35, dist: 0.3, fy: 0.1, up: 1.2, grav: -0.6, size: 0.22 * h.S, spin: 60, t1: T.rock1, t2: T.rock2, mix: 0.5, fo: 4 }, 14);
    E(h, "smoke", p, { ...cc(h.F.dark, h.F.main), life: dur + 0.6, r0: csz * 0.5, r1: 0.4, h0: 0.15, h1: 0.4, sw: 200, size: 0.7 * h.S, t1: T.smoke2, t2: T.dust, mix: 0.5, a: 0.7 }, 14); },
  blood: (h, p, hand, dur, csz) => E(h, "swirl", hand, { ...cc(h.F.main, h.F.hot), life: dur + 0.3, r0: csz * 0.45, r1: 0.05, h0: -1.2, h1: 0, sw: 160, lin: 0.4, stag: dur * 0.5, size: 0.16 * h.S, t1: T.droplet, t2: T.glow, mix: 0.25 }, 18),
  arcane: (h, p, hand, dur) => E(h, "swirl", up(p, 1.0), { ...cc(h.F.hot, h.F.main), life: dur + 0.6, r0: 1.4 * h.S, r1: 1.1 * h.S, h0: 0, h1: 0.4, sw: 150, size: 0.3 * h.S, t1: T.rune1, t2: T.rune3, mix: 0.5, fo: 4 }, 10),
};

// ------------------------------------------------------------------ RAIO em zigue-zague (n partículas esticadas ao longo de a->b)
function bolt(h, a, b, o = {}) {
  const L = V(b.x - a.x, b.y - a.y, b.z - a.z), len = Math.hypot(L.x, L.y, L.z) || 0.01, { u, w } = basisOf(L);
  const k = o.k ?? Math.max(2, len / 1.4), n = o.n ?? Math.round(clamp(len * 4, 10, 120)), cnt = Math.max(2, Math.round(n * h.D));
  return E(h, "bolt", a, { ...cc(o.hot ?? h.F.hot, o.col ?? h.F.main), life: o.life ?? 0.22, lx: L.x, ly: L.y, lz: L.z, px: u.x, py: u.y, pz: u.z, qx: w.x, qy: w.y, qz: w.z,
    amp: (o.amp ?? 0.45) * Math.min(1.6, 0.6 + len / 10), k, ph: rnd(0, 2), ph2: rnd(0, 2), w: o.w ?? 0.16 * h.S, seg: (len / Math.min(cnt, 160)) * 2.6, t1: o.t ?? T.streak, a: o.a ?? 1 }, n);
}

// ------------------------------------------------------------------ LANÇAMENTO
/** v: { from, at, dir, pos } · T_ ticks de trajeto (0 = sem trajeto). Agenda o impacto (e a dissipação) para o instante real do dano. */
export function hqRelease(h, v, T_ = 0) {
  if (!h || !v) return;
  const { F, S } = h, from = v.from ?? up(v.pos, 1.4), at = v.at ?? v.to ?? v.pos, st = h.style;
  const d = V(at.x - from.x, at.y - from.y, at.z - from.z), len = Math.hypot(d.x, d.y, d.z), dir = len > 0.3 ? V(d.x / len, d.y / len, d.z / len) : (v.dir ?? V(0, 0, 1));
  const Ts = Math.max(0.05, T_ / 20), B = basisOf(dir);
  // clarão de saída + círculo à frente da mão
  if (st !== "self" && st !== "wave") {
    E(h, "burst", from, { ...cc(F.hot, F.main), life: 0.16, dist: 0.25, size: Math.min(0.8, 0.45 * S), t1: T.glow, t2: T.flare4, mix: 0.5, fo: 1.2 }, 4);
    E(h, "sparks", from, { ...cc(F.hot, F.main), life: 0.22, dist: 1.4 * S, size: 0.07 * S, str: 4, fy: 0.8, t1: T.spark, t2: T.streak, mix: 0.5 }, 12);
    if (st === "fly" || st === "beam" || st === "chain" || st === "blade") E(h, "circlef", V(from.x + dir.x * 0.7, from.y + dir.y * 0.7, from.z + dir.z * 0.7), { size: 1.1 * S + 0.3, life: 0.45, rot: 260, tile: F.circ, a: 0.9, r: F.main[0], g: F.main[1], b: F.main[2], gin: 0.08 });
  }
  const ctx = { from, at, dir, len, Ts, B, pos: v.pos ?? from };
  if (h.sig?.rel) h.sig.rel(h, ctx, v, REL); else (REL[st] ?? REL.fly)(h, ctx, v);   // 10.x: corpo próprio da magia do anime (tensuramagic.js)
  after(Math.max(1, T_), () => hqImpact(h, at, ctx));
}
const REL = {
  fly(h, x) {
    const { F, S } = h, { from, Ts, B, len } = x, vel = V(x.dir.x * len / Ts, x.dir.y * len / Ts, x.dir.z * len / Ts), sp = len / Ts;
    const lance = /lance|lança|spear|arrow|bolt|shot|dart/.test(h.sk.id + " " + (h.sk.name ?? "").toLowerCase());
    const tl = 0.5 + 0.1 * h.tier;
    E(h, "flight", from, { ...cc(F.main, F.sec), r3: F.hot[0], g3: F.hot[1], b3: F.hot[2], life: Ts + tl, tt: Ts, vx: vel.x, vy: vel.y, vz: vel.z, ux: B.u.x, uy: B.u.y, uz: B.u.z, wx: B.w.x, wy: B.w.y, wz: B.w.z,
      pc: 0.22, ps: 0.26, cs: 0.7 * S, cj: 0.16 * S, clk: lance ? (1.4 * S) / sp : 0, sr: 0.48 * S, ss: 0.2 * S, spin: F.spin, tl, ts: 0.36 * S, tj: 0.12 * S, tg: 0.4, tdy: F.tdy, tex: 0.7,
      tc: F.core[0], tsh: F.shell, ttr: F.trail }, 80);
    // núcleo branco-quente em cima (camada própria: deixa o centro "estourado" como nos animes)
    E(h, "flight", from, { ...cc(F.hot, F.main), r3: F.hot[0], g3: F.hot[1], b3: F.hot[2], life: Ts + 0.05, tt: Ts, vx: vel.x, vy: vel.y, vz: vel.z, ux: B.u.x, uy: B.u.y, uz: B.u.z, wx: B.w.x, wy: B.w.y, wz: B.w.z,
      pc: 1, ps: 0, cs: 0.5 * S, cj: 0.05 * S, clk: lance ? (1.2 * S) / sp : 0, tl: 0.05, tc: F.core[1] ?? T.core }, 6);
    if (F.wake && F.smoke && !h.lo) E(h, "wake", from, { ...cc(F.dark, F.sec), a: 0.55, life: Ts + 1.0, tt: Ts, vx: vel.x, vy: vel.y, vz: vel.z, ux: B.u.x, uy: B.u.y, uz: B.u.z, wx: B.w.x, wy: B.w.y, wz: B.w.z,
      tl: 0.95, ts: 0.42 * S, tj: 0.14 * S, tg: 1.6, tdy: F.tdy > 0 ? 0.8 : 0.2, tex: 0.5, t1: F.smoke[0], t2: F.smoke[1], mix: 0.5 }, 34);
    if (h.fam === "lightning") for (let i = 0; i < 2; i++) after(Math.round(i * Ts * 10), () => bolt(h, from, x.at, { amp: 0.3, w: 0.07 * S, life: 0.16, n: 30 }));
  },
  chain(h, x) {
    const { S, F } = h;
    for (let i = 0; i < 2 + Math.min(2, h.tier); i++) after(i, () => bolt(h, x.from, x.at, { amp: 0.55 - i * 0.08, w: (0.2 - i * 0.04) * S, life: 0.28, col: i % 2 ? F.sec : F.main, n: 50 }));
    E(h, "line", x.from, { ...cc(F.hot, F.main), life: 0.3, lx: x.at.x - x.from.x, ly: x.at.y - x.from.y, lz: x.at.z - x.from.z, jit: 0.08, size: 0.45 * S, t1: T.glow, t2: T.spark, mix: 0.3, fo: 1.3 }, clamp(x.len * 2, 10, 60));
  },
  beam(h, x) {
    const { S, F } = h, w = clamp(h.sk.exec.width ?? 1.2, 0.6, 5), L = V(x.at.x - x.from.x, x.at.y - x.from.y, x.at.z - x.from.z), n = clamp(x.len * 3.2, 20, 150);
    const lines = { lx: L.x, ly: L.y, lz: L.z, px: x.B.u.x, py: x.B.u.y, pz: x.B.u.z, qx: x.B.w.x, qy: x.B.w.y, qz: x.B.w.z };
    if (h.fam === "lightning") { for (let i = 0; i < 3; i++) after(i, () => bolt(h, x.from, x.at, { amp: 0.5 * w, w: (0.24 - i * 0.05) * S, life: 0.3, col: i ? F.sec : F.main, n: 60 })); }
    // núcleo que se estende da mão ao fim (varredura), casca em hélice e faíscas que se soltam
    E(h, "line", x.from, { ...cc(F.hot, F.main), ...lines, life: 0.55, sweep: 0.12, jit: 0.05 * w, size: (0.5 * w + 0.35) * S, t1: T.glow, t2: T.core, mix: 0.35, fo: 1.4 }, n);
    E(h, "line", x.from, { ...cc(F.main, F.sec), ...lines, life: 0.6, sweep: 0.14, hr: 0.45 * w * S, ht: x.len / 2.2, hsw: 520, size: 0.2 * S, t1: F.shell, t2: T.spark, mix: 0.4, fo: 1.5 }, n * 0.8);
    E(h, "line", x.from, { ...cc(F.hot, F.sec), ...lines, life: 0.85, sweep: 0.14, jit: 0.4 * w, exp: 2.5, dvy: F.tdy * 0.5, size: 0.1 * S, t1: F.mote, t2: T.spark, mix: 0.5 }, n * 0.6);
    if (F.smoke && !h.lo) E(h, "linesmoke", x.from, { ...cc(F.dark, F.sec), ...lines, life: 1.1, sweep: 0.15, jit: 0.3 * w, exp: 0.6, dvy: 0.4, size: 0.5 * S, grow: 1.2, t1: F.smoke[0], t2: F.smoke[1], mix: 0.5, a: 0.45 }, n * 0.4);
  },
  blade(h, x) {   // lâmina em meia-lua que voa até o fim do alcance (Lâmina de Vento/Água, Severer, Onda Carmesim...)
    const { S, F } = h, w = clamp(h.sk.exec.width ?? 1.2, 0.6, 5), r = (0.9 + 0.5 * w) * S, sp = x.len / x.Ts, yaw = deg(Math.atan2(x.dir.z, x.dir.x));
    const mv = { dvx: x.dir.x * sp, dvy: x.dir.y * sp, dvz: x.dir.z * sp, a0: yaw - 75, span: 150, r0: r * 0.85, r1: r, rj: 0.05 };
    E(h, "swirl", x.from, { ...cc(F.hot, F.main), ...mv, life: x.Ts + 0.08, size: 0.32 * S, t1: T.glow, t2: T.spark, mix: 0.3, fo: 6 }, 46);
    E(h, "swirl", x.from, { ...cc(F.main, F.sec), ...mv, r0: r * 0.7, r1: r * 0.95, life: x.Ts + 0.12, size: 0.55 * S, t1: F.ring[0], t2: T.glow, mix: 0.4, a: 0.6, fo: 4 }, 26);
    E(h, "line", x.from, { ...cc(F.main, F.sec), lx: x.at.x - x.from.x, ly: x.at.y - x.from.y, lz: x.at.z - x.from.z, life: x.Ts + 0.4, sweep: x.Ts, jit: r * 0.6, exp: 1.2, size: 0.14 * S, t1: F.mote, t2: T.spark, mix: 0.4 }, clamp(x.len * 2, 12, 60));
  },
  slash(h, x, v) { slashArc(h, v.pos ?? x.from, x.dir, rnd(-25, 25)); },
  combo(h, x, v) { for (let i = 0; i < 3; i++) after(i * 4, () => slashArc(h, v.pos ?? x.from, x.dir, [-30, 30, 0][i], 0.85 + i * 0.15)); },
  breath(h, x) {   // sopro em cone que avança da boca até o alcance
    const { S, F } = h, ex = h.sk.exec, range = ex.range ?? 6, ang = ((ex.angle ?? 60) * Math.PI) / 180, mouth = V(x.from.x + x.dir.x * 0.6, x.from.y + x.dir.y * 0.6 - 0.15, x.from.z + x.dir.z * 0.6);
    const L = { lx: x.dir.x * range, ly: x.dir.y * range, lz: x.dir.z * range }, spread = Math.tan(ang / 2) * range * 0.85;
    E(h, "line", mouth, { ...cc(F.hot, F.sec), ...L, life: 0.75, sweep: 0.3, jit: spread, cone: 1, cgrow: 2.2, exp: 0.3, dvy: F.tdy * 0.4, size: 0.42 * S, spin: 200, t1: F.burst[0], t2: F.burst[1], mix: 0.5, fo: 1.6 }, 90);
    E(h, "line", mouth, { ...cc(F.hot, F.main), ...L, life: 0.5, sweep: 0.22, jit: spread * 0.45, cone: 1, cgrow: 1.2, size: 0.3 * S, t1: T.glow, t2: T.core, mix: 0.3, fo: 1.3 }, 40);
    if (F.smoke && !h.lo) E(h, "linesmoke", mouth, { ...cc(F.dark, F.sec), ...L, life: 1.2, sweep: 0.35, jit: spread, cone: 1, cgrow: 2.5, exp: 0.5, dvy: 0.6, size: 0.5 * S, grow: 1, t1: F.smoke[0], t2: F.smoke[1], mix: 0.5, a: 0.4 }, 30);
    if (h.fam === "lightning") for (let i = 0; i < 3; i++) after(i * 2, () => bolt(h, mouth, V(mouth.x + x.dir.x * range + rnd(-spread, spread) * 0.6, mouth.y + x.dir.y * range + rnd(-1, 1), mouth.z + x.dir.z * range + rnd(-spread, spread) * 0.6), { amp: 0.5, w: 0.12 * S, n: 30 }));
  },
  wave(h, x, v) {   // ondas que saem do conjurador até o raio real
    const { S, F, R } = h, p = up(v.pos ?? x.pos, 0.2);
    for (let i = 0; i < 2; i++) after(i * 3, () => E(h, i ? "smoke" : "swirl", p, { ...cc(i ? F.dark : F.hot, F.main), life: 0.6, r0: 0.6, r1: R, h0: 0.2 + i * 0.4, h1: 0.5 + i * 0.6, rj: 0.06, sw: 30, size: (0.35 + i * 0.25) * S, t1: F.ring[0], t2: F.ring[1], mix: 0.4, a: i ? 0.5 : 0.95, fo: 1.4 }, 56));
    E(h, "flat", up(p, -0.12), { ...cc(F.hot, F.main), life: 0.6, s0: 1, s1: R * 2.1, t1: T.ring_thick, a: 0.85, fo: 1.2 });
    E(h, "flat", up(p, -0.1), { ...cc(F.main, F.sec), life: 0.75, s0: 0.5, s1: R * 1.7, t1: T.ring, a: 0.75, fo: 1.2 });
  },
  self(h, x, v) {   // nova ao redor: o impacto acontece já (ver hqRelease); aqui, coluna de energia subindo do conjurador
    const { S, F } = h;
    E(h, "swirl", v.pos ?? x.pos, { ...cc(F.hot, F.main), life: 0.5, r0: 0.6 * S, r1: 1.0 * S, h0: 0, h1: 3 * S, lin: 0.8, sw: 300, size: 0.28 * S, t1: F.mote, t2: T.glow, mix: 0.4 }, 30);
  },
};
function slashArc(h, pos, dir, tilt = 0, k = 1) {
  const { S, F } = h, ex = h.sk.exec, reach = clamp(ex.range ?? 4, 2.5, 12), span = clamp((ex.angle ?? 80) + 30, 60, 200), B = basisOf(V(dir.x, 0, dir.z));
  const tr = (tilt * Math.PI) / 180, Q = V(B.u.x * Math.cos(tr), Math.sin(tr), B.u.z * Math.cos(tr)), c0 = up(pos, 1.15);
  const pl = { px: B.f.x, py: 0, pz: B.f.z, qx: Q.x, qy: Q.y, qz: Q.z, a0: -span / 2, span };
  E(h, "swirl", c0, { ...cc(F.hot, F.main), ...pl, life: 0.28, r0: reach * 0.45, r1: reach * k, rj: 0.04, size: 0.22 * S, t1: T.glow, t2: T.spark, mix: 0.3, fo: 3 }, 50);
  E(h, "swirl", c0, { ...cc(F.main, F.sec), ...pl, life: 0.34, r0: reach * 0.35, r1: reach * 0.9 * k, rj: 0.14, size: 0.55 * S, t1: F.ring[0], t2: T.glow, mix: 0.5, a: 0.55, fo: 2 }, 26);
  E(h, "sparks", up(c0, 0), { ...cc(F.hot, F.main), life: 0.3, rad0: reach * 0.6, dist: reach * 0.6, fy: 0.4, size: 0.06 * S, str: 5, t1: T.spark, t2: T.streak, mix: 0.5 }, 14);
}

// ------------------------------------------------------------------ IMPACTO
function groundY(h, p) {
  try { for (let k = 0; k <= 3; k++) { const b = h.c.dim.getBlock(V(p.x, p.y - k, p.z)); if (b && !b.isAir && !b.isLiquid) return Math.floor(p.y - k) + 1; } } catch { /* ignore */ }
  return null;
}
export function hqImpact(h, at, x = {}) {
  if (!h || !at) return;
  const { F, S, tier } = h, st = h.style;
  const R = st === "slash" || st === "combo" || st === "breath" ? Math.min(h.R, 2.5) * 0.9 : st === "beam" || st === "blade" || st === "chain" ? Math.max(1.4, h.R * 1.2) : h.R;
  const gy = st === "self" || st === "wave" ? Math.floor(at.y + 0.01) : groundY(h, at), onGround = gy !== null && at.y - gy < 3.2;
  const self = st === "self" || st === "wave", g = onGround ? V(at.x, gy + 0.05, at.z) : at, mid = up(at, self ? 0.3 : 0.2);
  // 1) clarão + raios de luz (centrado no conjurador = pequeno e rente ao chão, para não cegar a câmera em primeira pessoa)
  E(h, "burst", mid, { ...cc(F.hot, F.main), life: 0.22, dist: 0, size: self ? 1.3 : clamp(1.4 * S + R * 0.3, 1.2, 7), t1: T.glow, t2: T.flare8, mix: 0.4, fo: 1.2 }, 3);
  E(h, "sparks", mid, { ...cc(F.hot, F.main), life: 0.3, dist: (1 + R * 0.45) * S, size: 0.11 * S, str: 5, fy: 0.9, up: 0.15, t1: T.streak, t2: T.spark, mix: 0.4 }, 16);
  // 2) onda de choque deitada no chão do tamanho da área real + anel do elemento
  if (onGround) {
    E(h, "flat", g, { ...cc(F.hot, F.main), life: 0.45, s0: 0.5, s1: R * 2.15, rj: 0.06, t1: T.ring_thick, a: 0.9, fo: 1.3 });
    if (tier >= 1) E(h, "flat", up(g, 0.02), { ...cc(F.main, F.sec), life: 0.7, s0: 0.3, s1: R * 2.4, rj: 0.1, t1: T.ring, a: 0.7, fo: 1.2 });
  }
  E(h, F.smoke ? "smoke" : "swirl", up(g, 0.1), { ...cc(F.smoke ? F.dark : F.main, F.sec), life: 0.65, r0: R * 0.25, r1: R, h0: 0.1, h1: 0.45, hv: 0.6, rj: 0.12, sw: 25, size: 0.6 * S, grow: 0.8, t1: F.ring[0], t2: F.ring[1], mix: 0.45, a: F.smoke ? 0.6 : 0.9 }, 36);
  const own = h.sig?.imp && !h.sig.keepImp;   // 10.x: a assinatura da magia do anime substitui estilhaços/fumaça/fenômeno genéricos
  if (h.sig?.imp) { try { h.sig.imp(h, at, g, R, onGround, x); } catch { /* ignore */ } }
  tsmGrandImpact(h, at, g, R, x);   // 8.28: GRANDE ESCALA (selo do tamanho da área, ondas, coluna até o céu, forma do anime) - systems/tensuramagic.js
  // 3) estilhaços / brasas / gotas
  if (!own) {
  const db = F.debris ? "debris" : "burst";
  E(h, db, mid, { ...cc(F.debris ? F.main : F.hot, F.sec), life: 0.95, dist: R * 0.95, fy: 0.55, up: 0.75, grav: F.grav, size: (F.debris ? 0.22 : 0.15) * S, spin: 200, t1: F.burst[0], t2: F.burst[1], mix: 0.5, fo: 2.5 }, 32);
  // 4) fumaça/vapor/poeira subindo
  if (F.smoke && !h.lo) E(h, "smoke", g, { ...cc(F.dark, F.dark), life: 1.7, r0: R * 0.2, r1: R * 0.55, h0: 0.3, h1: Math.min(8, 1.4 + R * 0.45) * (tier >= 2 ? 1.3 : 1), hv: 0.7, lin: 0.4, stag: 0.35, size: 0.9 * S, grow: 1.3, spin: 30, t1: F.smoke[0], t2: F.smoke[1], mix: 0.5, a: 0.5, fo: 1.6 }, 22);
  // 5) marca temporária no chão
  if (onGround && F.markT != null) E(h, F.mark ? "mark" : "flat", up(g, 0.015), { ...cc(F.mark ?? F.main, F.mark ?? F.sec), life: 3 + tier * 0.6, s0: R * 1.5, s1: R * 1.75, spin: 0, t1: F.markT, a: F.mark ? 0.72 : 0.6, fin: 8, fo: 1.5, hold: 0.55 });
  // 6) fenômeno do elemento (+ 10.x: forma própria cin_* por elemento: anéis, riscas, colunas, espadas pequenas)
  try { IMP[h.fam]?.(h, at, g, R, onGround, x); } catch { /* ignore */ }
  try { accentImpact(h, g, R); } catch { /* ignore */ }
  }
  // 7) dissipação
  if (!h.lo) after(8, () => { try { (h.sig?.res ?? DIS[h.fam])?.(h, g, R); } catch { /* ignore */ } });
  // 8) tremor leve só para magias fortes; som do elemento
  shake(h, at, R);
  if (!own) try { snd(h.c, IMPSND[h.fam], { at, vol: 0.6 + tier * 0.2, pitch: rnd(0.8, 1.05) }); } catch { /* ignore */ }
}
const IMPSND = { fire: "random.explode", ice: "random.glass", lightning: "ambient.weather.thunder", water: "random.splash", earth: "random.explode", wind: "item.trident.riptide_1",
  light: "random.orb", shadow: "mob.wither.shoot", poison: "mob.slime.big", space: "mob.endermen.portal", gravity: "random.explode", blood: "mob.slime.big", arcane: "random.orb", physical: "random.anvil_land" };
function shake(h, at, R) {
  if (h.tier < 1 || (R < 4 && h.tier < 2) || h.lo) return;
  const amp = clamp(0.06 + 0.05 * h.tier + R * 0.006, 0.08, 0.32).toFixed(2), sec = (0.22 + 0.08 * h.tier).toFixed(2);
  try { for (const p of h.c.dim.getPlayers({ location: at, maxDistance: R * 2 + 8 })) { try { p.runCommand(`camerashake add @s ${amp} ${sec} positional`); } catch { /* ignore */ } } } catch { /* ignore */ }
}
const IMP = {
  fire(h, at, g, R) {
    E(h, "swirl", g, { ...cc(h.F.hot, h.F.sec), life: 0.85, r0: R * 0.3, r1: R * 0.12, h0: 0, h1: (1.8 + R * 0.4) * (h.tier >= 2 ? 1.4 : 1), hv: 0.8, lin: 0.5, sw: 170, size: 0.6 * h.S, grow: -0.3, spin: 90, t1: T.flame1, t2: T.flame2, mix: 0.5, fo: 1.5 }, 34);
    if (h.tier >= 2) meteors(h, g, R, [T.flame1, T.streak]);
  },
  ice(h, at, g, R) {
    E(h, "sparks", g, { ...cc(h.F.hot, h.F.main), life: 1.25, rad0: R * 0.2, dist: R * 0.7, fy: 0.15, up: 1.0, size: 0.32 * h.S, str: 3.2, t1: T.shard, t2: T.crystal, mix: 0.3, fo: 5 }, 18);
    E(h, "smoke", g, { ...cc(h.F.dark, h.F.main), life: 1.4, r0: R * 0.4, r1: R * 1.1, h0: 0.1, h1: 0.4, size: 1.0 * h.S, grow: 0.8, t1: T.mist, t2: T.cloud, mix: 0.5, a: 0.5 }, 18);
    if (h.tier >= 2) meteors(h, g, R, [T.shard, T.crystal]);
  },
  lightning(h, at, g, R) {
    const n = 2 + h.tier;
    for (let i = 0; i < n; i++) after(i * 2, () => { const q = V(g.x + rnd(-R, R) * 0.45, g.y, g.z + rnd(-R, R) * 0.45); bolt(h, up(q, 9 + h.tier * 3), q, { amp: 0.9, w: 0.26 * h.S, life: 0.25, col: i % 2 ? h.F.sec : h.F.main, n: 45 }); E(h, "burst", up(q, 0.3), { ...cc(h.F.hot, h.F.main), life: 0.15, dist: 0, size: 1.4 * h.S, t1: T.glow, t2: T.flare4, mix: 0.5 }, 2); });
    for (let i = 0; i < 3; i++) { const a = rnd(0, 6.28); bolt(h, up(g, 0.15), V(g.x + Math.cos(a) * R, g.y + 0.1, g.z + Math.sin(a) * R), { amp: 0.35, w: 0.1 * h.S, life: 0.2, n: 18 }); }
  },
  water(h, at, g, R) {
    E(h, "burst", g, { ...cc(h.F.hot, h.F.main), life: 1.0, rad0: R * 0.2, dist: R * 0.5, fy: 0.25, up: 1.7, grav: 10, size: 0.22 * h.S, t1: T.droplet, t2: T.bubble, mix: 0.3, fo: 3 }, 30);
    E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 0.8, r0: R * 0.2, r1: R * 0.8, h0: 0.1, h1: 2.2 * h.S, lin: 0.6, sw: 320, size: 0.24 * h.S, t1: T.droplet, t2: T.glow, mix: 0.4 }, 28);
    E(h, "burst", up(g, 0.6), { ...cc(h.F.hot, h.F.main), life: 0.5, dist: 0, size: 1.6 * h.S, grow: 0.5, t1: T.splash, t2: T.splash, a: 0.9 }, 2);
    if (h.tier >= 2) meteors(h, g, R, [T.droplet, T.streak]);
  },
  earth(h, at, g, R) {
    E(h, "debris", g, { ...cc(h.F.main, h.F.sec), life: 1.25, rad0: R * 0.3, dist: R * 0.4, fy: 0.15, up: 1.6, grav: 16, size: 0.38 * h.S, spin: 160, t1: T.rock1, t2: T.rock2, mix: 0.5, fo: 4 }, 24);
    E(h, "smoke", g, { ...cc(h.F.dark, h.F.dark), life: 1.3, r0: R * 0.3, r1: R * 1.15, h0: 0.1, h1: 0.7, hv: 0.8, size: 1.0 * h.S, grow: 1, t1: T.dust, t2: T.smoke2, mix: 0.5, a: 0.6 }, 26);
  },
  wind(h, at, g, R) {
    E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 1.05, r0: R * 0.25, r1: R * 0.75, h0: 0, h1: 2.5 + R * 0.45, hv: 0.9, lin: 1, sw: 640, size: 0.65 * h.S, t1: T.windarc, t2: T.wisp, mix: 0.4, a: 0.85 }, 40);
    E(h, "sparks", up(g, 0.4), { ...cc(h.F.hot, h.F.main), life: 0.4, dist: R * 1.1, fy: 0.12, size: 0.1 * h.S, str: 9, t1: T.streak, t2: T.windarc, mix: 0.3 }, 16);
  },
  light(h, at, g, R) {
    const H = 9 + h.tier * 4;
    E(h, "line", g, { ...cc(h.F.hot, h.F.main), life: 0.85, lx: 0, ly: H, lz: 0, sweep: 0.15, jit: R * 0.22, size: 0.6 * h.S, grow: 0.2, t1: T.glow, t2: T.ray, mix: 0.35, fo: 1.4 }, 44);
    E(h, "burst", up(g, 1.2), { ...cc(h.F.hot, h.F.main), life: 0.45, dist: 0, size: 1.8 * h.S, t1: T.cross, t2: T.cross, a: 0.95, fo: 1.5 }, 2);
    E(h, "flat", up(g, 0.03), { ...cc(h.F.main, h.F.sec), life: 1.4, s0: R * 1.4, s1: R * 1.9, t1: T.glow, a: 0.35, hold: 0.4 });
    if (h.tier >= 1) E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 2.0, r0: R * 0.2, r1: R * 0.9, h0: 3.5, h1: 0, lin: 1, stag: 0.6, sw: 50, size: 0.3 * h.S, spin: 90, t1: T.feather, t2: T.star, mix: 0.4 }, 16);
    if (h.tier >= 2) meteors(h, g, R, [T.ray, T.streak]);
  },
  shadow(h, at, g, R) {
    E(h, "smoke", up(g, 0.2), { ...cc(h.F.dark, h.F.sec), life: 0.75, r0: R * 1.05, r1: 0.15, h0: 0.1, h1: 1.3, sw: 420, lin: 0.3, size: 0.9 * h.S, grow: -0.2, t1: T.darkwisp, t2: T.smoke2, mix: 0.5, a: 0.85 }, 34);
    after(6, () => E(h, "burst", up(g, 0.9), { ...cc(h.F.hot, h.F.sec), life: 0.6, dist: R * 0.9, fy: 0.6, up: 0.3, size: 0.4 * h.S, spin: 180, t1: T.darkwisp, t2: T.wisp, mix: 0.5 }, 22));
  },
  poison(h, at, g, R) {
    E(h, "smoke", g, { ...cc(h.F.dark, h.F.dark), life: 2.4, r0: R * 0.2, r1: R * 0.95, h0: 0.2, h1: 1.5, hv: 0.8, lin: 0.4, stag: 0.5, size: 1.15 * h.S, grow: 0.7, t1: T.cloud, t2: T.smoke1, mix: 0.5, a: 0.5, r: 0.38, g: 0.62, b: 0.12 }, 26);
    E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 1.8, r0: R * 0.1, r1: R * 0.8, h0: 0, h1: 1.6, lin: 1, stag: 0.9, size: 0.2 * h.S, t1: T.bubble, t2: T.goo, mix: 0.3, fo: 6 }, 22);
  },
  space(h, at, g, R) {
    E(h, "burst", up(at, 0.6), { ...cc(h.F.hot, h.F.main), life: 0.7, dist: 0.2, size: clamp((1.6 + R * 0.2) * h.S, 1.5, 5), spin: 30, t1: T.crack, t2: T.crack, a: 1, fo: 3 }, 3);
    E(h, "swirl", up(at, 0.6), { ...cc(h.F.hot, h.F.sec), life: 0.55, r0: R * 1.1, r1: 0.1, h0: -0.3, h1: 0, sw: 260, size: 0.3 * h.S, spin: 400, t1: T.shatter, t2: T.shards, mix: 0.5 }, 30);
    if (h.tier >= 1) after(10, () => E(h, "mark", up(g, 0.03), { ...cc(h.F.dark, h.F.dark), life: 0.6, s0: 0.5, s1: R * 2.2, t1: T.ring_thick, a: 0.6, fo: 1 }));
  },
  gravity(h, at, g, R) {
    E(h, "swirl", up(g, 0.4), { ...cc(h.F.hot, h.F.main), life: 0.5, r0: R * 1.2, r1: 0.1, h0: 0.8, h1: 0.1, sw: 140, size: 0.18 * h.S, t1: T.dust, t2: T.spark, mix: 0.5 }, 34);
    after(10, () => { E(h, "debris", g, { ...cc(h.F.main, h.F.sec), life: 1.1, dist: R * 0.9, fy: 0.25, up: 0.9, grav: 14, size: 0.3 * h.S, spin: 140, t1: T.rock1, t2: T.rock2, mix: 0.5 }, 22);
      E(h, "flat", up(g, 0.05), { ...cc(h.F.hot, h.F.main), life: 0.5, s0: 0.4, s1: R * 2.3, t1: T.ring_thick, a: 0.8 }); });
  },
  blood(h, at, g, R) {
    E(h, "burst", up(g, 0.6), { ...cc(h.F.main, h.F.sec), life: 1.0, dist: R * 0.7, fy: 0.5, up: 0.9, grav: 13, size: 0.2 * h.S, t1: T.droplet, t2: T.droplet, fo: 3 }, 30);
    E(h, "smoke", g, { ...cc(h.F.dark, h.F.sec), life: 1.6, r0: R * 0.3, r1: R, h0: 0.3, h1: 1.2, size: 1.0 * h.S, grow: 0.8, t1: T.mist, t2: T.smoke1, mix: 0.4, a: 0.5 }, 18);
    if (h.tier >= 2) meteors(h, g, R, [T.droplet, T.streak]);
  },
  arcane(h, at, g, R) {
    E(h, "circle", up(g, 0.05), { size: R * 2.1, life: 1.0, rot: 90, tile: HQC.sigil, a: 0.9, r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], gin: 0.12 });
    E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 1.0, r0: R * 0.9, r1: R * 0.7, h0: 0.2, h1: 2.4, lin: 0.7, sw: 140, size: 0.3 * h.S, t1: T.rune1, t2: T.rune4, mix: 0.5 }, 18);
  },
  physical(h, at, g, R) {
    E(h, "smoke", g, { ...cc(h.F.dark, h.F.dark), life: 0.9, r0: R * 0.3, r1: R * 1.1, h0: 0.1, h1: 0.4, size: 0.7 * h.S, grow: 1, t1: T.dust, t2: T.smoke1, mix: 0.5, a: 0.5 }, 18);
  },
};
/** chuva do elemento sobre a área (lendárias+): meteoros, granizo, gotas, lanças de luz + pequenos clarões onde caem */
function meteors(h, g, R, tiles) {
  E(h, "rain", g, { ...cc(h.F.hot, h.F.main), life: 1.9, stag: 1.3, hh: 14, fall: 24, rr: R * 1.05, sx: rnd(-0.3, 0.3), sz: rnd(-0.3, 0.3), w: 0.45 * h.S, len: 2.6 * h.S, t1: tiles[0], t2: tiles[1], mix: 0.4 }, 22);
  for (let i = 0; i < 3; i++) after(10 + i * 7, () => { const q = V(g.x + rnd(-R, R) * 0.7, g.y, g.z + rnd(-R, R) * 0.7); E(h, "burst", up(q, 0.3), { ...cc(h.F.hot, h.F.main), life: 0.4, dist: 1.2 * h.S, up: 0.6, fy: 0.5, grav: 4, size: 0.16 * h.S, t1: h.F.burst[0], t2: T.glow, mix: 0.4 }, 10); });
}
const DIS = {
  fire: (h, g, R) => E(h, "swirl", g, { ...cc(h.F.hot, h.F.sec), life: 2.2, r0: R * 0.2, r1: R * 0.7, h0: 0.2, h1: 2.6, lin: 1, stag: 1.0, sw: 30, size: 0.09 * h.S, t1: T.ember, t2: T.spark, mix: 0.4, fo: 1.2 }, 16),
  ice: (h, g, R) => E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 2.0, r0: R * 0.1, r1: R * 0.9, h0: 3, h1: 0, lin: 1, stag: 0.8, sw: 40, size: 0.13 * h.S, spin: 90, t1: T.snowflake, t2: T.spark, mix: 0.3 }, 18),
  lightning: (h, g, R) => { E(h, "sparks", up(g, 0.2), { ...cc(h.F.hot, h.F.main), life: 0.3, rad0: R * 0.3, dist: R * 0.5, fy: 0.3, up: 0.3, size: 0.05 * h.S, str: 4, t1: T.spark, t2: T.streak, mix: 0.5 }, 12);
    after(6, () => bolt(h, up(g, 0.1), V(g.x + rnd(-R, R) * 0.6, g.y + 0.6, g.z + rnd(-R, R) * 0.6), { amp: 0.25, w: 0.06 * h.S, life: 0.14, n: 12 })); },
  water: (h, g, R) => E(h, "smoke", g, { ...cc(h.F.dark, h.F.main), life: 1.8, r0: R * 0.3, r1: R * 0.9, h0: 0.1, h1: 0.6, size: 0.9 * h.S, grow: 0.6, t1: T.mist, t2: T.cloud, mix: 0.5, a: 0.35 }, 14),
  earth: (h, g, R) => E(h, "smoke", g, { ...cc(h.F.dark, h.F.dark), life: 2.0, r0: R * 0.5, r1: R * 1.2, h0: 0.6, h1: 0.1, size: 0.8 * h.S, grow: 0.6, t1: T.dust, t2: T.smoke1, mix: 0.5, a: 0.4 }, 14),
  wind: (h, g, R) => E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 1.4, r0: R * 0.5, r1: R * 1.3, h0: 0.5, h1: 2.2, lin: 0.7, sw: 260, size: 0.2 * h.S, spin: 200, t1: T.feather, t2: T.windarc2, mix: 0.5, a: 0.7 }, 12),
  light: (h, g, R) => E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 1.8, r0: R * 0.2, r1: R * 0.8, h0: 0.1, h1: 3, lin: 1, stag: 0.7, sw: 40, size: 0.12 * h.S, t1: T.star, t2: T.spark, mix: 0.5 }, 16),
  shadow: (h, g, R) => E(h, "smoke", g, { ...cc(h.F.dark, h.F.sec), life: 2.0, r0: R * 0.3, r1: R * 0.8, h0: 0.1, h1: 2.2, lin: 1, stag: 0.6, sw: 80, size: 0.6 * h.S, grow: 0.8, t1: T.darkwisp, t2: T.smoke2, mix: 0.5, a: 0.6 }, 14),
  poison: (h, g, R) => E(h, "burst", up(g, 0.3), { ...cc(h.F.hot, h.F.main), life: 0.6, rad0: R * 0.4, dist: 0.3, fy: 0.2, up: 1, size: 0.25 * h.S, grow: 0.8, t1: T.bubble, t2: T.bubble, fo: 0.6 }, 12),
  space: (h, g, R) => E(h, "swirl", up(g, 0.5), { ...cc(h.F.hot, h.F.main), life: 1.2, r0: R * 0.2, r1: R * 0.8, h0: 0, h1: 1.5, lin: 0.5, sw: 120, size: 0.12 * h.S, t1: T.star, t2: T.shards, mix: 0.4 }, 14),
  gravity: (h, g, R) => E(h, "smoke", g, { ...cc(h.F.dark, h.F.sec), life: 1.6, r0: R * 0.8, r1: R * 0.4, h0: 0.1, h1: 0.3, sw: 90, size: 0.8 * h.S, t1: T.smoke2, t2: T.dust, mix: 0.5, a: 0.5 }, 12),
  blood: (h, g, R) => E(h, "smoke", g, { ...cc(h.F.dark, h.F.sec), life: 1.8, r0: R * 0.4, r1: R * 1.0, h0: 0.1, h1: 0.5, size: 0.8 * h.S, grow: 0.5, t1: T.mist, t2: T.smoke1, mix: 0.4, a: 0.4 }, 12),
  arcane: (h, g, R) => E(h, "swirl", g, { ...cc(h.F.hot, h.F.main), life: 1.5, r0: R * 0.6, r1: R * 0.3, h0: 0.3, h1: 2.4, lin: 1, sw: 100, size: 0.14 * h.S, t1: T.star, t2: T.rune2, mix: 0.3 }, 12),
  physical: (h, g, R) => E(h, "smoke", g, { ...cc(h.F.dark, h.F.dark), life: 1.4, r0: R * 0.6, r1: R * 1.2, h0: 0.3, h1: 0.1, size: 0.6 * h.S, grow: 0.5, t1: T.dust, t2: T.smoke1, mix: 0.5, a: 0.35 }, 10),
};

/** Tamanhos-chave (documentação/prévia): diâmetro do projétil, do círculo, da onda de choque e raio real. */
export function hqSizes(sk, ml = 0) {
  const h = hqCtx({ k: 1, lv: "high" }, sk, ml); if (!h) return null;
  return { tier: h.tier, S: +h.S.toFixed(2), core: +(0.7 * h.S * 1.3).toFixed(2), circle: +clamp(2.2 * h.S + h.R * 0.22, 2.4, 11).toFixed(2), shock: +(h.R * 2.15).toFixed(2), R: +h.R.toFixed(2), budget: h.left };
}
export { isHQ };
