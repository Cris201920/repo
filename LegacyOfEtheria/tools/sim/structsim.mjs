// tools/sim/structsim.mjs - SIMULAÇÃO das estruturas grandes colocadas por script (worldgen/structures/tempest + placer.js).
// Um jogador anda em linha reta a V blocos/s; os chunks num raio de R chunks dele estão carregados (tickingarea: chunks novos
// prontos depois de GEN ticks). structureManager.place custa C ms por 1000 posições (relógio virtual: Date.now() avança com o custo,
// 50 ms por tick). Mede, para cada estrutura: distância do jogador à borda/centro da pegada quando a estrutura começa e quando fica
// COMPLETA, pico de ms de script e de ladrilhos por tick, e o caso "perto" (!gerar à frente / chegada repentina: tudo num tick + clarão).
// NÃO é o jogo: o custo real de place e o raio de carregamento do celular são estimativas (C, R e GEN são parâmetros).
// Uso (de LegacyOfEtheria/):
//   node tools/sim/structsim.mjs                       matriz completa com o código atual (BP/scripts)
//   node tools/sim/structsim.mjs --before <rev-git>    + a mesma matriz com o código de <rev> (antes) para comparar
//   node tools/sim/structsim.mjs --save <arquivo.txt>  grava o resumo
//   node tools/sim/structsim.mjs --one <json>          (interno) um cenário, imprime JSON
import { register } from "node:module";
import { spawnSync, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "../..");
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

// ------------------------------------------------------------------------------------------------ um cenário (processo filho)
async function one(sc) {
  const srv = pathToFileURL(join(here, "node_modules/@minecraft/server/index.js")).href;
  const ui = pathToFileURL(join(here, "node_modules/@minecraft/server-ui/index.js")).href;
  register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { if (s === "@minecraft/server") return n(${JSON.stringify(srv)}, c); if (s === "@minecraft/server-ui") return n(${JSON.stringify(ui)}, c); return n(s, c); }`));
  const { SIM, world, system } = await import(srv);
  const S = pathToFileURL(sc.scripts).href + "/";
  // relógio virtual
  let VMS = 1.7e12; const realNow = Date.now; Date.now = () => Math.floor(VMS);
  const C = sc.cost, GEN = sc.gen, R = sc.R;
  const placed = [], forced = new Map(), tickLog = new Map();
  const tl = () => { let e = tickLog.get(SIM.T.tick); if (!e) tickLog.set(SIM.T.tick, e = { ms: 0, tiles: 0, cells: 0 }); return e; };
  const ground = sc.ground ?? "minecraft:grass_block";
  const player = { id: "p1", name: "Sim", location: { x: sc.x0, y: 65, z: sc.z0 }, vel: { x: 0, y: 0, z: 0 }, fx: 0, glide: false };
  const loadedChunk = (cx, cz) => {
    const pcx = Math.floor(player.location.x / 16), pcz = Math.floor(player.location.z / 16);
    if ((cx - pcx) ** 2 + (cz - pcz) ** 2 <= R * R) return true;
    for (const f of forced.values()) if (SIM.T.tick >= f.ready && cx >= f.c0 && cx <= f.c1 && cz >= f.d0 && cz <= f.d1) return true;
    return false;
  };
  const inBox = (x, y, z) => placed.some((b) => x >= b.x && x < b.x + b.sx && z >= b.z && z < b.z + b.sz && y >= b.y && y < b.y + b.sy);
  const mkBlock = (x, y, z, typeId) => ({ typeId, location: { x, y, z }, isAir: typeId === "minecraft:air", isLiquid: false, getComponent: () => undefined, setPermutation() {} });
  const DIM = new Proxy({
    id: "minecraft:overworld", heightRange: { min: -64, max: 320 },
    getBlock({ x, y, z }) {
      VMS += 0.002; x = Math.floor(x); z = Math.floor(z);
      if (!loadedChunk(Math.floor(x / 16), Math.floor(z / 16))) return undefined;
      return mkBlock(x, y, z, inBox(x, y, z) ? "minecraft:stone_bricks" : y < 64 ? "minecraft:dirt" : y === 64 ? ground : "minecraft:air");
    },
    getTopmostBlock({ x, z }) {
      VMS += 0.002;
      if (!loadedChunk(Math.floor(x / 16), Math.floor(z / 16))) throw new Error("unloaded");
      let y = 64; for (const b of placed) if (x >= b.x && x < b.x + b.sx && z >= b.z && z < b.z + b.sz) y = Math.max(y, b.y + b.sy - 1);
      return mkBlock(x, y, z, y === 64 ? ground : "minecraft:stone_bricks");
    },
    runCommand(c) {
      let m = c.match(/^tickingarea add (-?\d+) -?\d+ (-?\d+) (-?\d+) -?\d+ (-?\d+) (\S+)/);
      if (m) {
        const [a, b, e, f] = m.slice(1, 5).map(Number);
        const c0 = Math.floor(a / 16), d0 = Math.floor(b / 16), c1 = Math.floor(e / 16), d1 = Math.floor(f / 16);
        let fresh = 0; for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) if (!loadedChunk(i, j)) fresh++;
        forced.set(m[5], { c0, c1, d0, d1, ready: SIM.T.tick + (fresh ? GEN : 1) });
        OUT.forcedMax = Math.max(OUT.forcedMax, (c1 - c0 + 1) * (d1 - d0 + 1)); OUT.forcedTotal += fresh;
        return { successCount: 1 };
      }
      m = c.match(/^tickingarea remove (\S+)/); if (m) { forced.delete(m[1]); return { successCount: 1 }; }
      if (c.startsWith("loot")) return { successCount: 1 };
      return { successCount: 0 };
    },
    getPlayers({ location, maxDistance } = {}) { return SIM.players.filter((p) => !location || Math.hypot(p.location.x - location.x, p.location.z - location.z) <= (maxDistance ?? 1e9)); },
    spawnParticle() { OUT.particles++; }, spawnEntity() { return { addTag() {} }; }, getEntities() { return []; },
    isChunkLoaded: undefined,
  }, { get(t, k) { return k in t ? t[k] : undefined; } });
  const P = new Proxy({
    get id() { return player.id; }, get name() { return player.name; }, get location() { return { ...player.location }; }, dimension: DIM, isValid: true,
    get isGliding() { return player.glide; },
    getVelocity: () => ({ ...player.vel }), getViewDirection: () => { const n = Math.hypot(player.vel.x, player.vel.z) || 1; return { x: player.vel.x / n || 1, y: 0, z: player.vel.z / n }; },
    camera: { fade() { OUT.fade++; } }, runCommand() { return { successCount: 1 }; }, sendMessage(m) { OUT.msgs.push(String(m).replace(/§./g, "")); },
    onScreenDisplay: { setTitle() {}, setActionBar() {}, updateSubtitle() {} }, playSound() {}, addTag() {}, hasTag: () => false, getTags: () => [],
    getComponent: () => undefined, getDynamicProperty: () => undefined, setDynamicProperty() {}, teleport(l) { player.location = { ...l }; },
  }, { get(t, k) { return k in t ? t[k] : undefined; } });
  SIM.players.push(P);
  const tileSize = new Map();
  world.getDimension = () => DIM;
  world.getDefaultSpawnLocation = () => ({ x: 0, y: 64, z: 0 });
  world.setDefaultSpawnLocation = () => {};
  world.structureManager = {
    get(id) { const s = tileSize.get(id); return s ? { size: { x: s[0], y: s[1], z: s[2] } } : undefined; },
    place(id, dim, o) {
      const s = tileSize.get(id); if (!s) throw new Error(`sem estrutura ${id}`);
      for (let cx = Math.floor(o.x / 16); cx <= Math.floor((o.x + s[0] - 1) / 16); cx++) for (let cz = Math.floor(o.z / 16); cz <= Math.floor((o.z + s[2] - 1) / 16); cz++) if (!loadedChunk(cx, cz)) throw new Error("LocationInUnloadedChunk");
      const v = s[0] * s[1] * s[2]; VMS += C * v / 1000;
      placed.push({ x: o.x, y: o.y, z: o.z, sx: s[0], sy: s[1], sz: s[2] });
      const e = tl(); e.tiles++; e.cells += v; OUT.tiles++;
      if (OUT.firstTick < 0) { OUT.firstTick = SIM.T.tick; OUT.firstAt = { ...player.location }; }
      OUT.lastTick = SIM.T.tick;
    },
  };
  const OUT = { sc: sc.name, key: sc.key, mode: sc.mode, tiles: 0, firstTick: -1, lastTick: -1, forcedMax: 0, forcedTotal: 0, particles: 0, fade: 0, msgs: [] };

  const { TILES } = await import(S + "data/tiles.gen.js");
  for (const [id, t] of Object.entries(TILES)) for (const st of t.steps) for (const [tid, ox, oz] of st) tileSize.set(tid, [Math.min(32, t.size[0] - ox), t.size[1], Math.min(32, t.size[2] - oz)]);
  const { WGEN } = await import(S + "data/wgen.gen.js");
  const { STRUCTURES } = await import(S + "data/structures.gen.js");
  const { WORLD } = await import(S + "data/arenas.gen.js");
  const { TEMPEST } = await import(S + "data/tempest.gen.js");
  for (const [k, d] of Object.entries(WGEN)) if (!TILES[d.id]) tileSize.set(d.id, d.size);
  for (const t of TEMPEST.tiles) tileSize.set(t.id, [t.sx, t.sy, t.sz]);
  const cfg = await import(S + "config.js");
  if (sc.cfg) Object.assign(cfg.WORLDGEN, sc.cfg);

  // ---- caixa (pegada) do alvo, para medir distâncias
  let box = null;
  const edgeDist = () => box ? Math.hypot(Math.max(0, box.x0 - player.location.x, player.location.x - box.x1), Math.max(0, box.z0 - player.location.z, player.location.z - box.z1)) : NaN;
  const centerDist = () => box ? Math.hypot((box.x0 + box.x1) / 2 - player.location.x, (box.z0 + box.z1) / 2 - player.location.z) : NaN;
  let steer = null;
  const speed = sc.v / 20;
  const tick = () => {
    VMS += 50;
    const t0 = VMS;
    const d = steer ? { x: steer.x - player.location.x, z: steer.z - player.location.z } : { x: 100, z: 0 }, n = Math.hypot(d.x, d.z);
    if (sc.mode !== "near" && n > 2) { player.vel = { x: d.x / n * speed, y: 0, z: d.z / n * speed }; player.location.x += player.vel.x; player.location.z += player.vel.z; }
    else player.vel = { x: 0, y: 0, z: 0 };
    SIM.step(1);
    const e = tl(); e.ms += VMS - t0;
  };
  let doneAt = null, res = null;
  const finish = (r) => { if (doneAt) return; res = r; doneAt = { tick: SIM.T.tick, edge: edgeDist(), center: centerDist() }; };

  if (sc.kind === "wg" || sc.kind === "world") {
    const wg = await import(S + "systems/worldgen.js");
    const pl = await import(S + "systems/placer.js");
    if (sc.kind === "wg" && !sc.all) { for (const k of Object.keys(WGEN)) if (k !== sc.key) delete WGEN[k]; WGEN[sc.key].rare = false; }
    const st = sc.kind === "world" ? await import(S + "systems/structures.js") : null;
    if (st) for (const k of Object.keys(STRUCTURES)) if (k !== sc.key) delete STRUCTURES[k];
    const size = sc.kind === "wg" ? WGEN[sc.key].size : WORLD[sc.key].size;
    if (sc.mode === "near") {
      // !gerar: à frente do jogador parado, como systems/structcmd.js
      const a = { x: Math.floor(player.location.x + size[0] / 2 + 6), y: 64, z: Math.floor(player.location.z) };
      box = { x0: a.x - (size[0] >> 1), x1: a.x - (size[0] >> 1) + size[0], z0: a.z - (size[2] >> 1), z1: a.z - (size[2] >> 1) + size[2] };
      OUT.callTick = SIM.T.tick;
      if (sc.kind === "wg") wg.placeWgen(DIM, sc.key, a, (r) => finish(r));
      else st.placeStructure(DIM, { x: box.x0, y: 63, z: box.z0 }, sc.key, () => finish({ ok: true }));
      for (let i = 0; i < 600 && !doneAt; i++) tick();
    } else {
      // exploração: o sistema decide sozinho (intervalos reais); quando a 1ª peça é colocada, o jogador passa a andar até ela
      if (sc.kind === "wg") wg.startWorldgen(); else st.startStructures();
      let firstSeen = false;
      for (let i = 0; i < sc.maxTicks && !doneAt; i++) {
        tick();
        if (!firstSeen && OUT.firstTick >= 0) {
          firstSeen = true;
          // pegada real: menor x/z das peças colocadas neste tick + tamanho
          const xs = placed.map((b) => b.x), zs = placed.map((b) => b.z);
          // o canto mínimo da estrutura é o mínimo das peças só quando a peça (0,0) já saiu; usa o centro registrado no fim
          box = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.min(...xs) + size[0], z1: Math.min(...zs) + size[2] };
          OUT.start = { tick: SIM.T.tick, edge: edgeDist(), center: centerDist() };
        }
        if (firstSeen) {
          const rec = sc.kind === "wg" ? wg.results.get(sc.key) : null;
          if (rec && rec.ok) {
            box = { x0: rec.at.x, z0: rec.at.z, x1: rec.at.x + size[0], z1: rec.at.z + size[2] };
            steer = { x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2 };
            finish(rec);
          }
          if (sc.kind === "world" && placed.length >= tilesOfWorld(TILES, WORLD[sc.key].id)) {
            const xs = placed.map((b) => b.x), zs = placed.map((b) => b.z);
            box = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.min(...xs) + size[0], z1: Math.min(...zs) + size[2] };
            finish({ ok: true });
          }
          if (!steer && box) steer = { x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2 };
          if (sc.sudden && !OUT.jumped && !doneAt) {   // chegada repentina: teleporta para 24 blocos da borda logo depois da 1ª peça
            OUT.jumped = SIM.T.tick; player.location.x = box.x0 - 24; player.location.z = (box.z0 + box.z1) / 2;
          }
        }
      }
      if (OUT.start && doneAt) {   // recalcula a distância do início com a caixa certa (a 1ª peça pode não ser a do canto)
        OUT.start.center = Math.hypot((box.x0 + box.x1) / 2 - OUT.firstAt.x, (box.z0 + box.z1) / 2 - OUT.firstAt.z);
        OUT.start.edge = Math.hypot(Math.max(0, box.x0 - OUT.firstAt.x, OUT.firstAt.x - box.x1), Math.max(0, box.z0 - OUT.firstAt.z, OUT.firstAt.z - box.z1));
      }
    }
    OUT.placerStats = { ...pl.placerStats };
  } else if (sc.kind === "tempest") {
    const cx = sc.x0 + sc.cityAt, cz = sc.z0;
    world.setDynamicProperty("etheria:tempest", JSON.stringify({ x: cx, y: 64, z: cz, done: {}, npcs: {}, ann: 1, lazy: 1 }));
    const tp = await import(S + "systems/tempest.js");
    const WIN = { x0: -128, x1: 64, z0: -128, z1: 64 };
    box = { x0: cx + WIN.x0, x1: cx + WIN.x1, z0: cz + WIN.z0, z1: cz + WIN.z1 };
    steer = { x: cx - 32, z: cz - 32 };
    tp.startTempest();
    for (let i = 0; i < sc.maxTicks && !doneAt; i++) {
      tick();
      if (OUT.firstTick >= 0 && !OUT.start) OUT.start = { tick: SIM.T.tick, edge: edgeDist(), center: centerDist() };
      const inf = tp.tempestInfo(); if (inf && inf.done >= inf.total) finish({ ok: true });
    }
  }
  // pico por tick (só ticks com colocação)
  let pk = { ms: 0, tiles: 0, cells: 0 }, msAll = 0;
  for (const e of tickLog.values()) { msAll = Math.max(msAll, e.ms); if (e.tiles) { pk.ms = Math.max(pk.ms, e.ms); pk.tiles = Math.max(pk.tiles, e.tiles); pk.cells = Math.max(pk.cells, e.cells); } }
  OUT.peak = pk; OUT.peakAnyTickMs = msAll;
  OUT.done = doneAt; OUT.ok = !!res?.ok; OUT.err = res?.err;
  OUT.buildTicks = OUT.firstTick >= 0 && OUT.lastTick >= 0 ? OUT.lastTick - OUT.firstTick + 1 : null;
  OUT.placeTicks = [...tickLog.values()].filter((e) => e.tiles).length;
  OUT.msgs = OUT.msgs.slice(0, 3);
  Date.now = realNow;
  process.stdout.write("@@" + JSON.stringify(OUT) + "\n");
  process.exit(0);
}
function tilesOfWorld(TILES, id) { return TILES[id] ? TILES[id].steps.reduce((n, s) => n + s.length, 0) : 1; }

// ------------------------------------------------------------------------------------------------ matriz (processo pai)
const LARGE_WG = ["milim_reino", "luminus_reino", "lagarto_reino", "veldora_caverna", "guy_dominio", "ninho_taratect", "ogros_vila", "ogros_guerra", "ogros_ruinas", "goblin_acampamento"];
const LARGE_WORLD = ["orc_disaster_temple", "night_rose", "shizhu_school"];
function run(sc) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--one", JSON.stringify(sc)], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 300000 });
  const line = (r.stdout || "").split("\n").find((l) => l.startsWith("@@"));
  if (!line) return { sc: sc.name, key: sc.key, crash: (r.stderr || r.stdout || "").split("\n").filter(Boolean).slice(-4).join(" | ") };
  return JSON.parse(line.slice(2));
}
const f0 = (v) => (v === null || v === undefined || Number.isNaN(v)) ? "  -" : String(Math.round(v)).padStart(4);
function matrix(scripts, label) {
  const rows = [], add = (r) => { rows.push(r); return r; };
  const base = { scripts, x0: 5000, z0: 300, gen: 60, maxTicks: 24000 };
  const fmt = (r) => r.crash ? `  ${r.key.padEnd(20)} ERRO ${r.crash}` :
    `  ${String(r.key).padEnd(20)} ${r.done ? "ok " : "NÃO"} início borda ${f0(r.start?.edge)} | completa: borda ${f0(r.done?.edge)} centro ${f0(r.done?.center)} | ${String(r.buildTicks ?? "-").padStart(3)} ticks, pico ${(r.peak?.ms ?? 0).toFixed(1).padStart(6)} ms/tick, ${r.peak?.tiles ?? 0} ladr./tick | força ${r.forcedTotal} chunks`;
  const out = [];
  const CN = { 0.25: "celular (est. 0,25 ms/1000 posições)", 0.03: "PC (est. 0,03 ms/1000)" };
  for (const [cost, R, v] of [[0.25, 8, 5], [0.25, 8, 10], [0.25, 12, 10], [0.03, 12, 10]]) {
    out.push(`\n[${label}] aproximação a ${v} blocos/s · carregado ${R} chunks em volta · ${CN[cost]}`);
    for (const key of LARGE_WG) { const r = add(run({ ...base, name: "aprox", kind: "wg", key, mode: "far", R, v, cost, ground: /lagarto/.test(key) ? "minecraft:mud" : undefined })); out.push(fmt(r)); }
    for (const key of LARGE_WORLD) { const r = add(run({ ...base, name: "aprox", kind: "world", key, mode: "far", R, v, cost })); out.push(fmt(r)); }
    const t = add(run({ ...base, name: "tempest", kind: "tempest", key: "tempest", mode: "far", R, v, cost, cityAt: 900 })); out.push(fmt(t));
  }
  out.push(`\n[${label}] PERTO (!gerar à frente, jogador parado) · celular (est.)`);
  for (const key of ["milim_reino", "lagarto_reino", "ogros_vila"]) {
    const r = add(run({ ...base, name: "near", kind: "wg", key, mode: "near", R: 8, v: 0, cost: 0.25, ground: /lagarto/.test(key) ? "minecraft:mud" : undefined }));
    out.push(r.crash ? `  ${key} ERRO ${r.crash}` : `  ${key.padEnd(20)} ${r.done ? "ok" : "NÃO"} em ${r.done ? r.done.tick - (r.callTick ?? 0) : "-"} ticks; ladrilhos em ${r.placeTicks} tick(s) (pico ${r.peak.tiles}/tick, ${r.peak.ms.toFixed(0)} ms) · clarão ${r.fade} · fumaça ${r.particles}`);
  }
  out.push(`\n[${label}] CHEGADA REPENTINA (teleporte a 24 blocos depois da 1ª peça) · celular (est.) · 12 chunks`);
  for (const key of ["milim_reino", "guy_dominio"]) {
    const r = add(run({ ...base, name: "sudden", kind: "wg", key, mode: "far", R: 12, v: 5, cost: 0.25, sudden: true }));
    out.push(r.crash ? `  ${key} ERRO ${r.crash}` : `  ${key.padEnd(20)} ${r.done ? "ok" : "NÃO"} · ladrilhos em ${r.placeTicks} tick(s), pico ${r.peak.tiles}/tick (${r.peak.ms.toFixed(0)} ms) · clarão ${r.fade}`);
  }
  out.push(`\n[${label}] VOO RÁPIDO (20 blocos/s, élitros) · celular (est.)`);
  for (const R of [12, 16]) for (const key of ["milim_reino", "guy_dominio"]) {
    const r = add(run({ ...base, name: "voo", kind: "wg", key, mode: "far", R, v: 20, cost: 0.25, maxTicks: 30000 }));
    out.push(`  R=${R} ` + fmt(r).trim());
  }
  return { rows, text: out.join("\n") };
}

if (argv[0] === "--one") await one(JSON.parse(argv[1]));
else {
  const now = matrix(join(ROOT, "LegacyOfEtheria_BP/scripts"), "DEPOIS");
  let text = now.text;
  const rev = arg("--before");
  if (rev) {
    const dir = mkdtempSync(join(tmpdir(), "etheria-before-"));
    execSync(`git -C "${ROOT}" archive ${rev} LegacyOfEtheria_BP/scripts | tar -x -C "${dir}"`);
    const old = matrix(join(dir, "LegacyOfEtheria_BP/scripts"), `ANTES ${rev}`);
    text = old.text + "\n" + text;
  }
  console.log(text);
  const save = arg("--save");
  if (save) { mkdirSync(dirname(save), { recursive: true }); writeFileSync(save, text + "\n"); }
  const bad = now.rows.filter((r) => r.crash);
  process.exit(bad.length ? 1 : 0);
}
