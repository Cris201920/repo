// systems/unicas.js - 8.31: regras das HABILIDADES ÚNICAS do guia (data/skillmods/unicas.js): executores próprios e os "traits" (esquiva, percepção, segunda chance...).
// Combate: combat.js chama UNI.out (atacante), UNI.pre (alvo jogador, antes do golpe de habilidade) e UNI.post/after (golpe do mundo e de mobs, devolvido na hora:
// a API estável não deixa cancelar o golpe antes. Limite real: um golpe do mundo que mata de uma vez não dá tempo de devolver).
// "Agachado" escolhe o segundo modo; MODE avisa o visual (systems/unicasfx.js) qual modo saiu.
import { system, world } from "@minecraft/server";
import { registerExec, setBlockGuard, helpers, execFor, hasSkill } from "./skills.js";
import { SKILLS } from "../data/skills.js";
import { getData, markDirty, bumpStat } from "../core/db.js";
import { getStats, applyDerivedStats } from "./stats.js";
import { addBuff, hasBuff, debuffCount, clearDebuffs } from "./effects.js";
import { masteryLevel } from "./mastery.js";
import { entityRank } from "./power.js";
import { openBarrier } from "./barrier.js";
import { isValidTarget, targetsNear, hitCenter, dealDamage, setUniques } from "./combat.js";
import { isValid, dist, heal, healthComp, say, playSound, countItem, removeItem } from "../core/utils.js";
import { ALLY_TAG } from "../config.js";
import { afflict, canControl, controlEntity, floorOf, subdue } from "./guiakinds.js";
import { uniFx } from "./unicasfx.js";

export const MODE = new Map();   // jogador -> "a" (normal) | "b" (agachado)
const H = () => helpers();
const isPl = (e) => e?.typeId === "minecraft:player";
const live = (e) => { try { return isValid(e) && (healthComp(e)?.currentValue ?? 0) > 0; } catch { return false; } };
const bossy = (e) => { try { return !isPl(e) && entityRank(e) >= 5; } catch { return false; } };
const isMonster = (e) => { try { return !isPl(e) && (e.typeId.startsWith("etheria:") || !!e.matches({ families: ["monster"] })); } catch { return false; } };
const sneak = (p) => { try { return !!p.isSneaking; } catch { return false; } };
const maxed = (p, id) => masteryLevel(p, id) >= 10;
const pick = (p, m) => { MODE.set(p.id, m); return m; };
const later = (t, fn) => system.runTimeout(() => { try { fn(); } catch (e) { console.warn(`[Etheria] única: ${e}`); } }, Math.max(1, Math.round(t)));
const loop = (ticks, times, fn, end) => { let n = 0; const id = system.runInterval(() => { let go = true; try { go = n < times && fn(n) !== false; } catch (e) { console.warn(`[Etheria] única: ${e}`); go = false; } n++; if (!go) { system.clearRun(id); try { end?.(); } catch { /* ignore */ } } }, ticks); };
const bar = (p, m) => { try { p.onScreenDisplay.setActionBar(m); } catch { /* ignore */ } };
const fxOf = (p, id) => { try { return uniFx(p, SKILLS[id]); } catch { return null; } };
const addMana = (p, n) => { const d = getData(p), m = getStats(p).maxMana, a = Math.max(0, Math.min(n, m - d.mana)); d.mana += a; markDirty(p); return Math.round(a); };
const eff = (e, id, sec, amp = 0) => { try { e.addEffect(id, Math.round(sec * 20), { amplifier: amp, showParticles: false }); } catch { /* ignore */ } };
/** jogadores aliados (e você) e criaturas que servem jogadores, num raio */
const allies = (p, r) => { let L = []; try { L = p.dimension.getPlayers({ location: p.location, maxDistance: r }).filter((q) => q.id !== p.id && !isValidTarget(q, p)); } catch { /* ignore */ } return L; };
const servants = (p, r) => { try { return p.dimension.getEntities({ location: p.location, maxDistance: r }).filter((e) => !isPl(e) && live(e) && (e.hasTag(ALLY_TAG) || e.getComponent("minecraft:tameable")?.tamedToPlayerId === p.id)); } catch { return []; } };

// ================================================================== TRAITS
const T_IDS = Object.values(SKILLS).filter((s) => s.trait).map((s) => s.id);
const tCache = new Map();
/** soma dos traits das habilidades que o jogador tem (memoizado por 20 ticks) */
export function traitsOf(p) {
  const now = system.currentTick, c = tCache.get(p.id); if (c && now - c.at < 20 && now >= c.at) return c.t;
  const d = getData(p), t = {}; let miss = 1, pmiss = 1;
  for (const id of T_IDS) {
    if (!hasSkill(d, id)) continue; const q = SKILLS[id].trait, m = maxed(p, id);
    miss *= 1 - ((m ? q.dodgeM : 0) || q.dodge || 0); pmiss *= 1 - Math.max(q.pdodge ?? 0, (m ? q.dodgeM : 0) || q.dodge || 0);
    for (const k of ["sense", "truesight", "mastery", "gearEp", "feed", "malice", "second"]) if (q[k]) t[k] = typeof q[k] === "number" ? Math.max(t[k] ?? 0, q[k]) : q[k];
    if (q.visionDodge) t.vision = m ? q.visionDodgeM : q.visionDodge;
  }
  t.miss = miss; t.pmiss = pmiss; tCache.set(p.id, { at: now, t }); return t;
}
export const dropTraits = (id) => { tCache.delete(id); };
/** chance de desviar agora (golpe comum / projétil); atordoado, dormindo ou preso não desvia */
export function dodgeChance(p, proj = false) {
  const t = traitsOf(p); let miss = proj ? t.pmiss : t.miss;
  if (t.vision && hasBuff(p, "uq_seer")) miss *= 1 - t.vision;
  if (miss >= 1) return 0;
  for (const b of ["paralyze", "stun", "sleep"]) if (hasBuff(p, b)) return 0;
  return proj && miss <= 0.001 ? 1 : Math.min(0.65, 1 - miss);
}
export const uniStats = { dodged: 0, reflected: 0, shared: 0, saved: 0 };
const dodgeAt = new Map();
function dodged(p) {
  uniStats.dodged++; bumpStat(p, "dodges"); const now = system.currentTick; if (now - (dodgeAt.get(p.id) ?? -99) < 6) return; dodgeAt.set(p.id, now);
  bar(p, "§b§lEsquivou!"); playSound(p, "mob.phantom.swoop", 0.5, 1.8); try { fxOf(p, "uq_observer")?.dodge?.(p); } catch { /* ignore */ }
}
const guarded = new Map();   // aliado -> { by, end, share }
const mirrors = new Map();   // jogador -> { sum, keep }
/** desconto dos efeitos ativos (Refletor e Guardião) num golpe de n; devolve o que ainda passa */
function shieldCut(v, n, attacker, reflected) {
  let left = n; const m = mirrors.get(v.id);
  if (m && hasBuff(v, "uq_reflect")) {
    m.sum += n; left *= m.keep; uniStats.reflected++;
    if (!reflected && attacker && attacker.id !== v.id) later(1, () => { if (live(attacker) && isValid(v)) { dealDamage(v, attacker, Math.min(n, 400), { types: ["spiritual"], reflected: true, spell: true }); try { fxOf(v, "uq_reflector")?.bounce?.(v, attacker); } catch { /* ignore */ } } });
  }
  const g = guarded.get(v.id);
  if (g && system.currentTick < g.end && isValid(g.by) && g.by.id !== v.id) {
    const cut = left * g.share; left -= cut; uniStats.shared++;
    const h = healthComp(g.by), q = Math.min(cut * 0.5, (h?.currentValue ?? 0) - 2); if (q > 0) { try { h.setCurrentValue(h.currentValue - q); } catch { /* ignore */ } }
  }
  return left;
}
const secondAt = new Map();
/** quanto falta (s) para a segunda chance voltar */
export const secondLeft = (p) => Math.max(0, Math.ceil(((secondAt.get(p.id) ?? -1e9) - system.currentTick) / 20));
function secondChance(p, q) {
  if ((secondAt.get(p.id) ?? -1e9) > system.currentTick) return false;
  secondAt.set(p.id, system.currentTick + q.cd * 20); uniStats.saved++; bumpStat(p, "saved");
  const h = healthComp(p); if (h) heal(p, Math.max(0, h.effectiveMax * q.to - h.currentValue)); clearDebuffs(p); eff(p, "regeneration", 5, 1); eff(p, "resistance", 3, 2);
  say(p, "§e[Sintonizador] §fO destino foi mudado: você continua de pé."); playSound(p, "random.totem", 0.8, 1.2); try { fxOf(p, "uq_tuner")?.saved?.(p); } catch { /* ignore */ }
  return true;
}
const passed = new Map();   // alvo -> tick em que o golpe já foi tratado em pre (o evento de ferimento do mesmo golpe não desconta de novo)
const sureHit = (a) => { try { return isPl(a) && (hasBuff(a, "uq_fate") || hasBuff(a, "uq_sever")); } catch { return false; } };
const ambush = new Map();   // jogador -> multiplicador do primeiro golpe
setUniques({
  sure: (a, o) => !!o?.sk?.exec?.sure || sureHit(a),
  /** dano que o atacante causa (primeiro golpe do Assassino) */
  out(a, t, n) {
    const k = ambush.get(a.id); if (!k) return n; ambush.delete(a.id); if (!hasBuff(a, "uq_murderer")) return n;
    try { a.removeEffect("invisibility"); } catch { /* ignore */ } bar(a, "§8§lEMBOSCADA!"); try { fxOf(a, "uq_murderer")?.strike?.(t); } catch { /* ignore */ }
    return n * k;
  },
  pre(v, n, attacker, o) {
    if (!o?.reflected && !o?.sure && !o?.full && attacker && Math.random() < dodgeChance(v) * 0.5) { dodged(v); return 0; }   // habilidades de criaturas: metade da chance; de jogador (full) nunca erram
    n = shieldCut(v, n, attacker, o?.reflected);
    const q = traitsOf(v).second, hp = healthComp(v)?.currentValue ?? 20;
    if (q && n >= hp && (secondAt.get(v.id) ?? -1e9) <= system.currentTick) n = Math.max(0, hp - 1);   // fica com 1 de vida e o after() devolve o resto
    if (!o?.full) { passed.set(v.id, system.currentTick); if (passed.size > 200) passed.clear(); }
    return n;
  },
  /** golpe do mundo/mob já aplicado: devolve quanto do que sobrou volta para a vida */
  post(v, left, cause, src) {
    const at = passed.get(v.id); if (at !== undefined) { passed.delete(v.id); if (system.currentTick - at <= 1) return 0; }   // o evento pode chegar no tick seguinte
    if (!(left > 0)) return 0; const att = src?.damagingEntity, proj = cause === "projectile";
    if (!att && !proj) return 0;   // fogo, queda, veneno: não há de quem desviar
    if ((cause === "entityAttack" || proj) && Math.random() < dodgeChance(v, proj)) { dodged(v); return left; }
    return left - shieldCut(v, left, att, false);
  },
  after(v) { const q = traitsOf(v).second; if (!q) return false; const h = healthComp(v); return !!(h && h.currentValue > 0 && h.currentValue <= h.effectiveMax * q.below && secondChance(v, q)); },
});

// ------------------------------------------------------------------ abates (drops.js)
const stacks = new Map();   // jogador -> { malice, feed }
export function uniqueKill(p) {
  const t = traitsOf(p); if (!t.malice && !t.feed) return; const s = stacks.get(p.id) ?? { malice: 0, feed: 0 }; stacks.set(p.id, s);
  if (t.malice) { s.malice = hasBuff(p, "uq_malice") ? Math.min(t.malice, s.malice + 1) : 1; addBuff(p, "uq_malice", 60, { name: "Malícia", stats: { strength: s.malice * 2 } }); }
  if (t.feed) { s.feed = hasBuff(p, "uq_feed") ? Math.min(10, s.feed + 1) : 1; addBuff(p, "uq_feed", 60, { name: "Banquete", stats: { strength: s.feed, intelligence: s.feed } }); addMana(p, getStats(p).maxMana * t.feed); }
  applyDerivedStats(p);
}

// ------------------------------------------------------------------ percepção e manutenção (a cada 2 s, só para quem tem)
const warnAt = new Map();
function watch(p) {
  try { if (p.getProperty("etheria:grow") && !hasBuff(p, "uq_engorger")) p.setProperty("etheria:grow", false); } catch { /* ignore */ }
  const t = traitsOf(p); if (!t.sense && !t.truesight) return;
  const v = p.getViewDirection(), L = p.location, list = targetsNear(p.dimension, L, Math.max(t.sense ?? 0, t.truesight ?? 0), p, { limit: 24 });
  let near = null;
  for (const e of list) {
    const q = e.location, dx = q.x - L.x, dz = q.z - L.z, l = Math.hypot(dx, dz) || 1;
    if (t.truesight && l <= t.truesight) { let inv; try { inv = e.getEffect("invisibility"); } catch { /* ignore */ } if (inv) { try { fxOf(p, "uq_falsifier")?.reveal?.(e); } catch { /* ignore */ } } }
    if (t.sense && l <= t.sense && !near && (isPl(e) || isMonster(e)) && (dx * v.x + dz * v.z) / l < -0.2) near = { e, l };
  }
  if (near && system.currentTick - (warnAt.get(p.id) ?? -999) > 160) { warnAt.set(p.id, system.currentTick); bar(p, `§c⚠ Perigo pelas costas §7(${Math.round(near.l)} blocos)`); playSound(p, "note.bass", 0.5, 1.6); }
}

// ================================================================== EXECUTORES
const sub = (sk, exec) => ({ ...sk, exec: { ...sk.exec, ...exec } });
const run = (player, q, s, d) => execFor(q)(player, q, s, d);

registerExec("boost", (player, sk, s) => {
  const ex = sk.exec, sec = ex.secM && maxed(player, sk.id) ? ex.secM : ex.sec, L = player.location; pick(player, "a"); H().mark(L, L, L);
  addBuff(player, ex.buff.id, sec, { stats: ex.buff.stats, name: sk.name }); applyDerivedStats(player);
  if (ex.grow) { try { player.setProperty("etheria:grow", true); } catch { /* ignore */ } later(sec * 20 + 2, () => { if (isValid(player) && !hasBuff(player, ex.buff.id)) { player.setProperty("etheria:grow", false); applyDerivedStats(player); } }); }
  if (ex.hideSec) { eff(player, "invisibility", ex.hideSec); ambush.set(player.id, ex.ambush); }
  if (ex.after) later(sec * 20 + 4, () => { if (!isValid(player) || hasBuff(player, ex.buff.id)) return; addBuff(player, "weak", ex.after, { name: "Esgotado" }); addBuff(player, "chill", ex.after, { name: "Esgotado" }); getData(player).stamina = 0; applyDerivedStats(player); say(player, `§e[${sk.name}] §7A força divina se foi. Seu corpo cobra o preço por ${ex.after}s.`); });
  return true;
});
registerExec("unyield", (player, sk) => {
  const ex = sk.exec, L = player.location, mobs = servants(player, ex.radius);
  if (sneak(player)) {
    if (!mobs.length) return "Nenhum servo leal por perto para trocar de lugar.";
    pick(player, "b"); mobs.sort((a, b) => dist(b.location, L) - dist(a.location, L)); const m = mobs[0], to = { ...m.location }, from = { ...L }; H().mark(from, to, to);
    try { player.teleport(to, { checkForBlocks: false }); m.teleport(from); } catch { return "Troca impossível."; } heal(player, (healthComp(player)?.effectiveMax ?? 20) * 0.3); return true;
  }
  pick(player, "a"); H().mark(L, L, L); const pl = allies(player, ex.radius), n = Math.min(6, mobs.length + pl.length);
  addBuff(player, "uq_unyielding", ex.sec, { name: sk.name, stats: { strength: 6 + n * 3, defense: 4 + n * 2, vitality: n * 2, atk: 2 + n } }); applyDerivedStats(player);
  for (const q of pl) { addBuff(q, "uq_unyielding", ex.sec, { name: sk.name, stats: { strength: 6, defense: 5 } }); applyDerivedStats(q); } for (const m of mobs) { eff(m, "strength", ex.sec, 1); eff(m, "resistance", ex.sec, 1); }
  bar(player, `§e${sk.name}: §f${n} aliado${n === 1 ? "" : "s"} dando força`); return true;
});
registerExec("reap", (player, sk, s) => {
  const { aim, hitOne, mark } = H(), ex = sk.exec, L = player.location; let got = 0; const drain = (r) => { got += (r?.dmg ?? 0) * ex.leech; };
  if (sneak(player)) { pick(player, "b"); mark(L, L, L); const list = targetsNear(player.dimension, L, ex.radius, player); if (!list.length) return "Ninguém por perto para ceifar."; for (const e of list) drain(hitOne(player, e, sk, s, 0.7)); }
  else { pick(player, "a"); const a = aim(player, ex.range), t = a.target; if (!t) return "Sem alvo na mira."; mark(a.head, hitCenter(t), hitCenter(t)); const h = healthComp(t), low = h && h.currentValue <= h.effectiveMax * ex.low; drain(hitOne(player, t, sk, s, low ? (bossy(t) ? 1.6 : ex.mult) : 1)); if (low) bar(player, "§4§lCEIFADO!"); }
  if (got > 0) heal(player, Math.min(got, 14)); return true;
});
registerExec("villain", (player, sk, s) => {
  const { aim, hitOne, mark, push } = H(), ex = sk.exec, L = player.location;
  if (sneak(player)) {
    pick(player, "b"); const a = aim(player, ex.range), t = a.target; if (!t) return "Mire em alguém para usar o Carisma."; if (isPl(t)) { mark(a.head, hitCenter(t), hitCenter(t)); return subdue(player, t, sk.name); } const why = canControl(t, ex.maxRank); if (why) return why;
    mark(a.head, hitCenter(t), hitCenter(t)); if (!controlEntity(player, t, ex.control, ex.cap)) return "Não foi possível dominar."; say(player, `§5[${sk.name}] §7Ela serve a você por ${ex.control / 60} min.`); return true;
  }
  pick(player, "a"); mark(L, L, L); for (const e of targetsNear(player.dimension, L, ex.radius, player)) { hitOne(player, e, sk, s, 0.8); afflict(player, e, [["fear", ex.sec], ["weak", ex.sec]]); push(e, L, 1.3, 0.3); } return true;
});
registerExec("siphon", (player, sk, s) => {
  const { hitOne, mark } = H(), ex = sk.exec, L = player.location, list = targetsNear(player.dimension, L, ex.radius, player); if (!list.length) return "Nenhum inimigo na área.";
  pick(player, "a"); mark(L, L, L); let got = 0; for (const e of list) { got += (hitOne(player, e, sk, s)?.dmg ?? 0) * ex.leech; if (isPl(e)) { const td = getData(e); td.mana = Math.max(0, td.mana - ex.manaEach); markDirty(e); } } later(1, () => { if (isValid(player)) bar(player, `§d+${addMana(player, Math.min(ex.manaMax, list.length * ex.manaEach))} mana`); }); heal(player, Math.min(12, got)); siphoned = list; return true;
});
let siphoned = []; export const lastSiphon = () => siphoned;
registerExec("desire", (player, sk, s) => {
  const { aim, hitOne, mark } = H(), ex = sk.exec, a = aim(player, ex.range), t = a.target; if (!t) return "Sem alvo na mira."; const h = healthComp(t), low = h && h.currentValue <= h.effectiveMax * ex.below, dies = low && !bossy(t);
  pick(player, dies ? "b" : "a"); mark(a.head, hitCenter(t), hitCenter(t));
  if (dies) { dealDamage(player, t, h.currentValue * 4 + 100, { sk: { ...sk, exec: { ...ex, sure: true } } }); later(1, () => { if (isValid(player)) bar(player, `§6§lDESEJO DE MORTE §d+${addMana(player, getStats(player).maxMana * ex.gain)} mana`); }); }
  else hitOne(player, t, sk, s, low ? 1.5 : 1); return true;
});
// ---------------- à distância
const ROCKS = ["minecraft:cobblestone", "minecraft:stone", "minecraft:cobbled_deepslate", "minecraft:deepslate", "minecraft:andesite", "minecraft:diorite", "minecraft:granite", "minecraft:snowball"];
registerExec("throw", (player, sk, s, d) => {
  const ex = sk.exec, id = sneak(player) ? undefined : ROCKS.find((k) => countItem(player, k) > 0), item = !!id && removeItem(player, id, 1); pick(player, item ? "b" : "a");
  return run(player, sub(sk, { kind: "barrage", shape: "aimed", n: 1, gap: 0, speed: item ? 2.2 : 3, strikeR: item ? 2.6 : 2.2, mode: item ? "b" : "a", power: ex.power * (item ? ex.itemK : 1) * (maxed(player, sk.id) ? ex.masterK : 1) }), s, d);
});
registerExec("snipe", (player, sk, s, d) => {
  const ex = sk.exec, b = sneak(player); pick(player, b ? "b" : "a");
  return run(player, sub(sk, b ? { kind: "barrage", shape: "aimed", range: 34, n: 1, gap: 0, speed: 1.6, strikeR: ex.boomR, power: ex.boomPower, knock: 1, mode: "b" } : { kind: "barrage", shape: "aimed", n: 1, gap: 0, speed: 9, strikeR: 1.3, mode: "a" }), s, d);
});
const FUEL = ["minecraft:cobblestone", "minecraft:stone", "minecraft:dirt", "minecraft:sand", "minecraft:gravel", "minecraft:cobbled_deepslate", "minecraft:deepslate", "minecraft:netherrack"];
const mines = new Map();
export const minesOf = (id) => mines.get(id) ?? 0;
registerExec("fuse", (player, sk, s, d) => {
  const ex = sk.exec, b = sneak(player), id = FUEL.find((k) => countItem(player, k) >= 4); if (b && minesOf(player.id) >= 3) return "Você já tem 3 minas armadas.";
  const k = id && removeItem(player, id, 4) ? 1.4 : 1; pick(player, b ? "b" : "a");
  if (!b) return run(player, sub(sk, { kind: "barrage", shape: "aimed", n: 1, gap: 0, speed: 1.6, strikeR: ex.radius, power: ex.power * k, mode: "a" }), s, d);
  const dim = player.dimension, at = floorOf(dim, player.location), fx = fxOf(player, sk.id), q = sub(sk, { power: ex.minePower * k }); H().mark(at, at, at); mines.set(player.id, minesOf(player.id) + 1); let gone = false;
  const blow = () => { if (gone) return; gone = true; if (!isValid(player)) return; try { fx?.blow?.(at, ex.mineR); } catch { /* ignore */ } for (const e of targetsNear(dim, at, ex.mineR, player)) { H().hitOne(player, e, q, s); H().push(e, at, ex.knock, 0.5); } };
  loop(5, ex.mineSec * 4, (i) => { if (!isValid(player)) return false; if (i % 4 === 0) { try { fx?.armed?.(at, i); } catch { /* ignore */ } } if (i >= 6 && targetsNear(dim, at, 3, player, { limit: 1 }).length) { blow(); return false; } }, () => { mines.set(player.id, Math.max(0, minesOf(player.id) - 1)); if (!gone) { try { fx?.fizzle?.(at); } catch { /* ignore */ } } });
  say(player, `§6[${sk.name}] §7Mina armada (${minesOf(player.id)}/3). Explode quando um inimigo chegar a 3 blocos.`); return true;
});
registerExec("sever", (player, sk, s, d) => {
  const ex = sk.exec, L = player.location;
  if (sneak(player)) { pick(player, "b"); H().mark(L, L, L); addBuff(player, "uq_sever", ex.coat.sec, { name: sk.name, stats: ex.coat.stats }); applyDerivedStats(player); return true; }
  pick(player, "a"); return run(player, sub(sk, { kind: "beam", pierce: true, sure: true }), s, d);
});
registerExec("fate", (player, sk, s) => {
  const { aim, hitOne, mark } = H(), ex = sk.exec, a = aim(player, ex.range), t = a.target; if (!t) return "Sem alvo na mira."; pick(player, "a"); mark(a.head, hitCenter(t), hitCenter(t));
  addBuff(player, "uq_fate", ex.sec, { name: "Destino Caótico" }); hitOne(player, t, sk, s); return true;
});
// ---------------- mente e espaço
registerExec("bewilder", (player, sk) => {
  const { aim, mark } = H(), ex = sk.exec, L = player.location, a = sneak(player) ? null : aim(player, ex.range), t = a?.target;
  if (t && (isPl(t) || !canControl(t, ex.maxRank))) { pick(player, "a"); mark(a.head, hitCenter(t), hitCenter(t)); if (isPl(t)) return subdue(player, t, sk.name); if (controlEntity(player, t, ex.control, ex.cap)) { say(player, `§d[${sk.name}] §7Encantada: ela obedece a você por ${ex.control / 60} min.`); return true; } }
  const list = targetsNear(player.dimension, L, ex.radius, player); if (!list.length) return "Nenhum inimigo a 10 blocos."; pick(player, "b"); mark(L, L, L); for (const e of list) afflict(player, e, [["confuse", ex.sec], ["weak", ex.sec]]); return true;
});
registerExec("falsify", (player, sk) => {
  const ex = sk.exec, L = { ...player.location }, h = healthComp(player), low = h && h.currentValue <= h.effectiveMax * ex.low; pick(player, low ? "b" : "a"); H().mark(L, L, L); eff(player, "invisibility", ex.sec); eff(player, "speed", 4, 1); if (low) { eff(player, "resistance", ex.fake, 3); clearDebuffs(player); }
  const fx = fxOf(player, sk.id), v = player.getViewDirection(), yaw = (Math.atan2(-v.x, v.z) * 180) / Math.PI; loop(10, low ? 6 : 12, (i) => { fx?.decoy?.(L, i, yaw, low); }); bar(player, low ? "§8§lMORTE FALSA" : "§7Presença escondida"); return true;
});
registerExec("prison", (player, sk, s) => {
  const { aim, hitOne, mark } = H(), ex = sk.exec, L = player.location;
  if (sneak(player)) { pick(player, "b"); mark(L, L, L); const b = openBarrier(player, { shape: "dome", ...ex.dome, follow: true, id: sk.id, pal: "void", element: "void" }); return typeof b === "string" ? b : true; }
  const a = aim(player, ex.range), t = a.target; if (!t) return "Sem alvo na mira."; pick(player, "a"); mark(a.head, hitCenter(t), hitCenter(t));
  const sec = bossy(t) || isPl(t) ? 3.5 : maxed(player, sk.id) ? ex.secM : ex.sec, at = { ...t.location }, fx = fxOf(player, sk.id); hitOne(player, t, sk, s, 1); addBuff(t, "paralyze", sec, { src: player, name: "Aprisionado" }); let cage = null; try { cage = fx?.cage?.(t); } catch { /* ignore */ }
  loop(5, Math.round(sec * 4), (i) => { if (!live(t)) return false; if (!bossy(t) && dist(t.location, at) > 1) { try { t.teleport(at); } catch { /* ignore */ } } if (i % 4 === 0) { try { fx?.hold?.(t); } catch { /* ignore */ } } }, () => { try { fx?.open?.(cage, at); } catch { /* ignore */ } }); return true;
});
setBlockGuard((player, sk) => (["teleport", "gate", "suppress"].includes(sk.exec?.kind) && hasBuff(player, "uq_lock") ? "Supressão Espacial: você não consegue se teleportar." : null));
registerExec("suppress", (player, sk, s, d) => {
  const { aim, mark } = H(), ex = sk.exec, range = maxed(player, sk.id) ? ex.rangeM : ex.range;
  if (sneak(player)) {
    const a = aim(player, range), t = a.target; if (!t) return "Mire num inimigo para trocar de lugar."; if (bossy(t)) return "O espaço em volta dele não cede."; pick(player, "b"); const p0 = { ...player.location }, p1 = { ...t.location }; mark(p0, p1, p1);
    try { t.teleport(p0); player.teleport(p1); } catch { return "Troca impossível."; } afflict(player, t, [["confuse", 3]]); addBuff(t, "uq_lock", ex.lock, { debuff: true, name: "Supressão Espacial" }); return true;
  }
  pick(player, "a"); return run(player, sub(sk, { kind: "teleport", range }), s, d);
});
// efeitos do jogo: ruim -> bom (em você) e bom -> ruim (nos inimigos)
export const FLIP = { poison: "regeneration", fatal_poison: "regeneration", wither: "absorption", weakness: "strength", slowness: "speed", mining_fatigue: "haste", blindness: "night_vision", darkness: "night_vision", hunger: "saturation", nausea: "resistance", levitation: "slow_falling" };
export const FLOP = { regeneration: "poison", strength: "weakness", speed: "slowness", haste: "mining_fatigue", night_vision: "blindness", resistance: "weakness", absorption: "wither", invisibility: "slowness", jump_boost: "slowness" };
const flip = (e, map, maxSec) => { let n = 0; for (const [a, b] of Object.entries(map)) { let q; try { q = e.getEffect(a); } catch { /* ignore */ } if (!q) continue; try { e.removeEffect(a); } catch { /* ignore */ } eff(e, b, b === "saturation" ? 1 : Math.min(maxSec, Math.max(4, (q.duration ?? 200) / 20)), Math.min(2, q.amplifier ?? 0)); n++; } return n; };
registerExec("reverse", (player, sk) => {
  const ex = sk.exec, L = player.location, list = targetsNear(player.dimension, L, ex.radius, player); let bad = flip(player, FLIP, 20); bad += debuffCount(player); clearDebuffs(player); let hit = 0; for (const e of list) { const n = bossy(e) ? 0 : flip(e, FLOP, isPl(e) ? 6 : 12); if (n) hit++; }
  if (!bad && !hit) return "Nada para inverter: você está sem efeitos ruins e nenhum inimigo tem efeito bom."; pick(player, "a"); H().mark(L, L, L); if (bad) { addBuff(player, "uq_reverser", 12, { name: "Fusão Invertida", stats: { strength: 3 * bad, intelligence: 3 * bad } }); applyDerivedStats(player); }
  bar(player, `§dInvertidos: §f${bad} em você §8· §f${hit} inimigo(s)`); return true;
});
// ---------------- defesa e aliados
registerExec("reflect", (player, sk, s) => {
  const ex = sk.exec, L = player.location; pick(player, "a"); H().mark(L, L, L); const m = { sum: 0, keep: ex.keep }; mirrors.set(player.id, m); addBuff(player, "uq_reflect", ex.sec, { name: "Reflexo Ecoante" }); const fx = fxOf(player, sk.id);
  loop(20, ex.sec, () => { if (!isValid(player) || mirrors.get(player.id) !== m) return false; fx?.pulse?.(player); }, () => {
    if (mirrors.get(player.id) !== m) return; mirrors.delete(player.id); if (!isValid(player) || !(m.sum > 0)) return; const at = player.location, list = targetsNear(player.dimension, at, ex.radius, player); try { fx?.echo?.(at, ex.radius); } catch { /* ignore */ }
    for (const e of list) { dealDamage(player, e, Math.min(m.sum, 60 + s.int * 3), { types: ["spiritual"], reflected: true, spell: true }); H().push(e, at, 1.2, 0.35); } bar(player, `§b§lCONTRA-ECO §f${Math.round(m.sum)} de dano devolvido`);
  }); return true;
});
registerExec("guard", (player, sk) => {
  const ex = sk.exec, L = player.location, list = allies(player, ex.radius); pick(player, "a"); H().mark(L, L, L); addBuff(player, "uq_guardian", ex.sec, { name: "Muralha de Ferro", stats: ex.stats }); eff(player, "absorption", ex.sec, 2); applyDerivedStats(player);
  const end = system.currentTick + ex.sec * 20; for (const q of list) { guarded.set(q.id, { by: player, end, share: ex.share }); addBuff(q, "uq_guarded", ex.sec, { name: "Protegido" }); say(q, `§e[${sk.name}] §f${player.name} §7protege você por ${ex.sec}s.`); } for (const m of servants(player, ex.radius)) eff(m, "resistance", ex.sec, 1);
  for (const [k, g] of guarded) if (g.end <= system.currentTick) guarded.delete(k); guardList = list; return true;
});
let guardList = []; export const lastGuard = () => guardList;
registerExec("rally", (player, sk) => {
  const ex = sk.exec, L = player.location, mobs = servants(player, ex.radius);
  if (sneak(player)) {
    const a = H().aim(player, ex.range), t = a.target; if (!t) return "Mire no inimigo."; const mine = mobs.filter((m) => dist(m.location, t.location) > 4); if (!mobs.length) return "Você não tem criaturas por perto para comandar."; pick(player, "b"); H().mark(a.head, hitCenter(t), hitCenter(t));
    mine.slice(0, 6).forEach((m, i) => { const g = (i / Math.max(1, Math.min(6, mine.length))) * 6.283; try { m.teleport({ x: t.location.x + Math.cos(g) * 2.5, y: t.location.y, z: t.location.z + Math.sin(g) * 2.5 }, { checkForBlocks: true }); eff(m, "speed", 8, 1); eff(m, "strength", 8, 1); } catch { /* ignore */ } }); addBuff(t, "mark", 8, { src: player, name: "Alvo do Comandante" }); return true;
  }
  pick(player, "a"); H().mark(L, L, L); for (const q of [player, ...allies(player, ex.radius)]) { addBuff(q, "uq_commander", ex.sec, { name: sk.name, stats: ex.stats }); eff(q, "speed", ex.sec); applyDerivedStats(q); } for (const m of mobs) { eff(m, "strength", ex.sec, 1); eff(m, "speed", ex.sec); eff(m, "resistance", ex.sec); } return true;
});

let started = false;
export function startUnicas() {
  if (started) return; started = true;
  system.runInterval(() => { for (const p of world.getAllPlayers()) { try { if (isValid(p)) watch(p); } catch { /* ignore */ } } }, 40);
  world.afterEvents.playerLeave.subscribe((ev) => { for (const m of [MODE, tCache, dodgeAt, guarded, mirrors, secondAt, passed, ambush, stacks, warnAt, mines]) m.delete(ev.playerId); });
}
export const UQ_IDS = Object.keys(SKILLS).filter((k) => k.startsWith("uq_"));
