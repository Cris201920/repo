// Banco das BARREIRAS REAIS (systems/barrier.js): roda domo e muralha em 3 fases (cheia -> rachando -> quebrando) com inimigos de verdade
// (zumbis encostando + flechas), mede o pico de partículas VIVAS (estimado pelos JSON de RP/particles, como tsmbench.mjs) por nível de FX,
// o máximo de spawnParticle por tick e o custo do laço por tick (ms) com N inimigos por perto. Grava os pontos no formato de
// tools/spell_cine_preview.py (prévia com as texturas reais).
// Uso (de LegacyOfEtheria/): node tools/sim/barrierbench.mjs [--pts saida.json] [--mobs 30]
// Não é o jogo: o mock não renderiza nem simula física; o custo medido é o do script no Node (referência relativa, não o do celular).
import { cpSync, rmSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PTS = arg("--pts"), NMOBS = Number(arg("--mobs", 30));
rmSync(join(here, "scripts"), { recursive: true, force: true });
cpSync(join(here, "../../LegacyOfEtheria_BP/scripts"), join(here, "scripts"), { recursive: true });
const { SIM, Player, world } = await import("./mock.js");
world.afterEvents = new Proxy({}, { get: () => ({ subscribe(cb) { return cb; }, unsubscribe() {} }) });

// ---- estimativa de partículas pelos emissores do RP (mesma ideia do tsmbench.mjs)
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

// ---- mundo falso
const noop = () => undefined;
const safe = (o) => new Proxy(o, { get(t, k) { return k in t ? t[k] : (typeof k === "string" && k !== "then" ? noop : undefined); } });
let ENTS = [], REC = null;
const dim = safe({
  id: "minecraft:overworld",
  getEntities(q = {}) { return ENTS.filter((e) => e.isValid && (!q.location || Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= (q.maxDistance ?? 1e9))); },
  getPlayers(q = {}) { return this.getEntities(q).filter((e) => e.typeId === "minecraft:player"); },
  spawnParticle(id, pos, map) {
    if (!REC) return;
    const vars = {}; if (map?.v) for (const k in map.v) vars[k.replace(/^variable\./, "")] = map.v[k];
    const e = est(id, vars), t = SIM.T.tick - REC.t0;
    REC.calls++; REC.parts += e.n; REC.tl.push([t, e.n, e.life]); REC.perTick.set(t, (REC.perTick.get(t) ?? 0) + 1);
    if (REC.keep) REC.pts.push({ t, id, pos: { x: pos.x, y: pos.y, z: pos.z }, n: e.n, life: e.life, vars });
  },
  getBlock: () => safe({ isAir: true, typeId: "minecraft:air" }),
});
let NID = 100;
const MONSTER = new Set(["minecraft:zombie", "minecraft:skeleton"]);
function ent(typeId, x, z, o = {}) {
  const isP = typeId === "minecraft:player";
  const hp = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = Math.min(20, v); } };
  const e = Object.assign(isP ? Object.create(Player.prototype) : {}, {
    id: String(o.id ?? NID++), typeId, name: typeId, isValid: true, dimension: dim, location: { x, y: 64, z }, _tags: o.tags ?? [], vel: o.vel ?? { x: 0, y: 0, z: 0 },
    getComponent(n) { if (n === "minecraft:health") return hp; if (n === "minecraft:projectile" && o.shooter !== undefined) return { owner: o.shooter }; return undefined; },
    hasTag(t) { return this._tags.includes(t); }, getTags() { return [...this._tags]; }, addTag(t) { this._tags.push(t); }, removeTag() {},
    matches(q) { return !!q?.families?.includes("monster") && MONSTER.has(typeId); }, getGameMode() { return "survival"; },
    applyDamage(a) { hp.currentValue -= a; return true; },
    applyKnockback(dx, dz, s) { this.location = { x: this.location.x + dx * s * 0.6, y: this.location.y, z: this.location.z + dz * s * 0.6 }; },
    teleport(p) { this.location = { ...p }; }, remove() { this.isValid = false; }, kill() { this.isValid = false; },
    getVelocity() { return this.vel; }, getViewDirection() { return { x: 0, y: 0, z: 1 }; }, getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.6, z: this.location.z }; },
    getRotation: () => ({ x: 0, y: 0 }), addEffect: noop, removeEffect: noop, playSound: noop, getDynamicProperty: noop, setDynamicProperty: noop, sendMessage: noop, runCommand: noop,
    isSneaking: false, isOnGround: true, onScreenDisplay: { setActionBar: noop, setTitle: noop },
  });
  return safe(e);
}
const caster = ent("minecraft:player", 0.5, 0.5, { id: "-1" });
SIM.players.push(caster);
const { getData } = await import("./scripts/core/db.js");
const d = getData(caster); d.mana = 1e6; d.level = 30;
const { execFor } = await import("./scripts/systems/skills.js");
await import("./scripts/systems/skillkinds.js");
const { SKILLS } = await import("./scripts/data/skills.js");
const { getStats } = await import("./scripts/systems/stats.js");
const B = await import("./scripts/systems/barrier.js");
B.startBarrierWorld();
const own = () => B.activeBarriers().find((b) => b.ownerId === caster.id);

// ---- cena: cheia (0-50) -> flechas e zumbis (50-80) -> rachando (vida 40%, 80-115) -> quebra (115) -> 150
function scene(id, fx, keep) {
  B.clearBarriers(); d.settings.fx = fx; caster.location = { x: 0.5, y: 64, z: 0.5 };
  const sk = SKILLS[id], wall = sk.exec.shape === "wall";
  const sk1 = ent("minecraft:skeleton", 0.5, 14), zs = [ent("minecraft:zombie", -1.5, 9), ent("minecraft:zombie", 2.5, 9.5)];
  ENTS = [caster, sk1, ...zs];
  REC = { id, calls: 0, parts: 0, tl: [], pts: [], perTick: new Map(), t0: SIM.T.tick, keep };
  execFor(sk)(caster, sk, getStats(caster), d);
  const b = own(), front = wall ? b.c.z + 0.6 : b.R + 0.2;
  for (let t = 0; t < 150; t++) {
    if (t === 50) for (const z of zs) z.location = { x: z.location.x, y: 64, z: front };                // zumbis encostam
    if (t >= 50 && t < 110 && t % 8 === 0) ENTS.push(ent("minecraft:arrow", 0.5 + ((t / 8) % 3 - 1), front + 2.5, { shooter: sk1, vel: { x: 0, y: 0.05, z: -2.5 } }));
    if (t === 80 && B.activeBarriers().includes(b)) b.hp = b.max * 0.4;                               // rachando
    if (t === 115 && B.activeBarriers().includes(b)) { try { B.barrierAbsorb(caster, b.max * 3, zs[0]); } catch { /* ignore */ } }   // quebra
    SIM.step(1);
  }
  const alive = new Float64Array(200);
  for (const [t, n, life] of REC.tl) { const end = Math.min(199, t + Math.ceil(life * 20)); for (let k = t; k <= end; k++) alive[k] += n; }
  const r = { id, fx, calls: REC.calls, parts: REC.parts, peak: Math.round(Math.max(...alive)), peakFull: Math.round(Math.max(...alive.slice(10, 50))), perTick: Math.max(...REC.perTick.values()), pts: REC.pts, b };
  REC = null; B.clearBarriers();
  return r;
}
const IDS = ["divine_shield", "multi_barrier", "absolute_barrier", "holy_wall", "storm_wall", "parry_stance"];
const rows = [], out = [];
for (const fx of ["high", "medium", "low"]) for (const id of IDS) {
  const r = scene(id, fx, fx === "high" && ["divine_shield", "holy_wall"].includes(id));
  rows.push(r);
  if (r.pts.length) {
    const wall = r.b.shape === "wall", c = r.b.c;
    const cam = wall ? [{ t: 0, preset: "minecraft:free", loc: { x: c.x + 4.5, y: 67.6, z: c.z + 10.5 }, face: { x: c.x, y: 65.6, z: c.z }, ease: 0.01 }]
      : [{ t: 0, preset: "minecraft:free", loc: { x: c.x + 9.5, y: 69, z: c.z + 8 }, face: { x: c.x, y: 65.4, z: c.z }, ease: 0.01 }];
    cam.push({ t: 158, clear: true });
    out.push({ id: `${r.id}`, theme: SKILLS[r.id].name + (wall ? " (muralha)" : " (domo)") + ": cheia > rachando > quebra", cam, player: { x: 0.5, y: 64, z: 0.5 }, geo: { at: { x: 0.5, y: 64, z: wall ? c.z + 2.5 : r.b.R + 3 } }, pts: r.pts });
  }
}
// ---- custo do laço por tick: N inimigos em volta (metade encostando), 1 domo + 1 muralha de 2 donos, FX alto
const pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
function cost(nb) {
  B.clearBarriers(); d.settings.fx = "high";
  const mobs = []; for (let i = 0; i < NMOBS; i++) { const a = (i / NMOBS) * 6.283, rr = i % 2 ? 5.2 : 8; mobs.push(ent("minecraft:zombie", 0.5 + Math.cos(a) * rr, 0.5 + Math.sin(a) * rr)); }
  ENTS = [caster, ...mobs];
  const reset = () => { for (let i = 0; i < mobs.length; i++) { const a = (i / NMOBS) * 6.283, rr = i % 2 ? 5.2 : 8; mobs[i].location = { x: 0.5 + Math.cos(a) * rr, y: 64, z: 0.5 + Math.sin(a) * rr }; } };
  if (nb) { B.openBarrier(caster, { shape: "dome", radius: 5, sec: 1e4, hpFlat: 1e9, id: "multi_barrier" }); }
  const T = 2000, t0 = performance.now();
  for (let t = 0; t < T; t++) { if (t % 10 === 0) reset(); SIM.step(1); }
  const ms = (performance.now() - t0) / T; B.clearBarriers(); return ms;
}
const base = cost(false), with1 = cost(true);
console.log(`pico de partículas VIVAS (estimado) por magia e FX (cena de 7,5 s: cheia > flechas/zumbis > rachando > quebra):`);
console.log(pad("magia", 18) + pad("fx", 8) + lp("cham", 6) + lp("part", 7) + lp("vivas(cheia)", 14) + lp("vivas(pico)", 13) + lp("máx cham/tick", 15));
for (const r of rows) console.log(pad(r.id, 18) + pad(r.fx, 8) + lp(r.calls, 6) + lp(r.parts, 7) + lp(r.peakFull, 14) + lp(r.peak, 13) + lp(r.perTick, 15));
console.log(`custo do laço (Node, ${NMOBS} zumbis, 2000 ticks): sem barreira ${base.toFixed(4)} ms/tick | com 1 domo ${with1.toFixed(4)} ms/tick | barreira ≈ ${(with1 - base).toFixed(4)} ms/tick`);
console.log(`estatísticas: ${JSON.stringify(B.barrierStats)}`);
const errs = [...new Set(SIM.LOG)];
console.log(`erros: ${errs.length}`); for (const e of errs.slice(0, 8)) console.log("  ERRO " + e);
if (PTS) writeFileSync(PTS, JSON.stringify(out));
process.exit(errs.length ? 1 : 0);
