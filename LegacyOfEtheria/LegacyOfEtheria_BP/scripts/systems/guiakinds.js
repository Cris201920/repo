// systems/guiakinds.js - 8.31: EXECUTORES das magias e artes de luta do guia (data/skillmods/guia.js e artes.js).
//   zone    área que DURA (disco ou linha; parada, no conjurador ou seguindo): dano por pulso, efeitos, cura/buff de aliados, sucção, silêncio, golpe final
//   barrage vários golpes: aimed (tiros em sequência na mira), fan (leque), rain (chuva com aviso no chão), chain (explosões em cadeia), ring (anel para fora), seek (esferas que caem em cada inimigo)
//   hex     só efeito negativo, sem dano (sono, cegueira, confusão) · wall: muralha real (barrier.js) com efeito ao encostar/quebrar
//   petals  investida + sequência de estocadas · glide: voo guiado pelo olhar · float: levitação · gate: par de portais · control: domina uma criatura · convert: mana -> stamina
// Vários golpes no mesmo alvo: o jogo ignora dano repetido em menos de meio segundo; hitter() junta os golpes próximos e entrega a soma na hora certa.
import { system } from "@minecraft/server";
import { registerExec, registerPost, setBlockGuard, setAfflictLimit, helpers } from "./skills.js";
import { SKILLS } from "../data/skills.js";
import { getData, markDirty, bumpStat } from "../core/db.js";
import { getStats, applyDerivedStats } from "./stats.js";
import { addBuff, hasBuff, withFlag } from "./effects.js";
import { entityRank } from "./power.js";
import { openBarrier, activeBarriers } from "./barrier.js";
import { ALLY_CAPABLE } from "../data/allycap.gen.js";
import { ALLY_TAG } from "../config.js";
import { isValidTarget, targetsNear, hitCenter } from "./combat.js";
import { isValid, add, norm, dist, heal, healthComp, say } from "../core/utils.js";
import { zoneFx, shotFx, wallFx, spellFx } from "./guiafx.js";

const H = () => helpers();
const live = (e) => { try { return isValid(e) && (healthComp(e)?.currentValue ?? 0) > 0; } catch { return false; } };
const loop = (ticks, times, fn, end) => {
  let n = 0, id;
  const stop = () => { system.clearRun(id); try { end?.(); } catch { /* ignore */ } };
  id = system.runInterval(() => { let go = true; try { go = n < times && fn(n) !== false; } catch (e) { console.warn(`[Etheria] magia: ${e}`); go = false; } if (!go) stop(); n++; }, ticks);
  return stop;
};
const later = (t, fn) => { if (t <= 0) fn(); else system.runTimeout(() => { try { fn(); } catch (e) { console.warn(`[Etheria] magia: ${e}`); } }, Math.max(1, Math.round(t))); };
/** chão logo abaixo de um ponto (até 8 blocos) */
export function floorOf(dim, p) {
  try { const h = dim.getBlockFromRay({ x: p.x, y: p.y + 0.5, z: p.z }, { x: 0, y: -1, z: 0 }, { maxDistance: 9, includePassableBlocks: false, includeLiquidBlocks: false }); if (h) return { x: p.x, y: h.block.location.y + h.faceLocation.y, z: p.z }; } catch { /* ignore */ }
  return { x: p.x, y: p.y, z: p.z };
}
const isPl = (e) => e?.typeId === "minecraft:player";
const bossy = (e) => { try { return !isPl(e) && entityRank(e) >= 5; } catch { return false; } };
/** efeitos extras (exec.also) e duração reduzida em chefes */
function afflict(player, e, list, bossSec) { for (const [id, sec] of list ?? []) addBuff(e, id, isPl(e) && HARD.has(id) ? Math.min(sec, id === "confuse" || id === "burden" ? 8 : 3.5) : bossy(e) ? Math.min(sec, bossSec ?? Math.max(1.5, sec * 0.35)) : sec, { src: player }); }
// controle longo (imobilizar, dormir, confundir, calar) em chefes dura pouco: no guia eles resistem à maioria dos efeitos
const HARD = new Set(["paralyze", "sleep", "confuse", "silence", "stun", "burden"]);
setAfflictLimit((e, sk, id, sec) => {
  if (!HARD.has(id) || !(sk.id.startsWith("mg_") || sk.art)) return sec;
  if (isPl(e)) return Math.min(sec, id === "confuse" || id === "burden" ? 8 : 3.5);   // contra jogadores: ninguém fica preso tempo demais
  return bossy(e) ? Math.min(sec, Math.max(1.5, sec * 0.35)) : sec;
});
// Fardo: a gravidade puxa de volta quem sai do chão (só trabalha quando há alguém com o efeito)
system.runInterval(() => { for (const e of withFlag("heavy")) { try { if (isValid(e) && !e.isOnGround && e.getVelocity().y > -0.6 && !bossy(e)) e.applyKnockback(0, 0, 0, -0.55); } catch { /* ignore */ } } }, 4);
const lift = (e, y) => { try { e.applyKnockback(0, 0, 0, y); } catch { /* ignore */ } };
const alliesNear = (player, at, r) => { try { return player.dimension.getPlayers({ location: at, maxDistance: r }).filter((q) => q.id === player.id || !isValidTarget(q, player)); } catch { return [player]; } };

/** junta golpes no mesmo alvo: entrega no máximo um a cada 10 ticks, com a soma dos multiplicadores */
function hitter(player, sk, s, cap = 9) {   // cap = soma máxima que UM alvo pode levar da rajada inteira (vários golpes caindo no mesmo lugar)
  const m = new Map(), { hitOne, push } = H(), ex = sk.exec;
  const give = (r) => { if (!live(r.e) || !(r.sum > 0) || !isValid(player)) { r.sum = 0; return; } const k = r.sum; r.sum = 0; r.at = system.currentTick; hitOne(player, r.e, sk, s, k); if (ex.knock && r.from) push(r.e, r.from, ex.knock); };
  return { hit(e, k, from) {
    let r = m.get(e.id); if (!r) m.set(e.id, (r = { e, sum: 0, at: -99, wait: false, all: 0 })); k = Math.min(k, cap - r.all); if (k <= 0.01) return; r.all += k; r.sum += k; r.from = from;
    const left = 10 - (system.currentTick - r.at); if (left <= 0) give(r); else if (!r.wait) { r.wait = true; system.runTimeout(() => { r.wait = false; give(r); }, left); }
  } };
}

// ------------------------------------------------------------------ zone
const NOMAGIC = new Set();   // áreas anti-mágica ativas: { dim, at, R, owner }
setBlockGuard((player, sk) => {
  if (!NOMAGIC.size || !(sk.cat === "Magia" || sk.cat === "Invocação")) return null;
  for (const z of NOMAGIC) if (z.owner.id !== player.id && z.dim === player.dimension.id && dist(z.at, player.location) <= z.R && isValid(z.owner) && isValidTarget(player, z.owner)) return "Área Anti-Mágica: nenhuma magia funciona aqui.";
  return null;
});
registerExec("zone", (player, sk, s) => {
  const { aim, mark, areaK, hitOne, push } = H(), ex = sk.exec, dim = player.dimension, a = ex.self ? null : aim(player, ex.range);
  const at = ex.self ? { ...player.location } : floorOf(dim, a.point), K = ex.grand ? areaK(player, sk) : 1, R = (ex.radius ?? 5) * K;
  mark(a?.head ?? at, at, at);
  const v = norm({ x: player.getViewDirection().x, y: 0, z: player.getViewDirection().z }), T = { x: -v.z, z: v.x }, W = (ex.width ?? 0) * K;
  const z = { at, R, W, T, player, dim, sk }, fx = zoneFx(player, sk, z), every = ex.every ?? 10, total = Math.max(1, Math.round((ex.sec * 20) / every)), wait = ex.grand ? 8 : 4;
  const inside = () => {
    if (ex.shape !== "line") return targetsNear(dim, { x: at.x, y: at.y + Math.min(2, (ex.height ?? 4) / 3), z: at.z }, R, player);
    return targetsNear(dim, { x: at.x, y: at.y + 1, z: at.z }, W / 2 + 1, player).filter((e) => { const c = hitCenter(e), dx = c.x - at.x, dz = c.z - at.z; return Math.abs(dx * v.x + dz * v.z) <= (ex.thick ?? 1.5) + 0.4 && Math.abs(dx * T.x + dz * T.z) <= W / 2 + 0.4; });
  };
  const nm = ex.nomagic ? { dim: dim.id, at, R, owner: player } : null; if (nm) NOMAGIC.add(nm);
  try { fx?.start?.(z); } catch { /* ignore */ }
  later(wait, () => loop(every, total, (i) => {
    if (!isValid(player) || player.dimension.id !== dim.id) return false;
    if (ex.follow) { const L = player.location; at.x = L.x; at.y = L.y; at.z = L.z; }
    let list = inside();
    if (ex.targets) { list.sort((p, q) => dist(p.location, at) - dist(q.location, at)); list = list.slice(0, ex.targets); }
    try { fx?.pulse?.(z, i, total, list); } catch { /* ignore */ }
    for (const e of list) {
      if (ex.m > 0) hitOne(player, e, sk, s, ex.m); else if (ex.debuff) afflict(player, e, [[ex.debuff.id, ex.debuff.sec]], 1);
      if (ex.pull) push(e, at, ex.pull, 0.1, true);
      if (ex.levit && !bossy(e)) lift(e, ex.levit);
    }
    if (ex.allies) for (const q of alliesNear(player, at, R)) {
      if (ex.allies.heal) heal(q, ex.allies.heal + s.int * (ex.allies.scale ?? 0));
      if (ex.allies.buff) addBuff(q, ex.allies.buff.id, (every / 20) + 1.2, { stats: ex.allies.buff.stats, name: sk.name });
    }
  }, () => {
    if (nm) NOMAGIC.delete(nm);
    if (ex.finish && isValid(player)) { for (const e of targetsNear(dim, at, R, player)) { hitOne(player, e, sk, s, ex.finish.mult); if (ex.finish.knock) push(e, at, ex.finish.knock, 0.45); } }
    try { fx?.end?.(z); } catch { /* ignore */ }
  }));
  return true;
});

// ------------------------------------------------------------------ barrage
registerExec("barrage", (player, sk, s) => {
  const { aim, mark, areaK } = H(), ex = sk.exec, dim = player.dimension, K = ex.grand ? areaK(player, sk) : 1, n = ex.n, self = ex.shape === "ring" || ex.shape === "seek", a = self ? null : aim(player, ex.range);
  const Hh = hitter(player, sk, s, ex.shape === "rain" || ex.shape === "chain" || ex.shape === "seek" ? 1.7 : 9), R = (ex.radius ?? 0) * K, SR = ex.strikeR * K, c0 = self ? { ...player.location } : a.point;
  mark(a?.head ?? c0, c0, c0);
  const fx = shotFx(player, sk, { at: c0, R, SR }), blast = (p, m) => { for (const e of targetsNear(dim, p, SR, player)) Hh.hit(e, m, p); };
  if (ex.shape === "aimed" || ex.shape === "fan") {
    // todos os golpes juntos valem um pouco mais que um golpe único (acertar todos exige manter a mira)
    const m = 1.15 / n;
    for (let i = 0; i < n; i++) later(1 + i * ex.gap, () => {
      if (!isValid(player)) return;
      const q = i === 0 && ex.shape === "aimed" ? a : aim(player, ex.range), head = player.getHeadLocation(); let to = q.point;
      if (ex.shape === "fan") { const g = (((i / Math.max(1, n - 1)) - 0.5) * ex.spread * Math.PI) / 180, d = norm({ x: to.x - head.x, y: to.y - head.y, z: to.z - head.z }), L = Math.max(3, dist(head, to)), c = Math.cos(g), k = Math.sin(g); to = add(head, { x: d.x * c - d.z * k, y: d.y, z: d.x * k + d.z * c }, L); }
      const T = Math.max(1, Math.min(18, Math.round(dist(head, to) / ex.speed)));
      try { fx?.shot?.(head, to, T, i, n); } catch { /* ignore */ }
      later(T, () => { try { fx?.hit?.(to, i, n); } catch { /* ignore */ } blast(to, m * (ex.shape === "fan" ? 1.35 : 1)); });
    });
    return true;
  }
  const g0 = floorOf(dim, c0);
  if (ex.shape === "ring") {
    const steps = Math.max(3, Math.round(R / ex.speed / 3));
    try { fx?.ring?.(g0, R, n, steps * 3); } catch { /* ignore */ }
    loop(3, steps, (i) => { const r = (R * (i + 1)) / steps; for (const e of targetsNear(dim, g0, r + 1, player)) { const d = dist(e.location, g0); if (d > r - R / steps - 1.4) Hh.hit(e, 1.05 / 2, g0); } });
    return true;
  }
  const mult = ex.shape === "seek" ? 1 : 1.7 / Math.sqrt(n), seen = [];
  try { fx?.open?.(g0, R, n); } catch { /* ignore */ }
  for (let i = 0; i < n; i++) later(2 + i * ex.gap, () => {
    if (!isValid(player)) return;
    let p; const last = i === n - 1;
    if (ex.shape === "seek") { const list = targetsNear(dim, player.location, R, player); if (!list.length) p = { x: g0.x + (Math.random() - 0.5) * R, y: g0.y, z: g0.z + (Math.random() - 0.5) * R }; else { const fresh = list.find((e) => !seen.includes(e.id)) ?? list[i % list.length]; seen.push(fresh.id); p = { ...fresh.location }; } }
    else {   // chuva: espalhada e o último no centro; cadeia: espiral do centro para a borda
      const t = ex.shape === "chain" ? i / Math.max(1, n - 1) : 0, ang = ex.shape === "chain" ? i * 2.4 : Math.random() * 6.283, r = ex.shape === "chain" ? R * 0.85 * Math.sqrt(t) : last ? 0 : Math.sqrt(Math.random()) * R * 0.95;
      p = floorOf(dim, { x: g0.x + Math.cos(ang) * r, y: g0.y + 2, z: g0.z + Math.sin(ang) * r });
    }
    try { fx?.warn?.(p, SR, ex.delay, i, n); } catch { /* ignore */ }
    later(ex.delay, () => { if (!isValid(player)) return; try { fx?.strike?.(p, SR, i, n); } catch { /* ignore */ } blast(p, last && ex.shape !== "seek" ? mult * 1.4 : mult); });
  });
  return true;
});

// ------------------------------------------------------------------ hex, wall, petals
registerExec("hex", (player, sk) => {
  const { aim, mark } = H(), ex = sk.exec, a = ex.self ? null : aim(player, ex.range), at = ex.self ? player.location : a.point;
  mark(a?.head ?? at, at, at);
  const list = targetsNear(player.dimension, at, ex.radius, player); if (!list.length) return "Nenhum inimigo na área.";
  for (const e of list) afflict(player, e, ex.debuffs, ex.bossSec);
  return true;
});
registerExec("wall", (player, sk, s) => {
  const { hitOne } = H(), ex = sk.exec, dim = player.dimension; H().mark(player.location, player.location, player.location);
  const b = openBarrier(player, { shape: "wall", width: ex.width, height: ex.height, dist: ex.dist, sec: ex.sec, hp: ex.hp, id: sk.id, pal: ex.pal, solid: ex.pal === "earth" || ex.pal === "ice", element: sk.element,
    onClose(why, w) { const c = { x: w.c.x, y: w.c.y + 1, z: w.c.z }; try { fx?.close?.(w, why); } catch { /* ignore */ } if (why === "break" && ex.shatter && isValid(player)) for (const e of targetsNear(dim, c, ex.shatter.radius + w.W / 3, player)) hitOne(player, e, sk, s); } });
  if (typeof b === "string") return b;
  const fx = wallFx(player, sk, b); try { fx?.open?.(b); } catch { /* ignore */ }
  loop(10, ex.sec * 2 + 2, (i) => {
    if (!activeBarriers().includes(b)) return false;
    try { fx?.pulse?.(b, i); } catch { /* ignore */ }
    if (ex.touch) for (const e of targetsNear(dim, { x: b.c.x, y: b.c.y + 1, z: b.c.z }, b.W / 2 + 1, player)) { const dx = e.location.x - b.c.x, dz = e.location.z - b.c.z; if (Math.abs(dx * b.n.x + dz * b.n.z) < 1.8) afflict(player, e, [[ex.touch.id, ex.touch.sec]]); }
  });
  return true;
});
registerExec("petals", (player, sk, s) => {
  const { aim, mark } = H(), ex = sk.exec, a = aim(player, ex.range); if (!a.target) return "Sem alvo na mira.";
  const t = a.target, Hh = hitter(player, sk, s), d = norm({ x: t.location.x - player.location.x, y: 0, z: t.location.z - player.location.z }), L = dist(player.location, t.location);
  mark(player.location, hitCenter(t), hitCenter(t));
  if (L > 2.4) { try { player.applyKnockback(d.x, d.z, Math.min(3.4, L * 0.42), 0.12); } catch { /* ignore */ } }
  const fx = shotFx(player, sk, { at: hitCenter(t), R: 2, SR: 2 }), t0 = L > 2.4 ? 4 : 1;
  for (let i = 0; i < ex.hits; i++) later(t0 + i * 2, () => { if (!isValid(player) || !live(t)) return; if (dist(player.location, t.location) > ex.range + 2) return; try { fx?.petal?.(player, hitCenter(t), i, ex.hits); } catch { /* ignore */ } Hh.hit(t, (i === ex.hits - 1 ? 1.5 : 1) / (ex.hits + 0.5) * 1.1, player.location); });
  return true;
});

// ------------------------------------------------------------------ voo, flutuar, conversão
const gliding = new Map();
registerExec("glide", (player, sk) => {
  const ex = sk.exec; H().mark(player.location, player.location, player.location);
  const tok = {}; gliding.set(player.id, tok); const fx = spellFx(player, sk);
  try { player.addEffect("slow_falling", (ex.sec + 5) * 20, { amplifier: 0, showParticles: false }); player.applyKnockback(0, 0, 0, 0.7); } catch { /* ignore */ }
  loop(2, ex.sec * 10, (i) => {
    if (!isValid(player) || gliding.get(player.id) !== tok || (i > 5 && player.isSneaking)) return false;
    const v = player.getViewDirection(), l = Math.hypot(v.x, v.z); let vy = 0; try { vy = player.getVelocity().y; } catch { /* ignore */ }
    const want = v.y * ex.speed * 0.75 + 0.06, up = Math.max(-0.4, Math.min(0.75, want - vy * 0.2));
    try { player.applyKnockback(l > 0.05 ? v.x / l : 0, l > 0.05 ? v.z / l : 0, l * ex.speed, up); } catch { /* ignore */ }
    if (i % 2 === 0) { try { fx?.trail?.(player, i); } catch { /* ignore */ } }
  }, () => { if (gliding.get(player.id) === tok) gliding.delete(player.id); });
  return true;
});
registerExec("float", (player, sk, s) => {
  const { aim, mark, hitOne } = H(), ex = sk.exec;
  if (player.isSneaking) {
    const a = aim(player, ex.range); if (!a.target) return "Sem alvo na mira."; const t = a.target; mark(a.head, hitCenter(t), hitCenter(t));
    hitOne(player, t, sk, s); if (!bossy(t)) { try { t.addEffect("levitation", ex.sec * 20, { amplifier: 1, showParticles: false }); } catch { /* ignore */ } }
    return true;
  }
  mark(player.location, player.location, player.location);
  try { player.addEffect("levitation", ex.sec * 20, { amplifier: 1, showParticles: false }); } catch { /* ignore */ }
  later(ex.sec * 20, () => { if (isValid(player)) player.addEffect("slow_falling", 160, { amplifier: 0, showParticles: false }); });
  return true;
});
registerExec("convert", (player, sk) => {
  const d = getData(player), s = getStats(player); if (d.stamina >= s.maxStamina) return "Sua stamina já está cheia.";
  H().mark(player.location, player.location, player.location); d.stamina = Math.min(s.maxStamina, d.stamina + sk.exec.stamina); markDirty(player); return true;
});

// ------------------------------------------------------------------ portais (Portal / Gate)
const gates = new Map();   // dono -> { a, b, end }
const jumped = new Map();  // entidade -> tick em que pode atravessar de novo
export const gatesOf = (id) => gates.get(id);
registerExec("gate", (player, sk) => {
  const ex = sk.exec, v = norm({ x: player.getViewDirection().x, y: 0, z: player.getViewDirection().z }), p = floorOf(player.dimension, add(player.location, v, 2.2)), end = { x: p.x, y: p.y, z: p.z, dim: player.dimension };
  H().mark(player.location, end, end);
  let g = gates.get(player.id), fresh = false; if (!g || g.b) { gates.set(player.id, (g = { a: null, b: null, end: 0 })); fresh = true; }
  g.end = system.currentTick + ex.sec * 20;
  if (!g.a) { g.a = end; say(player, "§d[Portal] §7Primeira ponta aberta. Use de novo onde quer a saída."); } else { if (g.a.dim.id === end.dim.id && dist(g.a, end) < 4) return "Perto demais: abra a saída a pelo menos 4 blocos da entrada."; g.b = end; say(player, "§d[Portal] §7As duas pontas estão ligadas."); }
  if (!fresh) return true;
  const fx = spellFx(player, sk);
  loop(5, 1e6, (i) => {
    if (gates.get(player.id) !== g || system.currentTick > g.end || !isValid(player)) return false;
    for (const [me, to] of [[g.a, g.b], [g.b, g.a]]) {
      if (!me) continue; if (i % 4 === 0) { try { fx?.gate?.(me, !!to, i); } catch { /* ignore */ } }
      if (!to) continue;
      for (const e of me.dim.getEntities({ location: { x: me.x, y: me.y + 1, z: me.z }, maxDistance: ex.radius })) {
        if (!healthComp(e) || (jumped.get(e.id) ?? 0) > system.currentTick || bossy(e)) continue;
        jumped.set(e.id, system.currentTick + 40); if (jumped.size > 200) jumped.clear();
        try { e.teleport({ x: to.x, y: to.y + 0.1, z: to.z }, { dimension: to.dim }); if (e.typeId === "minecraft:player") bumpStat(e, "portals"); to.dim.playSound?.("mob.endermen.portal", to); } catch { /* ignore */ }
      }
    }
  }, () => { for (const e of [g.a, g.b]) if (e) { try { fx?.close?.(e); } catch { /* ignore */ } } if (gates.get(player.id) === g) gates.delete(player.id); });
  return true;
});

// ------------------------------------------------------------------ dominação
const slaves = new Map();   // dono -> [{ e, end }]
export const controlledBy = (id) => (slaves.get(id) ?? []).filter((x) => live(x.e)).map((x) => x.e);
export function canControl(e, maxRank) { try { if (!ALLY_CAPABLE.has(e.typeId)) return "Só criaturas de Etheria podem ser dominadas."; if (e.hasTag(ALLY_TAG)) return "Ela já serve a alguém."; if (entityRank(e) > maxRank) return "A mente dela é forte demais."; return null; } catch { return "Alvo inválido."; } }
const free = (x) => { try { x.e.removeTag(ALLY_TAG); x.e.triggerEvent("etheria:wild"); x.e.nameTag = x.name ?? ""; } catch { /* ignore */ } };
export function controlEntity(player, t, sec, cap) {
  const list = (slaves.get(player.id) ?? []).filter((x) => live(x.e)); while (list.length >= cap) free(list.shift());
  let name = ""; try { name = t.nameTag; } catch { /* ignore */ }
  try { t.addTag(ALLY_TAG); t.triggerEvent("etheria:ally"); t.nameTag = `§5${player.name}: §f${name || "servo"}`; } catch { return false; }
  bumpStat(player, "controlled"); list.push({ e: t, end: system.currentTick + sec * 20, name }); slaves.set(player.id, list);
  if (list.length === 1) loop(30, 1e6, () => {
    const L = (slaves.get(player.id) ?? []).filter((x) => { if (!live(x.e)) return false; if (system.currentTick >= x.end || !isValid(player)) { free(x); return false; } return true; });
    slaves.set(player.id, L); if (!L.length) { slaves.delete(player.id); return false; }
    for (const x of L) if (x.e.dimension.id === player.dimension.id && dist(x.e.location, player.location) > 18) x.e.teleport({ x: player.location.x + (Math.random() - 0.5) * 3, y: player.location.y, z: player.location.z + (Math.random() - 0.5) * 3 });
  });
  return true;
}
/** 8.31.1: jogador como alvo de Dominar, Carisma e Charme: ele não troca de lado, mas o corpo obedece: anda até quem o dominou, tonto, fraco e sem conjurar */
export function subdue(player, t, name, sec = 6) {
  afflict(player, t, [["confuse", sec], ["weak", sec], ["silence", sec]]);
  say(t, `§5[${name}] §f${player.name} §7tomou o controle do seu corpo por ${sec}s.`); say(player, `§5[${name}] §f${t.name} §7obedece aos seus passos por ${sec}s.`);
  loop(5, sec * 4, () => {
    if (!live(t) || !isValid(player) || t.dimension.id !== player.dimension.id) return false;
    const dx = player.location.x - t.location.x, dz = player.location.z - t.location.z, l = Math.hypot(dx, dz); if (l > 2.5 && l < 48) { try { t.applyKnockback(dx / l, dz / l, 0.55, 0.03); } catch { /* ignore */ } }
  });
  return true;
}
registerExec("control", (player, sk) => {
  const { aim, mark } = H(), ex = sk.exec, a = aim(player, ex.range), t = a.target; if (!t) return "Sem alvo na mira.";
  if (isPl(t)) { mark(a.head, hitCenter(t), hitCenter(t)); return subdue(player, t, sk.name); }
  const why = canControl(t, ex.maxRank); if (why) return why;
  mark(a.head, hitCenter(t), hitCenter(t)); if (!controlEntity(player, t, ex.sec, ex.cap)) return "Não foi possível dominar.";
  say(player, `§5[${sk.name}] §7Ela luta por você por ${Math.round(ex.sec / 60)} min.`); return true;
});

// ------------------------------------------------------------------ extras dos executores antigos (campos novos do exec)
registerPost((player, sk, s, d) => {
  const ex = sk.exec; if (!ex) return;
  if (ex.vanilla) for (const [id, amp, sec] of ex.vanilla) { try { player.addEffect(id, (sec ?? ex.sec) * 20, { amplifier: amp, showParticles: false }); } catch { /* ignore */ } }
  if (ex.full) { heal(player, 1e6); applyDerivedStats(player); }
  if (ex.hide) { try { player.removeEffect("glowing"); } catch { /* ignore */ } }
});
// Reforço (mg_reinforcement): enquanto dura, o desgaste do equipamento é devolvido. Devolve quando perde 8% ou no fim, para a mão não piscar a cada golpe.
const SLOTS = ["Mainhand", "Offhand", "Head", "Chest", "Legs", "Feet"], guard = new Map();
const eqOf = (p) => { try { return p.getComponent("minecraft:equippable"); } catch { return undefined; } };
const durOf = (it) => { try { return it?.getComponent("minecraft:durability"); } catch { return undefined; } };
function keepGear(p, snap, all) {
  const eq = eqOf(p); if (!eq) return;
  for (const slot of SLOTS) { try {
    const it = eq.getEquipment(slot), du = durOf(it); if (!du) { snap[slot] = null; continue; }
    const key = it.typeId + (it.nameTag ?? ""), s0 = snap[slot];
    if (!s0 || s0.key !== key || du.damage < s0.d) { snap[slot] = { key, d: du.damage }; continue; }   // outro item (ou reparado): nova referência
    if (du.damage > s0.d && (all || du.damage - s0.d >= du.maxDurability * 0.08 || du.maxDurability - du.damage < 4)) { du.damage = s0.d; eq.setEquipment(slot, it); }
  } catch { /* ignore */ } }
}
registerPost((player, sk) => {
  if (sk.id !== "mg_reinforcement") return;
  const tok = {}, snap = {}; guard.set(player.id, tok); keepGear(player, snap, false);
  loop(10, sk.exec.sec * 2 + 4, () => { if (!isValid(player) || guard.get(player.id) !== tok || !hasBuff(player, "mg_reinforcement")) return false; keepGear(player, snap, false); },
    () => { if (guard.get(player.id) === tok) { guard.delete(player.id); if (isValid(player)) keepGear(player, snap, true); } });
});
export const GUIA_IDS = Object.keys(SKILLS).filter((k) => k.startsWith("mg_") || k.startsWith("bw_"));
export { afflict };
