// systems/flight.js - VOO LIVRE (habilidade passiva "free_flight").
// HONESTIDADE TÉCNICA: @minecraft/server 1.17.0 NÃO expõe o voo nativo do modo Criativo (não há como ligar "mayfly"/isFlying em um jogador
// de sobrevivência). Este voo é, portanto, um CONTROLADOR POR SCRIPT usando só APIs estáveis (isJumping, isSneaking, isOnGround, getVelocity,
// applyKnockback, addEffect). Não é o voo criativo nativo. 10.x: VOO REFINADO (matemática em systems/flightctl.js):
//   - decolar: tocar pular 2x rápido (no ar), ou SEGURAR pular ~0,45 s no ar -> impulso suave para cima (sem tranco);
//   - subir: segurar pular (ou olhar para cima andando); descer: agachar (celular: 1 toque desce até ~4 s / até pousar);
//   - pairar: MANTÉM A ALTITUDE (controle com zona morta e rampa): não sobe/desce tremendo;
//   - horizontal: ganho de velocidade progressivo, curvas em arco, inércia ao soltar (para em ~0,6-1 s); limite por estágio da raça;
//   - pousar: perto do chão a descida desacelera sozinha e toca o chão devagar; a queda lenta evita dano de queda.
// Estado: d.flight = { on } é salvo com o jogador (sobrevive a morte, relog, troca de dimensão). O estado "no ar" é só de sessão e é limpo ao morrer/sair.
import { world, system } from "@minecraft/server";
import { getData, markDirty } from "../core/db.js";
import { FLIGHT } from "../config.js";
import { hasSkill, grantSkill } from "./skills.js";
import { say } from "../core/utils.js";
import { RACES } from "../data/races.js";
import { formOfPlayer } from "../data/lineages.js";
import { wingedStage } from "./raceparts.js";
import { takeoffFx, iceWingFx, iceWings } from "./flightfx.js";
import { superStep, endSuper } from "./superflight.js";
import { newCtl, pushCmd, resetCmd, learnLag, readInput, stepHoriz, stepVert, modeStep, leanTarget, leanStep, LEAN_NEUTRAL } from "./flightctl.js";

const st = new Map();   // playerId -> estado de sessão do voo (ver newState)
export const flightOn = (d) => d.flight?.on !== false;                  // padrão: ligada ao desbloquear
export const flightUnlocked = (d) => hasSkill(d, FLIGHT.skill);
/** 8.30: a Besta Real do leão (Carrion) tem asas: voa enquanto a forma durar */
export const royalWings = (p) => { try { return p.getProperty("etheria:bform") === 3 && p.getProperty("etheria:bsp") === 0; } catch { return false; } };
export const isFlying = (p) => !!st.get(p.id)?.air;
export const dropFlight = (id) => { st.delete(id); };

const eff = (p, id, ticks, amp = 0) => { try { p.addEffect(id, ticks, { amplifier: amp, showParticles: false }); } catch { /* ignore */ } };
const unEff = (p, id) => { try { p.removeEffect(id); } catch { /* ignore */ } };
// 6.58: estado visual do voo para as asas/caudas (RP): 0 chão · 1 pairando · 2 subindo/decolando · 3 planando/voo rápido · 4 descendo
const FLY_PROP = "etheria:fly";
// 10.x: inclinação do corpo (RP animation.etheria.flight_lean): código = arfagem(0..20, (i-2)*4°) * 11 + rolagem(0..10, (i-5)*2°); 27 = neutro
const LEAN_PROP = "etheria:flean";
function setMode(p, s, m) { if (s.mode === m) return; s.mode = m; s.c.mode = m; try { p.setProperty(FLY_PROP, m); } catch { /* ignore */ } }
function setLean(p, s, code) { if (s.lean === code) return; s.lean = code; try { p.setProperty(LEAN_PROP, code); } catch { /* BP antigo */ } }
/** volta a inclinação ao neutro aos poucos (pouso / chão) */
function easeLean(p, s) { setLean(p, s, s.c.lp === 2 && s.c.lr === 5 ? LEAN_NEUTRAL : leanStep(s.c, 0, 0, 2)); }
function newState() { return { air: false, held: 0, ground: 0, taps: 0, lastJump: false, tapAt: -99, t: 0, mode: -1, lean: -1, vx: 0, vz: 0, vy: 0, c: newCtl(), capT: -999, mul: 1, sneakArm: true, sneakT: 0 }; }

/** liga/desliga a habilidade (menu e !voo). Desligar em pleno ar é seguro: queda lenta por safeTicks. */
export function setFlightOn(player, on) {
  const d = getData(player);
  if (!flightUnlocked(d)) return { ok: false, msg: "Voo Livre ainda está bloqueado." };
  d.flight = { ...(d.flight ?? {}), on: !!on }; markDirty(player);
  if (!on) land(player, true);
  return { ok: true, msg: on ? "§bVoo Livre ativado. §7Toque pular 2x (ou segure no ar) para decolar." : "§7Voo Livre desativado. Você desce em segurança." };
}
export const toggleFlight = (player) => setFlightOn(player, !flightOn(getData(player)));

function land(p, safe) {
  const s = st.get(p.id); if (s) { s.air = false; s.held = 0; s.ground = 0; s.taps = 0; s.c.lift = 0; s.c.holdY = null; setMode(p, s, 0); }
  try { endSuper(p); } catch { /* ignore */ }
  unEff(p, "levitation");
  if (safe) eff(p, "slow_falling", FLIGHT.safeTicks, 0);
}

function inactiveGameMode(p) { try { const g = p.getGameMode?.(); return g === "creative" || g === "spectator" || g === "Creative" || g === "Spectator"; } catch { return false; } }
// formas que não inclinam o corpo (dragão/slime/mímico/forma de fera têm animações próprias)
function noLean(p) {
  try { const lf = p.getProperty("etheria:lform"); if (lf === "true" || lf === "draconic") return true; if (p.getProperty("etheria:slime") || (p.getProperty("etheria:mimic") ?? 0) > 0 || (p.getProperty("etheria:bform") ?? 0) > 0) return true; } catch { /* ignore */ }
  return false;
}
/** 10.x: velocidade máxima pelo estágio da raça (profundidade na árvore de evolução), Lord e forma dracônica */
function speedMul(d) {
  try {
    if (FLIGHT.trueDragonForm && ["true", "draconic"].includes(formOfPlayer(d))) return FLIGHT.dragonFormMul;
    for (const r of Object.values(RACES)) {
      let s = r.stages?.[d.raceStage]; if (!s) continue;
      let depth = 0; for (let c = s; c?.from && depth < 9; c = r.stages[c.from]) depth++;
      const tab = FLIGHT.stageMul; let m = tab[Math.min(depth, tab.length - 1)];
      if (/_ld$|^demon_4$/.test(d.raceStage)) m += FLIGHT.lordBonus;
      return m;
    }
  } catch { /* ignore */ }
  return 1;
}
/** altura até o chão sólido logo abaixo (até FLIGHT.cushion + 2 blocos), ou null */
function groundBelow(p) {
  const l = p.location, max = FLIGHT.cushion + 2;
  try {
    const hit = p.dimension.getBlockFromRay(l, { x: 0, y: -1, z: 0 }, { maxDistance: max, includeLiquidBlocks: true, includePassableBlocks: false });
    if (!hit?.block) return null;
    return Math.max(0, l.y - (hit.block.location.y + (hit.faceLocation?.y ?? 1)));
  } catch { /* API indisponível: procura bloco a bloco */ }
  try {
    for (let i = 0; i <= max; i++) { const b = p.dimension.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y) - i, z: Math.floor(l.z) }); if (b && !b.isAir && !b.isLiquid) return Math.max(0, l.y - (Math.floor(l.y) - i + 1)); }
  } catch { /* fora do mundo */ }
  return null;
}

/** 10.x: VOO REFINADO. Um passo por jogador por tick (sem varrer entidades). O movimento é ESCRITO a cada tick com applyKnockback
 *  (definir velocidade): o alvo muda sempre em rampa (aceleração limitada), então não há trancos nem oscilação ao pairar. */
export function stepFlight(p) {
  const d = getData(p);
  let s = st.get(p.id); if (!s) { s = newState(); st.set(p.id, s); }
  s.t++;
  if (!(flightUnlocked(d) || royalWings(p)) || !flightOn(d) || inactiveGameMode(p)) { if (s.air) land(p, true); else setMode(p, s, 0); easeLean(p, s); return; }
  if (p.isGliding || p.isInWater || p.isClimbing) { if (s.air) land(p, true); s.held = 0; easeLean(p, s); return; }
  let jump = false, sneak = false, ground = false, sprint = false;
  try { jump = !!p.isJumping; sneak = !!p.isSneaking; ground = !!p.isOnGround; sprint = !!p.isSprinting; } catch { /* ignore */ }
  // decolar: tocar pular 2x rápido (o 2º toque já no ar, como no criativo) ou SEGURAR pular no ar (contínuo; pulos normais não decolam)
  const edge = jump && !s.lastJump; s.lastJump = jump;
  if (edge) { s.taps = !ground && s.t - s.tapAt <= FLIGHT.tapWindow ? 2 : 1; s.tapAt = s.t; }
  s.held = jump && !ground ? s.held + 1 : jump ? s.held : 0;
  let v = { x: 0, y: 0, z: 0 }; try { v = p.getVelocity(); } catch { /* ignore */ }
  const c = s.c;
  if (!s.air) {
    if (s.held >= FLIGHT.holdJump || s.taps >= 2) {
      s.air = true; s.ground = 0; s.taps = 0; s.sneakArm = !sneak; s.sneakT = 0; s.held = 0;
      // continuidade: parte da velocidade que o jogador já tinha (sem parar seco nem dar solavanco para cima)
      s.vx = v.x; s.vz = v.z; resetCmd(c, v.x, v.z); c.vy = Math.max(0, Math.min(FLIGHT.takeoffRise, v.y)); c.lift = FLIGHT.liftTicks; c.holdY = null; c.acc = 0.5; s.sentVy = v.y;
      eff(p, "slow_falling", FLIGHT.safeTicks, 0); unEff(p, "levitation"); takeoffFx(p); modeStep(c, 0, 1, 2); setMode(p, s, 2);
    } else { setMode(p, s, 0); easeLean(p, s); return; }
  }
  if (FLIGHT.staminaPerSec > 0) {
    const cost = FLIGHT.staminaPerSec / 20;
    if ((d.stamina ?? 0) < cost) { land(p, true); say(p, "§7[Voo] sem energia: pouso controlado."); return; }
    d.stamina -= cost;
  }
  if (s.t - s.capT >= 200) { s.capT = s.t; s.mul = speedMul(d); }
  const cap = (sprint ? FLIGHT.sprintSpeed : FLIGHT.speed) * s.mul, capRef = FLIGHT.sprintSpeed * s.mul;
  let pitch = 0; try { pitch = p.getRotation().x; } catch { /* ignore */ }   // + olhando para baixo
  let hint = null; try { const mv = p.inputInfo?.getMovementVector?.(); if (mv && typeof mv.x === "number") hint = Math.hypot(mv.x, mv.y) > 0.2; } catch { /* API sem inputInfo */ }
  learnLag(c, v.y, s.sentVy ?? 0);
  const inp = readInput(c, v, FLIGHT, hint);
  // 8.1: SUPER VOO (systems/superflight.js) — segurar o movimento no ar (ou correr) -> voa para onde a câmera aponta
  s.vy = c.vy; s.superLean = null;
  const sup = superStep(p, { moving: inp.moving, sprint, sneak, ground, s, cap });
  if (sup === "land") { land(p, true); setLean(p, s, LEAN_NEUTRAL); c.lp = 2; c.lr = 5; return; }
  if (sup === "fly") {
    pushCmd(c, s.vx, s.vz); c.vy = s.vy; s.sentVy = s.vy; c.holdY = null; modeStep(c, 0, 1, 3); setMode(p, s, 3);
    if (s.superLean !== null && !noLean(p)) { setLean(p, s, leanStep(c, s.superLean, 0, 3)); }
    else { c.lp = 2; c.lr = 5; setLean(p, s, LEAN_NEUTRAL); }
    return;
  }
  if (sup === "handover") { c.vy = s.vy; c.holdY = null; c.lp = noLean(p) ? 2 : 20; c.lr = 5; c.head = null; c.hsPrev = Math.hypot(s.vx, s.vz); }   // saiu do super voo: continua da velocidade atual
  // 6.58b: agachar no CELULAR é alternado (fica ligado). Só conta como "descer" se foi apertado DEPOIS de decolar e por até
  // FLIGHT.sneakMax ticks seguidos; para descer mais, solte e aperte de novo. Agachado ao decolar = ignorado até soltar.
  if (!sneak) { s.sneakArm = true; s.sneakT = 0; } else if (s.sneakArm) s.sneakT++;
  const sneakDown = sneak && s.sneakArm && s.sneakT <= FLIGHT.sneakMax;
  // horizontal
  const h = sup === "handover" ? stepHoriz(c, inp, cap, FLIGHT, s.vx, s.vz) : stepHoriz(c, inp, cap, FLIGHT); s.vx = h.ux; s.vz = h.uz;
  const hs = Math.hypot(h.ux, h.uz);
  // vertical: pular sobe, agachar desce; andando e OLHANDO para cima/baixo (além de lookDead°) sobe/desce proporcional
  const rise = FLIGHT.rise * (0.6 + 0.4 * s.mul);
  let look = null;
  if (inp.moving && Math.abs(pitch) > FLIGHT.lookDead) {
    const k = Math.min(1, (Math.abs(pitch) - FLIGHT.lookDead) / (FLIGHT.lookFull - FLIGHT.lookDead));
    look = Math.max(-rise, Math.min(rise, -Math.sign(pitch) * k * Math.sin(Math.abs(pitch) * Math.PI / 180) * hs * 1.2));
  }
  const want = jump ? 1 : sneakDown ? -1 : 0;
  const gh = (c.vy < -0.01 || want < 0 || (look ?? 0) < 0) ? groundBelow(p) : null;
  const vyOut = stepVert(c, { y: p.location.y, vm: v.y, want, rise, look, ground: gh }, FLIGHT);
  s.vy = c.vy;
  // pouso: encostou no chão descendo (ou parado sem subir) por alguns ticks; voo rasante em movimento não pousa
  if (ground && !jump && c.vy <= 0.01 && (sneakDown || hs < 0.1)) { s.ground++; if (s.ground >= (sneakDown ? 2 : FLIGHT.landTicks)) { land(p, true); return; } } else s.ground = 0;
  if (s.t % 10 === 0) eff(p, "slow_falling", 30, 0);                    // nunca há dano de queda enquanto voa (renovado a cada 0,5 s)
  s.sentVy = vyOut;
  try { p.applyKnockback(hs > 0 ? h.ux / hs : 0, hs > 0 ? h.uz / hs : 0, hs, vyOut); }
  catch {   // reserva (API indisponível): levitação com nível proporcional à velocidade-alvo (sem liga/desliga brusco)
    if (c.vy > 0.03) { const amp = Math.max(0, Math.min(6, Math.round(c.vy / 0.05) - 1)); if (s.t % 4 === 0 || s.levAmp !== amp) eff(p, "levitation", 8, amp); s.levAmp = amp; }
    else if (c.vy < -0.03 || v.y > 0.02) { unEff(p, "levitation"); s.levAmp = -1; }
    else if (v.y < -0.03 && s.t % 3 === 0) eff(p, "levitation", 3, 0);
  }
  pushCmd(c, h.ux, h.uz);
  if (modeStep(c, hs, cap, null, FLIGHT.modeHold) || s.mode !== c.mode) setMode(p, s, c.mode);
  if (noLean(p)) { c.lp = 2; c.lr = 5; setLean(p, s, LEAN_NEUTRAL); }
  else { const lt = leanTarget(c, h.ux, h.uz, capRef, FLIGHT); setLean(p, s, leanStep(c, lt.pitch, lt.roll, sup === "handover" ? 2 : c.lp > 10 ? 2 : 1)); }
  if (s.t % 2 === 0 && iceWings(d)) iceWingFx(p, s.mode, s.t);   // 6.58b: asas de cristal de gelo (Velzard)
}

/** concede a habilidade por progressão (retroativo para quem já está no estágio). Nunca concede a quem não cumpre. */
export function flightEligible(d) {
  try {
    if (d.raceChosen && FLIGHT.stages.includes(d.raceStage)) return true;
    if (d.raceChosen && wingedStage(d.raceStage)) return true;                         // 6.48: toda raça com asas no corpo voa
    if (FLIGHT.trueDragonForm && ["true", "draconic"].includes(formOfPlayer(d))) return true;
  } catch { /* ignore */ }
  return false;
}
export function flightProgress(p) {
  const d = getData(p); if (flightUnlocked(d) || !flightEligible(d)) return false;
  grantSkill(p, FLIGHT.skill, { noEquip: true });
  say(p, "§b§l[Voo Livre] §r§7Seu poder permite voar! Ative/desative em §fHabilidades > Passivas§7 (ou §f!voo§7). Segure §fpular§7 para decolar; §fagachar§7 para descer. §6Super Voo:§7 no ar, segure o movimento ~1,5 s (ou corra) e voe para onde olha; mergulhe no chão para o §fimpacto§7; golpeie um mob para §fagarrar§7 e de novo para §farremessar§7 (§f!cratera§7 liga/desliga a quebra de blocos).");
  return true;
}
/** descrição dos requisitos (menu). */
export function flightRequirements() {
  const all = new Set(FLIGHT.stages); for (const r of Object.values(RACES)) for (const id of Object.keys(r.stages)) if (wingedStage(id)) all.add(id);
  const names = [...all].map((id) => { for (const r of Object.values(RACES)) if (r.stages[id]) return r.stages[id].name; return id; });
  return [...new Set(names)].join(", ");
}

export function startFlight() {
  system.runInterval(() => { for (const p of world.getAllPlayers()) { try { stepFlight(p); } catch { /* ignore */ } } }, FLIGHT.tick);
  system.runInterval(() => { for (const p of world.getAllPlayers()) { try { flightProgress(p); } catch { /* ignore */ } } }, 200);
  world.afterEvents.entityDie.subscribe((ev) => { try { const e = ev.deadEntity; if (e?.typeId === "minecraft:player") dropFlight(e.id); } catch { /* ignore */ } });
  world.afterEvents.playerSpawn.subscribe((ev) => { try { dropFlight(ev.player.id); unEff(ev.player, "levitation"); } catch { /* ignore */ } });
  world.afterEvents.playerLeave.subscribe((ev) => dropFlight(ev.playerId));
}
