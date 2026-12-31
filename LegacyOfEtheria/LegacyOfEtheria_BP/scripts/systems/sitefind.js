// systems/sitefind.js - 8.32: ESCOLHA DO TERRENO para colocar uma estrutura perto de um jogador (Altar de Invocação, sigilos, !arena) e levantamento
// usado pelos covis. Por que existe: o altar usava o TOPO DAS ÁRVORES como chão (arena flutuando na floresta), não olhava relevo, água nem casa de
// jogador, e o sigilo abria a arena em cima de quem invocou.
import { system } from "@minecraft/server";
import { enqueue, holdRegion, heightRange, regionLoaded } from "./placer.js";
import { wgRecords } from "./worldgen.js";
import { arenaRecords, ARENAS } from "./arenas.js";
import { tempestInfo } from "./tempest.js";
import { settlementInfo } from "./settlements.js";
import { SETTLEMENT_LIST } from "../data/factions.js";
import { lairOverlap } from "./lairstore.js";

const SOFT = /leaves|_log$|_wood$|_stem$|vine|snow_layer|bamboo|cactus|mushroom|azalea|moss_carpet|tall|short_grass|^minecraft:grass$|fern|flower|petals|dead_bush|bush|sugar_cane|kelp|seagrass|waterlily|lily_pad|sapling|berry|propagule|roots$|cocoa|bee_nest|leaf_litter/;
/** blocos que só existem onde alguém construiu (jogador, vila, estrutura) */
export const ART = /planks|bricks?$|brick_|cobblestone|_wool$|concrete|glass|chest|barrel|fence|door|_slab|stairs|quartz|polished|chiseled|bookshelf|crafting|furnace|_carpet$|_wall$|(^|:|_)bed$|smooth_stone|hay_block|lantern|torch|farmland|rail$|hopper|anvil|enchanting|gold_block|iron_block|purpur|prismarine|wheat|carrots|potatoes|beetroot|composter|campfire|ladder|_sign$/;
/** lê uma coluna: {y: chão sem árvore/planta, wet, art} ou null (chunk não carregado) */
export function column(dim, x, z) {
  let b; try { b = dim.getTopmostBlock({ x, z }); } catch { return null; }
  if (!b) return { y: heightRange(dim).min, top: heightRange(dim).min, wet: true, art: false };
  const top = b.location.y; let y = top, id = b.typeId, art = ART.test(id), n = 0;
  while ((SOFT.test(id) || id === "minecraft:air") && n++ < 48) { y--; let q; try { q = dim.getBlock({ x, y, z }); } catch { return null; } if (!q) return null; id = q.typeId; if (ART.test(id)) art = true; }
  return { y, top, wet: /water|lava|(^|:)ice$|frosted_ice/.test(id), art };
}
/** levanta a pegada sx x sz (origem x0, z0) em n x n pontos -> {y (mediana), spread, dig, wet, art} ou null */
export function survey(dim, x0, z0, sx, sz, n = 7) {
  const ys = []; let wet = 0, art = 0, k = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const c = column(dim, x0 + Math.round(i * (sx - 1) / (n - 1)), z0 + Math.round(j * (sz - 1) / (n - 1))); if (!c) return null;
    k++; ys.push(c.y); if (c.wet) wet++; if (c.art) art++;
  }
  ys.sort((a, b) => a - b);
  const y = ys[ys.length >> 1], q = Math.floor(ys.length * 0.06);
  return { y, spread: ys[ys.length - 1 - q] - ys[q], dig: Math.max(0, y - ys[0]), wet: wet / k, art };
}
/** alguma construção na pegada? (grade fina, `step` blocos) */
export function hasArt(dim, x0, z0, sx, sz, step = 4) {
  for (let x = 0; x < sx; x += step) for (let z = 0; z < sz; z += step) if (column(dim, x0 + x, z0 + z)?.art) return true;
  return false;
}
/** a caixa encosta em algo do addon (arena, reino, cidade, Tempest, covil)? */
export function occupied(dim, x0, z0, sx, sz, pad = 4) {
  if (dim.id === "minecraft:overworld") {
    if (lairOverlap(x0, z0, sx, sz, pad)) return "covil";
    const cx = x0 + sx / 2, cz = z0 + sz / 2, R = Math.max(sx, sz) / 2;
    try { const t = tempestInfo(); if (t && Math.abs(cx - t.x) < 256 + R && Math.abs(cz - t.z) < 256 + R) return "Tempest"; } catch { /* ignore */ }
    try { for (const s of SETTLEMENT_LIST) { const i = settlementInfo(s.id); if (i && Math.hypot(cx - i.x, cz - i.z) < 70 + R) return s.name; } } catch { /* ignore */ }
  }
  for (const r of arenaRecords()) { const g = ARENAS[r.k]?.size; if (g && r.d === dim.id && x0 - pad < r.x + g[0] && r.x < x0 + sx + pad && z0 - pad < r.z + g[2] && r.z < z0 + sz + pad) return "arena"; }
  try { for (const r of wgRecords()) { if (r.d !== dim.id) continue; const a = (r.sx ?? 64) / 2, b = (r.sz ?? 64) / 2; if (x0 - pad < r.x + a && r.x - a < x0 + sx + pad && z0 - pad < r.z + b && r.z - b < z0 + sz + pad) return r.k; } } catch { /* ignore */ }
  return null;
}
const ANG = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2, 2.8, -2.8];
/**
 * Procura, em volta de `from` (com a frente `dir`), o melhor lugar para uma estrutura sx x sz SEM encostar no jogador e chama cb({x0, z0, y, score} | null).
 * Avalia primeiro o que já está carregado; o resto é carregado de um em um (no máximo `force`). Nunca escolhe um lugar com construção.
 */
export function findSiteNear(dim, from, dir, sx, sz, cb, { force = 6, gap = 10 } = {}) {
  const half = Math.max(sx, sz) / 2, a0 = Math.atan2(dir.z, dir.x), list = [];
  for (const g of [gap, gap + 12, gap + 26]) for (const a of ANG) {
    // distância para a BORDA da caixa (não o centro) ficar a `g` blocos de quem invocou, em qualquer ângulo
    const c = Math.cos(a0 + a), s = Math.sin(a0 + a), d = half / Math.max(Math.abs(c), Math.abs(s)) + g;
    const x0 = Math.floor(from.x + c * d - sx / 2), z0 = Math.floor(from.z + s * d - sz / 2);
    if (!occupied(dim, x0, z0, sx, sz)) list.push({ x0, z0, w: Math.abs(a) * 0.6 + (g - gap) * 0.05, on: regionLoaded(dim, x0, z0, sx, sz) });
  }
  list.sort((a, b) => (b.on - a.on) || a.w - b.w);
  enqueue((next) => {
    let i = 0, forced = 0, best = null;
    const end = () => { next(); cb(best); };
    const step = () => {
      if (i >= list.length || (best && best.score <= 5)) return end();
      const c = list[i++];
      if (!c.on) { if (best && best.score <= 16) return end(); if (forced >= force) return end(); forced++; }
      holdRegion(dim, c.x0, c.z0, sx, sz, (ok, _why, release) => {
        try {
          const s = ok ? survey(dim, c.x0, c.z0, sx, sz) : null;
          if (s && !s.art) {
            const score = s.spread + s.wet * 40 + Math.max(0, s.dig - 6) * 1.5 + c.w;
            if ((!best || score < best.score) && !hasArt(dim, c.x0, c.z0, sx, sz)) best = { x0: c.x0, z0: c.z0, y: s.y, score };
          }
        } catch { /* candidato perdido */ }
        release(); system.runTimeout(step, 1);
      }, 200);
    };
    step();
  });
}
