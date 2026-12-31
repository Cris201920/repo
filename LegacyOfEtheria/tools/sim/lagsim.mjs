// tools/sim/lagsim.mjs - CUSTO POR TICK do addon inteiro: carrega main.js com N jogadores e muitos mobs num mundo plano e conta as chamadas à API do jogo
// (a parte cara do script no celular), por arquivo que registrou o laço. Os pesos (µs) são ESTIMATIVAS relativas para comparar sistemas e versões;
// não é medição no aparelho. Uso: node tools/sim/lagsim.mjs [--bp <BP>] [--players 4] [--mobs 60] [--ticks 1200] [--top 25] [--json]
import { register } from "node:module";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), ROOT = join(here, "../.."), argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BP = arg("--bp", join(ROOT, "LegacyOfEtheria_BP")), NP = +arg("--players", 4), NM = +arg("--mobs", 60), TICKS = +arg("--ticks", 1200), TOP = +arg("--top", 25);
const srv = pathToFileURL(join(here, "node_modules/@minecraft/server/index.js")).href, ui = pathToFileURL(join(here, "node_modules/@minecraft/server-ui/index.js")).href;
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { if (s === "@minecraft/server") return n(${JSON.stringify(srv)}, c); if (s === "@minecraft/server-ui") return n(${JSON.stringify(ui)}, c); return n(s, c); }`));
const { SIM, world, system } = await import(srv);

// ---- custo estimado por chamada (µs, celular médio) e contagem por arquivo
const COST = { getEntities: 60, entityHit: 4, getPlayers: 14, getAllPlayers: 6, runCommand: 90, spawnParticle: 14, getBlock: 6, getTopmostBlock: 12, ray: 70, comp: 4, prop: 2, tag: 3, dyn: 5, dynSet: 20, ui: 18, sound: 10, impulse: 8, effect: 12, anim: 15, setProp: 6, spawn: 120, teleport: 25, structGet: 400 };
let cur = "?"; const R = new Map(), K = new Map(); let tickCost = 0;
const hit = (k, n = 1) => { const c = COST[k] * n; tickCost += c; let r = R.get(cur); if (!r) R.set(cur, r = { us: 0, n: {} }); r.us += c; r.n[k] = (r.n[k] ?? 0) + n; K.set(k, (K.get(k) ?? 0) + n); };
const site = () => { const s = new Error().stack.split("\n").find((l) => /\/(systems|core|data)\/|main\.js/.test(l) && !/mock\.js|lagsim/.test(l)); return s?.match(/scripts\/(.+?\.js):(\d+)/)?.slice(1, 3) ?? ["?", 0]; };
const wrap = (cb, [f, l]) => () => { const p = cur; cur = f; try { cb(); } finally { cur = p; } };
const rI = system.runInterval, rT = system.runTimeout, T = SIM.T;
Object.assign(system, {});
const orig = { push: Array.prototype.push };
T.intervals.push = function (o) { const s = site(); o.cb = wrap(o.cb, s); return orig.push.call(this, o); };
T.timeouts.push = function (o) { const s = site(), f = s[0] === "?" ? cur : s[0]; o.cb = wrap(o.cb, [f]); return orig.push.call(this, o); };

// ---- mundo plano
const V = (x, y, z) => ({ x, y, z }), dims = {}, ents = [], dyn = new Map(), AIR = {}, wild = () => { const f = () => wild(); return new Proxy(f, { get: (t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : wild()), apply: () => wild() }); };
const block = (d, x, y, z) => { const g = y <= 63, t = g ? "minecraft:grass_block" : "minecraft:air"; return { typeId: t, location: V(x, y, z), x, y, z, isAir: !g, isLiquid: false, isSolid: g, isValid: true, dimension: d, hasTag: () => false, permutation: { type: { id: t }, getState: () => undefined }, getComponent: () => undefined, above: () => block(d, x, y + 1, z), below: () => block(d, x, y - 1, z), setType() {}, setPermutation() {} }; };
const mkDim = (id) => new Proxy({
  id, heightRange: { min: -64, max: 320 },
  getBlock({ x, y, z }) { hit("getBlock"); return block(this, Math.floor(x), Math.floor(y), Math.floor(z)); }, getTopmostBlock({ x, z }) { hit("getTopmostBlock"); return block(this, Math.floor(x), 63, Math.floor(z)); }, getTopmostBlockHeight() { hit("getTopmostBlock"); return 63; },
  isChunkLoaded: () => true, runCommand() { hit("runCommand"); return { successCount: 1 }; }, spawnParticle() { hit("spawnParticle"); }, playSound() { hit("sound"); }, getBlockFromRay() { hit("ray"); return undefined; }, getEntitiesFromRay() { hit("ray"); return []; }, getWeather: () => "Clear", createExplosion() {},
  spawnItem() { hit("spawn"); return wild(); }, spawnEntity(t, p) { hit("spawn"); const e = mkEnt(String(t), { ...p }, id); ents.push(e); return e; },
  getEntities(q = {}) { hit("getEntities"); const o = [...SIM.players, ...ents].filter((e) => match(e, q, id)); hit("entityHit", o.length); return q.closest ? o.slice(0, q.closest) : o; },
  getPlayers(q = {}) { hit("getPlayers"); return SIM.players.filter((e) => match(e, q, id)); },
}, { get: (t, k) => (k in t ? t[k] : wild()) });
function match(e, q, id) {
  if (!e.isValid || e._dim !== id) return false; const l = e._loc;
  if (q.location && q.maxDistance !== undefined && (l.x - q.location.x) ** 2 + (l.y - q.location.y) ** 2 + (l.z - q.location.z) ** 2 > q.maxDistance ** 2) return false;
  if (q.type && e._type !== (q.type.includes(":") ? q.type : "minecraft:" + q.type)) return false; if (q.excludeTypes?.includes(e._type)) return false;
  if (q.tags && !q.tags.every((t) => e._tags.has(t))) return false; if (q.excludeTags?.some((t) => e._tags.has(t))) return false; if (q.families && !q.families.every((f) => e._fam.has(f))) return false; if (q.excludeFamilies?.some((f) => e._fam.has(f))) return false; return true;
}
let eid = 1;
function mkEnt(type, loc, dim, player) {
  const e = { _type: type, _loc: loc, _dim: dim, _tags: new Set(), _fam: new Set(player ? ["player"] : /etheria/.test(type) ? ["mob", "monster"] : ["mob"]), _hp: 100, _prop: new Map(), _view: V(1, 0, 0) };
  const hp = { get currentValue() { return e._hp; }, effectiveMax: 100, defaultValue: 100, effectiveMin: 0, setCurrentValue(v) { e._hp = v; return true; }, resetToMaxValue() { e._hp = 100; } };
  const cont = { size: 36, emptySlotsCount: 20, getItem: () => undefined, setItem() {}, addItem() {}, getSlot: () => ({ hasItem: () => false, getItem: () => undefined }) };
  const api = {
    id: "e" + eid++, name: player ? "Jogador" + eid : undefined, typeId: type, isValid: true, nameTag: "", isSneaking: false, isOnGround: true, isInWater: false, isSprinting: true, isFlying: false, isGliding: false, isJumping: false, isSwimming: false, selectedSlotIndex: 0, level: 0,
    get location() { hit("prop"); return { ...e._loc }; }, get dimension() { hit("prop"); return dims[e._dim]; },
    getVelocity() { hit("prop"); return V(0.1, 0, 0); }, getViewDirection() { hit("prop"); return { ...e._view }; }, getHeadLocation() { hit("prop"); return V(e._loc.x, e._loc.y + 1.6, e._loc.z); }, getRotation() { hit("prop"); return { x: 0, y: 0 }; }, setRotation() { hit("setProp"); },
    getComponent(n) { hit("comp"); return /health/.test(n) ? hp : /inventory/.test(n) && player ? { container: cont } : /equippable/.test(n) && player ? { getEquipment() { hit("comp"); return undefined; }, setEquipment() {} } : /movement/.test(n) ? { currentValue: 0.1, setCurrentValue() { hit("setProp"); return true; } } : undefined; }, hasComponent: () => false, getComponents: () => [],
    hasTag(t) { hit("tag"); return e._tags.has(t); }, getTags() { hit("tag"); return [...e._tags]; }, addTag(t) { hit("tag"); e._tags.add(t); return true; }, removeTag(t) { hit("tag"); return e._tags.delete(t); },
    getProperty(k) { hit("prop"); return e._prop.get(k); }, setProperty(k, v) { hit("setProp"); e._prop.set(k, v); }, getDynamicProperty(k) { hit("dyn"); return e._prop.get("d" + k); }, setDynamicProperty(k, v) { hit("dynSet"); e._prop.set("d" + k, v); }, getDynamicPropertyIds: () => [],
    applyKnockback() { hit("impulse"); }, applyImpulse() { hit("impulse"); }, clearVelocity() { hit("impulse"); }, applyDamage() { hit("effect"); return true; }, addEffect() { hit("effect"); }, removeEffect() { hit("effect"); }, getEffect() { hit("comp"); return undefined; }, getEffects() { hit("comp"); return []; },
    playAnimation() { hit("anim"); }, triggerEvent() { hit("anim"); }, teleport(l) { hit("teleport"); e._loc = { ...l }; }, tryTeleport() { hit("teleport"); return true; }, runCommand() { hit("runCommand"); return { successCount: 1 }; }, remove() { this.isValid = false; p.isValid = false; }, kill() { p.isValid = false; }, matches: () => true, setOnFire() {}, lookAt() { hit("setProp"); },
    getEntitiesFromViewDirection() { hit("ray"); const m = ents.find((q) => q.isValid && Math.hypot(q._loc.x - e._loc.x, q._loc.z - e._loc.z) < 20); return m ? [{ entity: m, distance: 6 }] : []; }, getBlockFromViewDirection() { hit("ray"); return undefined; }, getBlockStandingOn() { hit("getBlock"); return undefined; },
    ...(player ? { sendMessage() {}, playSound() { hit("sound"); }, spawnParticle() { hit("spawnParticle"); }, getGameMode: () => "survival", getSpawnPoint: () => undefined, getItemCooldown: () => 0, startItemCooldown() {}, inputInfo: { getMovementVector: () => ({ x: 0, y: 1 }), getButtonState: () => "Released", lastInputModeUsed: "Touch" }, inputPermissions: { movementEnabled: true, cameraEnabled: true },
      onScreenDisplay: { setActionBar() { hit("ui"); }, setTitle() { hit("ui"); }, updateSubtitle() { hit("ui"); }, isValid: () => true, hideAllExcept() {}, resetHudElements() {}, setHudVisibility() {} }, camera: { fade() { hit("ui"); }, setCamera() { hit("ui"); }, clear() { hit("ui"); } }, clientSystemInfo: { maxRenderDistance: 8 }, addExperience() {}, getTotalXp: () => 0 } : {}),
  };
  const p = new Proxy(api, { get: (t, k) => (k in t ? t[k] : k in e ? e[k] : k === "then" ? undefined : wild()), set: (t, k, v) => { if (k === "nameTag") hit("setProp"); t[k] = v; return true; }, has: () => true, getPrototypeOf: () => (player ? PlayerProto : Object.prototype) });
  return p;
}
const { Player } = await import(srv); const PlayerProto = Player?.prototype ?? Object.prototype;
for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) dims[d] = mkDim(d);
const subs = new Map(), ev = (g) => new Proxy({}, { get: (_, k) => ({ subscribe(cb, o) { const n = g + "." + String(k); if (!subs.has(n)) subs.set(n, []); const s = site(); subs.get(n).push({ cb, s, o }); return cb; }, unsubscribe() {} }) });
const fire = (n, e) => { for (const { cb, s } of subs.get(n) ?? []) { const p = cur; cur = s[0] + "«" + n.split(".")[1] + "»"; try { cb(e); } catch (x) { SIM.LOG.push(n + " " + x); } cur = p; } };
Object.assign(world, {}); const W = { getDimension: (d) => dims[d.includes(":") ? d : "minecraft:" + d], getAllPlayers: () => { hit("getAllPlayers"); return SIM.players.slice(); }, getPlayers: () => { hit("getAllPlayers"); return SIM.players.slice(); }, getDynamicProperty: (k) => { hit("dyn"); return dyn.get(k); }, setDynamicProperty: (k, v) => { hit("dynSet"); dyn.set(k, v); }, getDynamicPropertyIds: () => [...dyn.keys()], getDefaultSpawnLocation: () => V(0, 64, 0), setDefaultSpawnLocation() {}, getAbsoluteTime: () => T.tick, getTimeOfDay: () => T.tick % 24000, getDay: () => 1, sendMessage() {}, structureManager: { get(id) { hit("structGet"); return { id, size: { x: 13, y: 16, z: 13 } }; }, place() { hit("structGet"); } }, gameRules: { pvp: true, keepInventory: true, showCoordinates: true } };
for (const k of Object.keys(W)) world[k] = W[k]; world.afterEvents = ev("after"); world.beforeEvents = ev("before");

// ---- povoa: jogadores em grupo, mobs do addon e do jogo a até 40 blocos, 2 chefes
const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(7);
for (let i = 0; i < NP; i++) SIM.players.push(mkEnt("minecraft:player", V(i * 6, 64, i * 4), "minecraft:overworld", true));
const tmp = mkdtempSync(join(tmpdir(), "etlag-")); cpSync(join(BP, "scripts"), join(tmp, "scripts"), { recursive: true });
const imp = (f) => import(pathToFileURL(join(tmp, "scripts", f)).href);
await imp("main.js"); SIM.step(2);
const { getData } = await imp("core/db.js"); const RACES = ["dragonoid", "angel", "beastkin", "demon", "slime", "elf"];
SIM.players.forEach((p, i) => { const d = getData(p); d.level = 60; d.race = RACES[i % RACES.length]; d.raceChosen = true; d.origin = "legacy"; d.settings = { ...(d.settings ?? {}), hud: true }; });
const kinds = ["etheria:goblin", "etheria:hobgoblin", "etheria:ogre", "etheria:spirit_wisp", "etheria:tt_lizardman", "minecraft:cow", "minecraft:zombie", "minecraft:villager_v2"];
for (let i = 0; i < NM; i++) ents.push(mkEnt(kinds[i % kinds.length], V((rnd() - 0.5) * 80, 64, (rnd() - 0.5) * 80), "minecraft:overworld"));
for (const b of ["etheria:guy_crimson", "etheria:veldora"]) ents.push(mkEnt(b, V(18, 64, 10), "minecraft:overworld"));
for (const p of SIM.players) fire("after.playerSpawn", { player: p, initialSpawn: true });
SIM.step(400); R.clear(); K.clear();   // aquecimento fora da medida
const ticks = [], n0 = ents.length; const t0 = process.hrtime.bigint();
for (let t = 0; t < TICKS; t++) {
  tickCost = 0; const a = t / 60;
  for (let i = 0; i < NP; i++) { const p = SIM.players[i]; p._loc.x += Math.cos(a + i) * 0.2; p._loc.z += Math.sin(a + i) * 0.2; p._view.x = Math.cos(a); p._view.z = Math.sin(a); }
  if (t % 10 === 0) { const p = SIM.players[(t / 10) % NP], m = ents[(t / 10) % ents.length]; if (m.isValid) { m._hp = 100; fire("after.entityHurt", { hurtEntity: m, damage: 4, damageSource: { damagingEntity: p, cause: "entityAttack" } }); fire("after.entityHitEntity", { damagingEntity: p, hitEntity: m }); fire("after.entityHurt", { hurtEntity: p, damage: 2, damageSource: { damagingEntity: m, cause: "entityAttack" } }); } }
  for (const p of SIM.players) p._hp = 100;
  SIM.step(1); ticks.push(tickCost);
}
const js = Number(process.hrtime.bigint() - t0) / 1e6; rmSync(tmp, { recursive: true, force: true });
ticks.sort((a, b) => a - b); const avg = ticks.reduce((a, b) => a + b, 0) / TICKS, q = (f) => ticks[Math.min(TICKS - 1, Math.floor(TICKS * f))];
if (argv.includes("--json")) console.log(JSON.stringify({ avg, p95: q(0.95), max: q(1), by: Object.fromEntries([...R].map(([k, v]) => [k, v.us / TICKS])) }));
else {
  console.log(`jogadores ${NP}, mobs ${n0} -> ${ents.filter((e) => e.isValid).length} | custo estimado por tick: média ${(avg / 1000).toFixed(2)} ms, p95 ${(q(0.95) / 1000).toFixed(2)} ms, pico ${(q(1) / 1000).toFixed(2)} ms | JS no Node ${(js / TICKS).toFixed(2)} ms/tick`);
  for (const [f, v] of [...R].sort((a, b) => b[1].us - a[1].us).slice(0, TOP)) console.log(`${(v.us / TICKS).toFixed(0).padStart(6)} µs/tick  ${f.padEnd(44)} ${Object.entries(v.n).sort((a, b) => COST[b[0]] * b[1] - COST[a[0]] * a[1]).slice(0, 5).map(([k, n]) => `${k} ${(n / TICKS).toFixed(2)}`).join(", ")}`);
  console.log("total/tick:", [...K].sort((a, b) => COST[b[0]] * b[1] - COST[a[0]] * a[1]).map(([k, n]) => `${k} ${(n / TICKS).toFixed(1)}`).join(", "));
  const e = [...new Set(SIM.LOG)]; if (e.length) console.log("erros:", e.slice(0, 8));
}
process.exit(0);
