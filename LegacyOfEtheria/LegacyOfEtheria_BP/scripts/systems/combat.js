// systems/combat.js - Dano corpo a corpo, críticos, defesa, resistências, roubo de vida e efeitos de arma
import { world, system, Player } from "@minecraft/server";
import { COMBAT, ELEMENTS, ALLY_TAG, SOUNDS } from "../config.js";
import { getData, markDirty } from "../core/db.js";
import { weaponHit } from "./weaponfx.js";
import { sysSay } from "./voice.js";
import { chance, heal, healthComp, isValid, playSound } from "../core/utils.js";
import { getStats } from "./stats.js";
import { addBuff, vulnOf } from "./effects.js";
import { fx } from "./fx.js";
import { BOSS_BY_TYPE } from "../data/bosses.js";
import { infusedHit } from "./infusion.js";
import { pressureMul } from "./power.js";
import { gearMelee } from "./gearevo.js";   // 8.31: gravações do equipamento no golpe
import { HITBOX } from "../data/hitboxes.gen.js";

const lastCombat = new Map(); // playerId -> tick
export function markCombat(player) { if (!inCombat(player)) { try { sysSay(player, "combat", "start"); } catch { /* ignore */ } } lastCombat.set(player.id, Date.now()); }
export function inCombat(player) { return Date.now() - (lastCombat.get(player.id) ?? 0) < 5000; }

// 10.x ("os ataques acertam TODOS os mobs e até os players"): aldeões, golens, gatos, peixes, morcegos e demais mobs vivos agora são alvo.
// Ficam de fora só o que não é criatura (suporte de armadura, itens, orbes, projéteis, veículos, visuais etheria:vfx_*), os NPCs do addon,
// aliados (tag ALLY_TAG/etheria_npc, invocações), os bichos domados pelo próprio jogador (ou por alguém da equipe / com PvP desligado)
// e a montaria/passageiro do próprio conjurador.
const NON_TARGET = new Set(["minecraft:armor_stand", "minecraft:item", "minecraft:xp_orb", "minecraft:painting", "minecraft:leash_knot", "minecraft:boat", "minecraft:chest_boat",
  "minecraft:minecart", "minecraft:chest_minecart", "minecraft:hopper_minecart", "minecraft:tnt_minecart", "minecraft:command_block_minecart", "minecraft:arrow", "minecraft:thrown_trident",
  "minecraft:snowball", "minecraft:egg", "minecraft:ender_pearl", "minecraft:fireball", "minecraft:small_fireball", "minecraft:dragon_fireball", "minecraft:wither_skull",
  "minecraft:wither_skull_dangerous", "minecraft:shulker_bullet", "minecraft:llama_spit", "minecraft:fishing_hook", "minecraft:lightning_bolt", "minecraft:area_effect_cloud",
  "minecraft:falling_block", "minecraft:tnt", "minecraft:fireworks_rocket", "minecraft:splash_potion", "minecraft:lingering_potion", "minecraft:xp_bottle", "minecraft:evocation_fang",
  "minecraft:eye_of_ender_signal", "minecraft:wind_charge_projectile", "minecraft:breeze_wind_charge_projectile", "minecraft:npc", "minecraft:agent", "minecraft:tripod_camera"]);
// ---------------------------------------------------------------- PvP (guerras entre jogadores)
// Jogadores são alvos válidos quando o PvP está LIGADO (padrão; !pvp on|off), exceto: o próprio conjurador, espectadores, quem tem a tag
// "etheria_nopvp" e jogadores da MESMA EQUIPE (tag "etheria_team_<nome>"). Criativo NÃO impede o golpe (o jogo é quem ignora o dano).
const PVP_KEY = "etheria:pvp";
let pvpCache;
export function pvpOn() {
  if (pvpCache === undefined) { try { pvpCache = world.getDynamicProperty(PVP_KEY) !== false; } catch { pvpCache = true; } }
  return pvpCache;
}
export function setPvp(on) { pvpCache = !!on; try { world.setDynamicProperty(PVP_KEY, !!on); } catch { /* ignore */ } if (on) { try { world.gameRules.pvp = true; } catch { /* ignore */ } } }
/** 8.31.1: regra "fogo amigo" (gamerule pvp) do mundo. Desligada, o próprio jogo pode descartar o dano entre jogadores. */
export const worldPvp = () => { try { return world.gameRules.pvp !== false; } catch { return true; } };
export function teamOf(p) { try { const t = p.getTags().find((x) => x.startsWith("etheria_team_")); return t ? t.slice(13) : undefined; } catch { return undefined; } }
export function setTeam(p, name) {
  try { for (const t of p.getTags()) if (t.startsWith("etheria_team_")) p.removeTag(t); if (name) p.addTag("etheria_team_" + name.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 16)); } catch { /* ignore */ }
}
const isPlayer = (e) => { try { return e instanceof Player || e?.typeId === "minecraft:player"; } catch { return false; } };
const sameTeam = (a, b) => { const t = teamOf(a); return !!t && t === teamOf(b); };
// 10.x: VÍNCULO DE NOMEAÇÃO (systems/naming.js): nomeador e nomeado nunca se atingem com habilidades (pares de ids, sem depender de equipe)
const BOND = new Map();   // id -> Set(ids)
export function linkPair(a, b) { if (!a || !b || a === b) return; for (const [x, y] of [[a, b], [b, a]]) { let s = BOND.get(x); if (!s) BOND.set(x, (s = new Set())); s.add(y); } }
export function unlinkPair(a, b) { BOND.get(a)?.delete(b); BOND.get(b)?.delete(a); }
export const bonded = (a, b) => !!BOND.get(a)?.has(b);
function pvpTarget(e, caster) {
  if (!pvpOn() || !isPlayer(caster)) return false;
  try {
    if (String(e.getGameMode?.() ?? "").toLowerCase() === "spectator") return false;
    if (e.hasTag("etheria_nopvp")) return false;
    if (bonded(caster.id, e.id)) return false;
    return !sameTeam(caster, e);
  } catch { return false; }
}
/** bicho domado do conjurador (ou de alguém da equipe dele, ou de qualquer jogador com o PvP desligado) */
function ownPet(e, caster) {
  let owner; try { const t = e.getComponent("minecraft:tameable"); owner = t?.tamedToPlayerId ?? t?.tamedToPlayer?.id; } catch { return false; }
  if (!owner) return false;
  if (owner === caster?.id || !pvpOn()) return true;
  try { const o = world.getAllPlayers().find((p) => p.id === owner); return !!o && sameTeam(caster, o); } catch { return false; }
}
/** montaria do conjurador ou quem está montado nele */
function mountLinked(e, caster) {
  try { const m = caster.getComponent("minecraft:riding")?.entityRidingOn; if (m && m.id === e.id) return true; } catch { /* ignore */ }
  try { const m = e.getComponent("minecraft:riding")?.entityRidingOn; if (m && m.id === caster.id) return true; } catch { /* ignore */ }
  return false;
}
const living = (e) => { if (healthComp(e)) return true; try { return !!e.matches?.({ families: ["mob"] }); } catch { return false; } };
export function isValidTarget(e, caster) {
  if (!isValid(e)) return false;
  try { if (e === caster || (caster && e.id === caster.id)) return false; } catch { return false; }
  if (isPlayer(e)) return pvpTarget(e, caster);
  const id = e.typeId ?? "";
  if (NON_TARGET.has(id) || id.startsWith("etheria:npc_") || id.startsWith("etheria:vfx_")) return false;   // 6.65: visuais 3D das magias nunca são alvo
  try { if (e.hasTag(ALLY_TAG) || e.hasTag("etheria_npc")) return false; } catch { return false; }
  if (caster && (ownPet(e, caster) || mountLinked(e, caster))) return false;
  return living(e);
}

// ---------------------------------------------------------------- caixa de acerto (corpo inteiro, não só os pés)
// Tamanhos: data/hitboxes.gen.js (tools/hitboxes.py, mobs do addon) + vanilla abaixo; × minecraft:scale ativo (filhotes, dragões que crescem).
// Sem tabela: altura pela posição da cabeça.
const VANILLA_BOX = {
  "minecraft:player": [0.6, 1.8], "minecraft:ender_dragon": [16, 8], "minecraft:wither": [1, 3.5], "minecraft:ghast": [4, 4], "minecraft:happy_ghast": [4, 4],
  "minecraft:elder_guardian": [2, 2], "minecraft:guardian": [0.85, 0.85], "minecraft:ravager": [1.95, 2.2], "minecraft:warden": [0.9, 2.9], "minecraft:iron_golem": [1.4, 2.9],
  "minecraft:snow_golem": [0.4, 1.8], "minecraft:sniffer": [1.9, 1.75], "minecraft:camel": [1.7, 2.375], "minecraft:horse": [1.4, 1.6], "minecraft:donkey": [1.4, 1.6],
  "minecraft:mule": [1.4, 1.6], "minecraft:skeleton_horse": [1.4, 1.6], "minecraft:zombie_horse": [1.4, 1.6], "minecraft:llama": [0.9, 1.87], "minecraft:trader_llama": [0.9, 1.87],
  "minecraft:slime": [2.08, 2.08], "minecraft:magma_cube": [2.08, 2.08], "minecraft:enderman": [0.6, 2.9], "minecraft:spider": [1.4, 0.9], "minecraft:cave_spider": [0.7, 0.5],
  "minecraft:polar_bear": [1.3, 1.4], "minecraft:hoglin": [1.4, 1.4], "minecraft:zoglin": [1.4, 1.4], "minecraft:strider": [0.9, 1.7], "minecraft:squid": [0.95, 0.95],
  "minecraft:glow_squid": [0.95, 0.95], "minecraft:dolphin": [0.9, 0.6], "minecraft:turtle": [1.2, 0.4], "minecraft:bat": [0.5, 0.9], "minecraft:phantom": [0.9, 0.5],
  "minecraft:cod": [0.5, 0.3], "minecraft:salmon": [0.5, 0.5], "minecraft:tropicalfish": [0.4, 0.4], "minecraft:pufferfish": [0.8, 0.8], "minecraft:axolotl": [0.75, 0.42],
  "minecraft:cow": [0.9, 1.3], "minecraft:mooshroom": [0.9, 1.3], "minecraft:pig": [0.9, 0.9], "minecraft:sheep": [0.9, 1.3], "minecraft:goat": [0.9, 1.3], "minecraft:chicken": [0.6, 0.8],
  "minecraft:villager": [0.6, 1.9], "minecraft:villager_v2": [0.6, 1.9], "minecraft:wandering_trader": [0.6, 1.9], "minecraft:cat": [0.6, 0.7], "minecraft:wolf": [0.6, 0.8],
  "minecraft:shulker": [1, 1], "minecraft:blaze": [0.5, 1.8], "minecraft:breeze": [0.6, 1.77], "minecraft:creaking": [0.9, 2.7], "minecraft:armadillo": [0.7, 0.65],
};
/** {w, h} da caixa de acerto em blocos */
export function hitBox(e) {
  let b = HITBOX[e?.typeId] ?? VANILLA_BOX[e?.typeId], w, h;
  if (b) {
    let sc = 1; try { const v = e.getComponent("minecraft:scale")?.value; if (v > 0) sc = v; } catch { /* ignore */ }
    w = b[0] * sc; h = b[1] * sc;
  } else {
    h = 1.8; try { const hy = e.getHeadLocation().y - e.location.y; if (hy > 0.05) h = hy * 1.12 + 0.1; } catch { /* ignore */ }
    w = Math.min(4, Math.max(0.5, h * 0.55));
  }
  return { w: Math.max(0.3, w), h: Math.max(0.3, h) };
}
/** centro do corpo (location + altura/2) */
export function hitCenter(e) { const l = e.location, { h } = hitBox(e); return { x: l.x, y: l.y + h / 2, z: l.z }; }
/** distância de um ponto até a caixa de acerto do mob (0 = dentro) */
export function boxDist(p, e) {
  const l = e.location, { w, h } = hitBox(e), hw = w / 2;
  const dx = Math.max(0, Math.abs(p.x - l.x) - hw), dz = Math.max(0, Math.abs(p.z - l.z) - hw);
  const dy = p.y < l.y ? l.y - p.y : p.y > l.y + h ? p.y - (l.y + h) : 0;
  return Math.hypot(dx, dy, dz);
}
const PAD = 14;   // a busca nativa mede até os PÉS: folga para achar o pé de um dragão de 16 blocos cujo corpo já está no raio
/** TODOS os alvos válidos cujo CORPO está a até `radius` de `center` (mobs de qualquer tipo + jogadores com PvP). Ordenados do mais perto.
 *  opts: { limit, exclude: Set de ids, filter(e) } */
export function targetsNear(dim, center, radius, caster, opts = {}) {
  let list = [];
  try { list = dim.getEntities({ location: center, maxDistance: radius + PAD }); } catch { return []; }
  const out = [];
  for (const e of list) {
    let d; try { if (opts.exclude?.has?.(e.id)) continue; d = boxDist(center, e); } catch { continue; }
    if (d > radius || !isValidTarget(e, caster)) continue;
    if (opts.filter && !opts.filter(e)) continue;
    out.push([e, d]);
  }
  out.sort((a, b) => a[1] - b[1]);
  const r = out.map((a) => a[0]);
  return opts.limit > 0 ? r.slice(0, opts.limit) : r;
}

// 10.x: gancho de dano (systems/barrier.js: barreira real absorve primeiro o dano em quem está dentro). fn(alvo, dano, atacante) -> dano que sobra
let DMG_HOOK = null;
export function setDamageHook(fn) { DMG_HOOK = fn; }
// 8.31: resistências e anulações (systems/resistances.js): pre = desconta antes do golpe de habilidade; post = devolve depois do golpe do mundo/mob
let RES = null;
export function setResist(o) { RES = o; }
// 8.31: habilidades únicas (systems/unicas.js): esquiva, reflexo, proteção de aliados, emboscada e golpe que não pode ser evitado
let UNI = null;
export function setUniques(o) { UNI = o; }
// 8.31.1: "as magias têm que acertar os jogadores, com o dano cheio". Habilidade de jogador em jogador (o.sk) e magia gravada na espada (o.spell) entram INTEIRAS:
// nada que corta porcentagem conta (esquiva passiva, resistência/anulação, Defesa, armadura e efeito Resistência do jogo). Só segura o que BLOQUEIA: barreiras
// (cargas e domo), e as habilidades que o próprio alvo ativou (Refletor, Guardião, janela do Predador). Causa "magic": a armadura do jogo não corta magia.
let SHIELD = null;
/** Barreira passiva (systems/barriercharges.js): fn(alvo, atacante) -> true = golpe anulado (gasta carga) ANTES de ferir */
export function setShieldHook(fn) { SHIELD = fn; }
const fullAt = new Map(), warnAt = new Map();   // alvo -> tick do último golpe cheio · atacante -> tick do último aviso
/** este ferimento é uma habilidade de jogador que entra inteira? (quem devolve vida depois do golpe pergunta aqui) */
export function fullSpell(ev) { const s = ev?.damageSource; return s?.cause === "magic" && isPlayer(s.damagingEntity) && system.currentTick - (fullAt.get(ev.hurtEntity?.id) ?? -99) <= 1; }
export const pvpFull = (attacker, target) => COMBAT.pvp_full_spells && isPlayer(attacker) && isPlayer(target);
function hitFull(attacker, target, n) {
  let amp = -1; try { amp = target.getEffect("resistance")?.amplifier ?? -1; } catch { /* ignore */ }
  const keep = 1 - 0.2 * (amp + 1);   // o efeito Resistência corta 20% por nível até de magia: compensado (nível V ou mais = imune de propósito, fica)
  if (fullAt.size > 200) fullAt.clear(); fullAt.set(target.id, system.currentTick);
  target.applyDamage(keep > 0 ? n / keep : n, { cause: "magic", damagingEntity: attacker });
  if (!worldPvp() && system.currentTick - (warnAt.get(attacker.id) ?? -1e9) > 2400) {   // no máximo um aviso a cada 2 min
    warnAt.set(attacker.id, system.currentTick);
    try { attacker.sendMessage("§6[Etheria] §cO \"Fogo amigo\" deste mundo está desligado e pode bloquear o dano entre jogadores. §7Ligue nas configurações do mundo, ou um administrador usa §fRelógio > Comandos > PvP: ligar§7."); } catch { /* ignore */ }
  }
  return n;
}
/** dano por segundo (sangramento, queimadura...) que um jogador deixou em outro: mesmo tratamento da magia que o causou */
export function dotFull(attacker, target, n) {
  if (!isValid(target) || !isValid(attacker)) return; if (SHIELD && SHIELD(target, attacker)) return;
  if (DMG_HOOK) n = DMG_HOOK(target, n, attacker); if (n > 0) hitFull(attacker, target, n);
}
const backAt = new Map();   // id -> { tick, k }: fração do golpe já devolvida (a barreira real usa para não curar a mais)
export const returnedFrac = (p, cause) => { const b = backAt.get(p.id); return b && b.tick === system.currentTick ? b.k : hurtReduction(p, cause); };
/** Aplica dano de habilidade/efeito creditando o atacante (para XP, drops e quests). */
export function dealDamage(attacker, target, amount, o = {}) {
  if (!isValid(target) || !(amount > 0)) return 0;
  if (attacker instanceof Player) { try { amount *= pressureMul(attacker, target); } catch { /* ignore */ } }   // 6.55: pressão de poder
  amount *= vulnOf(target);   // 8.31: Corrosão enfraquece a armadura do alvo
  let sure = false; const full = !!(o.sk || o.spell) && pvpFull(attacker, target); if (full) o = { ...o, full };
  if (UNI) { try { sure = UNI.sure(attacker, o); if (isPlayer(attacker)) amount = UNI.out(attacker, target, amount); if (isPlayer(target)) amount = UNI.pre(target, amount, attacker, sure ? { ...o, sure } : o); } catch { /* ignore */ } if (!(amount > 0)) return 0; }
  if (full && !sure && SHIELD) { try { if (SHIELD(target, attacker)) return 0; } catch { /* ignore */ } }
  if (DMG_HOOK && !sure) { try { amount = DMG_HOOK(target, amount, attacker); } catch { /* ignore */ } if (!(amount > 0)) return 0; }
  // 8.31: o.sk / o.types = tipo do golpe; o.parts = dano extra de outro tipo no mesmo golpe (gravações), um único applyDamage
  if (full) { try { RES?.learn(target, amount, o); } catch { /* ignore */ } try { return hitFull(attacker, target, amount); } catch { return 0; } }
  if (RES && !sure && isPlayer(target)) { try { amount = RES.pre(target, amount, attacker, o); for (const q of o.parts ?? []) amount += RES.pre(target, q.amount, attacker, { types: q.types }); } catch { /* ignore */ } if (!(amount > 0)) return 0; }
  else { for (const q of o.parts ?? []) amount += q.amount; if (sure && RES && isPlayer(target)) { try { RES.sure(target); } catch { /* ignore */ } } }   // golpe que ignora defesas: o evento de ferimento também não devolve
  try {
    target.applyDamage(amount, { cause: "entityAttack", damagingEntity: isValid(attacker) ? attacker : undefined });
    return amount;
  } catch { return 0; }
}

function applyOnHit(player, target, onHit, dmg) {
  if (!onHit || !chance(onHit.chance ?? 0.2)) return;
  switch (onHit.kind) {
    case "burn": try { target.setOnFire(onHit.sec ?? 4, true); } catch { /* ignore */ } break;
    case "bleed": addBuff(target, "bleed", onHit.sec ?? 5, { src: player, dot: 1.5 + dmg * 0.12 }); break;
    case "slow": addBuff(target, "chill", onHit.sec ?? 3, { src: player }); break;
    case "heal": heal(player, onHit.amount ?? 3); break;
    default: break;
  }
  fx(target.dimension, target.location, onHit.kind === "burn" ? "fire" : onHit.kind === "heal" ? "heal" : "blood", player);
}

function onHit(ev) {
  const a = ev.damagingEntity, t = ev.hitEntity;
  if (!(a instanceof Player) || !isValidTarget(t, a)) return;
  const d = getData(a), s = getStats(a);
  markCombat(a);
  let mult = 1;
  if (d.stamina >= COMBAT.melee_stamina) d.stamina -= COMBAT.melee_stamina; else mult = COMBAT.exhausted_mult;
  let dmg = Math.max(0, s.atk * mult - 1);
  const crit = chance(s.crit / 100);
  if (crit) dmg *= s.critDmg / 100;
  dmg *= 1 + (s.elem.physical ?? 0) / 100;
  let elemBonus = 0;
  if (s.weapon) for (const el of ELEMENTS) if (el !== "physical" && s.weapon.stats?.[el]) elemBonus += s.weapon.stats[el];
  dmg *= 1 + elemBonus / 100;
  if (s.weapon) { try { dmg *= weaponHit(a, t, s.weapon, crit); } catch { /* efeitos nunca derrubam o combate */ } }
  let gear = null; if (s.weapon && dmg > 0) { try { const it = a.getComponent("minecraft:inventory")?.container?.getItem(a.selectedSlotIndex); if (it) { gear = gearMelee(a, t, dmg, it, s.weapon); dmg *= gear.mult; } } catch { gear = null; } }
  if (dmg > 0) dealDamage(a, t, dmg, gear?.parts?.length ? { parts: gear.parts } : {});
  if (gear) { for (const q of gear.parts) dmg += q.amount; try { gear.after?.(); } catch { /* ignore */ } }
  if (s.lifesteal > 0 && dmg > 0) heal(a, dmg * s.lifesteal / 100);
  if (s.weapon?.onHit) applyOnHit(a, t, s.weapon.onHit, dmg);
  // 6.36: infusão gravada na espada da mão (systems/infusion.js)
  if (s.weapon && dmg > 0) { try { const it = a.getComponent("minecraft:inventory")?.container?.getItem(a.selectedSlotIndex); if (it) dmg += infusedHit(a, t, dmg, it, dealDamage, isValidTarget); } catch { /* ignore */ } }
  if (crit) { sysSay(a, "combat", "crit", { cd: 2400 }); fx(t.dimension, { x: t.location.x, y: t.location.y + 1, z: t.location.z }, "physical", a); playSound(a, SOUNDS.crit, 0.6, 1.4); }
  try { a.onScreenDisplay.setActionBar(`${crit ? "§6§lCRÍTICO! " : "§c"}-${Math.round(dmg + 1)}`); } catch { /* ignore */ }
  markDirty(a);
}

function resKeyFor(cause) {
  switch (cause) {
    case "fire": case "fireTick": case "lava": return "fire";
    case "magic": case "wither": case "fireworks": return "magic";
    case "projectile": return "projectile";
    case "lightning": return "lightning";
    case "void": return "void";
    case "freezing": return "ice";
    default: return "physical";
  }
}

/** fração do dano vanilla que o jogador recupera na hora (defesa + resistências). 10.x: exportada para a barreira real não curar a mais. */
export function hurtReduction(v, cause) {
  const s = getStats(v);
  let rk = resKeyFor(cause); if (RES && rk === "physical") { try { rk = RES.keyOf(v) ?? rk; } catch { /* ignore */ } }   // 8.31: habilidade elemental usa a resistência do elemento (armaduras, raças)
  const rv = Math.max(0, s.res[rk] ?? 0) + (rk === "projectile" ? Math.max(0, s.res.physical ?? 0) : 0);
  let red = 1 - (1 - s.reduction) * (1 - Math.min(90, rv) / 100);
  if (rk !== "physical" && rk !== "magic" && rk !== "projectile") red = 1 - (1 - red) * (1 - Math.max(0, s.res.magic ?? 0) / 100);
  return Math.min(red, COMBAT.max_reduction + 0.1);
}
function onHurt(ev) {
  const v = ev.hurtEntity;
  if (!(v instanceof Player)) return;
  const src = ev.damageSource; const cause = src?.cause;
  const full = fullSpell(ev), red = full ? 0 : hurtReduction(v, cause);   // 8.31.1: magia de jogador não é devolvida
  const dmg = ev.damage;
  const h = healthComp(v);
  markCombat(v);
  { const dd = getData(v); (dd.stat ??= { hurt: 0, dist: 0, idle: 0 }).hurt++; }
  let extra = 0; if (RES && dmg > 0 && !full) { try { extra = RES.post(v, dmg * (1 - red), cause, src, dmg) || 0; } catch { /* ignore */ } }
  let pass = 1;   // parte do golpe que atravessou escudos/proteções das únicas (o crítico do mob respeita a mesma proteção)
  if (UNI && dmg > 0 && !full) { try { const left = dmg * (1 - red) - extra, back = UNI.post(v, left, cause, src) || 0; extra += back; if (left > 0) pass = Math.max(0, 1 - back / left); } catch { /* ignore */ } }
  if (dmg > 0) backAt.set(v.id, { tick: system.currentTick, k: Math.min(1, red + extra / dmg) });
  if (h && h.currentValue > 0 && dmg > 0) heal(v, dmg * red + extra);
  let saved = false; if (UNI) { try { saved = !!UNI.after(v); } catch { /* ignore */ } }
  // Crítico recebido: só para golpes de monstros (usa cause "magic" para não reentrar)
  const att = src?.damagingEntity;
  if (att && !(att instanceof Player) && cause === "entityAttack" && !saved && h && h.currentValue > 0 && extra < dmg * (1 - red) * 0.99) {
    const p = BOSS_BY_TYPE[att.typeId] ? COMBAT.boss_crit_chance : COMBAT.mob_crit_chance;
    if (chance(p)) {
      try { v.applyDamage(dmg * pass * COMBAT.mob_crit_mult, { cause: "magic" }); v.onScreenDisplay.setActionBar("§c§lGolpe crítico recebido!"); } catch { /* ignore */ }
    }
  }
}

export function startCombat() {
  world.afterEvents.entityHitEntity.subscribe(onHit);
  // 9.2 (desempenho): onHurt só trata jogadores; o filtro evita chamar o script a cada dano de qualquer mob do mundo
  try { world.afterEvents.entityHurt.subscribe(onHurt, { entityTypes: ["minecraft:player"] }); } catch { world.afterEvents.entityHurt.subscribe(onHurt); }
}
