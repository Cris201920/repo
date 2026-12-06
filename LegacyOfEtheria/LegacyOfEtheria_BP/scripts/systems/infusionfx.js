// systems/infusionfx.js - 10.x: IDENTIDADE VISUAL PRÓPRIA DE CADA INFUSÃO DE ESPADA, em 3 camadas:
//   a) AURA NA LÂMINA enquanto a espada está na mão (da mão até a ponta: systems/swordvfx.js bladeLine) - 1 chamada a cada 2 ticks, alternando
//      corpo (particles_blend) e brilho (aditivo), 3-9 partículas por chamada, vida <= 0,6 s;
//   b) RASTRO DO GOLPE: meia-lua no plano do golpe do combo (lateral, revés, estocada, pesado), varrida no tempo pelo próprio emissor;
//   c) IMPACTO no alvo (e, na Barreira, o escudo hexagonal em volta do jogador).
// Partículas dedicadas: RP/particles/inf_blade|inf_arc|inf_burst (+ _glow), atlas RP/textures/particle/etheria_infusion.png (tools/infusion_fx.py).
// Cada chamada é UM spawnParticle (fxlib.emitMany, conta 1 no orçamento por tick) que solta variable.count partículas; a contagem segue o nível
// de FX (alto 100% · médio 55% · baixo 25% · desligado 0) e o teto de partículas VIVAS por jogador (particlewings.liveBudget: 1100/560/240).
import { system } from "@minecraft/server";
import { ctx, emitMany, after, PAL } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { bladeLine, basis, comboOf } from "./swordvfx.js";
import { IT } from "../data/inftiles.gen.js";
import { isValid } from "../core/utils.js";

const DENS = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25 };
// valores padrão de TODAS as variáveis dos emissores inf_* (o MolangVariableMap do emitMany é reaproveitado: cada chamada reescreve tudo)
const DEF = {
  count: 1, life: 0.5, ta: 0, nva: 1, tb: 0, nvb: 1, mix: 0, r1: 1, g1: 1, b1: 1, r2: 1, g2: 1, b2: 1, a: 1, ab: 1, sza: 0.2, szb: 0.2, szj: 0.3,
  aspa: 1, aspb: 1, grow: 0, flk: 0, fin: 12, dma: 0, dmb: 0, wb: 0.3, spin: 0, rise: 0, gy: 0,
  bx: 0, by: 1, bz: 0, tlo: 0.15, thi: 1, rad: 0.08, swl: 0, swr: 0, vx: 0, vz: 0,                       // inf_blade
  fx: 0, fy: 0, fz: 1, sx: 1, sy: 0, sz: 0, a0: 80, a1: -80, r: 2, w: 0.3, sweep: 0.15, drift: 0,          // inf_arc
  spd: 0, rj: 0.4, elo: -60, ehi: 80, ey: 1, drag: 1, kx: 0, ky: 0, kz: 0,                                 // inf_burst
};
const KEYS = Object.keys(DEF);
const colOf = (c) => (Array.isArray(c) ? c : PAL[c] ?? PAL.white);
/** quadro do atlas: t(nome, cor, LARGURA aproximada em blocos, {v: variantes, asp: altura/largura, dm: 0 em pé · 1 na direção do movimento · 2 girando}) */
const t = (tile, c, s, o = {}) => ({ tile, c, s: s * 0.5, v: o.v ?? 1, asp: o.asp ?? 1, dm: o.dm ?? 0, a: o.a ?? 1 });
const V = {};   // (o "size" do billboard no Bedrock é a MEIA largura: t() já divide por 2)
/** Uma chamada (camada). kind: blade | arc | burst. Devolve true se emitiu. */
function layer(c, kind, pos, L, extra) {
  if (c.k <= 0) return false;
  const want = Math.max(1, Math.round((L.n ?? 6) * (DENS[c.lv] ?? c.k))), life = (L.life ?? 0.5) + (kind === "arc" ? L.sweep ?? DEF.sweep : 0);
  const n = liveBudget(c, system.currentTick, want, life, 1); if (!n) return false;
  for (const k of KEYS) V[k] = DEF[k];
  for (const k in L) if (k in DEF) V[k] = L[k];
  if (extra) for (const k in extra) V[k] = extra[k];
  V.count = n;
  const A = L.A, B = L.B ?? L.A, ca = colOf(A.c), cb = colOf(B.c);
  V.ta = IT[A.tile] ?? 0; V.nva = A.v; V.sza = A.s; V.aspa = A.asp; V.dma = A.dm; V.a = (L.a ?? 1) * A.a; V.r1 = ca[0]; V.g1 = ca[1]; V.b1 = ca[2];
  V.tb = IT[B.tile] ?? 0; V.nvb = B.v; V.szb = B.s; V.aspb = B.asp; V.dmb = B.dm; V.ab = (L.a ?? 1) * B.a; V.r2 = cb[0]; V.g2 = cb[1]; V.b2 = cb[2];
  V.mix = L.B ? L.mix ?? 0.5 : 0;
  return emitMany(c, `etheria:inf_${kind}${L.g ? "_glow" : ""}`, pos, V);
}

// ------------------------------------------------------------------ paletas
const K = {
  white: [1, 1, 1], bsmoke: [0.1, 0.04, 0.16], purple: [0.55, 0.12, 0.95], lilac: [0.8, 0.5, 1], cyan: [0.35, 0.95, 1], cyanD: [0.15, 0.6, 0.95],
  ice: [0.7, 0.92, 1], frost: [0.9, 0.98, 1], mistI: [0.75, 0.9, 1], water: [0.25, 0.6, 1], foam: [0.82, 0.95, 1], deep: [0.1, 0.35, 0.85],
  rock: [0.6, 0.47, 0.33], dust: [0.66, 0.56, 0.42], moss: [0.55, 0.75, 0.35], wind: [0.75, 1, 0.9], windB: [0.55, 0.95, 0.8],
  gold: [1, 0.82, 0.35], holy: [1, 0.95, 0.7], violet: [0.6, 0.25, 1], vdark: [0.18, 0.05, 0.3], bolt: [0.7, 0.4, 1], boltW: [0.9, 0.8, 1],
  space: [0.25, 0.4, 1], spaceD: [0.08, 0.1, 0.4], star: [0.85, 0.9, 1], toxic: [0.45, 1, 0.25], toxicD: [0.25, 0.6, 0.12], blood: [0.75, 0.04, 0.1],
  bloodD: [0.4, 0.02, 0.06], fire: [1, 0.55, 0.12], fireY: [1, 0.85, 0.35], ember: [1, 0.35, 0.05], smoke: [0.22, 0.2, 0.2], mana: [0.35, 0.65, 1],
};
const SM = (c) => t("smoke_a", c, 0.34, { v: 2 });

// ------------------------------------------------------------------ estilos (idle = [corpo, brilho] alternados · trail = camadas do arco · impact = camadas no alvo)
// Camada: { n, life, A, B, mix, g (aditivo), d (atraso em ticks), self (no jogador) ... variáveis do emissor }
export const STYLES = {
  // CHAMA NEGRA: línguas de fogo preto com borda roxa, brasas escuras e fumaça preta-arroxeada
  black_flame: {
    idle: [{ n: 7, life: 0.55, A: t("bflame_a", K.white, 0.24, { v: 2, asp: 1.45 }), B: SM(K.bsmoke), mix: 0.3, rise: 0.95, rad: 0.06, swr: 0.12, grow: 0.25, wb: 0.5 },
      { g: 1, n: 4, life: 0.35, A: t("glow", K.purple, 0.32), B: t("ember", K.lilac, 0.07, { asp: 1.8 }), mix: 0.55, rise: 0.8, rad: 0.08, a: 0.8 }],
    trail: [{ n: 30, life: 0.5, A: t("bflame_a", K.white, 0.5, { v: 2, asp: 1.4 }), B: t("smoke_a", K.bsmoke, 0.6, { v: 2 }), mix: 0.3, w: 0.55, rise: 1.3, drift: 0.5, grow: 0.4 },
      { g: 1, n: 16, life: 0.3, A: t("slash", K.purple, 0.5, { asp: 2.4, dm: 1 }), B: t("ember", K.lilac, 0.09, { asp: 2 }), mix: 0.4, w: 0.3, drift: 1.2 }],
    impact: [{ n: 26, life: 0.75, A: t("bflame_a", K.white, 0.75, { v: 2, asp: 1.45 }), B: t("smoke_a", K.bsmoke, 0.95, { v: 2 }), mix: 0.35, rad: 0.5, spd: 1.5, elo: 0, ehi: 70, ey: 0.6, rise: 1.6, grow: 0.5 },
      { g: 1, n: 16, life: 0.45, A: t("glow", K.purple, 1.5, { a: 0.7 }), B: t("bember", K.white, 0.16), mix: 0.88, spd: 5, elo: -10, ehi: 75, gy: 7 },
      { d: 4, n: 12, life: 0.8, A: t("bflame_b", K.white, 0.9, { v: 1, asp: 1.6 }), B: t("smoke_b", K.bsmoke, 1.1), mix: 0.4, rad: 0.25, spd: 0.4, elo: 60, ehi: 90, rise: 2.2, grow: 0.3 }],
  },
  // BARREIRA: hexágonos ciano translúcidos; ao acertar, escudo hexagonal piscando em volta do jogador
  barrier: {
    idle: [{ n: 4, life: 0.5, A: t("hex_cell", K.cyan, 0.22, { a: 0.9 }), rise: 0.25, rad: 0.12, swl: 140, flk: 6 },
      { g: 1, n: 3, life: 0.35, A: t("slash", K.cyanD, 0.34, { asp: 2.5, dm: 1, a: 0.95 }), B: t("star4", K.white, 0.12), mix: 0.4, tlo: 0.3, rad: 0.02 }],
    trail: [{ n: 24, life: 0.45, A: t("hex_cell", K.cyan, 0.34, { a: 0.8 }), w: 0.45, flk: 8, drift: 0.2 },
      { g: 1, n: 14, life: 0.28, A: t("slash", K.cyanD, 0.55, { asp: 2.4, dm: 1 }), w: 0.2 }],
    impact: [{ self: 1, n: 26, life: 0.65, A: t("hex_cell", K.cyan, 0.5, { a: 0.75 }), rad: 1.25, rj: 0.05, spd: 0.25, elo: -40, ehi: 88, flk: 7, szj: 0.08 },
      { self: 1, g: 1, n: 1, life: 0.55, A: t("hex_shield", K.cyanD, 3.0, { a: 0.75 }), rad: 0, spd: 0, szj: 0, flk: 9, grow: 0.1, fin: 20 },
      { n: 10, life: 0.4, A: t("hex_cell", K.cyan, 0.3), B: t("star4", K.white, 0.25), mix: 0.4, spd: 4, gy: 3 },
      { d: 6, self: 1, n: 14, life: 0.45, A: t("hex_cell", K.cyan, 0.45, { a: 0.55 }), rad: 1.3, rj: 0.05, spd: 0.6, elo: -30, ehi: 85, flk: 12, szj: 0.08 }],
  },
  // GEADA: cristais de gelo, flocos e névoa fria
  frost: {
    idle: [{ n: 6, life: 0.55, A: t("ice_a", K.ice, 0.14, { v: 2, asp: 1.3, dm: 2 }), B: t("flake", K.frost, 0.12), mix: 0.45, rad: 0.09, gy: 0.6, spin: 90 },
      { n: 3, life: 0.6, A: t("mist", K.mistI, 0.35, { a: 0.45 }), rise: -0.15, rad: 0.1, grow: 0.8 }],
    trail: [{ n: 28, life: 0.5, A: t("ice_a", K.ice, 0.32, { v: 2, asp: 1.5, dm: 1 }), B: t("mist", K.mistI, 0.7, { a: 0.5 }), mix: 0.35, w: 0.4, gy: 3, drift: 0.4 },
      { g: 1, n: 14, life: 0.3, A: t("slash", K.ice, 0.5, { asp: 2.4, dm: 1 }), B: t("flake", K.white, 0.16), mix: 0.4, w: 0.25 }],
    impact: [{ n: 20, life: 0.7, A: t("ice_a", K.ice, 0.5, { v: 2, asp: 1.5, dm: 1 }), B: t("flake", K.frost, 0.26), mix: 0.3, spd: 5, elo: 0, ehi: 80, gy: 9, drag: 1.2 },
      { n: 10, life: 0.9, A: t("mist", K.mistI, 1.1, { a: 0.5 }), spd: 1.6, elo: -5, ehi: 10, ey: 0.3, grow: 0.8 },
      { g: 1, n: 3, life: 0.3, A: t("glow", K.ice, 1.4) }],
  },
  // ÁGUA: gotas em espiral em volta da lâmina, bolhas, crista de onda
  tide: {
    idle: [{ n: 6, life: 0.6, A: t("drop", K.water, 0.1, { asp: 1.3, dm: 0 }), B: t("bubble", K.foam, 0.1), mix: 0.35, rad: 0.12, swl: 420, gy: 0.4 },
      { g: 1, n: 3, life: 0.4, A: t("slash", K.water, 0.24, { asp: 2.6, dm: 1, a: 0.7 }), tlo: 0.25, rad: 0.02 }],
    trail: [{ n: 26, life: 0.5, A: t("crest", K.foam, 0.6, { dm: 1 }), B: t("drop", K.water, 0.16, { asp: 1.3 }), mix: 0.45, w: 0.35, gy: 6, drift: 0.8 },
      { g: 1, n: 14, life: 0.3, A: t("slash", K.water, 0.55, { asp: 2.4, dm: 1 }), w: 0.2 }],
    impact: [{ n: 24, life: 0.7, A: t("drop", K.water, 0.2, { asp: 1.4, dm: 1 }), B: t("bubble", K.foam, 0.22), mix: 0.3, spd: 5.5, elo: 20, ehi: 80, gy: 12 },
      { n: 10, life: 0.5, A: t("crest", K.foam, 0.8, { dm: 1 }), rad: 0.3, spd: 3, elo: -5, ehi: 5, ey: 0.2 },
      { g: 1, n: 6, life: 0.6, A: t("swirl_w", K.water, 1.1, { dm: 2 }), spin: 360, spd: 0.3 }],
  },
  // TERRA: lascas de pedra girando, poeira; golpe arranca rochas que caem
  stone: {
    idle: [{ n: 4, life: 0.6, A: t("rock_a", K.rock, 0.1, { v: 2, dm: 2 }), B: t("dust", K.dust, 0.18), mix: 0.4, rad: 0.14, swl: 100, spin: 200, gy: 0.5 },
      { n: 3, life: 0.5, A: t("dust", K.dust, 0.2, { a: 0.6 }), gy: 1.2, rad: 0.05 }],
    trail: [{ n: 24, life: 0.55, A: t("rock_a", K.rock, 0.24, { v: 2, dm: 2 }), B: t("dust", K.dust, 0.6, { a: 0.7 }), mix: 0.5, w: 0.4, gy: 9, drift: 0.8, spin: 400 },
      { g: 1, n: 12, life: 0.28, A: t("slash", K.fireY, 0.5, { asp: 2.4, dm: 1, a: 0.6 }), w: 0.2 }],
    impact: [{ n: 22, life: 0.8, A: t("rock_a", K.rock, 0.32, { v: 2, dm: 2 }), B: t("rock_b", K.moss, 0.22, { dm: 2 }), mix: 0.25, spd: 6, elo: 35, ehi: 85, gy: 16, drag: 0.4, spin: 500 },
      { n: 12, life: 0.9, A: t("dust", K.dust, 1.0, { a: 0.75 }), rad: 0.4, spd: 2.2, elo: -5, ehi: 8, ey: 0.15, grow: 0.9 }],
  },
  // VENTO: espirais de ar e folhas girando em volta da lâmina
  wind: {
    idle: [{ n: 5, life: 0.5, A: t("wind_swirl", K.wind, 0.2, { dm: 2, a: 0.75 }), B: t("leaf", K.windB, 0.09, { dm: 2 }), mix: 0.3, rad: 0.16, swl: 600, swr: 0.15, spin: 500, rise: 0.2 },
      { g: 1, n: 3, life: 0.35, A: t("wind_streak", K.wind, 0.3, { asp: 1.5, dm: 1, a: 0.6 }), rad: 0.1, swl: 500 }],
    trail: [{ n: 26, life: 0.45, A: t("wind_streak", K.wind, 0.6, { asp: 1.6, dm: 1, a: 0.8 }), B: t("leaf", K.windB, 0.14, { dm: 2 }), mix: 0.25, w: 0.5, drift: 2.2, spin: 600 },
      { g: 1, n: 12, life: 0.28, A: t("slash", K.wind, 0.5, { asp: 2.4, dm: 1, a: 0.7 }), w: 0.2, drift: 1 }],
    impact: [{ n: 16, life: 0.6, A: t("wind_swirl", K.wind, 0.9, { dm: 2, a: 0.7 }), B: t("leaf", K.windB, 0.18, { dm: 2 }), mix: 0.4, rad: 0.3, spd: 3, elo: 0, ehi: 30, ey: 0.4, spin: 720, rise: 0.8 },
      { n: 8, life: 0.5, A: t("wind_streak", K.white, 0.8, { asp: 1.6, dm: 1, a: 0.6 }), spd: 6, elo: -10, ehi: 20 }],
  },
  // LUZ SAGRADA: raios dourados e penas de luz caindo
  holy: {
    idle: [{ n: 4, life: 0.7, A: t("feather", K.holy, 0.14, { dm: 2 }), B: t("star4", K.gold, 0.14), mix: 0.5, rad: 0.12, gy: 0.35, rise: 0.1, spin: 60 },
      { g: 1, n: 4, life: 0.4, A: t("slash", K.gold, 0.26, { asp: 2.8, dm: 1, a: 0.8 }), B: t("star4", K.white, 0.16), mix: 0.5, tlo: 0.3, rad: 0.03 }],
    trail: [{ g: 1, n: 22, life: 0.4, A: t("slash", K.gold, 0.6, { asp: 2.3, dm: 1 }), B: t("star4", K.white, 0.25), mix: 0.3, w: 0.3 },
      { n: 10, life: 0.9, A: t("feather", K.holy, 0.22, { dm: 2 }), w: 0.6, gy: 0.8, spin: 90, drift: 0.3 }],
    impact: [{ g: 1, n: 8, life: 0.55, A: t("ray", K.gold, 0.45, { asp: 6 }), rad: 1.1, rj: 0.6, spd: 0, elo: -5, ehi: 5, ey: 0.2, rise: 1.5, fin: 20 },
      { g: 1, n: 3, life: 0.35, A: t("star8", K.holy, 1.8), szj: 0.15, grow: 0.4 },
      { n: 14, life: 1.0, A: t("feather", K.holy, 0.3, { dm: 2 }), B: t("star4", K.gold, 0.2), mix: 0.35, spd: 2.5, elo: 10, ehi: 80, gy: 1.2, spin: 120 }],
  },
  // ABISMO: fragmentos violeta e névoa escura girando
  abyss: {
    idle: [{ n: 5, life: 0.55, A: t("vshard_a", K.white, 0.13, { v: 2, dm: 2 }), B: t("vwisp", K.white, 0.22, { dm: 2, a: 0.8 }), mix: 0.35, rad: 0.15, swl: 220, spin: 300 },
      { g: 1, n: 3, life: 0.35, A: t("glow", K.violet, 0.28, { a: 0.7 }), rad: 0.06 }],
    trail: [{ n: 26, life: 0.5, A: t("vshard_a", K.white, 0.3, { v: 2, asp: 1.3, dm: 1 }), B: t("vwisp", K.white, 0.55, { dm: 2 }), mix: 0.35, w: 0.45, drift: 0.9, spin: 300 },
      { g: 1, n: 12, life: 0.3, A: t("slash", K.violet, 0.5, { asp: 2.4, dm: 1 }), w: 0.2 }],
    impact: [{ n: 22, life: 0.6, A: t("vshard_a", K.white, 0.42, { v: 2, asp: 1.3, dm: 1 }), spd: 6, elo: -30, ehi: 70, drag: 1.4 },
      { n: 10, life: 0.6, A: t("vwisp", K.white, 0.9, { dm: 2 }), rad: 1.6, spd: -2.4, rj: 0.3, elo: -20, ehi: 60, spin: 400 },
      { g: 1, n: 2, life: 0.35, A: t("glow", K.violet, 1.7) }],
  },
  // RAIO NEGRO: arcos pretos com borda roxa tremeluzindo pela lâmina
  black_bolt: {
    idle: [{ n: 5, life: 0.25, A: t("bolt_a", K.white, 0.32, { v: 3, asp: 1.6, dm: 2 }), rad: 0.07, flk: 22, spin: 900, fin: 40 },
      { g: 1, n: 4, life: 0.3, A: t("glow", K.purple, 0.34, { a: 1 }), B: t("spark", K.boltW, 0.06, { asp: 4, dm: 2 }), mix: 0.5, rad: 0.08, flk: 15 }],
    trail: [{ n: 24, life: 0.35, A: t("bolt_a", K.white, 0.55, { v: 3, asp: 1.6, dm: 1 }), w: 0.4, flk: 18, fin: 40 },
      { g: 1, n: 14, life: 0.3, A: t("slash", K.bolt, 0.5, { asp: 2.4, dm: 1 }), B: t("spark", K.boltW, 0.06, { asp: 5, dm: 2 }), mix: 0.4, w: 0.25, drift: 2 }],
    impact: [{ n: 16, life: 0.35, A: t("bolt_a", K.white, 1.3, { v: 3, asp: 1.8, dm: 1 }), rad: 0.6, spd: 2, elo: -40, ehi: 85, flk: 20, fin: 40 },
      { g: 1, n: 14, life: 0.35, A: t("glow", K.purple, 1.0, { a: 0.55 }), B: t("spark", K.boltW, 0.08, { asp: 5, dm: 1 }), mix: 0.85, spd: 7, elo: -20, ehi: 80, gy: 6 },
      { d: 3, n: 10, life: 0.3, A: t("bolt_c", K.white, 0.6, { asp: 1.6, dm: 2 }), rad: 0.9, spd: 0.5, elo: -10, ehi: 10, ey: 0.3, flk: 25, fin: 40 }],
  },
  // ESPACIAL: fendas azul-escuras rasgando o ar, estrelas e redemoinho
  space: {
    idle: [{ n: 4, life: 0.55, A: t("twinkle", K.star, 0.2), B: t("rift_a", K.white, 0.2, { asp: 2.2, dm: 1 }), mix: 0.35, rad: 0.12, flk: 10 },
      { g: 1, n: 3, life: 0.4, A: t("glow", K.space, 0.4, { a: 0.9 }), B: t("twinkle", K.white, 0.2), mix: 0.4, rad: 0.08, flk: 10 }],
    trail: [{ n: 16, life: 0.55, A: t("rift_a", K.white, 0.4, { asp: 3, dm: 1 }), B: t("twinkle", K.star, 0.18), mix: 0.4, w: 0.25 },
      { g: 1, n: 12, life: 0.35, A: t("slash", K.space, 0.55, { asp: 2.4, dm: 1 }), w: 0.2 }],
    impact: [{ n: 4, life: 0.65, A: t("rift_a", K.white, 1.0, { asp: 3.2, dm: 2 }), rad: 0.05, spd: 0, szj: 0.15, fin: 30, spin: 15 },
      { g: 1, n: 2, life: 0.55, A: t("rift_b", K.white, 1.6, { dm: 2 }), spin: 40 },
      { n: 14, life: 0.5, A: t("portal", K.space, 0.6, { dm: 2 }), B: t("twinkle", K.star, 0.2), mix: 0.6, rad: 1.8, spd: -3.2, rj: 0.2, spin: 600 }],
  },
  // VENENO: bolhas verdes subindo, gotas pingando, nuvem tóxica
  venom: {
    idle: [{ n: 5, life: 0.6, A: t("pbubble", K.toxic, 0.09), B: t("pdrip", K.toxicD, 0.08, { asp: 1.3 }), mix: 0.4, rad: 0.07, rise: 0.4, gy: 0 },
      { n: 2, life: 0.55, A: t("pdrip", K.toxic, 0.09, { asp: 1.4 }), tlo: 0.2, rad: 0.04, gy: 4 }],
    trail: [{ n: 24, life: 0.55, A: t("pcloud", K.toxicD, 0.6, { a: 0.7 }), B: t("pdrip", K.toxic, 0.14, { asp: 1.4 }), mix: 0.4, w: 0.4, gy: 3, drift: 0.3 },
      { g: 1, n: 12, life: 0.3, A: t("slash", K.toxic, 0.45, { asp: 2.4, dm: 1, a: 0.8 }), w: 0.2 }],
    impact: [{ n: 14, life: 0.9, A: t("pcloud", K.toxicD, 0.9, { a: 0.7 }), rad: 0.3, spd: 1.2, elo: -10, ehi: 40, grow: 0.7 },
      { n: 16, life: 0.8, A: t("pbubble", K.toxic, 0.2), B: t("pdrip", K.toxic, 0.16, { asp: 1.4, dm: 1 }), mix: 0.4, rad: 0.5, spd: 1.5, elo: 20, ehi: 90, rise: 0.8 }],
  },
  // SANGUE: gotas vermelhas escorrendo da lâmina; golpe espirra sangue e a vida volta em fio até o jogador
  blood: {
    idle: [{ n: 4, life: 0.6, A: t("bdrop", K.white, 0.1, { asp: 1.3 }), tlo: 0.2, rad: 0.04, gy: 5 },
      { n: 3, life: 0.5, A: t("bmist", K.bloodD, 0.25, { a: 0.6 }), rad: 0.06, rise: 0.15, grow: 0.6 }],
    trail: [{ n: 26, life: 0.5, A: t("slash", K.blood, 0.55, { asp: 2.3, dm: 1 }), B: t("bdrop", K.white, 0.16, { asp: 1.3, dm: 1 }), mix: 0.4, w: 0.3, gy: 7, drift: 0.6 },
      { n: 8, life: 0.6, A: t("bmist", K.bloodD, 0.6, { a: 0.6 }), w: 0.4, grow: 0.6 }],
    impact: [{ n: 4, life: 0.6, A: t("bsplat", K.white, 0.8, { dm: 2 }), rad: 0.2, spd: 0.6, szj: 0.25 },
      { n: 18, life: 0.7, A: t("bdrop", K.white, 0.2, { asp: 1.4, dm: 1 }), spd: 5, elo: 10, ehi: 80, gy: 13 },
      { n: 6, life: 0.8, A: t("bmist", K.blood, 0.9, { a: 0.6 }), spd: 1, grow: 0.7 }],
    drain: { n: 14, life: 0.5, A: t("bdrop", K.white, 0.14, { asp: 1.4, dm: 1 }), B: t("glow", K.blood, 0.2), mix: 0.3 },
  },
  // FOGO INFERNAL (Chama Infernal): labaredas laranja, brasas e fumaça
  hellfire: {
    idle: [{ n: 6, life: 0.5, A: t("flame_a", K.fire, 0.2, { v: 2, asp: 1.4 }), B: t("ember", K.fireY, 0.06, { asp: 1.8 }), mix: 0.35, rise: 0.9, rad: 0.06, grow: 0.2, wb: 0.4 },
      { g: 1, n: 3, life: 0.35, A: t("glow", K.ember, 0.3, { a: 0.7 }), rise: 0.5, rad: 0.05 }],
    trail: [{ n: 28, life: 0.45, A: t("flame_a", K.fire, 0.45, { v: 2, asp: 1.4 }), B: t("smoke_a", K.smoke, 0.5, { v: 2, a: 0.7 }), mix: 0.2, w: 0.5, rise: 1.4, drift: 0.4, grow: 0.3 },
      { g: 1, n: 14, life: 0.3, A: t("slash", K.fire, 0.55, { asp: 2.4, dm: 1 }), B: t("ember", K.fireY, 0.09, { asp: 2 }), mix: 0.4, w: 0.25, drift: 1.5 }],
    impact: [{ g: 1, n: 2, life: 0.35, A: t("flare", K.fireY, 2.2), szj: 0.1, grow: 0.3 },
      { n: 22, life: 0.7, A: t("flame_a", K.fire, 0.6, { v: 2, asp: 1.5 }), B: t("smoke_b", K.smoke, 0.9, { a: 0.7 }), mix: 0.3, rad: 0.4, spd: 1.8, elo: 10, ehi: 80, ey: 0.6, rise: 1.6, grow: 0.4 },
      { g: 1, n: 12, life: 0.6, A: t("ember", K.fireY, 0.1, { asp: 2, dm: 1 }), spd: 6, elo: 10, ehi: 85, gy: 8 }],
  },
  // ONDA AZUL (Rimuru): orbes de mana e cristas de onda azul
  blue_wave: {
    idle: [{ n: 5, life: 0.55, A: t("orb", K.mana, 0.11), B: t("crest", K.foam, 0.16, { dm: 1 }), mix: 0.3, rad: 0.12, swl: 300, rise: 0.2 },
      { g: 1, n: 3, life: 0.35, A: t("slash", K.mana, 0.26, { asp: 2.6, dm: 1, a: 0.8 }), tlo: 0.25, rad: 0.02 }],
    trail: [{ g: 1, n: 22, life: 0.4, A: t("slash", K.mana, 0.6, { asp: 2.3, dm: 1 }), B: t("orb", K.foam, 0.2), mix: 0.3, w: 0.3 },
      { n: 12, life: 0.5, A: t("crest", K.foam, 0.6, { dm: 1 }), w: 0.4, drift: 1.6 }],
    impact: [{ n: 14, life: 0.55, A: t("crest", K.foam, 0.9, { dm: 1 }), rad: 0.4, spd: 4.5, elo: -3, ehi: 3, ey: 0.2 },
      { d: 3, n: 12, life: 0.55, A: t("crest", K.mana, 1.1, { dm: 1 }), rad: 0.6, spd: 5.5, elo: -3, ehi: 3, ey: 0.2 },
      { g: 1, n: 10, life: 0.5, A: t("orb", K.mana, 0.3), B: t("glow", K.white, 1.4), mix: 0.15, spd: 3.5, elo: -10, ehi: 70 }],
  },
};
// Fúria do Dragão da Tempestade: raio negro maior e mais denso
STYLES.storm_dragon = {
  idle: STYLES.black_bolt.idle.map((L) => ({ ...L, n: L.n + 2, rad: L.rad * 1.4 })),
  trail: STYLES.black_bolt.trail.map((L) => ({ ...L, n: Math.min(40, Math.round(L.n * 1.4)), w: L.w * 1.3 })),
  impact: [...STYLES.black_bolt.impact.map((L) => ({ ...L, n: Math.min(40, Math.round(L.n * 1.4)) })), { d: 5, g: 1, n: 3, life: 0.3, A: t("glow", K.boltW, 2.4), szj: 0.1 }],
};

// aura na lâmina um pouco mais densa (ainda 1 chamada a cada 2 ticks, <= 9 partículas por chamada no FX alto)
for (const k in STYLES) STYLES[k].idle = STYLES[k].idle.map((L) => ({ ...L, n: Math.min(9, Math.round(L.n * 1.5)) }));

// ------------------------------------------------------------------ camadas
const v3 = (x, y, z) => ({ x, y, z });
/** a) aura na lâmina: chamada a cada 2 ticks (weaponfx.imbueHeld); alterna corpo/brilho. */
export function infusionIdle(p, vis, beat) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  if (c.lv === "low" && beat % 2) return;   // baixo: metade das chamadas
  const { hand, tip } = bladeLine(p), L = S.idle[beat % S.idle.length];
  layer(c, "blade", hand, L, { bx: tip.x - hand.x, by: tip.y - hand.y, bz: tip.z - hand.z });
}
// planos do golpe (iguais aos de swordvfx.slashMove): roll (graus) e ângulos inicial/final
const MOVES = { 1: { roll: 12, a0: 82, a1: -82 }, 2: { roll: 140, a0: 80, a1: -80 }, 3: { roll: 12, a0: 14, a1: -14, r: 2.6 }, 4: { roll: 90, a0: 105, a1: -55, r: 2.4 } };
/** b) rastro do golpe (todo golpe com espada infundida). */
export function infusionTrail(p, vis) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const M = MOVES[comboOf(p)] ?? MOVES[1], B = basis(p.getViewDirection()), D = Math.PI / 180;
  const Sv = v3(B.R.x * Math.cos(M.roll * D), Math.sin(M.roll * D), B.R.z * Math.cos(M.roll * D));
  after(2, () => {
    if (!isValid(p)) return;
    const C = v3(p.location.x + B.F.x * 0.15, p.location.y + 1.2, p.location.z + B.F.z * 0.15);
    for (const L of S.trail) layer(c, "arc", C, L, { fx: B.F.x, fy: 0, fz: B.F.z, sx: Sv.x, sy: Sv.y, sz: Sv.z, a0: M.a0, a1: M.a1, r: M.r ?? 2.0, sweep: 0.15 });
  });
}
/** c) impacto (golpe que ativou a infusão). light = só a 1ª camada (golpe sem mana/recarga). */
export function infusionImpact(p, target, vis, light = false) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const list = light ? S.impact.slice(0, 1).map((L) => ({ ...L, n: Math.ceil(L.n * 0.4) })) : S.impact;
  for (const L of list) {
    const go = () => {
      const e = L.self ? p : target; if (!isValid(e)) return;
      const q = e.location; layer(c, "burst", v3(q.x, q.y + (L.self ? 1.0 : 1.05), q.z), L);
    };
    if (L.d) after(L.d, go); else go();
  }
  if (!light && S.drain) after(3, () => {   // Sangue: fio de vida do alvo até o jogador
    if (!isValid(p) || !isValid(target)) return;
    const a = target.location, b = p.location, dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, len = Math.hypot(dx, dy, dz) || 1;
    layer(c, "burst", v3(a.x, a.y + 1.1, a.z), { ...S.drain, rad: 0.2, rj: 0.8, spd: len / (S.drain.life * 3.1), elo: -20, ehi: 20, ey: 0.3, kx: (dx / len) * 2.2, ky: (dy / len) * 2.2, kz: (dz / len) * 2.2, drag: 0 });
  });
}
/** Ao infundir: aura forte na lâmina por ~1 s + impacto do estilo na própria espada. */
export function infusionShowcase(p, vis) {
  const S = STYLES[vis]; if (!S) return;
  for (let i = 0; i < 10; i++) after(2 + i * 2, () => { if (isValid(p)) infusionIdle(p, vis, i); });
}
