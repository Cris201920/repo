// Banco das MAGIAS DO TENSURA (systems/tensuramagic.js): lança cada magia com um jogador falso, grava os pontos de partícula e uma câmera
// lateral fixa no formato de tools/spell_cine_preview.py (prévia com as texturas reais) e mede o pico de partículas VIVAS por magia (todas as fases).
// Uso (de LegacyOfEtheria/): node tools/sim/tsmbench.mjs [--only id,id] [--fx high|medium|low] [--pts saida.json] [--src pasta_scripts (ex.: versão antiga)]
// Não é o jogo: o mock não renderiza nada; as estimativas vêm dos JSON de RP/particles.
import { cpSync, rmSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ALL = "black_flame,hellflame,dark_flare,hell_gate,dimension_cut,gravity_collapse,gravity_manip,death_storm,black_thunder,black_lightning,meteor_rain,heat_wave,water_prison,mist_sword,sakura,disintegration,megiddo,world_end,drago_nova,genesis_ray,gsm_flare_circle,gsm_judgment,gsm_thunder_storm,gsm_absolute_zero,gsm_gaia_quake,gsm_wind_storm,gsm_nuclear_flare,multi_barrier,holy_wall,lunar_barrier,spirit_summon,summon_demons,spatial_move,space_travel";
const ONLY = arg("--only", ALL).split(","), FX = arg("--fx", "high"), PTS = arg("--pts"), SRC = arg("--src", join(here, "../../LegacyOfEtheria_BP/scripts"));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(SRC, join(here, "scripts"), { recursive: true });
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
  sin: (d) => Math.sin((d * Math.PI) / 180), cos: (d) => Math.cos((d * Math.PI) / 180), random: (a, b) => (a + b) / 2, lerp: (a, b, t) => a + (b - a) * t, round: Math.round };
const ev = (e, V) => { if (typeof e === "number") return e; const s = String(e).toLowerCase().replace(/\b(?:variable|v)\.([a-z_0-9]+)/g, (m, b) => `(V["${b}"] ?? 0.5)`).replace(/\b(?:query|q)\.[a-z_0-9]+/g, "0").replace(/math\.([a-z_]+)/g, "M.$1");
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
    const e = est(id, vars), t = SIM.T.tick - REC.t0;
    REC.calls++; REC.parts += e.n; REC.tl.push([t, e.n, e.life]); REC.tick.set(t, (REC.tick.get(t) ?? 0) + 1);
    if (id.startsWith("etheria:tsm_")) REC.tsm += 1;
    REC.pts.push({ t, id, pos: { x: pos.x, y: pos.y, z: pos.z }, n: e.n, life: e.life, vars });
  },
  spawnEntity(id, pos) { return safeObj({ id, typeId: id, isValid: true, location: pos, setProperty: noop, teleport: noop, remove() { this.isValid = false; } }); },
  getBlock: (p) => safeObj({ isAir: p.y >= 64, isLiquid: false, typeId: p.y >= 64 ? "minecraft:air" : "minecraft:stone" }),
  getEntities: () => [], getPlayers: () => [], getEntitiesFromRay: () => [], getBlockFromRay: () => undefined, getTopmostBlock: () => undefined, getEntitiesAtBlockLocation: () => [],
});
const props = new Map();
const player = safeObj({
  id: "-78", name: "Bench", typeId: "minecraft:player", isValid: true, dimension: dim, location: { x: 0.5, y: 64, z: 0.5 }, isSneaking: false, isOnGround: true,
  getHeadLocation: () => ({ x: 0.5, y: 65.62, z: 0.5 }), getViewDirection: () => ({ x: 0, y: 0, z: 1 }), getRotation: () => ({ x: 0, y: 0 }), getVelocity: () => ({ x: 0, y: 0, z: 0 }),
  getDynamicProperty: (k) => props.get(k), setDynamicProperty: (k, v) => props.set(k, v), getDynamicPropertyIds: () => [...props.keys()],
  getBlockFromViewDirection: () => undefined, getEntitiesFromViewDirection: () => [], getComponent: () => undefined, getTags: () => [], hasTag: () => false,
  addTag: noop, removeTag: noop, addEffect: noop, removeEffect: noop, playSound(id) { if (REC) REC.snd.add(id); }, sendMessage: noop, runCommand: noop,
});
SIM.players.push(player);
const { SKILLS } = await import("./scripts/data/skills.js");
const { stageSpec, runStaged } = await import("./scripts/systems/spellstage.js");
const { playSkillFx } = await import("./scripts/systems/skillfx.js");
const { getData } = await import("./scripts/core/db.js");
const d = getData(player); d.settings.fx = FX; d.settings.cine = "off";   // a cena (spellcine) tem prévia própria (cinebench)

const head = player.getHeadLocation(), feet = player.location, fwd = (p, k) => ({ x: p.x, y: p.y, z: p.z + k });
function geoOf(sk) {
  const ex = sk.exec, R = Math.min(14, ex.range ?? 14);
  switch (ex.kind) {
    case "aoe_self": case "buff": case "barrier": case "summon": return { from: feet, to: feet, at: feet };
    case "storm": case "field": case "target_aoe": case "projectile": return { from: head, to: fwd({ x: 0.5, y: 65, z: 0.5 }, R), at: fwd({ x: 0.5, y: 65, z: 0.5 }, R) };
    case "teleport": return { from: feet, to: fwd(feet, Math.min(10, ex.range ?? 10)), at: fwd(feet, Math.min(10, ex.range ?? 10)) };
    case "cone": return { from: head, to: fwd(head, ex.range ?? 6), at: fwd(head, ex.range ?? 6) };
    default: { const L = Math.min(ex.grand ? 44 : 22, ex.range ?? 22); return { from: head, to: fwd(head, L), at: fwd(head, L) }; }
  }
}
const out = [], rows = [];
for (const id of ONLY) {
  const sk = SKILLS[id]; if (!sk) { console.log("sem habilidade:", id); continue; }
  const geo = geoOf(sk), spec = stageSpec(sk);
  REC = { id, calls: 0, parts: 0, tl: [], pts: [], t0: SIM.T.tick, tsm: 0, snd: new Set(), tick: new Map() };
  try {
    if (spec) runStaged(player, sk, spec, { guard: () => null, aimPoint: () => geo.at, execute: () => ({ ok: true, geo, hits: [] }), onRelease: noop, flush: noop, onCancel: noop, onFail: noop });
    else playSkillFx(player, sk, { pos: feet, dir: { x: 0, y: 0, z: 1 }, ...geo });
  } catch (e) { console.log("ERRO", id, e?.stack ?? e); }
  SIM.step(220);
  const alive = new Float64Array(340);
  for (const [t, n, life] of REC.tl) { const end = Math.min(339, t + Math.ceil(life * 20)); for (let k = t; k <= end; k++) alive[k] += n; }
  const peak = Math.round(Math.max(0, ...alive));
  const K0 = 0.85, area = (sk.exec.radius ?? sk.exec.width ?? 3) * (sk.exec.grand ? K0 : 1), seal = sk.exec.grand?.seal ? sk.exec.grand.seal * K0 : 0;   // maestria 0 (data/grandscale.js GRAND_K0)
  rows.push({ id, kind: sk.exec.kind, tier: sk.rarity, calls: REC.calls, tsm: REC.tsm, parts: REC.parts, peak, tickMax: Math.max(0, ...REC.tick.values()), area: +area.toFixed(1), seal: +seal.toFixed(1), snd: [...REC.snd].join(" ") });
  // câmera lateral: vê conjurador e alvo
  const at = geo.at, mz = (feet.z + at.z) / 2, span = Math.max(6, Math.abs(at.z - feet.z), area * 1.9, seal * 0.9, sk.exec.grand?.H ? sk.exec.grand.H * 0.45 : 0);   // 8.28: enquadra a área inteira (grande escala)
  const last = Math.max(30, ...REC.pts.map((p) => p.t)), tall = (/storm|meteor|hell|thunder|megiddo|world/.test(id) ? 2.5 : 0) + span * 0.18;
  const sky = sk.exec.grand ? Math.max(sk.exec.grand.H ?? 0, /meteor|megiddo|judgment|nuclear|hellflame|world_end|storm|thunder/.test(id) ? 36 : 0) : 0, dk = sky ? 0.95 : 0.72;   // 8.28: magias do céu: câmera mais longe e olhando para cima
  const cam = [{ t: 0, preset: "minecraft:free", loc: { x: 0.5 + span * dk + 3.5, y: 66.6 + span * (sky ? 0.42 : 0.2) + tall + sky * 0.25, z: mz - span * 0.12 }, face: { x: 0.5, y: 65.6 + tall * (sky ? 0.3 : 1) + sky * 0.25, z: mz }, ease: 0.01 }, { t: Math.min(200, last + 30), clear: true }];
  out.push({ id, theme: sk.name, cam, player: { ...feet }, geo, pts: REC.pts });
  REC = null;
}
const errs = [...new Set(SIM.LOG)];
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
console.log(`FX=${FX} magias=${rows.length} erros=${errs.length}`);
console.log(pad("magia", 19) + pad("tipo", 11) + lp("cham", 6) + lp("tsm", 5) + lp("part", 7) + lp("vivas", 7) + lp("ch/t", 6) + lp("área", 6) + lp("selo", 6) + "  sons");
for (const r of rows) console.log(pad(r.id, 19) + pad(r.kind, 11) + lp(r.calls, 6) + lp(r.tsm, 5) + lp(r.parts, 7) + lp(r.peak, 7) + lp(r.tickMax, 6) + lp(r.area, 6) + lp(r.seal, 6) + "  " + r.snd);
for (const e of errs.slice(0, 10)) console.log("  ERRO " + e);
if (PTS) writeFileSync(PTS, JSON.stringify(out));
process.exit(errs.length ? 1 : 0);
