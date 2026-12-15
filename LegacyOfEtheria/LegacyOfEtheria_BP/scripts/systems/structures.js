// systems/structures.js - Gera estruturas portadas (dados em data/structures.gen.js) no mundo.
// Colocação progressiva (poucos blocos por tick) para não travar o celular. Natural: perto de jogadores, 1 por célula de 256x256.
import { world, system, BlockPermutation, ItemStack } from "@minecraft/server";
import { STRUCTURES } from "../data/structures.gen.js";
import { say, pick, chance, toast } from "../core/utils.js";
import { WORLD } from "../data/arenas.gen.js";
import { placeFileAsync, holdRegion, enqueue, clampOrigin, pickFarSite, underpinBox } from "./placer.js";
import { calmFor, autoReady, markAuto, conflictAt, groundAt } from "./worldgen.js";
import { WORLDGEN } from "../config.js";
import { NATIVE } from "../data/natgen.gen.js";

const PER_TICK = 450;
const permCache = new Map();
const FALLBACK = "minecraft:stone_bricks";

function perm(entry) {
  const key = JSON.stringify(entry);
  if (permCache.has(key)) return permCache.get(key);
  let p;
  try { p = BlockPermutation.resolve(entry[0], entry[1] ?? {}); } catch {
    try { p = BlockPermutation.resolve(entry[0]); } catch { p = BlockPermutation.resolve(FALLBACK); }
  }
  permCache.set(key, p);
  return p;
}

const busy = new Set();

/** 6.24: colocação INSTANTÂNEA (structureManager.place do .mcstructure world_<id>); se o arquivo falhar, cai no método antigo bloco a bloco e registra o erro */
// pós-8.21: resolveY() -> y do solo (local escolhido longe e ainda não carregado: conferido depois de carregar; undefined = desiste)
export function placeStructure(dim, origin, id, done, auto = false, resolveY = null) {
  const s = STRUCTURES[id], w = WORLD[id];
  if (!s) return false;
  if (!w) return placeProgressive(dim, origin, id, done);
  const size = w.size ?? s.size, tag = `${id}|${Math.floor(origin.x)}|${Math.floor(origin.z)}`;   // separador: "a"+1+23 e "a"+12+3 eram o mesmo
  let o = clampOrigin(dim, origin, size);
  if (busy.has(tag)) return false;
  busy.add(tag);
  // 9.3: em ladrilhos (placer.placeFileAsync); automático = nunca força chunks (sem tickingarea) e não cai no bloco a bloco
  enqueue((next) => holdRegion(dim, o.x, o.z, size[0], size[2], (loaded, why, release) => {
    const fin = (f) => { busy.delete(tag); try { f(); } finally { release(); next(); } };
    if (!loaded) return fin(() => { if (!auto) { console.warn(`[Etheria] estrutura ${w.id} (${s.name}): ${why}; usando a colocação bloco a bloco.`); placeProgressive(dim, o, id, done); } });
    if (resolveY) { const y = resolveY(); if (y === undefined) return fin(() => {}); o = clampOrigin(dim, { ...o, y }, size); }
    placeFileAsync(dim, w.id, o, (err) => fin(() => {
      if (!err) { finish(dim, o, s); try { underpinBox(dim, o.x, o.y, o.z, size[0], size[2], "minecraft:stone_bricks"); } catch { /* ignore */ } done?.(); return; }
      console.warn(`[Etheria] estrutura ${w.id} (${s.name}): ${err}; usando a colocação bloco a bloco.`);
      placeProgressive(dim, o, id, done);
    }));
  }, 600, auto));
  return true;
}

function placeProgressive(dim, origin, id, done) {
  const s = STRUCTURES[id];
  const tag = `p|${id}|${origin.x}|${origin.z}`;
  if (!s || busy.has(tag)) return false;
  busy.add(tag);
  const pal = s.pal.map(perm);
  let ri = 0, xi = 0;
  const h = system.runInterval(() => {
    let n = 0;
    try {
      while (n < PER_TICK && ri < s.runs.length) {
        const r = s.runs[ri];
        while (xi < r[3] && n < PER_TICK) {
          const b = dim.getBlock({ x: origin.x + r[0] + xi, y: origin.y + r[1], z: origin.z + r[2] });
          if (b) b.setPermutation(pal[r[4]]);
          xi++; n++;
        }
        if (xi >= r[3]) { ri++; xi = 0; }
      }
    } catch { /* chunk descarregado: tenta de novo no próximo tick */ }
    if (ri >= s.runs.length) { system.clearRun(h); busy.delete(tag); finish(dim, origin, s); done?.(); }
  }, 1);
  return true;
}

/** 9.0: baú de recompensa + guardas de uma estrutura portada de geração nativa (systems/natgen.js) */
export function finishWorld(dim, origin, id) { const s = STRUCTURES[id]; if (s) finish(dim, origin, s); }

function finish(dim, origin, s) {
  const cx = origin.x + Math.floor(s.size[0] / 2), cz = origin.z + Math.floor(s.size[2] / 2);
  try {
    // baú de recompensa no centro, sobre o piso da estrutura
    const top = { x: cx, y: origin.y + 1, z: cz };
    const b = dim.getBlock(top);
    b.setPermutation(BlockPermutation.resolve("minecraft:chest"));
    const inv = b.getComponent("minecraft:inventory")?.container;
    for (const [it, c] of s.loot) inv?.addItem(new ItemStack(`etheria:${it}`, c));
    for (const [m, c] of s.mobs) for (let i = 0; i < c; i++) {
      // auditoria: antes nasciam em ponto aleatório ±5 (dentro de paredes/blocos = presos); agora só em chão + 2 de ar
      const pos = freeSpot(dim, cx + Math.round(Math.random() * 10 - 5), origin.y + 2, cz + Math.round(Math.random() * 10 - 5)); if (!pos) continue;
      try { const e = dim.spawnEntity(`etheria:${m}`, pos); try { e.addTag("etheria_smob"); } catch { /* ignore */ } } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}
function freeSpot(dim, x, y, z) {
  const at = (a, b, c) => { try { return dim.getBlock({ x: a, y: b, z: c }); } catch { return undefined; } };
  for (const dy of [0, 1, -1, 2, -2, 3]) for (let r = 0; r <= 3; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const g = at(x + dx, y + dy - 1, z + dz), f = at(x + dx, y + dy, z + dz), h = at(x + dx, y + dy + 1, z + dz);
    if (g && f && h && !g.isAir && !g.isLiquid && f.isAir && h.isAir) return { x: x + dx + 0.5, y: y + dy, z: z + dz + 0.5 };
  }
  return null;
}

function seen() { try { return JSON.parse(world.getDynamicProperty("etheria:structs") ?? "{}"); } catch { return {}; } }
function markSeen(o) { try { world.setDynamicProperty("etheria:structs", JSON.stringify(o)); } catch { /* ignore */ } }

export function surfaceY(dim, x, z) {
  try {
    const b = groundAt(dim, x, z);   // auditoria: getTopmostBlock parava na COPA das árvores (estrutura flutuando sobre a floresta)
    if (!b) return undefined;
    if (b.isLiquid || b.typeId.includes("water") || b.typeId.includes("lava")) return undefined;
    return b.location.y;
  } catch { return undefined; }
}
/** pegada inteira (grade 5x5): {ok, y (mediana), why}. Antes só o centro era lido: encosta/vala sob a estrutura = flutuando ou enterrada. */
export function siteFlat(dim, x, z, sx, sz, flat = 6) {
  const ys = []; let wet = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    let b; try { b = groundAt(dim, x + Math.round(i * (sx / 2 - 1) / 2), z + Math.round(j * (sz / 2 - 1) / 2)); } catch { b = undefined; }
    if (!b) return { ok: false, why: "chunk não carregado" };
    if (b.isLiquid || /water|lava|ice/.test(b.typeId)) { wet++; continue; }
    ys.push(b.location.y);
  }
  if (wet > 3 || !ys.length) return { ok: false, why: "água sob a pegada" };
  ys.sort((a, b) => a - b);
  if (ys[ys.length - 1] - ys[0] > flat) return { ok: false, why: `terreno irregular (${ys[ys.length - 1] - ys[0]})` };
  return { ok: true, y: ys[ys.length >> 1] };
}

function weighted() {
  const bag = [];
  for (const [id, s] of Object.entries(STRUCTURES)) if (WORLDGEN.script || !NATIVE[id]) for (let i = 0; i < s.w; i++) bag.push(id);   // 9.0: as nativas vêm do gerador
  return bag.length ? pick(bag) : undefined;
}

export function spawnNear(player, id, auto = false) {
  const dim = player.dimension, s = STRUCTURES[id], sz = WORLD[id]?.size ?? s.size;
  const msg = (x, y, z) => () => { if (WORLDGEN.script) say(player, `§6[Etheria] §fEstrutura revelada: §e${s.name}§7 (${x}, ${y}, ${z})`); };   // 9.0: sem mensagem no modo nativo
  if (auto) {
    // pós-8.21: longe e à frente (borda a 136-200 blocos; placer.pickFarSite), fora de cidades/Tempest/outras estruturas; pronta antes de ser vista
    const site = pickFarSite(player, () => id, () => [sz[0], sz[2]], (x, z) => conflictAt(dim, x, z, sz[0], sz[2]), (x, z) => siteFlat(dim, x, z, sz[0], sz[2]));
    if (!site) return false;
    markAuto();
    const x = site.x - (sz[0] >> 1), z = site.z - (sz[2] >> 1), y0 = site.y ?? Math.floor(player.location.y);
    return placeStructure(dim, { x, y: y0 - 1, z }, id, msg(x, y0, z), true, site.miss ? () => { const r = siteFlat(dim, site.x, site.z, sz[0], sz[2]); return r.ok ? r.y - 1 : undefined; } : null);
  }
  const l = player.location, ang = Math.random() * Math.PI * 2, d = 40 + Math.random() * 25;
  const x = Math.floor(l.x + Math.cos(ang) * d), z = Math.floor(l.z + Math.sin(ang) * d);
  const y = surfaceY(dim, x, z);
  if (y === undefined) return false;
  return placeStructure(dim, { x, y: y - 1, z }, id, msg(x, y, z), false);
}

export function startStructures() {
  if (!WORLDGEN.script && !WORLDGEN.large) return;   // 9.0: só as nativas / !gerar
  system.runInterval(() => {
    for (const p of world.getAllPlayers()) {
      if (p.dimension.id !== "minecraft:overworld" || !chance(0.12)) continue;
      if (!autoReady() || !calmFor(p)) continue;   // 9.3: uma colocação automática por vez, jogador fora de combate/voo rápido
      const cx = Math.floor(p.location.x / 256), cz = Math.floor(p.location.z / 256);
      const k = `${cx},${cz}`, S = seen();
      if (S[k]) continue;
      const id = weighted(); if (!id) continue;
      if (spawnNear(p, id, true)) { S[k] = 1; markSeen(S); if (WORLDGEN.script) toast(p, "§6Estrutura antiga", "§7algo surgiu por perto..."); }
    }
  }, 400);
}

export const STRUCT_IDS = Object.keys(STRUCTURES);
