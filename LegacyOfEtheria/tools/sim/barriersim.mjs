// Teste das BARREIRAS REAIS (systems/barrier.js): domo e muralha com vida, empurrão de inimigos, aliados livres, projéteis bloqueados,
// dano desviado para a barreira (gancho de combat.dealDamage e evento entityHurt), quebra, duração, limite por jogador e global.
// Uso (de LegacyOfEtheria/): node tools/sim/barriersim.mjs
// Não é o jogo: mundo falso (chão plano y=64), entidades falsas e o mock de tools/sim/mock.js.
import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js");
const SUBS = {};
world.afterEvents = new Proxy({}, { get: (t, k) => ({ subscribe(cb) { (SUBS[k] ??= []).push(cb); return cb; }, unsubscribe() {} }) });

const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
let ENTS = [], PARTS = 0;
const dim = safe({
  id: "minecraft:overworld",
  getEntities(q = {}) { return ENTS.filter((e) => e.isValid && (!q.location || Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= (q.maxDistance ?? 1e9))); },
  getPlayers(q = {}) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); },
  spawnParticle() { PARTS++; }, getBlock: () => safe({ isAir: true, typeId: "minecraft:air" }),
});
let NID = 100;
const MONSTER = new Set(["minecraft:zombie", "minecraft:skeleton"]);
function ent(typeId, x, z, o = {}) {
  const isP = typeId === "minecraft:player";
  const hp = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = Math.min(20, v); } };
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, {
    id: String(o.id ?? NID++), typeId, name: o.label ?? typeId, label: o.label ?? typeId.split(":")[1], isValid: true, dimension: dim, location: { x, y: 64, z }, _tags: o.tags ?? [],
    vel: o.vel ?? { x: 0, y: 0, z: 0 }, kb: 0, tp: 0, dmg: 0, msgs: [], healed: 0,
    getComponent(n) {
      if (n === "minecraft:health") return o.noHealth ? undefined : hp;
      if (n === "minecraft:tameable" && o.owner) return { tamedToPlayerId: o.owner };
      if (n === "minecraft:projectile" && o.shooter !== undefined) return { owner: o.shooter };
      return undefined;
    },
    hasTag(t) { return this._tags.includes(t); }, getTags() { return [...this._tags]; }, addTag(t) { this._tags.push(t); }, removeTag() {},
    matches(q) { return !!q?.families?.includes("monster") && MONSTER.has(typeId); }, getGameMode() { return o.mode ?? "survival"; },
    applyDamage(a) { this.dmg += a; hp.currentValue -= a; return true; },
    applyKnockback(dx, dz, s) { this.kb++; this.location = { x: this.location.x + dx * s * 0.6, y: this.location.y, z: this.location.z + dz * s * 0.6 }; },
    teleport(p) { this.tp++; this.location = { ...p }; }, remove() { this.isValid = false; }, kill() { this.isValid = false; },
    getVelocity() { return this.vel; }, getViewDirection() { return this._dir ?? { x: 0, y: 0, z: 1 }; }, getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.6, z: this.location.z }; },
    getRotation: () => ({ x: 0, y: 0 }), addEffect: noop, removeEffect: noop, setOnFire: noop, playSound: noop, getDynamicProperty: noop, setDynamicProperty: noop, getProperty: () => 0, setProperty: noop,
    sendMessage(m) { this.msgs.push(String(m)); }, runCommand: noop, triggerEvent: noop, isSneaking: false, isOnGround: true,
    onScreenDisplay: { setActionBar(m) { e.msgs.push("AB:" + m); }, setTitle: noop },
  });
  return safe(e);
}
const caster = ent("minecraft:player", 0.5, 0.5, { id: "-1", label: "dono", tags: ["etheria_team_azul"] });
SIM.players.push(caster);
const { getData } = await import("./scripts/core/db.js");
const d = getData(caster); d.mana = 1e6; d.level = 30; d.settings.fx = "high";
const { execFor } = await import("./scripts/systems/skills.js");
await import("./scripts/systems/skillkinds.js");
const { SKILLS } = await import("./scripts/data/skills.js");
const { dealDamage, hurtReduction } = await import("./scripts/systems/combat.js");
const { getStats } = await import("./scripts/systems/stats.js");
const B = await import("./scripts/systems/barrier.js");
B.startBarrierWorld();
const S = getStats(caster);
const cast = (id) => execFor(SKILLS[id])(caster, SKILLS[id], S, d);
const own = () => B.activeBarriers().filter((b) => b.ownerId === caster.id);
const R = []; let fails = 0;
const ok = (name, cond, info = "") => { R.push([cond ? "OK " : "FALHOU", name, info]); if (!cond) fails++; };
const reset = (list) => { B.clearBarriers(); ENTS = [caster, ...list]; caster.location = { x: 0.5, y: 64, z: 0.5 }; caster._dir = { x: 0, y: 0, z: 1 }; };
const dxz = (e, b) => Math.hypot(e.location.x - b.c.x, e.location.z - b.c.z);
const t0 = performance.now();

// 1) DOMO: zumbi dentro é expulso, zumbi encostando é empurrado; aliados/pet/vaca/dono ficam
{
  const zin = ent("minecraft:zombie", 2.5, 1.5, { label: "zumbi dentro" }), zedge = ent("minecraft:zombie", 0.5, 5.6, { label: "zumbi na casca" });
  const ally = ent("minecraft:player", -1.5, 0.5, { label: "aliado", tags: ["etheria_team_azul"] }), pet = ent("minecraft:wolf", 1.5, -1.5, { owner: "-1" }), cow = ent("minecraft:cow", -2, -2);
  const foe = ent("minecraft:player", 0.5, -2.5, { label: "inimigo pvp", tags: ["etheria_team_verm"] });
  reset([zin, zedge, ally, pet, cow, foe]);
  const r = cast("multi_barrier"), b = own()[0];
  ok("multi_barrier abre domo", r === true && b?.shape === "dome", `R=${b?.R} vida=${Math.round(b?.max)}`);
  SIM.step(8);
  ok("zumbi de dentro foi expulso", dxz(zin, b) >= b.R, `dist=${dxz(zin, b).toFixed(2)} tp=${zin.tp}`);
  ok("zumbi na casca empurrado", zedge.kb > 0 && dxz(zedge, b) >= b.R, `kb=${zedge.kb}`);
  ok("jogador inimigo (PvP) expulso", dxz(foe, b) >= b.R);
  ok("aliado/pet/vaca/dono não afetados", [ally, pet, cow, caster].every((e) => e.kb === 0 && e.tp === 0));
  ok("contato tira vida da barreira", b.hp < b.max, `${b.hp.toFixed(1)}/${b.max.toFixed(1)}`);
}
// 2) PROJÉTEIS: flecha inimiga entrando some; flecha do aliado saindo passa
{
  const sk = ent("minecraft:skeleton", 0.5, 14), ally = ent("minecraft:player", 1, 1, { tags: ["etheria_team_azul"] });
  const arrow = ent("minecraft:arrow", 0.5, 6.2, { shooter: sk, vel: { x: 0, y: 0, z: -2.5 } });
  const fire = ent("minecraft:fireball", 7, 0.5, { shooter: undefined, vel: { x: -1, y: 0, z: 0 } });
  const mine = ent("minecraft:arrow", 1, 2, { shooter: ally, vel: { x: 0, y: 0, z: 2.5 } });
  reset([sk, ally, arrow, fire, mine]);
  cast("lunar_barrier"); const b = own()[0], hp0 = b.hp;
  SIM.step(4);
  ok("flecha inimiga removida", !arrow.isValid);
  ok("bola de fogo removida", !fire.isValid);
  ok("flecha do aliado passa", mine.isValid);
  ok("projéteis tiram vida", b.hp < hp0, `${hp0.toFixed(1)} -> ${b.hp.toFixed(1)}`);
}
// 3) DANO DESVIADO + QUEBRA: habilidade de inimigo num aliado dentro vai para a barreira; ao zerar estilhaça e avisa o dono
{
  const ally = ent("minecraft:player", 1.5, 1.5, { tags: ["etheria_team_azul"] }), foe = ent("minecraft:player", 0.5, 12, { tags: ["etheria_team_verm"] });
  reset([ally, foe]);
  cast("divine_shield"); const b = own()[0], max = b.max;
  const got = dealDamage(foe, ally, 10);
  ok("dano em quem está dentro vai para a barreira", got === 0 && ally.dmg === 0 && Math.abs(b.hp - (max - 10)) < 0.01, `vida ${b.hp.toFixed(1)}/${max.toFixed(1)}`);
  const own0 = dealDamage(caster, ally, 5);
  ok("aliado atacando aliado não gasta a barreira", Math.abs(b.hp - (max - 10)) < 0.01, `ret=${own0}`);
  const left = dealDamage(foe, ally, max * 2);
  ok("barreira quebra e o resto passa", !B.activeBarriers().includes(b) && Math.abs(left - (max * 2 - (max - 10))) < 0.01 && ally.dmg > 0, `sobrou=${left.toFixed(1)}`);
  ok("mensagem 'Barreira quebrada'", caster.msgs.some((m) => /Barreira quebrada/.test(m)));
  // golpe vanilla (entityHurt) num jogador protegido: cura de volta e gasta a barreira
  cast("divine_shield"); const b2 = own()[0];
  const zomb = ent("minecraft:zombie", 0.5, 7); ENTS.push(zomb);
  const h = ally.getComponent("minecraft:health"); h.currentValue = 14;
  for (const cb of SUBS.entityHurt ?? []) cb({ hurtEntity: ally, damage: 6, damageSource: { cause: "entityAttack", damagingEntity: zomb } });
  h.currentValue += 6 * hurtReduction(ally, "entityAttack");   // a parte que o onHurt de combat.js devolve no jogo
  ok("golpe vanilla de fora é devolvido sem curar a mais (entityHurt + defesa)", Math.abs(h.currentValue - 20) < 1e-6 && b2.hp < b2.max, `vida jogador=${h.currentValue.toFixed(3)} barreira=${b2.hp.toFixed(1)}`);
  // com a Barreira passiva (cargas) ativa, as cargas anulam o golpe: a barreira real não cura de novo nem perde vida
  const dA = getData(ally); dA.unlockedSkills = [...(dA.unlockedSkills ?? []), "barrier"]; dA.barrier = { charges: 7, brokenAt: 0, regenAt: 0 };
  const hp2 = b2.hp; h.currentValue = 14;
  for (const cb of SUBS.entityHurt ?? []) cb({ hurtEntity: ally, damage: 6, damageSource: { cause: "entityAttack", damagingEntity: zomb } });
  ok("não soma com as cargas da Barreira passiva", b2.hp === hp2 && h.currentValue === 14, `barreira ${hp2.toFixed(1)} -> ${b2.hp.toFixed(1)}`);
}
// 4) MURALHA: zumbi na frente que tenta cruzar volta; zumbi atrás (do lado do dono) e fora da largura não é afetado
{
  const z = ent("minecraft:zombie", 0.5, 5.2, { label: "zumbi frente" }), side = ent("minecraft:zombie", 9, 3.5, { label: "fora da largura" });
  reset([z, side]);
  cast("holy_wall"); const b = own()[0];
  ok("holy_wall abre muralha", b?.shape === "wall" && b.W === 7, `centro z=${b?.c.z}`);
  SIM.step(2);                      // registra o lado (frente)
  z.location = { x: 0.5, y: 64, z: 3.2 };   // atravessou para trás da muralha (centro em z=3.5)
  SIM.step(2);
  ok("zumbi que cruzou a muralha volta para a frente", z.location.z > b.c.z && z.tp > 0, `z=${z.location.z.toFixed(2)}`);
  ok("fora da largura não é afetado", side.kb === 0);
  const arrow = ent("minecraft:arrow", 0.5, 6, { shooter: z, vel: { x: 0, y: 0, z: -2.5 } }); ENTS.push(arrow);
  SIM.step(2);
  ok("flecha atravessando a muralha some", !arrow.isValid);
  const ally = ent("minecraft:player", 0.5, 1, { tags: ["etheria_team_azul"] }); ENTS.push(ally);
  ok("dano de fora em quem está atrás da muralha é absorvido", dealDamage(z, ally, 4) === 0);
}
// 4b) domo no ar (chefe voando): quem está bem abaixo da base não é puxado para cima; morador da cidade não é empurrado
{
  const drag = ent("etheria:michael", 0.5, 0.5), pl = ent("minecraft:player", 2, 1.5, { label: "embaixo" }), res = ent("minecraft:zombie", -1.5, 0.5, { tags: ["etheria_resident"] });
  reset([drag, pl, res]); drag.location = { x: 0.5, y: 72, z: 0.5 };
  B.openBarrier(drag, { shape: "dome", radius: 6.5, sec: 5, follow: true, id: "air_wall" });
  SIM.step(6);
  ok("domo voando não teleporta quem está 8 blocos abaixo", pl.tp === 0 && pl.location.y === 64, `tp=${pl.tp} y=${pl.location.y}`);
  B.clearBarriers(); reset([res]);
  cast("divine_shield"); SIM.step(6);
  ok("morador (etheria_resident) não é empurrado", res.kb === 0 && res.tp === 0);
}
// 4c) Domo de Proteção passivo: quando a barreira real quebra, a casca antiga e o contador do HUD somem
{
  reset([]);
  const DP = await import("./scripts/systems/domepassive.js");
  DP.openDome(caster); const b = own()[0];
  ok("domo passivo abre barreira real que acompanha", b?.follow === true && b.dome === true && DP.domeActive(caster));
  dealDamage(ent("minecraft:zombie", 0.5, 9), caster, b.max + 5);
  ok("domo passivo quebrado limpa a casca/HUD", !own().length && !DP.domeActive(caster));
}
// 5) DURAÇÃO, LIMITE POR JOGADOR E GLOBAL
{
  reset([]);
  cast("divine_shield"); cast("storm_wall");
  ok("limite 1 por jogador (a nova substitui)", own().length === 1 && own()[0].shape === "wall");
  const b = own()[0]; SIM.step(12 * 20 + 4);
  ok("expira pela duração", !B.activeBarriers().includes(b));
  const mobs = []; for (let i = 0; i < 40; i++) mobs.push(ent("etheria:holy_knight", i * 20, 50));
  ENTS = [caster, ...mobs]; let opened = 0;
  for (const m of mobs) if (typeof B.openBarrier(m, { shape: "dome", radius: 4, sec: 5 }) === "object") opened++;
  ok("teto global (24)", B.activeBarriers().length === 24 && opened === 24, `abertas=${opened}`);
  SIM.step(5 * 20 + 4);
  ok("todas expiram e o laço para", B.activeBarriers().length === 0);
}
// 6) barreira de chefe (mob): jogador é empurrado para fora
{
  const boss = ent("etheria:michael", 0.5, 20), pl = ent("minecraft:player", 2, 21);
  reset([boss, pl]);
  B.openBarrier(boss, { shape: "dome", radius: 5.5, sec: 8, id: "holy_barrier" });
  SIM.step(6);
  ok("domo de chefe expulsa o jogador", Math.hypot(pl.location.x - 0.5, pl.location.z - 20) >= 5.5);
  ok("habilidade do jogador no chefe dentro do domo é absorvida", dealDamage(pl, boss, 8) === 0);
  B.clearBarriers();
}
const ms = performance.now() - t0, st = B.barrierStats;
for (const [s, n, i] of R) console.log(`${s} ${n}${i ? "  (" + i + ")" : ""}`);
const errs = [...new Set(SIM.LOG)];
console.log(`varreduras=${st.scans} entidades/varredura=${(st.ents / Math.max(1, st.scans)).toFixed(1)} empurrões=${st.pushed} projéteis=${st.projectiles} absorvido=${Math.round(st.absorbed)} quebras=${st.broken} expiradas=${st.expired} spawnParticle=${PARTS} tempo=${ms.toFixed(0)}ms`);
console.log(`testes: ${R.length - fails}/${R.length} | erros: ${errs.length}`);
for (const e of errs.slice(0, 8)) console.log("  ERRO " + e);
process.exit(fails || errs.length ? 1 : 0);
