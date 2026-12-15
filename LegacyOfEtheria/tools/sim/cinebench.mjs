// Banco das CUTSCENES de magia (systems/spellcine.js): lança magias com um jogador falso que TEM player.camera (grava setCamera/fade/clear)
// e mede, por nível de FX: chamadas, partículas, pico de partículas VIVAS só da cena (cin_*) e no total (cena + camada HQ da magia), chaves de câmera,
// se a câmera foi limpa no fim e se o controle foi devolvido. Testa também os caminhos de proteção (pular agachando 2x, morte/cancelamento).
// Uso (de LegacyOfEtheria/): node tools/sim/cinebench.mjs [--only id,id] [--pts saida.json] [--src pasta_scripts]   (--pts grava pontos + câmera para tools/spell_cine_preview.py)
// Não é o jogo: o mock não renderiza nada; as estimativas vêm dos JSON de RP/particles (mesma conta do spellbench.mjs).
import { cpSync, rmSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg("--only", "megiddo,drago_nova,world_end,genesis_ray,storm_dragon,chaos_king"), PTS = arg("--pts");
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(arg("--src", join(here, "../../LegacyOfEtheria_BP/scripts")), join(here, "scripts"), { recursive: true });   // --src pasta: compara com outra versão
const { SIM } = await import("./mock.js");

const EM = {};
function walk(d) { for (const f of readdirSync(d, { withFileTypes: true })) { if (f.isDirectory()) walk(join(d, f.name)); else if (f.name.endsWith(".json")) load(join(d, f.name)); } }
function load(f) {
  let j; try { j = JSON.parse(readFileSync(f, "utf8")); } catch { return; }
  const pe = j.particle_effect; if (!pe) return; const c = pe.components ?? {};
  EM[pe.description.identifier] = { count: c["minecraft:emitter_rate_instant"]?.num_particles ?? 1, life: c["minecraft:particle_lifetime_expression"]?.max_lifetime ?? 1 };
}
walk(join(here, "../../LegacyOfEtheria_RP/particles"));
const MM = { clamp: (x, a, b) => Math.min(b, Math.max(a, x)), min: Math.min, max: Math.max, pow: Math.pow, floor: Math.floor, abs: Math.abs, sqrt: Math.sqrt, mod: (a, b) => a % b,
  sin: (d) => Math.sin((d * Math.PI) / 180), cos: (d) => Math.cos((d * Math.PI) / 180) };
const ev = (e, V) => { if (typeof e === "number") return e; const s = String(e).toLowerCase().replace(/\b(?:variable|v)\.([a-z_0-9]+)/g, (m, b) => `(V["${b}"] ?? 0.5)`).replace(/math\.([a-z_]+)/g, "M.$1");
  try { const r = Function("V", "M", `return (${s});`)(V, MM); return Number.isFinite(r) ? r : 1; } catch { return 1; } };
const est = (id, V) => { const m = EM[id]; return m ? { n: Math.max(0, Math.round(ev(m.count, V))), life: Math.max(0.05, ev(m.life, V)) } : { n: 1, life: 1 }; };

let REC = null;
const noop = () => undefined;
const safeObj = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" ? noop : undefined); } });
const dim = safeObj({
  id: "minecraft:overworld",
  spawnParticle(id, pos, map) {
    if (!REC) return;
    const vars = {}; if (map?.v) for (const k in map.v) vars[k.replace(/^variable\./, "")] = map.v[k];
    const e = est(id, vars), t = SIM.T.tick - REC.t0, cin = id.startsWith("etheria:cin_");
    REC.calls++; REC.parts += e.n; if (cin) { REC.ccalls++; REC.cparts += e.n; }
    REC.tl.push([t, e.n, e.life, cin]);
    if (REC.pts) REC.pts.push({ t, id, pos: { x: pos.x, y: pos.y, z: pos.z }, n: e.n, life: e.life, vars });
  },
  spawnEntity(id, pos) { return safeObj({ id, typeId: id, isValid: true, location: pos, setProperty: noop, teleport: noop, remove() { this.isValid = false; } }); },
  getBlock: () => safeObj({ isAir: true, isLiquid: false, typeId: "minecraft:air" }),
  getEntities: () => [], getPlayers: () => [], getEntitiesFromRay: () => [], getBlockFromRay: () => undefined,
});
const props = new Map(), cmds = [];
const camera = {
  setCamera(preset, o) { if (REC) REC.cam.push({ t: SIM.T.tick - REC.t0, preset, loc: { ...o.location }, face: { ...o.facingLocation }, ease: o.easeOptions?.easeTime ?? 0, type: o.easeOptions?.easeType }); },
  clear() { if (REC) REC.cam.push({ t: SIM.T.tick - REC.t0, clear: true }); },
  fade(o) { if (REC) REC.cam.push({ t: SIM.T.tick - REC.t0, fade: o.fadeTime }); },
};
const player = safeObj({
  id: "-77", name: "Bench", typeId: "minecraft:player", isValid: true, dimension: dim, camera,
  location: { x: 0.5, y: 64, z: 0.5 }, isSneaking: false,
  getHeadLocation: () => ({ x: 0.5, y: 65.62, z: 0.5 }), getViewDirection: () => ({ x: 0, y: 0, z: 1 }), getRotation: () => ({ x: 0, y: 0 }), getVelocity: () => ({ x: 0, y: 0, z: 0 }),
  getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v), getDynamicPropertyIds: () => [...props.keys()],
  getBlockFromViewDirection: () => undefined, getEntitiesFromViewDirection: () => [], getComponent: () => undefined, getTags: () => [], hasTag: () => false,
  addTag: noop, removeTag: noop, addEffect(id) { if (REC) REC.fx.add(id); }, removeEffect(id) { if (REC) REC.fx.delete(id); },
  playSound: noop, sendMessage: noop, runCommand(c) { cmds.push(c); if (REC && /inputpermission/.test(c)) REC.perm.push(c); },
});
SIM.players.push(player);

const { SKILLS } = await import("./scripts/data/skills.js");
const { playSkillFx } = await import("./scripts/systems/skillfx.js");
const { stageSpec, runStaged } = await import("./scripts/systems/spellstage.js");
const { getData } = await import("./scripts/core/db.js");
const { cineStats, isSpellCine } = await import("./scripts/systems/spellcine.js");
const d = getData(player);

const head = player.getHeadLocation(), feet = player.location;
function geoOf(sk) {
  const ex = sk.exec, R = Math.min(16, ex.range ?? 16);
  if (["aoe_self", "storm", "field", "wave"].includes(ex.kind)) return { from: feet, to: feet, at: feet };
  return { from: head, to: { x: 0.5, y: 64, z: 0.5 + R }, at: { x: 0.5, y: 64, z: 0.5 + R } };
}
function cast(sk, o = {}) {
  const geo = geoOf(sk), spec = stageSpec(sk); let h = null;
  if (spec) h = runStaged(player, sk, spec, { guard: () => null, aimPoint: () => geo.at, execute: () => ({ ok: true, geo, hits: [] }), onRelease: noop, flush: noop, onCancel: noop, onFail: noop });
  else playSkillFx(player, sk, { pos: feet, dir: { x: 0, y: 0, z: 1 }, ...geo });
  return { geo, spec, h };
}
function peaks(tl) {
  const all = new Float64Array(260), cin = new Float64Array(260);
  for (const [t, n, life, c] of tl) { const end = Math.min(259, t + Math.ceil(life * 20)); for (let k = t; k <= end; k++) { all[k] += n; if (c) cin[k] += n; } }
  return { all: Math.max(...all), cin: Math.max(...cin) };
}
const ids = ONLY.split(",").filter((x) => SKILLS[x]);
const out = [], rows = [];
for (const fx of ["high", "medium", "low"]) {
  d.settings.fx = fx; d.settings.cine = "max";
  for (const id of ids) {
    const sk = SKILLS[id];
    REC = { id, calls: 0, parts: 0, ccalls: 0, cparts: 0, tl: [], t0: SIM.T.tick, cam: [], fx: new Set(), perm: [], pts: PTS && fx === "high" ? [] : null };
    const { geo, spec } = cast(sk);
    const started = isSpellCine(player);
    SIM.step(200);
    const pk = peaks(REC.tl), cleared = REC.cam.some((c) => c.clear), sets = REC.cam.filter((c) => c.preset).length;
    rows.push({ fx, id, kind: sk.exec.kind, staged: !!spec, cine: started, calls: REC.calls, parts: REC.parts, ccalls: REC.ccalls, cparts: REC.cparts, peakAll: Math.round(pk.all), peakCin: Math.round(pk.cin), camKeys: sets, cleared, fxLeft: [...REC.fx].join("|"), active: isSpellCine(player) });
    if (REC.pts) out.push({ id, kind: sk.exec.kind, el: sk.element, theme: (await import("./scripts/systems/spellcine.js")).themeOf(sk), geo, pts: REC.pts, cam: REC.cam, player: { ...feet } });
    REC = null;
  }
}
// ---- proteção: pular (agachar 2x), cancelamento no meio, modo "off"
const res = {};
{
  d.settings.fx = "high"; const sk = SKILLS[ids[0]];
  REC = { tl: [], t0: SIM.T.tick, cam: [], fx: new Set(), perm: [], calls: 0, parts: 0, ccalls: 0, cparts: 0 };
  cast(sk); SIM.step(8); player.isSneaking = true; SIM.step(1); player.isSneaking = false; SIM.step(1); player.isSneaking = true; SIM.step(1); player.isSneaking = false; SIM.step(60);
  res.pular = { ativo: isSpellCine(player), limpou: REC.cam.some((c) => c.clear), efeitos: [...REC.fx].join("|") || "nenhum", ticks: Math.max(...REC.cam.map((c) => c.t)) };
  REC = { tl: [], t0: SIM.T.tick, cam: [], fx: new Set(), perm: [], calls: 0, parts: 0, ccalls: 0, cparts: 0 };
  const st = stageSpec(sk); const { h } = cast(sk); SIM.step(10); h?.cancel?.("morreu"); SIM.step(5);
  res.cancelar = { staged: !!st, ativo: isSpellCine(player), limpou: REC.cam.some((c) => c.clear), efeitos: [...REC.fx].join("|") || "nenhum", perm: REC.perm.join(" ; ") };
  d.settings.cine = "off"; REC = { tl: [], t0: SIM.T.tick, cam: [], fx: new Set(), perm: [], calls: 0, parts: 0, ccalls: 0, cparts: 0 };
  cast(sk); SIM.step(120); res.desligada = { cena: REC.cam.length > 0, cin: REC.ccalls }; REC = null; d.settings.cine = "max";
}
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
console.log(pad("fx", 7) + pad("magia", 14) + pad("tipo", 11) + pad("fases", 6) + lp("cham", 6) + lp("part", 7) + lp("cin.ch", 7) + lp("cin.pt", 7) + lp("vivas.cin", 10) + lp("vivas.tot", 10) + lp("câm", 5) + "  limpa  efeitos-restantes");
for (const r of rows) console.log(pad(r.fx, 7) + pad(r.id, 14) + pad(r.kind, 11) + pad(r.staged ? "sim" : "não", 6) + lp(r.calls, 6) + lp(r.parts, 7) + lp(r.ccalls, 7) + lp(r.cparts, 7) + lp(r.peakCin, 10) + lp(r.peakAll, 10) + lp(r.camKeys, 5) + "  " + pad(r.cleared ? "sim" : "NÃO", 6) + " " + (r.fxLeft || "-"));
console.log("proteção:", JSON.stringify(res));
console.log("cineStats:", JSON.stringify(cineStats));
const errs = [...new Set(SIM.LOG)]; for (const e of errs.slice(0, 10)) console.log("  ERRO " + e);
console.log(`erros: ${errs.length}`);
if (PTS) writeFileSync(PTS, JSON.stringify(out));
process.exit(errs.length ? 1 : 0);
