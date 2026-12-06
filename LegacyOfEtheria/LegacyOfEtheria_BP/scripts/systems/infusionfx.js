// systems/infusionfx.js - IDENTIDADE VISUAL PRÓPRIA DE CADA INFUSÃO DE ESPADA (8.24: v2 estilo anime/HQ, texturas animadas de 64 px).
//   a) AURA NA LÂMINA (espada na mão; mão->ponta por systems/swordvfx.js bladeLine): a cada 2 ticks 1 chamada de CORPO (chamas/raios/cristais
//      animados envolvendo a lâmina inteira, até ~30 partículas) + 1 chamada alternada de NÚCLEO brilhante / FAÍSCAS-FUMAÇA;
//   b) RASTRO: meia-lua LARGA e cheia no plano do golpe do combo, com gradiente de cor e sobra que se dissipa (2 chamadas);
//   c) IMPACTO em camadas com forma própria (pilar de fogo negro, cúpula hexagonal, estrela de gelo, gêiser, espinhos de pedra, tornado,
//      nuvem tóxica, chuva de sangue, fenda que abre e fecha...) + onda de choque e resíduo DEITADOS no chão (inf_ring) - até 4 chamadas.
// Partículas: RP/particles/inf_blade|inf_arc|inf_burst|inf_ring (+ _glow aditivo), atlas RP/textures/particle/etheria_infusion.png (tools/infusion_fx.py).
// Cada chamada é UM spawnParticle (fxlib.emitMany: conta 1 no orçamento por tick) com variable.count partículas; contagem pelo nível de FX
// (alto 100% · médio 55% · baixo 25% e metade das chamadas da aura · desligado 0) e pelo teto de partículas VIVAS por jogador
// (particlewings.liveBudget, 1100/560/240, compartilhado com a aura da raça). Vida <= 1,5 s.
import { system } from "@minecraft/server";
import { ctx, emitMany, after, PAL } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { bladeLine, basis, comboOf } from "./swordvfx.js";
import { IT } from "../data/inftiles.gen.js";
import { isValid } from "../core/utils.js";

const DENS = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25 };
// valores padrão de TODAS as variáveis dos emissores inf_* (o MolangVariableMap do emitMany é reaproveitado: cada chamada reescreve tudo)
const DEF = {
  count: 1, life: 0.5, ta: 0, nva: 1, nfa: 1, tb: 0, nvb: 1, nfb: 1, fps: 0, mix: 0, r1: 1, g1: 1, b1: 1, r2: 1, g2: 1, b2: 1, r3: 1, g3: 1, b3: 1, grad: 0, cl: 0,
  a: 1, ab: 1, sza: 0.2, szb: 0.2, szj: 0.3, aspa: 1, aspb: 1, grow: 0, flk: 0, fin: 12, fo: 2, dma: 0, dmb: 0, wb: 0.3, spin: 0, rise: 0, gy: 0,
  bx: 0, by: 1, bz: 0, tlo: 0.1, thi: 1.15, rad: 0.1, swl: 0, swr: 0, vx: 0, vz: 0,                         // inf_blade
  fx: 0, fy: 0, fz: 1, sx: 1, sy: 0, sz: 0, a0: 80, a1: -80, r: 2, w: 0.6, sweep: 0.15, drift: 0,           // inf_arc
  spd: 0, rj: 0.4, elo: -60, ehi: 80, ey: 1, drag: 1, kx: 0, ky: 0, kz: 0, oy: 0, hgt: 0, naz: 0, nel: 0,   // inf_burst (+ inf_ring: rad, oy, spin)
};
const KEYS = Object.keys(DEF);
const colOf = (c) => (Array.isArray(c) ? c : PAL[c] ?? PAL.white);
/** textura: t(nome, cor, LARGURA aproximada em blocos, {v variantes, asp altura/largura, dm 0 em pé · 1 na direção do movimento · 2 girando, a}) */
const t = (tile, c, s, o = {}) => ({ tile, c, s: s * 0.5, v: o.v ?? 1, asp: o.asp ?? 1, dm: o.dm ?? 0, a: o.a ?? 1 });   // size do Bedrock = meia largura
const V = {};
/** Uma chamada (camada). kind: blade | arc | burst | ring. Devolve true se emitiu. */
function layer(c, kind, pos, L, extra) {
  if (c.k <= 0) return false;
  const want = Math.max(1, Math.round((L.n ?? 6) * (DENS[c.lv] ?? c.k))), life = (L.life ?? 0.5) + (kind === "arc" ? L.sweep ?? DEF.sweep : 0);
  const n = liveBudget(c, system.currentTick, want, life, 1); if (!n) return false;
  for (const k of KEYS) V[k] = DEF[k];
  for (const k in L) if (k in DEF) V[k] = L[k];
  if (extra) for (const k in extra) V[k] = extra[k];
  V.count = n; V.life = Math.min(1.5, V.life);
  const A = L.A, B = L.B ?? L.A, ca = colOf(A.c), cb = colOf(B.c), c3 = colOf(L.c3 ?? A.c), ta = IT[A.tile] ?? [0, 1], tb = IT[B.tile] ?? [0, 1];
  V.ta = ta[0]; V.nfa = ta[1]; V.nva = A.v; V.sza = A.s; V.aspa = A.asp; V.dma = A.dm; V.a = (L.a ?? 1) * A.a; V.r1 = ca[0]; V.g1 = ca[1]; V.b1 = ca[2];
  V.tb = tb[0]; V.nfb = tb[1]; V.nvb = B.v; V.szb = B.s; V.aspb = B.asp; V.dmb = B.dm; V.ab = (L.a ?? 1) * B.a; V.r2 = cb[0]; V.g2 = cb[1]; V.b2 = cb[2];
  V.r3 = c3[0]; V.g3 = c3[1]; V.b3 = c3[2];
  V.mix = L.B ? L.mix ?? 0.5 : 0;
  return emitMany(c, `etheria:inf_${kind}${L.g ? "_glow" : ""}`, pos, V);
}

// ------------------------------------------------------------------ paletas
const K = {
  white: [1, 1, 1], bsmoke: [0.09, 0.03, 0.14], purple: [0.55, 0.12, 0.95], lilac: [0.8, 0.5, 1], cyan: [0.35, 0.95, 1], cyanD: [0.15, 0.6, 0.95],
  ice: [0.7, 0.92, 1], frost: [0.9, 0.98, 1], mistI: [0.75, 0.9, 1], water: [0.25, 0.6, 1], foam: [0.82, 0.95, 1], deep: [0.1, 0.35, 0.85],
  rock: [0.62, 0.5, 0.38], dust: [0.7, 0.6, 0.45], moss: [0.55, 0.75, 0.35], wind: [0.75, 1, 0.9], windB: [0.55, 0.95, 0.8],
  gold: [1, 0.8, 0.3], holy: [1, 0.95, 0.7], violet: [0.6, 0.25, 1], vdark: [0.18, 0.05, 0.3], bolt: [0.7, 0.4, 1], boltW: [0.9, 0.8, 1],
  space: [0.25, 0.4, 1], spaceD: [0.08, 0.1, 0.4], star: [0.85, 0.9, 1], toxic: [0.45, 1, 0.25], toxicD: [0.25, 0.6, 0.12], blood: [0.8, 0.04, 0.1],
  bloodD: [0.35, 0.01, 0.05], fire: [1, 0.5, 0.1], fireY: [1, 0.85, 0.35], ember: [1, 0.3, 0.04], smoke: [0.2, 0.18, 0.18], mana: [0.35, 0.65, 1],
};

// ------------------------------------------------------------------ fábricas de camadas comuns
/** aura: corpo (cada beat), núcleo brilhante e faíscas/fumaça (alternados) */
const aura = (body, core, extra) => [body, core, extra];
const coreGlow = (col, o = {}) => ({ g: 1, n: 8, life: 0.3, A: t("slash", col, 0.34, { asp: 3, dm: 1, a: 0.9 }), B: t("glow", col, 0.4, { a: 0.7 }), mix: 0.45, rad: 0.03, tlo: 0.15, thi: 1.05, ...o });
/** rastro: meia-lua larga (corpo + brilho) */
const trail2 = (body, glow) => [{ n: 48, life: 0.5, w: 0.8, sweep: 0.15, drift: 0.6, grad: 1, ...body }, { g: 1, n: 28, life: 0.38, w: 0.55, sweep: 0.15, grad: 1, a: 0.65, ...glow }];
const shock = (col, s = 3.2, o = {}) => ({ k: "ring", g: 1, n: 1, life: 0.45, A: t("shock", col, s), szj: 0, grow: 0.35, fin: 30, fo: 1, oy: 0.08, ...o });
const mark = (tile, col, s = 2.4, o = {}) => ({ k: "ring", n: 1, life: 1.4, A: t(tile, col, s, { a: 0.85 }), szj: 0.1, fin: 20, fo: 3, oy: 0.04, ...o });
const flash = (col, s = 2.2, o = {}) => ({ g: 1, n: 1, life: 0.32, A: t("flash", col, s), szj: 0, fin: 40, fo: 1, ...o });

// ------------------------------------------------------------------ estilos
// idle = [corpo, núcleo, extra] · trail = camadas do arco · impact = camadas no alvo.
// Camada: { k (blade|burst|ring; padrão burst), n, life, A, B, mix, c3 (cor do gradiente), g (aditivo), d (atraso em ticks), self (no jogador),
//           y (altura acima dos pés), axis ([x,y,z] eixo de uma camada "blade" no impacto, ex.: tornado) ... variáveis do emissor }
export const STYLES = {
  // CHAMA NEGRA: labaredas negras altas com borda roxa lambendo a lâmina, brasas violeta subindo, fumaça escura; PILAR de fogo negro no alvo
  black_flame: {
    idle: aura({ n: 26, life: 0.6, A: t("bflame", K.white, 0.42, { asp: 1.7 }), B: t("smoke", K.bsmoke, 0.5), mix: 0.22, fps: 14, rise: 1.1, rad: 0.1, swr: 0.12, grow: 0.15, wb: 0.5 },
      coreGlow(K.purple), { g: 1, n: 14, life: 0.8, A: t("ember", K.lilac, 0.07, { asp: 2.2 }), B: t("bember", K.white, 0.1), mix: 0.4, rise: 1.6, rad: 0.18, swr: 0.3, wb: 0.8 }),
    trail: trail2({ A: t("bflame", K.white, 0.75, { asp: 1.5 }), B: t("smoke", K.bsmoke, 0.9), mix: 0.3, fps: 14, rise: 1.4, grow: 0.3 },
      { A: t("slash", K.purple, 0.75, { asp: 2.4, dm: 1 }), B: t("ember", K.lilac, 0.1, { asp: 2.4, dm: 1 }), mix: 0.45, c3: K.white, drift: 1.6, gy: -1.5 }),
    impact: [{ n: 40, life: 1.1, y: 0, A: t("bflame", K.white, 1.0, { asp: 1.7 }), B: t("smoke", K.bsmoke, 1.3), mix: 0.3, fps: 12, rad: 0.45, rj: 0.8, spd: 0.4, elo: -5, ehi: 5, ey: 0, hgt: 2.6, rise: 1.4, grow: 0.25 },
      { g: 1, n: 30, life: 0.9, A: t("bember", K.white, 0.16), B: t("ember", K.lilac, 0.12, { asp: 2.5, dm: 1 }), mix: 0.6, spd: 5, elo: 20, ehi: 88, gy: 4 },
      shock(K.purple, 3.6), mark("scorch", K.white, 2.6)],
  },
  // BARREIRA: hexágonos girando em volta da lâmina; ao acertar, CÚPULA hexagonal (~2,8 blocos) montada por partículas em grade + bolha + selo no chão
  barrier: {
    idle: aura({ g: 1, n: 22, life: 0.6, A: t("hexpulse", K.cyan, 0.2, { a: 0.95 }), B: t("star4", K.white, 0.12), mix: 0.2, fps: 12, rad: 0.2, swl: 260, rise: 0.12, flk: 5 },
      coreGlow(K.cyanD), { g: 1, n: 10, life: 0.5, A: t("hex_cell", K.cyan, 0.14), rad: 0.35, swl: -200, swr: 0.2, flk: 9 }),
    trail: trail2({ g: 1, A: t("hexpulse", K.cyan, 0.42, { a: 0.85 }), B: t("star4", K.white, 0.2), mix: 0.15, fps: 12, flk: 6, drift: 0.3 },
      { A: t("slash", K.cyanD, 0.7, { asp: 2.4, dm: 1 }), c3: K.white }),
    impact: [{ self: 1, y: 0, g: 1, n: 64, life: 1.0, A: t("hexpulse", K.cyan, 0.62, { a: 0.9 }), fps: 14, rad: 1.35, rj: 0, spd: 0.25, drag: 1, naz: 11, nel: 5, elo: 0, ehi: 80, ey: 1.3, flk: 6, szj: 0.05, fin: 18 },
      { self: 1, y: 0.95, g: 1, n: 1, life: 0.8, A: t("hex_shield", K.cyanD, 3.1, { a: 0.7 }), rad: 0, spd: 0, szj: 0, flk: 8, grow: 0.08, fin: 25 },
      { self: 1, k: "ring", g: 1, n: 1, life: 1.2, A: t("hexring", K.cyan, 3.0), szj: 0, spin: 60, fin: 20, fo: 3, oy: 0.06 },
      { g: 1, n: 18, life: 0.45, A: t("hex_cell", K.cyan, 0.35), B: t("star4", K.white, 0.3), mix: 0.4, spd: 5, gy: 4 }],
  },
  // GEADA: cristais na lâmina, flocos e névoa; ESTRELA de gelo no alvo + marca de geada
  frost: {
    idle: aura({ n: 24, life: 0.65, A: t("ice_a", K.ice, 0.2, { v: 2, asp: 1.4, dm: 2 }), B: t("mist", K.mistI, 0.5, { a: 0.5 }), mix: 0.3, rad: 0.12, gy: 0.5, spin: 80, grow: 0.2 },
      coreGlow(K.ice), { g: 1, n: 12, life: 0.7, A: t("flake", K.frost, 0.14, { dm: 2 }), B: t("twinkle", K.white, 0.12), mix: 0.4, rad: 0.25, gy: 0.4, spin: 120 }),
    trail: trail2({ A: t("ice_a", K.ice, 0.4, { v: 2, asp: 1.6, dm: 1 }), B: t("mist", K.mistI, 0.9, { a: 0.55 }), mix: 0.45, gy: 2, grow: 0.3 },
      { A: t("slash", K.ice, 0.7, { asp: 2.4, dm: 1 }), B: t("flake", K.white, 0.18, { dm: 2 }), mix: 0.3, c3: K.white, spin: 200 }),
    impact: [{ g: 1, n: 2, life: 0.7, A: t("frost", K.ice, 2.4), szj: 0.1, fin: 30, fo: 1 },
      { n: 30, life: 0.9, A: t("ice_a", K.ice, 0.6, { v: 2, asp: 2.4, dm: 1 }), B: t("flake", K.frost, 0.3, { dm: 2 }), mix: 0.25, spd: 3.5, drag: 1, elo: -15, ehi: 60, ey: 0.8, spin: 90 },
      { n: 14, life: 1.3, y: 0.3, A: t("mist", K.mistI, 1.3, { a: 0.55 }), spd: 1.8, elo: -5, ehi: 10, ey: 0.3, grow: 0.8 }, mark("frostm", K.ice, 2.8)],
  },
  // ÁGUA: gotas em espiral pela lâmina; GÊISER no alvo com coroa d'água e poça
  tide: {
    idle: aura({ n: 24, life: 0.65, A: t("drop", K.water, 0.13, { asp: 1.3, dm: 1 }), B: t("bubble", K.foam, 0.13), mix: 0.3, rad: 0.17, swl: 480, gy: 0.3, rise: 0.2 },
      coreGlow(K.water), { n: 10, life: 0.6, A: t("crest", K.foam, 0.28, { dm: 2 }), rad: 0.2, swl: 400, spin: 400 }),
    trail: trail2({ A: t("crest", K.foam, 0.8, { dm: 1 }), B: t("drop", K.water, 0.2, { asp: 1.4, dm: 1 }), mix: 0.5, gy: 6, drift: 1.2 },
      { A: t("slash", K.water, 0.75, { asp: 2.4, dm: 1 }), c3: K.foam }),
    impact: [{ n: 44, life: 1.2, y: 0.1, A: t("drop", K.water, 0.26, { asp: 1.5, dm: 1 }), B: t("bubble", K.foam, 0.24), mix: 0.25, rad: 0.25, spd: 7.5, drag: 0, elo: 74, ehi: 89, gy: 11, rj: 0.6 },
      { n: 4, life: 0.6, y: 0.4, A: t("splash", K.foam, 1.6), rad: 0.3, spd: 0.3, elo: -5, ehi: 5, ey: 0 }, shock(K.water, 3.4), mark("pool", K.deep, 2.4, { a: 0.6 })],
  },
  // TERRA: lascas girando e poeira; ESPINHOS de pedra brotando do chão em volta do alvo + rachaduras
  stone: {
    idle: aura({ n: 20, life: 0.7, A: t("rock_a", K.rock, 0.15, { v: 2, dm: 2 }), B: t("dustp", K.dust, 0.3, { a: 0.7 }), mix: 0.4, rad: 0.2, swl: 140, spin: 220, gy: 0.4 },
      coreGlow(K.fireY, { a: 0.6 }), { n: 10, life: 0.6, A: t("dust", K.dust, 0.35, { a: 0.8 }), gy: 1.2, rad: 0.08 }),
    trail: trail2({ A: t("rock_a", K.rock, 0.32, { v: 2, dm: 2 }), B: t("dust", K.dust, 0.9, { a: 0.8 }), mix: 0.55, gy: 8, drift: 1, spin: 400 },
      { A: t("slash", K.fireY, 0.6, { asp: 2.4, dm: 1, a: 0.7 }), c3: K.rock }),
    impact: [{ n: 16, life: 1.3, y: -0.2, A: t("spike", K.rock, 0.7, { asp: 2.4, dm: 1 }), rad: 1.2, rj: 0.55, spd: 0.7, drag: 1, elo: 55, ehi: 80, fin: 25, fo: 4 },
      { n: 22, life: 0.9, y: 0.6, A: t("rock_a", K.rock, 0.34, { v: 2, dm: 2 }), B: t("rock_b", K.moss, 0.24, { dm: 2 }), mix: 0.3, spd: 6, elo: 40, ehi: 85, gy: 16, drag: 0.3, spin: 500 },
      { n: 12, life: 1.1, y: 0.2, A: t("dust", K.dust, 1.4, { a: 0.85 }), rad: 0.5, spd: 2, elo: -5, ehi: 8, ey: 0.15 }, mark("crack", K.white, 3.0)],
  },
  // VENTO: espirais e folhas girando em volta da lâmina; TORNADO no alvo
  wind: {
    idle: aura({ n: 22, life: 0.55, A: t("swirl", K.wind, 0.3, { a: 0.8 }), B: t("leaf", K.windB, 0.12, { dm: 2 }), mix: 0.3, fps: 16, rad: 0.22, swl: 700, swr: 0.2, spin: 500, rise: 0.2 },
      coreGlow(K.wind, { a: 0.7 }), { g: 1, n: 10, life: 0.4, A: t("wstreak", K.wind, 0.4, { asp: 1.6, dm: 1, a: 0.7 }), rad: 0.25, swl: 600 }),
    trail: trail2({ A: t("wstreak", K.wind, 0.9, { asp: 1.6, dm: 1, a: 0.85 }), B: t("leaf", K.windB, 0.18, { dm: 2 }), mix: 0.25, drift: 2.4, spin: 600 },
      { A: t("slash", K.wind, 0.7, { asp: 2.4, dm: 1, a: 0.8 }), B: t("swirl", K.white, 0.5), mix: 0.2, fps: 16, c3: K.white, drift: 1 }),
    impact: [{ k: "blade", y: 0, axis: [0, 2.8, 0], n: 40, life: 0.9, A: t("swirl", K.wind, 0.8, { a: 0.75 }), B: t("wstreak", K.white, 0.7, { asp: 1.6, dm: 2, a: 0.7 }), mix: 0.4, fps: 16, tlo: 0, thi: 1, rad: 0.45, swr: 0.6, swl: 900, spin: 700, rise: 0.4 },
      { n: 16, life: 0.9, A: t("leaf", K.windB, 0.22, { dm: 2 }), spd: 4, elo: 10, ehi: 70, spin: 720, rise: 1 }, flash(K.wind, 1.8), shock(K.wind, 3.6)],
  },
  // LUZ SAGRADA: raios dourados subindo da lâmina e penas de luz; RAIOS de luz em coroa no alvo + selo dourado
  holy: {
    idle: aura({ g: 1, n: 20, life: 0.7, A: t("ray", K.gold, 0.12, { asp: 4 }), B: t("star4", K.white, 0.14), mix: 0.45, fps: 12, rad: 0.12, rise: 0.6 },
      coreGlow(K.gold), { n: 8, life: 1.0, A: t("feather", K.holy, 0.18, { dm: 2 }), rad: 0.3, gy: 0.35, rise: 0.2, spin: 60 }),
    trail: trail2({ g: 1, A: t("slash", K.gold, 0.8, { asp: 2.3, dm: 1 }), B: t("star4", K.white, 0.3), mix: 0.3, c3: K.white },
      { g: 0, A: t("feather", K.holy, 0.26, { dm: 2 }), n: 18, life: 1.0, gy: 0.8, spin: 90, drift: 0.4 }),
    impact: [{ g: 1, n: 10, life: 0.8, y: 0, A: t("ray", K.gold, 0.6, { asp: 6 }), fps: 14, rad: 1.2, rj: 0.3, spd: 0, elo: 0, ehi: 0, ey: 0, oy: 1.6, fin: 20 },
      flash(K.holy, 2.6), { n: 18, life: 1.3, A: t("feather", K.holy, 0.34, { dm: 2 }), B: t("star4", K.gold, 0.25), mix: 0.35, spd: 2.6, elo: 10, ehi: 80, gy: 1.2, spin: 120 },
      { k: "ring", g: 1, n: 1, life: 1.3, A: t("rune", K.gold, 3.0), szj: 0, spin: 50, fin: 15, fo: 3, oy: 0.06 }],
  },
  // ABISMO: fragmentos violeta e névoa escura orbitando; IMPLOSÃO de fragmentos e esfera escura
  abyss: {
    idle: aura({ n: 22, life: 0.6, A: t("vshard_a", K.white, 0.18, { v: 2, dm: 2 }), B: t("vwisp", K.white, 0.4, { dm: 2, a: 0.8 }), mix: 0.35, rad: 0.22, swl: 260, spin: 320 },
      coreGlow(K.violet), { n: 10, life: 0.7, A: t("smoke", K.bsmoke, 0.45), rad: 0.12, rise: 0.4 }),
    trail: trail2({ A: t("vshard_a", K.white, 0.42, { v: 2, asp: 1.3, dm: 1 }), B: t("vwisp", K.white, 0.8, { dm: 2 }), mix: 0.4, spin: 300, drift: 1 },
      { A: t("slash", K.violet, 0.7, { asp: 2.4, dm: 1 }), c3: K.vdark }),
    impact: [{ n: 34, life: 0.7, A: t("vshard_a", K.white, 0.5, { v: 2, asp: 1.4, dm: 1 }), rad: 2.4, spd: -3.2, rj: 0.3, drag: 0, elo: -30, ehi: 70 },
      { n: 12, life: 0.9, A: t("smoke", K.bsmoke, 1.2), B: t("vwisp", K.white, 1.0, { dm: 2 }), mix: 0.4, rad: 0.3, spd: 0.6, spin: 300 },
      flash(K.violet, 2.4, { d: 6 }), shock(K.violet, 3.4, { d: 6 })],
  },
  // RAIO NEGRO: arcos ramificados correndo pela lâmina; RAIOS caindo no alvo + estalos radiais
  black_bolt: {
    idle: aura({ n: 18, life: 0.3, A: t("bolt", K.white, 0.3, { asp: 2.6, dm: 1 }), B: t("bolt", K.white, 0.22, { asp: 1.8, dm: 2 }), mix: 0.35, fps: 24, rad: 0.08, spin: 900, fin: 50 },
      coreGlow(K.bolt), { g: 1, n: 14, life: 0.3, A: t("boltw", K.boltW, 0.22, { asp: 1.8, dm: 2 }), B: t("spark", K.white, 0.06, { asp: 5, dm: 2 }), mix: 0.5, fps: 24, rad: 0.2, spin: 900, flk: 18 }),
    trail: trail2({ A: t("bolt", K.white, 0.7, { asp: 2, dm: 1 }), fps: 24, w: 0.6, flk: 14, fin: 40 },
      { A: t("slash", K.bolt, 0.75, { asp: 2.4, dm: 1 }), B: t("spark", K.boltW, 0.08, { asp: 5, dm: 2 }), mix: 0.4, c3: K.white, drift: 2 }),
    impact: [{ n: 10, life: 0.45, y: 0, A: t("bolt", K.white, 1.0, { asp: 3.4 }), fps: 20, rad: 0.7, rj: 0.9, spd: 0, elo: 0, ehi: 0, ey: 0, oy: 1.7, fin: 50, flk: 16 },
      { g: 1, n: 26, life: 0.4, A: t("boltw", K.boltW, 0.7, { asp: 1.8, dm: 1 }), B: t("spark", K.white, 0.1, { asp: 5, dm: 1 }), mix: 0.5, fps: 24, spd: 5, elo: -20, ehi: 80, gy: 4 },
      flash(K.bolt, 2.6), shock(K.violet, 3.6)],
  },
  // ESPACIAL: fendas azul-escuras e estrelas na lâmina; FENDA que abre e fecha no alvo + redemoinho
  space: {
    idle: aura({ n: 16, life: 0.7, A: t("rift", K.white, 0.22, { asp: 2.4, dm: 1 }), B: t("twinkle", K.star, 0.16), mix: 0.5, rad: 0.15, flk: 6 },
      coreGlow(K.space), { g: 1, n: 12, life: 0.6, A: t("twinkle", K.star, 0.18), B: t("glow", K.space, 0.3), mix: 0.3, rad: 0.3, swl: 200, flk: 10 }),
    trail: trail2({ A: t("rift", K.white, 0.5, { asp: 3, dm: 1 }), B: t("twinkle", K.star, 0.22), mix: 0.4, w: 0.45, drift: 0.2 },
      { A: t("slash", K.space, 0.75, { asp: 2.4, dm: 1 }), c3: K.spaceD }),
    impact: [{ n: 2, life: 1.1, A: t("rift", K.white, 1.3, { asp: 2.8, dm: 2 }), rad: 0.05, spd: 0, szj: 0.1, fin: 30, fo: 1, spin: 10 },
      { g: 1, n: 26, life: 0.8, A: t("portal", K.space, 0.6), B: t("twinkle", K.star, 0.24), mix: 0.6, fps: 14, rad: 2.2, spd: -2.6, rj: 0.2, drag: 0 },
      { k: "ring", g: 1, n: 1, life: 1.1, A: t("portal", K.space, 3.0), fps: 10, szj: 0, spin: -120, fin: 15, fo: 3, oy: 0.06 }, flash(K.space, 2.2, { d: 14 })],
  },
  // VENENO: bolhas verdes borbulhando na lâmina, gotas; NUVEM tóxica no alvo + poça verde
  venom: {
    idle: aura({ n: 22, life: 0.7, A: t("pbubble", K.toxic, 0.12), B: t("poison", K.toxicD, 0.3, { a: 0.8 }), mix: 0.35, rad: 0.1, rise: 0.4 },
      coreGlow(K.toxic, { a: 0.7 }), { n: 8, life: 0.6, A: t("pdrip", K.toxic, 0.12, { asp: 1.4, dm: 1 }), tlo: 0.2, rad: 0.05, gy: 5 }),
    trail: trail2({ A: t("poison", K.toxicD, 0.9, { a: 0.8 }), B: t("pdrip", K.toxic, 0.18, { asp: 1.4, dm: 1 }), mix: 0.4, gy: 3, drift: 0.5, grow: 0.4 },
      { A: t("slash", K.toxic, 0.65, { asp: 2.4, dm: 1, a: 0.85 }), c3: K.toxicD }),
    impact: [{ n: 26, life: 1.4, y: 0.6, A: t("poison", K.toxicD, 1.3, { a: 0.85 }), rad: 0.4, spd: 1.8, elo: -10, ehi: 45, ey: 0.5, grow: 0.7 },
      { g: 1, n: 22, life: 1.0, A: t("pbubble", K.toxic, 0.24), B: t("pdrip", K.toxic, 0.18, { asp: 1.4, dm: 1 }), mix: 0.3, rad: 0.7, spd: 1, elo: 40, ehi: 90, rise: 1 },
      mark("pool", K.toxicD, 2.6, { a: 0.7 })],
  },
  // SANGUE: gotas escorrendo da lâmina e névoa vermelha; CHUVA de sangue sobre o alvo, respingos, poça e fio de vida até o jogador
  blood: {
    idle: aura({ n: 18, life: 0.7, A: t("bdrop", K.white, 0.14, { asp: 1.4, dm: 1 }), B: t("smoke", K.bloodD, 0.4, { a: 0.7 }), mix: 0.4, tlo: 0.15, rad: 0.08, gy: 4 },
      coreGlow(K.blood, { a: 0.7 }), { n: 8, life: 0.7, A: t("smoke", K.blood, 0.3, { a: 0.5 }), rad: 0.1, rise: 0.2, grow: 0.5 }),
    trail: trail2({ A: t("slash", K.blood, 0.85, { asp: 2.3, dm: 1 }), B: t("bdrop", K.white, 0.22, { asp: 1.4, dm: 1 }), mix: 0.35, c3: K.bloodD, gy: 6 },
      { g: 0, A: t("smoke", K.bloodD, 0.9, { a: 0.6 }), n: 14, grow: 0.5 }),
    impact: [{ n: 44, life: 0.9, y: 0, A: t("bdrop", K.white, 0.24, { asp: 1.6, dm: 1 }), rad: 1.3, rj: 1, spd: 0, oy: 3.0, hgt: 0.8, gy: 10 },
      { n: 4, life: 0.6, A: t("bsplash", K.white, 1.4), rad: 0.3, spd: 0.6 }, mark("pool", K.bloodD, 2.6, { a: 0.85, d: 8 }), flash(K.blood, 1.6)],
    drain: { n: 24, life: 0.55, A: t("bdrop", K.white, 0.18, { asp: 1.5, dm: 1 }), B: t("glow", K.blood, 0.3), mix: 0.35 },
  },
  // FOGO INFERNAL (Chama Infernal): labaredas laranja, brasas e fumaça; PILAR de fogo + labareda
  hellfire: {
    idle: aura({ n: 24, life: 0.55, A: t("fire", K.fire, 0.38, { asp: 1.6 }), B: t("smoke", K.smoke, 0.45, { a: 0.7 }), mix: 0.2, fps: 14, c3: K.ember, cl: 1, rise: 1.1, rad: 0.1, grow: 0.15, wb: 0.4 },
      coreGlow(K.fireY), { g: 1, n: 14, life: 0.8, A: t("ember", K.fireY, 0.07, { asp: 2.2 }), rise: 1.6, rad: 0.18, swr: 0.3, wb: 0.8 }),
    trail: trail2({ g: 1, A: t("fire", K.fireY, 0.7, { asp: 1.5 }), B: t("smoke", K.smoke, 0.8, { a: 0.6 }), mix: 0.15, fps: 14, c3: K.ember, rise: 1.4, grow: 0.3 },
      { A: t("slash", K.fire, 0.75, { asp: 2.4, dm: 1 }), B: t("ember", K.fireY, 0.1, { asp: 2.4, dm: 1 }), mix: 0.45, c3: K.fireY, drift: 1.6 }),
    impact: [{ g: 1, n: 38, life: 1.0, y: 0, A: t("fire", K.fireY, 0.9, { asp: 1.7 }), fps: 12, c3: K.ember, cl: 1, rad: 0.45, rj: 0.8, spd: 0.4, elo: -5, ehi: 5, ey: 0, hgt: 2.4, rise: 1.4 },
      { n: 22, life: 1.0, A: t("smoke", K.smoke, 1.2, { a: 0.8 }), B: t("ember", K.fireY, 0.12, { asp: 2.4, dm: 1 }), mix: 0.5, spd: 4, elo: 20, ehi: 88, gy: 2, rise: 1 },
      flash(K.fireY, 2.6), mark("scorch", [1, 0.6, 0.4], 2.4)],
  },
  // ONDA AZUL (Rimuru): orbes de mana e cristas; ONDAS duplas no chão + coroa de cristas
  blue_wave: {
    idle: aura({ g: 1, n: 22, life: 0.6, A: t("orb", K.mana, 0.14), B: t("crest", K.foam, 0.24, { dm: 1 }), mix: 0.35, rad: 0.18, swl: 340, rise: 0.25 },
      coreGlow(K.mana), { n: 8, life: 0.6, A: t("bubble", K.foam, 0.14), rad: 0.25, rise: 0.5 }),
    trail: trail2({ g: 1, A: t("slash", K.mana, 0.85, { asp: 2.3, dm: 1 }), B: t("orb", K.foam, 0.24), mix: 0.3, c3: K.white },
      { g: 0, A: t("crest", K.foam, 0.8, { dm: 1 }), n: 20, drift: 2 }),
    impact: [{ n: 24, life: 0.7, y: 0.4, A: t("crest", K.foam, 1.0, { dm: 1 }), rad: 0.4, spd: 5, elo: -3, ehi: 3, ey: 0.2 },
      shock(K.mana, 4.2), shock(K.foam, 3.4, { d: 4 }), { g: 1, n: 16, life: 0.6, A: t("orb", K.mana, 0.32), B: t("flash", K.white, 1.6), mix: 0.08, spd: 3.5, elo: -10, ehi: 70 }],
  },
};
// Fúria do Dragão da Tempestade: raio negro maior, mais denso, com segunda descarga
STYLES.storm_dragon = {
  idle: STYLES.black_bolt.idle.map((L) => ({ ...L, n: Math.min(30, Math.round(L.n * 1.4)), rad: L.rad * 1.4 })),
  trail: STYLES.black_bolt.trail.map((L) => ({ ...L, n: Math.min(64, Math.round(L.n * 1.3)), w: L.w * 1.3 })),
  impact: [...STYLES.black_bolt.impact.map((L) => ({ ...L, n: Math.min(48, Math.round(L.n * 1.4)) })), { d: 6, n: 8, life: 0.4, y: 0, A: t("bolt", K.white, 1.3, { asp: 3.6 }), fps: 20, rad: 1.2, rj: 0.9, spd: 0, elo: 0, ehi: 0, ey: 0, oy: 2, fin: 50, flk: 16 }],
};

// ------------------------------------------------------------------ camadas
const v3 = (x, y, z) => ({ x, y, z });
/** a) aura na lâmina: chamada a cada 2 ticks (weaponfx.imbueHeld): corpo sempre + núcleo/extra alternados (FX baixo: só o corpo, beat sim beat não). */
export function infusionIdle(p, vis, beat) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const { hand, tip } = bladeLine(p), b = { bx: tip.x - hand.x, by: tip.y - hand.y, bz: tip.z - hand.z };
  if (c.lv === "low") { if (beat % 2 === 0) layer(c, "blade", hand, S.idle[0], b); return; }
  layer(c, "blade", hand, S.idle[0], b);
  const L = S.idle[1 + (beat % 2)]; if (L) layer(c, "blade", hand, L, b);
}
// planos do golpe (iguais aos de swordvfx.slashMove): roll (graus) e ângulos inicial/final
const MOVES = { 1: { roll: 12, a0: 88, a1: -88 }, 2: { roll: 140, a0: 85, a1: -85 }, 3: { roll: 12, a0: 16, a1: -16, r: 2.6 }, 4: { roll: 90, a0: 110, a1: -60, r: 2.4 } };
/** b) rastro do golpe (todo golpe com espada infundida). */
export function infusionTrail(p, vis) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const M = MOVES[comboOf(p)] ?? MOVES[1], B = basis(p.getViewDirection()), D = Math.PI / 180;
  const Sv = v3(B.R.x * Math.cos(M.roll * D), Math.sin(M.roll * D), B.R.z * Math.cos(M.roll * D));
  after(2, () => {
    if (!isValid(p)) return;
    const C = v3(p.location.x + B.F.x * 0.15, p.location.y + 1.2, p.location.z + B.F.z * 0.15);
    for (const L of S.trail) layer(c, "arc", C, L, { fx: B.F.x, fy: 0, fz: B.F.z, sx: Sv.x, sy: Sv.y, sz: Sv.z, a0: M.a0, a1: M.a1, r: M.r ?? 2.0 });
  });
}
/** c) impacto (golpe que ativou a infusão). light = versão curta (golpe sem mana/recarga, alvos do raio em cadeia). */
export function infusionImpact(p, target, vis, light = false) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const list = light ? S.impact.filter((L) => !L.self && L.k !== "ring").slice(0, 1).map((L) => ({ ...L, n: Math.ceil(L.n * 0.4), d: 0 })) : S.impact;
  for (const L of list) {
    const go = () => {
      const e = L.self ? p : target; if (!isValid(e)) return;
      const q = e.location, kind = L.k ?? "burst";
      if (kind === "ring") layer(c, "ring", v3(q.x, q.y, q.z), L);
      else if (kind === "blade") layer(c, "blade", v3(q.x, q.y + (L.y ?? 0), q.z), L, { bx: L.axis[0], by: L.axis[1], bz: L.axis[2] });
      else layer(c, "burst", v3(q.x, q.y + (L.y ?? 1.0), q.z), L);
    };
    if (L.d) after(L.d, go); else go();
  }
  if (!light && S.drain) after(3, () => {   // Sangue: fio de vida do alvo até o jogador
    if (!isValid(p) || !isValid(target)) return;
    const a = target.location, b = p.location, dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, len = Math.hypot(dx, dy, dz) || 1;
    layer(c, "burst", v3(a.x, a.y + 1.1, a.z), { ...S.drain, rad: 0.2, rj: 0.8, spd: len / (S.drain.life * 3.1), elo: -20, ehi: 20, ey: 0.3, kx: (dx / len) * 2.2, ky: (dy / len) * 2.2, kz: (dz / len) * 2.2, drag: 0 });
  });
}
/** Ao infundir: ~1 s de aura na lâmina. */
export function infusionShowcase(p, vis) {
  if (!STYLES[vis]) return;
  for (let i = 0; i < 10; i++) after(2 + i * 2, () => { if (isValid(p)) infusionIdle(p, vis, i); });
}
