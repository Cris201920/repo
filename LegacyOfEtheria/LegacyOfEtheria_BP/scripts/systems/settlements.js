// systems/settlements.js - TERRITÓRIOS do mundo vivo: Dwargon, Cidadela Carmesim, Acampamento da Horda e Santuário do Mestre.
// v2 (cidades reconstruídas; auditoria em docs/auditoria_cidades.md):
//  (1) LOCAL: candidatos em volta do ponto de data/factions.js (distância/ângulo); descarta, sem ler blocos, os que colidem com Tempest,
//      outras cidades, estruturas do worldgen e arenas; os demais são LEVANTADOS (chão sem folhas/troncos, topo com árvores, água e blocos
//      artificiais numa grade de 2 em 2 blocos sobre a pegada inteira + margem) com a área presa pelo núcleo placer.js (fila única, sem
//      estourar o limite de tickingareas). Rejeita água, lava, morro íngreme e construções existentes; fica com o melhor.
//  (2) PLANO: systems/citygen.js (puro e determinístico) a partir do levantamento salvo -> ruas em grafo com degrau <= 1, lotes sem
//      sobreposição, fundação até o chão real e limpeza até o topo real, muralha/portões/torres, distritos e identidade por estilo.
//  (3) OBRA: comandos fill com orçamento de BLOCOS e de comandos por tick; antes de cada comando confere se os chunks dele estão
//      carregados (senão ESPERA e pede a área de novo, nunca pula); progresso salvo (retoma depois de reiniciar sem duplicar: todas as
//      operações são idempotentes e a ordem é a mesma); comando que falha é repetido e só então registrado.
//  (4) VERIFICAÇÃO: cada coluna de fundação é conferida no mundo real (o levantamento é de 2 em 2 blocos) e completada até o chão;
//      o piso é amostrado; faltou algo -> uma nova passada completa (idempotente). Só então built = 1.
//  (5) NPCs em pontos do plano (rua livre perto do prédio do papel, guarda no portão), conferidos (chão + 2 de ar) antes de nascer.
// Mundos antigos: cidade v1 já construída continua como está (nada é apagado); v1 incompleta é concluída com o gerador novo no mesmo lugar;
// "!aldeia refazer <id>" reconstrói no mesmo lugar com o gerador novo.
import { world, system } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { SETTLEMENT_LIST, TEMPEST_EXTRA, FACTIONS } from "../data/factions.js";
import { tempestInfo } from "./tempest.js";
import { say } from "../core/utils.js";
import { enqueue, holdRegion, heightRange } from "./placer.js";
import { wgRecords } from "./worldgen.js";
import { isProtectedPos } from "./arenas.js";
import { lairOverlap } from "./lairstore.js";
import { CITY_VER, planCity, toJobs, samplePoints, makeSurvey, encodeSurvey, decodeSurvey, scoreSite, extentOf, seedOf, styleOf } from "./citygen.js";

const KEY = "etheria:settle", SKEY = (id) => `etheria:settle_s_${id}`;
const LEGACY_AREA = "etheria_st";
const BUILD_NEAR = 128, SPAWN_NEAR = 80, RESPAWN_CD = 6000, ORC_CD = 12000;
export const CITY = { blocksPerTick: 6000, cmdsPerTick: 16, fastBlocks: 24000, fastCmds: 64, surveyPerTick: 220, verifyPerTick: 300, saveEvery: 30, retry: 3 };
// candidatos (dx, dz) em volta do ponto base: o próprio, anel de 70 e anel de 150
const OFFS = [[0, 0]];
for (const r of [70, 150]) for (let a = 0; a < 8; a++) OFFS.push([Math.round(Math.cos(a * Math.PI / 4) * r), Math.round(Math.sin(a * Math.PI / 4) * r)]);

let S = null, busy = false, tick = 0;
const cd = new Map();
export const cityStats = { surveys: 0, jobs: 0, cmds: 0, blocks: 0, fails: 0, waits: 0, rehold: 0, underpin: 0, repairs: 0, maxTickBlocks: 0, maxTickCmds: 0, log: [] };
const logc = (m) => { cityStats.log.push(m); if (cityStats.log.length > 40) cityStats.log.shift(); };

function load() {
  if (S) return S;
  try { S = JSON.parse(world.getDynamicProperty(KEY) ?? "{}"); } catch { S = {}; }
  if (!S || typeof S !== "object") S = {};
  return S;
}
function save() { try { world.setDynamicProperty(KEY, JSON.stringify(S)); } catch { /* ignore */ } }
const ow = () => world.getDimension("minecraft:overworld");
function cmd(dim, c) { try { dim.runCommand(c); return true; } catch { return false; } }
function blockAt(dim, x, y, z) { try { return dim.getBlock({ x, y, z }); } catch { return undefined; } }
const isV2 = (s) => s?.ver === CITY_VER;

/** v1: ponto de entrada da praça (mantido para cidades antigas) */
export function entryOf(def, q) {
  if (isV2(q) && q.entry) return { x: q.x + q.entry.x + 0.5, y: q.entry.y, z: q.z + q.entry.z + 0.5, yaw: q.entry.yaw };
  return { x: q.x + 0.5, y: q.y + 1, z: q.z + (def.style === "hermit" ? 5 : 8) + 0.5, yaw: 180 };
}
function standOk(dim, x, y, z) { const g = blockAt(dim, x, y - 1, z), a = blockAt(dim, x, y, z), b = blockAt(dim, x, y + 1, z); return !!(g && a && b && !g.isAir && !g.isLiquid && a.isAir && b.isAir); }
function entryValid(dim, def, q) { const e = entryOf(def, q); return standOk(dim, Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)); }

export function settlementInfo(id) { const s = load()[id]; return s?.x !== undefined ? { x: s.x, y: s.y, z: s.z, built: !!s.built } : null; }

// ------------------------------------------------------------ levantamento do terreno
const SOFT = /leaves|log|wood|vine|snow_layer|bamboo|cactus|mushroom|azalea|moss_carpet|tall|short_grass|^minecraft:grass$|fern|flower|petals|dead_bush|sugar_cane|kelp|seagrass|waterlily|lily_pad|sapling|berry|propagule|roots$|torch|lantern/;
const ART = /planks|bricks|cobblestone|glass|wool|concrete|terracotta|chest|barrel|fence|door|slab|stairs|quartz|polished|chiseled|lantern|bookshelf|crafting|furnace|carpet|_wall$|bed$|smooth_stone|hay_block/;
/** lê uma coluna: g = chão (sem folhas/troncos/plantas), t = topo (com árvores), wet, art */
function readColumn(dim, x, z) {
  let b; try { b = dim.getTopmostBlock({ x, z }); } catch { return null; }
  const hr = heightRange(dim);
  if (!b) return { g: hr.min, t: hr.min, wet: false, art: false };
  const t = b.location.y; let n = 0;
  while (b && SOFT.test(b.typeId) && n++ < 40) { const nb = blockAt(dim, x, b.location.y - 1, z); if (!nb) return null; b = nb; while (b && b.isAir && n++ < 40) b = blockAt(dim, x, b.location.y - 1, z); }
  if (!b) return null;
  const id = b.typeId, wet = !!b.isLiquid || /water|lava|ice/.test(id);
  return { g: b.location.y, t, wet, art: ART.test(id) };
}
/** levanta a grade inteira do plano em lotes (orçamento por tick); cb(S|null) */
function survey(dim, def, cx, cz, cb, perTick = CITY.surveyPerTick) {
  const pts = samplePoints(def), reads = new Array(pts.length); let i = 0, miss = 0;
  const h = system.runInterval(() => {
    for (let n = 0; n < perTick && i < pts.length; n++, i++) {
      const r = readColumn(dim, cx + pts[i][0], cz + pts[i][1]);
      if (!r) { if (++miss > 40) { system.clearRun(h); return cb(null); } i--; break; }   // chunk ainda não pronto: tenta no próximo tick
      reads[i] = r;
    }
    if (i >= pts.length) { system.clearRun(h); cityStats.surveys++; cb(makeSurvey(def, reads)); }
  }, 1);
}

// ------------------------------------------------------------ conflitos (sem ler blocos)
function conflictOf(def, x, z) {
  const E = extentOf(def);
  try { const t = tempestInfo(); if (t && Math.hypot(x - (t.x - 32), z - (t.z - 32)) < 140 + E) return "Tempest"; } catch { /* ignore */ }
  if (lairOverlap(x - E, z - E, 2 * E + 1, 2 * E + 1, 16)) return "covil";   // 8.32
  const st = load();
  for (const o of SETTLEMENT_LIST) { if (o.id === def.id) continue; const s = st[o.id]; if (s?.x !== undefined && Math.hypot(x - s.x, z - s.z) < E + extentOf(o) + 24) return o.name; }
  try { for (const r of wgRecords()) { if (r.d !== "minecraft:overworld") continue; if (Math.hypot(x - r.x, z - r.z) < E + Math.max(r.sx ?? 64, r.sz ?? 64) / 2 + 16) return `estrutura ${r.k}`; } } catch { /* ignore */ }
  try { const dim = ow(); for (const [a, b] of [[0, 0], [E, E], [-E, E], [E, -E], [-E, -E], [0, E], [0, -E], [E, 0], [-E, 0]]) if (isProtectedPos(dim, x + a, 70, z + b)) return "arena"; } catch { /* ignore */ }
  return null;
}

// ------------------------------------------------------------ escolha do local (um trabalho na fila do placer por candidato)
function findSite(def, done, opts = {}) {
  const dim = ow(); let sp; try { sp = world.getDefaultSpawnLocation(); } catch { sp = { x: 0, z: 0 }; }
  const a = def.angle * Math.PI / 180, bx = sp.x + Math.cos(a) * def.dist, bz = sp.z + Math.sin(a) * def.dist;
  const E = extentOf(def);
  const cands = opts.at ? [[opts.at.x, opts.at.z]] : OFFS.map(([dx, dz]) => [Math.round(bx + dx), Math.round(bz + dz)]).filter(([x, z]) => !conflictOf(def, x, z));
  let best = null, i = 0;
  const finish = () => done(best);
  const next = () => {
    if (i >= cands.length) return finish();
    const [x, z] = cands[i++];
    enqueue((release) => holdRegion(dim, x - E, z - E, 2 * E + 1, 2 * E + 1, (ok, why, rel) => {
      const end = (stop) => { rel(); release(); if (stop) finish(); else system.runTimeout(next, 2); };
      if (!ok) { logc(`${def.id}: candidato ${x},${z} sem carregar (${why})`); return end(false); }
      survey(dim, def, x, z, (Sv) => {
        if (!Sv) return end(false);
        const sc = scoreSite(def, Sv);
        if (opts.at) { sc.ok = true; sc.why = null; }   // refazer/concluir no mesmo lugar: aceita
        logc(`${def.id}: ${x},${z} nota ${sc.score.toFixed(1)} ${sc.ok ? "ok" : sc.why}`);
        if (!best || (sc.ok && !best.ok) || (sc.ok === best.ok && sc.score < best.score)) best = { x, z, y: sc.y0, ok: sc.ok, score: sc.score, why: sc.why, S: Sv };
        end(sc.ok && sc.score < 6);
      });
    }, 600));
  };
  next();
}

// ------------------------------------------------------------ obra
const PLANS = new Map();   // id -> {plan, jobs} (cache da sessão)
function planOf(def, s) {
  const c = PLANS.get(def.id); if (c && c.x === s.x && c.z === s.z && c.seed === s.seed) return c;
  let enc; try { enc = JSON.parse(world.getDynamicProperty(SKEY(def.id)) ?? "null"); } catch { enc = null; }
  if (!enc) return null;
  const plan = planCity(def, decodeSurvey(enc), s.seed), jobs = toJobs(plan, s.x, s.z);
  const r = { x: s.x, z: s.z, seed: s.seed, plan, jobs }; PLANS.set(def.id, r); return r;
}
/** chunks (cx,cz) que a caixa toca, todos carregados? (cache por tick) */
const chunkMemo = new Map(); let chunkMemoTick = -1;
function boxLoaded(dim, x1, z1, x2, z2, y) {
  if (chunkMemoTick !== system.currentTick) { chunkMemo.clear(); chunkMemoTick = system.currentTick; }
  for (let cx = Math.floor(x1 / 16); cx <= Math.floor(x2 / 16); cx++) for (let cz = Math.floor(z1 / 16); cz <= Math.floor(z2 / 16); cz++) {
    const k = cx * 100003 + cz; let v = chunkMemo.get(k);
    if (v === undefined) { v = !!blockAt(dim, cx * 16 + 8, y, cz * 16 + 8); chunkMemo.set(k, v); }
    if (!v) return false;
  }
  return true;
}
/** roda a obra (fase build -> verify -> done) dentro de um trabalho da fila do placer; cb(ok) */
function runBuild(def, s, cb, fast = false) {
  const dim = ow(), P = planOf(def, s);
  if (!P) { logc(`${def.id}: sem levantamento salvo`); return cb(false); }
  const { plan, jobs } = P, E = plan.E, probeY = Math.max(heightRange(dim).min, Math.min(plan.y0, heightRange(dim).max - 1));
  const BL = fast ? CITY.fastBlocks : CITY.blocksPerTick, CM = fast ? CITY.fastCmds : CITY.cmdsPerTick;
  enqueue((release) => {
    let rel = () => {}, h = null, held = false, wait = 0, tries = 0, sinceSave = 0, vi = 0, missingFloor = 0;
    const stop = (ok) => { if (h !== null) system.clearRun(h); h = null; rel(); release(); save(); cb(ok); };
    const hold = (then) => holdRegion(dim, s.x - E, s.z - E, 2 * E + 1, 2 * E + 1, (ok, why, r) => { rel = r; held = ok; if (!ok) { logc(`${def.id}: área não carregou (${why})`); stop(false); } else then(); }, 600);
    const step = () => {
      try {
        if (s.ph === "build") {
          let blocks = 0, n = 0;
          while (s.prog < jobs.length && n < CM) {
            const [c, vol, x1, z1, x2, z2] = jobs[s.prog];
            if (n && blocks + vol > BL) break;
            if (!boxLoaded(dim, x1, z1, x2, z2, probeY)) {       // chunk fora: espera (nunca pula); depois de 5 s pede a área de novo
              cityStats.waits++;
              if (++wait > 100) { wait = 0; cityStats.rehold++; save(); rel(); held = false; system.clearRun(h); h = null; return hold(() => { h = system.runInterval(step, 1); }); }
              break;
            }
            wait = 0;
            if (cmd(dim, c)) { s.prog++; tries = 0; blocks += vol; n++; cityStats.cmds++; cityStats.blocks += vol; }
            else if (++tries >= CITY.retry) { cityStats.fails++; (s.bad ??= []).push(s.prog); logc(`${def.id}: comando falhou: ${c}`); s.prog++; tries = 0; }
            else break;
            if (++sinceSave >= CITY.saveEvery) { sinceSave = 0; save(); }
          }
          cityStats.maxTickBlocks = Math.max(cityStats.maxTickBlocks, blocks); cityStats.maxTickCmds = Math.max(cityStats.maxTickCmds, n);
          if (s.prog >= jobs.length) { s.ph = "verify"; s.vi = 0; save(); }
          return;
        }
        if (s.ph === "verify") {
          // fundação: o levantamento é de 2 em 2 blocos -> confere cada coluna no mundo real e completa até o chão
          vi = s.vi ?? 0;
          for (let n = 0; n < CITY.verifyPerTick && vi < plan.supports.length; n++, vi++) {
            const [lx, lz, bot, y] = plan.supports[vi], x = s.x + lx, z = s.z + lz;
            const f = blockAt(dim, x, y, z); if (!f) { vi--; break; }
            if (f.isAir) missingFloor++;
            let yy = bot - 1, b = blockAt(dim, x, yy, z);
            if (!b || !(b.isAir || b.isLiquid)) continue;
            const lo = heightRange(dim).min; let k = 0;
            while (b && (b.isAir || b.isLiquid) && yy > lo && k++ < 64) { yy--; b = blockAt(dim, x, yy, z); }
            if (cmd(dim, `fill ${x} ${yy + 1} ${z} ${x} ${bot - 1} ${z} minecraft:${styleOf(def).pal.found}`)) cityStats.underpin++;
          }
          s.vi = vi;
          if (vi < plan.supports.length) return;
          const bad = (s.bad ?? []).length;
          if ((missingFloor > 0 || bad) && (s.rep ?? 0) < 1) {   // faltou bloco: uma passada completa de novo (idempotente)
            s.rep = (s.rep ?? 0) + 1; s.prog = 0; s.bad = []; s.ph = "build"; cityStats.repairs++; logc(`${def.id}: reparo (${missingFloor} pisos, ${bad} comandos)`); missingFloor = 0; save(); return;
          }
          s.ph = "done"; s.built = 1; s.y = plan.y0; s.npc = plan.npcs; s.mob = plan.mobs; s.entry = plan.entry; s.vi = 0; save();
          return stop(true);
        }
        stop(s.ph === "done");
      } catch (e) { console.warn(`[Etheria] cidade ${def.id}: ${e}`); stop(false); }
    };
    hold(() => { h = system.runInterval(step, 1); });
  });
}
/** prepara o estado v2 (levantamento salvo) e constrói; cb(ok) */
function startCity(def, s, cb, fast = false) {
  if (!s.ph || s.ph === "done" && !s.built) { s.ph = "build"; s.prog = 0; s.bad = []; s.rep = 0; }
  runBuild(def, s, cb, fast);
}
function locateAndSave(def, cb, opts = {}) {
  findSite(def, (b) => {
    if (!b) return cb(null);
    const st = load(), old = st[def.id] ?? {};
    st[def.id] = { x: b.x, y: b.y, z: b.z, built: 0, spawned: 0, ver: CITY_VER, seed: seedOf(def.id, b.x, b.z), ph: "build", prog: 0, bad: [], rep: 0, rough: b.ok ? 0 : 1, legacy: old.legacy ?? (old.x !== undefined && !old.ver ? 1 : 0) };
    try { world.setDynamicProperty(SKEY(def.id), JSON.stringify(encodeSurvey(b.S, b.y))); } catch (e) { console.warn(`[Etheria] cidade ${def.id}: levantamento não salvo: ${e}`); }
    PLANS.delete(def.id); save();
    if (!b.ok) logc(`${def.id}: nenhum local ideal; usando o melhor (${b.why})`);
    cb(st[def.id]);
  }, opts);
}

function nearestPlayer(x, z, max) {
  let best = null, bd = max * max;
  for (const p of world.getAllPlayers()) {
    if (p.dimension.id !== "minecraft:overworld") continue;
    const dx = p.location.x - x, dz = p.location.z - z, d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// ------------------------------------------------------------ NPCs
function standAt(dim, x, y, z, rad = 4) {
  for (const dy of [0, 1, -1]) for (let r = 0; r <= rad; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    if (standOk(dim, x + dx, y + dy, z + dz)) return { x: x + dx + 0.5, y: y + dy, z: z + dz + 0.5 };
  }
  return null;
}
function ensureNpcs(key, c, npcs, mobs, spots, mobSpots) {
  const dim = ow();
  if (!blockAt(dim, c.x, c.y, c.z)) return;
  const tag = "st_" + key, have = {}, haveMob = {};
  let ents; try { ents = dim.getEntities({ tags: [tag], location: { x: c.x, y: c.y, z: c.z }, maxDistance: 110 }); } catch { return; }
  for (const e of ents) { if (e.typeId.startsWith("etheria:npc_")) have[e.typeId] = (have[e.typeId] ?? 0) + 1; else haveMob[e.typeId] = (haveMob[e.typeId] ?? 0) + 1; }
  const first = !c.st.spawned, now = system.currentTick;
  const need = [], cnt = {};
  npcs.forEach(([role, dx, dz], i) => { const t = "etheria:npc_" + role; cnt[t] = (cnt[t] ?? 0) + 1; if (cnt[t] > (have[t] ?? 0)) need.push([t, i, dx, dz]); });
  const mneed = []; let mi = 0; for (const [t, n] of mobs ?? []) for (let k = (haveMob[t] ?? 0); k < n; k++) mneed.push([t, mi++, k]);
  if (!first && now - (cd.get(key) ?? -1e9) < RESPAWN_CD) return;
  if (!need.length && !mneed.length) { if (first) { c.st.spawned = 1; save(); } return; }
  const at = (sp, dx, dz) => sp ? standAt(dim, c.x + sp[0], sp[1], c.z + sp[2], 3) : standAt(dim, c.x + dx, c.y + 1, c.z + dz);
  for (const [t, i, dx, dz] of need) {
    const pos = at(spots?.[i], dx, dz); if (!pos) continue;
    try { const e = dim.spawnEntity(t, pos); e.addTag(tag); } catch { /* tenta no próximo ciclo */ }
  }
  if (!first || mneed.length) for (const [t, i, k] of mneed) {
    if (!first && now - (cd.get(key + "m") ?? -1e9) < ORC_CD) break;
    const pos = at(mobSpots?.[i % Math.max(1, mobSpots?.length ?? 0)], (k % 2 ? 1 : -1) * (5 + k * 2), 3 + k * 2); if (!pos) continue;
    try { const e = dim.spawnEntity(t, pos); e.addTag(tag); } catch { /* ignore */ }
    cd.set(key + "m", now);
  }
  cd.set(key, now); if (first) { c.st.spawned = 1; save(); }
}

// ------------------------------------------------------------ laço principal (barato: 1 passo por 40 ticks)
function announce(def, s) { const q = nearestPlayer(s.x, s.z, 200); if (q) say(q, `§6[Mundo] §f${FACTIONS[def.faction].color}${def.name}§f foi avistada em §e${s.x}, ${s.z}§f. Veja os territórios em §eRelógio > Mundo e Facções§f.`); }
function step() {
  if (world.getAllPlayers().length === 0 || busy) return;
  tick++;
  const st = load();
  for (const def of SETTLEMENT_LIST) {
    const s = st[def.id];
    if (!s || s.x === undefined) { if (tick > 3) { busy = true; locateAndSave(def, () => { busy = false; }); } return; }
    if (!s.built) {
      if (!nearestPlayer(s.x, s.z, BUILD_NEAR + extentOf(def))) continue;
      busy = true;
      if (!isV2(s)) {   // v1 incompleta: conclui com o gerador novo no mesmo lugar (o que já existe é sobrescrito na pegada)
        locateAndSave(def, (n) => { busy = false; if (n) n.legacy = 1; save(); }, { at: { x: s.x, z: s.z } });
        return;
      }
      startCity(def, s, (ok) => { busy = false; if (ok) announce(def, s); });
      return;
    }
    if (nearestPlayer(s.x, s.z, SPAWN_NEAR + extentOf(def))) ensureNpcs(def.id, { x: s.x, y: s.y, z: s.z, st: s }, def.npcs, def.mobs, isV2(s) ? s.npc : null, isV2(s) ? s.mob : null);
  }
  const ti = tempestInfo();
  if (ti && ti.done >= Math.ceil(ti.total * 0.5) && nearestPlayer(ti.x, ti.z, SPAWN_NEAR + 10)) {
    if (!st.tempest) st.tempest = {};
    ensureNpcs("tempest", { x: ti.x, y: ti.y, z: ti.z, st: st.tempest }, TEMPEST_EXTRA, []);
  }
}

export function startSettlements() {
  system.runTimeout(() => cmd(ow(), `tickingarea remove ${LEGACY_AREA}`), 5);   // área própria da v1 (agora tudo passa pelo placer)
  system.runInterval(step, 40);
}

// ------------------------------------------------------------ comando: !aldeia [lista | tp <id> | refazer <id> | diag]
export function settlementsCmd(p, args) {
  const a = (args[0] ?? "").toLowerCase(), admin = isAdmin(p), st = load();
  if (a === "diag") { if (!admin) return say(p, "§cSem permissão."); for (const l of cityStats.log.slice(-10)) say(p, `§7${l}`); return say(p, `§7obra: ${cityStats.cmds} comandos, ${cityStats.blocks} blocos, falhas ${cityStats.fails}, esperas ${cityStats.waits}, fundação completada ${cityStats.underpin}`); }
  if (a === "tp" || a === "refazer") {
    if (!admin) return say(p, "§cSem permissão.");
    const s = st[args[1]]; if (!s || s.x === undefined) return say(p, "§7Território desconhecido ou ainda não localizado. Ids: " + SETTLEMENT_LIST.map((d) => d.id).join(", "));
    const def = SETTLEMENT_LIST.find((d) => d.id === args[1]);
    if (!def) return say(p, "§cTerritório inválido.");
    if (a === "tp") {
      return ensureSettlement(def, (pos) => {
        if (!pos) return say(p, "§cNão foi possível construir o território agora, tente de novo.");
        try { p.teleport({ x: pos.x, y: pos.y, z: pos.z }, { rotation: { x: 0, y: pos.yaw ?? 0 } }); say(p, "§aTeleportado."); } catch { say(p, "§cTeleporte falhou."); }
      });
    }
    // reconstrução no MESMO lugar com o gerador novo (novo levantamento quando o jogador chegar perto)
    st[args[1]] = { x: s.x, y: s.y, z: s.z, built: 0, spawned: 0, legacy: 1 }; PLANS.delete(def.id); save();
    return say(p, "§aO território será reconstruído (gerador novo, mesmo lugar) quando você chegar perto.");
  }
  for (const d of SETTLEMENT_LIST) { const s = st[d.id]; say(p, `${FACTIONS[d.faction].color}${d.name}§7: ${s?.x !== undefined ? `§f${s.x}, ${s.z} §7(${Math.round(Math.hypot(s.x - p.location.x, s.z - p.location.z))} blocos${s.built ? "" : s.ph === "build" && s.prog ? `, em obra ${s.prog}` : ", ainda não visitado"})` : "ainda sendo localizado"}`); }
}
// ------------------------------------------------------------ garantia para a sala de origem / viagem: a cidade está construída antes do teleporte
/** cb({x,y,z,yaw}) com o ponto de entrada da cidade já construída, ou cb(null). Construção única, retomável, sem duplicar. */
export function ensureSettlement(def, cb, tries = 0) {
  if (busy) { if (tries > 600) return cb(null); return system.runTimeout(() => ensureSettlement(def, cb, tries + 1), 20); }
  const dim = ow(), st = load(), E = extentOf(def);
  const check = (q) => {
    if (entryValid(dim, def, q)) return entryOf(def, q);
    const e = entryOf(def, q), pos = standAt(dim, Math.floor(e.x), Math.floor(e.y), Math.floor(e.z), 5);   // entrada obstruída: o ponto livre mais perto
    return pos ? { ...pos, yaw: e.yaw } : null;
  };
  busy = true;
  const fin = (r) => { busy = false; cb(r); };
  const existing = st[def.id];
  if (existing && existing.x !== undefined && existing.built) {
    return enqueue((release) => holdRegion(dim, existing.x - 8, existing.z - 8, 17, 17, (ok, why, rel) => { const r = ok ? check(existing) : null; rel(); release(); fin(r); }, 400));
  }
  const build = (q) => startCity(def, q, (ok) => {
    if (!ok) return fin(null);
    try { ensureNpcs(def.id, { x: q.x, y: q.y, z: q.z, st: q }, def.npcs, def.mobs, q.npc, q.mob); } catch { /* o laço principal completa */ }
    enqueue((release) => holdRegion(dim, q.x - E, q.z - E, 2 * E + 1, 2 * E + 1, (ok2, why, rel) => { const r = ok2 ? check(q) : null; rel(); release(); fin(r); }, 400));
  }, true);
  if (existing && existing.x !== undefined && isV2(existing)) return build(existing);
  locateAndSave(def, (n) => { if (!n) return fin(null); build(n); }, existing && existing.x !== undefined ? { at: { x: existing.x, z: existing.z } } : {});
}

export const __test = { load, save, planOf, PLANS, conflictOf, readColumn, CITY, reset: () => { S = null; busy = false; PLANS.clear(); } };
