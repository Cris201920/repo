// tools/sim/cmdsim.mjs - 8.32: COMANDOS. Carrega o addon INTEIRO (main.js) com três jogadores falsos, dispara cada functions/etheria/*.mcfunction pela
// mesma porta do jogo (scriptEventReceive), confere o que cada comando mudou e depois toca em TODOS os botões do painel Relógio > Comandos.
// Não é o jogo: só a lógica dos scripts. Uso (de LegacyOfEtheria/): node tools/sim/cmdsim.mjs [--bp <BP>] [--says]
import { register } from "node:module";
import { cpSync, mkdtempSync, rmSync, readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path"; import { tmpdir } from "node:os"; import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BP = arg("--bp", join(here, "../../LegacyOfEtheria_BP")), RP = arg("--rp", join(BP, "../LegacyOfEtheria_RP")), SAYS = argv.includes("--says");
const srv = pathToFileURL(join(here, "node_modules/@minecraft/server/index.js")).href, ui = pathToFileURL(join(here, "node_modules/@minecraft/server-ui/index.js")).href;
const real = pathToFileURL(join(here, "mock.js")).href, item = "data:text/javascript," + encodeURIComponent(`export * from ${JSON.stringify(srv)}; export class ItemStack { constructor(t, n = 1) { if (!globalThis.__ITEM_OK(t)) throw new Error("item inexistente " + t); this.typeId = t; this.amount = n; this.lore = []; this.dp = {}; } getLore() { return [...this.lore]; } setLore(l) { this.lore = l.map(String); } getDynamicProperty(k) { return this.dp[k]; } setDynamicProperty(k, v) { this.dp[k] = v; } getDynamicPropertyIds() { return Object.keys(this.dp); } getComponent() { return undefined; } getTags() { return []; } hasTag() { return false; } get maxAmount() { return 64; } get isStackable() { return true; } isStackableWith() { return false; } clone() { const c = new ItemStack(this.typeId, this.amount); c.lore = [...this.lore]; c.dp = { ...this.dp }; c.nameTag = this.nameTag; c.keepOnDeath = this.keepOnDeath; c.lockMode = this.lockMode; return c; } }`);
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { if (s === "@minecraft/server") return n(c.parentURL?.startsWith("data:") ? ${JSON.stringify(srv)} : ${JSON.stringify(item)}, c); if (s === "@minecraft/server-ui") return n(${JSON.stringify(ui)}, c); return n(s, c); }`));
void real;
const { SIM, world, system, Player } = await import(srv);
const ids = (d, key) => new Set(readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(readFileSync(join(d, f), "utf8"))[key].description.identifier; } catch { return ""; } }));
const ITEMS_OK = ids(join(BP, "items"), "minecraft:item"), ENT_OK = ids(join(BP, "entities"), "minecraft:entity"); globalThis.__ITEM_OK = (t) => t.startsWith("minecraft:") || ITEMS_OK.has(t);
let ok = 0, bad = 0; const t = (c, m) => { if (c) ok++; else { bad++; console.log("  FALHOU: " + m); } }, WARN = []; console.warn = (...a) => { WARN.push(a.join(" ")); };

// ---------------- mundo falso (plano, y 63)
const V = (x, y, z) => ({ x, y, z }), dims = {}, ents = [], dyn = new Map(), wild = () => { const f = () => wild(); return new Proxy(f, { get: (q, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : wild()), apply: () => wild() }); };
const block = (d, x, y, z) => { const g = y <= 63, n = g ? "minecraft:grass_block" : "minecraft:air"; return { typeId: n, location: V(x, y, z), x, y, z, isAir: !g, isLiquid: false, isSolid: g, isValid: true, dimension: d, hasTag: () => false, permutation: { type: { id: n }, getState: () => undefined }, getComponent: () => undefined, setType() {}, setPermutation() {}, above: () => block(d, x, y + 1, z), below: () => block(d, x, y - 1, z), offset: (o) => block(d, x + o.x, y + o.y, z + o.z) }; };
const match = (e, q, id) => { if (!e.isValid || e._dim !== id) return false; const l = e._loc; if (q.location && q.maxDistance !== undefined && Math.hypot(l.x - q.location.x, l.y - q.location.y, l.z - q.location.z) > q.maxDistance) return false; if (q.type && e._type !== q.type) return false; if (q.excludeTypes?.includes(e._type)) return false; if (q.tags && !q.tags.every((k) => e._tags.has(k))) return false; if (q.excludeTags?.some((k) => e._tags.has(k))) return false; if (q.families && !q.families.every((f) => e._fam.has(f))) return false; return !q.excludeFamilies?.some((f) => e._fam.has(f)); };
const mkDim = (id) => new Proxy({ id, heightRange: { min: -64, max: 320 }, getBlock({ x, y, z }) { return block(this, Math.floor(x), Math.floor(y), Math.floor(z)); }, getTopmostBlock({ x, z }) { return block(this, Math.floor(x), 63, Math.floor(z)); }, isChunkLoaded: () => true, runCommand: () => ({ successCount: 1 }), spawnParticle() {}, playSound() {}, getBlockFromRay: () => undefined, getEntitiesFromRay: () => [], getWeather: () => "Clear", createExplosion() {},
  spawnItem: () => wild(), spawnEntity(n, p) { if (!String(n).startsWith("minecraft:") && !ENT_OK.has(String(n))) throw new Error("entidade inexistente " + n); const e = mkEnt(String(n), { ...p }, id); ents.push(e); return e; },
  getEntities(q = {}) { return [...SIM.players, ...ents].filter((e) => match(e, q, id)); }, getPlayers(q = {}) { return SIM.players.filter((e) => match(e, q, id)); } }, { get: (o, k) => (k in o ? o[k] : wild()) });
let eid = 1;
function mkEnt(type, loc, dim, name) {
  const player = !!name, inv = Array(36).fill(undefined), EQ = {}, H = { currentValue: 100, effectiveMax: 100, defaultValue: 100, effectiveMin: 0, setCurrentValue(v) { this.currentValue = Math.max(0, Math.min(this.effectiveMax, v)); return true; }, resetToMaxValue() { this.currentValue = this.effectiveMax; } };
  const e = { _type: type, _loc: loc, _dim: dim, _tags: new Set(), _fam: new Set(player ? ["player"] : /npc/.test(type) ? ["mob"] : ["mob", "monster"]), _prop: new Map(), H, inv, log: [], fx: new Map(), tps: [] };
  const cont = { size: 36, isValid: true, get emptySlotsCount() { return inv.filter((q) => !q).length; }, getItem: (i) => inv[i]?.clone(), setItem(i, v) { inv[i] = v; }, addItem(v) { const i = inv.findIndex((q) => !q); if (i < 0) return v; inv[i] = v; }, swapItems(a, b, c) { [inv[a], inv[b]] = [inv[b], inv[a]]; void c; }, moveItem(a, b) { inv[b] = inv[a]; inv[a] = undefined; }, getSlot: (i) => ({ hasItem: () => !!inv[i], getItem: () => inv[i]?.clone(), get typeId() { return inv[i]?.typeId; } }) };
  const api = { id: "e" + eid++, name, typeId: type, isValid: true, nameTag: "", isSneaking: false, isOnGround: true, isInWater: false, isSprinting: false, isFlying: false, isGliding: false, isJumping: false, isSwimming: false, selectedSlotIndex: 0, level: 0,
    get location() { return { ...e._loc }; }, get dimension() { return dims[e._dim]; }, getVelocity: () => V(0, 0, 0), getViewDirection: () => V(0, 0, 1), getHeadLocation: () => V(e._loc.x, e._loc.y + 1.6, e._loc.z), getRotation: () => ({ x: 0, y: 0 }), setRotation() {},
    getComponent: (n) => (/health/.test(n) ? H : /inventory/.test(n) && player ? { container: cont } : /equippable/.test(n) && player ? { getEquipment: (s) => (s === "Mainhand" ? inv[p.selectedSlotIndex] : EQ[s])?.clone(), setEquipment(s, v) { if (s === "Mainhand") inv[p.selectedSlotIndex] = v; else EQ[s] = v; return true; } } : /movement/.test(n) ? { currentValue: 0.1, setCurrentValue: () => true } : undefined),
    hasTag: (k) => e._tags.has(k), getTags: () => [...e._tags], addTag(k) { e._tags.add(k); return true; }, removeTag: (k) => e._tags.delete(k), getProperty: (k) => e._prop.get(k), setProperty(k, v) { e._prop.set(k, v); }, getDynamicProperty: (k) => e._prop.get("d" + k), setDynamicProperty(k, v) { e._prop.set("d" + k, v); }, getDynamicPropertyIds: () => [],
    applyKnockback() {}, applyImpulse() {}, clearVelocity() {}, applyDamage: () => true, addEffect(k, d, o) { e.fx.set(k, o?.amplifier ?? 0); }, removeEffect: (k) => e.fx.delete(k), getEffect: (k) => (e.fx.has(k) ? { amplifier: e.fx.get(k) } : undefined), getEffects: () => [], playAnimation() {}, triggerEvent() {}, extinguishFire() {},
    teleport(l, o) { if (![l.x, l.y, l.z].every(Number.isFinite)) throw new Error("posição inválida"); e._loc = V(l.x, l.y, l.z); if (o?.dimension) e._dim = o.dimension.id; e.tps.push({ ...e._loc }); }, tryTeleport(l) { e._loc = { ...l }; return true; }, runCommand: () => ({ successCount: 1 }), remove() { p.isValid = false; }, kill() { p.isValid = false; }, matches: () => !player,
    getEntitiesFromViewDirection: () => [], getBlockFromViewDirection: () => undefined, getBlockStandingOn: () => undefined,
    ...(player ? { sendMessage(m) { e.log.push(String(m)); }, playSound() {}, spawnParticle() {}, getGameMode: () => e.gm ?? "survival", getSpawnPoint: () => undefined, getItemCooldown: () => 0, startItemCooldown() {}, inputInfo: { getMovementVector: () => ({ x: 0, y: 0 }), getButtonState: () => "Released" }, onScreenDisplay: { setActionBar() {}, setTitle() {}, updateSubtitle() {}, isValid: () => true, hideAllExcept() {}, resetHudElements() {}, setHudVisibility() {} }, camera: { fade() {}, setCamera() {}, clear() {} } } : {}) };
  const p = new Proxy(api, { get: (o, k) => (k in o ? o[k] : k in e ? e[k] : k === "then" ? undefined : wild()), set: (o, k, v) => { if (k in e && !(k in o)) e[k] = v; else o[k] = v; return true; }, has: () => true, getPrototypeOf: () => (player ? Player.prototype : Object.prototype) }); return p;
}
for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) dims[d] = mkDim(d);
const subs = new Map(), ev = (g) => new Proxy({}, { get: (_, k) => ({ subscribe(cb) { const n = g + "." + String(k); if (!subs.has(n)) subs.set(n, []); subs.get(n).push(cb); return cb; }, unsubscribe() {} }) });
const fire = (n, e) => { for (const cb of subs.get(n) ?? []) cb(e); };
Object.assign(world, { getDimension: (d) => dims[d.includes(":") ? d : "minecraft:" + d], getAllPlayers: () => SIM.players.filter((p) => p.isValid), getPlayers: () => SIM.players.filter((p) => p.isValid), getDynamicProperty: (k) => dyn.get(k), setDynamicProperty: (k, v) => { if (v === undefined) dyn.delete(k); else dyn.set(k, v); }, getEntity: (id) => [...SIM.players, ...ents].find((e) => e.id === id && e.isValid), getTimeOfDay: () => 6000, getAbsoluteTime: () => SIM.T.tick, getDefaultSpawnLocation: () => V(0, 64, 0), gameRules: { pvp: true }, structureManager: { get: (n) => { const z = ZS[n]; return z && { size: { x: z[0], y: z[1], z: z[2] } }; }, place() {} }, sendMessage() {} });
world.afterEvents = ev("after"); world.beforeEvents = new Proxy({}, { get: (_, k) => (k === "chatSend" ? undefined : ev("before")[k]) }); system.afterEvents = ev("sys");
const ZS = {}; for (const f of ['wgen.gen.js', 'arenas.gen.js', 'lairs.gen.js', 'dungeons.gen.js']) { const m = await import(pathToFileURL(join(BP, 'scripts/data', f)).href); for (const g of Object.values(m)) for (const q of Object.values(g ?? {})) if (q?.id && q.size) ZS[q.id] = q.size; }
const tmp = mkdtempSync(join(tmpdir(), "etcmd-")); cpSync(join(BP, "scripts"), join(tmp, "scripts"), { recursive: true }); const imp = (f) => import(pathToFileURL(join(tmp, "scripts", f)).href);
const A = mkEnt("minecraft:player", V(0, 64, 0), "minecraft:overworld", "Dono"); SIM.players.push(A);
await imp("main.js"); SIM.step(2); fire("after.playerSpawn", { player: A, initialSpawn: true }); SIM.step(120);
const { getData } = await imp("core/db.js"), perm = await imp("core/perm.js"), { CMDS, KITS, CATS } = await imp("data/commands.js"), { SKILLS, SKILL_LIST } = await imp("data/skills.js"), sk = await imp("systems/skills.js"), { RACES } = await imp("data/races.js"), { runCommand, split } = await imp("systems/commands.js"), impl = await imp("systems/cmdimpl.js"), { RES_IDS } = await imp("data/resistances.js"), gen = await imp("systems/genesis.js"), store = await imp("systems/lairstore.js"), { getStats } = await imp("systems/stats.js"), { getRanking } = await imp("systems/ranking.js");
gen.pauseGenesis(true);
t(perm.isAdmin(A), "o único jogador do mundo é o dono e administra sem /function"); t(!A.hasTag("etheria_admin"), "sem precisar de tag");
const B = mkEnt("minecraft:player", V(4, 64, 4), "minecraft:overworld", "Amigo Dois"); SIM.players.push(B); fire("after.playerSpawn", { player: B, initialSpawn: true }); SIM.step(120);
t(!perm.isAdmin(B), "quem entra depois não vira dono");
SIM.answer = () => undefined;
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const send = async (p, msg) => { p.log.length = 0; SIM.forms.length = 0; const w0 = WARN.length, l0 = SIM.LOG.length; fire("sys.scriptEventReceive", { id: "etheria:cmd", message: msg, sourceEntity: p, sourceType: "Entity" }); await flush(); SIM.step(3); await flush();
  const r = { said: p.log.join("\n").replace(/§./g, ""), forms: SIM.forms.map((f) => f.form), errs: [...WARN.slice(w0), ...SIM.LOG.slice(l0)].filter((x) => /comando \w+:|TIMER|Erro|undefined|not a function|inexistente/i.test(x)) }; if (SAYS) console.log(`> ${msg}\n    ${r.said.split("\n").join("\n    ").slice(0, 400)}${r.forms.length ? ` [${r.forms.length} tela(s): ${r.forms[0]._title.replace(/§./g, "")}]` : ""}`); return r; };
const d = getData(A), e = getData(B); for (const x of [d, e]) { x.race = "human"; x.raceStage = "human_1"; x.raceChosen = true; x.origin = "legacy"; x.settings.classicUi = true; }

// ---------------- 1) cada função do pacote responde (texto ou tela), sem erro
const files = []; const walk = (q) => { for (const f of readdirSync(q)) { const p = join(q, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } }; const FD = join(BP, "functions/etheria"); if (existsSync(FD)) walk(FD);
const LAST = ["zerar", "admin_sair", "admin", "sem_custo_nao", "sem_custo", "leve", "leve_nao"], fns = files.map((f) => ({ name: relative(FD, f).replace(/\.mcfunction$/, ""), lines: readFileSync(f, "utf8").split("\n").filter((l) => l && !l.startsWith("#")) })).sort((a, b) => LAST.indexOf(a.name) - LAST.indexOf(b.name));
t(fns.length > 200, `há ${fns.length} funções`); let silent = [];
for (const f of fns) {
  t(f.lines.length === 1 && /^scriptevent etheria:cmd \S/.test(f.lines[0]), `${f.name}: uma linha de scriptevent`);
  const r = await send(A, f.lines[0].replace("scriptevent etheria:cmd ", "")); t(!r.errs.length, `${f.name}: ${r.errs[0]}`); t(!/não existe|Não achei|falhou|Sem permissão|Só administradores/.test(r.said), `${f.name}: ${r.said.slice(0, 160)}`);
  if (!r.said && !r.forms.length) silent.push(f.name); SIM.step(2);
}
t(!silent.length, `sem resposta nenhuma: ${silent.join(", ")}`);

// ---------------- 2) o que cada comando muda
const D = () => getData(A); await send(A, "raca slime"); t(D().race === "slime" && D().raceStage === RACES.slime.root, "raça"); await send(A, "reset"); t(D().level === 1 && !D().unlockedSkills.length && !D().raceChosen && D().settings.classicUi === true, "zerar apaga o personagem e guarda as configurações");
await send(A, "raca Demônio"); t(D().race === "demon", "raça com acento"); await send(A, "level 37"); t(D().level === 37, "nível livre"); await send(A, "level 5000"); t(D().level === 100, "nível limitado a 100"); await send(A, "level -3"); t(D().level === 100, "nível negativo recusado");
const st0 = D().raceStage; await send(A, "evoluir"); SIM.step(400); t(D().raceStage !== st0, `evoluir sem requisitos (${D().raceStage})`); await send(A, "evoluir maximo"); t(!RACES.demon.stages[D().raceStage].next?.length, "evoluir até o fim"); t(D().unlockedSkills.length > 3, "ganha as habilidades do caminho");
const dem = D().unlockedSkills.filter((k) => !(SKILLS[k].sp > 0)); await send(A, "raca humano"); t(D().race === "human" && dem.some((k) => !D().unlockedSkills.includes(k)), "trocar de raça tira as raciais da antiga");
for (const r of Object.keys(RACES)) { await send(A, "raca " + r); await send(A, "evoluir maximo"); t(D().race === r && !RACES[r].stages[D().raceStage].next?.length, `raça ${r} até o fim`); }
await send(A, "linhagem velgrynd"); t(D().race === "dragonoid" && D().lineage === "velgrynd", "linhagem muda para Dragonoide se preciso"); await send(A, "classe mage"); t(D().class === "mage", "classe");
await send(A, "coins 500"); const c0 = D().coins; await send(A, "coins 250"); t(D().coins === c0 + 250, "moedas"); await send(A, "sp 7"); t(D().skillPoints >= 7 && D().attributePoints >= 7, "pontos");
A.H.currentValue = 3; D().mana = 0; await send(A, "curar"); t(A.H.currentValue === 100 && D().mana === getStats(A).maxMana, "curar enche vida e mana");
await send(A, "esquecer todas"); t(!D().unlockedSkills.length && !D().equippedSkills.length, "esquecer todas"); await send(A, "aprender Bola de Fogo"); t(D().unlockedSkills.includes("fireball"), "aprender pelo nome"); let r = await send(A, "aprender fog"); t(/Qual habilidade/.test(r.said), "nome parcial com várias: pergunta qual");
await send(A, "esquecer fireball"); t(!D().unlockedSkills.includes("fireball"), "esquecer"); await send(A, "aprender todas"); const learn = SKILL_LIST.filter((k) => k.sp > 0).length; t(D().unlockedSkills.length >= learn, `aprender todas (${D().unlockedSkills.length}/${learn})`); t(!A.log.some((m) => /undefined/.test(m)), "sem undefined");
await send(A, "esquecer todas"); await send(A, "usar fireball"); t(sk.cdLeft(A, "fireball") > 0, "usar sem aprender lança"); SIM.step(120); await send(A, "recarga"); t(sk.cdLeft(A, "fireball") === 0, "zerar recargas");
await send(A, "livre on"); await send(A, "aprender fireball"); const m0 = D().mana = 50; sk.castSkill(A, "fireball"); t(sk.cdLeft(A, "fireball") <= 0.5 && D().mana >= m0, "sem custo"); SIM.step(60); await send(A, "livre off"); SIM.step(40); sk.castSkill(A, "fireball"); t(sk.cdLeft(A, "fireball") > 0.5, "sem custo desligado volta ao normal"); SIM.step(120);
await send(A, "resistir fire 2"); t(D().resist.r.fire === 2, "anulação de fogo"); await send(A, "resistir todas"); t(RES_IDS.every((k) => D().resist.r[k] >= 1), "todas as resistências");
for (const k of Object.keys(KITS)) { A.inv.fill(undefined); await send(A, "kit " + k); const want = impl.kitItems(k); t(want.length > 0 && want.every(([id]) => A.inv.some((i) => i?.typeId === "etheria:" + id)), `kit ${k} completo (${want.length} itens)`); }
A.inv.fill(undefined); await send(A, "give Katana de Rimuru"); await send(A, "give hp_potion_l 12"); t(A.inv.some((i) => i?.typeId === "etheria:hp_potion_l" && i.amount === 12), "item com quantidade");
{ const k = store.lairKeys()[0]; r = await send(A, "covil " + k); t(/ainda não foi erguido/.test(r.said), "covil não erguido avisa"); store.addLair({ k, x: 500, y: 60, z: 500, t: 0 }); A.tps.length = 0; r = await send(A, "covil " + k); const q = store.lairDef(k); t(A.tps.length === 1 && A.tps[0].x === 500 + q.entry[0] + 0.5 && A.tps[0].y === 60 + q.entry[1], "covil leva à entrada"); t(A.fx.has("slow_falling"), "queda segura ao chegar"); A.teleport(V(0, 64, 0)); }
{ ents.length = 0; const g = dims["minecraft:overworld"].spawnEntity("etheria:goblin", V(3, 64, 3)), b = dims["minecraft:overworld"].spawnEntity("etheria:guy_crimson", V(6, 64, 3)), it = mkEnt("minecraft:item", V(2, 64, 2), "minecraft:overworld"), nm = dims["minecraft:overworld"].spawnEntity("etheria:goblin", V(3, 64, 5)); nm.nameTag = "Gob"; ents.push(it); await send(A, "limpar"); t(!g.isValid && !it.isValid && b.isValid && nm.isValid, "limpar tira o comum e poupa chefe e nomeado"); ents.length = 0; }
{ const s0 = { ...D().settings }; await send(A, "leve on"); t(D().settings.fx === "low" && D().settings.aura === "off" && D().settings.cine === "off", "modo leve"); await send(A, "leve on"); await send(A, "leve off"); t(D().settings.fx === s0.fx && !D().settings.light, "modo leve volta ao que era, mesmo ligado 2x"); }
r = await send(A, "geracao pausar"); t(gen.genesisInfo().paused, "pausar geração"); await send(A, "geracao continuar"); t(!gen.genesisInfo().paused, "continuar geração"); gen.pauseGenesis(true);
r = await send(A, "npc merchant"); t(ents.some((x) => x._type === "etheria:npc_merchant"), "criar NPC"); r = await send(A, "naoexiste"); t(/não existe/.test(r.said), "comando errado avisa");

// ---------------- 3) permissão e outro jogador
const plain = async (p, msg) => { p.log.length = 0; const [c, ...a] = split(msg); runCommand(p, c, a); await flush(); SIM.step(2); return p.log.join("\n").replace(/§./g, ""); };
{ const l0 = e.level; for (const c of ["level 90", "kit armas", "aprender todas", "reset", "boss milim_nava", "admin", "admin dar Dono", "para Dono level 1", "limpar", "pvp off", "geracao pausar", "covil goblin_king", "nucleo", "octagrama reset", "guerra parar"]) { const s = await plain(B, c); t(/Só administradores|Sem permissão|Apenas/i.test(s), `sem permissão recusa: ${c} -> ${s.slice(0, 80)}`); } t(e.level === l0 && !perm.isAdmin(B), "nada mudou para quem não é administrador"); }
{ const s = await plain(B, "status"); void s; t(!/Só administradores/.test(s), "comandos de jogador continuam liberados"); }
await send(A, 'para "Amigo Dois" level 42'); t(getData(B).level === 42 && D().level !== 42, "usar em outro jogador (nome com espaço)"); r = await send(A, "para amigo curar"); t(/✔/.test(r.said), "nome parcial do jogador"); t(!perm.isAdmin(B), "usar em outro não dá administração a ele");
await send(B, "admin"); t(perm.isAdmin(B) && B.hasTag("etheria_admin"), "/function etheria/admin dá a tag"); await send(B, "admin sair"); t(!perm.isAdmin(B), "admin sair tira"); await send(A, 'admin dar "Amigo Dois"'); t(perm.isAdmin(B), "dar administração"); await send(A, 'admin tirar "Amigo Dois"'); t(!perm.isAdmin(B), "tirar administração");
fire("sys.scriptEventReceive", { id: "etheria:cmd", message: "level 3", sourceEntity: undefined }); t(D().level !== 3, "bloco de comando com 2 jogadores: não escolhe por conta própria");

// ---------------- 4) painel: todos os caminhos de botões, como administrador e como jogador comum
const icons = new Set(); for (const dir of ["textures/ui/etheria", "textures/items"]) if (existsSync(join(RP, dir))) for (const f of readdirSync(join(RP, dir))) icons.add(`${dir}/${f.replace(/\.(png|tga)$/, "")}`);
const { ActionFormData } = await import(ui); const raw = ActionFormData.prototype.button; ActionFormData.prototype.button = function (x, i) { (this.ic ??= []).push(i); return raw.call(this, x); };
const cm = await imp("systems/ui/cmdmenu.js");
async function crawl(p, open, who) {
  const seen = new Set(), queue = [[]]; let shown = 0, runs = 0, longest = 0;
  while (queue.length && shown < 2500) {
    const path = queue.shift(); let i = 0, last = null; ents.length = 0;
    SIM.answer = (f) => { last = f; if (i < path.length) { const s = path[i++]; return f.kind === "ModalFormData" ? { formValues: f.parts.map((q) => (q[0] === "text" ? "10" : q[0] === "dropdown" ? 0 : false)) } : { selection: s }; } return undefined; };
    const w0 = WARN.length, l0 = SIM.LOG.length; p.log.length = 0; open(p); await flush(); await flush(); SIM.step(2); await flush(); shown++;
    const er = [...WARN.slice(w0), ...SIM.LOG.slice(l0)].filter((x) => /comando |Erro no menu|formulário|TIMER/.test(x)); t(!er.length, `${who} painel ${path.join(">")}: ${er[0]}`);
    if (p.log.some((m) => /não existe|falhou/.test(m))) t(false, `${who} painel ${path.join(">")}: ${p.log.join(" ").slice(0, 120)}`);
    if (!last || i < path.length) { runs++; continue; }
    if (last.kind === "ModalFormData") { t(last.parts.length > 0, "caixa vazia"); if (path.length < 6) queue.push([...path, 0]); if (path.length >= 1 && i >= path.length) runs++; continue; }
    const key = last._title + "|" + (last._body ?? "").slice(0, 60) + "|" + last.buttons.join("~").slice(0, 200); if (seen.has(key)) continue; seen.add(key);
    t(last.buttons.length > 0 && last.buttons.length <= 60, `${who}: tela com botões (${last._title})`); longest = Math.max(longest, last.buttons.length); for (const ic of last.ic ?? []) if (ic) t(icons.has(ic), `ícone inexistente ${ic} em ${last._title.replace(/§./g, "")}`);
    t(!/undefined|NaN|\[object/.test(last._title + last._body + last.buttons.join()), `${who}: texto quebrado em ${last._title}: ${last.buttons.find((b) => /undefined|NaN|\[object/.test(b)) ?? last._body}`);
    if (!/COMANDOS|MUNDO|ABRIR|COMBATE|DESEMPENHO|PERSONAGEM|MAGIAS|ITENS|CHEFES|ADMINIST|AMIGO|TROCAR|RECEBER|INVOCAR|IR A|APRENDER|ESQUECER|USAR|DAR|TIRAR|CRIAR|GERAR|ZERAR|LINHAGEM|COMEÇAR/.test(last._title)) continue;   // saiu do painel: as outras telas têm os seus testes
    const n = last.buttons.length; for (let b = 0; b < n; b++) if (!/Voltar|Início/.test(last.buttons[b]) && (n <= 14 || b < 14 || b >= n - 3)) queue.push([...path, b]);
  }
  return { telas: seen.size, caminhos: shown, longest };
}
for (const x of [D(), getData(B)]) x.settings.classicUi = true; A.gm = "creative"; await send(A, "aprender fireball");
const ra = await crawl(A, (p) => cm.openCommands(p), "admin"), rb = await crawl(B, (p) => cm.openCommands(p), "jogador");
t(ra.telas > 25, `painel do administrador: ${ra.telas} telas`); t(rb.telas >= 4 && rb.telas < ra.telas, `painel do jogador: ${rb.telas} telas`);
for (const c of CMDS) t(!!CATS[c.cat] && c.name && (!c.pick || cm.PICKS[c.pick]), `catálogo: ${c.name}`);
rmSync(tmp, { recursive: true, force: true });
console.log(`comandos: ${ok} verificações certas, ${bad} falhas · ${fns.length} funções · painel ${ra.telas} telas (${ra.caminhos} caminhos) como administrador, ${rb.telas} como jogador`); process.exit(bad ? 1 : 0);
