// 8.31: TOMOS (data/tomes.js, systems/tomes.js), sorteio nos baús e menu de aprender separado por grupos.   Uso (de LegacyOfEtheria/): node tools/sim/tomesim.mjs
import { cpSync, rmSync, readFileSync, existsSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), ROOT = join(here, "../.."); rmSync(join(here, "scripts"), { recursive: true, force: true }); cpSync(join(ROOT, "LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js"); let ok = 0, bad = 0; const t = (c, m) => { if (c) ok++; else { bad++; console.log("  FALHOU: " + m); } };
const ERR = []; for (const k of ["warn", "error"]) console[k] = (...a) => ERR.push(a.join(" "));
const noop = () => undefined, safe = (o) => new Proxy(o, { get(x, k) { return k in x ? x[k] : typeof k === "string" && k !== "then" ? noop : undefined; } });
const dim = safe({ id: "minecraft:overworld", getEntities: () => [], getPlayers: () => [], spawnItem: () => undefined });
class It { constructor(id, n = 1) { this.typeId = id; this.amount = n; this.lore = []; } getLore() { return [...this.lore]; } setLore(l) { this.lore = l; } getComponent() {} clone() { return Object.assign(new It(this.typeId, this.amount), { lore: [...this.lore] }); } getDynamicProperty() {} setDynamicProperty() {} }
const inv = Array(36).fill(undefined), cont = safe({ size: 36, getItem: (i) => inv[i]?.clone(), setItem: (i, v) => { inv[i] = v; }, addItem(v) { const s = inv.find((q) => q?.typeId === v.typeId); if (s) { s.amount += v.amount; return; } inv[inv.findIndex((q) => !q)] = v; } });
const dp = new Map(), H = { currentValue: 20, effectiveMax: 20, setCurrentValue() {} };
const P = safe(Object.assign(Object.create(Player.prototype), { id: "1", typeId: "minecraft:player", name: "A", isValid: true, dimension: dim, location: { x: 0, y: 64, z: 0 }, selectedSlotIndex: 0, log: [], getHeadLocation: () => ({ x: 0, y: 65.6, z: 0 }), getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
  getComponent: (n) => (n === "minecraft:health" ? H : n === "minecraft:inventory" ? { container: cont } : undefined), hasTag: () => false, getTags: () => [], getGameMode: () => "survival", getEffect: noop, getDynamicProperty: (k) => dp.get(k), setDynamicProperty: (k, v) => dp.set(k, v), getDynamicPropertyIds: () => [...dp.keys()], sendMessage(m) { this.log.push(String(m)); }, onScreenDisplay: safe({}), isSneaking: false }));
SIM.players.push(P); const imp = (f) => import("./scripts/" + f);
const { getData } = await imp("core/db.js"), { SKILLS, SKILL_LIST } = await imp("data/skills.js"), T = await imp("data/tomes.js"), sys = await imp("systems/tomes.js"), use = await imp("systems/use.js"), { ITEMS } = await imp("data/items.gen.js"), shop = await imp("systems/shop.js"), menus = await imp("systems/ui/menus.js");
const d = getData(P); d.race = "human"; d.raceStage = "human_1"; d.raceChosen = true; { const { ACHIEVEMENTS } = await import("./scripts/data/achievements.js"); d.achievements = ACHIEVEMENTS.map((a) => a.id); }   // sem prêmio de conquista no meio (XP mudaria o nível do teste)
 const RP = join(ROOT, "LegacyOfEtheria_RP"), BP = join(ROOT, "LegacyOfEtheria_BP");
// ---- dados
const seen = new Map();
for (const x of T.TOMES) { t(x.pool.every((id) => SKILLS[id]?.sp > 0), `${x.id}: habilidades existem e são aprendíveis (${x.pool.filter((id) => !(SKILLS[id]?.sp > 0))})`); for (const id of x.pool) { t(!seen.has(id), `${id} em dois tomos`); seen.set(id, x.id); }
  const n = x.id.split(":")[1]; t(existsSync(join(BP, `items/${n}.json`)) && existsSync(join(RP, `textures/items/etheria_${n}.png`)), `${n}: item e textura`); t(/etheria_/.test(JSON.parse(readFileSync(join(RP, "textures/item_texture.json"))).texture_data["etheria_" + n]?.textures ?? ""), `${n} no item_texture`); }
const mg = SKILL_LIST.filter((s) => s.id.startsWith("mg_") || s.id.startsWith("bw_")); t(mg.length === 83, `83 do guia (${mg.length})`);
// ---- leitura: do nível 1 ao 100, até esgotar
d.level = 1; d.unlockedSkills = []; d.equippedSkills = []; d.skillPoints = 0;
for (const x of T.TOMES) { cont.addItem(new It(x.id, 40)); let last = 0; const got = new Set();
  for (let lv = 1; lv <= 100; lv += 3) { d.level = lv; for (let i = 0; i < 40; i++) { const before = d.unlockedSkills.length, amt = inv.find((q) => q?.typeId === x.id).amount, r = use.applyConsumable(P, x.id), now = inv.find((q) => q?.typeId === x.id).amount;
    if (r.ok) { t(d.unlockedSkills.length === before + 1 && now === amt - 1, `${x.id}: gasta 1 e ensina 1`); const id = d.unlockedSkills.at(-1); t(x.pool.includes(id) && !got.has(id) && SKILLS[id].level <= lv + T.TOME_AHEAD, `${id} é da lista, inédita e dentro do nível`); got.add(id); last = lv; }
    else { t(now === amt && d.unlockedSkills.length === before, `${x.id}: não gasta quando não ensina`); break; } } }
  t(got.size === x.pool.length, `${x.id}: ensina todas (${got.size}/${x.pool.length}, última no nível ${last})`); t(/já aprendeu tudo/.test(use.applyConsumable(P, x.id).msg), `${x.id}: avisa que acabou`); }
t(d.tomes === seen.size && d.skillPoints === 0, `contador de tomos lidos (${d.tomes}) e nenhum ponto gasto`);
d.level = 1; d.unlockedSkills = ["water_surge"]; { const r = use.applyConsumable(P, "etheria:magic_tome_epic"); t(!r.ok && /nível \d+/.test(r.msg), "épico no nível 1 explica o nível"); }
// ---- comércio e baús
t(shop.shopCatalog().filter((i) => i.use?.tome).length === 4, "4 tomos à venda (o épico só em baú/chefe)"); t(T.TOMES.every((x) => ITEMS[x.id].sell > 0), "todos podem ser vendidos");
const N = 20000, roll = (key, tier) => { const c = {}; for (let i = 0; i < N; i++) sys.rollTomes({ addItem: (it) => { c[it.typeId ?? "?"] = (c[it.typeId ?? "?"] ?? 0) + 1; } }, key, tier); return Object.values(c).reduce((a, b) => a + b, 0) / N; };
{ const a = roll("ruina_torre", 3), b = roll("ruina_templo", 3), c = roll("goblin_forte", 1); t(a > 1.7 && a < 2.05, `torre: 1 a 3 tomos por baú (média ${a.toFixed(2)})`); t(b > 0.35 && b < 0.45, `baú de nível 3: ${b.toFixed(2)}`); t(c > 0.03 && c < 0.07, `baú de nível 1: ${c.toFixed(2)}`); }
{ let n = 0; for (let i = 0; i < N; i++) if (sys.bossTome(5000)) n++; t(Math.abs(n / N - 0.3) < 0.02, `chefe: ${(100 * n / N).toFixed(0)}% de tomo`); }
for (const f of ["wg_tier1", "wg_tier2", "wg_tier3", "wg_torre", "dg_masmorra_goblin", "dg_castelo_celestial"]) { const J = JSON.parse(readFileSync(join(BP, `loot_tables/etheria/${f}.json`))); t(J.pools.filter((p) => JSON.stringify(p).includes("magic_tome")).length === 1, `${f}: um sorteio de tomo`); }
t(readFileSync(join(BP, "structures/etheria_nat/ruina_torre.mcstructure")).includes("etheria/wg_torre.json"), "a torre nativa usa a tabela própria");
// ---- menu de aprender
d.level = 40; d.skillPoints = 6; d.unlockedSkills = ["fireball"]; const flush = async () => { for (let i = 0; i < 6; i++) { SIM.step(3); await new Promise((r) => setTimeout(r, 0)); } };
SIM.answer = null; menus.openLearnHub(P); await flush(); const hub = SIM.forms.at(-1).form; t(hub.buttons.length === 13, `tela inicial com 11 grupos + lista completa + voltar (${hub.buttons.length})`);
const groups = hub.buttons.slice(1, 11).map((b) => Number(/\/(\d+) aprendidas/.exec(b)?.[1] ?? 0)); t(groups.reduce((a, b) => a + b, 0) === SKILL_LIST.filter((s) => s.sp > 0).length, `todo mundo num grupo só (${groups})`); console.log(hub.buttons.map((b) => b.replace(/\n/g, " | ").replace(/§./g, "")).join("\n"));
let open = 0; for (let g = 0; g < 12; g++) { SIM.forms.length = 0; let step = 0; SIM.answer = (f) => (step++ === 0 ? { selection: g } : undefined); menus.openLearnHub(P); await flush(); SIM.answer = null; const f = SIM.forms.at(-1)?.form; if (f && f !== hub && SIM.forms.length === 2 && f.buttons.length >= 2) open++; }
t(open === 12, `os 12 botões abrem a lista (${open})`);
const E2 = ERR.filter((e) => !/\] sync (create|de) /.test(e));   // a barra de habilidades precisa do contêiner de verdade (tem simulador próprio)
t(!E2.length, "sem erros: " + E2.slice(0, 3).join(" | ").slice(0, 400)); console.log(`${bad ? "ERROS" : "OK"}: ${ok} certos, ${bad} falhas`); process.exit(bad ? 1 : 0);
