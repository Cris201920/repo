// tools/sim/lairsim.mjs - SIMULAÇÃO do ALTAR DE INVOCAÇÃO (arena colocada perto do jogador) e da GERAÇÃO AO ABRIR O MUNDO (covis dos chefes).
// Mundo de VOXELS por chunk; os arquivos .mcstructure REAIS do pacote são lidos e colocados (structure_void não toca o terreno); fill é
// executado de verdade (limite 32768); chunk fora do alcance do jogador ou de um tickingarea pronto não lê nem escreve.
//   altar:   para cada terreno e chefe, invoca pelo caminho do jogo e mede: buraco em volta (chão natural arrancado fora do contorno), vão sob o
//            piso, jogador dentro da pegada, construção de jogador sobrescrita, chefe preso em bloco ou fora da arena.
//   homes:   os 76 chefes, um a um, nascendo na própria construção (rodízio, prazo, espaço do corpo) e a arena do Altar das 14 casas novas.
//   genesis: abre um mundo novo (relevo com mar, morro, floresta e bases de jogador), deixa rodar com REINÍCIO no meio e confere os 43 covis.
// NÃO é o jogo: custo de place, tempo de gerar chunk e alcance do celular são estimativas (parâmetros).
// Uso: node tools/sim/lairsim.mjs [altar|genesis|homes|all] [--bp <pasta BP>] [--quick]
import { register } from "node:module";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { availableParallelism } from "node:os";
import { spawn } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url)), ROOT = join(here, "../..");
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BPDIR = arg("--bp", join(ROOT, "LegacyOfEtheria_BP"));
const LAIR0 = JSON.parse(readFileSync(join(BPDIR, "scripts/data/lairs.gen.js"), "utf8").split("export const LAIRS = ")[1].split(";\nexport")[0]), NLAIR = Object.keys(LAIR0).length;
const ENT = new Set(readdirSync(join(BPDIR, "entities")).filter((f) => f.endsWith(".json")).map((f) => /"identifier"\s*:\s*"([^"]+)"/.exec(readFileSync(join(BPDIR, "entities", f), "utf8"))?.[1]));
const BLOCKS = new Set(JSON.parse(readFileSync(join(ROOT, "tools/mojang-blocks-1.21.80.json"), "utf8")).data_items.map((b) => b.name));

// ------------------------------------------------------------------ leitor de .mcstructure (NBT little-endian)
export function readStruct(file) {
  const b = readFileSync(file); let p = 0;
  const str = () => { const n = b.readUInt16LE(p); p += 2; const s = b.toString("utf8", p, p + n); p += n; return s; };
  const pay = (t) => {
    if (t === 1) return b.readInt8(p++); if (t === 2) { p += 2; return b.readInt16LE(p - 2); } if (t === 3) { p += 4; return b.readInt32LE(p - 4); }
    if (t === 4) { p += 8; return b.readBigInt64LE(p - 8); } if (t === 5) { p += 4; return b.readFloatLE(p - 4); } if (t === 6) { p += 8; return b.readDoubleLE(p - 8); }
    if (t === 8) return str();
    if (t === 9) { const e = b[p++], n = b.readInt32LE(p); p += 4; if (e === 3) { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = b.readInt32LE(p + i * 4); p += n * 4; return a; } const o = []; for (let i = 0; i < n; i++) o.push(pay(e)); return o; }
    if (t === 10) { const o = {}; for (;;) { const e = b[p++]; if (!e) return o; const k = str(); o[k] = pay(e); } }
    throw new Error("nbt " + t);
  };
  p = 1; str(); const r = pay(10);
  return { size: [...r.size], idx: r.structure.block_indices[0], names: r.structure.palette.default.block_palette.map((q) => q.name) };
}

// ------------------------------------------------------------------ mundo
const hash = (x, z, s = 0) => { let h = (x * 374761393 + z * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (t) => t * t * (3 - 2 * t);
const noise = (x, z, s) => { const x0 = Math.floor(x), z0 = Math.floor(z), u = smooth(x - x0), v = smooth(z - z0), a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s); return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v; };
export function terrain(kind) {
  const T = { wl: -999, trees: () => 0, base: null };
  if (kind === "plano") T.h = () => 64;
  if (kind === "colinas") T.h = (a, b) => Math.round(66 + 4 * Math.sin(a / 11) + 3 * Math.cos(b / 9) + 2 * Math.sin((a + b) / 7));
  if (kind === "morro") T.h = (a, b) => Math.round(64 + 30 * Math.exp(-(((a - 46) ** 2 + (b + 10) ** 2) / (2 * 24 ** 2))));
  if (kind === "lago") { T.h = (a, b) => (Math.hypot(a - 40, b) < 34 ? 54 : 64); T.wl = 62; }
  if (kind === "floresta") { T.h = (a, b) => Math.round(65 + 2 * Math.sin(a / 8) * Math.cos(b / 10)); T.trees = () => 0.03; }
  if (kind === "vila") { T.h = () => 64; T.base = [[18, -10, 34, 6], [-40, 20, -26, 33], [6, 30, 20, 44]]; }   // casas do jogador
  if (kind === "mar") { T.h = () => 40; T.wl = 62; }
  if (kind === "cidade") { T.h = () => 64; T.base = [[-400, -400, 400, 400]]; }   // tudo construído
  if (kind === "mundo") {   // relevo completo: mar, planície, morros, serra, floresta em manchas
    T.wl = 62;
    T.h = (a, b) => { const c = noise(a / 420, b / 420, 1), m = noise(a / 210, b / 210, 2), d = noise(a / 46, b / 46, 3); return Math.round(50 + 26 * Math.min(1, c * 1.6) + (m > 0.62 ? (m - 0.62) * 150 : 0) + (d - 0.5) * 6); };
    T.trees = (a, b) => (noise(a / 160, b / 160, 5) > 0.55 ? 0.03 : 0.002);
    T.base = [[20, 20, 44, 40], [-60, -20, -40, 4], [360, 300, 384, 330], [-420, 120, -396, 140]];
  }
  return T;
}
const PAL = ["minecraft:air"], PID = new Map([["minecraft:air", 0]]);
const pid = (n) => { let i = PID.get(n); if (i === undefined) { i = PAL.length; PAL.push(n); PID.set(n, i); } return i; };
const [AIR, GRASS, DIRT, STONE, SAND, WATER, LOG, LEAF, PLANK] = ["air", "grass_block", "dirt", "stone", "sand", "water", "oak_log", "oak_leaves", "oak_planks"].map((n) => pid("minecraft:" + n));
const Y0 = -64, YN = 384;
/** arena de referência: a original ou, no pacote final (onde as grandes só vão em ladrilhos), montada a partir dos ladrilhos que o jogador recebe */
export function refStruct(bp, id) {
  const f = join(bp, "structures", ...id.split(":")) + ".mcstructure"; if (existsSync(f)) return readStruct(f);
  const T = JSON.parse(readFileSync(join(bp, "scripts/data/tiles.gen.js"), "utf8").split("export const TILES = ")[1].split(/;\r?\n|;$/)[0])[id], [sx, sy, sz] = T.size, idx = new Int32Array(sx * sy * sz).fill(-1), names = [];
  for (const st of T.steps) for (const [tid, ox, oz] of st) {
    const q = readStruct(join(bp, "structures", ...tid.split(":")) + ".mcstructure"), [a, b, c] = q.size, m = q.names.map((n) => { let i = names.indexOf(n); return i < 0 ? names.push(n) - 1 : i; });
    for (let x = 0, k = 0; x < a; x++) for (let y = 0; y < b; y++) for (let z = 0; z < c; z++, k++) if (q.idx[k] >= 0) idx[(x + ox) * sy * sz + y * sz + z + oz] = m[q.idx[k]];
  }
  return { size: T.size, idx, names };
}
export class World {
  constructor(T) { this.T = T; this.ch = new Map(); this.inv = new Map(); }
  nat(cx, cz) {
    const v = new Uint16Array(256 * YN), top = new Int16Array(256), T = this.T;
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const x = cx * 16 + i, z = cz * 16 + j, h = T.h(x, z), o = (i * 16 + j) * YN;
      v.fill(STONE, o, o + h - 3 - Y0); v.fill(DIRT, o + h - 3 - Y0, o + h - Y0); v[o + h - Y0] = h < T.wl ? SAND : GRASS;
      if (h < T.wl) v.fill(WATER, o + h + 1 - Y0, o + T.wl + 1 - Y0);
      if (T.base) for (const [x0, z0, x1, z1] of T.base) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) { const e = x === x0 || x === x1 || z === z0 || z === z1; v[o + h - Y0] = PLANK; if (e) v.fill(PLANK, o + h + 1 - Y0, o + h + 5 - Y0); v[o + h + 5 - Y0] = PLANK; }
    }
    for (let i = -2; i < 18; i++) for (let j = -2; j < 18; j++) {   // árvores (tronco 5 + copa), inclusive as que nascem no chunk vizinho
      const x = cx * 16 + i, z = cz * 16 + j; if (hash(x, z, 9) >= T.trees(x, z)) continue;
      const h = T.h(x, z); if (h < T.wl || (T.base ?? []).some(([a, b, c, d]) => x >= a - 3 && x <= c + 3 && z >= b - 3 && z <= d + 3)) continue;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let y = 1; y <= 7; y++) {
        const t = !a && !b && y <= 5 ? LOG : (y === 5 || y === 4) && (a || b) ? LEAF : y >= 6 && Math.abs(a) + Math.abs(b) <= 8 - y ? LEAF : 0; if (!t) continue;
        const q = i + a, r = j + b; if (q < 0 || r < 0 || q > 15 || r > 15) continue; const k = (q * 16 + r) * YN + h + y - Y0; if (v[k] === AIR) v[k] = t;
      }
    }
    for (let c = 0; c < 256; c++) { let y = 200; while (y > 0 && v[c * YN + y] === AIR) y--; top[c] = y; }
    return { v, top };
  }
  c(cx, cz) { const k = cx * 65536 + cz; let c = this.ch.get(k); if (!c) { c = this.nat(cx, cz); this.ch.set(k, c); } return c; }
  get(x, y, z) { if (y < Y0 || y >= Y0 + YN) return AIR; return this.c(x >> 4, z >> 4).v[((x & 15) * 16 + (z & 15)) * YN + y - Y0]; }
  set(x, y, z, t) { if (y < Y0 || y >= Y0 + YN) return; const c = this.c(x >> 4, z >> 4), k = (x & 15) * 16 + (z & 15); c.v[k * YN + y - Y0] = t; if (t !== AIR && y - Y0 > c.top[k]) c.top[k] = y - Y0; }
  top(x, z) { const c = this.c(x >> 4, z >> 4), k = (x & 15) * 16 + (z & 15); let y = c.top[k]; while (y > 0 && c.v[k * YN + y] === AIR) y--; c.top[k] = y; return y + Y0; }
}

// ------------------------------------------------------------------ jogo falso em cima do mundo
export async function setup(sc) {
  const srv = pathToFileURL(join(here, "node_modules/@minecraft/server/index.js")).href, ui = pathToFileURL(join(here, "node_modules/@minecraft/server-ui/index.js")).href;
  register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, n) { if (s === "@minecraft/server") return n(${JSON.stringify(srv)}, c); if (s === "@minecraft/server-ui") return n(${JSON.stringify(ui)}, c); return n(s, c); }`));
  const { SIM, world } = await import(srv);
  const W = new World(terrain(sc.terrain)), forced = new Map(), ents = [], OUT = { errs: [], says: [], fills: 0, fillCells: 0, places: 0, cells: 0, forcedMax: 0, badBlock: new Set() };
  let VMS = 1.7e12; Date.now = () => Math.floor(VMS); SIM.beat = () => { VMS += 50; };
  const pl = { location: { x: 0.5, y: W.top(0, 0) + 1, z: 0.5 }, view: { x: 1, y: 0, z: 0 } }, R = sc.R ?? 5, GEN = sc.gen ?? 60;
  const loaded = (cx, cz) => { const a = Math.floor(pl.location.x / 16), b = Math.floor(pl.location.z / 16); if (!sc.away && (cx - a) ** 2 + (cz - b) ** 2 <= R * R) return true; for (const f of forced.values()) if (SIM.T.tick >= f.ready && cx >= f.c0 && cx <= f.c1 && cz >= f.d0 && cz <= f.d1) return true; return false; };
  const isL = (x, z) => loaded(Math.floor(x / 16), Math.floor(z / 16));
  const block = (x, y, z) => { const t = PAL[W.get(x, y, z)]; return { typeId: t, location: { x, y, z }, x, y, z, isAir: t === "minecraft:air", isLiquid: /:(water|lava)$/.test(t), isSolid: !/:(air|water|lava|web)$/.test(t), isValid: true, hasTag: () => false, setPermutation() {}, setType(n) { W.set(x, y, z, pid(n)); },
    getComponent: (n) => (/inventory/.test(n) && t === "minecraft:chest" ? { container: { size: 27, addItem: (i) => { const k = `${x},${y},${z}`; W.inv.set(k, (W.inv.get(k) ?? 0) + 1); return undefined; } } } : undefined) }; };
  const files = new Map(), S = (id) => { if (!files.has(id)) { const [ns, n] = id.split(":"), f = join(sc.bp, "structures", ns, n + ".mcstructure"); files.set(id, existsSync(f) ? readStruct(f) : null); if (files.size > 80) files.delete(files.keys().next().value); } return files.get(id); };
  const dims = {};
  const mkDim = (id) => new Proxy({
    id, heightRange: { min: -64, max: 320 },
    getBlock({ x, y, z }) { VMS += 0.0015; x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); if (!isL(x, z)) return undefined; return block(x, y, z); },
    getTopmostBlock({ x, z }) { VMS += 0.003; x = Math.floor(x); z = Math.floor(z); if (!isL(x, z)) throw new Error("LocationInUnloadedChunkError"); return block(x, W.top(x, z), z); },
    getTopmostBlockHeight({ x, z }) { return this.getTopmostBlock({ x, z }).location.y; },
    isChunkLoaded: ({ x, z }) => isL(x, z),
    runCommand(c) {
      let m = c.match(/^fill (-?\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (\S+)(?: (\S+)(?: (\S+))?)?$/);
      if (m) {
        const [x1, y1, z1, x2, y2, z2] = m.slice(1, 7).map(Number), n = m[7].includes(":") ? m[7] : "minecraft:" + m[7], vol = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) * (Math.abs(z2 - z1) + 1);
        if (!BLOCKS.has(n)) { OUT.badBlock.add(n); throw new Error("bloco " + n); } if (vol > 32768) { OUT.errs.push("fill>32768 " + c); throw new Error("fill"); }
        const [ax, bx, ay, by, az, bz] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2), Math.min(z1, z2), Math.max(z1, z2)];
        for (let x = ax; x <= bx; x += 16) for (let z = az; z <= bz; z += 16) if (!isL(x, z) || !isL(bx, bz)) throw new Error("fill em chunk descarregado");
        const t = pid(n), keep = m[8] === "keep", only = m[8] === "replace" && m[9] ? pid(m[9].includes(":") ? m[9] : "minecraft:" + m[9]) : -1; let k = 0;
        for (let x = ax; x <= bx; x++) for (let z = az; z <= bz; z++) for (let y = ay; y <= by; y++) { const o = W.get(x, y, z); if ((keep && o !== AIR) || (only >= 0 && o !== only) || o === t) continue; W.set(x, y, z, t); k++; }
        OUT.fills++; OUT.fillCells += vol; VMS += vol * 0.0002; if (!k) throw new Error("nada preenchido"); return { successCount: 1 };
      }
      m = c.match(/^tickingarea add (-?\d+) -?\d+ (-?\d+) (-?\d+) -?\d+ (-?\d+) (\S+)/);
      if (m) {
        const [a, b, e, f] = m.slice(1, 5).map(Number), g = { c0: Math.floor(a / 16), d0: Math.floor(b / 16), c1: Math.floor(e / 16), d1: Math.floor(f / 16) }, n = (g.c1 - g.c0 + 1) * (g.d1 - g.d0 + 1);
        if (n > 100 || (forced.size >= 10 && !forced.has(m[5]))) throw new Error("tickingarea"); let fresh = false; for (let i = g.c0; i <= g.c1 && !fresh; i++) for (let j = g.d0; j <= g.d1; j++) if (!loaded(i, j)) { fresh = true; break; }
        forced.set(m[5], { ...g, ready: SIM.T.tick + (fresh ? GEN : 1) }); OUT.forcedMax = Math.max(OUT.forcedMax, [...forced.values()].reduce((s, q) => s + (q.c1 - q.c0 + 1) * (q.d1 - q.d0 + 1), 0)); return { successCount: 1 };
      }
      m = c.match(/^tickingarea remove (\S+)/); if (m) { forced.delete(m[1]); return { successCount: 1 }; }
      if (/^loot /.test(c)) return { successCount: 1 }; return { successCount: 0 };
    },
    spawnEntity(t, pos) {
      if (!isL(pos.x, pos.z)) throw new Error("LocationInUnloadedChunkError");
      if (String(t).startsWith("etheria:") && !ENT.has(String(t))) { OUT.errs.push("entidade inexistente " + t); throw new Error("entidade inexistente " + t); }
      const e = { typeId: String(t), id: "e" + ents.length, location: { ...pos }, tags: new Set(), isValid: true, dimension: dims[id], events: [], addTag(k) { this.tags.add(k); return true; }, removeTag(k) { return this.tags.delete(k); }, hasTag(k) { return this.tags.has(k); }, getTags() { return [...this.tags]; }, remove() { this.isValid = false; }, triggerEvent(k) { this.events.push(k); }, teleport(l) { this.location = { ...l }; return true; }, getComponent: () => undefined, getDynamicProperty: () => undefined, setDynamicProperty() {}, nameTag: "", runCommand: () => ({ successCount: 0 }), setProperty() {}, getProperty: () => undefined, addEffect() {}, getEffects: () => [] };
      ents.push(e); return e;
    },
    getEntities(q = {}) { return ents.filter((e) => e.isValid && isL(e.location.x, e.location.z) && (!q.type || e.typeId === q.type) && (!q.tags || q.tags.every((k) => e.tags.has(k))) && (!q.location || Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= (q.maxDistance ?? 1e9))); },
    getPlayers(q = {}) { return SIM.players.filter((p) => p.dimension.id === id && (!q.location || Math.hypot(p.location.x - q.location.x, p.location.z - q.location.z) <= (q.maxDistance ?? 1e9))); },
    spawnParticle() {}, playSound() {},
  }, { get: (t, k) => (k in t ? t[k] : undefined) });
  const store = sc.props ?? new Map(), pstore = new Map(), tags = new Set(sc.tags ?? []);
  const P = new Proxy({ id: "p1", name: "Sim", typeId: "minecraft:player", get location() { return { ...pl.location }; }, get dimension() { return dims[pl.dim ?? "minecraft:overworld"]; }, isValid: true, getVelocity: () => ({ x: 0, y: 0, z: 0 }), getViewDirection: () => ({ ...pl.view }), getRotation: () => ({ x: 0, y: 0 }), sendMessage(m) { OUT.says.push(String(typeof m === "string" ? m : JSON.stringify(m)).replace(/§./g, "")); },
    onScreenDisplay: { setTitle() {}, setActionBar(t) { OUT.bar = String(t); }, updateSubtitle() {} }, camera: { fade() {} }, playSound() {}, runCommand: () => ({ successCount: 0 }), hasTag: (t) => tags.has(t), addTag: (t) => !!tags.add(t), removeTag: (t) => tags.delete(t), getTags: () => [...tags], getComponent: () => undefined, getDynamicProperty: (k) => pstore.get(k), setDynamicProperty: (k, v) => pstore.set(k, v), getDynamicPropertyIds: () => [...pstore.keys()], teleport(l) { pl.location = { x: l.x, y: l.y, z: l.z }; }, addEffect() {}, getEffects: () => [], getGameMode: () => "survival" }, { get: (t, k) => (k in t ? t[k] : undefined) });
  SIM.players.push(P); let absT = 0;
  for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) dims[d] = mkDim(d);
  world.getDimension = (d) => dims[d.includes(":") ? d : "minecraft:" + d]; world.getDefaultSpawnLocation = () => ({ x: 0, y: 64, z: 0 }); world.setDefaultSpawnLocation = () => {}; world.getAbsoluteTime = () => absT + SIM.T.tick;
  world.getDynamicProperty = (k) => store.get(k); world.setDynamicProperty = (k, v) => { if (typeof v === "string" && v.length > 32767) OUT.errs.push(`propriedade ${k} com ${v.length} caracteres`); v === undefined ? store.delete(k) : store.set(k, v); };
  world.structureManager = { get(id) { const s = S(id); return s ? { id, size: { x: s.size[0], y: s.size[1], z: s.size[2] } } : undefined; },
    place(id, dim, o) {
      const s = S(id); if (!s) throw new Error("estrutura ausente " + id); const [sx, sy, sz] = s.size;
      for (let x = o.x; x < o.x + sx + 15; x += 16) for (let z = o.z; z < o.z + sz + 15; z += 16) if (!isL(Math.min(x, o.x + sx - 1), Math.min(z, o.z + sz - 1))) throw new Error("LocationInUnloadedChunkError");
      const lut = s.names.map(pid); let k = 0; for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++, k++) { const i = s.idx[k]; if (i >= 0) W.set(o.x + x, o.y + y, o.z + z, lut[i]); }
      OUT.places++; OUT.cells += sx * sy * sz; VMS += sx * sy * sz * (sc.cost ?? 0.03) / 1000;
    } };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { SIM.beat(); const t = VMS; SIM.step(1); const ms = VMS - t; OUT.maxMs = Math.max(OUT.maxMs ?? 0, ms); } };
  return { SIM, world, W, P, pl, dims, ents, forced, OUT, step, store, tags, PAL, block, setLag: (v) => { SIM.beat = () => { VMS += v; }; } };
}

// ------------------------------------------------------------------ cenário: altar
async function altar(sc) {
  const g = await setup(sc), imp = (f) => import(pathToFileURL(join(sc.bp, "scripts", f)).href);
  const { getData } = await imp("core/db.js"), d = getData(g.P); d.level = 99; d.coins = 1e7;
  const A = await imp("systems/arenas.js"), KEYB = A.keyOfBoss(sc.boss), reg = A.ARENAS[KEYB], spawnY = g.pl.location.y;
  const W0 = new World(g.W.T);   // terreno original, para comparar
  if (sc.via === "sigilo") { const { BOSSES } = await imp("data/bosses.js").catch(() => ({})); const b = Object.values(BOSSES).find((q) => q.key === sc.boss); (await imp("systems/bosses.js")).useSigil(g.P, b.sigil); }
  else { const m = await imp("systems/bossspawn.js"); if (m.summonBoss) m.summonBoss(g.P, sc.boss, (q) => { ret = q; }); else m.summonRoaming(g.P, reg.entity); }
  g.step(900);
  const r = A.results.get(KEYB) ?? {}, e = g.ents.find((q) => q.typeId.endsWith(reg.entity) || q.typeId === "etheria:" + sc.boss), O = r.at, [sx, sy, sz] = reg.size, res = { ok: !!r.ok, reused: !!r.reused, boss: !!e, says: g.OUT.says.slice(-3), errs: g.OUT.errs, ret };
  if (e) {
    const x = Math.floor(e.location.x), y = Math.floor(e.location.y), z = Math.floor(e.location.z); res.stuck = PAL[g.W.get(x, y, z)] !== "minecraft:air" || PAL[g.W.get(x, y + 1, z)] !== "minecraft:air"; res.dist = Math.round(Math.hypot(e.location.x - 0.5, e.location.z - 0.5));
    let g0 = y; while (g0 > -64 && PAL[g.W.get(x, g0 - 1, z)] === "minecraft:air") g0--; res.bossDrop = y - g0;
    if (O && res.ok) res.inArena = x >= O.x && x < O.x + sx && z >= O.z && z < O.z + sz;
  }
  if (O && res.ok) {
    const st = refStruct(sc.bp, reg.id), at = (x, y, z) => st.idx[x * sy * sz + y * sz + z], solid = (x, y, z) => { const i = at(x, y, z); return i >= 0 && st.names[i] !== "minecraft:air"; };
    let hole = 0, gap = 0, gapMax = 0, art = 0, buried = 0, cols = 0;
    for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) {
      const X = O.x + x, Z = O.z + z, h = W0.T.h(X, Z), inside = solid(x, reg.floor, z) || solid(x, 0, z);
      if (!inside) { if (h >= O.y && PAL[g.W.get(X, Math.min(h, O.y + reg.floor), Z)] === "minecraft:air") hole++; continue; }   // fora do contorno o chão tem de continuar lá
      cols++; let q = O.y - 1, k = 0; while (q > h && /air|water/.test(PAL[g.W.get(X, q, Z)])) { q--; k++; } if (k) { gap++; gapMax = Math.max(gapMax, k); }
      for (let y = 1; y <= 3; y++) { const i = at(x, reg.floor + y, z); if (i >= 0 && st.names[i] === "minecraft:air" && PAL[g.W.get(X, O.y + reg.floor + y, Z)] !== "minecraft:air") buried++; }
    }
    if (W0.T.base) for (const [a, b, c, dd] of W0.T.base) for (let X = a; X <= c; X++) for (let Z = b; Z <= dd; Z++) for (let y = 0; y <= 5; y++) { const h = W0.T.h(X, Z); if (W0.get(X, h + y, Z) === PLANK && g.W.get(X, h + y, Z) !== PLANK) art++; }
    const px = Math.floor(g.pl.location.x) - O.x, pz = Math.floor(g.pl.location.z) - O.z;
    Object.assign(res, { hole, gap, gapMax, art, buried, cols, playerIn: px >= 0 && px < sx && pz >= 0 && pz < sz, dy: O.y + reg.floor - W0.T.h(O.x + (sx >> 1), O.z + (sz >> 1)) });
  }
  return res;
}
let ret = null;

// ------------------------------------------------------------------ cenário: altar pelo MENU (cobrança, devolução, recarga, casos-limite)
async function altarUi(sc) {
  const g = await setup(sc), imp = (f) => import(pathToFileURL(join(sc.bp, "scripts", f)).href);
  const { getData } = await imp("core/db.js"), d = getData(g.P); d.level = 99; d.coins = 1e6;
  const m = await imp("systems/bossspawn.js"), A = await imp("systems/arenas.js"); m.startBossSpawn?.();
  if (sc.under) g.pl.location = { x: 0.5, y: 20, z: 0.5 };
  if (sc.nether) g.pl.dim = "minecraft:nether";
  if (sc.busy) { const pl = await imp("systems/placer.js"); pl.enqueue((next) => setTimeout(() => {}, 0) && g.SIM.T.timeouts.push({ id: -1, cb: next, at: g.SIM.T.tick + 400 })); }   // geração do mundo ocupando a fila por 20 s
  let conf = false; const say = (n) => { g.SIM.answer = (f) => { const b = f.buttons.map((q) => q.replace(/§./g, "")); let i = b.findIndex((q) => /^INVOCAR/.test(q)); if (i >= 0) conf = true; if (i < 0) i = b.findIndex((q) => q.startsWith(n)); if (i < 0) i = b.findIndex((q) => /^Próxima/.test(q)); return i < 0 ? undefined : { selection: i }; }; };
  say(sc.name ?? "Orc do Desastre"); m.openSummonAltar(g.P);
  for (let i = 0; i < 1200; i++) { g.step(1); if (i % 5 === 0) await new Promise((q) => setImmediate(q)); if (sc.twice && i === 30) m.openSummonAltar(g.P); }
  const bosses = g.ents.filter((e) => e.isValid && /orc_disaster/.test(e.typeId)), b = bosses[0], paid = 1e6 - d.coins;
  return { n: bosses.length, paid, confirmed: conf, arena: !!A.results.get("tt_orc_disaster")?.ok, opened: g.SIM.forms.length, keep: b?.events?.includes("etheria:keep"), says: g.OUT.says, errs: [...g.OUT.errs, ...g.SIM.LOG.slice(0, 3)], dist: b && Math.round(Math.hypot(b.location.x, b.location.z)), y: b?.location.y };
}

// ------------------------------------------------------------------ cenário: CADA CHEFE NASCE NA CONSTRUÇÃO DELE (8.32)
// Ergue o covil (ladrilhos reais), o jogador chega ao portão: o chefe certo tem de aparecer DENTRO, com espaço para o corpo; morre; antes do prazo o trono
// fica vazio; depois do prazo chega o próximo do grupo (ou o mesmo). Fora dos covis, nada pode nascer sozinho em 40 min.
async function homes(sc) {
  const g = await setup({ ...sc, terrain: "plano", R: 6 }), DIE = [], AE = g.world.afterEvents; g.world.afterEvents = new Proxy({}, { get: (_, n) => (n === "entityDie" ? { subscribe: (cb) => { DIE.push(cb); return cb; } } : AE[n]) });
  const imp = (f) => import(pathToFileURL(join(sc.bp, "scripts", f)).href);
  const L = await imp("systems/lairs.js"), LS = await imp("systems/lairstore.js"), B = await imp("systems/bossspawn.js"), { LAIR_TILES } = await imp("data/lairs.gen.js"), bad = [], seen = []; L.startLairs(); B.startBossSpawn();
  let slip = 0; const base = Date.now; Date.now = () => base() + slip;
  if (sc.wild) { for (let i = 0; i < 480; i++) g.step(100); return { wild: g.ents.map((e) => e.typeId), n: 0, bad, seen, errs: g.OUT.errs }; }
  for (const k of sc.keys) {
    const def = LS.lairDef(k), o = { x: 0, y: 58, z: 0 }, who = def.bosses ?? [def.boss]; g.pl.location = { x: def.size[0] / 2, y: 65, z: def.size[2] / 2 };
    for (const q of LS.lairSites().slice()) { for (const e of g.ents) e.isValid = false; } LS.lairSites().length = 0; g.W.ch.clear();
    for (const st of LAIR_TILES[def.id].steps) for (const [tid, ox, oz] of st) g.world.structureManager.place(tid, g.dims["minecraft:overworld"], { x: o.x + ox, y: o.y, z: o.z + oz });
    LS.addLair({ k, ...o, t: 0 }); g.pl.location = { x: o.x + def.entry[0] + 0.5, y: o.y + def.entry[1], z: o.z + def.entry[2] + 0.5 };
    const live = () => g.ents.filter((e) => e.isValid && e.tags.has("etheria_lair_" + k));
    for (let n = 0; n < who.length + 1; n++) {
      const want = who[n % who.length]; g.step(260); const l = live(), e = l[0]; if (l.length !== 1 || e.typeId !== want) { bad.push(`${k}: esperava ${want}, veio ${l.map((q) => q.typeId)}`); break; }
      seen.push(want); const box = BOX(sc.bp, want), hw = Math.ceil(box[0] / 2 - 0.5), x = Math.floor(e.location.x), y = Math.floor(e.location.y), z = Math.floor(e.location.z); let stuck = 0;
      for (let a = -hw; a <= hw; a++) for (let c = -hw; c <= hw; c++) for (let b = 0; b < Math.ceil(box[1]); b++) if (PAL[g.W.get(x + a, y + b, z + c)] !== "minecraft:air") stuck++;
      if (stuck) bad.push(`${k}: ${want} preso em ${stuck} blocos`); if (PAL[g.W.get(x, y - 1, z)] === "minecraft:air") bad.push(`${k}: ${want} no ar`);
      if (!(x >= o.x && x < o.x + def.size[0] && z >= o.z && z < o.z + def.size[2])) bad.push(`${k}: ${want} fora`);
      e.isValid = false; for (const cb of DIE) cb({ deadEntity: e, damageSource: {} });
      const w = who.length > 1 ? 5 : 20; slip += (w - 1.5) * 60000; g.step(260); if (live().length) { bad.push(`${k}: voltou antes do prazo`); break; } slip += 1.5 * 60000;
    }
  }
  return { n: sc.keys.length, bad, seen, errs: [...g.OUT.errs, ...g.SIM.LOG.slice(0, 3)] };
}
const BOX = (bp, t) => { const c = JSON.parse(readFileSync(join(bp, "entities", t.split(":")[1] + ".json"), "utf8"))["minecraft:entity"].components["minecraft:collision_box"] ?? {}; return [c.width ?? 0.7, c.height ?? 1.9]; };

// ------------------------------------------------------------------ cenário: geração ao abrir o mundo
async function genesis(sc) {
  const g = await setup({ ...sc, terrain: "mundo", R: sc.R ?? 4 }), tmp = mkdtempSync(join(tmpdir(), "lairsim-"));
  for (const k of ["a", "b"]) cpSync(join(sc.bp, "scripts"), join(tmp, k), { recursive: true });
  const boot = async (k) => { const imp = (f) => import(pathToFileURL(join(tmp, k, f)).href); const G = await imp("systems/genesis.js"), L = await imp("systems/lairs.js"), B = await imp("systems/bossspawn.js"); G.startGenesis(); L.startLairs(); return { G, L, B, imp }; };
  // mar ou terra: o spawn fica em terra firme
  let m = await boot("a"); const t0 = g.SIM.T.tick; let half = 0, restarted = false, lastJob = null, lastDone = 0; const tl = []; const st = () => m.G.genesisInfo();
  for (let t = 0; t < (sc.max ?? 60000); t++) {
    g.step(1); const i = st(); if (!half && i.done >= i.total / 2) { half = g.SIM.T.tick - t0; }
    if (i.now !== lastJob || i.done !== lastDone) { tl.push([g.SIM.T.tick - t0, i.done, lastJob, i.now]); lastJob = i.now; lastDone = i.done; }
    if (sc.restart && !restarted && i.done >= 7 && g.forced.size) { restarted = true; for (const a of [g.SIM.T.intervals, g.SIM.T.timeouts]) for (const o of a) o.dead = true; g.forced.clear(); g.step(5); m = await boot("b"); }
    if (i.finished) break;
  }
  const i = st(), LS = await m.imp("systems/lairstore.js"), { LAIRS } = await m.imp("data/lairs.gen.js"), sites = LS.lairSites(), W0 = new World(g.W.T), rows = [];
  for (const s of sites) {
    const def = LAIRS["lair_" + s.k], [sx, sy, sz] = def.size, F = def.floor; let gap = 0, gapMax = 0, cols = 0, buried = 0, miss = 0, holes = 0, wet = 0;
    const cell = new Int8Array(sx * sz);   // piso/fundação esperados (dos ladrilhos reais)
    for (const st2 of (await m.imp("data/lairs.gen.js")).LAIR_TILES[def.id].steps) for (const [tid, ox, oz] of st2) { const q = readStruct(join(sc.bp, "structures/etheria_l", tid.split(":")[1] + ".mcstructure")), [a, b, c] = q.size; for (let x = 0; x < a; x++) for (let z = 0; z < c; z++) for (let y = 0; y < b; y++) { const n = q.idx[x * b * c + y * c + z]; if (n < 0) continue; if (y === F) cell[(ox + x) * sz + oz + z] = 1; if (PAL[g.W.get(s.x + ox + x, s.y + y, s.z + oz + z)] !== q.names[n]) miss++; } }
    for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) { const X = s.x + x, Z = s.z + z, h = W0.T.h(X, Z); if (h < W0.T.wl) wet++;
      if (!cell[x * sz + z]) { if (h >= s.y && PAL[g.W.get(X, Math.min(h, s.y + F), Z)] === "minecraft:air") holes++; continue; }
      cols++; let q = s.y - 1, k = 0; while (q > h && /air|water/.test(PAL[g.W.get(X, q, Z)])) { q--; k++; } if (k) { gap++; gapMax = Math.max(gapMax, k); } }
    const cx = s.x + (sx >> 1), cz = s.z + (sz >> 1);
    for (let y = 1; y <= 3; y++) for (let x = -20; x <= 20; x += 2) for (let z = -14; z <= 20; z += 2) { const t = PAL[g.W.get(cx + x, s.y + F + y, cz + z)]; if (/grass_block|dirt|:stone$|leaves|oak_log/.test(t)) buried++; }
    // chefe no covil: o jogador chega ao portão
    g.pl.location = { x: s.x + def.entry[0] + 0.5, y: s.y + def.entry[1], z: s.z + def.entry[2] + 0.5 }; const n0 = g.ents.length; g.step(400);
    const bs = g.ents.filter((e) => e.isValid && e.typeId === def.boss && Math.hypot(e.location.x - cx, e.location.z - cz) < sx / 2), b = bs[0];
    const solidAt = b && PAL[g.W.get(Math.floor(b.location.x), Math.floor(b.location.y) - 1, Math.floor(b.location.z))], airAt = b && [0, 1].every((q) => PAL[g.W.get(Math.floor(b.location.x), Math.floor(b.location.y) + q, Math.floor(b.location.z))] === "minecraft:air");
    rows.push({ k: s.k, lvl: def.lvl, r: Math.round(Math.hypot(cx, cz)), tries: s.t ?? 0, flat: s.fl, cols, gap, gapMax, holes, buried, miss, wet: +(wet / (sx * sz)).toFixed(2), boss: bs.length, bossOk: !!b && !!airAt && solidAt !== "minecraft:air", keep: b?.events.includes("etheria:keep"), chests: def.chests.filter(([x, y, z]) => g.W.inv.get(`${s.x + x},${s.y + y},${s.z + z}`)).length });
  }
  let overlap = 0; for (let a = 0; a < sites.length; a++) for (let b = a + 1; b < sites.length; b++) { const A = LAIRS["lair_" + sites[a].k].size, B = LAIRS["lair_" + sites[b].k].size, p = sites[a], q = sites[b]; if (p.x < q.x + B[0] && q.x < p.x + A[0] && p.z < q.z + B[2] && q.z < p.z + A[2]) overlap++; }
  let art = 0; for (const [a, b, c, dd] of W0.T.base) for (let X = a; X <= c; X++) for (let Z = b; Z <= dd; Z++) for (let y = 0; y <= 5; y++) { const h = W0.T.h(X, Z); if (W0.get(X, h + y, Z) === PLANK && g.W.get(X, h + y, Z) !== PLANK) art++; }
  rmSync(tmp, { recursive: true, force: true });
  if (sc.dump) writeFileSync(sc.dump, JSON.stringify({ sites, rows, tl, props: [...g.store].filter(([k]) => /tempest|settle$|wgrec|genesis/.test(k)) }));
  return { info: i, ticks: g.SIM.T.tick, half, first: i.first, restarted, rows, overlap, art, maxMs: g.OUT.maxMs, fills: g.OUT.fills, places: g.OUT.places, forcedMax: g.OUT.forcedMax, left: g.forced.size, badBlock: [...g.OUT.badBlock], errs: [...g.OUT.errs, ...g.SIM.LOG.slice(0, 4)], says: g.OUT.says.slice(0, 6).concat(g.OUT.says.slice(-3)) };
}

// ------------------------------------------------------------------ pai
if (argv[0] === "--one") {
  const sc = JSON.parse(argv[1]); let r; try { r = await ({ altar, ui: altarUi, genesis, homes })[sc.kind](sc); } catch (e) { r = { crash: String(e?.stack ?? e).split("\n").slice(0, 4).join(" | ") }; }
  process.stdout.write("@@" + JSON.stringify({ sc, ...r }) + "\n", () => process.exit(0));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = argv[0] && !argv[0].startsWith("--") ? argv[0] : "all", quick = argv.includes("--quick"), jobs = [];
  if (mode !== "genesis" && mode !== "homes") for (const t of ["plano", "colinas", "morro", "lago", "floresta", "vila"]) for (const b of quick ? ["guy_crimson", "goblin_king"] : ["guy_crimson", "veldora", "goblin_king", "carrion", "beretta"]) jobs.push({ kind: "altar", terrain: t, boss: b, via: "altar", bp: BPDIR }, ...(b === "goblin_king" ? [{ kind: "altar", terrain: t, boss: b, via: "sigilo", bp: BPDIR }] : []));
  if (mode !== "altar" && mode !== "homes") jobs.push({ kind: "genesis", bp: BPDIR, restart: true, dump: arg("--dump") }, ...(quick ? [] : [{ kind: "genesis", bp: BPDIR, restart: false, R: 6, gen: 160, dump: arg("--dump") && arg("--dump") + "2" }]));
  if (mode !== "genesis" && mode !== "homes") jobs.push(...[{ terrain: "plano", want: "arena" }, { terrain: "plano", busy: true, want: "arena" }, { terrain: "plano", twice: true, want: "arena" }, { terrain: "mar", want: "arena" }, { terrain: "cidade", want: "solto" }, { terrain: "plano", under: true, want: "nada" }, { terrain: "plano", nether: true, want: "nada" }].map((q) => ({ kind: "ui", bp: BPDIR, ...q })));
  if (mode === "homes" || mode === "all") { const K = Object.keys(LAIR0).map((k) => k.slice(5)), H = Object.values(LAIR0).filter((l) => l.lair); for (let i = 0; i < 4; i++) jobs.push({ kind: "homes", bp: BPDIR, keys: K.filter((_, j) => j % 4 === i) }); jobs.push({ kind: "homes", bp: BPDIR, keys: [], wild: true });
    const A0 = JSON.parse(readFileSync(join(BPDIR, "scripts/data/arenas.gen.js"), "utf8").split("export const ARENAS = ")[1].split(";\nexport")[0]); for (const a of Object.values(A0)) if (a.mini) for (const b of [a.entity, ...(a.also ?? [])]) jobs.push({ kind: "altar", terrain: "colinas", boss: b, via: "altar", bp: BPDIR }); void H; }
  const res = new Array(jobs.length); let next = 0;
  const work = async () => { while (next < jobs.length) { const i = next++; res[i] = await new Promise((ok) => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), "--one", JSON.stringify(jobs[i])]); let o = "", e = ""; c.stdout.on("data", (q) => o += q); c.stderr.on("data", (q) => e += q); c.on("close", () => { const l = o.split("\n").find((q) => q.startsWith("@@")); ok(l ? JSON.parse(l.slice(2)) : { sc: jobs[i], crash: e.split("\n").filter(Boolean).slice(-4).join(" | ") }); }); }); } };
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, work));
  const HOME = []; let bad = 0; const chk = (n, c) => { if (!c) { bad++; return `✗${n}`; } return ""; };
  for (const r of res) {
    const s = r.sc; if (r.crash) { bad++; console.log(`✗ ${s.kind} ${s.terrain ?? ""} ${s.boss ?? ""}: ${r.crash}`); continue; }
    if (s.kind === "homes") { const f = [...r.bad, ...r.errs]; if (s.wild) { if (r.wild.length) f.push("nasceram soltos: " + r.wild); } else HOME.push(...r.seen); if (f.length) bad++; console.log(`${f.length ? "✗" : "ok"} ${s.wild ? "40 min longe de covis: nenhum chefe solto" : `${r.n} covis, ${r.seen.length} nascimentos no trono`} ${f.join("; ")}`); continue; }
    if (s.kind === "ui") {
      const none = s.want === "nada", f = [chk(`chefes ${r.n}`, r.n === (none ? 0 : 1)), chk(`cobrou ${r.paid}`, none ? r.paid === 0 : r.paid > 0), chk("arena", none || r.arena === (s.want === "arena")), chk("sem keep", none || r.keep), chk("erros " + r.errs, !r.errs.length), chk("menu não chegou a INVOCAR", s.nether || r.confirmed)].filter(Boolean);
      console.log(`${f.length ? "✗" : "ok"} menu do altar ${s.terrain}${s.busy ? " (fila ocupada)" : ""}${s.twice ? " (2 toques)" : ""}${s.under ? " (subsolo)" : ""}${s.nether ? " (Nether)" : ""}: ${s.want} · ${r.n} chefe, cobrado ${r.paid}, dist ${r.dist ?? "-"} ${f.join("; ")}${f.length ? " | " + r.says.join(" / ") : ""}`);
    } else if (s.kind === "altar") {
      const f = [chk("chefe não nasceu", r.boss), chk("chefe preso", !r.stuck), chk(`buracos em volta (${r.hole} colunas)`, !r.hole), chk(`vão sob o piso (${r.gap} colunas, até ${r.gapMax})`, !r.gap), chk("jogador dentro da pegada", !r.playerIn), chk(`construção destruída (${r.art} blocos)`, !r.art), chk(`terreno dentro da arena (${r.buried})`, !r.buried), chk("chefe fora da arena", !r.ok || r.inArena), chk(`chefe caindo (${r.bossDrop})`, !(r.bossDrop > 3)), chk("erros " + r.errs, !r.errs?.length)].filter(Boolean);
      console.log(`${f.length ? "✗" : "ok"} altar/${s.via} ${s.terrain} ${s.boss}: arena ${r.ok ? "sim" : "não"} dist ${r.dist} dy ${r.dy ?? "-"} ${f.join("; ")}`);
    } else {
      const R = r.rows, f = [chk(`só ${R.length} covis`, R.length === NLAIR), chk("não terminou", r.info.finished), chk(`sobreposição ${r.overlap}`, !r.overlap), chk(`base de jogador destruída (${r.art})`, !r.art), chk("blocos inválidos " + r.badBlock, !r.badBlock.length), chk("erros " + r.errs, !r.errs.length), chk("tickingarea esquecida", !r.left)].filter(Boolean);
      for (const q of R) { const e = [chk("sem chefe", q.boss === 1), chk("chefe preso/caindo", q.bossOk), chk("sem keep", q.keep), chk(`vão ${q.gap}/${q.gapMax}`, !q.gap), chk(`buracos ${q.holes}`, !q.holes), chk(`terreno na arena ${q.buried}`, !q.buried), chk(`faltam ${q.miss} blocos`, q.miss < 40), chk(`baús ${q.chests}`, q.chests === 4)].filter(Boolean); f.push(...e.map((x) => `${q.k}: ${x}`)); }
      console.log(`${f.length ? "✗" : "ok"} mundo novo (R=${s.R ?? 4}, reinício ${r.restarted ? "sim" : "não"}): ${R.length} covis em ${(r.ticks / 1200).toFixed(1)} min de jogo (1º ${(r.first / 20).toFixed(0)} s, metade ${(r.half / 1200).toFixed(1)} min), pico ${r.maxMs?.toFixed(0)} ms/tick, ${r.fills} fills, ${r.places} ladrilhos, ${r.forcedMax} chunks forçados no máx.`);
      if (argv.includes("--rows")) console.table(R); if (argv.includes("--says")) console.log(r.says.join("\n")); for (const x of f) console.log("   " + x);
    }
  }
  if (HOME.length) { const U = new Set(HOME); console.log(`chefes que nasceram na própria construção: ${U.size}`); if (U.size !== 76) bad++; }
  console.log(bad ? `\nFALHAS: ${bad}` : "\nTUDO OK"); process.exit(bad ? 1 : 0);
}
