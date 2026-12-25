// Teste das TRANSFORMAÇÕES da raça Fera (systems/beastforms.js + modelos/animações de tools/beast_species.py) com jogadores falsos.
// Lógica (scripts): espécie pela linhagem (leão/lobo/tigre -> etheria:bsp), transição certa em cada caso (etheria:btr: 1 humanoide->forma,
// 2 híbrida->completa, 5 despertar, 6 retorno exausto, 3 desfazer, 4 evolução da raça), corpo (etheria:bform) e hitbox, tempos iguais aos das
// animações, o corpo novo NUNCA aparece sem a transição no mesmo tick, dano do rugido no instante da manifestação, morte = volta imediata,
// propriedades sempre dentro das faixas do player.json, partículas por emitMany respeitando o nível de efeitos (100/55/25%).
// Recursos (cliente): geometrias/texturas/animações citadas no player.entity existem, todas as 9 geometrias têm os ossos que as animações
// usam, <= 400 cubos, animações só com as consultas permitidas (sem vertical_speed / variáveis em ossos), loops com animation_length.
// Uso (de LegacyOfEtheria/): node tools/sim/beastsim.mjs        Não é o jogo: só a lógica dos scripts sobre o mock + checagem dos arquivos.
import { cpSync, rmSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), ROOT = join(here, "../.."), RP = join(ROOT, "LegacyOfEtheria_RP"), BPD = join(ROOT, "LegacyOfEtheria_BP");
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(BPD, "scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js");
const results = []; let fails = 0;
const check = (name, ok, info = "") => { results.push(`${ok ? "ok   " : "FALHA"} ${name}${info ? "  — " + info : ""}`); if (!ok) fails++; };
const J = (p) => JSON.parse(readFileSync(p, "utf8"));

// ------------------------------------------------------------ mundo falso
const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
let ENTS = []; let NID = 900; const PARTS = { n: 0, many: [] };
const FAM = { "minecraft:player": ["player"], "minecraft:zombie": ["monster", "zombie", "mob"] };
const near = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= r;
const dim = safe({
  id: "minecraft:overworld",
  getEntities(q = {}) { return ENTS.filter((e) => e.isValid && (!q.type || e.typeId === q.type) && (!q.location || near(e.location, q.location, q.maxDistance ?? 1e9)) && (!q.excludeTypes || !q.excludeTypes.includes(e.typeId))
    && (!q.tags || q.tags.every((t) => e._tags.includes(t))) && (!q.families || q.families.every((f) => (FAM[e.typeId] ?? []).includes(f)))); },
  getPlayers(q = {}) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); },
  spawnParticle(id, pos, map) { PARTS.n++; if (id === "etheria:aurasmoke") PARTS.many.push(map?.v?.["variable.count"] ?? 0); },
  playSound: noop, getBlock: () => safe({ isAir: true, typeId: "minecraft:air" }),
});
const PROPDEF = J(join(BPD, "entities/player.json"))["minecraft:entity"].description.properties;
const LOGP = [];   // [tick, jogador, prop, valor]
function ent(typeId, x, y, z, o = {}) {
  const isP = typeId === "minecraft:player", props = new Map(), fx = new Map();
  const hp = { currentValue: o.hp ?? 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = Math.max(0, Math.min(this.effectiveMax, v)); return true; } };
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, {
    id: String(o.id ?? NID++), typeId, name: o.name ?? typeId, isValid: true, dimension: dim, location: { x, y, z }, _tags: [], nameTag: "", msgs: [], hurt: 0, _fx: fx, _events: [],
    getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.6, z: this.location.z }; },
    getComponent(n) { if (n === "minecraft:health") return hp; return undefined; },
    hasTag(t) { return this._tags.includes(t); }, getTags() { return [...this._tags]; }, addTag(t) { this._tags.push(t); return true; }, removeTag() { return true; },
    getDynamicProperty(k) { return props.get(k); }, setDynamicProperty(k, v) { if (v === undefined) props.delete(k); else props.set(k, v); }, getDynamicPropertyIds() { return [...props.keys()]; },
    getProperty(k) { return this._props.has(k) ? this._props.get(k) : PROPDEF[k]?.default; },
    setProperty(k, v) {
      const d = PROPDEF[k]; if (!d) throw new Error(`propriedade não declarada ${k}`);
      if (d.type === "int" && (v < d.range[0] || v > d.range[1] || !Number.isInteger(v))) throw new Error(`${k}=${v} fora da faixa ${d.range}`);
      if (d.type === "enum" && !d.values.includes(v)) throw new Error(`${k}=${v} fora do enum`);
      this._props.set(k, v); LOGP.push([SIM.T.tick, this.id, k, v]);
    },
    _props: new Map(),
    addEffect(id, dur, op) { fx.set(id, { dur, amp: op?.amplifier ?? 0 }); return true; }, removeEffect(id) { fx.delete(id); }, getEffect(id) { return fx.get(id); }, getEffects() { return []; },
    applyDamage(a) { this.hurt += a; hp.setCurrentValue(hp.currentValue - a); return true; }, applyKnockback: noop, teleport(l) { this.location = { ...l }; },
    sendMessage(m) { this.msgs.push(String(m)); }, getViewDirection() { return { x: 0, y: 0, z: 1 }; }, getRotation: () => ({ x: 0, y: 0 }), getVelocity: () => ({ x: 0, y: 0, z: 0 }),
    playSound: noop, runCommand: noop, triggerEvent(ev) { this._events.push(ev); }, remove() { if (process.env.DBG) console.log("REMOVE", this.id, new Error().stack.split("\n").slice(2, 5).join(" / ")); this.isValid = false; }, kill() { if (process.env.DBG) console.log("KILL", this.id, new Error().stack.split("\n").slice(2, 5).join(" / ")); this.isValid = false; },
    onScreenDisplay: { setActionBar: noop, setTitle: noop, updateSubtitle: noop }, selectedSlotIndex: 0, isSneaking: false, isOnGround: true, isSprinting: false,
    camera: { fade: noop, setCamera: noop, clear: noop }, inputPermissions: { setPermissionCategory: noop }, getGameMode() { return "survival"; }, matches: () => true,
  });
  return safe(e);
}
const tick = (n = 1) => SIM.step(n);
const W = ent("minecraft:player", 0.5, 64, 0.5, { id: "-21", name: "Lobo" }), Tg = ent("minecraft:player", 30.5, 64, 0.5, { id: "-22", name: "Tigre" }), Lc = ent("minecraft:player", 60.5, 64, 0.5, { id: "-23", name: "Leao" });
const Z = ent("minecraft:zombie", 2.5, 64, 0.5, { hp: 40 });
ENTS = [W, Tg, Lc, Z]; SIM.players.push(W, Tg, Lc);
await import("./scripts/main.js");
tick(5);
const { getData } = await import("./scripts/core/db.js");
const BF = await import("./scripts/systems/beastforms.js");
const { BEAST_TR, BEAST_SPECIES, speciesOfStage } = await import("./scripts/data/beastforms.js");
const { SKILLS, execFor } = await import("./scripts/systems/skills.js").then(async (m) => ({ ...m, SKILLS: (await import("./scripts/data/skills.js")).SKILLS }));
const { getStats } = await import("./scripts/systems/stats.js");
const { clearBuffs } = await import("./scripts/systems/effects.js");
for (const [p, st] of [[W, "beastkin_2a"], [Tg, "beastkin_2b"], [Lc, "beastkin_1"]]) {
  const d = getData(p); d.race = "beastkin"; d.raceChosen = true; d.raceStage = st; d.level = 80; d.stamina = 999; d.mana = 999; d.settings.fx = "high";
}
tick(201);   // syncBeastForms concede as formas (o lobo e o tigre estão no estágio 2; Besta Real pede estágio 3)
const prop = (p, k) => p.getProperty(k) ?? 0;
const cast = (p, id) => { const sk = SKILLS[id]; const fn = execFor(sk); let s = {}; try { s = getStats(p); } catch { /* ignore */ } return fn(p, sk, s, getData(p)); };
const sec = (s) => Math.round(s * 20);

// 1) espécie pela linhagem
check("espécie: Lobo-Guerreiro/Licantropo = lobo, Caçador/Predador = tigre, Beastkin/Lorde = leão",
  speciesOfStage("beastkin_2a") === "lobo" && speciesOfStage("beastkin_3a_ld") === "lobo" && speciesOfStage("beastkin_3b") === "tigre" && speciesOfStage("beastkin_1") === "leao" && speciesOfStage("beastkin_1_ld") === "leao");
check("formas concedidas pelo nível/estágio", getData(W).unlockedSkills.includes("beast_form") && getData(W).unlockedSkills.includes("beast_king"), getData(W).unlockedSkills.filter((x) => /beast|royal/.test(x)).join(","));

// 2) humanoide -> híbrida (lobo)
let t0 = SIM.T.tick; const r1 = cast(W, "beast_form");
check("Forma Fera ativa (lobo)", r1 === true, String(r1));
check("bsp = 1 (lobo), btr = 1 (humanoide->híbrida), bform = 1", prop(W, "etheria:bsp") === 1 && prop(W, "etheria:btr") === 1 && prop(W, "etheria:bform") === 1, `${prop(W, "etheria:bsp")}/${prop(W, "etheria:btr")}/${prop(W, "etheria:bform")}`);
check("hitbox da forma (evento etheria:bform_1)", W._events.includes("etheria:bform_1"));
const firstBody = LOGP.find((x) => x[1] === W.id && x[2] === "etheria:bform" && x[3] > 0), firstTr = LOGP.find((x) => x[1] === W.id && x[2] === "etheria:btr" && x[3] > 0);
check("corpo novo nunca aparece antes da transição (mesmo tick)", firstBody && firstTr && firstTr[0] <= firstBody[0], `btr@${firstTr?.[0]} bform@${firstBody?.[0]}`);
const pc0 = PARTS.n; tick(sec(BEAST_TR.grow.peak) - 1); const hz0 = Z.hurt; tick(3);
check("rugido da forma? (Fera não tem rugido: zumbi intacto)", Z.hurt === hz0);
check("partículas da transição emitidas (fxlib + emitMany)", PARTS.n > pc0 && PARTS.many.length > 0, `${PARTS.n - pc0} spawns, emitMany max ${Math.max(...PARTS.many)}`);
tick(sec(BEAST_TR.grow.dur - BEAST_TR.grow.peak) + 2);
check("fim da transição: btr volta a 0, corpo fica", prop(W, "etheria:btr") === 0 && prop(W, "etheria:bform") === 1);

// 3) híbrida -> completa (Rei Besta com rugido sincronizado)
Z.location = { x: 2.5, y: 64, z: 0.5 }; Z.hurt = 0;
const r2 = cast(W, "beast_king");
check("Rei Besta a partir da Forma Fera -> btr = 2 (híbrida->completa), bform = 2", r2 === true && prop(W, "etheria:btr") === 2 && prop(W, "etheria:bform") === 2, `${r2} btr ${prop(W, "etheria:btr")}`);
tick(sec(BEAST_TR.up.peak) - 2);
check("rugido ainda não causou dano antes da manifestação", Z.hurt === 0, `dano ${Z.hurt}`);
tick(4);
check("rugido causa dano NO instante da manifestação de poder", Z.hurt > 0, `dano ${Z.hurt.toFixed?.(1) ?? Z.hurt}`);
tick(sec(BEAST_TR.up.dur));
check("btr 0 após híbrida->completa", prop(W, "etheria:btr") === 0);

// 4) desfazer pelo menu: retorno suave (btr 3) e corpo humano
check("desfazer: começa o retorno (btr 3)", BF.cancelBeastForm(W) && prop(W, "etheria:btr") === 3 && prop(W, "etheria:bform") === 2);
tick(sec(BEAST_TR.back.dur) + 3);
check("desfazer: forma humana (bform 0, btr 0) e buff encerrado", prop(W, "etheria:bform") === 0 && prop(W, "etheria:btr") === 0 && !BF.beastFormOf(W), `bform ${prop(W, "etheria:bform")} btr ${prop(W, "etheria:btr")}`);

// 5) tigre: fim do tempo -> retorno exausto (btr 6) antes de voltar ao corpo humano
const rT = cast(Tg, "beast_form");
check("tigre: bsp = 2", rT === true && prop(Tg, "etheria:bsp") === 2 && prop(Tg, "etheria:btr") === 1);
let sawTired = false, tiredAt = 0, bodyOffAt = 0; const end = SIM.T.tick + 30 * 20 + 40;
while (SIM.T.tick < end) { tick(1); if (!sawTired && prop(Tg, "etheria:btr") === 6) { sawTired = true; tiredAt = SIM.T.tick; } if (sawTired && !bodyOffAt && prop(Tg, "etheria:bform") === 0) bodyOffAt = SIM.T.tick; }
check("fim do tempo: retorno exausto (btr 6) e depois corpo humano", sawTired && bodyOffAt > tiredAt && prop(Tg, "etheria:btr") === 0, `btr6@${tiredAt} bform0@${bodyOffAt} (${((bodyOffAt - tiredAt) / 20).toFixed(2)}s, animação ${BEAST_TR.tired.dur}s)`);
check("retorno exausto dura o mesmo que a animação (±3 ticks)", Math.abs(bodyOffAt - tiredAt - sec(BEAST_TR.tired.dur)) <= 3);

// 6) despertar (Besta Real) do leão: precisa do estágio -> forçamos o estágio 3 só para o teste da transição
getData(Lc).raceStage = "beastkin_1"; const why = BF.formLockReason(getData(Lc), "royal_beast");
check("Besta Real bloqueada no estágio 1", !!why, why ?? "");
getData(W).raceStage = "beastkin_3a"; tick(201);
check("evolução da raça (2a -> 3a) mostra a EVOLUÇÃO DE FORMA (btr 4) mesmo fora de forma", prop(W, "etheria:btr") === 4 && prop(W, "etheria:bform") === 2 && prop(W, "etheria:bsp") === 1, `btr ${prop(W, "etheria:btr")} bform ${prop(W, "etheria:bform")}`);
tick(sec(BEAST_TR.evo.dur + BEAST_TR.back.dur) + 6);
check("evolução de forma termina na forma humana", prop(W, "etheria:bform") === 0 && prop(W, "etheria:btr") === 0);
tick(201);
const rW = cast(W, "royal_beast");
check("Besta Real (Licantropo) -> btr 5 (despertar), bform 3", rW === true && prop(W, "etheria:btr") === 5 && prop(W, "etheria:bform") === 3, `${rW}`);
tick(sec(BEAST_TR.wake.dur) + 2);
check("despertar concluído", prop(W, "etheria:btr") === 0 && prop(W, "etheria:bform") === 3);

// 7) morte (buff limpo): volta imediata, sem animação presa
clearBuffs(W.id); tick(11);
check("buff limpo (morte): corpo humano imediato", prop(W, "etheria:bform") === 0 && prop(W, "etheria:btr") === 0 && !BF.beastFormOf(W));

// 8) nível de efeitos: 'low' corta as partículas da transição (~25%)
const countFor = (lv) => { getData(Lc).settings.fx = lv; clearBuffs(Lc.id); BF.cancelBeastForm(Lc); tick(40); const a = PARTS.many.length, n0 = PARTS.n; const sum0 = PARTS.many.reduce((x, y) => x + y, 0); cast(Lc, "beast_form"); tick(sec(BEAST_TR.grow.dur) + 2); return { spawns: PARTS.n - n0, many: PARTS.many.slice(a).reduce((x, y) => x + y, 0), sum0 }; };
const hi = countFor("high"); const lo = countFor("low");
check("efeitos 'low' emitem bem menos que 'high' (100/55/25%)", lo.many < hi.many * 0.5 && lo.spawns < hi.spawns, `emitMany ${hi.many} -> ${lo.many}; spawns ${hi.spawns} -> ${lo.spawns}`);
check("leão: bsp = 0", prop(Lc, "etheria:bsp") === 0);
{ // 8.30: escolha da fera no menu e voo da Besta Real do leão
  const FL = await import("./scripts/systems/flight.js"); clearBuffs(W.id); tick(12); getData(W).raceStage = "beastkin_3a"; const nm = BF.chooseBeastSpecies(W, "leao"); const r = cast(W, "royal_beast");
  check("escolher a fera: Licantropo que escolhe o leão vira o Carrion (bsp 0, bform 3)", !!nm && r === true && prop(W, "etheria:bsp") === 0 && prop(W, "etheria:bform") === 3, `${nm} ${r}`);
  check("Besta Real do leão tem asas (pode voar); lobo não", FL.royalWings(W) === true && (W.setProperty("etheria:bsp", 1), FL.royalWings(W) === false)); W.setProperty("etheria:bsp", 0);
  tick(sec(BEAST_TR.wake.dur) + 2); BF.chooseBeastSpecies(W, "tigre"); check("trocar de fera em plena forma: anima a troca (btr 4) e vira tigre", prop(W, "etheria:bsp") === 2 && prop(W, "etheria:btr") === 4); check("fera inválida é recusada", BF.chooseBeastSpecies(W, "gato") === null); clearBuffs(W.id); tick(12); }
check("nenhum erro de script", SIM.LOG.length === 0, SIM.LOG.slice(0, 3).join(" | "));

// ------------------------------------------------------------ recursos do cliente
const PE = J(join(RP, "entity/player.entity.json"))["minecraft:client_entity"].description;
const RC = J(join(RP, "render_controllers/etheria_player_beastform.render_controllers.json")).render_controllers["controller.render.etheria_player_beastform"];
const GEO = {}; for (const k of RC.arrays.geometries["Array.bg"]) { const key = k.replace("Geometry.", ""); const id = PE.geometry[key]; const f = join(RP, "models/entity", id.replace("geometry.", "") + ".geo.json"); GEO[key] = existsSync(f) ? J(f)["minecraft:geometry"][0] : null; }
check("render controller: 9 geometrias/texturas declaradas no player.entity", RC.arrays.geometries["Array.bg"].length === 9 && RC.arrays.textures["Array.bt"].every((t) => PE.textures[t.replace("Texture.", "")]) && Object.values(GEO).every(Boolean));
check("texturas das formas existem", RC.arrays.textures["Array.bt"].every((t) => existsSync(join(RP, PE.textures[t.replace("Texture.", "")] + ".png"))));
check("material tr_glow (olhos/marcas brilhantes) declarado", RC.materials[0]["*"] === "Material.tr_glow" && PE.materials.tr_glow === "entity_emissive_alpha");
const cubes = Object.fromEntries(Object.entries(GEO).map(([k, g]) => [k, g.bones.reduce((n, b) => n + (b.cubes?.length ?? 0), 0)]));
check("até 400 cubos por forma", Object.values(cubes).every((n) => n <= 400), JSON.stringify(cubes));
// ------------------------------------------------------------ 8.30: feras em MALHA (padrão) — tools/dmesh/beasts.py, beast_anim.py, beast_wire.py
const RCM = J(join(RP, "render_controllers/etheria_player_beastform_mesh.render_controllers.json")).render_controllers["controller.render.etheria_player_beastform_mesh"];
const MG = {}; for (const k of RCM.arrays.geometries["Array.bg"]) { const id = PE.geometry[k.replace("Geometry.", "")], f = join(RP, "models/entity", id.replace("geometry.", "") + ".geo.json"); const g = existsSync(f) ? J(f)["minecraft:geometry"][0] : null; MG[id.replace("geometry.etheria_mesh_beast_", "")] = g && g.description.identifier === id ? g : null; }
check("malha: 9 geometrias e texturas existem e o identificador confere", Object.keys(MG).length === 9 && Object.values(MG).every(Boolean) && RCM.arrays.textures["Array.bt"].every((t) => existsSync(join(RP, PE.textures[t.replace("Texture.", "")] + ".png"))));
const polys = Object.fromEntries(Object.entries(MG).map(([k, g]) => [k, g.bones.reduce((n, b) => n + (b.poly_mesh?.polys.length ?? 0), 0)]));
check("malha: até 9000 faces por forma", Object.values(polys).every((n) => n > 2000 && n <= 9000), JSON.stringify(polys));
check("malha: faces com 4 vértices e índices válidos", Object.values(MG).every((g) => g.bones.every((b) => !b.poly_mesh || b.poly_mesh.polys.every((q) => q.length === 4 && q.every(([a, n, u]) => a < b.poly_mesh.positions.length && n < b.poly_mesh.normals.length && u < b.poly_mesh.uvs.length)))));
check("malha: pai declarado antes em todos os ossos", Object.values(MG).every((g) => { const s = new Set(); return g.bones.every((b) => { const ok = !b.parent || s.has(b.parent); s.add(b.name); return ok; }); }));
const MA = {}; for (const f of ["etheria_beastmesh", "etheria_beastmesh_gait", "etheria_beastmesh_tr"]) Object.assign(MA, J(join(RP, "animations", f + ".animation.json")).animations);
const bm = Object.entries(PE.animations).filter(([k]) => k.startsWith("bm_")), allMB = new Set(Object.values(MG).flatMap((g) => g.bones.map((b) => b.name)));
check("malha: toda animação bm_* existe e está em scripts.animate", bm.length === 41 && bm.every(([k, v]) => MA[v] && PE.scripts.animate.some((x) => typeof x === "object" && k in x)), `${bm.length}`);
check("malha: todo osso animado existe em algum dos 9 modelos", Object.values(MA).every((a) => Object.keys(a.bones).every((b) => allMB.has(b))), [...new Set(Object.values(MA).flatMap((a) => Object.keys(a.bones).filter((b) => !allMB.has(b))))].join(","));
{ const bad = []; for (const [k, v] of bm) { const m = k.match(/^bm_(walk|gallop)_(\w+)_(\w+)$/); if (!m) continue; const s = new Set(MG[`${m[2]}_${m[3]}`].bones.map((b) => b.name)); for (const b of Object.keys(MA[v].bones)) if (!s.has(b)) bad.push(k + ":" + b); } check("malha: a marcha usa só ossos do próprio modelo", bad.length === 0, bad.slice(0, 6).join(",")); }
{ const t = JSON.stringify(MA), q = [...new Set(t.match(/query\.[a-z_]+/g))]; check("malha: só consultas permitidas", q.every((x) => ["query.anim_time", "query.is_on_ground", "query.is_sneaking", "query.modified_move_speed", "query.modified_distance_moved", "query.property"].includes(x)) && !/variable\./.test(t), q.join(",")); }
// quem está ligado para cada (fera, forma, transição, malha/cubos)? Avalia as condições do player.entity e exige: nunca escala 0 no corpo da fera
const cond = (c, P, v = {}) => { const js = c.replace(/query\.property\('([^']+)'\)/g, (_, k) => `P[${JSON.stringify(k)}]`).replace(/query\.([a-z_]+)(\(\))?/g, (_, k) => `(Q.${k} ?? 0)`).replace(/variable\.([a-z_0-9]+)/g, (_, k) => `(v.${k} ?? 0)`).replace(/math\.clamp/gi, "clamp").replace(/math\.(\w+)/gi, (_, f) => `Math.${f.toLowerCase()}`);
  return Number(new Function("P", "Q", "v", "clamp", `return (${js});`)(P, { is_on_ground: 1, modified_move_speed: 0.86 }, v, (x, a, b) => Math.min(b, Math.max(a, x)))); };
const ALLA = {}; { const { readdirSync } = await import("node:fs"); for (const f of readdirSync(join(RP, "animations"))) if (f.endsWith(".json")) { try { Object.assign(ALLA, J(join(RP, "animations", f)).animations); } catch { /* ignore */ } } }
const BASEP = Object.fromEntries(Object.entries(PROPDEF).map(([k, d]) => [k, d.default ?? (d.type === "enum" ? d.values[0] : 0)]));
const zeroed = [], none = [], both = [];
for (const dc of [false, true]) for (let sp = 0; sp < 3; sp++) for (let bf = 1; bf <= 3; bf++) {
  const P = { ...BASEP, "etheria:bsp": sp, "etheria:bform": bf, "etheria:dcube": dc, "etheria:race": "beastkin" }, v = { etheria_dragon: 1, etheria_bm: dc ? 0 : sp * 3 + bf };
  const on = PE.scripts.animate.filter((x) => typeof x === "object").filter((x) => { const [k, c] = Object.entries(x)[0]; try { return cond(c, P, v) > 0; } catch { return false; } }).map((x) => Object.keys(x)[0]);
  for (const k of on) for (const [b, ch] of Object.entries(ALLA[PE.animations[k]]?.bones ?? {})) if (ch.scale === 0 && !/Item$/.test(b)) zeroed.push(`${k}:${b}`);
  const nm = on.filter((k) => k.startsWith("bm_")).length, nc = on.filter((k) => k.startsWith("bform_")).length; if (dc ? nm || !nc : nc || nm < 2) none.push(`${sp}/${bf}/${dc}: ${on.filter((k) => /^b(m|form)_/.test(k))}`);
  const rc = PE.render_controllers.filter((x) => typeof x === "object" && /player_beastform|player_dragon|third_person|player_slime|player_mimic/.test(Object.keys(x)[0]) && !/spectator/.test(Object.keys(x)[0]) && cond(Object.values(x)[0], P, v) > 0).map((x) => Object.keys(x)[0].split(".").pop()); if (rc.length !== 1 || rc[0].endsWith("_mesh") === dc) both.push(rc.join("+"));
}
check("nenhuma animação ligada zera o corpo da fera (o corpo humano escondido não apaga a fera)", zeroed.length === 0, [...new Set(zeroed)].slice(0, 6).join(","));
check("malha e cubos usam só as próprias animações", none.length === 0, none.slice(0, 2).join(" | "));
check("exatamente um corpo desenhado por vez (malha OU cubos, sem humano/dragão junto)", both.length === 0, both.slice(0, 3).join(" | "));
check("armaduras humanas somem na forma de fera", (await import("node:fs")).readdirSync(join(RP, "attachables")).filter((f) => { const t = readFileSync(join(RP, "attachables", f), "utf8"); return t.includes("etheria:mimic") && !t.includes("etheria:bform"); }).length === 0);
const ANIMS = {}; for (const f of ["etheria_beastform", "etheria_beastform_gait", "etheria_beastform_tr"]) Object.assign(ANIMS, J(join(RP, "animations", f + ".animation.json")).animations);
const used = Object.entries(PE.animations).filter(([k]) => k.startsWith("bform_"));
check("animações bform_* do player.entity existem", used.every(([, v]) => ANIMS[v]), used.filter(([, v]) => !ANIMS[v]).map(([k]) => k).join(","));
check("toda bform_* tem entrada em scripts.animate", used.every(([k]) => PE.scripts.animate.some((x) => typeof x === "object" && k in x)));
const boneSets = Object.values(GEO).map((g) => new Set(g.bones.map((b) => b.name)));
const missing = []; for (const [n, a] of Object.entries(ANIMS)) for (const b of Object.keys(a.bones)) if (!boneSets.every((s) => s.has(b))) missing.push(`${n}:${b}`);
check("todas as 9 geometrias têm os ossos das animações (mesmo esqueleto)", missing.length === 0, missing.slice(0, 5).join(","));
const parentsOk = Object.values(GEO).every((g) => { const s = new Set(); return g.bones.every((b) => { const ok = !b.parent || s.has(b.parent); s.add(b.name); return ok; }); });
check("hierarquia de ossos válida (pai declarado antes)", parentsOk);
const txt = JSON.stringify(ANIMS); const qs = [...new Set(txt.match(/query\.[a-z_]+/g))];
check("só consultas permitidas nas animações", qs.every((q) => ["query.anim_time", "query.is_on_ground", "query.is_sneaking", "query.modified_move_speed", "query.property"].includes(q)) && !/variable\./.test(txt), qs.join(","));
check("loops com animation_length 3600; transições seguram o último quadro", Object.values(ANIMS).every((a) => a.loop !== true || a.animation_length === 3600) && Object.entries(ANIMS).filter(([n]) => n.includes(".tr_")).every(([, a]) => a.loop === "hold_on_last_frame"));
const trLen = Object.fromEntries(Object.values(BEAST_TR).map((t) => [t.n, t.dur]));
const trM = Object.fromEntries(Object.values(BEAST_TR).map((t) => [t.n, MA[PE.animations[`bm_tr_${Object.keys(BEAST_TR).find((k) => BEAST_TR[k] === t)}`]]?.animation_length]));
check("malha: duração das transições: script == animação", Object.entries(trLen).every(([n, d]) => trM[n] === d), JSON.stringify(trM));
const animTr = Object.fromEntries(PE.scripts.animate.filter((x) => typeof x === "object" && Object.keys(x)[0]?.startsWith("bform_tr_")).map((x) => { const k = Object.keys(x)[0]; return [Number(x[k].split("== ").pop()), ANIMS[PE.animations[k]].animation_length]; }));
check("duração das transições: script == animação", Object.entries(trLen).every(([n, d]) => Math.abs(animTr[n] - d) < 1e-6), JSON.stringify(animTr));
const props = PE.scripts.animate.map((x) => JSON.stringify(x)).join(" ");
check("propriedades usadas no cliente declaradas e sincronizadas", ["etheria:bform", "etheria:bsp", "etheria:btr", "etheria:tier", "etheria:lord"].every((k) => PROPDEF[k]?.client_sync) && /etheria:bsp/.test(props) && /etheria:btr/.test(props), `props ${Object.keys(PROPDEF).length}/32`);

if (process.env.DBG) console.log(LOGP.filter((x) => x[2] !== "etheria:bsp" && x[2].startsWith("etheria:b")).map((x) => x.join(":")).join(" "));
console.log(results.join("\n"));
console.log(`\n${results.length - fails}/${results.length} ok`);
process.exit(fails ? 1 : 0);
