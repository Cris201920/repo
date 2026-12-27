// Simulador físico SIMPLES do Voo Livre / Super Voo (systems/flight.js + superflight.js) com um jogador falso.
// NÃO é o jogo: é um modelo aproximado da física do jogador do Bedrock (gravidade, arrasto, aceleração no ar, queda lenta, levitação,
// applyKnockback = definir velocidade) com ATRASO DE REDE entre cliente e servidor, para medir suavidade ANTES x DEPOIS.
//   node tools/sim/flightsim.mjs                 -> roda antes (git HEAD) x depois (pasta de trabalho), imprime métricas, salva JSON e o gráfico
//   node tools/sim/flightsim.mjs --no-plot       -> só métricas
// Variantes de física (incertezas do jogo real): A = gravidade antes de mover, queda lenta sempre 0,01, getVelocity pós-arrasto (é o que o
// controlador antigo supõe); B = ordem do Java (move, depois gravidade; queda lenta só caindo; getVelocity = deslocamento). Atraso 1-2 ticks,
// com "tremida" (pacotes atrasados aleatórios, semente fixa).
import { cpSync, readFileSync, rmSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "../..");
const SCRIPTS = join(ROOT, "LegacyOfEtheria_BP/scripts");
const WORK = join(here, ".flightsim");

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function runScenario(F, DB, SIM, scen, V) {
  const R = rng(V.seed ?? 7), GY = 64;
  const cl = { pos: { x: 0.5, y: GY, z: 0.5 }, vel: { x: 0, y: 0, z: 0 }, ground: true, eff: new Map(), meas: { x: 0, y: 0, z: 0 } };
  const inp = { fwd: false, jump: false, sneak: false, sprint: false, yaw: 0, pitch: 0 };
  const snaps = []; const kq = []; const props = { "etheria:fly": 0, "etheria:sfly": 0, "etheria:flean": 27, "etheria:lform": "base", "etheria:lin": "none" };
  let T = 0, touch = null, kbCount = 0, effCount = 0, propCount = 0;
  const lagUp = () => V.up + (R() < V.jitter ? 1 : 0), lagDown = () => V.down + (R() < V.jitter ? 1 : 0);
  const view = () => snaps[Math.max(0, snaps.length - 1 - lagUp())] ?? snaps[snaps.length - 1];
  const dyn = new Map();
  const dim = {
    id: "minecraft:overworld",
    getBlockFromRay(l, dir, o) { const h = l.y - GY; if (dir.y < 0 && h <= (o?.maxDistance ?? 10)) return { block: { location: { x: Math.floor(l.x), y: GY - 1, z: Math.floor(l.z) }, typeId: "minecraft:stone" }, faceLocation: { x: 0.5, y: 1, z: 0.5 } }; return undefined; },
    getBlock(l) { const air = l.y >= GY; return { typeId: air ? "minecraft:air" : "minecraft:stone", isAir: air, isLiquid: false, location: l, setType() {} }; },
    spawnParticle() {}, playSound() {}, getEntities() { return []; }, runCommand() {},
  };
  const base = {
    id: "-1", name: "Piloto", typeId: "minecraft:player", isValid: true, dimension: dim,
    get location() { return { ...view().pos }; },
    get isJumping() { return view().jump; }, get isSneaking() { return view().sneak; }, get isOnGround() { return view().ground; }, get isSprinting() { return view().sprint; },
    isGliding: false, isInWater: false, isClimbing: false,
    getVelocity() { return { ...view().meas }; },
    getRotation() { const s = view(); return { x: s.pitch, y: s.yaw }; },
    getViewDirection() { const s = view(), y = s.yaw * Math.PI / 180, p = s.pitch * Math.PI / 180; return { x: -Math.sin(y) * Math.cos(p), y: -Math.sin(p), z: Math.cos(y) * Math.cos(p) }; },
    applyKnockback(dx, dz, h, vy) { kbCount++; kq.push({ at: T + lagDown(), v: { x: dx * h, y: vy, z: dz * h } }); },
    addEffect(id, ticks, o) { effCount++; kq.push({ at: T + lagDown(), eff: id, amp: o?.amplifier ?? 0, ticks }); },
    removeEffect(id) { effCount++; kq.push({ at: T + lagDown(), eff: id, remove: true }); },
    getEffect(id) { return cl.eff.get(id); },
    setProperty(k, v) { propCount++; props[k] = v; }, getProperty(k) { return props[k]; },
    getDynamicProperty(k) { return dyn.get(k); }, setDynamicProperty(k, v) { dyn.set(k, v); }, getDynamicPropertyIds() { return [...dyn.keys()]; },
    getGameMode() { return "survival"; }, runCommand() { return {}; }, runCommandAsync() {}, sendMessage() {}, getComponent() { return undefined; },
    getTags() { return []; }, hasTag() { return false; }, addTag() {}, removeTag() {}, playSound() {}, onScreenDisplay: { setActionBar() {}, setTitle() {} },
  };
  const p = new Proxy(base, { get(t, k) { if (k in t) return t[k]; if (k === "inputInfo" || k === "then" || typeof k === "symbol") return undefined; return () => undefined; } });
  const d = DB.getData(p); d.unlockedSkills = [...(d.unlockedSkills ?? []), "free_flight"]; d.flight = { on: true }; d.raceChosen = true; d.race = "angel"; d.raceStage = V.stage ?? "angel_3"; d.stamina = 1e9;
  const trace = [];
  const pilot = PILOTS[scen];
  const snap = () => snaps.push({ pos: { ...cl.pos }, meas: { ...cl.meas }, ground: cl.ground, jump: inp.jump, sneak: inp.sneak, sprint: inp.sprint, yaw: inp.yaw, pitch: inp.pitch });
  snap();
  const N = pilot.len;
  for (T = 1; T <= N; T++) {
    pilot.step(T, inp, cl);
    // ---- cliente: recebe pacotes, entrada, física
    for (let i = 0; i < kq.length; i++) { const m = kq[i]; if (m.at > T) continue; kq.splice(i--, 1);
      if (m.v) { cl.vel = { ...m.v }; if (m.v.y > 0) cl.ground = false; }
      else if (m.remove) cl.eff.delete(m.eff); else cl.eff.set(m.eff, { amp: m.amp, until: T + m.ticks }); }
    for (const [k, e] of cl.eff) if (e.until <= T) cl.eff.delete(k);
    if (cl.ground && inp.jump && cl.vel.y <= 0.001) { cl.vel.y = 0.42; cl.ground = false; }
    if (inp.fwd) { const a = cl.ground ? (inp.sprint ? 0.13 : 0.1) : (inp.sprint ? 0.026 : 0.02), y = inp.yaw * Math.PI / 180; cl.vel.x += -Math.sin(y) * a; cl.vel.z += Math.cos(y) * a; }
    const lev = cl.eff.get("levitation"), slow = cl.eff.has("slow_falling");
    const vert = () => { if (lev) cl.vel.y += (0.05 * (lev.amp + 1) - cl.vel.y) * 0.2; else { const g = slow && ((V.order === "A" && !V.slowDown) || cl.vel.y <= 0) ? 0.01 : 0.08; cl.vel.y = (cl.vel.y - g) * 0.98; } };
    const prev = { ...cl.pos };
    if (V.order === "A") vert();
    cl.pos.x += cl.vel.x; cl.pos.y += cl.vel.y; cl.pos.z += cl.vel.z;
    let landed = false;
    if (cl.pos.y <= GY) { if (!cl.ground && cl.vel.y < 0) { landed = true; if (!touch || T > touch.t + 40) touch = { t: T, vy: cl.vel.y }; } cl.pos.y = GY; cl.ground = true; }
    else cl.ground = false;
    const disp = { x: cl.pos.x - prev.x, y: cl.pos.y - prev.y, z: cl.pos.z - prev.z };
    if (V.order !== "A") vert();
    if (cl.ground && cl.vel.y < 0) cl.vel.y = 0;
    const fr = cl.ground ? 0.546 : 0.91; cl.vel.x *= fr; cl.vel.z *= fr;
    cl.meas = V.meas === "disp" ? disp : { ...cl.vel };
    snap();
    // ---- servidor
    try { F.stepFlight(p); } catch (e) { trace.push({ err: String(e.stack ?? e) }); break; }
    SIM.step(1);
    trace.push({ t: T, y: +cl.pos.y.toFixed(4), x: +cl.pos.x.toFixed(4), z: +cl.pos.z.toFixed(4), vx: disp.x, vy: disp.y, vz: disp.z, g: cl.ground ? 1 : 0, landed: landed ? 1 : 0,
      fly: props["etheria:fly"], sfly: props["etheria:sfly"], lean: props["etheria:flean"], fwd: inp.fwd ? 1 : 0, jump: inp.jump ? 1 : 0, sneak: inp.sneak ? 1 : 0, ph: pilot.phase(T) });
  }
  return { trace, touch, kbCount, effCount, propCount, marks: pilot.marks };
}

// ---------------------------------------------------------------- pilotos (entradas ao longo do tempo, 20 ticks = 1 s)
const tap = (T, a, b) => T >= a && T <= b;
const PILOTS = {
  // decolar (2 toques) -> subir -> pairar -> planar (com curva de 90°) -> soltar (inércia) -> descer agachado -> pousar
  normal: {
    len: 520, marks: { hover: [95, 150], release: 251, descend: 311 },
    phase: (T) => (T < 20 ? "chão" : T < 51 ? "decolar/subir" : T < 151 ? "pairar" : T < 251 ? "planar" : T < 311 ? "soltar" : "descer/pousar"),
    step(T, i) {
      i.jump = tap(T, 20, 21) || tap(T, 25, 26) || tap(T, 29, 50);
      i.fwd = T >= 151 && T <= 250; i.sprint = false;
      i.yaw = T < 200 ? 0 : T < 215 ? (T - 200) * 6 : 90; i.pitch = 0;
      i.sneak = T >= 311;
    },
  },
  // super voo: decolar, pairar, correr (entra), curva com a câmera e mergulho leve, soltar (freia) -> pairar -> descer -> pousar
  super: {
    len: 420, marks: { enter: 71, turn: 131, release: 201, descend: 281 },
    phase: (T) => (T < 71 ? "decolar/pairar" : T < 201 ? "super voo" : T < 281 ? "freia/pairar" : "descer/pousar"),
    step(T, i) {
      i.jump = tap(T, 20, 21) || tap(T, 25, 26) || tap(T, 29, 50);
      i.fwd = T >= 71 && T <= 200; i.sprint = T >= 71 && T <= 200;
      i.yaw = T < 131 ? 0 : T < 141 ? (T - 131) * 9 : 90; i.pitch = T < 131 ? 0 : T < 141 ? -(T - 131) * 1.5 : T < 170 ? -15 : 0;
      i.sneak = T >= 281;
    },
  },
};

// ---------------------------------------------------------------- métricas
export function metrics(r, scen) {
  const tr = r.trace.filter((e) => e.t); const m = r.marks;
  const air = tr.filter((e) => e.fly > 0 || e.sfly > 0);
  let jerk = 0, jerkAt = 0;
  for (let i = 1; i < tr.length; i++) {
    const a = tr[i - 1], b = tr[i]; if (b.landed || a.landed || (!a.fly && !b.fly && !b.sfly)) continue;   // contato com o chão é colisão, não comando
    const dv = Math.hypot(b.vx - a.vx, b.vy - a.vy, b.vz - a.vz); if (dv > jerk) { jerk = dv; jerkAt = b.t; }
  }
  let flips = 0, flick = 0, last = -1, lastT = -99, prevV = null;
  for (const e of tr) { if (e.fly !== last) { if (last !== -1) { flips++; if (e.t - lastT < 10 && e.fly === prevV) flick++; } prevV = last; last = e.fly; lastT = e.t; } }
  const out = { jerk: +jerk.toFixed(3), jerkAt, flipsPerSec: +(flips / Math.max(1, air.length / 20)).toFixed(2), flick, flips,
    touchVy: r.touch ? +Math.abs(r.touch.vy).toFixed(3) : null, kbPerTick: +(r.kbCount / tr.length).toFixed(2), effPerSec: +(r.effCount / (tr.length / 20)).toFixed(2), propPerSec: +(r.propCount / (tr.length / 20)).toFixed(2) };
  if (scen === "normal") {
    const hv = tr.filter((e) => e.t >= m.hover[0] && e.t <= m.hover[1]).map((e) => e.y);
    out.hoverAmp = +(Math.max(...hv) - Math.min(...hv)).toFixed(3);
    let osc = 0; for (let i = 2; i < hv.length; i++) if ((hv[i] - hv[i - 1]) * (hv[i - 1] - hv[i - 2]) < 0 && Math.abs(hv[i] - hv[i - 1]) > 0.003) osc++;
    out.hoverReversals = osc;
    const after = tr.filter((e) => e.t >= m.release);
    const st = after.find((e, k) => after.slice(k, k + 10).every((x) => Math.hypot(x.vx, x.vz) < 0.03));
    out.stopSec = st ? +((st.t - m.release) / 20).toFixed(2) : null;
    const cruise = tr.filter((e) => e.t >= 190 && e.t < 200); out.cruise = +(cruise.reduce((s, e) => s + Math.hypot(e.vx, e.vz), 0) / cruise.length).toFixed(3);
    const acc = tr.filter((e) => e.t >= 151); const t90 = acc.find((e) => Math.hypot(e.vx, e.vz) >= 0.9 * out.cruise); out.accelSec = t90 ? +((t90.t - 151) / 20).toFixed(2) : null;
    const ld = tr.find((e) => e.t > m.descend && e.fly === 0); out.landSec = ld ? +((ld.t - m.descend) / 20).toFixed(2) : null;
  } else {
    const sp = tr.filter((e) => e.sfly > 0 || (e.t >= m.enter && e.t < m.release + 40));
    out.maxSpeed = +Math.max(...sp.map((e) => Math.hypot(e.vx, e.vy, e.vz))).toFixed(3);
    let sj = 0; for (let i = 1; i < tr.length; i++) { const a = tr[i - 1], b = tr[i]; if (b.t < m.enter || b.t > m.release + 40 || b.landed) continue; sj = Math.max(sj, Math.hypot(b.vx - a.vx, b.vy - a.vy, b.vz - a.vz)); }
    out.superJerk = +sj.toFixed(3);
    const ex = tr.find((e) => e.t > m.release && e.sfly === 0); out.exitSec = ex ? +((ex.t - m.release) / 20).toFixed(2) : null;
  }
  return out;
}

// ---------------------------------------------------------------- orquestrador
function prepare(name, fromGit) {
  const dst = join(WORK, name, "scripts"); rmSync(join(WORK, name), { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
  cpSync(SCRIPTS, dst, { recursive: true });
  if (fromGit) {
    const rev = baseRev(); console.log(`antes = commit ${rev.slice(0, 7)} (último flight.js sem flightctl.js; --base <rev> para escolher)`);
    for (const f of ["systems/flight.js", "systems/superflight.js", "config.js"]) {
      try { writeFileSync(join(dst, f), execFileSync("git", ["show", `${rev}:LegacyOfEtheria/LegacyOfEtheria_BP/scripts/${f}`], { cwd: ROOT, maxBuffer: 1 << 26 })); } catch (e) { console.log("sem git para " + f + ": " + e.message); }
    }
  }
  if (fromGit) {   // a config antiga não tem as constantes criadas depois dela: o que faltar vem da atual (exportação local tem prioridade sobre export *)
    cpSync(join(SCRIPTS, "config.js"), join(dst, "config_new.js")); writeFileSync(join(dst, "config.js"), readFileSync(join(dst, "config.js"), "utf8") + '\nexport * from "./config_new.js";\n');
  }
  return dst;
}
function baseRev() {
  const i = process.argv.indexOf("--base"); if (i > 0) return process.argv[i + 1];
  const F = "LegacyOfEtheria/LegacyOfEtheria_BP/scripts/systems/flight.js";
  const revs = execFileSync("git", ["log", "--format=%H", "--", F], { cwd: join(ROOT, ".."), encoding: "utf8" }).split("\n").filter(Boolean);
  for (const r of revs) { const src = execFileSync("git", ["show", `${r}:${F}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }); if (!src.includes("flightctl")) return r; }
  return "HEAD";
}
function child(dir, scen, V) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child", dir, scen, JSON.stringify(V)], { cwd: here, maxBuffer: 1 << 28, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || "filho falhou");
  const s = r.stdout; return JSON.parse(s.slice(s.indexOf("{\"trace\"")));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] !== "--child") {
  mkdirSync(WORK, { recursive: true });
  const dirs = { antes: prepare("old", true), depois: prepare("new", false) };
  const VARS = { "A·lag1": { order: "A", meas: "vel", up: 1, down: 1, jitter: 0.15, seed: 7 }, "A·lag2": { order: "A", meas: "vel", up: 2, down: 2, jitter: 0.25, seed: 11 },
    "B·lag1": { order: "B", meas: "disp", up: 1, down: 1, jitter: 0.15, seed: 7 }, "B·lag2": { order: "B", meas: "disp", up: 2, down: 2, jitter: 0.25, seed: 13 },
    "C·lag1": { order: "A", slowDown: true, meas: "disp", up: 1, down: 1, jitter: 0.15, seed: 5 } };
  const res = {}; const table = [];
  for (const [vn, V] of Object.entries(VARS)) for (const scen of ["normal", "super"]) for (const [k, dir] of Object.entries(dirs)) {
    const r = child(dir, scen, V); const err = r.trace.find((e) => e.err); if (err) console.log(`ERRO ${k} ${scen} ${vn}: ${err.err.split("\n").slice(0, 3).join(" | ")}`);
    const mt = metrics(r, scen); table.push({ variante: vn, cenario: scen, versao: k, ...mt });
    if (vn === "A·lag1" || vn === "B·lag2") res[`${scen}|${k}|${vn}`] = r.trace;
  }
  for (const scen of ["normal", "super"]) {
    console.log(`\n== cenário ${scen} ==`);
    for (const row of table.filter((x) => x.cenario === scen)) { const { cenario, ...rest } = row; console.log(JSON.stringify(rest)); }
  }
  writeFileSync(join(WORK, "result.json"), JSON.stringify({ table, traces: res }));
  console.log("\nJSON: " + join(WORK, "result.json"));
  if (!process.argv.includes("--no-plot")) {
    const r = spawnSync("python3", [join(here, "flightplot.py"), join(WORK, "result.json"), join(ROOT, "../previews/voo_refinado_100.png")], { encoding: "utf8" });
    console.log((r.stdout || "") + (r.stderr || ""));
  }
}

// ---------------------------------------------------------------- modo filho: roda um cenário com uma cópia dos scripts
if (process.argv[2] === "--child") {
  const [, , , dir, scen, variant] = process.argv;
  const { SIM } = await import("@minecraft/server");
  const CFG = await import(pathToFileURL(join(dir, "config.js")).href);
  if (scen === "normal") CFG.TURBO.on = false;   // voo normal medido sem o super voo (segurar o movimento 1,5 s entraria nele)
  const F = await import(pathToFileURL(join(dir, "systems/flight.js")).href);
  const DB = await import(pathToFileURL(join(dir, "core/db.js")).href);
  const out = runScenario(F, DB, SIM, scen, JSON.parse(variant));
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

