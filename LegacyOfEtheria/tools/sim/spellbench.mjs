// Banco de magias: lança CADA magia de ataque com um jogador falso (mock) e mede, por magia:
//   chamadas de spawnParticle (custo de script), partículas estimadas (num_particles avaliado com as variáveis Molang de cada chamada),
//   pico de partículas vivas (soma das vidas que se sobrepõem por tick), corpos 3D (spawnEntity) e o pico de chamadas num único tick.
// Uso (de LegacyOfEtheria/):  node tools/sim/spellbench.mjs [--fx high|medium|low] [--json saida.json] [--base antes.json] [--ml 0..10] [--only id,id]
//   --base compara com uma medição salva antes (tabela antes x depois).  --pts grava os pontos/emissores de 1 magia por elemento (prévia em PIL).
// Não é o jogo: o mock não renderiza nada, só conta o que os scripts pedem ao motor. As estimativas vêm dos JSON de RP/particles.
import { cpSync, rmSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FX = arg("--fx", "high"), OUT = arg("--json"), BASE = arg("--base"), ML = Number(arg("--ml", 0)), ONLY = arg("--only"), PTS = arg("--pts");
const MAXF = Number(arg("--max", 0));

rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
// --old <commit>: mede o "antes" trocando o pipeline de efeitos (skillfx/spellstage/tiers) pela versão daquele commit
const OLD = arg("--old");
if (OLD) { const { execSync } = await import("node:child_process"); for (const f of ["systems/skillfx.js", "systems/spellstage.js", "data/tiers.js"]) writeFileSync(join(here, "scripts", f), execSync(`git show ${OLD}:LegacyOfEtheria/LegacyOfEtheria_BP/scripts/${f}`, { cwd: here })); }
const { SIM } = await import("./mock.js");

// ------------------------------------------------------------ emissores (RP/particles): contagem e vida por variável
const PDIR = join(here, "../../LegacyOfEtheria_RP/particles");
const EM = {};
function walk(d) { for (const f of readdirSync(d, { withFileTypes: true })) { if (f.isDirectory()) walk(join(d, f.name)); else if (f.name.endsWith(".json")) load(join(d, f.name)); } }
function load(f) {
  let j; try { j = JSON.parse(readFileSync(f, "utf8")); } catch { return; }
  const pe = j.particle_effect; if (!pe) return; const c = pe.components ?? {};
  let count = 1, life = 1;
  if (c["minecraft:emitter_rate_instant"]) count = c["minecraft:emitter_rate_instant"].num_particles ?? 1;
  else if (c["minecraft:emitter_rate_steady"]) {
    const s = c["minecraft:emitter_rate_steady"], act = c["minecraft:emitter_lifetime_once"]?.active_time ?? c["minecraft:emitter_lifetime_looping"]?.active_time ?? 1;
    count = { steady: s.spawn_rate ?? 1, act, max: s.max_particles ?? 50 };
  }
  life = c["minecraft:particle_lifetime_expression"]?.max_lifetime ?? 1;
  EM[pe.description.identifier] = { count, life };
}
walk(PDIR);
const MM = { clamp: (x, a, b) => Math.min(b, Math.max(a, x)), min: Math.min, max: Math.max, pow: Math.pow, floor: Math.floor, abs: Math.abs, sqrt: Math.sqrt,
  sin: (d) => Math.sin((d * Math.PI) / 180), cos: (d) => Math.cos((d * Math.PI) / 180), mod: (a, b) => a % b, random: (a, b) => (a + b) / 2, lerp: (a, b, t) => a + (b - a) * t, round: Math.round };
const cache = new Map();
function ev(e, V) {
  if (typeof e === "number") return e;
  let f = cache.get(e);
  if (!f) {
    const s = String(e).toLowerCase().replace(/\b(?:variable|v)\.([a-z_0-9]+)/g, (m, b) => `(V["${b}"] ?? (/^particle_random/.test("${b}") ? 0.5 : 0))`)
      .replace(/\b(?:query|q)\.[a-z_0-9]+/g, "0").replace(/math\.([a-z_]+)/g, "M.$1");
    try { f = Function("V", "M", `return (${s});`); } catch { f = () => NaN; }
    cache.set(e, f);
  }
  try { const r = f(V, MM); return Number.isFinite(r) ? r : 1; } catch { return 1; }
}
function estimate(id, vars) {
  const m = EM[id]; if (!m) return { n: 1, life: 1 };
  let n;
  if (typeof m.count === "object") n = Math.min(m.count.max, ev(m.count.steady, vars) * ev(m.count.act, vars));
  else n = ev(m.count, vars);
  return { n: Math.max(0, Math.round(n)), life: Math.max(0.05, ev(m.life, vars)) };
}

// ------------------------------------------------------------ jogador e dimensão falsos
let REC = null;
const noop = () => undefined;
const safeObj = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" ? noop : undefined); } });
const fakeEnt = (id) => safeObj({ id, typeId: id, isValid: true, location: { x: 0, y: 64, z: 0 }, setProperty: noop, getProperty: () => 0, teleport: noop, remove() { this.isValid = false; }, addEffect: noop, triggerEvent: noop });
const dim = safeObj({
  id: "minecraft:overworld",
  spawnParticle(id, pos, map) {
    if (!REC) return;
    const vars = {}; if (map?.v) for (const k in map.v) vars[k.replace(/^variable\./, "")] = map.v[k];
    const est = estimate(id, vars);
    if (SRC) { const st = new Error().stack.split("\n").slice(2).map((l) => (l.match(/scripts\/([a-z/]+\.js)/) ?? [])[1]).filter((f) => f && f !== "systems/fxlib.js"); const k = st[0] ?? "?"; SRCT[k] = (SRCT[k] ?? 0) + 1; }
    REC.calls++; REC.parts += est.n; REC.byId[id] = (REC.byId[id] ?? 0) + 1;
    const t = SIM.T.tick - REC.t0; REC.tl.push([t, est.n, est.life]);
    REC.tickCalls[t] = (REC.tickCalls[t] ?? 0) + 1;
    if (REC.pts) REC.pts.push({ t, id, pos: { x: pos.x, y: pos.y, z: pos.z }, n: est.n, life: est.life, vars });
  },
  spawnEntity(id, pos) { if (REC) { REC.ents++; if (REC.pts) REC.pts.push({ t: SIM.T.tick - REC.t0, id, pos: { ...pos }, n: 0, ent: true, vars: {} }); } return fakeEnt(id); },
  getBlock: () => safeObj({ isAir: true, isLiquid: false, typeId: "minecraft:air" }),
  getEntities: () => [], getPlayers: () => [], getEntitiesAtBlockLocation: () => [],
  getBlockFromRay: () => undefined, getEntitiesFromRay: () => [], getTopmostBlock: () => undefined,
});
const props = new Map();
const player = safeObj({
  id: "-77", name: "Bench", typeId: "minecraft:player", isValid: true, dimension: dim,
  location: { x: 0.5, y: 64, z: 0.5 },
  getHeadLocation: () => ({ x: 0.5, y: 65.62, z: 0.5 }),
  getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
  getRotation: () => ({ x: 0, y: 0 }),
  getVelocity: () => ({ x: 0, y: 0, z: 0 }),
  getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v), getDynamicPropertyIds: () => [...props.keys()],
  getBlockFromViewDirection: () => undefined, getEntitiesFromViewDirection: () => [],
  getComponent: () => undefined, getTags: () => [], hasTag: () => false, isSneaking: false, isOnGround: true,
  playSound: noop, sendMessage: noop, runCommand: noop,
});
SIM.players.push(player);

const { SKILLS } = await import("./scripts/data/skills.js");
const { playSkillFx } = await import("./scripts/systems/skillfx.js");
const { stageSpec, runStaged } = await import("./scripts/systems/spellstage.js");
const { getData } = await import("./scripts/core/db.js");
const d = getData(player); d.settings.fx = FX;
if (ML) for (const id in SKILLS) d.mastery[id] = { lvl: ML, xp: 0, level: ML };

const ATTACK = new Set(["projectile", "chain", "beam", "aoe_self", "target_aoe", "cone", "wave", "storm", "field", "mark", "steal", "combo", "execute", "bind"]);
const list = Object.values(SKILLS).filter((s) => s.type === "active" && s.exec && ATTACK.has(s.exec.kind) && (s.exec.power ?? 0) > 0 && (!ONLY || ONLY.split(",").includes(s.id)))
  .sort((a, b) => (a.element ?? "").localeCompare(b.element ?? "") || a.id.localeCompare(b.id));

const head = player.getHeadLocation(), feet = player.location;
const fwd = (p, k) => ({ x: p.x, y: p.y, z: p.z + k });
function geoOf(sk) {
  const ex = sk.exec, R = Math.min(14, ex.range ?? 14);
  switch (ex.kind) {
    case "aoe_self": case "storm": case "field": return { from: feet, to: feet, at: feet };
    case "cone": case "wave": case "combo": case "execute": return { from: head, to: fwd(head, ex.range ?? 6), at: fwd(head, ex.range ?? 6) };
    case "beam": return { from: head, to: fwd(head, ex.range ?? 24), at: fwd(head, ex.range ?? 24) };
    default: return { from: head, to: fwd({ x: 0.5, y: 65, z: 0.5 }, R), at: fwd({ x: 0.5, y: 65, z: 0.5 }, R) };
  }
}
const rows = [];
const pick = new Map();
const TOT = {}, SRCT = {}, SRC = process.argv.includes("--src");   // chamadas por emissor (todas as magias)   // 1 magia por elemento para a prévia
for (const sk of list) {
  REC = { id: sk.id, calls: 0, parts: 0, byId: {}, tl: [], tickCalls: {}, ents: 0, t0: SIM.T.tick, pts: PTS ? [] : null };
  const geo = geoOf(sk), spec = stageSpec(sk);
  try {
    if (spec) {
      runStaged(player, sk, spec, {
        guard: () => null, aimPoint: () => geo.at,
        execute: () => ({ ok: true, geo, hits: [] }), onRelease: noop, flush: noop, onCancel: noop, onFail: noop,
      });
    } else playSkillFx(player, sk, { pos: feet, dir: { x: 0, y: 0, z: 1 }, ...geo });
  } catch (e) { console.log("ERRO", sk.id, e?.stack ?? e); }
  SIM.step(120);
  // pico de partículas vivas
  const alive = new Float64Array(200);
  for (const [t, n, life] of REC.tl) { const end = Math.min(199, t + Math.ceil(life * 20)); for (let k = t; k <= end; k++) alive[k] += n; }
  let peak = 0; for (const a of alive) peak = Math.max(peak, a);
  const peakCalls = Math.max(0, ...Object.values(REC.tickCalls));
  for (const k in REC.byId) TOT[k] = (TOT[k] ?? 0) + REC.byId[k];
  rows.push({ id: sk.id, el: sk.element, kind: sk.exec.kind, rar: sk.rarity, staged: !!spec, calls: REC.calls, parts: REC.parts, peak: Math.round(peak), peakCalls, ents: REC.ents, ids: Object.keys(REC.byId).length });
  if (PTS) { const fam = sk.element; const cur = pick.get(fam); if (!cur || (sk.exec.kind === "projectile" && cur.kind !== "projectile")) pick.set(fam, { id: sk.id, kind: sk.exec.kind, rar: sk.rarity, geo, pts: REC.pts }); }
  REC = null;
}
const errs = [...new Set(SIM.LOG)];
const base = BASE && existsSync(BASE) ? Object.fromEntries(JSON.parse(readFileSync(BASE, "utf8")).rows.map((r) => [r.id, r])) : null;
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
console.log(`FX=${FX} maestria=${ML} magias=${rows.length} erros=${errs.length}`);
console.log(pad("magia", 24) + pad("elem", 10) + pad("tipo", 11) + pad("rar", 10) + (base ? lp("cham.a", 7) + lp("cham.d", 7) + lp("part.a", 8) + lp("part.d", 8) + lp("vivas.a", 8) + lp("vivas.d", 8) + lp("pico/t", 7) : lp("cham", 6) + lp("part", 7) + lp("vivas", 7) + lp("pico/t", 7) + lp("3D", 4)));
const sum = { ca: 0, cd: 0, pa: 0, pd: 0, va: 0, vd: 0 };
for (const r of rows) {
  const b = base?.[r.id];
  if (base) { sum.ca += b?.calls ?? 0; sum.pa += b?.parts ?? 0; sum.va += b?.peak ?? 0; }
  sum.cd += r.calls; sum.pd += r.parts; sum.vd += r.peak;
  console.log(pad(r.id, 24) + pad(r.el, 10) + pad(r.kind, 11) + pad(r.rar, 10) + (base ? lp(b?.calls ?? "-", 7) + lp(r.calls, 7) + lp(b?.parts ?? "-", 8) + lp(r.parts, 8) + lp(b?.peak ?? "-", 8) + lp(r.peak, 8) + lp(r.peakCalls, 7) : lp(r.calls, 6) + lp(r.parts, 7) + lp(r.peak, 7) + lp(r.peakCalls, 7) + lp(r.ents, 4)));
}
const N = rows.length || 1;
console.log(base ? `MÉDIA por magia: chamadas ${(sum.ca / N).toFixed(1)} -> ${(sum.cd / N).toFixed(1)} | partículas ${(sum.pa / N).toFixed(0)} -> ${(sum.pd / N).toFixed(0)} | vivas(pico) ${(sum.va / N).toFixed(0)} -> ${(sum.vd / N).toFixed(0)}`
  : `MÉDIA por magia: chamadas ${(sum.cd / N).toFixed(1)} | partículas ${(sum.pd / N).toFixed(0)} | vivas(pico) ${(sum.vd / N).toFixed(0)} | máx vivas ${Math.max(...rows.map((r) => r.peak))} | máx chamadas/tick ${Math.max(...rows.map((r) => r.peakCalls))}`);
if (SRC) console.log("chamadas por módulo:", Object.entries(SRCT).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(" "));
if (process.argv.includes("--ids")) console.log("chamadas por emissor:", Object.entries(TOT).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${k.replace("etheria:", "")}=${v}`).join(" "));
for (const e of errs.slice(0, 10)) console.log("  ERRO " + e);
if (OUT) writeFileSync(OUT, JSON.stringify({ fx: FX, ml: ML, rows }, null, 1));
if (PTS) writeFileSync(PTS, JSON.stringify([...pick.values()]));
if (MAXF && Math.max(...rows.map((r) => r.peak)) > MAXF) { console.log(`FALHA: pico de partículas vivas acima de ${MAXF}`); process.exit(1); }
process.exit(errs.length ? 1 : 0);
