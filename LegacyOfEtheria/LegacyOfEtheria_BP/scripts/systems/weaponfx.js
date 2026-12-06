// systems/weaponfx.js - Identidade visual por arma: rastro de golpe, impacto próprio, combo de 3 golpes (o 3º é o finalizador pesado com onda
// de choque), crítico, aparo, sacar/guardar, aura por raridade e reação a habilidades do mesmo elemento. Cada arma tem cores/sprite/padrão próprios.
// v3: efeitos desenhados por systems/swordvfx.js com as camadas de systems/bladefx.js (1 chamada = N partículas); espadas vanilla também
// (faíscas pelo material). Espada infundida: o rastro/impacto são os da infusão (systems/infusionfx.js), aqui só o combo, o som e o crítico.
import { world, system } from "@minecraft/server";
import { ctx, disc, helix, ringFlat, after, sl, T, CIRCLE } from "./fxlib.js";
import { registerPost } from "./skills.js";
import { getStats } from "./stats.js";
import { norm, isValid } from "../core/utils.js";
import { SWORD_FX } from "../data/swordfx.gen.js";
import { LOOK85 } from "../data/weapons85.gen.js";
import { slashMove, hitFx, critFx, shockFx, parryFx, swordIdle, drawFx, sheatheFx, matOf, moveFor, MOVE_ANIM, COMBO_LEN, setCombo, comboOf, basis } from "./swordvfx.js";
import { infusionOf, INFUSIONS } from "./infusion.js";
import { infusionIdle } from "./infusionfx.js";
import { vfxSpawn, vfxSize, vfxKill, vfxOk } from "./spellvfx.js";
import { ITEMS } from "../data/items.gen.js";
import { getData } from "../core/db.js";

// id -> [corA, corB, sprite, padrão de impacto, círculo, elemento da arma]
const W = {
  archangel_lance: ["holy", "gold", "star", "light", "holy", "light"], shadow_scythe: ["blood", "black", "skull", "reap", "shadow", "shadow"],   // 8.8: armas dos anjos (tools/tame_dragons.py)
  iron_blade: ["steel", "white", "spark", "slash", "arcane", "physical"], knight_sword: ["steel", "gold", "diamond", "slash", "holy", "physical"],
  flame_sword: ["fire", "ember", "flame", "embers", "fire", "fire"], void_sword: ["void", "violet", "orb", "rift", "void", "void"],
  celestial_blade: ["holy", "white", "star", "light", "holy", "light"], shadow_dagger: ["black", "violet", "wing", "shadow", "shadow", "shadow"],
  wyrm_spear: ["gold", "earth", "diamond", "pierce", "earth", "physical"], berserker_axe: ["blood", "ember", "flame", "crush", "blood", "blood"],
  ember_fang: ["ember", "gold", "fang", "embers", "fire", "fire"], reaper_scythe: ["shadow", "sage", "skull", "reap", "shadow", "shadow"],
  goblin_king_club: ["earth", "dust", "chunk", "crush", "earth", "earth"], arcane_staff: ["arcane", "mana", "rune1", "rift", "arcane", "arcane"],
  void_scepter: ["void", "gold", "rune3", "rift", "void", "void"], storm_bow: ["bolt", "white", "zig", "pierce", "bolt", "lightning"], void_grimoire: ["void", "arcane", "rune2", "rift", "void", "void"],
  uraku_katana: ["steel", "white", "line", "iai", "wind", "physical"], kusanagi: ["wind", "green", "cloud", "wind", "wind", "wind"],
  green_dragon_blade: ["green", "gold", "flame", "dragon", "fire", "fire"], dyrnwyn: ["fire", "gold", "flame", "holyfire", "fire", "fire"],
  gandiva: ["bolt", "gold", "star", "pierce", "bolt", "lightning"], geb: ["earth", "dust", "chunk", "quake", "earth", "earth"],
  dead_mans_hand: ["blood", "black", "skull", "death", "blood", "blood"], ruyi_jingu_bang: ["gold", "ember", "ring", "pierce", "holy", "physical"],
  soul_serpent_blade: ["sage", "violet", "skull", "soul", "devour", "shadow"], wild_card: ["pink", "white", "star", "card", "arcane", "arcane"],
  extermination_blade: ["black", "blood", "line", "exterm", "shadow", "shadow"], caedros_ashen_halberd: ["ember", "black", "ember", "ashen", "fire", "fire"],
  // 6.52: armas do Tensura que ainda não tinham identidade própria (cada uma com cor, sprite, impacto e círculo coerentes com a obra)
  tt_katana: ["steel", "white", "line", "iai", "wind", "physical"], tt_gobuta_kodachi: ["steel", "green", "leaf", "slash", "wind", "physical"],
  tt_kunai: ["black", "steel", "line", "pierce", "shadow", "shadow"], tt_spatial_blade: ["void", "arcane", "orb", "rift", "space", "void"],
  tt_spatial_blades: ["arcane", "violet", "diamond", "rift", "space", "void"], tt_sword_of_tempest: ["bolt", "white", "zig", "wind", "bolt", "lightning"],
  tt_crimson_lotus_edge: ["blood", "fire", "flame", "embers", "fire", "fire"], tt_ice_blade: ["ice", "frost", "flake", "pierce", "ice", "ice"],
  tt_shizue_sword: ["fire", "ember", "flame", "holyfire", "fire", "fire"], tt_dead_end_rainbow: ["pink", "holy", "star", "light", "holy", "light"],
  reid_dragon_sword: ["gold", "fire", "fang", "dragon", "fire", "fire"], tt_battle_axe: ["steel", "dust", "chunk", "crush", "earth", "physical"],
  tt_orc_axe: ["blood", "earth", "chunk", "crush", "blood", "physical"], tt_orc_cleaver: ["blood", "black", "fang", "crush", "blood", "blood"],
};
const look = (typeId) => { const k = (typeId ?? "").replace("etheria:", ""), r = W[k] ?? SWORD_FX[k] ?? LOOK85[k]; return r ? { A: r[0], B: r[1], tile: T[r[2]], pat: r[3], circle: CIRCLE[r[4]] ?? 0, el: r[5] } : null; };
/** Identidade visual da arma (elemento e padrão de golpe) para a análise do Sábio; null se a arma não tem identidade própria. */
export const weaponLook = look;
// v3: espadas vanilla (sem entrada em ITEMS): cor pelo material, raridade visual 0..3 (aura só a partir de 1)
const VAN = { "minecraft:wooden_sword": ["dust", "earth", 0], "minecraft:stone_sword": ["steel", "dust", 0], "minecraft:iron_sword": ["steel", "white", 1],
  "minecraft:golden_sword": ["gold", "holy", 1], "minecraft:diamond_sword": ["ice", "white", 2], "minecraft:netherite_sword": ["ember", "black", 3] };
const lookAny = (id) => look(id) ?? (VAN[id] ? { A: VAN[id][0], B: VAN[id][1], tile: T.spark, pat: "slash", circle: 0, el: "physical" } : null);
const tierAny = (id) => (VAN[id] ? VAN[id][2] : tierOf(id));
const up = (p, y = 1) => ({ x: p.x, y: p.y + y, z: p.z });

// ------------------------------------------------------------------ raridade visual (0 comum … 6 divina): detalhes, efeitos, aura e som crescem com o nível
const TIER = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5, divine: 6 };
const tierOf = (id) => TIER[ITEMS[id]?.rarity] ?? 0;
const PATS = new Set(["slash", "embers", "rift", "light", "shadow", "pierce", "crush", "reap", "iai", "wind", "dragon", "holyfire", "quake", "death", "soul", "card", "exterm", "ashen"]);
const patOf = (L) => (PATS.has(L.pat) ? L.pat : "slash");
const sfx = (p, name, vol = 1, pitch = 1, at) => { try { p.playSound(`etheria.sword.${name}`, { volume: vol, pitch, ...(at ? { location: at } : {}) }); } catch { /* ignore */ } };
const fxOff = (p) => { try { return getData(p).settings.fx === "off"; } catch { return false; } };

// pontas da lâmina/mão estimadas a partir da vista (sem acesso ao osso do modelo)
function bladePts(p) {
  const h = p.getHeadLocation(), v = p.getViewDirection(), l = Math.hypot(v.x, v.z) || 1, r = { x: v.z / l, z: -v.x / l };
  const hand = { x: h.x + v.x * 0.8 + r.x * 0.35, y: h.y + v.y * 0.8 - 0.45, z: h.z + v.z * 0.8 + r.z * 0.35 };
  const tip = { x: h.x + v.x * 2.1 + r.x * 0.25, y: h.y + v.y * 2.1 - 0.3, z: h.z + v.z * 2.1 + r.z * 0.25 };
  return { hand, tip };
}

const combo = new Map(); // playerId -> { n, at }
const GENERIC = { A: "steel", B: "white", tile: T.spark, pat: "slash", circle: 0, el: "physical" };   // armas sem identidade própria
/** 3D: lâmina de aura que voa para a frente no golpe pesado das armas lendárias+ (corpos 3D das magias, systems/spellvfx.js). */
const AURA = { void: "dimension_cut", shadow: "dimension_cut", wind: "wind_blade", water: "water_blade", ice: "water_blade", arcane: "space_cut", blood: "poison_blade" };
function auraBlade(p, L) {
  const B = basis(p.getViewDirection()), a = { x: p.location.x + B.F.x * 0.8, y: p.location.y + 1.1, z: p.location.z + B.F.z * 0.8 };
  const e = vfxSpawn(p.dimension, AURA[L.el] ?? "aura_slash", a, 1.2, B.F); if (!e) return;
  for (let k = 1; k <= 6; k++) after(k, () => { if (!vfxOk(e)) return; try { e.teleport({ x: a.x + B.F.x * 1.3 * k, y: a.y, z: a.z + B.F.z * 1.3 * k }); } catch { /* ignore */ } vfxSize(e, 1.2 + k * 0.25); });
  after(7, () => vfxKill(e));
}
const heldItem = (p) => { try { return p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex); } catch { return undefined; } };
const falling = (p) => { try { return !p.isOnGround && p.getVelocity().y < -0.08; } catch { return false; } };
/** Chamado a cada golpe corpo a corpo (systems/combat.js). crit = crítico do atributo. Retorna multiplicador de dano (finalizador = 1.25 nas armas com identidade). */
export function weaponHit(player, target, info, crit = false) {
  const L0 = look(info?.id), L = L0 ?? GENERIC;
  return swordStrike(player, target, info?.id, info?.wtype, L, tierOf(info?.id), crit, !!L0);
}
function swordStrike(player, target, id, wtype, L, tier, crit, own) {
  const now = system.currentTick, c0 = combo.get(player.id), n = c0 && now - c0.at < 50 ? c0.n + 1 : 1;
  combo.set(player.id, { n, at: now }); if (combo.size > 300) combo.clear();
  const step = ((n - 1) % COMBO_LEN) + 1, heavy = step === COMBO_LEN, pat = patOf(L), c = ctx(player), dir = norm(player.getViewDirection()), tp = target.location;
  c.pid = player.id;
  const move = moveFor(wtype, step), mat = matOf(id, L), charged = crit || falling(player);
  setCombo(player, MOVE_ANIM[move], move === "heavy" ? 13 : 11);   // golpe diferente no modelo em 3ª pessoa
  sfx(player, `${pat}_${heavy ? "heavy" : "hit"}`, 0.9, 0.95 + Math.random() * 0.1, tp);
  if (fxOff(player)) return own && heavy ? 1.25 : 1;
  const it = heldItem(player), inf = it && id && !VAN[id] ? infusionOf(it) : null;
  if (!inf) {   // espada infundida: rastro e impacto ficam com a infusão (systems/infusionfx.js)
    slashMove(c, player, move, L, tier);
    after(move === "thrust" ? 4 : 5, () => { if (isValid(target)) hitFx(c, target.location, L, tier, heavy, dir, mat); });
    if (heavy) after(7, () => { if (isValid(target)) shockFx(c, target.location, L, tier, mat); });
  }
  if (charged) after(6, () => { if (isValid(target)) critFx(c, target.location, L, tier); });
  if (heavy) {
    try { player.onScreenDisplay.setActionBar(charged ? "§6§lFINALIZADOR CRÍTICO" : "§6§lFINALIZADOR"); } catch { /* ignore */ }
    if (tier >= 4 && !inf) after(4, () => { if (isValid(player)) auraBlade(player, L); });
  }
  return own && heavy ? 1.25 : 1;
}
// espadas vanilla: o combate do addon não chama weaponHit (não estão em ITEMS) -> só o visual, sem mexer no dano
function vanillaHit(ev) {
  const p = ev.damagingEntity; if (p?.typeId !== "minecraft:player") return;
  let id; try { id = p.getComponent("minecraft:equippable")?.getEquipment("Mainhand")?.typeId; } catch { return; }
  if (!VAN[id] || !isValid(ev.hitEntity)) return;
  swordStrike(p, ev.hitEntity, id, "sword", lookAny(id), VAN[id][2], false, false);
}
// defesa: agachado com espada na mão e golpe corpo a corpo recebido -> faíscas do aparo (só visual)
const parryCd = new Map();
function onGuardHurt(ev) {
  const p = ev.hurtEntity, src = ev.damageSource?.damagingEntity; if (!src || ev.damageSource?.cause !== "entityAttack") return;
  try { if (!p.isSneaking) return; } catch { return; }
  const id = held.get(p.id), L = lookAny(id); if (!L || fxOff(p)) return;
  const now = system.currentTick; if ((parryCd.get(p.id) ?? 0) > now) return; parryCd.set(p.id, now + 6); if (parryCd.size > 300) parryCd.clear();
  const c = ctx(p); c.pid = p.id;
  try { parryFx(c, p, src.location, L, matOf(id, L)); } catch { /* ignore */ }
  try { p.playSound("etheria.sword.slash_hit", { volume: 0.5, pitch: 1.6 }); } catch { /* ignore */ }
}

// ------------------------------------------------------------------ rastro que ACOMPANHA o movimento da lâmina (amostragem a cada 2 ticks)
const tipLast = new Map(), swingCd = new Map();
function trailTick(p, L, tier) {
  const { tip, hand } = bladePts(p), prev = tipLast.get(p.id); tipLast.set(p.id, tip);
  if (!prev) return;
  const d = Math.hypot(tip.x - prev.x, tip.y - prev.y, tip.z - prev.z);
  if (d < 0.35 || d > 4.5) return;                       // só quando a lâmina realmente se move (giro/golpe); ignora teleporte
  const c = ctx(p), k = Math.min(1, d / 1.6);
  if (comboOf(p) > 0) return;   // 8.5: durante o golpe a meia-lua do combo já desenha o corte
  const md = { x: (prev.x + tip.x) / 2, y: (prev.y + tip.y) / 2, z: (prev.z + tip.z) / 2 }, dv = [(tip.x - prev.x) / d, (tip.y - prev.y) / d, (tip.z - prev.z) / d];
  sl(c, "ribbon", md, { dir: dv, sx: 0.12 + tier * 0.02 + k * 0.1, sy: d * 0.62, col: L.A, a: 0.6, life: 0.3 + tier * 0.03, tile: 0 });
  sl(c, "ribbon", md, { dir: dv, sx: 0.04 + k * 0.03, sy: d * 0.62, col: tier >= 3 ? L.B : "white", a: 0.9, life: 0.22, tile: 1 });
  if (d > 0.9 && (swingCd.get(p.id) ?? 0) < system.currentTick) { swingCd.set(p.id, system.currentTick + 8); sfx(p, `${patOf(L)}_swing`, 0.45 + 0.1 * tier, 0.95 + Math.random() * 0.1); }   // som de corte no ar (com recarga)
}

// ------------------------------------------------------------------ equipar / desequipar / aura de empunhadura
const held = new Map();
function activate(p, L, tier, id) {
  const c = ctx(p), pat = patOf(L); c.pid = p.id;
  sfx(p, `${pat}_draw`, 0.8, 1);
  if (tier < 1) return;
  drawFx(c, p, L, tier);   // v3: brilho percorrendo a lâmina, anéis, selo, coluna de estrelas (swordvfx.drawFx)
  if (tier >= 2) sfx(p, `activate${tier >= 5 ? 3 : tier >= 3 ? 2 : 1}`, 0.7);
  if (tier >= 4) disc(c, p.location, { col: L.A, circle: L.circle, size: 1.5 + tier * 0.25, life: 0.8, rot: 60 });
  if (tier >= 5) after(22, () => { try { p.onScreenDisplay.setActionBar(`§l${ITEMS[id]?.name ?? ""}`); } catch { /* ignore */ } });
}
function deactivate(p, L, tier) {   // guardar: a lâmina se desfaz
  if (tier < 1) return; const c = ctx(p); c.pid = p.id;
  sheatheFx(c, p, L, tier);
  if (tier >= 2) try { p.playSound("etheria.sword.activate1", { volume: 0.35, pitch: 0.6 }); } catch { /* ignore */ }
}
function tickHeld(p) {
  let id; try { id = p.getComponent("minecraft:equippable")?.getEquipment("Mainhand")?.typeId; } catch { return; }
  const was = held.get(p.id);
  if (was !== id) {
    held.set(p.id, id); tipLast.delete(p.id);
    if (fxOff(p)) return;
    const Lo = lookAny(was); if (Lo) try { deactivate(p, Lo, tierAny(was)); } catch { /* ignore */ }
    const L = lookAny(id); if (!L) return; activate(p, L, tierAny(id), id);
  }
}
// v3: aura na lâmina (infusão gravada = aura própria da infusão; senão por raridade/elemento) - no máximo 1 chamada a cada 2 ticks
let imbN = 0;
function imbueHeld(p) {
  const id = held.get(p.id); if (!id || fxOff(p) || comboOf(p) > 0) return;
  const L = lookAny(id); if (!L) return;
  const it = VAN[id] ? null : heldItem(p), iid = it ? infusionOf(it) : null;
  if (iid) { infusionIdle(p, INFUSIONS[iid].vis, imbN); return; }   // aura própria de cada infusão (systems/infusionfx.js)
  const c = ctx(p); c.pid = p.id;
  swordIdle(c, p, L, tierAny(id), imbN, matOf(id, L));
}
/** para o simulador (tools/sim/swordbench.mjs) */
export const __wfx = { swordStrike, lookAny, tierAny, combo };
export function startWeaponFx() {
  system.runInterval(() => { imbN++; for (const p of world.getAllPlayers()) { try { imbueHeld(p); } catch { /* ignore */ } } }, 2);
  system.runInterval(() => { for (const p of world.getAllPlayers()) { try { tickHeld(p); } catch { /* ignore */ } } }, 10);
  system.runInterval(() => {
    for (const p of world.getAllPlayers()) {
      const id = held.get(p.id), L = id && lookAny(id); if (!L || fxOff(p)) { tipLast.delete(p.id); continue; }
      try { trailTick(p, L, tierAny(id)); } catch { /* ignore */ }
    }
  }, 2);
  try { world.afterEvents.entityHitEntity.subscribe((ev) => { try { vanillaHit(ev); } catch { /* ignore */ } }); } catch { /* ignore */ }
  try { world.afterEvents.entityHurt.subscribe((ev) => { try { onGuardHurt(ev); } catch { /* ignore */ } }, { entityTypes: ["minecraft:player"] }); } catch { /* ignore */ }
  // habilidade do mesmo elemento da arma: a lâmina reage (aura + hélice)
  registerPost((player, sk) => {
    const w = getStats(player).weapon, L = look(w?.id); if (!L || !sk.element) return;
    if (L.el !== sk.element) return;
    const c = ctx(player);
    helix(c, player.location, { col: L.A, tile: L.tile, r: 0.7, h: 2, steps: 10, turns: 2, dur: 10 });
    ringFlat(c, player.location, { col: L.B, tile: T.ring, radius: 1.8, n: 10, life: 0.4 });
  });
}
