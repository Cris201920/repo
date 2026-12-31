// systems/tempest.js - Cidade de Tempest (mapa 512x512 convertido de mundo Java -> 64 ladrilhos .mcstructure).
// Fluxo: (1) escolhe um terreno plano e seco longe do spawn; (2) quando um jogador chega perto, coloca os ladrilhos mais próximos,
// um por vez, carregando a área com "tickingarea" só durante a colocação; (3) ao colocar o ladrilho que contém um ponto de NPC, gera o NPC.
// Estado salvo na propriedade dinâmica do mundo (sobrevive a reinício). Nada aqui apaga estruturas antigas: elas continuam no mundo.
import { world, system } from "@minecraft/server";
import { TEMPEST } from "../data/tempest.gen.js";
import { say } from "../core/utils.js";
import { canBuild, canSpawnStructures, CREATIVE_ONLY } from "../core/perm.js";
import { enqueue, enqueueFirst, holdRegion, placeFile, clampOrigin, regionLoaded, unloadedCount, revealFx, fastMover, nearestToBox } from "./placer.js";
import { WORLDGEN } from "../config.js";
import { settlementInfo } from "./settlements.js";
import { SETTLEMENT_LIST } from "../data/factions.js";
import { extentOf } from "./citygen.js";
import { lairOverlap } from "./lairstore.js";
const nearSettlement = (x, z) => { try { return SETTLEMENT_LIST.some((d) => { const i = settlementInfo(d.id); return i && Math.hypot(x - i.x, z - i.z) < 140 + extentOf(d) + 16; }); } catch { return false; } };

const KEY = "etheria:tempest";
const AREA = "etheria_tc";
const NEAR = 110;            // (antigo) distância do jogador até o ladrilho para começar a colocá-lo; pós-8.21: WORLDGEN.tempestNear (480)
const SEARCH_R = [700, 1000, 1300];
const NPC_ROLE = ["guild", "merchant", "smith", "trainer", "quest", "master", "merchant", "smith", "guild", "quest"];
// 6.38: cidade REDUZIDA a pedido do jogador: só o centro de 4x4 ladrilhos (256x256 blocos, 1/4 da área original),
// que contém o centro da cidade, a entrada (TEMPEST.spawn) e o núcleo do nascimento. Mundos que já têm o mapa inteiro não perdem nada.
// 6.44: MAIS COMPACTA (a pedido): 3x3 ladrilhos = 192x192 blocos (era 4x4 = 256x256). Janela escolhida pela contagem de blocos
// construídos (tools: contagem nos .mcstructure): a de maior densidade (oeste/norte), que contém o centro, a entrada (TEMPEST.spawn),
// todos os pontos de NPC e o Conselho. Mundos que já têm a cidade maior não perdem nada (nada é apagado).
const RADIUS = 128;
const WIN = { x0: -128, x1: 64, z0: -128, z1: 64 };
const TILES = TEMPEST.tiles.filter((t) => t.ox >= WIN.x0 && t.ox + 64 <= WIN.x1 && t.oz >= WIN.z0 && t.oz + 64 <= WIN.z1);
const half = RADIUS;

let S = null;   // {x,y,z, done:{id:1}, npcs:{i:1}, ann:0}
let busy = false, searching = false, tick = 0;

function load() {
  if (S) return S;
  try { S = JSON.parse(world.getDynamicProperty(KEY) ?? "null"); } catch { S = null; }
  // versões antigas marcavam ladrilhos que FALHARAM como "feitos" (valor 2) e a cidade ficava incompleta para sempre: volta a tentar
  if (S?.done) for (const k of Object.keys(S.done)) if (S.done[k] !== 1) delete S.done[k];
  return S;
}
function save() { try { world.setDynamicProperty(KEY, JSON.stringify(S)); } catch { /* ignore */ } }
const ow = () => world.getDimension("minecraft:overworld");
function cmd(dim, c) { try { dim.runCommand(c); return true; } catch { return false; } }
function blockAt(dim, x, y, z) { try { return dim.getBlock({ x, y, z }); } catch { return undefined; } }

function loadArea(dim, x, z, done, give = 160) {
  cmd(dim, `tickingarea remove ${AREA}`);
  const ok = cmd(dim, `tickingarea add circle ${Math.round(x)} 64 ${Math.round(z)} 4 ${AREA}`);
  let t = 0;
  const h = system.runInterval(() => {
    t += 5;
    const b = blockAt(dim, Math.round(x), 64, Math.round(z));
    if (b || t >= give) { system.clearRun(h); done(!!b); }
  }, 5);
  return ok;
}
const freeArea = (dim) => cmd(dim, `tickingarea remove ${AREA}`);

// ------------------------------------------------------------ escolha do local
function sample(dim, cx, cz) {
  const hs = []; let wet = 0;
  for (const dx of [-56, 0, 56]) for (const dz of [-56, 0, 56]) {
    let b; try { b = dim.getTopmostBlock({ x: cx + dx, z: cz + dz }); } catch { b = undefined; }
    if (!b) return null;
    const id = b.typeId; if (id.includes("water") || id.includes("lava") || id.includes("ice")) wet++;
    hs.push(b.location.y);
  }
  const mn = Math.min(...hs), mx = Math.max(...hs);
  return { wet, range: mx - mn, y: mx };
}
function findSite(done) {
  if (searching) return; searching = true;
  const dim = ow(); let sp; try { sp = world.getDefaultSpawnLocation(); } catch { sp = { x: 0, z: 0 }; }
  const rot = Math.random() * Math.PI * 2;   // 7.1: direção aleatória (cada mundo tem Tempest num lugar diferente)
  const cands = []; for (const r of SEARCH_R) for (let a = 0; a < 8; a++) cands.push({ x: Math.round(sp.x + Math.cos(a * Math.PI / 4 + rot) * r), z: Math.round(sp.z + Math.sin(a * Math.PI / 4 + rot) * r) });
  let i = 0, best = null;
  const free = (x, z) => !nearSettlement(x - 32, z - 32) && !lairOverlap(x - 128, z - 128, 192, 192, 24);
  const next = () => {
    // 8.32: 12 locais avaliados e já há um bom (seco, desnível até 14)? fica com ele em vez de varrer os 24
    if (i >= cands.length || (i >= 12 && best && best.range <= 14)) {
      // GARANTIA: nada carregou -> um ponto do anel que não encoste em cidade nem em covil (8.32: era sempre (+700, 0) e caía em cima do que houvesse lá)
      if (!best) { const c = cands.find((q) => free(q.x, q.z)) ?? cands[0]; let fy = 64; try { fy = dim.getTopmostBlock({ x: c.x, z: c.z })?.location.y ?? 64; } catch { /* ignore */ } best = { x: c.x, z: c.z, y: fy, range: 99, fallback: true }; }
      freeArea(dim); searching = false; done(best); return;
    }
    const c = cands[i++];
    // auditoria das cidades: Tempest (700-1300 do spawn) podia cair em cima da Cidadela Carmesim (760) ou do Santuário (940)
    if (!free(c.x, c.z)) return system.runTimeout(next, 1);
    loadArea(dim, c.x, c.z, (ok) => {
      const r = ok ? sample(dim, c.x, c.z) : null;
      if (r && free(c.x, c.z)) {   // pode ter nascido um covil/cidade ali enquanto carregava
        const sc = r.range + r.wet * 8; if (!best || sc < best.range) best = { x: c.x, z: c.z, y: r.y, range: sc };   // 8.32: com um pouco de água ainda serve (antes: descartado)
        if (sc <= 6) { freeArea(dim); searching = false; done(best); return; }
      }
      system.runTimeout(next, 5);
    });
  };
  next();
}

// ------------------------------------------------------------ colocação
function tileCenter(t) { return { x: S.x + t.ox + 32, z: S.z + t.oz + 32 }; }
/** pós-8.21: ladrilhos que faltam com a borda a menos de WORLDGEN.tempestNear (480) de algum jogador, do mais perto ao mais longe: [{t, d, fast}] */
function pendingNear() {
  const R = WORLDGEN.tempestNear ?? 480, out = [];
  const ps = world.getAllPlayers().filter((p) => p.dimension.id === "minecraft:overworld");
  if (!ps.length) return out;
  for (const t of TILES) {
    if (S.done[t.id]) continue;
    const c = tileCenter(t); let bd = Infinity, fast = false;
    for (const p of ps) {
      const l = p.location, d = Math.hypot(Math.max(0, Math.abs(l.x - c.x) - 32), Math.max(0, Math.abs(l.z - c.z) - 32));
      if (d < bd) { bd = d; fast = fastMover(p); }
    }
    if (bd < R) out.push({ t, d: bd, fast });
  }
  return out.sort((a, b) => a.d - b.d);
}
function spawnNpcs(t) {
  const dim = ow();
  TEMPEST.npcs.forEach((n, i) => {
    if (S.npcs[i] || n[0] < t.ox || n[0] >= t.ox + 64 || n[1] < t.oz || n[1] >= t.oz + 64) return;
    try { dim.spawnEntity(`etheria:npc_${NPC_ROLE[i % NPC_ROLE.length]}`, { x: S.x + n[0] + 0.5, y: S.y + 1, z: S.z + n[1] + 0.5 }); S.npcs[i] = 1; } catch { /* tenta no próximo ciclo */ }
  });
}
/** Coloca um ladrilho (área já carregada). Núcleo placer.js: API structureManager e, se falhar, "structure load" (mesmo arquivo). */
function placeOne(dim, t) {
  const at = clampOrigin(dim, { x: S.x + t.ox, y: S.y + t.dy, z: S.z + t.oz }, [t.sx, t.sy, t.sz]);
  const err = placeFile(dim, t.id, at);
  if (!err) return true;
  S.err = (S.err ?? 0) + 1; S.lastErr = `${t.id}: ${err}`; console.warn(`[Etheria] Tempest ${t.id}: ${err}`); return false;
}
const tileLoaded = (dim, t) => regionLoaded(dim, S.x + t.ox, S.z + t.oz, t.sx, t.sz);
function placed(t) { S.done[t.id] = 1; system.runTimeout(() => { spawnNpcs(t); save(); }, 20); }
let restUntil = 0, fxAt = -1e9;
/**
 * pós-8.21 (cidade "pronta"): a cada 10 ticks, os ladrilhos que faltam a menos de tempestNear (480) blocos: os JÁ carregados saem vários
 * por tick dentro de WORLDGEN.budgetMs (sempre >= 1); se nenhum está carregado, o mais perto é carregado sozinho (tickingarea de até 5x5 chunks,
 * nunca com o jogador voando rápido) e colocado. Jogador a menos de nearAll de um ladrilho que falta (chegada repentina): todos os
 * carregados de uma vez, com clarão/fumaça. Antes (9.3): 1 ladrilho a cada 2 s e só a 110 blocos -> a cidade era vista sendo montada.
 * O raio WORLDGEN.tempestNear (480) dá tempo de carregar e colocar os 9 ladrilhos um a um antes de o jogador chegar a ~128 blocos.
 */
function tempestStep() {
  if (system.currentTick < restUntil) return;
  const pend = pendingNear(); if (!pend.length) return;
  const dim = ow(), t0 = Date.now(), close = pend[0].d <= (WORLDGEN.nearAll ?? 64);
  if (close && system.currentTick - fxAt > 100) {
    const x0 = Math.min(...pend.map((e) => e.t.ox)), z0 = Math.min(...pend.map((e) => e.t.oz));
    const x1 = Math.max(...pend.map((e) => e.t.ox + e.t.sx)), z1 = Math.max(...pend.map((e) => e.t.oz + e.t.sz));
    fxAt = system.currentTick;
    if (revealFx(dim, S.x + x0, S.y, S.z + z0, x1 - x0, z1 - z0)) { restUntil = system.currentTick + 2; return; }   // tela branca primeiro
  }
  let n = 0;
  for (const e of pend) {
    if (n && !close && Date.now() - t0 >= (WORLDGEN.budgetMs ?? 3)) break;
    if (!tileLoaded(dim, e.t)) continue;
    if (placeOne(dim, e.t)) { placed(e.t); n++; } else S.fail = (S.fail ?? 0) + 1;
  }
  if (n) { save(); if (Date.now() - t0 > (WORLDGEN.heavyMs ?? 12)) restUntil = system.currentTick + (WORLDGEN.tileGap ?? 2); return; }
  const e = pend[0];
  if (e.fast || unloadedCount(dim, S.x + e.t.ox, S.z + e.t.oz, e.t.sx, e.t.sz, 25) > 25) return;   // um ladrilho: até 5x5 chunks
  busy = true;
  enqueue((next) => holdRegion(dim, S.x + e.t.ox, S.z + e.t.oz, e.t.sx, e.t.sz, (ok, _why, release) => {
    try { if (ok && !S.done[e.t.id] && placeOne(dim, e.t)) { placed(e.t); save(); } } finally { release(); next(); busy = false; }
  }, 600, true));
}
function announce(p) {
  if (S.ann) return; S.ann = 1; save();
  say(p, `§6[Etheria] §fVocê sente uma presença enorme à distância: a §eCidade de Tempest§f surgiu em §e${S.x}, ${S.y}, ${S.z}§f. A rota está em §eRelógio > Comandos > Mundo e viagem§f.`);
}

/** Ponto seguro de entrada (calculado dos ladrilhos reais em tools/tempest_pack.py: chão plano, seco, 3 blocos de ar acima, olhando para o centro).
 *  O centro do mapa fica DENTRO de uma torre de diorito: nunca se usa o centro como destino. */
export function tempestSpawn() {
  if (!S) return null;
  const sp = TEMPEST.spawn ?? { x: 0, y: 2, z: 0, yaw: 0 };
  return { x: S.x + sp.x + 0.5, y: S.y + sp.y, z: S.z + sp.z + 0.5, yaw: sp.yaw ?? 0 };
}
/** O ponto de entrada é válido? chão sólido, 2 blocos de ar para o jogador, ladrilho que o contém já colocado. */
function spawnValid(dim) {
  const p = tempestSpawn(); if (!p) return false;
  const bx = Math.floor(p.x), by = Math.floor(p.y), bz = Math.floor(p.z);
  const g = blockAt(dim, bx, by - 1, bz), f = blockAt(dim, bx, by, bz), h = blockAt(dim, bx, by + 1, bz);
  return !!(g && !g.isAir && !g.isLiquid && f && f.isAir && h && h.isAir);
}
function tileOf(rx, rz) { return TILES.find((t) => rx >= t.ox && rx < t.ox + 64 && rz >= t.oz && rz < t.oz + 64); }

export function tempestInfo() { return S ? { x: S.x, y: S.y, z: S.z, done: Object.keys(S.done).length, total: TILES.length } : null; }

const complete = () => !!S && TILES.every((t) => S.done[t.id]);
export const tempestReady = () => load() && complete();
let autoRun = false, autoTries = 0;
/** GERAÇÃO AUTOMÁTICA no carregamento do mundo: assim que existe um jogador (a API só acessa a dimensão com o mundo ativo), localiza o terreno e coloca
 *  TODOS os ladrilhos de uma vez (lotes de 8 com tickingarea próprio, ~1 s), sem depender de distância nem de chance. Não repete: o estado salvo (S.done) impede
 *  duplicação; se algum ladrilho falhar, tenta de novo a cada 10 s (até 12 vezes). Ao concluir define o ponto de spawn do mundo na entrada da cidade. */
function autoGenerate() {
  if (autoRun || (load() && complete() && S.spawnSet)) return;
  autoRun = true;
  const players = () => world.getAllPlayers();
  const tell = (m) => { for (const p of players()) say(p, m); };
  const quiet = !!(load() && S.home);   // cidade natal (o jogador já está nela): o restante é colocado em silêncio
  if (!quiet && !(load() && complete())) tell("§6[Tempest] §7Gerando a Cidade de Tempest...");
  ensureTempest((sp) => {
    autoRun = false;
    if (S && complete() && sp) {
      if (!S.spawnSet) {
        S.spawnSet = 1; save();
        try { world.setDefaultSpawnLocation({ x: Math.floor(sp.x), y: Math.floor(sp.y), z: Math.floor(sp.z) }); } catch (e) { console.warn(`[Etheria] spawn do mundo: ${e}`); }
        tell(`§6[Tempest] §aA Cidade de Tempest está pronta em §e${S.x}, ${S.y}, ${S.z}§a. Para ir até lá: §eRelógio > Comandos > Mundo e viagem§a.`);
      }
      return;
    }
    if (++autoTries <= 12) system.runTimeout(autoGenerate, 200);
    else console.warn("[Etheria] Tempest: não foi possível concluir a geração automática.");
  });
}

export { autoGenerate as tempestBackground };
/** 8.32 (genesis): escolhe e salva o terreno da cidade, sem construir. cb() sempre */
export function locateTempest(cb) {
  if (load() || busy || searching) return system.runTimeout(cb, 20);
  findSite((s) => { if (s && !load()) { S = { x: s.x, y: s.y, z: s.z, done: {}, npcs: {}, ann: 0, lazy: 1 }; save(); } cb(); });
}
/** 8.32 (genesis): coloca UM ladrilho que falta (carrega só os 25 chunks dele), com os NPCs. cb("ok" | "fail" | "busy" | "done") */
export function tempestNextTile(cb) {
  if (!load() || busy || searching) return system.runTimeout(() => cb("busy"), 20);
  const t = TILES.find((q) => !S.done[q.id]), dim = ow(); if (!t) return cb("done");
  busy = true;
  enqueue((next) => holdRegion(dim, S.x + t.ox, S.z + t.oz, t.sx, t.sz, (ok, _why, release) => {
    let r = "fail"; try { if (ok && (S.done[t.id] || placeOne(dim, t))) { S.done[t.id] = 1; spawnNpcs(t); save(); r = "ok"; } } catch (e) { console.warn(`[Etheria] Tempest: ${e}`); }
    release(); next(); busy = false; cb(r);
  }, 900));
}
export function startTempest() {
  // 6.36: o LOCAL da cidade é decidido por systems/origin.js no primeiro spawn (mundo novo -> em volta do jogador, ensureTempestCore;
  // mundo antigo sem Tempest -> terreno distante, autoGenerate). Aqui só se CONTINUA uma cidade que já tem posição salva.
  // 7.1: a geração automática da cidade INTEIRA só continua para a cidade natal antiga (S.home); a cidade aleatória é feita por proximidade
  const resume = () => load() && S.home && !S.lazy;
  world.afterEvents.playerSpawn.subscribe((ev) => { if (ev.initialSpawn && resume()) system.runTimeout(autoGenerate, 60); });
  system.runTimeout(() => { if (world.getAllPlayers().length && resume()) autoGenerate(); }, 80);
  system.runInterval(() => {
    if (busy || searching || world.getAllPlayers().length === 0) return;
    tick++;
    if (!load() || complete()) return;
    const before = Object.keys(S.done).length;
    try { tempestStep(); } catch (e) { busy = false; console.warn(`[Etheria] Tempest: ${e}`); }
    const p = world.getAllPlayers()[0]; if (p && Object.keys(S.done).length > before) announce(p);
  }, 10);
}

// ------------------------------------------------------------ comando: !tempest [tp | aqui | refazer]
export function tempestCmd(p, args) {
  const a = (args[0] ?? "").toLowerCase();
  // !tempest ir | tp  (QUALQUER jogador): garante que a cidade existe (coloca o que faltar) e leva à entrada segura
  if (a === "ir" || a === "tp" || a === "go") {
    say(p, "§6[Tempest] §7Preparando a viagem...");
    return ensureTempest((sp) => {
      if (!sp) return say(p, "§c[Tempest] A cidade ainda não ficou pronta (terreno carregando). Tente de novo em alguns segundos.");
      try { p.teleport({ x: sp.x, y: sp.y, z: sp.z }, { dimension: ow(), rotation: { x: 0, y: sp.yaw ?? 0 }, keepVelocity: false }); say(p, "§aTeleportado à entrada de Tempest."); } catch (e) { say(p, `§cNão consegui teleportar: ${e}`); }
    });
  }
  if (a === "aqui" || a === "refazer" || a === "gerar") {
    if (!canSpawnStructures(p)) return say(p, CREATIVE_ONLY);
    if (busy || searching) return say(p, "§7[Tempest] A cidade já está sendo construída. Aguarde.");
    return buildTempestAt(p);
  }
  const i = load() && tempestInfo();
  if (!i) return say(p, "§7A Cidade de Tempest ainda está sendo localizada. Aguarde um pouco.");
  const l = p.location, dx = Math.round(i.x - l.x), dz = Math.round(i.z - l.z);
  say(p, `§6[Tempest] §fCentro: §e${i.x}, ${i.y}, ${i.z}§f · distância §e${Math.round(Math.hypot(dx, dz))}§f blocos · construída: §e${i.done}/${i.total}§f ladrilhos${S.lastErr && i.done < i.total ? `§c (último erro: ${S.lastErr})` : ""}.`);
}

// ------------------------------------------------------------ garantia para a sala de origem (21.1–21.10): a cidade EXISTE antes do teleporte.
// Localiza o terreno se preciso, coloca TODOS os ladrilhos que faltam (um a um, cada um com a área carregada, sem depender de jogadores por perto),
// gera os NPCs de cada ladrilho e confere o centro. Chamadas repetidas não duplicam nada (S.done). Devolve {x,y,z} ou null.
export function ensureTempest(cb, tries = 0, progress = null) {
  if (busy || searching) { if (tries > 300) return cb(null); return system.runTimeout(() => ensureTempest(cb, tries + 1, progress), 20); }
  const dim = ow();
  const begin = () => {
    busy = true;
    const total = TILES.length, PASSES = 2, PER_TICK = 4;
    const doneCount = () => TILES.filter((t) => S.done[t.id]).length;
    const finish = () => {
      const sp = TEMPEST.spawn ?? { x: 0, z: 0 }, st = tileOf(sp.x, sp.z);
      enqueue((next) => holdRegion(dim, Math.floor(S.x + sp.x) - 8, Math.floor(S.z + sp.z) - 8, 16, 16, (ok, _why, release) => {
        // só devolve o ponto se o ladrilho do spawn foi colocado E o ponto é seguro (chão sólido + 2 blocos de ar)
        const valid = ok && (!st || !!S.done[st.id]) && spawnValid(dim);
        release(); next(); busy = false; save();
        cb(valid ? tempestSpawn() : null);
      }, 300));
    };
    // Ondas: cada quadrante (4x4 ladrilhos = 256x256 blocos) é carregado INTEIRO de uma vez (4 tickingareas de 10x10 chunks),
    // os 16 ladrilhos são colocados (4 por tick, para não travar o celular) e só então a área é liberada.
    const runPass = (pass) => {
      const todo = TILES.filter((t) => !S.done[t.id]);
      if (todo.length === 0 || pass >= PASSES) return finish();
      const groups = new Map();
      for (const t of todo) { const k = `${Math.floor((t.ox + half) / 256)},${Math.floor((t.oz + half) / 256)}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
      const list = [...groups.values()];
      const wave = (gi) => {
        if (gi >= list.length) return runPass(pass + 1);
        const g = list[gi], x0 = Math.min(...g.map((t) => t.ox)), z0 = Math.min(...g.map((t) => t.oz));
        const x1 = Math.max(...g.map((t) => t.ox + t.sx)), z1 = Math.max(...g.map((t) => t.oz + t.sz));
        enqueue((next) => holdRegion(dim, S.x + x0, S.z + z0, x1 - x0, z1 - z0, (ok, why, release) => {
          if (!ok) { S.lastErr = `quadrante ${gi + 1}: ${why}`; release(); next(); save(); return wave(gi + 1); }
          let i = 0;
          // pós-8.21: com jogador perto (!gerar tempest / !tempest ir), o quadrante inteiro num tick só, depois de um clarão
          const near = nearestToBox(dim, S.x + x0, S.z + z0, x1 - x0, z1 - z0) <= (WORLDGEN.nearAll ?? 64);
          const per = near ? Infinity : PER_TICK;
          const step = () => {
            try {
              for (let n = 0; n < per && i < g.length; n++, i++) { const t = g[i]; if (placeOne(dim, t)) { S.done[t.id] = 1; spawnNpcs(t); } }
            } catch (e) { console.warn(`[Etheria] Tempest: ${e}`); }
            if (progress) { try { progress(doneCount(), total); } catch { /* ignore */ } }
            if (i < g.length) return system.runTimeout(step, 1);
            save(); release(); next(); wave(gi + 1);
          };
          if (near && revealFx(dim, S.x + x0, S.y, S.z + z0, x1 - x0, z1 - z0)) system.runTimeout(step, 2); else step();
        }, 900));
      };
      wave(0);
    };
    runPass(0);
  };
  if (!load()) {
    busy = true;
    if (progress) progress(-1, 0);   // procurando terreno
    findSite((s) => {
      if (!s) { busy = false; return cb(null); }
      S = { x: s.x, y: s.y, z: s.z, done: {}, npcs: {}, ann: 0 }; save(); begin();
    });
    return;
  }
  begin();
}

/** Constrói a cidade inteira AGORA, com o centro à frente do jogador (a borda começa ~16 blocos à frente). Estruturas antigas não são apagadas. */
export function buildTempestAt(p, done) {
  const l = p.location; let d = { x: 0, z: 1 };
  try { const v = p.getViewDirection(); const n = Math.hypot(v.x, v.z) || 1; d = { x: v.x / n, z: v.z / n }; } catch { /* ignore */ }
  const cx = Math.floor(l.x + d.x * (half + 16)), cz = Math.floor(l.z + d.z * (half + 16));
  let y = Math.floor(l.y) - 1;
  try { const b = ow().getTopmostBlock({ x: Math.floor(l.x), z: Math.floor(l.z) }); if (b && !b.isLiquid) y = b.location.y; } catch { /* ignore */ }
  S = { x: cx, y, z: cz, done: {}, npcs: {}, ann: 1, spawnSet: 1 }; save();
  say(p, `§6[Tempest] §fConstruindo a §eCidade de Tempest§f agora (centro ${cx}, ${y}, ${cz})...`);
  let last = -1;
  ensureTempest((sp) => {
    const i = tempestInfo();
    if (sp) say(p, `§a[Tempest] Cidade completa: ${i.done}/${i.total} ladrilhos. Para ir à entrada: §eRelógio > Comandos > Mundo e viagem§a.`);
    else say(p, `§c[Tempest] Construída ${i?.done ?? 0}/${i?.total ?? 64}. ${S?.lastErr ? "Motivo: " + S.lastErr : "Entrada ainda não verificada."} Ela continua sozinha quando houver gente por perto.`);
    done?.(sp);
  }, 0, (n, total) => { if (n >= 0 && n - last >= 16) { last = n; say(p, `§7[Tempest] ${n}/${total} ladrilhos colocados...`); } });
}

// ------------------------------------------------------------ 6.36: NASCIMENTO INSTANTÂNEO EM TEMPEST (mundo novo)
// Por que a cidade não aparecia: o local era procurado a 700–1300 blocos do spawn (até 24 terrenos carregados por tickingarea, ~8 s cada) e o jogador
// só era levado depois que os 64 ladrilhos (4 quadrantes de 256x256 em terreno ainda NÃO GERADO) ficassem prontos. No celular isso estourava os
// tempos de espera (45 s por quadrante), o retorno era null e, depois de 4 tentativas, o nascimento era abandonado (o jogador ficava no spawn vanilla).
// Agora: a cidade é colocada EM VOLTA do jogador (o ponto de entrada de Tempest cai exatamente onde ele apareceu, terreno já carregado),
// o núcleo de 3x3 ladrilhos (192x192) é colocado primeiro, o jogador é levado ao ponto seguro e o restante sai em segundo plano.
const SOFT = /leaves|log|wood|vine|grass$|tall_grass|fern|flower|snow_layer|azalea|mushroom|bush|sapling/;
function groundAt(dim, x, z) {
  const hs = [];
  for (const [dx, dz] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [12, 12], [-12, -12], [12, -12], [-12, 12]]) {
    let b; try { b = dim.getTopmostBlock({ x: x + dx, z: z + dz }); } catch { b = undefined; }
    if (!b) continue;
    let y = b.location.y, id = b.typeId;
    // desce por folhas/troncos/plantas até o chão de verdade
    for (let k = 0; k < 24 && SOFT.test(id); k++) { y--; try { id = dim.getBlock({ x: x + dx, y, z: z + dz })?.typeId ?? ""; } catch { break; } }
    hs.push(y);
  }
  if (!hs.length) return null;
  hs.sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)];
}
/** posição da cidade tal que o ponto de entrada (TEMPEST.spawn) fique onde o jogador está */
export function siteAround(p) {
  const dim = ow(), l = p.location, sp = TEMPEST.spawn ?? { x: 0, z: 0 };
  const y = groundAt(dim, Math.floor(l.x), Math.floor(l.z));
  if (y === null) return null;
  const h = heightRange(dim);
  return { x: Math.floor(l.x) - sp.x, y: Math.max(h.min + 8, Math.min(y, h.max - 48)), z: Math.floor(l.z) - sp.z };
}
function heightRange(dim) { try { const r = dim.heightRange; if (r) return r; } catch { /* ignore */ } return { min: -64, max: 320 }; }
/** ladrilhos do núcleo: o do ponto de entrada e os 8 vizinhos */
export function coreTiles() {
  const sp = TEMPEST.spawn ?? { x: 0, z: 0 }, st = tileOf(sp.x, sp.z);
  if (!st) return TILES.slice(0, 1);
  return TILES.filter((t) => Math.abs(t.ox - st.ox) <= 64 && Math.abs(t.oz - st.oz) <= 64);
}
export const tempestHasSite = () => !!load();
/** 7.1: só ESCOLHE o local da cidade (aleatório, 700-1300 blocos do spawn) sem construir nada. Os ladrilhos são colocados aos poucos
 *  pelo intervalo de proximidade (nearestPending) quando alguém chega perto — nada de gerar a cidade inteira ao entrar no mundo. */
export function locateTempestLazy() {
  if (load() || searching || busy) return;
  findSite((s) => { if (!s || load()) return; S = { x: s.x, y: s.y, z: s.z, done: {}, npcs: {}, ann: 0, lazy: 1 }; save(); });
}
/**
 * Garante o NÚCLEO da cidade e devolve cb(pontoSeguro | null). Se a cidade ainda não tem posição, ela é criada em volta de p (uma única vez:
 * a posição fica salva; chamadas seguintes reaproveitam). Nada é colocado duas vezes (S.done).
 */
export function ensureTempestCore(p, cb, tries = 0) {
  if (busy || searching) { if (tries > 200) return cb(null); return system.runTimeout(() => ensureTempestCore(p, cb, tries + 1), 10); }
  const dim = ow();
  if (!load()) {
    const s = p?.isValid ? siteAround(p) : null;
    if (!s) { if (tries > 60) return cb(null); return system.runTimeout(() => ensureTempestCore(p, cb, tries + 1), 10); }
    S = { x: s.x, y: s.y, z: s.z, done: {}, npcs: {}, ann: 1, home: 1 }; save();
  }
  const core = coreTiles(), todo = core.filter((t) => !S.done[t.id]);
  const x0 = Math.min(...core.map((t) => t.ox)), z0 = Math.min(...core.map((t) => t.oz));
  const x1 = Math.max(...core.map((t) => t.ox + t.sx)), z1 = Math.max(...core.map((t) => t.oz + t.sz));
  busy = true;
  enqueueFirst((next) => holdRegion(dim, S.x + x0, S.z + z0, x1 - x0, z1 - z0, (ok, why, release) => {
    const end = (sp) => { release(); next(); busy = false; save(); cb(sp); };
    if (!ok) { S.lastErr = `núcleo: ${why}`; return end(null); }
    let i = 0;
    const step = () => {
      try { for (let n = 0; n < 3 && i < todo.length; n++, i++) { const t = todo[i]; if (placeOne(dim, t)) { S.done[t.id] = 1; spawnNpcs(t); } } }
      catch (e) { console.warn(`[Etheria] Tempest núcleo: ${e}`); }
      if (i < todo.length) return system.runTimeout(step, 1);
      // o ponto de entrada só é devolvido se for seguro (chão sólido + 2 blocos de ar); senão procura um vizinho seguro
      if (spawnValid(dim)) return end(tempestSpawn());
      const sp = tempestSpawn(), alt = safeNear(dim, sp);
      end(alt);
    };
    step();
  }, 600));
}
/** procura, em volta de sp, a primeira coluna com chão sólido e 2 de ar (até 6 blocos de lado e 8 de altura) */
function safeNear(dim, sp) {
  if (!sp) return null;
  const bx = Math.floor(sp.x), by = Math.floor(sp.y), bz = Math.floor(sp.z);
  for (let r = 0; r <= 6; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    for (let dy = -2; dy <= 8; dy++) {
      const g = blockAt(dim, bx + dx, by + dy - 1, bz + dz), f = blockAt(dim, bx + dx, by + dy, bz + dz), h = blockAt(dim, bx + dx, by + dy + 1, bz + dz);
      if (g && !g.isAir && !g.isLiquid && f?.isAir && h?.isAir) return { x: bx + dx + 0.5, y: by + dy, z: bz + dz + 0.5, yaw: sp.yaw ?? 0 };
    }
  }
  // último recurso: o topo da coluna do ponto de entrada (telhado/chão mais alto), se tiver 2 blocos de ar acima
  try { const t = dim.getTopmostBlock({ x: bx, z: bz }); if (t && !t.isLiquid) return { x: bx + 0.5, y: t.location.y + 1, z: bz + 0.5, yaw: sp.yaw ?? 0 }; } catch { /* ignore */ }
  return null;
}
/** define o spawn do mundo (morte/reentrada) na entrada de Tempest — uma vez só */
export function setTempestWorldSpawn(sp) {
  if (!S || !sp || S.spawnSet) return;
  S.spawnSet = 1; save();
  const dim = ow();
  try { world.setDefaultSpawnLocation({ x: Math.floor(sp.x), y: Math.floor(sp.y), z: Math.floor(sp.z) }); } catch (e) { console.warn(`[Etheria] spawn do mundo: ${e}`); }
  cmd(dim, "gamerule spawnradius 0");
}
