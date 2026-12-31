// systems/placer.js - NÚCLEO ÚNICO de colocação de estruturas .mcstructure (arenas, reinos, ruínas, Tempest, estruturas de mundo).
// Por que existe (6.29): a colocação falhava com erro no chat porque (1) o Tempest esperava só 3 ticks pelo carregamento de áreas a 700+ blocos,
// (2) a verificação de carregamento olhava só 5 pontos da pegada (estruturas de 97–145 blocos tinham chunks de borda descarregados) e
// (3) cada sistema criava os próprios tickingareas sem limite (o mundo aceita no máximo 10). Aqui:
//   - TODOS os chunks da pegada são conferidos (um bloco por chunk) antes do place;
//   - a área é carregada com tickingareas RETANGULARES (≤ 100 chunks cada, o máximo do Bedrock) em slots fixos e reaproveitados;
//   - um trabalho por vez (fila), então nunca se passa do limite de tickingareas;
//   - a altura é ajustada aos limites da dimensão (nada de LocationOutOfWorldBoundaries);
//   - erro só aparece se a colocação falhar de verdade, com o motivo real.
// 9.3 (lag/"blocos invisíveis"): estruturas grandes (pegada > 48) são colocadas em LADRILHOS de 32x32 colunas (tools/wg_tiles.py), um passo
// a cada WORLDGEN.tileGap ticks, na mesma posição -> o mesmo resultado bloco a bloco, sem o pico de 1,6 milhão de posições num tick só.
// Trabalhos automáticos (exploração) usam auto=true: só forçam (tickingarea) até WORLDGEN.autoForceMax chunks ainda não carregados da
// pegada (a borda); se faltar mais, desistem sem custo e a célula tenta de novo depois. Comandos, arenas de chefe e Tempest podem carregar tudo.
// Pós-8.21 (estruturas "prontas"): o local automático é escolhido LONGE e à frente do jogador (pickFarSite, borda a 136-200 blocos), a pegada
// é carregada com 1 tickingarea de até 9x9 chunks só durante a colocação, e os ladrilhos saem com orçamento de tempo por tick (budgetMs);
// jogador perto (!gerar, arena, chegada repentina) = tudo num tick, atrás de um clarão (revealFx). Medição: tools/sim/structsim.mjs.
import { world, system } from "@minecraft/server";
import { TILES } from "../data/tiles.gen.js";
import { LAIR_TILES } from "../data/lairs.gen.js";
import { WORLDGEN } from "../config.js";

Object.assign(TILES, LAIR_TILES);   // 8.32: covis dos chefes (tools/lairs.py)
const SLOTS = 6;                 // tickingareas próprios simultâneos (o mundo aceita 10; sobram 4 para o jogador/outros pacotes)
const RECT = 10;                 // lado máximo (em chunks) de cada tickingarea retangular: 10x10 = 100 chunks
const slotName = (i) => `etheria_ld${i}`;
const LEGACY = ["etheria_tc", ...Array.from({ length: 8 }, (_, k) => `etheria_tc_${k}`), ...Array.from({ length: 40 }, (_, k) => `etheria_ar${k + 1}`)];

const cmd = (dim, c) => { try { const r = dim.runCommand(c); return r?.successCount === undefined ? true : r.successCount > 0; } catch { return false; } };

/** faixa de altura válida da dimensão */
export function heightRange(dim) {
  try { const h = dim.heightRange; if (h && typeof h.min === "number") return { min: h.min, max: h.max }; } catch { /* ignore */ }
  return dim.id === "minecraft:overworld" ? { min: -64, max: 320 } : { min: 0, max: 256 };
}
function probeY(dim) { const h = heightRange(dim); return Math.max(h.min, Math.min(64, h.max - 1)); }

/** o chunk que contém (x, z) está carregado? */
export function chunkLoaded(dim, x, z, y = probeY(dim)) {
  try { return dim.getBlock({ x: Math.floor(x), y, z: Math.floor(z) }) !== undefined; } catch { return false; }
}
/** lista de chunks [cx, cz] que a caixa x0..x0+sx-1, z0..z0+sz-1 toca */
export function chunksOf(x0, z0, sx, sz) {
  const out = [];
  const c0 = Math.floor(x0 / 16), c1 = Math.floor((x0 + sx - 1) / 16), d0 = Math.floor(z0 / 16), d1 = Math.floor((z0 + sz - 1) / 16);
  for (let cx = c0; cx <= c1; cx++) for (let cz = d0; cz <= d1; cz++) out.push([cx, cz]);
  return out;
}
/** quantos chunks da caixa ainda não estão carregados */
export function unloadedCount(dim, x0, z0, sx, sz, stopAbove = Infinity) {
  const y = probeY(dim);
  let n = 0; for (const [cx, cz] of chunksOf(x0, z0, sx, sz)) if (!chunkLoaded(dim, cx * 16 + 8, cz * 16 + 8, y) && ++n > stopAbove) break;
  return n;
}
export function regionLoaded(dim, x0, z0, sx, sz) {
  const y = probeY(dim);
  return chunksOf(x0, z0, sx, sz).every(([cx, cz]) => chunkLoaded(dim, cx * 16 + 8, cz * 16 + 8, y));
}
/** quebra a caixa em retângulos de no máximo RECT x RECT chunks (cada um vira um tickingarea) */
function rects(x0, z0, sx, sz) {
  const c0 = Math.floor(x0 / 16), c1 = Math.floor((x0 + sx - 1) / 16), d0 = Math.floor(z0 / 16), d1 = Math.floor((z0 + sz - 1) / 16), out = [];
  for (let a = c0; a <= c1; a += RECT) for (let b = d0; b <= d1; b += RECT) out.push([a * 16, b * 16, Math.min(c1, a + RECT - 1) * 16 + 15, Math.min(d1, b + RECT - 1) * 16 + 15]);
  return out;
}
function freeSlots(dim) { for (let i = 0; i < SLOTS; i++) cmd(dim, `tickingarea remove ${slotName(i)}`); }

// ------------------------------------------------------------------ fila (um trabalho por vez)
const queue = [];
let running = false;
export const placerBusy = () => running || queue.length > 0;
/** job(done): executa e chama done() quando terminar. Roda na hora se a fila estiver livre. */
export function enqueue(job) { queue.push(job); pump(); }
/** trabalho prioritário (nascimento em Tempest): passa à frente da fila de arenas/estruturas do mundo */
export function enqueueFirst(job) { queue.unshift(job); pump(); }
function pump() {
  if (running) return;
  const job = queue.shift(); if (!job) return;
  running = true;
  let finished = false;
  const done = () => { if (finished) return; finished = true; running = false; system.run(pump); };
  try { job(done); } catch (e) { console.warn(`[Etheria] colocação: ${e}`); done(); }
}

/**
 * Garante a caixa carregada e chama cb(ok, motivo, release). Quem chama DEVE chamar release() quando terminar de usar a área
 * (libera os tickingareas). timeout em ticks (padrão 30 s: terreno nunca gerado demora no celular).
 */
export function holdRegion(dim, x0, z0, sx, sz, cb, timeout = 600, auto = false) {
  const max = WORLDGEN.autoForceMax ?? 40, miss = unloadedCount(dim, x0, z0, sx, sz, auto ? max : 0);
  if (!miss) { cb(true, null, () => {}); return; }
  // 9.3: automático (exploração) só força poucos chunks (a borda da pegada); muitos fora do alcance = tenta depois, mais perto
  if (auto && miss > max) { cb(false, "longe demais da área carregada (tenta depois)", () => {}); return; }
  const rs = rects(x0, z0, sx, sz);
  if (rs.length > SLOTS) { cb(false, `área grande demais (${rs.length} blocos de 10x10 chunks; máximo ${SLOTS})`, () => {}); return; }
  freeSlots(dim);
  const y = probeY(dim);
  let added = 0;
  rs.forEach(([ax, az, bx, bz], i) => { if (cmd(dim, `tickingarea add ${ax} ${y} ${az} ${bx} ${y} ${bz} ${slotName(i)}`)) added++; });
  let t = 0, released = false;
  const release = () => { if (!released) { released = true; freeSlots(dim); } };
  // 9.3: cada chunk confirmado sai da lista; a verificação para no primeiro que falta (1 leitura por espera, cada chunk lido ~1 vez)
  const pending = chunksOf(x0, z0, sx, sz);
  const h = system.runInterval(() => {
    t += 4;
    while (pending.length && chunkLoaded(dim, pending[0][0] * 16 + 8, pending[0][1] * 16 + 8, y)) pending.shift();
    const ok = pending.length === 0;
    if (!ok && t < timeout) return;
    system.clearRun(h);
    let why = null;
    if (!ok) why = added < rs.length ? "o mundo atingiu o limite de 10 tickingareas (use /tickingarea remove_all e tente de novo)" : "o terreno demorou demais para carregar";
    try { cb(ok, why, release); } catch (e) { release(); throw e; }
  }, 4);
}
/** como holdRegion, mas libera a área logo depois do cb (uso síncrono) */
export function loadRegion(dim, x0, z0, sx, sz, cb, timeout = 600) {
  holdRegion(dim, x0, z0, sx, sz, (ok, why, release) => { try { cb(ok, why); } finally { release(); } }, timeout);
}

/** origem ajustada aos limites de altura da dimensão */
export function clampOrigin(dim, o, size) {
  const h = heightRange(dim), y = Math.max(h.min, Math.min(Math.floor(o.y), h.max - size[1]));
  return { x: Math.floor(o.x), y, z: Math.floor(o.z) };
}

/** a estrutura existe no pacote? devolve o tamanho ou null (9.3: também quando só existem os ladrilhos) */
export function structureSize(id) {
  if (tilesOf(id)) return TILES[id].size.slice();
  try { const s = world.structureManager.get(id); return s ? [s.size.x, s.size.y, s.size.z] : null; } catch { return null; }
}
const tileOk = new Map();
/** passos de ladrilhos da estrutura, se TODOS os arquivos estão no pacote (resultado guardado); senão null */
export function tilesOf(id) {
  const t = TILES[id]; if (!t) return null;
  if (!tileOk.has(id)) {
    let ok = true;
    try { for (const st of t.steps) for (const [tid] of st) if (!world.structureManager.get(tid)) { ok = false; break; } } catch { ok = false; }
    tileOk.set(id, ok);
  }
  return tileOk.get(id) ? t.steps : null;
}
/** medição (simulador / !lag): posições de estrutura colocadas por tick */
export const placerStats = { places: 0, cells: 0, maxTickCells: 0, tick: -1, tickCells: 0, stTick: -1, tickSteps: 0, tickMs: 0, maxTickSteps: 0, maxTickMs: 0, fx: 0, lastMode: "" };
function count(id, size) {
  const v = size ? size[0] * size[1] * size[2] : 0, t = system.currentTick;
  if (placerStats.tick !== t) { placerStats.tick = t; placerStats.tickCells = 0; }
  placerStats.places++; placerStats.cells += v; placerStats.tickCells += v;
  placerStats.maxTickCells = Math.max(placerStats.maxTickCells, placerStats.tickCells);
}
const placeOne = (id, dim, o) => { world.structureManager.place(id, dim, o, { includeEntities: false, includeBlocks: true }); };

/** Coloca agora (área já carregada). Devolve null se deu certo ou o motivo do erro. */
export function placeFile(dim, id, o) {
  let size = null;
  try { const s = world.structureManager.get(id); size = s ? [s.size.x, s.size.y, s.size.z] : null; } catch { /* ignore */ }
  if (!size) {
    // 9.3: só há os ladrilhos no pacote -> todos agora (uso síncrono raro; o normal é placeFileAsync)
    const steps = tilesOf(id); if (!steps) return `arquivo ${id}.mcstructure não foi encontrado no pacote de comportamento`;
    try { for (const st of steps) for (const [tid, ox, oz] of st) { placeOne(tid, dim, { x: o.x + ox, y: o.y, z: o.z + oz }); count(tid, sizeOfTile(id, ox, oz)); } return null; } catch (e) { return String(e?.message ?? e); }
  }
  let err = null;
  try { placeOne(id, dim, o); count(id, size); return null; } catch (e) { err = String(e?.message ?? e); }
  // mesma estrutura por outro caminho (nome entre aspas por causa do ":")
  if (cmd(dim, `structure load "${id}" ${o.x} ${o.y} ${o.z}`)) { count(id, size); return null; }
  return err;
}
const sizeOfTile = (id, ox, oz) => { const s = TILES[id].size; return [Math.min(32, s[0] - ox), s[1], Math.min(32, s[2] - oz)]; };

// ------------------------------------------------------------------ estruturas "prontas" (pós-8.21)
const nowMs = () => Date.now();
const stepCells = (id, step) => step.reduce((n, [, ox, oz]) => { const z = sizeOfTile(id, ox, oz); return n + z[0] * z[1] * z[2]; }, 0);
/** menor distância horizontal (blocos) de um jogador desta dimensão até a caixa x0..x0+sx, z0..z0+sz (Infinity sem jogadores) */
export function nearestToBox(dim, x0, z0, sx, sz) {
  let best = Infinity;
  try {
    for (const p of world.getAllPlayers()) {
      if (p.dimension?.id !== dim.id) continue;
      const l = p.location, dx = Math.max(0, x0 - l.x, l.x - (x0 + sx)), dz = Math.max(0, z0 - l.z, l.z - (z0 + sz));
      best = Math.min(best, Math.hypot(dx, dz));
    }
  } catch { /* ignore */ }
  return best;
}
/** clarão branco rápido (câmera) + fumaça na pegada para quem está perto: esconde a troca dos chunks quando a estrutura surge inteira */
export function revealFx(dim, x0, y0, z0, sx, sz, dist = WORLDGEN.fxDist ?? 96) {
  let n = 0;
  try {
    for (const p of world.getAllPlayers()) {
      if (p.dimension?.id !== dim.id) continue;
      const l = p.location, dx = Math.max(0, x0 - l.x, l.x - (x0 + sx)), dz = Math.max(0, z0 - l.z, l.z - (z0 + sz));
      if (Math.hypot(dx, dz) > dist) continue;
      n++;
      let ok = false;
      try { if (p.camera?.fade) { p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.35, fadeOutTime: 0.6 }, fadeColor: { red: 1, green: 1, blue: 1 } }); ok = true; } } catch { /* ignore */ }
      if (!ok) { try { p.runCommand("camera @s fade time 0.1 0.35 0.6 color 255 255 255"); } catch { /* ignore */ } }
    }
    if (n) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      try { dim.spawnParticle("minecraft:large_explosion", { x: x0 + sx * (i + 0.5) / 3, y: y0 + 2, z: z0 + sz * (j + 0.5) / 3 }); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  placerStats.fx += n;
  return n;
}

/**
 * Coloca em ladrilhos (área já carregada por quem chama); cb(err|null) no fim. Sem ladrilhos no pacote: a original numa chamada.
 * pós-8.21 ("prontas"):
 *   - LONGE: vários passos por tick enquanto couberem em WORLDGEN.budgetMs (medido com Date.now(); sempre >= 1 passo e no máximo
 *     maxTickCells posições). Tick que passou de heavyMs (aparelho lento) -> descansa tileGap ticks (o ritmo antigo, sem pico maior)
 *     enquanto o jogador está a mais de 160 blocos.
 *   - PERTO (jogador a menos de WORLDGEN.nearAll da pegada, ou opts.instant): o que falta sai TUDO num tick só; se houver jogador a menos
 *     de fxDist, primeiro um clarão/fumaça (revealFx) e a colocação 2 ticks depois, com a tela já branca.
 * Se um chunk descarregar no meio (jogador voou para longe), a área restante é segura com tickingarea só até terminar (nunca fica
 * estrutura pela metade); se nem assim der, o erro.
 */
export function placeFileAsync(dim, id, o, cb, opts = {}) {
  const steps = tilesOf(id);
  if (!steps) { cb(placeFile(dim, id, o)); return; }
  const size = TILES[id].size, budget = WORLDGEN.budgetMs ?? 3, heavy = WORLDGEN.heavyMs ?? 12, cap = WORLDGEN.maxTickCells ?? 600000;
  let k = 0, held = false, release = () => {}, all = !!opts.instant, fxDone = false;
  const end = (err) => { release(); cb(err); };
  const one = () => { for (const [tid, ox, oz] of steps[k]) { placeOne(tid, dim, { x: o.x + ox, y: o.y, z: o.z + oz }); count(tid, sizeOfTile(id, ox, oz)); } k++; };
  const run = () => {
    const near = nearestToBox(dim, o.x, o.z, size[0], size[2]);
    if (!all && near <= (WORLDGEN.nearAll ?? 64)) all = true;   // chegada repentina
    if (all && !fxDone) {
      fxDone = true;
      if (revealFx(dim, o.x, o.y, o.z, size[0], size[2])) { placerStats.lastMode = "tudo+fx"; return system.runTimeout(run, 2); }
    }
    const t0 = nowMs(), tick = system.currentTick;
    let cells = 0, n = 0;
    try {
      do { cells += stepCells(id, steps[k]); one(); n++; }
      while (k < steps.length && (all || (nowMs() - t0 < budget && cells + stepCells(id, steps[k]) <= cap)));
    } catch (e) {
      if (held) return end(String(e?.message ?? e));
      held = true;
      return holdRegion(dim, o.x, o.z, size[0], size[2], (ok, why, rel) => { release = rel; if (!ok) end(`chunks não carregados: ${why}`); else run(); });
    }
    const ms = nowMs() - t0;
    if (placerStats.stTick !== tick) { placerStats.stTick = tick; placerStats.tickSteps = 0; placerStats.tickMs = 0; }
    placerStats.tickSteps += n; placerStats.tickMs += ms;
    placerStats.maxTickSteps = Math.max(placerStats.maxTickSteps, placerStats.tickSteps);
    placerStats.maxTickMs = Math.max(placerStats.maxTickMs, placerStats.tickMs);
    if (!all) placerStats.lastMode = "orçamento";
    // descanso do aparelho lento só com o jogador ainda longe (> 160 blocos); mais perto, 1 passo por tick para terminar antes de ele chegar
    if (k < steps.length) system.runTimeout(run, ms > heavy && near > 160 ? Math.max(1, WORLDGEN.tileGap ?? 2) : 1); else end(null);
  };
  run();
}

// ------------------------------------------------------------------ escolha de local LONGE (exploração automática)
/** direção do jogador: a do movimento (se andando) ou a da visão; {x, z} normalizado */
export function headingOf(p) {
  try { const v = p.getVelocity(); const n = Math.hypot(v.x, v.z); if (n > 0.05) return { x: v.x / n, z: v.z / n }; } catch { /* ignore */ }
  try { const v = p.getViewDirection(); const n = Math.hypot(v.x, v.z); if (n > 0.01) return { x: v.x / n, z: v.z / n }; } catch { /* ignore */ }
  const a = Math.random() * 6.283; return { x: Math.cos(a), z: Math.sin(a) };
}
/** jogador rápido demais (voo/élitros/montaria) para forçar carregamento de terreno */
export function fastMover(p) {
  try { if (p.isGliding) return true; } catch { /* ignore */ }
  try { const v = p.getVelocity(); return Math.hypot(v.x, v.z) > (WORLDGEN.autoMaxSpeed ?? 0.45) || Math.abs(v.y) > 0.6; } catch { return false; }
}
const ANGLES = [0, 0.42, -0.42, 0.85, -0.85];   // rad: à frente, ±24°, ±49°
/**
 * Procura um local LONGE do jogador p para uma pegada sx x sz: bordas a WORLDGEN.farEdge blocos (mais longe primeiro), à frente do
 * movimento; se nada servir e o jogador não for rápido, WORLDGEN.nearEdge. sizeOf(): [sx, sz] (sorteado de novo a cada local avaliado),
 * conflict(x, z, key) -> motivo|null (sem ler blocos), site(x, z, key) -> {ok, y} (só com a pegada carregada).
 * Avalia no máximo `tries` locais (como antes: 4) e lê poucos blocos (5 por local e a contagem completa só dos que passam).
 * Devolve {x, z, key, miss, y?, edge} (miss > 0: faltam chunks; o local é conferido depois de carregar) ou null.
 */
/** auditoria das cidades: até onde (blocos) o terreno já está carregado na direção (dx, dz) a partir de l (sondagem de 16 em 16) */
export function loadedReach(dim, l, dx, dz, max = 400, y = probeY(dim)) {
  let r = 0; for (let d = 16; d <= max; d += 16) { if (!chunkLoaded(dim, l.x + dx * d, l.z + dz * d, y)) break; r = d; }
  return r;
}
export function pickFarSite(p, pickKey, sizeOf, conflict, site, tries = 4) {
  const dim = p.dimension, l = p.location, h = headingOf(p), fast = fastMover(p);
  const max = fast ? 0 : (WORLDGEN.autoForceMax ?? 81), bands = [...(WORLDGEN.farEdge ?? [200, 168, 136]), ...(fast ? [] : (WORLDGEN.nearEdge ?? []))];
  const y = probeY(dim);
  // Causa do "NÃO" do structsim em voo com R=12: rápido = nada pode ser forçado, então a pegada INTEIRA (borda a 136-200 + largura até 145)
  // precisava já estar carregada; com 12 chunks (192 blocos) de alcance isso nunca acontece e a estrutura grande nunca nascia em voo.
  // Agora, para quem é rápido, a faixa é reduzida até a pegada caber no alcance REAL carregado naquela direção (mínimo fastMinEdge).
  const reach = new Map();
  let evals = 0;
  for (const edge of bands) for (const a of ANGLES) {
    if (evals >= tries) return null;
    const key = pickKey(); if (key === undefined || key === null) return null;
    const [sx, sz] = sizeOf(key), R = Math.max(sx, sz) / 2;
    const dx = h.x * Math.cos(a) - h.z * Math.sin(a), dz = h.x * Math.sin(a) + h.z * Math.cos(a);
    let e2 = edge;
    if (fast) {
      if (!reach.has(a)) reach.set(a, loadedReach(dim, l, dx, dz, 400, y));
      const fit = reach.get(a) - 2 * R - 8;
      if (fit < (WORLDGEN.fastMinEdge ?? 56)) continue;
      e2 = Math.min(edge, fit);
    }
    const d = e2 + R;
    const x = Math.floor(l.x + dx * d), z = Math.floor(l.z + dz * d), x0 = x - (sx >> 1), z0 = z - (sz >> 1);
    if (conflict(x, z, key)) continue;
    // 5 leituras (centro + cantos): rápido demais e algo descarregado -> nem conta
    const probe = [[x, z], [x0, z0], [x0 + sx - 1, z0], [x0, z0 + sz - 1], [x0 + sx - 1, z0 + sz - 1]].filter(([a2, b2]) => !chunkLoaded(dim, a2, b2, y)).length;
    if (probe && !max) continue;
    const miss = probe ? unloadedCount(dim, x0, z0, sx, sz, max) : 0;
    if (miss > max) continue;
    evals++;
    if (miss) return { x, z, key, miss, edge: e2 };
    const s = site(x, z, key); if (!s?.ok) continue;
    return { x, z, key, miss: 0, y: s.y, edge: e2 };
  }
  return null;
}

// ------------------------------------------------------------------ auditoria das cidades: calço da fundação depois de colocar
const SOLIDLESS = (b) => !b || b.isAir || b.isLiquid;
/**
 * Confere a base de uma estrutura recém-colocada (origem x0,y0,z0; pegada sx x sz): em TODA coluna, se o bloco da base (y0) é sólido e o de baixo é
 * ar/líquido, preenche até o chão real com `blk` (máx. `depth`). 8.32: antes só a borda da CAIXA e 1 em cada 4 colunas eram calçadas (arena redonda
 * em declive ficava com a beirada no ar) e um comando por coluna; agora colunas vizinhas saem num `fill` só. Em lotes (`perTick` colunas por tick).
 * A área tem de continuar carregada até o cb({cols, filled}).
 */
export function underpinBox(dim, x0, y0, z0, sx, sz, blk = "minecraft:stone_bricks", cb = null, opts = {}) {
  const depth = opts.depth ?? 48, perTick = opts.perTick ?? 160, lo = heightRange(dim).min, total = sx * sz;
  let i = 0, filled = 0, run = null;   // run: {x, z0, z1, y (mais fundo)}
  const flush = () => { if (!run) return; if (cmd(dim, `fill ${run.x} ${run.y} ${run.z0} ${run.x} ${y0 - 1} ${run.z1} ${blk}`)) filled += run.z1 - run.z0 + 1; run = null; };
  const h = system.runInterval(() => {
    for (let n = 0; n < perTick && i < total; n++, i++) {
      const x = x0 + Math.floor(i / sz), z = z0 + (i % sz);
      if (opts.need && !opts.need(x, z)) { flush(); n -= 0.9; continue; }   // 8.32: levantamento já mostrou chão firme aqui: não lê bloco
      let base, below; try { below = dim.getBlock({ x, y: y0 - 1, z }); base = SOLIDLESS(below) ? dim.getBlock({ x, y: y0, z }) : null; } catch { below = undefined; }
      if (!below || !base || SOLIDLESS(base)) { flush(); continue; }
      let y = y0 - 1, k = 0, b = below;
      while (b && SOLIDLESS(b) && y > lo && k++ < depth) { y--; try { b = dim.getBlock({ x, y, z }); } catch { b = undefined; } }
      if (run && run.x === x && run.z1 === z - 1) { run.z1 = z; run.y = Math.min(run.y, y + 1); } else { flush(); run = { x, z0: z, z1: z, y: y + 1 }; }
    }
    if (i >= total) { system.clearRun(h); flush(); placerStats.underpin = (placerStats.underpin ?? 0) + filled; try { cb?.({ cols: total, filled }); } catch { /* ignore */ } }
  }, 1);
}

/**
 * Trabalho completo e enfileirado: carrega a pegada inteira, coloca e chama cb({ok, err, at}).
 * at = origem real (já ajustada à altura).
 */
export function placeQueued(dim, id, origin, size, cb, timeout, auto = false) {
  enqueue((done) => {
    const o = clampOrigin(dim, origin, size);
    holdRegion(dim, o.x, o.z, size[0], size[2], (ok, why, release) => {
      const fin = (res) => { try { cb(res); } catch (e) { console.warn(`[Etheria] colocação ${id} cb: ${e}`); } release(); done(); };
      if (!ok) return fin({ ok: false, err: `chunks não carregados: ${why}`, at: o });
      placeFileAsync(dim, id, o, (err) => fin(err ? { ok: false, err, at: o } : { ok: true, at: o }));
    }, timeout, auto);
  });
}

/** limpeza de tickingareas deixados por versões antigas (que podiam esgotar o limite de 10 do mundo) */
export function startPlacer() {
  system.runTimeout(() => {
    // 6.36: os slots só são limpos se nenhum trabalho estiver usando (antes, isto apagava as áreas do nascimento em Tempest no meio do carregamento)
    try { const d = world.getDimension("minecraft:overworld"); for (const n of LEGACY) cmd(d, `tickingarea remove ${n}`); if (!running) freeSlots(d); } catch { /* ignore */ }
  }, 2);
}
