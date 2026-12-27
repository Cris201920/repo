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
import { TS } from "../data/tsm_grand.gen.js";
import { FAMS, famOf } from "../data/spellhq.js";
import { tierOf } from "../data/tiers.js";
import { grandK } from "../data/grandscale.js";

export const tsmStats = { casts: 0, calls: 0, parts: 0, dropped: 0, peak: 0 };
const LCAP = { extreme: 430, ultra: 430, high: 430, medium: 240, low: 110, off: 0 };   // ~450 medidos no spellbench (folga para a vida estimada)
const GCAP = { extreme: 560, ultra: 560, high: 560, medium: 300, low: 130, off: 0 };   // 8.28: magias em GRANDE ESCALA (meta ~600/320/140): menos detalhe, mesmo tamanho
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
  shell: { ...COL, ...PLANE, life: 1, stag: 0, r0: 1, r1: 2, b0: 0, b1: 90, a0: 0, span: 360, sw: 0, rj: 0.1, lin: 0, rise: 0, hj: 0, size: 0.3, ys: 1, grow: 0, spin: 0, rr: 1, t0: T.glow, nf: 1, fps: 8, bud: 1, fin: 10, fo: 2 },
  streak: { ...COL, life: 0.6, stag: 0, rad0: 0, dist: 4, fy: 1, up: 0, kl: 0, spread: 0.2, lx: 0, ly: 1, lz: 0, src: 0, lin: 0, w: 0.08, len: 1, shrink: 1, hold: 0, lo0: 0.45, t1: T.streak, nf: 1, fps: 8, fin: 30, fo: 1.5 },
  fall: { r: 1, g: 1, b: 1, a: 1, life: 1, stag: 0, dx: 0, dy: 20, dz: 0, fall: 0.6, rr: 0, w: 1, len: 3, t1: T.mtail, spin: 0, nf: 1, fps: 8 },
  ring: { ...COL, life: 0.8, stag: 0, s0: 0.5, s1: 6, rj: 0.05, hj: 0, rr: 1, spin: 0, t1: T.ringsoft, nf: 1, fps: 8, lin: 0, fin: 30, fo: 1.4 },
  plane: { r: 1, g: 1, b: 1, a: 0.9, life: 1.5, size: 6, gin: 0.3, pa: 0.02, rot: 30, a0: 0, tile: 0, fin: 4, fout: 2.5 },
  column: { ...COL, life: 1, stag: 0, h: 8, w: 1, gin: 0.25, jit: 0.2, pulse: 0.15, t1: T.glow, nf: 1, fps: 8, lin: 0, fin: 20, fo: 2 },
  // 8.29: rastro de movimento (fila de fogo/fumaça que fica no caminho do meteoro/esfera) - tools/tensura_magic_fx.py tsm_trail
  trail: { ...COL, life: 1.2, dx: 0, dy: 20, dz: 0, fall: 0.6, tl: 0.6, rise: 0.6, jit: 0.4, w: 1, bud: 0.5, spin: 0, t1: T.smokeA0, nf: 8, fps: -1, fo: 1.5 },
  seal: { r: 1, g: 1, b: 1, a: 0.95, life: 1.9, size: 10, gin: 0.45, pa: 0.02, rot: 30, a0: 0, tile: 0, fin: 6, fout: 2.2 },   // 8.28: selos gigantes (tools/grand_scale_fx.py)
};
DEF.vseal = DEF.seal;
DEF.shelld = DEF.shell; DEF.streakd = DEF.streak; DEF.falld = DEF.fall; DEF.traild = DEF.trail;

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
  const ok = emitMany(h.c, "etheria:tsm_" + pid, pos, { ...DEF[pid], ...anim(pid, vars), count: got });
  if (ok) { tsmStats.calls++; tsmStats.parts += got; }
  return ok;
}
/** 8.29: sprites estáticos -> flipbooks pintados (tools/vfx_paint.py). Mesma forma/cor/tamanho de 8.28; só ganham movimento:
 *  anel que EXPANDE = onda de choque por vida (frente nítida, degradê, poeira); coluna/pilar de fogo = fogo em laço; chama negra em laço. */
function anim(pid, v) {
  if (v.nf !== undefined) return v;
  if (pid === "ring" && (v.t1 ?? T.ringsoft) === T.ringsoft && (v.s1 ?? 6) > (v.s0 ?? 0.5) * 1.5) return { ...v, t1: T.shock0, nf: 3, fps: -1 };
  if ((pid === "column" || pid === "streak") && v.t1 === T.fireA0) return { ...v, nf: 8, fps: 16 };
  if (pid === "column" && v.t1 === T.bfA0) return { ...v, nf: 8, fps: 14 };
  return v;
}
const S_ = (h, id, at, vol = 1, pitch = 1) => { try { snd(h.c, id, { at, vol, pitch }); } catch { /* ignore */ } };
/** plano de um anel inclinado: tilt (graus) em torno do eixo horizontal de ângulo yaw (graus) */
function ringPlane(tilt, yaw = 0) {
  const t = (tilt * Math.PI) / 180, y = (yaw * Math.PI) / 180, ax = V(Math.cos(y), 0, Math.sin(y)), q0 = V(-Math.sin(y), 0, Math.cos(y));
  const q = V(q0.x * Math.cos(t), Math.sin(t), q0.z * Math.cos(t)), n = V(-q0.x * Math.sin(t), Math.cos(t), -q0.z * Math.sin(t));
  return { px: ax.x, py: 0, pz: ax.z, qx: q.x, qy: q.y, qz: q.z, nx: n.x, ny: n.y, nz: n.z };
}
const yawOf = (d) => (Math.atan2(d?.z ?? 1, d?.x ?? 0) * 180) / Math.PI;
const BF = { t0: T.bfA0, nf: 8, fps: 14, rr: 0 };          // chama negra em flipbook (laço de 8 quadros), sempre de pé
const FIRE = { t0: T.fireA0, nf: 8, fps: 16, rr: 0, bud: 0.5 };   // 8.29: fogo volumétrico em laço (lambe para cima), nasce menor e cresce
const SMOKE = { t0: T.smokeA0, nf: 8, fps: -1, bud: 0.6 };      // 8.29: fumaça por vida: densa ao nascer, se desfaz até sumir
const EXPL = { t0: T.expl0, nf: 6, fps: -1, rr: 1 };            // 8.29: explosão por vida (bola de fogo -> anel -> fumaça)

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
function flash(h, p, col, size, life = 0.25) {   // 8.29: clarão = bloom pintado (núcleo ofuscante + cauda macia), sem estrela/lens flare
  tE(h, "shell", p, { ...C2(col, col), life, r0: 0, r1: 0, rj: 0, size: size * 1.15, grow: 0.8, t0: T.flare, rr: 1, fo: 1.5, fin: 60 }, 2);
}
/** 8.29: explosão (bola de fogo que cresce, abre em anel e vira fumaça) - só onde a ficha diz que a magia EXPLODE */
function boom(h, p, col, size, life = 0.7) {
  tE(h, "shell", p, { ...C2(col[0], col[1], 0.95), life, r0: 0, r1: size * 0.12, rj: 0.3, size: size * 0.55, grow: 0.5, ...EXPL, fin: 40, fo: 1.2 }, 3);
}
/** 8.29: rastro de movimento: fogo (aditivo) + fumaça (mistura) que ficam no caminho de um objeto que cai de sl até q em fallT s */
function trail(h, q, sl, fallT, w, col, smokeCol, n = 10) {
  tE(h, "trail", q, { ...C2(col[0], col[1], 0.85), life: fallT + 0.5, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, tl: 0.45, rise: 0.3, jit: w * 0.2, w: w * 0.75, bud: 0.7, t1: T.fireA0, nf: 8, fps: 16, fo: 1.3 }, n);
  if (smokeCol && !h.lo) tE(h, "traild", q, { ...C2(smokeCol, smokeCol, 0.55), life: Math.min(2, fallT + 1.1), dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, tl: 1.0, rise: 0.8, jit: w * 0.35, w: w * 1.2, bud: 0.4, spin: 20, ...{ t1: T.smokeA0, nf: 8, fps: -1 }, fo: 1.2 }, Math.round(n * 0.8));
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
    tE(h, "shelld", up(g, 0.4), { ...C2(h.F.dark, h.F.dark, 0.7), life: 1.8, stag: 0.4, r0: R * 0.3, r1: R * 0.8, b0: 0, b1: 90, rise: 1.1, size: 1.3 * h.S, grow: 0.6, ...SMOKE, spin: 30 }, 12);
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
    trail(h, g, V(0, 12, 0), x.Ts, 1.3 * h.S, [h.F.hot, h.F.main], null, 10);   // 8.29: rastro de fogo da esfera rubra
    tE(h, "column", g, { ...C2(h.F.hot, h.F.main, 0.5), life: x.Ts + 0.3, h: 12, w: 0.5, gin: x.Ts, jit: 0.1 }, 2);
  },
  imp(h, at, g, R) {      // explode em CÚPULA de chamas rubras com miolo negro que consome tudo dentro
    S_(h, "random.explode", at, 1, 0.65); S_(h, "mob.blaze.shoot", at, 1, 0.5);
    flash(h, up(g, 1), h.F.hot, 3 + R * 0.4, 0.3);
    boom(h, up(g, 1), [h.F.hot, h.F.main], 3 + R * 0.5, 0.8);
    tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.5, r0: 0.6, r1: R, b0: 0, b1: 92, sw: 30, rj: 0.06, size: 0.85 * h.S, ys: 1.3, ...FIRE, fo: 1.8 }, 90);
    tE(h, "shelld", g, { ...C2(h.F.sec, h.F.dark, 0.8), life: 1.6, stag: 0.2, r0: 0.4, r1: R * 0.82, b0: 0, b1: 90, sw: -20, rj: 0.1, size: 1.0 * h.S, ys: 1.4, ...BF, fo: 1.5 }, 40);
    shockRing(h, g, R, [h.F.hot, h.F.main], T.ringsoft, 0.8, 3);
    sparks(h, up(g, 0.5), [h.F.hot, h.F.main], R * 1.3, 40, { up: 0.5, fy: 0.5 });
  },
  res(h, g, R) {
    tE(h, "shelld", up(g, 0.3), { ...C2(h.F.dark, h.F.dark, 0.6), life: 2, stag: 0.5, r0: R * 0.4, r1: R * 0.9, b0: 30, b1: 90, rise: 1.2, size: 1.5 * h.S, grow: 0.5, ...SMOKE, spin: 20 }, 12);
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
  res(h, g, R) { tE(h, "shelld", g, { ...C2([0.25, 0.2, 0.3], [0.15, 0.12, 0.18], 0.55), life: 1.8, r0: R * 0.6, r1: R * 1.1, b0: 80, b1: 90, rise: 0.4, size: 1.4 * h.S, grow: 0.5, ...SMOKE }, 12); },
});

const deathStorm = {
  pal: P_DSTORM,
  cast(h, feet) { tE(h, "shell", feet, { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 2.5 * h.S, r1: 1, b0: 90, b1: 90, sw: 500, rise: 1.6, size: 0.6, t0: T.windblade, rr: 1, spin: 600 }, 20); },
  imp(h, at, g, R) {      // tempestade de lâminas de vento verde-escuras: nuvem negra, vórtice de lâminas, cortes aleatórios, repete em pulsos
    S_(h, "mob.wither.spawn", at, 0.5, 1.6); S_(h, "item.trident.riptide_3", at, 1, 0.6);
    tE(h, "shelld", up(g, 7 + R * 0.2), { ...C2(h.F.dark, [0.01, 0.02, 0.015], 0.85), life: 2, stag: 0.4, r0: R * 0.3, r1: R, b0: 70, b1: 95, sw: 50, size: 3 * h.S, grow: 0.4, ...SMOKE, spin: 20 }, 24);
    const pulse = (k) => {
      tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.3, r0: R * 0.85, r1: R * 0.35, b0: 90, b1: 90, sw: 520, rj: 0.25, rise: 3.5, hj: 2.5, size: 0.75 * h.S, t0: T.windblade, rr: 1, spin: 700, fo: 1.6 }, 60 * k);
      tE(h, "shell", up(g, 1), { ...C2(h.F.hot, h.F.sec), life: 0.35, stag: 0.8, r0: R * 0.2, r1: R * 0.9, b0: 40, b1: 100, size: 1.5 * h.S, t0: T.slash, rr: 1, fo: 2, fin: 60 }, 14 * k);
      tE(h, "streak", up(g, 1.2), { ...C2(h.F.hot, h.F.main), life: 0.5, stag: 0.6, rad0: R * 0.2, dist: R * 0.9, fy: 0.25, w: 0.05 * h.S, len: 1.6 * h.S, fo: 1.2 }, 26 * k);
    };
    pulse(1); after(26, () => pulse(0.7)); after(52, () => pulse(0.5));
  },
  res(h, g, R) { tE(h, "shelld", g, { ...C2(h.F.dark, h.F.dark, 0.5), life: 1.8, r0: R * 0.4, r1: R, b0: 80, b1: 90, rise: 0.6, sw: 120, size: 1.4 * h.S, ...SMOKE }, 10); },
};

const blackThunder = {
  pal: { hot: rgb(0.92, 0.85, 1), main: rgb(0.55, 0.22, 1), sec: rgb(0.2, 0.04, 0.45), dark: rgb(0.03, 0.02, 0.06) },
  keepImp: true,          // mantém os raios em zigue-zague da camada HQ (paleta negra) e soma a nuvem negra de Veldora
  imp(h, at, g, R) {
    tE(h, "shelld", up(g, 10 + h.tier * 2), { ...C2(h.F.dark, [0.01, 0.01, 0.02], 0.9), life: 2, stag: 0.3, r0: R * 0.3, r1: R * 0.9, b0: 70, b1: 95, sw: 40, size: 3 * h.S, grow: 0.3, ...SMOKE }, 20);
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
    const g = x.at, R = h.R, d = x.dir, GR = !!h.G, sl = GR ? V(-(d.x || 0) * 16, 44, -(d.z || 0) * 16) : V(-(d.x || 0) * 10, 22, -(d.z || 0) * 10);
    if (GR) bigSeal(h, up(g, 40), h.G.seal * h.gk, h.F.main, { pid: "seal", tile: TS.star }, { life: 1.9, gin: 0.4, rot: 20 });   // 8.28: selo de ~46 blocos no céu
    else skyCircle(h, up(g, 21), clamp(R * 2.2, 9, 22), h.F.main, 2, 35, TC.hellflare);
    S_(h, "mob.ghast.fireball", g, 0.8, 0.5);
    const NM = GR ? h.G.meteors || 12 : 9, n = h.lo ? Math.ceil(NM * 0.4) : h.c.lv === "medium" ? Math.ceil(NM * 0.65) : NM, fallT = GR ? 1.1 : 0.75;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283), rr = Math.sqrt((i + 0.5) / NM) * R * 0.92;   // 8.28: espalhados pelo campo inteiro (não sorteio num quadrado)
      const t0 = Math.max(0, Math.round(x.Ts * 20 - fallT * 20 + i * (GR ? 3 : 4))), q = i === 0 ? V(g.x, g.y, g.z) : V(g.x + Math.cos(a) * rr, g.y, g.z + Math.sin(a) * rr), big = i === 0 ? 1.5 : rnd(0.8, 1.15);
      const ms = GR ? (i === 0 ? 6 : rnd(4, 5.2)) : 0.95 * big * h.S;   // 8.28: meteoros de 4-6 blocos
      after(Math.max(1, t0), () => {
        if (GR) bigMeteor(h, q, sl, ms, fallT);
        else {
          tE(h, "fall", q, { r: 1, g: 0.6, b: 0.2, a: 1, life: fallT + 0.05, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, w: 1.3 * big * h.S, len: 4.5 * big * h.S, t1: T.mtail });
          tE(h, "falld", q, { r: 1, g: 1, b: 1, a: 1, life: fallT + 0.05, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, w: 0.95 * big * h.S, spin: 400, t1: T.rock });
          trail(h, q, sl, fallT, 1.0 * big * h.S, [h.F.hot, h.F.main], h.F.dark, 6);
        }
      });
      if (i > 0) after(Math.max(1, t0) + Math.round(fallT * 20), () => { meteorHit(h, q, GR ? ms * 1.1 : 2.2 * big); if (GR && i % 3 === 0) screenFx(h, q, 6, { amp: 0.25, sec: 0.4 }); });
    }
  },
  imp(h, at, g, R) { S_(h, "random.explode", at, 1, 0.7); meteorHit(h, g, Math.max(3, R * 0.5)); shockRing(h, g, R, [h.F.hot, h.F.main], T.ringsoft, 0.8, 2); },
  res(h, g, R) { tE(h, "shelld", g, { ...C2(h.F.dark, h.F.dark, 0.6), life: 2, stag: 0.8, r0: R * 0.3, r1: R, b0: 60, b1: 90, rise: 1.3, size: 1.6 * h.S, grow: 0.6, ...SMOKE }, 14); },
};
function meteorHit(h, g, r) {
  S_(h, "random.explode", g, 0.6, rnd(0.8, 1.1));
  if (h.G) {   // 8.28: cratera de meteoro gigante: domo de fogo de r blocos, anel de choque largo, rochas e coluna de fumaça
    flash(h, up(g, 1), h.F.hot, gsz(r * 0.7, 2, 5), 0.25);
    boom(h, up(g, r * 0.3), [h.F.hot, h.F.main], r * 1.2, 0.8);
    bigDome(h, g, r, [h.F.hot, h.F.main], { ...FIRE, ps: 0.3, n: 14, life: 1.1, ys: 1.4, a: 0.8, k0: 0.3 });
    tE(h, "ring", up(g, 0.06), { ...C2(h.F.hot, h.F.main, 0.9), life: 0.7, s0: 0.5, s1: r * 2.6, t1: T.ringsoft }, 1);
    tE(h, "shelld", g, { r: 0.4, g: 0.3, b: 0.25, r2: 0.25, g2: 0.2, b2: 0.15, a: 1, life: 1.2, r0: 0.3, r1: r * 1.2, b0: 10, b1: 70, rise: -3, size: gsz(r * 0.12, 0.4, 1), t0: T.rock, rr: 1, spin: 300, fo: 3 }, 8);
    if (!h.lo) tE(h, "shelld", g, { ...C2(h.F.dark, h.F.dark, 0.6), life: 1.9, stag: 0.3, r0: 0.5, r1: r * 0.6, b0: 0, b1: 30, rise: 3.5, size: gsz(r * 0.35, 1.5, 3), grow: 0.6, ...SMOKE, spin: 20 }, 6);
    return;
  }
  flash(h, up(g, 0.6), h.F.hot, 1.4 * r * 0.6, 0.22);
  boom(h, up(g, 0.5), [h.F.hot, h.F.main], r * 1.1, 0.6);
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
    tE(h, "shelld", c, { ...C2(h.F.main, h.F.dark, 0.55), life: 1.2, r0: reach * 0.3, r1: reach * 0.85, b0: 70, b1: 110, a0: yaw - ang / 2, span: ang, sw: 30, size: 1.6 * h.S, grow: 0.6, ...SMOKE, rr: 1, fo: 1.5 }, 22);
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
    tE(h, "shelld", at, { ...C2(h.F.sec, h.F.dark, 0.85), life: 1.4, r0: 0.4, r1: 2.4, b0: 0, b1: 90, rise: 1.4, size: 1.3, grow: 0.5, ...SMOKE }, 14);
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

// ================================================================== 8.28: GRANDE ESCALA (data/grandscale.js, docs/magias_escala.md)
// Formas GIGANTES com POUCAS partículas grandes: selos de 20-60 blocos (1 partícula cada), cúpulas de 30-60 partículas de 2-7 blocos,
// colunas até o céu (3-5 partículas esticadas), ondas de choque (anéis), meteoros de 4-6 blocos, teto de nuvens. O nível de FX corta
// DETALHE (contagem), nunca o tamanho. Fases: pré-aviso (selo do tamanho EXATO da área de dano) -> disparo -> impacto -> resíduo.
const gsz = (x, a, b) => clamp(x, a, b);
/** selo gigante deitado (ou em pé com v=true). D = diâmetro em blocos. tile: { pid: "plane"|"seal", tile } */
function bigSeal(h, p, D, col, st, o = {}) {
  const v = { r: col[0], g: col[1], b: col[2], a: o.a ?? 0.95, life: Math.min(2, o.life ?? 1.9), size: D / 2, gin: o.gin ?? 0.45, rot: o.rot ?? 30, pa: o.pa ?? 0.02, a0: o.a0 ?? rnd(0, 360), tile: st.tile, fin: o.fin ?? 6, fout: o.fout ?? 2 };
  return tE(h, st.pid === "plane" ? "plane" : o.v ? "vseal" : "seal", p, v);
}
const SEAL_FAM = { fire: { pid: "plane", tile: TC.hellflare }, gravity: { pid: "plane", tile: TC.gravity }, light: { pid: "seal", tile: TS.holy }, lightning: { pid: "seal", tile: TS.storm },
  space: { pid: "seal", tile: TS.void }, shadow: { pid: "seal", tile: TS.gate }, ice: { pid: "seal", tile: TS.ice }, water: { pid: "seal", tile: TS.ice }, earth: { pid: "seal", tile: TS.earth },
  wind: { pid: "seal", tile: TS.wind }, arcane: { pid: "seal", tile: TS.holy }, blood: { pid: "plane", tile: TC.summon }, poison: { pid: "seal", tile: TS.wind }, physical: { pid: "seal", tile: TS.earth } };
const SEAL_ID = { megiddo: TS.holy, gsm_judgment: TS.holy, genesis_ray: TS.holy, meteor_rain: TS.star, gsm_nuclear_flare: TS.star, death_storm: TS.storm, black_thunder: TS.storm,
  gsm_thunder_storm: TS.storm, black_lightning: TS.storm, hell_gate: TS.gate, dimension_cut: TS.void, world_end: TS.void, drago_nova: TS.void, disintegration: TS.void,
  gsm_absolute_zero: TS.ice, gsm_gaia_quake: TS.earth, gsm_wind_storm: TS.wind };
function sealOf(h) {
  const id = h.sk?.id ?? "";
  if (/hellflame|black_flame|dark_flare|flare_circle/.test(id)) return { pid: "plane", tile: TC.hellflare };
  if (/grav/.test(id)) return { pid: "plane", tile: TC.gravity };
  if (SEAL_ID[id] !== undefined) return { pid: "seal", tile: SEAL_ID[id] };
  return SEAL_FAM[h.fam] ?? { pid: "seal", tile: TS.holy };
}
/** cúpula/esfera de partículas GRANDES (hemisfério com b1=90, esfera com b1=180) */
function bigDome(h, c, R, col, o = {}) {
  return tE(h, o.d ? "shelld" : "shell", c, { ...C2(col[0], col[1], o.a ?? 0.85), life: o.life ?? 1.6, stag: o.stag ?? 0.15, r0: R * (o.k0 ?? 0.55), r1: R, b0: 0, b1: o.b1 ?? 90, sw: o.sw ?? 14, rj: 0.05,
    size: gsz(R * (o.ps ?? 0.2), 1.2, 7), ys: o.ys ?? 1, grow: o.grow ?? 0.2, t0: o.t0 ?? T.glow, nf: o.nf ?? 1, fps: o.fps ?? 8, bud: o.bud ?? 1, rr: o.rr ?? 1, fin: 10, fo: o.fo ?? 1.6 }, o.n ?? 48);
}
/** coluna até o céu: H blocos, largura w (3-5 partículas esticadas + miolo branco) */
function skyColumn(h, g, w, H, col, o = {}) {
  tE(h, "column", g, { ...C2(col[0], col[1], o.a ?? 0.75), life: o.life ?? 1.4, stag: o.stag ?? 0.1, h: H, w, gin: o.gin ?? 0.25, jit: w * 0.25, pulse: 0.2, t1: o.t1 ?? T.glow, fo: 1.8 }, o.n ?? 5);
  tE(h, "column", g, { ...C2([1, 1, 1], col[0], 0.9), life: (o.life ?? 1.4) * 0.8, h: H * 1.05, w: w * 0.32, gin: (o.gin ?? 0.25) * 0.7, jit: 0.1, pulse: 0.3, t1: T.glow, fo: 2 }, 2);
}
/** ondas de choque gigantes: n anéis em sequência até o raio visual ~1.3R */
function bigWaves(h, g, R, col, n = 3, gap = 4, t1 = T.ringsoft) {
  for (let i = 0; i < n; i++) after(Math.max(1, 1 + i * gap), () => tE(h, "ring", up(g, 0.08 + i * 0.02), { ...C2(col[0], col[1], 0.9 - i * 0.15), life: 0.9 + i * 0.15, s0: R * 0.15, s1: R * (1.6 + i * 0.25), rj: 0.03, t1, fo: 1.3 }, 1));
}
/** meteoro gigante (rocha + cauda de fogo) que cai de sl (vetor relativo) até q em fallT s */
function bigMeteor(h, q, sl, size, fallT, hot = [1, 0.6, 0.2]) {
  tE(h, "fall", q, { r: hot[0], g: hot[1], b: hot[2], a: 1, life: fallT + 0.05, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, w: size * 0.95, len: size * 3.6, t1: T.mtail });
  tE(h, "falld", q, { r: 1, g: 1, b: 1, a: 1, life: fallT + 0.05, dx: sl.x, dy: sl.y, dz: sl.z, fall: fallT, w: size, spin: 260, t1: T.rock });
  trail(h, q, sl, fallT, size * 0.9, [hot, [1, 0.35, 0.08]], [0.14, 0.1, 0.08], 8);   // 8.29: rastro de fogo + fumaça no caminho
}
/** teto de nuvens escuras (escurece o céu sobre a área) */
function cloudCeiling(h, g, R, y, col, n = 24, life = 2) {
  tE(h, "shelld", up(g, y), { ...C2(col, [0.01, 0.01, 0.02], 0.88), life, stag: 0.35, r0: R * 0.25, r1: R * 1.05, b0: 78, b1: 96, sw: 18, rj: 0.1, size: gsz(R * 0.2, 3, 8), grow: 0.35, ...SMOKE, rr: 1, spin: 15, fo: 1.4 }, n);
}
/** tela: tremor em todos perto + clarão (fade) para quem está dentro da área ampliada. Só comandos estáveis (camerashake / camera fade). */
function screenFx(h, at, R, o = {}) {
  if (!h.c?.dim || h.lo && !o.always) return;
  const amp = gsz(o.amp ?? 0.15 + R * 0.012, 0.1, 0.6).toFixed(2), sec = (o.sec ?? 0.6).toFixed(2);
  let list = []; try { list = h.c.dim.getPlayers({ location: at, maxDistance: R * 2 + 16 }); } catch { /* ignore */ }
  for (const p of list.slice(0, 12)) {
    try { p.runCommand(`camerashake add @s ${amp} ${sec} positional`); } catch { /* ignore */ }
    if (o.fade) { try { const d = Math.hypot(p.location.x - at.x, p.location.z - at.z); if (d < R + 10) p.runCommand(`camera @s fade time 0.03 ${o.hold ?? 0.05} ${o.out ?? 0.35} color ${o.fade.join(" ")}`); } catch { /* ignore */ } }
  }
}
const groundOf = (h, p) => { try { for (let k = 0; k <= 4; k++) { const b = h.c.dim.getBlock(V(p.x, p.y - k, p.z)); if (b && !b.isAir && !b.isLiquid) return V(p.x, Math.floor(p.y - k) + 1.05, p.z); } } catch { /* ignore */ } return V(p.x, Math.floor(p.y + 0.01) + 0.05, p.z); };

/** PRÉ-AVISO: selo do tamanho exato da área de dano no chão (+ anel na borda e selo no céu nas magias "do céu"). ticks = até o impacto. */
export function tsmTelegraph(h, at, ticks = 30) {
  try {
    if (!h?.G || !at) return;
    const g = groundOf(h, at), R = h.R, st = sealOf(h), F = h.F, sky = /hellflame|meteor|megiddo|judgment|nuclear|world_end|thunder|death_storm/.test(h.sk.id);
    S_(h, "beacon.ambient", g, 1, 0.5); S_(h, "mob.evocation_illager.prepare_attack", g, 0.8, 0.6);
    const once = (life, first) => {
      bigSeal(h, up(g, 0.07), R * 2, F.main, st, { life, gin: first ? 0.6 : 0.05, rot: 18, a: 0.8 });
      tE(h, "ring", up(g, 0.09), { ...C2(F.hot, F.main, 0.9), life, s0: R * 1.24, s1: R * 1.26, rj: 0, t1: T.ringsoft, fin: 4, fo: 3 }, 1);
      if (sky && h.G.seal) bigSeal(h, up(g, gsz(R * 1.1, 14, 34)), h.G.seal * h.gk, F.hot, st, { life, gin: first ? 0.8 : 0.05, rot: -24, a: 0.9 });
    };
    let left = ticks, first = true;
    const loop = () => { if (left < 6) return; const life = Math.min(1.9, left / 20 + 0.25); once(life, first); first = false; left -= 36; if (left >= 6) after(36, loop); };
    loop();
    if (sky) cloudCeiling(h, g, R, gsz(R * 1.1, 14, 34) + 3, F.dark ?? [0.05, 0.03, 0.05], Math.round(16 * Math.min(1, R / 14)), Math.min(2, ticks / 20 + 0.6));
  } catch { /* efeitos nunca derrubam a magia */ }
}

/** camada genérica de GRANDE ESCALA no impacto (toda magia grande e as elementais tier 2+ com área >= 11) */
function grandBase(h, at, g, R) {
  const F = h.F, st = sealOf(h);
  flash(h, up(g, 1.5), F.hot, gsz(1.5 + R * 0.2, 2.5, 6), 0.25);
  bigSeal(h, up(g, 0.06), R * 2.1, F.main, st, { life: 1.8, gin: 0.12, rot: 40, a: 0.85 });
  bigWaves(h, g, R, [F.hot, F.main], h.lo ? 1 : 3, 4);
  sparks(h, up(g, 1), [F.hot, F.main], R * 1.3, 40, { up: 0.4, fy: 0.45, w: 0.14 * h.S, len: 2.4 * h.S });
  S_(h, "random.explode", at, 1, 0.55);
  screenFx(h, at, R, { fade: h.tier >= 2 && R >= 14 ? [255, 245, 225] : null });
}

/** impactos próprios em grande escala (além da assinatura): forma fiel ao anime, tamanho do anime */
export const GRAND_IMP = {
  hellflame(h, at, g, R) {      // Hell Flare: barreira em CÚPULA que prende a área e se enche de chamas rubras; pilar de fogo rompe o topo até o céu
    const F = h.F;
    bigDome(h, g, R, [F.main, F.sec], { ...FIRE, ps: 0.2, n: 50, ys: 1.3, life: 1.8, a: 0.5 });
    bigDome(h, g, R * 1.02, [F.main, F.sec], { t0: T.hexcell, ps: 0.16, n: 30, a: 0.35, life: 1.9, sw: 6, k0: 0.98 });   // parede da barreira (favo translúcido)
    bigDome(h, up(g, 0.3), R * 0.7, [F.sec, F.dark], { d: true, ...BF, ps: 0.22, n: 26, life: 1.7, ys: 1.5 });
    skyColumn(h, g, gsz(R * 0.3, 2, 6), h.G.H * h.gk, [F.main, F.sec], { t1: T.fire0, n: 4, life: 1.8, a: 0.55 });
    after(24, () => { bigDome(h, g, R * 0.95, [F.main, F.sec], { ...FIRE, ps: 0.18, n: 32, life: 1.6, ys: 1.4, a: 0.45 }); bigWaves(h, g, R, [F.hot, F.main], 2, 5); });
    screenFx(h, at, R, { amp: 0.35, sec: 0.9, fade: [255, 120, 60] });
  },
  black_flame(h, at, g, R) { skyColumn(h, g, gsz(R * 0.5, 1.5, 4), h.G.H * h.gk, [h.F.main, h.F.sec], { t1: T.bflame0, n: 4 }); },
  dark_flare(h, at, g, R) {     // a esfera negra cresce até engolir a área inteira e implode
    const c = up(g, R * 0.35);
    tE(h, "shelld", c, { ...C2([0.02, 0, 0.04], [0.02, 0, 0.04], 0.95), life: 1.4, r0: 0, r1: 0, rj: 0, size: R * 0.75, grow: 0.25, t0: T.voidorb, fo: 5 }, 1);
    for (const [tl, yw] of [[10, 0], [60, 60], [60, 150]]) tE(h, "shell", c, { ...C2(h.F.hot, h.F.main), ...ringPlane(tl, yw), life: 1.4, r0: R * 0.6, r1: R * 1.05, b0: 90, b1: 90, sw: 160, rj: 0.02, size: gsz(R * 0.06, 0.4, 1.2), t0: T.glow, fo: 2 }, 30);
    after(22, () => { bigDome(h, g, R, [h.F.hot, h.F.main], { ...BF, ps: 0.2, n: 40, ys: 1.5 }); screenFx(h, at, R, { amp: 0.3, fade: [70, 20, 120] }); });
  },
  meteor_rain(h, at, g, R) { screenFx(h, at, R, { amp: 0.45, sec: 1.4, fade: [255, 150, 60], hold: 0.08 }); bigDome(h, g, R * 0.35, [h.F.hot, h.F.main], { ...FIRE, ps: 0.4, n: 24, life: 1.5 }); },
  hell_gate(h, at, g, R) {      // PORTÃO gigante em pé (12-20 blocos) sobre o selo; chamas negras na borda; tudo é puxado para o olho do portão
    const F = h.F, Hg = gsz(h.G.H * h.gk, 12, 20), st = { pid: "seal", tile: TS.gate };
    bigSeal(h, up(g, Hg / 2 + 0.5), Hg, F.main, st, { v: true, life: 1.9, gin: 0.5, rot: 25, a: 1 });
    after(36, () => bigSeal(h, up(g, Hg / 2 + 0.5), Hg, F.hot, st, { v: true, life: 1.9, gin: 0.05, rot: -30, a: 0.9 }));
    tE(h, "shelld", up(g, Hg / 2 + 0.5), { ...C2([0.02, 0, 0.03], [0.02, 0, 0.03], 0.95), life: 1.9, r0: 0, r1: 0, rj: 0, size: Hg * 0.22, grow: 0.3, t0: T.voidorb, fo: 4 }, 1);
    for (let i = 0; i < (h.lo ? 3 : 6); i++) { const a = (i / 6) * Math.PI * 2; blackPillar(h, V(g.x + Math.cos(a) * R * 0.8, g.y, g.z + Math.sin(a) * R * 0.8), 1.6 * h.S, 6, 10, 1.6); }
    tE(h, "streak", up(g, Hg / 2), { ...C2(F.hot, F.main), life: 0.9, stag: 0.8, rad0: R * 1.2, dist: -R * 1.15, fy: 0.5, lin: 1, w: 0.12 * h.S, len: 3 * h.S, shrink: 0, fo: 0.8 }, 60);
    screenFx(h, at, R, { amp: 0.3, sec: 1.2, fade: [120, 10, 40] });
  },
  dimension_cut(h, at, g, R, x) {  // a fenda corre a linha inteira (40-60 blocos) e racha o chão embaixo
    const a = x?.from, b = x?.at; if (!a || !b) return;
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = clamp(Math.round(len / 3), 6, 20);
    for (let i = 1; i <= n; i++) after(Math.round(i * 0.6), () => { const q = lerpP(a, b, i / (n + 1)), gq = groundOf(h, q);
      tE(h, "plane", up(gq, 0.06), { r: h.F.main[0], g: h.F.main[1], b: h.F.main[2], a: 0.6, life: 1.4, size: 2.2 * h.S, gin: 0.1, rot: 0, tile: TC.gravity, fin: 8, fout: 2 });
      if (i % 3 === 0) flash(h, up(q, 0), h.F.hot, 2.2 * h.S, 0.22); });
    screenFx(h, at, Math.max(R, 10), { amp: 0.25, fade: [235, 235, 255] });
  },
  gravity_collapse(h, at, g, R) {   // SINGULARIDADE de 20-30 blocos: esfera negra gigante, disco de acreção, tudo puxado, implosão
    const c = up(g, R * 0.6), F = h.F;
    tE(h, "shelld", c, { ...C2([0.01, 0, 0.02], [0.01, 0, 0.02], 1), life: 1.9, r0: 0, r1: 0, rj: 0, size: R * 0.5, grow: 0.15, t0: T.voidorb, fin: 10, fo: 8 }, 1);
    after(36, () => tE(h, "shelld", c, { ...C2([0.01, 0, 0.02], [0.01, 0, 0.02], 1), life: 1.2, r0: 0, r1: 0, rj: 0, size: R * 0.55, grow: -0.9, t0: T.voidorb, fin: 30, fo: 3 }, 1));   // colapso
    for (const [tl, yw] of [[12, 30], [24, 120]]) tE(h, "shell", c, { ...C2(F.hot, F.main), ...ringPlane(tl, yw), life: 1.8, r0: R * 1.1, r1: R * 0.5, b0: 90, b1: 90, sw: 260, rj: 0.08, size: gsz(R * 0.07, 0.5, 1.6), t0: T.glow, lin: 1, fo: 0.8 }, 60);
    tE(h, "shelld", g, { r: 0.35, g: 0.3, b: 0.3, r2: 0.2, g2: 0.15, b2: 0.2, a: 1, life: 1.6, r0: R * 1.3, r1: R * 0.3, b0: 50, b1: 90, sw: 200, lin: 1, rise: R * 0.35, size: gsz(R * 0.08, 0.6, 2), t0: T.rock, rr: 1, spin: 300, fo: 0.6 }, 30);
    after(34, () => { flash(h, c, F.hot, gsz(R * 0.6, 4, 14), 0.35); bigWaves(h, g, R * 1.2, [[1, 1, 1], F.main], 3, 3); screenFx(h, at, R, { amp: 0.5, sec: 1, fade: [40, 10, 70] }); S_(h, "mob.warden.sonic_boom", at, 1, 0.6); });
  },
  gravity_manip(h, at, g, R) { tE(h, "shelld", up(g, R * 0.5), { ...C2([0.01, 0, 0.02], [0.01, 0, 0.02], 1), life: 1.4, r0: 0, r1: 0, rj: 0, size: R * 0.3, grow: -0.3, t0: T.voidorb, fo: 6 }, 1); },
  death_storm(h, at, g, R) {    // tempestade da morte de 30+ blocos: teto de nuvem negra, VÓRTICE gigante de lâminas verdes, pulsos até o fim
    const F = h.F, sec = h.sk.exec.sec ?? 6, top = gsz(R * 0.7, 14, 26);
    const wave = (k) => {
      cloudCeiling(h, g, R, top, F.dark, Math.round(22 * k), 2);
      tE(h, "shell", g, { ...C2(F.hot, F.main, 0.9), life: 1.8, r0: R, r1: R * 0.3, b0: 90, b1: 90, sw: 160, rj: 0.2, rise: top / 1.8, hj: 3, size: gsz(R * 0.08, 1.2, 3), t0: T.windblade, rr: 1, spin: 500, fo: 1.5 }, Math.round(60 * k));
      tE(h, "shell", up(g, 2), { ...C2(F.hot, F.sec), life: 0.4, stag: 1.2, r0: R * 0.2, r1: R * 0.95, b0: 40, b1: 100, size: gsz(R * 0.12, 1.8, 4), t0: T.slash, rr: 1, fo: 2, fin: 60 }, Math.round(16 * k));
    };
    for (let t = 0, i = 0; t < sec * 20; t += 30, i++) after(Math.max(1, t), () => wave(i ? 0.6 : 1));
    screenFx(h, at, R, { amp: 0.3, sec: 1.5 });
  },
  black_thunder(h, at, g, R) { cloudCeiling(h, g, R, gsz(R * 0.9, 12, 24), [0.04, 0.02, 0.07], 26, 2); after(40, () => cloudCeiling(h, g, R, gsz(R * 0.9, 12, 24), [0.04, 0.02, 0.07], 16, 2)); screenFx(h, at, R, { amp: 0.35, fade: [150, 120, 255] }); },
  black_lightning(h, at, g, R, x) { if (x?.from) tE(h, "streak", x.from, { ...C2(h.F.main, h.F.sec, 0.6), lx: x.at.x - x.from.x, ly: x.at.y - x.from.y, lz: x.at.z - x.from.z, kl: 1, spread: 0, hold: 1, lo0: 0, dist: 1, life: 0.5, src: 0.25, w: 1.6 * h.S, len: 2.4, shrink: 0, t1: T.glow, fo: 2 }, clamp(Math.round((x.len ?? 20) * 0.8), 10, 40)); },
  megiddo(h, at, g, R) {        // selo de 40 blocos no céu; gotas-lente concentram a luz em AGULHAS por toda a área; coluna de luz
    const F = h.F, D = h.G.seal * h.gk, top = up(g, 34), st = { pid: "seal", tile: TS.holy }, A = D * 0.42;
    bigSeal(h, top, D, F.hot, st, { life: 1.9, gin: 0.3, rot: 20 });
    tE(h, "shell", top, { ...C2([1, 1, 1], P_WATER.main, 0.85), life: 1.8, r0: A * 0.4, r1: A, b0: 88, b1: 92, sw: 25, size: 0.9, t0: T.drop, rr: 1 }, 30);
    for (let i = 0; i < (h.lo ? 6 : 14); i++) after(i * 2, () => { const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * A, q = V(g.x + Math.cos(a) * r, g.y, g.z + Math.sin(a) * r);
      tE(h, "fall", q, { r: 1, g: 1, b: 0.92, a: 1, life: 0.25, dx: rnd(-2, 2), dy: 34, dz: rnd(-2, 2), fall: 0.1, w: 0.35, len: 16, t1: T.streak });
      flash(h, up(q, 0.3), F.hot, 2, 0.2); });
    skyColumn(h, g, gsz(R * 0.6, 2, 6), h.G.H * h.gk, [F.hot, F.main], { n: 4, life: 1.6 });
    screenFx(h, at, Math.max(R, 14), { amp: 0.3, fade: [255, 255, 240], hold: 0.1 });
  },
  genesis_ray(h, at, g, R) { skyColumn(h, g, gsz(R * 0.6, 2, 5), h.G.H * h.gk, [h.F.hot, h.F.main], { n: 4 }); screenFx(h, at, Math.max(R, 12), { fade: [255, 250, 230] }); },
  world_end(h, at, g, R) {      // esfera do vazio de dezenas de blocos desce e engole a área
    tE(h, "falld", g, { r: 0.02, g: 0, b: 0.04, a: 1, life: 0.8, dx: 0, dy: 40, dz: 0, fall: 0.75, w: R * 0.55, t1: T.voidorb, spin: 0 });
    after(16, () => { tE(h, "shelld", up(g, R * 0.2), { ...C2([0.02, 0, 0.04], [0.02, 0, 0.04], 1), life: 1.9, r0: 0, r1: 0, rj: 0, size: R * 0.8, grow: 0.2, t0: T.voidorb, fo: 4 }, 1);
      bigDome(h, g, R, [h.F.hot, h.F.main], { ps: 0.12, n: 40 }); screenFx(h, at, R, { amp: 0.55, sec: 1.4, fade: [20, 0, 40], hold: 0.15, out: 0.6 }); });
  },
  drago_nova(h, at, g, R) { for (const [tl, yw] of [[0, 0], [55, 30], [55, 120]]) tE(h, "shell", up(g, R * 0.3), { ...C2(h.F.hot, h.F.main), ...ringPlane(tl, yw), life: 1.4, r0: R * 0.2, r1: R, b0: 90, b1: 90, sw: 60, size: gsz(R * 0.05, 0.6, 1.6), t0: T.glow }, 44);
    bigDome(h, g, R, [h.F.hot, h.F.main], { ps: 0.14, n: 40 }); screenFx(h, at, R, { amp: 0.5, fade: [255, 200, 160] }); },
  disintegration(h, at, g, R) { skyColumn(h, g, gsz(R * 0.5, 1.5, 4), h.G.H * h.gk, [h.F.hot, h.F.main], { n: 3 }); },
  // ----------------------------- magias novas
  gsm_flare_circle(h, at, g, R) {   // círculo de chamas: parede de línguas de fogo no anel externo + chão em brasa, pulsando pela duração
    const F = h.F, sec = h.sk.exec.sec ?? 5;
    for (let t = 0, i = 0; t < sec * 20; t += 30, i++) after(Math.max(1, t), () => {
      tE(h, "shell", g, { ...C2(F.hot, F.main), life: 1.6, r0: R, r1: R * 0.98, b0: 88, b1: 90, sw: 20, rise: 2.2, hj: 1.5, size: gsz(R * 0.12, 1, 2.6), ys: 2, ...FIRE, fo: 1.4 }, i ? 40 : 60);
      tE(h, "shell", g, { ...C2(F.hot, F.sec, 0.8), life: 1.6, r0: R * 0.2, r1: R * 0.9, b0: 89, b1: 90, rise: 1.5, size: gsz(R * 0.07, 0.6, 1.6), ys: 1.6, ...FIRE, fo: 1.5 }, 24);
      if (i % 2 === 0) bigSeal(h, up(g, 0.06), R * 2.05, F.main, { pid: "plane", tile: TC.hellflare }, { life: 1.9, gin: 0.1, rot: 30, a: 0.8 });
    });
  },
  gsm_judgment(h, at, g, R) {       // selo sagrado no céu + colunas de luz descendo por toda a área
    const F = h.F;
    bigSeal(h, up(g, 28), h.G.seal * h.gk, F.hot, { pid: "seal", tile: TS.holy }, { life: 1.9, gin: 0.3, rot: 15 });
    const n = h.lo ? 5 : 11;
    for (let i = 0; i < n; i++) after(i * 2, () => { const a = (i / n) * 6.283 + rnd(-0.2, 0.2), r = i === 0 ? 0 : R * rnd(0.3, 0.95), q = V(g.x + Math.cos(a) * r, g.y, g.z + Math.sin(a) * r);
      skyColumn(h, q, i === 0 ? 4 : 1.8, i === 0 ? h.G.H * h.gk : 30, [F.hot, F.main], { n: i === 0 ? 4 : 2, life: 1.2, gin: 0.12 });
      tE(h, "ring", up(q, 0.08), { ...C2(F.hot, F.main, 0.9), life: 0.7, s0: 0.5, s1: i === 0 ? R * 0.8 : 4, t1: T.ringsoft }, 1); });
    screenFx(h, at, R, { amp: 0.3, fade: [255, 250, 220], hold: 0.08 });
  },
  gsm_thunder_storm(h, at, g, R) { cloudCeiling(h, g, R, gsz(R * 0.8, 14, 26), [0.06, 0.06, 0.1], 26, 2); for (const t of [40, 80]) after(t, () => cloudCeiling(h, g, R, gsz(R * 0.8, 14, 26), [0.06, 0.06, 0.1], 16, 2)); screenFx(h, at, R, { amp: 0.35, fade: [230, 230, 255] }); },
  gsm_absolute_zero(h, at, g, R) {  // chão congela; cristais gigantes em anéis; névoa; estilhaça tudo
    const F = h.F;
    for (let k = 0; k < 3; k++) after(k * 4, () => tE(h, "shell", g, { ...C2(F.hot, F.main, 0.95), life: 1.8, r0: R * (0.3 + k * 0.3), r1: R * (0.32 + k * 0.3), b0: 89, b1: 90, rise: 0.4, size: gsz(R * 0.1, 1, 2.4), ys: 2.6, t0: T.shard, rr: 0, fo: 3 }, 26));
    tE(h, "shelld", g, { ...C2([0.85, 0.95, 1], [0.6, 0.8, 1], 0.5), life: 1.9, r0: R * 0.3, r1: R, b0: 70, b1: 90, rise: 0.8, size: gsz(R * 0.18, 2, 5), grow: 0.5, ...SMOKE, spin: 20 }, 22);
    after(28, () => { sparks(h, up(g, 1.5), [F.hot, F.main], R * 1.2, 60, { t1: T.shard, w: 0.4 * h.S, len: 0.5 * h.S, up: 0.4 }); S_(h, "random.glass", at, 1, 0.5); bigWaves(h, g, R, [[1, 1, 1], F.main], 2, 4); });
    screenFx(h, at, R, { amp: 0.25, fade: [210, 240, 255] });
  },
  gsm_gaia_quake(h, at, g, R) {     // terremoto: ondas no chão, pilares de pedra que sobem em anel, rochas gigantes no ar
    const F = h.F;
    bigWaves(h, g, R, [F.hot, F.main], h.lo ? 2 : 4, 5, T.ringsoft);
    for (let k = 0; k < 2; k++) after(k * 8, () => tE(h, "shelld", g, { r: 0.45, g: 0.35, b: 0.25, r2: 0.3, g2: 0.24, b2: 0.18, a: 1, life: 1.6, r0: R * (0.35 + k * 0.4), r1: R * (0.4 + k * 0.45), b0: 88, b1: 90, rise: 3, hj: 1, size: gsz(R * 0.09, 1, 2.2), ys: 2.2, t0: T.rock, rr: 0, fo: 4 }, 24));
    tE(h, "shelld", g, { r: 0.4, g: 0.3, b: 0.22, r2: 0.28, g2: 0.2, b2: 0.15, a: 1, life: 1.6, r0: R * 0.2, r1: R * 0.9, b0: 20, b1: 70, lin: 0, rise: 6, size: gsz(R * 0.06, 0.8, 1.8), t0: T.rock, rr: 1, spin: 200, fo: 3 }, 22);
    tE(h, "shelld", g, { ...C2([0.5, 0.42, 0.32], [0.3, 0.25, 0.2], 0.6), life: 1.9, r0: R * 0.3, r1: R * 1.1, b0: 80, b1: 90, rise: 1, size: gsz(R * 0.15, 2, 5), grow: 0.6, ...SMOKE }, 20);
    screenFx(h, at, R, { amp: 0.6, sec: 1.6, always: true });
  },
  gsm_wind_storm(h, at, g, R) {     // tornado gigante sobre o alvo pela duração
    const F = h.F, sec = h.sk.exec.sec ?? 5, top = gsz(R * 1.4, 16, 32);
    for (let t = 0, i = 0; t < sec * 20; t += 30, i++) after(Math.max(1, t), () => {
      tE(h, "shell", g, { ...C2(F.hot, F.main, 0.85), life: 1.8, r0: R * 0.25, r1: R, b0: 90, b1: 90, sw: 420, rj: 0.25, rise: top / 1.8, hj: 2, size: gsz(R * 0.1, 1.2, 3), t0: T.windblade, rr: 1, spin: 600, lin: 1, fo: 1.4 }, i ? 46 : 70);
      tE(h, "shelld", g, { ...C2([0.75, 0.85, 0.8], [0.5, 0.6, 0.55], 0.45), life: 1.8, r0: R * 0.3, r1: R * 0.8, b0: 90, b1: 90, sw: 300, rise: top / 2, size: gsz(R * 0.15, 2, 4.5), ...SMOKE, rr: 1, spin: 120 }, 18);
    });
    screenFx(h, at, R, { amp: 0.3, sec: 1.5 });
  },
  gsm_nuclear_flare(h, at, g, R) {  // sol em miniatura: núcleo branco gigante, cúpula de fogo, coluna até as nuvens, cogumelo de fumaça
    const F = h.F;
    tE(h, "shell", up(g, R * 0.3), { ...C2([1, 1, 0.95], F.hot), life: 1.0, r0: 0, r1: 0, rj: 0, size: R * 0.55, grow: 0.5, t0: T.flare, fo: 2 }, 2);
    boom(h, up(g, R * 0.35), [F.hot, F.main], R * 1.3, 1.2);
    bigDome(h, g, R, [F.main, F.sec], { ...FIRE, ps: 0.2, n: 56, ys: 1.3, life: 1.8, a: 0.55 });
    skyColumn(h, g, gsz(R * 0.3, 3, 7), h.G.H * h.gk, [F.main, F.sec], { t1: T.fire0, n: 4, life: 1.9, a: 0.6 });
    after(20, () => tE(h, "shelld", up(g, h.G.H * h.gk * 0.75), { ...C2([0.3, 0.2, 0.15], [0.15, 0.1, 0.08], 0.85), life: 1.9, r0: R * 0.2, r1: R * 0.7, b0: 0, b1: 100, rise: 2, size: gsz(R * 0.25, 3, 8), grow: 0.5, ...SMOKE, spin: 25 }, 26));
    screenFx(h, at, R, { amp: 0.6, sec: 1.6, fade: [255, 240, 200], hold: 0.12, out: 0.7, always: true });
  },
};
/** chamado por spellhq.hqImpact depois da assinatura */
export function tsmGrandImpact(h, at, g, R, x) {
  try {
    if (!h || !at) return;
    const big = h.G && !h.G.gs, gen = !big && h.tier >= 2 && R >= 11;
    if (!big && !gen) return;
    grandBase(h, at, g, R);
    if (big) GRAND_IMP[h.sk.id]?.(h, at, g, R, x);
  } catch { /* ignore */ }
}

// ---------------------------------------------------------- assinaturas das magias NOVAS (conjuração + resíduo; o impacto grande vem de GRAND_IMP)
const P_ICE = { hot: rgb(0.92, 0.98, 1), main: rgb(0.45, 0.8, 1), sec: rgb(0.2, 0.5, 0.95), dark: rgb(0.75, 0.88, 1) };
const P_EARTH = { hot: rgb(1, 0.85, 0.55), main: rgb(0.75, 0.5, 0.25), sec: rgb(0.45, 0.3, 0.15), dark: rgb(0.25, 0.2, 0.15) };
const P_WIND = { hot: rgb(0.88, 1, 0.92), main: rgb(0.45, 0.95, 0.65), sec: rgb(0.2, 0.7, 0.45), dark: rgb(0.6, 0.75, 0.7) };
const P_STORM = { hot: rgb(1, 1, 0.85), main: rgb(0.65, 0.6, 1), sec: rgb(0.35, 0.3, 0.9), dark: rgb(0.06, 0.06, 0.1) };
/** 8.31: peças para as magias do guia (systems/guiafx.js), que registram suas assinaturas em SIG/GRAND_IMP */
export const KIT = { tE, C2, V, up, rnd, clamp, lerpP, ringPlane, FIRE, SMOKE, BF, EXPL, flash, boom, sparks, shockRing, blackPillar, bigSeal, bigDome, skyColumn, bigWaves, bigMeteor, cloudCeiling, screenFx, groundOf, sealOf, S_, T, TC, TS, gsz,
  PALS: { BLACK: P_BLACK, HELL: P_HELL, SPACE: P_SPACE, GRAV: P_GRAV, WATER: P_WATER, SAKURA: P_SAKURA, MIST: P_MIST, HOLY: P_HOLY, LUNAR: P_LUNAR, BARRIER: P_BARRIER, DEMON: P_DEMON, ICE: P_ICE, EARTH: P_EARTH, WIND: P_WIND, STORM: P_STORM } };
const keep = (o) => ({ ...o, keepImp: true });   // mantém o fenômeno do elemento da camada HQ (raios, luz)
const simpleSig = (pal, castFx, resFx) => ({ pal, cast: castFx, imp() { /* GRAND_IMP */ }, res: resFx });
const gsmFlare = simpleSig(P_HELL, (h, feet) => tE(h, "ring", up(feet, 0.07), { ...C2(h.F.hot, h.F.main, 0.7), life: 1, stag: 0.4, s0: 1, s1: 4 * h.S, t1: T.heatring }, 3),
  (h, g, R) => tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.8, stag: 0.6, r0: R * 0.3, r1: R, b0: 80, b1: 90, rise: 1.6, size: 0.14 * h.S, t0: T.ember }, 20));
const gsmJudg = keep(simpleSig(P_HOLY, (h, feet) => tE(h, "shell", up(feet, 3), { ...C2(h.F.hot, h.F.main), life: 1.2, r0: 2.4 * h.S, r1: 0.4, b0: 90, b1: 90, sw: 200, size: 0.25, t0: T.ember, rr: 1 }, 16),
  (h, g, R) => tE(h, "shell", g, { ...C2(h.F.hot, h.F.main), life: 1.8, r0: R * 0.2, r1: R * 0.8, b0: 0, b1: 90, rise: 2, size: 0.14 * h.S, t0: T.ember, rr: 1 }, 16)));
const gsmThunder = keep(simpleSig(P_STORM, (h, feet) => tE(h, "shelld", up(feet, 8), { ...C2(h.F.dark, h.F.dark, 0.8), life: 1.4, r0: 2, r1: 5 * h.S, b0: 80, b1: 95, size: 2.2, ...SMOKE }, 8), null));
const gsmZero = simpleSig(P_ICE, (h, feet, hand) => tE(h, "shell", hand, { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 1.2, r1: 0.2, b0: 0, b1: 180, sw: 260, size: 0.22, t0: T.shard, rr: 1 }, 16),
  (h, g, R) => tE(h, "shell", up(g, 4), { ...C2(h.F.hot, h.F.main), life: 2, stag: 0.6, r0: R * 0.2, r1: R, b0: 80, b1: 95, rise: -1, size: 0.16 * h.S, t0: T.shard, rr: 1 }, 20));
const gsmQuake = simpleSig(P_EARTH, (h, feet) => tE(h, "ring", up(feet, 0.07), { ...C2(h.F.hot, h.F.main, 0.7), life: 0.9, stag: 0.5, s0: 0.8, s1: 5 * h.S, t1: T.ringsoft }, 3),
  (h, g, R) => tE(h, "shelld", g, { ...C2([0.45, 0.38, 0.3], [0.3, 0.25, 0.2], 0.5), life: 2, r0: R * 0.4, r1: R * 1.1, b0: 80, b1: 90, rise: 0.6, size: 2 * h.S, ...SMOKE }, 12));
const gsmWind = simpleSig(P_WIND, (h, feet) => tE(h, "shell", feet, { ...C2(h.F.hot, h.F.main), life: 0.9, r0: 2.5 * h.S, r1: 1, b0: 90, b1: 90, sw: 500, rise: 1.6, size: 0.6, t0: T.windblade, rr: 1, spin: 600 }, 18), null);
const gsmNuke = simpleSig({ ...P_HEAT, hot: rgb(1, 1, 0.9) }, (h, feet) => { tE(h, "shell", up(feet, 7), { ...C2([1, 1, 0.95], h.F.hot), life: 1.6, r0: 0, r1: 0, rj: 0, size: 1.4 * h.S, grow: 0.8, t0: T.glow, fo: 2 }, 2); skyCircle(h, up(feet, 7), 3.6 * h.S, h.F.main, 1.4, 50); },
  (h, g, R) => tE(h, "shelld", up(g, 0.3), { ...C2(h.F.dark, h.F.dark, 0.6), life: 2, stag: 0.5, r0: R * 0.4, r1: R, b0: 30, b1: 90, rise: 1.5, size: 2.4 * h.S, grow: 0.5, ...SMOKE, spin: 20 }, 14));

export const SIG = {
  black_flame: blackFlame, hellflame: hellFlare, hell_flare: hellFlare, dark_flare: darkFlare, hell_gate: hellGate,
  dimension_cut: dimensionCut, gravity_collapse: gravCollapse(true), gravity_manip: gravCollapse(false),
  death_storm: deathStorm, black_thunder: blackThunder, black_lightning: blackLightning,
  meteor_rain: meteorRain, heat_wave: heatWave, water_prison: waterPrison, mist_sword: mistSword, sakura, disintegration,
  megiddo, world_end: worldEnd, drago_nova: dragoNova,
  multi_barrier: multiBarrier, holy_wall: holyWall, lunar_barrier: lunarBarrier, spirit_summon: spiritSummon, summon_demons: summonDemons,
  spatial_move: spatial(false), space_travel: spatial(true),
  gsm_flare_circle: gsmFlare, gsm_judgment: gsmJudg, gsm_thunder_storm: gsmThunder, gsm_absolute_zero: gsmZero, gsm_gaia_quake: gsmQuake, gsm_wind_storm: gsmWind, gsm_nuclear_flare: gsmNuke,
};
export const sigOf = (sk) => SIG[sk?.id] ?? null;
export const hasSig = (sk) => !!SIG[sk?.id];
/** a coreografia antiga (partículas avulsas) sai? (as de teleporte ficam: o círculo espacial delas é a conjuração) */
export const leanOf = (sk) => !!SIG[sk?.id] && !SIG[sk.id].keepChoreo;

// ------------------------------------------------------------------ ligação com a camada HQ (spellhq.js) e com as magias sem dano
/** prende a assinatura ao contexto HQ: paleta da magia, teto de vivas e contagem pelo nível de FX */
export function attachSig(h) {
  if (h?.sk?.exec?.grand && !h.sk.exec.grand.gs) { h.G = h.sk.exec.grand; h.gk = grandK(h.sk, h.ml ?? 0); }   // 8.28: grande escala
  const sig = sigOf(h?.sk);
  if (!sig) { if (h?.G) { h.live = []; h.cap = GCAP[h.c.lv] ?? 130; h.peak = 0; if (h.c?.p?.id && !h.c.pid) h.c.pid = h.c.p.id; } return h; }   // grande escala sem assinatura: mesmo teto de vivas
  h.sig = sig; h.F = { ...h.F, ...(sig.pal ?? {}) }; h.live = []; h.cap = (h.G ? GCAP : LCAP)[h.c.lv] ?? 115; h.peak = 0;
  if (h.c?.p?.id && !h.c.pid) h.c.pid = h.c.p.id;
  tsmStats.casts++;
  return h;
}
/** 8.28: durante a CUTSCENE a camada da magia divide o celular com a cena: teto de vivas próprio (cena 600/330/150 + isto = ~900/480/200) */
const CINE_HQ = { extreme: 220, ultra: 220, high: 220, medium: 100, low: 30, off: 0 };
export function tsmCineCap(h) {
  if (!h?.c) return h;
  if (!h.live) { h.live = []; h.peak = 0; }
  h.cap = Math.min(h.cap ?? 1e9, CINE_HQ[h.c.lv] ?? 48);
  if (h.c.p?.id && !h.c.pid) h.c.pid = h.c.p.id;
  return h;
}
/** contexto próprio para magias SEM camada HQ (barreiras, invocações, teleporte) */
export function tsmCtx(c, sk, ml = 0) {
  const sig = sigOf(sk); if (!sig || !c || c.k <= 0) return null;
  const k = LK[c.lv] ?? 1; if (k <= 0) return null;
  const fam = famOf(sk), tier = tierOf(sk);
  if (c.p?.id && !c.pid) c.pid = c.p.id;
  tsmStats.casts++;
  const G = sk.exec?.grand && !sk.exec.grand.gs ? sk.exec.grand : null, gk = G ? grandK(sk, ml) : 1;   // 8.31: zonas e rajadas grandes (guia)
  return { c, sk, sig, fam, tier, F: { ...(FAMS[fam] ?? FAMS.arcane), ...(sig.pal ?? {}) }, S: SIZE[tier] * (1 + 0.035 * clamp(ml, 0, 10)), R: Math.max(1.4, (sk.exec?.radius ?? 2.5) * gk),
    k, D: k, lo: c.lv === "low", ml, live: [], cap: (G ? GCAP : LCAP)[c.lv] ?? 115, peak: 0, G, gk };
}
export function tsmCast(h, feet, hand, dur = 0.35, dir) { try { h?.sig?.cast?.(h, feet, hand ?? up(feet, 1.3), dur, dir); } catch { /* efeitos nunca derrubam a habilidade */ } }
export function tsmAct(h, v) { try { h?.sig?.act?.(h, v); } catch { /* ignore */ } }
