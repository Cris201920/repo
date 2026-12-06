// Teste de ACERTO (regressão de "os ataques passam reto"): um jogador falso lança área, hitscan (mira exata e ajuda de mira), projétil em
// área, feixe, cone, corrente, magia em fases (golpe adiado) e golpe de espada infundida contra um zoológico de alvos (zumbi, vaca, peixe,
// morcego, aldeão, golem, gato, dragão grande, jogador inimigo, jogador inimigo no criativo) e verifica que TODOS são atingidos, e que
// aliados (equipe, pet do próprio jogador, invocação com etheria_ally, NPC, suporte de armadura, item, visual vfx, espectador, etheria_nopvp)
// NÃO são. Caixas de acerto "reais" do teste: tabela própria abaixo (vanilla) + data/hitboxes.gen.js (mobs do addon).
// Uso (de LegacyOfEtheria/): node tools/sim/hitsim.mjs [--old <commit>]   (--old: roda contra combat/skills/skillkinds/infusion/trident daquele commit)
// Não é o jogo: só a lógica de seleção de alvos/dano dos scripts com entidades falsas, chão plano em y=64 e campo aberto.
import { cpSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const OLD = arg("--old");
if (OLD) { const { execSync } = await import("node:child_process"); for (const f of ["systems/combat.js", "systems/skills.js", "systems/skillkinds.js", "systems/infusion.js", "systems/trident.js", "systems/superflight.js"]) writeFileSync(join(here, "scripts", f), execSync(`git show ${OLD}:LegacyOfEtheria/LegacyOfEtheria_BP/scripts/${f}`, { cwd: here })); }
const { SIM, Player, world } = await import("./mock.js");
const { HITBOX } = await import("./scripts/data/hitboxes.gen.js");

// ------------------------------------------------------------ mundo falso
const SIZE = { "minecraft:player": [0.6, 1.8], "minecraft:zombie": [0.6, 1.9], "minecraft:cow": [0.9, 1.3], "minecraft:cod": [0.5, 0.3], "minecraft:bat": [0.5, 0.9],
  "minecraft:villager_v2": [0.6, 1.9], "minecraft:iron_golem": [1.4, 2.9], "minecraft:cat": [0.6, 0.7], "minecraft:wolf": [0.6, 0.8], "minecraft:armor_stand": [0.5, 1.975],
  "minecraft:item": [0.25, 0.25], "minecraft:ender_dragon": [16, 8], "minecraft:skeleton": [0.6, 1.99] };
const sizeOf = (t) => HITBOX[t] ?? SIZE[t] ?? [0.6, 1.8];
let ENTS = [];
const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
const GROUND = 64;
function rayBox(from, dir, e, max) {   // slab: distância de entrada no AABB do corpo
  const [w, h] = sizeOf(e.typeId).map((v, i) => v * (e._scale ?? 1)), l = e.location;
  const lo = [l.x - w / 2, l.y, l.z - w / 2], hi = [l.x + w / 2, l.y + h, l.z + w / 2], o = [from.x, from.y, from.z], d = [dir.x, dir.y, dir.z];
  let t0 = 0, t1 = max;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i]; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null;
  }
  return t0;
}
function groundHit(from, dir, max) { if (dir.y >= -1e-6) return undefined; const t = (from.y - GROUND) / -dir.y; if (t > max) return undefined; const p = { x: from.x + dir.x * t, y: GROUND, z: from.z + dir.z * t }; return { block: { location: { x: Math.floor(p.x), y: GROUND - 1, z: Math.floor(p.z) }, typeId: "minecraft:grass" }, faceLocation: { x: p.x - Math.floor(p.x), y: 1, z: p.z - Math.floor(p.z) } }; }
const dim = safe({
  id: "minecraft:overworld",
  getEntities(q = {}) {
    return ENTS.filter((e) => e.isValid && (!q.type || e.typeId === q.type) && (!q.location || Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= (q.maxDistance ?? 1e9))
      && (!q.tags || q.tags.every((t) => e._tags.includes(t))));
  },
  getPlayers(q = {}) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); },
  getEntitiesFromRay(from, dir, o = {}) {
    const max = o.maxDistance ?? 64, wall = groundHit(from, dir, max), wd = wall ? Math.hypot(wall.block.location.x + wall.faceLocation.x - from.x, GROUND - from.y, wall.block.location.z + wall.faceLocation.z - from.z) : max;
    return ENTS.filter((e) => e.isValid).map((e) => ({ entity: e, distance: rayBox(from, dir, e, max) })).filter((h) => h.distance !== null && h.distance <= wd).sort((a, b) => a.distance - b.distance);
  },
  getBlockFromRay(from, dir, o = {}) { return groundHit(from, dir, o.maxDistance ?? 64); },
  getBlock: () => safe({ isAir: true, isLiquid: false, typeId: "minecraft:air" }), spawnParticle: noop, spawnEntity: () => safe({ isValid: false }),
});
let NID = 100;
function ent(typeId, x, y, z, o = {}) {
  const [w, h] = sizeOf(typeId);
  const isP = typeId === "minecraft:player";
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, {
    id: String(o.id ?? NID++), typeId, name: o.name ?? typeId.split(":")[1], isValid: true, dimension: dim, location: { x, y, z }, _tags: o.tags ?? [], _scale: o.scale, hits: 0, dmg: 0, label: o.label ?? typeId.split(":")[1],
    getHeadLocation() { return { x: this.location.x, y: this.location.y + h * (this._scale ?? 1) * 0.85, z: this.location.z }; },
    getComponent(n) {
      if (n === "minecraft:health") return o.noHealth ? undefined : { currentValue: 20, effectiveMax: 20, setCurrentValue: noop };
      if (n === "minecraft:tameable" && o.owner) return { tamedToPlayerId: o.owner };
      if (n === "minecraft:scale" && o.scale) return { value: o.scale };
      if (n === "minecraft:riding" && o.ridingOn) return { entityRidingOn: o.ridingOn };
      return undefined;
    },
    hasTag(t) { return this._tags.includes(t); }, getTags() { return [...this._tags]; }, addTag(t) { this._tags.push(t); }, removeTag(t) { this._tags = this._tags.filter((x) => x !== t); },
    matches(q) { return !o.noHealth && !!q; }, getGameMode() { return o.mode ?? "survival"; },
    applyDamage(a) { this.hits++; this.dmg += a; return true; }, applyKnockback: noop, addEffect: noop, setOnFire: noop, clearVelocity: noop, teleport: noop,
    getViewDirection() { return this._dir ?? { x: 0, y: 0, z: 1 }; }, getRotation: () => ({ x: 0, y: 0 }), getVelocity: () => ({ x: 0, y: 0, z: 0 }),
    getDynamicProperty: noop, setDynamicProperty: noop, getProperty: () => 0, setProperty: noop, playSound: noop, sendMessage: noop, runCommand: noop, triggerEvent: noop, isSneaking: false, isOnGround: true,
    onScreenDisplay: { setActionBar: noop, setTitle: noop },
    getEntitiesFromViewDirection(q = {}) { return dim.getEntitiesFromRay(this.getHeadLocation(), this.getViewDirection(), q).filter((r) => r.entity !== this); },
    getBlockFromViewDirection(q = {}) { return dim.getBlockFromRay(this.getHeadLocation(), this.getViewDirection(), q); },
  });
  e.want = o.want; return safe(e);
}
const caster = ent("minecraft:player", 0.5, GROUND, 0.5, { id: "-1", name: "Caster", label: "conjurador", tags: ["etheria_team_azul"], want: false });
SIM.players.push(caster);
const { getData } = await import("./scripts/core/db.js");
const d = getData(caster); d.mana = 1e6; d.maxMana = 1e6; d.stamina = 1e6; d.settings.fx = "low";
const { execFor, castSkill } = await import("./scripts/systems/skills.js");
const { SKILLS } = await import("./scripts/data/skills.js");
const { isValidTarget, dealDamage } = await import("./scripts/systems/combat.js");
const { infusedHit, INFUSIONS } = await import("./scripts/systems/infusion.js");
const { getStats } = await import("./scripts/systems/stats.js");
const S = getStats(caster);

// zoológico: { tipo, opções }. want=true -> deve ser atingido
const ZOO = () => [
  ["minecraft:zombie", { want: true }], ["minecraft:cow", { want: true }], ["minecraft:cod", { want: true, dy: 0.05, label: "peixe" }], ["minecraft:bat", { want: true, dy: 2.2, label: "morcego" }],
  ["minecraft:villager_v2", { want: true, label: "aldeão" }], ["minecraft:iron_golem", { want: true, label: "golem" }], ["minecraft:cat", { want: true, label: "gato" }],
  ["minecraft:player", { want: true, label: "jogador inimigo", tags: ["etheria_team_verm"] }], ["minecraft:player", { want: true, label: "jogador criativo", mode: "creative" }],
  ["minecraft:player", { want: false, label: "jogador da equipe", tags: ["etheria_team_azul"] }], ["minecraft:player", { want: false, label: "espectador", mode: "spectator" }],
  ["minecraft:player", { want: false, label: "jogador nopvp", tags: ["etheria_nopvp"] }], ["minecraft:wolf", { want: false, label: "pet do conjurador", owner: "-1" }],
  ["minecraft:skeleton", { want: false, label: "invocação aliada", tags: ["etheria_ally"] }], ["etheria:npc_ferreiro", { want: false, label: "npc" }],
  ["minecraft:armor_stand", { want: false, noHealth: true, label: "suporte de armadura" }], ["minecraft:item", { want: false, noHealth: true, label: "item" }],
  ["etheria:vfx_orb", { want: false, label: "visual vfx" }],
];
const DRAGON = "etheria:void_dragon";   // 6 x 5 (data/hitboxes.gen.js)
const results = []; let fails = 0;
function check(name, list) {
  const bad = list.filter((e) => (e.hits > 0) !== !!e.want);
  const okHit = list.filter((e) => e.want && e.hits > 0).length, need = list.filter((e) => e.want).length, wrong = list.filter((e) => !e.want && e.hits > 0).length;
  results.push({ name, okHit, need, wrong, bad: bad.map((e) => `${e.label}${e.want ? " (passou reto)" : " (aliado atingido)"}`) });
  if (bad.length) fails++;
}
const reset = (list) => { ENTS = [caster, ...list]; for (const e of list) { e.hits = 0; e.dmg = 0; } SIM.step(1); };
const aimAt = (p) => { const h = caster.getHeadLocation(), v = { x: p.x - h.x, y: p.y - h.y, z: p.z - h.z }, l = Math.hypot(v.x, v.y, v.z); caster._dir = { x: v.x / l, y: v.y / l, z: v.z / l }; };
const sk = (kind, exec, id = "hit_" + kind) => ({ id, name: id, element: "arcane", type: "active", cat: "Magia", exec: { kind, power: 1, stat: "intelligence", ...exec } });
const run = (s) => { const f = execFor(s); return f(caster, s, S, d); };

// 1) ÁREA ao redor (aoe_self r=6): zoológico em anel a 4 blocos + dragão grande com os pés a 8,5 (corpo a 5,5)
{
  const z = ZOO().map(([t, o], i) => { const a = (i / 18) * Math.PI * 2; return ent(t, 0.5 + Math.cos(a) * 4, GROUND + (o.dy ?? 0), 0.5 + Math.sin(a) * 4, o); });
  const dr = ent(DRAGON, 0.5 - 8.5, GROUND, 0.5, { want: true, label: "dragão grande" });
  const all = [...z, dr]; reset(all); caster._dir = { x: 0, y: 0, z: 1 };
  run(sk("aoe_self", { radius: 6 })); check("área (aoe_self r6)", all);
}
// 2) ÁREA no alvo (target_aoe r=5 mirando o chão a 12 blocos): zoológico em volta do ponto; dragão com pés a 7 do ponto
{
  const c = { x: 0.5, y: GROUND, z: 12.5 };
  const z = ZOO().map(([t, o], i) => { const a = (i / 18) * Math.PI * 2; return ent(t, c.x + Math.cos(a) * 2.5, GROUND + (o.dy ?? 0), c.z + Math.sin(a) * 2.5, o); });
  const dr = ent(DRAGON, c.x + 7.2, GROUND, c.z, { want: true, label: "dragão grande" });
  const all = [...z, dr]; reset(all); aimAt(c);
  run(sk("target_aoe", { range: 24, radius: 5 })); check("área no alvo (target_aoe r5)", all);
}
// 3) HITSCAN exato e com ajuda de mira: cada alvo sozinho a 10 blocos, mirando o centro (exato) e 0,6 bloco ao lado (ajuda)
for (const off of [0, 0.6]) {
  const per = [];
  for (const [t, o] of [...ZOO(), [DRAGON, { want: true, label: "dragão grande (mira no corpo alto)" }]]) {
    const e = ent(t, 6.5, GROUND + (o.dy ?? 0), 8.5, o); reset([e]);
    const [w, h] = sizeOf(t); aimAt({ x: e.location.x + off, y: e.location.y + h / 2 + (t === DRAGON ? 1.5 : 0), z: e.location.z });
    run(sk("projectile", { range: 28, radius: 0 })); per.push(e);
  }
  check(off ? "hitscan c/ ajuda de mira (0,6 ao lado)" : "hitscan exato (projétil sem área)", per);
}
// 4) aliado/item NA FRENTE do inimigo na mesma linha: o tiro não pode "parar" no aliado
{
  const ally = ent("minecraft:wolf", 0.5, GROUND, 4.5, { want: false, label: "pet na frente", owner: "-1" }), st = ent("minecraft:armor_stand", 0.5, GROUND, 6.5, { want: false, noHealth: true, label: "suporte na frente" });
  const foe = ent("minecraft:zombie", 0.5, GROUND, 10.5, { want: true, label: "zumbi atrás" }); reset([ally, st, foe]); aimAt({ x: 0.5, y: GROUND + 0.6, z: 10.5 });
  run(sk("projectile", { range: 28, radius: 0 })); check("hitscan atrás de aliado/suporte", [ally, st, foe]);
}
// 5) PROJÉTIL com área (radius 2.4) no alvo mirado: inimigos colados no alvo
{
  const tgt = ent("minecraft:zombie", 0.5, GROUND, 14.5, { want: true }); const z = ZOO().map(([t, o], i) => { const a = (i / 18) * Math.PI * 2; return ent(t, 0.5 + Math.cos(a) * 1.6, GROUND + (o.dy ?? 0) * 0.3, 14.5 + Math.sin(a) * 1.6, o); });
  const all = [tgt, ...z]; reset(all); aimAt({ x: 0.5, y: GROUND + 1, z: 14.5 });
  run(sk("projectile", { range: 28, radius: 2.4 })); check("projétil em área (r2.4)", all);
}
// 6) FEIXE perfurante (largura 1): fila de alvos com desvio lateral/vertical + dragão com os pés 3 blocos abaixo da linha
{
  const z = ZOO().map(([t, o], i) => ent(t, 0.5 + ((i % 3) - 1) * 0.9, GROUND + (o.dy ?? 0), 3.5 + i * 1.2, o));
  const dr = ent(DRAGON, 0.5, GROUND - 3, 28, { want: true, label: "dragão grande (pés abaixo)" });
  const all = [...z, dr]; reset(all); caster._dir = { x: 0, y: 0, z: 1 };
  run(sk("beam", { range: 32, width: 1, pierce: true })); check("feixe perfurante", all);
}
// 7) CONE (90°, 6 blocos): alvos na frente; peixe colado de lado; dragão de lado com o corpo dentro do cone
{
  const z = ZOO().map(([t, o], i) => { const a = Math.PI / 2 + ((i / 17) - 0.5) * 1.3; return ent(t, 0.5 + Math.cos(a) * 3.5, GROUND + (o.dy ?? 0) * 0.5, 0.5 + Math.sin(a) * 3.5, o); });
  const fish = ent("minecraft:cod", 1.2, GROUND, 0.6, { want: true, label: "peixe colado de lado" });
  const dr = ent(DRAGON, 6.5, GROUND, 4.5, { want: true, label: "dragão grande de lado" });
  const all = [...z, fish, dr]; reset(all); caster._dir = { x: 0, y: 0, z: 1 };
  run(sk("cone", { range: 6, angle: 90 })); check("cone (90°, 6)", all);
}
// 8) CORRENTE (4 saltos): aldeão mirado, depois gato, golem e jogador inimigo; pet e equipe no meio não contam
{
  const a = ent("minecraft:villager_v2", 0.5, GROUND, 8.5, { want: true, label: "aldeão" }), b = ent("minecraft:cat", 3.5, GROUND, 10.5, { want: true, label: "gato" });
  const c = ent("minecraft:iron_golem", 6.5, GROUND, 12.5, { want: true, label: "golem" }), p = ent("minecraft:player", 9.5, GROUND, 14.5, { want: true, label: "jogador inimigo" });
  const pet = ent("minecraft:wolf", 2, GROUND, 9.5, { want: false, label: "pet", owner: "-1" }), mate = ent("minecraft:player", 5, GROUND, 11.5, { want: false, label: "jogador da equipe", tags: ["etheria_team_azul"] });
  const all = [a, b, c, p, pet, mate]; reset(all); aimAt({ x: 0.5, y: GROUND + 1, z: 8.5 });
  run(sk("chain", { range: 24, jumps: 4, jumpRange: 7.5 })); check("corrente (4 saltos)", all);
}
// 9) MAGIA EM FASES (golpe adiado, chega depois): alvo some no trajeto e um aldeão entra no ponto -> o aldeão leva o golpe
{
  const id = Object.keys(SKILLS).find((k) => SKILLS[k].exec?.kind === "target_aoe" && SKILLS[k].type === "active");
  d.unlockedSkills.includes(id) || d.unlockedSkills.push(id); d.cooldowns = {}; d.mana = 1e6;
  const z = ZOO().map(([t, o], i) => { const a = (i / 18) * Math.PI * 2; return ent(t, 0.5 + Math.cos(a) * 2, GROUND + (o.dy ?? 0) * 0.3, 12.5 + Math.sin(a) * 2, o); });
  const runner = ent("minecraft:zombie", 0.5, GROUND, 12.5, { want: false, label: "zumbi que sumiu" }), late = ent("minecraft:villager_v2", 0.5, GROUND, 12.5, { want: true, label: "aldeão no ponto do impacto" });
  late.isValid = false;
  const all = [...z, runner]; reset([...all, late]); aimAt({ x: 0.5, y: GROUND, z: 12.5 });
  const r = castSkill(caster, id, { free: true });
  for (let t = 0; t < 200; t++) { SIM.step(1); if (runner.isValid && !runner.hits && t > 2) { runner.isValid = false; late.isValid = true; } }
  check(`magia em fases ${id} (${r.staged ? "adiada" : "instantânea"}) + reseleção`, [...z, late]);
}
// 10) GOLPE DE ESPADA INFUNDIDA (onda: acerta em volta do alvo do golpe)
{
  const iid = Object.keys(INFUSIONS).find((k) => INFUSIONS[k].effect === "wave") ?? Object.keys(INFUSIONS).find((k) => INFUSIONS[k].effect === "quake");
  const tgt = ent("minecraft:zombie", 0.5, GROUND, 2.5, { want: true, label: "zumbi golpeado" });
  const near = [["minecraft:villager_v2", { want: true, label: "aldeão" }], ["minecraft:cat", { want: true, label: "gato" }], ["minecraft:player", { want: true, label: "jogador inimigo" }],
    ["minecraft:cow", { want: true, label: "vaca" }], ["minecraft:wolf", { want: false, label: "pet", owner: "-1" }], ["minecraft:armor_stand", { want: false, noHealth: true, label: "suporte" }],
    ["minecraft:player", { want: false, label: "jogador da equipe", tags: ["etheria_team_azul"] }]].map(([t, o], i) => { const a = (i / 7) * Math.PI * 2; return ent(t, 0.5 + Math.cos(a) * 1.4, GROUND, 2.5 + Math.sin(a) * 1.4, o); });
  const all = [tgt, ...near]; reset(all); d.mana = 1e6;
  const item = { getDynamicProperty: () => iid, getLore: () => [] };
  const before = tgt.hits; dealDamage(caster, tgt, 5);   // golpe normal
  infusedHit(caster, tgt, 5, item, dealDamage, isValidTarget);
  check(`espada infundida (${iid}, ${INFUSIONS[iid]?.effect})`, all.filter((e) => e !== tgt || before === 0));
}
// 11) filtro direto (isValidTarget) para todo o zoológico
{
  const z = ZOO().map(([t, o]) => ent(t, 3, GROUND, 3, o)); reset(z);
  for (const e of z) if (isValidTarget(e, caster)) e.hits = 1;
  check("isValidTarget (filtro)", z);
}

const errs = [...new Set(SIM.LOG)];
console.log(`hitsim ${OLD ? "(ANTES: " + OLD + ")" : "(atual)"} — cenários: ${results.length}`);
for (const r of results) console.log(`${r.bad.length ? "FALHA" : "ok   "} ${r.name.padEnd(48)} atingidos ${r.okHit}/${r.need}  aliados atingidos ${r.wrong}${r.bad.length ? "\n        " + r.bad.join(", ") : ""}`);
for (const e of errs.slice(0, 8)) console.log("  ERRO " + e);
console.log(`resultado: ${fails ? fails + " cenário(s) com falha" : "todos os alvos atingidos, nenhum aliado"} | erros: ${errs.length}`);
process.exit(fails || errs.length ? 1 : 0);
