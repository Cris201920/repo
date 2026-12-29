// systems/barrier.js - 10.x BARREIRAS REAIS NO MUNDO (exec.kind "barrier"). Antes as barreiras eram só buff no conjurador; agora são um objeto
// físico (sem blocos) com forma, VIDA própria e duração:
//   forma "dome": cúpula centrada onde foi conjurada (ou que acompanha o dono, follow) | "wall": muralha plana à frente do conjurador.
//   inimigos (filtro de combat.js: isValidTarget + monstros; aliados, equipe, pets, vínculo e etheria_nopvp passam) que encostam/cruzam a casca
//   são empurrados de volta (e teleportados para fora se furarem fundo) e a barreira perde um pouco de vida por contato;
//   projéteis inimigos que chegam à casca (flecha, tridente, bolas de fogo, caveira do Wither...) somem e tiram vida da barreira;
//   dano de habilidade (combat.dealDamage, gancho setDamageHook) e golpes vanilla (entityHurt) em quem está DENTRO e protegido vão primeiro
//   para a vida da barreira. Zerou: estilhaça (partículas + som vanilla) e o dono recebe "Barreira quebrada". A recarga é a normal da magia.
// Desempenho: registro Map, 1 laço a cada BARRIER.every ticks que só existe enquanto houver barreira, getEntities por location+maxDistance,
// teto por dono (1) e global (24). Casca: 1-3 spawnParticle (emissores tsm_*) a cada BARRIER.shellEvery ticks, pelo nível de FX e pelo teto
// de partículas vivas do dono (particlewings.liveBudget).
import { world, system } from "@minecraft/server";
import { BARRIER as CFG } from "../config.js";
import { getData } from "../core/db.js";
import { isValid, heal, healthComp, bar, say, playSound } from "../core/utils.js";
import { ctx, emitMany, burst } from "./fxlib.js";
import { liveBudget } from "./particlewings.js";
import { TT } from "../data/tsm.gen.js";
import { isValidTarget, hitBox, setDamageHook, returnedFrac, fullSpell } from "./combat.js";
import { barrierUp } from "./barriercharges.js";
import { registerExec } from "./skills.js";
import { addBuff } from "./effects.js";
import { applyDerivedStats, getStats } from "./stats.js";
import { addHudLine } from "./hudhooks.js";

export const barrierStats = { opened: 0, broken: 0, expired: 0, pushed: 0, projectiles: 0, absorbed: 0, scans: 0, ents: 0 };
const REG = new Map();       // id -> barreira
let NEXT = 1, loop = null;
const PROJ = new Set(["minecraft:arrow", "minecraft:thrown_trident", "minecraft:fireball", "minecraft:small_fireball", "minecraft:dragon_fireball", "minecraft:wither_skull",
  "minecraft:wither_skull_dangerous", "minecraft:shulker_bullet", "minecraft:llama_spit", "minecraft:snowball", "minecraft:egg", "minecraft:splash_potion", "minecraft:lingering_potion",
  "minecraft:wind_charge_projectile", "minecraft:breeze_wind_charge_projectile", "minecraft:fireworks_rocket"]);
const HEAVY = { "minecraft:fireball": 2.5, "minecraft:dragon_fireball": 2.5, "minecraft:wither_skull": 2.5, "minecraft:wither_skull_dangerous": 3, "minecraft:thrown_trident": 2 };
const HIT = new Set(["entityAttack", "projectile", "entityExplosion", "blockExplosion", "lightning", "sonicBoom", "ramAttack", "maceSmash", "fireworks", "thorns", "magic"]);
// paletas [quente, principal] por magia (o visual de conjuração continua o de tensuramagic.js / fxrecipes)
const PAL = { arcane: [[0.78, 0.92, 1], [0.32, 0.62, 1]], holy: [[1, 0.96, 0.72], [1, 0.78, 0.3]], lunar: [[0.96, 0.97, 1], [0.66, 0.74, 1]],
  storm: [[0.86, 1, 0.96], [0.45, 0.85, 1]], steel: [[0.95, 0.95, 1], [0.7, 0.76, 0.86]],
  ice: [[0.95, 1, 1], [0.55, 0.85, 1]], earth: [[0.78, 0.66, 0.48], [0.5, 0.4, 0.28]], gold: [[1, 0.96, 0.7], [1, 0.72, 0.22]] };   // 8.31
const PAL_OF = { holy_wall: "holy", divine_shield: "holy", lunar_barrier: "lunar", storm_wall: "storm", parry_stance: "steel", holy_barrier: "holy" };
const PAL_EL = { light: "holy", wind: "storm", lightning: "storm", ice: "lunar", water: "lunar", physical: "steel", earth: "steel" };

const V = (x, y, z) => ({ x, y, z });
const isPl = (e) => { try { return e?.typeId === "minecraft:player"; } catch { return false; } };
const alive = (e) => { try { return isValid(e) && (healthComp(e)?.currentValue ?? 1) > 0; } catch { return false; } };
const mode = (e) => { try { return String(e.getGameMode?.() ?? "").toLowerCase(); } catch { return ""; } };
function monster(e) {
  const id = e.typeId ?? "";
  if (id.startsWith("etheria:")) return true;       // mobs do addon (NPCs/visuais já saem em isValidTarget)
  try { return !!e.matches?.({ families: ["monster"] }); } catch { return false; }
}
/** e é inimigo do dono da barreira? (o dono e os protegidos passam livres) */
export function hostileTo(b, e) {
  if (!e) return false;
  try { if (e.id === b.ownerId) return false; } catch { return false; }
  if (!b.isP) return isPl(e) && mode(e) !== "spectator" && mode(e) !== "creative";
  if (!isValid(b.owner) || !isValidTarget(e, b.owner)) return false;
  try { if (e.hasTag("etheria_resident")) return false; } catch { /* ignore */ }   // moradores das cidades passam
  return isPl(e) || monster(e);
}
const projOwner = (e) => { try { return e.getComponent("minecraft:projectile")?.owner; } catch { return undefined; } };
const isProj = (e) => { if (PROJ.has(e.typeId)) return true; try { return !!e.getComponent("minecraft:projectile"); } catch { return false; } };
const bodyY = (e) => { try { return e.location.y + Math.min(1, hitBox(e).h / 2); } catch { return e.location.y + 0.9; } };

// ------------------------------------------------------------------ geometria
/** posição relativa: dome -> { d: distância ao centro (chão conta como horizontal) } | wall -> { s: lado (+ frente inimiga), l: lateral, y } */
function rel(b, p, py = p.y) {
  const dx = p.x - b.c.x, dz = p.z - b.c.z;
  if (b.shape === "dome") { const dy = py >= b.c.y ? py - b.c.y : (b.c.y - py > 1.5 ? b.c.y - py - 1.5 : 0); return { d: Math.hypot(dx, dy, dz), hx: dx, hz: dz }; }
  return { s: dx * b.n.x + dz * b.n.z, l: dx * b.t.x + dz * b.t.z, y: py - b.c.y };
}
const inWall = (b, r, pad = 0.4) => Math.abs(r.l) <= b.W / 2 + pad && r.y >= -0.6 && r.y <= b.H + 0.6;
/** e está DENTRO da área protegida? (domo: dentro da casca; muralha: atrás dela, no lado do conjurador) */
export function insideBarrier(b, e) {
  try {
    const r = rel(b, e.location, bodyY(e));
    return b.shape === "dome" ? r.d < b.R : r.s < -0.15 && r.s > -10 && inWall(b, r, 0.6);
  } catch { return false; }
}
/** a barreira cobre o golpe de `src` em `target`? (alvo protegido lá dentro, atacante inimigo do lado de fora) */
function covers(b, target, src) {
  if (b.dim.id !== target.dimension?.id || hostileTo(b, target) || !insideBarrier(b, target)) return false;
  if (!src || !isValid(src)) return true;
  if (!hostileTo(b, src)) return false;
  if (b.shape === "dome") return !insideBarrier(b, src);
  try { return rel(b, src.location, bodyY(src)).s > 0; } catch { return true; }
}

// ------------------------------------------------------------------ visual
const SHELL = { r: 1, g: 1, b: 1, r2: 1, g2: 1, b2: 1, a: 1, px: 1, py: 0, pz: 0, qx: 0, qy: 0, qz: 1, nx: 0, ny: 1, nz: 0, life: 1, stag: 0, r0: 1, r1: 1,
  b0: 0, b1: 90, a0: 0, span: 360, sw: 0, rj: 0.02, lin: 0, rise: 0, hj: 0, size: 0.3, ys: 1, grow: 0, spin: 0, rr: 0, t0: TT.hexcell, nf: 1, fps: 8, fin: 10, fo: 2 };
const RING = { r: 1, g: 1, b: 1, r2: 1, g2: 1, b2: 1, a: 0.7, life: 1, stag: 0, s0: 1, s1: 1, rj: 0, hj: 0, rr: 0, spin: 0, t1: TT.ringsoft, lin: 0, fin: 30, fo: 1.4 };
const col2 = (P, a) => ({ r: P[0][0], g: P[0][1], b: P[0][2], r2: P[1][0], g2: P[1][1], b2: P[1][2], a });
function fxc(b) { const c = ctx(isPl(b.owner) && isValid(b.owner) ? b.owner : null, 1, b.dim); if (isPl(b.owner)) c.pid = b.ownerId; return c; }
function emit(b, pid, pos, vars, want) {
  const c = fxc(b); if (c.k <= 0) return false;
  let n = want === undefined ? 1 : Math.max(1, Math.round(want * Math.min(1, c.k)));
  if (want !== undefined && c.pid) { n = liveBudget(c, system.currentTick, n, vars.life ?? 1, 2); if (!n) return false; }
  return emitMany(c, pid, pos, { ...(pid.endsWith("ring") ? RING : SHELL), ...vars, count: n });
}
/** casca: domo = meia esfera de favos; muralha = retângulo de favos (pontos uniformes na largura x altura) + borda de cima */
function drawShell(b, k = 1, tile = TT.hexcell, size = 0.42, a = 0.55, life = 1) {
  const P = b.pal, frac = b.hp / b.max, n = CFG.shellN * k;
  if (b.solid) {   // 8.31: muralha de terra/gelo com modelo 3D (guiafx.js): só as rachaduras aparecem por cima
    if (frac >= CFG.crack) return; k = Math.max(k, 1);
    const w = V(b.c.x - b.t.x * b.W / 2 + b.n.x * 0.75, b.c.y, b.c.z - b.t.z * b.W / 2 + b.n.z * 0.75);
    emit(b, "etheria:tsm_shell", w, { ...col2(P, 0.95), px: b.t.x, py: 0, pz: b.t.z, qx: 0, qy: 0, qz: 0, b0: 90, b1: 90, span: 0, a0: 0, r0: b.W / 2, r1: b.W / 2, rj: 1, hj: b.H, life: 1, size: 0.95, t0: TT.crack, rr: 1 }, 10 + 30 * (CFG.crack - frac)); return;
  }
  if (b.shape === "dome") {
    emit(b, "etheria:tsm_shell", b.c, { ...col2(P, a), r0: b.R, r1: b.R, b0: 0, b1: 90, life, size, t0: tile, spin: 10 }, n * Math.min(1.8, b.R / 4.5));
  } else {
    const o = V(b.c.x - b.t.x * b.W / 2, b.c.y, b.c.z - b.t.z * b.W / 2);
    const plane = { px: b.t.x, py: 0, pz: b.t.z, qx: 0, qy: 0, qz: 0, nx: 0, ny: 1, nz: 0, b0: 90, b1: 90, span: 0, a0: 0, r0: b.W / 2, r1: b.W / 2, rj: 1, hj: b.H };
    emit(b, "etheria:tsm_shell", o, { ...col2(P, a), ...plane, life, size, t0: tile }, n * (b.W * b.H) / 28);
    if (k >= 1) emit(b, "etheria:tsm_shell", V(o.x, o.y + b.H - 0.1, o.z), { ...col2([P[0], P[0]], 0.8), ...plane, hj: 0.2, life, size: 0.22, t0: TT.glow }, 14);
  }
  if (k >= 1 && frac < CFG.crack) drawShell(b, 0.3 * (1 + (CFG.crack - frac) * 3), TT.crack, 0.75, 0.9, 0.8);   // rachaduras crescem com o dano
}
function hitFx(b, at, big = false) {
  const c = fxc(b); if (c.k <= 0) return;
  emit(b, "etheria:tsm_shell", at, { ...col2(b.pal, 0.95), r0: 0.1, r1: big ? 1.1 : 0.7, b0: 0, b1: 180, life: 0.45, size: big ? 0.8 : 0.55, t0: TT.crack, rr: 1 }, big ? 10 : 6);
  burst(c, at, { col: b.pal === PAL.holy ? "gold" : "mana", n: big ? 8 : 4, spd: 2.2, life: 0.3, size: 0.12 });
}
function breakFx(b) {
  const P = b.pal;
  if (b.solid) { /* 8.31: os pedaços vêm do modelo 3D (guiafx.js) */ } else if (b.shape === "dome") {
    emit(b, "etheria:tsm_shell", b.c, { ...col2(P, 1), r0: b.R, r1: b.R + 3, b0: 0, b1: 90, life: 1.1, size: 0.5, t0: TT.shard, rr: 1, spin: 120, fo: 1.2 }, 150);
    emit(b, "etheria:tsm_shell", b.c, { ...col2(P, 0.9), r0: b.R, r1: b.R * 0.9, b0: 0, b1: 90, life: 0.6, size: 0.9, t0: TT.crack, rr: 1 }, 40);
    emit(b, "etheria:tsm_ring", V(b.c.x, b.c.y + 0.06, b.c.z), { ...col2(P, 0.9), life: 0.8, s0: b.R * 2, s1: b.R * 3.4 }, 2);
  } else {
    const o = V(b.c.x - b.t.x * b.W / 2, b.c.y, b.c.z - b.t.z * b.W / 2);
    const plane = { px: b.t.x, py: 0, pz: b.t.z, qx: 0, qy: 0, qz: 0, nx: b.n.x, ny: 0, nz: b.n.z, b0: 90, b1: 90, span: 0, a0: 0, r0: b.W / 2, r1: b.W / 2, rj: 1 };
    emit(b, "etheria:tsm_shell", o, { ...col2(P, 1), ...plane, nx: 0, ny: 1, nz: 0, hj: b.H, rise: -2.5, rj: 1.05, life: 1.1, size: 0.5, t0: TT.shard, rr: 1, spin: 150, fo: 1.2 }, 120);
    emit(b, "etheria:tsm_shell", o, { ...col2(P, 0.9), px: b.t.x, py: 0, pz: b.t.z, nx: 0, ny: 1, nz: 0, b0: 90, b1: 90, span: 0, r0: b.W / 2, r1: b.W / 2, rj: 1, hj: b.H, life: 0.6, size: 0.9, t0: TT.crack, rr: 1 }, 40);
  }
  const at = V(b.c.x, b.c.y + 1, b.c.z);
  for (const q of b.dim.getPlayers?.({ location: at, maxDistance: 32 }) ?? []) {
    try { q.playSound("random.glass", { location: at, volume: 1, pitch: 0.6 }); q.playSound("beacon.deactivate", { location: at, volume: 0.8, pitch: 1.2 }); } catch { /* ignore */ }
  }
}

// ------------------------------------------------------------------ ciclo de vida
function close(b, why) {
  if (!REG.delete(b.id)) return;
  if (why === "break") {
    barrierStats.broken++; try { breakFx(b); } catch { /* ignore */ }
    if (isPl(b.owner) && isValid(b.owner)) { say(b.owner, "§b[Barreira] §c§lBarreira quebrada!"); try { b.owner.onScreenDisplay.setActionBar("§c§lBarreira quebrada"); } catch { /* ignore */ } }
  } else if (why === "expire") {
    barrierStats.expired++;
    try { drawShell(b, 0.6, TT.hexcell, 0.3, 0.35, 0.6); } catch { /* ignore */ }
  }
  if (b.onClose) { try { b.onClose(why, b); } catch { /* ignore */ } }
  if (!REG.size && loop !== null) { system.clearRun(loop); loop = null; }
}
function damage(b, n, at, big) {
  if (!(n > 0) || !REG.has(b.id)) return 0;
  const take = Math.min(b.hp, n); b.hp -= take; b.lastHit = system.currentTick;
  try { hitFx(b, at, big); } catch { /* ignore */ }
  if (b.hp <= 0.001) close(b, "break");
  return take;
}
/** abre uma barreira. o: { shape, radius, width, height, dist, sec, hp (multiplicador), hpFlat, follow, id, pal }. Devolve a barreira ou texto de erro. */
export function openBarrier(owner, o = {}) {
  if (!isValid(owner)) return "Sem conjurador.";
  for (const b of [...REG.values()]) if (b.ownerId === owner.id) { if (CFG.perPlayer <= 1) close(b, "replace"); }
  if (REG.size >= CFG.global) return "Barreiras demais no mundo.";
  const isP = isPl(owner), shape = o.shape === "wall" ? "wall" : "dome", L = owner.location;
  let max = o.hpFlat;
  if (!(max > 0)) {
    if (isP) { let s; try { s = getStats(owner); } catch { /* ignore */ } const lv = getData(owner).level ?? 1; max = (CFG.hpBase + CFG.hpLevel * lv + CFG.hpInt * (s?.int ?? 0)) * (o.hp ?? 1); }
    else max = Math.max(CFG.hpBase * 2, (healthComp(owner)?.effectiveMax ?? 100) * CFG.hpMobFrac) * (o.hp ?? 1);
  }
  const b = { id: NEXT++, owner, ownerId: owner.id, isP, dim: owner.dimension, shape, hp: max, max, born: system.currentTick, end: system.currentTick + Math.round((o.sec ?? 10) * 20),
    follow: !!o.follow && shape === "dome", solid: !!o.solid, skill: o.id ?? "", pal: PAL[o.pal ?? PAL_OF[o.id] ?? PAL_EL[o.element]] ?? PAL.arcane, onClose: typeof o.onClose === "function" ? o.onClose : null, seen: new Map(), cd: new Map(), lastHit: 0, projMul: o.projMul ?? 1 };
  if (shape === "dome") { b.R = o.radius ?? 5; b.c = V(L.x, L.y, L.z); }
  else {
    let v = { x: 0, z: 1 }; try { const d = owner.getViewDirection(); const l = Math.hypot(d.x, d.z); if (l > 0.05) v = { x: d.x / l, z: d.z / l }; } catch { /* ignore */ }
    const k = o.dist ?? 3; b.W = o.width ?? 7; b.H = o.height ?? 4;
    b.n = V(v.x, 0, v.z); b.t = V(-v.z, 0, v.x); b.c = V(L.x + v.x * k, L.y, L.z + v.z * k);
  }
  REG.set(b.id, b); barrierStats.opened++;
  if (loop === null) loop = system.runInterval(tick, CFG.every);
  try { drawShell(b, 1.4, TT.hex, 0.5, 0.8, 1.2); } catch { /* ignore */ }
  return b;
}
export const barrierOfOwner = (owner) => { for (const b of REG.values()) if (b.ownerId === owner?.id) return b; return null; };
export const activeBarriers = () => [...REG.values()];
export function clearBarriers() { for (const b of [...REG.values()]) close(b, "replace"); }

// ------------------------------------------------------------------ física (por tick)
function pushOut(b, e, dir, deep, contactAt) {
  if (deep) {
    try { e.teleport(deep, { keepVelocity: false, checkForBlocks: true }); } catch { /* ignore */ }   // bloco no caminho: só o empurrão
  }
  try { e.applyKnockback(dir.x, dir.z, CFG.push, CFG.pushUp); } catch { /* ignore */ }
  barrierStats.pushed++;
  const now = system.currentTick;
  if (now - (b.cd.get(e.id) ?? -999) >= CFG.contactCd) {
    b.cd.set(e.id, now); if (b.cd.size > 64) b.cd.delete(b.cd.keys().next().value);
    let big = false; try { big = hitBox(e).w > 2; } catch { /* ignore */ }
    damage(b, CFG.contact * (big ? 3 : 1), contactAt, big);
  }
}
function stepDome(b, e) {
  const p = e.location, r = rel(b, p, bodyY(e));
  if (r.d >= b.R + 0.35) return;
  let hl = Math.hypot(r.hx, r.hz), dir = hl > 0.05 ? { x: r.hx / hl, z: r.hz / hl } : { x: Math.cos(e.id.length * 1.7), z: Math.sin(e.id.length * 1.7) };
  const out = b.R + 0.8, deep = r.d < b.R - 1 ? V(b.c.x + dir.x * out, p.y, b.c.z + dir.z * out) : null;
  pushOut(b, e, dir, deep, V(b.c.x + dir.x * b.R, bodyY(e), b.c.z + dir.z * b.R));
}
function stepWall(b, e) {
  const p = e.location, r = rel(b, p, bodyY(e));
  if (!inWall(b, r)) { b.seen.delete(e.id); return; }
  if (Math.abs(r.s) >= 0.8) { b.seen.set(e.id, Math.sign(r.s)); return; }
  const side = b.seen.get(e.id) ?? (Math.sign(r.s) || 1), dir = { x: b.n.x * side, z: b.n.z * side };
  const deep = Math.sign(r.s) !== side ? V(b.c.x + b.t.x * r.l + dir.x * 1.1, p.y, b.c.z + b.t.z * r.l + dir.z * 1.1) : null;
  pushOut(b, e, dir, deep, V(b.c.x + b.t.x * r.l, bodyY(e), b.c.z + b.t.z * r.l));
}
function stepProj(b, e) {
  const sh = projOwner(e); if (sh && !hostileTo(b, sh)) return;          // tiro do dono/aliado: atravessa
  if (!sh && b.seen.get(e.id) === -1) return;
  const p = e.location; let v = { x: 0, y: 0, z: 0 }; try { v = e.getVelocity(); } catch { /* ignore */ }
  const q = V(p.x + v.x * (CFG.every + 1), p.y + v.y * (CFG.every + 1), p.z + v.z * (CFG.every + 1));
  let hit = null;
  if (b.shape === "dome") {
    const a = rel(b, p), c = rel(b, q), inward = (b.c.x - p.x) * v.x + (b.c.y + 1 - p.y) * v.y + (b.c.z - p.z) * v.z > 0;
    if (!sh && !b.seen.has(e.id) && a.d < b.R - 1.2 && !inward) { b.seen.set(e.id, -1); return; }   // nasceu lá dentro saindo (tiro de aliado sem dono legível)
    b.seen.set(e.id, 1);
    if (inward && (a.d < b.R + 1 || c.d < b.R)) { const l = a.d || 1; hit = V(b.c.x + (p.x - b.c.x) / l * b.R, b.c.y + Math.max(0, p.y - b.c.y) / l * b.R, b.c.z + (p.z - b.c.z) / l * b.R); }
  } else {
    const a = rel(b, p), c = rel(b, q);
    if ((Math.abs(a.s) < 1 || Math.sign(a.s) !== Math.sign(c.s)) && inWall(b, a, 0.6)) hit = V(b.c.x + b.t.x * a.l, p.y, b.c.z + b.t.z * a.l);
  }
  if (!hit) return;
  try { e.remove(); } catch { try { e.kill(); } catch { /* ignore */ } }
  barrierStats.projectiles++;
  damage(b, CFG.projectile * (HEAVY[e.typeId] ?? 1) * b.projMul, hit, !!HEAVY[e.typeId]);
}
let beat = 0;
function tick() {
  if (!REG.size) { if (loop !== null) { system.clearRun(loop); loop = null; } return; }
  beat++;
  const now = system.currentTick;
  for (const b of [...REG.values()]) {
    if (!REG.has(b.id)) continue;
    if (now >= b.end || !alive(b.owner)) { close(b, "expire"); continue; }
    if (b.follow) { try { const L = b.owner.location; b.c = V(L.x, L.y, L.z); if (b.owner.dimension.id !== b.dim.id) { close(b, "expire"); continue; } } catch { /* ignore */ } }
    let list = [];
    const qc = b.shape === "dome" ? V(b.c.x, b.c.y + 1, b.c.z) : V(b.c.x, b.c.y + b.H / 2, b.c.z), qr = b.shape === "dome" ? b.R + 4 : b.W / 2 + 4;
    try { list = b.dim.getEntities({ location: qc, maxDistance: qr }); } catch { list = []; }
    barrierStats.scans++; barrierStats.ents += list.length;
    for (const e of list) {
      if (!REG.has(b.id)) break;
      try {
        if (!isValid(e) || e.id === b.ownerId) continue;
        if (isProj(e)) { stepProj(b, e); continue; }
        if (!hostileTo(b, e)) continue;
        if (b.shape === "dome") stepDome(b, e); else stepWall(b, e);
      } catch { /* uma entidade com erro não derruba a barreira */ }
    }
    if (b.seen.size > 96) b.seen.clear();
    if (REG.has(b.id) && (now - b.born) % CFG.shellEvery < CFG.every) { try { drawShell(b); } catch { /* ignore */ } }
  }
}

// ------------------------------------------------------------------ dano desviado para a barreira
/** gancho de combat.dealDamage: devolve o dano que sobra depois que as barreiras que cobrem o alvo absorvem. */
export function barrierAbsorb(target, dmg, src) {
  if (!REG.size || !(dmg > 0) || !isValid(target)) return dmg;
  for (const b of [...REG.values()]) {
    if (!covers(b, target, src)) continue;
    const at = V(target.location.x, bodyY(target), target.location.z);
    const took = damage(b, dmg, at, dmg >= b.max * 0.25); barrierStats.absorbed += took; dmg -= took;
    if (dmg <= 0.0001) return 0;
  }
  return dmg;
}
/** 8.31: Perfuração de Barreira / Interferência Mágica: o golpe fere a barreira que cobre o alvo. Devolve quanto tirou. */
export function pierceBarrier(attacker, target, n) {
  if (!REG.size || !(n > 0) || !isValid(target)) return 0; let took = 0;
  for (const b of [...REG.values()]) if (covers(b, target, attacker)) took += damage(b, n, V(target.location.x, bodyY(target), target.location.z), true);
  return took;
}
function onHurt(ev) {
  if (!REG.size || fullSpell(ev)) return;   // 8.31.1: magia de jogador já descontou a barreira antes de ferir
  const p = ev.hurtEntity, src = ev.damageSource, dmg = ev.damage;
  if (!(dmg > 0) || !HIT.has(src?.cause)) return;
  const att = src.damagingEntity ?? src.damagingProjectile;
  if (src.cause === "magic" && !att) return;
  try { if (isPl(p) && barrierUp(getData(p))) return; } catch { /* ignore */ }   // a Barreira passiva (cargas) já anula este golpe
  for (const b of [...REG.values()]) {
    if (!covers(b, p, att)) continue;
    const h = healthComp(p); if (!h || h.currentValue <= 0) return;
    const took = damage(b, dmg, V(p.location.x, bodyY(p), p.location.z), dmg >= b.max * 0.25);
    let red = 0; try { red = Math.max(0, Math.min(1, returnedFrac(p, src.cause))); } catch { /* ignore */ }
    if (took > 0) { heal(p, took * (1 - red)); barrierStats.absorbed += took; }   // combat.js já devolveu a parte da defesa: total = o golpe, sem sobra
    return;
  }
}

// ------------------------------------------------------------------ executor "barrier" e início
function execBarrier(player, sk, s, d, H) {
  const ex = sk.exec, b = openBarrier(player, { ...ex, id: sk.id, element: sk.element });
  if (typeof b === "string") return b;
  try { H?.mark?.(player.location, b.c, b.c); } catch { /* ignore */ }
  if (ex.buff) { addBuff(player, ex.buff.id, ex.sec, { stats: ex.buff.stats, name: sk.name }); applyDerivedStats(player); }
  if (ex.absorb) { try { player.addEffect("absorption", ex.sec * 20, { amplifier: ex.absorb - 1, showParticles: false }); } catch { /* ignore */ } }
  try { playSound(player, "beacon.activate", 0.6, 1.4); } catch { /* ignore */ }
  return true;
}
let started = false;
export function startBarrierWorld() {
  if (started) return; started = true;
  registerExec("barrier", execBarrier);
  setDamageHook(barrierAbsorb);
  try { world.afterEvents.entityHurt.subscribe(onHurt, { entityTypes: ["minecraft:player"] }); } catch { try { world.afterEvents.entityHurt.subscribe(onHurt); } catch { /* ignore */ } }
  try { world.afterEvents.playerLeave.subscribe((ev) => { for (const b of [...REG.values()]) if (b.ownerId === ev.playerId) close(b, "replace"); }); } catch { /* ignore */ }
  addHudLine((p) => {
    const b = barrierOfOwner(p); if (!b) return "";
    const f = b.hp / b.max;
    return `§b◈ Barreira ${bar(b.hp, b.max, 10, f < CFG.crack ? "§c" : "§b")} §f${Math.ceil(b.hp)}/${Math.ceil(b.max)} §7${Math.max(0, Math.ceil((b.end - system.currentTick) / 20))}s`;
  });
}
