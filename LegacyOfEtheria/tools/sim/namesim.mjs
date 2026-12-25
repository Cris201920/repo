// Teste da NOMEAÇÃO v2, CORREDOR DA ALMA e RITUAL DE DEMÔNIOS (systems/naming.js, soulcorridor.js, demonsummon.js) com jogadores/entidades falsos.
// Cobre: nomear jogador (recusar e aceitar pelo formulário), aliança (habilidades não se atingem), esgotamento (regeneração de mana zerada, reaplicado
// depois de "sair e entrar"), recarga, nomear criatura (recusa de monstro vanilla, submissão), Corredor (mana/vida, bênção, teleporte, sussurro, HUD),
// rompimento, ritual (sucesso + contratos servo/nome, falha hostil, sair do círculo cancela, ritual primordial exige pacto maior).
// Uso (de LegacyOfEtheria/): node tools/sim/namesim.mjs [--dump formularios.json]  (--dump grava o texto dos formulários para a prévia)        Não é o jogo: só a lógica dos scripts sobre o mock.
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js");

// ------------------------------------------------------------ mundo falso
const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
let ENTS = []; let PARTS = 0; let NID = 500;
const FAM = { "minecraft:zombie": ["monster", "zombie", "mob"], "etheria:goblin": ["monster", "goblin", "mob"], "minecraft:cow": ["cow", "mob"], "etheria:imp": ["demon", "monster", "mob"],
  "etheria:tt_ifrit_clone": ["demon", "monster", "mob"], "etheria:tt_shizue_ifrit": ["demon", "monster", "mob"], "minecraft:player": ["player"] };
const near = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= r;
const dim = safe({
  id: "minecraft:overworld",
  getEntities(q = {}) { return ENTS.filter((e) => e.isValid && (!q.type || e.typeId === q.type) && (!q.location || near(e.location, q.location, q.maxDistance ?? 1e9))
    && (!q.tags || q.tags.every((t) => e._tags.includes(t))) && (!q.families || q.families.every((f) => (FAM[e.typeId] ?? []).includes(f))) && (!q.excludeTypes || !q.excludeTypes.includes(e.typeId))); },
  getPlayers(q = {}) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); },
  spawnParticle() { PARTS++; }, spawnEntity(t, l) { const e = ent(t, l.x, l.y, l.z); ENTS.push(e); return e; },
  getBlock: () => safe({ isAir: true, typeId: "minecraft:air" }),
});
function ent(typeId, x, y, z, o = {}) {
  const isP = typeId === "minecraft:player", props = new Map(), fx = new Map();
  const hp = { currentValue: o.hp ?? (isP ? 20 : 30), effectiveMax: o.max ?? (isP ? 20 : 30), setCurrentValue(v) { this.currentValue = Math.max(0, Math.min(this.effectiveMax, v)); return true; } };
  const inv = []; const container = { get size() { return 36; }, getItem: (i) => inv[i], setItem: (i, it) => { inv[i] = it; }, getSlot: (i) => safe({ hasItem: () => !!inv[i], getItem: () => inv[i], setItem: (it) => { inv[i] = it; }, get typeId() { return inv[i]?.typeId; } }), addItem: (it) => { inv.push({ typeId: String(it?.typeId ?? "?"), amount: 1 }); } };
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, {
    id: String(o.id ?? NID++), typeId, name: o.name ?? typeId.split(":")[1], isValid: true, dimension: dim, location: { x, y, z }, _tags: [...(o.tags ?? [])], nameTag: "", msgs: [], hurt: 0, _owner: undefined, _inv: inv, _fx: fx,
    getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.6, z: this.location.z }; },
    getComponent(n) {
      if (n === "minecraft:health") return hp;
      if (n === "minecraft:inventory" && isP) return { container };
      if (n === "minecraft:tameable" && o.tameable) return { tamedToPlayerId: this._owner, tame: (p) => { this._owner = p.id; } };
      return undefined;
    },
    hasTag(t) { return this._tags.includes(t); }, getTags() { return [...this._tags]; }, addTag(t) { if (!this._tags.includes(t)) this._tags.push(t); return true; }, removeTag(t) { this._tags = this._tags.filter((x) => x !== t); return true; },
    matches(q) { return !q.families || q.families.every((f) => (FAM[typeId] ?? []).includes(f)); }, getGameMode() { return "survival"; },
    getDynamicProperty(k) { return props.get(k); }, setDynamicProperty(k, v) { if (v === undefined) props.delete(k); else props.set(k, v); }, getDynamicPropertyIds() { return [...props.keys()]; },
    addEffect(id, dur, op) { fx.set(id, { dur, amp: op?.amplifier ?? 0 }); return true; }, removeEffect(id) { fx.delete(id); }, getEffect(id) { return fx.get(id); }, getEffects() { return []; },
    applyDamage(a) { this.hurt += a; hp.setCurrentValue(hp.currentValue - a); return true; }, teleport(l, op) { this.location = { x: l.x, y: l.y, z: l.z }; },
    sendMessage(m) { this.msgs.push(String(m)); }, getViewDirection() { return { x: 0, y: 0, z: 1 }; }, getRotation: () => ({ x: 0, y: 0 }), getVelocity: () => ({ x: 0, y: 0, z: 0 }),
    getEntitiesFromViewDirection() { return []; }, getBlockFromViewDirection() { return undefined; }, playSound: noop, runCommand: noop, _events: [], triggerEvent(ev) { this._events.push(ev); },
    remove() { this.isValid = false; }, kill() { this.isValid = false; }, onScreenDisplay: { setActionBar: noop, setTitle: noop, updateSubtitle: noop }, selectedSlotIndex: 0, isSneaking: false, isOnGround: true,
    getProperty: () => 0, setProperty: noop, camera: { fade: noop, setCamera: noop, clear: noop }, inputPermissions: { setPermissionCategory: noop },
  });
  return safe(e);
}
world.getEntity = (id) => ENTS.find((e) => e.id === id && e.isValid);
const tick = (n = 1) => SIM.step(n);
const flush = () => new Promise((r) => setTimeout(r, 0));
const results = []; let fails = 0;
const check = (name, ok, info = "") => { results.push(`${ok ? "ok   " : "FALHA"} ${name}${info ? "  — " + info : ""}`); if (!ok) fails++; };
const last = (p, re) => p.msgs.filter((m) => re.test(m)).slice(-1)[0] ?? "";

// ------------------------------------------------------------ carrega o jogo
const A = ent("minecraft:player", 0.5, 64, 0.5, { id: "-11", name: "Rimuru" }), B = ent("minecraft:player", 3.5, 64, 0.5, { id: "-12", name: "Benimaru" }), C = ent("minecraft:player", 5.5, 64, 2.5, { id: "-13", name: "Shion" });
ENTS = [A, B, C]; SIM.players.push(A, B, C);
await import("./scripts/main.js");
tick(5);
const { getData } = await import("./scripts/core/db.js");
const N = await import("./scripts/systems/naming.js");
const SC = await import("./scripts/systems/soulcorridor.js");
const DS = await import("./scripts/systems/demonsummon.js");
const { isValidTarget, bonded } = await import("./scripts/systems/combat.js");
const { getStats } = await import("./scripts/systems/stats.js");
const { clearBuffs } = await import("./scripts/systems/effects.js");
const { hudExtra } = await import("./scripts/systems/hudhooks.js");
const { NAMING, ALLY_TAG } = await import("./scripts/config.js");
const dA = getData(A), dB = getData(B), dC = getData(C);
for (const [d, lv] of [[dA, 40], [dB, 10], [dC, 12]]) { d.level = lv; d.raceChosen = true; d.settings.fx = "high"; }
dA.mana = 400; dB.coins = 0;
const answerWith = (sel) => { SIM.answer = (f) => (f.kind === "MessageFormData" ? { selection: sel } : undefined); };

// 1) RECUSAR
answerWith(1);
const manaBefore = dA.mana;
N.requestPlayerNaming(A, B, "Benimaru Kijin"); await flush(); await flush();
const form = SIM.forms.find((x) => x.form.kind === "MessageFormData" && x.player === B);
check("formulário Aceitar/Recusar enviado ao amigo", !!form && /Aceitar/.test(form.form.b1) && /Recusar/.test(form.form.b2), form ? form.form._title : "nenhum");
check("recusar: nada gasto, sem nome", !dB.givenName && dA.mana === manaBefore && !(dA.nameCd > Date.now()), `mana ${dA.mana}`);
check("recusar: nomeador avisado", /recusou/.test(last(A, /recusou/)));

// 2) ACEITAR
answerWith(0);
const attrB = dB.attributePoints, lvB = dB.level;
N.requestPlayerNaming(A, B, "Benimaru"); await flush(); await flush();
check("aceitar: nome e vínculo", dB.givenName === "Benimaru" && dB.namedBy?.id === A.id && dA.named?.some((x) => x.id === B.id), `givenName=${dB.givenName}`);
check("aceitar: nameTag mostra o nome", /Benimaru/.test(B.nameTag) && /「/.test(B.nameTag), JSON.stringify(B.nameTag));
check("aceitar: +atributos e +nível", dB.attributePoints === attrB + NAMING.bonusAttr && dB.level === lvB + NAMING.bonusLevels, `pts ${attrB}->${dB.attributePoints} nv ${lvB}->${dB.level}`);
check("aceitar: mana gasta e recarga", dA.mana < manaBefore && dA.nameCd > Date.now(), `mana ${manaBefore}->${Math.round(dA.mana)}`);
check("aliança: habilidades não se atingem (A<->B)", bonded(A.id, B.id) && !isValidTarget(B, A) && !isValidTarget(A, B), "");
check("aliança: terceiro continua alvo (C)", isValidTarget(C, A));
// 3) ESGOTAMENTO
const ex = N.exhaustedFor(A);
check("esgotamento proporcional ao nível do alvo", Math.abs(ex / 1000 - Math.min(NAMING.exhaustMaxSec, NAMING.exhaustBaseSec + lvB * NAMING.exhaustPerLevelSec)) < 3, `${Math.round(ex / 1000)}s (alvo nv ${lvB})`);
check("esgotamento: regeneração de mana zerada + fraqueza", getStats(A).manaRegen === 0 && A._fx.has("weakness") && A._fx.has("slowness"), `regen ${getStats(A).manaRegen}`);
clearBuffs(A.id); A._fx.clear(); tick(41);
check("esgotamento volta depois de sair/entrar (persistente)", getStats(A).manaRegen === 0 && A._fx.has("weakness"));
N.requestPlayerNaming(A, C, "Shion");
check("recarga/esgotamento impedem nova nomeação", !dC.givenName && /esgotado|recupera/.test(last(A, /esgotado|recupera/)), last(A, /esgotado|recupera/).replace(/§./g, ""));

// 4) CORREDOR DA ALMA
dB.mana = 0; const hpB = B.getComponent("minecraft:health"); hpB.currentValue = 10;
tick(40);
const sB = getStats(B);
check("corredor: mana e vida fluem para o nomeado", dB.mana > 0 && hpB.currentValue > 10, `mana ${dB.mana.toFixed(2)} hp ${hpB.currentValue}`);
check("corredor: bênção do nomeador no nomeado", sB.str >= 2 && (dA.level >= 20 ? getStats(B).str > getStats(C).str - 10 : true) && SC.blessOf(dA.level) === 2, `bênção +${SC.blessOf(dA.level)}`);
check("corredor: linha na HUD", hudExtra(B).some((l) => /Rimuru/.test(l)), hudExtra(B).join(" | "));
B.location = { x: 40, y: 64, z: 40 }; dB.mana = 100; SC.soulTeleport(B);
check("corredor: teleporte até o parceiro", near(B.location, A.location, 3) && dB.soulTpCd > Date.now(), JSON.stringify(B.location));
SC.whisper(B, "estou chegando");
check("corredor: sussurro só para o vinculado", A.msgs.some((m) => /estou chegando/.test(m)) && !C.msgs.some((m) => /estou chegando/.test(m)));

// 5) CRIATURA
dA.nameCd = 0; dA.persist = []; clearBuffs(A.id); dA.mana = 400;
const zombie = ent("minecraft:zombie", 2, 64, 3, { max: 20, hp: 5 }); ENTS.push(zombie);
let r = N.nameMob(A, zombie, "Gobta");
check("criatura: monstro vanilla recusa", !r.ok && !zombie.hasTag(ALLY_TAG), r.msg);
const gob = ent("etheria:goblin", 2, 64, 4, { max: 40, hp: 40 }); ENTS.push(gob);
r = N.nameMob(A, gob, "Rigurd");
check("criatura: monstro do addon resiste com vida cheia", !r.ok, r.msg);
gob.getComponent("minecraft:health").currentValue = 12;
r = N.nameMob(A, gob, "Rigurd");
check("criatura: submisso aceita, vira aliado e evolui", r.ok && gob.hasTag(ALLY_TAG) && /Rigurd/.test(gob.nameTag) && gob._fx.has("health_boost") && gob._events?.includes("etheria:ally") && dA.named.some((x) => x.id === gob.id && x.kind === "entity"), r.msg);
check("criatura: nomeada não é alvo de ninguém", !isValidTarget(gob, A) && !isValidTarget(gob, C));
gob.location = { x: 80, y: 64, z: 80 }; tick(200);
check("criatura: segue o dono quando longe", near(gob.location, A.location, 6), JSON.stringify(gob.location));

// 6) ROMPIMENTO
N.breakBond(B, "");
check("rompimento: vínculo acaba dos dois lados, nome fica", !bonded(A.id, B.id) && !dB.namedBy && dB.givenName === "Benimaru" && !dA.named.some((x) => x.id === B.id));
check("rompimento: volta a ser alvo (PvP)", isValidTarget(B, A));

// 7) RITUAL
const freeSlot = (inv) => { let i = 0; while (inv[i] && inv[i].typeId) i++; return i; };   // primeira casa livre: com push o item podia cair na posição 36, fora do inventário de 36 casas
const give = (p, id, n) => { p._inv[freeSlot(p._inv)] = { typeId: id, amount: n }; };
const R0 = Math.random;
dA.persist = []; clearBuffs(A.id); dA.attributes.intelligence = 150; dA.mana = 2000; dA.coins = 5000; dA.level = 60; tick(1); dA.mana = getStats(A).maxMana;
give(A, "etheria:demonite_shard", 40); give(A, "minecraft:bone", 20); give(A, "minecraft:emerald", 4); give(A, "minecraft:diamond", 10); give(A, "minecraft:blaze_rod", 8); give(A, "minecraft:nether_star", 1);
const shards = () => A._inv.filter((x) => x?.typeId === "etheria:demonite_shard").reduce((s, x) => s + x.amount, 0);
// 7a) sair do círculo cancela sem consumir
let sh0 = shards(); DS.startRitual(A, "lesser"); tick(20); A.location = { x: 4, y: 64, z: 0.5 }; tick(10);
check("ritual: sair do círculo cancela sem consumir", !DS.ritualOf(A) && shards() === sh0 && /interrompido/.test(last(A, /interrompido/)));
A.location = { x: 0.5, y: 64, z: 0.5 };
// 7b) sucesso (menor) + contrato servo
Math.random = () => 0.99; PARTS = 0; sh0 = shards(); const mana0 = dA.mana;
DS.startRitual(A, "lesser"); tick(6 * 20 + 16); await flush();
Math.random = R0;
const imp = ENTS.find((e) => e.typeId === "etheria:imp" && e.isValid);
check("ritual: círculo de partículas desenhado", PARTS > 40, `${PARTS} chamadas de partícula`);
check("ritual menor: sucesso, oferendas e mana gastas", !!imp && shards() === sh0 - 1 && dA.mana < mana0, imp ? imp.nameTag : "sem demônio");
check("ritual: demônio aliado temporário + menu de pacto", imp?.hasTag(ALLY_TAG) && imp?.getDynamicProperty("etheria:demon_owner") === A.id && SIM.forms.some((f) => /PACTO/.test(f.form._title ?? "")));
r = DS.takeBargain(A, imp, "servant");
check("contrato: servo temporário (moedas)", r.ok && dA.coins < 5000 && dA.pacts?.length === 1, r.msg);
// 7c) falha (maior) -> hostil + marca
Math.random = () => 0.0;
DS.startRitual(A, "greater"); tick(9 * 20 + 6); await flush();
Math.random = R0;
const hostile = ENTS.find((e) => e.typeId === "etheria:tt_ifrit_clone" && e.isValid);
check("ritual: falha traz demônio HOSTIL e marca", !!hostile && !hostile.hasTag(ALLY_TAG) && (dA.persist ?? []).some((x) => x.id === "demon_mark") && A.hurt > 0, hostile?.nameTag);
// 7d) primordial exige pacto maior
dA.level = 80; dA.mana = getStats(A).maxMana;
let why = DS.ritualRefusal(A, "primordial", "noir");
check("ritual primordial exige pacto com Arquidemônio", /Arquidemônio/.test(why ?? ""), why);
// 7e) arquidemônio + NOME -> aliado fixo (integra com a Nomeação)
dA.persist = []; clearBuffs(A.id); dA.nameCd = 0; dA.mana = getStats(A).maxMana;
Math.random = () => 0.99;
DS.startRitual(A, "arch"); tick(12 * 20 + 6); await flush();
Math.random = R0;
const arch = ENTS.find((e) => e.typeId === "etheria:tt_shizue_ifrit" && e.isValid && e.hasTag("etheria_demon_temp"));
r = arch ? DS.takeBargain(A, arch, "name", "Diablo") : { ok: false, msg: "sem arquidemônio" };
check("contrato NOME: demônio nomeado vira aliado fixo", r.ok && arch.getDynamicProperty("etheria:named_by") === A.id && /Diablo/.test(arch.nameTag) && dA.named.some((x) => x.id === arch.id), r.msg);
dA.mana = getStats(A).maxMana; why = DS.ritualRefusal(A, "primordial", "noir");
check("depois do pacto maior o ritual primordial abre", !why, why ?? "liberado");
tick(800);
check("demônio nomeado não é removido pela limpeza", arch.isValid && imp.isValid);

{ const i = process.argv.indexOf("--dump"); if (i > 0) {
  const msg = SIM.forms.find((x) => x.form.kind === "MessageFormData")?.form, pact = [...SIM.forms].reverse().find((x) => /PACTO/.test(x.form._title ?? ""))?.form;
  writeFileSync(process.argv[i + 1], JSON.stringify({ naming: msg && { title: msg._title, body: msg._body, b1: msg.b1, b2: msg.b2 }, pact: pact && { title: pact._title, body: pact._body, buttons: pact.buttons } }, null, 1));
} }
const errs = [...new Set(SIM.LOG)];
console.log("namesim — Nomeação v2, Corredor da Alma e Ritual");
for (const l of results) console.log(l);
for (const e of errs.slice(0, 8)) console.log("  ERRO " + e);
console.log(`resultado: ${fails ? fails + " verificação(ões) com falha" : "tudo ok"} | erros: ${errs.length}`);
process.exit(fails || errs.length ? 1 : 0);
