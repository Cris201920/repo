// systems/worldgen.js - ESTRUTURAS NOVAS DO MUNDO (6.25): reino de Milim, reino dos homens-lagarto, vilas de ogros, acampamentos goblins, ruínas, caverna de Veldora,
// domínios de Guy e Veldanava. Dados: data/wgen.gen.js (gerado por tools/wg_emit.py). Colocação INSTANTÂNEA (uma chamada structureManager.place).
// Regras de posicionamento (geração aleatória): solo plano (variação máx. por tipo), sem água sob a pegada, solo compatível com a facção/bioma, água/lama por perto
// (lagartos), distância mínima de Tempest, das cidades/assentamentos, do spawn do mundo, das arenas de boss e de qualquer outra estrutura já gerada (registro salvo no mundo).
// Tempest, Luminus (boss) e as cidades existentes NÃO são tocadas por este sistema.
import { world, system, ItemStack } from "@minecraft/server";
import { WGEN } from "../data/wgen.gen.js";
import { LAIRS } from "../data/lairs.gen.js";
import { lairSites, lairCenter, lairDef } from "./lairstore.js";
import { DUNGEONS, DG_LOOT } from "../data/dungeons.gen.js";
import { SETTLEMENT_LIST } from "../data/factions.js";
import { isProtectedPos } from "./arenas.js";
import { holdRegion, placeFileAsync, enqueue, clampOrigin, placerBusy, structureSize, pickFarSite, underpinBox } from "./placer.js";
import { inCombat } from "./combat.js";
import { settlementInfo } from "./settlements.js";
import { tempestInfo } from "./tempest.js";
import { say, toast } from "../core/utils.js";
import { WORLDGEN } from "../config.js";
import { NATIVE } from "../data/natgen.gen.js";
import { rollTomes } from "./tomes.js";

const REC = "etheria:wgrec", SEEN = "etheria:wgseen", MAX_REC = 80, CELL = 320, TICK = 600;
Object.assign(WGEN, DUNGEONS, LAIRS);   // 8.8: masmorras dos chefes por região (local escolhido por systems/dungeons.js; ficam fora do sorteio comum abaixo). 8.32: covis dos chefes (systems/genesis.js)
export const wgKeys = () => Object.keys(WGEN);
export { WGEN };
export const results = new Map();   // chave -> {ok, at, err, tick, chests, mobs}

const rd = (k, d) => { try { const r = JSON.parse(world.getDynamicProperty(k) ?? ""); return r ?? d; } catch { return d; } };
// 9.2 (desempenho): o registro (até ~140 entradas em JSON) era lido e analisado várias vezes por segundo (progresso, moradores, masmorras).
// Agora fica em cache; só este módulo grava a chave REC (wr), que invalida o cache. Cada chamada recebe uma CÓPIA rasa (quem dá push não suja o cache).
let recCache = null;
const wr = (k, v) => { if (k === REC) recCache = null; try { world.setDynamicProperty(k, JSON.stringify(v)); } catch { /* ignore */ } };
const records = () => { if (!recCache) { const r = rd(REC, []); recCache = Array.isArray(r) ? r : []; } return recCache.slice(); };
/** 6.44: registro das estruturas geradas (usado por systems/residents.js para povoar reinos/domínios) */
export const wgRecords = () => records();
/** 9.0: registra uma estrutura de geração nativa ativada por systems/natgen.js (mesmo formato do registro do colocador) */
export function addRecord(r) { const rec = records(); rec.push(r); wr(REC, trimRec(rec)); }
/** guarda as últimas MAX_REC colocadas por script e as últimas 60 nativas (as nativas não empurram os reinos para fora do registro) */
const trimRec = (rec) => [...rec.filter((q) => !q.nat).slice(-MAX_REC), ...rec.filter((q) => q.nat).slice(-60)];
const blockAt = (dim, x, y, z) => { try { return dim.getBlock({ x, y, z }); } catch { return undefined; } };

const LOOT = {
  1: [["minecraft:bread", 2, 5, 0.8], ["minecraft:arrow", 6, 16, 0.6], ["minecraft:iron_ingot", 1, 4, 0.6], ["etheria:goblin_ear", 1, 3, 0.5], ["etheria:hp_potion_s", 1, 2, 0.4], ["minecraft:gold_nugget", 3, 9, 0.5]],
  2: [["minecraft:iron_ingot", 3, 8, 0.8], ["minecraft:gold_ingot", 2, 5, 0.6], ["etheria:mana_crystal", 1, 3, 0.6], ["etheria:hp_potion_s", 1, 3, 0.6], ["minecraft:golden_apple", 1, 1, 0.2], ["etheria:arcane_ingot", 1, 2, 0.3], ["minecraft:emerald", 1, 4, 0.4]],
  3: [["minecraft:diamond", 1, 4, 0.7], ["minecraft:gold_ingot", 4, 10, 0.8], ["etheria:arcane_ingot", 2, 4, 0.6], ["etheria:mana_crystal", 3, 6, 0.8], ["etheria:demonite_shard", 1, 3, 0.5], ["minecraft:enchanted_golden_apple", 1, 1, 0.08], ["minecraft:emerald", 3, 8, 0.7]],
};
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

/** 8.8: baú com loot table própria (BP/loot_tables/etheria/<tabela>.json) via /loot; se o comando falhar, usa a lista equivalente de DG_LOOT */
function lootTable(dim, inv, table, x, y, z) {
  try { const r = dim.runCommand(`loot insert ${x} ${y} ${z} loot "etheria/${table}"`); if (!r || r.successCount > 0) return; } catch { /* sem /loot: lista */ }
  for (const [id, a, c, p] of DG_LOOT[table] ?? []) if (Math.random() < p) { try { inv.addItem(new ItemStack(id, rnd(a, c))); } catch { /* ignore */ } }
}
export function fillChests(dim, key, o) {
  const def = WGEN[key]; let ok = 0, bad = 0;
  for (const [x, y, z, tier] of def.chests) {
    try {
      const b = blockAt(dim, o.x + x, o.y + y, o.z + z), inv = b?.getComponent("minecraft:inventory")?.container;
      if (!inv) { bad++; continue; }
      if (typeof tier === "string") { lootTable(dim, inv, tier, o.x + x, o.y + y, o.z + z); ok++; continue; }
      const L = LOOT[tier] ?? LOOT[1]; let got = 0;
      for (const [id, a, c, p] of L) if (Math.random() < p) { try { inv.addItem(new ItemStack(id, rnd(a, c))); got++; } catch { /* item inexistente: ignora */ } }
      if (!got) try { inv.addItem(new ItemStack(L[0][0], L[0][2])); } catch { /* ignore */ }   // 8.32: baú nunca sai vazio
      try { rollTomes(inv, key, tier); } catch { /* sem tomo */ }   // 8.31
      ok++;
    } catch { bad++; }
  }
  return { ok, bad };
}
function spawnMobs(dim, key, o) {
  const def = WGEN[key]; let n = 0;
  for (const [t, x, y, z] of def.mobs) { try { const e = dim.spawnEntity(t, { x: o.x + x + 0.5, y: o.y + y, z: o.z + z + 0.5 }); try { e.addTag("etheria_smob"); } catch { /* ignore */ } n++; } catch { /* ignore */ } }   // 7.x: guardas da estrutura (o limitador de lag não os remove)
  return n;
}

/** Coloca a estrutura: anchor = {x, z, y (altura do solo no centro)}; o piso da estrutura (índice F) substitui o bloco de solo. cb({ok, at, err}) é SEMPRE chamado.
 *  opts: auto (exploração: força no máximo WORLDGEN.autoForceMax chunks), verify() -> {ok, y, why} (local escolhido LONGE ainda sem
 *  chunks: conferido só depois de carregar; falhou = {ok:false, site:true}), instant (tudo num tick), noMobs. */
export function placeWgen(dim, key, anchor, cb, opts = {}) {
  const def = WGEN[key];
  const done = (res) => { results.set(key, { ...res, tick: system.currentTick }); try { cb?.(res); } catch (e) { console.warn(`[Etheria] wgen ${key} cb: ${e}`); } };
  if (!def) return done({ ok: false, err: `estrutura "${key}" não registrada` });
  const [sx, , sz] = def.size;
  enqueue((next) => {
    const at = (y) => clampOrigin(dim, { x: Math.floor(anchor.x) - (sx >> 1), y: Math.floor(y) - def.floor, z: Math.floor(anchor.z) - (sz >> 1) }, def.size);
    let o = at(anchor.y);
    // pós-8.21: auto = força no máximo a pegada (1 tickingarea, só durante a colocação); ladrilhos com orçamento de tempo por tick (placer.placeFileAsync)
    holdRegion(dim, o.x, o.z, sx, sz, (loaded, why, release) => {
      const fin = (res) => { try { done(res); } finally { release(); next(); } };
      if (!loaded) return fin({ ok: false, err: `chunks não carregados: ${why}` });
      if (opts.verify) {   // local escolhido longe, antes de carregar: só agora dá para conferir o terreno
        let v; try { v = opts.verify(); } catch (e) { v = { ok: false, why: String(e) }; }
        if (!v?.ok) return fin({ ok: false, site: true, err: `local: ${v?.why ?? "?"}` });
        o = at(v.y);
      }
      placeFileAsync(dim, def.id, o, (err) => {
        if (err) { console.warn(`[Etheria] FALHA estrutura ${key} (${def.id}): ${err}`); return fin({ ok: false, err }); }
        const f = blockAt(dim, o.x + (sx >> 1), o.y + def.floor, o.z + (sz >> 1));
        if (!f || f.typeId === "minecraft:air") { console.warn(`[Etheria] estrutura ${key}: piso não encontrado após colocar`); return fin({ ok: false, err: "piso não encontrado após a colocação" }); }
        const rec = records(); rec.push({ k: key, d: dim.id, x: o.x + (sx >> 1), z: o.z + (sz >> 1), y: o.y, sep: def.sep, sx, sz }); wr(REC, trimRec(rec));
        const loot = fillChests(dim, key, o), mobs = (opts.noMobs || def.manual) ? 0 : spawnMobs(dim, key, o);
        // auditoria das cidades: colunas da base suspensas (borda em declive) recebem calço até o chão real (reinos aéreos: não).
        // 8.32: a área só é solta DEPOIS do calço (antes os chunks descarregavam no meio e a beirada ficava no ar)
        const after = (f) => { if (def.realm || def.flat >= 99) return f(); try { underpinBox(dim, o.x, o.y, o.z, sx, sz, "minecraft:stone_bricks", f); } catch { f(); } };
        after(() => fin({ ok: true, at: o, center: { x: o.x + (sx >> 1), y: o.y + def.floor, z: o.z + (sz >> 1) }, entry: { x: o.x + def.entry[0] + 0.5, y: o.y + def.entry[1], z: o.z + def.entry[2] + 0.5 }, chests: loot.ok, chestsFailed: loot.bad, mobs }));
      }, { instant: !!opts.instant });
    }, 600, !!opts.auto);
  });
}

/** estrutura deste tipo já colocada perto de (x, z)? (anti-duplicação dos comandos manuais) */
export function findWgen(dim, key, x, z, r = 0) {
  const def = WGEN[key]; if (!def) return undefined;
  const R = r || Math.max(def.size[0], def.size[2]);
  return records().find((q) => q.k === key && q.d === dim.id && Math.hypot(q.x - x, q.z - z) < R);
}

// ---------------------------------------------------------------- regras de posicionamento
const LEAF = /leaves|log|vine|snow_layer|bamboo|cactus|mushroom|wood|azalea|moss_carpet|tall|grass$|fern|flower|petals|dead_bush|sugar_cane|kelp|waterlily/;
export function groundAt(dim, x, z) {
  try {
    let b = dim.getTopmostBlock({ x, z }); let n = 0;
    while (b && LEAF.test(b.typeId) && !/grass_block|mossy/.test(b.typeId) && n++ < 30) b = dim.getBlock({ x, y: b.location.y - 1, z });
    return b ?? undefined;
  } catch { return undefined; }
}
/** analisa o local; devolve {ok, y, why} */
export function checkSite(dim, x, z, key, slack = 0) {   // slack (8.32): desnível extra aceito na geração ao abrir o mundo
  // auditoria das cidades: antes só 76% da pegada era amostrada (i,j em ±0,38 do tamanho) e a altura era a do CENTRO (um buraco/morrinho no
  // centro afundava/levantava tudo); agora a grade 7x7 cobre a pegada INTEIRA (bordas incluídas), a altura é a MEDIANA e o desnível abaixo
  // dela não pode passar da fundação própria da estrutura (def.floor camadas sob o piso) nem acima dela do limite def.flat.
  const def = WGEN[key], [sx, , sz] = def.size, rx = (sx >> 1) - 1, rz = (sz >> 1) - 1, re = new RegExp(def.ground);
  let wet = 0, good = 0, n = 0; const ys = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const px = x + Math.round(i * rx / 3), pz = z + Math.round(j * rz / 3), b = groundAt(dim, px, pz);
    if (!b) return { ok: false, why: "chunk não carregado" };
    n++;
    if (b.isLiquid || /water|lava|ice/.test(b.typeId)) { wet++; continue; }
    ys.push(b.location.y);
    if (re.test(b.typeId)) good++;
  }
  if (wet > n * 0.12 && !def.near) return { ok: false, why: "água sob a pegada" };
  if (wet > n * 0.4) return { ok: false, why: "água demais" };
  if (!ys.length) return { ok: false, why: "sem solo" };
  ys.sort((a, b) => a - b);
  const lo = ys[0], hi = ys[ys.length - 1], yc = ys[ys.length >> 1];
  if (hi - lo > def.flat + slack) return { ok: false, why: `terreno irregular (${hi - lo} > ${def.flat})` };
  if (yc - lo > Math.max(2, def.floor + 2) + slack && def.flat < 99) return { ok: false, why: `vala sob a pegada (${yc - lo} > fundação ${def.floor})` };
  if (good < n * 0.5) return { ok: false, why: "solo incompatível com o bioma/facção" };
  if (def.near) {                                          // lagartos: pântano — exige água/lama perto
    const nr = new RegExp(def.near); let hit = false;
    for (let a = 0; a < 16 && !hit; a++) { const d = 18 + (a % 3) * 10, b = groundAt(dim, Math.round(x + d * Math.cos(a * 0.39)), Math.round(z + d * Math.sin(a * 0.39))); if (b && nr.test(b.typeId)) hit = true; }
    if (!hit) return { ok: false, why: "sem pântano/água por perto" };
  }
  return { ok: true, y: yc };
}
/** conflitos: cidades, Tempest, spawn, arenas e outras estruturas já geradas */
export function conflict(dim, x, z, key) { const def = WGEN[key]; return conflictAt(dim, x, z, def.size[0], def.size[2], def.sep); }
/** pós-8.21: o mesmo teste para qualquer pegada sx x sz (também as estruturas clássicas de systems/structures.js) */
export function conflictAt(dim, x, z, sx, sz, sep = 100) {
  const R = Math.max(sx, sz) / 2 + 24;
  if (dim.id === "minecraft:overworld" && Math.hypot(x, z) < 200 + R) return "perto do spawn/Tempest";
  try { const t = tempestInfo(); if (t && Math.hypot(x - t.x, z - t.z) < 260 + R) return "perto de Tempest"; } catch { /* ignore */ }
  try { for (const s of SETTLEMENT_LIST) { const i = settlementInfo(s.id); if (i && Math.hypot(x - i.x, z - i.z) < 120 + R) return `perto de ${s.name}`; } } catch { /* ignore */ }
  if (dim.id === "minecraft:overworld") for (const s of lairSites()) { const c = lairCenter(s); if (Math.hypot(x - c.x, z - c.z) < R + lairDef(s.k).size[0] / 2 + 24) return `perto do covil ${s.k}`; }   // 8.32
  for (const r of records()) { if (r.d !== dim.id) continue; if (Math.hypot(x - r.x, z - r.z) < Math.max(sep, r.sep ?? 100)) return `perto de outra estrutura (${r.k})`; }
  for (const [a, b] of [[0, 0], [sx / 2, 0], [-sx / 2, 0], [0, sz / 2], [0, -sz / 2], [sx / 2, sz / 2], [-sx / 2, -sz / 2]]) if (isProtectedPos(dim, Math.round(x + a), 70, Math.round(z + b))) return "sobreporia arena de boss";
  return null;
}

// ---------------------------------------------------------------- geração aleatória
function pickKey(bag) { const t = bag.reduce((s, k) => s + WGEN[k].w, 0); let r = Math.random() * t; for (const k of bag) { r -= WGEN[k].w; if (r <= 0) return k; } return bag[0]; }
// 6.55: estruturas BÁSICAS (acampamentos, vilas, ruínas, postos = não raras) ~35% menos frequentes: em 35% das células (escolhidas de forma
// fixa pela coordenada, sem salvar nada) só as raras podem surgir. Reinos, lendárias, portais e as CIDADES (systems/settlements.js) não mudam.
export const BASIC_SKIP = 0.35;
export const quietCell = (cx, cz) => { let h = (cx * 73856093) ^ (cz * 19349663); h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) % 1000 < BASIC_SKIP * 1000; };
// 9.3: geração automática uma de cada vez. Pós-8.21: sem espera mínima (WORLDGEN.autoGap 0) e também em voo/élitros, mas o jogador
// rápido (placer.fastMover) só ganha estrutura onde a pegada JÁ está carregada (nada de forçar terreno novo); em combate, nunca.
let lastAuto = -1e9;
export function calmFor(p) {
  try { if (inCombat(p)) return false; } catch { /* ignore */ }
  return true;
}
export const autoReady = () => !placerBusy() && system.currentTick - lastAuto >= (WORLDGEN.autoGap ?? 0);
export const markAuto = () => { lastAuto = system.currentTick; };
/** pós-8.21: local LONGE e à frente (placer.pickFarSite: borda da pegada a 136-200 blocos), para a estrutura ficar pronta antes de ser vista.
 *  key: força o tipo (testes). cb(res) no fim da colocação. Devolve true se começou. */
export function tryGenerate(p, key0, cb) {
  const dim = p.dimension;
  const quiet = quietCell(Math.floor(p.location.x / CELL), Math.floor(p.location.z / CELL));
  const keys = wgKeys();
  const have = new Set(records().map((q) => q.k));
  const roll = () => {
    if (key0) return key0;
    const bag = keys.filter((k) => !WGEN[k].manual && !WGEN[k].dg && k !== "veldanava_dominio" && (!WGEN[k].rare || Math.random() < 0.18) && (WGEN[k].rare || !quiet) && (WORLDGEN.script || !NATIVE[k]) && !(WGEN[k].rare && have.has(k)));   // 8.32: reino/lendária já existente não se repete   // 9.0: as nativas nascem pelo gerador do mundo   // 6.46: Veldanava só na dimensão própria
    return bag.length ? pickKey(bag) : null;
  };
  const site = pickFarSite(p, roll, (k) => [WGEN[k].size[0], WGEN[k].size[2]], (x, z, k) => (k ? conflict(dim, x, z, k) : "sem tipo"), (x, z, k) => checkSite(dim, x, z, k));
  if (!site?.key) return false;
  const key = site.key;
  markAuto();
  placeWgen(dim, key, { x: site.x, y: site.y ?? p.location.y, z: site.z }, (res) => {
    if (res.ok) { if (WORLDGEN.script) say(p, `§6[Etheria] §fVocê sente algo à distância: §e${WGEN[key].name}§7 (${Math.round(res.center.x)}, ${Math.round(res.center.z)})`); try { toast(p, "§6Local descoberto", `§7${WGEN[key].name}`); } catch { /* ignore */ } }
    try { cb?.(res, site); } catch { /* ignore */ }
  }, { auto: true, verify: site.miss ? () => checkSite(dim, site.x, site.z, key) : null });
  return true;
}
export function startWorldgen() {
  if (!WORLDGEN.script && !WORLDGEN.large) return;   // 9.0: tudo nativo / só !gerar
  // pós-8.21: decide a cada decideEvery ticks (antes 600) com a chance proporcional (mesma frequência média de tentativas = mesma raridade)
  const every = WORLDGEN.decideEvery ?? TICK, chance = 0.35 * every / TICK;
  system.runInterval(() => {
    try {
      const seen = rd(SEEN, {}), left = records().filter((q) => !q.nat).length < MAX_REC;
      for (const p of world.getAllPlayers()) {
        if (!left || p.dimension.id !== "minecraft:overworld" || Math.random() > chance) continue;
        if (!autoReady() || !calmFor(p)) continue;   // 9.3: sem contar tentativa (a célula não perde a vez)
        const k = `${Math.floor(p.location.x / CELL)},${Math.floor(p.location.z / CELL)}`, n = seen[k] ?? 0;
        if (n >= 100) continue;
        // local escolhido longe e ainda não carregado: se o terreno não servir depois de carregar, a célula volta a ter a vez
        if (tryGenerate(p, null, (res) => { if (!res.ok && res.site) { const s2 = rd(SEEN, {}); s2[k] = n + 1; wr(SEEN, s2); } })) { seen[k] = 100; wr(SEEN, seen); }
        else { seen[k] = n + 1; if (n % 4 === 0) wr(SEEN, seen); }
      }
    } catch (e) { console.warn(`[Etheria] worldgen: ${e}`); }
  }, every);
}

/** relatório de integridade: a estrutura existe, o tamanho confere, baús e mobs dentro da caixa */
export function verifyWgen() {
  const out = [];
  for (const k of wgKeys()) {
    const d = WGEN[k]; let ok = true, why = "";
    try {
      const s = structureSize(d.id);   // 9.3: original ou ladrilhos
      if (!s) { ok = false; why = "arquivo .mcstructure não encontrado"; }
      else if (s[0] !== d.size[0] || s[1] !== d.size[1] || s[2] !== d.size[2]) { ok = false; why = "tamanho divergente"; }
    } catch (e) { ok = false; why = String(e); }
    const inside = ([x, y, z]) => x >= 0 && y >= 0 && z >= 0 && x < d.size[0] && y < d.size[1] && z < d.size[2];
    if (ok && (!d.chests.every((c) => inside(c)) || !d.mobs.every((m) => inside(m.slice(1))))) { ok = false; why = "baú/mob fora da caixa"; }
    out.push({ id: k, name: d.name, ok, why });
  }
  return out;
}
