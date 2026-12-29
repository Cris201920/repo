// 8.31.1: AS HABILIDADES ACERTAM JOGADORES COM O DANO CHEIO? Lança cada habilidade ativa pelo caminho REAL (castSkill, fases, golpes, efeitos por segundo) três vezes, no
// mesmo lugar e com a mesma sorte: contra um mob, contra um jogador comum e contra um jogador com TODAS as defesas que cortam porcentagem (armadura, Defesa,
// resistências, anulações, raça e esquiva). O dano que fica no alvo tem de ser o mesmo nos três. Também confere quem continua protegido (equipe, etheria_nopvp, PvP desligado),
// as defesas ativadas pelo alvo (barreira, Refletor) e a regra "pvp" do mundo. Não é o jogo: só a lógica dos scripts com um motor falso.
// Uso (de LegacyOfEtheria/): node tools/sim/pvpsim.mjs [--only id,id] [--list]   (roda em 4 processos; --part i é uso interno)
import { cpSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url"; import { spawn } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url)), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const ONLY = arg("--only")?.split(","), LIST = process.argv.includes("--list"), BPD = join(here, "../../LegacyOfEtheria_BP");
const PART = arg("--part"), PARTS = 4;
if (PART === undefined) { rmSync(join(here, "scripts"), { recursive: true, force: true }); cpSync(join(BPD, "scripts"), join(here, "scripts"), { recursive: true });
  const N = ONLY ? 1 : PARTS, res = await Promise.all([...Array(N).keys()].map((i) => new Promise((ok) => { let o = ""; const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), "--part", String(i)]); c.stdout.on("data", (b) => (o += b)); c.stderr.on("data", (b) => (o += b)); c.on("close", (code) => ok({ o, code })); })));
  const T = { ok: 0, bad: 0, run: 0, hurt: 0, err: 0 }; for (const { o, code } of res) { const m = /##(.*)##/.exec(o); console.log(o.replace(/##.*##\n?/, "").trimEnd()); if (!m) { T.err++; console.log("parte interrompida, código " + code); continue; } const q = JSON.parse(m[1]); for (const k in T) T[k] += q[k]; }
  console.log(`${T.bad || T.err ? "FALHAS" : "OK"}: ${T.ok} certos, ${T.bad} falhas, ${T.err} erros de script · ${T.run} habilidades lançadas, ${T.hurt} com dano`); process.exit(T.bad || T.err ? 1 : 0);
}
const { SIM, Player, world, system } = await import("./mock.js");
const SUBS = {}; world.afterEvents = new Proxy({}, { get: (o, k) => ({ subscribe(cb) { (SUBS[k] ??= []).push(cb); return cb; }, unsubscribe() {} }) });
const RULES = { pvp: true }; world.gameRules = RULES;
let ok = 0, bad = 0; const t = (c, m) => { if (c) ok++; else { bad++; console.log("  FALHOU: " + m); } }, cw = console.warn; console.warn = () => {};
// ---------------- motor falso
const noop = () => undefined, safe = (o) => new Proxy(o, { get(x, k) { return k in x ? x[k] : typeof k === "string" && k !== "then" ? noop : undefined; } });
const HAVE = new Set(readdirSync(join(BPD, "entities")).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(readFileSync(join(BPD, "entities", f), "utf8"))["minecraft:entity"].description.identifier; } catch { return ""; } }));
let ENTS = [], NID = 1, QUEUE = []; const D3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const flush = () => { const q = QUEUE; QUEUE = []; for (const e of q) for (const f of SUBS.entityHurt ?? []) f(e); };
const step = (n) => { for (let i = 0; i < n; i++) { SIM.step(1); flush(); } };   // o motor entrega o evento de ferimento no fim do tick
const dim = safe({ id: "minecraft:overworld", heightRange: { min: -64, max: 320 },
  getEntities(q = {}) { return ENTS.filter((e) => e.isValid && (!q.location || D3(e.location, q.location) <= (q.maxDistance ?? 1e9)) && (!q.type || e.typeId === q.type) && (!q.families || e.matches({ families: q.families })) && !(q.excludeTypes ?? []).includes(e.typeId) && (!q.tags || q.tags.every((k) => e.hasTag(k))) && !(q.excludeTags ?? []).some((k) => e.hasTag(k))); },
  getPlayers(q = {}) { return this.getEntities({ ...q, type: "minecraft:player" }); },
  getBlockFromRay(p, v, o = {}) { if (v.y >= -1e-6) return undefined; const k = (p.y - 64) / -v.y; if (k < 0 || k > (o.maxDistance ?? 99)) return undefined; const x = p.x + v.x * k, z = p.z + v.z * k; return { block: { location: { x: Math.floor(x), y: 63, z: Math.floor(z) }, typeId: "minecraft:grass_block" }, faceLocation: { x: x - Math.floor(x), y: 1, z: z - Math.floor(z) }, face: "Up" }; },
  getEntitiesFromRay(p, v, o = {}) { return ray(p, v, o, null); }, getBlock: () => safe({ isAir: true, isLiquid: false, typeId: "minecraft:air" }), spawnParticle: noop, playSound: noop,
  spawnEntity(id, pos) { if (!HAVE.has(id) && !id.startsWith("minecraft:")) throw new Error("entidade inexistente " + id); return ent(id, pos.x, pos.z, 40, { y: pos.y }); } });
function ray(p, v, o, self) { return ENTS.filter((k) => k !== self && k.isValid && !k.typeId.startsWith("etheria:vfx_")).map((k) => { const c = { x: k.location.x - p.x, y: k.location.y + 0.95 - p.y, z: k.location.z - p.z }, s = c.x * v.x + c.y * v.y + c.z * v.z; return { entity: k, distance: s, p: Math.hypot(c.x - v.x * s, c.y - v.y * s, c.z - v.z * s) }; }).filter((k) => k.distance > 0 && k.distance < (o.maxDistance ?? 99) && k.p < 0.9).sort((a, b) => a.distance - b.distance); }
const ARMORED = new Set(["entityAttack", "projectile", "entityExplosion", "blockExplosion", "contact", "thorns"]);   // causas que a armadura do jogo corta (magia não)
function ent(typeId, x, z, hp, o = {}) {
  const isP = typeId === "minecraft:player", H = { currentValue: hp, effectiveMax: hp, defaultValue: hp, setCurrentValue(v) { this.currentValue = Math.max(0, Math.min(this.effectiveMax, v)); return true; }, resetToMaxValue() { this.currentValue = this.effectiveMax; } }, fx = new Map(), dp = new Map(), tags = new Set(), inv = Array(36).fill(undefined);
  const cont = safe({ size: 36, emptySlotsCount: 30, getItem: (i) => inv[i], setItem: (i, v) => { inv[i] = v; }, addItem: noop });
  const w = safe(Object.assign(isP ? Object.create(Player.prototype) : {}, { id: String(NID++), typeId, name: o.name ?? typeId, nameTag: "", isValid: true, dimension: dim, location: { x, y: o.y ?? 64, z }, H, fx, tags, log: [], armor: 0, causes: new Set(), selectedSlotIndex: 0, isOnGround: true, isSneaking: false, view: { x: 0, y: 0, z: 1 },
    getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.62, z: this.location.z }; }, getViewDirection() { return this.view; }, getVelocity: () => ({ x: 0, y: 0, z: 0 }), getRotation: () => ({ x: 0, y: 0 }),
    getComponent: (n) => (n === "minecraft:health" || n === "health" ? (typeId.startsWith("etheria:vfx_") ? undefined : H) : n === "minecraft:inventory" ? { container: cont } : n === "minecraft:equippable" ? safe({}) : undefined),
    addTag: (s) => tags.add(s), removeTag: (s) => tags.delete(s), hasTag: (s) => tags.has(s), getTags: () => [...tags], matches: (q) => !isP && (q.families ?? []).every((f) => f === "mob" || f === "monster"), getGameMode: () => o.mode ?? "survival",
    addEffect(id, d, a) { fx.set(id, { amplifier: a?.amplifier ?? 0, duration: d }); }, removeEffect(id) { fx.delete(id); }, getEffect: (id) => fx.get(id), getEffects: () => [],
    applyDamage(n, op = {}) {   // armadura do jogo corta golpe comum; regra pvp do mundo desligada = jogador não fere jogador
      if (!(n > 0) || H.currentValue <= 0) return false; if (isP && op.damagingEntity?.typeId === "minecraft:player" && !RULES.pvp) return false;
      const q = isP && ARMORED.has(op.cause ?? "none") ? n * (1 - this.armor) : n; H.currentValue -= q; this.causes.add(op.cause); QUEUE.push({ hurtEntity: w, damage: q, damageSource: { cause: op.cause ?? "none", damagingEntity: op.damagingEntity } }); return true; },
    teleport(p) { this.location = { x: p.x, y: p.y, z: p.z }; }, tryTeleport(p) { this.teleport(p); return true; }, remove() { this.isValid = false; }, kill() { H.currentValue = 0; return true; }, getBlockFromViewDirection(q = {}) { return dim.getBlockFromRay(this.getHeadLocation(), this.view, q); }, getEntitiesFromViewDirection(q = {}) { return ray(this.getHeadLocation(), this.view, q, w); },
    getDynamicProperty: (k) => dp.get(k), setDynamicProperty: (k, v) => dp.set(k, v), getDynamicPropertyIds: () => [...dp.keys()], sendMessage(m) { this.log.push(String(m)); }, onScreenDisplay: safe({}), camera: safe({}), inputPermissions: safe({}) }));
  ENTS.push(w); return w;
}
const HP = 1e6, imp = (f) => import("./scripts/" + f), A = ent("minecraft:player", 0, 0, 4000, { name: "A" }), PLAIN = ent("minecraft:player", 0, 90, HP, { name: "Comum" }), TANK = ent("minecraft:player", 0, 90, HP, { name: "Protegido" });
SIM.players.push(A, PLAIN, TANK);
for (const [f, s] of [["combat", "startCombat"], ["resistances", "startResistances"], ["gearevo", "startGearEvo"], ["unicas", "startUnicas"], ["power", "startPower"], ["barriercharges", "startBarrier"], ["barrier", "startBarrierWorld"], ["ultimates", "startUltimates"], ["grandspells", "startGrandSpells"],
  ["colossal", "startColossal"], ["stomach", "startStomach"], ["agility", "startAgility"], ["antiskill", "startAntiSkill"], ["predator", "startPredator"], ["lineage", "startLineage"], ["beastforms", "startBeastForms"], ["creator", "startCreator"], ["infusion", "startInfusion"]]) (await imp(`systems/${f}.js`))[s]?.();
await imp("systems/skillkinds.js"); await imp("systems/guiakinds.js");
// ("improvise" sorteia e lança outra habilidade da lista: cada uma delas já é medida sozinha)
const { SKILLS } = await imp("data/skills.js"), sk = await imp("systems/skills.js"), { getData } = await imp("core/db.js"), eff = await imp("systems/effects.js"), bar = await imp("systems/barrier.js"), cb = await imp("systems/combat.js"), { RES_IDS } = await imp("data/resistances.js"), { dropStats, getStats } = await imp("systems/stats.js"), { stageSpec } = await imp("systems/spellhq.js").then((m) => m.stageSpec ? m : imp("systems/skills.js")).catch(() => ({}));
system.runInterval(() => eff.tickEffects(), 20);
const ACT = Object.values(SKILLS).filter((s) => s.type !== "passive" && s.exec && s.exec.kind !== "improvise"), DODGE = ACT.concat(Object.values(SKILLS)).filter((s) => s.trait?.dodge).map((s) => s.id);
for (const p of [A, PLAIN, TANK]) { const d = getData(p); Object.assign(d, { race: "human", raceStage: "human_1", level: 60 }); d.settings.fx = "low"; d.settings.cine = false; }
getData(A).unlockedSkills = [...new Set([...getData(A).unlockedSkills, ...ACT.map((s) => s.id)])];
{ const d = getData(TANK); d.attributes = { ...d.attributes, defense: 120 }; d.resist = { p: {}, r: Object.fromEntries(RES_IDS.map((k) => [k, 2])) }; d.unlockedSkills.push(...new Set(DODGE)); TANK.armor = 0.8; dropStats?.(TANK.id); }
t(cb.hurtReduction(TANK, "entityAttack") > 0.2, `o jogador protegido tem defesa de verdade (${Math.round(cb.hurtReduction(TANK, "entityAttack") * 100)}%)`);
// ---------------- lança e mede
const RND = Math.random;
let LOW = false;   // true = alvo com 30 de 300 de vida. Fora disso o mob tem vida máxima 300 (senão contaria como chefe) e atual HP
const START = () => (LOW ? 30 : HP);
function reset(target) {
  for (const e of ENTS) if (![A, PLAIN, TANK].includes(e)) e.isValid = false; ENTS = [A, PLAIN, TANK]; bar.clearBarriers?.(); step(2);
  for (const e of [A, PLAIN, TANK]) { eff.clearBuffs(e.id); e.fx.clear(); e.log.length = 0; e.H.currentValue = e.H.effectiveMax; e.isSneaking = false; e.causes.clear(); } QUEUE = [];
  A.location = { x: 0, y: 64, z: 0 }; PLAIN.location = { x: 0, y: 64, z: 900 }; TANK.location = { x: 0, y: 64, z: 1900 }; const V = { x: 0, y: -0.13, z: 1 }, l = Math.hypot(V.y, V.z); A.view = { x: 0, y: V.y / l, z: V.z / l };
  const e = target ?? ent("minecraft:villager_v2", 0, 0, HP); e.location = { x: 0, y: 64, z: 4.6 }; e.H.effectiveMax = LOW || !target ? 300 : HP; e.H.currentValue = START(); return e;
}
// sorte alta = tudo o que é sorteio acontece (crítico, esquiva); média = nada disso acontece
function shot(id, target, luck, md, z = 4.6) {
  Math.random = () => 0.5; const e = reset(target); e.location.z = z; const S = SKILLS[id], ex = S.exec; const d = getData(A); d.mana = 1e6; d.stamina = 1e6; d.mastery = {}; A.isSneaking = md === "b"; let n = 0; Math.random = luck === "alta" ? () => 0.02 + (n++ % 5) * 0.001 : () => 0.5 + (n++ % 5) * 0.03;
  while (SIM.T.tick % 120) step(1); e.H.currentValue = START(); n = 0;   // mesma fase do relógio nos três lançamentos (efeitos por segundo)
  sk.startCd(A, id, 0); let r; try { r = sk.castSkill(A, id); } catch (er) { r = { ok: false, msg: "ERRO " + er.message }; }
  step(Math.min(420, 110 + (["zone", "wall", "bind", "field", "storm", "prison", "ultimate", "grand", "colossal", "creation"].includes(ex.kind) ? (ex.sec ?? 8) * 20 + 60 : (ex.sec ?? 0) > 0 && ex.debuff ? 100 : 40) + (ex.n ?? 0) * (ex.gap ?? 0)));
  Math.random = RND; const lost = START() - e.H.currentValue; A.isSneaking = false; return { ok: r.ok, msg: r.msg, lost, bf: eff.listBuffs(e).filter((b) => b.debuff).map((b) => b.name) };
}
const ALL = (ONLY ?? ACT.map((s) => s.id).flatMap((id) => (["uq_unyielding", "uq_reaper", "uq_villain", "uq_thrower", "uq_sniper", "uq_fusionist", "uq_absolute_severance", "uq_bewilder", "uq_infinity_prison", "uq_suppressor", "uq_commander", "mg_float"].includes(id) ? [id, id + "@b"] : [id])));
const RUN = ONLY ? ALL : ALL.filter((_, i) => i % PARTS === +PART); let hurt = 0; const near = (a, b) => Math.abs(a - b) <= Math.max(0.6, b * 0.03);
for (const rid of RUN) for (const luck of ["média", "alta"]) {
  const [id, md] = rid.split("@"), S = SKILLS[id]; let m, p, k;
  for (const z of [4.6, 2.4, 1.2]) { m = shot(id, null, luck, md, z); p = shot(id, PLAIN, luck, md, z); k = shot(id, TANK, luck, md, z); if (!(S.exec.power > 0) || m.lost > 0.5 || p.lost > 0.5) break; }   // golpe curto: chega mais perto
  if (LIST) console.log(rid.padEnd(26), luck.padEnd(6), "mob", m.lost.toFixed(1).padStart(8), "| jogador", p.lost.toFixed(1).padStart(8), "| protegido", k.lost.toFixed(1).padStart(8), m.ok === p.ok ? "" : `| mob: ${m.msg ?? "ok"} jogador: ${p.msg ?? "ok"}`);
  t(!/ERRO/.test(`${m.msg}${p.msg}${k.msg}`), `${rid}: ${m.msg} ${p.msg}`);
  if (m.ok && !p.ok) t(false, `${rid} (${S.name}): recusa jogador como alvo: ${p.msg}`);
  if (!(m.lost > 0.5) && !(p.lost > 0.5)) continue; hurt++;
  t(near(p.lost, m.lost) || p.lost > m.lost, `${rid} (${S.name}, sorte ${luck}): jogador perde ${p.lost.toFixed(1)}, mob perde ${m.lost.toFixed(1)}`);
  t(near(k.lost, p.lost), `${rid} (${S.name}, sorte ${luck}): jogador protegido perde ${k.lost.toFixed(1)} de ${p.lost.toFixed(1)}`);
}

if (+PART === 0 && !ONLY) {   // ---------------- regras em volta: quem e o que continua protegendo
  const go = (tg) => { const r = shot("mg_thunder", tg, "média"); return r.lost; }, base = go(null), dT = getData(TANK), dP = getData(PLAIN); t(base > 5, "Trovão fere");
  PLAIN.addTag("etheria_nopvp"); t(go(PLAIN) === 0, "etheria_nopvp continua fora"); PLAIN.removeTag("etheria_nopvp");
  cb.setTeam(A, "azul"); cb.setTeam(PLAIN, "azul"); t(go(PLAIN) === 0, "mesma equipe continua fora"); cb.setTeam(A, null); cb.setTeam(PLAIN, null);
  cb.setPvp(false); t(go(PLAIN) === 0, "!pvp off continua valendo"); RULES.pvp = false; cb.setPvp(true); t(RULES.pvp === true, "!pvp on liga o fogo amigo do mundo"); t(near(go(PLAIN), base), "PvP ligado de novo fere");
  RULES.pvp = false; t(go(PLAIN) === 0 && A.log.some((m) => /Fogo amigo/.test(m)), "fogo amigo desligado no mundo: quem lança é avisado"); RULES.pvp = true;
  go(TANK); t(TANK.causes.has("magic") && !TANK.causes.has("entityAttack"), "magia entra como magia (a armadura do jogo não corta)");
  { const r0 = PLAIN.applyDamage; let got = 0; PLAIN.applyDamage = function (n, o) { got += n; return r0.call(this, n, o); }; const e = reset(PLAIN); e.addEffect("resistance", 400, { amplifier: 1 }); cb.dealDamage(A, e, 60, { sk: SKILLS.mg_thunder }); t(Math.round(got) === 100, `efeito Resistência II é compensado (${got})`); PLAIN.applyDamage = r0; step(3); }
  LOW = true; for (const id of ["uq_reaper", "uq_greed", "merciless"]) { const m = shot(id, null, "média"), p = shot(id, PLAIN, "média"), k = shot(id, TANK, "média"); t(m.lost > 5 && near(p.lost, m.lost) && near(k.lost, m.lost), `${id} em alvo com 10% da vida: mob perde ${m.lost.toFixed(0)}, jogador ${p.lost.toFixed(0)}, protegido ${k.lost.toFixed(0)}`); } LOW = false; for (const e of [PLAIN, TANK]) e.H.effectiveMax = HP;
  // golpe comum de espada e habilidade de criatura: as defesas seguem valendo
  { reset(TANK); cb.dealDamage(A, TANK, 100); step(3); const l = HP - TANK.H.currentValue; t(l < 30, `golpe comum ainda é cortado pelas defesas (${l.toFixed(1)} de 100)`); }
  { reset(TANK); const z = ent("etheria:goblin", 0, 3, 40); cb.dealDamage(z, TANK, 100, { sk: SKILLS.mg_thunder }); step(3); const l = HP - TANK.H.currentValue; t(l < 30, `habilidade de criatura ainda é cortada pelas defesas (${l.toFixed(1)} de 100)`); }
  // barreira passiva (7 cargas): anula antes de ferir, gasta carga, e depois de quebrada o dano entra cheio
  { dP.unlockedSkills.push("barrier"); dP.barrier = { charges: 7, brokenAt: 0, regenAt: 0 }; reset(PLAIN); PLAIN.H.currentValue = 30; let min = 30; for (let i = 0; i < 7; i++) { cb.dealDamage(A, PLAIN, 500, { sk: SKILLS.mg_thunder }); step(12); min = Math.min(min, PLAIN.H.currentValue); }
    t(min === 30 && dP.barrier.charges === 0, `Barreira passiva segura 7 magias fatais (vida ${min}, cargas ${dP.barrier.charges})`); PLAIN.H.currentValue = HP; cb.dealDamage(A, PLAIN, 500, { sk: SKILLS.mg_thunder }); step(3); t(Math.round(HP - PLAIN.H.currentValue) === 500, `barreira quebrada: dano cheio (${HP - PLAIN.H.currentValue})`); dP.unlockedSkills = dP.unlockedSkills.filter((k) => k !== "barrier"); }
  // barreira real (domo): absorve primeiro
  { reset(PLAIN); PLAIN.isSneaking = false; const b = bar.openBarrier(PLAIN, { shape: "dome", radius: 4, sec: 20, hp: 5, id: "divine_shield" }); t(typeof b !== "string", "domo aberto " + b); const l0 = PLAIN.H.currentValue; cb.dealDamage(A, PLAIN, 10, { sk: SKILLS.mg_thunder }); step(3); t(PLAIN.H.currentValue === l0, "domo absorve a magia"); bar.clearBarriers(); }
  // apanhar de magia ainda ensina a resistência
  { dP.resist = { p: {}, r: {} }; go(PLAIN); t(Object.values(dP.resist.p).some((v) => v > 0), "magia de jogador ainda ensina a resistência"); }
  // sangramento por segundo e espada gravada
  { const { infusedHit, INFUSIONS } = await imp("systems/infusion.js"); reset(TANK); eff.addBuff(TANK, "bleed", 5, { src: A, dot: 10 }); step(100); const l = HP - TANK.H.currentValue; t(l >= 40, `sangramento de magia entra inteiro (${l.toFixed(1)})`); t(typeof infusedHit === "function" && !!INFUSIONS, "infusão carregada"); }
  // Dominar em jogador: puxa, confunde e cala, sem trocar de lado
  { const kb = []; const k0 = PLAIN.applyKnockback; PLAIN.applyKnockback = (x, z) => kb.push(z); const r = shot("mg_dominate", PLAIN, "média"); t(r.ok && kb.some((z) => z < -0.5), "Dominar puxa o jogador até quem lançou"); t(PLAIN.log.some((m) => /controle do seu corpo/.test(m)) && !PLAIN.hasTag("etheria_ally"), "Dominar avisa o jogador e não o torna aliado"); PLAIN.applyKnockback = k0; }
}
if (SIM.LOG.length) console.log(`erros de script: ${SIM.LOG.length} ${SIM.LOG[0]?.slice(0, 300)}`);
console.log(`##${JSON.stringify({ ok, bad, run: RUN.length, hurt: hurt / 2, err: SIM.LOG.length })}##`); process.exit(0);
