// systems/genesis.js - 8.32: GERAÇÃO AO ABRIR O MUNDO. Assim que o primeiro jogador entra (mundo novo ou antigo), ergue em segundo plano os 43 covis
// de todos os chefes (tools/lairs.py, 97-129 blocos), a Cidade de Tempest, as 4 cidades e os reinos, sem esperar ninguém chegar perto.
// Um trabalho por vez, só com a fila de colocação livre (o Altar passa na frente), com descanso quando o aparelho está lento. O estado fica salvo:
// fechou o mundo no meio, continua de onde parou e nada é duplicado.
// Covil: carrega 10x10 chunks (1 tickingarea), levanta o terreno de 4 em 4 blocos, escolhe a posição mais plana DENTRO da área (sem água nem construção),
// limpa morro/árvore acima do piso, coloca os ladrilhos, enche os baús e calça a fundação.
import { world, system } from "@minecraft/server";
import { say, toast } from "../core/utils.js";
import { SETTLEMENT_LIST } from "../data/factions.js";
import { enqueue, holdRegion, placeFileAsync, placerBusy, clampOrigin, underpinBox } from "./placer.js";
import { WGEN, wgRecords, conflictAt, checkSite, placeWgen, fillChests } from "./worldgen.js";
import { column } from "./sitefind.js";
import { lairDef, lairKeys, lairOf, addLair } from "./lairstore.js";
import { tempestReady, tempestInfo, tempestNextTile, locateTempest } from "./tempest.js";
import { ensureSettlement, settlementInfo } from "./settlements.js";

const KEY = "etheria:genesis", BOX = 160, STEP = 4, NP = BOX / STEP, TRIES = 7;
/** distância do spawn por nível do chefe: quanto mais forte, mais longe */
export const ringOf = (lv) => (lv <= 30 ? [360, 520] : lv <= 46 ? [620, 860] : lv <= 55 ? [860, 1120] : lv <= 62 ? [1080, 1360] : lv <= 72 ? [1300, 1600] : lv <= 78 ? [1500, 1800] : [1700, 2100]);
const lairsBy = (a, b) => lairKeys().map((k) => [k, lairDef(k).lvl]).filter(([, l]) => l >= a && l <= b).sort((p, q) => p[1] - q[1]).map(([k]) => "lair:" + k);
const wg = (k, r) => ({ id: "wg:" + k, r });
const JOBS = (() => {
  const L = (a, b) => lairsBy(a, b).map((id) => ({ id })), low = L(0, 30), city = (i) => ({ id: "city:" + SETTLEMENT_LIST[i]?.id });
  // 8.32: primeiro os covis (o que se procura para lutar), com Tempest logo depois dos fracos; reinos e cidades no fim (as cidades também se
  // completam sozinhas se alguém chegar antes)
  return [...low, ...L(31, 46), { id: "tempest" }, ...L(47, 999), wg("milim_reino", [900, 1300]), wg("luminus_reino", [900, 1300]), wg("lagarto_reino", [600, 1000]), wg("ogros_vila", [500, 800]), wg("guy_dominio", [1300, 1700]),
    wg("ninho_taratect", [1100, 1500]), wg("veldora_caverna", [1300, 1700]), wg("veldanava_dominio", [1500, 1900]), city(0), city(2), city(1), city(3)].filter((j) => j?.id && !/undefined/.test(j.id));
})();

let S = null, busy = false, first = 0, t0 = 0, ema = 50, last = 0, restUntil = 0, waited = 0;
const best = new Map();   // trabalho -> melhor terreno visto até agora {x0, z0, y, score}
export const genStats = { scans: 0, timeouts: 0, forced: [], log: [] };
const log = (m) => { genStats.log.push(m); if (genStats.log.length > 60) genStats.log.shift(); };
function load() {
  if (S) return S;
  try { S = JSON.parse(world.getDynamicProperty(KEY) ?? "null"); } catch { S = null; }
  if (!S || S.v !== 1) S = { v: 1, a: Math.random() * 6.283, ok: {}, skip: {}, t: {}, cur: null, msg: 0, off: 0 };
  return S;
}
function save() { try { world.setDynamicProperty(KEY, JSON.stringify(S)); } catch { /* ignore */ } }
const ow = () => world.getDimension("minecraft:overworld");
const spawnAt = () => { try { const s = world.getDefaultSpawnLocation(); return { x: s.x, z: s.z }; } catch { return { x: 0, z: 0 }; } };
const tell = (m) => { for (const p of world.getAllPlayers()) say(p, m); };

function isDone(j) {
  if (S.ok[j.id] || S.skip[j.id]) return true;
  const [t, k] = j.id.split(":");
  if (t === "lair") return !!lairOf(k);
  if (t === "tempest") return !!tempestReady();
  if (t === "city") return !!settlementInfo(k)?.built;
  return wgRecords().some((r) => r.k === k);
}
export function genesisInfo() {
  load(); const done = JOBS.filter(isDone).length;
  return { done, total: JOBS.length, finished: done >= JOBS.length, first, paused: !!S.off, now: S.now ?? null };
}
/** nome legível do trabalho atual (menu) */
export function jobName(id) { if (!id) return ""; const [t, k] = id.split(":"); return t === "lair" ? lairDef(k).name : t === "tempest" ? "Cidade de Tempest" : t === "city" ? SETTLEMENT_LIST.find((d) => d.id === k)?.name ?? k : WGEN[k]?.name ?? k; }

// ------------------------------------------------------------ candidatos
function farFromPeople(x, z, d) {
  for (const p of world.getAllPlayers()) {
    if (p.dimension.id === "minecraft:overworld" && Math.hypot(p.location.x - x, p.location.z - z) < d) return false;
    try { const s = p.getSpawnPoint?.(); if (s && s.dimension?.id === "minecraft:overworld" && Math.hypot(s.x - x, s.z - z) < d) return false; } catch { /* sem cama */ }
  }
  return true;
}
/** centro de uma área livre no anel [r0, r1] (sem ler blocos); null se não achou */
function candidate(idx, tr, r, w) {
  const dim = ow(), sp = spawnAt();
  for (let n = 0; n < 40; n++) {
    const a = S.a + idx * 2.39996 + tr * 1.1 + n * 0.37, d = r[0] + (r[1] - r[0]) * (((idx * 7 + tr * 3 + n * 5) % 11) / 10) + (n > 24 ? (n - 24) * 25 : 0);
    const x = Math.round(sp.x + Math.cos(a) * d), z = Math.round(sp.z + Math.sin(a) * d);
    if (farFromPeople(x, z, 90 + w / 2 + 40) && !conflictAt(dim, x, z, w, w, 60)) return { x, z };
  }
  return null;
}
/** levanta a caixa BOX x BOX (cantos em chunk) em lotes; cb({y, top, wet, art} em grade NP x NP | null) */
function scan(dim, x0, z0, cb) {
  const n = NP * NP, y = new Int16Array(n), top = new Int16Array(n), wet = new Uint8Array(n), art = new Uint8Array(n); let i = 0, miss = 0;
  const h = system.runInterval(() => {
    for (let k = 0; k < 110 && i < n; k++, i++) {
      const c = column(dim, x0 + Math.floor(i / NP) * STEP, z0 + (i % NP) * STEP);
      if (!c) { if (++miss > 60) { system.clearRun(h); return cb(null); } i--; break; }
      y[i] = c.y; top[i] = c.top; wet[i] = c.wet ? 1 : 0; art[i] = c.art ? 1 : 0;
    }
    if (i >= n) { system.clearRun(h); genStats.scans++; cb({ y, top, wet, art }); }
  }, 1);
}
/** melhor posição da pegada sx x sz dentro da área levantada; cb({ox, oz, y, spread, wet, score} | null). Uma coluna de posições por tick */
function fit(g, sx, sz, cb) {
  let b = null, ox = 0; const nx = Math.ceil(sx / STEP), nz = Math.ceil(sz / STEP);
  const h = system.runInterval(() => {
    for (let oz = 0; oz + sz <= BOX; oz += 8) {
      const ys = []; let wet = 0, art = false; const i0 = ox / STEP, j0 = oz / STEP;
      for (let i = i0; i < Math.min(NP, i0 + nx + 1) && !art; i++) for (let j = j0; j < Math.min(NP, j0 + nz + 1); j++) {
        const k = i * NP + j; if (g.art[k]) { art = true; break; }
        if ((i + j) & 1) continue; ys.push(g.y[k]); wet += g.wet[k];
      }
      if (art) continue;
      ys.sort((p, q) => p - q); const q = Math.floor(ys.length * 0.05), y = ys[ys.length >> 1], spread = ys[ys.length - 1 - q] - ys[q], w = wet / ys.length;
      const score = spread + w * 60 + Math.max(0, y - ys[0] - 8) * 0.4;
      if (!b || score < b.score) b = { ox, oz, y, spread, wet: w, score };
    }
    ox += 8; if (ox + sx > BOX) { system.clearRun(h); cb(b); }
  }, 1);
}

// ------------------------------------------------------------ obra do covil (área já carregada)
function raise(dim, k, o, g, gx, gz, done) {
  const def = lairDef(k), [sx, , sz] = def.size, F = o.y + def.floor, strips = def.clear.slice(); let i = 0;
  // só calça onde o terreno levantado (vizinhas de 4 em 4 blocos) desce abaixo da fundação
  const need = !g ? null : (x, z) => { const a = Math.floor((x - gx) / STEP), b = Math.floor((z - gz) / STEP); for (let p = Math.max(0, a - 1); p <= Math.min(NP - 1, a + 2); p++) for (let q = Math.max(0, b - 1); q <= Math.min(NP - 1, b + 2); q++) if (g.y[p * NP + q] < o.y + 2 || g.wet[p * NP + q]) return true; return false; };
  const finish = () => {
    const base = (() => { try { const b = dim.getBlock({ x: o.x + (sx >> 1), y: o.y, z: o.z + (sz >> 1) }); return b && !b.isAir && !b.isLiquid ? b.typeId : null; } catch { return null; } })();
    try { fillChests(dim, "lair_" + k, o); } catch (e) { console.warn(`[Etheria] baús do covil ${k}: ${e}`); }
    underpinBox(dim, o.x, o.y, o.z, sx, sz, base ?? "minecraft:stone_bricks", () => done(null), { depth: 60, need });
  };
  const h = system.runInterval(() => {
    // limpeza: 1 faixa por tick; alta só onde há morro/árvore acima do piso (retomada sem levantamento: limpa tudo)
    if (i < strips.length) {
      const [z, dz, x, dx] = strips[i++]; let hi = g ? F + 3 : F + def.clearH;
      if (g) for (let a = Math.max(0, Math.floor((o.x + x - gx) / STEP) - 1); a <= Math.min(NP - 1, Math.ceil((o.x + x + dx - gx) / STEP)); a++) for (let b = Math.max(0, Math.floor((o.z + z - gz) / STEP) - 1); b <= Math.min(NP - 1, Math.ceil((o.z + z + dz - gz) / STEP)); b++) { const t = g.top[a * NP + b]; if (t > F && t + 2 > hi) hi = t + 2; }
      for (let y = F + 1; y <= hi; y += 26) { try { dim.runCommand(`fill ${o.x + x} ${y} ${o.z + z} ${o.x + x + dx - 1} ${Math.min(hi, y + 25)} ${o.z + z + dz - 1} air`); } catch { /* nada a limpar */ } }
      return;
    }
    system.clearRun(h);
    placeFileAsync(dim, def.id, o, (err) => (err ? done(err) : finish()));
  }, 1);
}
/** ergue o covil em `o` e registra; S.cur garante a retomada no MESMO lugar se o mundo fechar no meio */
function build(dim, j, k, o, meta, g, gx, gz, cb) {
  S.cur = { id: j.id, ...o }; save();
  raise(dim, k, o, g, gx, gz, (err) => {
    if (err) { log(`${k}: ${err}`); S.cur = null; S.t[j.id] = (S.t[j.id] ?? 0) + 2; save(); return cb(false); }   // arquivo ausente/área perdida: outro lugar depois; nunca repete sem fim
    addLair({ k, x: o.x, y: o.y, z: o.z, t: meta.t, fl: meta.fl }); S.cur = null; delete S.t[j.id]; save(); best.delete(j.id); cb(true);
  });
}
function lairJob(j, cb) {
  const k = j.id.slice(5), def = lairDef(k), [sx, , sz] = def.size, dim = ow(), idx = JOBS.indexOf(j), tr = S.t[j.id] ?? 0;
  if (S.cur?.id === j.id) {   // retomada
    const o = { x: S.cur.x, y: S.cur.y, z: S.cur.z };
    return enqueue((next) => holdRegion(dim, o.x, o.z, sx, sz, (ok, _w, rel) => {
      if (!ok) { rel(); next(); genStats.timeouts++; return cb(false); }
      build(dim, j, k, o, { t: tr, fl: 0 }, null, 0, 0, (r) => { rel(); next(); cb(r); });
    }, 900));
  }
  const force = tr >= TRIES, B = best.get(j.id), c = force && B ? { x: B.x0 + BOX / 2, z: B.z0 + BOX / 2 } : candidate(idx, tr, ringOf(def.lvl), BOX);
  if (!c || tr > TRIES + 4) { S.skip[j.id] = 1; save(); log(`${k}: sem lugar livre`); return cb(false); }
  const x0 = Math.floor((c.x - BOX / 2) / 16) * 16, z0 = Math.floor((c.z - BOX / 2) / 16) * 16;
  enqueue((next) => holdRegion(dim, x0, z0, BOX, BOX, (ok, why, rel) => {
    const end = (r) => { rel(); next(); cb(r); };
    if (!ok) { genStats.timeouts++; log(`${k}: ${x0},${z0} ${why}`); if (genStats.timeouts % 2 === 0) { S.t[j.id] = tr + 1; save(); } return end(false); }   // terreno demorou: tenta o mesmo lugar mais uma vez
    scan(dim, x0, z0, (g) => {
      if (!g) { S.t[j.id] = tr + 1; save(); return end(false); }
      fit(g, sx, sz, (f) => {
        S.t[j.id] = tr + 1; save();
        if (f && (!best.get(j.id) || f.score < best.get(j.id).score)) best.set(j.id, { x0, z0, score: f.score });
        if (!f || (!force && f.score > 9 + tr * 2)) { log(`${k}: ${x0},${z0} nota ${f ? f.score.toFixed(1) : "construção no lugar"}`); return end(false); }
        if (force) genStats.forced.push(k);
        const o = clampOrigin(dim, { x: x0 + f.ox, y: f.y - def.floor, z: z0 + f.oz }, def.size);
        build(dim, j, k, o, { t: tr + 1, fl: f.spread }, g, x0, z0, end);
      });
    });
  }, 900));
}
function wgJob(j, cb) {
  const k = j.id.slice(3), def = WGEN[k], dim = ow(), idx = JOBS.indexOf(j), tr = S.t[j.id] ?? 0;
  const c = tr < 9 && def ? candidate(idx, tr, j.r, Math.max(def.size[0], def.size[2]) + 16) : null;
  if (!c) { S.skip[j.id] = 1; save(); return cb(false); }   // sem terreno próprio (ex.: pântano dos lagartos): continua na geração por exploração
  S.t[j.id] = tr + 1; save();
  placeWgen(dim, k, { x: c.x, y: 64, z: c.z }, (r) => { if (r.ok) { S.ok[j.id] = 1; delete S.t[j.id]; save(); } else log(`${k}: ${r.err}`); cb(r.ok); }, {
    verify: () => {   // o melhor encaixe em volta do centro não existe aqui: aceita o desnível próprio + folga crescente (a base é calçada até o chão)
      const v = checkSite(dim, c.x, c.z, k, tr * 1.5); if (!v.ok) return v;
      for (let a = 0; a < def.size[0]; a += 6) for (let b = 0; b < def.size[2]; b += 6) if (column(dim, c.x - (def.size[0] >> 1) + a, c.z - (def.size[2] >> 1) + b)?.art) return { ok: false, why: "construção no lugar" };
      return v;
    } });
}
function tempestJob(j, cb) {
  if (!tempestInfo()) return locateTempest(() => cb(false));
  tempestNextTile((r) => { if (r === "fail") { S.t[j.id] = (S.t[j.id] ?? 0) + 1; if (S.t[j.id] > 20) S.skip[j.id] = 1; save(); } cb(r === "done"); });
}
function cityJob(j, cb) {
  const def = SETTLEMENT_LIST.find((d) => d.id === j.id.slice(5));
  ensureSettlement(def, () => { if (!settlementInfo(def.id)?.built) { S.t[j.id] = (S.t[j.id] ?? 0) + 1; if (S.t[j.id] > 3) S.skip[j.id] = 1; save(); } cb(true); });
}

// ------------------------------------------------------------ laço
function progress(n) {
  const q = Math.floor((n / JOBS.length) * 4);
  if (q > S.msg - 1 && q < 4 && q > 0) { S.msg = q + 1; save(); tell(`§6[Mundo] §f${n} de ${JOBS.length} grandes estruturas prontas. §7Relógio > §fCovis dos Chefes§7 mostra onde ficam.`); }
}
function tick() {
  const now = Date.now(); if (last) ema = ema * 0.75 + ((now - last) / 10) * 0.25; last = now;
  if (busy || S.off || !world.getAllPlayers().length || system.currentTick < restUntil) return;
  if (placerBusy()) return;
  if (ema > 95 && (waited += 10) < 600) return;   // aparelho sufocado: espera até 30 s antes de insistir
  waited = 0;
  const j = JOBS.find((q) => S.cur?.id === q.id && !isDone(q)) ?? JOBS.find((q) => !isDone(q));
  if (!j) {
    if (!S.fin) { S.fin = 1; S.now = null; save(); tell("§6[Mundo] §aTudo pronto! §fCovis, cidades e reinos já estão de pé, com os chefes esperando."); for (const p of world.getAllPlayers()) toast(p, "§6Mundo de Etheria", "§fTodos os covis foram erguidos"); }
    system.clearRun(loop); loop = 0; return;
  }
  if (!S.msg) { S.msg = 1; save(); tell(`§6[Mundo] §fErguendo agora §e${lairKeys().length} covis de chefes§f, cidades e reinos em volta do mundo. §7Leva alguns minutos em segundo plano; pode jogar normalmente.`); }
  busy = true; S.now = j.id;
  const t = j.id.split(":")[0], before = JOBS.filter(isDone).length;
  const cb = () => {
    busy = false; restUntil = system.currentTick + (ema > 65 ? 80 : 20);
    const n = JOBS.filter(isDone).length; if (n > before) { if (!first) first = system.currentTick - t0; progress(n); }
  };
  try { (t === "lair" ? lairJob : t === "wg" ? wgJob : t === "city" ? cityJob : tempestJob)(j, cb); } catch (e) { console.warn(`[Etheria] geração do mundo ${j.id}: ${e}`); S.t[j.id] = (S.t[j.id] ?? 0) + 1; if (S.t[j.id] > 12) S.skip[j.id] = 1; save(); cb(); }
}
let loop = 0;
export const genesisRunning = () => loop !== 0;
export function startGenesis() {
  load(); for (const k of Object.keys(S.skip)) { delete S.skip[k]; delete S.t[k]; }   // o que não achou lugar tenta de novo a cada abertura do mundo
  system.runTimeout(() => { t0 = system.currentTick; if (!loop) loop = system.runInterval(() => { try { tick(); } catch (e) { busy = false; console.warn(`[Etheria] geração do mundo: ${e}`); } }, 10); }, 60);
}
/** mundo pausar | continuar */
export function pauseGenesis(off) { load(); S.off = off ? 1 : 0; save(); if (!off && !loop) startGenesis(); }
export const genesisJobs = () => JOBS.map((j) => ({ id: j.id, name: jobName(j.id), done: isDone(j) }));
