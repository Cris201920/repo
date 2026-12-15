// systems/spellcine.js - 10.x CUTSCENE DE MAGIA (pedido: "magias com esse nível de qualidade e com cutscenes").
// Magias de ATAQUE de tier alto ganham uma cena curta (3-5 s) com a câmera do jogador e um espetáculo de partículas "cin_*" (tools/spell_cine.py):
//   abertura (plano aberto) -> aproximação (close no conjurador) -> órbita (carga) -> EXPLOSÃO (clarão branco, ondas, tema) -> tomada final -> câmera volta.
//   Temas: "swords" (espadas de luz colossais caindo em fila com anéis de choque), "dome" (domo de anéis dourados que contrai e explode),
//          "circle" (círculo mágico gigante no céu + coluna de luz sobre o alvo). Cores = família do elemento (data/spellhq.js); luz/físico = dourado.
// REGRA DO JOGO: nada aqui aplica dano. Em magias EM FASES (spellstage.js) a formação dura até o clímax da cena (o dano sai na explosão);
// nas instantâneas/Ultimate a cena é só visual por cima do que já acontece (o "final" explode depois do impacto real).
// CÂMERA: player.camera.setCamera (API) -> comando /camera -> sem câmera (só partículas). SEMPRE camera.clear no fim (fim, erro, morte, saída,
// troca de dimensão, tempo-limite, pular). Jogador imóvel (inputpermission ou lentidão) e invulnerável (resistência) só durante a cena.
// PULAR: agachar 2x. CONFIG: settings.cine = "max" (padrão: só tier máximo/Ultimate) | "all" (Única+) | "off".
// ORÇAMENTO: teto próprio de partículas VIVAS (600/330/150 por nível de FX) + teto compartilhado por jogador (particlewings.liveBudget);
// vida <= 2 s; laço de 1 tick só existe durante a cena; nada roda fora dela. Desligada (ou FX "off"), nenhum caminho antigo muda.
import { system, world } from "@minecraft/server";
import { ctx, emitMany } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { tsmTake } from "./tensuramagic.js";
import { FAMS, famOf, isHQ } from "../data/spellhq.js";
import { tierOf } from "../data/tiers.js";
import { getData } from "../core/db.js";
import { holdCinematic, isCinematic, safeCam } from "./cinematic.js";

export const SPELL_CINE = { enabled: true, camera: true, maxActive: 3 };
const TAG = "etheria_scine";
const CAP = { extreme: 600, ultra: 600, high: 600, medium: 330, low: 150, off: 0 };
const K = { extreme: 1, ultra: 1, high: 1, medium: 0.55, low: 0.25, off: 0 };
const MAXC = { orbs: 200, streaks: 220, circle: 1, swords: 48, shock: 8, flash: 8, beam: 10 };
const ULT_KINDS = new Set(["ultimate", "grand", "colossal"]);
export const cineStats = { scenes: 0, skipped: 0, aborted: 0, calls: 0, parts: 0, peakLive: 0, dropped: 0 };
const active = new Map();   // playerId -> cena
export const isSpellCine = (p) => { try { return active.has(p.id); } catch { return false; } };

const V = (x, y, z) => ({ x, y, z });
const up = (p, h) => V(p.x, p.y + h, p.z);
const ok = (p) => { try { return p.isValid; } catch { return false; } };
const cmd = (p, c) => { try { p.runCommand(c); return true; } catch { return false; } };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const GOLD = { hot: [1, 0.97, 0.82], main: [1, 0.8, 0.32], sec: [1, 0.6, 0.16] };

// ---------------------------------------------------------------- quem ganha cena
export function cineMode(player) { try { return getData(player).settings?.cine ?? "max"; } catch { return "max"; } }
/** a magia merece cena para este jogador agora? (modo, tier, FX, nenhuma outra cena) */
export function cineWanted(player, sk) {
  if (!SPELL_CINE.enabled || !sk?.exec || !ok(player)) return false;
  const mode = cineMode(player); if (mode === "off") return false;
  if (!(isHQ(sk) || ULT_KINDS.has(sk.exec.kind))) return false;
  if (tierOf(sk) < (mode === "all" ? 2 : 3)) return false;
  let lv = "high"; try { lv = getData(player).settings?.fx ?? "high"; } catch { /* ignore */ }
  if (!K[lv]) return false;
  return !active.has(player.id) && active.size < SPELL_CINE.maxActive && !isCinematic(player);
}
export function themeOf(sk) {
  const id = sk.id ?? "", fam = famOf(sk), k = sk.exec.kind;
  if (/megiddo/.test(id)) return "circle";   // 10.x: Megiddo do anime = luz do céu concentrada (selo + coluna), não espadas
  if (/sword|blade|megiddo|sever|sovereign|judg|lance|spear|uriel|michael|justice/.test(id) || fam === "light" || fam === "physical") return "swords";
  if (k === "aoe_self" || k === "field" || k === "storm" || k === "wave" || ["water", "wind", "ice", "space", "gravity"].includes(fam)) return "dome";
  return "circle";
}
/** anéis da cena: dourado (como no vídeo de referência) puxado 25% para a cor do elemento */
function ringPal(P) { const m = (a, b) => a.map((x, i) => x * 0.75 + b[i] * 0.25); return P === GOLD ? GOLD : { hot: m(GOLD.hot, P.hot), main: m(GOLD.main, P.main), sec: m(GOLD.sec, P.sec) }; }
function palette(sk) {
  const fam = famOf(sk);
  if (fam === "light" || fam === "physical" || fam === "arcane") return GOLD;
  const F = FAMS[fam] ?? FAMS.arcane; return { hot: F.hot, main: F.main, sec: F.sec };
}

// ---------------------------------------------------------------- partículas da cena (teto próprio + teto do jogador)
const DEF = {
  orbs: { life: 1.5, stag: 0, r0: 1, r1: 3, b0: 0, b1: 90, a0: 0, span: 360, sw: 0, rj: 0.1, lin: 0, rise: 0, px: 1, py: 0, pz: 0, qx: 0, qy: 0, qz: 1, nx: 0, ny: 1, nz: 0,
    size: 0.3, grow: 0, pulse: 0.15, pf: 600, spin: 0, t0: 0, nf: 4, fps: 8, fin: 8, fo: 2 },
  streaks: { life: 0.8, stag: 0, rad0: 0, dist: 8, fy: 1, up: 0, kl: 0, spread: 0.2, lx: 0, ly: 1, lz: 0, src: 0, lin: 0, w: 0.08, len: 1.6, t1: 4, fin: 30, fo: 1.5 },
  circle: { life: 1.8, size: 8, gin: 0.4, pa: 0.02, rot: 30, a0: 0, tile: 0, fin: 3, fout: 2.5 },
  swords: { life: 1.8, stag: 0, lx: 0, lz: 0, lrand: 0, rr: 0, y0: 0, hh: 18, fall: 0.35, w: 0.9, len: 6 },
  shock: { life: 1, stag: 0.3, s0: 0.5, s1: 8, rj: 0.05, hj: 0, t1: 10, lin: 0, fin: 30, fo: 1.4 },
  flash: { life: 0.5, stag: 0, rad: 0, size: 3, grow: 0.6, spin: 0, t1: 8, lin: 0, fin: 40, fo: 1.6 },
  beam: { life: 1, stag: 0, h: 20, w: 1, gin: 0.25, jit: 0.3, pulse: 0.15, t1: 4, lin: 0, fin: 20, fo: 2 },
};
const COLV = (a, b = a, al = 1) => ({ r: a[0], g: a[1], b: a[2], r2: b[0], g2: b[1], b2: b[2], a: al });
function room(S, now) {
  let n = 0, j = 0;
  for (const e of S.live) if (e[0] > now) { S.live[j++] = e; n += e[1]; }
  S.live.length = j; return (CAP[S.c.lv] ?? 150) - n;
}
/** uma chamada = muitas partículas; n = contagem no FX alto (escala por nível e corta pelo teto de vivas) */
function emit(S, pid, pos, vars, n = 1) {
  if (S.done || !pos) return false;
  const now = system.currentTick, life = Math.min(2, vars.life ?? DEF[pid].life);
  let want = MAXC[pid] === 1 ? 1 : Math.min(MAXC[pid], Math.round(n * (K[S.c.lv] ?? 0)));
  if (want < 1) return false;
  const r = room(S, now); if (r < want) { cineStats.dropped += want - Math.max(0, r); want = Math.floor(r); }
  if (want < 1) return false;
  const got = liveBudget(S.c, now, want, life, 1); if (!got) { cineStats.dropped += want; return false; }
  S.live.push([now + Math.ceil(life * 20), got]);
  const okk = emitMany(S.c, "etheria:cin_" + pid, pos, { ...DEF[pid], ...vars, count: got });
  if (okk) { cineStats.calls++; cineStats.parts += got; S.parts += got; const lv = (CAP[S.c.lv] ?? 150) - room(S, now); if (lv > S.peak) S.peak = lv; if (lv > cineStats.peakLive) cineStats.peakLive = lv; }
  return okk;
}

// ---------------------------------------------------------------- câmera (API -> comando -> nada)
function camTo(S, pos, face, ease) {
  if (!S.camOn) return;
  const p = S.player, loc = safeCam(p.dimension, S.base, pos), e = Math.max(0.05, ease);
  try {
    if (p.camera?.setCamera) { p.camera.setCamera("minecraft:free", { location: loc, facingLocation: face, easeOptions: { easeTime: e, easeType: "InOutSine" } }); S.cam = true; return; }
  } catch { /* versão sem a assinatura: tenta o comando */ }
  const f = (n) => n.toFixed(2);
  if (cmd(p, `camera @s set minecraft:free ease ${f(e)} in_out_sine pos ${f(loc.x)} ${f(loc.y)} ${f(loc.z)} facing ${f(face.x)} ${f(face.y)} ${f(face.z)}`)) { S.cam = true; return; }
  S.camOn = false;   // sem câmera: a cena segue só com partículas
}
function camClear(S) {
  const p = S.player; let done = false;
  try { if (p.camera?.clear) { p.camera.clear(); done = true; } } catch { /* ignore */ }
  if (!done) cmd(p, "camera @s clear");
}
function fadeWhite(S, a, h, b) {
  const p = S.player;
  try { if (p.camera?.fade) { p.camera.fade({ fadeTime: { fadeInTime: a, holdTime: h, fadeOutTime: b }, fadeColor: { red: 1, green: 1, blue: 1 } }); return; } } catch { /* ignore */ }
  cmd(p, `camera @s fade time ${a} ${h} ${b} color 255 255 255`);
}
/** posição de câmera: centro + direção (frente do conjurador girada por ang graus) * R + altura h */
function orbitPos(S, center, ang, R, h) {
  const a = (ang * Math.PI) / 180, f = S.f;
  return V(center.x + (f.x * Math.cos(a) - f.z * Math.sin(a)) * R, center.y + h, center.z + (f.x * Math.sin(a) + f.z * Math.cos(a)) * R);
}

// ---------------------------------------------------------------- limpeza (sempre devolve tudo)
function finish(S, why) {
  if (S.done) return; S.done = true;
  try { if (S.h !== undefined) system.clearRun(S.h); } catch { /* ignore */ }
  try { if (S.to !== undefined) system.clearRun(S.to); } catch { /* ignore */ }
  active.delete(S.id);
  holdCinematic(S.id, false);
  const p = S.player;
  if (ok(p)) {
    if (S.cam) camClear(S);
    if (S.lockPerm) { cmd(p, "inputpermission set @s lateral_movement enabled"); cmd(p, "inputpermission set @s jump enabled"); }
    for (const e of S.fx) { try { p.removeEffect(e); } catch { /* ignore */ } }
    try { p.removeTag(TAG); } catch { /* ignore */ }
  }
  if (why === "pular") cineStats.skipped++;
  else if (why !== "fim") { cineStats.aborted++; if (why !== "cancelada") console.warn(`[Etheria] cena de magia encerrada: ${why}`); }
  try { S.onEnd?.(why); } catch { /* ignore */ }
}
function addFx(S, id, ticks, amp) { try { S.player.addEffect(id, ticks, { amplifier: amp, showParticles: false }); S.fx.push(id); } catch { /* ignore */ } }

// ---------------------------------------------------------------- roteiro
/**
 * Começa a cena. o = { staged: bool (o dano espera o clímax), getAt(): ponto alvo, onSkip(): adianta a liberação }.
 * Devolve { rel (tick do clímax), release(v), abort(why), skipped } ou null (sem cena: quem chamou segue como sempre).
 */
export function beginSpellCine(player, sk, o = {}) {
  try {
    if (!cineWanted(player, sk)) return null;
    const c = ctx(player); c.pid = player.id;
    const tier = tierOf(sk), theme = themeOf(sk), P = palette(sk), G = ringPal(P);
    let f = V(0, 0, 1); try { const w = player.getViewDirection(); const l = Math.hypot(w.x, w.z) || 1; f = V(w.x / l, 0, w.z / l); } catch { /* ignore */ }
    const self = ["aoe_self", "field", "storm", "wave"].includes(sk.exec.kind);
    const rel = o.staged ? (tier >= 3 ? 44 : 36) : 24, len = rel + 48;
    const base = { ...player.location };
    const S = { id: player.id, player, sk, c, f, base, theme, P, G, self, rel, len, t: 0, done: false, cam: false, camOn: SPELL_CINE.camera, lockPerm: false, fx: [], live: [], parts: 0, peak: 0,
      at: null, sneak: false, taps: 0, released: false, staged: !!o.staged, onSkip: o.onSkip, getAt: o.getAt, dim0: player.dimension.id, Sz: tier >= 3 ? 1.25 : 1, Gc: 1 };
    // 8.28: GRANDE ESCALA (data/grandscale.js): enquadramento e formas da cena acompanham a área real (selo de 30-60 blocos, colunas até o céu)
    const gx = sk.exec.grand; if (gx && !gx.gs) { const area = Math.max(sk.exec.radius ?? 0, (gx.seal ?? 0) / 2); S.Gc = clamp(area / 9, 1, 2.8); S.Sz *= clamp(area / 11, 1, 2.4); S.H = gx.H ?? 0; }
    active.set(S.id, S); cineStats.scenes++;
    holdCinematic(S.id, true);
    try { player.addTag(TAG); } catch { /* ignore */ }
    // imóvel e invulnerável SÓ durante a cena (agachar continua livre para poder pular)
    S.lockPerm = cmd(player, "inputpermission set @s lateral_movement disabled") && cmd(player, "inputpermission set @s jump disabled");
    if (!S.lockPerm) { addFx(S, "slowness", len + 10, 6); addFx(S, "jump_boost", len + 10, 200); }
    addFx(S, "resistance", len + 10, 4);
    const target = () => { if (S.at) return S.at; let a; try { a = S.getAt?.(); } catch { a = null; } return self || !a ? up(base, 0) : a; };
    S.h = system.runInterval(() => {
      try {
        if (S.done) return;
        if (!ok(player)) return finish(S, "jogador inválido");
        try { if (player.dimension.id !== S.dim0) return finish(S, "dimensão"); } catch { return finish(S, "dimensão"); }
        let sn = false; try { sn = !!player.isSneaking; } catch { /* ignore */ }
        if (sn && !S.sneak && ++S.taps >= 2 && S.skipAt === undefined) {   // agachar 2x: pula (nas fases, a magia sai já e a cena fecha na liberação)
          if (!S.staged || S.relT !== undefined) return finish(S, "pular");
          S.skipAt = S.t; try { S.onSkip?.(); } catch { /* ignore */ }
        }
        S.sneak = sn;
        script(S, S.t, target);
        S.t++;
        if (S.t > Math.max(len, (S.ext ?? 0) + 40)) finish(S, "fim");
      } catch (e) { console.warn(`[Etheria] cena de magia: ${e}`); finish(S, "erro"); }
    }, 1);
    S.to = system.runTimeout(() => finish(S, "tempo limite"), len + 40);   // rede de segurança: câmera e controle nunca ficam presos
    return {
      rel, theme,
      get skipped() { return S.skipAt !== undefined; },
      /** clímax: chamado quando a magia (em fases) é liberada; T = ticks até o impacto real */
      release(v, T = 0) { if (S.done) return; S.at = v?.at ?? S.at; S.relT = S.t + Math.max(0, Math.round(T)); if (S.skipAt !== undefined) finish(S, "pular"); },
      abort(why = "cancelada") { finish(S, why); },
    };
  } catch (e) { console.warn(`[Etheria] beginSpellCine: ${e}`); const S = active.get(player?.id); if (S) finish(S, "erro ao iniciar"); return null; }
}
/** caminho instantâneo (skillfx.playSkillFx / Ultimate): cena só visual, com o "final" depois do impacto real */
export function cineInstant(player, sk, geo = {}) {
  const at = geo.at ?? geo.to;
  return beginSpellCine(player, sk, { staged: false, getAt: () => at });
}

function script(S, t, target) {
  const { rel: R, len: L, P, G, Sz } = S, b = S.base, chest = up(b, 1.3);
  const at = target(), g = V(at.x, Math.floor(at.y + 0.01) + 0.05, at.z);
  const mid = V((b.x + at.x) / 2, (b.y + at.y) / 2, (b.z + at.z) / 2), D = Math.hypot(at.x - b.x, at.z - b.z);
  // clímax: impacto real (fases: liberação + trajeto) ou o tick planejado (instantânea: "final" depois do impacto real)
  if (S.ext === undefined && (S.staged ? S.relT !== undefined && t >= S.relT : t >= R)) { S.ext = t; explode(S, g, at); }
  const ex = S.ext ?? -999;
  // ---------------- CÂMERA: abertura -> aproximação -> órbita -> plano aberto do clímax -> órbita lenta -> sobre o ombro -> volta
  const Gc = S.Gc;   // 8.28: planos abertos mais longe nas magias em grande escala
  if (t === 0) camTo(S, S.theme === "dome" ? orbitPos(S, b, 150, 17 * Gc, 5 * Gc) : orbitPos(S, b, 150, 12 * Gc, 6 * Gc), Gc > 1 ? up(b, 1.3 + 3 * (Gc - 1)) : chest, 0.6);
  else if (t === Math.round(R * 0.3)) camTo(S, orbitPos(S, b, 32, 3.9, 1.9), up(b, 1.5), (R * 0.3) / 20);
  else if (t === Math.round(R * 0.62)) camTo(S, orbitPos(S, b, -70, 4.4, 2.5), chest, (R * 0.32) / 20);
  else if (t === R - 3) camTo(S, S.self ? orbitPos(S, b, 160, 12 * Gc, 8 * Gc) : orbitPos(S, mid, 100, Math.max(11 * Gc, D * 0.85), 7 * Gc), up(g, 2 + 3 * (Gc - 1)), 0.3);
  else if (t === R + 14) {
    if (S.theme === "circle") camTo(S, orbitPos(S, g, 140, 9 * Gc, 0.6 + Gc), up(g, 11 * Gc), 1.0);   // contra-plongée: coluna e círculo no céu
    else camTo(S, S.self ? orbitPos(S, b, 250, 11 * Gc, 5 * Gc) : orbitPos(S, mid, 150, Math.max(10 * Gc, D * 0.8), 5 * Gc), up(g, 2 + 2 * (Gc - 1)), 1.2);
  }
  else if (t === L - 16) camTo(S, orbitPos(S, b, 200, 4.4, 2.4), up(g, 1.5), 0.7);
  // ---------------- FORMAR: círculo gigante + nuvem de anéis tomando forma
  if (t === 0) {
    emit(S, "circle", up(b, 0.06), { size: 6.5 * Sz, life: 1.9, rot: 35, tile: 0, ...COLV(P.main, P.main, 0.95) });
    if (S.theme === "dome") emit(S, "orbs", b, { ...COLV(G.hot, G.main), life: 1.9, stag: 0.25, r0: 9.5, r1: 6.2 * Sz, b0: 5, b1: 90, sw: 25, rj: 0.06, size: 0.5, fo: 3 }, 190);
    else if (S.theme === "swords") {   // asas de anéis atrás do conjurador + coroa
      const r = V(-S.f.z, 0, S.f.x), back = V(-S.f.x, 0, -S.f.z);
      for (const [a0, span] of [[8, 72], [100, 72]]) emit(S, "orbs", up(b, 1.5), { ...COLV(G.hot, G.main), life: 1.9, stag: 0.6, r0: 0.6, r1: 5.2 * Sz, b0: 90, b1: 90, a0, span, rj: 0.45, lin: 0.2,
        px: r.x, py: 0, pz: r.z, qx: 0, qy: 1, qz: 0, nx: back.x, ny: 0, nz: back.z, size: 0.3, fo: 3 }, 70);
      emit(S, "orbs", up(b, 2.6), { ...COLV(G.hot, G.main), life: 1.9, stag: 0.3, r0: 3, r1: 1.1, b0: 90, b1: 90, sw: 90, rj: 0.05, size: 0.22, fo: 3 }, 26);
    } else emit(S, "orbs", up(g, 0.5), { ...COLV(G.hot, G.main), life: 1.9, stag: 0.6, r0: 9, r1: 3.2 * Sz, b0: 0, b1: 150, sw: 60, rj: 0.2, rise: 0.5, size: 0.3, fo: 2.5 }, 140);
  }
  if (S.theme === "circle" && t === Math.round(R * 0.3)) emit(S, "circle", up(g, 15 * Gc), { size: 11 * Sz, life: 1.9, rot: -22, tile: 1, gin: 0.6, ...COLV(P.hot, P.hot, 0.9) });
  // ---------------- CARREGAR: riscas convergindo para o peito, segunda camada de anéis pulsando, coluna fina
  if (t === Math.round(R * 0.45) || t === Math.round(R * 0.65) || t === Math.round(R * 0.85))
    emit(S, "streaks", chest, { ...COLV(P.hot, P.main), life: 0.75, rad0: 9 * Sz, dist: -9 * Sz, fy: 0.55, lin: 1, w: 0.07, len: 2.2, fo: 0.8 }, 70);
  if (t === Math.round(R * 0.6)) {
    emit(S, "circle", up(b, 0.08), { size: 7.5 * Sz, life: 1.9, rot: -28, tile: 1, gin: 0.15, ...COLV(P.hot, P.hot, 0.8) });
    if (S.theme === "dome") emit(S, "orbs", b, { ...COLV(G.main, G.hot), life: 1.3, r0: 6.4 * Sz, r1: 5.6 * Sz, b0: 5, b1: 90, sw: -40, rj: 0.08, size: 0.55, pulse: 0.35, fo: 3 }, 170);
    else emit(S, "orbs", chest, { ...COLV(G.main, G.hot), life: 1.2, stag: 0.4, r0: 4.5, r1: 0.4, b0: 0, b1: 180, sw: 180, rj: 0.2, size: 0.22, fo: 1.5 }, 60);
  }
  if (S.theme === "circle" && t === Math.round(R * 0.75)) emit(S, "beam", g, { ...COLV(P.hot, P.main, 0.7), life: 0.7, h: 16, w: 0.35, gin: 0.5, jit: 0.1 }, 2);
  if (t === R - 6) emit(S, "flash", chest, { ...COLV(P.hot, P.main), life: 0.4, size: 0.9, grow: 1.5, t1: 6 }, 2);
  // ---------------- EXPLOSÃO (no impacto real das magias em fases)
  if (t === ex + 10) {
    emit(S, "shock", g, { ...COLV(P.main, P.sec, 0.8), life: 0.9, stag: 0.2, s0: 2, s1: 11 * Sz, t1: 9 }, 2);
    emit(S, "orbs", g, { ...COLV(G.hot, G.main), life: 1.9, stag: 0.7, r0: 1, r1: 6 * Sz, b0: 0, b1: 85, rise: 1.6, rj: 0.4, lin: 0.4, size: 0.13, t0: 11, nf: 1, fo: 1.2 }, 90);
  }
  if (t === ex + 18) emit(S, "orbs", up(g, 0.6), { ...COLV(G.main, G.sec, 0.85), life: 1.9, stag: 0.4, r0: 5 * Sz, r1: 9 * Sz, b0: 10, b1: 95, sw: 12, rj: 0.2, size: 0.3, pulse: 0.3, fo: 1.4 }, 120);
  if (S.theme === "circle" && t === ex + 16) emit(S, "circle", up(g, 15 * S.Gc), { size: 12 * Sz, life: 1.9, rot: 60, tile: 1, gin: 0.1, ...COLV(P.hot, P.hot, 0.85) });
  if (t === ex + 22) emit(S, "streaks", up(g, 1), { ...COLV(P.hot, P.main, 0.8), life: 1.2, rad0: 1, dist: 7, fy: 0.4, up: 0.5, w: 0.05, len: 1.1, fo: 1 }, 60);
  // espadas: a fila colossal pousa uma a uma depois da explosão
  if (S.theme === "swords" && S.swords) for (const s of S.swords) if (t === s.t) landing(S, s.p);
}
function explode(S, g, at) {
  const { P, G, Sz } = S;
  if (S.cam) fadeWhite(S, 0.03, 0.05, 0.35);   // transição branca curta (clarão)
  if (S.Gc > 1) { try { for (const q of S.player.dimension.getPlayers({ location: g, maxDistance: 24 * S.Gc })) cmd(q, `camerashake add @s ${Math.min(0.6, 0.2 + 0.12 * S.Gc).toFixed(2)} 1.2 positional`); } catch { /* ignore */ } }   // 8.28
  try { S.player.playSound("random.explode", { volume: 1, pitch: 0.7 }); S.player.playSound("ambient.weather.thunder", { volume: 0.7, pitch: 1.2 }); } catch { /* ignore */ }
  emit(S, "flash", up(g, 1.2), { ...COLV(P.hot, P.main), life: 0.55, size: 4.5 * Sz, grow: 0.8, rad: 0.6, t1: 8, spin: 40 }, 3);
  emit(S, "shock", g, { ...COLV(P.hot, P.main), life: 1.2, stag: 0.45, s0: 0.8, s1: 14 * Sz, t1: 10 }, 4);
  emit(S, "streaks", up(g, 1), { ...COLV(P.hot, P.main), life: 0.9, rad0: 0.5, dist: 15 * Sz, fy: 0.75, up: 0.15, w: 0.09, len: 2.6, fo: 1.3 }, 190);
  emit(S, "orbs", up(g, 1), { ...COLV(G.hot, G.sec), life: 1.4, r0: 1.5, r1: 12 * Sz, b0: 0, b1: 120, rj: 0.25, size: 0.34, fo: 1.6 }, 140);
  if (S.theme === "swords") {   // fila de espadas colossais do conjurador até além do alvo + chuva de espadas pequenas na área
    const dx = at.x - S.base.x, dz = at.z - S.base.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, n = 7, step = Math.max(2.2, Math.min(4, (l + 6) / n));
    S.swords = [];
    for (let i = 0; i < n; i++) {
      const p = V(S.base.x + ux * (3 + i * step), g.y, S.base.z + uz * (3 + i * step)), t0 = S.t + i * 3;
      system.runTimeout(() => emit(S, "swords", p, { life: 1.9, hh: 26, y0: 4.5, fall: 0.4, w: 1.1 * Sz, len: 7 * Sz, r: 1, g: 0.95, b: 0.85, a: 1 }, 1), Math.max(1, i * 3));
      S.swords.push({ t: t0 + 8, p });
    }
    emit(S, "swords", g, { life: 1.8, stag: 0.8, rr: 8 * Sz, hh: 16, y0: 1.2, fall: 0.3, w: 0.28, len: 1.7, r: 1, g: 0.92, b: 0.75, a: 1 }, 36);
  } else if (S.theme === "dome") {
    emit(S, "orbs", up(S.base, 0), { ...COLV(G.hot, G.main), life: 1.5, r0: 6 * Sz, r1: 15 * Sz, b0: 5, b1: 90, sw: 30, rj: 0.05, size: 0.42, fo: 2 }, 160);
    emit(S, "circle", up(g, 0.1), { size: 13 * Sz, life: 1.2, rot: 80, tile: 0, gin: 0.1, ...COLV(P.hot, P.hot, 1) });
  } else {
    emit(S, "beam", g, { ...COLV(P.hot, P.main), life: 1.3, h: Math.max(30, S.H ?? 0), w: 2.4 * Sz, gin: 0.12, jit: 0.8, pulse: 0.2 }, 5);
    emit(S, "beam", g, { ...COLV([1, 1, 1], P.hot), life: 0.9, h: Math.max(30, S.H ?? 0), w: 0.9 * Sz, gin: 0.08, jit: 0.2 }, 3);
    emit(S, "circle", up(g, 15 * S.Gc), { size: 13 * Sz, life: 1.0, rot: 120, tile: 0, gin: 0.05, ...COLV(P.hot, P.hot, 1) });
  }
}
function landing(S, p) {
  const { P } = S;
  emit(S, "shock", p, { ...COLV(P.hot, P.main), life: 0.7, stag: 0.15, s0: 0.4, s1: 5, t1: 9 }, 2);
  emit(S, "flash", up(p, 0.8), { ...COLV(P.hot, P.main), life: 0.3, size: 1.6, grow: 0.5, t1: 6 }, 1);
  emit(S, "streaks", up(p, 0.4), { ...COLV(P.hot, P.main), life: 0.5, dist: 4, fy: 0.35, up: 0.35, w: 0.06, len: 1.2 }, 22);
}

// ---------------------------------------------------------------- MAGIAS COMUNS (tier médio): acentos com a mesma biblioteca, no orçamento da magia (spellhq)
const AMAX = { orbs: 60, streaks: 70, shock: 3, flash: 3, beam: 3, circle: 1, swords: 12 };
function hE(h, pid, pos, vars, n) {
  if (!h || h.left <= 0 || !pos) return false;
  let count = 1;
  if (AMAX[pid] > 1) { count = Math.min(AMAX[pid], Math.round(n * h.D), h.left); if (count < 2) return false; }
  if (h.live) { count = tsmTake(h, count, Math.min(2, (vars.life ?? DEF[pid].life) + (vars.stag ?? 0)), AMAX[pid] > 1 ? 2 : 1); if (!count) return false; }   // teto de vivas das magias Tensura
  h.left -= count;
  return emitMany(h.c, "etheria:cin_" + pid, pos, { ...DEF[pid], ...vars, count });
}
/** conjuração: anéis do elemento convergindo para a mão (e riscas de carga nas Únicas) */
export function accentCast(h, feet, hand, dur) {
  if (!h || h.tier < 1) return;
  const F = h.F, c = COLV(F.hot, F.main);
  hE(h, "orbs", hand, { ...c, life: Math.min(2, dur + 0.35), stag: dur * 0.4, r0: 1.6 * h.S, r1: 0.1, b0: 0, b1: 180, sw: 200, rj: 0.25, size: 0.12 * h.S, fo: 1.2 }, 12 + 6 * h.tier);
  if (h.tier >= 2) hE(h, "streaks", hand, { ...c, life: Math.min(2, dur + 0.2), rad0: 3 * h.S, dist: -3 * h.S, lin: 1, fy: 0.6, w: 0.04, len: 0.9, fo: 0.8 }, 18);
}
/** impacto: forma própria por elemento + anel de choque e riscas */
export function accentImpact(h, g, R) {
  if (!h || h.tier < 1 || !g) return;
  const F = h.F, c = COLV(F.hot, F.main), S = h.S, fam = h.fam;
  hE(h, "shock", g, { ...c, life: 0.8, stag: 0.25, s0: 0.4, s1: R * 1.25, t1: fam === "earth" || fam === "gravity" ? 10 : 9, a: 0.85 }, 2);
  const burst = { ...c, life: 0.6, rad0: 0.3, dist: R * 1.1, w: 0.05 * S, len: 0.9 * S, fo: 1.3 };
  const A = ACC[fam] ?? ACC.arcane;
  A(h, g, R, S, c, burst);
}
const ACC = {
  fire: (h, g, R, S, c, b) => { hE(h, "orbs", g, { ...COLV(h.F.hot, h.F.sec), life: 1.1, r0: R * 0.3, r1: R * 0.6, b0: 0, b1: 40, rise: 2.5, rj: 0.4, lin: 0.4, size: 0.14 * S, t0: 5, nf: 1, fo: 1.2 }, 26); hE(h, "streaks", up(g, 0.3), { ...b, fy: 0.5, up: 0.7 }, 24); },
  ice: (h, g, R, S, c, b) => { hE(h, "orbs", up(g, 0.2), { ...c, life: 0.9, r0: R * 0.2, r1: R, b0: 90, b1: 90, sw: 40, rj: 0.15, size: 0.16 * S, t0: 11, nf: 1 }, 22); hE(h, "streaks", up(g, 0.4), { ...b, fy: 0.15 }, 24); },
  lightning: (h, g, R, S, c, b) => { hE(h, "flash", up(g, 0.8), { ...c, life: 0.25, size: 1.2 * S, grow: 0.8, t1: 8 }, 2); hE(h, "streaks", up(g, 0.6), { ...b, life: 0.35, len: 1.6 * S, dist: R * 1.4 }, 34); },
  water: (h, g, R, S, c, b) => { hE(h, "orbs", g, { ...c, life: 1.0, r0: R * 0.3, r1: R * 0.9, b0: 5, b1: 90, rj: 0.1, size: 0.15 * S, fo: 1.5 }, 30); hE(h, "shock", up(g, 0.03), { ...c, life: 1.0, stag: 0.4, s0: 0.5, s1: R * 1.6, t1: 9, a: 0.6 }, 2); },
  earth: (h, g, R, S, c, b) => { hE(h, "streaks", up(g, 0.2), { ...COLV(h.F.hot, h.F.sec), ...b, fy: 0.3, up: 0.45, fo: 1 }, 26); },
  wind: (h, g, R, S, c, b) => { hE(h, "orbs", up(g, 0.4), { ...c, life: 0.9, r0: R * 0.3, r1: R * 1.1, b0: 70, b1: 90, sw: 480, rise: 1.2, rj: 0.2, size: 0.12 * S, t0: 11, nf: 1 }, 30); },
  light: (h, g, R, S, c, b) => { hE(h, "beam", g, { ...c, life: 0.8, h: 10 + 3 * h.tier, w: 0.5 * S, gin: 0.15, jit: 0.3 }, 2); hE(h, "orbs", up(g, 2.2), { ...c, life: 1.2, r0: R * 0.4, r1: R * 0.7, b0: 90, b1: 90, sw: 90, rj: 0.1, size: 0.15 * S }, 22);
    if (h.tier >= 2) hE(h, "swords", g, { life: 1.4, stag: 0.5, rr: R * 0.9, hh: 12, y0: 0.9, fall: 0.25, w: 0.2 * S, len: 1.2 * S, r: 1, g: 0.93, b: 0.8, a: 1 }, 8); },
  shadow: (h, g, R, S, c, b) => { hE(h, "orbs", up(g, 0.6), { ...COLV(h.F.main, h.F.hot), life: 0.7, r0: R * 1.4, r1: 0.3, b0: 30, b1: 150, sw: 160, rj: 0.2, lin: 1, size: 0.16 * S, fo: 0.6 }, 30); },
  poison: (h, g, R, S, c, b) => { hE(h, "orbs", g, { ...c, life: 1.4, stag: 0.6, r0: R * 0.2, r1: R * 0.8, b0: 0, b1: 80, rise: 0.8, rj: 0.4, size: 0.14 * S, t0: 12, nf: 1 }, 24); },
  space: (h, g, R, S, c, b) => { hE(h, "flash", up(g, 0.8), { ...c, life: 0.35, size: 1.5 * S, t1: 6, spin: 90 }, 2); hE(h, "streaks", up(g, 0.8), { ...b, fy: 1 }, 28); },
  gravity: (h, g, R, S, c, b) => { hE(h, "orbs", up(g, 0.3), { ...COLV(h.F.hot, h.F.main), life: 0.6, r0: R * 1.3, r1: 0.2, b0: 80, b1: 90, sw: 220, lin: 1, size: 0.14 * S, fo: 0.5 }, 30); },
  blood: (h, g, R, S, c, b) => { hE(h, "streaks", up(g, 0.5), { ...b, fy: 0.6, up: 0.3 }, 28); },
  arcane: (h, g, R, S, c, b) => { hE(h, "orbs", up(g, 0.3), { ...c, life: 1.0, r0: R * 0.5, r1: R * 0.8, b0: 90, b1: 90, sw: 120, rise: 1, rj: 0.1, size: 0.15 * S }, 24); hE(h, "streaks", up(g, 0.6), b, 18); },
  physical: (h, g, R, S, c, b) => { hE(h, "streaks", up(g, 0.4), { ...b, fy: 0.4 }, 24); },
};

export function startSpellCine() {
  world.afterEvents.entityDie.subscribe((ev) => { try { const S = active.get(ev.deadEntity?.id); if (S) finish(S, "morte"); } catch { /* ignore */ } });
  world.beforeEvents.playerLeave.subscribe((ev) => { try { const S = active.get(ev.player?.id); if (S) system.run(() => finish(S, "saída")); } catch { /* ignore */ } });
  world.afterEvents.playerSpawn.subscribe((ev) => {      // restos de uma sessão interrompida: devolve câmera e controle
    try {
      const p = ev.player; if (!p.hasTag(TAG) || active.has(p.id)) return;
      try { if (p.camera?.clear) p.camera.clear(); else cmd(p, "camera @s clear"); } catch { cmd(p, "camera @s clear"); }
      cmd(p, "inputpermission set @s lateral_movement enabled"); cmd(p, "inputpermission set @s jump enabled"); p.removeTag(TAG);
    } catch { /* ignore */ }
  });
}
