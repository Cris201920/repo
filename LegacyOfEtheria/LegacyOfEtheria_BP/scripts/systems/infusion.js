// systems/infusion.js - 6.36: INFUSÃO DE HABILIDADE NAS ESPADAS.
// A infusão é gravada NO ITEM (propriedade dinâmica do ItemStack + linha de lore "Infusão: ..."), não no jogador: trocar de espada troca o poder,
// passar a espada para outro jogador leva a infusão junto. Ativação automática no golpe (funciona igual no celular, sem botão extra),
// com custo de mana, recarga por jogador, dano real (applyDamage creditando o atacante) e proteção contra dano duplicado no mesmo tick.
import { world, system, Player } from "@minecraft/server";
import { getData, markDirty } from "../core/db.js";
import { say, playSound } from "../core/utils.js";
import { ITEMS } from "../data/items.gen.js";
import { SKILLS } from "../data/skills.js";
import { familyOf } from "../data/elementvfx.js";
import { ctx, vfx, after } from "./fxlib.js";
import { imbueRitual } from "./swordvfx.js";
import { infusionTrail, infusionImpact, infusionShowcase, infusionBolt } from "./infusionfx.js";
import { menu } from "./ui/forms.js";
import { targetsNear } from "./combat.js";   // 10.x: mesma seleção de alvos das magias (ciclo combat<->infusion só em tempo de execução)

export const PROP = "etheria:infusion";
export const TIERS = { basic: { name: "Básica", lvl: 5, cost: 300 }, intermediate: { name: "Intermediária", lvl: 20, cost: 1200 }, advanced: { name: "Avançada", lvl: 40, cost: 4000 }, legendary: { name: "Lendária", lvl: 70, cost: 15000 } };
/** cat: categoria(s) de espada que aceita(m) a infusão (além das lendárias/míticas, que aceitam todas, e das básicas, aceitas por qualquer espada).
 *  fam: família(s) de habilidade exigida(s) para tiers acima de básico (data/elementvfx.js familyOf). vis: estilo visual próprio (systems/infusionfx.js). */
export const INFUSIONS = {
  gale_cut:     { name: "Corte do Vendaval", fam: "wind", cat: "common", tier: "basic", mana: 8, cd: 30, mult: 0.25, col: "wind", vis: "wind", effect: "pierce", desc: "Lâmina de ar que atravessa até 4 blocos à frente, com espirais de vento na lâmina." },
  barrier:      { name: "Barreira", fam: "light", cat: "common", tier: "basic", mana: 10, cd: 120, mult: 0.15, col: "sage", vis: "barrier", effect: "guard", desc: "Ao acertar, um escudo hexagonal envolve você: absorção e resistência por alguns segundos." },
  tide_edge:    { name: "Lâmina da Maré", fam: "blue", cat: "common", tier: "basic", mana: 8, cd: 30, mult: 0.25, col: "water", vis: "tide", effect: "push", desc: "Gotas giram na lâmina; o golpe espirra água e empurra o alvo." },
  stone_fang:   { name: "Presa de Pedra", fam: "wind", cat: "common", tier: "basic", mana: 8, cd: 40, mult: 0.3, col: "earth", vis: "stone", effect: "quake", desc: "Arranca lascas de rocha: atinge quem estiver a 2 blocos e atordoa o alvo." },
  blue_wave:    { name: "Onda Azul de Rimuru", fam: "blue", cat: "blue", tier: "intermediate", mana: 14, cd: 50, mult: 0.35, col: "mana", vis: "blue_wave", effect: "wave", desc: "Onda de energia azul que atinge quem estiver a 2,5 blocos do alvo." },
  hellfire:     { name: "Chama Infernal", fam: "fire", cat: "fire", tier: "intermediate", mana: 14, cd: 50, mult: 0.3, col: "fire", vis: "hellfire", effect: "burn", desc: "Incendeia o alvo por 4 s e explode em brasas." },
  holy_edge:    { name: "Lâmina Sagrada", fam: "light", cat: "light", tier: "intermediate", mana: 12, cd: 50, mult: 0.25, col: "holy", vis: "holy", effect: "heal", desc: "Raios dourados e penas de luz: o golpe cura você em 3 de vida." },
  frost_bite:   { name: "Mordida da Geada", fam: "blue", cat: ["ice", "blue"], tier: "intermediate", mana: 14, cd: 50, mult: 0.3, col: "ice", vis: "frost", effect: "freeze", desc: "Cristais de gelo e névoa fria: deixa o alvo muito lento por 3 s." },
  venom_fang:   { name: "Presa Venenosa", fam: "dark", cat: ["poison", "dark"], tier: "intermediate", mana: 12, cd: 50, mult: 0.25, col: "toxic", vis: "venom", effect: "poison", desc: "Bolhas e gotas verdes: envenena o alvo por 5 s." },
  blood_thirst: { name: "Sede de Sangue", fam: "dark", cat: ["blood", "dark"], tier: "intermediate", mana: 14, cd: 60, mult: 0.3, col: "blood", vis: "blood", effect: "drain", desc: "Espirra sangue e rouba vida: você recupera metade do dano extra." },
  black_bolt:   { name: "Raio Negro", fam: "black_lightning", cat: "electric", tier: "advanced", mana: 18, cd: 60, mult: 0.45, col: "violet", vis: "black_bolt", effect: "chain", chain: 2, desc: "Raio negro que salta para mais 2 inimigos próximos." },
  abyss_shards: { name: "Fragmentos do Abismo", fam: "dark", cat: "dark", tier: "advanced", mana: 18, cd: 60, mult: 0.4, col: "violet", vis: "abyss", effect: "slow", desc: "Fragmentos violeta que deixam o alvo lento." },
  black_flame:  { name: "Chama Negra", fam: ["fire", "dark"], cat: ["fire", "dark"], tier: "advanced", mana: 20, cd: 70, mult: 0.5, col: "violet", vis: "black_flame", effect: "blackfire", desc: "Fogo negro com brasas escuras: queima e enfraquece (murchar) o alvo." },
  space_rift:   { name: "Fenda Espacial", fam: "dark", cat: ["space"], tier: "advanced", mana: 20, cd: 70, mult: 0.45, col: "space", vis: "space", effect: "rift", desc: "Rasga o espaço no alvo: puxa e fere quem estiver a 4 blocos." },
  storm_dragon: { name: "Fúria do Dragão da Tempestade", fam: "black_lightning", cat: "legendary", tier: "legendary", mana: 30, cd: 100, mult: 0.8, col: "violet", vis: "storm_dragon", effect: "chain", chain: 4, desc: "Raio negro lendário: salta para mais 4 inimigos." },
};
const asList = (x) => (Array.isArray(x) ? x : [x]);
const WEAPON_CATS = (id, inf) => {
  const c = new Set(["common"]);
  if (/storm|tempest|thunder|lightning/.test(id)) c.add("electric");
  if (/flame|scorch|ember|fiery|shizue|fire|crimson_lotus/.test(id)) c.add("fire");
  if (/frost|ice|boreal|neptunium|rimuru|water|obsidian_katana/.test(id)) c.add("blue");
  if (/frost|ice|boreal/.test(id)) c.add("ice");
  if (/abyss|void|dread|crimson|reaper|shadow|obsidian|dead_mans/.test(id)) c.add("dark");
  if (/celestial|sky|dyrnwyn|holy|reid|rainbow|star/.test(id)) c.add("light");
  if (/serpent|venom|poison|toxic|eagle_fang|green_dragon/.test(id)) c.add("poison");
  if (/blood|crimson|dead_mans|reaper|dread|berserk/.test(id)) c.add("blood");
  if (/spatial|void|star|abyss|dimension|mirror|yamato|extermination/.test(id)) c.add("space");
  if (inf && (inf.rarity === "legendary" || inf.rarity === "mythic")) c.add("legendary");
  return c;
};
export const isSword = (typeId) => { const i = ITEMS[typeId]; return !!i && i.kind === "weapon" && (i.wtype === "sword" || i.wtype === "dagger"); };
export function compatible(typeId, iid) {
  const I = INFUSIONS[iid]; if (!I || !isSword(typeId)) return false;
  const cats = WEAPON_CATS(typeId, ITEMS[typeId]);
  return I.tier === "basic" || cats.has("legendary") || asList(I.cat).some((k) => cats.has(k));
}
/** requisitos do jogador: nível do tier + conhecer pelo menos uma habilidade da mesma família visual (a "habilidade compatível") */
export function playerReq(p, iid) {
  const I = INFUSIONS[iid], d = getData(p), T = TIERS[I.tier];
  if ((d.level ?? 1) < T.lvl) return `Requer nível ${T.lvl}`;
  if (I.tier !== "basic") {
    const fams = asList(I.fam), known = (d.unlockedSkills ?? []).some((sid) => fams.includes(familyOf(SKILLS[sid])));
    if (!known) return "Requer conhecer uma habilidade do mesmo elemento";
  }
  if ((d.coins ?? 0) < T.cost) return `Requer ${T.cost} moedas`;
  return null;
}
export function infusionOf(item) {
  if (!item) return null;
  try { const v = item.getDynamicProperty(PROP); if (typeof v === "string" && INFUSIONS[v]) return v; } catch { /* ignore */ }
  try { for (const l of item.getLore() ?? []) { const m = /Infusão: (.+)$/.exec(l.replace(/§./g, "")); if (m) { const k = Object.keys(INFUSIONS).find((x) => INFUSIONS[x].name === m[1].trim()); if (k) return k; } } } catch { /* ignore */ }
  return null;
}
export const infusionLore = (iid) => (iid && INFUSIONS[iid] ? [`§5✦ Infusão: §d${INFUSIONS[iid].name}`, `§8${TIERS[INFUSIONS[iid].tier].name} · ${INFUSIONS[iid].mana} mana · recarga ${INFUSIONS[iid].cd / 20}s`] : []);

// ------------------------------------------------------------------ aplicar / remover (no item da mão)
function heldSlot(p) { try { const inv = p.getComponent("minecraft:inventory").container; return { inv, slot: p.selectedSlotIndex, item: inv.getItem(p.selectedSlotIndex) }; } catch { return null; } }
function writeItem(h, iid) {
  const it = h.item;
  try { it.setDynamicProperty(PROP, iid ?? undefined); } catch { /* versão sem propriedades em itens: fica só a lore */ }
  let lore = []; try { lore = (it.getLore() ?? []).filter((l) => !/Infusão:|mana · recarga/.test(l.replace(/§./g, ""))); } catch { /* ignore */ }
  try { it.setLore([...lore, ...infusionLore(iid)]); } catch { /* ignore */ }
  h.inv.setItem(h.slot, it);
}
const RITUAL = { black_flame: "void", barrier: "sage", frost: "ice", tide: "water", stone: "earth", wind: "wind", holy: "holy", abyss: "void", black_bolt: "bolt", storm_dragon: "bolt", space: "space", venom: "devour", blood: "blood", hellfire: "fire", blue_wave: "water" };
export function applyInfusion(p, iid) {
  const h = heldSlot(p); if (!h?.item) return "Segure uma espada na mão.";
  if (!isSword(h.item.typeId)) return "Só espadas e adagas aceitam infusão.";
  if (!compatible(h.item.typeId, iid)) return "Esta espada não é compatível com essa infusão.";
  const why = playerReq(p, iid); if (why) return why;
  const d = getData(p); d.coins -= TIERS[INFUSIONS[iid].tier].cost; markDirty(p);
  writeItem(h, iid);
  try { const I = INFUSIONS[iid]; imbueRitual(ctx(p), p, I.col, "white", RITUAL[I.vis] ?? "arcane"); infusionShowcase(p, I.vis); } catch { /* ignore */ }   // 10.x: ritual + aura própria
  playSound(p, "random.levelup", 0.7, 1.3);
  return null;
}
export function removeInfusion(p) {
  const h = heldSlot(p); if (!h?.item || !infusionOf(h.item)) return "A espada na mão não tem infusão.";
  writeItem(h, null); return null;
}

// ------------------------------------------------------------------ golpe infundido
const cdUntil = new Map(), hitGuard = new Map();
// v3: GOLPE FINAL - a cada 5 golpes com a espada infundida (a série zera após 5 s sem golpe) o próximo golpe que ATIVAR a infusão vira o golpe
// final: explosão própria do estilo (systems/infusionfx.js FIN) + dano extra em área (até 4 inimigos a 3 blocos, 50% do extra).
// Mana e recarga continuam as mesmas (o golpe final é um golpe ativado normal).
export const FINISHER_EVERY = 5;
const INF_RES = { wind: ["wind"], water: ["water"], earth: ["earth"], fire: ["fire", "heat"], ember: ["fire", "heat"], ice: ["cold"], frost: ["cold"], bolt: ["electricity"], violet: ["dark", "space"], shadow: ["dark"], black: ["fire", "dark"], void: ["space"],
  holy: ["holy"], light: ["light"], gold: ["holy"], blood: ["spiritual"], toxic: ["poison"], green: ["poison"] };
const finN = new Map();   // playerId -> { n, at }
export const __inf = { cdUntil, finN };
/** chamado por combat.onHit depois do dano normal. Devolve o dano extra aplicado (0 se não ativou). */
export function infusedHit(p, target, baseDmg, item, dealDamage, isValidTarget) {
  const iid = infusionOf(item); if (!iid) return 0;
  const I = INFUSIONS[iid], now = system.currentTick;
  const gk = target.id + ":" + now; if (hitGuard.has(gk)) return 0;   // anti dano duplicado (dois eventos no mesmo tick)
  hitGuard.set(gk, 1); if (hitGuard.size > 200) hitGuard.clear();
  try { infusionTrail(p, I.vis); } catch { /* visual nunca derruba o golpe */ }   // 10.x: rastro próprio em TODO golpe com a espada infundida
  const d = getData(p), f0 = finN.get(p.id), fn = (f0 && now - f0.at < 100 ? f0.n : 0) + 1;
  finN.set(p.id, { n: fn, at: now }); if (finN.size > 300) finN.clear();
  if ((cdUntil.get(p.id) ?? 0) > now || (d.mana ?? 0) < I.mana) { try { infusionImpact(p, target, I.vis, true); } catch { /* ignore */ } return 0; }
  d.mana -= I.mana; markDirty(p); cdUntil.set(p.id, now + I.cd);
  const fin = fn >= FINISHER_EVERY; if (fin) finN.set(p.id, { n: 0, at: now });
  const extra = Math.max(2, baseDmg * I.mult), at = target.location;
  { const dd = dealDamage, o = { types: INF_RES[I.col] ?? ["magic"], spell: true }; dealDamage = (x, y, n) => dd(x, y, n, o); }   // 8.31: o extra da infusão conta como o elemento dela nas resistências
  try { infusionImpact(p, target, I.vis, false, fin); } catch { /* ignore */ }   // impacto próprio da infusão (systems/infusionfx.js); fin = golpe final
  dealDamage(p, target, extra);
  const skip = new Set([target.id]), near = (r) => targetsNear(p.dimension, at, r, p, { exclude: skip });   // 10.x: corpo inteiro, mais perto primeiro
  const heal = (n) => { try { const h = p.getComponent("minecraft:health"); h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + n)); } catch { /* ignore */ } };
  if (fin) {   // v3: golpe final
    try { p.onScreenDisplay.setActionBar(`§d§l✦ GOLPE FINAL: ${I.name.toUpperCase()}`); } catch { /* ignore */ }
    playSound(p, "random.explode", 0.45, 1.5);
    try { for (const e of near(3).slice(0, 4)) dealDamage(p, e, extra * 0.5); } catch { /* ignore */ }
  }
  switch (I.effect) {
    case "burn": try { target.setOnFire(4, true); } catch { /* ignore */ } break;
    case "blackfire": try { target.setOnFire(5, true); target.addEffect("wither", 60, { amplifier: 0 }); target.addEffect("weakness", 80, { amplifier: 0 }); } catch { /* ignore */ } break;
    case "heal": heal(3); break;
    case "drain": heal(Math.max(1, extra * 0.5)); break;
    case "slow": try { target.addEffect("slowness", 60, { amplifier: 1 }); } catch { /* ignore */ } break;
    case "freeze": try { target.addEffect("slowness", 60, { amplifier: 3 }); target.addEffect("mining_fatigue", 60, { amplifier: 0 }); } catch { /* ignore */ } break;
    case "poison": try { target.addEffect("poison", 100, { amplifier: 0 }); } catch { /* ignore */ } break;
    case "guard": try { p.addEffect("absorption", 120, { amplifier: 0, showParticles: false }); p.addEffect("resistance", 60, { amplifier: 0, showParticles: false }); } catch { /* ignore */ } break;
    case "push": try { const v = p.getViewDirection(), h = Math.hypot(v.x, v.z) || 1; target.applyKnockback(v.x / h, v.z / h, 1.1, 0.3); } catch { /* ignore */ } break;
    case "quake": try { target.addEffect("slowness", 25, { amplifier: 4 }); } catch { /* ignore */ } for (const e of near(2).slice(0, 4)) dealDamage(p, e, extra * 0.5); break;
    case "rift": for (const e of near(4).slice(0, 4)) { try { const q = e.location, dx = at.x - q.x, dz = at.z - q.z, h = Math.hypot(dx, dz) || 1; e.applyKnockback(dx / h, dz / h, 0.8, 0.15); } catch { /* ignore */ } dealDamage(p, e, extra * 0.45); } break;
    case "wave": for (const e of near(2.5).slice(0, 5)) dealDamage(p, e, extra * 0.6); break;
    case "chain": {
      let from = { x: at.x, y: at.y + 1, z: at.z };
      // v3: o dano salta na hora; o desenho de cada salto (1 chamada de raio + impacto curto) sai 2 ticks depois do anterior (orçamento por tick)
      let k = 0;
      for (const e of near(6).slice(0, I.chain ?? 2)) {
        const to = { x: e.location.x, y: e.location.y + 1, z: e.location.z }, fr = from; dealDamage(p, e, extra * 0.5);
        after(3 + 2 * k++, () => { try { infusionBolt(p, fr, to, I.vis); infusionImpact(p, e, I.vis, true); } catch { /* ignore */ } });
        from = to;
      }
      break;
    }
    case "pierce": {
      const dir = p.getViewDirection();
      try { for (const e of targetsNear(p.dimension, { x: at.x + dir.x * 2, y: at.y + 0.9, z: at.z + dir.z * 2 }, 2.2, p, { exclude: skip, limit: 3 })) dealDamage(p, e, extra * 0.7); } catch { /* ignore */ }
      break;
    }
  }
  return extra;
}

// ------------------------------------------------------------------ brilho na lâmina (enquanto a espada infundida está na mão)
function bladeGlow() {
  for (const p of world.getAllPlayers()) {
    let it; try { it = p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex); } catch { continue; }
    if (!it || !isSword(it.typeId)) continue;
    const iid = infusionOf(it); if (!iid) continue;
    const c = ctx(p); if (c.k <= 0) continue;
    try {
      const l = p.location, v = p.getViewDirection(), r = { x: -v.z, z: v.x }, n = Math.hypot(r.x, r.z) || 1;
      const hand = { x: l.x + (r.x / n) * -0.38 + v.x * 0.5, y: l.y + 1.05 + Math.random() * 0.6, z: l.z + (r.z / n) * -0.38 + v.z * 0.5 };
      const I = INFUSIONS[iid];
      vfx(c, I.fam === "fire" ? "ember" : I.fam === "dark" ? "shard" : "glow", hand, { col: I.col, size: 0.12, life: 0.4, spd: 0.25, dir: [0, 1, 0], tile: 0 });
    } catch { /* ignore */ }
  }
}

// ------------------------------------------------------------------ interface (Relógio > Habilidades > Infusão da Espada)
export function openInfusion(p, back) {
  const h = heldSlot(p), it = h?.item;
  if (!it || !isSword(it.typeId)) return menu(p, "§l§5INFUSÃO DA ESPADA", "§7Segure a espada que vai receber a infusão e abra esta tela de novo.\n\n§8A infusão fica gravada na própria espada.", [{ text: "§7« Voltar", run: () => back?.() }]);
  const cur = infusionOf(it), name = ITEMS[it.typeId]?.name ?? it.typeId;
  const cats = [...WEAPON_CATS(it.typeId, ITEMS[it.typeId])].join(", ");
  const body = `§fEspada: §e${name}\n§7Categorias: §f${cats}\n§7Infusão atual: ${cur ? "§d" + INFUSIONS[cur].name + "\n§8" + INFUSIONS[cur].desc : "§8nenhuma"}\n\n§7Ativa sozinha ao acertar um golpe (mana + recarga). Básicas servem em qualquer espada; lendárias e míticas aceitam todas.`;
  const btn = Object.entries(INFUSIONS).map(([id, I]) => {
    const ok = compatible(it.typeId, id), why = ok ? playerReq(p, id) : "incompatível com esta espada";
    return { text: `${why ? "§8" : "§d§l"}${I.name}\n§r§7${TIERS[I.tier].name} · ${why ?? `${TIERS[I.tier].cost} moedas`}`, run: () => openOne(p, id, back) };
  });
  if (cur) btn.unshift({ text: "§c§lRemover infusão", run: () => { const e = removeInfusion(p); say(p, e ? "§c" + e : "§7Infusão removida."); openInfusion(p, back); } });
  btn.push({ text: "§7« Voltar", run: () => back?.() });
  menu(p, "§l§5INFUSÃO DA ESPADA", body, btn);
}
function openOne(p, id, back) {
  const I = INFUSIONS[id], h = heldSlot(p), ok = h?.item && compatible(h.item.typeId, id), why = ok ? playerReq(p, id) : "incompatível com esta espada";
  menu(p, `§l§5${I.name.toUpperCase()}`, `§7${I.desc}\n\n§fNível: §e${TIERS[I.tier].name}\n§fCusto: §e${I.mana} mana §7por ativação\n§fRecarga: §e${I.cd / 20}s\n§fDano extra: §e+${Math.round(I.mult * 100)}%§7 do golpe\n§fCategoria: §e${asList(I.cat).join(", ")}\n\n${why ? "§c" + why : "§aPronta para aplicar (" + TIERS[I.tier].cost + " moedas)."}`, [
    ...(why ? [] : [{ text: "§a§lAPLICAR NESTA ESPADA", run: () => { const e = applyInfusion(p, id); say(p, e ? "§c" + e : `§d${I.name} §7foi infundida na espada.`); openInfusion(p, back); } }]),
    { text: "§7« Voltar", run: () => openInfusion(p, back) },
  ]);
}

// 8.5: o brilho da lâmina infundida agora é contínuo e mais forte (systems/weaponfx.js -> imbueTick); bladeGlow fica só como reserva.
export function startInfusion() { /* brilho em weaponfx.js */ }
export const __bladeGlow = bladeGlow;
export const __test = { WEAPON_CATS };
