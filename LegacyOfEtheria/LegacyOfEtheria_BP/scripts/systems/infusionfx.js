// systems/infusionfx.js - IDENTIDADE VISUAL PRÓPRIA DE CADA INFUSÃO DE ESPADA (8.24: v2 estilo anime/HQ, texturas animadas de 64 px).
//   a) AURA NA LÂMINA (espada na mão; mão->ponta por systems/swordvfx.js bladeLine): a cada 2 ticks 1 chamada de CORPO (chamas/raios/cristais
//      animados envolvendo a lâmina inteira, até ~30 partículas) + 1 chamada alternada de NÚCLEO brilhante / FAÍSCAS-FUMAÇA;
//   b) RASTRO: meia-lua LARGA e cheia no plano do golpe do combo, com gradiente de cor e sobra que se dissipa (2 chamadas);
//   c) IMPACTO em camadas com forma própria (pilar de fogo negro, cúpula hexagonal, estrela de gelo, gêiser, espinhos de pedra, tornado,
//      nuvem tóxica, chuva de sangue, fenda que abre e fecha...) + onda de choque e resíduo DEITADOS no chão (inf_ring) - até 4 chamadas.
// Partículas: RP/particles/inf_blade|inf_arc|inf_burst|inf_ring (+ _glow aditivo), atlas RP/textures/particle/etheria_infusion.png (tools/infusion_fx.py).
// v3 (espetáculo): d) RISCOS de luz que continuam correndo pelo arco do corte (inf_arc tsw + alongamento por velocidade v.str);
//   e) ANÉIS de energia em volta da lâmina nos golpes ativados (3 voltas perpendiculares à lâmina, 1 chamada); f) impacto com anel de luz
//   que se abre (nova) + faíscas esticadas; g) GOLPE FINAL a cada 5 golpes infundidos (systems/infusion.js) com explosão própria por elemento.
// Cada chamada é UM spawnParticle (systems/bladefx.js layer -> fxlib.emitMany) com variable.count partículas; densidade pelo nível de FX
// (alto 100% · médio 55% · baixo 25%), teto de VIVAS das espadas (450/250/115) e o compartilhado com a aura da raça (particlewings.liveBudget).
// Orçamento: aura <= 1 chamada a cada 2 ticks; golpe <= 6 chamadas no mesmo tick (camadas escalonadas por atraso d); vida <= 1,5 s.
import { system } from "@minecraft/server";
import { ctx, after } from "./fxlib.js";
import { layer, v3, slashPlane, bladeRings } from "./bladefx.js";
/** textura: t(nome, cor, LARGURA aproximada em blocos, {v variantes, asp altura/largura, dm 0 em pé · 1 na direção do movimento · 2 girando, a})
 *  (cópia local de bladefx.t: usada no carregamento do módulo, antes do ciclo de imports bladefx->particlewings terminar) */
const t = (tile, c, s, o = {}) => ({ tile, c, s: s * 0.5, v: o.v ?? 1, asp: o.asp ?? 1, dm: o.dm ?? 0, a: o.a ?? 1 });
import { bladeLine, basis, comboOf } from "./swordvfx.js";
import { isValid } from "../core/utils.js";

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

// ------------------------------------------------------------------ v3: cor dos riscos/anéis e GOLPE FINAL de cada estilo
// HUE: [cor principal, cor de destaque, textura das faíscas]
const HUE = {
  black_flame: [K.purple, K.lilac, "bember"], barrier: [K.cyan, K.white, "hex_cell"], frost: [K.ice, K.white, "flake"], tide: [K.water, K.foam, "drop"],
  stone: [K.fireY, K.dust, "chip"], wind: [K.wind, K.white, "leaf"], holy: [K.gold, K.white, "star4"], abyss: [K.violet, K.lilac, "vshard_a"],
  black_bolt: [K.bolt, K.boltW, "glint"], storm_dragon: [K.bolt, K.boltW, "glint"], space: [K.space, K.star, "twinkle"], venom: [K.toxic, K.toxicD, "pbubble"],
  blood: [K.blood, [1, 0.5, 0.5], "bdrop"], hellfire: [K.fire, K.fireY, "ember"], blue_wave: [K.mana, K.foam, "orb_g"],
};
const nova = (col, s, o = {}) => ({ g: 1, n: 1, life: 0.42, A: t("nova", col, s), rad: 0, spd: 0, szj: 0, fin: 40, fo: 1, y: 1.0, ...o });
const streaks = (H, o = {}) => ({ g: 1, n: 26, life: 0.42, A: t("streak", H[0], 0.07, { asp: 5, dm: 1 }), B: t("streak", K.white, 0.05, { asp: 5, dm: 1 }), mix: 0.35, spd: 10, drag: 1.7, str: 0.09, rj: 0.5, elo: -20, ehi: 75, gy: 4, ...o });
const halo = (col, r, o = {}) => ({ k: "halo", g: 1, n: 40, life: 0.8, A: t("slash", col, 0.35, { asp: 2.6, dm: 1 }), B: t("glint", K.white, 0.18), mix: 0.15, r, w: 0.1, sweep: 0.08, drift: 1.2, tsw: 160, ...o });
const bolts = (d, o = {}) => ({ d, n: 5, life: 0.4, y: 0, A: t("bolt", K.white, 1.3, { asp: 3.6 }), fps: 20, rad: 1.9, rj: 1, spd: 0, elo: 0, ehi: 0, ey: 0, oy: 2.3, fin: 50, flk: 16, ...o });
/** Camadas do golpe final (no alvo; self = no jogador). Mesmo formato do impacto; k: burst | ring | blade (eixo axis) | halo (anel horizontal que sobe). */
const FIN = {
  black_flame: [   // PILAR de fogo negro + ANEL de chamas negras que se abre no chão
    { k: "blade", y: 0, axis: [0, 5.2, 0], n: 60, life: 1.25, A: t("bflame", K.white, 1.3, { asp: 1.8 }), B: t("smoke", K.bsmoke, 1.5), mix: 0.28, fps: 14, tlo: 0, thi: 1, rad: 0.75, swl: 140, swr: 0.25, rise: 0.9, grow: 0.3, wb: 0.4 },
    { ...shock(K.purple, 7.5, { life: 0.7 }) },
    { d: 2, n: 44, life: 1.1, y: 0.1, A: t("bflame", K.white, 1.0, { asp: 1.7 }), B: t("smoke", K.bsmoke, 1.0), mix: 0.15, fps: 14, rad: 0.8, rj: 0.1, spd: 6, drag: 1.3, elo: 0, ehi: 0, ey: 0, rise: 0.6 },
    { d: 3, g: 1, n: 40, life: 0.9, A: t("streak", K.lilac, 0.08, { asp: 6, dm: 1 }), B: t("bember", K.white, 0.16), mix: 0.4, spd: 12, drag: 1.4, str: 0.09, elo: 35, ehi: 89, gy: 3 },
    { d: 4, ...nova(K.purple, 5.5, { y: 1.4 }) }, { d: 6, ...mark("scorch", K.white, 4.6) }],
  hellfire: [   // PILAR de fogo + anel de chamas e brasas
    { k: "blade", g: 1, y: 0, axis: [0, 5.2, 0], n: 60, life: 1.2, A: t("fire", K.fireY, 1.2, { asp: 1.8 }), fps: 14, c3: K.ember, cl: 1, tlo: 0, thi: 1, rad: 0.7, swl: 140, swr: 0.25, rise: 0.9, grow: 0.25, wb: 0.4 },
    { ...shock(K.fire, 7.5, { life: 0.7 }) },
    { d: 2, g: 1, n: 44, life: 1.0, y: 0.1, A: t("fire", K.fireY, 0.9, { asp: 1.6 }), fps: 14, c3: K.ember, cl: 1, rad: 0.6, rj: 0.15, spd: 5.5, drag: 1.2, elo: 0, ehi: 0, ey: 0, rise: 0.8 },
    { d: 3, n: 20, life: 1.2, A: t("smoke", K.smoke, 1.6, { a: 0.8 }), rad: 0.5, spd: 2, elo: 10, ehi: 80, rise: 1.4, grow: 0.5 },
    { d: 4, ...nova(K.fireY, 5.5, { y: 1.4 }) }, { d: 6, ...mark("scorch", [1, 0.6, 0.4], 4.4) }],
  barrier: [   // DOMO hexagonal em volta do jogador + selo no chão + anel de hexágonos subindo
    { self: 1, y: 0, g: 1, n: 80, life: 1.35, A: t("hexpulse", K.cyan, 0.62, { a: 0.95 }), fps: 14, rad: 2.3, rj: 0, spd: 0.1, drag: 1, naz: 16, nel: 5, elo: 4, ehi: 64, ey: 1.15, flk: 6, szj: 0.05, fin: 14 },
    { self: 1, k: "ring", g: 1, n: 1, life: 1.4, A: t("hexring", K.cyan, 5.6), szj: 0, spin: 45, fin: 20, fo: 3, oy: 0.06 },
    { d: 2, self: 1, ...halo(K.cyan, 2.3, { rise: 1.8, drift: 0.1, tsw: 90, life: 1.0, n: 44, A: t("hex_cell", K.cyan, 0.3), B: t("star4", K.white, 0.2), mix: 0.3 }) },
    { d: 3, ...nova(K.cyan, 4.6) }, { d: 4, g: 1, n: 26, life: 0.6, A: t("hex_cell", K.cyan, 0.4), B: t("streak", K.white, 0.07, { asp: 5, dm: 1 }), mix: 0.5, spd: 7, str: 0.08, gy: 3 }],
  black_bolt: [   // TEMPESTADE: nuvem escura, raios caindo em volta do alvo em 4 levas, anel no chão
    { n: 14, life: 1.45, y: 0, oy: 4.3, A: t("smoke", [0.12, 0.06, 0.2], 2.4, { a: 0.9 }), rad: 1.4, spd: 0.4, elo: -5, ehi: 5, ey: 0.2, grow: 0.35 },
    { ...shock(K.violet, 6.8, { life: 0.6 }) },
    bolts(2), { d: 3, g: 1, n: 30, life: 0.45, A: t("boltw", K.boltW, 0.8, { asp: 1.8, dm: 1 }), B: t("streak", K.white, 0.06, { asp: 6, dm: 1 }), mix: 0.5, fps: 24, spd: 8, str: 0.08, elo: -10, ehi: 80, gy: 4 },
    bolts(5), bolts(8, { A: t("boltw", K.boltW, 1.2, { asp: 3.4 }), g: 1 }), { d: 9, ...nova(K.bolt, 5.6) }, bolts(11), { d: 12, ...shock(K.violet, 6.2) }],
  frost: [   // ANEL de espinhos de gelo + estrela de geada + névoa
    { n: 18, life: 1.4, y: -0.3, A: t("ice_a", K.ice, 1.0, { v: 2, asp: 2.6, dm: 1 }), rad: 1.7, rj: 0.45, spd: 0.6, drag: 1, elo: 60, ehi: 86, fin: 25, fo: 4 },
    { g: 1, n: 2, life: 0.9, A: t("frost", K.ice, 4.4), szj: 0.1, fin: 30, fo: 1 },
    { d: 1, ...nova(K.ice, 5.2) }, { d: 2, g: 1, n: 30, life: 0.7, A: t("ice_b", K.ice, 0.4, { asp: 2.2, dm: 1 }), B: t("streak", K.white, 0.06, { asp: 6, dm: 1 }), mix: 0.4, spd: 9, drag: 1.5, str: 0.07, elo: -10, ehi: 70, gy: 4 },
    { d: 3, n: 16, life: 1.4, y: 0.3, A: t("mist", K.mistI, 1.9, { a: 0.55 }), spd: 2.6, elo: -5, ehi: 10, ey: 0.3, grow: 0.8 }, { d: 4, ...mark("frostm", K.ice, 4.6) }],
  tide: [   // REDEMOINHO d'água em espiral + gêiser + coroa de cristas
    { k: "blade", y: 0, axis: [0, 4.2, 0], n: 56, life: 1.1, A: t("crest", K.foam, 0.75, { dm: 1 }), B: t("drop", K.water, 0.26, { asp: 1.4, dm: 1 }), mix: 0.35, tlo: 0, thi: 1, rad: 0.9, swr: 0.3, swl: 720, spin: 500 },
    { d: 1, n: 46, life: 1.2, y: 0.1, A: t("drop", K.water, 0.3, { asp: 1.5, dm: 1 }), B: t("bubble", K.foam, 0.26), mix: 0.25, rad: 0.3, spd: 10, drag: 0, elo: 74, ehi: 89, gy: 12, rj: 0.6, str: 0.03 },
    { d: 2, ...nova(K.water, 5.4) }, { d: 3, n: 30, life: 0.8, y: 0.25, A: t("crest", K.foam, 1.2, { dm: 1 }), rad: 0.5, spd: 7, elo: -3, ehi: 3, ey: 0.2 },
    { d: 4, ...shock(K.water, 6.4) }, { d: 5, ...mark("pool", K.deep, 4.2, { a: 0.6 }) }],
  stone: [   // COROA de espinhos de pedra + rochas voando + rachaduras
    { n: 22, life: 1.4, y: -0.4, A: t("spike", K.rock, 1.3, { asp: 2.6, dm: 1 }), rad: 2.2, rj: 0.45, spd: 0.9, drag: 1, elo: 58, ehi: 85, fin: 25, fo: 4 },
    mark("crack", K.white, 5.4), { d: 1, n: 26, life: 1.0, y: 0.5, A: t("rock_a", K.rock, 0.55, { v: 2, dm: 2 }), B: t("chip", K.dust, 0.25, { dm: 2 }), mix: 0.3, spd: 9, elo: 45, ehi: 85, gy: 18, drag: 0.3, spin: 500 },
    { d: 2, n: 16, life: 1.3, y: 0.2, A: t("dust", K.dust, 2.0, { a: 0.85 }), rad: 0.6, spd: 3.5, elo: -5, ehi: 8, ey: 0.15 }, { d: 3, ...shock(K.dust, 6.6) }, { d: 4, ...nova(K.fireY, 4.4, { a: 0.7 }) }],
  wind: [   // TORNADO grande + folhas e riscos de vento em leque
    { k: "blade", y: 0, axis: [0, 5.2, 0], n: 70, life: 1.3, A: t("swirl", K.wind, 1.2, { a: 0.75 }), B: t("wstreak", K.white, 0.9, { asp: 1.6, dm: 2, a: 0.7 }), mix: 0.4, fps: 16, tlo: 0, thi: 1, rad: 0.7, swr: 0.9, swl: 1100, spin: 700, rise: 0.5 },
    { d: 1, n: 24, life: 1.0, A: t("leaf", K.windB, 0.3, { dm: 2 }), B: t("streak", K.white, 0.06, { asp: 6, dm: 1 }), mix: 0.4, spd: 7, str: 0.08, elo: 10, ehi: 70, spin: 720, rise: 1 },
    { d: 2, ...shock(K.wind, 6.2) }, { d: 3, ...nova(K.wind, 5.2) },
    { d: 4, g: 1, n: 28, life: 0.7, y: 0.4, A: t("wstreak", K.wind, 1.2, { asp: 1.6, dm: 1, a: 0.8 }), spd: 9, elo: -5, ehi: 5, ey: 0.1, str: 0.04 }],
  holy: [   // COLUNA de luz descendo + feixes em coroa + selo dourado + penas
    { k: "blade", g: 1, y: 0, axis: [0, 7, 0], n: 40, life: 1.0, A: t("ray", K.gold, 1.0, { asp: 3 }), B: t("star4", K.white, 0.35), mix: 0.3, fps: 14, tlo: 0, thi: 1, rad: 0.4, rise: -1.5 },
    { g: 1, n: 14, life: 1.1, y: 0, A: t("ray", K.gold, 0.8, { asp: 7 }), fps: 14, rad: 1.6, rj: 0.4, spd: 0, elo: 0, ehi: 0, ey: 0, oy: 2.6, fin: 20 },
    { d: 1, k: "ring", g: 1, n: 1, life: 1.4, A: t("rune", K.gold, 5.6), szj: 0, spin: 60, fin: 15, fo: 3, oy: 0.06 }, { d: 2, ...nova(K.gold, 6) },
    { d: 3, n: 26, life: 1.4, A: t("feather", K.holy, 0.4, { dm: 2 }), B: t("glint", K.gold, 0.35), mix: 0.35, spd: 4, elo: 10, ehi: 80, gy: 1.2, spin: 120 },
    { d: 5, g: 1, n: 30, life: 0.9, y: 0, oy: 3.5, A: t("streak", K.gold, 0.06, { asp: 6, dm: 1 }), rad: 1.8, rj: 1, spd: 6, drag: 0, elo: -90, ehi: -80, str: 0.08 }],
  abyss: [   // IMPLOSÃO de fragmentos numa esfera escura -> EXPLOSÃO violeta
    { n: 44, life: 0.6, A: t("vshard_a", K.white, 0.6, { v: 2, asp: 1.4, dm: 1 }), rad: 3.6, spd: -5.5, rj: 0.3, drag: 0, elo: -40, ehi: 80 },
    { n: 2, life: 0.55, A: t("orb_g", K.vdark, 2.6, { a: 0.95 }), rad: 0, spd: 0, szj: 0, grow: -0.4, fin: 8, fo: 3 },
    { d: 8, g: 1, n: 3, life: 0.6, A: t("boom", K.violet, 4.6), rad: 0.1, spd: 0, szj: 0.15, fin: 40, fo: 1 },
    { d: 9, n: 40, life: 0.8, A: t("vshard_a", K.white, 0.5, { v: 2, asp: 1.6, dm: 1 }), B: t("streak", K.lilac, 0.07, { asp: 6, dm: 1 }), mix: 0.4, spd: 11, drag: 1.4, str: 0.06, elo: -40, ehi: 80 },
    { d: 9, ...nova(K.violet, 6) }, { d: 10, ...shock(K.violet, 6.4) }],
  space: [   // FENDA em X que rasga o espaço + portal no chão + estrelas sugadas + clarão
    { n: 3, life: 1.3, A: t("rift", K.white, 2.4, { asp: 2.8, dm: 2 }), rad: 0.05, spd: 0, szj: 0.15, fin: 30, fo: 1, spin: 15 },
    { k: "ring", g: 1, n: 1, life: 1.3, A: t("portal", K.space, 5.6), fps: 10, szj: 0, spin: -150, fin: 15, fo: 3, oy: 0.06 },
    { d: 1, g: 1, n: 40, life: 0.8, A: t("twinkle", K.star, 0.3), B: t("portal", K.space, 0.6), mix: 0.5, fps: 14, rad: 3.4, spd: -4.2, rj: 0.2, drag: 0, str: 0.06 },
    { d: 12, ...nova(K.space, 6) }, { d: 12, g: 1, n: 30, life: 0.6, A: t("streak", K.star, 0.07, { asp: 6, dm: 1 }), spd: 11, drag: 1.5, str: 0.08, elo: -60, ehi: 80 }, { d: 13, ...flash(K.space, 3.4) }],
  venom: [   // NUVEM tóxica grande + gêiser de bolhas + poça
    { n: 30, life: 1.5, y: 0.8, A: t("poison", K.toxicD, 2.2, { a: 0.85 }), rad: 1.0, spd: 2, elo: -10, ehi: 60, ey: 0.6, grow: 0.7 },
    { d: 1, g: 1, n: 36, life: 1.1, y: 0.2, A: t("pbubble", K.toxic, 0.36), B: t("pdrip", K.toxic, 0.22, { asp: 1.4, dm: 1 }), mix: 0.35, rad: 0.4, spd: 7, elo: 70, ehi: 89, gy: 9, str: 0.03 },
    { d: 2, ...nova(K.toxic, 4.8) }, { d: 3, ...mark("pool", K.toxicD, 4.6, { a: 0.75 }) }, { d: 4, ...shock(K.toxic, 5.6) }],
  blood: [   // ESPIRAL de sangue + chuva + anel carmesim no chão
    { k: "blade", y: 0, axis: [0, 4.4, 0], n: 50, life: 1.0, A: t("bdrop", K.white, 0.3, { asp: 1.6, dm: 1 }), B: t("smoke", K.blood, 0.8, { a: 0.6 }), mix: 0.3, tlo: 0, thi: 1, rad: 0.8, swl: 520, swr: 0.3, rise: -1.2 },
    { d: 1, ...nova(K.blood, 5.4) }, { d: 2, n: 46, life: 0.9, y: 0, A: t("bdrop", K.white, 0.28, { asp: 1.6, dm: 1 }), rad: 2.2, rj: 1, spd: 0, oy: 4.0, hgt: 1.0, gy: 11 },
    { d: 3, ...shock(K.blood, 6.4) }, { d: 4, n: 4, life: 0.7, A: t("bsplash", K.white, 2.0), rad: 0.5, spd: 0.6 }, { d: 8, ...mark("pool", K.bloodD, 4.4, { a: 0.85 }) }],
  blue_wave: [   // TSUNAMI: coroa de cristas que se abre + 3 ondas de choque + orbes
    { n: 44, life: 0.9, y: 0.3, A: t("crest", K.foam, 1.4, { dm: 1 }), rad: 0.6, spd: 8, elo: -3, ehi: 3, ey: 0.2 },
    shock(K.mana, 7.2), { d: 1, g: 1, n: 24, life: 0.8, A: t("orb_g", K.mana, 0.5), B: t("streak", K.white, 0.06, { asp: 6, dm: 1 }), mix: 0.4, spd: 6, str: 0.06, elo: -10, ehi: 80 },
    { d: 2, ...nova(K.mana, 6) }, { d: 3, ...shock(K.foam, 6) }, { d: 6, ...shock(K.mana, 5) }],
};
FIN.storm_dragon = [...FIN.black_bolt.map((L) => (L.n > 3 ? { ...L, n: Math.min(60, Math.round(L.n * 1.3)) } : L)), bolts(14, { n: 7, rad: 2.6 })];

// ------------------------------------------------------------------ camadas
function place(c, p, target, L, B) {
  const e = L.self ? p : target; if (!isValid(e)) return;
  const q = e.location, kind = L.k ?? "burst";
  if (kind === "ring") layer(c, "ring", v3(q.x, q.y, q.z), L);
  else if (kind === "blade") layer(c, "blade", v3(q.x, q.y + (L.y ?? 0), q.z), L, { bx: L.axis[0], by: L.axis[1], bz: L.axis[2] });
  else if (kind === "halo") layer(c, "arc", v3(q.x, q.y + (L.y ?? 0.15), q.z), L, { fx: 1, fy: 0, fz: 0, sx: 0, sy: 0, sz: 1, a0: 0, a1: 360 });
  else layer(c, "burst", v3(q.x, q.y + (L.y ?? 1.0), q.z), L);
}
const run = (c, p, target, list) => { for (const L of list) { if (L.d) after(L.d, () => place(c, p, target, L)); else place(c, p, target, L); } };

/** a) aura na lâmina: chamada a cada 2 ticks (weaponfx.imbueHeld) e solta NO MÁXIMO 1 camada: corpo nos beats pares (contagem x1,5),
 *  núcleo e extra alternados nos ímpares (FX baixo: só o corpo, 1 beat em 4). */
export function infusionIdle(p, vis, beat) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const { hand, tip } = bladeLine(p), b = { bx: tip.x - hand.x, by: tip.y - hand.y, bz: tip.z - hand.z };
  if (c.lv === "low") { if (beat % 4 === 0) layer(c, "blade", hand, { ...S.idle[0], n: Math.min(80, S.idle[0].n * 2) }, b); return; }
  const L = beat % 2 === 0 ? { ...S.idle[0], n: Math.min(80, Math.round(S.idle[0].n * 1.5)) } : S.idle[beat % 4 === 1 ? 1 : 2];
  if (L) layer(c, "blade", hand, L, b);
}
// planos do golpe (iguais aos de swordvfx.slashMove): roll (graus) e ângulos inicial/final; tsw = sentido dos riscos que seguem o corte
const MOVES = { 1: { roll: 12, a0: 88, a1: -88 }, 2: { roll: 140, a0: 85, a1: -85 }, 3: { roll: 12, a0: 16, a1: -16, r: 2.6 }, 4: { roll: 90, a0: 110, a1: -60, r: 2.4 } };
/** b) rastro do golpe (todo golpe com espada infundida): corpo + brilho + riscos de luz correndo pelo arco (3 chamadas no tick +2). */
export function infusionTrail(p, vis) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const M = MOVES[comboOf(p)] ?? MOVES[1], B = basis(p.getViewDirection()), Sv = slashPlane(B, M.roll), H = HUE[vis] ?? HUE.barrier, sg = Math.sign(M.a1 - M.a0);
  after(2, () => {
    if (!isValid(p)) return;
    const C = v3(p.location.x + B.F.x * 0.15, p.location.y + 1.2, p.location.z + B.F.z * 0.15), pl = { fx: B.F.x, fy: 0, fz: B.F.z, sx: Sv.x, sy: Sv.y, sz: Sv.z, a0: M.a0, a1: M.a1, r: M.r ?? 2.0 };
    for (const L of S.trail) layer(c, "arc", C, L, pl);
    layer(c, "arc", C, { g: 1, n: 26, life: 0.34, A: t("streak", H[0], 0.07, { asp: 7, dm: 1 }), B: t("streak", K.white, 0.05, { asp: 7, dm: 1 }), mix: 0.4, w: 0.7, sweep: 0.12, drift: 0.9, str: 0.05 }, { ...pl, tsw: sg * 260 });
  });
}
/** e) anéis de energia em volta da lâmina (golpe que ativou a infusão). */
function ringsOnBlade(c, p, vis) {
  const H = HUE[vis] ?? HUE.barrier;
  after(1, () => { if (!isValid(p)) return; const { hand, tip } = bladeLine(p); bladeRings(c, hand, tip, { g: 1, n: 42, life: 0.42, A: t("slash", H[0], 0.14, { asp: 2.4, dm: 1 }), B: t("glint", H[1], 0.12), mix: 0.2, r: 0.16, w: 0.03, drift: 1.5, tsw: 520 }); });
}
/** c) impacto (golpe que ativou a infusão) + anéis na lâmina + anel de luz e faíscas esticadas. light = versão curta (golpe sem mana/recarga,
 *  alvos do raio em cadeia). fin = GOLPE FINAL (troca o impacto normal pela explosão própria do estilo). */
export function infusionImpact(p, target, vis, light = false, fin = false) {
  const S = STYLES[vis]; if (!S) return;
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const H = HUE[vis] ?? HUE.barrier;
  if (light) {   // 2 chamadas: 1ª camada do impacto (40%) + faíscas esticadas curtas
    const L0 = S.impact.find((L) => !L.self && L.k !== "ring");
    if (L0) place(c, p, target, { ...L0, n: Math.ceil(L0.n * 0.4), d: 0 });
    place(c, p, target, streaks(H, { n: 12, spd: 7, life: 0.32 }));
    return;
  }
  ringsOnBlade(c, p, vis);
  if (fin) { finisher(c, p, target, vis); return; }
  run(c, p, target, S.impact);
  run(c, p, target, [{ d: 1, ...streaks(H) }, { d: 1, ...nova(H[0], 3.4) }]);
  if (S.drain) after(3, () => {   // Sangue: fio de vida do alvo até o jogador
    if (!isValid(p) || !isValid(target)) return;
    const a = target.location, b = p.location, dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, len = Math.hypot(dx, dy, dz) || 1;
    layer(c, "burst", v3(a.x, a.y + 1.1, a.z), { ...S.drain, rad: 0.2, rj: 0.8, spd: len / (S.drain.life * 3.1), elo: -20, ehi: 20, ey: 0.3, kx: (dx / len) * 2.2, ky: (dy / len) * 2.2, kz: (dz / len) * 2.2, drag: 0 });
  });
}
/** g) GOLPE FINAL: explosão própria do estilo + riscos de luz grandes + clarão (camadas escalonadas: <= 6 chamadas por tick). */
function finisher(c, p, target, vis) {
  const H = HUE[vis] ?? HUE.barrier;
  run(c, p, target, FIN[vis] ?? []);
  run(c, p, target, [{ d: 1, ...streaks(H, { n: 40, spd: 14, life: 0.5, str: 0.1, B: t(H[2], H[1], 0.2, { dm: 2 }) }) }, { g: 1, n: 1, life: 0.3, A: t("flash", K.white, 4.2), szj: 0, fin: 40, fo: 1 },
    { d: 2, g: 1, n: 4, life: 0.7, y: 1.2, A: t("ring_e", H[0], 3.4), B: t("orb_g", H[1], 1.4), mix: 0.25, rad: 0, spd: 0, szj: 0.6, grow: 0.5, fin: 30, fo: 1.5 }]);   // anéis concêntricos + orbe (referência)
}
/** Raio em cadeia entre dois pontos numa chamada (raios ao longo da linha a->b). */
export function infusionBolt(p, a, b, vis) {
  const c = ctx(p); if (c.k <= 0) return; c.pid = p.id;
  const H = HUE[vis] ?? HUE.black_bolt;
  layer(c, "blade", a, { g: 1, n: 12, life: 0.3, A: t("boltw", H[1], 0.6, { asp: 2.2, dm: 1 }), B: t("bolt", K.white, 0.5, { asp: 2.4, dm: 1 }), mix: 0.45, fps: 24, tlo: 0, thi: 1, rad: 0.12, flk: 16, fin: 50 }, { bx: b.x - a.x, by: b.y - a.y, bz: b.z - a.z });
}
/** Ao infundir: ~1 s de aura na lâmina. */
export function infusionShowcase(p, vis) {
  if (!STYLES[vis]) return;
  for (let i = 0; i < 10; i++) after(2 + i * 2, () => { if (isValid(p)) infusionIdle(p, vis, i); });
}
