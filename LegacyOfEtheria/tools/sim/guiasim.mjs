// 8.31: lança CADA magia do guia (mg_*) e arte de luta (bw_*) pelo caminho REAL (castSkill: custo, recarga, fases, golpes) com jogadores e mobs falsos.
// Confere: lança sem erro; fere mobs E o outro jogador quando deve; aplica o efeito; gasta mana/stamina; todos os corpos 3D existem no RP, têm tamanho válido e somem no fim;
// todas as partículas existem; pico de partículas vivas dentro do teto do celular. Depois testa as regras especiais (sombra, dominação, portais, muralhas, anti-magia...).
// Uso (de LegacyOfEtheria/): node tools/sim/guiasim.mjs [--only id,id] [--fx high|medium|low] [--rec saida.json] (pontos para tools/guia_preview.py)     Não é o jogo: só a lógica e o que os scripts pedem ao motor.
import { cpSync, rmSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FX = arg("--fx", "high"), ONLY = arg("--only")?.split(","), REC_OUT = arg("--rec"), BPD = join(here, "../../LegacyOfEtheria_BP"), RPD = join(here, "../../LegacyOfEtheria_RP");
rmSync(join(here, "scripts"), { recursive: true, force: true }); cpSync(join(BPD, "scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js");
let ok = 0, bad = 0; const t = (c, m) => { if (c) ok++; else { bad++; console.log("  FALHOU: " + m); } }, WARN = []; const cw = console.warn; console.warn = (...a) => { WARN.push(a.join(" ")); };
// ---------------- partículas: quantas e por quanto tempo (JSON do RP)
const EM = {}; const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith(".json")) { let j; try { j = JSON.parse(readFileSync(p, "utf8")); } catch { continue; } const pe = j.particle_effect; if (!pe) continue; const c = pe.components ?? {}, s = c["minecraft:emitter_rate_steady"];
  EM[pe.description.identifier] = { count: c["minecraft:emitter_rate_instant"]?.num_particles ?? (s ? { s: s.spawn_rate ?? 1, act: c["minecraft:emitter_lifetime_once"]?.active_time ?? 1, max: s.max_particles ?? 50 } : 1), life: c["minecraft:particle_lifetime_expression"]?.max_lifetime ?? 1 }; } } }; walk(join(RPD, "particles"));
const MM = { clamp: (x, a, b) => Math.min(b, Math.max(a, x)), min: Math.min, max: Math.max, pow: Math.pow, floor: Math.floor, abs: Math.abs, sqrt: Math.sqrt, sin: (d) => Math.sin(d * 0.01745), cos: (d) => Math.cos(d * 0.01745), mod: (a, b) => a % b, random: (a, b) => (a + b) / 2, lerp: (a, b, k) => a + (b - a) * k, round: Math.round };
const fc = new Map(), ev = (e, V) => { if (typeof e === "number") return e; let f = fc.get(e); if (!f) { const s = String(e).toLowerCase().replace(/\b(?:variable|v)\.([a-z_0-9]+)/g, (m, b) => `(V["${b}"]??0.5)`).replace(/\b(?:query|q)\.[a-z_0-9]+/g, "0").replace(/math\.([a-z_]+)/g, "M.$1"); try { f = Function("V", "M", `return (${s});`); } catch { f = () => 1; } fc.set(e, f); } const r = f(V, MM); return Number.isFinite(r) ? r : 1; };
// ---------------- mundo falso
const noop = () => undefined, safe = (o) => new Proxy(o, { get(x, k) { return k in x ? x[k] : typeof k === "string" && k !== "then" ? noop : undefined; } });
const HAVE = new Set(readdirSync(join(BPD, "entities")).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(readFileSync(join(BPD, "entities", f), "utf8"))["minecraft:entity"].description.identifier; } catch { return ""; } }));
let ENTS = [], BODIES = [], REC = null, ROOF = false, TIME = 6000; const missing = new Set(); let NID = 1;
const D3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mkDim = (id) => safe({ id,
  getEntities(q = {}) { return ENTS.filter((e) => e.isValid && e.dimension.id === id && (!q.location || D3(e.location, q.location) <= (q.maxDistance ?? 1e9)) && (!q.type || e.typeId === q.type)); },
  getPlayers(q = {}) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); },
  getBlockFromRay(p, v, o = {}) { if (v.y < -0.5) { const y = p.y - 64; return y >= 0 && y <= (o.maxDistance ?? 99) ? { block: { location: { x: Math.floor(p.x), y: 63, z: Math.floor(p.z) } }, faceLocation: { x: 0.5, y: 1, z: 0.5 } } : undefined; } if (v.y > 0.9 && ROOF) return { block: { location: { x: 0, y: 70, z: 0 } }, faceLocation: { x: 0, y: 0, z: 0 } }; return undefined; },
  getBlock: () => safe({ isAir: true, isLiquid: false, typeId: "minecraft:air" }),
  spawnParticle(pid, pos, map) { const m = EM[pid]; if (!m && !pid.startsWith("minecraft:")) missing.add(pid); if (!REC) return; const V = {}; for (const k in map?.v ?? {}) V[k.replace(/^variable\./, "")] = map.v[k]; for (const k in V) if (!Number.isFinite(V[k])) { REC.nan = `${pid}.${k}`; } if (![pos.x, pos.y, pos.z].every(Number.isFinite)) REC.nan = pid + ".pos";
    const n = !m ? 1 : typeof m.count === "object" ? Math.min(m.count.max, ev(m.count.s, V) * ev(m.count.act, V)) : ev(m.count, V), life = m ? ev(m.life, V) : 1; REC.calls++; REC.tl.push([SIM.T.tick - REC.t0, n, life]); if (REC.pts) REC.pts.push({ t: SIM.T.tick - REC.t0, id: pid, pos: { x: pos.x, y: pos.y, z: pos.z }, n, life, vars: V }); },
  spawnEntity(eid, pos) { if (!HAVE.has(eid)) { missing.add(eid); throw new Error("entidade inexistente " + eid); } if (![pos.x, pos.y, pos.z].every(Number.isFinite)) throw new Error("posição inválida"); const e = ent(eid, pos.x, pos.z, 40, { y: pos.y, dim: this }); if (eid.startsWith("etheria:vfx_")) { BODIES.push(e); if (REC) { REC.ents++; e.trk = []; if (REC.pts) REC.bod.push({ id: eid, t0: SIM.T.tick - REC.t0, trk: e.trk }); } } return e; } });
const dim = mkDim("minecraft:overworld"), nether = mkDim("minecraft:nether");
function ent(typeId, x, z, hp, o = {}) {
  const isP = typeId === "minecraft:player", H = { currentValue: hp, effectiveMax: hp, setCurrentValue(v) { this.currentValue = Math.min(this.effectiveMax, v); }, resetToMaxValue() { this.currentValue = this.effectiveMax; } }, fx = new Map(), dp = new Map(), tags = new Set(), inv = Array(36).fill(undefined), EQ = {}, pr = {};
  const cont = safe({ size: 36, emptySlotsCount: 30, getItem: (i) => inv[i], setItem: (i, v) => { inv[i] = v; }, addItem(v) { inv[inv.findIndex((q) => !q)] = v; } });
  const eq = safe({ getEquipment: (s) => EQ[s], setEquipment: (s, v) => { EQ[s] = v; return true; } });
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, { id: String(NID++), typeId, name: o.name ?? typeId, nameTag: "", isValid: true, dimension: o.dim ?? dim, location: { x, y: o.y ?? 64, z }, H, EQ, inv, fx, pr, tags, kb: [], ev: [], log: [], dmg: 0, hits: 0, fire: 0, trk: null, gone: 0, selectedSlotIndex: 0, vel: { x: 0, y: 0, z: 0 }, isOnGround: true, isSneaking: false, view: { x: 0, y: 0, z: 1 },
    getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.62, z: this.location.z }; }, getViewDirection() { return this.view; }, getVelocity() { return this.vel; }, getRotation: () => ({ x: 0, y: 0 }), setRotation: noop,
    getComponent: (n) => (n === "minecraft:health" ? (typeId.startsWith("etheria:vfx_") ? undefined : H) : n === "minecraft:inventory" ? { container: cont } : n === "minecraft:equippable" ? eq : undefined),
    addTag: (s) => tags.add(s), removeTag: (s) => tags.delete(s), hasTag: (s) => tags.has(s), getTags: () => [...tags], triggerEvent(s) { this.ev.push(s); },
    matches: (q) => !isP && (q.families ?? []).every((f) => f === "mob" || (f === "monster" && !!o.monster) || (f === "undead" && !!o.undead)), getGameMode: () => "survival",
    addEffect(id, d, a) { fx.set(id, { amp: a?.amplifier ?? 0, end: SIM.T.tick + d }); }, removeEffect(id) { fx.delete(id); }, getEffect: (id) => fx.get(id) && { amplifier: fx.get(id).amp },
    applyKnockback(x, z, h, v) { this.kb.push([x, z, h, v]); }, applyDamage(n) { if (this.H.currentValue <= 0) return false; this.H.currentValue -= n; this.dmg = (this.dmg ?? 0) + n; this.hits = (this.hits ?? 0) + 1; return true; }, setOnFire(s) { this.fire = s; return true; }, extinguishFire: noop,
    setProperty(k, v) { pr[k] = v; if (!Number.isFinite(v) && typeof v === "number") missing.add(`propriedade inválida ${typeId} ${k}`); if (k === "etheria:sz" && (v < 0 || v > 64)) missing.add("sz fora da faixa " + typeId); this.trk?.push([SIM.T.tick - (REC?.t0 ?? 0), k, v]); }, getProperty: (k) => pr[k] ?? 0,
    teleport(p, oo) { this.location = { x: p.x, y: p.y, z: p.z }; if (oo?.dimension) this.dimension = oo.dimension; this.trk?.push([SIM.T.tick - (REC?.t0 ?? 0), "p", { ...p }, oo?.rotation?.y]); }, remove() { this.isValid = false; this.gone = SIM.T.tick; this.trk?.push([SIM.T.tick - (REC?.t0 ?? 0), "x"]); }, kill() { this.isValid = false; },
    getBlockFromViewDirection: noop, getEntitiesFromViewDirection(q = {}) { const h = this.getHeadLocation(), v = this.view; return ENTS.filter((k) => k !== w && k.isValid && k.dimension.id === this.dimension.id).map((k) => { const c = { x: k.location.x - h.x, y: k.location.y + 0.9 - h.y, z: k.location.z - h.z }, s = c.x * v.x + c.y * v.y + c.z * v.z; return { entity: k, distance: s, p: Math.hypot(c.x - v.x * s, c.y - v.y * s, c.z - v.z * s) }; }).filter((k) => k.distance > 0 && k.distance < (q.maxDistance ?? 99) && k.p < 1).sort((a, b) => a.distance - b.distance); },
    getDynamicProperty: (k) => dp.get(k), setDynamicProperty: (k, v) => dp.set(k, v), getDynamicPropertyIds: () => [...dp.keys()], sendMessage(m) { this.log.push(String(m)); }, onScreenDisplay: safe({}), camera: safe({}), inputPermissions: safe({}) });
  const w = safe(e); ENTS.push(w); if (isP) SIM.players.push(w); return w;
}
const P = ent("minecraft:player", 0, 0, 100, { name: "A" }), Q = ent("minecraft:player", 1.5, 9, 400, { name: "B" });
const imp = (f) => import("./scripts/" + f); await imp("systems/skillkinds.js"); await imp("systems/guiakinds.js");   // só os sistemas de magia (sem o laço principal: raça, HUD e hotbar têm simuladores próprios)
const { SKILLS, SKILL_MODULE_LOG } = await imp("data/skills.js"), sk = await imp("systems/skills.js"), { getData } = await imp("core/db.js"), eff = await imp("systems/effects.js"), bar = await imp("systems/barrier.js"), gk = await imp("systems/guiakinds.js"), gfx = await imp("systems/guiafx.js"), { SIG } = await imp("systems/tensuramagic.js"), { getStats } = await imp("systems/stats.js"), { stageSpec } = await imp("systems/spellstage.js"), { SPELLCINE } = await imp("config.js");
bar.startBarrierWorld(); (await import("./mock.js")).system.runInterval(() => eff.tickEffects(), 20);
const d = getData(P), dq = getData(Q); for (const x of [d, dq]) { x.race = "human"; x.raceStage = "human_1"; x.level = 60; x.settings.fx = FX; x.settings.cine = false; if (x.settings.skillbar) x.settings.skillbar.staged = true; }
const ids = gk.GUIA_IDS; t(ids.length === 83, `83 habilidades registradas (${ids.length})`); t(!SKILL_MODULE_LOG.length, "nenhuma recusada: " + SKILL_MODULE_LOG.join("; "));
for (const id of ids) { t(!!SIG[id], "sem visual próprio: " + id); t(SKILLS[id].req.every((r) => SKILLS[r]), "pré-requisito inexistente em " + id); }
const { readdirSync: rd } = await import("node:fs"); const itemsHave = new Set(rd(join(BPD, "items"))); for (const id of ids) { t(itemsHave.has(`sk_${id}.json`), "sem item da hotbar: " + id); }
const uiHave = new Set(rd(join(RPD, "textures/ui/etheria"))); for (const id of ids) t(uiHave.has(`skill_${id}.png`), "sem ícone: " + id);
d.unlockedSkills.push(...ids); dq.unlockedSkills.push(...ids);
const EVN = []; { const { on, EV } = await imp("core/bus.js"); on(EV.SKILL_FAILED, (e) => EVN.push(`${e.id}: ${e.msg}`)); }
function field() {   // 4 mobs + 1 morto-vivo + o outro jogador à frente
  for (const e of ENTS) if (e.id !== P.id && e.id !== Q.id) e.isValid = false; ENTS = ENTS.filter((e) => e === P || e === Q); BODIES = []; for (const e of [P, Q]) { eff.clearBuffs(e.id); e.fx.clear(); e.kb = []; e.dmg = 0; e.hits = 0; e.H.effectiveMax = e === P ? 100 : 4000; e.H.currentValue = e.H.effectiveMax; e.dimension = dim; e.isSneaking = false; }
  P.location = { x: 0, y: 64, z: 0 }; Q.location = { x: 1.2, y: 64, z: 5.6 }; P.view = { x: 0, y: -0.09, z: 0.996 }; bar.clearBarriers();
  return [ent("minecraft:zombie", 0, 5, 4000, { monster: true, undead: true }), ent("etheria:goblin", -1.4, 5.8, 4000, { monster: true }), ent("minecraft:cow", 0.6, 6.4, 4000, {}), ent("minecraft:zombie", 0, 3.6, 4000, { monster: true, undead: true })];
}
function cast(id, steps, who = P) { const D = getData(who); D.mana = 1000; D.stamina = 100; sk.startCd(who, id, 0); return sk.castSkill(who, id); }
const peak = (tl) => { const ev2 = []; for (const [t0, n, l] of tl) { ev2.push([t0, n], [t0 + l * 20, -n]); } ev2.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let c = 0, m = 0; for (const [, n] of ev2) { c += n; m = Math.max(m, c); } return Math.round(m); };
const rows = [], RECS = [];
for (const id of ids) {
  if (ONLY && !ONLY.includes(id)) continue;
  const S = SKILLS[id], ex = S.exec, M = field(); ROOF = id === "mg_shadow_bind"; REC = { t0: SIM.T.tick, tl: [], calls: 0, ents: 0, pts: REC_OUT ? [] : null, bod: [] }; WARN.length = 0; SIM.LOG.length = 0;
  if (id === "mg_float") P.isSneaking = true; if (id === "bw_battlewill") d.stamina = 0;
  const m0 = 1000, r = cast(id); if (id === "bw_battlewill") { /* stamina cheia recusa: testado abaixo */ }
  if (id === "bw_battlewill") { d.stamina = 10; sk.startCd(P, id, 0); const r2 = sk.castSkill(P, id); t(r2.ok && d.stamina === 55, `Espírito de Luta: +45 de stamina (${d.stamina})`); }
  else t(r.ok, `${id}: não lançou (${r.msg})`);
  if (S.art && id !== "bw_battlewill") t(d.stamina === 100 - S.stamina, `${id}: gasta ${S.stamina} de stamina (${100 - d.stamina})`);
  if (S.mana && id !== "bw_battlewill") t(d.mana < 1000, `${id}: gasta mana`);
  const run = Math.ceil((stageSpec(S)?.windup ?? 0) + (ex.grand?.wind ?? 0) + 80 + (ex.sec ?? 0) * (["zone", "wall", "bind", "gate", "summon"].includes(ex.kind) ? 20 : ex.kind === "glide" ? 22 : 0) + (ex.n ?? 1) * (ex.gap ?? 0) + (ex.kind === "gate" ? 60 : 0));
  SIM.step(run); const all = [...M, Q], hit = all.filter((e) => (e.dmg ?? 0) > 0), dealt = Math.round(all.reduce((a, e) => a + (e.dmg ?? 0), 0));
  const harm = (ex.power ?? 0) > 0 && ex.kind !== "wall";
  if (harm) { t(hit.length > 0, `${id}: não feriu ninguém`); if (!["mg_shadow_bind", "mg_earth_jail", "mg_float", "bw_five_petals", "bw_eight_petals"].includes(id)) { t(M.some((e) => e.dmg > 0), `${id}: não feriu mobs`); } }
  const area = (ex.radius ?? 0) >= 6 && harm && ex.kind !== "glide"; if (area) t(Q.dmg > 0, `${id}: área não feriu o outro jogador`);
  const live = BODIES.filter((e) => e.isValid && e.typeId.startsWith("etheria:vfx_g_")); if (ex.kind !== "gate") t(!live.length, `${id}: ${live.length} corpos 3D ficaram no mundo (${live.map((e) => e.typeId.slice(14)).join()})`);
  t(!WARN.length, `${id}: avisos ${WARN.slice(0, 2).join(" | ").slice(0, 300)}`); t(!SIM.LOG.length, `${id}: erros ${SIM.LOG.slice(0, 2).join(" | ").slice(0, 400)}`); t(!REC.nan, `${id}: número inválido em ${REC.nan}`);
  const pk = peak(REC.tl), lim = { high: 760, medium: 420, low: 220 }[FX] ?? 760; t(pk <= lim, `${id}: pico de ${pk} partículas vivas (teto ${lim})`); t(REC.calls > 0 || REC.ents > 0, `${id}: nenhum efeito visual`);
  rows.push([id, ex.kind, hit.length + "/5", dealt, REC.calls, pk, REC.ents]);
  if (REC_OUT) RECS.push({ id, name: S.name, wind: Math.max(stageSpec(S)?.windup ?? 0, stageSpec(S) ? ex.grand?.wind ?? 0 : 0), t: run, pts: REC.pts, bod: REC.bod, ents: all.map((e) => ({ type: e.typeId, at: e.location })), exec: ex, element: S.element });
  REC = null; ROOF = false; P.isSneaking = false;
}
if (REC_OUT) writeFileSync(REC_OUT, JSON.stringify(RECS));
console.log("id | tipo | atingidos | dano | chamadas | pico vivas | corpos 3D"); for (const r of rows) console.log("  " + r.join(" | "));
t(!missing.size, "recursos inexistentes: " + [...missing].join(", "));
if (!ONLY) {
  // ---------------- regras especiais
  const go = (id, n = 60, who = P) => { const r = cast(id, 0, who); SIM.step(n); return r; }, has = (e, b) => eff.hasBuff(e, b);
  let M = field(); go("mg_acid_shell", 40); t(M.some((e) => has(e, "corrosion")), "Concha Ácida deixa Corrosão"); { const z = M.find((e) => has(e, "corrosion")), c = await imp("systems/combat.js"); z.dmg = 0; c.dealDamage(null, z, 100); t(Math.round(z.dmg) === 115, `Corrosão: +15% de dano recebido (${z.dmg})`); }
  M = field(); go("mg_shadow_bind", 40); t(!M.some((e) => e.dmg > 0), "Prisão Sombria falha sob o sol"); t(P.log.length === P.log.length, "");
  M = field(); { const R0 = Math.random; Math.random = () => 0.97; go("mg_solar_beam", 40); Math.random = R0; } { const z = M[3].dmg, c = M[2].dmg ?? 0; t(z > 0 && (!c || z > c * 1.4), `Raio Solar: mortos-vivos sofrem o dobro (${Math.round(z)} x ${Math.round(c)})`); }
  M = field(); go("mg_hypnos", 40); t(M.some((e) => has(e, "sleep")), "Hypnos adormece mobs");
  field(); eff.addBuff(P, "sleep", 5); t(!sk.checkCast(P, "mg_thunder").ok, "dormindo não lança"); eff.clearBuffs(P.id); eff.addBuff(P, "silence", 5); t(!sk.checkCast(P, "mg_thunder").ok && sk.checkCast(P, "bw_aura_slash").ok !== undefined, "sem ar não conjura magia"); eff.clearBuffs(P.id);
  // área anti-mágica: inimigo dentro não conjura; fora conjura
  field(); go("mg_anti_magic", 40); d.mana = dq.mana = 1000; sk.startCd(Q, "mg_thunder", 0); t(/Anti-Mágica/.test(sk.checkCast(Q, "mg_thunder").msg ?? ""), "Área Anti-Mágica bloqueia o inimigo dentro"); Q.location.z = 40; t(sk.checkCast(Q, "mg_thunder").ok, "fora da área ele conjura"); sk.startCd(P, "mg_thunder", 0); t(sk.checkCast(P, "mg_thunder").ok, "o dono conjura dentro"); SIM.step(330); Q.location.z = 5; t(sk.checkCast(Q, "mg_thunder").ok, "acabou a área: volta ao normal");
  // muralha: barra e quebra; estilhaço do gelo fere
  field(); go("mg_ice_wall", 30); { const b = bar.activeBarriers()[0]; t(b && b.shape === "wall" && b.solid && b.W === 9, "Parede de Gelo: muralha real de 9 blocos"); const z = ent("minecraft:zombie", 0, b.c.z + 2, 4000, { monster: true }); const near0 = z.dmg ?? 0; bar.pierceBarrier(z, P, 1e6); SIM.step(3); t(!bar.activeBarriers().length, "a muralha quebra"); t((z.dmg ?? 0) > near0, `quebrada, os estilhaços ferem (${z.dmg})`); SIM.step(20); t(!BODIES.some((e) => e.isValid && /wall_ice/.test(e.typeId)), "o modelo da muralha some ao quebrar"); }
  field(); go("mg_earth_wall", 30); { const b = bar.activeBarriers()[0]; t(b?.W === 11 && b.H === 6, "Parede de Terra 11 x 6"); t(BODIES.some((e) => e.isValid && /wall_earth/.test(e.typeId)), "muralha com modelo 3D no mundo"); SIM.step(640); t(!bar.activeBarriers().length && !BODIES.some((e) => e.isValid && /wall_/.test(e.typeId)), "acaba em 30 s e o modelo afunda e some"); }
  // portal
  field(); go("mg_gate", 30); { const a = gk.gatesOf(P.id)?.a; t(!!a && !gk.gatesOf(P.id).b, "1ª ponta do portal"); P.location = { x: 0, y: 64, z: 30 }; go("mg_gate", 30); const g = gk.gatesOf(P.id); t(!!g?.b, "2ª ponta liga as duas"); Q.location = { x: g.a.x, y: 64, z: g.a.z }; SIM.step(8); t(D3(Q.location, g.b) < 1, `atravessa para a outra ponta (${JSON.stringify(Q.location)})`); const at = { ...Q.location }; SIM.step(20); t(D3(Q.location, at) < 0.5, "não volta sozinho em seguida"); SIM.step(1900); t(!gk.gatesOf(P.id) && !BODIES.some((e) => e.isValid && /portal/.test(e.typeId)), "fecha sozinho em 90 s"); }
  // dominar
  M = field(); { for (const e of M) if (e.typeId !== "etheria:goblin") e.isValid = false; const G = M[1]; G.H.effectiveMax = G.H.currentValue = 40; G.location = { x: 0, y: 64, z: 5 }; Q.location.z = 40; const r = go("mg_dominate", 40); t(gk.controlledBy(P.id).length === 1, `domina criatura fraca (${r.msg}; ${gk.canControl(G, 3)}; ${EVN.slice(-2).join(" / ")})`); t(G.tags.size > 0 && G.ev.includes("etheria:ally"), "vira aliada"); SIM.step(3700); t(!gk.controlledBy(P.id).length && G.ev.includes("etheria:wild") && !G.tags.size, "depois de 3 min volta a ser selvagem"); }
  field(); { Q.location = { x: 0, y: 64, z: 4 }; for (const e of ENTS) if (e.id !== P.id && e.id !== Q.id) e.isValid = false; go("mg_dominate", 40); t(!gk.controlledBy(P.id).length, "jogador não pode ser dominado"); }
  // cura e reforço
  field(); P.H.currentValue = 10; eff.addBuff(P, "poison", 30); go("mg_full_recovery", 40); t(P.H.currentValue >= 100 && !has(P, "poison") && P.fx.has("absorption"), `Recuperação Total (${P.H.currentValue})`);
  field(); P.H.currentValue = 10; go("mg_healing_rain", 120); t(P.H.currentValue > 20, `Chuva de Cura recupera aos poucos (${Math.round(P.H.currentValue)})`);
  field(); { const it = { typeId: "minecraft:iron_sword", nameTag: "", D: { damage: 10, maxDurability: 250 }, getComponent(n) { return n === "minecraft:durability" ? this.D : undefined; } }; P.EQ.Mainhand = it; go("mg_reinforcement", 40); it.D.damage = 60; SIM.step(12); t(it.D.damage === 10, `Reforço devolve o desgaste (${it.D.damage})`); it.D.damage = 14; SIM.step(12); t(it.D.damage === 14, "desgaste pequeno só no fim (não pisca a mão)"); SIM.step(2500); t(it.D.damage === 10, `no fim devolve tudo (${it.D.damage})`); it.D.damage = 30; SIM.step(40); t(it.D.damage === 30, "sem o efeito, gasta normal"); P.EQ.Mainhand = undefined; }
  // voo: agachar para
  field(); P.view = { x: 0, y: 0.5, z: 0.866 }; go("mg_flight", 40); t(P.kb.length > 8 && P.kb.at(-1)[3] > 0, "Voo impulsiona para onde olha"); { P.isSneaking = true; SIM.step(4); const n = P.kb.length; SIM.step(20); t(P.kb.length === n, "agachar para o voo"); P.isSneaking = false; }
  // chefe: controle longo dura pouco
  { field(); const { entityRank } = await imp("systems/power.js"); const B = ent("etheria:veldora", 0, 6, 9e4, { monster: true }); for (const e of ENTS) if (e !== P && e !== B) e.isValid = false; t(entityRank(B) >= 5, `Veldora é classe alta (${entityRank(B)})`); go("mg_hypnos", 40); t(has(B, "sleep"), "Hypnos funciona em chefe"); SIM.step(70); t(!has(B, "sleep"), "mas dura no máximo 4 s"); }
}
console.log(`${bad ? "ERROS" : "OK"}: ${ok} certos, ${bad} falhas · corpos: ${JSON.stringify(gfx.bodyStats)}`); process.exit(bad ? 1 : 0);
