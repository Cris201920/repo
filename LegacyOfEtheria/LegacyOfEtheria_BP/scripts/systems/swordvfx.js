// systems/swordvfx.js - efeitos de TODAS as espadas (v3: espetáculo no estilo anime, mesmos emissores de camada das infusões).
//   - rastro de corte em arco em TODO golpe; combo de 3 golpes: 1 corte horizontal · 2 diagonal · 3 FINALIZADOR vertical com onda de choque
//     (lança/tridente: estocada · horizontal · finalizador); riscos de luz que continuam correndo pelo arco (inf_arc tsw);
//   - impacto: clarão + faíscas ESTICADAS por velocidade conforme o MATERIAL (ferro: faíscas quentes, ouro: brilhos dourados, diamante: cacos
//     cianos, netherita: brasas, madeira/pedra: lascas e poeira, armas elementais: fogo, gelo, raio, vazio...) + anel de luz que se abre;
//   - golpe crítico / ataque carregado (queda): anel de choque grande, riscos de luz longos e reflexo horizontal;
//   - defesa (agachado segurando a espada ao receber golpe corpo a corpo): faíscas do aparo na direção do atacante;
//   - aura na lâmina por raridade e elemento (no máximo 1 chamada a cada 2 ticks), brilho ao sacar e lâmina que se desfaz ao guardar;
//   - propriedade numérica etheria:combo do jogador (1 lateral · 2 diagonal · 3 estocada · 4 pesado · 5 arremesso) para as animações
//     de 3ª pessoa (RP/animations/etheria_combo.animation.json, tools/combat_anims.py); volta a 0 sozinha.
// Cada camada = 1 spawnParticle com N partículas (systems/bladefx.js): golpe <= 6 chamadas por tick, teto de vivas 450/250/115 por jogador.
import { system } from "@minecraft/server";
import { sl, disc, after, CIRCLE, PAL } from "./fxlib.js";
import { layer, slashPlane, bladeRings } from "./bladefx.js";
const v3 = (x, y, z) => ({ x, y, z });
// textura (cópia local de bladefx.t: usada no carregamento do módulo, antes do ciclo de imports bladefx->particlewings terminar)
const t = (tile, c, s, o = {}) => ({ tile, c, s: s * 0.5, v: o.v ?? 1, asp: o.asp ?? 1, dm: o.dm ?? 0, a: o.a ?? 1 });
import { isValid } from "../core/utils.js";

const ad = (a, b, s = 1) => v3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
const sc = (a, s) => v3(a.x * s, a.y * s, a.z * s);
const ln = (a) => Math.hypot(a.x, a.y, a.z) || 1e-6;
/** Base horizontal do jogador: F frente, R direita (Minecraft: olhando +Z, a direita é -X), U cima. */
export function basis(dir) {
  const l = Math.hypot(dir.x, dir.z) || 1, F = v3(dir.x / l, 0, dir.z / l);
  return { F, R: v3(-F.z, 0, F.x), U: v3(0, 1, 0) };
}
const arr = (v) => [v.x, v.y, v.z];

/** Uma fita (segmento) do rastro: centro no meio de a-b, alinhada a b-a. */
function ribbon(c, a, b, o) {
  const d = v3(b.x - a.x, b.y - a.y, b.z - a.z), L = ln(d);
  sl(c, "ribbon", v3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), { dir: arr(sc(d, 1 / L)), sx: o.w, sy: L * 0.62 + (o.ext ?? 0), col: o.col, a: o.a, life: o.life, tile: o.tile ?? 0 });
}

// ------------------------------------------------------------------ cores, materiais e elementos
const C = (n) => (Array.isArray(n) ? n : PAL[n] ?? PAL.white);
const WH = [1, 1, 1];
/** Faíscas do impacto por MATERIAL: sp textura · c cor · c2 cor da 2ª textura · g aditivo · gy gravidade · x camada extra (tier >= 3 ou finalizador) */
const MAT = {
  iron:      { sp: "streak", c: [1, 0.72, 0.32], c2: WH, b: "glint", g: 1, gy: 9, x: { A: t("ember", [1, 0.55, 0.2], 0.08, { asp: 2 }), g: 1, spd: 4, gy: 6 } },
  gold:      { sp: "streak", c: [1, 0.85, 0.35], c2: [1, 0.95, 0.6], b: "glint", g: 1, gy: 6, x: { A: t("glint", [1, 0.85, 0.35], 0.3), g: 1, spd: 2.5, gy: 1 } },
  diamond:   { sp: "glint", c: [0.5, 0.95, 1], c2: WH, b: "ice_b", g: 1, gy: 5, x: { A: t("ice_b", [0.6, 0.95, 1], 0.22, { asp: 1.6, dm: 2 }), spd: 5, gy: 9, spin: 400 } },
  netherite: { sp: "streak", c: [0.95, 0.3, 0.15], c2: [0.35, 0.2, 0.3], b: "ember", g: 1, gy: 7, x: { A: t("smoke", [0.18, 0.12, 0.16], 0.9, { a: 0.8 }), spd: 1.5, rise: 0.6, grow: 0.6 } },
  wood:      { sp: "chip", c: [0.6, 0.42, 0.22], c2: [0.75, 0.6, 0.4], b: "chip", g: 0, gy: 14, x: { A: t("dustp", [0.7, 0.58, 0.42], 0.7, { a: 0.8 }), spd: 1.6, grow: 0.6 } },
  stone:     { sp: "chip", c: [0.55, 0.55, 0.55], c2: [0.75, 0.75, 0.72], b: "chip", g: 0, gy: 14, x: { A: t("dust", [0.7, 0.68, 0.62], 1.0, { a: 0.8 }), spd: 1.8 } },
  fire:      { sp: "ember", c: [1, 0.55, 0.15], c2: [1, 0.85, 0.35], b: "streak", g: 1, gy: -2, x: { A: t("fire", [1, 0.8, 0.3], 0.5, { asp: 1.6 }), g: 1, fps: 14, c3: [1, 0.3, 0.05], cl: 1, spd: 1.2, rise: 1.2 } },
  ice:       { sp: "ice_b", c: [0.7, 0.92, 1], c2: WH, b: "flake", g: 1, gy: 8, x: { A: t("mist", [0.8, 0.92, 1], 0.9, { a: 0.5 }), spd: 1.5, grow: 0.8 } },
  bolt:      { sp: "boltw", c: [0.95, 0.9, 0.5], c2: WH, b: "glint", g: 1, gy: 0, x: { A: t("bolt", WH, 0.7, { asp: 2.6 }), fps: 20, flk: 16, spd: 0, rad: 0.6, rj: 1, fin: 50 } },
  void:      { sp: "vshard_a", c: WH, c2: [0.75, 0.5, 1], b: "twinkle", g: 0, gy: 2, x: { A: t("portal", [0.6, 0.35, 1], 1.0), g: 1, fps: 14, spd: -2, rad: 1.4, drag: 0 } },
  shadow:    { sp: "vshard_b", c: WH, c2: [0.5, 0.3, 0.75], b: "smoke", g: 0, gy: 2, x: { A: t("smoke", [0.1, 0.05, 0.16], 1.0, { a: 0.85 }), spd: 1.6, grow: 0.5 } },
  holy:      { sp: "streak", c: [1, 0.9, 0.5], c2: WH, b: "star4", g: 1, gy: 1, x: { A: t("ray", [1, 0.85, 0.4], 0.5, { asp: 5 }), g: 1, fps: 14, rad: 0.8, spd: 0, oy: 1, fin: 20 } },
  wind:      { sp: "wstreak", c: [0.75, 1, 0.9], c2: WH, b: "leaf", g: 1, gy: 0, x: { A: t("swirl", [0.75, 1, 0.9], 0.9, { a: 0.75 }), g: 1, fps: 16, spd: 1, spin: 600 } },
  blood:     { sp: "bdrop", c: WH, c2: [0.85, 0.1, 0.15], b: "streak", g: 0, gy: 12, x: { A: t("bsplash", WH, 0.9), spd: 0.5 } },
  arcane:    { sp: "twinkle", c: [0.75, 0.6, 1], c2: WH, b: "streak", g: 1, gy: 0, x: { A: t("orb_g", [0.55, 0.5, 1], 0.4), g: 1, spd: 3 } },
};
const EL_MAT = { fire: "fire", ice: "ice", lightning: "bolt", void: "void", shadow: "shadow", light: "holy", wind: "wind", earth: "stone", blood: "blood", arcane: "arcane", water: "ice" };
const VANILLA = { wooden_sword: "wood", stone_sword: "stone", iron_sword: "iron", golden_sword: "gold", diamond_sword: "diamond", netherite_sword: "netherite" };
/** Material das faíscas: espadas vanilla pelo nome; do addon pelo elemento (física: ouro se a cor for dourada, senão ferro). */
export function matOf(typeId, L) {
  const k = (typeId ?? "").replace(/^minecraft:/, ""); if (VANILLA[k]) return VANILLA[k];
  if (L?.el && EL_MAT[L.el]) return EL_MAT[L.el];
  if (/gold|holy/.test(L?.A ?? "") || /gold/.test(k)) return "gold";
  if (/diamond|crystal|dragotite/.test(k)) return "diamond";
  if (/netherite|obsidian|dark/.test(k)) return "netherite";
  return "iron";
}
/** Aura parada na lâmina por elemento: [textura, aditivo, subida, gravidade, giro, fps] (espadas douradas ganham brilho dourado). */
const IDLE = {
  fire: ["ember", 1, 1.2, 0, 0, 0], ice: ["flake", 1, 0.1, 0.4, 120, 0], bolt: ["boltw", 1, 0, 0, 900, 24], void: ["vshard_a", 0, 0.1, 0, 300, 0], shadow: ["smoke", 0, 0.4, 0, 0, 0],
  holy: ["star4", 1, 0.5, 0, 0, 0], wind: ["swirl", 1, 0.2, 0, 500, 16], stone: ["dustp", 0, 0, 0.6, 0, 0], blood: ["bdrop", 0, 0, 4, 0, 0], arcane: ["twinkle", 1, 0.3, 0, 0, 0],
  gold: ["glint", 1, 0.25, 0, 0, 0], diamond: ["glint", 1, 0.15, 0, 0, 0], iron: ["glint", 1, 0.15, 0, 0, 0], netherite: ["ember", 1, 0.7, 0, 0, 0], wood: ["dustp", 0, 0, 0.4, 0, 0],
};

// ------------------------------------------------------------------ golpes do combo (sincronizados com as animações de 3ª pessoa)
export const MOVE_ANIM = { h: 1, d: 2, thrust: 3, heavy: 4 };
const SEQ = { spear: ["thrust", "h", "heavy"], default: ["h", "d", "heavy"] };
export const COMBO_LEN = 3;
/** Golpe do passo 1..3 conforme o tipo de arma (lança/tridente: estocada primeiro). */
export const moveFor = (wtype, step) => (SEQ[wtype] ?? SEQ.default)[(step - 1) % COMBO_LEN];
// plano de cada golpe: roll (graus), ângulos inicial/final, raio
const PLANE = { h: { roll: 12, a0: 88, a1: -88, r: 2.0 }, d: { roll: 140, a0: 85, a1: -85, r: 2.0 }, heavy: { roll: 90, a0: 110, a1: -60, r: 2.4 } };
/** Arco do golpe: corpo na cor da arma + núcleo branco + (tier >= 3 ou finalizador) riscos de luz correndo pelo arco. Tick +2/+3: <= 3 chamadas. */
export function slashMove(c, p, move, L, tier) {
  const B = basis(p.getViewDirection()), A = C(L.A), Bc = C(L.B), k = 0.8 + tier * 0.07;
  if (move === "thrust") {   // estocada: lança de luz para a frente (riscos ao longo da linha) + clarão na ponta
    after(3, () => {
      if (!isValid(p)) return;
      const a = v3(p.location.x + B.F.x * 0.5, p.location.y + 1.15, p.location.z + B.F.z * 0.5), len = 3.2 + tier * 0.1, ax = { bx: B.F.x * len, by: 0, bz: B.F.z * len };
      layer(c, "blade", a, { g: 1, n: Math.round(26 * k), life: 0.28, A: t("slash", A, 0.32, { asp: 3, dm: 1 }), B: t("streak", WH, 0.08, { asp: 6, dm: 1 }), mix: 0.35, tlo: 0, thi: 1, rad: 0.06, fin: 40 }, ax);
      layer(c, "burst", ad(a, B.F, len), { g: 1, n: 1, life: 0.22, A: t("flash", WH, 1.2 + tier * 0.08), szj: 0, fin: 40, fo: 1 });
      layer(c, "burst", ad(a, B.F, len), { g: 1, n: 10, life: 0.3, A: t("streak", Bc, 0.06, { asp: 5, dm: 1 }), spd: 6, drag: 2, str: 0.1, kx: B.F.x, kz: B.F.z, elo: -30, ehi: 30 });
    });
    return;
  }
  const M = PLANE[move] ?? PLANE.h, heavy = move === "heavy", Sv = slashPlane(B, M.roll), sg = Math.sign(M.a1 - M.a0);
  const pl = { fx: B.F.x, fy: 0, fz: B.F.z, sx: Sv.x, sy: Sv.y, sz: Sv.z, a0: M.a0, a1: M.a1, r: M.r + tier * 0.06 };
  const w = (heavy ? 0.85 : 0.6) + tier * 0.04;
  after(heavy ? 3 : 2, () => {
    if (!isValid(p)) return;
    const Cn = v3(p.location.x + B.F.x * 0.15, p.location.y + 1.2, p.location.z + B.F.z * 0.15);
    layer(c, "arc", Cn, { g: 1, n: Math.round((heavy ? 56 : 40) * k), life: heavy ? 0.4 : 0.32, A: t("slash", A, w, { asp: 2.4, dm: 1 }), B: t("streak", Bc, 0.1, { asp: 5, dm: 1 }), mix: 0.22, grad: 1, c3: Bc, w: heavy ? 0.7 : 0.55, sweep: 0.12, drift: 0.6 }, pl);
    layer(c, "arc", Cn, { g: 1, n: Math.round((heavy ? 30 : 22) * k), life: 0.24, A: t("slash", WH, w * 0.32, { asp: 3, dm: 1 }), w: 0.1, sweep: 0.12, drift: 0.2, a: 0.85 }, { ...pl, r: pl.r + 0.06 });
    if (tier >= 3 || heavy) layer(c, "arc", Cn, { g: 1, n: Math.round(22 * k), life: 0.34, A: t("streak", A, 0.07, { asp: 7, dm: 1 }), B: t("streak", WH, 0.05, { asp: 7, dm: 1 }), mix: 0.4, w: 0.7, sweep: 0.12, drift: 0.9, str: 0.05 }, { ...pl, tsw: sg * 260 });
  });
}

/** Impacto no alvo (tick do acerto visual): clarão + faíscas do material + anel de luz (+ camada extra do material). <= 4 chamadas. */
export function hitFx(c, at, L, tier, heavy, dir, mat = "iron") {
  const M = MAT[mat] ?? MAT.iron, P = v3(at.x, at.y + 1, at.z), k = heavy ? 1.5 : 1, A = C(L.A);
  layer(c, "burst", P, { g: 1, n: 1, life: 0.2, A: t("flash", WH, (1.3 + tier * 0.1) * k), szj: 0, fin: 40, fo: 1 });
  layer(c, "burst", P, { g: M.g, n: Math.round((18 + tier * 2) * k), life: 0.45, A: t(M.sp, M.c, M.sp === "streak" ? 0.13 : 0.16, { asp: M.sp === "streak" ? 5 : 1.4, dm: 1 }), B: t(M.b, M.c2, M.b === "streak" ? 0.1 : 0.2, { asp: M.b === "streak" ? 5 : 1, dm: M.b === "streak" ? 1 : 2 }), mix: 0.3,
    spd: 8 * k, drag: 1.6, str: 0.1, rj: 0.6, elo: -15, ehi: 70, gy: M.gy, kx: dir.x * 0.7, kz: dir.z * 0.7 });
  layer(c, "burst", P, { g: 1, n: 1, life: 0.32, A: t(tier >= 2 || heavy ? "nova" : "ring_e", A, (1.6 + tier * 0.2) * k), szj: 0, grow: tier >= 2 || heavy ? 0 : 1.6, fin: 40, fo: 1 });
  if (tier >= 3 || heavy) layer(c, "burst", P, { n: Math.round(10 * k), life: 0.7, rad: 0.2, elo: -10, ehi: 80, ...M.x });
}
/** Golpe crítico / ataque carregado: anel de choque grande, riscos de luz longos quase horizontais e reflexo anamórfico (tick +1 do impacto, 3 chamadas). */
export function critFx(c, at, L, tier) {
  const P = v3(at.x, at.y + 1.05, at.z), A = C(L.A), Bc = C(L.B);
  layer(c, "burst", P, { g: 1, n: 1, life: 0.42, A: t("nova", A, 4.2 + tier * 0.25), szj: 0, fin: 40, fo: 1 });
  layer(c, "burst", P, { g: 1, n: 18, life: 0.36, A: t("streak", WH, 0.09, { asp: 8, dm: 1 }), B: t("streak", Bc, 0.07, { asp: 8, dm: 1 }), mix: 0.4, rad: 0.3, spd: 15, drag: 2, str: 0.12, elo: -25, ehi: 25 });
  layer(c, "burst", P, { g: 1, n: 1, life: 0.3, A: t("flare", A, 4 + tier * 0.2), szj: 0, fin: 40, fo: 1 });
}
/** Onda de choque do finalizador (3º golpe) no alvo: anel deitado no chão, anel de poeira/energia que se abre e coluna de faíscas (<= 3 chamadas). */
export function shockFx(c, at, L, tier, mat = "iron") {
  const A = C(L.A), M = MAT[mat] ?? MAT.iron, g = v3(at.x, at.y, at.z);
  layer(c, "ring", g, { g: 1, n: 1, life: 0.55, A: t("shock", A, 4.4 + tier * 0.3), szj: 0, grow: 0.3, fin: 30, fo: 1, oy: 0.08 });
  layer(c, "burst", v3(g.x, g.y + 0.25, g.z), { n: 22, life: 0.6, A: t(M.g ? "slash" : "dust", M.g ? A : M.c2, M.g ? 0.5 : 1.1, { asp: M.g ? 2 : 1, dm: 1, a: 0.85 }), g: M.g, rad: 0.4, spd: 7, drag: 1.4, elo: -3, ehi: 6, ey: 0.2, str: M.g ? 0.04 : 0 });
  if (tier >= 2) layer(c, "burst", v3(g.x, g.y + 0.2, g.z), { g: 1, n: 16, life: 0.6, A: t("streak", A, 0.07, { asp: 6, dm: 1 }), B: t(M.b, M.c2, 0.15, { dm: 2 }), mix: 0.3, rad: 0.5, spd: 9, drag: 1.2, elo: 70, ehi: 89, str: 0.08, gy: 6 });
}
/** Aparo / defesa: faíscas que saltam entre a lâmina e o atacante (2 chamadas). */
export function parryFx(c, p, from, L, mat) {
  const M = MAT[mat] ?? MAT.iron, q = p.location, dx = from.x - q.x, dz = from.z - q.z, h = Math.hypot(dx, dz) || 1, P = v3(q.x + (dx / h) * 0.7, q.y + 1.3, q.z + (dz / h) * 0.7);
  layer(c, "burst", P, { g: 1, n: 1, life: 0.16, A: t("star8", WH, 1.1), szj: 0, fin: 40, fo: 1 });
  layer(c, "burst", P, { g: 1, n: 16, life: 0.35, A: t(M.g ? "streak" : M.sp, M.g ? M.c : C(L.A), 0.06, { asp: 6, dm: 1 }), B: t("glint", WH, 0.14), mix: 0.25, spd: 7, drag: 1.8, str: 0.12, elo: -10, ehi: 60, gy: 8, kx: (dx / h) * 0.6, kz: (dz / h) * 0.6 });
}

// ------------------------------------------------------------------ propriedade de animação do combo
const tok = new Map();
/** Liga a animação de golpe (1..5) e a desliga sozinha depois de `ticks`. */
export function setCombo(p, v, ticks = 11) {
  try { p.setProperty("etheria:combo", v); } catch { return; }   // BP antigo sem a propriedade
  const t = (tok.get(p.id) ?? 0) + 1; tok.set(p.id, t);
  if (tok.size > 500) tok.clear();
  system.runTimeout(() => { if (tok.get(p.id) !== t || !isValid(p)) return; try { p.setProperty("etheria:combo", 0); } catch { /* ignore */ } }, ticks);
}
export const comboOf = (p) => { try { return p.getProperty("etheria:combo") ?? 0; } catch { return 0; } };

// ------------------------------------------------------------------ imbuição: lâmina brilhando na mão
/** Mão e ponta estimadas pelo CORPO (3ª pessoa: braço ao lado, lâmina para a frente e para cima a ~35°). */
export function bladeLine(p, len = 1.05) {
  const B = basis(p.getViewDirection()); let y = 0.72; try { if (p.isSneaking) y -= 0.25; } catch { /* ignore */ }
  const hand = ad(ad(ad(p.location, B.R, 0.36), B.U, y), B.F, 0.22);
  return { hand, tip: ad(ad(hand, B.U, 0.57 * len), B.F, 0.82 * len), B };
}

// ------------------------------------------------------------------ aura na lâmina por raridade/elemento (no máximo 1 chamada a cada 2 ticks)
// tier 0 nada · 1 brilho a cada 16 ticks · 2 a cada 8 · 3 a cada 4 · 4+ a cada 2 (alternando partículas do elemento e brilho do gume) · 6 + anéis
export function swordIdle(c, p, L, tier, beat, mat) {
  const every = tier >= 4 ? 1 : tier === 3 ? 2 : tier === 2 ? 4 : tier === 1 ? 8 : 0;
  if (!every || beat % every !== 0 || c.k <= 0) return;
  if (c.lv === "low" && beat % (every * 2) !== 0) return;
  const { hand, tip } = bladeLine(p), b = { bx: tip.x - hand.x, by: tip.y - hand.y, bz: tip.z - hand.z }, A = C(L.A), Bc = C(L.B), I = IDLE[mat] ?? IDLE.iron, gold = mat === "gold";
  const step = Math.floor(beat / every);
  if (tier >= 6 && step % 8 === 4) { bladeRings(c, hand, tip, { g: 1, n: 30, life: 0.5, A: t("slash", A, 0.12, { asp: 2.4, dm: 1 }), B: t("glint", WH, 0.1), mix: 0.2, r: 0.14, w: 0.02, drift: 0.6, tsw: 300 }, 2); return; }
  if (tier >= 4 && step % 2 === 1) {   // brilho do gume (núcleo da cor da arma correndo pela lâmina)
    layer(c, "blade", hand, { g: 1, n: 6 + tier, life: 0.32, A: t("slash", gold ? [1, 0.85, 0.4] : A, 0.3, { asp: 3, dm: 1, a: 0.85 }), B: t(gold ? "glint" : "orb_g", gold ? [1, 0.95, 0.6] : A, 0.3, { a: 0.7 }), mix: 0.4, rad: 0.03, tlo: 0.15, thi: 1.05 }, b);
    return;
  }
  const n = tier <= 1 ? 2 : tier === 2 ? 4 : 6 + tier * 2;
  layer(c, "blade", hand, { g: I[1], n, life: 0.6, A: t(I[0], I[0] === "smoke" || I[0] === "dustp" ? Bc : A, I[0] === "glint" ? 0.22 : I[0] === "smoke" ? 0.35 : 0.13, { asp: I[0] === "bdrop" ? 1.4 : 1, dm: I[0] === "bdrop" || I[0] === "boltw" ? 1 : 0 }),
    B: t("glint", gold ? [1, 0.9, 0.5] : Bc, 0.16), mix: tier >= 3 ? 0.25 : 0, fps: I[5], rise: I[2], gy: I[3], spin: I[4], rad: 0.07, tlo: 0.15, thi: 1.05, flk: I[0] === "glint" ? 8 : 0 }, b);
}
/** Sacar a espada: brilho que percorre a lâmina (+ anéis em volta da lâmina, selo no chão, coluna de estrelas conforme a raridade). */
export function drawFx(c, p, L, tier) {
  const A = C(L.A), Bc = C(L.B);
  after(2, () => { if (!isValid(p)) return; const { hand, tip } = bladeLine(p); layer(c, "blade", hand, { g: 1, n: 10 + tier * 3, life: 0.4, A: t("slash", A, 0.32, { asp: 3, dm: 1 }), B: t("glint", WH, 0.3), mix: 0.3, rad: 0.04, tlo: 0, thi: 1.1, fin: 30 }, { bx: tip.x - hand.x, by: tip.y - hand.y, bz: tip.z - hand.z }); });
  if (tier >= 2) after(5, () => { if (!isValid(p)) return; const { hand, tip } = bladeLine(p); bladeRings(c, hand, tip, { g: 1, n: 24 + tier * 4, life: 0.5, A: t("slash", A, 0.14, { asp: 2.4, dm: 1 }), B: t("glint", Bc, 0.12), mix: 0.2, r: 0.16, w: 0.03, drift: 1.2, tsw: 420 }, tier >= 4 ? 3 : 2); });
  if (tier >= 3) after(8, () => { if (isValid(p)) layer(c, "ring", p.location, { g: 1, n: 1, life: 0.9, A: t(tier >= 5 ? "rune" : "ring_e", A, 2.4 + tier * 0.3), szj: 0, spin: 60, grow: 0.2, fin: 20, fo: 3, oy: 0.06 }); });
  if (tier >= 5) after(12, () => { if (isValid(p)) layer(c, "blade", p.location, { g: 1, n: 24, life: 0.9, A: t("star4", Bc, 0.22), B: t("streak", A, 0.06, { asp: 6, dm: 1 }), mix: 0.4, tlo: 0, thi: 1, rad: 0.7, swl: 200, rise: 1.5 }, { bx: 0, by: 2.2, bz: 0 }); });
}
/** Guardar a espada: a lâmina se desfaz em partículas da cor da arma (1 chamada). */
export function sheatheFx(c, p, L, tier) {
  if (tier < 1) return;
  const { hand, tip } = bladeLine(p);
  layer(c, "blade", hand, { g: 1, n: 8 + tier * 3, life: 0.8, A: t("glint", C(L.A), 0.14), B: t("orb_g", C(L.B), 0.12), mix: 0.4, rad: 0.05, swr: 0.35, gy: 0.6, tlo: 0, thi: 1.05, fo: 1.5 }, { bx: tip.x - hand.x, by: tip.y - hand.y, bz: tip.z - hand.z });
}
/** Ritual ao infundir a espada: círculo no chão, espiral de energia entrando na lâmina e clarão final. */
export function imbueRitual(c, p, A, B2, circle = "arcane") {
  const at = p.location;
  disc(c, at, { col: A, circle: CIRCLE[circle] ?? 0, size: 3.2, life: 1.6, rot: 80 });
  for (let i = 0; i < 18; i++) {
    after(i, () => {
      if (!isValid(p)) return; const { hand, tip } = bladeLine(p), t = i / 18, a = t * Math.PI * 5, r = 1.6 * (1 - t);
      const tgt = v3(hand.x + (tip.x - hand.x) * 0.6, hand.y + (tip.y - hand.y) * 0.6, hand.z + (tip.z - hand.z) * 0.6);
      sl(c, "glow", v3(tgt.x + Math.cos(a) * r, tgt.y - 0.6 * (1 - t) + 0.2, tgt.z + Math.sin(a) * r), { size: 0.25, col: i % 2 ? A : B2, a: 0.9, life: 0.35, tile: 4 });
    });
  }
  after(19, () => {
    if (!isValid(p)) return; const { hand, tip } = bladeLine(p);
    ribbon(c, hand, tip, { w: 0.6, col: A, a: 0.9, life: 0.6, tile: 0 }); ribbon(c, hand, tip, { w: 0.16, col: "white", a: 1, life: 0.45, tile: 1 });
    sl(c, "flash", tip, { size: 1.1, col: "white", life: 0.3, rot: 45 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; sl(c, "spark", tip, { dir: [Math.cos(a), 0.4, Math.sin(a)], spd: 3, drag: 1.5, sx: 0.04, sy: 0.2, col: i % 2 ? A : B2, life: 0.4 }); }
    sl(c, "ring", v3(at.x, at.y + 0.08, at.z), { size: 1, grow: 3, col: A, life: 0.5 });
  });
}
