// systems/gearevo.js - 8.31: EQUIPAMENTO QUE EVOLUI (regras do guia do Tensura; dados em data/gravings.js, leitura do item em gearcore.js).
//   · cada abate dá EP ao que você está usando (arma inteiro, armaduras e acessório metade): Único, Lendário e Divino, com gravação sorteada na subida;
//   · as 34 gravações têm efeito real: em atributos (stats.js), no golpe (gearMelee, chamado por combat.onHit) e no laço de 2 s abaixo.
// O EP ganho fica na memória e vai para o item a cada poucos segundos fora do golpe: gravar no item a cada abate faria a arma "piscar" na mão.
import { world, system } from "@minecraft/server";
import { ITEMS } from "../data/items.gen.js";
import { MOBS } from "../data/mobs.gen.js";
import { GRADES, CURSE_CHANCE, TRANSCEND_EP, EP_PER_HP, EP_KILL_MAX, GRAVINGS, CORES, POOL_NAME, gravCol } from "../data/gravings.js";
import { evoOf, writeEvo, gradeOf, fits } from "./gearcore.js";
import { getData, markDirty } from "../core/db.js";
import { isValid, heal, healthComp, say, playSound, chance, pick } from "../core/utils.js";
import { SOUNDS } from "../config.js";
import { ensureLore, nameOf } from "./items.js";
import { getStats } from "./stats.js";
import { addBuff } from "./effects.js";
import { dealDamage, isValidTarget, targetsNear } from "./combat.js";
import { entityRank } from "./power.js";
import { pierceBarrier } from "./barrier.js";
import { announceInfo } from "./sageannounce.js";
import { checkAchievements } from "./achievements.js";
import { ctx, burst, column, ringFlat, streak, T } from "./fxlib.js";

const SLOTS = ["Mainhand", "Offhand", "Head", "Chest", "Legs", "Feet"], ARMOR = new Set(["Head", "Chest", "Legs", "Feet"]);
const isPl = (e) => { try { return e?.typeId === "minecraft:player"; } catch { return false; } };
const eqOf = (p) => { try { return p.getComponent("minecraft:equippable"); } catch { return undefined; } };
/** peças Etheria em uso: [{ slot, item, inf, evo }] */
export function worn(p) {
  const eq = eqOf(p), out = []; if (!eq) return out;
  for (const slot of SLOTS) {
    let it; try { it = eq.getEquipment(slot); } catch { /* ignore */ }
    const inf = it && ITEMS[it.typeId]; if (!inf) continue;
    if (slot === "Mainhand" ? inf.kind !== "weapon" : slot === "Offhand" ? inf.kind !== "accessory" : inf.kind !== "armor") continue;
    out.push({ slot, item: it, inf, evo: evoOf(it, inf) });
  }
  return out;
}
const put = (p, slot, item) => { try { ensureLore(item); eqOf(p).setEquipment(slot, item); return true; } catch { return false; } };

// ------------------------------------------------------------------ EP
const pend = new Map();   // jogador -> Map(slot -> { id, ep, wear, at }): EP e desgaste esperando para ir ao item
const lastHit = new Map();
function queue(p, slot, id, ep, wear = 0) {
  try { if (ep > 0 && getData(p).unlockedSkills.includes("uq_godly_craftsman")) ep *= 1.5; } catch { /* ignore */ }   // 8.31: Artesão Divino
  let m = pend.get(p.id); if (!m) pend.set(p.id, (m = new Map()));
  const q = m.get(slot); if (q && q.id === id) { q.ep += ep; q.wear += wear; } else m.set(slot, { id, ep, wear, at: system.currentTick });
}
export function epRate(evo) {
  const g = evo.g; if (g.stagnation || g.ruination) return 0;
  return (g.growth ? 2 : 1) * (g.vigor ? 1.5 : 1) * (g.lethargy ? 0.4 : 1);
}
export const epOfHp = (hp) => Math.min(EP_KILL_MAX, Math.round(Math.max(1, hp) * EP_PER_HP));
/** chamado por drops.js a cada abate do jogador */
export function gearKill(p, typeId, hp) {
  const ep = epOfHp(hp ?? MOBS[typeId]?.hp ?? 20);
  for (const w of worn(p)) queue(p, w.slot, w.item.typeId, ep * epRate(w.evo) * (w.slot === "Mainhand" ? 1 : 0.5));
  return ep;
}
/** passa o que está esperando para os itens; force = agora (menu, testes) */
export function flushEp(p, force = false) {
  const m = pend.get(p.id); if (!m?.size) return;
  const now = system.currentTick, calm = now - (lastHit.get(p.id) ?? -999) > 60;
  const list = worn(p);
  for (const [slot, q] of [...m]) {
    if (!force && !calm && now - q.at < 400) continue;
    m.delete(slot);
    const w = list.find((x) => x.slot === slot); if (!w || w.item.typeId !== q.id) continue;   // trocou de item antes de gravar
    let ch = false;
    if (q.ep >= 1) { ch = true; raise(p, w, q.ep); }
    if (q.wear > 0 && !w.evo.g.sturdy) ch = wear(w.item, q.wear) || ch;
    if (ch) { writeEvo(w.item, w.evo); put(p, slot, w.item); }
  }
}
const dur = (it) => { try { return it.getComponent("minecraft:durability"); } catch { return undefined; } };
function wear(it, n) { const d = dur(it); if (!d) return false; try { const v = Math.max(0, Math.min(d.maxDurability - 1, d.damage + Math.round(n))); if (v === d.damage) return false; d.damage = v; return true; } catch { return false; } }
/** soma EP e trata a subida de grau (com a gravação natural) */
export function raise(p, w, ep) {
  const { evo, inf } = w, g0 = gradeOf(evo.e); evo.e += ep;
  const g1 = gradeOf(evo.e); let got = [];
  if (!evo.g.sealing) {
    for (let g = g0 + 1; g <= g1; g++) { evo.t = 0; const r = rollGraving(inf, evo, GRADES[g].roll); if (r) got.push(r); }
    if (evo.g.transcendence) { const want = Math.floor((evo.e - GRADES[g1].ep) / TRANSCEND_EP); while (evo.t < want) { evo.t++; const r = rollGraving(inf, evo, [["epic", 0.4], ["rare", 0.6]]); if (r) got.push(r); } }
  }
  if (g1 > g0 || got.length) rose(p, w, g1 > g0 ? g1 : 0, got);
}
/** gravação natural: sorteia a raridade pela tabela do guia, 3% de vir maldita. Devolve o id ou null. */
export function rollGraving(inf, evo, roll, rnd = Math.random) {
  let x = rnd(), rar = null; for (const [r, pr] of roll ?? []) { if (x < pr) { rar = r; break; } x -= pr; }
  if (!rar) return null;
  if (rnd() < CURSE_CHANCE) rar = "curse";
  const can = Object.keys(GRAVINGS).filter((id) => GRAVINGS[id].pool.includes(rar) && fits(id, inf) && (evo.g[id] ?? 0) < GRAVINGS[id].max);
  if (!can.length) return null;
  const id = can[Math.floor(rnd() * can.length)]; evo.g[id] = (evo.g[id] ?? 0) + 1; return id;
}
function rose(p, w, grade, got) {
  const nm = nameOf(w.inf.id), d = getData(p), gd = (d.gear ??= { best: 0, grav: 0, curse: 0 });
  if (grade) {
    gd.best = Math.max(gd.best ?? 0, grade); const G = GRADES[grade];
    try { announceInfo(p, "EVOLUÇÃO DE EQUIPAMENTO", `${w.inf.name} — Grau ${G.name}`, "", grade >= 3 ? "ultimate" : "unique"); } catch { /* ignore */ }
    say(p, `${G.col}§l[Grau ${G.name}] §r${nm} §7evoluiu.`); playSound(p, SOUNDS.mythic, 1, 1.1);
    try { const c = ctx(p, 2), l = p.location, col = ["white", "mana", "gold", "violet"][grade]; ringFlat(c, l, { col, tile: T.rune1, radius: 1.8, n: 12, life: 1.2 }); column(c, l, { col, tile: T.line, n: 12, h: 6, life: 1.1, r: 0.8 }); burst(c, { x: l.x, y: l.y + 1.1, z: l.z }, { col, tile: T.star, n: 16, spd: 4 }); } catch { /* ignore */ }
  }
  for (const id of got) { const curse = GRAVINGS[id].pool[0] === "curse"; gd[curse ? "curse" : "grav"] = (gd[curse ? "curse" : "grav"] ?? 0) + 1; say(p, `${gravCol(id)}[Gravação ${POOL_NAME[GRAVINGS[id].pool[0]]}] §f${GRAVINGS[id].name}§7: ${GRAVINGS[id].desc}`); }
  markDirty(p); try { checkAchievements(p); } catch { /* ignore */ }
}

// ------------------------------------------------------------------ no golpe
const EVIL = /zombie|skeleton|husk|drowned|wither|stray|phantom|zoglin|bogged|demon|imp|undead|diablo|testarossa|ultima|carrera|guy_crimson|rain|vampire|void_|fallen/;
const isMonster = (e) => { try { return !isPl(e) && (e.typeId.startsWith("etheria:") || !!e.matches({ families: ["monster"] })); } catch { return false; } };
const seven = new Map(), wounds = new Map();   // Dead End Rainbow: jogador -> { t, n, at } | Separação: alvo -> { e, cap, until }
export const __gear = { pend, wounds, seven };
const hpOf = (e) => healthComp(e);
/** chamado por combat.onHit antes do dano: { mult, parts: [{ amount, types }], after(dmg) } */
export function gearMelee(p, t, dmg, item, inf) {
  lastHit.set(p.id, system.currentTick); if (lastHit.size > 300) lastHit.clear();
  const evo = evoOf(item, inf), g = evo?.g ?? {}, parts = []; let mult = 1;
  if (!evo) return { mult, parts };
  const evil = EVIL.test(t.typeId ?? ""), mon = isMonster(t), at = { x: t.location.x, y: t.location.y + 1, z: t.location.z };
  const fxs = []; const spark = (col, tile, n = 5) => fxs.push([col, tile, n]);
  if (g.tsukumogami && !evo.o) { evo.o = p.id; if (writeEvo(item, evo)) put(p, "Mainhand", item); say(p, `§6[Tsukumogami] §f${inf.name} reconheceu você como dono.`); }
  if (g.holy_coat && mon) mult *= 1 + 0.25 * g.holy_coat;
  if (g.intangibility) { let red = 0.12; if (isPl(t)) { try { red = Math.min(0.75, getStats(t).reduction); } catch { /* ignore */ } } mult *= 1 / (1 - red); }
  for (const id of ["magic_weapon", "holy_weapon", "soul_eater"]) if (g[id]) { const h = GRAVINGS[id].hit; parts.push({ amount: dmg * h.k * (evil && h.evil ? h.evil : 1), types: h.types }); spark(id === "holy_weapon" ? "holy" : id === "soul_eater" ? "shadow" : "mana", id === "holy_weapon" ? T.star : T.spark); }
  if (g.barrier_piercing || g.magic_interference) {
    const k = (g.barrier_piercing ?? 0) * 3 + (g.magic_interference ? 1 : 0);
    if (pierceBarrier(p, t, dmg * k) > 0) spark("white", T.shard, 8);
    if (g.barrier_piercing) { try { t.removeEffect("absorption"); if (g.barrier_piercing > 1) t.removeEffect("resistance"); } catch { /* ignore */ } }
  }
  for (const c of evo.c) coreHit(p, t, c, spark);
  if (g.dead_end_rainbow) {
    let s = seven.get(p.id); const now = system.currentTick; if (!s || s.t !== t.id || now - s.at > 200) s = { t: t.id, n: 0 }; s.n++; s.at = now; seven.set(p.id, s);
    const max = hpOf(t)?.effectiveMax ?? 20, boss = isPl(t) || (() => { try { return entityRank(t) >= 5; } catch { return true; } })();
    if (s.n >= 7) { s.n = 0; parts.push({ amount: isPl(t) ? max * 0.5 : boss ? Math.min(2500, max * 0.06) : max * 2, types: ["spiritual"] }); rainbow(p, t); }
    else try { p.onScreenDisplay.setActionBar(`§d✦ Dead End Rainbow ${"§d●".repeat(s.n)}${"§8○".repeat(7 - s.n)}`); } catch { /* ignore */ }
  }
  return { mult, parts, after() {
    if (g.severance && isValid(t) && !warded(t, "severance")) { const h = hpOf(t); if (h && h.currentValue > 0) { const o = wounds.get(t.id); wounds.set(t.id, { e: t, cap: Math.min(o?.cap ?? Infinity, h.currentValue), until: system.currentTick + 200 }); addBuff(t, "severed", 10, { name: "Ruptura", debuff: true }); spark("blood", T.cross, 4); } }
    if (g.energy_steal) { const d = getData(p); let n = 4; if (isPl(t)) { const td = getData(t); n = Math.min(td.mana ?? 0, warded(t, "energy") ? 3 : 8); td.mana = Math.max(0, (td.mana ?? 0) - n); markDirty(t); } d.mana = Math.min(getStats(p).maxMana, (d.mana ?? 0) + n); queue(p, "Mainhand", item.typeId, Math.min(500, (hpOf(t)?.effectiveMax ?? 20) * 0.4) * epRate(evo)); }
    if (g.crushing) queue(p, "Mainhand", item.typeId, 0, 1);
    if (fxs.length) { try { const c = ctx(p, 1); for (const [col, tile, n] of fxs.slice(0, 3)) burst(c, at, { col, tile, n, spd: 2.4, life: 0.35, size: 0.16 }); } catch { /* ignore */ } }
  } };
}
function coreHit(p, t, c, spark) {
  switch (CORES[c].fx) {
    case "slow": addBuff(t, "chill", 2, { src: p, name: "Peso da Terra" }); spark("earth", T.chunk); break;
    case "chill": addBuff(t, "chill", 3, { src: p }); spark("ice", T.shard); break;
    case "burn": try { t.setOnFire(3, true); } catch { /* ignore */ } spark("fire", T.flame); break;
    case "heal": heal(p, 1.5); spark("holy", T.star); break;
    case "pull": try { const dx = p.location.x - t.location.x, dz = p.location.z - t.location.z, l = Math.hypot(dx, dz) || 1; t.applyKnockback(dx / l, dz / l, 0.35, 0.1); } catch { /* ignore */ } spark("violet", T.ring); break;
    case "arc": { const e = targetsNear(p.dimension, t.location, 4, p, { exclude: new Set([t.id]), limit: 1 })[0]; if (e) { dealDamage(p, e, 4 + getStats(p).level * 0.15, { types: ["electricity"] }); try { streak(ctx(p, 1), { x: t.location.x, y: t.location.y + 1, z: t.location.z }, { x: e.location.x, y: e.location.y + 1, z: e.location.z }, { col: "bolt", w: 0.08, life: 0.25 }); } catch { /* ignore */ } } spark("bolt", T.arc); break; }
    default: break;
  }
}
function rainbow(p, t) {
  try {
    const c = ctx(p, 2), l = t.location; ["fire", "ember", "gold", "green", "mana", "water", "violet"].forEach((col, i) => ringFlat(c, { x: l.x, y: l.y + 0.2 + i * 0.28, z: l.z }, { col, tile: T.spark, radius: 1.5 - i * 0.12, n: 10, life: 0.8 }));
    column(c, l, { col: "white", tile: T.line, n: 10, h: 6, life: 0.8, r: 0.4 }); playSound(p, "random.totem", 0.7, 1.4); p.onScreenDisplay.setActionBar("§d§l✦ DEAD END RAINBOW");
  } catch { /* ignore */ }
}
/** o jogador usa alguma peça com a gravação protetora? */
function warded(e, ward) { if (!isPl(e)) return false; return worn(e).some((w) => Object.keys(w.evo.g).some((id) => GRAVINGS[id].ward === ward)); }

// ------------------------------------------------------------------ laço de 2 s
let beat = 0;
function perPlayer(p) {
  flushEp(p);
  for (const w of worn(p)) {
    const g = w.evo.g; let ch = false;
    if (g.sturdy) ch = wear(w.item, -9999) || ch;
    if (g.restoration) { const d = dur(w.item); if (d && d.damage > 0 && w.evo.e >= 100) { ch = wear(w.item, -Math.max(1, d.maxDurability * 0.02)) || ch; if (ch) { w.evo.e -= Math.min(60, Math.max(0, w.evo.e - GRADES[gradeOf(w.evo.e)].ep)); writeEvo(w.item, w.evo); } } }
    for (const id of Object.keys(g)) { const v = GRAVINGS[id].vanilla; if (v) { try { p.addEffect(v, 70, { amplifier: 0, showParticles: false }); } catch { /* ignore */ } } }
    if (beat % 2 === 0) {
      if (g.vitality) for (const q of p.dimension.getPlayers({ location: p.location, maxDistance: 5 })) heal(q, g.vitality);
      if (g.enervation) { const h = hpOf(p); if (h && h.currentValue > 4) { try { h.setCurrentValue(Math.max(2, h.currentValue - g.enervation)); } catch { /* ignore */ } } for (const e of targetsNear(p.dimension, p.location, 5, p, { limit: 4 })) if (isMonster(e)) dealDamage(p, e, g.enervation * 2, { types: ["spiritual"] }); }
    }
    if (ch && system.currentTick - (lastHit.get(p.id) ?? -999) > 40) put(p, w.slot, w.item);
  }
}
function tickWounds() {
  const now = system.currentTick;
  for (const [id, w] of wounds) {
    if (!isValid(w.e) || now >= w.until) { wounds.delete(id); continue; }
    const h = hpOf(w.e); if (!h || h.currentValue <= 0) { wounds.delete(id); continue; }
    if (h.currentValue > w.cap) { try { h.setCurrentValue(w.cap); } catch { wounds.delete(id); } } else w.cap = h.currentValue;
  }
}
/** evolução do equipamento usado como material na forja: passa para a peça nova (forge.js) */
export function evoFromMats(container, ids) {
  let best = null; if (!container) return null;
  for (let i = 0; i < container.size; i++) { const it = container.getItem(i); if (!it || !ids.includes(it.typeId)) continue; const e = evoOf(it); if (e?.saved && (!best || e.e > best.e)) best = e; }
  return best;
}
let started = false;
export function startGearEvo() {
  if (started) return; started = true;
  system.runInterval(() => { beat++; for (const p of world.getAllPlayers()) { try { if (isValid(p)) perPlayer(p); } catch (e) { console.warn(`[Etheria] equipamento: ${e}`); } } }, 40);
  system.runInterval(() => { if (wounds.size) tickWounds(); }, 10);
  try { world.afterEvents.playerLeave.subscribe((ev) => { pend.delete(ev.playerId); lastHit.delete(ev.playerId); seven.delete(ev.playerId); }); } catch { /* ignore */ }
}
