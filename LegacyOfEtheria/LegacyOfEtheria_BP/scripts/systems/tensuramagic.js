// systems/tensuramagic.js - 10.x MAGIAS DO TENSURA EM NÍVEL PROFISSIONAL (pedido: "reformule nível profissional de acordo com cada magia pesquisada do anime").
// Cada magia do anime tem uma ASSINATURA visual própria (fichas em docs/magias_fidelidade.md), montada com os emissores "tsm_*" (tools/tensura_magic_fx.py)
// por cima da camada em alta qualidade (systems/spellhq.js), que passa a usar a paleta da magia:
//   conjuração : círculo mágico animado (spellhq) + detalhe da magia (chama negra na palma, selo no céu, orbes espirituais, favo hexagonal...)
//   disparo    : corpo da magia (projétil, linha de corte do espaço, meteoros, onda de calor...) quando a forma do anime pede algo diferente do genérico
//   impacto    : fenômeno em camadas (clarão + anel de choque da camada HQ + forma da magia: pilar de chama negra, domo do Hell Flare, buraco negro...)
//   resíduo    : brasas, pétalas, bolhas, fumaça, estrelas...
// Magias sem dano (barreiras, invocações, teleporte) usam o mesmo motor com um contexto próprio (tsmCtx) chamado por skillfx.js / spellstage.js.
// ORÇAMENTO (celular): toda emissão passa por um teto de partículas VIVAS por magia (450/250/115 nos níveis alto/médio/baixo; vale também para a camada HQ
// da mesma magia) e pelo teto compartilhado por jogador (particlewings.liveBudget). Vida de toda partícula <= 2 s; 1 spawnParticle = várias partículas.
// Sons: só sons vanilla do jogo (playSound). Nada aqui aplica dano nem gasta recurso.
import { system } from "@minecraft/server";
import { emitMany, after, snd } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { TT as T, TC, TMAX } from "../data/tsm.gen.js";
import { FAMS, famOf } from "../data/spellhq.js";
import { tierOf } from "../data/tiers.js";

export const tsmStats = { casts: 0, calls: 0, parts: 0, dropped: 0, peak: 0 };
const LCAP = { extreme: 430, ultra: 430, high: 430, medium: 240, low: 110, off: 0 };   // ~450 medidos no spellbench (folga para a vida estimada)
const LK = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25, off: 0 };
const SIZE = [1.0, 1.3, 1.75, 2.3];

const V = (x, y, z) => ({ x, y, z });
const up = (p, h) => V(p.x, p.y + h, p.z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerpP = (a, b, t) => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
const C2 = (a, b = a, al = 1) => ({ r: a[0], g: a[1], b: a[2], r2: b[0], g2: b[1], b2: b[2], a: al });
const rgb = (r, g, b) => [r, g, b];

// defaults COMPLETOS por emissor (o mapa Molang é compartilhado entre chamadas)
const COL = { r: 1, g: 1, b: 1, r2: 1, g2: 1, b2: 1, a: 1 };
const PLANE = { px: 1, py: 0, pz: 0, qx: 0, qy: 0, qz: 1, nx: 0, ny: 1, nz: 0 };
const DEF = {
  shell: { ...COL, ...PLANE, life: 1, stag: 0, r0: 1, r1: 2, b0: 0, b1: 90, a0: 0, span: 360, sw: 0, rj: 0.1, lin: 0, rise: 0, hj: 0, size: 0.3, ys: 1, grow: 0, spin: 0, rr: 1, t0: T.glow, nf: 1, fps: 8, fin: 10, fo: 2 },
  streak: { ...COL, life: 0.6, stag: 0, rad0: 0, dist: 4, fy: 1, up: 0, kl: 0, spread: 0.2, lx: 0, ly: 1, lz: 0, src: 0, lin: 0, w: 0.08, len: 1, shrink: 1, hold: 0, lo0: 0.45, t1: T.streak, fin: 30, fo: 1.5 },
  fall: { r: 1, g: 1, b: 1, a: 1, life: 1, stag: 0, dx: 0, dy: 20, dz: 0, fall: 0.6, rr: 0, w: 1, len: 3, t1: T.mtail, spin: 0 },
  ring: { ...COL, life: 0.8, stag: 0, s0: 0.5, s1: 6, rj: 0.05, hj: 0, rr: 1, spin: 0, t1: T.ringsoft, lin: 0, fin: 30, fo: 1.4 },
  plane: { r: 1, g: 1, b: 1, a: 0.9, life: 1.5, size: 6, gin: 0.3, pa: 0.02, rot: 30, a0: 0, tile: 0, fin: 4, fout: 2.5 },
  column: { ...COL, life: 1, stag: 0, h: 8, w: 1, gin: 0.25, jit: 0.2, pulse: 0.15, t1: T.glow, lin: 0, fin: 20, fo: 2 },
};
DEF.shelld = DEF.shell; DEF.streakd = DEF.streak; DEF.falld = DEF.fall;

// ------------------------------------------------------------------ orçamento: partículas vivas por magia + teto do jogador
function room(h, now) {
  let n = 0, j = 0;
  for (const e of h.live) if (e[0] > now) { h.live[j++] = e; n += e[1]; }
  h.live.length = j; return h.cap - n;
}
/** reserva até `want` partículas com vida `life` (s); devolve quantas podem sair agora (0 = não emite). Usada também pela camada HQ (spellhq.E). */
export function tsmTake(h, want, life, min = 2) {
  if (!h?.live) return want;
  const now = system.currentTick;
  let n = Math.min(want, Math.floor(room(h, now)));
  if (n < Math.min(min, want)) { tsmStats.dropped += want; return 0; }
  if (h.c?.pid) { const got = liveBudget(h.c, now, n, life, 1); if (!got) { tsmStats.dropped += want; return 0; } n = got; }
  h.live.push([now + Math.ceil(life * 20), n]);
  const lv = h.cap - room(h, now); if (lv > (h.peak ?? 0)) h.peak = lv; if (lv > tsmStats.peak) tsmStats.peak = lv;
  return n;
}
/** uma chamada = várias partículas; n = contagem no FX alto (escala pelo nível de FX e corta pelo teto de vivas) */
function tE(h, pid, pos, vars, n = 1) {
  if (!h || !pos || h.k <= 0) return false;
  const max = TMAX[pid] ?? 1, life = Math.min(2, vars.life ?? DEF[pid].life);
  let want = max === 1 ? 1 : Math.min(max, Math.round(n * h.k));
  if (want < 1) return false;
  if (h.left !== undefined) { want = Math.min(want, h.left); if (want < 1) return false; }
  const got = tsmTake(h, want, life + (vars.stag ?? 0), max === 1 || n <= 1 ? 1 : 2); if (!got) return false;
  if (h.left !== undefined) h.left -= got;
  const ok = emitMany(h.c, "etheria:tsm_" + pid, pos, { ...DEF[pid], ...vars, count: got });
  if (ok) { tsmStats.calls++; tsmStats.parts += got; }
  return ok;
}
const S_ = (h, id, at, vol = 1, pitch = 1) => { try { snd(h.c, id, { at, vol, pitch }); } catch { /* ignore */ } };
/** plano de um anel inclinado: tilt (graus) em torno do eixo horizontal de ângulo yaw (graus) */
function ringPlane(tilt, yaw = 0) {
  const t = (tilt * Math.PI) / 180, y = (yaw * Math.PI) / 180, ax = V(Math.cos(y), 0, Math.sin(y)), q0 = V(-Math.sin(y), 0, Math.cos(y));
  const q = V(q0.x * Math.cos(t), Math.sin(t), q0.z * Math.cos(t)), n = V(-q0.x * Math.sin(t), Math.cos(t), -q0.z * Math.sin(t));
  return { px: ax.x, py: 0, pz: ax.z, qx: q.x, qy: q.y, qz: q.z, nx: n.x, ny: n.y, nz: n.z };
}
const yawOf = (d) => (Math.atan2(d?.z ?? 1, d?.x ?? 0) * 180) / Math.PI;
const BF = { t0: T.bflame0, nf: 4, fps: 12, rr: 0 };       // chama negra em flipbook, sempre de pé
const FIRE = { t0: T.fire0, nf: 2, fps: 10, rr: 0 };

// ------------------------------------------------------------------ peças reutilizáveis
/** pilar de chama negra: miolo preto (mistura normal) + borda roxa brilhante (aditiva) que sobe e gira */
function blackPillar(h, g, rad, H, n = 40, life = 1.3) {
  const P = h.F, S = h.S;
  tE(h, "shelld", g, { ...C2(P.sec, P.dark, 0.95), life, stag: 0.35, r0: rad, r1: rad * 0.45, b0: 90, b1: 90, sw: 120, rj: 0.35, rise: H / life, hj: 0.6, size: 1.0 * S, ys: 1.7, grow: -0.25, ...BF, fin: 12, fo: 1.6 }, n);
  tE(h, "shell", g, { ...C2(P.hot, P.main, 1), life: life * 0.9, stag: 0.35, r0: rad * 1.1, r1: rad * 0.5, b0: 90, b1: 90, sw: 140, rj: 0.3, rise: (H * 1.1) / life, hj: 0.5, size: 0.95 * S, ys: 1.7, grow: -0.3, ...BF, fo: 1.4 }, Math.round(n * 0.6));
  tE(h, "shell", g, { ...C2(P.main, P.sec, 0.55), life: life * 0.8, stag: 0.3, r0: rad * 0.6, r1: rad * 0.3, b0: 90, b1: 90, sw: 100, rise: (H * 0.8) / life, hj: 0.4, size: 0.8 * S, ys: 1.6, ...FIRE, fo: 1.3 }, Math.round(n * 0.25));   // brilho roxo por dentro (bloom)
}
function shockRing(h, g, R, col, t1 = T.ringsoft, life = 0.7, n = 2) {
  tE(h, "ring", up(g, 0.06), { ...C2(col[0], col[1], 0.9), life, stag: 0.18, s0: 0.6, s1: R * 2.2, t1, rj: 0.05, fo: 1.3 }, n);
}
function sparks(h, p, col, dist, n, o = {}) {
  tE(h, "streak", p, { ...C2(col[0], col[1]), life: 0.55, dist, fy: 0.7, up: 0.2, w: 0.07 * h.S, len: 0.9 * h.S, t1: T.streak, ...o }, n);
}
function flash(h, p, col, size, life = 0.25) {
  tE(h, "shell", p, { ...C2(col, col), life, r0: 0, r1: 0, rj: 0, size, grow: 0.8, t0: T.star, rr: 1, fo: 1.5, fin: 60 }, 2);
}
function skyCircle(h, p, size, col, life = 1.9, rot = 40, tile = TC.hellflare) {
  tE(h, "plane", p, { r: col[0], g: col[1], b: col[2], a: 0.95, life, size, gin: 0.45, rot, tile, fin: 6, fout: 2.2 });
}

// ------------------------------------------------------------------ ASSINATURAS (uma por magia do anime)
const P_BLACK = { hot: rgb(0.88, 0.6, 1), main: rgb(0.5, 0.12, 0.85), sec: rgb(0.16, 0.02, 0.28), dark: rgb(0.02, 0.005, 0.04), mark: rgb(0.03, 0.01, 0.05) };
const P_HELL = { hot: rgb(1, 0.82, 0.55), main: rgb(1, 0.2, 0.06), sec: rgb(0.6, 0.02, 0.03), dark: rgb(0.12, 0.02, 0.02), mark: rgb(0.12, 0.03, 0.02) };
const P_SPACE = { hot: rgb(1, 1, 1), main: rgb(0.78, 0.84, 1), sec: rgb(0.45, 0.3, 0.95), dark: rgb(0.02, 0.02, 0.05), mark: rgb(0.05, 0.03, 0.12) };
const P_GRAV = { hot: rgb(0.95, 0.85, 1), main: rgb(0.55, 0.25, 0.95), sec: rgb(0.25, 0.05, 0.5), dark: rgb(0.01, 0, 0.02), mark: rgb(0.03, 0.01, 0.05) };
const P_DSTORM = { hot: rgb(0.75, 1, 0.75), main: rgb(0.2, 0.7, 0.35), sec: rgb(0.05, 0.35, 0.18), dark: rgb(0.03, 0.1, 0.06), mark: rgb(0.02, 0.08, 0.04) };
const P_METEOR = { hot: rgb(1, 0.92, 0.6), main: rgb(1, 0.45, 0.08), sec: rgb(0.85, 0.15, 0.02), dark: rgb(0.14, 0.1, 0.08), mark: rgb(0.1, 0.07, 0.05) };
const P_HEAT = { hot: rgb(1, 0.95, 0.75), main: rgb(1, 0.58, 0.18), sec: rgb(1, 0.32, 0.08), dark: rgb(0.3, 0.2, 0.15), mark: rgb(0.16, 0.1, 0.06) };
const P_WATER = { hot: rgb(0.88, 0.97, 1), main: rgb(0.32, 0.68, 1), sec: rgb(0.1, 0.38, 0.9), dark: rgb(0.7, 0.85, 1) };
const P_SAKURA = { hot: rgb(1, 0.95, 0.97), main: rgb(1, 0.62, 0.8), sec: rgb(0.95, 0.4, 0.62), dark: rgb(0.9, 0.85, 0.88) };
const P_MIST = { hot: rgb(1, 1, 1), main: rgb(0.82, 0.92, 0.95), sec: rgb(0.6, 0.75, 0.8), dark: rgb(0.85, 0.9, 0.92) };
const P_HOLY = { hot: rgb(1, 1, 0.95), main: rgb(1, 0.88, 0.5), sec: rgb(1, 0.7, 0.25), dark: rgb(1, 0.95, 0.8) };
const P_LUNAR = { hot: rgb(1, 1, 1), main: rgb(0.8, 0.86, 1), sec: rgb(0.55, 0.62, 0.9), dark: rgb(0.85, 0.9, 1) };
const P_BARRIER = { hot: rgb(0.9, 1, 1), main: rgb(0.35, 0.85, 1), sec: rgb(0.2, 0.5, 1), dark: rgb(0.6, 0.85, 1) };
const P_SPIRIT = { hot: rgb(1, 0.95, 0.7), main: rgb(1, 0.55, 0.15), sec: rgb(1, 0.3, 0.05), dark: rgb(0.3, 0.15, 0.1) };
const P_DEMON = { hot: rgb(1, 0.6, 0.6), main: rgb(0.85, 0.08, 0.15), sec: rgb(0.35, 0.02, 0.2), dark: rgb(0.05, 0.01, 0.03) };
const P_DISINT = { hot: rgb(1, 1, 1), main: rgb(0.75, 0.95, 1), sec: rgb(0.45, 0.7, 1), dark: rgb(0.8, 0.9, 1) };

const blackFlame = {
  pal: P_BLACK,
  cast(h, feet, hand) {   // chama negra acende na palma e línguas negras brotam do círculo
    tE(h, "shelld", hand, { ...C2(h.F.sec, h.F.dark, 0.95), life: 0.9, r0: 0.12, r1: 0.3, b0: 0, b1: 180, sw: 200, rise: 0.4, size: 0.32, ys: 1.5, ...BF }, 10);
    tE(h, "shell", hand, { ...C2(h.F.hot, h.F.main), life: 0.8, r0: 0.15, r1: 0.35, b0: 0, b1: 180, sw: 220, rise: 0.5, size: 0.28, ys: 1.5, ...BF }, 8);
    blackPillar(h, up(feet, 0.05), 1.4 * h.S, 1.4, 14, 0.9);
  },
  rel(h, x, v, REL) {     // projétil genérico (paleta negra) + chama que CORRE pelo chão até o alvo (persegue)
    REL.fly(h, x, v);
    const n = 6, a = up(v.pos ?? x.from, 0.05), b = V(x.at.x, a.y, x.at.z);
    for (let i = 1; i <= n; i++) after(Math.max(1, Math.round((i / n) * x.Ts * 20)), () => blackPillar(h, lerpP(a, b, i / (n + 1)), 0.35 * h.S, 1.6, 6, 0.7));
  },
  imp(h, at, g, R) {      // pilar de chama negra que sobe do chão e envolve; borda roxa; fumaça negra
    S_(h, "mob.ghast.fireball", at, 0.9, 0.6); S_(h, "fire.ignite", at, 1, 0.7);
    blackPillar(h, g, R * 0.45, 3.8 + R * 0.4, 46, 1.5);
    tE(h, "column", g, { ...C2(h.F.main, h.F.sec, 0.55), life: 1.1, h: 5 + R * 0.6, w: R * 0.55, gin: 0.3, jit: 0.4, t1: T.fire0 }, 3);
    shockRing(h, g, R, [h.F.main, h.F.sec]);
    tE(h, "shelld", up(g, 0.4), { ...C2(h.F.dark, h.F.dark, 0.7), life: 1.8, stag: 0.4, r0: R * 0.3, r1: R * 0.8, b0: 0, b1: 90, rise: 1.1, size: 1.3 * h.S, grow: 0.6, t0: T.smoke, spin: 30 }, 12);
  },
  res(h, g, R) { tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.8, stag: 0.8, r0: R * 0.3, r1: R * 0.7, b0: 60, b1: 90, rise: 1.4, sw: 40, size: 0.12, t0: T.ember, fo: 1.2 }, 16); },
};

const hellFlare = {
  pal: P_HELL,
  cast(h, feet) {         // selo vermelho se acende no céu acima do conjurador
    skyCircle(h, up(feet, 6 + h.S), 3.2 * h.S, h.F.main, 1.2, 60);
    tE(h, "shell", up(feet, 6 + h.S), { ...C2(h.F.hot, h.F.main), life: 1.1, r0: 2.2 * h.S, r1: 0.3, b0: 90, b1: 90, sw: 260, rj: 0.1, size: 0.2, t0: T.ember, rr: 1 }, 16);
  },
  rel(h, x) {             // selo gigante sobre o alvo + esfera rubra que DESCE do selo e chega no instante do dano
    const g = x.at, top = up(g, 12);
    skyCircle(h, top, clamp(h.R * 2.4, 8, 20), h.F.main, Math.min(2, x.Ts + 1.2), 50);
    tE(h, "fall", g, { r: 1, g: 0.35, b: 0.12, a: 1, life: x.Ts + 0.05, dx: 0, dy: 12, dz: 0, fall: x.Ts, w: 1.6 * h.S, len: 3.2 * h.S, t1: T.mtail });
    tE(h, "fall", g, { r: 1, g: 0.85, b: 0.6, a: 1, life: x.Ts + 0.05, dx: 0, dy: 12, dz: 0, fall: x.Ts, w: 1.0 * h.S, len: 1.0 * h.S, t1: T.glow });
    tE(h, "column", g, { ...C2(h.F.hot, h.F.main, 0.5), life: x.Ts + 0.3, h: 12, w: 0.5, gin: x.Ts, jit: 0.1 }, 2);
  },
  imp(h, at, g, R) {      // explode em CÚPULA de chamas rubras com miolo negro que consome tudo dentro
    S_(h, "random.explode", at, 1, 0.65); S_(h, "mob.blaze.shoot", at, 1, 0.5);
    flash(h, up(g, 1), h.F.hot, 3 + R * 0.4, 0.3);
    tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.5, r0: 0.6, r1: R, b0: 0, b1: 92, sw: 30, rj: 0.06, size: 0.85 * h.S, ys: 1.3, ...FIRE, fo: 1.8 }, 90);
    tE(h, "shelld", g, { ...C2(h.F.sec, h.F.dark, 0.8), life: 1.6, stag: 0.2, r0: 0.4, r1: R * 0.82, b0: 0, b1: 90, sw: -20, rj: 0.1, size: 1.0 * h.S, ys: 1.4, ...BF, fo: 1.5 }, 40);
    shockRing(h, g, R, [h.F.hot, h.F.main], T.ringsoft, 0.8, 3);
    sparks(h, up(g, 0.5), [h.F.hot, h.F.main], R * 1.3, 40, { up: 0.5, fy: 0.5 });
  },
  res(h, g, R) {
    tE(h, "shelld", up(g, 0.3), { ...C2(h.F.dark, h.F.dark, 0.6), life: 2, stag: 0.5, r0: R * 0.4, r1: R * 0.9, b0: 30, b1: 90, rise: 1.2, size: 1.5 * h.S, grow: 0.5, t0: T.smoke, spin: 20 }, 12);
    tE(h, "shell", g, { ...C2(h.F.hot, h.F.sec), life: 1.8, stag: 0.6, r0: R * 0.2, r1: R * 0.9, b0: 80, b1: 90, rise: 1.2, size: 0.12, t0: T.ember }, 16);
  },
};

const darkFlare = {
  pal: { ...P_BLACK, main: rgb(0.42, 0.1, 0.9), hot: rgb(0.8, 0.65, 1) },
  cast(h, feet, hand) {   // esfera escura com anéis orbitando forma-se na mão
    tE(h, "shelld", hand, { ...C2([0.03, 0.01, 0.05], [0.03, 0.01, 0.05]), life: 0.8, r0: 0, r1: 0, rj: 0, size: 0.45, grow: 0.6, t0: T.voidorb }, 1);
    for (const tl of [20, 75]) tE(h, "shell", hand, { ...C2(h.F.hot, h.F.main), ...ringPlane(tl, rnd(0, 180)), life: 0.8, r0: 0.5, r1: 0.42, b0: 90, b1: 90, sw: 420, rj: 0.02, size: 0.09, t0: T.glow }, 12);
  },
  imp(h, at, g, R) {      // a esfera negra se expande engolindo a área; 3 anéis inclinados giram; colapsa em chama negra
    const c = up(at, 0.8);
    S_(h, "mob.wither.shoot", at, 1, 0.6); S_(h, "random.explode", at, 0.7, 0.8);
    tE(h, "shelld", c, { ...C2([0.02, 0, 0.04], [0.02, 0, 0.04], 0.95), life: 1.0, r0: 0, r1: 0, rj: 0, size: R * 0.9, grow: 0.5, t0: T.voidorb, fo: 4 }, 1);
    for (const [tl, yw] of [[15, 0], [65, 60], [65, 150]]) tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), ...ringPlane(tl, yw), life: 1.1, r0: R * 0.35, r1: R * 0.85, b0: 90, b1: 90, sw: 320, rj: 0.03, size: 0.18 * h.S, t0: T.glow, fo: 2 }, 34);
    after(16, () => { tE(h, "shelld", g, { ...C2(h.F.sec, h.F.dark, 0.9), life: 1.1, r0: R * 0.2, r1: R * 0.9, b0: 0, b1: 90, rj: 0.1, size: 0.8 * h.S, ys: 1.5, ...BF }, 30);
      tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.0, r0: R * 0.25, r1: R, b0: 0, b1: 90, rj: 0.1, size: 0.6 * h.S, ys: 1.5, ...BF }, 24);
      shockRing(h, g, R, [h.F.hot, h.F.main]); });
  },
  res: (h, g, R) => blackFlame.res(h, g, R),
};

const hellGate = {
  pal: { ...P_DEMON, main: rgb(0.75, 0.05, 0.25), hot: rgb(1, 0.55, 0.7) },
  imp(h, at, g, R) {      // portão no chão: selo infernal, borda de chamas negras subindo, fluxo puxando para o centro, olho de vazio
    S_(h, "mob.wither.spawn", at, 0.6, 1.4); S_(h, "portal.travel", at, 0.4, 0.6);
    tE(h, "plane", up(g, 0.08), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.95, life: 1.9, size: R * 2.2, gin: 0.35, rot: -70, tile: TC.hellflare, fin: 6, fout: 2 });
    blackPillar(h, g, R * 0.95, 2.6, 36, 1.4);
    tE(h, "streak", up(g, 0.6), { ...C2(h.F.hot, h.F.main), life: 0.7, stag: 0.6, rad0: R * 1.1, dist: -R, fy: 0.25, lin: 1, w: 0.08 * h.S, len: 1.4 * h.S, shrink: 0, fo: 0.8 }, 40);
    tE(h, "shelld", up(g, 0.1), { ...C2([0.02, 0, 0.03], [0.02, 0, 0.03], 0.9), life: 1.6, r0: 0, r1: 0, rj: 0, size: R * 0.5, grow: 0.4, t0: T.voidorb }, 1);
  },
  res: (h, g, R) => blackFlame.res(h, g, R),
};

const dimensionCut = {
  pal: P_SPACE,
  cast(h, feet, hand) { tE(h, "streak", hand, { ...C2(h.F.hot, h.F.main), life: 0.4, rad0: 1.6, dist: -1.6, lin: 1, w: 0.04, len: 0.6, fo: 0.8 }, 18); },
  rel(h, x) {             // 1) linha branca de luz racha o ar · 2) fendas negras se abrem ao longo da linha com estrelas dentro · 3) estilhaços · 4) fecha
    const L = { lx: x.at.x - x.from.x, ly: x.at.y - x.from.y, lz: x.at.z - x.from.z }, line = { ...L, kl: 1, spread: 0, hold: 1, lo0: 0, dist: 1, fy: 1, rad0: 0 };
    const n = clamp(Math.round(x.len * 2.2), 16, 70);
    S_(h, "random.glass", x.from, 0.7, 1.6);
    tE(h, "streak", x.from, { ...C2(h.F.hot, h.F.hot), ...line, life: 0.35, src: 0.02, w: 0.18 * h.S, len: 1.4, shrink: 0, t1: T.streak, fo: 3 }, n);
    after(2, () => {
      tE(h, "streakd", x.from, { ...C2([0.01, 0.01, 0.03], [0.01, 0.01, 0.03], 1), ...line, life: 0.9, src: 0.05, w: 0.55 * h.S, len: 1.6, shrink: 0, t1: T.rift, fin: 8, fo: 3 }, Math.round(n * 0.7));
      tE(h, "streak", x.from, { ...C2(h.F.hot, h.F.main), ...line, life: 1.0, src: 0.35, w: 0.38, len: 0.38, shrink: 0, t1: T.star, fo: 2 }, Math.round(n * 0.7));
      tE(h, "streak", x.from, { ...C2(h.F.hot, h.F.sec, 1), ...line, life: 1.0, src: 0.1, w: 0.3 * h.S, len: 1.3, shrink: 0, t1: T.crack, fo: 2 }, Math.round(n * 0.6));
      tE(h, "streak", x.from, { ...C2(h.F.main, h.F.sec, 0.5), ...line, life: 0.8, src: 0.05, w: 1.0 * h.S, len: 1.6, shrink: 0, t1: T.glow, fo: 2 }, Math.round(n * 0.4));   // halo da fenda
    });
    after(14, () => { S_(h, "random.glass", x.at, 0.8, 0.7); tE(h, "streak", lerpP(x.from, x.at, 0.5), { ...C2(h.F.hot, h.F.sec), life: 0.7, dist: Math.min(6, x.len * 0.3), fy: 0.8, w: 0.22, len: 0.3, t1: T.shard, fo: 1.2 }, 26); });
  },
  imp(h, at, g, R) { flash(h, at, h.F.hot, 1.6 * h.S, 0.2); sparks(h, at, [h.F.hot, h.F.main], R * 1.4, 18); },
  res(h, g, R) { tE(h, "shell", up(g, 0.6), { ...C2(h.F.hot, h.F.main), life: 1.2, r0: R * 0.2, r1: R * 0.8, b0: 0, b1: 180, size: 0.12, t0: T.star, rr: 1 }, 12); },
};

const gravCollapse = (big) => ({
  pal: P_GRAV,
  cast(h, feet) { tE(h, "plane", up(feet, 0.07), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.85, life: 1.1, size: 3.4 * h.S, gin: 0.3, rot: -180, tile: TC.gravity }); },
  imp(h, at, g, R) {      // buraco negro: esfera preta, disco de acreção girando, matéria puxada em espiral, IMPLOSÃO com anel branco
    const c = up(at, big ? 2.2 : 1.2), k = big ? 1 : 0.65;
    S_(h, "mob.warden.sonic_charge", at, 0.9, 0.6); S_(h, "portal.trigger", at, 0.5, 0.5);
    tE(h, "plane", up(g, 0.07), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.9, life: 1.9, size: R * 2, gin: 0.4, rot: -150, tile: TC.gravity });
    tE(h, "shelld", c, { ...C2([0.01, 0, 0.02], [0.01, 0, 0.02], 1), life: 1.0, r0: 0, r1: 0, rj: 0, size: (big ? 2.6 : 1.5) * h.S, grow: -0.2, t0: T.voidorb, fin: 20, fo: 6 }, 1);
    tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), ...ringPlane(12, 30), life: 1.0, r0: R * 0.55, r1: 0.9, b0: 90, b1: 90, sw: 380, rj: 0.15, size: 0.22 * h.S, t0: T.glow, lin: 1, fo: 0.8 }, Math.round(70 * k));
    tE(h, "streak", c, { ...C2(h.F.hot, h.F.main), life: 0.8, stag: 0.3, rad0: R, dist: -R * 0.95, fy: 0.5, lin: 1, w: 0.07 * h.S, len: 1.6, shrink: 0, fo: 0.7 }, Math.round(60 * k));
    tE(h, "shelld", g, { r: 0.35, g: 0.3, b: 0.3, r2: 0.2, g2: 0.15, b2: 0.2, a: 1, life: 1.0, r0: R * 0.9, r1: 0.3, b0: 70, b1: 90, sw: 260, lin: 1, rise: 1.6, size: 0.35 * h.S, t0: T.rock, rr: 1, spin: 300, fo: 0.6 }, Math.round(20 * k));
    after(19, () => {     // implosão: clarão, anel branco que se expande, poeira
      flash(h, c, h.F.hot, (big ? 4 : 2.5) * h.S, 0.3);
      shockRing(h, g, R * 1.1, [[1, 1, 1], h.F.main], T.ringsoft, 0.8, 3);
      tE(h, "ring", up(c, 0), { ...C2([1, 1, 1], h.F.hot), life: 0.5, s0: 0.5, s1: R * 1.6, t1: T.ringsoft, fo: 1.2 }, 1);
      sparks(h, c, [h.F.hot, h.F.main], R * 1.2, Math.round(40 * k), { fy: 0.3 });
    });
  },
  res(h, g, R) { tE(h, "shelld", g, { ...C2([0.25, 0.2, 0.3], [0.15, 0.12, 0.18], 0.55), life: 1.8, r0: R * 0.6, r1: R * 1.1, b0: 80, b1: 90, rise: 0.4, size: 1.4 * h.S, grow: 0.5, t0: T.smoke }, 12); },
});

const deathStorm = {
  pal: P_DSTORM,
  cast(h, feet) { tE(h, "shell", feet, { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 2.5 * h.S, r1: 1, b0: 90, b1: 90, sw: 500, rise: 1.6, size: 0.6, t0: T.windblade, rr: 1, spin: 600 }, 20); },
  imp(h, at, g, R) {      // tempestade de lâminas de vento verde-escuras: nuvem negra, vórtice de lâminas, cortes aleatórios, repete em pulsos
    S_(h, "mob.wither.spawn", at, 0.5, 1.6); S_(h, "item.trident.riptide_3", at, 1, 0.6);
    tE(h, "shelld", up(g, 7 + R * 0.2), { ...C2(h.F.dark, [0.01, 0.02, 0.015], 0.85), life: 2, stag: 0.4, r0: R * 0.3, r1: R, b0: 70, b1: 95, sw: 50, size: 3 * h.S, grow: 0.4, t0: T.smoke, spin: 20 }, 24);
    const pulse = (k) => {
      tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.3, r0: R * 0.85, r1: R * 0.35, b0: 90, b1: 90, sw: 520, rj: 0.25, rise: 3.5, hj: 2.5, size: 0.75 * h.S, t0: T.windblade, rr: 1, spin: 700, fo: 1.6 }, 60 * k);
      tE(h, "shell", up(g, 1), { ...C2(h.F.hot, h.F.sec), life: 0.35, stag: 0.8, r0: R * 0.2, r1: R * 0.9, b0: 40, b1: 100, size: 1.5 * h.S, t0: T.slash, rr: 1, fo: 2, fin: 60 }, 14 * k);
      tE(h, "streak", up(g, 1.2), { ...C2(h.F.hot, h.F.main), life: 0.5, stag: 0.6, rad0: R * 0.2, dist: R * 0.9, fy: 0.25, w: 0.05 * h.S, len: 1.6 * h.S, fo: 1.2 }, 26 * k);
    };
    pulse(1); after(26, () => pulse(0.7)); after(52, () => pulse(0.5));
  },
  res(h, g, R) { tE(h, "shelld", g, { ...C2(h.F.dark, h.F.dark, 0.5), life: 1.8, r0: R * 0.4, r1: R, b0: 80, b1: 90, rise: 0.6, sw: 120, size: 1.4 * h.S, t0: T.smoke }, 10); },
};

const blackThunder = {
  pal: { hot: rgb(0.92, 0.85, 1), main: rgb(0.55, 0.22, 1), sec: rgb(0.2, 0.04, 0.45), dark: rgb(0.03, 0.02, 0.06) },
  keepImp: true,          // mantém os raios em zigue-zague da camada HQ (paleta negra) e soma a nuvem negra de Veldora
  imp(h, at, g, R) {
    tE(h, "shelld", up(g, 10 + h.tier * 2), { ...C2(h.F.dark, [0.01, 0.01, 0.02], 0.9), life: 2, stag: 0.3, r0: R * 0.3, r1: R * 0.9, b0: 70, b1: 95, sw: 40, size: 3 * h.S, grow: 0.3, t0: T.smoke }, 20);
    tE(h, "shell", up(g, 10 + h.tier * 2), { ...C2(h.F.hot, h.F.main, 0.8), life: 0.25, stag: 1.4, r0: R * 0.2, r1: R * 0.6, b0: 80, b1: 95, size: 2.5 * h.S, t0: T.glow }, 8);
  },
};

const blackLightning = {
  pal: { hot: rgb(0.92, 0.85, 1), main: rgb(0.55, 0.22, 1), sec: rgb(0.2, 0.04, 0.45), dark: rgb(0.03, 0.02, 0.06) },
  rel(h, x, v, REL) {     // raio negro de Veldora: núcleo PRETO com contorno violeta (não um raio amarelo)
    REL.beam(h, x, v);
    tE(h, "streakd", x.from, { ...C2([0.02, 0.01, 0.04], [0.02, 0.01, 0.04], 1), lx: x.at.x - x.from.x, ly: x.at.y - x.from.y, lz: x.at.z - x.from.z, kl: 1, spread: 0, hold: 1, lo0: 0, dist: 1, life: 0.35, src: 0.08, w: 0.35, len: 1.6, shrink: 0, t1: T.streak, fin: 40, fo: 2 }, clamp(Math.round(x.len * 1.6), 12, 60));
  },
};

const meteorRain = {
  pal: P_METEOR,
  cast(h, feet) { skyCircle(h, up(feet, 7), 3.6 * h.S, h.F.main, 1.3, 50, TC.hellflare); },
  rel(h, x) {             // selo laranja no céu sobre a área; meteoros (rocha + cauda de fogo) caem inclinados em sequência e explodem um a um
    const g = x.at, R = h.R, d = x.dir, sl = V(-(d.x || 0) * 10, 22, -(d.z || 0) * 10);
    skyCircle(h, up(g, 21), clamp(R * 2.2, 9, 22), h.F.main, 2, 35, TC.hellflare);
    S_(h, "mob.ghast.fireball", g, 0.8, 0.5);
    const n = h.lo ? 4 : h.c.lv === "medium" ? 6 : 9, fallT = 0.75;
    for (let i = 0; i < n; i++) {
      const t0 = Math.max(0, Math.round(x.Ts * 20 - fallT * 20 + i * 4)), q = i === 0 ? V(g.x, g.y, g.z) : V(g.x + rnd(-R, R) * 0.8, g.y, g.z + rnd(-R, R) * 0.8), big = i === 0 ? 1.5 : rnd(0.8, 1.15);
      after(Math.max(1, t0), () => {
        tE(h, "fall", q, { r: 1, g: 0.6, b: 0.2, a: 1, life: fallT + 0.05, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, w: 1.3 * big * h.S, len: 4.5 * big * h.S, t1: T.mtail });
        tE(h, "falld", q, { r: 1, g: 1, b: 1, a: 1, life: fallT + 0.05, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, w: 0.95 * big * h.S, spin: 400, t1: T.rock });
      });
      if (i > 0) after(Math.max(1, t0) + Math.round(fallT * 20), () => meteorHit(h, q, 2.2 * big));
    }
  },
  imp(h, at, g, R) { S_(h, "random.explode", at, 1, 0.7); meteorHit(h, g, Math.max(3, R * 0.5)); shockRing(h, g, R, [h.F.hot, h.F.main], T.ringsoft, 0.8, 2); },
  res(h, g, R) { tE(h, "shelld", g, { ...C2(h.F.dark, h.F.dark, 0.6), life: 2, stag: 0.8, r0: R * 0.3, r1: R, b0: 60, b1: 90, rise: 1.3, size: 1.6 * h.S, grow: 0.6, t0: T.smoke }, 14); },
};
function meteorHit(h, g, r) {
  S_(h, "random.explode", g, 0.6, rnd(0.8, 1.1));
  flash(h, up(g, 0.6), h.F.hot, 1.4 * r * 0.6, 0.22);
  tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 0.3, r1: r, b0: 0, b1: 90, rj: 0.2, size: 0.6 * h.S, ys: 1.3, ...FIRE }, 16);
  tE(h, "ring", up(g, 0.06), { ...C2(h.F.hot, h.F.main, 0.85), life: 0.5, s0: 0.4, s1: r * 2.2, t1: T.ringsoft }, 1);
  tE(h, "shelld", g, { r: 0.4, g: 0.3, b: 0.25, r2: 0.25, g2: 0.2, b2: 0.15, a: 1, life: 0.9, r0: 0.2, r1: r * 0.9, b0: 10, b1: 70, lin: 0, rise: -2, size: 0.22 * h.S, t0: T.rock, rr: 1, spin: 300, fo: 3 }, 8);
}

const heatWave = {
  pal: P_HEAT,
  cast(h, feet) { tE(h, "ring", up(feet, 0.07), { ...C2(h.F.hot, h.F.main, 0.6), life: 0.9, stag: 0.4, s0: 1, s1: 3.5 * h.S, t1: T.heatring }, 3); },
  rel(h, x, v) {          // ondas de calor CONCÊNTRICAS em leque: ar tremulando laranja, sem labareda; brasas e chão aquecido
    const ex = h.sk.exec, range = ex.range ?? 9, ang = ex.angle ?? 100, yaw = yawOf(x.dir), o = up(v.pos ?? x.from, 0.9);
    S_(h, "mob.blaze.breathe", o, 1, 0.6);
    for (let i = 0; i < 4; i++) after(i * 3, () => {
      tE(h, "shell", o, { ...C2(h.F.hot, h.F.sec, 0.85), life: 0.65, r0: 0.6, r1: range, b0: 75, b1: 105, a0: yaw - ang / 2, span: ang, lin: 1, rj: 0.03, size: 0.55 * h.S, t0: T.glow, fo: 1.4 }, 34);
      tE(h, "shell", o, { ...C2(h.F.hot, h.F.main, 0.55), life: 0.7, r0: 0.4, r1: range * 0.95, b0: 85, b1: 95, a0: yaw - ang / 2, span: ang, lin: 1, size: 0.9 * h.S, ys: 0.35, t0: T.heatring, rr: 0, fo: 1.2 }, 14);
    });
    tE(h, "streak", o, { ...C2(h.F.hot, h.F.main), life: 0.8, lx: x.dir.x, ly: 0.15, lz: x.dir.z, kl: 0.8, spread: 0.6, dist: range, w: 0.05, len: 0.5, t1: T.ember, fo: 1.2 }, 36);
    tE(h, "ring", up(v.pos ?? x.from, 0.06), { ...C2(h.F.main, h.F.sec, 0.45), life: 1.1, stag: 0.5, s0: 1, s1: range * 2, t1: T.heatring }, 4);
  },
  imp(h, at, g, R) { tE(h, "shell", g, { ...C2(h.F.hot, h.F.sec), life: 1, stag: 0.3, r0: R * 0.5, r1: R, b0: 85, b1: 90, rise: 1.8, size: 0.45 * h.S, ys: 1.4, ...FIRE }, 14); },
  res(h, g, R) { tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.6, r0: R * 0.3, r1: R, b0: 80, b1: 90, rise: 1.2, size: 0.1, t0: T.ember }, 12); },
};

const waterPrison = {
  pal: P_WATER,
  cast(h, feet, hand) { tE(h, "shell", hand, { ...C2(h.F.hot, h.F.main), life: 0.8, r0: 0.7, r1: 0.25, b0: 0, b1: 180, sw: 300, size: 0.14, t0: T.drop, rr: 1 }, 14); },
  imp(h, at, g, R) {      // esfera d'água fecha em volta do alvo: película com cáusticas, bolhas subindo por dentro, estoura em respingos no fim
    const c = up(at, Math.min(R, 1.6));
    S_(h, "random.splash", at, 1, 0.7); S_(h, "bucket.fill_water", at, 0.8, 0.8);
    tE(h, "shell", c, { ...C2(h.F.hot, h.F.main, 0.75), life: 2, r0: 0.4, r1: R * 0.85, b0: 0, b1: 180, sw: 25, rj: 0.04, size: 1.0 * h.S, t0: T.sheen, rr: 1, spin: 20, fin: 6, fo: 4 }, 46);
    tE(h, "shell", c, { ...C2(h.F.hot, h.F.main, 0.5), life: 2, r0: R * 0.5, r1: R * 0.86, b0: 0, b1: 180, sw: -40, size: 0.25, t0: T.glow, fo: 4 }, 20);
    tE(h, "shell", up(c, -R * 0.6), { ...C2(h.F.hot, h.F.main), life: 1.6, stag: 1.2, r0: 0.1, r1: R * 0.55, b0: 80, b1: 100, rise: 1.4, size: 0.18 * h.S, t0: T.bubble, rr: 1, fo: 3 }, 24);
    after(36, () => { S_(h, "random.splash", at, 1, 1.2); tE(h, "streak", c, { ...C2(h.F.hot, h.F.main), life: 0.7, rad0: R * 0.8, dist: R * 0.8, fy: 0.6, up: 0.4, w: 0.12 * h.S, len: 0.4, t1: T.drop, fo: 1.5 }, 36); shockRing(h, g, R, [h.F.hot, h.F.main]); });
  },
};

const mistSword = {
  pal: P_MIST,
  rel(h, x, v) {          // estilo de Hakurou: o golpe some na névoa; 5 cortes finos aparecem dentro dela em sequência
    const ex = h.sk.exec, reach = ex.range ?? 5.5, ang = ex.angle ?? 110, yaw = yawOf(x.dir), c = up(v.pos ?? x.from, 1.15);
    S_(h, "mob.player.attack.sweep", c, 1, 0.75);
    tE(h, "shelld", c, { ...C2(h.F.main, h.F.dark, 0.55), life: 1.2, r0: reach * 0.3, r1: reach * 0.85, b0: 70, b1: 110, a0: yaw - ang / 2, span: ang, sw: 30, size: 1.6 * h.S, grow: 0.6, t0: T.smoke, rr: 1, fo: 1.5 }, 22);
    for (let i = 0; i < 5; i++) after(2 + i * 2, () => {
      const a = ((yaw + rnd(-ang / 2, ang / 2)) * Math.PI) / 180, r = rnd(reach * 0.35, reach * 0.85), p = V(c.x + Math.cos(a) * r, c.y + rnd(-0.6, 0.6), c.z + Math.sin(a) * r);
      tE(h, "shell", p, { ...C2(h.F.hot, h.F.main), life: 0.28, r0: 0, r1: 0, rj: 0, size: 1.8 * h.S, t0: T.slash, rr: 1, fin: 60, fo: 2 }, 2);
      sparks(h, p, [h.F.hot, h.F.main], 1.4, 6, { fy: 0.4 });
    });
  },
};

const sakura = {
  pal: P_SAKURA,
  cast(h, feet) { tE(h, "shell", feet, { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 2.2, r1: 0.6, b0: 60, b1: 95, sw: 220, rise: 1.2, size: 0.2, t0: T.petal, nf: 2, fps: 6, rr: 1, spin: 240 }, 20); },
  rel(h, x, v) { sakura.burst(h, v.pos ?? x.pos); },
  burst(h, p) {           // Sakura de Hakurou: tempestade de cortes com pétalas de cerejeira girando ao redor
    const R = h.R, c = up(p, 1);
    S_(h, "mob.player.attack.sweep", c, 1, 1.2); after(3, () => S_(h, "mob.player.attack.sweep", c, 0.9, 1.4));
    tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), life: 1.3, r0: 0.6, r1: R, b0: 35, b1: 115, sw: 160, rj: 0.2, rise: 0.4, size: 0.24 * h.S, t0: T.petal, nf: 2, fps: 7, rr: 1, spin: 260, fo: 1.6 }, 80);
    tE(h, "shell", c, { ...C2(h.F.hot, h.F.hot), life: 0.3, stag: 0.55, r0: R * 0.3, r1: R * 0.85, b0: 50, b1: 110, size: 1.7 * h.S, t0: T.slash, rr: 1, fin: 60, fo: 2 }, 14);
    tE(h, "streak", c, { ...C2(h.F.hot, h.F.main), life: 0.35, stag: 0.5, rad0: R * 0.2, dist: R * 0.9, fy: 0.3, w: 0.05 * h.S, len: 2.0 * h.S, fo: 1.5 }, 24);
    tE(h, "ring", up(p, 0.06), { ...C2(h.F.hot, h.F.main, 0.7), life: 0.6, s0: 0.5, s1: R * 2.1, t1: T.ringsoft }, 1);
  },
  imp() { /* o burst já é o impacto (aoe ao redor) */ },
  res(h, g, R) { tE(h, "shell", up(g, 2.4), { ...C2(h.F.hot, h.F.main), life: 2, stag: 0.6, r0: R * 0.3, r1: R, b0: 80, b1: 95, rise: -0.9, sw: 40, size: 0.2 * h.S, t0: T.petal, nf: 2, fps: 4, rr: 1, spin: 120 }, 26); },
};

const disintegration = {
  pal: P_DISINT,
  imp(h, at, g, R) {      // o alvo é envolto por uma esfera de luz que o desfaz em partículas que sobem (dissolução da matéria)
    const c = up(at, 0.9);
    S_(h, "beacon.deactivate", at, 1, 1.4); S_(h, "random.glass", at, 0.6, 0.6);
    tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), life: 1.0, r0: R * 0.8, r1: R * 0.25, b0: 0, b1: 180, sw: 90, size: 0.3 * h.S, t0: T.glow, fo: 1.2 }, 50);
    tE(h, "column", g, { ...C2(h.F.hot, h.F.main, 0.7), life: 1.1, h: 9, w: R * 0.5, gin: 0.3, jit: 0.2 }, 3);
    tE(h, "shell", g, { ...C2(h.F.hot, h.F.sec), life: 1.6, stag: 0.6, r0: R * 0.2, r1: R * 0.6, b0: 0, b1: 90, rise: 3.2, size: 0.16 * h.S, t0: T.shard, rr: 1, spin: 200, fo: 1.5 }, 46);
  },
};

const megiddo = {
  pal: P_HOLY,
  keepImp: true,
  imp(h, at, g, R) {      // Megiddo (Rimuru): gotas-lente no céu concentram a luz do sol em AGULHAS finas que perfuram o alvo
    tE(h, "shell", up(g, 16), { ...C2(h.F.hot, P_WATER.main, 0.8), life: 1.5, r0: R * 0.6, r1: R * 0.9, b0: 80, b1: 100, sw: 20, size: 0.4, t0: T.drop, rr: 1 }, 18);
    for (let i = 0; i < 6; i++) after(i * 2, () => { const q = V(g.x + rnd(-R, R) * 0.5, g.y, g.z + rnd(-R, R) * 0.5);
      tE(h, "fall", q, { r: 1, g: 1, b: 0.9, a: 1, life: 0.2, dx: rnd(-3, 3), dy: 16, dz: rnd(-3, 3), fall: 0.12, w: 0.22, len: 8, t1: T.streak });
      flash(h, up(q, 0.2), h.F.hot, 1.2, 0.18); });
  },
};
const worldEnd = {
  pal: { ...P_GRAV, main: rgb(0.45, 0.2, 0.95) },
  keepImp: true,
  imp(h, at, g, R) {      // esfera do vazio desaba do céu e engole a área
    tE(h, "falld", g, { r: 0.02, g: 0, b: 0.04, a: 1, life: 0.55, dx: 0, dy: 16, dz: 0, fall: 0.5, w: Math.min(R, 9), t1: T.voidorb, spin: 0 });
    after(10, () => tE(h, "shelld", up(g, 1), { ...C2([0.02, 0, 0.04], [0.02, 0, 0.04], 1), life: 1.4, r0: 0, r1: 0, rj: 0, size: Math.min(R * 1.2, 16), grow: 0.3, t0: T.voidorb, fo: 4 }, 1));
  },
};
const dragoNova = {
  pal: { hot: rgb(1, 0.95, 0.85), main: rgb(1, 0.55, 0.25), sec: rgb(0.85, 0.2, 0.3), dark: rgb(0.1, 0.04, 0.06) },
  keepImp: true,
  imp(h, at, g, R) { for (const [tl, yw] of [[0, 0], [60, 30], [60, 120]]) tE(h, "shell", up(g, 1.5), { ...C2(h.F.hot, h.F.main), ...ringPlane(tl, yw), life: 1.0, r0: 1, r1: R * 0.8, b0: 90, b1: 90, sw: 90, size: 0.3 * h.S, t0: T.glow }, 40); },
};

// ---------------------------------------------------------- magias sem dano (barreira, invocação, teleporte): conj + ativação
const multiBarrier = {
  pal: P_BARRIER,
  cast(h, feet) { tE(h, "plane", up(feet, 0.07), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.9, life: 1.2, size: 4.4, gin: 0.35, rot: 30, tile: TC.hexwall }); },
  act(h, v) {             // Barreira Múltipla: 3 camadas hexagonais CONCÊNTRICAS se fecham em sequência ao redor do usuário; pulsa de novo depois
    const p = v.pos;
    S_(h, "beacon.activate", p, 1, 1.3);
    const layer = (k, i) => tE(h, "shell", up(p, 0.9), { ...C2(i ? h.F.main : h.F.hot, h.F.sec, 0.75 - i * 0.12), life: 2, r0: 3.2 + i * 0.6, r1: 1.5 + i * 0.55, b0: 0, b1: 92, sw: 12 * (i % 2 ? -1 : 1), rj: 0.01, size: 0.34, t0: T.hex, rr: 0, fo: 3 }, Math.round((26 + i * 8) * k));
    for (let i = 0; i < 3; i++) after(i * 3, () => { layer(1, i); S_(h, "block.amethyst_block.chime", p, 0.7, 1 + i * 0.2); });
    for (const t of [60, 140]) after(t, () => { layer(0.4, 0); layer(0.4, 2); });
    tE(h, "ring", up(p, 0.07), { ...C2(h.F.hot, h.F.main, 0.8), life: 1.1, stag: 0.4, s0: 4, s1: 1.8, t1: T.hex, rr: 0 }, 3);
  },
};
const holyWall = {
  pal: P_HOLY,
  cast(h, feet) { tE(h, "plane", up(feet, 0.07), { r: 1, g: 0.85, b: 0.45, a: 0.9, life: 1.2, size: 4.4, gin: 0.35, rot: -30, tile: TC.hexwall }); },
  act(h, v) {             // Muralha Sagrada: anel de colunas de luz dourada sobe ao redor + véu de favo luminoso
    const p = v.pos; S_(h, "beacon.power_select", p, 1, 1.2);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; tE(h, "column", V(p.x + Math.cos(a) * 2, p.y, p.z + Math.sin(a) * 2), { ...C2(h.F.hot, h.F.main, 0.8), life: 1.5, h: 4.5, w: 0.45, gin: 0.25, jit: 0.05 }, 1); }
    tE(h, "shell", up(p, 0.2), { ...C2(h.F.hot, h.F.main, 0.6), life: 1.8, r0: 2, r1: 2, b0: 85, b1: 95, rise: 1.4, hj: 2, sw: 30, size: 0.55, t0: T.hexcell, rr: 0, fo: 2 }, 30);
    tE(h, "shell", up(p, 1), { ...C2(h.F.hot, h.F.hot), life: 1.2, r0: 0, r1: 0, rj: 0, size: 2.2, t0: T.rays, rr: 1, spin: 40 }, 1);
  },
};
const lunarBarrier = {
  pal: P_LUNAR,
  act(h, v) {             // Barreira Lunar (Hinata): luas crescentes prateadas orbitam e um halo de luar envolve a usuária
    const p = v.pos; S_(h, "beacon.activate", p, 0.8, 1.6); S_(h, "block.amethyst_block.resonate", p, 0.8, 1.5);
    for (const [tl, yw] of [[10, 0], [70, 45], [70, 135]]) tE(h, "shell", up(p, 1), { ...C2(h.F.hot, h.F.main), ...ringPlane(tl, yw), life: 2, r0: 1.6, r1: 1.5, b0: 90, b1: 90, sw: 200, rj: 0.02, size: 0.35, t0: T.moon, rr: 1, spin: 200, fo: 3 }, 8);
    tE(h, "shell", up(p, 1), { ...C2(h.F.hot, h.F.main, 0.6), life: 1.8, r0: 1.8, r1: 1.7, b0: 0, b1: 180, sw: 30, size: 0.12, t0: T.star, rr: 1 }, 40);
    tE(h, "ring", up(p, 0.07), { ...C2(h.F.hot, h.F.main, 0.8), life: 1.2, stag: 0.5, s0: 0.5, s1: 4, t1: T.ringsoft }, 2);
  },
};
const spiritSummon = {
  pal: P_SPIRIT,
  cast(h, feet) {         // Invocação Espiritual (Shizu/Ifrit): círculo elemental acende, orbes espirituais giram e sobem
    tE(h, "plane", up(feet, 0.07), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.95, life: 1.6, size: 4.2, gin: 0.4, rot: 40, tile: TC.summon });
    tE(h, "shell", up(feet, 0.4), { ...C2(h.F.hot, h.F.main), life: 1.5, r0: 2, r1: 1.2, b0: 90, b1: 90, sw: 160, rise: 0.9, size: 0.45, t0: T.spirit, rr: 0, fo: 2 }, 8);
  },
  act(h, v) {
    const at = v.at ?? v.pos; S_(h, "mob.blaze.breathe", at, 1, 0.8); S_(h, "mob.evocation_illager.cast_spell", at, 0.8, 1);
    tE(h, "column", at, { ...C2(h.F.hot, h.F.main, 0.85), life: 1.0, h: 6, w: 0.9, gin: 0.2, jit: 0.2, t1: T.fire0 }, 3);
    tE(h, "shell", up(at, 1), { ...C2(h.F.hot, h.F.main), life: 1.2, r0: 0.3, r1: 2.2, b0: 0, b1: 120, sw: 90, size: 0.4, t0: T.spirit, rr: 0 }, 10);
    sparks(h, up(at, 1), [h.F.hot, h.F.main], 3, 24, { t1: T.ember });
  },
};
const summonDemons = {
  pal: P_DEMON,
  cast(h, feet) {         // círculo de invocação carmesim, chamas negras na borda, fumaça subindo
    tE(h, "plane", up(feet, 0.07), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.95, life: 1.7, size: 4.6, gin: 0.4, rot: -40, tile: TC.summon });
    blackPillar(h, up(feet, 0.05), 2.2, 1.6, 16, 1.0);
  },
  act(h, v) {
    const at = v.at ?? v.pos; S_(h, "mob.evocation_illager.prepare_summon", at, 1, 0.7); S_(h, "mob.wither.ambient", at, 0.5, 1.4);
    tE(h, "shelld", at, { ...C2(h.F.sec, h.F.dark, 0.85), life: 1.4, r0: 0.4, r1: 2.4, b0: 0, b1: 90, rise: 1.4, size: 1.3, grow: 0.5, t0: T.smoke }, 14);
    tE(h, "streak", up(at, 0.3), { ...C2(h.F.hot, h.F.main), life: 0.7, dist: 3, fy: 0.3, up: 0.8, w: 0.07, len: 1.0, t1: T.ember }, 26);
  },
};
const spatial = (long) => ({
  pal: P_SPACE, keepChoreo: true,   // mantém o círculo espacial da coreografia de teleporte (spellstages.makeTeleport) e soma estilhaços/fenda
  cast(h, feet) { tE(h, "streak", up(feet, 1), { ...C2(h.F.hot, h.F.main), life: 0.5, rad0: long ? 2.6 : 1.6, dist: long ? -2.6 : -1.6, lin: 1, w: 0.05, len: 0.5, t1: T.shard, fo: 0.8 }, long ? 22 : 12); },
  act(h, v) {             // Movimento Espacial: o corpo se desfaz em estilhaços/estrelas e reaparece num lampejo com uma fissura do espaço
    const a = up(v.from ?? v.pos, 0.2), b = up(v.at ?? v.to ?? v.pos, 0.2);
    S_(h, "mob.endermen.portal", b, 1, long ? 0.7 : 1.3);
    tE(h, "streak", up(a, 1), { ...C2(h.F.hot, h.F.main), life: 0.5, dist: 1.6, fy: 1, w: 0.22, len: 0.25, t1: T.shard, fo: 1.2 }, long ? 24 : 14);
    tE(h, "streak", up(b, 1), { ...C2(h.F.hot, h.F.main), life: 0.35, rad0: 1.8, dist: -1.8, lin: 1, w: 0.2, len: 0.2, t1: T.star, fo: 0.8 }, long ? 24 : 14);
    tE(h, "streakd", up(b, 1), { ...C2([0.01, 0.01, 0.03], [0.01, 0.01, 0.03], 1), life: 0.45, lx: 0, ly: 1, lz: 0, kl: 1, spread: 0, hold: 1, lo0: 0, dist: 0.01, rad0: -1, src: 0.02, w: 0.5, len: 2.4, shrink: 0, t1: T.rift, fin: 40, fo: 3 }, 2);
    flash(h, up(b, 1), h.F.hot, long ? 2.4 : 1.6, 0.2);
    if (long) tE(h, "ring", up(b, 0.06), { ...C2(h.F.hot, h.F.sec, 0.8), life: 0.6, s0: 0.5, s1: 5, t1: T.ringsoft }, 2);
  },
});

export const SIG = {
  black_flame: blackFlame, hellflame: hellFlare, hell_flare: hellFlare, dark_flare: darkFlare, hell_gate: hellGate,
  dimension_cut: dimensionCut, gravity_collapse: gravCollapse(true), gravity_manip: gravCollapse(false),
  death_storm: deathStorm, black_thunder: blackThunder, black_lightning: blackLightning,
  meteor_rain: meteorRain, heat_wave: heatWave, water_prison: waterPrison, mist_sword: mistSword, sakura, disintegration,
  megiddo, world_end: worldEnd, drago_nova: dragoNova,
  multi_barrier: multiBarrier, holy_wall: holyWall, lunar_barrier: lunarBarrier, spirit_summon: spiritSummon, summon_demons: summonDemons,
  spatial_move: spatial(false), space_travel: spatial(true),
};
export const sigOf = (sk) => SIG[sk?.id] ?? null;
export const hasSig = (sk) => !!SIG[sk?.id];
/** a coreografia antiga (partículas avulsas) sai? (as de teleporte ficam: o círculo espacial delas é a conjuração) */
export const leanOf = (sk) => !!SIG[sk?.id] && !SIG[sk.id].keepChoreo;

// ------------------------------------------------------------------ ligação com a camada HQ (spellhq.js) e com as magias sem dano
/** prende a assinatura ao contexto HQ: paleta da magia, teto de vivas e contagem pelo nível de FX */
export function attachSig(h) {
  const sig = sigOf(h?.sk); if (!sig) return h;
  h.sig = sig; h.F = { ...h.F, ...(sig.pal ?? {}) }; h.live = []; h.cap = LCAP[h.c.lv] ?? 115; h.peak = 0;
  if (h.c?.p?.id && !h.c.pid) h.c.pid = h.c.p.id;
  tsmStats.casts++;
  return h;
}
/** contexto próprio para magias SEM camada HQ (barreiras, invocações, teleporte) */
export function tsmCtx(c, sk, ml = 0) {
  const sig = sigOf(sk); if (!sig || !c || c.k <= 0) return null;
  const k = LK[c.lv] ?? 1; if (k <= 0) return null;
  const fam = famOf(sk), tier = tierOf(sk);
  if (c.p?.id && !c.pid) c.pid = c.p.id;
  tsmStats.casts++;
  return { c, sk, sig, fam, tier, F: { ...(FAMS[fam] ?? FAMS.arcane), ...(sig.pal ?? {}) }, S: SIZE[tier] * (1 + 0.035 * clamp(ml, 0, 10)), R: Math.max(1.4, sk.exec?.radius ?? 2.5),
    k, D: k, lo: c.lv === "low", ml, live: [], cap: LCAP[c.lv] ?? 115, peak: 0 };
}
export function tsmCast(h, feet, hand, dur = 0.35, dir) { try { h?.sig?.cast?.(h, feet, hand ?? up(feet, 1.3), dur, dir); } catch { /* efeitos nunca derrubam a habilidade */ } }
export function tsmAct(h, v) { try { h?.sig?.act?.(h, v); } catch { /* ignore */ } }
