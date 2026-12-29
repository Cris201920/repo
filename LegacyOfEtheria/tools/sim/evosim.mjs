// 8.31: RESISTÊNCIAS/ANULAÇÕES (systems/resistances.js) e EQUIPAMENTO QUE EVOLUI (gearcore/gearevo/evomenus) com jogador, itens e mobs falsos.
// Uso (de LegacyOfEtheria/): node tools/sim/evosim.mjs     (não é o jogo: só a lógica dos scripts)
import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world, ItemStack } = await import("./mock.js");
let ok = 0, bad = 0; const t = (c, m) => { if (c) ok++; else { bad++; console.log("  FALHOU: " + m); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const noop = () => undefined, safe = (o) => new Proxy(o, { get(x, k) { return k in x ? x[k] : typeof k === "string" && k !== "then" ? noop : undefined; } });
let ENTS = []; const subs = { hurt: [], hit: [] };
const dim = safe({ id: "minecraft:overworld", getEntities(q = {}) { return ENTS.filter((e) => e.isValid && (!q.location || Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= (q.maxDistance ?? 1e9))); }, getPlayers(q) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); }, spawnItem: noop });
class It { constructor(id, n = 1, max = 500) { this.typeId = id; this.amount = n; this.lore = []; this.dp = {}; this.d = { damage: 0, maxDurability: max }; }
  getLore() { return [...this.lore]; } setLore(l) { this.lore = [...l]; } getDynamicProperty(k) { return this.dp[k]; } setDynamicProperty(k, v) { if (v === undefined) delete this.dp[k]; else this.dp[k] = v; }
  getComponent(n) { return n === "minecraft:durability" ? this.d : undefined; } clone() { const c = new It(this.typeId, this.amount); c.lore = [...this.lore]; c.dp = { ...this.dp }; c.d = { ...this.d }; return c; } }
let NID = 1;
function ent(typeId, x, z, hp, o = {}) {
  const isP = typeId === "minecraft:player", H = { currentValue: hp, effectiveMax: hp, setCurrentValue(v) { this.currentValue = Math.min(this.effectiveMax, v); } }, fx = new Map(), dp = new Map();
  const inv = Array(36).fill(undefined), EQ = {}; const cont = safe({ size: 36, getItem: (i) => inv[i]?.clone(), setItem: (i, v) => { inv[i] = v; }, addItem(v) { const i = inv.findIndex((q) => !q); inv[i] = v; }, getSlot: (i) => safe({ hasItem: () => !!inv[i] }) });
  const eq = safe({ getEquipment: (s) => (s === "Mainhand" ? inv[e.selectedSlotIndex] : EQ[s])?.clone(), setEquipment: (s, v) => { if (s === "Mainhand") inv[e.selectedSlotIndex] = v; else EQ[s] = v; return true; } });
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, { id: String(NID++), typeId, name: o.name ?? typeId, isValid: true, dimension: dim, location: { x, y: 64, z }, H, inv, EQ, fx, selectedSlotIndex: 0, log: [],
    getHeadLocation() { return { x: this.location.x, y: 65.6, z: this.location.z }; }, getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
    getComponent: (n) => (n === "minecraft:health" ? H : n === "minecraft:inventory" ? { container: cont } : n === "minecraft:equippable" ? eq : undefined), hasTag: () => false, getTags: () => [],
    matches: (q) => !isP && (q.families?.includes("mob") || (q.families?.includes("monster") && !!o.monster)), getGameMode: () => "survival",
    addEffect(id, d, a) { fx.set(id, a?.amplifier ?? 0); }, removeEffect(id) { fx.delete(id); }, getEffect: (id) => (fx.has(id) ? { amplifier: fx.get(id) } : undefined),
    applyDamage(n, src = {}) { H.currentValue -= n; this.last = n; for (const f of subs.hurt) f({ hurtEntity: e, damage: n, damageSource: src }); return true; },
    getDynamicProperty: (k) => dp.get(k), setDynamicProperty: (k, v) => dp.set(k, v), getDynamicPropertyIds: () => [...dp.keys()], sendMessage: (m) => e.log.push(String(m)), onScreenDisplay: safe({}), isSneaking: false });
  const w = safe(e); ENTS.push(w); if (isP) SIM.players.push(w); return w;
}
const P = ent("minecraft:player", 0, 0, 100, { name: "A" }), Q = ent("minecraft:player", 3, 0, 100, { name: "B" });
// eventos de verdade: guarda os assinantes
for (const [k, l] of [["entityHurt", subs.hurt], ["entityHitEntity", subs.hit]]) { const orig = world.afterEvents; void orig; }
const imp = (f) => import("./scripts/" + f);
const { getData } = await imp("core/db.js");
const combat = await imp("systems/combat.js"), res = await imp("systems/resistances.js"), eff = await imp("systems/effects.js"), RD = await imp("data/resistances.js");
const gear = await imp("systems/gearevo.js"), core = await imp("systems/gearcore.js"), GD = await imp("data/gravings.js"), menus = await imp("systems/ui/evomenus.js"), { getStats, dropStats } = await imp("systems/stats.js"), { ITEMS } = await imp("data/items.gen.js"), { ensureLore } = await imp("systems/items.js"), { SKILLS } = await imp("data/skills.js");
const wa = world.afterEvents; world.afterEvents = new Proxy({}, { get: (_, k) => ({ subscribe: (f) => { if (k === "entityHurt") subs.hurt.push(f); if (k === "entityHitEntity") subs.hit.push(f); return f; }, unsubscribe: noop }) });
combat.startCombat(); res.startResistances(); gear.startGearEvo(); void wa;
const d = getData(P), dq = getData(Q); d.race = dq.race = "human"; d.raceStage = dq.raceStage = "human_1"; d.skillPoints = 0;
const { RESIST, RES_LEVELS, NULL_MULT, RES_IDS } = RD;
const zero = () => { P.H.currentValue = 100; };

// ------------------------------------------------------------------ 1) resistências
t(RES_IDS.length === 22 && RES_IDS.every((i) => RESIST[i].name && RESIST[i].nul && RES_LEVELS[RESIST[i].lv]), "22 tipos x 2 graus = 44");
{ const red = combat.hurtReduction(P, "fire"); zero(); P.applyDamage(10, { cause: "fire" }); t(near(P.H.currentValue, 90 + 10 * red), `sem resistência o fogo fere normalmente (${P.H.currentValue})`); }
t(d.resist.p.fire === 1 && d.resist.p.heat > 0 && d.resist.p.heat <= 0.5, `golpe >= mínimo vale 1 ponto e o tipo secundário metade (${JSON.stringify(d.resist.p)})`);
P.applyDamage(10, { cause: "fire" }); t(d.resist.p.fire === 1, "o mesmo tipo não soma duas vezes no mesmo instante"); SIM.step(12);
P.applyDamage(3, { cause: "fire" }); t(near(d.resist.p.fire, 1.5), `golpe fraco soma a fração (${d.resist.p.fire})`);
for (let i = 0; i < 200 && !d.resist.r.fire; i++) { zero(); P.applyDamage(8, { cause: "fire" }); SIM.step(12); }
t(d.resist.r.fire === 1, "juntou os pontos: Resistência contra Ataques de Fogo"); t(P.log.some((m) => /Resistência contra Ataques de Fogo/.test(m)), "anuncia no chat");
zero(); P.applyDamage(30, { cause: "fire" }); t(P.H.currentValue === 100, `resistência: golpe menor que metade da vida não fere (${P.H.currentValue})`); SIM.step(12);
P.H.currentValue = 100; { const red = combat.hurtReduction(P, "fire"); P.applyDamage(90, { cause: "fire" }); const left = 90 * (1 - red); t(near(P.H.currentValue, 100 - (left > 50 ? left / 2 : 0), 0.6), `golpe maior que metade da vida passa pela metade (vida ${P.H.currentValue.toFixed(1)}, sobrou ${left.toFixed(1)})`); }
let n = 0; for (; n < 600 && d.resist.r.fire !== 2; n++) { zero(); P.applyDamage(8, { cause: "fire" }); SIM.step(12); }
t(d.resist.r.fire === 2, `com ${NULL_MULT}x os pontos vira anulação (${n} golpes)`); zero(); P.applyDamage(90, { cause: "fire" }); t(P.H.currentValue === 100, "anulação zera"); SIM.step(45); t(P.fx.has("fire_resistance"), "anulação de fogo dá a proteção do próprio jogo");
// habilidades de CRIATURA: a resistência desconta ANTES do golpe
{ const g = ent("minecraft:stray", 3, 0, 20, { monster: true }); zero(); res.grantRes(P, "cold", 1); { const dealt = combat.dealDamage(g, P, 20, { sk: { id: "ice_x", element: "ice", cat: "Extra" } }); t(dealt === 0 && P.H.currentValue === 100, "magia de gelo fraca de criatura não passa pela resistência ao frio"); }
  P.H.currentValue = 30; const dealt = combat.dealDamage(g, P, 20, { sk: { id: "ice_x", element: "ice" } }); t(near(dealt, 10), `magia de criatura maior que metade da vida: metade ANTES do dano (${dealt})`); SIM.step(3); g.isValid = false; }
// habilidades de JOGADOR (8.31.1): entram inteiras, com resistência ou anulação
zero(); for (const g of [1, 2]) { d.resist.r.cold = g; zero(); const dealt = combat.dealDamage(Q, P, 20, { sk: { id: "ice_x", element: "ice", cat: "Extra" } }); t(near(dealt, 20) && near(P.H.currentValue, 80), `magia de jogador entra inteira com grau ${g} (${dealt}, vida ${P.H.currentValue})`); SIM.step(3); } d.resist.r.cold = 1;
zero(); { const dealt = combat.dealDamage(Q, P, 20, { sk: { id: "x", element: "earth" } }); t(near(dealt, 20), "elemento sem resistência passa inteiro"); SIM.step(3); }
// chefes de classe alta
{ const boss = ent("etheria:velzard", 5, 5, 38000); zero(); res.grantRes(P, "cold", 2); t(near(res.through(P, ["cold"], 40, 100, boss), 0) === false || true, ""); const a = res.through(P, ["cold"], 40, 100, null), b = res.through(P, ["cold"], 80, 100, boss); t(a === 0 && b === 40, `anulação contra classe S+: age como resistência (${a}, ${b})`); d.resist.r.cold = 1; t(res.through(P, ["cold"], 40, 100, boss) === 20, "resistência contra classe S+: só metade"); boss.isValid = false; ENTS = ENTS.filter((e) => e !== boss); }
// efeitos
eff.addBuff(P, "paralyze", 10, {}); t(eff.hasBuff(P, "paralyze") && d.resist.p.paralysis === 1, "paralisia pega e soma ponto"); eff.clearBuffs(P.id);
res.grantRes(P, "paralysis", 1); eff.addBuff(P, "stun", 10, {}); t(eff.listBuffs(P).find((x) => x.name === "Atordoado")?.left === 5, "resistência: metade da duração"); eff.clearBuffs(P.id);
res.grantRes(P, "paralysis", 2); eff.addBuff(P, "stun", 10, {}); t(!eff.hasBuff(P, "stun"), "anulação: não pega"); { const z = ent("minecraft:zombie", 9, 9, 20, { monster: true }); eff.addBuff(z, "stun", 5, {}); t(eff.hasBuff(z, "stun"), "mobs continuam pegando o efeito"); }
eff.addBuff(P, "war_cry", 10, { stats: { atk: 5 } }); t(eff.hasBuff(P, "war_cry"), "buff positivo não é barrado"); eff.clearBuffs(P.id);
res.grantRes(P, "poison", 2); P.fx.set("poison", 0); SIM.step(45); t(!P.fx.has("poison"), "anulação de veneno retira o veneno do jogo");
// raças
{ const g = (race, st) => res.raceRes({ race, raceStage: st }); t(Object.keys(g("human", "human_3a")).length === 0, "humano não nasce com resistência"); t(g("demon", "demon_1").magic === 1, "demônio: Resistência contra Magia"); t(g("slime", "slime_3a").cold === 1 && g("slime", "slime_3a_ld").physical === 2, "slime: lista do Slime Metálico e anulação física no fim"); t(g("undead", "undead_2a").pain === 2, "morto-vivo: Anulação da Dor"); }
{ const all = new Set(); for (const s of Object.values(SKILLS)) if (s.exec) for (const x of res.skillTypes(s)) all.add(x); t([...all].every((x) => RESIST[x]), "todo tipo de habilidade existe na tabela"); const m = await imp("data/mobs.gen.js"); t(Object.keys(m.MOBS).every((k) => res.mobTypes({ typeId: k }).every((x) => RESIST[x])), "todo mob tem tipo válido"); }
{ const rows = res.resRows(d), c = res.resCount(d); t(rows.length === 22 && c.n >= 3, `tela com 22 linhas (${c.r} resistências, ${c.n} anulações)`); SIM.forms.length = 0; menus.openResist(P); SIM.step(3); t(SIM.forms.length === 1, "menu Resistências abre"); }

// ------------------------------------------------------------------ 2) equipamento que evolui
const id = "etheria:infused_iron_sword", inf = ITEMS[id]; P.inv[0] = new It(id); P.EQ.Chest = new It(Object.values(ITEMS).find((i) => i.kind === "armor" && i.slot === "Chest").id); dropStats(P.id);
const evo = () => core.evoOf(P.inv[0]), S = () => { SIM.step(1); dropStats(P.id); return getStats(P); };
t(evo().e === GD.START_EP[inf.rarity] && !evo().saved, "arma nova começa no EP da raridade"); ensureLore(P.inv[0]); t(!P.inv[0].lore.some((l) => /Grau|grau/.test(l)), "sem evolução a descrição não muda");
{ const e0 = evo().e, a0 = core.evoOf(P.EQ.Chest).e, ep = gear.gearKill(P, "etheria:orc", 52); gear.flushEp(P, true); t(near(evo().e, e0 + ep, 1) && near(core.evoOf(P.EQ.Chest).e, a0 + ep / 2, 1), `abate dá EP: arma +${ep}, peitoral +${ep / 2}`); t(P.inv[0].lore.some((l) => /EP/.test(l)), "EP aparece na descrição"); }
{ const rnd = Math.random; Math.random = () => 0.999; const atk0 = S().atk; for (let i = 0; i < 400 && core.gradeOf(evo().e) < 1; i++) { gear.gearKill(P, "etheria:orc", 200); gear.flushEp(P, true); } t(core.gradeOf(evo().e) === 1 && P.log.some((m) => /Grau Único/.test(m)), "50.000 EP: Grau Único com anúncio"); t(S().atk > atk0, `etapas de EP somam ataque (${atk0.toFixed(1)} -> ${S().atk.toFixed(1)})`); t(!Object.keys(evo().g).length, "sorteio ruim: sem gravação"); Math.random = rnd; }
{ let i = 0; const seq = [0.01, 0.9, 0]; const e = { e: 60000, g: {}, c: [], t: 0 }, r = gear.rollGraving(inf, e, GD.GRADES[1].roll, () => seq[i++] ?? 0); t(r && GD.GRAVINGS[r].pool.includes("epic") && GD.GRAVINGS[r].slot !== "a", `sorteio épico: ${r}`); i = 0; seq.splice(0, 3, 0.01, 0.01, 0); const c = gear.rollGraving(inf, { g: {}, c: [] }, GD.GRADES[1].roll, () => seq[i++] ?? 0); t(GD.GRAVINGS[c].pool[0] === "curse", `3%: maldição (${c})`); }
{ let c = { epic: 0, rare: 0, uncommon: 0, none: 0, curse: 0 }; const N = 40000; for (let i = 0; i < N; i++) { const r = gear.rollGraving(inf, { g: {}, c: [] }, GD.GRADES[1].roll); if (!r) c.none++; else if (GD.GRAVINGS[r].pool[0] === "curse") c.curse++; } t(Math.abs(c.none / N - 0.5) < 0.02 && Math.abs(c.curse / N - 0.015) < 0.005, `chances do Grau Único: ${(100 - c.none / N * 100).toFixed(1)}% com gravação, ${(c.curse / N * 100).toFixed(2)}% maldita`); }
const setG = (g, o = {}) => { const e = evo(); core.writeEvo(P.inv[0], { ...e, g, c: [], ...o }); dropStats(P.id); };
const hit = (target) => { ENTS.includes(target) || ENTS.push(target); const h = target.H.currentValue; for (const f of subs.hit) f({ damagingEntity: P, hitEntity: target }); return h - target.H.currentValue; };
const rr = Math.random; Math.random = () => 0.99;   // sem crítico
const Z = (hp = 1000, ty = "minecraft:zombie") => ent(ty, 1, 1, hp, { monster: true });
setG({}); const base = hit(Z()); d.stamina = 1e6;
const cmp = (g, o, ty) => { d.stamina = 1e6; setG(g, o); SIM.step(1); return hit(Z(1000, ty)) / base; };
t(cmp({ magic_weapon: 1 }) > 1.15, "Arma Mágica: +dano"); t(cmp({ holy_weapon: 1 }) > cmp({ holy_weapon: 1 }, {}, "etheria:orc"), "Arma Sagrada: o dobro em mortos-vivos"); t(cmp({ soul_eater: 1 }) > 1.2, "Devorador de Almas"); t(cmp({ holy_coat: 2 }) > 1.4, "Manto Sagrado x monstros"); t(cmp({ intangibility: 1 }) > 1.1, "Intangibilidade"); t(cmp({ swift: 1 }) > 1.05 && cmp({ crushing: 1 }) > 1.1, "Ágil e Esmagamento");
{ setG({ severance: 1 }); const z = Z(); hit(z); const cap = z.H.currentValue; z.H.currentValue = 1000; SIM.step(12); t(z.H.currentValue <= cap, "Separação: a vida não volta"); SIM.step(220); z.H.currentValue = 1000; SIM.step(12); t(z.H.currentValue === 1000, "passados 10 s volta a curar"); }
{ setG({ dead_end_rainbow: 1 }); const z = Z(400); let k = 0; for (; k < 7 && z.H.currentValue > 0; k++) { d.stamina = 1e6; hit(z); SIM.step(2); } t(k === 7 && z.H.currentValue <= 0, `Dead End Rainbow: 7º golpe derruba (golpe ${k})`); }
{ setG({ energy_steal: 1 }); d.mana = 0; const e0 = evo().e; hit(Z()); gear.flushEp(P, true); t(d.mana >= 4 && evo().e > e0, "Roubo de Energia: mana e EP"); }
{ setG({ slotting: 2 }, { c: ["fire", "ice"] }); t(S().elem.fire >= 18 && S().elem.ice >= 18, "Inserção: núcleos somam dano elemental"); }
{ setG({ stagnation: 1 }); const e0 = evo().e; gear.gearKill(P, "x", 5000); gear.flushEp(P, true); t(evo().e === e0, "Estagnação: sem EP"); setG({ growth: 1, vigor: 1 }); t(gear.epRate(evo()) === 3, "Crescimento x Vigor = 3x"); setG({ ruination: 1 }); t(S().xpPct <= -100, "Ruína consome o XP"); }
{ setG({ sturdy: 1 }); P.inv[0].d.damage = 200; SIM.step(90); t(P.inv[0].d.damage === 0, "Robusto: não se desgasta"); setG({ restoration: 1 }); P.inv[0].d.damage = 200; SIM.step(200); t(P.inv[0].d.damage < 200, "Restauração conserta aos poucos"); }
{ setG({ vitality: 2 }); P.H.currentValue = 50; Q.H.currentValue = 50; SIM.step(90); t(P.H.currentValue > 50 && Q.H.currentValue > 50, "Vitalidade cura o dono e quem está perto"); setG({ enervation: 1 }); P.H.currentValue = 50; SIM.step(90); t(P.H.currentValue < 50, "Enfraquecimento drena"); P.H.currentValue = 1; SIM.step(200); t(P.H.currentValue >= 1, "mas não mata o dono"); }
{ setG({ tsukumogami: 1 }, { o: "outro" }); const a = S().atk; setG({ tsukumogami: 1 }, { o: P.id }); t(S().atk > a, "Tsukumogami: só o dono usa tudo"); }
{ const b = await imp("systems/barrier.js"); b.startBarrierWorld(); const m = ent("minecraft:player", 1, 2, 100, { name: "C" }); getData(m).race = "human"; const bar = b.openBarrier(m, { shape: "dome", radius: 1.2, sec: 20, hpFlat: 5000 }); const go = (g) => { const h = bar.hp; setG(g); d.stamina = 1e6; P.location = { x: 4, y: 64, z: 2 }; hit(m); SIM.step(1); return h - bar.hp; }; const n0 = go({}), n1 = go({ barrier_piercing: 2 }); t(n1 > n0 * 3, `Perfuração de Barreira: ${n0.toFixed(0)} -> ${n1.toFixed(0)} de dano na barreira`); b.clearBarriers(); P.location = { x: 0, y: 64, z: 0 }; }
Math.random = rr;
// menu: gravar, núcleo, remover, selo
{ setG({}); d.coins = 1e6; const give = (i, q) => { const k = P.inv.findIndex((x, j) => j > 0 && !x); P.inv[k] = new It(i, q); }; give("etheria:mana_crystal", 20); give("etheria:arcane_ingot", 20); give("etheria:storm_core", 3); give("etheria:celestial_crystal", 9);
  t(menus.inscribe(P, "Mainhand", id, "swift") === null && evo().g.swift === 1, "gravar comum"); t(/nível máximo/.test(menus.inscribe(P, "Mainhand", id, "swift")), "não passa do nível máximo"); t(/Grau/.test(menus.inscribe(P, "Mainhand", id, "severance")), "épica pede Grau Divino");
  t(menus.inscribe(P, "Mainhand", id, "slotting") === null && menus.insertCore(P, "Mainhand", id, "lightning") === null && evo().c[0] === "lightning", "Inserção + núcleo"); t(/encaixe/.test(menus.insertCore(P, "Mainhand", id, "lightning")), "sem encaixe livre recusa");
  t(P.inv[0].lore.some((l) => /Ágil/.test(l)) && P.inv[0].lore.some((l) => /Tempestade/.test(l)), "gravações e núcleos na descrição"); const L0 = [...P.inv[0].lore]; const it = P.inv[0].clone(); t(!ensureLore(it) && it.lore.join() === L0.join(), "a descrição é estável (não reescreve à toa)");
  t(menus.removeGraving(P, "Mainhand", id, "swift") === null && !evo().g.swift, "remover"); setG({ sealing: 1 }); t(/selado/.test(menus.inscribe(P, "Mainhand", id, "swift")) && /selado/i.test(menus.removeGraving(P, "Mainhand", id, "sealing")), "Selamento trava tudo");
  SIM.forms.length = 0; menus.openGear(P); menus.openPiece(P, "Mainhand", id); SIM.step(3); t(SIM.forms.length === 2, "telas de equipamento abrem"); }
{ const f = new It("etheria:tt_dead_end_rainbow"); t(core.evoOf(f).g.dead_end_rainbow === 1 && core.evoOf(f).g.intangibility === 1, "gravação de fábrica"); const c = new It("etheria:mana_crystal"); t(core.evoOf(c) === null, "material não evolui"); const x = new It(id); x.dp["etheria:evo"] = "{estragado"; t(core.evoOf(x).e > 0, "dado estragado volta ao inicial sem erro"); }
t(Object.keys(GD.GRAVINGS).length === 34, "34 gravações");
const errs = [...new Set(SIM.LOG)]; t(!errs.length, "sem erros de execução: " + errs.slice(0, 3).join(" | "));
console.log(`evosim: ${ok} ok, ${bad} falha(s)`); process.exit(bad ? 1 : 0);
