// tools/sim/citysim.mjs - SIMULAÇÃO das cidades procedurais (systems/settlements.js + systems/citygen.js + placer.js) num MUNDO DE VOXELS:
// os comandos fill são executados de verdade (replace/keep/hollow/outline/replace <bloco>, limite de 32768, nome de bloco conferido na
// lista oficial 1.21.80), chunks fora do raio do jogador/tickingarea NÃO aceitam fill nem getBlock, tickingarea leva GEN ticks para carregar.
// Parte A: planejador puro (4 estilos x 6 terrenos x 5 sementes): sobreposição, conectividade, degraus, NPCs, blocos válidos, tempo.
// Parte B: pipeline do jogo (mock do @minecraft/server): escolha do local, levantamento, obra por lotes, verificação, NPCs; terrenos
//   plano/colinas/montanha/vale com rio/lago/floresta; limites de chunk (jogador longe + tickingareas removidas no meio da obra);
//   REINÍCIO no meio da obra (estado salvo + scripts recarregados); IDEMPOTÊNCIA (refazer com o mesmo levantamento = mesmo mundo);
//   chamada dupla (sem obra duplicada). Mede flutuação (coluna sob o piso até o chão natural), blocos ausentes (mundo final x referência
//   sem interrupções), sobreposição, conectividade real (andando no mundo: degrau <= 1, 2 de ar), NPCs presos.
// NÃO é o jogo: o custo real dos comandos e o carregamento de chunks do Bedrock são aproximações.
// Uso (de LegacyOfEtheria/): node tools/sim/citysim.mjs [--quick] [--dump <dir>]
import { register } from "node:module";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "../..");
const SCRIPTS = join(ROOT, "LegacyOfEtheria_BP/scripts");
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BLOCKS = new Set(JSON.parse(readFileSync(join(ROOT, "tools/mojang-blocks-1.21.80.json"), "utf8")).data_items.map((b) => b.name));

// ------------------------------------------------------------------ terrenos (altura natural, água, árvores, ruínas)
const hash = (x, z) => { let h = (x * 374761393 + z * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function terrain(kind, cx, cz) {
  const T = { wl: -999, trees: 0, ruin: null };
  const rel = (x, z) => [x - cx, z - cz];
  if (kind === "plano") T.h = () => 64;
  if (kind === "colinas") T.h = (x, z) => { const [a, b] = rel(x, z); return Math.round(66 + 4 * Math.sin(a / 11) + 3 * Math.cos(b / 9) + 2 * Math.sin((a + b) / 7)); };
  if (kind === "montanha") T.h = (x, z) => { const [a, b] = rel(x, z); return Math.round(64 + 34 * Math.exp(-(((a - 34) ** 2 + (b + 10) ** 2) / (2 * 22 ** 2)))); };
  if (kind === "vale") { T.h = (x, z) => { const [a] = rel(x, z); return Math.round(60 + Math.min(14, Math.abs(a + 6) * 0.45)); }; T.wl = 61; }
  if (kind === "lago") { T.h = (x, z) => { const [a, b] = rel(x, z); const d = Math.hypot(a + 30, b - 20); return d < 18 ? 56 : Math.round(64 + Math.sin(a / 13) * 2); }; T.wl = 62; }
  if (kind === "floresta") { T.h = (x, z) => { const [a, b] = rel(x, z); return Math.round(65 + 2 * Math.sin(a / 8) * Math.cos(b / 10)); }; T.trees = 0.025; }
  if (kind === "ruina") { T.h = () => 64; T.ruin = { x0: cx - 8, z0: cz - 8, x1: cx + 8, z1: cz + 8, y: 65 }; }
  return T;
}
function makeWorld(T) {
  const ov = new Map(), K = (x, y, z) => `${x},${y},${z}`;
  const colTop = new Map();
  const treeAt = (x, z) => T.trees && hash(x, z) < T.trees && T.h(x, z) > T.wl;
  const natural = (x, y, z) => {
    const h = T.h(x, z);
    if (y <= h) return y === h ? (h < T.wl ? "minecraft:sand" : "minecraft:grass_block") : y > h - 4 ? "minecraft:dirt" : "minecraft:stone";
    if (y <= T.wl) return "minecraft:water";
    if (T.ruin && x >= T.ruin.x0 && x <= T.ruin.x1 && z >= T.ruin.z0 && z <= T.ruin.z1 && y <= T.ruin.y + 3 && (x === T.ruin.x0 || x === T.ruin.x1 || z === T.ruin.z0 || z === T.ruin.z1 || y === T.ruin.y)) return "minecraft:stone_bricks";
    if (T.trees) {   // tronco 5 + copa 5x5x2 + 3x3x1
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        if (!treeAt(x - dx, z - dz)) continue;
        const b = T.h(x - dx, z - dz);
        if (!dx && !dz && y > b && y <= b + 5) return "minecraft:oak_log";
        if ((y === b + 4 || y === b + 5) && (dx || dz)) return "minecraft:oak_leaves";
        if (y === b + 6 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1) return "minecraft:oak_leaves";
      }
    }
    return "minecraft:air";
  };
  const get = (x, y, z) => { const v = ov.get(K(x, y, z)); return v ?? natural(x, y, z); };
  const set = (x, y, z, t) => { ov.set(K(x, y, z), t); const ck = `${x},${z}`; if (t !== "minecraft:air" && (colTop.get(ck) ?? -999) < y) colTop.set(ck, y); };
  const topY = (x, z) => { let y = Math.max(T.h(x, z) + 9, T.wl, colTop.get(`${x},${z}`) ?? -999, T.ruin ? T.ruin.y + 4 : -999); for (; y > -64; y--) if (get(x, y, z) !== "minecraft:air") return y; return -64; };
  return { ov, get, set, topY, natural, T };
}

// ------------------------------------------------------------------ Parte A: planejador puro
async function partA(scripts) {
  const cg = await import(pathToFileURL(join(scripts, "systems/citygen.js")).href);
  const { SETTLEMENT_LIST } = await import(pathToFileURL(join(scripts, "data/factions.js")).href);
  const rows = [], agg = { plans: 0, overlap: 0, unreached: 0, steps: 0, badNpc: 0, badBlocks: new Set(), maxMs: 0, maxOps: 0, ok: 0 };
  for (const def of SETTLEMENT_LIST) for (const tk of ["plano", "colinas", "montanha", "vale", "lago", "floresta"]) for (let seed = 1; seed <= 5; seed++) {
    const W = makeWorld(terrain(tk, 0, 0));
    const reads = cg.samplePoints(def).map(([x, z]) => { const t = W.topY(x, z); let y = t; while (/leaves|log/.test(W.get(x, y, z))) y--; const id = W.get(x, y, z); return { g: y, t, wet: /water/.test(id), art: /bricks/.test(id) }; });
    const S = cg.makeSurvey(def, reads);
    const t0 = performance.now(); const plan = cg.planCity(def, S, seed * 7919); const ms = performance.now() - t0;
    const m = planMetrics(cg, def, plan);
    agg.plans++; agg.overlap += m.overlap; agg.unreached += m.unreached; agg.steps += m.steps; agg.badNpc += m.badNpc; for (const b of cg.blocksOfPlan(plan)) if (!BLOCKS.has(b)) agg.badBlocks.add(b);
    agg.maxMs = Math.max(agg.maxMs, ms); agg.maxOps = Math.max(agg.maxOps, cg.toJobs(plan, 0, 0).length);
    if (!m.overlap && !m.unreached && !m.steps && !m.badNpc) agg.ok++;
    rows.push({ style: def.style, tk, seed, ...m, ms });
  }
  return { rows, agg };
}
/** métricas no próprio plano (grade): sobreposição, ruas alcançáveis com degrau <= 1, NPC em rua livre */
function planMetrics(cg, def, plan) {
  const { N, E, kind, Y, buildings } = plan, K = cg.K, W = cg.WALKABLE;
  let overlap = 0;
  for (let i = 0; i < buildings.length; i++) for (let j = i + 1; j < buildings.length; j++) {
    const a = buildings[i], b = buildings[j];
    if (a.x0 - 1 < b.x0 + b.W && b.x0 - 1 < a.x0 + a.W && a.z0 - 1 < b.z0 + b.D && b.z0 - 1 < a.z0 + a.D) overlap++;   // exige 1 bloco de folga
  }
  for (const b of buildings) for (const [tx, tz] of plan.towers) if (Math.abs(b.x0 + b.W / 2 - tx) < b.W / 2 + 3 && Math.abs(b.z0 + b.D / 2 - tz) < b.D / 2 + 3) overlap++;
  // BFS a partir da praça (células caminháveis, degrau <= 1)
  const id = (x, z) => (z + E) * N + (x + E), start = id(0, def.style === "hermit" ? 4 : 4);
  const seen = new Uint8Array(N * N), q = [];
  for (let k = 0; k < N * N; k++) if (kind[k] === K.PLAZA) { seen[k] = 1; q.push(k); }
  let steps = 0;
  for (let h = 0; h < q.length; h++) {
    const k = q[h], x = k % N, z = (k / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const n = nz * N + nx; if (!W.has(kind[n])) continue;
      if (Math.abs(Y[n] - Y[k]) > 1) { steps++; continue; }
      if (!seen[n]) { seen[n] = 1; q.push(n); }
    }
  }
  let unreached = 0;
  for (const b of buildings) if (!seen[id(...b.out)]) unreached++;
  for (let k = 0; k < N * N; k++) if (kind[k] === K.GATE && !seen[k]) unreached++;
  let badNpc = 0; const used = new Set();
  for (const s of plan.npcs) { if (!s) { badNpc++; continue; } const k = id(s[0], s[2]); if (!W.has(kind[k]) || Y[k] + 1 !== s[1] || used.has(k)) badNpc++; used.add(k); }
  return { buildings: buildings.length, kinds: [...new Set(buildings.map((b) => b.kind))].join("/"), overlap, unreached, steps, badNpc, ops: plan.ops.length, start };
}

// ------------------------------------------------------------------ Parte B: pipeline do jogo (processo filho por cenário)
async function one(sc) {
  const srv = pathToFileURL(join(here, "node_modules/@minecraft/server/index.js")).href;
  const ui = pathToFileURL(join(here, "node_modules/@minecraft/server-ui/index.js")).href;
  register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { if (s === "@minecraft/server") return n(${JSON.stringify(srv)}, c); if (s === "@minecraft/server-ui") return n(${JSON.stringify(ui)}, c); return n(s, c); }`));
  const { SIM, world, system } = await import(srv);
  // duas cópias dos scripts: a 2ª simula o REINÍCIO (módulos novos, mesmo mundo e mesmas propriedades dinâmicas)
  const tmp = mkdtempSync(join(tmpdir(), "citysim-"));
  for (const k of ["a", "b"]) cpSync(sc.scripts, join(tmp, k), { recursive: true });
  const { SETTLEMENTS } = await import(pathToFileURL(join(tmp, "a/data/factions.js")).href);
  const def = SETTLEMENTS[sc.id];
  const ang = def.angle * Math.PI / 180, BX = Math.round(Math.cos(ang) * def.dist), BZ = Math.round(Math.sin(ang) * def.dist);
  const fx = sc.forceAt ? BX + sc.forceAt[0] : BX, fz = sc.forceAt ? BZ + sc.forceAt[1] : BZ;
  const Wd = makeWorld(terrain(sc.terrain, fx, fz));
  const OUT = { sc: sc.name, id: sc.id, terrain: sc.terrain, fills: 0, fillErr: 0, unloadedFill: 0, badBlock: [], forcedMax: 0, spawned: 0, stuck: 0, maxTickCmds: 0, maxTickBlocks: 0 };
  const forced = new Map();
  const player = { location: { x: fx + (sc.playerOff ?? 0), y: 70, z: fz + 20 } };
  const Rp = sc.Rp ?? 6;
  const loaded = (cx, cz) => {
    const pcx = Math.floor(player.location.x / 16), pcz = Math.floor(player.location.z / 16);
    if ((cx - pcx) ** 2 + (cz - pcz) ** 2 <= Rp * Rp) return true;
    for (const f of forced.values()) if (SIM.T.tick >= f.ready && cx >= f.c0 && cx <= f.c1 && cz >= f.d0 && cz <= f.d1) return true;
    return false;
  };
  const blk = (x, y, z, typeId) => ({ typeId, location: { x, y, z }, isAir: typeId === "minecraft:air", isLiquid: /water|lava/.test(typeId), isValid: true, getComponent: () => undefined, setPermutation() {} });
  let tickCmds = 0, tickBlocks = 0, lastT = -1;
  const ents = [];
  const fill = (c) => {
    const m = c.match(/^fill (-?\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (\S+)(?: (\S+)(?: (\S+))?)?$/);
    if (!m) throw new Error("sintaxe: " + c);
    const [x1, y1, z1, x2, y2, z2] = m.slice(1, 7).map(Number), b = m[7], mode = m[8] ?? "replace", tile = m[9];
    if (!BLOCKS.has(b)) { OUT.badBlock.push(b); throw new Error("bloco inválido " + b); }
    const vol = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) * (Math.abs(z2 - z1) + 1);
    if (vol > 32768) throw new Error("volume grande demais " + vol);
    const [ax, bx] = [Math.min(x1, x2), Math.max(x1, x2)], [ay, by] = [Math.min(y1, y2), Math.max(y1, y2)], [az, bz] = [Math.min(z1, z2), Math.max(z1, z2)];
    for (let cx = Math.floor(ax / 16); cx <= Math.floor(bx / 16); cx++) for (let cz = Math.floor(az / 16); cz <= Math.floor(bz / 16); cz++) if (!loaded(cx, cz)) { OUT.unloadedFill++; throw new Error("Cannot fill: área não carregada"); }
    if (SIM.T.tick !== lastT) { lastT = SIM.T.tick; tickCmds = 0; tickBlocks = 0; }
    tickCmds++; tickBlocks += vol; OUT.maxTickCmds = Math.max(OUT.maxTickCmds, tickCmds); OUT.maxTickBlocks = Math.max(OUT.maxTickBlocks, tickBlocks);
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) {
      const edge = x === ax || x === bx || y === ay || y === by || z === az || z === bz;
      if (mode === "keep" && Wd.get(x, y, z) !== "minecraft:air") continue;
      if (mode === "replace" && tile && Wd.get(x, y, z) !== tile) continue;
      if (mode === "outline" && !edge) continue;
      Wd.set(x, y, z, mode === "hollow" && !edge ? "minecraft:air" : b);
    }
    OUT.fills++;
    return { successCount: 1 };
  };
  const DIM = new Proxy({
    id: "minecraft:overworld", heightRange: { min: -64, max: 320 },
    getBlock({ x, y, z }) { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); if (!loaded(Math.floor(x / 16), Math.floor(z / 16))) return undefined; return blk(x, y, z, Wd.get(x, y, z)); },
    getTopmostBlock({ x, z }) { x = Math.floor(x); z = Math.floor(z); if (!loaded(Math.floor(x / 16), Math.floor(z / 16))) throw new Error("unloaded"); const y = Wd.topY(x, z); return blk(x, y, z, Wd.get(x, y, z)); },
    runCommand(c) {
      if (c.startsWith("fill ")) { try { return fill(c); } catch (e) { OUT.fillErr++; throw e; } }
      let m = c.match(/^tickingarea add (-?\d+) -?\d+ (-?\d+) (-?\d+) -?\d+ (-?\d+) (\S+)/);
      if (m) {
        const [a, b, e, f] = m.slice(1, 5).map(Number), c0 = Math.floor(a / 16), d0 = Math.floor(b / 16), c1 = Math.floor(e / 16), d1 = Math.floor(f / 16);
        if ((c1 - c0 + 1) * (d1 - d0 + 1) > 100) throw new Error("tickingarea > 100 chunks");
        if (forced.size >= 10 && !forced.has(m[5])) throw new Error("limite de 10 tickingareas");
        forced.set(m[5], { c0, c1, d0, d1, ready: SIM.T.tick + (sc.gen ?? 40) }); OUT.forcedMax = Math.max(OUT.forcedMax, forced.size);
        return { successCount: 1 };
      }
      m = c.match(/^tickingarea remove (\S+)/); if (m) { forced.delete(m[1]); return { successCount: 1 }; }
      return { successCount: 0 };
    },
    spawnEntity(t, pos) {
      const x = Math.floor(pos.x), y = Math.floor(pos.y), z = Math.floor(pos.z);
      const g = Wd.get(x, y - 1, z), a = Wd.get(x, y, z), h = Wd.get(x, y + 1, z);
      const ok = g !== "minecraft:air" && !/water|lava/.test(g) && a === "minecraft:air" && h === "minecraft:air";
      OUT.spawned++; if (!ok) OUT.stuck++;
      const e = { typeId: t, location: { ...pos }, tags: new Set(), isValid: true, addTag(k) { this.tags.add(k); }, hasTag(k) { return this.tags.has(k); }, remove() { this.isValid = false; }, triggerEvent() {} };
      ents.push(e); return e;
    },
    getEntities({ tags } = {}) { return ents.filter((e) => e.isValid && (!tags || tags.every((k) => e.tags.has(k)))); },
    getPlayers() { return SIM.players; }, spawnParticle() {},
  }, { get(t, k) { return k in t ? t[k] : undefined; } });
  const P = new Proxy({ id: "p1", name: "Sim", get location() { return { ...player.location }; }, dimension: DIM, isValid: true, hasTag: () => true, sendMessage() {}, getTags: () => [], teleport(l) { player.location = { ...l }; } }, { get(t, k) { return k in t ? t[k] : undefined; } });
  SIM.players.push(P);
  world.getDimension = () => DIM;
  world.getDefaultSpawnLocation = () => ({ x: 0, y: 64, z: 0 });
  if (sc.legacyAt) world.setDynamicProperty("etheria:settle", JSON.stringify({ [sc.id]: { x: fx, y: 64, z: fz, built: 0, spawned: 0 } }));

  const killAll = () => { for (const a of [SIM.T.intervals, SIM.T.timeouts]) for (const o of a) o.dead = true; };
  let mod = await import(pathToFileURL(join(tmp, "a/systems/settlements.js")).href);
  let res = null;
  const go = (m) => m.ensureSettlement(def, (r) => { res = r ?? false; });
  if (sc.loop) mod.startSettlements(); else go(mod);   // loop: caminho normal do jogo (laço de 40 ticks, orçamento normal)
  if (sc.dup) go(mod);   // chamada dupla
  const stateOf = () => JSON.parse(world.getDynamicProperty("etheria:settle") ?? "{}")[sc.id] ?? {};
  let restarted = false, unloadedAt = null;
  for (let t = 0; t < (sc.maxTicks ?? 12000) && res === null; t++) {
    SIM.step(1);
    const s = stateOf();
    if (sc.loop && s.built && s.spawned) res = { x: s.x, y: s.y, z: s.z };
    if (sc.unload && !unloadedAt && s.ph === "build" && s.prog > sc.unload) { unloadedAt = SIM.T.tick; forced.clear(); OUT.unloadEvent = s.prog; }   // /tickingarea remove_all no meio
    if (sc.restart && !restarted && s.ph === "build" && s.prog > sc.restart) {
      restarted = true; OUT.restartAt = s.prog; killAll(); forced.clear();
      mod = await import(pathToFileURL(join(tmp, "b/systems/settlements.js")).href);
      go(mod);
    }
  }
  const s = stateOf();
  OUT.ok = !!res; OUT.entry = res; OUT.state = { x: s.x, z: s.z, y: s.y, ph: s.ph, built: s.built, prog: s.prog, rough: s.rough, rep: s.rep };
  OUT.stats = { ...mod.cityStats, log: mod.cityStats.log.slice(-6) };
  // plano (do levantamento salvo) para as métricas
  const P2 = mod.__test.planOf(def, s), plan = P2?.plan;
  if (plan) {
    const cg = await import(pathToFileURL(join(tmp, "b/systems/citygen.js")).href);
    Object.assign(OUT, worldMetrics(cg, def, plan, s, Wd));
    OUT.pm = planMetrics(cg, def, plan);
    OUT.jobs = P2.jobs.length;
    // idempotência: mesma obra de novo (mesmo levantamento) -> o mundo não muda
    if (sc.idem) {
      const h1 = worldHash(Wd, s, plan.E);
      const st = JSON.parse(world.getDynamicProperty("etheria:settle")); Object.assign(st[sc.id], { built: 0, ph: "build", prog: 0, bad: [], rep: 0 }); world.setDynamicProperty("etheria:settle", JSON.stringify(st));
      mod.__test.reset(); res = null; go(mod);
      for (let t = 0; t < 12000 && res === null; t++) SIM.step(1);
      OUT.idem = h1 === worldHash(Wd, s, plan.E) ? "igual" : "DIFERENTE";
    }
    OUT.hash = worldHash(Wd, s, plan.E);
    if (sc.dump) dump(sc.dump, sc, plan, s, Wd, def);
  }
  rmSync(tmp, { recursive: true, force: true });
  process.stdout.write("@@" + JSON.stringify(OUT) + "\n");
  process.exit(0);
}
function worldHash(Wd, s, E) {
  let h = 2166136261;
  for (let x = s.x - E; x <= s.x + E; x++) for (let z = s.z - E; z <= s.z + E; z++) for (let y = 40; y <= 110; y++) { const t = Wd.get(x, y, z); for (let i = 0; i < t.length; i += 3) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= y; }
  return (h >>> 0).toString(16);
}
/** métricas no mundo real (voxels) */
function worldMetrics(cg, def, plan, s, Wd) {
  const { N, E, kind, Y } = plan, K = cg.K, SOLID = (t) => t !== "minecraft:air" && !/water|lava|leaves/.test(t);
  // flutuação: sob o piso de cada célula tocada, até o chão natural, tudo sólido
  let floating = 0, cells = 0, buried = 0;
  for (const [lx, lz, bot, y] of plan.supports) {
    const x = s.x + lx, z = s.z + lz, nat = Wd.T.h(x, z); cells++;
    for (let yy = y - 1; yy > nat; yy--) if (!SOLID(Wd.get(x, yy, z))) { floating++; break; }
  }
  // enterrado: sobre ruas/praça/portões nada sólido até 3 acima (morro atravessando)
  for (let k = 0; k < N * N; k++) if (cg.WALKABLE.has(kind[k]) && kind[k] !== K.XROAD) { const x = s.x + (k % N) - E, z = s.z + ((k / N) | 0) - E; for (let d = 1; d <= 3; d++) if (Wd.get(x, Y[k] + d, z) !== "minecraft:air" && !/lantern|carpet|pressure/.test(Wd.get(x, Y[k] + d, z))) { buried++; break; } }
  // conectividade andando no mundo: célula com chão sólido e 2 de ar; degrau <= 1
  const walk = (x, z) => { const k = (z - s.z + E) * N + (x - s.x + E); const y = Y[k]; return SOLID(Wd.get(x, y, z)) && Wd.get(x, y + 1, z) === "minecraft:air" && Wd.get(x, y + 2, z) === "minecraft:air" ? y : null; };
  const seen = new Set(), q = [];
  for (let k = 0; k < N * N; k++) if (kind[k] === K.PLAZA) { const x = s.x + (k % N) - E, z = s.z + ((k / N) | 0) - E; if (walk(x, z) !== null) { seen.add(k); q.push(k); } }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], x = k % N, z = (k / N) | 0, y = Y[k];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const n = nz * N + nx; if (seen.has(n) || !cg.WALKABLE.has(kind[n])) continue;
      const wy = walk(s.x + nx - E, s.z + nz - E); if (wy === null || Math.abs(wy - y) > 1) continue;
      seen.add(n); q.push(n);
    }
  }
  let doors = 0, doorsOk = 0, gates = 0, gatesOk = 0;
  const idx = (x, z) => (z + E) * N + (x + E);
  for (const b of plan.buildings) {
    doors++; if (!seen.has(idx(...b.out))) continue;
    if (b.kind === "market") { doorsOk++; continue; }
    // a porta em si: 2 de ar sobre o piso do lote
    const dx = s.x + b.door[0], dz = s.z + b.door[1];
    if (Wd.get(dx, b.y + 1, dz) === "minecraft:air" && Wd.get(dx, b.y + 2, dz) === "minecraft:air") doorsOk++;
  }
  for (let k = 0; k < N * N; k++) if (kind[k] === K.GATE) { gates++; if (seen.has(k)) gatesOk++; }
  // paredes/telhados presentes (amostra: cantos de cada prédio no topo das paredes)
  let wallsMissing = 0;
  for (const b of plan.buildings) if (b.kind !== "market") for (const [cx, cz] of [[b.x0, b.z0], [b.x0 + b.W - 1, b.z0], [b.x0, b.z0 + b.D - 1], [b.x0 + b.W - 1, b.z0 + b.D - 1]]) if (Wd.get(s.x + cx, b.y + 2, s.z + cz) === "minecraft:air") wallsMissing++;
  return { cells, floating, buried, doors, doorsOk, gates, gatesOk, conn: doors + gates ? (doorsOk + gatesOk) / (doors + gates) : 1, wallsMissing };
}
function dump(dir, sc, plan, s, Wd, def) {
  mkdirSync(dir, { recursive: true });
  const E = plan.E, n = 2 * E + 1, top = [], hgt = [];
  for (let z = s.z - E; z <= s.z + E; z++) for (let x = s.x - E; x <= s.x + E; x++) { const y = Wd.topY(x, z); top.push(Wd.get(x, y, z).replace("minecraft:", "")); hgt.push(y); }
  const prof = (axis) => { const cols = []; for (let i = -E; i <= E; i++) { const x = axis === "x" ? s.x + i : s.x, z = axis === "x" ? s.z : s.z + i, col = []; for (let y = s.y - 24; y <= s.y + 30; y++) col.push(Wd.get(x, y, z).replace("minecraft:", "")); cols.push({ col, nat: Wd.T.h(x, z) }); } return cols; };
  writeFileSync(join(dir, `${sc.name}.json`), JSON.stringify({ name: sc.name, title: `${def.name} - ${sc.terrain}`, style: def.style, E, n, y: s.y, top, hgt, y0: s.y - 24, profX: prof("x"), profZ: prof("z"), buildings: plan.buildings.map((b) => ({ kind: b.kind, x0: b.x0, z0: b.z0, W: b.W, D: b.D, y: b.y })), npcs: plan.npcs }));
}

// ------------------------------------------------------------------ pai
function run(sc) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--one", JSON.stringify(sc)], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 600000 });
  const line = (r.stdout || "").split("\n").find((l) => l.startsWith("@@"));
  if (!line) return { sc: sc.name, crash: (r.stderr || r.stdout || "").split("\n").filter(Boolean).slice(-6).join(" | ") };
  return JSON.parse(line.slice(2));
}
if (argv[0] === "--one") await one(JSON.parse(argv[1]));
else {
  const quick = argv.includes("--quick"), dumpDir = arg("--dump", null), out = [];
  const A = await partA(SCRIPTS);
  out.push(`[A] planejador: ${A.agg.plans} planos (4 estilos x 6 terrenos x 5 sementes) · sem defeito ${A.agg.ok}/${A.agg.plans} · sobreposições ${A.agg.overlap} · portas/portões fora do grafo ${A.agg.unreached} · degraus > 1 na rua ${A.agg.steps} · NPC fora da rua ${A.agg.badNpc} · blocos inválidos ${[...A.agg.badBlocks].join(",") || 0} · planejar ${A.agg.maxMs.toFixed(0)} ms (Node, máx.) · até ${A.agg.maxOps} comandos`);
  const byStyle = {}; for (const r of A.rows) { const b = byStyle[r.style] ??= { n: 0, bld: 0, kinds: new Set() }; b.n++; b.bld += r.buildings; r.kinds.split("/").forEach((k) => b.kinds.add(k)); }
  for (const [k, b] of Object.entries(byStyle)) out.push(`    ${k.padEnd(7)} média ${(b.bld / b.n).toFixed(1)} prédios · tipos: ${[...b.kinds].join(", ")}`);
  const base = { scripts: SCRIPTS, Rp: 8, gen: 40 };
  const SC = [
    { name: "dwargon_plano", id: "dwarf_x", terrain: "plano" },
    { name: "dwargon_montanha_forcado", id: "dwargon", terrain: "montanha", legacyAt: 1 },
    { name: "carmesim_colinas", id: "crimson", terrain: "colinas" },
    { name: "carmesim_vale_rio_forcado", id: "crimson", terrain: "vale", legacyAt: 1 },
    { name: "horda_lago_escolha", id: "orc_camp", terrain: "lago" },
    { name: "horda_lago_forcado", id: "orc_camp", terrain: "lago", legacyAt: 1 },
    { name: "santuario_floresta", id: "hermit", terrain: "floresta" },
    { name: "dwargon_ruina_escolha", id: "dwargon", terrain: "ruina" },
    { name: "dwargon_chunks_longe", id: "dwargon", terrain: "colinas", Rp: 1, playerOff: 400, unload: 120 },
    { name: "carmesim_reinicio", id: "crimson", terrain: "colinas", restart: 150, legacyAt: 1 },
    { name: "carmesim_referencia", id: "crimson", terrain: "colinas", legacyAt: 1 },
    { name: "horda_idempotencia", id: "orc_camp", terrain: "colinas", idem: 1, dup: 1 },
    { name: "dwargon_laco_normal", id: "dwargon", terrain: "colinas", loop: 1, maxTicks: 30000 },
  ].map((s) => ({ ...base, ...s, id: s.id === "dwarf_x" ? "dwargon" : s.id })).filter((s, i) => !quick || i < 4);
  const R = {};
  for (const sc of SC) {
    const r = run({ ...sc, dump: dumpDir ?? undefined }); R[sc.name] = r;
    if (r.crash) { out.push(`  ${sc.name.padEnd(28)} ERRO ${r.crash}`); continue; }
    out.push(`  ${sc.name.padEnd(28)} ${r.ok ? "ok " : "NÃO"} local ${r.state.x},${r.state.z} y${r.state.y}${r.state.rough ? " (melhor disponível)" : ""} · ${r.pm?.buildings ?? 0} prédios · comandos ${r.jobs} (fill ok ${r.fills}, erro ${r.fillErr}, em chunk descarregado ${r.unloadedFill}) · flutuando ${r.floating}/${r.cells} · enterrado ${r.buried} · conexão ${Math.round((r.conn ?? 0) * 100)}% (${r.doorsOk}/${r.doors} portas, ${r.gatesOk}/${r.gates} portões) · paredes faltando ${r.wallsMissing} · sobreposição ${r.pm?.overlap} · NPCs ${r.spawned} (presos ${r.stuck}) · pico ${r.maxTickCmds} cmd/${r.maxTickBlocks} blocos por tick · calço ${r.stats.underpin} · reparos ${r.stats.repairs}${r.restartAt ? ` · reinício na op ${r.restartAt}` : ""}${r.unloadEvent ? ` · tickingareas removidas na op ${r.unloadEvent} (esperas ${r.stats.waits}, nova área ${r.stats.rehold})` : ""}${r.idem ? ` · refazer = ${r.idem}` : ""}${r.badBlock.length ? " · BLOCOS INVÁLIDOS " + [...new Set(r.badBlock)].join(",") : ""}`);
  }
  if (R.carmesim_reinicio?.hash && R.carmesim_referencia?.hash) out.push(`  reinício x referência sem interrupção: mundo ${R.carmesim_reinicio.hash === R.carmesim_referencia.hash ? "IDÊNTICO" : "DIFERENTE"} (${R.carmesim_reinicio.hash} / ${R.carmesim_referencia.hash})`);
  console.log(out.join("\n"));
  const bad = Object.values(R).filter((r) => r.crash || !r.ok || r.floating || r.unloadedFill || r.stuck || (r.conn ?? 0) < 1 || r.pm?.overlap);
  process.exit(bad.length || A.agg.ok < A.agg.plans ? 1 : 0);
}
