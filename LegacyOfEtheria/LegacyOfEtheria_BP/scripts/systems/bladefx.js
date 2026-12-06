// systems/bladefx.js - v3: NÚCLEO dos efeitos de lâmina (espadas comuns em systems/swordvfx.js e infusões em systems/infusionfx.js).
// Cada camada = UM spawnParticle (fxlib.emitMany, conta 1 no orçamento por tick) de um emissor RP/particles/inf_blade|inf_arc|inf_burst|inf_ring
// (+ _glow aditivo) com variable.count partículas, texturas do atlas etheria_infusion.png (tools/infusion_fx.py).
// Orçamento: densidade pelo nível de FX (alto 100% · médio 55% · baixo 25%), teto de VIVAS por jogador compartilhado com asas/aura da raça
// (particlewings.liveBudget) e teto PRÓPRIO das espadas (SW_CAP: 450/250/115 vivas por jogador). Vida de cada partícula <= 1,5 s.
import { system } from "@minecraft/server";
import { emitMany, PAL } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { IT } from "../data/inftiles.gen.js";

export const DENS = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25 };
const SW_CAP = { extreme: 450, ultra: 450, high: 450, medium: 250, low: 115 };
// valores padrão de TODAS as variáveis dos emissores inf_* (o MolangVariableMap do emitMany é reaproveitado: cada chamada reescreve tudo)
export const DEF = {
  count: 1, life: 0.5, ta: 0, nva: 1, nfa: 1, tb: 0, nvb: 1, nfb: 1, fps: 0, mix: 0, r1: 1, g1: 1, b1: 1, r2: 1, g2: 1, b2: 1, r3: 1, g3: 1, b3: 1, grad: 0, cl: 0,
  a: 1, ab: 1, sza: 0.2, szb: 0.2, szj: 0.3, aspa: 1, aspb: 1, grow: 0, flk: 0, fin: 12, fo: 2, dma: 0, dmb: 0, wb: 0.3, spin: 0, rise: 0, gy: 0, str: 0,
  bx: 0, by: 1, bz: 0, tlo: 0.1, thi: 1.15, rad: 0.1, swl: 0, swr: 0, vx: 0, vz: 0,                         // inf_blade
  fx: 0, fy: 0, fz: 1, sx: 1, sy: 0, sz: 0, a0: 80, a1: -80, r: 2, w: 0.6, sweep: 0.15, drift: 0, tsw: 0, nst: 1,   // inf_arc
  spd: 0, rj: 0.4, elo: -60, ehi: 80, ey: 1, drag: 1, kx: 0, ky: 0, kz: 0, oy: 0, hgt: 0, naz: 0, nel: 0,   // inf_burst (+ inf_ring: rad, oy, spin)
};
const KEYS = Object.keys(DEF);
export const colOf = (c) => (Array.isArray(c) ? c : PAL[c] ?? PAL.white);
/** textura: t(nome, cor, LARGURA aproximada em blocos, {v variantes, asp altura/largura, dm 0 em pé · 1 na direção do movimento · 2 girando, a}) */
export const t = (tile, c, s, o = {}) => ({ tile, c, s: s * 0.5, v: o.v ?? 1, asp: o.asp ?? 1, dm: o.dm ?? 0, a: o.a ?? 1 });   // size do Bedrock = meia largura

// teto próprio de vivas das espadas por jogador: [[tickFim, n], ...]
const swLive = new Map();
function swRoom(c, now) {
  if (!c.pid) return 999;
  let a = swLive.get(c.pid); if (!a) { a = []; swLive.set(c.pid, a); if (swLive.size > 300) swLive.clear(); }
  let n = 0, j = 0;
  for (const e of a) if (e[0] > now) { a[j++] = e; n += e[1]; }
  a.length = j;
  return (SW_CAP[c.lv] ?? 115) - n;
}
/** Partículas de espada vivas agora (para o modo debug / simulador). */
export function swAlive(pid, now = system.currentTick) { let n = 0; for (const e of swLive.get(pid) ?? []) if (e[0] > now) n += e[1]; return n; }

const V = {};
/** Uma camada (1 chamada). kind: blade | arc | burst | ring. L: {n, life, A, B, mix, c3, g (aditivo), a, ...variáveis}. Devolve true se emitiu. */
export function layer(c, kind, pos, L, extra) {
  if (c.k <= 0) return false;
  const now = system.currentTick, sweep = kind === "arc" ? (extra?.sweep ?? L.sweep ?? DEF.sweep) : 0;
  const life = Math.min(1.5 - sweep, L.life ?? 0.5), want = Math.max(1, Math.round((L.n ?? 6) * (DENS[c.lv] ?? c.k)));
  const room = Math.floor(swRoom(c, now)); if (room < 1) return false;
  const n = liveBudget(c, now, Math.min(want, room), life + sweep, 1); if (!n) return false;
  if (c.pid) swLive.get(c.pid)?.push([now + Math.ceil((life + sweep) * 20), n]);
  for (const k of KEYS) V[k] = DEF[k];
  for (const k in L) if (k in DEF) V[k] = L[k];
  if (extra) for (const k in extra) V[k] = extra[k];
  V.count = n; V.life = life;
  const A = L.A, B = L.B ?? L.A, ca = colOf(A.c), cb = colOf(B.c), c3 = colOf(L.c3 ?? A.c), ta = IT[A.tile] ?? [0, 1], tb = IT[B.tile] ?? [0, 1];
  V.ta = ta[0]; V.nfa = ta[1]; V.nva = A.v; V.sza = A.s; V.aspa = A.asp; V.dma = A.dm; V.a = (L.a ?? 1) * A.a; V.r1 = ca[0]; V.g1 = ca[1]; V.b1 = ca[2];
  V.tb = tb[0]; V.nfb = tb[1]; V.nvb = B.v; V.szb = B.s; V.aspb = B.asp; V.dmb = B.dm; V.ab = (L.a ?? 1) * B.a; V.r2 = cb[0]; V.g2 = cb[1]; V.b2 = cb[2];
  V.r3 = c3[0]; V.g3 = c3[1]; V.b3 = c3[2];
  V.mix = L.B ? L.mix ?? 0.5 : 0;
  return emitMany(c, `etheria:inf_${kind}${L.g ? "_glow" : ""}`, pos, V);
}

// ------------------------------------------------------------------ geometria comum
export const v3 = (x, y, z) => ({ x, y, z });
const DG = Math.PI / 180;
/** Plano do golpe: S = R·cos(roll) + U·sin(roll) (mesmos planos de swordvfx/infusionfx). */
export const slashPlane = (B, roll) => v3(B.R.x * Math.cos(roll * DG), Math.sin(roll * DG), B.R.z * Math.cos(roll * DG));
/** Dois vetores unitários perpendiculares a d (plano de um anel em volta do eixo d). */
export function perp(d) {
  const l = Math.hypot(d.x, d.y, d.z) || 1, n = v3(d.x / l, d.y / l, d.z / l);
  const a = Math.abs(n.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0);
  let u = v3(a.y * n.z - a.z * n.y, a.z * n.x - a.x * n.z, a.x * n.y - a.y * n.x); const lu = Math.hypot(u.x, u.y, u.z) || 1; u = v3(u.x / lu, u.y / lu, u.z / lu);
  return { n, u, w: v3(n.y * u.z - n.z * u.y, n.z * u.x - n.x * u.z, n.x * u.y - n.y * u.x) };
}
/** Anéis de energia EM VOLTA da lâmina (mão->ponta): nst voltas perpendiculares à lâmina que giram e se abrem (1 chamada inf_arc). */
export function bladeRings(c, hand, tip, L, nst = 3) {
  const ax = v3(tip.x - hand.x, tip.y - hand.y, tip.z - hand.z), P = perp(ax), s0 = v3(hand.x + ax.x * 0.15, hand.y + ax.y * 0.15, hand.z + ax.z * 0.15);
  return layer(c, "arc", s0, L, { fx: P.u.x, fy: P.u.y, fz: P.u.z, sx: P.w.x, sy: P.w.y, sz: P.w.z, a0: 0, a1: 360, sweep: 0.06, nst, kx: ax.x * 0.8, ky: ax.y * 0.8, kz: ax.z * 0.8 });
}
